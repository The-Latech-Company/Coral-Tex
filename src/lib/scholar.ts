/**
 * Scholarly Search & BibTeX Citation client for Coral TeX.
 * Queries OpenAlex and Crossref (free, CORS-enabled, no API key required).
 */

export interface ScholarPaper {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  doi: string | null;
  url: string | null;
  pdfUrl: string | null;
  abstract: string | null;
  citationCount: number | null;
  type: "article" | "inproceedings" | "misc";
  source: "openalex" | "crossref";
}

function reconstructAbstract(invertedIndex: Record<string, number[]> | null | undefined): string | null {
  if (!invertedIndex || typeof invertedIndex !== "object") return null;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      words[pos] = word;
    }
  }
  const text = words.filter(Boolean).join(" ").trim();
  return text || null;
}

export async function searchOpenAlex(query: string, limit = 12): Promise<ScholarPaper[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query.trim())}&per-page=${limit}&select=id,title,authorships,publication_year,primary_location,doi,open_access,abstract_inverted_index,cited_by_count,type`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`OpenAlex search failed (${res.status})`);
  }
  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];

  return results.map((w: Record<string, unknown>, idx: number): ScholarPaper => {
    const authorships = Array.isArray(w.authorships) ? w.authorships : [];
    const authors = authorships
      .map((a: Record<string, unknown>) => {
        const author = a?.author as Record<string, unknown> | undefined;
        return typeof author?.display_name === "string" ? author.display_name : "";
      })
      .filter(Boolean);

    const primaryLoc = w.primary_location as Record<string, unknown> | undefined;
    const source = primaryLoc?.source as Record<string, unknown> | undefined;
    const venue = typeof source?.display_name === "string" ? source.display_name : null;

    const rawDoi = typeof w.doi === "string" ? w.doi : null;
    const doi = rawDoi ? rawDoi.replace(/^https?:\/\/doi\.org\//i, "") : null;

    const oa = w.open_access as Record<string, unknown> | undefined;
    const pdfUrl =
      typeof oa?.oa_url === "string"
        ? oa.oa_url
        : typeof primaryLoc?.pdf_url === "string"
          ? primaryLoc.pdf_url
          : null;

    const rawType = typeof w.type === "string" ? w.type : "article";
    const type: ScholarPaper["type"] =
      rawType.includes("proceedings") ? "inproceedings" : rawType === "article" ? "article" : "misc";

    return {
      id: typeof w.id === "string" ? w.id : `oa-${idx}`,
      title: typeof w.title === "string" && w.title.trim() ? w.title.trim() : "Untitled Paper",
      authors,
      year: typeof w.publication_year === "number" ? w.publication_year : null,
      venue,
      doi,
      url: doi ? `https://doi.org/${doi}` : typeof w.id === "string" ? w.id : null,
      pdfUrl,
      abstract: reconstructAbstract(
        w.abstract_inverted_index as Record<string, number[]> | null | undefined
      ),
      citationCount: typeof w.cited_by_count === "number" ? w.cited_by_count : null,
      type,
      source: "openalex",
    };
  });
}

export async function searchCrossref(query: string, limit = 12): Promise<ScholarPaper[]> {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query.trim())}&rows=${limit}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Crossref search failed (${res.status})`);
  }
  const data = await res.json();
  const items = Array.isArray(data?.message?.items) ? data.message.items : [];

  return items.map((item: Record<string, unknown>, idx: number): ScholarPaper => {
    const rawTitles = Array.isArray(item.title) ? item.title : [];
    const title =
      typeof rawTitles[0] === "string" && rawTitles[0].trim()
        ? rawTitles[0].trim()
        : "Untitled Paper";

    const rawAuthors = Array.isArray(item.author) ? item.author : [];
    const authors = rawAuthors
      .map((a: Record<string, unknown>) => {
        const given = typeof a?.given === "string" ? a.given : "";
        const family = typeof a?.family === "string" ? a.family : "";
        return `${given} ${family}`.trim();
      })
      .filter(Boolean);

    const issued = item.issued as Record<string, unknown> | undefined;
    const dateParts = Array.isArray(issued?.["date-parts"]) ? issued["date-parts"] : [];
    const firstPart = Array.isArray(dateParts[0]) ? dateParts[0] : [];
    const year = typeof firstPart[0] === "number" ? firstPart[0] : null;

    const container = Array.isArray(item["container-title"]) ? item["container-title"] : [];
    const venue = typeof container[0] === "string" ? container[0] : null;

    const doi = typeof item.DOI === "string" ? item.DOI : null;
    const rawAbstract = typeof item.abstract === "string" ? item.abstract : null;
    const abstract = rawAbstract
      ? rawAbstract.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
      : null;

    const rawType = typeof item.type === "string" ? item.type : "journal-article";
    const type: ScholarPaper["type"] = rawType.includes("proceedings")
      ? "inproceedings"
      : rawType.includes("article")
        ? "article"
        : "misc";

    return {
      id: doi || `cr-${idx}`,
      title,
      authors,
      year,
      venue,
      doi,
      url: doi ? `https://doi.org/${doi}` : typeof item.URL === "string" ? item.URL : null,
      pdfUrl: null,
      abstract,
      citationCount:
        typeof item["is-referenced-by-count"] === "number"
          ? (item["is-referenced-by-count"] as number)
          : null,
      type,
      source: "crossref",
    };
  });
}

export async function searchScholarlyPapers(
  query: string,
  source: "openalex" | "crossref" = "openalex"
): Promise<ScholarPaper[]> {
  if (!query.trim()) return [];
  if (source === "crossref") {
    return searchCrossref(query);
  }
  try {
    const oa = await searchOpenAlex(query);
    if (oa.length > 0) return oa;
  } catch {
    // Fallback to Crossref if OpenAlex is unavailable
  }
  return searchCrossref(query);
}

export function generateCiteKey(paper: ScholarPaper): string {
  const firstAuthor = paper.authors[0] || "unknown";
  const lastName =
    firstAuthor
      .trim()
      .split(/\s+/)
      .pop()
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "ref";

  const yearStr = paper.year ? String(paper.year) : "nd";
  const stopWords = new Set(["a", "an", "the", "of", "on", "in", "for", "and", "to", "with"]);
  const titleWord =
    paper.title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .find((w) => w.length > 2 && !stopWords.has(w)) || "paper";

  return `${lastName}${yearStr}${titleWord}`;
}

function escapeBibValue(val: string): string {
  return val
    .replace(/([{}])/g, "\\$1")
    .replace(/(?<!\\)([&%$#_])/g, "\\$1");
}

export function formatBibtexEntry(paper: ScholarPaper): { key: string; bibtex: string } {
  const key = generateCiteKey(paper);
  const lines: string[] = [`@${paper.type}{${key},`];

  if (paper.authors.length > 0) {
    lines.push(`  author = {${escapeBibValue(paper.authors.join(" and "))}},`);
  }
  lines.push(`  title = {{${escapeBibValue(paper.title)}}},`);
  if (paper.venue) {
    const field = paper.type === "inproceedings" ? "booktitle" : "journal";
    lines.push(`  ${field} = {${escapeBibValue(paper.venue)}},`);
  }
  if (paper.year) {
    lines.push(`  year = {${paper.year}},`);
  }
  if (paper.doi) {
    lines.push(`  doi = {${paper.doi}},`);
  }
  if (paper.url) {
    lines.push(`  url = {${paper.url}},`);
  }

  lines.push("}");
  return { key, bibtex: lines.join("\n") };
}
