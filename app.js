// ============================================================
// 小叽 (Xiǎojī) — Main Application Engine (EN / ES Localized)
// Zero dependencies, works directly via file:// or any web server
// ============================================================

(function () {
  "use strict";

  const STORAGE_KEY = "xiaoji_hsk_state_v1";

  // -------------------- LANGUAGE DETECTION (EN / ES ONLY) --------------------
  function detectBrowserLang() {
    const langs = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || "en"];
    for (const lang of langs) {
      const lower = String(lang || "").toLowerCase();
      if (lower.startsWith("es")) return "es";
      if (lower.startsWith("en")) return "en";
    }
    return "en";
  }

  function normalizeLang(lang) {
    return lang === "es" ? "es" : "en";
  }

  // -------------------- STATE --------------------
  const defaultState = {
    uiLang: detectBrowserLang(), // "en" or "es"
    view: "feed",
    levelFilter: "all",
    catFilter: "all",
    hashtagFilter: null,
    authorFilter: null,
    searchQuery: "",
    wbTab: "saved",
    wbSearch: "",
    wbSort: "default", // "default" | "known" | "unknown"
    quizMode: "vocab",
    quizLevel: "all",
    showRuby: false,
    toneColors: false,
    slowAudio: true,
    selectedVoiceURI: "auto",
    darkMode: false,
    mobileFiltersCollapsed: false,
    hideUnderstood: false,
    savedWords: ["打卡", "真香", "天气", "咖啡"],
    learnedWords: [],
    likedPosts: [],
    bookmarkedPosts: [],
    understoodPosts: [],
    votedPolls: {}, // postId -> optionId
    userPosts: [],
    userReplies: {}, // postId -> [replyObj]
    interactionsCount: 0,
  };

  let state = loadState();
  let expandedTranslations = new Set(); // post/reply IDs with Translate+Pinyin open
  let openReplies = new Set(["h1_easy_1", "p1", "p9", "p17"]); // pre-open starter + fun threads
  let activePopoverWord = null;
  let quizState = { score: 0, total: 0, current: null, answered: false };
  const PAGE_SIZE = 25;
  let visibleCount = PAGE_SIZE;
  let shuffledOrderIds = null; // null = default blended order; array of post IDs = shuffled
  let ALL_BUILTIN_POSTS = [];

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaultState };
      const parsed = JSON.parse(raw);
      const merged = { ...defaultState, ...parsed };
      merged.uiLang = parsed.uiLang ? normalizeLang(parsed.uiLang) : detectBrowserLang();
      return merged;
    } catch {
      return { ...defaultState };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  // -------------------- I18N HELPERS --------------------
  function t(key, ...args) {
    const dict = UI_STRINGS[state.uiLang] || UI_STRINGS.en;
    const val = dict[key] !== undefined ? dict[key] : UI_STRINGS.en[key];
    return typeof val === "function" ? val(...args) : val;
  }

  function getLexiconMeaning(word) {
    const entry = LEXICON[word];
    if (!entry) return "";
    return state.uiLang === "es" ? entry[2] || entry[1] : entry[1];
  }

  function getPersonaBio(persona) {
    if (state.uiLang === "es" && persona.bioEs) return persona.bioEs;
    return persona.bioEn || persona.bio;
  }

  function getPostLocalized(post) {
    if (post.author === "user") {
      const gloss = buildAutoGloss(post.tokens);
      return {
        meaning: gloss.meaning,
        note: t("customPostNote"),
      };
    }
    if (state.uiLang === "es" && post.es) {
      return { meaning: post.es, note: post.noteEs || post.note || "" };
    }
    return { meaning: post.english, note: post.note || "" };
  }

  function getReplyLocalized(postId, reply) {
    if (reply.author === "user") {
      const gloss = buildAutoGloss(reply.tokens);
      return {
        meaning: gloss.meaning,
        note: t("customReplyNote"),
      };
    }
    if (state.uiLang === "es" && reply.es) {
      return { meaning: reply.es, note: reply.noteEs || reply.note || "" };
    }
    return { meaning: reply.english, note: reply.note || "" };
  }

  function getSlangLocalized(idx) {
    const base = SLANG_CARDS[idx];
    if (state.uiLang === "es") {
      return {
        ...base,
        meaning: base.meaningEs || base.meaning,
        exampleEn: base.exampleEs || base.exampleEn,
        tip: base.tipEs || base.tip,
      };
    }
    return base;
  }

  function getGrammarLocalized(idx) {
    const base = GRAMMAR_CARDS[idx];
    if (state.uiLang === "es") {
      return {
        ...base,
        meaning: base.meaningEs || base.meaning,
        en: base.es || base.en,
      };
    }
    return base;
  }

  function getFillQuizLocalized(idx) {
    const base = FILL_QUIZ[idx];
    if (state.uiLang === "es") {
      return {
        ...base,
        en: base.es || base.en,
        hint: base.hintEs || base.hint,
      };
    }
    return base;
  }

  function applyStaticI18n() {
    document.title = t("pageTitle");
    document.getElementById("brandHome").title = t("brandHomeTitle");

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.dataset.i18n;
      const val = t(key);
      if (val !== undefined) el.textContent = val;
    });

    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.dataset.i18nPlaceholder;
      const val = t(key);
      if (val !== undefined) el.placeholder = val;
    });

    // Update language selector UI
    document.querySelectorAll("#langSelector .lang-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lang === state.uiLang);
    });
    const mobileLangBtn = document.getElementById("mobileLangBtn");
    if (mobileLangBtn) mobileLangBtn.textContent = state.uiLang.toUpperCase();

    updateMobileFiltersUI();
    updateFeedToolsUI();
    updateWordbookSortUI();

    // Update composer chips tooltips
    renderComposerChips();
  }

  function updateWordbookSortUI() {
    const btn = document.getElementById("wordbookSortBtn");
    if (!btn) return;
    const mode = state.wbSort || "default";
    btn.classList.toggle("active", mode !== "default");
    btn.textContent =
      mode === "known"
        ? t("wbSortKnownFirst")
        : mode === "unknown"
          ? t("wbSortUnknownFirst")
          : t("wbSortDefault");
  }

  function updateFeedToolsUI() {
    const hideBtn = document.getElementById("toggleHideUnderstood");
    if (hideBtn) {
      hideBtn.classList.toggle("active", !!state.hideUnderstood);
      hideBtn.textContent = state.hideUnderstood ? t("showingUnreadOnly") : t("hideUnderstood");
    }
    const shufBtn = document.getElementById("shuffleFeedBtn");
    if (shufBtn) {
      shufBtn.classList.toggle("active", !!shuffledOrderIds);
      shufBtn.textContent = shuffledOrderIds ? t("resetOrder") : t("shuffleFeed");
    }
  }

  function updateMobileFiltersUI() {
    const feedSection = document.getElementById("view-feed");
    const toggleBtn = document.getElementById("mobileFiltersToggle");
    if (!feedSection || !toggleBtn) return;
    const collapsed = !!state.mobileFiltersCollapsed;
    feedSection.classList.toggle("filters-collapsed", collapsed);
    toggleBtn.classList.toggle("collapsed", collapsed);
    toggleBtn.setAttribute("aria-expanded", String(!collapsed));
    toggleBtn.textContent = collapsed ? t("showFilters") : t("hideFilters");
  }

  // -------------------- UTILITIES --------------------
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function stripToneMarks(str) {
    return str
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function detectTone(pinyinStr) {
    if (!pinyinStr) return 5;
    const first = pinyinStr.split(/[\s/]+/)[0] || "";
    if (/[āēīōūǖ]/.test(first)) return 1;
    if (/[áéíóúǘ]/.test(first)) return 2;
    if (/[ǎěǐǒǔǚ]/.test(first)) return 3;
    if (/[àèìòùǜ]/.test(first)) return 4;
    return 5;
  }

  function tokenizeChinese(text) {
    const chars = Array.from(text || "");
    const tokens = [];
    let i = 0;
    while (i < chars.length) {
      let matched = null;
      for (let len = Math.min(5, chars.length - i); len >= 1; len--) {
        const sub = chars.slice(i, i + len).join("");
        if (LEXICON[sub]) {
          matched = sub;
          break;
        }
      }
      if (matched) {
        tokens.push(matched);
        i += Array.from(matched).length;
      } else {
        tokens.push(chars[i]);
        i += 1;
      }
    }
    return tokens;
  }

  function hydratePost(p) {
    const tokens = p.tokens || tokenizeChinese(p.text || "");
    const replies = (p.replies || []).map((r) => ({
      ...r,
      tokens: r.tokens || tokenizeChinese(r.text || ""),
    }));
    return { ...p, tokens, replies };
  }

  function postComplexity(p) {
    // Shorter Chinese text & fewer unique complex tokens = easier first!
    const hanziCount = p.tokens.filter((tk) => !PUNCT_RE.test(Array.isArray(tk) ? tk[0] : tk)).length;
    return hanziCount;
  }

  function buildAllBuiltinPosts() {
    const hsk1All = (typeof POSTS_HSK1 !== "undefined" ? POSTS_HSK1 : []).map(hydratePost);
    const hsk2 = (typeof POSTS_HSK2 !== "undefined" ? POSTS_HSK2 : [])
      .map(hydratePost)
      .sort((a, b) => postComplexity(a) - postComplexity(b));
    const mixed = (typeof POSTS_MIXED !== "undefined" ? POSTS_MIXED : [])
      .map(hydratePost)
      .sort((a, b) => postComplexity(a) - postComplexity(b));

    const easyStarters = hsk1All.filter((p) => p.starterEasy);
    const otherHsk1 = hsk1All
      .filter((p) => !p.starterEasy)
      .sort((a, b) => postComplexity(a) - postComplexity(b));

    // Put the easiest starter post #1, then scatter the other 4 ultra-easy HSK 1 posts
    // gently across the early blended feed (positions #3, #5, #8, #11)!
    const restPool = [];
    const maxLen = Math.max(otherHsk1.length, hsk2.length, mixed.length);
    for (let i = 0; i < maxLen; i++) {
      if (otherHsk1[i]) restPool.push(otherHsk1[i]);
      if (i >= 1 && hsk2[i - 1]) restPool.push(hsk2[i - 1]);
      if (i >= 2 && mixed[i - 2]) restPool.push(mixed[i - 2]);
    }
    // Append any remaining hsk2/mixed posts
    hsk2.forEach((p) => { if (!restPool.includes(p)) restPool.push(p); });
    mixed.forEach((p) => { if (!restPool.includes(p)) restPool.push(p); });

    const blended = [];
    if (easyStarters[0]) blended.push(easyStarters[0]); // #1 very first post!
    // Scatter the remaining ultra-easy HSK 1 posts evenly across the entire feed
    // (roughly every 3rd slot so learners keep hitting quick, confidence-boosting wins!)
    const scatterPositions = [];
    for (let k = 1; k < easyStarters.length; k++) {
      scatterPositions.push(k === 1 ? 2 : k === 2 ? 4 : 4 + (k - 2) * 3);
    }
    let easyIdx = 1;
    let restIdx = 0;

    while (easyIdx < easyStarters.length || restIdx < restPool.length) {
      if (easyIdx < easyStarters.length && blended.length === scatterPositions[easyIdx - 1]) {
        blended.push(easyStarters[easyIdx++]);
      } else if (restIdx < restPool.length) {
        blended.push(restPool[restIdx++]);
      } else {
        blended.push(easyStarters[easyIdx++]);
      }
    }
    return blended;
  }

  function buildAutoGloss(tokens) {
    const pyParts = [];
    const meaningParts = [];
    for (const tkn of tokens) {
      if (LEXICON[tkn]) {
        pyParts.push(LEXICON[tkn][0]);
        meaningParts.push(getLexiconMeaning(tkn).split("/")[0].trim());
      } else if (!PUNCT_RE.test(tkn)) {
        pyParts.push(tkn);
        meaningParts.push(tkn);
      }
    }
    return {
      pinyin: pyParts.join(" ") || t("customPostPlaceholder"),
      meaning: meaningParts.length
        ? t("customPostWordByWord") + meaningParts.join(" · ")
        : t("customPostFallback"),
    };
  }

  function getAllPosts() {
    const combined = [...state.userPosts, ...ALL_BUILTIN_POSTS];
    if (!shuffledOrderIds) return combined;
    const byId = new Map(combined.map((p) => [p.id, p]));
    const ordered = [];
    // Keep newly created user posts at the very top
    state.userPosts.forEach((p) => {
      if (!shuffledOrderIds.includes(p.id)) ordered.push(p);
    });
    shuffledOrderIds.forEach((id) => {
      if (byId.has(id)) ordered.push(byId.get(id));
    });
    return ordered;
  }

  function getRepliesForPost(post) {
    const extra = state.userReplies[post.id] || [];
    return [...(post.replies || []), ...extra];
  }

  function levelBadgeHtml(level) {
    if (level === "hsk1" || level === 1) return `<span class="level-tag hsk1">HSK 1</span>`;
    if (level === "hsk2" || level === 2) return `<span class="level-tag hsk2">HSK 2</span>`;
    if (level === "slang") return `<span class="level-tag slang">网络词 ${escapeHtml(t("badgeSlang"))}</span>`;
    return `<span class="level-tag mixed">HSK 1+2</span>`;
  }

  // -------------------- SPEECH (TTS) --------------------
  function isGoogleMainlandVoice(v) {
    const name = (v.name || "").toLowerCase();
    const lang = (v.lang || "").toLowerCase().replace("_", "-");
    return (
      name.includes("google") &&
      (lang === "zh-cn" || name.includes("普通话") || name.includes("中国大陆"))
    );
  }

  function scoreChineseVoice(v) {
    const name = (v.name || "").toLowerCase();
    const lang = (v.lang || "").toLowerCase().replace("_", "-");
    let score = 0;
    if (lang === "zh-cn") score += 40;
    else if (lang === "zh-hans" || lang.startsWith("zh-cn")) score += 35;
    else if (lang === "zh-tw") score += 20;
    else if (lang === "zh-hk") score += 5;
    if (isGoogleMainlandVoice(v)) score += 50;
    if (/natural|neural/.test(name)) score += 30;
    if (/premium/.test(name)) score += 25;
    if (/enhanced/.test(name)) score += 20;
    if (/online/.test(name)) score += 10;
    if (/compact/.test(name)) score -= 10;
    return score;
  }

  function getChineseVoices() {
    if (!("speechSynthesis" in window)) return [];
    const all = window.speechSynthesis.getVoices() || [];
    return all
      .filter((v) => v.lang && v.lang.toLowerCase().startsWith("zh"))
      .sort((a, b) => scoreChineseVoice(b) - scoreChineseVoice(a));
  }

  function pickBestChineseVoice() {
    const zhVoices = getChineseVoices();
    if (!zhVoices.length) return null;
    if (state.selectedVoiceURI && state.selectedVoiceURI !== "auto") {
      const chosen = zhVoices.find((v) => v.voiceURI === state.selectedVoiceURI);
      if (chosen) return chosen;
    }
    return zhVoices[0];
  }

  function populateVoiceSelect() {
    const select = document.getElementById("voiceSelect");
    if (!select) return;
    const zhVoices = getChineseVoices();
    const best = zhVoices[0];

    const autoLabel = best ? t("voiceAutoBest", best.name) : t("voiceAutoNone");

    const options = [`<option value="auto">${escapeHtml(autoLabel)}</option>`];
    zhVoices.forEach((v) => {
      const tag = isGoogleMainlandVoice(v) || /natural|neural/i.test(v.name)
        ? " ★"
        : /premium|enhanced/i.test(v.name)
          ? " +"
          : "";
      options.push(
        `<option value="${escapeHtml(v.voiceURI)}">${escapeHtml(v.name)}${tag} (${escapeHtml(v.lang)})</option>`
      );
    });

    select.innerHTML = options.join("");
    const hasSaved = zhVoices.some((v) => v.voiceURI === state.selectedVoiceURI);
    select.value = hasSaved ? state.selectedVoiceURI : "auto";
  }

  let currentUtterance = null;

  function speakChinese(text, btnEl) {
    if (!("speechSynthesis" in window)) {
      showToast(t("toastNoTTS"));
      return;
    }
    const synth = window.speechSynthesis;
    if (synth.paused) {
      synth.resume();
    }
    // On iOS Safari, calling cancel() unconditionally right before speak()
    // can silently drop the new utterance; only cancel if already active.
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }
    const clean = text
      .replace(/#[^\s]+/g, "")
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
      .trim();
    if (!clean) return;

    const utter = new SpeechSynthesisUtterance(clean);
    currentUtterance = utter; // Prevent WebKit GC mid-speech
    const zhVoice = pickBestChineseVoice();
    if (zhVoice) {
      utter.voice = zhVoice;
      utter.lang = (zhVoice.lang || "zh-CN").replace("_", "-");
    } else {
      utter.lang = "zh-CN";
    }
    utter.rate = state.slowAudio ? 0.72 : 1.0;

    if (btnEl) {
      btnEl.classList.add("speaking");
      const cleanup = () => btnEl.classList.remove("speaking");
      utter.onend = cleanup;
      utter.onerror = cleanup;
    }
    synth.speak(utter);
  }

  // -------------------- TOAST --------------------
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2200);
  }

  // -------------------- RENDER CHINESE TOKENS --------------------
  function renderTokens(tokens) {
    return tokens
      .map((tok) => {
        const word = Array.isArray(tok) ? tok[0] : tok;
        const entry = Array.isArray(tok) ? tok.slice(1) : LEXICON[word];

        if (!entry || PUNCT_RE.test(word)) {
          return escapeHtml(word);
        }

        const [pinyin, _en, _es, level] = entry;
        const toneClass = state.toneColors ? ` tone-${detectTone(pinyin)}` : "";
        const slangClass = level === "slang" ? " is-slang" : "";

        const inner = state.showRuby
          ? `<ruby>${escapeHtml(word)}<rt>${escapeHtml(pinyin)}</rt></ruby>`
          : escapeHtml(word);

        return `<span class="zh-word${toneClass}${slangClass}" data-word="${escapeHtml(word)}">${inner}</span>`;
      })
      .join("");
  }

  // -------------------- RENDER POST CARD --------------------
  function renderPostCard(post) {
    const author = PERSONAS[post.author] || PERSONAS.user;
    const isLiked = state.likedPosts.includes(post.id);
    const isBookmarked = state.bookmarkedPosts.includes(post.id);
    const isUnderstood = state.understoodPosts.includes(post.id);
    const isTranslated = expandedTranslations.has(post.id);
    const replies = getRepliesForPost(post);
    const repliesVisible = openReplies.has(post.id);
    const rawText = post.tokens.map((tk) => (Array.isArray(tk) ? tk[0] : tk)).join("");
    const loc = getPostLocalized(post);

    // Optional Media Card
    let mediaHtml = "";
    if (post.media && post.media.type === "card") {
      mediaHtml = `
        <div class="media-card" style="background: ${post.media.bg}">
          <div>
            <div class="media-title">${escapeHtml(post.media.title)}</div>
            <div class="media-sub">${escapeHtml(post.media.subtitle)}</div>
          </div>
          <div class="media-emoji">${post.media.emoji}</div>
        </div>`;
    }

    // Optional Quote Post
    let quoteHtml = "";
    if (post.quotePostId) {
      const quoted = ALL_BUILTIN_POSTS.find((p) => p.id === post.quotePostId);
      if (quoted) {
        const qAuthor = PERSONAS[quoted.author];
        const qText = quoted.tokens.map((tk) => (Array.isArray(tk) ? tk[0] : tk)).join("");
        quoteHtml = `
          <div class="quote-box">
            <div class="quote-head">${escapeHtml(t("quotePrefix"))} ${qAuthor.avatar} ${escapeHtml(qAuthor.name)} ${qAuthor.handle}</div>
            <div>${escapeHtml(qText)}</div>
          </div>`;
      }
    }

    // Optional Poll
    let pollHtml = "";
    if (post.poll) {
      const votedOpt = state.votedPolls[post.id];
      const totalVotes =
        post.poll.options.reduce((sum, o) => sum + o.votes, 0) + (votedOpt ? 1 : 0);

      const pollQ =
        state.uiLang === "es" && post.poll.questionEs
          ? `${post.poll.question.split("(")[0].trim()} (${post.poll.questionEs})`
          : post.poll.question;

      const optsHtml = post.poll.options
        .map((o) => {
          const count = o.votes + (votedOpt === o.id ? 1 : 0);
          const pct = totalVotes ? Math.round((count / totalVotes) * 100) : 0;
          const optLabel = state.uiLang === "es" && o.labelEs ? o.labelEs : o.label;
          return `
            <button class="poll-option ${votedOpt === o.id ? "voted" : ""}" data-poll-post="${post.id}" data-poll-opt="${o.id}">
              ${votedOpt ? `<span class="poll-bar" style="width:${pct}%"></span>` : ""}
              <span class="poll-label">${votedOpt === o.id ? "✓ " : ""}${escapeHtml(optLabel)}</span>
              ${votedOpt ? `<span class="poll-pct">${pct}%</span>` : ""}
            </button>`;
        })
        .join("");

      pollHtml = `
        <div class="poll-box">
          <div class="poll-title">📊 ${escapeHtml(pollQ)}</div>
          ${optsHtml}
          <div class="poll-meta">${votedOpt ? escapeHtml(t("pollVotedMeta", totalVotes)) : escapeHtml(t("pollPromptMeta"))}</div>
        </div>`;
    }

    // Translate + Pinyin Panel
    const translateHtml = isTranslated
      ? `
        <div class="translate-panel">
          <div class="trans-row"><span class="trans-label">Pinyin</span><span class="trans-pinyin">${escapeHtml(post.pinyin)}</span></div>
          <div class="trans-row"><span class="trans-label">${escapeHtml(t("transLabelMeaning"))}</span><span class="trans-english">${escapeHtml(loc.meaning)}</span></div>
          ${loc.note ? `<div class="trans-note">💡 <strong>${escapeHtml(t("transNoteHeading"))}</strong> ${escapeHtml(loc.note)}</div>` : ""}
        </div>`
      : "";

    // Hashtags
    const hashtagsHtml = (post.hashtags || []).length
      ? `<div class="post-hashtags">${post.hashtags
          .map((h) => `<button class="hashtag" data-hashtag="${escapeHtml(h)}">${escapeHtml(h)}</button>`)
          .join("")}</div>`
      : "";

    // Replies Section
    let repliesHtml = "";
    if (repliesVisible) {
      const replyItems = replies
        .map((r) => {
          const rAuthor = PERSONAS[r.author] || PERSONAS.user;
          const rTranslated = expandedTranslations.has(r.id);
          const rRaw = r.tokens.map((tk) => (Array.isArray(tk) ? tk[0] : tk)).join("");
          const rLoc = getReplyLocalized(post.id, r);
          return `
            <div class="reply-card">
              <div class="avatar sm" style="background: ${rAuthor.avatarBg}" data-author="${rAuthor.id}">${rAuthor.avatar}</div>
              <div class="reply-body">
                <div class="author-line">
                  <span class="author-name" data-author="${rAuthor.id}">${escapeHtml(rAuthor.name)}</span>
                  ${levelBadgeHtml(r.level)}
                  <span class="post-time">· ${escapeHtml(r.time)}</span>
                </div>
                <div class="reply-text">${renderTokens(r.tokens)}</div>
                ${
                  rTranslated
                    ? `<div class="translate-panel">
                         <div class="trans-row"><span class="trans-label">Pinyin</span><span class="trans-pinyin">${escapeHtml(r.pinyin)}</span></div>
                         <div class="trans-row"><span class="trans-label">${escapeHtml(t("transLabelMeaning"))}</span><span class="trans-english">${escapeHtml(rLoc.meaning)}</span></div>
                         ${rLoc.note ? `<div class="trans-note">💡 ${escapeHtml(rLoc.note)}</div>` : ""}
                       </div>`
                    : ""
                }
                <div class="reply-actions">
                  <button class="mini-btn ${rTranslated ? "active" : ""}" data-toggle-trans="${r.id}">🌐 ${escapeHtml(rTranslated ? t("translateHide") : t("translateShow"))}</button>
                  <button class="mini-btn" data-speak="${escapeHtml(rRaw)}">🔊 ${escapeHtml(t("listenBtn"))}</button>
                </div>
              </div>
            </div>`;
        })
        .join("");

      const quickReplyHtml = (post.quickReplies || []).length
        ? `<div class="quick-replies">
             ${post.quickReplies
               .map((qr) => {
                 const qrTip = state.uiLang === "es" && qr.es ? qr.es : qr.en;
                 return `<button class="quick-reply-btn" data-quick-reply-post="${post.id}" data-quick-text="${escapeHtml(qr.text)}" title="${escapeHtml(qr.pinyin)} — ${escapeHtml(qrTip)}">💬 ${escapeHtml(qr.text)}</button>`;
               })
               .join("")}
           </div>`
        : "";

      repliesHtml = `
        <div class="replies-section">
          ${replyItems}
          ${quickReplyHtml}
          <form class="reply-composer" data-reply-form="${post.id}">
            <input type="text" placeholder="${escapeHtml(t("replyPlaceholder"))}" />
            <button type="submit" class="btn-primary">${escapeHtml(t("replyBtn"))}</button>
          </form>
        </div>`;
    }

    return `
      <article class="post-card ${isUnderstood ? "understood" : ""}" data-post-id="${post.id}">
        <div class="post-header">
          <div class="avatar" style="background: ${author.avatarBg}" data-author="${author.id}">${author.avatar}</div>
          <div class="author-meta">
            <div class="author-line">
              <span class="author-name" data-author="${author.id}">${escapeHtml(author.name)}</span>
              ${author.verified ? `<span class="verified-badge" title="Verified">✔</span>` : ""}
              <span class="author-handle">${escapeHtml(author.handle)}</span>
              <span class="post-time">· ${escapeHtml(post.time)}</span>
            </div>
          </div>
          ${levelBadgeHtml(post.level)}
        </div>

        <div class="post-text">${renderTokens(post.tokens)}</div>
        ${hashtagsHtml}
        ${mediaHtml}
        ${quoteHtml}
        ${pollHtml}
        ${translateHtml}

        <div class="post-actions">
          <button class="action-btn translate-btn ${isTranslated ? "active" : ""}" data-toggle-trans="${post.id}">
            🌐 ${escapeHtml(isTranslated ? t("translateHide") : t("translateShow"))}
          </button>
          <button class="action-btn" data-speak="${escapeHtml(rawText)}" title="${escapeHtml(t("listenBtn"))}">
            🔊 ${escapeHtml(t("listenBtn"))}
          </button>
          <button class="action-btn" data-toggle-replies="${post.id}">
            💬 ${replies.length}
          </button>
          <button class="action-btn ${isLiked ? "liked" : ""}" data-like="${post.id}">
            ${isLiked ? "❤️" : "🤍"} ${post.likes + (isLiked ? 1 : 0)}
          </button>
          <button class="action-btn ${isBookmarked ? "bookmarked" : ""}" data-bookmark="${post.id}">
            ${isBookmarked ? "🔖" : "📑"}
          </button>
          <button class="action-btn understood-btn ${isUnderstood ? "active" : ""}" data-understood="${post.id}">
            ${escapeHtml(isUnderstood ? t("understoodDone") : t("understoodMark"))}
          </button>
        </div>

        ${repliesHtml}
      </article>`;
  }

  // -------------------- RENDER FEED --------------------
  function renderFeed() {
    const allPosts = getAllPosts();

    document.getElementById("countAll").textContent = allPosts.length;
    document.getElementById("countHsk1").textContent = allPosts.filter((p) => p.level === "hsk1").length;
    document.getElementById("countHsk2").textContent = allPosts.filter((p) => p.level === "hsk2").length;
    document.getElementById("countMixed").textContent = allPosts.filter((p) => p.level === "mixed").length;

    let filtered = allPosts.filter((p) => {
      if (state.hideUnderstood && state.understoodPosts.includes(p.id)) return false;
      if (state.levelFilter !== "all" && p.level !== state.levelFilter) return false;
      if (state.catFilter === "bookmarked") {
        if (!state.bookmarkedPosts.includes(p.id)) return false;
      } else if (state.catFilter !== "all" && p.category !== state.catFilter) {
        return false;
      }
      if (state.hashtagFilter && !(p.hashtags || []).includes(state.hashtagFilter)) return false;
      if (state.authorFilter && p.author !== state.authorFilter) return false;
      if (state.searchQuery) {
        const q = stripToneMarks(state.searchQuery.trim());
        const esText = p.es || "";
        const hay = stripToneMarks(
          [
            p.tokens.map((tk) => (Array.isArray(tk) ? tk[0] : tk)).join(""),
            p.pinyin,
            p.english,
            esText,
            (p.hashtags || []).join(" "),
            (PERSONAS[p.author] || {}).name || "",
          ].join(" ")
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const banner = document.getElementById("activeFilterBanner");
    const bannerText = document.getElementById("activeFilterText");
    const parts = [];
    if (state.hashtagFilter) parts.push(`${t("filterTopic")}${state.hashtagFilter}`);
    if (state.authorFilter) parts.push(`${t("filterUser")}${(PERSONAS[state.authorFilter] || {}).name}`);
    if (state.searchQuery) parts.push(`${t("filterSearch")}"${state.searchQuery}"`);
    if (parts.length) {
      bannerText.textContent = t("filteringPrefix") + parts.join(" | ");
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }

    const container = document.getElementById("feedContainer");
    if (!filtered.length) {
      container.innerHTML = `
        <div class="empty-state">
          <div style="font-size:32px;margin-bottom:8px;">🐼</div>
          <div>${escapeHtml(t("emptyFeed"))}</div>
          <button class="btn-primary" style="margin-top:12px" id="resetFiltersInline">${escapeHtml(t("showAllPosts"))}</button>
        </div>`;
      const btn = document.getElementById("resetFiltersInline");
      if (btn) btn.addEventListener("click", clearAllFilters);
      return;
    }

    const pageSlice = filtered.slice(0, visibleCount);
    const remaining = filtered.length - pageSlice.length;
    const loadMoreHtml =
      remaining > 0
        ? `<div class="load-more-wrap">
             <button type="button" class="load-more-btn" id="loadMoreBtn">${escapeHtml(t("loadMorePosts", remaining))}</button>
           </div>`
        : "";

    container.innerHTML = pageSlice.map(renderPostCard).join("") + loadMoreHtml;
    const loadMoreBtn = document.getElementById("loadMoreBtn");
    if (loadMoreBtn) {
      loadMoreBtn.addEventListener("click", () => {
        visibleCount += PAGE_SIZE;
        renderFeed();
      });
    }
  }

  function clearAllFilters() {
    state.levelFilter = "all";
    state.catFilter = "all";
    state.hashtagFilter = null;
    state.authorFilter = null;
    state.searchQuery = "";
    state.hideUnderstood = false;
    visibleCount = PAGE_SIZE;
    document.getElementById("globalSearch").value = "";
    const mSearch = document.getElementById("mobileSearch");
    if (mSearch) mSearch.value = "";
    saveState();
    syncFilterPills();
    updateFeedToolsUI();
    renderFeed();
  }

  function syncFilterPills() {
    document.querySelectorAll("#levelFilterBar .level-pill").forEach((el) => {
      el.classList.toggle("active", el.dataset.level === state.levelFilter);
    });
    document.querySelectorAll("#categoryFilterBar .cat-tab").forEach((el) => {
      el.classList.toggle("active", el.dataset.cat === state.catFilter);
    });
  }

  function renderComposerChips() {
    const el = document.getElementById("composerChips");
    if (!el) return;
    el.innerHTML = COMPOSER_CHIPS.map((c) => {
      const tip = state.uiLang === "es" && c.es ? c.es : c.en;
      return `<button class="phrase-chip" type="button" data-insert="${escapeHtml(c.text)}" title="${escapeHtml(tip)} (${c.level})">+ ${escapeHtml(c.text)}</button>`;
    }).join("");
  }

  // -------------------- RENDER RIGHT SIDEBAR --------------------
  function renderRightSidebar() {
    const tagCounts = {};
    getAllPosts().forEach((p) => {
      (p.hashtags || []).forEach((tag) => {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
      });
    });
    const sortedTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    document.getElementById("trendingList").innerHTML = sortedTags
      .map(
        ([tag, count]) => `
        <button class="trending-item" data-hashtag="${escapeHtml(tag)}">
          <span class="trending-tag">${escapeHtml(tag)}</span>
          <span class="trending-count">${count} ${escapeHtml(t("postsCountSuffix"))}</span>
        </button>`
      )
      .join("");

    document.getElementById("slangSpotlight").innerHTML = [0]
      .map((idx) => {
        const s = getSlangLocalized(idx);
        return `
          <div class="slang-mini">
            <div class="slang-mini-top">
              <span class="slang-term">${escapeHtml(s.term)}</span>
              <span class="slang-py">${escapeHtml(s.pinyin)}</span>
            </div>
            <div class="slang-mean">${escapeHtml(s.meaning)}</div>
            <div class="slang-ex">${escapeHtml(s.example)}</div>
          </div>`;
      })
      .join("");

    const featured = ["xiaomei", "aqiang", "wanglaoshi", "xiaoju"];
    document.getElementById("personasList").innerHTML = featured
      .map((id) => {
        const p = PERSONAS[id];
        return `
          <div class="persona-row" data-author="${p.id}" title="${escapeHtml(getPersonaBio(p))}">
            <div class="avatar sm" style="background:${p.avatarBg}">${p.avatar}</div>
            <div class="persona-info">
              <div class="persona-name">${escapeHtml(p.name)} <span class="level-tag ${p.level === "HSK 1" ? "hsk1" : p.level === "HSK 2" ? "hsk2" : "mixed"}">${p.level}</span></div>
              <div class="persona-bio">${escapeHtml(p.bio)}</div>
            </div>
          </div>`;
      })
      .join("");
  }

  // -------------------- WORDBOOK VIEW --------------------
  function renderWordbook() {
    const q = stripToneMarks((state.wbSearch || "").trim());
    let words = [];

    if (state.wbTab === "saved") {
      words = state.savedWords.filter((w) => LEXICON[w]);
    } else if (state.wbTab === "hsk1") {
      words = OFFICIAL_HSK1_WORDS.filter((w) => LEXICON[w]);
    } else if (state.wbTab === "hsk2") {
      words = OFFICIAL_HSK2_WORDS.filter((w) => LEXICON[w]);
    } else if (state.wbTab === "slang") {
      words = Object.keys(VOCAB_SLANG);
    } else if (state.wbTab === "extras") {
      words = Object.keys(VOCAB_EXTRAS);
    }

    if (q) {
      words = words.filter((w) => {
        const [py, en, es] = LEXICON[w];
        return stripToneMarks(w + " " + py + " " + en + " " + (es || "")).includes(q);
      });
    }

    if (state.wbSort === "known" || state.wbSort === "unknown") {
      const learnedSet = new Set(state.learnedWords || []);
      words = [...words].sort((a, b) => {
        const aKnown = learnedSet.has(a) ? 1 : 0;
        const bKnown = learnedSet.has(b) ? 1 : 0;
        return state.wbSort === "known" ? bKnown - aKnown : aKnown - bKnown;
      });
    }

    const container = document.getElementById("wordbookList");
    if (!words.length) {
      container.innerHTML = `<div class="empty-state">${escapeHtml(t("wbEmpty"))}</div>`;
      return;
    }

    container.innerHTML = words
      .map((w) => {
        const [py, _en, _es, lvl] = LEXICON[w];
        const meaning = getLexiconMeaning(w);
        const isSaved = state.savedWords.includes(w);
        const isLearned = state.learnedWords.includes(w);
        const toneCls = state.toneColors ? ` tone-${detectTone(py)}` : "";
        return `
          <div class="vocab-card ${isLearned ? "learned" : ""}">
            <div class="vocab-top">
              <span class="vocab-hanzi${toneCls}">${escapeHtml(w)}</span>
              ${levelBadgeHtml(lvl)}
            </div>
            <div class="vocab-py">${escapeHtml(py)}</div>
            <div class="vocab-en">${escapeHtml(meaning)}</div>
            <div class="vocab-actions">
              <button class="mini-btn" data-speak="${escapeHtml(w)}">${escapeHtml(t("popSpeak"))}</button>
              <button class="mini-btn ${isSaved ? "active" : ""}" data-toggle-save-word="${escapeHtml(w)}">${escapeHtml(isSaved ? t("popSaved") : t("popSave"))}</button>
              <button class="mini-btn ${isLearned ? "learned" : ""}" data-toggle-learned-word="${escapeHtml(w)}">${escapeHtml(isLearned ? t("wordGotItDone") : t("wordGotIt"))}</button>
            </div>
          </div>`;
      })
      .join("");
  }

  // -------------------- SLANG & GRAMMAR VIEWS --------------------
  function renderSlangFull() {
    document.getElementById("slangFullList").innerHTML = SLANG_CARDS.map((_, idx) => {
      const s = getSlangLocalized(idx);
      return `
        <div class="info-card">
          <div class="info-card-head">
            <span class="info-title">${escapeHtml(s.term)} <small style="font-size:14px;color:var(--text-muted);font-weight:600">${escapeHtml(s.pinyin)}</small></span>
            <span class="level-tag slang">${escapeHtml(t("badgeSlang"))}</span>
          </div>
          <div style="font-weight:700;margin-bottom:4px;">${escapeHtml(s.meaning)}</div>
          <div style="font-size:13.5px;color:var(--text-muted);">${escapeHtml(s.tip)}</div>
          <div class="info-example">
            <div>
              <div style="font-size:16px;font-weight:700;">${escapeHtml(s.example)}</div>
              <div style="font-size:12.5px;color:var(--text-muted);">${escapeHtml(s.exampleEn)}</div>
            </div>
            <button class="mini-btn" data-speak="${escapeHtml(s.example)}">${escapeHtml(t("listenExample"))}</button>
          </div>
        </div>`;
    }).join("");
  }

  function renderGrammarFull() {
    document.getElementById("grammarFullList").innerHTML = GRAMMAR_CARDS.map((_, idx) => {
      const g = getGrammarLocalized(idx);
      return `
        <div class="info-card">
          <div class="info-card-head">
            <span class="info-title" style="font-size:18px;">${escapeHtml(g.pattern)}</span>
            <span class="level-tag ${g.level === "HSK 1" ? "hsk1" : "hsk2"}">${g.level}</span>
          </div>
          <div style="font-size:14px;color:var(--text-muted);">${escapeHtml(g.meaning)}</div>
          <div class="info-example">
            <div>
              <div style="font-size:17px;font-weight:700;">${escapeHtml(g.example)}</div>
              <div style="font-size:13px;color:var(--primary);font-weight:600;">${escapeHtml(g.pinyin)}</div>
              <div style="font-size:12.5px;color:var(--text-muted);">${escapeHtml(g.en)}</div>
            </div>
            <button class="mini-btn" data-speak="${escapeHtml(g.example)}">${escapeHtml(t("listenExample"))}</button>
          </div>
        </div>`;
    }).join("");
  }

  // -------------------- QUIZ ENGINE --------------------
  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function nextQuizQuestion() {
    quizState.answered = false;
    const mode = state.quizMode;
    const qLevel = state.quizLevel || "all";

    if (mode === "vocab") {
      const allPool = Object.keys(LEXICON).filter((w) => [1, 2, "slang"].includes(LEXICON[w][3]) && w.length <= 4);
      let pool = allPool;
      if (qLevel === "hsk1") {
        pool = OFFICIAL_HSK1_WORDS.filter((w) => LEXICON[w]);
      } else if (qLevel === "hsk2") {
        pool = OFFICIAL_HSK2_WORDS.filter((w) => LEXICON[w]);
      } else if (qLevel === "saved") {
        pool = state.savedWords.filter((w) => LEXICON[w]);
        if (!pool.length) {
          quizState.current = { empty: true };
          renderQuiz();
          return;
        }
      }
      const target = pool[Math.floor(Math.random() * pool.length)];
      const distractorPool = pool.length >= 4 ? pool : allPool;
      const distractors = shuffle(distractorPool.filter((w) => w !== target)).slice(0, 3);
      const options = shuffle([target, ...distractors]).map((w) => ({
        key: w,
        label: getLexiconMeaning(w),
      }));
      quizState.current = {
        mode,
        level: LEXICON[target][3],
        prompt: target,
        speakText: target,
        sub: t("quizVocabSub"),
        answerKey: target,
        explain: `${target} (${LEXICON[target][0]}) = ${getLexiconMeaning(target)}`,
        options,
      };
    } else if (mode === "listen") {
      const allPosts = ALL_BUILTIN_POSTS;
      let pool = allPosts;
      if (qLevel === "hsk1") {
        pool = allPosts.filter((p) => p.level === "hsk1");
      } else if (qLevel === "hsk2") {
        pool = allPosts.filter((p) => p.level === "hsk2");
      } else if (qLevel === "saved") {
        if (!state.savedWords.length) {
          quizState.current = { empty: true };
          renderQuiz();
          return;
        }
        const savedSet = new Set(state.savedWords);
        const matched = allPosts.filter((p) => p.tokens.some((tk) => savedSet.has(Array.isArray(tk) ? tk[0] : tk)));
        pool = matched.length ? matched : allPosts;
      }
      const target = pool[Math.floor(Math.random() * pool.length)];
      const distractorPool = pool.length >= 4 ? pool : allPosts;
      const distractors = shuffle(distractorPool.filter((p) => p.id !== target.id)).slice(0, 3);
      const rawText = target.tokens.map((tk) => (Array.isArray(tk) ? tk[0] : tk)).join("");
      const options = shuffle([target, ...distractors]).map((p) => ({
        key: p.id,
        label: getPostLocalized(p).meaning,
      }));
      quizState.current = {
        mode,
        level: target.level,
        prompt: "",
        speakText: rawText,
        sub: t("quizListenSub"),
        answerKey: target.id,
        explain: `${rawText} — ${target.pinyin}`,
        options,
      };
    } else {
      let indices = FILL_QUIZ.map((_, i) => i);
      if (qLevel === "hsk1") {
        indices = indices.filter((i) => FILL_QUIZ[i].level === "HSK 1");
      } else if (qLevel === "hsk2") {
        indices = indices.filter((i) => FILL_QUIZ[i].level === "HSK 2");
      } else if (qLevel === "saved") {
        if (!state.savedWords.length) {
          quizState.current = { empty: true };
          renderQuiz();
          return;
        }
        const matched = indices.filter((i) =>
          state.savedWords.some((w) => (FILL_QUIZ[i].before + FILL_QUIZ[i].answer + FILL_QUIZ[i].after).includes(w))
        );
        if (matched.length) indices = matched;
      }
      const idx = indices[Math.floor(Math.random() * indices.length)];
      const item = getFillQuizLocalized(idx);
      quizState.current = {
        mode,
        level: item.level === "HSK 1" ? 1 : item.level === "HSK 2" ? 2 : "mixed",
        prompt: `${item.before} ____ ${item.after}`,
        speakText: `${item.before}${item.answer}${item.after}`,
        sub: `${t("quizHintPrefix")}${item.hint}`,
        answerKey: item.answer,
        explain: `${item.before}${item.answer}${item.after} (${item.pinyin}) — ${item.en}`,
        options: shuffle(item.options).map((o) => ({ key: o, label: o })),
      };
    }

    renderQuiz();
    if (mode === "listen" && quizState.current && !quizState.current.empty) {
      setTimeout(() => speakChinese(quizState.current.speakText), 200);
    }
  }

  function renderQuiz() {
    const q = quizState.current;
    if (!q) {
      nextQuizQuestion();
      return;
    }

    const container = document.getElementById("quizContainer");
    if (q.empty) {
      container.innerHTML = `<div class="empty-state"><div style="font-size:28px;margin-bottom:8px;">⭐</div><div>${escapeHtml(t("quizSavedEmpty"))}</div></div>`;
      return;
    }
    container.innerHTML = `
      <div class="quiz-card">
        <div class="quiz-meta">
          <span>${levelBadgeHtml(q.level)}</span>
          <span>${escapeHtml(t("quizScore"))}: ${quizState.score} / ${quizState.total}</span>
        </div>
        <div class="quiz-prompt">
          ${
            q.mode === "listen"
              ? `<button class="btn-primary" style="font-size:18px;padding:12px 24px;" id="quizListenBtn">${escapeHtml(t("quizListenBtn"))}</button>`
              : escapeHtml(q.prompt)
          }
        </div>
        <div class="quiz-sub">${escapeHtml(q.sub)}</div>
        <div class="quiz-options">
          ${q.options
            .map(
              (o) => `
              <button class="quiz-opt" data-quiz-choice="${escapeHtml(o.key)}">
                ${escapeHtml(o.label)}
              </button>`
            )
            .join("")}
        </div>
        <div id="quizFeedbackArea"></div>
      </div>`;

    const listenBtn = document.getElementById("quizListenBtn");
    if (listenBtn) {
      listenBtn.addEventListener("click", () => speakChinese(q.speakText, listenBtn));
    }

    container.querySelectorAll("[data-quiz-choice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (quizState.answered) return;
        quizState.answered = true;
        quizState.total += 1;
        const chosen = btn.dataset.quizChoice;
        const isCorrect = chosen === q.answerKey;
        if (isCorrect) quizState.score += 1;

        container.querySelectorAll("[data-quiz-choice]").forEach((b) => {
          b.disabled = true;
          if (b.dataset.quizChoice === q.answerKey) b.classList.add("correct");
          else if (b === btn && !isCorrect) b.classList.add("wrong");
        });

        speakChinese(q.speakText);

        document.getElementById("quizFeedbackArea").innerHTML = `
          <div class="quiz-feedback">
            <div>
              <strong>${escapeHtml(isCorrect ? t("quizCorrect") : t("quizWrong"))}</strong>
              <div style="margin-top:4px;font-size:13px;color:var(--text-muted);">${escapeHtml(q.explain)}</div>
            </div>
            <button class="btn-primary" id="quizNextBtn">${escapeHtml(t("quizNext"))}</button>
          </div>`;

        document.getElementById("quizNextBtn").addEventListener("click", nextQuizQuestion);
      });
    });
  }

  // -------------------- WORD POPOVER --------------------
  function openWordPopover(word, anchorEl) {
    const entry = LEXICON[word];
    if (!entry) return;
    activePopoverWord = word;
    const [pinyin, _en, _es, level] = entry;
    const pop = document.getElementById("wordPopover");
    const isSaved = state.savedWords.includes(word);

    document.getElementById("popHanzi").textContent = word;
    document.getElementById("popPinyin").textContent = pinyin;
    document.getElementById("popEn").textContent = getLexiconMeaning(word);

    const lvlEl = document.getElementById("popLevel");
    lvlEl.className = `level-tag ${level === 1 ? "hsk1" : level === 2 ? "hsk2" : level === "slang" ? "slang" : "mixed"}`;
    lvlEl.textContent = level === 1 ? "HSK 1" : level === 2 ? "HSK 2" : level === "slang" ? t("badgeSlang") : t("badgeProper");

    const saveBtn = document.getElementById("popSave");
    saveBtn.textContent = isSaved ? t("popSaved") : t("popSave");
    saveBtn.classList.toggle("saved", isSaved);

    const isLearned = state.learnedWords.includes(word);
    const learnedBtn = document.getElementById("popLearned");
    if (learnedBtn) {
      learnedBtn.textContent = isLearned ? t("wordGotItDone") : t("wordGotIt");
      learnedBtn.classList.toggle("learned", isLearned);
    }

    pop.hidden = false;
    const rect = anchorEl.getBoundingClientRect();
    const popW = Math.min(296, window.innerWidth - 24);
    let left = Math.min(window.innerWidth - popW - 12, Math.max(12, rect.left + rect.width / 2 - popW / 2));
    let top = rect.bottom + 8;
    if (top + 170 > window.innerHeight) {
      top = Math.max(12, rect.top - 165);
    }
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function closeWordPopover() {
    document.getElementById("wordPopover").hidden = true;
    activePopoverWord = null;
  }

  function toggleSaveWord(word) {
    const idx = state.savedWords.indexOf(word);
    if (idx >= 0) {
      state.savedWords.splice(idx, 1);
      showToast(t("toastRemovedWord", word));
    } else {
      state.savedWords.unshift(word);
      showToast(t("toastSavedWord", word));
    }
    saveState();
    updateStats();
    if (state.view === "wordbook") renderWordbook();
  }

  function toggleLearnedWord(word) {
    const idx = state.learnedWords.indexOf(word);
    if (idx >= 0) {
      state.learnedWords.splice(idx, 1);
      showToast(t("toastUnlearnedWord", word));
    } else {
      state.learnedWords.push(word);
      showToast(t("toastLearnedWord", word));
    }
    saveState();
    updateStats();
    if (state.view === "wordbook") renderWordbook();
  }

  // -------------------- AUTO-REPLY BOT --------------------
  function pickAutoReply(userText) {
    for (const r of AUTO_REPLIES) {
      if (r.keywords.some((kw) => userText.includes(kw))) return r;
    }
    return FALLBACK_REPLIES[Math.floor(Math.random() * FALLBACK_REPLIES.length)];
  }

  function scheduleBotReply(postId, userText) {
    setTimeout(() => {
      const tpl = pickAutoReply(userText);
      const replyObj = {
        id: `bot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        author: tpl.author,
        level: tpl.level,
        time: "刚刚",
        tokens: tokenizeChinese(tpl.text),
        pinyin: tpl.pinyin,
        english: tpl.english,
        es: tpl.es,
        note: tpl.note,
        noteEs: tpl.noteEs,
      };
      if (!state.userReplies[postId]) state.userReplies[postId] = [];
      state.userReplies[postId].push(replyObj);
      openReplies.add(postId);
      saveState();
      renderFeed();
      const author = PERSONAS[tpl.author];
      showToast(t("toastBotReplied", author.name));
    }, 950);
  }

  // -------------------- COMPOSER & REPLIES --------------------
  function publishUserPost() {
    const input = document.getElementById("composerInput");
    const text = input.value.trim();
    if (!text) {
      showToast(t("toastEmptyPost"));
      return;
    }

    const level = document.getElementById("composerLevel").value;
    const tokens = tokenizeChinese(text);
    const gloss = buildAutoGloss(tokens);
    const hashtags = text.match(/#[^\s#]+/g) || ["#每天学中文"];

    const newPost = {
      id: `user_${Date.now()}`,
      author: "user",
      level,
      category: "daily",
      time: "刚刚",
      timeEn: "just now",
      hashtags,
      tokens,
      pinyin: gloss.pinyin,
      english: gloss.meaning,
      note: t("customPostNote"),
      likes: 1,
      reposts: 0,
      replies: [],
    };

    state.userPosts.unshift(newPost);
    state.interactionsCount += 1;
    openReplies.add(newPost.id);
    input.value = "";
    const feedSec = document.getElementById("view-feed");
    if (feedSec) feedSec.classList.remove("mobile-composer-open");
    saveState();
    updateStats();
    renderFeed();
    renderRightSidebar();
    showToast(t("toastPostPublished"));
    scheduleBotReply(newPost.id, text);
  }

  function addUserReply(postId, text) {
    const clean = text.trim();
    if (!clean) return;
    const tokens = tokenizeChinese(clean);
    const gloss = buildAutoGloss(tokens);
    const replyObj = {
      id: `ur_${Date.now()}`,
      author: "user",
      level: "mixed",
      time: "刚刚",
      tokens,
      pinyin: gloss.pinyin,
      english: gloss.meaning,
      note: t("customReplyNote"),
    };
    if (!state.userReplies[postId]) state.userReplies[postId] = [];
    state.userReplies[postId].push(replyObj);
    state.interactionsCount += 1;
    openReplies.add(postId);
    saveState();
    updateStats();
    renderFeed();
    showToast(t("toastReplySent"));
    scheduleBotReply(postId, clean);
  }

  // -------------------- LANGUAGE SWITCHING --------------------
  function setLanguage(lang, announce) {
    const next = normalizeLang(lang);
    state.uiLang = next;
    saveState();
    applyStaticI18n();
    populateVoiceSelect();
    renderRightSidebar();
    renderFeed();
    if (state.view === "wordbook") renderWordbook();
    if (state.view === "slang") renderSlangFull();
    if (state.view === "grammar") renderGrammarFull();
    if (state.view === "quiz") nextQuizQuestion();
    else quizState.current = null; // regenerate quiz in new language when opened
    closeWordPopover();
    if (announce) showToast(t("toastLangSwitched"));
  }

  // -------------------- STATS & PREFERENCES --------------------
  function computeHsk1Coverage() {
    if (typeof OFFICIAL_HSK1_WORDS === "undefined") return { seen: 0, total: 300 };
    const learnedSet = new Set(state.learnedWords || []);
    const seen = OFFICIAL_HSK1_WORDS.filter((w) => learnedSet.has(w)).length;
    return { seen, total: OFFICIAL_HSK1_WORDS.length };
  }

  function updateStats() {
    document.getElementById("savedWordCount").textContent = state.savedWords.length;
    document.getElementById("statSaved").textContent = state.savedWords.length;
    document.getElementById("statUnderstood").textContent = state.understoodPosts.length;
    document.getElementById("statInteractions").textContent = state.interactionsCount;

    const cov = computeHsk1Coverage();
    const pct = `${Math.round((cov.seen / cov.total) * 100)}%`;
    const label = `${cov.seen} / ${cov.total}`;
    const countEl = document.getElementById("hsk1CoverageCount");
    const fillEl = document.getElementById("hsk1CoverageFill");
    if (countEl) countEl.textContent = label;
    if (fillEl) fillEl.style.width = pct;
    const mCountEl = document.getElementById("mobileHsk1CoverageCount");
    const mFillEl = document.getElementById("mobileHsk1CoverageFill");
    if (mCountEl) mCountEl.textContent = label;
    if (mFillEl) mFillEl.style.width = pct;
  }

  function applyPreferences() {
    document.documentElement.setAttribute("data-theme", state.darkMode ? "dark" : "light");
    document.body.classList.toggle("show-ruby", state.showRuby);
    document.getElementById("toggleRuby").checked = state.showRuby;
    document.getElementById("toggleTones").checked = state.toneColors;
    document.getElementById("toggleSlowAudio").checked = state.slowAudio;
    document.getElementById("toggleTheme").checked = state.darkMode;
    document.getElementById("toneLegend").hidden = !state.toneColors;
    const mobileRubyBtn = document.getElementById("mobileRubyBtn");
    if (mobileRubyBtn) mobileRubyBtn.classList.toggle("active", state.showRuby);
  }

  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${viewName}`));
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    if (viewName === "wordbook") renderWordbook();
    if (viewName === "quiz") {
      if (!quizState.current) nextQuizQuestion();
      else renderQuiz();
    }
    if (viewName === "slang") renderSlangFull();
    if (viewName === "grammar") renderGrammarFull();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // -------------------- EVENT BINDINGS --------------------
  function bindEvents() {
    // Nav switching
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });
    document.getElementById("brandHome").addEventListener("click", () => {
      clearAllFilters();
      switchView("feed");
    });
    document.getElementById("openAllSlangBtn").addEventListener("click", () => switchView("slang"));

    // Language selector (EN / ES only)
    document.getElementById("langSelector").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lang]");
      if (!btn || btn.dataset.lang === state.uiLang) return;
      setLanguage(btn.dataset.lang, true);
    });
    document.getElementById("mobileLangBtn").addEventListener("click", () => {
      setLanguage(state.uiLang === "es" ? "en" : "es", true);
    });

    // Study toggles
    document.getElementById("toggleRuby").addEventListener("change", (e) => {
      state.showRuby = e.target.checked;
      saveState();
      applyPreferences();
      renderFeed();
    });
    document.getElementById("toggleTones").addEventListener("change", (e) => {
      state.toneColors = e.target.checked;
      saveState();
      applyPreferences();
      renderFeed();
      if (state.view === "wordbook") renderWordbook();
    });
    document.getElementById("toggleSlowAudio").addEventListener("change", (e) => {
      state.slowAudio = e.target.checked;
      saveState();
      showToast(state.slowAudio ? t("toastSlowOn") : t("toastSlowOff"));
    });
    document.getElementById("voiceSelect").addEventListener("change", (e) => {
      state.selectedVoiceURI = e.target.value;
      saveState();
      const chosen = pickBestChineseVoice();
      showToast(chosen ? t("voiceSwitched", chosen.name) : t("voiceDefault"));
    });
    document.getElementById("previewVoiceBtn").addEventListener("click", (e) => {
      speakChinese("你好！今天天气很好，我们一起学习汉语吧！", e.currentTarget);
    });
    document.getElementById("toggleTheme").addEventListener("change", (e) => {
      state.darkMode = e.target.checked;
      saveState();
      applyPreferences();
    });

    // Mobile quick toggles
    document.getElementById("mobileRubyBtn").addEventListener("click", () => {
      state.showRuby = !state.showRuby;
      saveState();
      applyPreferences();
      renderFeed();
      showToast(state.showRuby ? t("toastRubyOn") : t("toastRubyOff"));
    });
    document.getElementById("mobileThemeBtn").addEventListener("click", () => {
      state.darkMode = !state.darkMode;
      saveState();
      applyPreferences();
    });
    document.getElementById("mobileControlsBtn").addEventListener("click", () => {
      document.body.classList.add("mobile-controls-open");
    });
    const closeMobileControls = () => document.body.classList.remove("mobile-controls-open");
    document.getElementById("closeMobileControlsBtn").addEventListener("click", closeMobileControls);
    document.getElementById("mobileDrawerBackdrop").addEventListener("click", closeMobileControls);

    document.getElementById("mobileFiltersToggle").addEventListener("click", () => {
      state.mobileFiltersCollapsed = !state.mobileFiltersCollapsed;
      saveState();
      updateMobileFiltersUI();
    });

    // Level & Category Filters
    document.getElementById("levelFilterBar").addEventListener("click", (e) => {
      const btn = e.target.closest(".level-pill");
      if (!btn) return;
      state.levelFilter = btn.dataset.level;
      visibleCount = PAGE_SIZE;
      syncFilterPills();
      renderFeed();
    });

    document.getElementById("categoryFilterBar").addEventListener("click", (e) => {
      const btn = e.target.closest(".cat-tab");
      if (!btn) return;
      state.catFilter = btn.dataset.cat;
      visibleCount = PAGE_SIZE;
      syncFilterPills();
      renderFeed();
    });

    document.getElementById("toggleHideUnderstood").addEventListener("click", () => {
      state.hideUnderstood = !state.hideUnderstood;
      visibleCount = PAGE_SIZE;
      saveState();
      updateFeedToolsUI();
      renderFeed();
      showToast(state.hideUnderstood ? t("toastHideReadOn") : t("toastHideReadOff"));
    });

    document.getElementById("shuffleFeedBtn").addEventListener("click", () => {
      if (shuffledOrderIds) {
        shuffledOrderIds = null;
        showToast(t("toastOrderReset"));
      } else {
        shuffledOrderIds = shuffle(getAllPosts().map((p) => p.id));
        showToast(t("toastShuffled"));
      }
      visibleCount = PAGE_SIZE;
      updateFeedToolsUI();
      renderFeed();
    });

    const openHsk1Wordbook = () => {
      state.wbTab = "hsk1";
      document.querySelectorAll("#wordbookTabs .cat-tab").forEach((el) => {
        el.classList.toggle("active", el.dataset.wbtab === "hsk1");
      });
      document.body.classList.remove("mobile-controls-open");
      switchView("wordbook");
    };
    document.getElementById("hsk1CoverageBtn").addEventListener("click", openHsk1Wordbook);
    const mobileCovBtn = document.getElementById("mobileHsk1CoverageBtn");
    if (mobileCovBtn) mobileCovBtn.addEventListener("click", openHsk1Wordbook);

    document.getElementById("clearFilterBtn").addEventListener("click", clearAllFilters);

    // Global & Mobile Search (synced)
    const onSearchInput = (val, otherId) => {
      state.searchQuery = val;
      visibleCount = PAGE_SIZE;
      const other = document.getElementById(otherId);
      if (other && other.value !== val) other.value = val;
      if (state.view !== "feed") switchView("feed");
      renderFeed();
    };
    document.getElementById("globalSearch").addEventListener("input", (e) => {
      onSearchInput(e.target.value, "mobileSearch");
    });
    const mobileSearchEl = document.getElementById("mobileSearch");
    if (mobileSearchEl) {
      mobileSearchEl.addEventListener("input", (e) => {
        onSearchInput(e.target.value, "globalSearch");
      });
    }

    // Mobile collapsible composer
    const mobileComposerTrigger = document.getElementById("mobileComposerTrigger");
    const closeMobileComposerBtn = document.getElementById("closeMobileComposerBtn");
    if (mobileComposerTrigger) {
      mobileComposerTrigger.addEventListener("click", () => {
        document.getElementById("view-feed").classList.add("mobile-composer-open");
        document.getElementById("composerInput").focus();
      });
    }
    if (closeMobileComposerBtn) {
      closeMobileComposerBtn.addEventListener("click", () => {
        document.getElementById("view-feed").classList.remove("mobile-composer-open");
      });
    }

    // Escape key closes word popover or mobile drawer
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeWordPopover();
        document.body.classList.remove("mobile-controls-open");
      }
    });

    // Composer chips & publish
    renderComposerChips();
    document.getElementById("composerChips").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-insert]");
      if (!chip) return;
      const box = document.getElementById("composerInput");
      box.value = (box.value ? box.value + " " : "") + chip.dataset.insert;
      box.focus();
    });
    document.getElementById("publishPostBtn").addEventListener("click", publishUserPost);

    // Wordbook tabs & search
    document.getElementById("wordbookTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-wbtab]");
      if (!btn) return;
      state.wbTab = btn.dataset.wbtab;
      document.querySelectorAll("#wordbookTabs .cat-tab").forEach((el) => {
        el.classList.toggle("active", el.dataset.wbtab === state.wbTab);
      });
      renderWordbook();
    });
    document.getElementById("wordbookSearch").addEventListener("input", (e) => {
      state.wbSearch = e.target.value;
      renderWordbook();
    });
    document.getElementById("wordbookSortBtn").addEventListener("click", () => {
      const order = ["default", "known", "unknown"];
      const next = order[(order.indexOf(state.wbSort || "default") + 1) % order.length];
      state.wbSort = next;
      saveState();
      updateWordbookSortUI();
      renderWordbook();
    });

    // Quiz mode & level tabs
    document.getElementById("quizModeTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-qmode]");
      if (!btn) return;
      state.quizMode = btn.dataset.qmode;
      document.querySelectorAll("#quizModeTabs .cat-tab").forEach((el) => {
        el.classList.toggle("active", el.dataset.qmode === state.quizMode);
      });
      nextQuizQuestion();
    });
    const quizLevelTabs = document.getElementById("quizLevelTabs");
    if (quizLevelTabs) {
      quizLevelTabs.querySelectorAll("[data-qlevel]").forEach((el) => {
        el.classList.toggle("active", el.dataset.qlevel === (state.quizLevel || "all"));
      });
      quizLevelTabs.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-qlevel]");
        if (!btn) return;
        state.quizLevel = btn.dataset.qlevel;
        saveState();
        quizLevelTabs.querySelectorAll("[data-qlevel]").forEach((el) => {
          el.classList.toggle("active", el.dataset.qlevel === state.quizLevel);
        });
        nextQuizQuestion();
      });
    }

    // Word Popover buttons
    document.getElementById("popClose").addEventListener("click", closeWordPopover);
    document.getElementById("popSpeak").addEventListener("click", () => {
      if (activePopoverWord) speakChinese(activePopoverWord);
    });
    document.getElementById("popSave").addEventListener("click", () => {
      if (!activePopoverWord) return;
      toggleSaveWord(activePopoverWord);
      const isSaved = state.savedWords.includes(activePopoverWord);
      const saveBtn = document.getElementById("popSave");
      saveBtn.textContent = isSaved ? t("popSaved") : t("popSave");
      saveBtn.classList.toggle("saved", isSaved);
    });
    document.getElementById("popLearned").addEventListener("click", () => {
      if (!activePopoverWord) return;
      toggleLearnedWord(activePopoverWord);
      const isLearned = state.learnedWords.includes(activePopoverWord);
      const learnedBtn = document.getElementById("popLearned");
      learnedBtn.textContent = isLearned ? t("wordGotItDone") : t("wordGotIt");
      learnedBtn.classList.toggle("learned", isLearned);
    });

    // Delegated clicks across the app
    document.addEventListener("click", (e) => {
      const pop = document.getElementById("wordPopover");
      if (!pop.hidden && !e.target.closest("#wordPopover") && !e.target.closest(".zh-word")) {
        closeWordPopover();
      }

      const wordEl = e.target.closest(".zh-word");
      if (wordEl) {
        e.stopPropagation();
        openWordPopover(wordEl.dataset.word, wordEl);
        return;
      }

      const transBtn = e.target.closest("[data-toggle-trans]");
      if (transBtn) {
        const id = transBtn.dataset.toggleTrans;
        if (expandedTranslations.has(id)) expandedTranslations.delete(id);
        else expandedTranslations.add(id);
        renderFeed();
        return;
      }

      const speakBtn = e.target.closest("[data-speak]");
      if (speakBtn) {
        speakChinese(speakBtn.dataset.speak, speakBtn);
        return;
      }

      const repBtn = e.target.closest("[data-toggle-replies]");
      if (repBtn) {
        const id = repBtn.dataset.toggleReplies;
        if (openReplies.has(id)) openReplies.delete(id);
        else openReplies.add(id);
        renderFeed();
        return;
      }

      const qrBtn = e.target.closest("[data-quick-reply-post]");
      if (qrBtn) {
        addUserReply(qrBtn.dataset.quickReplyPost, qrBtn.dataset.quickText);
        return;
      }

      const likeBtn = e.target.closest("[data-like]");
      if (likeBtn) {
        const id = likeBtn.dataset.like;
        const idx = state.likedPosts.indexOf(id);
        if (idx >= 0) state.likedPosts.splice(idx, 1);
        else state.likedPosts.push(id);
        saveState();
        renderFeed();
        return;
      }

      const bmBtn = e.target.closest("[data-bookmark]");
      if (bmBtn) {
        const id = bmBtn.dataset.bookmark;
        const idx = state.bookmarkedPosts.indexOf(id);
        if (idx >= 0) {
          state.bookmarkedPosts.splice(idx, 1);
          showToast(t("toastUnbookmarked"));
        } else {
          state.bookmarkedPosts.push(id);
          showToast(t("toastBookmarked"));
        }
        saveState();
        renderFeed();
        return;
      }

      const undBtn = e.target.closest("[data-understood]");
      if (undBtn) {
        const id = undBtn.dataset.understood;
        const idx = state.understoodPosts.indexOf(id);
        if (idx >= 0) state.understoodPosts.splice(idx, 1);
        else {
          state.understoodPosts.push(id);
          showToast(t("toastUnderstood"));
        }
        saveState();
        updateStats();
        renderFeed();
        return;
      }

      const pollBtn = e.target.closest("[data-poll-post]");
      if (pollBtn) {
        const postId = pollBtn.dataset.pollPost;
        const optId = pollBtn.dataset.pollOpt;
        if (!state.votedPolls[postId]) state.interactionsCount += 1;
        state.votedPolls[postId] = optId;
        saveState();
        updateStats();
        renderFeed();
        showToast(t("toastPollVoted"));
        return;
      }

      const tagBtn = e.target.closest("[data-hashtag]");
      if (tagBtn) {
        state.hashtagFilter = tagBtn.dataset.hashtag;
        state.authorFilter = null;
        if (state.view !== "feed") switchView("feed");
        renderFeed();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      const authorEl = e.target.closest("[data-author]");
      if (authorEl) {
        state.authorFilter = authorEl.dataset.author;
        state.hashtagFilter = null;
        if (state.view !== "feed") switchView("feed");
        renderFeed();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      const wbSaveBtn = e.target.closest("[data-toggle-save-word]");
      if (wbSaveBtn) {
        toggleSaveWord(wbSaveBtn.dataset.toggleSaveWord);
        return;
      }

      const wbLearnedBtn = e.target.closest("[data-toggle-learned-word]");
      if (wbLearnedBtn) {
        toggleLearnedWord(wbLearnedBtn.dataset.toggleLearnedWord);
        return;
      }
    });

    document.addEventListener("submit", (e) => {
      const form = e.target.closest("[data-reply-form]");
      if (!form) return;
      e.preventDefault();
      const input = form.querySelector("input");
      if (input && input.value.trim()) {
        addUserReply(form.dataset.replyForm, input.value);
      }
    });
  }

  // -------------------- INIT --------------------
  function init() {
    ALL_BUILTIN_POSTS = buildAllBuiltinPosts();
    applyPreferences();
    applyStaticI18n();
    updateStats();
    syncFilterPills();
    renderRightSidebar();
    renderFeed();
    bindEvents();

    if ("speechSynthesis" in window) {
      populateVoiceSelect();
      window.speechSynthesis.addEventListener("voiceschanged", populateVoiceSelect);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
