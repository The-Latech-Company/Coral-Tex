import JSZip from "jszip";

export interface DocxProjectFile {
  name: string;
  content: string;
}

interface TextRun {
  type: "text" | "math";
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  mono?: boolean;
}

interface EmbeddedImage {
  rId: string;
  mediaPath: string; // e.g. "media/image1.png"
  ext: string; // "png" | "jpg" | "gif"
  bytes: Uint8Array;
  cx: number; // width in EMUs
  cy: number; // height in EMUs
  docPrId: number;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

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

function readBalancedBrackets(src: string, openIdx: number): { value: string; endIdx: number } | null {
  if (src[openIdx] !== "[") return null;
  let depth = 0;
  let value = "";
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === "[") {
      if (depth > 0) value += ch;
      depth++;
    } else if (ch === "]") {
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

/* ── Image Resolution & Rasterization ── */

function findImageFile(rawPath: string, files: DocxProjectFile[]): DocxProjectFile | null {
  const clean = rawPath.trim().replace(/^\.\//, "").replace(/\\/g, "/");
  if (!clean) return null;

  const exts = ["", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg"];
  for (const ext of exts) {
    const candidate = `${clean}${ext}`.toLowerCase();
    const exact = files.find((f) => f.name.toLowerCase() === candidate);
    if (exact) return exact;
  }

  const baseName = clean.split("/").pop() || clean;
  for (const ext of exts) {
    const candidate = `${baseName}${ext}`.toLowerCase();
    const suffixMatch = files.find(
      (f) => f.name.toLowerCase() === candidate || f.name.toLowerCase().endsWith(`/${candidate}`)
    );
    if (suffixMatch) return suffixMatch;
  }
  return null;
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function prepareImageForDocx(
  file: DocxProjectFile,
  optsText: string
): Promise<{ bytes: Uint8Array; ext: string; cx: number; cy: number } | null> {
  const fileExt = file.name.split(".").pop()?.toLowerCase() || "";
  let dataUrl = file.content;

  if (!dataUrl.startsWith("data:")) {
    if (fileExt === "svg" || file.content.trim().startsWith("<svg")) {
      dataUrl = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(file.content)))}`;
    } else {
      return null;
    }
  }

  const b64Idx = dataUrl.indexOf(";base64,");
  if (b64Idx === -1) return null;
  const mime = dataUrl.slice(5, b64Idx).toLowerCase();
  const rawB64 = dataUrl.slice(b64Idx + 8);

  // Determine natural pixel dimensions & convert non-Word formats (svg/webp/bmp) to PNG
  let finalBytes: Uint8Array;
  let finalExt: string;
  let natW = 800;
  let natH = 500;

  if (typeof window !== "undefined" && typeof Image !== "undefined") {
    const loaded = await new Promise<{ w: number; h: number; img: HTMLImageElement } | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 800, h: img.naturalHeight || 500, img });
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });

    if (loaded) {
      natW = loaded.w;
      natH = loaded.h;

      const isNativeWordFormat =
        mime === "image/png" || mime === "image/jpeg" || mime === "image/jpg" || mime === "image/gif";

      if (isNativeWordFormat) {
        finalBytes = base64ToUint8Array(rawB64);
        finalExt = mime === "image/png" ? "png" : mime === "image/gif" ? "gif" : "jpg";
      } else {
        // Rasterize SVG / WebP / BMP to PNG via Canvas
        const canvas = document.createElement("canvas");
        canvas.width = natW;
        canvas.height = natH;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(loaded.img, 0, 0, natW, natH);
        const pngDataUrl = canvas.toDataURL("image/png");
        const pngB64 = pngDataUrl.split(",")[1];
        if (!pngB64) return null;
        finalBytes = base64ToUint8Array(pngB64);
        finalExt = "png";
      }
    } else {
      finalBytes = base64ToUint8Array(rawB64);
      finalExt = mime === "image/png" ? "png" : mime === "image/gif" ? "gif" : "jpg";
    }
  } else {
    finalBytes = base64ToUint8Array(rawB64);
    finalExt = mime === "image/png" ? "png" : mime === "image/gif" ? "gif" : "jpg";
  }

  // Compute EMU dimensions (1 inch = 914400 EMUs, max printable width = 6.0 inches = 5486400 EMUs)
  const MAX_WIDTH_EMU = 5486400; // 6.0 in
  const MAX_HEIGHT_EMU = 6858000; // 7.5 in
  let targetWidthEmu = Math.min(natW * 9525, MAX_WIDTH_EMU);

  // Respect LaTeX width=... option (e.g. width=0.5\textwidth, width=0.8\linewidth, width=10cm, width=4in)
  const relWidthMatch = optsText.match(/width\s*=\s*([0-9.]+)\s*\\(?:textwidth|linewidth|columnwidth)/);
  const cmWidthMatch = optsText.match(/width\s*=\s*([0-9.]+)\s*cm/);
  const inWidthMatch = optsText.match(/width\s*=\s*([0-9.]+)\s*in/);

  if (relWidthMatch) {
    const frac = Math.max(0.1, Math.min(1.0, parseFloat(relWidthMatch[1]) || 0.8));
    targetWidthEmu = Math.round(MAX_WIDTH_EMU * frac);
  } else if (cmWidthMatch) {
    const cm = parseFloat(cmWidthMatch[1]) || 12;
    targetWidthEmu = Math.min(MAX_WIDTH_EMU, Math.round(cm * 360000));
  } else if (inWidthMatch) {
    const inches = parseFloat(inWidthMatch[1]) || 5;
    targetWidthEmu = Math.min(MAX_WIDTH_EMU, Math.round(inches * 914400));
  }

  let targetHeightEmu = Math.round(targetWidthEmu * (natH / Math.max(1, natW)));
  if (targetHeightEmu > MAX_HEIGHT_EMU) {
    const scale = MAX_HEIGHT_EMU / targetHeightEmu;
    targetHeightEmu = MAX_HEIGHT_EMU;
    targetWidthEmu = Math.round(targetWidthEmu * scale);
  }

  return {
    bytes: finalBytes,
    ext: finalExt,
    cx: Math.max(914400, targetWidthEmu),
    cy: Math.max(457200, targetHeightEmu),
  };
}

function makeImageParagraphXml(img: EmbeddedImage, altName: string): string {
  const safeName = escapeXml(altName);
  return `<w:p>
    <w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="80"/></w:pPr>
    <w:r>
      <w:drawing>
        <wp:inline distT="0" distB="0" distL="0" distR="0">
          <wp:extent cx="${img.cx}" cy="${img.cy}"/>
          <wp:docPr id="${img.docPrId}" name="${safeName}"/>
          <wp:cNvGraphicFramePr>
            <a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>
          </wp:cNvGraphicFramePr>
          <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
            <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:nvPicPr>
                  <pic:cNvPr id="${img.docPrId}" name="${safeName}"/>
                  <pic:cNvPicPr/>
                </pic:nvPicPr>
                <pic:blipFill>
                  <a:blip r:embed="${img.rId}"/>
                  <a:stretch><a:fillRect/></a:stretch>
                </pic:blipFill>
                <pic:spPr>
                  <a:xfrm><a:off x="0" y="0"/><a:ext cx="${img.cx}" cy="${img.cy}"/></a:xfrm>
                  <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                </pic:spPr>
              </pic:pic>
            </a:graphicData>
          </a:graphic>
        </wp:inline>
      </w:drawing>
    </w:r>
  </w:p>`;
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
  vartheta: "ϑ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  varpi: "ϖ",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  upsilon: "υ",
  phi: "φ",
  varphi: "ϕ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
  infty: "∞",
  pm: "±",
  mp: "∓",
  times: "×",
  div: "÷",
  cdot: "·",
  ast: "∗",
  star: "⋆",
  circ: "∘",
  bullet: "•",
  leq: "≤",
  le: "≤",
  geq: "≥",
  ge: "≥",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  equiv: "≡",
  sim: "∼",
  simeq: "≃",
  cong: "≅",
  propto: "∝",
  rightarrow: "→",
  to: "→",
  leftarrow: "←",
  gets: "←",
  Rightarrow: "⇒",
  Leftarrow: "⇐",
  leftrightarrow: "↔",
  Leftrightarrow: "⇔",
  mapsto: "↦",
  sum: "∑",
  prod: "∏",
  coprod: "∐",
  int: "∫",
  iint: "∬",
  iiint: "∭",
  oint: "∮",
  partial: "∂",
  nabla: "∇",
  forall: "∀",
  exists: "∃",
  nexists: "∄",
  in: "∈",
  notin: "∉",
  ni: "∋",
  subset: "⊂",
  subseteq: "⊆",
  supset: "⊃",
  supseteq: "⊇",
  cup: "∪",
  cap: "∩",
  emptyset: "∅",
  varnothing: "∅",
  land: "∧",
  lor: "∨",
  neg: "¬",
  lnot: "¬",
  angle: "∠",
  perp: "⊥",
  parallel: "∥",
  degree: "°",
  ldots: "…",
  dots: "…",
  cdots: "⋯",
  vdots: "⋮",
  ddots: "⋱",
  quad: "  ",
  qquad: "    ",
  today: new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }),
};

const MATH_FUNCTIONS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan",
  "sinh", "cosh", "tanh", "log", "ln", "lg", "exp", "lim", "limsup",
  "liminf", "sup", "inf", "max", "min", "arg", "det", "dim", "gcd", "hom", "ker", "deg", "Pr",
]);

/* ── LaTeX Math -> Word OMML (<m:oMath>) Converter ── */

function ommlRun(text: string, options: { normal?: boolean; bold?: boolean } = {}): string {
  if (!text) return "";
  const sty = options.bold ? "bi" : options.normal ? "p" : "";
  const rPr = sty ? `<m:rPr><m:sty m:val="${sty}"/></m:rPr>` : "";
  return `<m:r>${rPr}<m:t xml:space="preserve">${escapeXml(text)}</m:t></m:r>`;
}

function readMathAtom(src: string, idx: number): { value: string; nextIdx: number } {
  while (idx < src.length && src[idx] === " ") idx++;
  if (idx >= src.length) return { value: "", nextIdx: idx };
  if (src[idx] === "{") {
    const braced = readBalancedBraces(src, idx);
    if (braced) return { value: braced.value, nextIdx: braced.endIdx + 1 };
  }
  if (src[idx] === "\\") {
    const cmdMatch = src.slice(idx + 1).match(/^[a-zA-Z]+/);
    if (cmdMatch) {
      return { value: `\\${cmdMatch[0]}`, nextIdx: idx + 1 + cmdMatch[0].length };
    }
    if (idx + 1 < src.length) {
      return { value: src.slice(idx, idx + 2), nextIdx: idx + 2 };
    }
  }
  return { value: src[idx], nextIdx: idx + 1 };
}

function latexMathToOmmlInner(latex: string): string {
  const src = latex.trim();
  const out: string[] = [];
  let i = 0;

  const pushWithScripts = (baseXml: string, startIdx: number): number => {
    let cur = startIdx;
    let sub: string | null = null;
    let sup: string | null = null;

    while (cur < src.length) {
      while (cur < src.length && src[cur] === " ") cur++;
      if (src[cur] === "_" && sub === null) {
        const atom = readMathAtom(src, cur + 1);
        sub = latexMathToOmmlInner(atom.value);
        cur = atom.nextIdx;
      } else if (src[cur] === "^" && sup === null) {
        const atom = readMathAtom(src, cur + 1);
        sup = latexMathToOmmlInner(atom.value);
        cur = atom.nextIdx;
      } else {
        break;
      }
    }

    if (sub !== null && sup !== null) {
      out.push(`<m:sSubSup><m:e>${baseXml}</m:e><m:sub>${sub}</m:sub><m:sup>${sup}</m:sup></m:sSubSup>`);
    } else if (sub !== null) {
      out.push(`<m:sSub><m:e>${baseXml}</m:e><m:sub>${sub}</m:sub></m:sSub>`);
    } else if (sup !== null) {
      out.push(`<m:sSup><m:e>${baseXml}</m:e><m:sup>${sup}</m:sup></m:sSup>`);
    } else {
      out.push(baseXml);
    }
    return cur;
  };

  while (i < src.length) {
    const ch = src[i];
    if (ch === " " || ch === "\n" || ch === "\t") {
      i++;
      continue;
    }

    if (src.startsWith("\\left", i)) {
      let cur = i + 5;
      while (cur < src.length && src[cur] === " ") cur++;
      let begChr = "(";
      if (src.startsWith("\\{", cur)) {
        begChr = "{";
        cur += 2;
      } else if (src.startsWith("\\|", cur)) {
        begChr = "‖";
        cur += 2;
      } else if (cur < src.length) {
        begChr = src[cur] === "." ? "" : src[cur];
        cur += 1;
      }

      let depth = 1;
      let j = cur;
      let endChr = ")";
      let innerEnd = src.length;
      let afterRight = src.length;
      while (j < src.length) {
        if (src.startsWith("\\left", j)) {
          depth++;
          j += 5;
          continue;
        }
        if (src.startsWith("\\right", j)) {
          depth--;
          if (depth === 0) {
            innerEnd = j;
            let k = j + 6;
            while (k < src.length && src[k] === " ") k++;
            if (src.startsWith("\\}", k)) {
              endChr = "}";
              afterRight = k + 2;
            } else if (src.startsWith("\\|", k)) {
              endChr = "‖";
              afterRight = k + 2;
            } else if (k < src.length) {
              endChr = src[k] === "." ? "" : src[k];
              afterRight = k + 1;
            } else {
              afterRight = k;
            }
            break;
          }
          j += 6;
          continue;
        }
        j++;
      }

      const innerXml = latexMathToOmmlInner(src.slice(cur, innerEnd));
      const dPr = `<m:dPr><m:begChr m:val="${escapeXml(begChr)}"/><m:endChr m:val="${escapeXml(endChr)}"/></m:dPr>`;
      i = pushWithScripts(`<m:d>${dPr}<m:e>${innerXml}</m:e></m:d>`, afterRight);
      continue;
    }

    const envMatch = src.slice(i).match(/^\\begin\{(pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|matrix|cases)\}/);
    if (envMatch) {
      const envName = envMatch[1];
      const endTag = `\\end{${envName}}`;
      const endIdx = src.indexOf(endTag, i + envMatch[0].length);
      if (endIdx !== -1) {
        const inner = src.slice(i + envMatch[0].length, endIdx);
        const rows = inner.split(/\\\\/).map((r) => r.trim()).filter(Boolean);
        const rowsXml = rows
          .map((row) => {
            const cells = row.split("&").map((c) => `<m:e>${latexMathToOmmlInner(c)}</m:e>`);
            return `<m:mr>${cells.join("")}</m:mr>`;
          })
          .join("");
        const matrixXml = `<m:m>${rowsXml}</m:m>`;
        const delimMap: Record<string, [string, string]> = {
          pmatrix: ["(", ")"],
          bmatrix: ["[", "]"],
          Bmatrix: ["{", "}"],
          vmatrix: ["|", "|"],
          Vmatrix: ["‖", "‖"],
          cases: ["{", ""],
        };
        const wrapped =
          envName in delimMap
            ? `<m:d><m:dPr><m:begChr m:val="${delimMap[envName][0]}"/><m:endChr m:val="${delimMap[envName][1]}"/></m:dPr><m:e>${matrixXml}</m:e></m:d>`
            : matrixXml;
        i = pushWithScripts(wrapped, endIdx + endTag.length);
        continue;
      }
    }

    if (ch === "\\") {
      if (i + 1 < src.length && ["{", "}", "%", "&", "$", "#", "_"].includes(src[i + 1])) {
        i = pushWithScripts(ommlRun(src[i + 1], { normal: true }), i + 2);
        continue;
      }
      if (src.startsWith("\\,", i) || src.startsWith("\\;", i) || src.startsWith("\\:", i) || src.startsWith("\\ ", i)) {
        out.push(ommlRun(" ", { normal: true }));
        i += 2;
        continue;
      }
      if (src.startsWith("\\!", i)) {
        i += 2;
        continue;
      }

      const cmdMatch = src.slice(i + 1).match(/^[a-zA-Z]+/);
      if (cmdMatch) {
        const cmd = cmdMatch[0];
        let cur = i + 1 + cmd.length;

        if (["frac", "dfrac", "tfrac"].includes(cmd)) {
          const num = readMathAtom(src, cur);
          const den = readMathAtom(src, num.nextIdx);
          const fracXml = `<m:f><m:num>${latexMathToOmmlInner(num.value)}</m:num><m:den>${latexMathToOmmlInner(den.value)}</m:den></m:f>`;
          i = pushWithScripts(fracXml, den.nextIdx);
          continue;
        }

        if (cmd === "sqrt") {
          while (cur < src.length && src[cur] === " ") cur++;
          let degXml = "";
          let degHide = "1";
          if (src[cur] === "[") {
            const bracket = readBalancedBrackets(src, cur);
            if (bracket) {
              degXml = latexMathToOmmlInner(bracket.value);
              degHide = "0";
              cur = bracket.endIdx + 1;
            }
          }
          const arg = readMathAtom(src, cur);
          const radXml = `<m:rad><m:radPr><m:degHide m:val="${degHide}"/></m:radPr><m:deg>${degXml}</m:deg><m:e>${latexMathToOmmlInner(arg.value)}</m:e></m:rad>`;
          i = pushWithScripts(radXml, arg.nextIdx);
          continue;
        }

        if (["hat", "bar", "overline", "vec", "tilde", "dot", "ddot"].includes(cmd)) {
          const arg = readMathAtom(src, cur);
          const accMap: Record<string, string> = {
            hat: "̂", bar: "̄", overline: "̄", vec: "⃗", tilde: "̃", dot: "̇", ddot: "̈",
          };
          const accXml = `<m:acc><m:accPr><m:chr m:val="${accMap[cmd]}"/></m:accPr><m:e>${latexMathToOmmlInner(arg.value)}</m:e></m:acc>`;
          i = pushWithScripts(accXml, arg.nextIdx);
          continue;
        }

        if (["text", "textrm", "mathrm", "operatorname", "mbox"].includes(cmd)) {
          const arg = readMathAtom(src, cur);
          i = pushWithScripts(ommlRun(cleanPlainLatex(arg.value), { normal: true }), arg.nextIdx);
          continue;
        }

        if (["mathbf", "boldsymbol", "bm"].includes(cmd)) {
          const arg = readMathAtom(src, cur);
          i = pushWithScripts(ommlRun(cleanPlainLatex(arg.value), { bold: true }), arg.nextIdx);
          continue;
        }

        if (["sum", "prod", "coprod", "int", "iint", "iiint", "oint"].includes(cmd)) {
          const sym = SYMBOL_MAP[cmd] || cmd;
          let sub: string | null = null;
          let sup: string | null = null;
          while (cur < src.length) {
            while (cur < src.length && src[cur] === " ") cur++;
            if (src[cur] === "_" && sub === null) {
              const atom = readMathAtom(src, cur + 1);
              sub = latexMathToOmmlInner(atom.value);
              cur = atom.nextIdx;
            } else if (src[cur] === "^" && sup === null) {
              const atom = readMathAtom(src, cur + 1);
              sup = latexMathToOmmlInner(atom.value);
              cur = atom.nextIdx;
            } else {
              break;
            }
          }
          const naryPr = `<m:naryPr><m:chr m:val="${sym}"/><m:subHide m:val="${sub === null ? "1" : "0"}"/><m:supHide m:val="${sup === null ? "1" : "0"}"/></m:naryPr>`;
          out.push(`<m:nary>${naryPr}<m:sub>${sub || ""}</m:sub><m:sup>${sup || ""}</m:sup><m:e></m:e></m:nary>`);
          i = cur;
          continue;
        }

        if (MATH_FUNCTIONS.has(cmd)) {
          i = pushWithScripts(ommlRun(cmd, { normal: true }), cur);
          continue;
        }

        if (cmd in SYMBOL_MAP) {
          i = pushWithScripts(ommlRun(SYMBOL_MAP[cmd], { normal: true }), cur);
          continue;
        }

        while (cur < src.length && src[cur] === " ") cur++;
        if (src[cur] === "{") {
          const braced = readBalancedBraces(src, cur);
          if (braced) {
            i = pushWithScripts(latexMathToOmmlInner(braced.value), braced.endIdx + 1);
            continue;
          }
        }
        i = pushWithScripts(ommlRun(cmd, { normal: true }), cur);
        continue;
      }
    }

    if (ch === "{") {
      const braced = readBalancedBraces(src, i);
      if (braced) {
        i = pushWithScripts(latexMathToOmmlInner(braced.value), braced.endIdx + 1);
        continue;
      }
    }

    if (ch === "_" || ch === "^") {
      i = pushWithScripts(ommlRun(""), i);
      continue;
    }

    const isPlainSymbol = /[0-9+\-=<>/*.,:;!?()[\]|]/.test(ch);
    i = pushWithScripts(ommlRun(ch, { normal: isPlainSymbol }), i + 1);
  }

  return out.join("");
}

function makeInlineOmml(latex: string): string {
  const inner = latexMathToOmmlInner(latex);
  return inner ? `<m:oMath>${inner}</m:oMath>` : "";
}

function makeDisplayEquationXml(latex: string, equationNumber?: number): string {
  const lines = latex
    .replace(/\\(?:nonumber|notag|label\{[^}]*\})/g, "")
    .split(/\\\\/)
    .map((l) => l.replace(/&/g, " ").trim())
    .filter(Boolean);

  if (lines.length === 0) return "";

  return lines
    .map((line, idx) => {
      const oMath = `<m:oMathPara><m:oMath>${latexMathToOmmlInner(line)}</m:oMath></m:oMathPara>`;
      const numRun =
        equationNumber !== undefined && idx === lines.length - 1
          ? `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/></w:rPr><w:t xml:space="preserve">    (${equationNumber})</w:t></w:r>`
          : "";
      return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="160"/></w:pPr>${oMath}${numRun}</w:p>`;
    })
    .join("\n");
}

function cleanPlainLatex(raw: string): string {
  return parseInlineRuns(raw)
    .map((r) => r.text)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function parseInlineRuns(
  input: string,
  style: Omit<TextRun, "text" | "type"> = {}
): TextRun[] {
  const runs: TextRun[] = [];
  let buffer = "";

  const flush = () => {
    if (buffer) {
      runs.push({ type: "text", text: buffer, ...style });
      buffer = "";
    }
  };

  let i = 0;
  while (i < input.length) {
    const ch = input[i];

    if (ch === "\\") {
      if (i + 1 < input.length && input[i + 1] === "\\") {
        flush();
        runs.push({ type: "text", text: "\n", ...style });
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
        if (cmd === "label" && input[argStart] === "{") {
          const braced = readBalancedBraces(input, argStart);
          if (braced) {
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
          runs.push({ type: "text", text: "\n", ...style });
          i = afterCmd;
          continue;
        }
        if (input[argStart] === "{") {
          const braced = readBalancedBraces(input, argStart);
          if (braced) {
            flush();
            runs.push(...parseInlineRuns(braced.value, style));
            i = braced.endIdx + 1;
            continue;
          }
        }
        i = afterCmd;
        continue;
      }
    }

    if (ch === "$" && input[i + 1] !== "$") {
      const endDollar = input.indexOf("$", i + 1);
      if (endDollar !== -1) {
        const mathContent = input.slice(i + 1, endDollar);
        flush();
        runs.push({ type: "math", text: mathContent });
        i = endDollar + 1;
        continue;
      }
    }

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
      if (run.type === "math") {
        return makeInlineOmml(run.text);
      }
      if (run.text === "\n") {
        return "<w:r><w:br/></w:r>";
      }
      const rPrParts: string[] = [];
      if (run.bold) rPrParts.push("<w:b/>");
      if (run.italic) rPrParts.push("<w:i/>");
      if (run.underline) rPrParts.push('<w:u w:val="single"/>');
      if (run.mono) {
        rPrParts.push('<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>');
      } else {
        rPrParts.push('<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>');
      }
      const rPr = `<w:rPr>${rPrParts.join("")}</w:rPr>`;
      return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(run.text)}</w:t></w:r>`;
    })
    .join("");
}

function makeParagraphXml(
  text: string,
  options: {
    styleId?: string;
    align?: "left" | "center" | "right" | "both";
    bold?: boolean;
    italic?: boolean;
    mono?: boolean;
    indentLeft?: number;
    spaceBefore?: number;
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
  if (options.spaceBefore !== undefined || options.spaceAfter !== undefined) {
    const before = options.spaceBefore !== undefined ? ` w:before="${options.spaceBefore}"` : "";
    const after = options.spaceAfter !== undefined ? ` w:after="${options.spaceAfter}"` : "";
    pPr.push(`<w:spacing${before}${after}/>`);
  }
  const pPrXml = pPr.length > 0 ? `<w:pPr>${pPr.join("")}</w:pPr>` : "";
  const runs = parseInlineRuns(text, {
    bold: options.bold,
    italic: options.italic,
    mono: options.mono,
  });
  return `<w:p>${pPrXml}${renderRunsXml(runs)}</w:p>`;
}

/* ── Booktabs / Grid Table Builder ── */

interface ParsedTableSpec {
  alignments: Array<"left" | "center" | "right">;
  hasVerticalBorders: boolean;
}

function parseTabularColSpec(colSpec: string): ParsedTableSpec {
  const alignments: Array<"left" | "center" | "right"> = [];
  const hasVerticalBorders = colSpec.includes("|");
  let i = 0;
  while (i < colSpec.length) {
    const ch = colSpec[i];
    if (ch === "l") alignments.push("left");
    else if (ch === "c") alignments.push("center");
    else if (ch === "r") alignments.push("right");
    else if (ch === "p" || ch === "m" || ch === "b") {
      alignments.push("left");
      const braceIdx = colSpec.indexOf("{", i);
      if (braceIdx !== -1) {
        const braced = readBalancedBraces(colSpec, braceIdx);
        if (braced) {
          i = braced.endIdx + 1;
          continue;
        }
      }
    }
    i++;
  }
  return { alignments, hasVerticalBorders };
}

function makeTableXml(rawTabular: string, colSpec = ""): string {
  const { alignments, hasVerticalBorders } = parseTabularColSpec(colSpec);
  const cleaned = rawTabular
    .replace(/\\(?:hline|toprule|midrule|bottomrule|cline\{[^}]+\})/g, "")
    .trim();

  const rawRows = cleaned
    .split(/\\\\/)
    .map((r) => r.trim())
    .filter(Boolean);

  if (rawRows.length === 0) return "";

  const parsedRows = rawRows.map((row) => row.split("&").map((c) => c.trim()));
  const colCount = Math.max(alignments.length, ...parsedRows.map((r) => r.length), 1);
  const totalWidth = 9360;
  const colWidth = Math.floor(totalWidth / colCount);

  const gridColsXml = Array.from({ length: colCount })
    .map(() => `<w:gridCol w:w="${colWidth}"/>`)
    .join("");

  const rowsXml = parsedRows
    .map((cells, rowIdx) => {
      const isHeader = rowIdx === 0;
      const trPr = isHeader
        ? "<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>"
        : "<w:trPr><w:cantSplit/></w:trPr>";

      let colIdx = 0;
      const cellsXml = cells
        .map((cell) => {
          let span = 1;
          let align: "left" | "center" | "right" = alignments[colIdx] || "left";
          let content = cell;

          const multiMatch = cell.match(/^\\multicolumn\{(\d+)\}\{([^}]*)\}\{([\s\S]*)\}$/);
          if (multiMatch) {
            span = Math.max(1, parseInt(multiMatch[1], 10) || 1);
            const mAlign = multiMatch[2];
            if (mAlign.includes("c")) align = "center";
            else if (mAlign.includes("r")) align = "right";
            else align = "left";
            content = multiMatch[3];
          }

          const tcW = colWidth * span;
          const gridSpan = span > 1 ? `<w:gridSpan w:val="${span}"/>` : "";
          const shading = isHeader
            ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/>'
            : rowIdx % 2 === 1
              ? ""
              : '<w:shd w:val="clear" w:color="auto" w:fill="FAFAFA"/>';

          const headerBorder = isHeader
            ? '<w:tcBorders><w:bottom w:val="single" w:sz="8" w:space="0" w:color="374151"/></w:tcBorders>'
            : "";

          const pXml = makeParagraphXml(content, {
            align,
            bold: isHeader,
            spaceBefore: 20,
            spaceAfter: 20,
          });

          colIdx += span;
          return `<w:tc><w:tcPr><w:tcW w:w="${tcW}" w:type="dxa"/>${gridSpan}${headerBorder}${shading}<w:vAlign w:val="center"/></w:tcPr>${pXml}</w:tc>`;
        })
        .join("");

      return `<w:tr>${trPr}${cellsXml}</w:tr>`;
    })
    .join("");

  const verticalRule = hasVerticalBorders
    ? '<w:left w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:right w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/>'
    : '<w:left w:val="none"/><w:right w:val="none"/><w:insideV w:val="none"/>';

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${totalWidth}" w:type="dxa"/>
      <w:jc w:val="center"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="10" w:space="0" w:color="1F2937"/>
        <w:bottom w:val="single" w:sz="10" w:space="0" w:color="1F2937"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/>
        ${verticalRule}
      </w:tblBorders>
      <w:tblCellMar>
        <w:top w:w="90" w:type="dxa"/>
        <w:left w:w="140" w:type="dxa"/>
        <w:bottom w:w="90" w:type="dxa"/>
        <w:right w:w="140" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid>${gridColsXml}</w:tblGrid>
    ${rowsXml}
  </w:tbl><w:p><w:pPr><w:spacing w:after="120"/></w:pPr></w:p>`;
}

async function latexToBodyXml(
  rawLatex: string,
  files: DocxProjectFile[],
  fallbackTitle: string
): Promise<{ bodyXml: string; images: EmbeddedImage[] }> {
  const stripped = stripLatexComments(rawLatex);
  const images: EmbeddedImage[] = [];

  const embedImageByPath = async (rawPath: string, optsText: string): Promise<string | null> => {
    const file = findImageFile(rawPath, files);
    if (!file) return null;
    const prepared = await prepareImageForDocx(file, optsText);
    if (!prepared) return null;

    const index = images.length + 1;
    const rId = `rId${index + 1}`; // rId1 is styles.xml
    const mediaPath = `media/image${index}.${prepared.ext}`;
    const embedded: EmbeddedImage = {
      rId,
      mediaPath,
      ext: prepared.ext,
      bytes: prepared.bytes,
      cx: prepared.cx,
      cy: prepared.cy,
      docPrId: index,
    };
    images.push(embedded);
    return makeImageParagraphXml(embedded, file.name);
  };

  const extractMeta = (cmd: string): string => {
    const idx = stripped.indexOf(`\\${cmd}{`);
    if (idx === -1) return "";
    const braced = readBalancedBraces(stripped, idx + cmd.length + 1);
    return braced ? cleanPlainLatex(braced.value) : "";
  };

  const docTitle = extractMeta("title") || fallbackTitle;
  const docAuthor = extractMeta("author");
  const docDate = extractMeta("date");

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

  if (body.includes("\\maketitle") || extractMeta("title")) {
    body = body.replace(/\\maketitle/g, "");
    if (docTitle) {
      blocksXml.push(makeParagraphXml(docTitle, { styleId: "Title", align: "center", spaceAfter: 100 }));
    }
    if (docAuthor) {
      blocksXml.push(makeParagraphXml(docAuthor, { align: "center", spaceAfter: 40 }));
    }
    if (docDate) {
      blocksXml.push(makeParagraphXml(docDate, { align: "center", italic: true, spaceAfter: 240 }));
    }
  }

  body = body.replace(
    /\\(?:tableofcontents|listoffigures|listoftables|newpage|clearpage|pagebreak|maketitle|noindent|centering|vspace\*?\{[^}]*\}|hspace\*?\{[^}]*\})/g,
    "\n"
  );

  let equationCounter = 0;
  let tableCounter = 0;
  let figureCounter = 0;

  const blockRegex =
    /\\(section|subsection|subsubsection)\*?\{([^}]*)\}|\\begin\{(abstract|itemize|enumerate|quote|quotation|verbatim|lstlisting|equation\*?|align\*?|gather\*?|tabular|table|figure\*?)\}([\s\S]*?)\\end\{\3\}|\\includegraphics(?:\[([^\]]*)\])?\{([^}]*)\}|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$/g;

  let lastIndex = 0;
  const pushPlainParagraphs = (chunk: string) => {
    const paragraphs = chunk
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
      .filter(Boolean);
    for (const p of paragraphs) {
      blocksXml.push(makeParagraphXml(p, { align: "both", spaceAfter: 140 }));
    }
  };

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(body)) !== null) {
    if (match.index > lastIndex) {
      pushPlainParagraphs(body.slice(lastIndex, match.index));
    }

    if (match[1]) {
      const level = match[1];
      const headingText = match[2];
      const styleId =
        level === "section" ? "Heading1" : level === "subsection" ? "Heading2" : "Heading3";
      blocksXml.push(makeParagraphXml(headingText, { styleId, spaceAfter: 100 }));
    } else if (match[3]) {
      const env = match[3];
      const inner = match[4];

      if (env === "abstract") {
        blocksXml.push(makeParagraphXml("Abstract", { styleId: "Heading2", align: "center", spaceAfter: 80 }));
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
        const isNumbered = !env.endsWith("*");
        if (isNumbered) equationCounter++;
        const eqXml = makeDisplayEquationXml(inner, isNumbered ? equationCounter : undefined);
        if (eqXml) blocksXml.push(eqXml);
      } else if (env === "tabular") {
        const specMatch = inner.match(/^\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/);
        const colSpec = specMatch ? specMatch[1] : "";
        const bodyOnly = specMatch ? inner.slice(specMatch[0].length) : inner;
        const tblXml = makeTableXml(bodyOnly, colSpec);
        if (tblXml) blocksXml.push(tblXml);
      } else if (env === "table") {
        tableCounter++;
        const capMatch = inner.match(/\\caption\{([^}]*)\}/);
        const tabMatch = inner.match(/\\begin\{tabular\}(?:\[[^\]]*\])?\{([^}]*)\}([\s\S]*?)\\end\{tabular\}/);
        if (capMatch) {
          blocksXml.push(
            makeParagraphXml(`Table ${tableCounter}: ${cleanPlainLatex(capMatch[1])}`, {
              bold: true,
              align: "center",
              spaceBefore: 120,
              spaceAfter: 80,
            })
          );
        }
        if (tabMatch) {
          const tblXml = makeTableXml(tabMatch[2], tabMatch[1]);
          if (tblXml) blocksXml.push(tblXml);
        }
      } else if (env === "figure" || env === "figure*") {
        figureCounter++;
        // Strip optional placement like [htbp]
        const figBody = inner.replace(/^\s*\[[^\]]*\]/, "");
        const gfxRegex = /\\includegraphics(?:\[([^\]]*)\])?\{([^}]*)\}/g;
        let gfxMatch: RegExpExecArray | null;
        let embeddedCount = 0;
        while ((gfxMatch = gfxRegex.exec(figBody)) !== null) {
          const imgXml = await embedImageByPath(gfxMatch[2], gfxMatch[1] || "");
          if (imgXml) {
            blocksXml.push(imgXml);
            embeddedCount++;
          }
        }
        const capMatch = figBody.match(/\\caption\{([^}]*)\}/);
        if (capMatch) {
          blocksXml.push(
            makeParagraphXml(`Figure ${figureCounter}: ${cleanPlainLatex(capMatch[1])}`, {
              align: "center",
              italic: true,
              spaceBefore: embeddedCount > 0 ? 40 : 100,
              spaceAfter: 160,
            })
          );
        } else if (embeddedCount === 0) {
          blocksXml.push(
            makeParagraphXml(`[Figure ${figureCounter}]`, {
              align: "center",
              italic: true,
              spaceAfter: 140,
            })
          );
        }
      }
    } else if (match[6]) {
      // Standalone \includegraphics[opts]{path}
      const imgXml = await embedImageByPath(match[6], match[5] || "");
      if (imgXml) {
        blocksXml.push(imgXml);
      }
    } else if (match[7] || match[8]) {
      const mathBody = (match[7] || match[8] || "").trim();
      if (mathBody) {
        const eqXml = makeDisplayEquationXml(mathBody);
        if (eqXml) blocksXml.push(eqXml);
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

  return { bodyXml: blocksXml.join("\n"), images };
}

function buildContentTypesXml(images: EmbeddedImage[]): string {
  const exts = new Set(images.map((i) => i.ext));
  const extraDefaults: string[] = [];
  if (exts.has("png")) extraDefaults.push('<Default Extension="png" ContentType="image/png"/>');
  if (exts.has("jpg")) extraDefaults.push('<Default Extension="jpg" ContentType="image/jpeg"/>');
  if (exts.has("jpeg")) extraDefaults.push('<Default Extension="jpeg" ContentType="image/jpeg"/>');
  if (exts.has("gif")) extraDefaults.push('<Default Extension="gif" ContentType="image/gif"/>');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${extraDefaults.join("\n  ")}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;
}

const RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

function buildDocumentRelsXml(images: EmbeddedImage[]): string {
  const imageRels = images
    .map(
      (img) =>
        `<Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${img.mediaPath}"/>`
    )
    .join("\n  ");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${imageRels}
</Relationships>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="22"/>
        <w:color w:val="111827"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr><w:spacing w:line="276" w:lineRule="auto"/></w:pPr>
    <w:rPr>
      <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
      <w:sz w:val="22"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr>
      <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
      <w:b/>
      <w:sz w:val="36"/>
      <w:color w:val="000000"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="240" w:after="100"/><w:keepNext/></w:pPr>
    <w:rPr>
      <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
      <w:b/>
      <w:sz w:val="28"/>
      <w:color w:val="000000"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="180" w:after="80"/><w:keepNext/></w:pPr>
    <w:rPr>
      <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
      <w:b/>
      <w:sz w:val="25"/>
      <w:color w:val="111827"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="140" w:after="60"/><w:keepNext/></w:pPr>
    <w:rPr>
      <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
      <w:b/>
      <w:italic/>
      <w:sz w:val="23"/>
      <w:color w:val="1F2937"/>
    </w:rPr>
  </w:style>
</w:styles>`;

export async function generateDocxFromLatex(
  rootTexContent: string,
  files: DocxProjectFile[],
  projectTitle: string
): Promise<Blob> {
  const expanded = resolveIncludes(rootTexContent, files);
  const { bodyXml, images } = await latexToBodyXml(expanded, files, projectTitle);

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
    ${bodyXml}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const zip = new JSZip();
  zip.file("[Content_Types].xml", buildContentTypesXml(images));
  zip.file("_rels/.rels", RELS_XML);
  zip.file("word/_rels/document.xml.rels", buildDocumentRelsXml(images));
  zip.file("word/styles.xml", STYLES_XML);
  zip.file("word/document.xml", documentXml);

  for (const img of images) {
    zip.file(`word/${img.mediaPath}`, img.bytes);
  }

  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}
