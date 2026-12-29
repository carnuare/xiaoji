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
    quizStatus: "all", // "all" | "unknown" | "known"
    quizRoundSize: 0, // 0 = endless, or 5 | 10 | 20
    wordStats: {}, // word -> { seen, correct, wrong, lastAt }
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
  let quizState = {
    screen: "home", // "home" | "setup" | "play"
    showHelp: false,
    score: 0,
    total: 0,
    current: null,
    answered: false,
    queue: [],
    roundTotal: 0,
    roundDone: 0,
    roundFirstTryCorrect: 0,
    retriedKeys: new Set(),
    activeWriter: null,
  };

  const QUIZ_MODES_META = [
    { id: "vocab", icon: "📝", nameKey: "quizTabVocab", descKey: "quizDescVocab", bg: "linear-gradient(135deg, #e0e7ff 0%, #c7d2fe 100%)", isWordMode: true },
    { id: "pinyin", icon: "⌨️", nameKey: "quizTabPinyin", descKey: "quizDescPinyin", bg: "linear-gradient(135deg, #fce7f3 0%, #fbcfe8 100%)", isWordMode: true },
    { id: "translate", icon: "💬", nameKey: "quizTabTranslate", descKey: "quizDescTranslate", bg: "linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)", isWordMode: true },
    { id: "write", icon: "✍️", nameKey: "quizTabWrite", descKey: "quizDescWrite", bg: "linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%)", isWordMode: true },
    { id: "listen", icon: "🔊", nameKey: "quizTabListen", descKey: "quizDescListen", bg: "linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%)", isWordMode: false },
    { id: "fill", icon: "✏️", nameKey: "quizTabFill", descKey: "quizDescFill", bg: "linear-gradient(135deg, #f3e8ff 0%, #e9d5ff 100%)", isWordMode: false },
  ];

  function getQuizModeMeta(id) {
    return QUIZ_MODES_META.find((m) => m.id === id) || QUIZ_MODES_META[0];
  }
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

  // -------------------- PINYIN PARSER, CONVERTER & GRADER --------------------
  const TONE_MARK_MAP = {
    a: ["a", "ā", "á", "ǎ", "à", "a"],
    e: ["e", "ē", "é", "ě", "è", "e"],
    i: ["i", "ī", "í", "ǐ", "ì", "i"],
    o: ["o", "ō", "ó", "ǒ", "ò", "o"],
    u: ["u", "ū", "ú", "ǔ", "ù", "u"],
    v: ["ü", "ǖ", "ǘ", "ǚ", "ǜ", "ü"],
  };

  const CHAR_TO_BASE_TONE = {};
  for (const [base, forms] of Object.entries(TONE_MARK_MAP)) {
    for (let tone = 1; tone <= 4; tone++) {
      CHAR_TO_BASE_TONE[forms[tone]] = [base, tone];
    }
  }
  CHAR_TO_BASE_TONE["ü"] = ["v", 0];

  // Valid Mandarin base syllables (using "v" for ü) sorted longest-first for greedy parsing
  const MANDARIN_SYLLABLES = [
    "zhuang","chuang","shuang","zhang","chang","shang","zheng","cheng","sheng","zhong","chong","zhuan","chuan","shuan","zhao","chao","shao","zhou","chou","shou","zhai","chai","shai","zhei","shei","zhan","chan","shan","zhen","chen","shen","zhua","shua","zhuo","chuo","shuo","zhui","chui","shui","zhun","chun","shun","liang","niang","jiang","qiang","xiang","guang","kuang","huang","xiong","jiong","qiong",
    "bang","pang","mang","fang","dang","tang","nang","lang","gang","kang","hang","zang","cang","sang","rang","yang","wang","beng","peng","meng","feng","deng","teng","neng","leng","geng","keng","heng","zeng","ceng","seng","reng","ying","bing","ping","ming","ding","ting","ning","ling","jing","qing","xing","dong","tong","nong","long","gong","kong","hong","zong","cong","song","rong","yong",
    "bian","pian","mian","dian","tian","nian","lian","jian","qian","xian","biao","piao","miao","diao","tiao","niao","liao","jiao","qiao","xiao","duan","tuan","nuan","luan","guan","kuan","huan","zuan","cuan","suan","ruan","juan","quan","xuan","yuan","guai","kuai","huai","diao","tiao","zhan","zhao","zhen","zhui","zhun","zhuo",
    "bai","pai","mai","dai","tai","nai","lai","gai","kai","hai","zai","cai","sai","bei","pei","mei","fei","dei","nei","lei","gei","kei","hei","zei","bao","pao","mao","dao","tao","nao","lao","gao","kao","hao","zao","cao","sao","rao","yao","pou","mou","fou","dou","tou","nou","lou","gou","kou","hou","zou","cou","sou","rou","you",
    "ban","pan","man","fan","dan","tan","nan","lan","gan","kan","han","zan","can","san","ran","yan","wan","ben","pen","men","fen","den","nen","gen","ken","hen","zen","cen","sen","ren","wen","bin","pin","min","nin","lin","jin","qin","xin","yin","bie","pie","mie","die","tie","nie","lie","jie","qie","xie","yue","nve","lve","jue","que","xue",
    "dia","lia","jia","qia","xia","gua","kua","hua","duo","tuo","nuo","luo","guo","kuo","huo","zuo","cuo","suo","ruo","dui","tui","gui","kui","hui","zui","cui","sui","rui","dun","tun","lun","gun","kun","hun","zun","cun","sun","run","jun","qun","xun","yun","diu","niu","liu","jiu","qiu","xiu","ang","eng","ing","ong","zhi","chi","shi","zha","cha","sha","zhe","che","she","zhu","chu","shu",
    "ba","pa","ma","fa","da","ta","na","la","ga","ka","ha","za","ca","sa","ya","wa","bo","po","mo","fo","lo","yo","wo","me","de","te","ne","le","ge","ke","he","ze","ce","se","re","ye","bi","pi","mi","di","ti","ni","li","ji","qi","xi","zi","ci","si","ri","yi","bu","pu","mu","fu","du","tu","nu","lu","gu","ku","hu","zu","cu","su","ru","ju","qu","xu","yu","wu","nv","lv",
    "ai","ei","ao","ou","an","en","er","a","o","e","r"
  ];
  const MANDARIN_SYL_SET = new Set(MANDARIN_SYLLABLES);

  function applyToneToSyllable(rawSyl, tone) {
    let s = rawSyl.toLowerCase();
    if (!tone || tone === 5) return s.replace(/v/g, "ü");
    // Determine vowel index per standard Pinyin rules: a/e -> o in ou -> last vowel
    let idx = s.indexOf("a");
    if (idx < 0) idx = s.indexOf("e");
    if (idx < 0 && s.includes("ou")) idx = s.indexOf("o");
    if (idx < 0) {
      for (let i = s.length - 1; i >= 0; i--) {
        if ("iouv".includes(s[i])) {
          idx = i;
          break;
        }
      }
    }
    if (idx < 0) return s.replace(/v/g, "ü");
    const ch = s[idx];
    const marked = (TONE_MARK_MAP[ch] && TONE_MARK_MAP[ch][tone]) || ch;
    return (s.slice(0, idx) + marked + s.slice(idx + 1)).replace(/v/g, "ü");
  }

  function numberedPinyinToDisplay(raw) {
    const clean = String(raw || "").trim();
    if (!clean) return "";
    // Replace any letters followed by a tone digit 1-5 (and optional erhua 'r' like dian3r)
    return clean.replace(/([a-zA-ZüÜ]+)([1-5])(r(?![a-zA-Z]))?/g, (_, letters, digit, erhua = "") => {
      const lower = letters.toLowerCase().replace(/ü/g, "v");
      const tone = Number(digit);
      if (MANDARIN_SYL_SET.has(lower) || (lower.endsWith("r") && lower.length > 1 && MANDARIN_SYL_SET.has(lower.slice(0, -1)))) {
        return applyToneToSyllable(lower, tone) + erhua;
      }
      for (let cut = 1; cut < lower.length; cut++) {
        const suffix = lower.slice(cut);
        if (MANDARIN_SYL_SET.has(suffix) || (suffix.endsWith("r") && suffix.length > 1 && MANDARIN_SYL_SET.has(suffix.slice(0, -1)))) {
          return lower.slice(0, cut).replace(/v/g, "ü") + applyToneToSyllable(suffix, tone) + erhua;
        }
      }
      return applyToneToSyllable(lower, tone) + erhua;
    }).replace(/v/g, "ü").replace(/V/g, "Ü");
  }

  function parsePinyinSyllables(raw) {
    // Convert tone marks into base letters + tone array while preserving explicit boundaries
    const str = String(raw || "").trim().toLowerCase();
    if (!str) return [];

    // First split by explicit separators (spaces, apostrophes, hyphens)
    const chunks = str.split(/[\s'\-’]+/).filter(Boolean);
    const units = [];

    for (const chunk of chunks) {
      // Sub-split inside a chunk if digits 1-5 appear mid-chunk (e.g. "tian1qi4", "yi4dian3r")
      const subParts = chunk.match(/[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+(?:[1-5]r?(?![a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ])|[1-5])?/g) || [];
      for (const part of subParts) {
        let digitTone = 0;
        let letters = part;
        const mDigit = part.match(/^(.+?)([1-5])(r?)$/);
        if (mDigit) {
          letters = mDigit[1] + (mDigit[3] || "");
          digitTone = Number(mDigit[2]);
        }

        // Scan letters into base + per-char tone marks
        const chars = Array.from(letters);
        let baseStr = "";
        const charTones = [];
        for (const ch of chars) {
          if (CHAR_TO_BASE_TONE[ch]) {
            baseStr += CHAR_TO_BASE_TONE[ch][0];
            charTones.push(CHAR_TO_BASE_TONE[ch][1]);
          } else {
            baseStr += ch;
            charTones.push(0);
          }
        }

        // Greedy split into Mandarin syllables (handling erhua 'r' attached to previous syllable)
        let i = 0;
        const localUnits = [];
        while (i < baseStr.length) {
          let matched = null;
          for (let len = Math.min(6, baseStr.length - i); len >= 1; len--) {
            const cand = baseStr.slice(i, i + len);
            if (MANDARIN_SYL_SET.has(cand)) {
              // Avoid splitting "tian" as "ti"+"an" or "gongan" badly: lookahead check
              const rem = baseStr.slice(i + len);
              if (rem.length === 0 || startsWithValidSyllable(rem)) {
                matched = cand;
                break;
              }
            }
          }
          if (!matched) {
            matched = baseStr.slice(i);
          }
          // Check trailing erhua 'r' (e.g. dianr, nar, wanr, tiaor, huir, hair)
          let end = i + matched.length;
          if (end < baseStr.length && baseStr[end] === "r" && matched !== "er") {
            const afterR = baseStr.slice(end + 1);
            if (afterR.length === 0 || startsWithValidSyllable(afterR)) {
              matched += "r";
              end += 1;
            }
          }
          let tone = 5;
          for (let k = i; k < end; k++) {
            if (charTones[k] > 0) {
              tone = charTones[k];
              break;
            }
          }
          localUnits.push({ base: matched, tone });
          i = end;
        }
        // Apply trailing digitTone to the last syllable of this sub-part
        if (digitTone > 0 && localUnits.length) {
          localUnits[localUnits.length - 1].tone = digitTone;
        }
        units.push(...localUnits);
      }
    }
    return units;
  }

  function startsWithValidSyllable(s) {
    if (!s) return true;
    for (let len = Math.min(6, s.length); len >= 1; len--) {
      if (MANDARIN_SYL_SET.has(s.slice(0, len))) return true;
    }
    return false;
  }

  function matchPinyinAlternative(userUnits, targetUnits, targetHanzi) {
    if (!userUnits.length || !targetUnits.length) return "wrong";
    const userBase = userUnits.map((u) => u.base).join("");
    const targetBase = targetUnits.map((u) => u.base).join("");
    if (userBase !== targetBase) return "wrong";
    if (userUnits.length !== targetUnits.length) return "tone_mismatch";

    const hanziChars = Array.from(targetHanzi || "");
    for (let i = 0; i < targetUnits.length; i++) {
      const ut = userUnits[i].tone;
      const tt = targetUnits[i].tone;
      if (ut === tt) continue;
      // Allow standard sandhi flexibility on 一 (1/2/4) and 不 (4/2)
      const ch = hanziChars[i];
      if (ch === "一" && [1, 2, 4].includes(ut) && [1, 2, 4].includes(tt)) continue;
      if (ch === "不" && [2, 4].includes(ut) && [2, 4].includes(tt)) continue;
      return "tone_mismatch";
    }
    return "exact";
  }

  function gradePinyinAgainstWord(userInput, targetWord) {
    const entry = LEXICON[targetWord];
    if (!entry) return "wrong";
    const userUnits = parsePinyinSyllables(userInput);
    if (!userUnits.length) return "wrong";

    const alts = entry[0].split("/").map((s) => s.trim()).filter(Boolean);
    let best = "wrong";
    for (const alt of alts) {
      const res = matchPinyinAlternative(userUnits, parsePinyinSyllables(alt), targetWord);
      if (res === "exact") return "exact";
      if (res === "tone_mismatch") best = "tone_mismatch";
    }
    return best;
  }

  // Curated synonym groups so Translate -> 中文 accepts natural HSK 1/2 equivalents
  const SYNONYM_GROUPS = [
    ["哪儿", "哪里"],
    ["这儿", "这里"],
    ["那儿", "那里"],
    ["星期天", "星期日"],
    ["二", "两"],
    ["块", "元"],
    ["饭店", "饭馆"],
    ["外", "外边", "外面"],
    ["面条", "面条儿"],
    ["公共汽车", "公交车"],
    ["帮", "帮忙", "帮助"],
    ["但", "但是"],
    ["忘", "忘记"],
    ["睡", "睡觉"],
    ["学", "学习"],
    ["游", "游泳"],
    ["跑", "跑步"],
    ["汉语", "中文"],
    ["真", "真的"],
    ["高兴", "开心", "快乐"],
    ["说", "说话"],
    ["对不起", "不好意思"],
    ["没关系", "没事"],
    ["走", "走路"],
    ["考", "考试"],
    ["名字", "姓名"],
    ["孩子", "小朋友", "小孩儿"],
    ["商店", "店"],
    ["些", "一些", "有的", "有些"],
    ["前面", "前"],
    ["后面", "后"],
    ["下面", "下"],
    ["上面", "上"],
    ["里面", "里"],
    ["他", "她", "它"],
    ["他们", "她们", "它们"],
    ["做", "做饭"],
    ["米饭", "饭"],
    ["分钟", "分"],
    ["电话", "打电话"],
  ];

  function getValidSynonyms(targetWord) {
    const set = new Set([targetWord]);
    for (const grp of SYNONYM_GROUPS) {
      if (grp.includes(targetWord)) {
        grp.forEach((w) => {
          if (LEXICON[w]) set.add(w);
        });
      }
    }
    return [...set];
  }

  function gradeTranslateInput(userInput, targetWord) {
    const clean = String(userInput || "").trim().replace(/[。！？!?,，.\s]+$/g, "");
    if (!clean) return { status: "wrong" };
    const candidates = getValidSynonyms(targetWord);

    // 1. Direct Hanzi match (ignoring spaces)
    const compact = clean.replace(/\s+/g, "");
    for (const cand of candidates) {
      if (compact === cand) return { status: "exact", matched: cand };
    }

    // 2. Pinyin + tone match against any valid synonym
    let best = { status: "wrong" };
    for (const cand of candidates) {
      const res = gradePinyinAgainstWord(clean, cand);
      if (res === "exact") return { status: "exact", matched: cand };
      if (res === "tone_mismatch") best = { status: "tone_mismatch", matched: cand };
    }
    return best;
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

  function recordWordAttempt(word, isCorrect) {
    if (!word || !LEXICON[word]) return;
    if (!state.wordStats) state.wordStats = {};
    const prev = state.wordStats[word] || { seen: 0, correct: 0, wrong: 0, lastAt: 0 };
    state.wordStats[word] = {
      seen: prev.seen + 1,
      correct: prev.correct + (isCorrect ? 1 : 0),
      wrong: prev.wrong + (isCorrect ? 0 : 1),
      lastAt: Date.now(),
    };
    saveState();
  }

  function rankWordsBySRS(words) {
    const stats = state.wordStats || {};
    const now = Date.now();
    // Higher score = should be practiced sooner (missed > unseen > oldest) + gentle randomness
    return [...words]
      .map((w) => {
        const s = stats[w];
        let priority = Math.random() * 18;
        if (!s) {
          priority += 40;
        } else {
          const hrsSince = Math.min(72, (now - (s.lastAt || 0)) / 3600000);
          const missRate = s.seen ? (s.wrong / s.seen) * 55 : 0;
          priority += missRate + hrsSince * 0.6;
        }
        return { w, priority };
      })
      .sort((a, b) => b.priority - a.priority)
      .map((x) => x.w);
  }

  function getQuizWordPool(mode) {
    const qLevel = state.quizLevel || "all";
    const qStatus = state.quizStatus || "all";
    const learnedSet = new Set(state.learnedWords || []);

    let pool = [];
    if (qLevel === "hsk1") {
      pool = OFFICIAL_HSK1_WORDS.filter((w) => LEXICON[w]);
    } else if (qLevel === "hsk2") {
      pool = OFFICIAL_HSK2_WORDS.filter((w) => LEXICON[w]);
    } else if (qLevel === "slang") {
      pool = Object.keys(VOCAB_SLANG).filter((w) => LEXICON[w]);
    } else if (qLevel === "saved") {
      pool = state.savedWords.filter((w) => LEXICON[w]);
      if (!pool.length) return { pool: [], emptyReason: "saved" };
    } else {
      pool = [
        ...OFFICIAL_HSK1_WORDS,
        ...OFFICIAL_HSK2_WORDS,
        ...Object.keys(VOCAB_SLANG),
      ].filter((w, i, arr) => LEXICON[w] && arr.indexOf(w) === i);
    }

    if (qStatus === "known") {
      pool = pool.filter((w) => learnedSet.has(w));
      if (!pool.length) return { pool: [], emptyReason: "known" };
    } else if (qStatus === "unknown") {
      pool = pool.filter((w) => !learnedSet.has(w));
      if (!pool.length) return { pool: [], emptyReason: "unknown" };
    }

    // Writing mode strictly needs pure Hanzi characters (no digits like 666/555)
    if (mode === "write") {
      pool = pool.filter((w) => /^[\u4e00-\u9fff]+$/.test(w));
      if (!pool.length) return { pool: [], emptyReason: "generic" };
    }

    return { pool, emptyReason: null };
  }

  function getListenOrFillPoolCount(mode) {
    const qLevel = state.quizLevel || "all";
    if (mode === "listen") {
      const allPosts = ALL_BUILTIN_POSTS;
      if (qLevel === "hsk1") return allPosts.filter((p) => p.level === "hsk1").length;
      if (qLevel === "hsk2") return allPosts.filter((p) => p.level === "hsk2").length;
      if (qLevel === "slang") return allPosts.filter((p) => p.level === "mixed").length;
      if (qLevel === "saved") return state.savedWords.length ? allPosts.length : 0;
      return allPosts.length;
    }
    let indices = FILL_QUIZ.map((_, i) => i);
    if (qLevel === "hsk1") indices = indices.filter((i) => FILL_QUIZ[i].level === "HSK 1");
    else if (qLevel === "hsk2") indices = indices.filter((i) => FILL_QUIZ[i].level === "HSK 2");
    else if (qLevel === "saved") return state.savedWords.length ? indices.length : 0;
    return indices.length;
  }

  function renderQuizHome() {
    const container = document.getElementById("quizContainer");
    const tilesHtml = QUIZ_MODES_META.map(
      (m) => `
      <button type="button" class="quiz-app-tile" data-pick-quiz="${m.id}">
        <div class="quiz-app-icon" style="background: ${m.bg}">${m.icon}</div>
        <div class="quiz-app-name">${escapeHtml(t(m.nameKey))}</div>
        <div class="quiz-app-desc">${escapeHtml(t(m.descKey))}</div>
      </button>`
    ).join("");

    container.innerHTML = `
      <p class="quiz-home-sub">${escapeHtml(t("quizHomeSub"))}</p>
      <div class="quiz-app-grid">${tilesHtml}</div>`;

    container.querySelectorAll("[data-pick-quiz]").forEach((tile) => {
      tile.addEventListener("click", () => {
        state.quizMode = tile.dataset.pickQuiz;
        saveState();
        quizState.screen = "setup";
        quizState.showHelp = false;
        renderQuiz();
      });
    });
  }

  function renderQuizSetup() {
    const container = document.getElementById("quizContainer");
    const meta = getQuizModeMeta(state.quizMode);
    const qLevel = state.quizLevel || "all";
    const qStatus = state.quizStatus || "all";
    const qRound = Number(state.quizRoundSize) || 0;

    let count = 0;
    let emptyReason = null;
    if (meta.isWordMode) {
      const res = getQuizWordPool(meta.id);
      count = res.pool.length;
      emptyReason = res.emptyReason;
    } else {
      count = getListenOrFillPoolCount(meta.id);
      if (count === 0) emptyReason = qLevel === "saved" ? "saved" : "generic";
    }

    const levelOptions = [
      { id: "all", label: t("quizLvlAll"), cls: "" },
      { id: "hsk1", label: "HSK 1", cls: "hsk1" },
      { id: "hsk2", label: "HSK 2", cls: "hsk2" },
      { id: "slang", label: t("quizLvlSlang"), cls: "mixed" },
      { id: "saved", label: t("quizLvlSaved"), cls: "mixed" },
    ];

    const statusOptions = [
      { id: "all", label: t("quizStatusAll") },
      { id: "unknown", label: t("quizStatusUnknown") },
      { id: "known", label: t("quizStatusKnown") },
    ];

    const roundOptions = [
      { val: 0, label: t("quizRoundEndless") },
      { val: 5, label: t("quizRound5") },
      { val: 10, label: t("quizRound10") },
      { val: 20, label: t("quizRound20") },
    ];

    const readyText =
      count > 0
        ? meta.isWordMode
          ? t("quizWordsReady", count)
          : t("quizItemsReady", count)
        : emptyReason === "saved"
          ? t("quizSavedEmpty")
          : emptyReason === "known"
            ? t("quizPoolEmptyKnown")
            : emptyReason === "unknown"
              ? t("quizPoolEmptyUnknown")
              : t("quizPoolEmptyGeneric");

    container.innerHTML = `
      <div class="quiz-topbar">
        <button type="button" class="quiz-back-btn" id="quizBackHomeBtn">${escapeHtml(t("quizBackHome"))}</button>
        <div class="quiz-topbar-title"><span>${meta.icon}</span><span>${escapeHtml(t(meta.nameKey))}</span></div>
        <span style="width:68px"></span>
      </div>
      <div class="quiz-setup-card">
        <div class="quiz-setup-group">
          <div class="quiz-setup-label">${escapeHtml(t("quizSetupSetLabel"))}</div>
          <div class="quiz-setup-pills">
            ${levelOptions
              .map(
                (o) =>
                  `<button type="button" class="level-pill ${o.cls} ${qLevel === o.id ? "active" : ""}" data-setup-level="${o.id}">${escapeHtml(o.label)}</button>`
              )
              .join("")}
          </div>
        </div>

        ${
          meta.isWordMode
            ? `
        <div class="quiz-setup-group">
          <div class="quiz-setup-label">${escapeHtml(t("quizSetupStatusLabel"))}</div>
          <div class="quiz-setup-pills">
            ${statusOptions
              .map(
                (o) =>
                  `<button type="button" class="tool-chip ${qStatus === o.id ? "active" : ""}" data-setup-status="${o.id}">${escapeHtml(o.label)}</button>`
              )
              .join("")}
          </div>
        </div>

        <div class="quiz-setup-group">
          <div class="quiz-setup-label">${escapeHtml(t("quizSetupRoundLabel"))}</div>
          <div class="quiz-setup-pills">
            ${roundOptions
              .map(
                (o) =>
                  `<button type="button" class="tool-chip ${qRound === o.val ? "active" : ""}" data-setup-round="${o.val}">${escapeHtml(o.label)}</button>`
              )
              .join("")}
          </div>
        </div>`
            : ""
        }

        <div class="quiz-setup-footer">
          <span class="quiz-ready-count ${count === 0 ? "is-empty" : ""}">${escapeHtml(readyText)}</span>
          <button type="button" class="btn-primary quiz-start-btn" id="quizStartBtn" ${count === 0 ? "disabled" : ""}>${escapeHtml(t("quizStartBtn"))}</button>
        </div>
      </div>`;

    document.getElementById("quizBackHomeBtn").addEventListener("click", () => {
      quizState.screen = "home";
      renderQuiz();
    });
    container.querySelectorAll("[data-setup-level]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.quizLevel = btn.dataset.setupLevel;
        saveState();
        renderQuizSetup();
      });
    });
    container.querySelectorAll("[data-setup-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.quizStatus = btn.dataset.setupStatus;
        saveState();
        renderQuizSetup();
      });
    });
    container.querySelectorAll("[data-setup-round]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.quizRoundSize = Number(btn.dataset.setupRound) || 0;
        saveState();
        renderQuizSetup();
      });
    });
    const startBtn = document.getElementById("quizStartBtn");
    if (startBtn) {
      startBtn.addEventListener("click", () => {
        quizState.screen = "play";
        startQuizSession();
      });
    }
  }

  function startQuizSession() {
    quizState.screen = "play";
    quizState.showHelp = false;
    quizState.score = 0;
    quizState.total = 0;
    quizState.answered = false;
    quizState.roundDone = 0;
    quizState.roundFirstTryCorrect = 0;
    quizState.retriedKeys = new Set();
    quizState.queue = [];
    quizState.roundTotal = 0;
    quizState.current = null;
    quizState.activeWriter = null;

    const mode = state.quizMode;
    const isWordMode = ["vocab", "pinyin", "translate", "write"].includes(mode);
    if (isWordMode) {
      const { pool, emptyReason } = getQuizWordPool(mode);
      if (!pool.length) {
        quizState.current = { empty: true, emptyReason };
        renderQuiz();
        return;
      }
      const ranked = rankWordsBySRS(pool);
      const roundSize = Number(state.quizRoundSize) || 0;
      if (roundSize > 0) {
        quizState.queue = ranked.slice(0, Math.min(roundSize, ranked.length));
        quizState.roundTotal = quizState.queue.length;
      } else {
        quizState.queue = ranked;
        quizState.roundTotal = 0; // endless
      }
    }
    nextQuizQuestion();
  }

  function buildWordQuestion(mode, target) {
    const entry = LEXICON[target];
    const [pinyin, _en, _es, level] = entry;
    const meaning = getLexiconMeaning(target);

    if (mode === "vocab") {
      const allPool = Object.keys(LEXICON).filter((w) => [1, 2, "slang"].includes(LEXICON[w][3]) && w.length <= 4);
      const { pool } = getQuizWordPool("vocab");
      const distractorPool = pool.length >= 4 ? pool : allPool;
      const distractors = shuffle(distractorPool.filter((w) => w !== target)).slice(0, 3);
      return {
        mode,
        word: target,
        level,
        prompt: target,
        speakText: target,
        sub: t("quizVocabSub"),
        answerKey: target,
        explain: `${target} (${pinyin}) = ${meaning}`,
        options: shuffle([target, ...distractors]).map((w) => ({
          key: w,
          label: getLexiconMeaning(w),
        })),
      };
    }

    if (mode === "pinyin") {
      return {
        mode,
        word: target,
        level,
        prompt: target,
        speakText: target,
        sub: t("quizPinyinSub"),
        pinyin,
        meaning,
        explain: `${target} (${pinyin}) = ${meaning}`,
        nudgeUsed: false,
      };
    }

    if (mode === "translate") {
      const charCount = Array.from(target).length;
      return {
        mode,
        word: target,
        level,
        prompt: meaning,
        speakText: target,
        sub: t("quizTranslateSub"),
        charCount,
        pinyin,
        meaning,
        explain: `${target} (${pinyin}) = ${meaning}`,
        nudgeUsed: false,
      };
    }

    // write mode
    const chars = Array.from(target);
    return {
      mode: "write",
      word: target,
      chars,
      charIdx: 0,
      mistakesTotal: 0,
      showOutline: false,
      level,
      prompt: meaning,
      speakText: target,
      sub: t("quizWriteSub"),
      pinyin,
      meaning,
      explain: `${target} (${pinyin}) = ${meaning}`,
    };
  }

  function requeueMissedWord(word) {
    if (!word) return;
    quizState.retriedKeys.add(word);
    // Avoid stacking duplicates and space missed words well apart (8–12 cards later)
    if (quizState.queue.includes(word)) return;
    const offset = 8 + Math.floor(Math.random() * 5);
    const insertAt = Math.min(quizState.queue.length, offset);
    quizState.queue.splice(insertAt, 0, word);
  }

  function skipQuizQuestion() {
    if (quizState.answered) return;
    if (quizState.roundTotal > 0) {
      quizState.roundDone += 1;
    }
    nextQuizQuestion();
  }

  function nextQuizQuestion() {
    quizState.answered = false;
    quizState.activeWriter = null;
    const mode = state.quizMode;
    const qLevel = state.quizLevel || "all";
    const isWordMode = ["vocab", "pinyin", "translate", "write"].includes(mode);

    if (isWordMode) {
      if (quizState.roundTotal > 0 && quizState.queue.length === 0) {
        quizState.current = { roundComplete: true };
        renderQuiz();
        return;
      }
      if (quizState.queue.length === 0) {
        // Endless mode refill
        const { pool, emptyReason } = getQuizWordPool(mode);
        if (!pool.length) {
          quizState.current = { empty: true, emptyReason };
          renderQuiz();
          return;
        }
        quizState.queue = rankWordsBySRS(pool);
      }
      const nextWord = quizState.queue.shift();
      quizState.current = buildWordQuestion(mode, nextWord);
      renderQuiz();
      return;
    }

    if (mode === "listen") {
      const allPosts = ALL_BUILTIN_POSTS;
      let pool = allPosts;
      if (qLevel === "hsk1") {
        pool = allPosts.filter((p) => p.level === "hsk1");
      } else if (qLevel === "hsk2") {
        pool = allPosts.filter((p) => p.level === "hsk2");
      } else if (qLevel === "slang") {
        pool = allPosts.filter((p) => p.level === "mixed");
      } else if (qLevel === "saved") {
        if (!state.savedWords.length) {
          quizState.current = { empty: true, emptyReason: "saved" };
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
      quizState.current = {
        mode,
        level: target.level,
        prompt: "",
        speakText: rawText,
        sub: t("quizListenSub"),
        answerKey: target.id,
        explain: `${rawText} — ${target.pinyin}`,
        options: shuffle([target, ...distractors]).map((p) => ({
          key: p.id,
          label: getPostLocalized(p).meaning,
        })),
      };
    } else {
      let indices = FILL_QUIZ.map((_, i) => i);
      if (qLevel === "hsk1") {
        indices = indices.filter((i) => FILL_QUIZ[i].level === "HSK 1");
      } else if (qLevel === "hsk2") {
        indices = indices.filter((i) => FILL_QUIZ[i].level === "HSK 2");
      } else if (qLevel === "saved") {
        if (!state.savedWords.length) {
          quizState.current = { empty: true, emptyReason: "saved" };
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

  function renderQuizWordActionsHtml(word, includeSpeak) {
    if (!word || !LEXICON[word]) return "";
    const isSaved = state.savedWords.includes(word);
    const isLearned = state.learnedWords.includes(word);
    return `
      <div class="quiz-feedback-actions">
        ${includeSpeak ? `<button type="button" class="mini-btn" data-speak="${escapeHtml(word)}">${escapeHtml(t("popSpeak"))}</button>` : ""}
        <button type="button" class="mini-btn ${isLearned ? "learned" : ""}" id="quizMarkLearnedBtn">${escapeHtml(isLearned ? t("wordGotItDone") : t("wordGotIt"))}</button>
        <button type="button" class="mini-btn ${isSaved ? "active" : ""}" id="quizMarkSavedBtn">${escapeHtml(isSaved ? t("popSaved") : t("popSave"))}</button>
      </div>`;
  }

  function bindQuizFeedbackButtons(word) {
    const nextBtn = document.getElementById("quizNextBtn");
    if (nextBtn) nextBtn.addEventListener("click", nextQuizQuestion);

    const learnedBtn = document.getElementById("quizMarkLearnedBtn");
    if (learnedBtn && word) {
      learnedBtn.addEventListener("click", () => {
        toggleLearnedWord(word);
        const nowLearned = state.learnedWords.includes(word);
        learnedBtn.textContent = nowLearned ? t("wordGotItDone") : t("wordGotIt");
        learnedBtn.classList.toggle("learned", nowLearned);
      });
    }

    const savedBtn = document.getElementById("quizMarkSavedBtn");
    if (savedBtn && word) {
      savedBtn.addEventListener("click", () => {
        toggleSaveWord(word);
        const nowSaved = state.savedWords.includes(word);
        savedBtn.textContent = nowSaved ? t("popSaved") : t("popSave");
        savedBtn.classList.toggle("active", nowSaved);
      });
    }
  }

  function formatQuizMetaRight() {
    return quizState.roundTotal > 0
      ? `${t("quizRoundProgress", Math.min(quizState.roundDone + 1, quizState.roundTotal), quizState.roundTotal)} · ${t("quizScore")}: ${quizState.score}/${quizState.total}`
      : `${t("quizScore")}: ${quizState.score} / ${quizState.total}`;
  }

  function finalizeQuizResult(q, isCorrect, extraLine) {
    quizState.answered = true;
    quizState.total += 1;
    if (isCorrect) quizState.score += 1;

    if (q.word) {
      recordWordAttempt(q.word, isCorrect);
      const wasRetry = quizState.retriedKeys.has(q.word);
      if (isCorrect) {
        if (quizState.roundTotal > 0) {
          quizState.roundDone += 1;
          if (!wasRetry) quizState.roundFirstTryCorrect += 1;
        }
      } else {
        requeueMissedWord(q.word);
      }
    }

    // Update top-right score & progress bar immediately
    const metaRightEl = document.getElementById("quizMetaRight");
    if (metaRightEl) metaRightEl.textContent = formatQuizMetaRight();
    const barFillEl = document.querySelector(".quiz-round-bar-fill");
    if (barFillEl && quizState.roundTotal > 0) {
      barFillEl.style.width = `${Math.round((quizState.roundDone / quizState.roundTotal) * 100)}%`;
    }

    // Hide subtle skip/reveal links once answered to keep the card clean
    const subtleRow = document.getElementById("quizSubtleRow");
    if (subtleRow) subtleRow.hidden = true;

    // In Write mode, auto-reveal the Pinyin badge up top next to Listen
    if (q.mode === "write") {
      const pyBtn = document.getElementById("quizWritePinyinBtn");
      const pyBadge = document.getElementById("quizWritePinyinBadge");
      if (pyBtn) pyBtn.hidden = true;
      if (pyBadge) pyBadge.hidden = false;
    }

    speakChinese(q.speakText);

    // Keep feedback concise without repeating info already visible on the card
    let detailLine = "";
    if (q.mode === "pinyin") detailLine = `${q.pinyin} — ${q.meaning}`;
    else if (q.mode === "translate") detailLine = `${q.word} (${q.pinyin})`;
    else if (q.mode === "vocab") detailLine = q.pinyin || (LEXICON[q.word] ? LEXICON[q.word][0] : "");
    else if (q.mode !== "write") detailLine = q.explain || "";

    const includeSpeak = q.mode !== "write" && q.mode !== "pinyin";

    const area = document.getElementById("quizFeedbackArea");
    if (!area) return;
    area.innerHTML = `
      <div class="quiz-feedback">
        <div>
          <div class="quiz-feedback-status">
            <strong>${escapeHtml(isCorrect ? t("quizCorrect") : t("quizWrong"))}</strong>
            ${extraLine ? `<span class="quiz-feedback-note">${escapeHtml(extraLine)}</span>` : ""}
          </div>
          ${detailLine ? `<div class="quiz-feedback-detail">${escapeHtml(detailLine)}</div>` : ""}
          ${renderQuizWordActionsHtml(q.word, includeSpeak)}
        </div>
        <button class="btn-primary" id="quizNextBtn">${escapeHtml(t("quizNext"))}</button>
      </div>`;

    bindQuizFeedbackButtons(q.word);
    const nextBtn = document.getElementById("quizNextBtn");
    if (nextBtn) nextBtn.focus();
  }

  function mountWriteCharacter(q) {
    const ch = q.chars[q.charIdx];
    const targetEl = document.getElementById("hanziWriterTarget");
    if (!targetEl) return;
    targetEl.innerHTML = "";

    // Update character pills
    document.querySelectorAll(".write-char-pill").forEach((pill, i) => {
      pill.classList.toggle("done", i < q.charIdx);
      pill.classList.toggle("current", i === q.charIdx);
      pill.textContent = i < q.charIdx ? q.chars[i] : i === q.charIdx ? "?" : "·";
    });

    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const strokeColor = isDark ? "#f1f5f9" : "#0f172a";
    const outlineColor = isDark ? "#334155" : "#cbd5e1";
    const drawingColor = isDark ? "#fb7185" : "#e11d48";
    const highlightColor = "#22c55e";

    if (typeof HanziWriter !== "undefined") {
      try {
        const writer = HanziWriter.create("hanziWriterTarget", ch, {
          width: 240,
          height: 240,
          padding: 16,
          showCharacter: false,
          showOutline: q.showOutline,
          strokeColor,
          outlineColor,
          drawingColor,
          highlightColor,
          drawingWidth: 18,
          showHintAfterMisses: 2,
          highlightOnComplete: true,
        });
        quizState.activeWriter = writer;

        const runQuiz = () => {
          let missesOnStroke = 0;
          writer.quiz({
            onMistake: (strokeData) => {
              missesOnStroke =
                strokeData && typeof strokeData.mistakesOnStroke === "number"
                  ? strokeData.mistakesOnStroke
                  : missesOnStroke + 1;
              // HanziWriter shows a hint starting on the 2nd miss of a stroke (showHintAfterMisses: 2)
              if (missesOnStroke >= 2) {
                q.mistakesTotal += 1;
              }
            },
            onCorrectStroke: () => {
              missesOnStroke = 0;
            },
            onComplete: () => {
              if (q.charIdx + 1 < q.chars.length) {
                q.charIdx += 1;
                setTimeout(() => mountWriteCharacter(q), 420);
              } else {
                // Mark all pills done
                document.querySelectorAll(".write-char-pill").forEach((pill, i) => {
                  pill.classList.remove("current");
                  pill.classList.add("done");
                  pill.textContent = q.chars[i];
                });
                const isClean = q.mistakesTotal <= q.chars.length;
                finalizeQuizResult(q, isClean, t("quizWriteMistakes", q.mistakesTotal));
              }
            },
          });
        };
        runQuiz();

        const guideBtn = document.getElementById("writeGuideToggle");
        if (guideBtn) {
          guideBtn.onclick = () => {
            q.showOutline = !q.showOutline;
            guideBtn.textContent = q.showOutline ? t("quizWriteOutlineOn") : t("quizWriteOutlineOff");
            guideBtn.classList.toggle("active", q.showOutline);
            if (q.showOutline) writer.showOutline();
            else writer.hideOutline();
          };
        }
        const animBtn = document.getElementById("writeAnimateBtn");
        if (animBtn) {
          animBtn.onclick = () => {
            q.mistakesTotal += 1;
            writer.animateCharacter({ onComplete: runQuiz });
          };
        }
        const resetBtn = document.getElementById("writeResetBtn");
        if (resetBtn) {
          resetBtn.onclick = () => {
            mountWriteCharacter(q);
          };
        }
        return;
      } catch {
        // Fall through to offline canvas pad
      }
    }

    // Offline fallback: touch/mouse <canvas> self-graded pad
    targetEl.innerHTML = `<div class="write-offline-reveal" id="offlineRevealGhost" hidden>${escapeHtml(ch)}</div><canvas id="offlineWriteCanvas" width="240" height="240"></canvas>`;
    const canvas = document.getElementById("offlineWriteCanvas");
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    let drawing = false;
    const getPos = (ev) => {
      const r = canvas.getBoundingClientRect();
      const pt = ev.touches ? ev.touches[0] : ev;
      return { x: pt.clientX - r.left, y: pt.clientY - r.top };
    };
    const start = (ev) => { ev.preventDefault(); drawing = true; const p = getPos(ev); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
    const move = (ev) => { if (!drawing) return; ev.preventDefault(); const p = getPos(ev); ctx.lineTo(p.x, p.y); ctx.stroke(); };
    const end = () => { drawing = false; };
    canvas.addEventListener("pointerdown", start);
    canvas.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end, { once: false });

    const subEl = document.getElementById("writeSubText");
    if (subEl) subEl.textContent = t("quizWriteOffline");
    const boxEl = document.getElementById("quizInstructionsBox");
    if (boxEl) boxEl.hidden = false;

    const controls = document.getElementById("writeControlsRow");
    if (controls) {
      controls.innerHTML = `
        <button type="button" class="btn-secondary" id="offlineClearBtn">${escapeHtml(t("quizWriteReset"))}</button>
        <button type="button" class="btn-primary" id="offlineRevealBtn">${escapeHtml(t("quizReveal"))}</button>`;
      document.getElementById("offlineClearBtn").onclick = () => ctx.clearRect(0, 0, 240, 240);
      document.getElementById("offlineRevealBtn").onclick = () => {
        const ghost = document.getElementById("offlineRevealGhost");
        if (ghost) ghost.hidden = false;
        controls.innerHTML = `
          <button type="button" class="btn-secondary" id="offlineMissBtn">${escapeHtml(t("quizWriteSelfMiss"))}</button>
          <button type="button" class="btn-primary" id="offlineGotBtn">${escapeHtml(t("quizWriteSelfGot"))}</button>`;
        const advance = (ok) => {
          if (!ok) q.mistakesTotal += 2;
          if (q.charIdx + 1 < q.chars.length) {
            q.charIdx += 1;
            mountWriteCharacter(q);
          } else {
            finalizeQuizResult(q, q.mistakesTotal === 0);
          }
        };
        document.getElementById("offlineGotBtn").onclick = () => advance(true);
        document.getElementById("offlineMissBtn").onclick = () => advance(false);
      };
    }
  }

  function bindPlayTopbarAndHelp() {
    const backBtn = document.getElementById("quizPlayBackBtn");
    if (backBtn) {
      backBtn.addEventListener("click", () => {
        quizState.screen = "home";
        renderQuiz();
      });
    }
    const setupBtn = document.getElementById("quizPlaySetupBtn");
    if (setupBtn) {
      setupBtn.addEventListener("click", () => {
        quizState.screen = "setup";
        renderQuiz();
      });
    }
    const helpBtn = document.getElementById("quizHelpToggleBtn");
    const helpBox = document.getElementById("quizInstructionsBox");
    if (helpBtn && helpBox) {
      helpBtn.addEventListener("click", () => {
        quizState.showHelp = !quizState.showHelp;
        helpBox.hidden = !quizState.showHelp;
        helpBtn.classList.toggle("active", quizState.showHelp);
      });
    }
  }

  function renderQuiz() {
    if (quizState.screen === "home") {
      renderQuizHome();
      return;
    }
    if (quizState.screen === "setup") {
      renderQuizSetup();
      return;
    }

    const q = quizState.current;
    if (!q) {
      startQuizSession();
      return;
    }

    const container = document.getElementById("quizContainer");
    const meta = getQuizModeMeta(state.quizMode);
    const playTopbarHtml = `
      <div class="quiz-topbar">
        <button type="button" class="quiz-back-btn" id="quizPlayBackBtn">${escapeHtml(t("quizBackHome"))}</button>
        <div class="quiz-topbar-title"><span>${meta.icon}</span><span>${escapeHtml(t(meta.nameKey))}</span></div>
        <button type="button" class="quiz-back-btn" id="quizPlaySetupBtn">${escapeHtml(t("quizEditSetup"))}</button>
      </div>`;

    if (q.empty) {
      const msgKey =
        q.emptyReason === "saved"
          ? "quizSavedEmpty"
          : q.emptyReason === "known"
            ? "quizPoolEmptyKnown"
            : q.emptyReason === "unknown"
              ? "quizPoolEmptyUnknown"
              : "quizPoolEmptyGeneric";
      const icon = q.emptyReason === "unknown" ? "🎉" : q.emptyReason === "saved" ? "⭐" : "📚";
      container.innerHTML = `${playTopbarHtml}<div class="empty-state"><div style="font-size:28px;margin-bottom:8px;">${icon}</div><div>${escapeHtml(t(msgKey))}</div></div>`;
      bindPlayTopbarAndHelp();
      return;
    }

    if (q.roundComplete) {
      container.innerHTML = `
        ${playTopbarHtml}
        <div class="quiz-card">
          <div class="quiz-round-summary">
            <h2>${escapeHtml(t("quizRoundDoneTitle"))}</h2>
            <p>${escapeHtml(t("quizRoundDoneSub", quizState.roundFirstTryCorrect, quizState.roundTotal))}</p>
            <button type="button" class="btn-primary" id="quizRestartRoundBtn">${escapeHtml(t("quizPlayAgain"))}</button>
          </div>
        </div>`;
      bindPlayTopbarAndHelp();
      document.getElementById("quizRestartRoundBtn").addEventListener("click", startQuizSession);
      return;
    }

    const roundBarHtml =
      quizState.roundTotal > 0
        ? `<div class="quiz-round-bar"><div class="quiz-round-bar-fill" style="width:${Math.round((quizState.roundDone / quizState.roundTotal) * 100)}%"></div></div>`
        : "";
    const metaRight = escapeHtml(formatQuizMetaRight());

    const helpBtnHtml = `<button type="button" class="quiz-help-btn ${quizState.showHelp ? "active" : ""}" id="quizHelpToggleBtn" title="${escapeHtml(t("quizHelpTitle"))}" aria-label="${escapeHtml(t("quizHelpTitle"))}">?</button>`;
    const instructionsHtml = `<div class="quiz-instructions-box" id="quizInstructionsBox" ${quizState.showHelp ? "" : "hidden"}>${escapeHtml(q.sub)}</div>`;

    // ---- TYPING MODES: Hanzi -> Pinyin & Translate -> 中文 ----
    if (q.mode === "pinyin" || q.mode === "translate") {
      const isTranslate = q.mode === "translate";
      const placeholder = isTranslate ? t("quizTranslatePlaceholder") : t("quizPinyinPlaceholder");
      container.innerHTML = `
        ${playTopbarHtml}
        <div class="quiz-card">
          <div class="quiz-meta">
            <span class="quiz-meta-left">${levelBadgeHtml(q.level)} ${helpBtnHtml}</span>
            <span id="quizMetaRight">${metaRight}</span>
          </div>
          ${roundBarHtml}
          ${instructionsHtml}
          <div class="quiz-prompt ${isTranslate ? "prompt-meaning" : ""}">${escapeHtml(q.prompt)}</div>
          <div class="quiz-hint-badges">
            ${isTranslate ? `<span class="level-tag mixed">${escapeHtml(t("quizCharCountHint", q.charCount))}</span>` : `<button type="button" class="mini-btn" id="quizPromptSpeakBtn">🔊 ${escapeHtml(t("listenBtn"))}</button>`}
          </div>
          <form class="quiz-type-form" id="quizTypeForm" autocomplete="off">
            <input type="text" id="quizTypeInput" class="quiz-type-input" placeholder="${escapeHtml(placeholder)}" autocapitalize="none" autocorrect="off" spellcheck="false" />
            <div class="quiz-live-preview" id="quizLivePreview"></div>
            <div class="quiz-nudge-banner" id="quizNudgeBanner" hidden></div>
            <button type="submit" class="btn-primary quiz-submit-btn" id="quizCheckBtn">${escapeHtml(t("quizCheck"))}</button>
            <div class="quiz-subtle-action" id="quizSubtleRow">
              <button type="button" class="btn-ghost-link" id="quizRevealBtn">${escapeHtml(t("quizRevealSubtle"))}</button>
              <span class="quiz-subtle-sep">·</span>
              <button type="button" class="btn-ghost-link" id="quizSkipBtn">${escapeHtml(t("quizSkipWord"))}</button>
            </div>
          </form>
          <div id="quizFeedbackArea"></div>
        </div>`;

      bindPlayTopbarAndHelp();
      const speakPromptBtn = document.getElementById("quizPromptSpeakBtn");
      if (speakPromptBtn) speakPromptBtn.addEventListener("click", () => speakChinese(q.speakText, speakPromptBtn));

      const input = document.getElementById("quizTypeInput");
      const preview = document.getElementById("quizLivePreview");
      const nudgeEl = document.getElementById("quizNudgeBanner");
      const checkBtn = document.getElementById("quizCheckBtn");
      const revealBtn = document.getElementById("quizRevealBtn");
      const skipWordBtn = document.getElementById("quizSkipBtn");
      if (skipWordBtn) skipWordBtn.addEventListener("click", skipQuizQuestion);

      input.focus();
      input.addEventListener("input", () => {
        const val = input.value.trim();
        input.classList.remove("input-nudge");
        if (!val || /[\u4e00-\u9fff]/.test(val)) {
          preview.innerHTML = "";
          return;
        }
        const formatted = numberedPinyinToDisplay(val);
        preview.innerHTML = `<small>${escapeHtml(t("quizLivePreview"))}</small>${escapeHtml(formatted)}`;
      });

      const finishTyping = (isCorrect) => {
        input.disabled = true;
        checkBtn.disabled = true;
        revealBtn.disabled = true;
        nudgeEl.hidden = true;
        input.classList.remove("input-nudge");
        input.classList.add(isCorrect ? "input-correct" : "input-wrong");
        finalizeQuizResult(q, isCorrect);
      };

      revealBtn.addEventListener("click", () => {
        if (quizState.answered) return;
        finishTyping(false);
      });

      document.getElementById("quizTypeForm").addEventListener("submit", (e) => {
        e.preventDefault();
        if (quizState.answered) {
          nextQuizQuestion();
          return;
        }
        const val = input.value.trim();
        if (!val) return;

        const status =
          q.mode === "pinyin"
            ? gradePinyinAgainstWord(val, q.word)
            : gradeTranslateInput(val, q.word).status;

        if (status === "exact") {
          finishTyping(true);
        } else if (status === "tone_mismatch" && !q.nudgeUsed) {
          q.nudgeUsed = true;
          nudgeEl.textContent = t("quizToneNudge");
          nudgeEl.hidden = false;
          input.classList.add("input-nudge");
          input.select();
        } else {
          finishTyping(false);
        }
      });
      return;
    }

    // ---- WRITING MODE: Hanzi Writer Stroke Quiz ----
    if (q.mode === "write") {
      container.innerHTML = `
        ${playTopbarHtml}
        <div class="quiz-card">
          <div class="quiz-meta">
            <span class="quiz-meta-left">${levelBadgeHtml(q.level)} ${helpBtnHtml}</span>
            <span id="quizMetaRight">${metaRight}</span>
          </div>
          ${roundBarHtml}
          <div class="quiz-instructions-box" id="quizInstructionsBox" ${quizState.showHelp ? "" : "hidden"}><span id="writeSubText">${escapeHtml(q.sub)}</span></div>
          <div class="quiz-prompt prompt-meaning">${escapeHtml(q.prompt)}</div>
          <div class="quiz-hint-badges">
            <button type="button" class="mini-btn" id="quizWriteSpeakBtn">🔊 ${escapeHtml(t("listenBtn"))}</button>
            <button type="button" class="mini-btn" id="quizWritePinyinBtn">${escapeHtml(t("quizWriteShowPinyin"))}</button>
            <span class="level-tag mixed" id="quizWritePinyinBadge" hidden>${escapeHtml(q.pinyin)}</span>
          </div>
          <div class="write-stage">
            <div class="write-chars-track">
              ${q.chars.map((_, i) => `<span class="write-char-pill ${i === 0 ? "current" : ""}">${i === 0 ? "?" : "·"}</span>`).join("")}
            </div>
            <div class="hanzi-grid-box">
              <div id="hanziWriterTarget"></div>
            </div>
            <div class="write-controls" id="writeControlsRow">
              <button type="button" class="tool-chip ${q.showOutline ? "active" : ""}" id="writeGuideToggle">${escapeHtml(q.showOutline ? t("quizWriteOutlineOn") : t("quizWriteOutlineOff"))}</button>
              <button type="button" class="tool-chip" id="writeAnimateBtn">${escapeHtml(t("quizWriteAnimate"))}</button>
              <button type="button" class="tool-chip" id="writeResetBtn">${escapeHtml(t("quizWriteReset"))}</button>
            </div>
            <div class="quiz-subtle-action" id="quizSubtleRow">
              <button type="button" class="btn-ghost-link" id="writeRevealCharBtn">${escapeHtml(t("quizSkipSubtle"))}</button>
              <span class="quiz-subtle-sep">·</span>
              <button type="button" class="btn-ghost-link" id="quizSkipBtn">${escapeHtml(t("quizSkipWord"))}</button>
            </div>
          </div>
          <div id="quizFeedbackArea"></div>
        </div>`;

      bindPlayTopbarAndHelp();
      const speakBtn = document.getElementById("quizWriteSpeakBtn");
      if (speakBtn) speakBtn.addEventListener("click", () => speakChinese(q.speakText, speakBtn));
      const pinyinBtn = document.getElementById("quizWritePinyinBtn");
      const pinyinBadge = document.getElementById("quizWritePinyinBadge");
      if (pinyinBtn && pinyinBadge) {
        pinyinBtn.addEventListener("click", () => {
          pinyinBtn.hidden = true;
          pinyinBadge.hidden = false;
        });
      }

      const revealCharBtn = document.getElementById("writeRevealCharBtn");
      if (revealCharBtn) {
        revealCharBtn.addEventListener("click", () => {
          if (quizState.answered) return;
          document.querySelectorAll(".write-char-pill").forEach((pill, i) => {
            pill.classList.remove("current");
            pill.classList.add("done");
            pill.textContent = q.chars[i];
          });
          if (quizState.activeWriter) quizState.activeWriter.showCharacter();
          finalizeQuizResult(q, false);
        });
      }
      const skipWordBtn = document.getElementById("quizSkipBtn");
      if (skipWordBtn) skipWordBtn.addEventListener("click", skipQuizQuestion);

      mountWriteCharacter(q);
      return;
    }

    // ---- MULTIPLE CHOICE MODES: Vocab Match, Listening, Fill Blank ----
    container.innerHTML = `
      ${playTopbarHtml}
      <div class="quiz-card">
        <div class="quiz-meta">
          <span class="quiz-meta-left">${levelBadgeHtml(q.level)} ${helpBtnHtml}</span>
          <span id="quizMetaRight">${metaRight}</span>
        </div>
        ${roundBarHtml}
        ${instructionsHtml}
        <div class="quiz-prompt">
          ${
            q.mode === "listen"
              ? `<button class="btn-primary" style="font-size:18px;padding:12px 24px;" id="quizListenBtn">${escapeHtml(t("quizListenBtn"))}</button>`
              : escapeHtml(q.prompt)
          }
        </div>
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
        <div class="quiz-subtle-action" id="quizSubtleRow">
          <button type="button" class="btn-ghost-link" id="quizSkipBtn">${escapeHtml(t("quizSkipWord"))}</button>
        </div>
        <div id="quizFeedbackArea"></div>
      </div>`;

    bindPlayTopbarAndHelp();
    const skipWordBtn = document.getElementById("quizSkipBtn");
    if (skipWordBtn) skipWordBtn.addEventListener("click", skipQuizQuestion);
    const listenBtn = document.getElementById("quizListenBtn");
    if (listenBtn) {
      listenBtn.addEventListener("click", () => speakChinese(q.speakText, listenBtn));
    }

    container.querySelectorAll("[data-quiz-choice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (quizState.answered) return;
        const chosen = btn.dataset.quizChoice;
        const isCorrect = chosen === q.answerKey;

        container.querySelectorAll("[data-quiz-choice]").forEach((b) => {
          b.disabled = true;
          if (b.dataset.quizChoice === q.answerKey) b.classList.add("correct");
          else if (b === btn && !isCorrect) b.classList.add("wrong");
        });

        finalizeQuizResult(q, isCorrect);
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
    if (state.view === "quiz") {
      if (quizState.screen === "play") startQuizSession();
      else renderQuiz();
    } else {
      quizState.current = null;
    }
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
      quizState.screen = "home";
      renderQuiz();
    }
    if (viewName === "slang") renderSlangFull();
    if (viewName === "grammar") renderGrammarFull();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // -------------------- PROGRESS SYNC & BACKUP --------------------
  let syncImportMode = "merge"; // "merge" | "replace"

  function buildSyncPayload() {
    return {
      app: "xiaoji",
      v: 1,
      exportedAt: new Date().toISOString(),
      data: {
        learnedWords: Array.isArray(state.learnedWords) ? state.learnedWords : [],
        savedWords: Array.isArray(state.savedWords) ? state.savedWords : [],
        likedPosts: Array.isArray(state.likedPosts) ? state.likedPosts : [],
        bookmarkedPosts: Array.isArray(state.bookmarkedPosts) ? state.bookmarkedPosts : [],
        understoodPosts: Array.isArray(state.understoodPosts) ? state.understoodPosts : [],
        votedPolls: state.votedPolls && typeof state.votedPolls === "object" ? state.votedPolls : {},
        userPosts: Array.isArray(state.userPosts) ? state.userPosts : [],
        userReplies: state.userReplies && typeof state.userReplies === "object" ? state.userReplies : {},
        interactionsCount: Number(state.interactionsCount) || 0,
        wordStats: state.wordStats && typeof state.wordStats === "object" ? state.wordStats : {},
        uiLang: state.uiLang,
        showRuby: !!state.showRuby,
        toneColors: !!state.toneColors,
        slowAudio: !!state.slowAudio,
        darkMode: !!state.darkMode,
        hideUnderstood: !!state.hideUnderstood,
        quizLevel: state.quizLevel || "all",
        quizStatus: state.quizStatus || "all",
        quizRoundSize: Number(state.quizRoundSize) || 0,
      },
    };
  }

  function encodeSyncCode(payload) {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return "XJ1:" + btoa(bin);
  }

  function decodeBase64Json(rawB64) {
    let b64 = String(rawB64 || "").replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) b64 += "=";
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  }

  function decodeSyncInput(raw) {
    // Remove invisible zero-width / bidi / BOM characters often added by iOS Messages, WhatsApp, Notes
    const cleaned = String(raw || "")
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, "")
      .trim();
    if (!cleaned) throw new Error("empty");

    let parsed = null;
    const singleTokenMatch = cleaned.match(/XJ1\s*:\s*([A-Za-z0-9+/=_\-]+)/i);
    const multiLineMatch = cleaned.match(/XJ1\s*:\s*([A-Za-z0-9+/=_\-\s]+)/i);

    if (singleTokenMatch) {
      try {
        parsed = decodeBase64Json(singleTokenMatch[1]);
      } catch {
        if (multiLineMatch) parsed = decodeBase64Json(multiLineMatch[1]);
      }
    } else if (cleaned.startsWith("{")) {
      parsed = JSON.parse(cleaned);
    } else {
      parsed = decodeBase64Json(cleaned);
    }

    if (!parsed || typeof parsed !== "object") throw new Error("invalid");
    const data = parsed.app === "xiaoji" && parsed.data && typeof parsed.data === "object"
      ? parsed.data
      : parsed;
    const validKeys = ["learnedWords", "savedWords", "understoodPosts", "wordStats", "likedPosts", "bookmarkedPosts", "userPosts"];
    if (!validKeys.some((k) => k in data)) throw new Error("invalid");
    return data;
  }

  function uniqueStrings(list) {
    const out = [];
    const seen = new Set();
    for (const item of list || []) {
      if (typeof item === "string" && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  }

  function mergeById(existing, incoming) {
    const out = [];
    const seen = new Set();
    for (const item of [...(existing || []), ...(incoming || [])]) {
      if (!item || typeof item !== "object") continue;
      const key = item.id || JSON.stringify(item);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
    return out;
  }

  function applyImportedProgress(incoming, mode) {
    if (mode === "replace") {
      state.learnedWords = uniqueStrings(incoming.learnedWords);
      state.savedWords = uniqueStrings(incoming.savedWords);
      state.likedPosts = uniqueStrings(incoming.likedPosts);
      state.bookmarkedPosts = uniqueStrings(incoming.bookmarkedPosts);
      state.understoodPosts = uniqueStrings(incoming.understoodPosts);
      state.votedPolls = incoming.votedPolls && typeof incoming.votedPolls === "object" ? { ...incoming.votedPolls } : {};
      state.userPosts = Array.isArray(incoming.userPosts) ? incoming.userPosts : [];
      state.userReplies = incoming.userReplies && typeof incoming.userReplies === "object" ? { ...incoming.userReplies } : {};
      state.interactionsCount = Number(incoming.interactionsCount) || 0;
      state.wordStats = incoming.wordStats && typeof incoming.wordStats === "object" ? { ...incoming.wordStats } : {};
      if (incoming.uiLang) state.uiLang = normalizeLang(incoming.uiLang);
      if (typeof incoming.showRuby === "boolean") state.showRuby = incoming.showRuby;
      if (typeof incoming.toneColors === "boolean") state.toneColors = incoming.toneColors;
      if (typeof incoming.slowAudio === "boolean") state.slowAudio = incoming.slowAudio;
      if (typeof incoming.darkMode === "boolean") state.darkMode = incoming.darkMode;
      if (typeof incoming.hideUnderstood === "boolean") state.hideUnderstood = incoming.hideUnderstood;
      if (incoming.quizLevel) state.quizLevel = incoming.quizLevel;
      if (incoming.quizStatus) state.quizStatus = incoming.quizStatus;
      if (typeof incoming.quizRoundSize === "number") state.quizRoundSize = incoming.quizRoundSize;
    } else {
      state.learnedWords = uniqueStrings([...(state.learnedWords || []), ...(incoming.learnedWords || [])]);
      state.savedWords = uniqueStrings([...(state.savedWords || []), ...(incoming.savedWords || [])]);
      state.likedPosts = uniqueStrings([...(state.likedPosts || []), ...(incoming.likedPosts || [])]);
      state.bookmarkedPosts = uniqueStrings([...(state.bookmarkedPosts || []), ...(incoming.bookmarkedPosts || [])]);
      state.understoodPosts = uniqueStrings([...(state.understoodPosts || []), ...(incoming.understoodPosts || [])]);
      state.votedPolls = { ...(state.votedPolls || {}), ...(incoming.votedPolls || {}) };
      state.userPosts = mergeById(state.userPosts, incoming.userPosts);
      const mergedReplies = { ...(state.userReplies || {}) };
      if (incoming.userReplies && typeof incoming.userReplies === "object") {
        for (const [pid, list] of Object.entries(incoming.userReplies)) {
          mergedReplies[pid] = mergeById(mergedReplies[pid], list);
        }
      }
      state.userReplies = mergedReplies;
      state.interactionsCount = Math.max(Number(state.interactionsCount) || 0, Number(incoming.interactionsCount) || 0);
      const mergedStats = { ...(state.wordStats || {}) };
      if (incoming.wordStats && typeof incoming.wordStats === "object") {
        for (const [w, s] of Object.entries(incoming.wordStats)) {
          if (!s || typeof s !== "object") continue;
          const prev = mergedStats[w];
          if (!prev) {
            mergedStats[w] = {
              seen: Number(s.seen) || 0,
              correct: Number(s.correct) || 0,
              wrong: Number(s.wrong) || 0,
              lastAt: Number(s.lastAt) || 0,
            };
          } else {
            mergedStats[w] = {
              seen: Math.max(Number(prev.seen) || 0, Number(s.seen) || 0),
              correct: Math.max(Number(prev.correct) || 0, Number(s.correct) || 0),
              wrong: Math.max(Number(prev.wrong) || 0, Number(s.wrong) || 0),
              lastAt: Math.max(Number(prev.lastAt) || 0, Number(s.lastAt) || 0),
            };
          }
        }
      }
      state.wordStats = mergedStats;
    }

    saveState();
    applyPreferences();
    applyStaticI18n();
    updateStats();
    renderRightSidebar();
    renderFeed();
    if (state.view === "wordbook") renderWordbook();
    if (state.view === "quiz") renderQuiz();
  }

  function updateSyncModalUI() {
    const summaryEl = document.getElementById("syncSummaryBar");
    if (summaryEl) {
      summaryEl.textContent = t(
        "syncSummary",
        (state.learnedWords || []).length,
        (state.savedWords || []).length,
        (state.understoodPosts || []).length
      );
    }
    document.querySelectorAll("#syncModeGroup [data-sync-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.syncMode === syncImportMode);
    });
    const noteEl = document.getElementById("syncModeNote");
    if (noteEl) {
      noteEl.textContent = syncImportMode === "merge" ? t("syncModeMergeNote") : t("syncModeReplaceNote");
    }
  }

  function openSyncModal() {
    document.body.classList.remove("mobile-controls-open");
    closeWordPopover();
    const backdrop = document.getElementById("syncModalBackdrop");
    const codeBox = document.getElementById("syncCodeBox");
    const importInput = document.getElementById("syncImportInput");
    if (codeBox) codeBox.hidden = true;
    if (importInput) importInput.value = "";
    updateSyncModalUI();
    if (backdrop) backdrop.hidden = false;
  }

  function closeSyncModal() {
    const backdrop = document.getElementById("syncModalBackdrop");
    if (backdrop) backdrop.hidden = true;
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

    // Sync & Backup Modal
    const openSyncBtn = document.getElementById("openSyncModalBtn");
    const closeSyncBtn = document.getElementById("closeSyncModalBtn");
    const syncBackdrop = document.getElementById("syncModalBackdrop");
    if (openSyncBtn) openSyncBtn.addEventListener("click", openSyncModal);
    if (closeSyncBtn) closeSyncBtn.addEventListener("click", closeSyncModal);
    if (syncBackdrop) {
      syncBackdrop.addEventListener("click", (e) => {
        if (e.target === syncBackdrop) closeSyncModal();
      });
    }

    const syncCopyBtn = document.getElementById("syncCopyCodeBtn");
    if (syncCopyBtn) {
      syncCopyBtn.addEventListener("click", () => {
        const code = encodeSyncCode(buildSyncPayload());
        const codeBox = document.getElementById("syncCodeBox");
        const preview = document.getElementById("syncExportPreview");
        const hintEl = codeBox ? codeBox.querySelector(".sync-code-hint") : null;
        if (preview) preview.value = code;
        if (codeBox) codeBox.hidden = false;

        const finishCopy = (ok) => {
          if (hintEl) hintEl.textContent = ok ? t("syncCodeCopiedHint") : t("syncCodeManualHint");
          if (ok) showToast(t("toastSyncCopied"));
          else if (preview) {
            preview.focus();
            preview.select();
          }
        };

        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).then(
            () => finishCopy(true),
            () => {
              let ok = false;
              if (preview) {
                preview.focus();
                preview.select();
                try { ok = document.execCommand("copy"); } catch { ok = false; }
              }
              finishCopy(ok);
            }
          );
        } else {
          let ok = false;
          if (preview) {
            preview.focus();
            preview.select();
            try { ok = document.execCommand("copy"); } catch { ok = false; }
          }
          finishCopy(ok);
        }
      });
    }

    const syncDownloadBtn = document.getElementById("syncDownloadJsonBtn");
    if (syncDownloadBtn) {
      syncDownloadBtn.addEventListener("click", () => {
        const payload = buildSyncPayload();
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const dateStr = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = `xiaoji-progress-${dateStr}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast(t("toastSyncDownloaded"));
      });
    }

    const syncUploadBtn = document.getElementById("syncUploadJsonBtn");
    const syncFileInput = document.getElementById("syncFileInput");
    if (syncUploadBtn && syncFileInput) {
      syncUploadBtn.addEventListener("click", () => {
        syncFileInput.value = "";
        syncFileInput.click();
      });
      syncFileInput.addEventListener("change", () => {
        const file = syncFileInput.files && syncFileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const inputEl = document.getElementById("syncImportInput");
          if (inputEl) inputEl.value = String(reader.result || "").trim();
          showToast(t("toastSyncFileLoaded"));
        };
        reader.readAsText(file);
      });
    }

    const syncModeGroup = document.getElementById("syncModeGroup");
    if (syncModeGroup) {
      syncModeGroup.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-sync-mode]");
        if (!btn) return;
        syncImportMode = btn.dataset.syncMode;
        updateSyncModalUI();
      });
    }

    const syncImportBtn = document.getElementById("syncImportBtn");
    if (syncImportBtn) {
      syncImportBtn.addEventListener("click", () => {
        const inputEl = document.getElementById("syncImportInput");
        const raw = inputEl ? inputEl.value.trim() : "";
        if (!raw) {
          showToast(t("toastSyncEmpty"));
          return;
        }
        let incoming;
        try {
          incoming = decodeSyncInput(raw);
        } catch {
          showToast(t("toastSyncInvalid"));
          return;
        }
        applyImportedProgress(incoming, syncImportMode);
        closeSyncModal();
        const toastKey = syncImportMode === "merge" ? "toastSyncMerged" : "toastSyncReplaced";
        showToast(t(toastKey, (state.learnedWords || []).length, (state.savedWords || []).length));
      });
    }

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

    // Escape key closes word popover, sync modal, or mobile drawer
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeWordPopover();
        closeSyncModal();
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

    // Wordbook -> Quiz quick practice redirect (opens Quiz app launcher with set pre-selected)
    const wbPracticeBtn = document.getElementById("wbPracticeBtn");
    if (wbPracticeBtn) {
      wbPracticeBtn.addEventListener("click", () => {
        const levelMap = { saved: "saved", hsk1: "hsk1", hsk2: "hsk2", slang: "slang", extras: "all" };
        state.quizLevel = levelMap[state.wbTab] || "all";
        if (state.wbSort === "known" || state.wbSort === "unknown") {
          state.quizStatus = state.wbSort;
        }
        saveState();
        quizState.current = null;
        quizState.screen = "home";
        switchView("quiz");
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
