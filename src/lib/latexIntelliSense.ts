export interface ProjectFileItem {
  name: string;
  content: string;
}

export interface BibEntry {
  key: string;
  type: string;
  title?: string;
  author?: string;
  year?: string;
  journal?: string;
  booktitle?: string;
  publisher?: string;
  doi?: string;
  url?: string;
  fileName: string;
  line: number; // 1-based
  rawSnippet: string;
}

export interface LabelEntry {
  key: string;
  fileName: string;
  line: number; // 1-based
  context: string;
}

interface LatexCommandDef {
  label: string;
  insertText: string;
  detail: string;
  documentation: string;
  isSnippet?: boolean;
}

const LATEX_COMMANDS: LatexCommandDef[] = [
  // Document structure
  { label: "\\documentclass", insertText: "\\documentclass[${1:11pt}]{${2:article}}", detail: "Document class", documentation: "Declares the document class (`article`, `report`, `book`, `beamer`, etc.).", isSnippet: true },
  { label: "\\usepackage", insertText: "\\usepackage{${1:package}}", detail: "Load package", documentation: "Loads a LaTeX package with optional settings.", isSnippet: true },
  { label: "\\begin", insertText: "\\begin{${1:environment}}\n\t$0\n\\end{${1:environment}}", detail: "Begin environment", documentation: "Opens a LaTeX environment and its matching `\\end{...}`.", isSnippet: true },
  { label: "\\title", insertText: "\\title{${1:Title}}", detail: "Document title", documentation: "Sets the title used by `\\maketitle`.", isSnippet: true },
  { label: "\\author", insertText: "\\author{${1:Author Name}}", detail: "Document author", documentation: "Sets the author(s) used by `\\maketitle`.", isSnippet: true },
  { label: "\\date", insertText: "\\date{${1:\\today}}", detail: "Document date", documentation: "Sets the date used by `\\maketitle`.", isSnippet: true },
  { label: "\\maketitle", insertText: "\\maketitle", detail: "Render title block", documentation: "Generates the title, author, and date block." },
  { label: "\\tableofcontents", insertText: "\\tableofcontents", detail: "Table of contents", documentation: "Inserts the automatically generated table of contents." },
  { label: "\\listoffigures", insertText: "\\listoffigures", detail: "List of figures", documentation: "Inserts a list of all captioned figures." },
  { label: "\\listoftables", insertText: "\\listoftables", detail: "List of tables", documentation: "Inserts a list of all captioned tables." },
  { label: "\\part", insertText: "\\part{${1:Part Title}}", detail: "Part heading", documentation: "Starts a top-level part.", isSnippet: true },
  { label: "\\chapter", insertText: "\\chapter{${1:Chapter Title}}", detail: "Chapter heading", documentation: "Starts a new chapter (`book`/`report`).", isSnippet: true },
  { label: "\\section", insertText: "\\section{${1:Section Title}}", detail: "Section heading", documentation: "Starts a numbered section.", isSnippet: true },
  { label: "\\subsection", insertText: "\\subsection{${1:Subsection Title}}", detail: "Subsection heading", documentation: "Starts a numbered subsection.", isSnippet: true },
  { label: "\\subsubsection", insertText: "\\subsubsection{${1:Subsubsection Title}}", detail: "Subsubsection heading", documentation: "Starts a numbered subsubsection.", isSnippet: true },
  { label: "\\paragraph", insertText: "\\paragraph{${1:Paragraph Title}}", detail: "Paragraph heading", documentation: "Starts a titled paragraph.", isSnippet: true },
  { label: "\\appendix", insertText: "\\appendix", detail: "Start appendix", documentation: "Switches section numbering to appendix style (A, B, ...)." },
  { label: "\\input", insertText: "\\input{${1:file}}", detail: "Include file inline", documentation: "Inserts the contents of another `.tex` file without a page break.", isSnippet: true },
  { label: "\\include", insertText: "\\include{${1:file}}", detail: "Include chapter file", documentation: "Inserts a `.tex` file with `\\clearpage` before and after.", isSnippet: true },

  // Formatting & text
  { label: "\\textbf", insertText: "\\textbf{${1:text}}", detail: "Bold text", documentation: "Formats text in **bold**.", isSnippet: true },
  { label: "\\textit", insertText: "\\textit{${1:text}}", detail: "Italic text", documentation: "Formats text in *italic*.", isSnippet: true },
  { label: "\\emph", insertText: "\\emph{${1:text}}", detail: "Emphasized text", documentation: "Toggles emphasis (italic in upright text).", isSnippet: true },
  { label: "\\underline", insertText: "\\underline{${1:text}}", detail: "Underlined text", documentation: "Underlines the enclosed text.", isSnippet: true },
  { label: "\\texttt", insertText: "\\texttt{${1:code}}", detail: "Monospace text", documentation: "Formats text in typewriter/monospace font.", isSnippet: true },
  { label: "\\textsc", insertText: "\\textsc{${1:text}}", detail: "Small caps", documentation: "Formats text in Small Capitals.", isSnippet: true },
  { label: "\\footnote", insertText: "\\footnote{${1:note}}", detail: "Footnote", documentation: "Inserts a numbered footnote at the bottom of the page.", isSnippet: true },
  { label: "\\href", insertText: "\\href{${1:https://example.com}}{${2:link text}}", detail: "Hyperlink (hyperref)", documentation: "Creates a clickable hyperlink with custom text.", isSnippet: true },
  { label: "\\url", insertText: "\\url{${1:https://example.com}}", detail: "URL link (hyperref)", documentation: "Formats and links a URL.", isSnippet: true },
  { label: "\\textcolor", insertText: "\\textcolor{${1:color}}{${2:text}}", detail: "Colored text (xcolor)", documentation: "Colors the enclosed text.", isSnippet: true },
  { label: "\\centering", insertText: "\\centering", detail: "Center content", documentation: "Centers content inside a float or group." },
  { label: "\\noindent", insertText: "\\noindent", detail: "No paragraph indent", documentation: "Suppresses indentation for the current paragraph." },
  { label: "\\newpage", insertText: "\\newpage", detail: "New page", documentation: "Starts a new page." },
  { label: "\\clearpage", insertText: "\\clearpage", detail: "Clear page & floats", documentation: "Flushes pending floats and starts a new page." },
  { label: "\\vspace", insertText: "\\vspace{${1:1em}}", detail: "Vertical space", documentation: "Adds vertical spacing.", isSnippet: true },
  { label: "\\hspace", insertText: "\\hspace{${1:1em}}", detail: "Horizontal space", documentation: "Adds horizontal spacing.", isSnippet: true },

  // References & Citations
  { label: "\\cite", insertText: "\\cite{${1:key}}", detail: "Cite bibliography entry", documentation: "Inserts a citation reference to a `.bib` entry.", isSnippet: true },
  { label: "\\citep", insertText: "\\citep{${1:key}}", detail: "Parenthetical citation (natbib)", documentation: "Inserts a parenthetical citation `(Author, Year)`.", isSnippet: true },
  { label: "\\citet", insertText: "\\citet{${1:key}}", detail: "Textual citation (natbib)", documentation: "Inserts a textual citation `Author (Year)`.", isSnippet: true },
  { label: "\\parencite", insertText: "\\parencite{${1:key}}", detail: "Parenthetical citation (biblatex)", documentation: "Inserts a parenthetical citation using biblatex.", isSnippet: true },
  { label: "\\textcite", insertText: "\\textcite{${1:key}}", detail: "Textual citation (biblatex)", documentation: "Inserts a textual citation using biblatex.", isSnippet: true },
  { label: "\\label", insertText: "\\label{${1:sec:name}}", detail: "Define label", documentation: "Defines a cross-reference anchor for `\\ref`, `\\eqref`, or `\\pageref`.", isSnippet: true },
  { label: "\\ref", insertText: "\\ref{${1:label}}", detail: "Cross-reference", documentation: "Inserts the number of the referenced section, figure, or table.", isSnippet: true },
  { label: "\\eqref", insertText: "\\eqref{${1:eq:label}}", detail: "Equation reference (amsmath)", documentation: "Inserts a parenthesized equation number `(1)`.", isSnippet: true },
  { label: "\\pageref", insertText: "\\pageref{${1:label}}", detail: "Page reference", documentation: "Inserts the page number where `\\label` appears.", isSnippet: true },
  { label: "\\autoref", insertText: "\\autoref{${1:label}}", detail: "Auto-named reference (hyperref)", documentation: "Inserts type + number (e.g., `Figure 1`, `Section 2`).", isSnippet: true },
  { label: "\\bibliography", insertText: "\\bibliography{${1:references}}", detail: "BibTeX bibliography", documentation: "Includes `.bib` database(s) for BibTeX.", isSnippet: true },
  { label: "\\bibliographystyle", insertText: "\\bibliographystyle{${1:plain}}", detail: "BibTeX style", documentation: "Sets the BibTeX formatting style (`plain`, `ieeetr`, `apalike`, etc.).", isSnippet: true },
  { label: "\\addbibresource", insertText: "\\addbibresource{${1:references.bib}}", detail: "BibLaTeX resource", documentation: "Registers a `.bib` file for biblatex.", isSnippet: true },
  { label: "\\printbibliography", insertText: "\\printbibliography", detail: "Print bibliography (biblatex)", documentation: "Prints the bibliography generated by biblatex/biber." },

  // Figures & Tables
  { label: "\\includegraphics", insertText: "\\includegraphics[width=${1:0.8}\\textwidth]{${2:image}}", detail: "Insert image (graphicx)", documentation: "Includes an image file (`.png`, `.jpg`, `.pdf`, `.eps`).", isSnippet: true },
  { label: "\\caption", insertText: "\\caption{${1:Caption text}}", detail: "Float caption", documentation: "Adds a numbered caption to a `figure` or `table`.", isSnippet: true },
  { label: "\\item", insertText: "\\item ${1:Item}", detail: "List item", documentation: "Adds an item inside `itemize`, `enumerate`, or `description`.", isSnippet: true },
  { label: "\\hline", insertText: "\\hline", detail: "Horizontal table line", documentation: "Draws a horizontal rule across a `tabular`." },
  { label: "\\toprule", insertText: "\\toprule", detail: "Top rule (booktabs)", documentation: "Draws a heavy top rule in a `tabular`." },
  { label: "\\midrule", insertText: "\\midrule", detail: "Middle rule (booktabs)", documentation: "Draws a light mid rule in a `tabular`." },
  { label: "\\bottomrule", insertText: "\\bottomrule", detail: "Bottom rule (booktabs)", documentation: "Draws a heavy bottom rule in a `tabular`." },
  { label: "\\multicolumn", insertText: "\\multicolumn{${1:2}}{${2:c}}{${3:text}}", detail: "Span columns", documentation: "Spans a cell across multiple columns in a `tabular`.", isSnippet: true },

  // Math
  { label: "\\frac", insertText: "\\frac{${1:a}}{${2:b}}", detail: "Fraction", documentation: "Displays a fraction `a / b`.", isSnippet: true },
  { label: "\\sqrt", insertText: "\\sqrt{${1:x}}", detail: "Square root", documentation: "Displays a square root.", isSnippet: true },
  { label: "\\sum", insertText: "\\sum_{${1:i=1}}^{${2:n}}", detail: "Summation", documentation: "Summation operator with lower and upper limits.", isSnippet: true },
  { label: "\\int", insertText: "\\int_{${1:a}}^{${2:b}}", detail: "Integral", documentation: "Integral operator with lower and upper limits.", isSnippet: true },
  { label: "\\prod", insertText: "\\prod_{${1:i=1}}^{${2:n}}", detail: "Product", documentation: "Product operator with lower and upper limits.", isSnippet: true },
  { label: "\\lim", insertText: "\\lim_{${1:x \\to \\infty}}", detail: "Limit", documentation: "Limit operator.", isSnippet: true },
  { label: "\\mathbb", insertText: "\\mathbb{${1:R}}", detail: "Blackboard bold", documentation: "Blackboard bold font (e.g., ℝ, ℕ, ℤ).", isSnippet: true },
  { label: "\\mathcal", insertText: "\\mathcal{${1:L}}", detail: "Calligraphic math", documentation: "Calligraphic math font.", isSnippet: true },
  { label: "\\mathbf", insertText: "\\mathbf{${1:x}}", detail: "Bold math", documentation: "Bold upright math font.", isSnippet: true },
  { label: "\\mathrm", insertText: "\\mathrm{${1:d}}", detail: "Roman math", documentation: "Upright Roman math font.", isSnippet: true },
  { label: "\\text", insertText: "\\text{${1:text}}", detail: "Text in math (amsmath)", documentation: "Embeds normal text inside math mode.", isSnippet: true },
  { label: "\\left", insertText: "\\left( ${1:expr} \\right)", detail: "Auto-sized delimiters", documentation: "Automatically scales delimiters to match content height.", isSnippet: true },
  { label: "\\alpha", insertText: "\\alpha", detail: "Greek α", documentation: "Lowercase Greek alpha (α)." },
  { label: "\\beta", insertText: "\\beta", detail: "Greek β", documentation: "Lowercase Greek beta (β)." },
  { label: "\\gamma", insertText: "\\gamma", detail: "Greek γ", documentation: "Lowercase Greek gamma (γ)." },
  { label: "\\delta", insertText: "\\delta", detail: "Greek δ", documentation: "Lowercase Greek delta (δ)." },
  { label: "\\epsilon", insertText: "\\epsilon", detail: "Greek ε", documentation: "Lowercase Greek epsilon (ε)." },
  { label: "\\theta", insertText: "\\theta", detail: "Greek θ", documentation: "Lowercase Greek theta (θ)." },
  { label: "\\lambda", insertText: "\\lambda", detail: "Greek λ", documentation: "Lowercase Greek lambda (λ)." },
  { label: "\\mu", insertText: "\\mu", detail: "Greek μ", documentation: "Lowercase Greek mu (μ)." },
  { label: "\\pi", insertText: "\\pi", detail: "Greek π", documentation: "Lowercase Greek pi (π)." },
  { label: "\\sigma", insertText: "\\sigma", detail: "Greek σ", documentation: "Lowercase Greek sigma (σ)." },
  { label: "\\phi", insertText: "\\phi", detail: "Greek φ", documentation: "Lowercase Greek phi (φ)." },
  { label: "\\omega", insertText: "\\omega", detail: "Greek ω", documentation: "Lowercase Greek omega (ω)." },
  { label: "\\Delta", insertText: "\\Delta", detail: "Greek Δ", documentation: "Uppercase Greek Delta (Δ)." },
  { label: "\\Sigma", insertText: "\\Sigma", detail: "Greek Σ", documentation: "Uppercase Greek Sigma (Σ)." },
  { label: "\\Omega", insertText: "\\Omega", detail: "Greek Ω", documentation: "Uppercase Greek Omega (Ω)." },
  { label: "\\infty", insertText: "\\infty", detail: "Infinity ∞", documentation: "Infinity symbol (∞)." },
  { label: "\\partial", insertText: "\\partial", detail: "Partial derivative ∂", documentation: "Partial derivative symbol (∂)." },
  { label: "\\nabla", insertText: "\\nabla", detail: "Nabla ∇", documentation: "Gradient/nabla operator (∇)." },
  { label: "\\approx", insertText: "\\approx", detail: "Approximately ≈", documentation: "Approximately equal (≈)." },
  { label: "\\neq", insertText: "\\neq", detail: "Not equal ≠", documentation: "Not equal (≠)." },
  { label: "\\leq", insertText: "\\leq", detail: "Less or equal ≤", documentation: "Less than or equal (≤)." },
  { label: "\\geq", insertText: "\\geq", detail: "Greater or equal ≥", documentation: "Greater than or equal (≥)." },
  { label: "\\rightarrow", insertText: "\\rightarrow", detail: "Right arrow →", documentation: "Right arrow (→)." },
  { label: "\\Rightarrow", insertText: "\\Rightarrow", detail: "Implies ⇒", documentation: "Double right arrow (⇒)." },
  { label: "\\forall", insertText: "\\forall", detail: "For all ∀", documentation: "Universal quantifier (∀)." },
  { label: "\\exists", insertText: "\\exists", detail: "Exists ∃", documentation: "Existential quantifier (∃)." },
  { label: "\\in", insertText: "\\in", detail: "Element of ∈", documentation: "Set membership (∈)." },
  { label: "\\subset", insertText: "\\subset", detail: "Subset ⊂", documentation: "Proper subset (⊂)." },
  { label: "\\cdot", insertText: "\\cdot", detail: "Center dot ·", documentation: "Multiplication center dot (·)." },
  { label: "\\times", insertText: "\\times", detail: "Times ×", documentation: "Cross product / multiplication (×)." },
  { label: "\\pm", insertText: "\\pm", detail: "Plus-minus ±", documentation: "Plus or minus (±)." },
];

const LATEX_ENVIRONMENTS: { name: string; detail: string; body: string }[] = [
  { name: "document", detail: "Main document body", body: "$0" },
  { name: "figure", detail: "Floating figure", body: "[htbp]\n\t\\centering\n\t\\includegraphics[width=0.8\\textwidth]{${1:image}}\n\t\\caption{${2:Caption}}\n\t\\label{fig:${3:label}}\n" },
  { name: "table", detail: "Floating table", body: "[htbp]\n\t\\centering\n\t\\caption{${1:Caption}}\n\t\\label{tab:${2:label}}\n\t\\begin{tabular}{${3:lcc}}\n\t\t\\hline\n\t\t$0 \\\\\n\t\t\\hline\n\t\\end{tabular}\n" },
  { name: "tabular", detail: "Table grid", body: "{${1:lcc}}\n\t\\hline\n\t$0 \\\\\n\t\\hline\n" },
  { name: "equation", detail: "Numbered equation", body: "\n\t$0\n" },
  { name: "equation*", detail: "Unnumbered equation", body: "\n\t$0\n" },
  { name: "align", detail: "Aligned equations (amsmath)", body: "\n\t${1:a} &= ${2:b} \\\\\n" },
  { name: "align*", detail: "Unnumbered aligned equations", body: "\n\t${1:a} &= ${2:b} \\\\\n" },
  { name: "itemize", detail: "Bulleted list", body: "\n\t\\item $0\n" },
  { name: "enumerate", detail: "Numbered list", body: "\n\t\\item $0\n" },
  { name: "description", detail: "Definition list", body: "\n\t\\item[${1:Term}] $0\n" },
  { name: "abstract", detail: "Document abstract", body: "\n\t$0\n" },
  { name: "quote", detail: "Indented block quote", body: "\n\t$0\n" },
  { name: "verbatim", detail: "Preformatted verbatim text", body: "\n\t$0\n" },
  { name: "center", detail: "Centered block", body: "\n\t$0\n" },
  { name: "minipage", detail: "Inline minipage box", body: "{${1:0.48\\textwidth}}\n\t$0\n" },
  { name: "theorem", detail: "Theorem environment", body: "\n\t$0\n" },
  { name: "lemma", detail: "Lemma environment", body: "\n\t$0\n" },
  { name: "proof", detail: "Proof environment (amsthm)", body: "\n\t$0\n" },
  { name: "definition", detail: "Definition environment", body: "\n\t$0\n" },
  { name: "cases", detail: "Piecewise cases (amsmath)", body: "\n\t${1:x} & \\text{if } ${2:condition} \\\\\n" },
  { name: "pmatrix", detail: "Parenthesized matrix (amsmath)", body: "\n\t${1:a} & ${2:b} \\\\\n\t${3:c} & ${4:d}\n" },
  { name: "bmatrix", detail: "Bracketed matrix (amsmath)", body: "\n\t${1:a} & ${2:b} \\\\\n\t${3:c} & ${4:d}\n" },
  { name: "tikzpicture", detail: "TikZ drawing", body: "\n\t$0\n" },
  { name: "frame", detail: "Beamer slide frame", body: "{${1:Slide Title}}\n\t$0\n" },
];

/**
 * Clean BibTeX field value (strip outer braces/quotes and collapse whitespace).
 */
function cleanBibValue(raw: string): string {
  return raw
    .replace(/^[\s{"']+|[\s}"',]+$/g, "")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse all BibTeX entries from `.bib` files and `\bibitem` entries from `.tex` files.
 */
export function parseBibEntries(files: ProjectFileItem[]): BibEntry[] {
  const entries: BibEntry[] = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".bib")) {
      const lines = file.content.split("\n");
      const headerRegex = /@([a-zA-Z]+)\s*\{\s*([^,\s}]+)\s*,/g;

      let match;
      while ((match = headerRegex.exec(file.content)) !== null) {
        const type = match[1].toLowerCase();
        if (type === "string" || type === "preamble" || type === "comment") continue;
        const key = match[2].trim();
        const startOffset = match.index;
        const line = file.content.slice(0, startOffset).split("\n").length;

        // Extract balanced entry body
        let depth = 0;
        let endOffset = startOffset;
        let started = false;
        for (let i = startOffset; i < file.content.length; i++) {
          const ch = file.content[i];
          if (ch === "{") {
            depth++;
            started = true;
          } else if (ch === "}") {
            depth--;
            if (started && depth === 0) {
              endOffset = i + 1;
              break;
            }
          }
        }
        const rawBlock = file.content.slice(startOffset, endOffset || startOffset + 500);
        const rawLines = rawBlock.split("\n").slice(0, 12);
        const rawSnippet = rawLines.join("\n") + (rawBlock.split("\n").length > 12 ? "\n  ..." : "");

        const extractField = (fieldName: string): string | undefined => {
          const fieldRegex = new RegExp(
            `(?:^|[,\\s])${fieldName}\\s*=\\s*(\\{(?:[^{}]|\\{[^{}]*\\})*\\}|"[^"]*"|[^,\\n}]+)`,
            "i"
          );
          const fm = rawBlock.match(fieldRegex);
          return fm ? cleanBibValue(fm[1]) : undefined;
        };

        entries.push({
          key,
          type,
          title: extractField("title"),
          author: extractField("author") || extractField("editor"),
          year: extractField("year") || extractField("date"),
          journal: extractField("journal") || extractField("journaltitle"),
          booktitle: extractField("booktitle"),
          publisher: extractField("publisher"),
          doi: extractField("doi"),
          url: extractField("url"),
          fileName: file.name,
          line,
          rawSnippet,
        });
      }
      // Keep unused variable lint happy if needed
      void lines;
    } else if (lower.endsWith(".tex")) {
      // Also support inline \bibitem{key}
      const lines = file.content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/\\bibitem(?:\[[^\]]*\])?\{([^}]+)\}/);
        if (m) {
          const key = m[1].trim();
          const snippet = lines.slice(i, Math.min(lines.length, i + 3)).join(" ").trim();
          entries.push({
            key,
            type: "bibitem",
            title: snippet.replace(/\\bibitem(?:\[[^\]]*\])?\{[^}]+\}\s*/, "").slice(0, 140),
            fileName: file.name,
            line: i + 1,
            rawSnippet: lines.slice(i, Math.min(lines.length, i + 4)).join("\n"),
          });
        }
      }
    }
  }

  return entries;
}

/**
 * Parse all `\label{...}` definitions across `.tex` files in the project.
 */
export function parseLabelEntries(files: ProjectFileItem[]): LabelEntry[] {
  const labels: LabelEntry[] = [];
  const labelRegex = /\\label\{([^}]+)\}/g;

  for (const file of files) {
    if (!file.name.toLowerCase().endsWith(".tex")) continue;
    const lines = file.content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i];
      if (lineText.trim().startsWith("%")) continue;
      labelRegex.lastIndex = 0;
      let m;
      while ((m = labelRegex.exec(lineText)) !== null) {
        const start = Math.max(0, i - 1);
        const end = Math.min(lines.length, i + 2);
        const context = lines.slice(start, end).join("\n").trim();
        labels.push({
          key: m[1].trim(),
          fileName: file.name,
          line: i + 1,
          context,
        });
      }
    }
  }

  return labels;
}

function buildBibHoverMarkdown(entry: BibEntry, includeSourceHint = true): string {
  const parts: string[] = [];
  parts.push(`**\`${entry.key}\`** *(@${entry.type})*`);
  if (entry.title) parts.push(`**Title:** ${entry.title}`);
  if (entry.author) parts.push(`**Author:** ${entry.author}`);
  const venue = entry.journal || entry.booktitle || entry.publisher;
  if (venue || entry.year) {
    parts.push(`**Published:** ${[venue, entry.year].filter(Boolean).join(" · ")}`);
  }
  if (entry.doi) {
    parts.push(`**DOI:** [${entry.doi}](https://doi.org/${entry.doi})`);
  } else if (entry.url) {
    parts.push(`**URL:** ${entry.url}`);
  }
  parts.push("```bibtex\n" + entry.rawSnippet + "\n```");
  if (includeSourceHint) {
    parts.push(`*Source: \`${entry.fileName}:${entry.line}\` — Ctrl+Click or F12 to view source*`);
  }
  return parts.join("\n\n");
}

function resolveProjectFile(files: ProjectFileItem[], rawPath: string): ProjectFileItem | undefined {
  const clean = rawPath.trim();
  const candidates = [clean];
  if (!clean.includes(".")) {
    candidates.push(`${clean}.tex`, `${clean}.bib`, `${clean}.png`, `${clean}.jpg`, `${clean}.jpeg`, `${clean}.pdf`);
  }
  for (const cand of candidates) {
    const exact = files.find((f) => f.name.toLowerCase() === cand.toLowerCase());
    if (exact) return exact;
    const base = cand.split("/").pop()?.toLowerCase() || "";
    const byBase = files.find((f) => f.name.toLowerCase().endsWith(`/${base}`) || f.name.toLowerCase() === base);
    if (byBase) return byBase;
  }
  return undefined;
}

/**
 * Find the brace-enclosed argument at the cursor position for a given command pattern.
 */
function findCommandArgAtPosition(
  lineContent: string,
  column: number // 1-based
): { command: string; argText: string; tokenAtCursor: string; tokenStartCol: number; tokenEndCol: number } | null {
  const idx = column - 1;
  const regex = /\\([a-zA-Z@*]+)(?:\[[^\]]*\])?\{([^}]*)\}/g;
  let m;
  while ((m = regex.exec(lineContent)) !== null) {
    const argStart = m.index + m[0].indexOf("{") + 1;
    const argEnd = m.index + m[0].length - 1;
    if (idx >= argStart && idx <= argEnd) {
      const argText = m[2];
      // Support comma-separated keys like \cite{key1, key2}
      const relIdx = idx - argStart;
      let tokStart = relIdx;
      while (tokStart > 0 && argText[tokStart - 1] !== ",") tokStart--;
      while (tokStart < argText.length && argText[tokStart] === " ") tokStart++;

      let tokEnd = relIdx;
      while (tokEnd < argText.length && argText[tokEnd] !== ",") tokEnd++;
      while (tokEnd > tokStart && argText[tokEnd - 1] === " ") tokEnd--;

      const tokenAtCursor = argText.slice(tokStart, tokEnd).trim();
      return {
        command: m[1],
        argText,
        tokenAtCursor,
        tokenStartCol: argStart + tokStart + 1,
        tokenEndCol: argStart + tokEnd + 1,
      };
    }
  }
  return null;
}

export interface IntelliSenseRefs {
  getFiles: () => ProjectFileItem[];
  navigateTo: (fileName: string, lineNumber: number) => void;
}

let providersRegistered = false;
let activeRefs: IntelliSenseRefs | null = null;

export function registerLatexIntelliSense(monaco: any, refs: IntelliSenseRefs): void {
  activeRefs = refs;
  if (providersRegistered) return;
  providersRegistered = true;

  // 1. Completion Provider (LaTeX commands, environments, citations, labels, file paths)
  monaco.languages.registerCompletionItemProvider("latex", {
    triggerCharacters: ["\\", "{", ","],
    provideCompletionItems: (model: any, position: any) => {
      const files = activeRefs?.getFiles() || [];
      const lineContent: string = model.getLineContent(position.lineNumber);
      const textUntilPos = lineContent.slice(0, position.column - 1);

      // A. Inside \cite{...}, \citep{...}, \citet{...}, \parencite{...}, \textcite{...}, \autocite{...}
      const citeMatch = textUntilPos.match(/\\(?:cite[a-z*]*|parencite|textcite|autocite)(?:\[[^\]]*\])?\{([^}]*)$/);
      if (citeMatch) {
        const inner = citeMatch[1];
        const lastPart = inner.split(",").pop()?.trimStart() || "";
        const startCol = position.column - lastPart.length;
        const range = new monaco.Range(position.lineNumber, startCol, position.lineNumber, position.column);
        const bibEntries = parseBibEntries(files);

        return {
          suggestions: bibEntries.map((entry) => ({
            label: entry.key,
            kind: monaco.languages.CompletionItemKind.Reference,
            detail: [entry.author?.split(",")[0], entry.year, entry.title].filter(Boolean).join(" — "),
            documentation: { value: buildBibHoverMarkdown(entry, false) },
            insertText: entry.key,
            range,
          })),
        };
      }

      // B. Inside \ref{...}, \eqref{...}, \pageref{...}, \autoref{...}, \cref{...}, \Cref{...}
      const refMatch = textUntilPos.match(/\\(?:eq|page|auto|[cC])?ref\{([^}]*)$/);
      if (refMatch) {
        const partial = refMatch[1];
        const startCol = position.column - partial.length;
        const range = new monaco.Range(position.lineNumber, startCol, position.lineNumber, position.column);
        const labels = parseLabelEntries(files);

        return {
          suggestions: labels.map((lbl) => ({
            label: lbl.key,
            kind: monaco.languages.CompletionItemKind.Bookmark,
            detail: `${lbl.fileName}:${lbl.line}`,
            documentation: { value: "```latex\n" + lbl.context + "\n```" },
            insertText: lbl.key,
            range,
          })),
        };
      }

      // C. Inside \begin{...}
      const beginMatch = textUntilPos.match(/\\begin\{([a-zA-Z*]*)$/);
      if (beginMatch) {
        const partial = beginMatch[1];
        const startCol = position.column - partial.length;
        const range = new monaco.Range(position.lineNumber, startCol, position.lineNumber, position.column);
        const afterCursor = lineContent.slice(position.column - 1);
        const hasClosingBrace = afterCursor.startsWith("}");

        return {
          suggestions: LATEX_ENVIRONMENTS.map((env) => ({
            label: env.name,
            kind: monaco.languages.CompletionItemKind.Snippet,
            detail: env.detail,
            insertText: hasClosingBrace
              ? `${env.name}}${env.body}\\end{${env.name}`
              : `${env.name}}${env.body}\\end{${env.name}}`,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          })),
        };
      }

      // D. Inside \input{...}, \include{...}, \includegraphics{...}, \bibliography{...}, \addbibresource{...}
      const fileArgMatch = textUntilPos.match(
        /\\(input|include|includegraphics|bibliography|addbibresource)(?:\[[^\]]*\])?\{([^}]*)$/
      );
      if (fileArgMatch) {
        const cmd = fileArgMatch[1];
        const partial = fileArgMatch[2];
        const startCol = position.column - partial.length;
        const range = new monaco.Range(position.lineNumber, startCol, position.lineNumber, position.column);

        const matchingFiles = files.filter((f) => {
          const l = f.name.toLowerCase();
          if (cmd === "input" || cmd === "include") return l.endsWith(".tex");
          if (cmd === "bibliography" || cmd === "addbibresource") return l.endsWith(".bib");
          if (cmd === "includegraphics") {
            return [".png", ".jpg", ".jpeg", ".pdf", ".eps", ".svg"].some((ext) => l.endsWith(ext));
          }
          return true;
        });

        return {
          suggestions: matchingFiles.map((f) => ({
            label: f.name,
            kind: monaco.languages.CompletionItemKind.File,
            detail: "Project file",
            insertText: cmd === "bibliography" ? f.name.replace(/\.bib$/i, "") : f.name,
            range,
          })),
        };
      }

      // E. LaTeX command completion starting with "\"
      const cmdMatch = textUntilPos.match(/\\([a-zA-Z]*)$/);
      if (cmdMatch) {
        const startCol = position.column - cmdMatch[0].length;
        const range = new monaco.Range(position.lineNumber, startCol, position.lineNumber, position.column);

        return {
          suggestions: LATEX_COMMANDS.map((cmd) => ({
            label: cmd.label,
            kind: cmd.isSnippet
              ? monaco.languages.CompletionItemKind.Snippet
              : monaco.languages.CompletionItemKind.Keyword,
            detail: cmd.detail,
            documentation: { value: cmd.documentation },
            insertText: cmd.insertText,
            insertTextRules: cmd.isSnippet
              ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
              : undefined,
            range,
          })),
        };
      }

      return { suggestions: [] };
    },
  });

  // 2. Hover Provider (citations, labels, file includes, and LaTeX commands)
  monaco.languages.registerHoverProvider("latex", {
    provideHover: (model: any, position: any) => {
      const files = activeRefs?.getFiles() || [];
      const lineContent: string = model.getLineContent(position.lineNumber);

      // A. Hovering inside a command argument (\cite{...}, \ref{...}, \input{...}, etc.)
      const argHit = findCommandArgAtPosition(lineContent, position.column);
      if (argHit && argHit.tokenAtCursor) {
        const { command, tokenAtCursor, tokenStartCol, tokenEndCol } = argHit;
        const range = new monaco.Range(position.lineNumber, tokenStartCol, position.lineNumber, tokenEndCol);

        // Citation hover
        if (/^(?:cite[a-z*]*|parencite|textcite|autocite)$/i.test(command)) {
          const bibEntries = parseBibEntries(files);
          const entry = bibEntries.find((b) => b.key === tokenAtCursor);
          if (entry) {
            return {
              range,
              contents: [{ value: buildBibHoverMarkdown(entry, true) }],
            };
          }
          return {
            range,
            contents: [{ value: `**Citation \`${tokenAtCursor}\`**\n\n*Not found in project \`.bib\` files.*` }],
          };
        }

        // Cross-reference hover
        if (/^(?:eq|page|auto|[cC])?ref$/i.test(command)) {
          const labels = parseLabelEntries(files);
          const lbl = labels.find((l) => l.key === tokenAtCursor);
          if (lbl) {
            return {
              range,
              contents: [
                {
                  value: `**Label \`${lbl.key}\`**\n\n\`\`\`latex\n${lbl.context}\n\`\`\`\n\n*Source: \`${lbl.fileName}:${lbl.line}\` — Ctrl+Click or F12 to view source*`,
                },
              ],
            };
          }
          return {
            range,
            contents: [{ value: `**Label \`${tokenAtCursor}\`**\n\n*No matching \`\\label{${tokenAtCursor}}\` found in project.*` }],
          };
        }

        // File reference hover
        if (/^(?:input|include|includegraphics|bibliography|addbibresource)$/i.test(command)) {
          const target = resolveProjectFile(files, tokenAtCursor);
          if (target) {
            const preview = target.content.startsWith("data:")
              ? "*Binary / Image asset*"
              : "```latex\n" + target.content.split("\n").slice(0, 8).join("\n") + "\n```";
            return {
              range,
              contents: [
                {
                  value: `**File \`${target.name}\`**\n\n${preview}\n\n*Ctrl+Click or F12 to open file*`,
                },
              ],
            };
          }
        }
      }

      // B. Hovering over a LaTeX command (\section, \textbf, \frac, etc.)
      const word = model.getWordAtPosition(position);
      if (word) {
        const beforeWord = lineContent.slice(0, word.startColumn - 1);
        if (beforeWord.endsWith("\\")) {
          const cmdName = `\\${word.word}`;
          const def = LATEX_COMMANDS.find((c) => c.label === cmdName);
          if (def) {
            return {
              range: new monaco.Range(
                position.lineNumber,
                word.startColumn - 1,
                position.lineNumber,
                word.endColumn
              ),
              contents: [
                { value: `**\`${def.label}\`** — ${def.detail}\n\n${def.documentation}` },
              ],
            };
          }
        }
      }

      return null;
    },
  });

  // 3. Definition Provider ("View the Source" via Ctrl+Click or F12)
  monaco.languages.registerDefinitionProvider("latex", {
    provideDefinition: (model: any, position: any) => {
      const files = activeRefs?.getFiles() || [];
      const lineContent: string = model.getLineContent(position.lineNumber);
      const argHit = findCommandArgAtPosition(lineContent, position.column);
      if (!argHit || !argHit.tokenAtCursor) return null;

      const { command, tokenAtCursor } = argHit;

      // Jump to BibTeX entry
      if (/^(?:cite[a-z*]*|parencite|textcite|autocite)$/i.test(command)) {
        const entry = parseBibEntries(files).find((b) => b.key === tokenAtCursor);
        if (entry) {
          return {
            uri: monaco.Uri.parse(`coral://project/${encodeURIComponent(entry.fileName)}`),
            range: new monaco.Range(entry.line, 1, entry.line, 1),
          };
        }
      }

      // Jump to \label definition
      if (/^(?:eq|page|auto|[cC])?ref$/i.test(command)) {
        const lbl = parseLabelEntries(files).find((l) => l.key === tokenAtCursor);
        if (lbl) {
          return {
            uri: monaco.Uri.parse(`coral://project/${encodeURIComponent(lbl.fileName)}`),
            range: new monaco.Range(lbl.line, 1, lbl.line, 1),
          };
        }
      }

      // Jump to included file
      if (/^(?:input|include|bibliography|addbibresource)$/i.test(command)) {
        const target = resolveProjectFile(files, tokenAtCursor);
        if (target) {
          return {
            uri: monaco.Uri.parse(`coral://project/${encodeURIComponent(target.name)}`),
            range: new monaco.Range(1, 1, 1, 1),
          };
        }
      }

      return null;
    },
  });

  // 4. Cross-file Editor Opener so Ctrl+Click / F12 opens the target file in Coral
  if (typeof monaco.editor.registerEditorOpener === "function") {
    monaco.editor.registerEditorOpener({
      openCodeEditor: (_source: any, resource: any, selectionOrPosition: any) => {
        if (!resource || resource.scheme !== "coral") return false;
        const fileName = decodeURIComponent(resource.path.replace(/^\//, ""));
        const line =
          selectionOrPosition?.startLineNumber ||
          selectionOrPosition?.lineNumber ||
          1;
        if (activeRefs) {
          activeRefs.navigateTo(fileName, line);
          return true;
        }
        return false;
      },
    });
  }
}
