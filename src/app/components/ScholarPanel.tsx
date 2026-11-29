"use client";

import React, { useState } from "react";
import {
  Search,
  Quote,
  Copy,
  Check,
  ExternalLink,
  Loader2,
  GraduationCap,
  FileText,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  ScholarPaper,
  searchScholarlyPapers,
  formatBibtexEntry,
  generateCiteKey,
} from "@/lib/scholar";

interface ScholarPanelProps {
  bibFileName: string | null;
  onCitePaper: (paper: ScholarPaper) => void;
}

export default function ScholarPanel({ bibFileName, onCitePaper }: ScholarPanelProps) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<"openalex" | "crossref">("openalex");
  const [results, setResults] = useState<ScholarPaper[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [citedId, setCitedId] = useState<string | null>(null);

  const handleSearch = async (e?: React.FormEvent, overrideSource?: "openalex" | "crossref") => {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;
    const activeSource = overrideSource ?? source;
    setIsSearching(true);
    setError(null);
    setHasSearched(true);
    try {
      const papers = await searchScholarlyPapers(q, activeSource);
      setResults(papers);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Scholarly search failed.");
      setResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleCopyBibtex = (paper: ScholarPaper) => {
    const { bibtex } = formatBibtexEntry(paper);
    navigator.clipboard.writeText(bibtex);
    setCopiedId(paper.id);
    setTimeout(() => setCopiedId((prev) => (prev === paper.id ? null : prev)), 1500);
  };

  const handleCite = (paper: ScholarPaper) => {
    onCitePaper(paper);
    setCitedId(paper.id);
    setTimeout(() => setCitedId((prev) => (prev === paper.id ? null : prev)), 1500);
  };

  return (
    <div className="flex flex-col h-full text-xs select-none pt-1">
      {/* Search Form */}
      <form onSubmit={(e) => handleSearch(e)} className="space-y-2 mb-2.5 shrink-0">
        <div className="flex items-center gap-1.5 h-8 px-2.5 rounded-xl bg-[#141414] border border-white/5 focus-within:border-white/15 transition-colors">
          <Search className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search papers, DOIs, authors..."
            className="flex-1 min-w-0 bg-transparent text-[11.5px] text-zinc-200 placeholder:text-zinc-600 outline-none"
          />
          {isSearching && <Loader2 className="w-3.5 h-3.5 text-zinc-400 animate-spin shrink-0" />}
        </div>

        {/* Source Switcher + Target .bib Indicator */}
        <div className="flex items-center justify-between gap-1.5 px-0.5">
          <div className="flex items-center gap-1">
            {(["openalex", "crossref"] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => {
                  setSource(src);
                  if (query.trim()) handleSearch(undefined, src);
                }}
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium transition-colors cursor-pointer ${
                  source === src
                    ? "bg-white/10 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {src === "openalex" ? "OpenAlex" : "Crossref"}
              </button>
            ))}
          </div>
          <span
            className="text-[10px] text-zinc-500 truncate max-w-[110px]"
            title={bibFileName ? `Appending to ${bibFileName}` : "Will create references.bib"}
          >
            {bibFileName || "references.bib"}
          </span>
        </div>
      </form>

      {/* Error */}
      {error && (
        <div className="mb-2.5 px-2.5 py-2 rounded-xl bg-rose-950/35 border border-rose-500/20 text-[11px] text-rose-300 break-words">
          {error}
        </div>
      )}

      {/* Results List */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-2 pr-0.5">
        {!hasSearched ? (
          <div className="py-8 px-3 text-center flex flex-col items-center">
            <GraduationCap className="w-5 h-5 text-zinc-600 mb-2 opacity-60" />
            <p className="text-xs text-zinc-300 font-medium">Scholarly Search & Cite</p>
            <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
              Search academic papers, insert <code className="text-zinc-400">\cite&#123;...&#125;</code> at your cursor, and auto-append BibTeX to your <code className="text-zinc-400">.bib</code> file.
            </p>
          </div>
        ) : isSearching ? (
          <div className="py-10 text-center text-[11px] text-zinc-500 flex flex-col items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
            <span>Searching scholarly index…</span>
          </div>
        ) : results.length === 0 ? (
          <div className="py-8 px-3 text-center text-[11px] text-zinc-500">
            No matching papers found. Try different keywords or switch source.
          </div>
        ) : (
          results.map((paper) => {
            const isExpanded = Boolean(expandedIds[paper.id]);
            const isCopied = copiedId === paper.id;
            const isCited = citedId === paper.id;
            const citeKey = generateCiteKey(paper);
            const authorSummary =
              paper.authors.length > 2
                ? `${paper.authors[0]}, ${paper.authors[1]} et al.`
                : paper.authors.join(", ") || "Unknown authors";

            return (
              <div
                key={paper.id}
                className="p-2.5 rounded-xl bg-[#141414] border border-white/5 space-y-1.5"
              >
                <div className="text-[11.5px] font-medium text-zinc-100 leading-snug">
                  {paper.title}
                </div>

                <div className="text-[10.5px] text-zinc-400 leading-snug">
                  {authorSummary}
                  {paper.year ? ` · ${paper.year}` : ""}
                </div>

                {(paper.venue || paper.citationCount !== null) && (
                  <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500">
                    <span className="truncate">{paper.venue || ""}</span>
                    {paper.citationCount !== null && (
                      <span className="shrink-0 font-mono">
                        {paper.citationCount.toLocaleString()} cites
                      </span>
                    )}
                  </div>
                )}

                {paper.abstract && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds((prev) => ({ ...prev, [paper.id]: !prev[paper.id] }))
                      }
                      className="flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-300 cursor-pointer transition-colors"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-3 h-3" />
                          <span>Hide abstract</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3 h-3" />
                          <span>Abstract</span>
                        </>
                      )}
                    </button>
                    {isExpanded && (
                      <p className="mt-1 text-[10.5px] text-zinc-400 leading-relaxed select-text">
                        {paper.abstract}
                      </p>
                    )}
                  </div>
                )}

                {/* Action Row */}
                <div className="flex items-center justify-between gap-1.5 pt-1">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleCite(paper)}
                      title={`Insert \\cite{${citeKey}} and add to ${bibFileName || "references.bib"}`}
                      className="h-6 px-2.5 rounded-full bg-white text-black hover:bg-zinc-200 text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      {isCited ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Cited</span>
                        </>
                      ) : (
                        <>
                          <Quote className="w-3 h-3" />
                          <span>Cite</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyBibtex(paper)}
                      title="Copy BibTeX entry"
                      className="h-6 px-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[10.5px] text-zinc-300 flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>BibTeX</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>BibTeX</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {paper.pdfUrl && (
                      <a
                        href={paper.pdfUrl}
                        target="_blank"
                        rel="noreferrer"
                        title="Open OA PDF"
                        className="h-6 px-1.5 rounded-full hover:bg-white/10 text-[10px] text-emerald-400 flex items-center gap-0.5"
                      >
                        <FileText className="w-3 h-3" />
                        <span>PDF</span>
                      </a>
                    )}
                    {paper.url && (
                      <a
                        href={paper.url}
                        target="_blank"
                        rel="noreferrer"
                        title="Open paper / DOI"
                        className="w-6 h-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
