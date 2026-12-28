# AGENTS.md — 小叽 (Xiǎojī)

## Philosophy
- **Learn Chinese through internet culture & everyday life**: A Twitter/Weibo-style mock social network for **HSK 1 & HSK 2** learners—short, natural posts, banter, polls, and slang rather than sterile textbook drills.
- **Zero friction, zero build**: Plain HTML/CSS/JS that opens directly via `file://` or any static server (`python3 -m http.server`). No bundlers, no npm, no ES `import/export` (avoids `file://` CORS errors).
- **Progressive & clutter-free**: Lead with ultra-short HSK 1 posts before blending in HSK 2 and internet slang; keep both PC and mobile views clean and fast (`PAGE_SIZE = 50`).

## Architecture & Script Load Order
Scripts in `index.html` share globals and must stay in this order:
1. `data/ui.js` — `UI_STRINGS` (`en`/`es` only).
2. `data/personas.js` — `PERSONAS` (with inline `bioEn` & `bioEs`).
3. `data/vocab/hsk1.js` — Single source of truth for all **300 HSK 1** words (`VOCAB_HSK1` + `OFFICIAL_HSK1_WORDS`). Format: `"汉字": [pinyin, en, es]`.
4. `data/vocab/hsk2.js` — Single source of truth for all **HSK 2** words (`VOCAB_HSK2` + `OFFICIAL_HSK2_WORDS`). Format: `"汉字": [pinyin, en, es]`.
5. `data/vocab/slang.js` — Internet slang vocabulary (`VOCAB_SLANG`) + `SLANG_CARDS` (inline EN/ES).
6. `data/vocab/extras.js` — Compounds, numbers, proper names (`VOCAB_EXTRAS`), `PUNCT_RE`, and the unified `LEXICON` builder (`[pinyin, en, es, level]`).
7. `data/posts/hsk1.js` — All **HSK 1** posts (`POSTS_HSK1`, strictly HSK 1 words).
8. `data/posts/hsk2.js` — All **HSK 2** posts (`POSTS_HSK2`).
9. `data/posts/mixed.js` — All **Mixed & Internet Culture** posts (`POSTS_MIXED`).
10. `data/study.js` — `GRAMMAR_CARDS`, `COMPOSER_CHIPS`, `AUTO_REPLIES`, `FALLBACK_REPLIES`, `FILL_QUIZ` (inline EN/ES).
11. `app.js` — Rendering, tokenizer, TTS, filters, wordbook, manual word-learned tracking, quiz, and `localStorage` (`xiaoji_hsk_state_v1`).

## Non-Obvious Gotchas & Best Practices
- **Adding vocab or posts**: Edit the exact file for that tier (`data/vocab/hsk1.js`, `data/posts/hsk1.js`, etc.). Posts use plain Chinese `text` + inline `english`, `es`, `note`, `noteEs` — `hydratePost()` auto-tokenizes via longest-match against `LEXICON`.
- **Lexicon & HSK 1 purity**: Every Chinese word in a post/reply must exist in `LEXICON` (with both English and Spanish). Posts in `data/posts/hsk1.js` must strictly use `level <= 1` words and preserve **300/300** coverage of `OFFICIAL_HSK1_WORDS`.
- **Manual word tracking**: The `HSK 1 Learned (X / 300)` progress bar only counts words the user manually confirms via the `☑️ Got it` button (in the word popup or Wordbook, stored in `state.learnedWords`) — never auto-added from post `Got it`.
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
node --check data/ui.js && node --check data/personas.js && node --check data/vocab/hsk1.js && node --check data/vocab/hsk2.js && node --check data/vocab/slang.js && node --check data/vocab/extras.js && node --check data/posts/hsk1.js && node --check data/posts/hsk2.js && node --check data/posts/mixed.js && node --check data/study.js && node --check app.js
```
And verify 0 missing `LEXICON` / `UI_STRINGS.es` entries, 0 non-HSK 1 tokens in `POSTS_HSK1`, and 300/300 `OFFICIAL_HSK1_WORDS` coverage.
