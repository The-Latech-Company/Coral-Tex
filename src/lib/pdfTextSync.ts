export interface PdfTextSpan {
  str: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  fontSizeCqw: number;
}

export interface PdfTextPage {
  pageNumber: number;
  items: PdfTextSpan[];
}

export interface SourceJumpTarget {
  fileName: string;
  lineNumber: number;
  column: number;
}

/**
 * Extract positioned text spans for each page of a compiled PDF using pdfjs-dist.
 */
export async function extractPdfTextPages(pdfUrl: string): Promise<PdfTextPage[]> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }

  const loadingTask = pdfjs.getDocument({ url: pdfUrl });
  const doc = await loadingTask.promise;
  const pages: PdfTextPage[] = [];

  try {
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const items: PdfTextSpan[] = [];

      for (const rawItem of textContent.items) {
        if (!("str" in rawItem) || !rawItem.str || !rawItem.str.trim()) continue;

        const tx = pdfjs.Util.transform(viewport.transform, rawItem.transform);
        const fontHeight =
          Math.hypot(tx[2], tx[3]) ||
          Math.hypot(tx[0], tx[1]) ||
          rawItem.height ||
          10;

        const leftPct = (tx[4] / viewport.width) * 100;
        const topPct = ((tx[5] - fontHeight * 0.85) / viewport.height) * 100;
        const widthPct = Math.max(((rawItem.width || fontHeight * 0.5) / viewport.width) * 100, 0.5);
        const heightPct = Math.max(((fontHeight * 1.15) / viewport.height) * 100, 0.8);
        const fontSizeCqw = (fontHeight / viewport.width) * 100;

        items.push({
          str: rawItem.str,
          leftPct,
          topPct,
          widthPct,
          heightPct,
          fontSizeCqw,
        });
      }

      pages.push({ pageNumber: pageNum, items });
    }
  } finally {
    await loadingTask.destroy();
  }

  return pages;
}

function normalizeTextForMatch(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\\%/g, "%")
    .replace(/\\&/g, "&")
    .replace(/\\_/g, "_")
    .replace(/\\\$/g, "$")
    .replace(/\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?\{([^{}]*)\}/g, " $1 ")
    .replace(/\\[a-zA-Z@]+\*?/g, " ")
    .replace(/[{}~$]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Locate the best matching .tex source line for text double-clicked in the PDF preview.
 */
export function findLatexSourceLine(
  files: { name: string; content: string }[],
  activeFileName: string,
  activeContent: string,
  clickedText: string,
  surroundingLineText?: string
): SourceJumpTarget | null {
  const cleanWord = normalizeTextForMatch(clickedText);
  const cleanContext = normalizeTextForMatch(surroundingLineText || "");
  if (!cleanWord && !cleanContext) return null;

  const contextTokens = cleanContext
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  const texFiles = files.filter((f) => {
    const lower = f.name.toLowerCase();
    return lower.endsWith(".tex") || lower.endsWith(".bib");
  });

  let best: (SourceJumpTarget & { score: number }) | null = null;

  for (const file of texFiles) {
    const text = file.name === activeFileName ? activeContent : file.content;
    if (text.startsWith("data:")) continue;
    const lines = text.split("\n");

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith("%")) continue;

      const normLine = normalizeTextForMatch(rawLine);
      if (!normLine) continue;

      let score = 0;
      if (cleanContext.length >= 8 && normLine.includes(cleanContext)) {
        score += 200;
      }
      if (cleanWord.length >= 2) {
        if (normLine.includes(cleanWord)) {
          score += 60;
          // Exact word boundary bonus
          const escaped = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          if (new RegExp(`\\b${escaped}\\b`).test(normLine)) {
            score += 30;
          }
        }
      }

      if (score === 0 && contextTokens.length === 0) continue;

      for (const tok of contextTokens) {
        if (normLine.includes(tok)) {
          score += 12;
        }
      }

      if (score <= 0) continue;
      if (file.name === activeFileName) score += 5;
      if (file.name.toLowerCase().endsWith("main.tex")) score += 2;

      if (!best || score > best.score) {
        const rawIdx = cleanWord
          ? rawLine.toLowerCase().indexOf(cleanWord.split(" ")[0] || cleanWord)
          : -1;
        best = {
          fileName: file.name,
          lineNumber: i + 1,
          column: rawIdx >= 0 ? rawIdx + 1 : 1,
          score,
        };
      }
    }
  }

  return best
    ? { fileName: best.fileName, lineNumber: best.lineNumber, column: best.column }
    : null;
}
