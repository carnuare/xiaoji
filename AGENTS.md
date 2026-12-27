# AGENTS.md — 小叽 (Xiǎojī)

## Philosophy
- **Learn Chinese through internet culture & everyday life**: A Twitter/Weibo-style mock social network for **HSK 1 & HSK 2** learners—short, natural posts, banter, polls, and slang rather than sterile textbook drills.
- **Zero friction, zero build**: Plain HTML/CSS/JS that opens directly via `file://` or any static server (`python3 -m http.server`). No bundlers, no npm, no ES `import/export` (avoids `file://` CORS errors).
- **Progressive & clutter-free**: Lead with ultra-short HSK 1 posts before blending in HSK 2 and internet slang; keep both PC and mobile views clean and fast (`PAGE_SIZE = 50`).

## Architecture & Script Load Order
Scripts in `index.html` share globals and must stay in this order:
1. `data.js` — `PERSONAS`, `LEXICON`, `PUNCT_RE`, base `POSTS`, `SLANG_CARDS`, `GRAMMAR_CARDS`, `AUTO_REPLIES`, `FILL_QUIZ`.
2. `i18n.js` — `UI_STRINGS` (`en`/`es` only) + Spanish maps for base `data.js` (`LEXICON_ES`, `POSTS_ES`, etc.).
3. `content/hsk1_pack.js` — Modular HSK 1 posts & official HSK 3.0 Level 1 word list (`OFFICIAL_HSK1_WORDS` [300 words], `HSK1_EXPANSION_POSTS`).
4. `content/hsk3_pack.js` — HSK 3.0 Level 1 & Level 2 expansion posts (`HSK3_EXPANSION_POSTS`).
5. `app.js` — Rendering, tokenizer, TTS, filters, wordbook, quiz, and `localStorage` (`xiaoji_hsk_state_v1`).

## Non-Obvious Gotchas & Best Practices
- **Adding content**: Put new post packs in `content/*.js` using plain Chinese `text` + inline `english`, `es`, `note`, `noteEs` (no manual `tokens` array or `i18n.js` edits needed). `hydratePost()` auto-tokenizes via longest-match against `LEXICON`.
- **Lexicon & HSK 3.0 Level 1 purity**: Every Chinese word in a post/reply must exist in both `LEXICON` and `LEXICON_ES` (aligned to **HSK 3.0**: 300 Level 1 words + 200 Level 2 words). Posts with `level: "hsk1"` must strictly use `level <= 1` words and preserve **300/300** coverage of `OFFICIAL_HSK1_WORDS`.
- **Unicode-safe tokenization**: Always iterate strings with `Array.from(text)` (never `text[i]`) so surrogate-pair emojis (`✈️`, `🇨🇳`, `🍎`) don't get split.
- **Localization (`en` / `es` only)**: Auto-detects `navigator.languages` (Spanish if `es*`, else English). Never add other UI languages unless requested; keep `UI_STRINGS.en` and `UI_STRINGS.es` keys 1:1.
- **TTS (iOS Safari & Chrome)**:
  - On iOS Safari, calling `speechSynthesis.cancel()` unconditionally before `speak()` silently drops audio—only cancel when `speaking || pending`, call `resume()` if paused, keep a module reference (`currentUtterance`) against WebKit GC, and normalize `zh_CN` → `zh-CN`.
  - Keep `isGoogleMainlandVoice()` (`Google 普通话（中国大陆）`) ranked highest so Chrome's `Auto` voice picks it by default.
- **CSS & Responsive**:
  - Keep `[hidden] { display: none !important; }` (flex containers otherwise override native `[hidden]`).
  - Scope phone fixes strictly inside `@media (max-width: 780px)` without altering desktop. Use `grid-template-columns: minmax(0, 1fr)` and `overflow-x: clip` (not `overflow-x: hidden`, which breaks `position: sticky`).
  - `.sidebar-left` is reused as the mobile `⚙️` drawer; desktop sidebars use `max-height: calc(100vh - 24px); overflow-y: auto;` so both scroll independently.

## Quick Verification
After editing JS/content, run:
```bash
node --check data.js && node --check i18n.js && node --check content/hsk1_pack.js && node --check content/hsk3_pack.js && node --check app.js
```
And verify 0 missing `LEXICON` / `LEXICON_ES` / `UI_STRINGS.es` entries and 0 non-HSK 1 tokens in `level: "hsk1"` posts.
