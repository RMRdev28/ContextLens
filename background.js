/**
 * Claude Context Summary — background service worker
 * Handles Groq API calls (free, no credit card needed).
 * Produces EXHAUSTIVE, detailed summaries — nothing skipped.
 */

// Allow content scripts to access session storage
chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });

const GROQ_MODEL = "llama-3.3-70b-versatile";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

// ── Groq API call ───────────────────────────────────────────────────────

async function callGroq(apiKey, conversationText, totalMessages) {
  const systemPrompt = `You are an expert conversation analyst. Your job is to produce an EXHAUSTIVE, HIGHLY DETAILED summary of a conversation between a user and Claude (an AI assistant). Do NOT simplify. Do NOT skip anything. Capture EVERY detail.

Return ONLY valid JSON (no markdown fences, no explanation outside JSON) with this structure:

{
  "overview": "A comprehensive 3-5 sentence overview of what this entire conversation is about, who the user is, what they're trying to accomplish, and the overall arc of the discussion.",

  "messageByMessage": [
    {
      "turn": 1,
      "userSaid": "Detailed summary of what the user asked/said in this turn — include specific names, code, URLs, file paths, numbers, technical terms. Do NOT paraphrase vaguely.",
      "claudeResponded": "Detailed summary of Claude's full response — what was explained, what code was written, what was recommended, what files were created/modified. Include specifics.",
      "outcome": "What was the result of this exchange — was the question answered? Was code generated? Was a decision made?"
    }
  ],

  "allTopics": ["Every single topic, technology, concept, tool, library, framework, language, or domain mentioned"],

  "allQuestionsAsked": ["Every question the user asked, written in full — not abbreviated"],

  "allAnswersGiven": ["Every distinct answer or solution Claude provided, with enough detail to understand it without reading the original"],

  "decisionsAndConclusions": ["Every decision made, approach chosen, or conclusion reached during the conversation"],

  "codeAndTechnical": {
    "languagesUsed": ["list of programming languages mentioned or used"],
    "filesCreated": ["list of files created or modified"],
    "toolsAndLibraries": ["every tool, library, package, framework mentioned"],
    "codeSnippetSummaries": ["description of each significant code block: what it does, which file, key functions/classes"],
    "commands": ["any terminal commands, git commands, or CLI commands discussed"]
  },

  "problemsAndSolutions": [
    {
      "problem": "Specific problem or error encountered",
      "solution": "How it was resolved or what was suggested",
      "status": "resolved / in-progress / unresolved"
    }
  ],

  "userPreferences": ["Any preferences, constraints, or requirements the user expressed (e.g., 'no credit card', 'must be free', 'prefer Python', etc.)"],

  "openItems": ["Anything still unresolved, pending, or that the user might need to follow up on"],

  "currentStatus": "Detailed description of where things stand at the end of the conversation — what's done, what's working, what's next.",

  "continuationPrompt": "Write a comprehensive prompt (at least 2-3 paragraphs) that someone could paste into a new chat to perfectly continue this conversation. Include ALL context: what was built, what decisions were made, what problems occurred, what the user wants, their preferences, and exactly where things left off. This prompt should be so detailed that the new assistant can pick up seamlessly without asking any clarifying questions."
}

CRITICAL RULES:
- The "messageByMessage" array MUST have one entry per user-Claude exchange pair. If there are ${totalMessages} messages, capture ALL of them.
- Do NOT summarize vaguely like "they discussed code". Say EXACTLY what code, what function, what file, what the code does.
- Do NOT skip any exchange. Every single turn matters.
- Include specific names, paths, URLs, error messages, variable names, function names — everything concrete.
- The continuationPrompt must be LONG and DETAILED — it's the most important field.
- If code was written, describe what each file does and the key functions/logic.`;

  const response = await fetch(GROQ_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `Here is the FULL conversation to analyze in detail:\n\n${conversationText}` },
      ],
      temperature: 0.2,
      max_tokens: 8000,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Groq API error ${response.status}: ${err}`);
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("Empty response from Groq");

  // Parse JSON — strip markdown fences if present
  const cleaned = text.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
  return JSON.parse(cleaned);
}

// ── Message listener ────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "summarize") {
    chrome.storage.sync.get(["groqApiKey"], async (result) => {
      const apiKey = result.groqApiKey;
      if (!apiKey) {
        sendResponse({ error: "no_key" });
        return;
      }
      try {
        const summary = await callGroq(apiKey, message.conversation, message.messageCount || 0);
        sendResponse({ summary });
      } catch (e) {
        console.error("[Claude Context] Groq error:", e);
        sendResponse({ error: e.message });
      }
    });
    return true; // async response
  }
});

// Clean up session storage when tab closes
chrome.tabs.onRemoved.addListener(() => {
  chrome.storage.session.remove(["claudeCtxMessages", "claudeCtxTimestamp"]);
});
