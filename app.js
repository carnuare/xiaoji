// ============================================================
// 小叽 (Xiǎojī) — Main Application Engine
// Zero dependencies, works directly via file:// or any web server
// ============================================================

(function () {
  "use strict";

  const STORAGE_KEY = "xiaoji_hsk_state_v1";

  // -------------------- STATE --------------------
  const defaultState = {
    view: "feed",
    levelFilter: "all",
    catFilter: "all",
    hashtagFilter: null,
    authorFilter: null,
    searchQuery: "",
    wbTab: "saved",
    wbSearch: "",
    quizMode: "vocab",
    showRuby: false,
    toneColors: false,
    slowAudio: true,
    selectedVoiceURI: "auto",
    darkMode: false,
    savedWords: ["打卡", "真香", "天气", "咖啡"],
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
  let openReplies = new Set(["p1", "p9", "p17", "p18"]); // pre-open a few fun threads
  let activePopoverWord = null;
  let quizState = { score: 0, total: 0, current: null, answered: false };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaultState };
      return { ...defaultState, ...JSON.parse(raw) };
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
    // Detect first syllable tone for clean visual hint
    const first = pinyinStr.split(/[\s/]+/)[0] || "";
    if (/[āēīōūǖ]/.test(first)) return 1;
    if (/[áéíóúǘ]/.test(first)) return 2;
    if (/[ǎěǐǒǔǚ]/.test(first)) return 3;
    if (/[àèìòùǜ]/.test(first)) return 4;
    return 5;
  }

  // Longest-match tokenizer for user-authored Chinese sentences
  const SORTED_LEXICON_KEYS = Object.keys(LEXICON).sort((a, b) => b.length - a.length);

  function tokenizeChinese(text) {
    const tokens = [];
    let i = 0;
    while (i < text.length) {
      let matched = null;
      for (let len = Math.min(5, text.length - i); len >= 1; len--) {
        const sub = text.slice(i, i + len);
        if (LEXICON[sub]) {
          matched = sub;
          break;
        }
      }
      if (matched) {
        tokens.push(matched);
        i += matched.length;
      } else {
        tokens.push(text[i]);
        i += 1;
      }
    }
    return tokens;
  }

  function buildAutoGloss(tokens) {
    const pyParts = [];
    const enParts = [];
    for (const t of tokens) {
      if (LEXICON[t]) {
        pyParts.push(LEXICON[t][0]);
        enParts.push(LEXICON[t][1].split("/")[0].trim());
      } else if (!PUNCT_RE.test(t)) {
        pyParts.push(t);
        enParts.push(t);
      }
    }
    return {
      pinyin: pyParts.join(" ") || "(Your custom Chinese post)",
      english: enParts.length
        ? "Word-by-word: " + enParts.join(" · ")
        : "Your custom Chinese post — click any known word to inspect it!",
    };
  }

  function getAllPosts() {
    // Merge userPosts (newest first) with built-in POSTS
    return [...state.userPosts, ...POSTS];
  }

  function getRepliesForPost(post) {
    const extra = state.userReplies[post.id] || [];
    return [...(post.replies || []), ...extra];
  }

  function levelBadgeHtml(level) {
    if (level === "hsk1" || level === 1) return `<span class="level-tag hsk1">HSK 1</span>`;
    if (level === "hsk2" || level === 2) return `<span class="level-tag hsk2">HSK 2</span>`;
    if (level === "slang") return `<span class="level-tag slang">网络词 Slang</span>`;
    return `<span class="level-tag mixed">HSK 1+2</span>`;
  }

  // -------------------- SPEECH (TTS) --------------------
  function scoreChineseVoice(v) {
    const name = (v.name || "").toLowerCase();
    const lang = (v.lang || "").toLowerCase().replace("_", "-");
    let score = 0;
    if (lang === "zh-cn") score += 40;
    else if (lang === "zh-hans" || lang.startsWith("zh-cn")) score += 35;
    else if (lang === "zh-tw") score += 20;
    else if (lang === "zh-hk") score += 5; // Cantonese lower priority for Mandarin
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

    const autoLabel = best
      ? `Auto (最佳: ${best.name})`
      : "Auto (未检测到中文语音 No zh voice)";

    const options = [`<option value="auto">${escapeHtml(autoLabel)}</option>`];
    zhVoices.forEach((v) => {
      const tag = /natural|neural/i.test(v.name)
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

  function speakChinese(text, btnEl) {
    if (!("speechSynthesis" in window)) {
      showToast("Your browser does not support Speech Synthesis.");
      return;
    }
    window.speechSynthesis.cancel();
    // Strip emojis & hashtags for cleaner Mandarin TTS
    const clean = text
      .replace(/#[^\s]+/g, "")
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
      .trim();
    if (!clean) return;

    const utter = new SpeechSynthesisUtterance(clean);
    const zhVoice = pickBestChineseVoice();
    if (zhVoice) {
      utter.voice = zhVoice;
      utter.lang = zhVoice.lang || "zh-CN";
    } else {
      utter.lang = "zh-CN";
    }
    utter.rate = state.slowAudio ? 0.72 : 1.0;

    if (btnEl) {
      btnEl.classList.add("speaking");
      utter.onend = () => btnEl.classList.remove("speaking");
      utter.onerror = () => btnEl.classList.remove("speaking");
    }
    window.speechSynthesis.speak(utter);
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

        const [pinyin, _en, level] = entry;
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
    const rawText = post.tokens.map((t) => (Array.isArray(t) ? t[0] : t)).join("");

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
      const quoted = POSTS.find((p) => p.id === post.quotePostId);
      if (quoted) {
        const qAuthor = PERSONAS[quoted.author];
        const qText = quoted.tokens.map((t) => (Array.isArray(t) ? t[0] : t)).join("");
        quoteHtml = `
          <div class="quote-box">
            <div class="quote-head">🔁 引用 ${qAuthor.avatar} ${escapeHtml(qAuthor.name)} ${qAuthor.handle}</div>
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

      const optsHtml = post.poll.options
        .map((o) => {
          const count = o.votes + (votedOpt === o.id ? 1 : 0);
          const pct = totalVotes ? Math.round((count / totalVotes) * 100) : 0;
          return `
            <button class="poll-option ${votedOpt === o.id ? "voted" : ""}" data-poll-post="${post.id}" data-poll-opt="${o.id}">
              ${votedOpt ? `<span class="poll-bar" style="width:${pct}%"></span>` : ""}
              <span class="poll-label">${votedOpt === o.id ? "✓ " : ""}${escapeHtml(o.label)}</span>
              ${votedOpt ? `<span class="poll-pct">${pct}%</span>` : ""}
            </button>`;
        })
        .join("");

      pollHtml = `
        <div class="poll-box">
          <div class="poll-title">📊 ${escapeHtml(post.poll.question)}</div>
          ${optsHtml}
          <div class="poll-meta">${votedOpt ? `已投票 · 共 ${totalVotes} 票` : "点击选项投票 · Click an option to vote"}</div>
        </div>`;
    }

    // Translate + Pinyin Panel
    const translateHtml = isTranslated
      ? `
        <div class="translate-panel">
          <div class="trans-row"><span class="trans-label">Pinyin</span><span class="trans-pinyin">${escapeHtml(post.pinyin)}</span></div>
          <div class="trans-row"><span class="trans-label">English</span><span class="trans-english">${escapeHtml(post.english)}</span></div>
          ${post.note ? `<div class="trans-note">💡 <strong>语法/文化小贴士:</strong> ${escapeHtml(post.note)}</div>` : ""}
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
          const rRaw = r.tokens.map((t) => (Array.isArray(t) ? t[0] : t)).join("");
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
                         <div class="trans-row"><span class="trans-label">English</span><span class="trans-english">${escapeHtml(r.english)}</span></div>
                         ${r.note ? `<div class="trans-note">💡 ${escapeHtml(r.note)}</div>` : ""}
                       </div>`
                    : ""
                }
                <div class="reply-actions">
                  <button class="mini-btn ${rTranslated ? "active" : ""}" data-toggle-trans="${r.id}">🌐 ${rTranslated ? "隐藏翻译" : "翻译 & 拼音"}</button>
                  <button class="mini-btn" data-speak="${escapeHtml(rRaw)}">🔊 朗读</button>
                </div>
              </div>
            </div>`;
        })
        .join("");

      const quickReplyHtml = (post.quickReplies || []).length
        ? `<div class="quick-replies">
             ${post.quickReplies
               .map(
                 (qr) =>
                   `<button class="quick-reply-btn" data-quick-reply-post="${post.id}" data-quick-text="${escapeHtml(qr.text)}" title="${escapeHtml(qr.pinyin)} — ${escapeHtml(qr.en)}">💬 ${escapeHtml(qr.text)}</button>`
               )
               .join("")}
           </div>`
        : "";

      repliesHtml = `
        <div class="replies-section">
          ${replyItems}
          ${quickReplyHtml}
          <form class="reply-composer" data-reply-form="${post.id}">
            <input type="text" placeholder="用中文评论一下… (Reply in Chinese!)" />
            <button type="submit" class="btn-primary">回复</button>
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
            🌐 ${isTranslated ? "隐藏翻译 Hide" : "翻译 & 拼音"}
          </button>
          <button class="action-btn" data-speak="${escapeHtml(rawText)}" title="Listen in Mandarin">
            🔊 朗读
          </button>
          <button class="action-btn" data-toggle-replies="${post.id}">
            💬 ${replies.length}
          </button>
          <button class="action-btn ${isLiked ? "liked" : ""}" data-like="${post.id}">
            ${isLiked ? "❤️" : "🤍"} ${post.likes + (isLiked ? 1 : 0)}
          </button>
          <button class="action-btn ${isBookmarked ? "bookmarked" : ""}" data-bookmark="${post.id}" title="Bookmark post">
            ${isBookmarked ? "🔖" : "📑"}
          </button>
          <button class="action-btn understood-btn ${isUnderstood ? "active" : ""}" data-understood="${post.id}" title="Mark post as understood">
            ${isUnderstood ? "✅ 已懂" : "☑️ 懂了"}
          </button>
        </div>

        ${repliesHtml}
      </article>`;
  }

  // -------------------- RENDER FEED --------------------
  function renderFeed() {
    const allPosts = getAllPosts();

    // Update level counts
    document.getElementById("countAll").textContent = allPosts.length;
    document.getElementById("countHsk1").textContent = allPosts.filter((p) => p.level === "hsk1").length;
    document.getElementById("countHsk2").textContent = allPosts.filter((p) => p.level === "hsk2").length;
    document.getElementById("countMixed").textContent = allPosts.filter((p) => p.level === "mixed").length;

    let filtered = allPosts.filter((p) => {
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
        const hay = stripToneMarks(
          [
            p.tokens.map((t) => (Array.isArray(t) ? t[0] : t)).join(""),
            p.pinyin,
            p.english,
            (p.hashtags || []).join(" "),
            (PERSONAS[p.author] || {}).name || "",
          ].join(" ")
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Active filter banner
    const banner = document.getElementById("activeFilterBanner");
    const bannerText = document.getElementById("activeFilterText");
    const parts = [];
    if (state.hashtagFilter) parts.push(`话题: ${state.hashtagFilter}`);
    if (state.authorFilter) parts.push(`用户: ${(PERSONAS[state.authorFilter] || {}).name}`);
    if (state.searchQuery) parts.push(`搜索: "${state.searchQuery}"`);
    if (parts.length) {
      bannerText.textContent = "筛选中 · " + parts.join(" | ");
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }

    const container = document.getElementById("feedContainer");
    if (!filtered.length) {
      container.innerHTML = `
        <div class="empty-state">
          <div style="font-size:32px;margin-bottom:8px;">🐼</div>
          <div>没有找到符合条件的帖子 (No matching posts found).</div>
          <button class="btn-primary" style="margin-top:12px" id="resetFiltersInline">显示全部帖子 Show All</button>
        </div>`;
      const btn = document.getElementById("resetFiltersInline");
      if (btn) btn.addEventListener("click", clearAllFilters);
      return;
    }

    container.innerHTML = filtered.map(renderPostCard).join("");
  }

  function clearAllFilters() {
    state.levelFilter = "all";
    state.catFilter = "all";
    state.hashtagFilter = null;
    state.authorFilter = null;
    state.searchQuery = "";
    document.getElementById("globalSearch").value = "";
    syncFilterPills();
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

  // -------------------- RENDER RIGHT SIDEBAR --------------------
  function renderRightSidebar() {
    // Trending hashtags
    const tagCounts = {};
    getAllPosts().forEach((p) => {
      (p.hashtags || []).forEach((tag) => {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
      });
    });
    const sortedTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7);

    document.getElementById("trendingList").innerHTML = sortedTags
      .map(
        ([tag, count]) => `
        <button class="trending-item" data-hashtag="${escapeHtml(tag)}">
          <span class="trending-tag">${escapeHtml(tag)}</span>
          <span class="trending-count">${count} 条动态</span>
        </button>`
      )
      .join("");

    // Spotlight 2 slang items
    const spotlight = SLANG_CARDS.slice(0, 2);
    document.getElementById("slangSpotlight").innerHTML = spotlight
      .map(
        (s) => `
        <div class="slang-mini">
          <div class="slang-mini-top">
            <span class="slang-term">${escapeHtml(s.term)}</span>
            <span class="slang-py">${escapeHtml(s.pinyin)}</span>
          </div>
          <div class="slang-mean">${escapeHtml(s.meaning)}</div>
          <div class="slang-ex">${escapeHtml(s.example)}</div>
        </div>`
      )
      .join("");

    // Personas
    const featured = ["xiaomei", "aqiang", "wanglaoshi", "ahua", "xiaoju", "linlin"];
    document.getElementById("personasList").innerHTML = featured
      .map((id) => {
        const p = PERSONAS[id];
        return `
          <div class="persona-row" data-author="${p.id}" title="${escapeHtml(p.bioEn)}">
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
      words = Object.keys(LEXICON).filter((w) => LEXICON[w][2] === 1);
    } else if (state.wbTab === "hsk2") {
      words = Object.keys(LEXICON).filter((w) => LEXICON[w][2] === 2);
    } else if (state.wbTab === "slang") {
      words = Object.keys(LEXICON).filter((w) => LEXICON[w][2] === "slang");
    }

    if (q) {
      words = words.filter((w) => {
        const [py, en] = LEXICON[w];
        return stripToneMarks(w + " " + py + " " + en).includes(q);
      });
    }

    const container = document.getElementById("wordbookList");
    if (!words.length) {
      container.innerHTML = `<div class="empty-state">还没有生词 — 点击任意帖子中的汉字并点「⭐ 收藏」即可加入生词本！</div>`;
      return;
    }

    container.innerHTML = words
      .map((w) => {
        const [py, en, lvl] = LEXICON[w];
        const isSaved = state.savedWords.includes(w);
        const toneCls = state.toneColors ? ` tone-${detectTone(py)}` : "";
        return `
          <div class="vocab-card">
            <div class="vocab-top">
              <span class="vocab-hanzi${toneCls}">${escapeHtml(w)}</span>
              ${levelBadgeHtml(lvl)}
            </div>
            <div class="vocab-py">${escapeHtml(py)}</div>
            <div class="vocab-en">${escapeHtml(en)}</div>
            <div class="vocab-actions">
              <button class="mini-btn" data-speak="${escapeHtml(w)}">🔊 发音</button>
              <button class="mini-btn ${isSaved ? "active" : ""}" data-toggle-save-word="${escapeHtml(w)}">${isSaved ? "⭐ 已收藏" : "☆ 收藏"}</button>
            </div>
          </div>`;
      })
      .join("");
  }

  // -------------------- SLANG & GRAMMAR VIEWS --------------------
  function renderSlangFull() {
    document.getElementById("slangFullList").innerHTML = SLANG_CARDS.map(
      (s) => `
      <div class="info-card">
        <div class="info-card-head">
          <span class="info-title">${escapeHtml(s.term)} <small style="font-size:14px;color:var(--text-muted);font-weight:600">${escapeHtml(s.pinyin)}</small></span>
          <span class="level-tag slang">网络文化</span>
        </div>
        <div style="font-weight:700;margin-bottom:4px;">${escapeHtml(s.meaning)}</div>
        <div style="font-size:13.5px;color:var(--text-muted);">${escapeHtml(s.tip)}</div>
        <div class="info-example">
          <div>
            <div style="font-size:16px;font-weight:700;">${escapeHtml(s.example)}</div>
            <div style="font-size:12.5px;color:var(--text-muted);">${escapeHtml(s.exampleEn)}</div>
          </div>
          <button class="mini-btn" data-speak="${escapeHtml(s.example)}">🔊 听例句</button>
        </div>
      </div>`
    ).join("");
  }

  function renderGrammarFull() {
    document.getElementById("grammarFullList").innerHTML = GRAMMAR_CARDS.map(
      (g) => `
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
          <button class="mini-btn" data-speak="${escapeHtml(g.example)}">🔊 听例句</button>
        </div>
      </div>`
    ).join("");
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

    if (mode === "vocab") {
      const pool = Object.keys(LEXICON).filter((w) => [1, 2, "slang"].includes(LEXICON[w][2]) && w.length <= 4);
      const target = pool[Math.floor(Math.random() * pool.length)];
      const distractors = shuffle(pool.filter((w) => w !== target)).slice(0, 3);
      const options = shuffle([target, ...distractors]).map((w) => ({
        key: w,
        label: `${LEXICON[w][1]}`,
        sub: LEXICON[w][0],
      }));
      quizState.current = {
        mode,
        level: LEXICON[target][2],
        prompt: target,
        speakText: target,
        sub: "Choose the matching English meaning!",
        answerKey: target,
        explain: `${target} (${LEXICON[target][0]}) = ${LEXICON[target][1]}`,
        options,
      };
    } else if (mode === "listen") {
      const target = POSTS[Math.floor(Math.random() * POSTS.length)];
      const distractors = shuffle(POSTS.filter((p) => p.id !== target.id)).slice(0, 3);
      const rawText = target.tokens.map((t) => (Array.isArray(t) ? t[0] : t)).join("");
      const options = shuffle([target, ...distractors]).map((p) => ({
        key: p.id,
        label: p.english,
      }));
      quizState.current = {
        mode,
        level: target.level,
        prompt: "🔊 点击听句子 (Click to Listen)",
        speakText: rawText,
        sub: "Listen to this real feed post in Mandarin and pick its meaning!",
        answerKey: target.id,
        explain: `${rawText} — ${target.pinyin}`,
        options,
      };
    } else {
      const item = FILL_QUIZ[Math.floor(Math.random() * FILL_QUIZ.length)];
      quizState.current = {
        mode,
        level: item.level === "HSK 1" ? 1 : item.level === "HSK 2" ? 2 : "mixed",
        prompt: `${item.before} ____ ${item.after}`,
        speakText: `${item.before}${item.answer}${item.after}`,
        sub: `💡 Hint: ${item.hint}`,
        answerKey: item.answer,
        explain: `${item.before}${item.answer}${item.after} (${item.pinyin}) — ${item.en}`,
        options: shuffle(item.options).map((o) => ({ key: o, label: o })),
      };
    }

    renderQuiz();
    if (mode === "listen") {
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
    container.innerHTML = `
      <div class="quiz-card">
        <div class="quiz-meta">
          <span>${levelBadgeHtml(q.level)}</span>
          <span>得分 Score: ${quizState.score} / ${quizState.total}</span>
        </div>
        <div class="quiz-prompt">
          ${
            q.mode === "listen"
              ? `<button class="btn-primary" style="font-size:18px;padding:12px 24px;" id="quizListenBtn">🔊 播放音频 Play Mandarin</button>`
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
              <strong>${isCorrect ? "✅ 答对了！Correct! (666!)" : "❌ 没关系，下次加油！Not quite!"}</strong>
              <div style="margin-top:4px;font-size:13px;color:var(--text-muted);">${escapeHtml(q.explain)}</div>
            </div>
            <button class="btn-primary" id="quizNextBtn">下一题 Next →</button>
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
    const [pinyin, en, level] = entry;
    const pop = document.getElementById("wordPopover");
    const isSaved = state.savedWords.includes(word);

    document.getElementById("popHanzi").textContent = word;
    document.getElementById("popPinyin").textContent = pinyin;
    document.getElementById("popEn").textContent = en;

    const lvlEl = document.getElementById("popLevel");
    lvlEl.className = `level-tag ${level === 1 ? "hsk1" : level === 2 ? "hsk2" : level === "slang" ? "slang" : "mixed"}`;
    lvlEl.textContent = level === 1 ? "HSK 1" : level === 2 ? "HSK 2" : level === "slang" ? "网络词" : "专名";

    const saveBtn = document.getElementById("popSave");
    saveBtn.textContent = isSaved ? "⭐ 已收藏" : "☆ 收藏";
    saveBtn.classList.toggle("saved", isSaved);

    pop.hidden = false;
    const rect = anchorEl.getBoundingClientRect();
    const popW = 260;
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
      showToast(`已移出生词本: ${word}`);
    } else {
      state.savedWords.unshift(word);
      showToast(`⭐ 已加入生词本: ${word}`);
    }
    saveState();
    updateStats();
    if (state.view === "wordbook") renderWordbook();
  }

  // -------------------- AUTO-REPLY BOT --------------------
  function pickAutoReply(userText) {
    for (const r of AUTO_REPLIES) {
      if (r.keywords.some((kw) => userText.includes(kw))) {
        return r;
      }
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
        tokens: tpl.tokens,
        pinyin: tpl.pinyin,
        english: tpl.english,
        note: tpl.note,
      };
      if (!state.userReplies[postId]) state.userReplies[postId] = [];
      state.userReplies[postId].push(replyObj);
      openReplies.add(postId);
      saveState();
      renderFeed();
      const author = PERSONAS[tpl.author];
      showToast(`💬 ${author.name} 回复了你！`);
    }, 950);
  }

  // -------------------- COMPOSER & REPLIES --------------------
  function publishUserPost() {
    const input = document.getElementById("composerInput");
    const text = input.value.trim();
    if (!text) {
      showToast("先写一点中文吧！(Type a Chinese sentence or click a phrase chip!)");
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
      english: gloss.english,
      note: "这是你用中文发的动态！点击里面的词可以查看词义，朋友们很快会来回复你！",
      likes: 1,
      reposts: 0,
      replies: [],
    };

    state.userPosts.unshift(newPost);
    state.interactionsCount += 1;
    openReplies.add(newPost.id);
    input.value = "";
    saveState();
    updateStats();
    renderFeed();
    renderRightSidebar();
    showToast("🎉 发布成功！朋友们正在来看你的动态…");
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
      english: gloss.english,
      note: "太棒了！坚持用中文互动是进步最快的方法！",
    };
    if (!state.userReplies[postId]) state.userReplies[postId] = [];
    state.userReplies[postId].push(replyObj);
    state.interactionsCount += 1;
    openReplies.add(postId);
    saveState();
    updateStats();
    renderFeed();
    showToast("💬 评论已发送！");
    scheduleBotReply(postId, clean);
  }

  // -------------------- STATS & PREFERENCES --------------------
  function updateStats() {
    document.getElementById("savedWordCount").textContent = state.savedWords.length;
    document.getElementById("statSaved").textContent = state.savedWords.length;
    document.getElementById("statUnderstood").textContent = state.understoodPosts.length;
    document.getElementById("statInteractions").textContent = state.interactionsCount;
  }

  function applyPreferences() {
    document.documentElement.setAttribute("data-theme", state.darkMode ? "dark" : "light");
    document.body.classList.toggle("show-ruby", state.showRuby);
    document.getElementById("toggleRuby").checked = state.showRuby;
    document.getElementById("toggleTones").checked = state.toneColors;
    document.getElementById("toggleSlowAudio").checked = state.slowAudio;
    document.getElementById("toggleTheme").checked = state.darkMode;
    document.getElementById("toneLegend").hidden = !state.toneColors;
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
    // Nav switching (desktop + mobile)
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });
    document.getElementById("brandHome").addEventListener("click", () => {
      clearAllFilters();
      switchView("feed");
    });
    document.getElementById("openAllSlangBtn").addEventListener("click", () => switchView("slang"));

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
      showToast(state.slowAudio ? "🔊 慢速朗读 0.7x" : "🔊 正常语速 1.0x");
    });
    document.getElementById("voiceSelect").addEventListener("change", (e) => {
      state.selectedVoiceURI = e.target.value;
      saveState();
      const chosen = pickBestChineseVoice();
      showToast(chosen ? `🎙️ 已切换: ${chosen.name}` : "🎙️ 使用默认中文语音");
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
      showToast(state.showRuby ? "全局拼音: 开" : "全局拼音: 关");
    });
    document.getElementById("mobileThemeBtn").addEventListener("click", () => {
      state.darkMode = !state.darkMode;
      saveState();
      applyPreferences();
    });

    // Level & Category Filters
    document.getElementById("levelFilterBar").addEventListener("click", (e) => {
      const btn = e.target.closest(".level-pill");
      if (!btn) return;
      state.levelFilter = btn.dataset.level;
      syncFilterPills();
      renderFeed();
    });

    document.getElementById("categoryFilterBar").addEventListener("click", (e) => {
      const btn = e.target.closest(".cat-tab");
      if (!btn) return;
      state.catFilter = btn.dataset.cat;
      syncFilterPills();
      renderFeed();
    });

    document.getElementById("clearFilterBtn").addEventListener("click", clearAllFilters);

    // Global Search
    document.getElementById("globalSearch").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      if (state.view !== "feed") switchView("feed");
      renderFeed();
    });

    // Composer chips & publish
    document.getElementById("composerChips").innerHTML = COMPOSER_CHIPS.map(
      (c) => `<button class="phrase-chip" type="button" data-insert="${escapeHtml(c.text)}" title="${escapeHtml(c.en)} (${c.level})">+ ${escapeHtml(c.text)}</button>`
    ).join("");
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

    // Quiz mode tabs
    document.getElementById("quizModeTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-qmode]");
      if (!btn) return;
      state.quizMode = btn.dataset.qmode;
      document.querySelectorAll("#quizModeTabs .cat-tab").forEach((el) => {
        el.classList.toggle("active", el.dataset.qmode === state.quizMode);
      });
      nextQuizQuestion();
    });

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
      saveBtn.textContent = isSaved ? "⭐ 已收藏" : "☆ 收藏";
      saveBtn.classList.toggle("saved", isSaved);
    });

    // Delegated clicks across the entire app
    document.addEventListener("click", (e) => {
      // Close popover if clicking outside
      const pop = document.getElementById("wordPopover");
      if (!pop.hidden && !e.target.closest("#wordPopover") && !e.target.closest(".zh-word")) {
        closeWordPopover();
      }

      // Click on any Chinese word
      const wordEl = e.target.closest(".zh-word");
      if (wordEl) {
        e.stopPropagation();
        openWordPopover(wordEl.dataset.word, wordEl);
        return;
      }

      // Toggle Translate & Pinyin
      const transBtn = e.target.closest("[data-toggle-trans]");
      if (transBtn) {
        const id = transBtn.dataset.toggleTrans;
        if (expandedTranslations.has(id)) expandedTranslations.delete(id);
        else expandedTranslations.add(id);
        renderFeed();
        return;
      }

      // Speak Mandarin audio
      const speakBtn = e.target.closest("[data-speak]");
      if (speakBtn) {
        speakChinese(speakBtn.dataset.speak, speakBtn);
        return;
      }

      // Toggle Replies
      const repBtn = e.target.closest("[data-toggle-replies]");
      if (repBtn) {
        const id = repBtn.dataset.toggleReplies;
        if (openReplies.has(id)) openReplies.delete(id);
        else openReplies.add(id);
        renderFeed();
        return;
      }

      // Quick Reply chip
      const qrBtn = e.target.closest("[data-quick-reply-post]");
      if (qrBtn) {
        addUserReply(qrBtn.dataset.quickReplyPost, qrBtn.dataset.quickText);
        return;
      }

      // Like post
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

      // Bookmark post
      const bmBtn = e.target.closest("[data-bookmark]");
      if (bmBtn) {
        const id = bmBtn.dataset.bookmark;
        const idx = state.bookmarkedPosts.indexOf(id);
        if (idx >= 0) {
          state.bookmarkedPosts.splice(idx, 1);
          showToast("已取消收藏帖子");
        } else {
          state.bookmarkedPosts.push(id);
          showToast("🔖 已收藏到「收藏 Saved」标签！");
        }
        saveState();
        renderFeed();
        return;
      }

      // Mark Understood
      const undBtn = e.target.closest("[data-understood]");
      if (undBtn) {
        const id = undBtn.dataset.understood;
        const idx = state.understoodPosts.indexOf(id);
        if (idx >= 0) state.understoodPosts.splice(idx, 1);
        else {
          state.understoodPosts.push(id);
          showToast("✅ 太棒了！已标记为懂了！");
        }
        saveState();
        updateStats();
        renderFeed();
        return;
      }

      // Poll vote
      const pollBtn = e.target.closest("[data-poll-post]");
      if (pollBtn) {
        const postId = pollBtn.dataset.pollPost;
        const optId = pollBtn.dataset.pollOpt;
        if (!state.votedPolls[postId]) state.interactionsCount += 1;
        state.votedPolls[postId] = optId;
        saveState();
        updateStats();
        renderFeed();
        showToast("📊 投票成功！");
        return;
      }

      // Hashtag filter
      const tagBtn = e.target.closest("[data-hashtag]");
      if (tagBtn) {
        state.hashtagFilter = tagBtn.dataset.hashtag;
        state.authorFilter = null;
        if (state.view !== "feed") switchView("feed");
        renderFeed();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      // Author filter
      const authorEl = e.target.closest("[data-author]");
      if (authorEl) {
        state.authorFilter = authorEl.dataset.author;
        state.hashtagFilter = null;
        if (state.view !== "feed") switchView("feed");
        renderFeed();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      // Wordbook save toggle
      const wbSaveBtn = e.target.closest("[data-toggle-save-word]");
      if (wbSaveBtn) {
        toggleSaveWord(wbSaveBtn.dataset.toggleSaveWord);
        return;
      }
    });

    // Delegated reply form submission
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
    applyPreferences();
    updateStats();
    syncFilterPills();
    renderRightSidebar();
    renderFeed();
    bindEvents();

    // Preload browser speech voices & populate dropdown
    if ("speechSynthesis" in window) {
      populateVoiceSelect();
      window.speechSynthesis.addEventListener("voiceschanged", populateVoiceSelect);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
