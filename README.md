# 小叽 (Xiǎojī) — HSK 1 & 2 Mock Chinese Social Network

A zero-setup, Twitter/Weibo-inspired mock social network built for practicing **HSK 1 & HSK 2 Mandarin Chinese** through everyday conversations and Chinese internet culture.

## Quick Start (Zero Build Needed!)

Simply open `index.html` in your browser (double-click it, or run `open index.html` on macOS). No server, `npm install`, or build step required!

## What's Inside

- **Blended + Exclusive Feeds**: Filter posts by **All (Blended)**, **HSK 1 Exclusive** (strictly HSK 1 vocabulary), **HSK 2 Exclusive**, or **Mixed & Internet Culture** (everyday Chinese net slang like `哈哈哈`, `666`, `555`, `打卡`, `摸鱼`, `真香`, `种草`, `社恐`, `多喝热水`).
- **Translate & Pinyin (`翻译 & 拼音`) Button**: Every post and every reply has a one-click toggle showing full tone-marked **Pinyin**, natural **English translation**, and a **Grammar / Cultural Tip**.
- **Click-Any-Word Pop-up Dictionary**: Click any Chinese word in any post or reply to see its Pinyin, English meaning, HSK level tag, listen to its pronunciation, or save it to your **Wordbook (`生词本`)**.
- **Mandarin Audio (`🔊 朗读`)**: Built-in Web Speech API (`zh-CN`) audio on every post, reply, word, and example sentence, with a **Slow Audio (0.7x)** toggle for beginners.
- **Global Reading Aids**: Toggle **Pinyin above characters (`<ruby>`)**, **Mandarin Tone Colors** (1st red, 2nd green, 3rd blue, 4th purple), and **Dark Mode**.
- **Interactive Social Features**:
  - Write your own Chinese posts (with helpful HSK 1–2 quick-insert phrase chips) or reply to threads — simulated Chinese friends automatically reply back in context-aware HSK 1–2 Chinese!
  - Vote in interactive Chinese **Polls (`投票`)** and track posts you've understood (`✅ 懂了`).
- **Built-in Practice Resources**:
  - **Wordbook (`生词本`)**: Review your saved words or browse all HSK 1, HSK 2, and Net Slang vocabulary.
  - **Interactive Quiz (`小测验`)**: Vocabulary Match, Mandarin Listening Practice, and Fill-in-the-Blank sentences.
  - **Net Slang Guide (`网络热词`)** & **Grammar Cheat Sheet (`常用句型`)**.

## Files

- `index.html` — Layout and views
- `styles.css` — Light/dark Twitter-Weibo styling & responsive layout
- `data.js` — Personas, HSK 1/2 + Slang lexicon, 24 posts with multi-turn threads, polls, slang cards, grammar cards, and bot auto-replies
- `app.js` — Feed engine, word lookup popover, TTS audio, composer, polls, wordbook, quiz, and `localStorage` persistence
