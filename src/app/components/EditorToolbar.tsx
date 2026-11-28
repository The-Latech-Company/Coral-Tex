"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  ChevronDown,
  Link,
  MessageSquarePlus,
  Tag,
  BookOpen,
  MoreHorizontal,
  List,
  ListOrdered,
  Table,
  Image,
  Code,
  Underline,
  Quote,
  RefreshCw,
} from "lucide-react";

interface EditorToolbarProps {
  onWrap: (before: string, after: string, defaultText?: string) => void;
  onInsert: (text: string, cursorOffsetInside?: number) => void;
  onToggleComment: () => void;
  onOpenParaphraser?: () => void;
}

export default function EditorToolbar({
  onWrap,
  onInsert,
  onToggleComment,
  onOpenParaphraser,
}: EditorToolbarProps) {
  const [openDropdown, setOpenDropdown] = useState<
    "heading" | "math" | "symbols" | "label" | "more" | null
  >(null);
  const [symbolTab, setSymbolTab] = useState<"greek" | "math">("greek");
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        toolbarRef.current &&
        !toolbarRef.current.contains(e.target as Node)
      ) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const greekSymbols = [
    { label: "α", cmd: "\\alpha" },
    { label: "β", cmd: "\\beta" },
    { label: "γ", cmd: "\\gamma" },
    { label: "δ", cmd: "\\delta" },
    { label: "ε", cmd: "\\epsilon" },
    { label: "ζ", cmd: "\\zeta" },
    { label: "η", cmd: "\\eta" },
    { label: "θ", cmd: "\\theta" },
    { label: "ι", cmd: "\\iota" },
    { label: "κ", cmd: "\\kappa" },
    { label: "λ", cmd: "\\lambda" },
    { label: "μ", cmd: "\\mu" },
    { label: "ν", cmd: "\\nu" },
    { label: "ξ", cmd: "\\xi" },
    { label: "π", cmd: "\\pi" },
    { label: "ρ", cmd: "\\rho" },
    { label: "σ", cmd: "\\sigma" },
    { label: "τ", cmd: "\\tau" },
    { label: "υ", cmd: "\\upsilon" },
    { label: "φ", cmd: "\\phi" },
    { label: "χ", cmd: "\\chi" },
    { label: "ψ", cmd: "\\psi" },
    { label: "ω", cmd: "\\omega" },
    { label: "Γ", cmd: "\\Gamma" },
    { label: "Δ", cmd: "\\Delta" },
    { label: "Θ", cmd: "\\Theta" },
    { label: "Λ", cmd: "\\Lambda" },
    { label: "Ξ", cmd: "\\Xi" },
    { label: "Π", cmd: "\\Pi" },
    { label: "Σ", cmd: "\\Sigma" },
    { label: "Φ", cmd: "\\Phi" },
    { label: "Ψ", cmd: "\\Psi" },
    { label: "Ω", cmd: "\\Omega" },
  ];

  const mathSymbols = [
    { label: "±", cmd: "\\pm" },
    { label: "×", cmd: "\\times" },
    { label: "÷", cmd: "\\div" },
    { label: "·", cmd: "\\cdot" },
    { label: "≤", cmd: "\\leq" },
    { label: "≥", cmd: "\\geq" },
    { label: "≠", cmd: "\\neq" },
    { label: "≈", cmd: "\\approx" },
    { label: "≡", cmd: "\\equiv" },
    { label: "∞", cmd: "\\infty" },
    { label: "∈", cmd: "\\in" },
    { label: "∉", cmd: "\\notin" },
    { label: "⊂", cmd: "\\subset" },
    { label: "⊆", cmd: "\\subseteq" },
    { label: "∀", cmd: "\\forall" },
    { label: "∃", cmd: "\\exists" },
    { label: "→", cmd: "\\rightarrow" },
    { label: "←", cmd: "\\leftarrow" },
    { label: "⇒", cmd: "\\Rightarrow" },
    { label: "⇔", cmd: "\\Leftrightarrow" },
    { label: "∑", cmd: "\\sum_{i=1}^{n}" },
    { label: "∫", cmd: "\\int_{a}^{b}" },
    { label: "∂", cmd: "\\partial" },
    { label: "∇", cmd: "\\nabla" },
    { label: "√", cmd: "\\sqrt{}" },
    { label: "°", cmd: "^\\circ" },
  ];

  const dropdownPanelClass =
    "absolute left-0 top-full mt-1 rounded-xl bg-[#161616] border border-white/10 shadow-2xl p-1 z-50 animate-in fade-in zoom-in-95 duration-100";

  const dropdownItemClass =
    "w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer flex items-center justify-between gap-3";

  return (
    <div
      ref={toolbarRef}
      className="h-9 px-3 flex items-center gap-0.5 border-b border-white/5 shrink-0 bg-[#121212] select-none text-zinc-300 relative text-xs"
    >
      {/* 1. Heading Dropdown (TT v) */}
      <div className="relative">
        <button
          type="button"
          onClick={() =>
            setOpenDropdown(openDropdown === "heading" ? null : "heading")
          }
          className={`h-7 px-2 rounded-md flex items-center gap-1 transition-colors cursor-pointer ${
            openDropdown === "heading"
              ? "bg-white/15 text-white"
              : "hover:bg-white/10 hover:text-white text-zinc-300"
          }`}
          title="Headings & Structure"
        >
          <span className="font-serif font-bold text-[13px] tracking-tight leading-none flex items-center">
            T<span className="text-[10px] -ml-0.5">T</span>
          </span>
          <ChevronDown className="w-3 h-3 text-zinc-400" />
        </button>

        {openDropdown === "heading" && (
          <div className={`${dropdownPanelClass} w-48`}>
            <button
              onClick={() => {
                onWrap("\\section{", "}", "Section Title");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span className="font-semibold text-zinc-100">Section</span>
              <span className="text-[10px] text-zinc-500 font-mono">\section</span>
            </button>
            <button
              onClick={() => {
                onWrap("\\subsection{", "}", "Subsection Title");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Subsection</span>
              <span className="text-[10px] text-zinc-500 font-mono">\subsection</span>
            </button>
            <button
              onClick={() => {
                onWrap("\\subsubsection{", "}", "Subsubsection Title");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Subsubsection</span>
              <span className="text-[10px] text-zinc-500 font-mono">\subsubsection</span>
            </button>
            <button
              onClick={() => {
                onWrap("\\paragraph{", "}", "Paragraph Title");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Paragraph</span>
              <span className="text-[10px] text-zinc-500 font-mono">\paragraph</span>
            </button>
            <div className="h-px bg-white/5 my-1" />
            <button
              onClick={() => {
                onWrap("\\title{", "}", "Document Title");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Title</span>
              <span className="text-[10px] text-zinc-500 font-mono">\title</span>
            </button>
          </div>
        )}
      </div>

      {/* 2. Bold (B) */}
      <button
        type="button"
        onClick={() => onWrap("\\textbf{", "}")}
        className="h-7 w-7 rounded-md flex items-center justify-center hover:bg-white/10 hover:text-white transition-colors cursor-pointer text-zinc-300"
        title="Bold (\textbf)"
      >
        <span className="font-bold text-[13px] font-sans">B</span>
      </button>

      {/* 3. Italic (I) */}
      <button
        type="button"
        onClick={() => onWrap("\\textit{", "}")}
        className="h-7 w-7 rounded-md flex items-center justify-center hover:bg-white/10 hover:text-white transition-colors cursor-pointer text-zinc-300"
        title="Italic (\textit)"
      >
        <span className="italic font-serif font-bold text-[13px]">I</span>
      </button>

      <div className="w-px h-3.5 bg-white/10 mx-1 shrink-0" />

      {/* 4. Math Environment (±×) */}
      <div className="relative">
        <button
          type="button"
          onClick={() =>
            setOpenDropdown(openDropdown === "math" ? null : "math")
          }
          className={`h-7 px-1.5 rounded-md flex items-center gap-1 transition-colors cursor-pointer ${
            openDropdown === "math"
              ? "bg-white/15 text-white"
              : "hover:bg-white/10 hover:text-white text-zinc-300"
          }`}
          title="Math Formula"
        >
          <span className="font-mono text-[11px] font-semibold tracking-tighter">
            ±×
          </span>
          <ChevronDown className="w-3 h-3 text-zinc-400" />
        </button>

        {openDropdown === "math" && (
          <div className={`${dropdownPanelClass} w-48`}>
            <button
              onClick={() => {
                onWrap("$", "$", "x");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Inline Math</span>
              <span className="text-[10px] text-zinc-500 font-mono">$...$</span>
            </button>
            <button
              onClick={() => {
                onInsert("\\begin{equation}\n  \n\\end{equation}\n", 18);
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Equation</span>
              <span className="text-[10px] text-zinc-500 font-mono">equation</span>
            </button>
            <button
              onClick={() => {
                onInsert("\\begin{align}\n  \n\\end{align}\n", 15);
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Align</span>
              <span className="text-[10px] text-zinc-500 font-mono">align</span>
            </button>
            <div className="h-px bg-white/5 my-1" />
            <button
              onClick={() => {
                onInsert("\\frac{a}{b}", 6);
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Fraction</span>
              <span className="text-[10px] text-zinc-500 font-mono">\frac</span>
            </button>
            <button
              onClick={() => {
                onInsert("\\sqrt{x}", 6);
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Square Root</span>
              <span className="text-[10px] text-zinc-500 font-mono">\sqrt</span>
            </button>
            <button
              onClick={() => {
                onWrap("^{", "}", "2");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Superscript</span>
              <span className="text-[10px] text-zinc-500 font-mono">^&#123;&#125;</span>
            </button>
            <button
              onClick={() => {
                onWrap("_{", "}", "i");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Subscript</span>
              <span className="text-[10px] text-zinc-500 font-mono">_&#123;&#125;</span>
            </button>
          </div>
        )}
      </div>

      {/* 5. Symbols / Greek Grid Picker (Ω) */}
      <div className="relative">
        <button
          type="button"
          onClick={() =>
            setOpenDropdown(openDropdown === "symbols" ? null : "symbols")
          }
          className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
            openDropdown === "symbols"
              ? "bg-white/15 text-white"
              : "hover:bg-white/10 hover:text-white text-zinc-300"
          }`}
          title="Greek & Math Symbols (Ω)"
        >
          <span className="font-serif font-bold text-xs">Ω</span>
        </button>

        {openDropdown === "symbols" && (
          <div
            style={{ width: "228px" }}
            className="absolute left-0 top-full mt-1 rounded-xl bg-[#161616] border border-white/10 shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 duration-100"
          >
            {/* Minimal Tab Toggle */}
            <div className="flex items-center gap-1 mb-2 pb-1.5 border-b border-white/5 text-[11px]">
              <button
                type="button"
                onClick={() => setSymbolTab("greek")}
                className={`flex-1 py-1 rounded-md text-center transition-colors cursor-pointer ${
                  symbolTab === "greek"
                    ? "bg-white/10 text-white font-medium"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Greek
              </button>
              <button
                type="button"
                onClick={() => setSymbolTab("math")}
                className={`flex-1 py-1 rounded-md text-center transition-colors cursor-pointer ${
                  symbolTab === "math"
                    ? "bg-white/10 text-white font-medium"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Math
              </button>
            </div>

            {/* Clean Minimal Grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
                gap: "4px",
              }}
            >
              {(symbolTab === "greek" ? greekSymbols : mathSymbols).map((sym) => (
                <button
                  key={sym.cmd}
                  type="button"
                  onClick={() => {
                    onInsert(sym.cmd + " ");
                    setOpenDropdown(null);
                  }}
                  className="h-8 w-full rounded-md hover:bg-white/10 text-zinc-200 hover:text-white text-sm font-serif flex items-center justify-center transition-colors cursor-pointer"
                  title={sym.cmd}
                >
                  {sym.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="w-px h-3.5 bg-white/10 mx-1 shrink-0" />

      {/* 6. Link (\href) */}
      <button
        type="button"
        onClick={() => onWrap("\\href{https://example.com}{", "}")}
        className="h-7 w-7 rounded-md flex items-center justify-center hover:bg-white/10 hover:text-white transition-colors cursor-pointer text-zinc-400"
        title="Insert Hyperlink (\href)"
      >
        <Link className="w-3.5 h-3.5" />
      </button>

      {/* 7. Comment (%) */}
      <button
        type="button"
        onClick={onToggleComment}
        className="h-7 w-7 rounded-md flex items-center justify-center hover:bg-white/10 hover:text-white transition-colors cursor-pointer text-zinc-400"
        title="Toggle Comment (%)"
      >
        <MessageSquarePlus className="w-3.5 h-3.5" />
      </button>

      {/* 8. Label / Reference (\label) */}
      <div className="relative">
        <button
          type="button"
          onClick={() =>
            setOpenDropdown(openDropdown === "label" ? null : "label")
          }
          className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
            openDropdown === "label"
              ? "bg-white/15 text-white"
              : "hover:bg-white/10 hover:text-white text-zinc-400"
          }`}
          title="Label & Reference"
        >
          <Tag className="w-3.5 h-3.5" />
        </button>

        {openDropdown === "label" && (
          <div className={`${dropdownPanelClass} w-44`}>
            <button
              onClick={() => {
                onWrap("\\label{", "}", "sec:label");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Label</span>
              <span className="text-[10px] text-zinc-500 font-mono">\label</span>
            </button>
            <button
              onClick={() => {
                onWrap("\\ref{", "}", "sec:label");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Reference</span>
              <span className="text-[10px] text-zinc-500 font-mono">\ref</span>
            </button>
            <button
              onClick={() => {
                onWrap("\\pageref{", "}", "sec:label");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Page Ref</span>
              <span className="text-[10px] text-zinc-500 font-mono">\pageref</span>
            </button>
            <button
              onClick={() => {
                onWrap("\\eqref{", "}", "eq:label");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span>Equation Ref</span>
              <span className="text-[10px] text-zinc-500 font-mono">\eqref</span>
            </button>
          </div>
        )}
      </div>

      {/* 9. Citation (\cite) */}
      <button
        type="button"
        onClick={() => onWrap("\\cite{", "}", "key")}
        className="h-7 w-7 rounded-md flex items-center justify-center hover:bg-white/10 hover:text-white transition-colors cursor-pointer text-zinc-400"
        title="Insert Citation (\cite)"
      >
        <BookOpen className="w-3.5 h-3.5" />
      </button>

      <div className="w-px h-3.5 bg-white/10 mx-1 shrink-0" />

      {/* 10. More Elements (...) */}
      <div className="relative">
        <button
          type="button"
          onClick={() =>
            setOpenDropdown(openDropdown === "more" ? null : "more")
          }
          className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
            openDropdown === "more"
              ? "bg-white/15 text-white"
              : "hover:bg-white/10 hover:text-white text-zinc-400"
          }`}
          title="More Elements"
        >
          <MoreHorizontal className="w-3.5 h-3.5" />
        </button>

        {openDropdown === "more" && (
          <div className={`${dropdownPanelClass} w-48`}>
            <button
              onClick={() => {
                onInsert("\\begin{itemize}\n  \\item First item\n  \\item Second item\n\\end{itemize}\n");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span className="flex items-center gap-2">
                <List className="w-3.5 h-3.5 text-zinc-400" />
                <span>Bullet List</span>
              </span>
            </button>
            <button
              onClick={() => {
                onInsert("\\begin{enumerate}\n  \\item First item\n  \\item Second item\n\\end{enumerate}\n");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span className="flex items-center gap-2">
                <ListOrdered className="w-3.5 h-3.5 text-zinc-400" />
                <span>Numbered List</span>
              </span>
            </button>
            <div className="h-px bg-white/5 my-1" />
            <button
              onClick={() => {
                onInsert(
                  "\\begin{figure}[htbp]\n  \\centering\n  \\includegraphics[width=0.8\\textwidth]{example-image}\n  \\caption{Figure Caption}\n  \\label{fig:my_figure}\n\\end{figure}\n"
                );
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span className="flex items-center gap-2">
                <Image className="w-3.5 h-3.5 text-zinc-400" />
                <span>Figure</span>
              </span>
            </button>
            <button
              onClick={() => {
                onInsert(
                  "\\begin{table}[htbp]\n  \\centering\n  \\caption{Table Caption}\n  \\label{tab:my_table}\n  \\begin{tabular}{llr}\n    \\hline\n    Item & Description & Value \\\\\n    \\hline\n    A & First row & 100 \\\\\n    B & Second row & 200 \\\\\n    \\hline\n  \\end{tabular}\n\\end{table}\n"
                );
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span className="flex items-center gap-2">
                <Table className="w-3.5 h-3.5 text-zinc-400" />
                <span>Table</span>
              </span>
            </button>
            <div className="h-px bg-white/5 my-1" />
            <button
              onClick={() => {
                onWrap("\\texttt{", "}");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span className="flex items-center gap-2">
                <Code className="w-3.5 h-3.5 text-zinc-400" />
                <span>Inline Code</span>
              </span>
            </button>
            <button
              onClick={() => {
                onWrap("\\underline{", "}");
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span className="flex items-center gap-2">
                <Underline className="w-3.5 h-3.5 text-zinc-400" />
                <span>Underline</span>
              </span>
            </button>
            <button
              onClick={() => {
                onInsert("\\begin{quote}\n  \n\\end{quote}\n", 15);
                setOpenDropdown(null);
              }}
              className={dropdownItemClass}
            >
              <span className="flex items-center gap-2">
                <Quote className="w-3.5 h-3.5 text-zinc-400" />
                <span>Quote</span>
              </span>
            </button>
          </div>
        )}
      </div>

      {/* 11. Rule-Based Paraphraser (Right-aligned) */}
      {onOpenParaphraser && (
        <div className="ml-auto flex items-center">
          <button
            type="button"
            onClick={onOpenParaphraser}
            className="h-6 px-2.5 rounded-md flex items-center gap-1.5 bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-colors cursor-pointer text-[11px] font-medium"
            title="Paraphrase selected text (offline, LaTeX-safe)"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Paraphrase</span>
          </button>
        </div>
      )}
    </div>
  );
}
