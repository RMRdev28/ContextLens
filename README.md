# Claude Context Summary — Chrome Extension

A Chrome extension that runs on **claude.ai** and uses **Google Gemini Flash** (free) to generate intelligent context summaries of your conversations.

## Setup (2 minutes)

### 1. Get a free Gemini API key
1. Go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey)
2. Sign in with your Google account
3. Click **Create API Key** — copy it

### 2. Install the extension
1. Open Chrome → go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** → select the `claude-context` folder
4. Right-click the extension icon in the toolbar → **Options**
5. Paste your Gemini API key → click **Save**

### 3. Use it
1. Go to **claude.ai** — open any conversation (new or old)
2. Click the **purple button** (bottom-right corner)
3. Click **Summarize** — the AI analyzes the full conversation
4. Use **Export Prompt** to copy a continuation prompt for a new chat

## Features

- **AI-powered summaries** — Gemini Flash extracts topics, questions, decisions, key points, and current status
- **Works on old conversations** — open any previous chat and summarize it
- **Export Prompt** — generates a context-rich prompt for continuing the conversation elsewhere
- **Copy & Download** — copy summary text or save as `.txt`
- **Draggable & collapsible** panel
- **Real-time message detection** — tracks new messages via MutationObserver
- **SPA-aware** — resets when you switch between conversations
- **Free** — Gemini Flash has no cost, no credit card required

## Files

| File | Purpose |
|------|---------|
| `manifest.json` | Manifest V3 config |
| `content.js` | DOM scraper, sidebar UI, message passing |
| `sidebar.css` | Panel styles |
| `background.js` | Gemini API calls |
| `options.html/js` | API key settings page |
| `icons/` | Extension icons |
