import React, { useState } from "react";

const FAQ_GROUPS = [
  {
    group: "General & Setup",
    items: [
      {
        id: "faq-1",
        question: "Do I need MiKTeX or TeX Live installed separately?",
        answer:
          "Yes. Coral TeX executes your locally installed TeX distribution (pdflatex, xelatex, lualatex, or latexmk). If none is found, Settings includes automatic detection and guided MiKTeX installation.",
      },
      {
        id: "faq-2",
        question: "Is Coral TeX completely free and open source?",
        answer:
          "Yes. Coral TeX is MIT-licensed open-source software with zero subscriptions, accounts, or telemetry.",
      },
    ],
  },
  {
    group: "Privacy & AI",
    items: [
      {
        id: "faq-3",
        question: "Does the built-in paraphraser require an API key or internet?",
        answer:
          "No. The rule-based + WordNet paraphraser runs completely offline inside the Rust backend and protects LaTeX syntax automatically.",
      },
      {
        id: "faq-4",
        question: "How is optional AI chat handled?",
        answer:
          "AI assistance (Gemini, OpenRouter, OpenAI) is strictly disabled unless you enter your own API key in Settings. Keys stay in local storage on your device.",
      },
    ],
  },
  {
    group: "Installation",
    items: [
      {
        id: "faq-5",
        question: "How do I install the GitHub Release MSIX on Windows?",
        answer:
          "Download SHR.CoralTex_1.0.1.0_x64.msix and SHR.CoralTex.cer from GitHub Releases, install SHR.CoralTex.cer into Local Machine -> Trusted People, and double-click the MSIX to install.",
      },
    ],
  },
];

export default function FaqAccordion() {
  const [openId, setOpenId] = useState<string | null>("faq-1");

  return (
    <div className="faq-wrap">
      {FAQ_GROUPS.map((grp) => (
        <div key={grp.group}>
          <div className="faq-group-title">{grp.group}</div>
          <div className="faq-list">
            {grp.items.map((item) => {
              const expanded = openId === item.id;
              return (
                <div key={item.id} className={`faq-item ${expanded ? "is-open" : ""}`}>
                  <button
                    className="faq-trigger"
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={item.id}
                    onClick={() => setOpenId(expanded ? null : item.id)}
                  >
                    <span>{item.question}</span>
                    <span aria-hidden="true">{expanded ? "−" : "+"}</span>
                  </button>
                  <div id={item.id} className="faq-panel" hidden={!expanded}>
                    {item.answer}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
