/**
 * Claude Context Summary — content script
 * Scrapes claude.ai conversations and sends them to Groq for
 * EXHAUSTIVE detailed summarization — every detail captured.
 */

(() => {
  "use strict";

  if (window.__claudeCtxInjected) return;
  window.__claudeCtxInjected = true;

  // ─── State ────────────────────────────────────────────────────────────
  let messages = [];
  let lastSummary = null;
  let panelOpen = false;
  let collapsed = false;
  let isLoading = false;

  // ─── DOM Selectors (resilient fallbacks) ──────────────────────────────

  const TURN_SELECTORS = [
    "[data-testid='conversation-turn']",
    ".conversation-turn",
    "[class*='ConversationTurn']",
    "[class*='conversation-turn']",
    "[class*='ThreadMessage']",
    "[class*='message-row']",
    "div[data-is-streaming]",
  ];

  const USER_SELECTORS = [
    "[data-testid='user-message']",
    "[class*='UserMessage']",
    "[class*='user-message']",
    ".font-user-message",
    "[data-message-author-role='user']",
  ];

  const ASSISTANT_SELECTORS = [
    "[data-testid='assistant-message']",
    "[class*='AssistantMessage']",
    "[class*='assistant-message']",
    ".font-claude-message",
    "[data-message-author-role='assistant']",
  ];

  const CHAT_CONTAINER_SELECTORS = [
    "[class*='thread-content']",
    "[class*='ThreadContent']",
    "[class*='conversation-content']",
    "main",
    "[role='main']",
    "#__next main",
  ];

  // ─── DOM Helpers ──────────────────────────────────────────────────────

  function qsAll(parent, selectors) {
    for (const sel of selectors) {
      try {
        const els = parent.querySelectorAll(sel);
        if (els.length > 0) return els;
      } catch (_) {}
    }
    return [];
  }

  function qs(parent, selectors) {
    for (const sel of selectors) {
      try {
        const el = parent.querySelector(sel);
        if (el) return el;
      } catch (_) {}
    }
    return null;
  }

  function extractText(el) {
    if (!el) return "";
    const clone = el.cloneNode(true);
    clone.querySelectorAll("button, [role='toolbar'], nav, header, footer").forEach(n => n.remove());
    return (clone.innerText || clone.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
  }

  function escapeHtml(str) {
    const d = document.createElement("div");
    d.textContent = str;
    return d.innerHTML;
  }

  // ─── Scraper ──────────────────────────────────────────────────────────

  function scrapeConversation() {
    const scraped = [];

    const turns = qsAll(document, TURN_SELECTORS);
    if (turns.length > 0) {
      turns.forEach(turn => {
        const userEl = qs(turn, USER_SELECTORS);
        const assistEl = qs(turn, ASSISTANT_SELECTORS);
        if (userEl) {
          const text = extractText(userEl);
          if (text) scraped.push({ role: "user", text });
        }
        if (assistEl) {
          const text = extractText(assistEl);
          if (text) scraped.push({ role: "assistant", text });
        }
        if (!userEl && !assistEl) {
          const text = extractText(turn);
          if (!text) return;
          const lastRole = scraped.length ? scraped[scraped.length - 1].role : "assistant";
          scraped.push({ role: lastRole === "user" ? "assistant" : "user", text });
        }
      });
    }

    if (scraped.length === 0) {
      const userEls = qsAll(document, USER_SELECTORS);
      const assistEls = qsAll(document, ASSISTANT_SELECTORS);
      const all = [];
      userEls.forEach(el => all.push({ el, role: "user" }));
      assistEls.forEach(el => all.push({ el, role: "assistant" }));
      all.sort((a, b) => {
        const pos = a.el.compareDocumentPosition(b.el);
        return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });
      all.forEach(({ el, role }) => {
        const text = extractText(el);
        if (text) scraped.push({ role, text });
      });
    }

    return scraped;
  }

  /** Format ALL messages — no truncation, send everything to the AI. */
  function formatConversation(msgs) {
    return msgs.map((m, i) => {
      const role = m.role === "user" ? "USER" : "CLAUDE";
      return `--- Message ${i + 1} [${role}] ---\n${m.text}`;
    }).join("\n\n");
  }

  // ─── Storage ──────────────────────────────────────────────────────────

  function saveState() {
    try {
      if (chrome?.storage?.session) {
        chrome.storage.session.set({
          claudeCtxMessages: messages,
          claudeCtxSummary: lastSummary,
        });
      }
    } catch (_) {}
  }

  function loadState() {
    try {
      if (chrome?.storage?.session) {
        chrome.storage.session.get(["claudeCtxMessages", "claudeCtxSummary"], result => {
          if (result?.claudeCtxMessages?.length) messages = result.claudeCtxMessages;
          if (result?.claudeCtxSummary) lastSummary = result.claudeCtxSummary;
          if (panelOpen) renderPanel();
        });
      }
    } catch (_) {}
  }

  // ─── Groq Summarize ──────────────────────────────────────────────────

  function summarizeWithAI() {
    if (messages.length === 0) return;
    if (isLoading) return;

    isLoading = true;
    renderPanel();

    const conversationText = formatConversation(messages);

    chrome.runtime.sendMessage(
      { type: "summarize", conversation: conversationText, messageCount: messages.length },
      response => {
        isLoading = false;

        if (chrome.runtime.lastError) {
          showToast("Extension error — try refreshing");
          renderPanel();
          return;
        }

        if (response?.error === "no_key") {
          lastSummary = { _noKey: true };
          renderPanel();
          return;
        }

        if (response?.error) {
          showToast("AI error: " + response.error.slice(0, 100));
          renderPanel();
          return;
        }

        if (response?.summary) {
          lastSummary = response.summary;
          saveState();
          renderPanel();
          showToast("Full summary ready!");
        }
      }
    );
  }

  // ─── Toast ────────────────────────────────────────────────────────────

  function showToast(text) {
    let toast = document.getElementById("claude-ctx-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "claude-ctx-toast";
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 2500);
  }

  // ─── UI ───────────────────────────────────────────────────────────────

  function injectUI() {
    const toggle = document.createElement("button");
    toggle.id = "claude-ctx-toggle";
    toggle.title = "Context Summary";
    toggle.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>`;
    document.body.appendChild(toggle);

    const panel = document.createElement("div");
    panel.id = "claude-ctx-panel";
    panel.innerHTML = `
      <div id="claude-ctx-header">
        <h3>Context Summary</h3>
        <div id="claude-ctx-header-actions">
          <button id="claude-ctx-collapse" title="Collapse">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
          <button id="claude-ctx-close" title="Close">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>
      <div id="claude-ctx-stats">
        <span id="claude-ctx-stat-msgs">0 messages</span>
      </div>
      <div id="claude-ctx-body">
        <p class="ctx-empty">Open a conversation, then click <strong>Summarize</strong>.</p>
      </div>
      <div id="claude-ctx-footer">
        <button id="claude-ctx-summarize" class="primary">Summarize</button>
        <button id="claude-ctx-export">Export Prompt</button>
        <button id="claude-ctx-copy">Copy All</button>
        <button id="claude-ctx-download">Download</button>
      </div>
    `;
    document.body.appendChild(panel);

    // Events
    toggle.addEventListener("click", () => {
      panelOpen = !panelOpen;
      panel.classList.toggle("open", panelOpen);
      if (panelOpen) {
        toggle.classList.remove("has-data");
        const scraped = scrapeConversation();
        if (scraped.length > 0) messages = scraped;
        renderPanel();
      }
    });

    document.getElementById("claude-ctx-close").addEventListener("click", () => {
      panelOpen = false;
      panel.classList.remove("open");
    });

    document.getElementById("claude-ctx-collapse").addEventListener("click", () => {
      collapsed = !collapsed;
      panel.classList.toggle("collapsed", collapsed);
      const btn = document.getElementById("claude-ctx-collapse");
      btn.innerHTML = collapsed
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>'
        : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>';
    });

    document.getElementById("claude-ctx-summarize").addEventListener("click", () => {
      const scraped = scrapeConversation();
      if (scraped.length > 0) messages = scraped;
      if (messages.length === 0) {
        showToast("No messages found to summarize");
        return;
      }
      summarizeWithAI();
    });

    document.getElementById("claude-ctx-export").addEventListener("click", () => {
      if (!lastSummary?.continuationPrompt) {
        showToast("Summarize first!");
        return;
      }
      navigator.clipboard.writeText(lastSummary.continuationPrompt).then(() => showToast("Continuation prompt copied!"));
    });

    document.getElementById("claude-ctx-copy").addEventListener("click", () => {
      if (!lastSummary) {
        showToast("Summarize first!");
        return;
      }
      const text = buildFullText(lastSummary);
      navigator.clipboard.writeText(text).then(() => showToast("Full summary copied!"));
    });

    document.getElementById("claude-ctx-download").addEventListener("click", () => {
      if (!lastSummary) {
        showToast("Summarize first!");
        return;
      }
      const text = buildFullText(lastSummary);
      const blob = new Blob([text], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `claude-context-${new Date().toISOString().slice(0, 10)}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Downloaded!");
    });

    makeDraggable(panel, document.getElementById("claude-ctx-header"));
    console.log("[Claude Context] UI injected");
  }

  /** Build full-text export with ALL details. */
  function buildFullText(s) {
    const lines = [];
    lines.push("════════════════════════════════════════");
    lines.push("  CLAUDE CONVERSATION — FULL CONTEXT");
    lines.push("════════════════════════════════════════\n");

    if (s.overview) {
      lines.push("OVERVIEW");
      lines.push("--------");
      lines.push(s.overview + "\n");
    }

    if (s.messageByMessage?.length) {
      lines.push("DETAILED EXCHANGE LOG");
      lines.push("---------------------");
      s.messageByMessage.forEach(m => {
        lines.push(`\nTurn ${m.turn}:`);
        lines.push(`  User: ${m.userSaid}`);
        lines.push(`  Claude: ${m.claudeResponded}`);
        if (m.outcome) lines.push(`  Outcome: ${m.outcome}`);
      });
      lines.push("");
    }

    if (s.allTopics?.length) {
      lines.push("ALL TOPICS");
      lines.push("----------");
      s.allTopics.forEach(t => lines.push(`  - ${t}`));
      lines.push("");
    }

    if (s.allQuestionsAsked?.length) {
      lines.push("ALL QUESTIONS ASKED");
      lines.push("-------------------");
      s.allQuestionsAsked.forEach(q => lines.push(`  - ${q}`));
      lines.push("");
    }

    if (s.allAnswersGiven?.length) {
      lines.push("ALL ANSWERS & SOLUTIONS");
      lines.push("-----------------------");
      s.allAnswersGiven.forEach(a => lines.push(`  - ${a}`));
      lines.push("");
    }

    if (s.decisionsAndConclusions?.length) {
      lines.push("DECISIONS & CONCLUSIONS");
      lines.push("-----------------------");
      s.decisionsAndConclusions.forEach(d => lines.push(`  - ${d}`));
      lines.push("");
    }

    if (s.codeAndTechnical) {
      const c = s.codeAndTechnical;
      lines.push("TECHNICAL DETAILS");
      lines.push("-----------------");
      if (c.languagesUsed?.length) lines.push(`  Languages: ${c.languagesUsed.join(", ")}`);
      if (c.filesCreated?.length) {
        lines.push("  Files:");
        c.filesCreated.forEach(f => lines.push(`    - ${f}`));
      }
      if (c.toolsAndLibraries?.length) {
        lines.push("  Tools & Libraries:");
        c.toolsAndLibraries.forEach(t => lines.push(`    - ${t}`));
      }
      if (c.codeSnippetSummaries?.length) {
        lines.push("  Code summaries:");
        c.codeSnippetSummaries.forEach(cs => lines.push(`    - ${cs}`));
      }
      if (c.commands?.length) {
        lines.push("  Commands:");
        c.commands.forEach(cmd => lines.push(`    $ ${cmd}`));
      }
      lines.push("");
    }

    if (s.problemsAndSolutions?.length) {
      lines.push("PROBLEMS & SOLUTIONS");
      lines.push("--------------------");
      s.problemsAndSolutions.forEach((ps, i) => {
        lines.push(`  ${i + 1}. Problem: ${ps.problem}`);
        lines.push(`     Solution: ${ps.solution}`);
        lines.push(`     Status: ${ps.status}`);
      });
      lines.push("");
    }

    if (s.userPreferences?.length) {
      lines.push("USER PREFERENCES & CONSTRAINTS");
      lines.push("------------------------------");
      s.userPreferences.forEach(p => lines.push(`  - ${p}`));
      lines.push("");
    }

    if (s.openItems?.length) {
      lines.push("OPEN / PENDING ITEMS");
      lines.push("--------------------");
      s.openItems.forEach(o => lines.push(`  - ${o}`));
      lines.push("");
    }

    if (s.currentStatus) {
      lines.push("CURRENT STATUS");
      lines.push("--------------");
      lines.push(s.currentStatus + "\n");
    }

    if (s.continuationPrompt) {
      lines.push("════════════════════════════════════════");
      lines.push("  CONTINUATION PROMPT");
      lines.push("  (paste this into a new chat to continue)");
      lines.push("════════════════════════════════════════\n");
      lines.push(s.continuationPrompt);
    }

    return lines.join("\n");
  }

  function makeDraggable(panel, handle) {
    let isDragging = false;
    let startX, startY, origX, origY;

    handle.addEventListener("mousedown", e => {
      if (e.target.tagName === "BUTTON") return;
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = panel.getBoundingClientRect();
      origX = rect.left;
      origY = rect.top;
      e.preventDefault();
    });

    document.addEventListener("mousemove", e => {
      if (!isDragging) return;
      panel.style.left = `${origX + (e.clientX - startX)}px`;
      panel.style.top = `${origY + (e.clientY - startY)}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
    });

    document.addEventListener("mouseup", () => { isDragging = false; });
  }

  // ─── Panel Rendering ─────────────────────────────────────────────────

  function renderPanel() {
    const body = document.getElementById("claude-ctx-body");
    const statMsgs = document.getElementById("claude-ctx-stat-msgs");
    if (!body) return;

    statMsgs.textContent = `${messages.length} messages`;

    if (isLoading) {
      body.innerHTML = `
        <div class="ctx-loading">
          <div class="ctx-spinner"></div>
          <p>Deep-analyzing entire conversation...</p>
          <p class="ctx-loading-sub">This may take a few seconds</p>
        </div>`;
      return;
    }

    if (lastSummary?._noKey) {
      body.innerHTML = `
        <div class="ctx-empty">
          <p><strong>API key needed</strong></p>
          <p>Right-click the extension icon &rarr; Options<br>to add your free Groq API key.</p>
          <p class="ctx-help-link">Get one free at <strong>console.groq.com</strong> (no credit card)</p>
        </div>`;
      return;
    }

    if (!lastSummary) {
      if (messages.length > 0) {
        body.innerHTML = `<p class="ctx-empty">Found <strong>${messages.length} messages</strong>.<br>Click <strong>Summarize</strong> for a full detailed analysis.</p>`;
      } else {
        body.innerHTML = '<p class="ctx-empty">Open a conversation, then click <strong>Summarize</strong>.</p>';
      }
      return;
    }

    const s = lastSummary;
    let html = "";

    // Overview
    if (s.overview) {
      html += `<div class="ctx-section-title">Overview</div>`;
      html += `<p class="ctx-overview">${escapeHtml(s.overview)}</p>`;
    }

    // Message-by-message log
    if (s.messageByMessage?.length) {
      html += `<div class="ctx-section-title">Exchange Log (${s.messageByMessage.length} turns)</div>`;
      html += '<div class="ctx-exchanges">';
      s.messageByMessage.forEach(m => {
        html += `<div class="ctx-exchange">`;
        html += `<div class="ctx-turn-num">Turn ${escapeHtml(String(m.turn))}</div>`;
        html += `<div class="ctx-turn-user"><span class="ctx-role-badge user">User</span> ${escapeHtml(m.userSaid)}</div>`;
        html += `<div class="ctx-turn-claude"><span class="ctx-role-badge claude">Claude</span> ${escapeHtml(m.claudeResponded)}</div>`;
        if (m.outcome) html += `<div class="ctx-turn-outcome">Outcome: ${escapeHtml(m.outcome)}</div>`;
        html += `</div>`;
      });
      html += '</div>';
    }

    // Topics
    if (s.allTopics?.length) {
      html += '<div class="ctx-section-title">All Topics</div><div class="ctx-tags">';
      s.allTopics.forEach(t => { html += `<span class="ctx-tag">${escapeHtml(t)}</span>`; });
      html += "</div>";
    }

    // Questions
    if (s.allQuestionsAsked?.length) {
      html += `<div class="ctx-section-title">All Questions Asked (${s.allQuestionsAsked.length})</div><ul>`;
      s.allQuestionsAsked.forEach(q => { html += `<li>${escapeHtml(q)}</li>`; });
      html += "</ul>";
    }

    // Answers
    if (s.allAnswersGiven?.length) {
      html += `<div class="ctx-section-title">All Answers & Solutions (${s.allAnswersGiven.length})</div><ul>`;
      s.allAnswersGiven.forEach(a => { html += `<li>${escapeHtml(a)}</li>`; });
      html += "</ul>";
    }

    // Decisions
    if (s.decisionsAndConclusions?.length) {
      html += `<div class="ctx-section-title">Decisions & Conclusions</div><ul>`;
      s.decisionsAndConclusions.forEach(d => { html += `<li>${escapeHtml(d)}</li>`; });
      html += "</ul>";
    }

    // Technical details
    if (s.codeAndTechnical) {
      const c = s.codeAndTechnical;
      const hasTech = c.languagesUsed?.length || c.filesCreated?.length || c.toolsAndLibraries?.length || c.codeSnippetSummaries?.length || c.commands?.length;
      if (hasTech) {
        html += '<div class="ctx-section-title">Technical Details</div>';
        html += '<div class="ctx-tech">';
        if (c.languagesUsed?.length) {
          html += `<div class="ctx-tech-row"><strong>Languages:</strong> ${c.languagesUsed.map(escapeHtml).join(", ")}</div>`;
        }
        if (c.filesCreated?.length) {
          html += `<div class="ctx-tech-row"><strong>Files:</strong></div><ul>`;
          c.filesCreated.forEach(f => { html += `<li class="ctx-file">${escapeHtml(f)}</li>`; });
          html += "</ul>";
        }
        if (c.toolsAndLibraries?.length) {
          html += `<div class="ctx-tech-row"><strong>Tools & Libraries:</strong></div><div class="ctx-tags">`;
          c.toolsAndLibraries.forEach(t => { html += `<span class="ctx-tag tech">${escapeHtml(t)}</span>`; });
          html += "</div>";
        }
        if (c.codeSnippetSummaries?.length) {
          html += `<div class="ctx-tech-row"><strong>Code:</strong></div><ul>`;
          c.codeSnippetSummaries.forEach(cs => { html += `<li>${escapeHtml(cs)}</li>`; });
          html += "</ul>";
        }
        if (c.commands?.length) {
          html += `<div class="ctx-tech-row"><strong>Commands:</strong></div><div class="ctx-commands">`;
          c.commands.forEach(cmd => { html += `<div class="ctx-cmd">$ ${escapeHtml(cmd)}</div>`; });
          html += "</div>";
        }
        html += '</div>';
      }
    }

    // Problems & Solutions
    if (s.problemsAndSolutions?.length) {
      html += `<div class="ctx-section-title">Problems & Solutions</div>`;
      s.problemsAndSolutions.forEach(ps => {
        const statusClass = ps.status === "resolved" ? "resolved" : ps.status === "unresolved" ? "unresolved" : "progress";
        html += `<div class="ctx-problem">`;
        html += `<div class="ctx-problem-label">Problem:</div><div>${escapeHtml(ps.problem)}</div>`;
        html += `<div class="ctx-problem-label">Solution:</div><div>${escapeHtml(ps.solution)}</div>`;
        html += `<span class="ctx-status-badge ${statusClass}">${escapeHtml(ps.status)}</span>`;
        html += `</div>`;
      });
    }

    // User preferences
    if (s.userPreferences?.length) {
      html += `<div class="ctx-section-title">User Preferences</div><ul>`;
      s.userPreferences.forEach(p => { html += `<li>${escapeHtml(p)}</li>`; });
      html += "</ul>";
    }

    // Open items
    if (s.openItems?.length) {
      html += `<div class="ctx-section-title">Open / Pending Items</div><ul class="ctx-open-items">`;
      s.openItems.forEach(o => { html += `<li>${escapeHtml(o)}</li>`; });
      html += "</ul>";
    }

    // Current status
    if (s.currentStatus) {
      html += `<div class="ctx-section-title">Current Status</div>`;
      html += `<p class="ctx-status">${escapeHtml(s.currentStatus)}</p>`;
    }

    // Continuation prompt preview
    if (s.continuationPrompt) {
      html += `<div class="ctx-section-title">Continuation Prompt</div>`;
      html += `<div class="ctx-continuation">${escapeHtml(s.continuationPrompt)}</div>`;
    }

    body.innerHTML = html || '<p class="ctx-empty">Summary is empty — try again.</p>';
  }

  // ─── Mutation Observer ────────────────────────────────────────────────

  let debounceTimer = null;

  function onDomMutation() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const scraped = scrapeConversation();
      if (scraped.length > 0 && scraped.length !== messages.length) {
        messages = scraped;
        saveState();
        // Pulse the toggle to indicate new data
        const toggleBtn = document.getElementById("claude-ctx-toggle");
        if (toggleBtn && !panelOpen) toggleBtn.classList.add("has-data");
        if (panelOpen) {
          const statMsgs = document.getElementById("claude-ctx-stat-msgs");
          if (statMsgs) statMsgs.textContent = `${messages.length} messages`;
        }
      }
    }, 1000);
  }

  function startObserver() {
    let target = qs(document, CHAT_CONTAINER_SELECTORS) || document.body;
    const observer = new MutationObserver(onDomMutation);
    observer.observe(target, { childList: true, subtree: true, characterData: true });

    let lastUrl = location.href;
    const urlObserver = new MutationObserver(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        messages = [];
        lastSummary = null;
        saveState();
        if (panelOpen) renderPanel();
        setTimeout(() => waitForMessagesAndScrape(), 1500);
      }
    });
    urlObserver.observe(document.body, { childList: true, subtree: true });
  }

  function waitForMessagesAndScrape() {
    const delays = [500, 1000, 1500, 2000, 3000, 4000];
    let attempt = 0;
    let lastCount = 0;
    let stableChecks = 0;

    function tryOnce() {
      const scraped = scrapeConversation();
      if (scraped.length > 0 && scraped.length === lastCount) {
        stableChecks++;
        if (stableChecks >= 2) {
          messages = scraped;
          saveState();
          if (panelOpen) renderPanel();
          console.log(`[Claude Context] Scraped ${messages.length} messages`);
          return;
        }
      } else {
        stableChecks = 0;
      }
      lastCount = scraped.length;
      if (attempt < delays.length) {
        setTimeout(tryOnce, delays[attempt]);
        attempt++;
      } else if (scraped.length > 0) {
        messages = scraped;
        saveState();
        if (panelOpen) renderPanel();
        console.log(`[Claude Context] Scraped ${messages.length} messages (timeout)`);
      }
    }
    tryOnce();
  }

  // ─── Init ─────────────────────────────────────────────────────────────

  console.log("[Claude Context] Extension loaded on", location.href);
  injectUI();
  loadState();
  startObserver();
  setTimeout(() => waitForMessagesAndScrape(), 2000);
})();
