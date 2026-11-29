import React, { useState } from "react";

interface StepItem {
  id: string;
  num: string;
  title: string;
  description: string;
  historyTitle: string;
  historyRows: { label: string; meta: string; status: string }[];
  floatBadge: string;
  floatTitle: string;
  code: string;
  footerMeta: string;
}

const STEPS: StepItem[] = [
  {
    id: "step-compile",
    num: "01",
    title: "Write & compile locally",
    description:
      "Author chapters with IntelliSense and instant pdflatex, xelatex, or lualatex builds synced directly to your PDF canvas.",
    historyTitle: "Recent local builds",
    historyRows: [
      { label: "main.tex (pdflatex)", meta: "0.42s", status: "Passed" },
      { label: "chapters/methods.tex (xelatex)", meta: "0.68s", status: "Passed" },
      { label: "refs.bib (biber)", meta: "0.19s", status: "Synced" },
    ],
    floatBadge: "Live SyncTeX",
    floatTitle: "Zero-latency local compilation",
    code: `% pdflatex -synctex=1 -interaction=nonstopmode main.tex
\\section{Experimental Setup}
\\begin{equation}
  \\mathcal{L}(\\theta) = \\mathbb{E}_{x \\sim p}[\\log q_\\theta(x)]
\\end{equation}`,
    footerMeta: "0 warnings · PDF page 4 synced in 420ms",
  },
  {
    id: "step-diagnose",
    num: "02",
    title: "Fix warnings with AI & WordNet",
    description:
      "Catch undefined references, missing packages, and awkward phrasing with inline diagnostics and offline WordNet synonyms.",
    historyTitle: "Diagnostic checks",
    historyRows: [
      { label: "Undefined \\ref{fig:arch}", meta: "Line 42", status: "Fixed" },
      { label: "Missing package: booktabs", meta: "MiKTeX", status: "Auto-installed" },
      { label: "WordNet thesaurus lookup", meta: "Offline", status: "Ready" },
    ],
    floatBadge: "Suggested Fix",
    floatTitle: "Diff-ready patch applied cleanly",
    code: `- \\usepackage{graphicx}
+ \\usepackage{graphicx, booktabs}
% Fixed undefined label ref: fig:architecture`,
    footerMeta: "BYOK AI assistant · zero telemetry",
  },
  {
    id: "step-ship",
    num: "03",
    title: "Export camera-ready PDFs",
    description:
      "Ship reproducible journals, theses, and technical specs without cloud lock-in, upload delays, or subscription limits.",
    historyTitle: "Release outputs",
    historyRows: [
      { label: "thesis-final.pdf", meta: "148 pages", status: "Verified" },
      { label: "arXiv-bundle.tar.gz", meta: "3.2 MB", status: "Packaged" },
      { label: "bib-check", meta: "64 citations", status: "All resolved" },
    ],
    floatBadge: "Camera Ready",
    floatTitle: "100% local, offline, and reproducible",
    code: `Output written on thesis-final.pdf (148 pages, 2,841,020 bytes).
Transcript written on thesis-final.log.
Build completed with exit code 0.`,
    footerMeta: "SHA-256 verified · MIT licensed",
  },
];

export default function InteractiveTabs() {
  const [activeId, setActiveId] = useState<string>(STEPS[0].id);
  const active = STEPS.find((s) => s.id === activeId) ?? STEPS[0];

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx = idx;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      nextIdx = (idx + 1) % STEPS.length;
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      nextIdx = (idx - 1 + STEPS.length) % STEPS.length;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = STEPS.length - 1;
    } else {
      return;
    }
    e.preventDefault();
    setActiveId(STEPS[nextIdx].id);
    document.getElementById(`tab-${STEPS[nextIdx].id}`)?.focus();
  };

  return (
    <div className="interactive-showcase blur-arrive">
      <div className="how-grid">
        <div className="how-stepper" role="tablist" aria-label="Coral TeX workflow steps">
          {STEPS.map((step, idx) => {
            const isSelected = step.id === activeId;
            return (
              <button
                key={step.id}
                id={`tab-${step.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`panel-${step.id}`}
                tabIndex={isSelected ? 0 : -1}
                className="how-step-btn"
                onClick={() => setActiveId(step.id)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
              >
                <div className="how-step-head">
                  <span className="how-step-num">{step.num}</span>
                  <span className="how-step-title">{step.title}</span>
                </div>
                {isSelected && <p className="how-step-desc">{step.description}</p>}
              </button>
            );
          })}
        </div>

        <div
          id={`panel-${active.id}`}
          role="tabpanel"
          aria-labelledby={`tab-${active.id}`}
          className="how-stage"
        >
          <div className="how-stage-bg">
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px", fontWeight: 600 }}>
              <span>{active.historyTitle}</span>
              <span style={{ color: "#16a34a" }}>Local engine</span>
            </div>
            <div style={{ display: "grid", gap: "8px" }}>
              {active.historyRows.map((row) => (
                <div
                  key={row.label}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "6px 10px",
                    borderRadius: "8px",
                    backgroundColor: "var(--color-surface-raised)",
                    border: "1px solid var(--color-border-muted)",
                  }}
                >
                  <span style={{ color: "var(--color-text-primary)", fontWeight: 500 }}>{row.label}</span>
                  <span style={{ color: "var(--color-text-secondary)" }}>
                    {row.meta} · <strong style={{ color: "#16a34a" }}>{row.status}</strong>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="how-stage-float">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
              <span className="status-pill">{active.floatBadge}</span>
              <span style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>{active.footerMeta}</span>
            </div>
            <h4 style={{ margin: "0 0 6px", fontSize: "16px", fontWeight: 600 }}>{active.floatTitle}</h4>
            <pre className="showcase-code" aria-label={`${active.title} preview`}>
              <code>{active.code}</code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
