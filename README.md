# ContextLens — Chrome Extension

A Chrome extension that runs on **claude.ai** and uses **Groq's Llama 3.3 70B** (free, no credit card) to generate exhaustive, detailed context summaries of your conversations.

## Setup (2 minutes)

### 1. Get a free Groq API key
1. Go to [console.groq.com](https://console.groq.com)
2. Sign in with Google (no credit card needed)
3. Go to **API Keys** → **Create API Key** → copy it (starts with `gsk_`)

### 2. Install the extension
1. Open Chrome → go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** → select this folder
4. Right-click the extension icon in the toolbar → **Options**
5. Paste your Groq API key → click **Save**

### 3. Use it
1. Go to **claude.ai** — open any conversation (new or old)
2. Click the **purple button** (bottom-right corner)
3. Click **Summarize** — the AI deep-analyzes the full conversation
4. Use **Export Prompt** to copy a continuation prompt for a new chat

## What you get in a summary

The AI produces a full detailed breakdown:

- **Overview** — what the conversation is about, who the user is, the overall arc
- **Exchange log** — every single turn summarized: what you said, what Claude said, the outcome
- **All topics** — every technology, concept, tool, library mentioned
- **All questions asked** — every question in full, not abbreviated
- **All answers given** — every solution Claude provided, with enough detail to stand alone
- **Decisions & conclusions** — every choice made or approach selected
- **Technical details** — languages, files created, tools/libraries, code summaries, commands
- **Problems & solutions** — every issue encountered, how it was resolved, and status (resolved/in-progress/unresolved)
- **User preferences** — constraints expressed (e.g., "must be free", "no credit card")
- **Open items** — anything still pending or unresolved
- **Current status** — exactly where things stand
- **Continuation prompt** — a detailed, multi-paragraph prompt you can paste into a new chat to continue seamlessly

## Features

- **AI-powered deep summaries** — Groq Llama 3.3 70B analyzes every message, nothing skipped
- **Works on previous conversations** — open any old chat and summarize it
- **Export Prompt** — copies a ready-to-paste continuation prompt
- **Copy All** — copies the full formatted summary to clipboard
- **Download** — saves the summary as a `.txt` file
- **Glassmorphism UI** — frosted glass panel with smooth animations
- **Draggable & collapsible** — move the panel anywhere, collapse to header only
- **Pulse indicator** — toggle button pulses when new messages are detected
- **SVG icons** — clean iconography throughout
- **Real-time detection** — MutationObserver tracks new messages as they appear
- **SPA-aware** — resets automatically when switching between conversations
- **Session storage** — conversation state clears when the tab closes
- **Resilient selectors** — multiple fallback CSS selectors for scraping in case the DOM changes
- **Free** — Groq is 100% free with no credit card required

## Files

| File | Purpose |
|------|---------|
| `manifest.json` | Manifest V3 config with permissions for claude.ai and Groq API |
| `content.js` | DOM scraper, sidebar UI injection, message passing to background |
| `sidebar.css` | Glassmorphism panel styles, animations, all component styling |
| `background.js` | Groq API calls with detailed summarization prompt |
| `options.html` | Settings page for API key |
| `options.js` | Settings page logic with key validation |
| `icons/` | Extension icons (16/48/128px) |

## Privacy

- Conversation text is sent to **Groq's API** for summarization only
- Nothing is stored on external servers
- No data is collected, tracked, or shared
- Session storage clears when you close the tab
