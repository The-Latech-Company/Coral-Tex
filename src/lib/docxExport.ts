import JSZip from "jszip";

export interface DocxProjectFile {
  name: string;
  content: string;
}

interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  mono?: boolean;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Strip LaTeX comments (%...) while preserving escaped \%.
 */
function stripLatexComments(src: string): string {
  return src
    .split("\n")
    .map((line) => {
      let out = "";
      for (let i = 0; i < line.length; i++) {
        if (line[i] === "\\" && i + 1 < line.length) {
          out += line[i] + line[i + 1];
          i++;
          continue;
        }
        if (line[i] === "%") break;
        out += line[i];
      }
      return out;
    })
    .join("\n");
}

/**
 * Resolve \input{...} and \include{...} recursively across project files.
 */
function resolveIncludes(
  content: string,
  files: DocxProjectFile[],
  visited = new Set<string>()
): string {
  return content.replace(/\\(?:input|include)\{([^}]+)\}/g, (full, rawPath: string) => {
    const clean = rawPath.trim().replace(/^\.\//, "");
    const candidates = [clean, clean.endsWith(".tex") ? clean : `${clean}.tex`];
    const target = files.find((f) =>
      candidates.some(
        (c) =>
          f.name.toLowerCase() === c.toLowerCase() ||
          f.name.toLowerCase().endsWith(`/${c.toLowerCase()}`)
      )
    );
    if (!target || visited.has(target.name)) {
      return full;
    }
    const nextVisited = new Set(visited);
    nextVisited.add(target.name);
    return resolveIncludes(target.content, files, nextVisited);
  });
}

/**
 * Extract balanced brace argument starting at `openBraceIdx`.
 */
function readBalancedBraces(src: string, openBraceIdx: number): { value: string; endIdx: number } | null {
  if (src[openBraceIdx] !== "{") return null;
  let depth = 0;
  let value = "";
  for (let i = openBraceIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\\" && i + 1 < src.length) {
      value += ch + src[i + 1];
      i++;
      continue;
    }
    if (ch === "{") {
      if (depth > 0) value += ch;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return { value, endIdx: i };
      }
      value += ch;
    } else {
      value += ch;
    }
  }
  return null;
}

const SYMBOL_MAP: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  phi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Pi: "Π",
  Sigma: "Σ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
  infty: "∞",
  pm: "±",
  mp: "∓",
  times: "×",
  div: "÷",
  cdot: "·",
  leq: "≤",
  le: "≤",
  geq: "≥",
  ge: "≥",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  equiv: "≡",
  rightarrow: "→",
  to: "→",
  leftarrow: "←",
  Rightarrow: "⇒",
  Leftarrow: "⇐",
  leftrightarrow: "↔",
  sum: "∑",
  prod: "∏",
  int: "∫",
  partial: "∂",
  nabla: "∇",
  forall: "∀",
  exists: "∃",
  in: "∈",
  notin: "∉",
  subset: "⊂",
  subseteq: "⊆",
  cup: "∪",
  cap: "∩",
  ldots: "…",
  dots: "…",
  cdots: "⋯",
  quad: "  ",
  qquad: "    ",
  today: new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }),
};

function cleanPlainLatex(raw: string): string {
  return parseInlineRuns(raw)
    .map((r) => r.text)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function parseInlineRuns(
  input: string,
  style: Omit<TextRun, "text"> = {}
): TextRun[] {
  const runs: TextRun[] = [];
  let buffer = "";

  const flush = () => {
    if (buffer) {
      runs.push({ text: buffer, ...style });
      buffer = "";
    }
  };

  let i = 0;
  while (i < input.length) {
    const ch = input[i];

    // Escaped characters & commands
    if (ch === "\\") {
      if (i + 1 < input.length && input[i + 1] === "\\") {
        flush();
        runs.push({ text: "\n", ...style });
        i += 2;
        continue;
      }
      if (i + 1 < input.length && ["%", "&", "$", "#", "_", "{", "}"].includes(input[i + 1])) {
        buffer += input[i + 1];
        i += 2;
        continue;
      }
      if (i + 1 < input.length && input[i + 1] === " ") {
        buffer += " ";
        i += 2;
        continue;
      }

      const cmdMatch = input.slice(i + 1).match(/^[a-zA-Z]+\*?/);
      if (cmdMatch) {
        const cmd = cmdMatch[0];
        const afterCmd = i + 1 + cmd.length;

        // Skip optional [...] argument
        let argStart = afterCmd;
        while (argStart < input.length && input[argStart] === " ") argStart++;
        if (input[argStart] === "[") {
          const closeBracket = input.indexOf("]", argStart);
          if (closeBracket !== -1) {
            argStart = closeBracket + 1;
            while (argStart < input.length && input[argStart] === " ") argStart++;
          }
        }

        if (["textbf", "mathbf", "boldsymbol"].includes(cmd) && input[argStart] === "{") {
          const braced = readBalancedBraces(input, argStart);
          if (braced) {
            flush();
            runs.push(...parseInlineRuns(braced.value, { ...style, bold: true }));
            i = braced.endIdx + 1;
            continue;
          }
        }
        if (["textit", "emph", "mathit"].includes(cmd) && input[argStart] === "{") {
          const braced = readBalancedBraces(input, argStart);
          if (braced) {
            flush();
            runs.push(...parseInlineRuns(braced.value, { ...style, italic: true }));
            i = braced.endIdx + 1;
            continue;
          }
        }
        if (cmd === "underline" && input[argStart] === "{") {
          const braced = readBalancedBraces(input, argStart);
          if (braced) {
            flush();
            runs.push(...parseInlineRuns(braced.value, { ...style, underline: true }));
            i = braced.endIdx + 1;
            continue;
          }
        }
        if (["texttt", "verb", "code"].includes(cmd) && input[argStart] === "{") {
          const braced = readBalancedBraces(input, argStart);
          if (braced) {
            flush();
            runs.push(...parseInlineRuns(braced.value, { ...style, mono: true }));
            i = braced.endIdx + 1;
            continue;
          }
        }
        if (cmd === "href" && input[argStart] === "{") {
          const urlArg = readBalancedBraces(input, argStart);
          if (urlArg && input[urlArg.endIdx + 1] === "{") {
            const labelArg = readBalancedBraces(input, urlArg.endIdx + 1);
            if (labelArg) {
              flush();
              runs.push(...parseInlineRuns(labelArg.value, { ...style, underline: true }));
              i = labelArg.endIdx + 1;
              continue;
            }
          }
        }
        if (["cite", "citep", "citet", "ref", "eqref", "pageref"].includes(cmd) && input[argStart] === "{") {
          const braced = readBalancedBraces(input, argStart);
          if (braced) {
            buffer += `[${braced.value}]`;
            i = braced.endIdx + 1;
            continue;
          }
        }
        if (["url", "footnote"].includes(cmd) && input[argStart] === "{") {
          const braced = readBalancedBraces(input, argStart);
          if (braced) {
            if (cmd === "footnote") {
              buffer += ` (${cleanPlainLatex(braced.value)})`;
            } else {
              buffer += braced.value;
            }
            i = braced.endIdx + 1;
            continue;
          }
        }
        if (cmd in SYMBOL_MAP) {
          buffer += SYMBOL_MAP[cmd];
          i = afterCmd;
          continue;
        }
        if (["newline", "linebreak", "par"].includes(cmd)) {
          flush();
          runs.push({ text: "\n", ...style });
          i = afterCmd;
          continue;
        }
        // Unknown formatting command with single brace argument: unwrap text
        if (input[argStart] === "{") {
          const braced = readBalancedBraces(input, argStart);
          if (braced) {
            flush();
            runs.push(...parseInlineRuns(braced.value, style));
            i = braced.endIdx + 1;
            continue;
          }
        }
        // Ignore unknown bare command
        i = afterCmd;
        continue;
      }
    }

    // Inline math $...$
    if (ch === "$" && input[i + 1] !== "$") {
      const endDollar = input.indexOf("$", i + 1);
      if (endDollar !== -1) {
        const mathContent = input.slice(i + 1, endDollar);
        flush();
        runs.push(...parseInlineRuns(mathContent, { ...style, italic: true }));
        i = endDollar + 1;
        continue;
      }
    }

    // Dashes & quotes & non-breaking space
    if (input.startsWith("---", i)) {
      buffer += "—";
      i += 3;
      continue;
    }
    if (input.startsWith("--", i)) {
      buffer += "–";
      i += 2;
      continue;
    }
    if (input.startsWith("``", i)) {
      buffer += "“";
      i += 2;
      continue;
    }
    if (input.startsWith("''", i)) {
      buffer += "”";
      i += 2;
      continue;
    }
    if (ch === "~") {
      buffer += " ";
      i++;
      continue;
    }
    if (ch === "{" || ch === "}") {
      i++;
      continue;
    }

    buffer += ch;
    i++;
  }

  flush();
  return runs;
}

function renderRunsXml(runs: TextRun[]): string {
  return runs
    .map((run) => {
      if (run.text === "\n") {
        return "<w:r><w:br/></w:r>";
      }
      const rPrParts: string[] = [];
      if (run.bold) rPrParts.push("<w:b/>");
      if (run.italic) rPrParts.push("<w:i/>");
      if (run.underline) rPrParts.push('<w:u w:val="single"/>');
      if (run.mono) {
        rPrParts.push('<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>');
      }
      const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join("")}</w:rPr>` : "";
      return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(run.text)}</w:t></w:r>`;
    })
    .join("");
}

function makeParagraphXml(
  text: string,
  options: {
    styleId?: string;
    align?: "left" | "center" | "right";
    bold?: boolean;
    italic?: boolean;
    mono?: boolean;
    indentLeft?: number;
    spaceAfter?: number;
  } = {}
): string {
  const pPr: string[] = [];
  if (options.styleId) {
    pPr.push(`<w:pStyle w:val="${options.styleId}"/>`);
  }
  if (options.align) {
    pPr.push(`<w:jc w:val="${options.align}"/>`);
  }
  if (options.indentLeft) {
    pPr.push(`<w:ind w:left="${options.indentLeft}"/>`);
  }
  if (options.spaceAfter !== undefined) {
    pPr.push(`<w:spacing w:after="${options.spaceAfter}"/>`);
  }
  const pPrXml = pPr.length > 0 ? `<w:pPr>${pPr.join("")}</w:pPr>` : "";
  const runs = parseInlineRuns(text, {
    bold: options.bold,
    italic: options.italic,
    mono: options.mono,
  });
  return `<w:p>${pPrXml}${renderRunsXml(runs)}</w:p>`;
}

function makeTableXml(rawTabular: string): string {
  const cleaned = rawTabular
    .replace(/\\(?:hline|toprule|midrule|bottomrule|cline\{[^}]+\})/g, "")
    .trim();
  const rawRows = cleaned
    .split(/\\\\/)
    .map((r) => r.trim())
    .filter(Boolean);

  if (rawRows.length === 0) return "";

  const rowsXml = rawRows
    .map((row, rowIdx) => {
      const cells = row.split("&").map((c) => c.trim());
      const cellsXml = cells
        .map((cell) => {
          const shading =
            rowIdx === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/>' : "";
          const pXml = makeParagraphXml(cell, {
            bold: rowIdx === 0,
            spaceAfter: 60,
          });
          return `<w:tc><w:tcPr>${shading}</w:tcPr>${pXml}</w:tc>`;
        })
        .join("");
      return `<w:tr>${cellsXml}</w:tr>`;
    })
    .join("");

  return `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:left w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:right w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/></w:tblBorders></w:tblPr>${rowsXml}</w:tbl>`;
}

function latexToBodyXml(rawLatex: string, fallbackTitle: string): string {
  const stripped = stripLatexComments(rawLatex);

  // Extract metadata from preamble/document
  const extractMeta = (cmd: string): string => {
    const idx = stripped.indexOf(`\\${cmd}{`);
    if (idx === -1) return "";
    const braced = readBalancedBraces(stripped, idx + cmd.length + 1);
    return braced ? cleanPlainLatex(braced.value) : "";
  };

  const docTitle = extractMeta("title") || fallbackTitle;
  const docAuthor = extractMeta("author");
  const docDate = extractMeta("date");

  // Slice document body if \begin{document} exists
  let body = stripped;
  const beginDocIdx = stripped.indexOf("\\begin{document}");
  if (beginDocIdx !== -1) {
    body = stripped.slice(beginDocIdx + "\\begin{document}".length);
    const endDocIdx = body.indexOf("\\end{document}");
    if (endDocIdx !== -1) {
      body = body.slice(0, endDocIdx);
    }
  }

  const blocksXml: string[] = [];

  // Render title header if \maketitle is present or title was explicitly set
  if (body.includes("\\maketitle") || extractMeta("title")) {
    body = body.replace(/\\maketitle/g, "");
    if (docTitle) {
      blocksXml.push(makeParagraphXml(docTitle, { styleId: "Title", align: "center", spaceAfter: 120 }));
    }
    if (docAuthor) {
      blocksXml.push(makeParagraphXml(docAuthor, { align: "center", spaceAfter: 60 }));
    }
    if (docDate) {
      blocksXml.push(makeParagraphXml(docDate, { align: "center", italic: true, spaceAfter: 240 }));
    }
  }

  // Strip common layout commands that don't carry prose
  body = body.replace(/\\(?:tableofcontents|listoffigures|listoftables|newpage|clearpage|pagebreak|maketitle|noindent|vspace\*?\{[^}]*\}|hspace\*?\{[^}]*\})/g, "\n");

  // Tokenize block structures sequentially
  const blockRegex =
    /\\(section|subsection|subsubsection)\*?\{([^}]*)\}|\\begin\{(abstract|itemize|enumerate|quote|quotation|verbatim|lstlisting|equation\*?|align\*?|gather\*?|tabular|table|figure)\}([\s\S]*?)\\end\{\3\}|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$/g;

  let lastIndex = 0;
  const pushPlainParagraphs = (chunk: string) => {
    const paragraphs = chunk
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
      .filter(Boolean);
    for (const p of paragraphs) {
      blocksXml.push(makeParagraphXml(p, { spaceAfter: 140 }));
    }
  };

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(body)) !== null) {
    if (match.index > lastIndex) {
      pushPlainParagraphs(body.slice(lastIndex, match.index));
    }

    if (match[1]) {
      // Heading
      const level = match[1];
      const headingText = match[2];
      const styleId =
        level === "section" ? "Heading1" : level === "subsection" ? "Heading2" : "Heading3";
      blocksXml.push(makeParagraphXml(headingText, { styleId, spaceAfter: 120 }));
    } else if (match[3]) {
      const env = match[3];
      const inner = match[4];

      if (env === "abstract") {
        blocksXml.push(makeParagraphXml("Abstract", { styleId: "Heading2", spaceAfter: 80 }));
        pushPlainParagraphs(inner);
      } else if (env === "itemize" || env === "enumerate") {
        const items = inner
          .split(/\\item(?:\[[^\]]*\])?\s*/)
          .map((s) => s.replace(/\s*\n\s*/g, " ").trim())
          .filter(Boolean);
        items.forEach((item, idx) => {
          const prefix = env === "enumerate" ? `${idx + 1}. ` : "• ";
          blocksXml.push(
            makeParagraphXml(`${prefix}${item}`, { indentLeft: 360, spaceAfter: 80 })
          );
        });
      } else if (env === "quote" || env === "quotation") {
        blocksXml.push(
          makeParagraphXml(inner.replace(/\s*\n\s*/g, " ").trim(), {
            italic: true,
            indentLeft: 480,
            spaceAfter: 140,
          })
        );
      } else if (env === "verbatim" || env === "lstlisting") {
        for (const line of inner.trim().split("\n")) {
          blocksXml.push(
            makeParagraphXml(line || " ", { mono: true, indentLeft: 240, spaceAfter: 40 })
          );
        }
      } else if (env.startsWith("equation") || env.startsWith("align") || env.startsWith("gather")) {
        blocksXml.push(
          makeParagraphXml(inner.replace(/\s*\n\s*/g, " ").trim(), {
            align: "center",
            italic: true,
            spaceAfter: 140,
          })
        );
      } else if (env === "tabular") {
        const cleanedArg = inner.replace(/^\s*\{[^}]*\}/, "");
        const tblXml = makeTableXml(cleanedArg);
        if (tblXml) blocksXml.push(tblXml);
      } else if (env === "table") {
        const capMatch = inner.match(/\\caption\{([^}]*)\}/);
        const tabMatch = inner.match(/\\begin\{tabular\}\{[^}]*\}([\s\S]*?)\\end\{tabular\}/);
        if (capMatch) {
          blocksXml.push(makeParagraphXml(`Table: ${capMatch[1]}`, { bold: true, spaceAfter: 80 }));
        }
        if (tabMatch) {
          const tblXml = makeTableXml(tabMatch[1]);
          if (tblXml) blocksXml.push(tblXml);
        }
      } else if (env === "figure") {
        const capMatch = inner.match(/\\caption\{([^}]*)\}/);
        if (capMatch) {
          blocksXml.push(
            makeParagraphXml(`[Figure: ${cleanPlainLatex(capMatch[1])}]`, {
              align: "center",
              italic: true,
              spaceAfter: 140,
            })
          );
        }
      }
    } else if (match[5] || match[6]) {
      const mathBody = (match[5] || match[6] || "").replace(/\s*\n\s*/g, " ").trim();
      if (mathBody) {
        blocksXml.push(
          makeParagraphXml(mathBody, { align: "center", italic: true, spaceAfter: 140 })
        );
      }
    }

    lastIndex = blockRegex.lastIndex;
  }

  if (lastIndex < body.length) {
    pushPlainParagraphs(body.slice(lastIndex));
  }

  if (blocksXml.length === 0) {
    blocksXml.push(makeParagraphXml(fallbackTitle || "Document"));
  }

  return blocksXml.join("\n");
}

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

const RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOCUMENT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>
        <w:sz w:val="22"/>
        <w:color w:val="1F2937"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr><w:spacing w:line="276" w:lineRule="auto"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr><w:b/><w:sz w:val="40"/><w:color w:val="111827"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="240" w:after="100"/><w:keepNext/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="30"/><w:color w:val="111827"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="180" w:after="80"/><w:keepNext/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="1F2937"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="140" w:after="60"/><w:keepNext/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="23"/><w:color w:val="374151"/></w:rPr>
  </w:style>
</w:styles>`;

export async function generateDocxFromLatex(
  rootTexContent: string,
  files: DocxProjectFile[],
  projectTitle: string
): Promise<Blob> {
  const expanded = resolveIncludes(rootTexContent, files);
  const bodyXml = latexToBodyXml(expanded, projectTitle);

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyXml}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const zip = new JSZip();
  zip.file("[Content_Types].xml", CONTENT_TYPES_XML);
  zip.file("_rels/.rels", RELS_XML);
  zip.file("word/_rels/document.xml.rels", DOCUMENT_RELS_XML);
  zip.file("word/styles.xml", STYLES_XML);
  zip.file("word/document.xml", documentXml);

  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}
