"use client";

import React, { useEffect, useMemo, useState } from "react";
import JSZip from "jszip";
import {
  Download,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  FileText,
  FileSpreadsheet,
  Code2,
  Eye,
  Copy,
  Check,
  File as FileIcon,
} from "lucide-react";

export interface ViewerFile {
  name: string;
  content: string;
}

const TEXT_EXTENSIONS = new Set([
  "tex", "ltx", "bib", "bbl", "cls", "sty", "bst", "cfg", "def", "dtx", "ins",
  "txt", "md", "markdown", "json", "csv", "tsv", "yaml", "yml", "toml", "ini",
  "xml", "html", "htm", "css", "scss", "js", "jsx", "ts", "tsx", "py", "lua",
  "sh", "bash", "ps1", "rs", "c", "cpp", "h", "hpp", "java", "go", "svg", "eps",
  "ps", "log", "gitignore", "env",
]);

const RASTER_IMAGE_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "avif",
]);

const FONT_EXTENSIONS = new Set(["ttf", "otf", "woff", "woff2"]);
const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "ogg", "m4a", "flac"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "mov", "m4v"]);

export function getExtension(fileName: string): string {
  const base = fileName.split("/").pop() || fileName;
  const idx = base.lastIndexOf(".");
  return idx >= 0 ? base.slice(idx + 1).toLowerCase() : "";
}

export function getMimeTypeForExt(ext: string): string {
  const map: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
    ico: "image/x-icon",
    avif: "image/avif",
    svg: "image/svg+xml",
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    doc: "application/msword",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    mp4: "video/mp4",
    webm: "video/webm",
    ttf: "font/ttf",
    otf: "font/otf",
    woff: "font/woff",
    woff2: "font/woff2",
  };
  return map[ext] || "application/octet-stream";
}

export function getMonacoLanguage(fileName: string): string {
  const ext = getExtension(fileName);
  const map: Record<string, string> = {
    tex: "latex",
    ltx: "latex",
    cls: "latex",
    sty: "latex",
    dtx: "latex",
    ins: "latex",
    bib: "bibtex",
    json: "json",
    md: "markdown",
    markdown: "markdown",
    xml: "xml",
    svg: "xml",
    html: "html",
    htm: "html",
    css: "css",
    scss: "scss",
    js: "javascript",
    jsx: "javascript",
    ts: "typescript",
    tsx: "typescript",
    py: "python",
    yaml: "yaml",
    yml: "yaml",
    lua: "lua",
    sh: "shell",
    bash: "shell",
    ps1: "powershell",
    rs: "rust",
    c: "c",
    cpp: "cpp",
    h: "c",
    hpp: "cpp",
    java: "java",
    go: "go",
  };
  return map[ext] || "plaintext";
}

export function isTextEditableFile(file: ViewerFile): boolean {
  const ext = getExtension(file.name);
  if (file.content.startsWith("data:")) {
    // SVG stored as data URI can still be decoded if needed, otherwise treat as binary unless text
    return false;
  }
  if (TEXT_EXTENSIONS.has(ext) || !ext) return true;
  // Heuristic: if content doesn't start with data: and has no control characters, allow editing in Monaco
  return !/[\x00-\x08\x0E-\x1F]/.test(file.content.slice(0, 512));
}

/**
 * Convert stored data URI (even generic application/octet-stream) to a typed data URI or Blob URL.
 */
function toTypedDataUri(content: string, ext: string): string {
  if (!content.startsWith("data:")) {
    const mime = getMimeTypeForExt(ext);
    return `data:${mime};charset=utf-8,${encodeURIComponent(content)}`;
  }
  const mime = getMimeTypeForExt(ext);
  if (content.startsWith("data:application/octet-stream;base64,") && mime !== "application/octet-stream") {
    return `data:${mime};base64,${content.slice("data:application/octet-stream;base64,".length)}`;
  }
  return content;
}

function dataUriToUint8Array(dataUri: string): Uint8Array | null {
  const idx = dataUri.indexOf(";base64,");
  if (idx === -1) return null;
  try {
    const b64 = dataUri.slice(idx + 8);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function decodeSvgText(content: string): string | null {
  if (!content.startsWith("data:")) return content;
  const idx = content.indexOf(";base64,");
  if (idx !== -1) {
    try {
      return atob(content.slice(idx + 8));
    } catch {
      return null;
    }
  }
  return null;
}

type DocxBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "table"; rows: string[][] };

async function parseDocxBlocks(bytes: Uint8Array): Promise<DocxBlock[]> {
  const zip = await JSZip.loadAsync(bytes);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("Could not find word/document.xml in this .docx file.");
  }
  const xmlText = await docXmlFile.async("text");
  const parser = new DOMParser();
  const xml = parser.parseFromString(xmlText, "application/xml");
  const body = xml.getElementsByTagName("w:body")[0];
  if (!body) return [];

  const blocks: DocxBlock[] = [];
  const children = Array.from(body.children);

  const extractParaText = (pEl: Element): string => {
    const runs = Array.from(pEl.getElementsByTagName("w:t"));
    return runs.map((t) => t.textContent || "").join("");
  };

  for (const child of children) {
    if (child.tagName === "w:p") {
      const text = extractParaText(child).trim();
      if (!text) continue;
      const styleEl = child.getElementsByTagName("w:pStyle")[0];
      const styleVal = styleEl?.getAttribute("w:val") || "";
      const headingMatch = styleVal.match(/Heading(\d)/i) || styleVal.match(/Title/i);
      if (headingMatch) {
        const level = headingMatch[1] ? Number(headingMatch[1]) : 1;
        blocks.push({ kind: "heading", level, text });
      } else {
        blocks.push({ kind: "paragraph", text });
      }
    } else if (child.tagName === "w:tbl") {
      const rowEls = Array.from(child.getElementsByTagName("w:tr"));
      const rows: string[][] = rowEls.map((tr) =>
        Array.from(tr.getElementsByTagName("w:tc")).map((tc) =>
          Array.from(tc.getElementsByTagName("w:p"))
            .map(extractParaText)
            .join(" ")
            .trim()
        )
      );
      if (rows.length > 0) {
        blocks.push({ kind: "table", rows });
      }
    }
  }

  return blocks;
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    rows.push(cells);
    if (rows.length >= 250) break;
  }
  return rows;
}

interface FileViewerProps {
  file: ViewerFile;
  onEditAsText?: () => void;
  onInsertLatex?: (latexSnippet: string) => void;
}

export default function FileViewer({
  file,
  onEditAsText,
  onInsertLatex,
}: FileViewerProps) {
  const ext = getExtension(file.name);
  const isImage = RASTER_IMAGE_EXTENSIONS.has(ext);
  const isSvg = ext === "svg";
  const isPdf = ext === "pdf";
  const isDocx = ext === "docx";
  const isCsv = ext === "csv" || ext === "tsv";
  const isMarkdown = ext === "md" || ext === "markdown";
  const isFont = FONT_EXTENSIONS.has(ext);
  const isAudio = AUDIO_EXTENSIONS.has(ext);
  const isVideo = VIDEO_EXTENSIONS.has(ext);

  const [zoom, setZoom] = useState(100);
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null);
  const [docxBlocks, setDocxBlocks] = useState<DocxBlock[] | null>(null);
  const [docxError, setDocxError] = useState<string | null>(null);
  const [docxCopied, setDocxCopied] = useState(false);

  const typedUri = useMemo(
    () => toTypedDataUri(file.content, ext),
    [file.content, ext]
  );

  const rawBytes = useMemo(() => {
    if (!file.content.startsWith("data:")) return null;
    return dataUriToUint8Array(file.content);
  }, [file.content]);

  const fileSizeLabel = useMemo(() => {
    if (rawBytes) return formatByteSize(rawBytes.byteLength);
    return formatByteSize(new Blob([file.content]).size);
  }, [rawBytes, file.content]);

  // Create a Blob URL for PDFs / Audio / Video so iframe/media elements render reliably
  const blobUrl = useMemo(() => {
    if (!isPdf && !isAudio && !isVideo) return null;
    if (!rawBytes) return null;
    const copy = new Uint8Array(rawBytes.byteLength);
    copy.set(rawBytes);
    const blob = new Blob([copy], { type: getMimeTypeForExt(ext) });
    return URL.createObjectURL(blob);
  }, [isPdf, isAudio, isVideo, rawBytes, ext]);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  // Reset image zoom & dimensions on file change
  useEffect(() => {
    setZoom(100);
    setImgDims(null);
  }, [file.name]);

  // Parse .docx content when opened
  useEffect(() => {
    if (!isDocx) {
      setDocxBlocks(null);
      setDocxError(null);
      return;
    }
    if (!rawBytes) {
      setDocxError("Unable to decode Word document binary data.");
      return;
    }
    let cancelled = false;
    setDocxBlocks(null);
    setDocxError(null);
    parseDocxBlocks(rawBytes)
      .then((blocks) => {
        if (!cancelled) setDocxBlocks(blocks);
      })
      .catch((err) => {
        if (!cancelled) setDocxError(err?.message || "Failed to parse .docx file.");
      });
    return () => {
      cancelled = true;
    };
  }, [isDocx, rawBytes]);

  // Load font face for font preview
  const fontFamilyName = useMemo(
    () => `coral-preview-font-${file.name.replace(/[^a-zA-Z0-9]/g, "_")}`,
    [file.name]
  );
  useEffect(() => {
    if (!isFont || !rawBytes) return;
    let active = true;
    const copy = new Uint8Array(rawBytes.byteLength);
    copy.set(rawBytes);
    const face = new FontFace(fontFamilyName, copy.buffer);
    face
      .load()
      .then((loaded) => {
        if (active) document.fonts.add(loaded);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isFont, rawBytes, fontFamilyName]);

  const handleDownload = () => {
    const a = document.createElement("a");
    a.href = blobUrl || typedUri;
    a.download = file.name.split("/").pop() || file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // ── 1. Raster Images & SVG Preview ──
  if (isImage || isSvg) {
    const svgSource = isSvg ? decodeSvgText(file.content) : null;
    const imgSrc =
      isSvg && svgSource
        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgSource)}`
        : typedUri;

    return (
      <div className="flex flex-col h-full w-full bg-[#0e0e0e] overflow-hidden">
        {/* Viewer Toolbar */}
        <div className="h-9 px-3 flex items-center justify-between border-b border-white/5 bg-[#121212] text-xs text-zinc-400 shrink-0">
          <div className="flex items-center gap-3">
            <span className="font-mono uppercase text-[10.5px] px-1.5 py-0.5 rounded bg-white/5 text-zinc-300">
              {ext}
            </span>
            {imgDims && (
              <span className="font-mono text-[11px]">
                {imgDims.w} × {imgDims.h} px
              </span>
            )}
            <span className="font-mono text-[11px]">{fileSizeLabel}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(25, z - 25))}
              title="Zoom out"
              className="p-1.5 rounded hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono w-10 text-center text-zinc-300">
              {zoom}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(400, z + 25))}
              title="Zoom in"
              className="p-1.5 rounded hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              title="Reset zoom"
              className="p-1.5 rounded hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            {isSvg && onEditAsText && (
              <button
                type="button"
                onClick={onEditAsText}
                className="ml-1 flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-200 text-[11px] transition-colors cursor-pointer"
              >
                <Code2 className="w-3 h-3" />
                <span>Source</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDownload}
              title="Download file"
              className="ml-1 flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-200 text-[11px] transition-colors cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Download</span>
            </button>
          </div>
        </div>

        {/* Image Canvas */}
        <div
          className="flex-1 overflow-auto flex items-center justify-center p-8"
          style={{
            backgroundImage:
              "radial-gradient(rgba(128,128,128,0.16) 1px, transparent 1px)",
            backgroundSize: "16px 16px",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgSrc}
            alt={file.name}
            onLoad={(e) => {
              const target = e.currentTarget;
              if (target.naturalWidth && target.naturalHeight) {
                setImgDims({ w: target.naturalWidth, h: target.naturalHeight });
              }
            }}
            style={{
              transform: `scale(${zoom / 100})`,
              transformOrigin: "center center",
            }}
            className="max-w-full max-h-full object-contain rounded shadow-lg transition-transform duration-150"
          />
        </div>
      </div>
    );
  }

  // ── 2. PDF Document Viewer ──
  if (isPdf) {
    return (
      <div className="flex flex-col h-full w-full bg-[#0e0e0e] overflow-hidden">
        <div className="h-9 px-3 flex items-center justify-between border-b border-white/5 bg-[#121212] text-xs text-zinc-400 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="font-mono uppercase text-[10.5px] px-1.5 py-0.5 rounded bg-white/5 text-zinc-300">
              PDF
            </span>
            <span className="font-mono text-[11px]">{fileSizeLabel}</span>
          </div>
          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-200 text-[11px] transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>Download</span>
          </button>
        </div>
        <div className="flex-1 min-h-0 p-3 bg-[#171717]">
          {blobUrl ? (
            <iframe
              src={`${blobUrl}#toolbar=1&navpanes=0`}
              className="w-full h-full rounded-lg border border-white/10 bg-white"
              title={file.name}
            />
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-zinc-400 text-xs">
              <FileText className="w-8 h-8 mb-2 opacity-50" />
              <p>Could not render PDF preview.</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── 3. Word (.docx) Document Viewer ──
  if (isDocx) {
    const plainText = (docxBlocks || [])
      .map((b) =>
        b.kind === "table"
          ? b.rows.map((r) => r.join("\t")).join("\n")
          : b.text
      )
      .join("\n\n");

    const toLatexString = () =>
      (docxBlocks || [])
        .map((b) => {
          if (b.kind === "heading") {
            const cmd =
              b.level === 1
                ? "section"
                : b.level === 2
                ? "subsection"
                : "subsubsection";
            return `\\${cmd}{${b.text}}`;
          }
          if (b.kind === "table") {
            const cols = Math.max(...b.rows.map((r) => r.length), 1);
            const colSpec = "l".repeat(cols);
            const body = b.rows.map((r) => r.join(" & ") + " \\\\").join("\n  ");
            return `\\begin{tabular}{${colSpec}}\n  \\hline\n  ${body}\n  \\hline\n\\end{tabular}`;
          }
          return b.text;
        })
        .join("\n\n");

    return (
      <div className="flex flex-col h-full w-full bg-[#0e0e0e] overflow-hidden">
        <div className="h-9 px-3 flex items-center justify-between border-b border-white/5 bg-[#121212] text-xs text-zinc-400 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="font-mono uppercase text-[10.5px] px-1.5 py-0.5 rounded bg-white/5 text-zinc-300">
              WORD (.DOCX)
            </span>
            <span className="font-mono text-[11px]">{fileSizeLabel}</span>
          </div>
          <div className="flex items-center gap-1.5">
            {docxBlocks && docxBlocks.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(plainText);
                    setDocxCopied(true);
                    setTimeout(() => setDocxCopied(false), 1800);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-200 text-[11px] transition-colors cursor-pointer"
                >
                  {docxCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{docxCopied ? "Copied" : "Copy Text"}</span>
                </button>
                {onInsertLatex && (
                  <button
                    type="button"
                    onClick={() => onInsertLatex(toLatexString())}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-200 text-[11px] transition-colors cursor-pointer"
                    title="Copy LaTeX conversion to clipboard"
                  >
                    <Code2 className="w-3 h-3" />
                    <span>Copy as LaTeX</span>
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-200 text-[11px] transition-colors cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Download</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto custom-scrollbar p-6 bg-[#171717] flex justify-center">
          {docxError ? (
            <div className="max-w-md text-center py-12 text-xs text-rose-400">
              <FileText className="w-8 h-8 mx-auto mb-2 opacity-60" />
              <p>{docxError}</p>
            </div>
          ) : !docxBlocks ? (
            <div className="py-12 text-xs text-zinc-400">Reading Word document...</div>
          ) : docxBlocks.length === 0 ? (
            <div className="py-12 text-xs text-zinc-400">This Word document has no readable text paragraphs.</div>
          ) : (
            <div className="w-full max-w-[700px] bg-white text-black rounded-md shadow-xl p-10 space-y-3 self-start select-text">
              {docxBlocks.map((block, i) => {
                if (block.kind === "heading") {
                  return (
                    <h2
                      key={i}
                      style={{
                        fontSize: block.level === 1 ? "20px" : block.level === 2 ? "16px" : "14px",
                        fontWeight: 700,
                        color: "#18181b",
                        marginTop: i === 0 ? 0 : "14px",
                      }}
                    >
                      {block.text}
                    </h2>
                  );
                }
                if (block.kind === "table") {
                  return (
                    <div key={i} className="overflow-x-auto my-3">
                      <table className="w-full border-collapse text-xs text-zinc-800">
                        <tbody>
                          {block.rows.map((row, ri) => (
                            <tr key={ri} className={ri === 0 ? "bg-zinc-100 font-semibold" : ""}>
                              {row.map((cell, ci) => (
                                <td key={ci} className="border border-zinc-300 px-2.5 py-1.5">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }
                return (
                  <p key={i} className="text-[13px] leading-relaxed text-zinc-800">
                    {block.text}
                  </p>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── 4. CSV / TSV Table Viewer ──
  if (isCsv) {
    const rows = parseCsvRows(file.content, ext === "tsv" ? "\t" : ",");
    const header = rows[0] || [];
    const body = rows.slice(1);
    return (
      <div className="flex flex-col h-full w-full bg-[#0e0e0e] overflow-hidden">
        <div className="h-9 px-3 flex items-center justify-between border-b border-white/5 bg-[#121212] text-xs text-zinc-400 shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span className="font-mono uppercase text-[10.5px]">{ext}</span>
            <span className="font-mono text-[11px]">{rows.length} rows</span>
          </div>
          <div className="flex items-center gap-1.5">
            {onEditAsText && (
              <button
                type="button"
                onClick={onEditAsText}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-200 text-[11px] transition-colors cursor-pointer"
              >
                <Code2 className="w-3 h-3" />
                <span>Edit Source</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-200 text-[11px] transition-colors cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Download</span>
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto custom-scrollbar p-4 select-text">
          <table className="w-full border-collapse text-xs font-mono">
            <thead>
              <tr className="bg-white/5 text-zinc-200">
                {header.map((col, idx) => (
                  <th key={idx} className="border border-white/10 px-3 py-1.5 text-left font-semibold">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="hover:bg-white/[0.03] text-zinc-300">
                  {r.map((cell, ci) => (
                    <td key={ci} className="border border-white/10 px-3 py-1.5">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ── 5. Markdown Preview ──
  if (isMarkdown) {
    return (
      <div className="flex flex-col h-full w-full bg-[#0e0e0e] overflow-hidden">
        <div className="h-9 px-3 flex items-center justify-between border-b border-white/5 bg-[#121212] text-xs text-zinc-400 shrink-0">
          <div className="flex items-center gap-2">
            <Eye className="w-3.5 h-3.5" />
            <span>Markdown Preview</span>
          </div>
          {onEditAsText && (
            <button
              type="button"
              onClick={onEditAsText}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-200 text-[11px] transition-colors cursor-pointer"
            >
              <Code2 className="w-3 h-3" />
              <span>Edit Source</span>
            </button>
          )}
        </div>
        <div className="flex-1 overflow-auto custom-scrollbar p-8 select-text">
          <div className="max-w-2xl mx-auto space-y-3 text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
            {file.content}
          </div>
        </div>
      </div>
    );
  }

  // ── 6. Audio / Video / Font / Other Binary Files ──
  if (isAudio || isVideo || isFont) {
    return (
      <div className="flex flex-col h-full w-full bg-[#0e0e0e] overflow-hidden">
        <div className="h-9 px-3 flex items-center justify-between border-b border-white/5 bg-[#121212] text-xs text-zinc-400 shrink-0">
          <span className="font-mono uppercase text-[10.5px]">{ext} • {fileSizeLabel}</span>
          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-200 text-[11px] transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>Download</span>
          </button>
        </div>
        <div className="flex-1 flex items-center justify-center p-8">
          {isAudio && blobUrl && <audio controls src={blobUrl} className="w-full max-w-md" />}
          {isVideo && blobUrl && (
            <video controls src={blobUrl} className="max-w-full max-h-full rounded-lg shadow-xl" />
          )}
          {isFont && (
            <div className="max-w-xl text-center space-y-4 select-text" style={{ fontFamily: fontFamilyName }}>
              <p className="text-3xl text-zinc-100">The quick brown fox jumps over the lazy dog</p>
              <p className="text-lg text-zinc-400">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Fallback for any other binary format (.doc, .xlsx, .pptx, .zip, etc.)
  return (
    <div className="flex flex-col h-full w-full bg-[#0e0e0e] items-center justify-center p-8 text-center">
      <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-4">
        <FileIcon className="w-7 h-7 text-zinc-400" />
      </div>
      <h3 className="text-sm font-semibold text-zinc-100">{file.name}</h3>
      <p className="text-xs text-zinc-400 mt-1">
        {(ext || "binary").toUpperCase()} file • {fileSizeLabel}
      </p>
      <button
        type="button"
        onClick={handleDownload}
        className="mt-5 flex items-center gap-2 px-4 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Download File</span>
      </button>
    </div>
  );
}
