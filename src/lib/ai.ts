export type AiProvider = "gemini" | "openrouter" | "openai";

export interface AiSettings {
  provider: AiProvider;
  geminiKey: string;
  geminiModel: string;
  openrouterKey: string;
  openrouterModel: string;
  openaiKey: string;
  openaiModel: string;
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: "gemini",
  geminiKey: "",
  geminiModel: "gemini-2.0-flash",
  openrouterKey: "",
  openrouterModel: "google/gemini-2.0-flash-001",
  openaiKey: "",
  openaiModel: "gpt-4o-mini",
};

export const PROVIDER_MODELS: Record<AiProvider, { id: string; name: string }[]> = {
  gemini: [
    { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash (Fast & Modern)" },
    { id: "gemini-1.5-flash", name: "Gemini 1.5 Flash (Lightweight)" },
    { id: "gemini-1.5-pro", name: "Gemini 1.5 Pro (High Reasoning)" },
  ],
  openrouter: [
    { id: "google/gemini-2.0-flash-001", name: "Gemini 2.0 Flash (OpenRouter)" },
    { id: "meta-llama/llama-3.3-70b-instruct", name: "Llama 3.3 70B (OpenRouter)" },
    { id: "anthropic/claude-3.5-sonnet", name: "Claude 3.5 Sonnet (OpenRouter)" },
    { id: "deepseek/deepseek-chat", name: "DeepSeek V3 (OpenRouter)" },
  ],
  openai: [
    { id: "gpt-4o-mini", name: "GPT-4o Mini (Fast)" },
    { id: "gpt-4o", name: "GPT-4o (Omni Reasoning)" },
  ],
};

export function getAiSettings(): AiSettings {
  if (typeof window === "undefined") return DEFAULT_AI_SETTINGS;
  try {
    const raw = localStorage.getItem("coral_ai_settings") || localStorage.getItem("helix_ai_settings");
    if (!raw) return DEFAULT_AI_SETTINGS;
    return { ...DEFAULT_AI_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveAiSettings(settings: Partial<AiSettings>): AiSettings {
  const current = getAiSettings();
  const updated = { ...current, ...settings };
  if (typeof window !== "undefined") {
    localStorage.setItem("coral_ai_settings", JSON.stringify(updated));
  }
  return updated;
}

export function getActiveApiKey(settings: AiSettings): string {
  switch (settings.provider) {
    case "gemini":
      return settings.geminiKey.trim();
    case "openrouter":
      return settings.openrouterKey.trim();
    case "openai":
      return settings.openaiKey.trim();
  }
}

export function getActiveModel(settings: AiSettings): string {
  switch (settings.provider) {
    case "gemini":
      return settings.geminiModel || "gemini-2.0-flash";
    case "openrouter":
      return settings.openrouterModel || "google/gemini-2.0-flash-001";
    case "openai":
      return settings.openaiModel || "gpt-4o-mini";
  }
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  snippet?: string;
  timestamp: number;
  fileName?: string;
}

export interface AiPromptRequest {
  userPrompt: string;
  activeFileName?: string;
  selectedText?: string;
  contextCode?: string;
  compilerLog?: string;
  chatHistory?: ChatMessage[];
  settings?: AiSettings;
}

export async function executeAiCompletion(request: AiPromptRequest): Promise<string> {
  const settings = request.settings || getAiSettings();
  const apiKey = getActiveApiKey(settings);

  if (!apiKey) {
    throw new Error(
      `Please provide an API key for ${settings.provider.toUpperCase()} in Settings.`
    );
  }

  const model = getActiveModel(settings);

  // Prepare LaTeX specialized system instruction
  const systemPrompt = `You are an expert LaTeX assistant integrated into Coral LaTeX Studio.
Your role is to assist authors in writing, fixing, formatting, and generating valid, professional LaTeX code.

Key LaTeX Structural Rules:
1. Preamble vs Document Body:
   - Package imports (\\usepackage{...}), metadata (\\title{...}, \\author{...}, \\date{...}), and macros MUST be placed in the PREAMBLE before \\begin{document}.
   - Content such as paragraphs, sections, tables, equations, and figures MUST be placed INSIDE \\begin{document} ... \\end{document}.
   - NEVER place unescaped raw text, notes, or body text into the preamble as this causes "LaTeX Error: Missing \\begin{document}".
2. Commands:
   - When asked to add or change a title, provide \\title{...}.
   - When asked to add or change an author, provide \\author{...}.
   - Avoid unescaped special characters (e.g. use \\$, \\%, \\&, \\_ where appropriate in text mode).
3. Compiler Error Diagnostics:
   - If an error log is provided, diagnose the exact failure reason and provide the corrected code.
4. Formatting Output:
   - Always enclose generated LaTeX snippets in markdown code blocks:
\`\`\`latex
... code ...
\`\`\`
   - Provide a brief, helpful explanation with the snippet.`;

  let promptContent = request.userPrompt;
  if (request.compilerLog && request.compilerLog.trim()) {
    promptContent += `\n\nRecent Compiler Log / Error:\n\`\`\`\n${request.compilerLog.trim().slice(-1500)}\n\`\`\``;
  }
  if (request.selectedText && request.selectedText.trim()) {
    promptContent += `\n\nSelected Text in Document:\n\`\`\`latex\n${request.selectedText.trim()}\n\`\`\``;
  }
  if (request.contextCode && request.contextCode.trim()) {
    const preview = request.contextCode.trim().slice(0, 3000);
    promptContent += `\n\nCurrent Document Context (${request.activeFileName || "document.tex"}):\n\`\`\`latex\n${preview}\n\`\`\``;
  }

  // Build message history
  const historyMessages = (request.chatHistory || []).slice(-4).map((msg) => ({
    role: msg.role === "assistant" ? ("assistant" as const) : ("user" as const),
    content: msg.content,
  }));

  if (settings.provider === "gemini") {
    // Google Gemini REST API
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const geminiContents = [
      ...historyMessages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      {
        role: "user",
        parts: [{ text: `${systemPrompt}\n\nTask:\n${promptContent}` }],
      },
    ];

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: geminiContents,
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 2048,
        },
      }),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      const msg = errJson?.error?.message || `HTTP ${res.status}: ${res.statusText}`;
      throw new Error(`Gemini Error: ${msg}`);
    }

    const data = await res.json();
    const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!candidateText) {
      throw new Error("Gemini returned an empty response.");
    }
    return candidateText;
  } else if (settings.provider === "openrouter") {
    // OpenRouter REST API
    const messages = [
      { role: "system", content: systemPrompt },
      ...historyMessages,
      { role: "user", content: promptContent },
    ];

    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://coral-latex.app",
        "X-Title": "Coral LaTeX Studio",
      },
      body: JSON.stringify({
        model: model,
        messages,
        temperature: 0.3,
      }),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      const msg = errJson?.error?.message || `HTTP ${res.status}: ${res.statusText}`;
      throw new Error(`OpenRouter Error: ${msg}`);
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("OpenRouter returned an empty response.");
    }
    return content;
  } else {
    // OpenAI REST API
    const messages = [
      { role: "system", content: systemPrompt },
      ...historyMessages,
      { role: "user", content: promptContent },
    ];

    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model,
        messages,
        temperature: 0.3,
      }),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      const msg = errJson?.error?.message || `HTTP ${res.status}: ${res.statusText}`;
      throw new Error(`OpenAI Error: ${msg}`);
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("OpenAI returned an empty response.");
    }
    return content;
  }
}

/**
 * Extracts snippet for inserting directly into Monaco editor.
 * If text contains ```latex ... ``` blocks, extracts block contents.
 */
export function extractLatexSnippet(aiOutput: string): string {
  const codeBlockMatch = aiOutput.match(/```(?:latex|tex)?\s*([\s\S]*?)```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    return codeBlockMatch[1].trim();
  }
  return aiOutput.trim();
}
