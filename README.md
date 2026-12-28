# 小叽 (Xiǎojī) — HSK 1 & 2 Mock Chinese Social Network

A zero-setup, Twitter/Weibo-inspired mock social network built for practicing **HSK 1 & HSK 2 Mandarin Chinese** through everyday conversations and Chinese internet culture.

## Quick Start (Zero Build Needed!)

Simply open `index.html` in your browser (double-click it, or run `python3 -m http.server`). No build step or dependencies required!

## Project Structure

```
├── index.html             # App layout & views
├── styles.css             # Light/dark themes & responsive PC/mobile styles
├── app.js                 # Feed, tokenizer, TTS, wordbook, quiz & localStorage
├── wrangler.jsonc         # Cloudflare Workers static deployment config
├── AGENTS.md              # Architecture & contributor conventions
└── data/
    ├── ui.js              # UI strings (English & Spanish)
    ├── personas.js        # Mock Chinese social network accounts
    ├── study.js           # Grammar cards, composer chips, bot replies & fill-in quizzes
    ├── vocab/
    │   ├── hsk1.js        # All 300 HSK 1 words [pinyin, en, es]
    │   ├── hsk2.js        # All HSK 2 words [pinyin, en, es]
    │   ├── slang.js       # Internet slang vocabulary + guide cards
    │   └── extras.js      # Compounds, proper names & unified LEXICON builder
    └── posts/
        ├── hsk1.js        # 48 strictly HSK 1 posts (300/300 HSK 1 coverage)
        ├── hsk2.js        # 14 HSK 2 posts
        └── mixed.js       # 8 Mixed & Internet Culture posts
```
