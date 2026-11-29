"use client";

import React, { useState, useEffect, useRef } from "react";
import Editor, { OnMount, BeforeMount } from "@monaco-editor/react";
import JSZip from "jszip";
import { idbGet, idbSet, idbDelete } from "@/lib/storage";
import {
  ChevronDown,
  Search,
  Plus,
  Check,
  RotateCw,
  Undo2,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Download,
  MoreHorizontal,
  ArrowUp,
  FileCode,
  Folder,
  FolderOpen,
  Grid,
  AlertTriangle,
  AlertCircle,
  Terminal,
  X,
  Trash2,
  ArrowLeft,
  Copy,
  CornerDownLeft,
  SlidersHorizontal,
  MessageSquare,
  ExternalLink,
  ListTree,
  Hash,
  Sparkles,
  Files,
  History,
  Bell,
  Bug,
  FolderPlus,
  Upload,
  Eye,
  Code2,
  RefreshCw,
  Archive,
  Replace,
  GitBranch,
  Settings,
  FileText,
  GraduationCap,
} from "lucide-react";
import {
  paraphraseText,
  ParaphraseMode,
  extractContentWordsForThesaurus,
} from "@/lib/paraphraser";
import AiSettingsDialog from "./AiSettingsDialog";
import CoralLogo from "./CoralLogo";
import TreeView from "./TreeView";
import PixelLoader from "./PixelLoader";
import EditorToolbar from "./EditorToolbar";
import FileViewer, {
  getExtension,
  getMimeTypeForExt,
  getMonacoLanguage,
  isTextEditableFile,
} from "./FileViewer";
import {
  AiSettings,
  ChatMessage,
  getAiSettings,
  getActiveApiKey,
  getActiveModel,
  executeAiCompletion,
  extractLatexSnippet,
} from "@/lib/ai";
import { registerLatexIntelliSense } from "@/lib/latexIntelliSense";
import {
  extractPdfTextPages,
  findLatexSourceLine,
  PdfTextPage,
} from "@/lib/pdfTextSync";
import GitPanel from "./GitPanel";
import {
  GitHubSettingsModal,
  PublishGitHubModal,
  GitDiffModal,
} from "./GitHubModal";
import {
  GitStatusResult,
  GitCommitEntry,
  GitHubUser,
  GitHubRepo,
  getGitSettings,
  getCachedGitHubUser,
  fetchGitHubUser,
  setCachedGitHubUser,
  gitGetStatus,
  gitInit,
  gitStageFiles,
  gitUnstageFiles,
  gitDiscardFile,
  gitDiffFile,
  gitCommit,
  gitLog,
  gitCheckoutBranch,
  gitSetRemote,
  gitPush,
  gitPull,
} from "@/lib/git";
import { generateDocxFromLatex } from "@/lib/docxExport";
import ScholarPanel from "./ScholarPanel";
import { ScholarPaper, formatBibtexEntry } from "@/lib/scholar";

interface Project {
  id: string;
  title: string;
  updated: string;
  createdAt: number;
  variant: number;
}

interface CompileResult {
  success: boolean;
  pdf_base64?: string;
  thumb_base64?: string;
  pages_base64?: string[];
  logs: string;
  error_message?: string;
  error_line?: number;
}

interface ProjectEditorProps {
  project: Project;
  onBack: () => void;
}

interface ProjectFile {
  name: string;
  content: string;
}

interface FileTreeNode {
  name: string;
  fullPath: string;
  isFolder: boolean;
  children?: FileTreeNode[];
  file?: ProjectFile;
}

function buildFileTree(files: ProjectFile[], extraFolders: string[] = []): FileTreeNode[] {
  const root: FileTreeNode[] = [];

  const ensureFolder = (folderPath: string) => {
    const normalized = folderPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (!normalized) return;
    const parts = normalized.split("/").filter(Boolean);
    let currentLevel = root;
    let currentPath = "";
    for (const part of parts) {
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      let folderNode = currentLevel.find((n) => n.isFolder && n.name === part);
      if (!folderNode) {
        folderNode = {
          name: part,
          fullPath: currentPath,
          isFolder: true,
          children: [],
        };
        currentLevel.push(folderNode);
      }
      currentLevel = folderNode.children!;
    }
  };

  for (const folder of extraFolders) {
    ensureFolder(folder);
  }

  for (const file of files) {
    const normalizedName = file.name.replace(/\\/g, "/");
    const parts = normalizedName.split("/").filter(Boolean);
    let currentLevel = root;
    let currentPath = "";

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isFolder = i < parts.length - 1;

      if (isFolder) {
        let folderNode = currentLevel.find((n) => n.isFolder && n.name === part);
        if (!folderNode) {
          folderNode = {
            name: part,
            fullPath: currentPath,
            isFolder: true,
            children: [],
          };
          currentLevel.push(folderNode);
        }
        currentLevel = folderNode.children!;
      } else {
        currentLevel.push({
          name: part,
          fullPath: normalizedName,
          isFolder: false,
          file: { ...file, name: normalizedName },
        });
      }
    }
  }

  function sortNodes(nodes: FileTreeNode[], isRoot = false): FileTreeNode[] {
    return nodes
      .sort((a, b) => {
        if (isRoot) {
          if (a.fullPath === "main.tex") return -1;
          if (b.fullPath === "main.tex") return 1;
        }
        if (a.isFolder && !b.isFolder) return -1;
        if (!a.isFolder && b.isFolder) return 1;
        return a.name.localeCompare(b.name);
      })
      .map((node) => {
        if (node.isFolder && node.children) {
          return { ...node, children: sortNodes(node.children, false) };
        }
        return node;
      });
  }

  return sortNodes(root, true);
}

interface OutlineItem {
  id: string;
  level: number;
  kind: "part" | "chapter" | "section" | "subsection" | "subsubsection" | "paragraph";
  title: string;
  rawTitle: string;
  fileName: string;
  lineIndex: number;
}

function cleanLatexHeading(text: string): string {
  if (!text) return "";
  let s = text.trim();

  // Strip comments
  s = s.replace(/%.*$/gm, "");

  // Strip citations, labels, and references
  s = s.replace(/\\label\{[^}]*\}/g, "");
  s = s.replace(/\\cite[a-z]*\{[^}]*\}/gi, "");
  s = s.replace(/\\ref\{[^}]*\}/g, "");
  s = s.replace(/\\pageref\{[^}]*\}/g, "");

  // Unwrap common styling commands repeatedly to handle nesting
  const styleCommands = [
    "textbf", "textit", "textsc", "textsf", "texttt", "textup",
    "emph", "underline", "text", "mathrm", "mathbf", "mathit",
    "boldsymbol", "mathcal", "mathbb"
  ];
  for (let iter = 0; iter < 4; iter++) {
    for (const cmd of styleCommands) {
      const regex = new RegExp(`\\\\${cmd}\\s*\\{([^{}]*)\\}`, "g");
      s = s.replace(regex, "$1");
    }
  }

  // Fallback for remaining single-argument macros: \cmd{content}
  s = s.replace(/\\[a-zA-Z]+\s*\{([^{}]*)\}/g, "$1");

  // Inline math mode: $E=mc^2$ -> E=mc^2, \(x\) -> x
  s = s.replace(/\$([^$]+)\$/g, "$1");
  s = s.replace(/\\\((.*?)\\\)/g, "$1");

  // Escaped characters: \%, \&, \_, \$, \#, \{, \}
  s = s.replace(/\\([%&_#${}])/g, "$1");

  // Line breaks & formatting spacing: \\, \newline, ~, \quad, \qquad
  s = s.replace(/\\\\/g, " ");
  s = s.replace(/\\newline/g, " ");
  s = s.replace(/~/g, " ");
  s = s.replace(/\\[,;:!]/g, " ");
  s = s.replace(/\\[a-zA-Z]+/g, "");

  // Remove stray unclosed braces
  s = s.replace(/[{}]/g, "");

  // Collapse whitespace
  return s.replace(/\s+/g, " ").trim();
}

function parseFileHeadings(content: string, fileName: string): OutlineItem[] {
  const items: OutlineItem[] = [];
  const lines = content.split("\n");
  const headingRegex = /\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\s*\{/g;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    if (line.trim().startsWith("%")) continue;

    headingRegex.lastIndex = 0;
    let match;
    while ((match = headingRegex.exec(line)) !== null) {
      const kind = match[1] as OutlineItem["kind"];
      const openBraceIdx = match.index + match[0].length - 1;

      // Extract balanced braces from openBraceIdx
      let depth = 1;
      let rawArg = "";
      let foundEnd = false;
      let curLineIdx = lineIdx;
      let charIdx = openBraceIdx + 1;

      while (curLineIdx < lines.length && !foundEnd) {
        const curLine = lines[curLineIdx];
        while (charIdx < curLine.length) {
          const char = curLine[charIdx];
          const isEscaped = charIdx > 0 && curLine[charIdx - 1] === "\\";
          if (!isEscaped) {
            if (char === "{") depth++;
            else if (char === "}") {
              depth--;
              if (depth === 0) {
                foundEnd = true;
                break;
              }
            }
          }
          rawArg += char;
          charIdx++;
        }
        if (!foundEnd) {
          rawArg += " ";
          curLineIdx++;
          charIdx = 0;
        }
      }

      const clean = cleanLatexHeading(rawArg);
      if (clean) {
        let level = 2;
        if (kind === "part") level = 0;
        else if (kind === "chapter") level = 1;
        else if (kind === "section") level = 2;
        else if (kind === "subsection") level = 3;
        else if (kind === "subsubsection") level = 4;
        else if (kind === "paragraph") level = 5;

        items.push({
          id: `${fileName}_${lineIdx}_${items.length}`,
          level,
          kind,
          title: clean,
          rawTitle: rawArg.trim(),
          fileName,
          lineIndex: lineIdx,
        });
      }
    }
  }

  return items;
}

// Sidebar toggle icon
function SidebarToggleIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect width="18" height="18" x="3" y="3" rx="3" />
      <path d="M9 3v18" />
    </svg>
  );
}

// Audio waveform icon for AI input bar
function WaveformIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 2v20M8 7v10M16 7v10M4 11v2M20 11v2" />
    </svg>
  );
}

const DEFAULT_MAIN_TEX = (title: string) => `\\documentclass[11pt]{article}
\\usepackage[margin=1in]{geometry}

% Core packages
\\usepackage{amsmath,amssymb}
\\usepackage{tikz-cd}
\\usepackage{multicol}

% Paragraphs
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{1\\baselineskip}

\\title{${title || "Untitled"}}
\\author{Author Name}
\\date{\\today}

\\begin{document}
\\maketitle

\\section{Introduction}
Welcome to Coral LaTeX Studio. This workspace is powered by a VS Code-grade editor with real-time compilation, full syntax highlighting, bracket colorization, and smart error diagnostics.

\\subsection{Mathematics}
Here is a sample equation:
\\begin{equation}
  E = mc^2 \\quad \\text{and} \\quad \\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}
\\end{equation}

\\section{Conclusion}
Press \\textbf{Ctrl+S} or click \\textbf{Compiled} to build your PDF document.

\\end{document}`;

// Helper: Safely discovers the true .tex root document (never picking .bst, .cls, .bib, or commented headers)
function findRootTexDocument(
  files: ProjectFile[],
  preferredName?: string
): ProjectFile | null {
  if (!files || files.length === 0) return null;

  // STRICT: Only .tex files can ever be a LaTeX compilation root
  const texFiles = files.filter((f) => f.name.toLowerCase().endsWith(".tex"));
  if (texFiles.length === 0) return null;

  const hasDocClass = (f: ProjectFile) => {
    const lines = f.content.split("\n");
    return lines.some((line) => {
      const trimmed = line.trim();
      return !trimmed.startsWith("%") && trimmed.includes("\\documentclass");
    });
  };

  const hasBeginDoc = (f: ProjectFile) => {
    const lines = f.content.split("\n");
    return lines.some((line) => {
      const trimmed = line.trim();
      return !trimmed.startsWith("%") && trimmed.includes("\\begin{document}");
    });
  };

  // 1. If preferredName is given, is a .tex file, and has documentclass
  if (preferredName && preferredName.toLowerCase().endsWith(".tex")) {
    const preferred = texFiles.find(
      (f) => f.name.toLowerCase() === preferredName.toLowerCase()
    );
    if (preferred && hasDocClass(preferred) && hasBeginDoc(preferred)) {
      return preferred;
    }
  }

  // 2. Full document: has BOTH \documentclass and \begin{document}
  const fullRoots = texFiles.filter((f) => hasDocClass(f) && hasBeginDoc(f));
  if (fullRoots.length > 0) {
    const mainMatch = fullRoots.find(
      (f) =>
        f.name.toLowerCase() === "main.tex" ||
        f.name.toLowerCase().endsWith("/main.tex")
    );
    if (mainMatch) return mainMatch;

    const topLevel = fullRoots.find((f) => !f.name.includes("/"));
    if (topLevel) return topLevel;

    return fullRoots[0];
  }

  // 3. Document has \documentclass
  const docClassRoots = texFiles.filter((f) => hasDocClass(f));
  if (docClassRoots.length > 0) {
    const mainMatch = docClassRoots.find(
      (f) =>
        f.name.toLowerCase() === "main.tex" ||
        f.name.toLowerCase().endsWith("/main.tex")
    );
    if (mainMatch) return mainMatch;

    const topLevel = docClassRoots.find((f) => !f.name.includes("/"));
    if (topLevel) return topLevel;

    return docClassRoots[0];
  }

  // 4. Look for main.tex
  const mainTex = texFiles.find(
    (f) =>
      f.name.toLowerCase() === "main.tex" ||
      f.name.toLowerCase().endsWith("/main.tex")
  );
  if (mainTex) return mainTex;

  // 5. Any top-level .tex file
  const topLevel = texFiles.find((f) => !f.name.includes("/"));
  if (topLevel) return topLevel;

  return texFiles[0];
}

export default function ProjectEditor({ project, onBack }: ProjectEditorProps) {
  const [activeTab, setActiveTab] = useState<
    "chats" | "files" | "search" | "history" | "notifications" | "debug" | "git" | "cite"
  >("files");
  const [projectSearchQuery, setProjectSearchQuery] = useState("");
  const [compileHistory, setCompileHistory] = useState<
    { id: string; timestamp: number; success: boolean; label: string; files: ProjectFile[] }[]
  >([]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isOutlineOpen, setIsOutlineOpen] = useState(true);
  const [outlineFilter, setOutlineFilter] = useState("");
  const [isSearchingOutline, setIsSearchingOutline] = useState(false);
  const [cursorLine, setCursorLine] = useState<number>(1);
  const [chatPrompt, setChatPrompt] = useState("");
  const [isCompiling, setIsCompiling] = useState(false);
  const [compileStatus, setCompileStatus] = useState<
    "idle" | "compiling" | "success" | "error"
  >("idle");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfPages, setPdfPages] = useState<string[]>([]);
  const [compileLogs, setCompileLogs] = useState<string>("");
  const [showLogDrawer, setShowLogDrawer] = useState<boolean>(false);
  const [showToolsModal, setShowToolsModal] = useState<boolean>(false);
  const [errorLine, setErrorLine] = useState<number | null>(null);
  const [selectedEngine, setSelectedEngine] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("coral_default_engine") || localStorage.getItem("helix_default_engine");
      if (saved) return saved;
    }
    return "pdflatex";
  });
  const [editorFontSize, setEditorFontSize] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("coral_editor_font_size") || localStorage.getItem("helix_editor_font_size");
      if (saved) return Number(saved) || 13;
    }
    return 13;
  });
  const [editorWordWrap, setEditorWordWrap] = useState<"on" | "off">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("coral_editor_word_wrap") || localStorage.getItem("helix_editor_word_wrap");
      if (saved === "false") return "off";
    }
    return "on";
  });
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [isLightTheme, setIsLightTheme] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("coral_theme") === "light";
    }
    return false;
  });

  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncTheme = () => {
      setIsLightTheme(document.documentElement.getAttribute("data-theme") === "light");
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  // Overleaf-style compiler options
  const [autoCompile, setAutoCompile] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("coral_auto_compile") === "true";
    }
    return false;
  });
  const [draftMode, setDraftMode] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("coral_draft_mode") === "true";
    }
    return false;
  });
  const [stopOnFirstError, setStopOnFirstError] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("coral_stop_on_error") === "true";
    }
    return false;
  });
  const [showRecompileMenu, setShowRecompileMenu] = useState(false);
  const recompileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (recompileMenuRef.current && !recompileMenuRef.current.contains(e.target as Node)) {
        setShowRecompileMenu(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Resizable panel widths
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("coral_sidebar_width") || localStorage.getItem("helix_sidebar_width");
      if (saved) {
        const val = Number(saved);
        if (val >= 180 && val <= 480) return val;
      }
    }
    return 260;
  });

  const [pdfWidth, setPdfWidth] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("coral_pdf_width") || localStorage.getItem("helix_pdf_width");
      if (saved) {
        const val = Number(saved);
        if (val >= 260 && val <= window.innerWidth - 300) return val;
      }
      return Math.round(window.innerWidth * 0.46);
    }
    return 540;
  });

  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [isResizingPdf, setIsResizingPdf] = useState(false);

  // ── Mini search / replace bar in editor top ribbon ──
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [replaceTerm, setReplaceTerm] = useState("");
  const [showReplaceRow, setShowReplaceRow] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Outline height percentage from bottom (default 30%)
  const sidebarRef = useRef<HTMLElement>(null);
  const [outlinePercent, setOutlinePercent] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("coral_outline_percent");
      if (saved) {
        const val = Number(saved);
        if (val >= 15 && val <= 65) return val;
      }
    }
    return 30;
  });
  const [isResizingFiles, setIsResizingFiles] = useState(false);

  const startResizingFiles = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingFiles(true);
    const startY = e.clientY;
    const startPct = outlinePercent;
    const sidebarHeight = sidebarRef.current?.getBoundingClientRect().height || window.innerHeight;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = moveEvent.clientY - startY;
      // Dragging up (deltaY < 0) increases outline height from bottom
      const deltaPct = (-deltaY / sidebarHeight) * 100;
      const newPct = Math.max(15, Math.min(65, Math.round((startPct + deltaPct) * 10) / 10));
      setOutlinePercent(newPct);
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      setIsResizingFiles(false);
      const deltaY = upEvent.clientY - startY;
      const deltaPct = (-deltaY / sidebarHeight) * 100;
      const finalPct = Math.max(15, Math.min(65, Math.round((startPct + deltaPct) * 10) / 10));
      setOutlinePercent(finalPct);
      localStorage.setItem("coral_outline_percent", String(finalPct));
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  // Compiler Log Drawer height
  const [logDrawerHeight, setLogDrawerHeight] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("coral_log_drawer_height");
      if (saved) {
        const val = Number(saved);
        if (val >= 90 && val <= 500) return val;
      }
    }
    return 180;
  });
  const [isResizingLogDrawer, setIsResizingLogDrawer] = useState(false);

  const startResizingLogDrawer = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingLogDrawer(true);
    const startY = e.clientY;
    const startH = logDrawerHeight;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = startY - moveEvent.clientY;
      const newHeight = Math.max(90, Math.min(window.innerHeight - 200, startH + delta));
      setLogDrawerHeight(newHeight);
      if (editorRef.current) {
        editorRef.current.layout();
      }
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      setIsResizingLogDrawer(false);
      const delta = startY - upEvent.clientY;
      const finalHeight = Math.max(90, Math.min(window.innerHeight - 200, startH + delta));
      setLogDrawerHeight(finalHeight);
      localStorage.setItem("coral_log_drawer_height", String(finalHeight));
      if (editorRef.current) {
        setTimeout(() => editorRef.current?.layout(), 50);
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  // AI Snippet Box height and expand toggle
  const [snippetBoxHeight, setSnippetBoxHeight] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("coral_snippet_height");
      if (saved) {
        const val = Number(saved);
        if (val >= 90 && val <= 600) return val;
      }
    }
    return 200;
  });
  const [isSnippetExpanded, setIsSnippetExpanded] = useState(false);
  const [isResizingSnippet, setIsResizingSnippet] = useState(false);

  const startResizingSnippet = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingSnippet(true);
    const startY = e.clientY;
    const startH = snippetBoxHeight;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientY - startY;
      const newHeight = Math.max(90, Math.min(500, startH + delta));
      setSnippetBoxHeight(newHeight);
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      setIsResizingSnippet(false);
      const delta = upEvent.clientY - startY;
      const finalHeight = Math.max(90, Math.min(500, startH + delta));
      setSnippetBoxHeight(finalHeight);
      localStorage.setItem("coral_snippet_height", String(finalHeight));
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  // Keep widths responsive on window resize
  useEffect(() => {
    const handleResize = () => {
      const maxPdf = window.innerWidth - (sidebarOpen ? sidebarWidth : 0) - 300;
      setPdfWidth((current) => Math.max(260, Math.min(maxPdf, current)));
      if (editorRef.current) {
        editorRef.current.layout();
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [sidebarOpen, sidebarWidth]);

  // Sidebar drag handler
  const startResizingSidebar = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingSidebar(true);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const newWidth = Math.max(180, Math.min(480, moveEvent.clientX));
      setSidebarWidth(newWidth);
      if (editorRef.current) {
        editorRef.current.layout();
      }
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      setIsResizingSidebar(false);
      const finalWidth = Math.max(180, Math.min(480, upEvent.clientX));
      localStorage.setItem("coral_sidebar_width", String(finalWidth));
      if (editorRef.current) {
        setTimeout(() => editorRef.current?.layout(), 50);
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  // PDF pane drag handler
  const startResizingPdf = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingPdf(true);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const maxPdfWidth = window.innerWidth - (sidebarOpen ? sidebarWidth : 0) - 300;
      const newWidth = Math.max(260, Math.min(maxPdfWidth, window.innerWidth - moveEvent.clientX));
      setPdfWidth(newWidth);
      if (editorRef.current) {
        editorRef.current.layout();
      }
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      setIsResizingPdf(false);
      const maxPdfWidth = window.innerWidth - (sidebarOpen ? sidebarWidth : 0) - 300;
      const finalWidth = Math.max(260, Math.min(maxPdfWidth, window.innerWidth - upEvent.clientX));
      localStorage.setItem("coral_pdf_width", String(finalWidth));
      if (editorRef.current) {
        setTimeout(() => editorRef.current?.layout(), 50);
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const resetSidebarWidth = () => {
    setSidebarWidth(260);
    localStorage.setItem("coral_sidebar_width", "260");
    if (editorRef.current) {
      setTimeout(() => editorRef.current?.layout(), 50);
    }
  };

  const resetPdfWidth = () => {
    const defaultWidth = Math.round((window.innerWidth - (sidebarOpen ? sidebarWidth : 0)) * 0.46);
    setPdfWidth(defaultWidth);
    localStorage.setItem("coral_pdf_width", String(defaultWidth));
    if (editorRef.current) {
      setTimeout(() => editorRef.current?.layout(), 50);
    }
  };

  // AI Assistant states
  const [isAiSettingsOpen, setIsAiSettingsOpen] = useState(false);
  const [isAiGenerating, setIsAiGenerating] = useState(false);
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiCopied, setAiCopied] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => getAiSettings());
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [activeOverlayMessage, setActiveOverlayMessage] = useState<ChatMessage | null>(null);
  const [showClearChatsModal, setShowClearChatsModal] = useState(false);

  // File & folder management
  const storageKey = `coral_project_files_${project.id}`;
  const foldersStorageKey = `coral_project_folders_${project.id}`;
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [isFilesLoaded, setIsFilesLoaded] = useState(false);
  const [activeFileName, setActiveFileName] = useState<string>("");
  const [isCreatingFile, setIsCreatingFile] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [isSearchingFiles, setIsSearchingFiles] = useState(false);
  const [newFileNameInput, setNewFileNameInput] = useState("");
  const [newFolderNameInput, setNewFolderNameInput] = useState("");
  const [fileFilter, setFileFilter] = useState("");
  const [fileToDelete, setFileToDelete] = useState<string | null>(null);
  const [deleteIsFolder, setDeleteIsFolder] = useState(false);
  const [sourceOverrideFiles, setSourceOverrideFiles] = useState<Record<string, "preview" | "source">>({});
  const uploadInputRef = useRef<HTMLInputElement>(null);

  // Rule-based LaTeX-safe paraphraser state
  const [isParaphraserOpen, setIsParaphraserOpen] = useState(false);
  const [paraphraseInput, setParaphraseInput] = useState("");
  const [paraphraseMode, setParaphraseMode] = useState<ParaphraseMode>("academic");
  const [paraphraseVariant, setParaphraseVariant] = useState(0);
  const [paraphraseCopied, setParaphraseCopied] = useState(false);
  const [thesaurusMap, setThesaurusMap] = useState<Record<string, string[]>>({});
  const thesaurusCacheRef = useRef<Record<string, string[]>>({});
  const paraphraseRangeRef = useRef<{
    startLineNumber: number;
    startColumn: number;
    endLineNumber: number;
    endColumn: number;
  } | null>(null);
  const openParaphraserRef = useRef<() => void>(() => { });

  useEffect(() => {
    if (!isParaphraserOpen || !paraphraseInput.trim()) return;
    const words = extractContentWordsForThesaurus(paraphraseInput);
    const missing = words.filter((w) => !(w in thesaurusCacheRef.current));
    if (missing.length === 0) return;

    let cancelled = false;
    import("@tauri-apps/api/core")
      .then(({ invoke }) =>
        invoke<Record<string, string[]>>("lookup_thesaurus_words", { words: missing })
      )
      .then((found) => {
        if (cancelled || !found) return;
        for (const w of missing) {
          thesaurusCacheRef.current[w] = found[w] ?? [];
        }
        setThesaurusMap({ ...thesaurusCacheRef.current });
      })
      .catch(() => {
        // Fallback gracefully to local rules if running outside Tauri desktop runtime
      });

    return () => {
      cancelled = true;
    };
  }, [isParaphraserOpen, paraphraseInput]);

  const paraphraseResult = React.useMemo(
    () => paraphraseText(paraphraseInput, paraphraseMode, paraphraseVariant, thesaurusMap),
    [paraphraseInput, paraphraseMode, paraphraseVariant, thesaurusMap]
  );

  const openParaphraser = () => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    let initialText = "";
    paraphraseRangeRef.current = null;

    if (editor && model) {
      const sel = editor.getSelection();
      if (sel && !sel.isEmpty()) {
        initialText = model.getValueInRange(sel);
        paraphraseRangeRef.current = {
          startLineNumber: sel.startLineNumber,
          startColumn: sel.startColumn,
          endLineNumber: sel.endLineNumber,
          endColumn: sel.endColumn,
        };
      } else {
        const pos = editor.getPosition();
        if (pos) {
          const lineCount = model.getLineCount();
          let startLine = pos.lineNumber;
          let endLine = pos.lineNumber;
          while (startLine > 1 && model.getLineContent(startLine - 1).trim() !== "") {
            startLine--;
          }
          while (endLine < lineCount && model.getLineContent(endLine + 1).trim() !== "") {
            endLine++;
          }
          const range = {
            startLineNumber: startLine,
            startColumn: 1,
            endLineNumber: endLine,
            endColumn: model.getLineMaxColumn(endLine),
          };
          const paragraphText = model.getValueInRange(range);
          if (paragraphText.trim().length > 0) {
            initialText = paragraphText;
            paraphraseRangeRef.current = range;
          } else if (sel) {
            paraphraseRangeRef.current = {
              startLineNumber: sel.startLineNumber,
              startColumn: sel.startColumn,
              endLineNumber: sel.endLineNumber,
              endColumn: sel.endColumn,
            };
          }
        }
      }
    }

    setParaphraseInput(initialText);
    setParaphraseVariant(0);
    setParaphraseCopied(false);
    setIsParaphraserOpen(true);
  };
  openParaphraserRef.current = openParaphraser;

  const applyParaphrasedText = (text: string) => {
    const editor = editorRef.current;
    const range = paraphraseRangeRef.current;
    if (!editor || !range || !text.trim()) return;
    editor.focus();
    editor.executeEdits("paraphraser", [
      {
        range,
        text,
        forceMoveMarkers: true,
      },
    ]);
    updateActiveContent(editor.getValue());
    setIsParaphraserOpen(false);
  };

  // Load files and cached PDF preview from IndexedDB
  useEffect(() => {
    let isCancelled = false;
    idbGet<ProjectFile[]>(storageKey).then((savedFiles) => {
      if (isCancelled) return;
      let initialList: ProjectFile[] = [];
      if (savedFiles && savedFiles.length > 0) {
        // Sanitize out junk/keep files and ensure unique names
        const seen = new Set<string>();
        const sanitized: ProjectFile[] = [];
        for (const file of savedFiles) {
          const name = file.name?.trim();
          const ext = name.toLowerCase().split(".").pop() || "";
          const isBuildArtifact = [
            "aux",
            "log",
            "out",
            "toc",
            "lof",
            "lot",
            "fls",
            "fdb_latexmk",
            "synctex",
            "gz",
            "nav",
            "snm",
            "vrb",
            "bcf",
            "run.xml",
            "dvi",
          ].includes(ext);

          if (
            !name ||
            isBuildArtifact ||
            name === ".keep" ||
            name === ".gitkeep" ||
            name === ".DS_Store" ||
            name === "Thumbs.db" ||
            name.startsWith("._")
          ) {
            continue;
          }
          let uniqueName = name;
          let counter = 1;
          while (seen.has(uniqueName.toLowerCase())) {
            const parts = name.split(".");
            if (parts.length > 1) {
              const fileExt = parts.pop();
              uniqueName = `${parts.join(".")}_${counter}.${fileExt}`;
            } else {
              uniqueName = `${name}_${counter}`;
            }
            counter++;
          }
          seen.add(uniqueName.toLowerCase());
          sanitized.push({ ...file, name: uniqueName });
        }

        const finalFiles: ProjectFile[] = sanitized.length > 0 ? [...sanitized] : [...savedFiles];

        // Self-heal: Scan ALL .tex files for inputs, includes, and images that need full paths
        let healed = false;
        const allTexFiles = finalFiles.filter((f) => f.name.endsWith(".tex"));
        for (const texFile of allTexFiles) {
          // \input and \include
          const inputRegex = /\\(?:input|include)\{([^}]+)\}/g;
          let match;
          while ((match = inputRegex.exec(texFile.content)) !== null) {
            let refPath = match[1].trim();
            if (!refPath.endsWith(".tex")) refPath += ".tex";
            const targetBase = refPath.split("/").pop() || "";
            if (!targetBase) continue;

            const exactExists = finalFiles.some((f) => f.name.toLowerCase() === refPath.toLowerCase());
            if (!exactExists) {
              const flatIdx = finalFiles.findIndex(
                (f) => f.name.toLowerCase() === targetBase.toLowerCase()
              );
              if (flatIdx >= 0) {
                finalFiles[flatIdx] = { ...finalFiles[flatIdx], name: refPath };
                healed = true;
              }
            }
          }

          // \includegraphics
          const graphicRegex = /\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/g;
          while ((match = graphicRegex.exec(texFile.content)) !== null) {
            const refPath = match[1].trim();
            const targetBase = refPath.split("/").pop() || "";
            if (!targetBase) continue;

            const exactExists = finalFiles.some((f) => f.name.toLowerCase() === refPath.toLowerCase());
            if (!exactExists) {
              const flatIdx = finalFiles.findIndex(
                (f) => f.name.toLowerCase() === targetBase.toLowerCase()
              );
              if (flatIdx >= 0) {
                finalFiles[flatIdx] = { ...finalFiles[flatIdx], name: refPath };
                healed = true;
              }
            }
          }
        }

        initialList = finalFiles;

        // Update IndexedDB if any cleanup or self-healing occurred
        if (finalFiles.length !== savedFiles.length || healed) {
          idbSet(storageKey, finalFiles);
        }
      } else {
        // Completely new empty project
        initialList = [
          {
            name: "main.tex",
            content: DEFAULT_MAIN_TEX(project.title),
          },
        ];
      }

      setFiles(initialList);
      setIsFilesLoaded(true);

      const defaultEntry = findRootTexDocument(initialList) || initialList[0];
      if (defaultEntry) {
        setActiveFileName(defaultEntry.name);
      }

      // Recompile with the actual loaded project files!
      handleRecompile(initialList);
    });

    idbGet<string[]>(foldersStorageKey).then((savedFolders) => {
      if (!isCancelled && Array.isArray(savedFolders)) {
        setFolders(savedFolders);
      }
    });

    idbGet<string[]>(`coral_project_pages_${project.id}`).then((savedPages) => {
      if (!isCancelled && savedPages && savedPages.length > 0) {
        setPdfPages(savedPages);
      }
    });

    idbGet<string>(`coral_project_pdf_${project.id}`).then((savedPdf) => {
      if (!isCancelled && savedPdf) {
        try {
          const binaryString = atob(savedPdf);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          const blob = new Blob([bytes], { type: "application/pdf" });
          setPdfUrl(URL.createObjectURL(blob));
        } catch {
          setPdfUrl(savedPdf.startsWith("data:") ? savedPdf : `data:application/pdf;base64,${savedPdf}`);
        }
      }
    });

    idbGet<ChatMessage[]>(`coral_project_chats_${project.id}`).then((savedChats) => {
      if (!isCancelled && savedChats && Array.isArray(savedChats)) {
        setChatMessages(savedChats);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [storageKey, project.id]);

  const saveChatMessages = (newChats: ChatMessage[]) => {
    setChatMessages(newChats);
    idbSet(`coral_project_chats_${project.id}`, newChats);
  };

  // Monaco editor instance refs
  const editorRef = useRef<any>(null);
  const monacoRef = useRef<any>(null);

  // Active file content
  const activeFile = files.find((f) => f.name === activeFileName) || files[0];
  const latexCode = activeFile ? activeFile.content : "";

  // Keep live refs for Monaco IntelliSense providers (completion, hover, go-to-definition)
  const filesRef = useRef<ProjectFile[]>(files);
  filesRef.current = files;
  const activeFileNameRef = useRef<string>(activeFileName);
  activeFileNameRef.current = activeFileName;

  // Auto-save files to IndexedDB
  const updateActiveContent = (newContent: string) => {
    setFiles((prev) => {
      const next = prev.map((f) =>
        f.name === activeFileName ? { ...f, content: newContent } : f
      );
      idbSet(storageKey, next);
      return next;
    });
  };

  // Add new file inline in files panel
  const handleCreateFile = () => {
    const raw = newFileNameInput.trim().replace(/\\/g, "/").replace(/^\/+/, "");
    if (!raw) {
      setIsCreatingFile(false);
      return;
    }
    const baseName = raw.split("/").pop() || raw;
    const name = baseName.includes(".") ? raw : `${raw}.tex`;
    if (files.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      alert("A file with this name already exists.");
      return;
    }
    const newFile: ProjectFile = {
      name,
      content: name.endsWith(".bib")
        ? `@article{sample2026,\n  author = {Doe, John},\n  title = {A Sample Article},\n  journal = {Journal of Modern LaTeX},\n  year = {2026},\n  pages = {1--10}\n}`
        : `% ${name}\n\n`,
    };
    const nextFiles = [...files, newFile];
    setFiles(nextFiles);
    idbSet(storageKey, nextFiles);
    setActiveFileName(name);
    setNewFileNameInput("");
    setIsCreatingFile(false);
  };

  // Add new folder inline in files panel
  const handleCreateFolder = () => {
    const raw = newFolderNameInput.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (!raw) {
      setIsCreatingFolder(false);
      return;
    }
    if (!folders.some((f) => f.toLowerCase() === raw.toLowerCase())) {
      const nextFolders = [...folders, raw];
      setFolders(nextFolders);
      idbSet(foldersStorageKey, nextFolders);
    }
    setNewFolderNameInput("");
    setIsCreatingFolder(false);
  };

  // Upload files of any type (images, SVG, PDF, Word, TeX, etc.) into project
  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const uploaded: ProjectFile[] = [];
    for (const file of Array.from(fileList)) {
      const ext = getExtension(file.name);
      const isText = [
        "tex", "ltx", "bib", "bbl", "cls", "sty", "bst", "cfg", "def", "dtx", "ins",
        "txt", "md", "markdown", "json", "csv", "tsv", "yaml", "yml", "toml", "ini",
        "xml", "html", "htm", "css", "scss", "js", "jsx", "ts", "tsx", "py", "lua",
        "sh", "bash", "ps1", "rs", "c", "cpp", "h", "hpp", "java", "go", "svg", "eps",
        "ps", "log",
      ].includes(ext);

      let content = "";
      if (isText) {
        content = await file.text();
      } else {
        content = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || "");
            const mime = getMimeTypeForExt(ext);
            if (res.startsWith("data:application/octet-stream;base64,") && mime !== "application/octet-stream") {
              resolve(`data:${mime};base64,${res.slice("data:application/octet-stream;base64,".length)}`);
            } else {
              resolve(res);
            }
          };
          reader.readAsDataURL(file);
        });
      }
      uploaded.push({ name: file.name, content });
    }

    if (uploaded.length === 0) return;

    setFiles((prev) => {
      const map = new Map(prev.map((f) => [f.name.toLowerCase(), f]));
      for (const item of uploaded) {
        map.set(item.name.toLowerCase(), item);
      }
      const next = Array.from(map.values());
      idbSet(storageKey, next);
      return next;
    });
    setActiveFileName(uploaded[0].name);
    if (uploadInputRef.current) uploadInputRef.current.value = "";
  };

  // Request delete file or folder confirmation
  const requestDeleteFile = (targetPath: string, isFolder = false) => {
    if (!isFolder && targetPath === "main.tex") return;
    setFileToDelete(targetPath);
    setDeleteIsFolder(isFolder);
  };

  // Confirm and execute delete
  const confirmDeleteFile = () => {
    if (!fileToDelete) return;
    const target = fileToDelete;
    if (deleteIsFolder) {
      const prefix = `${target}/`;
      const nextFiles = files.filter(
        (f) => f.name !== target && !f.name.startsWith(prefix)
      );
      const nextFolders = folders.filter(
        (fl) => fl !== target && !fl.startsWith(prefix)
      );
      setFiles(nextFiles);
      setFolders(nextFolders);
      idbSet(storageKey, nextFiles);
      idbSet(foldersStorageKey, nextFolders);
      if (activeFileName === target || activeFileName.startsWith(prefix)) {
        setActiveFileName(nextFiles[0]?.name || "");
      }
    } else {
      const nextFiles = files.filter((f) => f.name !== target);
      setFiles(nextFiles);
      idbSet(storageKey, nextFiles);
      if (activeFileName === target) {
        setActiveFileName(nextFiles[0]?.name || "");
      }
    }
    setFileToDelete(null);
    setDeleteIsFolder(false);
  };

  // Dynamic multi-file outline parsing in true document order
  const outlineItems = React.useMemo(() => {
    if (!files || files.length === 0) return [];

    const rootDoc = findRootTexDocument(files, activeFileName) || files[0];
    if (!rootDoc) return [];

    const getFileContent = (file: ProjectFile) =>
      file.name === activeFileName ? latexCode : file.content;

    const allItems: OutlineItem[] = [];
    const visited = new Set<string>();

    const scanFile = (file: ProjectFile) => {
      const lower = file.name.toLowerCase();
      if (visited.has(lower)) return;
      visited.add(lower);

      const content = getFileContent(file);
      const lines = content.split("\n");

      for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        const line = lines[lineIdx];
        if (line.trim().startsWith("%")) continue;

        // Check for \include or \input to interleave included sections in correct document order
        const incMatch = line.match(/\\(?:include|input)\{([^}]+)\}/);
        if (incMatch) {
          let refPath = incMatch[1].trim();
          if (!refPath.endsWith(".tex")) refPath += ".tex";
          const targetBase = refPath.split("/").pop()?.toLowerCase() || "";
          const targetFile =
            files.find((f) => f.name.toLowerCase() === refPath.toLowerCase()) ||
            files.find((f) => f.name.toLowerCase().endsWith(targetBase));

          if (targetFile) {
            scanFile(targetFile);
          }
        }

        // Parse any headings on this line
        const lineItems = parseFileHeadings(line, file.name);
        for (const item of lineItems) {
          allItems.push({
            ...item,
            id: `${file.name}__L${lineIdx}__${allItems.length}`,
            lineIndex: lineIdx,
          });
        }
      }
    };

    scanFile(rootDoc);

    // If there are standalone .tex files not referenced from rootDoc
    for (const f of files) {
      const lower = f.name.toLowerCase();
      if (f.name.endsWith(".tex") && !visited.has(lower)) {
        visited.add(lower);
        const fContent = getFileContent(f);
        const fLines = fContent.split("\n");
        for (let lineIdx = 0; lineIdx < fLines.length; lineIdx++) {
          const line = fLines[lineIdx];
          if (line.trim().startsWith("%")) continue;
          const items = parseFileHeadings(line, f.name);
          for (const item of items) {
            allItems.push({
              ...item,
              id: `${f.name}__L${lineIdx}__${allItems.length}`,
              lineIndex: lineIdx,
            });
          }
        }
      }
    }

    return allItems;
  }, [files, activeFileName, latexCode]);

  // Filtered outline items based on search filter
  const filteredOutlineItems = React.useMemo(() => {
    if (!outlineFilter.trim()) return outlineItems;
    return outlineItems.filter((it) =>
      it.title.toLowerCase().includes(outlineFilter.toLowerCase())
    );
  }, [outlineItems, outlineFilter]);

  // Live active outline item matching current cursor line in active file
  const activeOutlineItem = React.useMemo(() => {
    if (!outlineItems || outlineItems.length === 0) return null;
    const sameFileItems = outlineItems.filter((it) => it.fileName === activeFileName);
    if (sameFileItems.length === 0) return null;
    let candidate = sameFileItems[0];
    for (const it of sameFileItems) {
      if (it.lineIndex + 1 <= cursorLine) {
        candidate = it;
      } else {
        break;
      }
    }
    return candidate;
  }, [outlineItems, activeFileName, cursorLine]);

  const mainFile = findRootTexDocument(files, activeFileName) || files[0];

  // Document metadata parsed for preview fallback
  const titleMatch = (mainFile ? mainFile.content : latexCode).match(/\\title\{([^}]+)\}/);
  const docTitle = titleMatch ? titleMatch[1] : project.title || "Untitled";

  const authorMatch = (mainFile ? mainFile.content : latexCode).match(/\\author\{([^}]+)\}/);
  const docAuthor = authorMatch ? authorMatch[1] : "Author Name";

  // Compile LaTeX via Tauri Native Backend (MiKTeX/TeX Live)
  const handleRecompile = async (
    targetOrOpts?: ProjectFile[] | { cleanBuild?: boolean; draftModeOverride?: boolean; stopOnErrorOverride?: boolean }
  ) => {
    const isArrayArg = Array.isArray(targetOrOpts);
    const currentFiles = isArrayArg ? targetOrOpts : files;
    const opts = !isArrayArg && targetOrOpts ? targetOrOpts : {};
    const useDraftMode = opts.draftModeOverride !== undefined ? opts.draftModeOverride : draftMode;
    const useStopOnError = opts.stopOnErrorOverride !== undefined ? opts.stopOnErrorOverride : stopOnFirstError;
    const useCleanBuild = Boolean(opts.cleanBuild);

    if (!currentFiles || currentFiles.length === 0) {
      return;
    }

    setIsCompiling(true);
    setCompileStatus("compiling");
    setErrorLine(null);

    try {
      const isTauri =
        typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");

        const rootDoc = findRootTexDocument(currentFiles, activeFileName);
        if (!rootDoc) {
          setIsCompiling(false);
          setCompileStatus("error");
          setCompileLogs("Error: No valid .tex root document found in project.");
          return;
        }

        const rootFileName = rootDoc.name;
        const rootCode =
          rootDoc.name === activeFileName
            ? (activeFile?.content || rootDoc.content)
            : rootDoc.content;

        // Map files for compilation
        const fileMap: Record<string, string> = {};
        currentFiles.forEach((f) => {
          fileMap[f.name] = f.content;
          const base = f.name.split("/").pop();
          if (base && !fileMap[base]) {
            fileMap[base] = f.content;
          }
        });

        // Scan ALL .tex files for referenced input/include and graphics
        const allTex = currentFiles.filter((f) => f.name.endsWith(".tex"));
        for (const tex of allTex) {
          const content =
            tex.name === activeFileName
              ? (activeFile?.content || tex.content)
              : tex.content;

          // Resolve \input and \include
          const inputMatches = [...content.matchAll(/\\(?:input|include)\{([^}]+)\}/g)];
          for (const match of inputMatches) {
            let refPath = match[1].trim();
            if (!refPath.endsWith(".tex")) refPath += ".tex";
            const targetBase = refPath.split("/").pop() || "";
            if (!fileMap[refPath] && fileMap[targetBase]) {
              fileMap[refPath] = fileMap[targetBase];
            }
            if (!fileMap[targetBase] && fileMap[refPath]) {
              fileMap[targetBase] = fileMap[refPath];
            }
          }

          // Resolve \includegraphics
          const graphicMatches = [
            ...content.matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/g),
          ];
          for (const match of graphicMatches) {
            const refPath = match[1].trim();
            const targetBase = refPath.split("/").pop() || "";
            if (!fileMap[refPath] && fileMap[targetBase]) {
              fileMap[refPath] = fileMap[targetBase];
            }
            if (!fileMap[targetBase] && fileMap[refPath]) {
              fileMap[targetBase] = fileMap[refPath];
            }
            for (const ext of [".png", ".jpg", ".jpeg", ".pdf", ".eps"]) {
              const fullWithExt = refPath.includes(".") ? refPath : `${refPath}${ext}`;
              const baseWithExt = targetBase.includes(".") ? targetBase : `${targetBase}${ext}`;
              if (fileMap[baseWithExt] && !fileMap[fullWithExt]) {
                fileMap[fullWithExt] = fileMap[baseWithExt];
              }
            }
          }
        }

        const result = await invoke<CompileResult>("compile_latex", {
          projectId: project.id,
          code: rootCode,
          files: fileMap,
          engine: selectedEngine,
          rootFile: rootFileName,
          draftMode: useDraftMode,
          stopOnError: useStopOnError,
          cleanBuild: useCleanBuild,
        });

        setCompileLogs(result.logs || "");

        if (result.pages_base64 && result.pages_base64.length > 0) {
          setPdfPages(result.pages_base64);
          idbSet(`coral_project_pages_${project.id}`, result.pages_base64);
        }

        if (result.pdf_base64) {
          try {
            const binaryString = atob(result.pdf_base64);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: "application/pdf" });
            const blobUrl = URL.createObjectURL(blob);
            setPdfUrl(blobUrl);
          } catch {
            setPdfUrl(`data:application/pdf;base64,${result.pdf_base64}`);
          }
          idbSet(`coral_project_pdf_${project.id}`, result.pdf_base64);
        }

        if (result.thumb_base64) {
          const thumbUrl = `data:image/png;base64,${result.thumb_base64}`;
          idbSet(`coral_project_thumb_${project.id}`, thumbUrl);
        }

        if (result.success) {
          setCompileStatus("success");
          setErrorLine(null);
          setCompileHistory((prev) => [
            {
              id: `snap-${Date.now()}`,
              timestamp: Date.now(),
              success: true,
              label: `Compiled (${selectedEngine})`,
              files: currentFiles.map((f) => ({ ...f })),
            },
            ...prev.slice(0, 14),
          ]);
          // Clear error markers in Monaco
          if (monacoRef.current && editorRef.current) {
            const model = editorRef.current.getModel();
            if (model) {
              monacoRef.current.editor.setModelMarkers(model, "latex", []);
            }
          }
        } else {
          setCompileStatus("error");
          let targetErrLine = result.error_line || null;
          if (!targetErrLine) {
            const match = (result.logs || "").match(/l\.(\d+)/);
            if (match) targetErrLine = parseInt(match[1], 10);
          }
          setErrorLine(targetErrLine);

          // Set error marker in Monaco Editor
          if (targetErrLine && monacoRef.current && editorRef.current) {
            const model = editorRef.current.getModel();
            if (model) {
              monacoRef.current.editor.setModelMarkers(model, "latex", [
                {
                  startLineNumber: targetErrLine,
                  startColumn: 1,
                  endLineNumber: targetErrLine,
                  endColumn: model.getLineMaxColumn(targetErrLine),
                  message:
                    result.error_message ||
                    "LaTeX compilation error. Check compiler log.",
                  severity: monacoRef.current.MarkerSeverity.Error,
                },
              ]);
            }
          }
        }
      } else {
        // Fallback simulation in browser
        await new Promise((r) => setTimeout(r, 600));
        setCompileStatus("success");
      }
    } catch (err: any) {
      console.error("Compile error", err);
      setCompileLogs(`Compilation error: ${err?.message || err}`);
      setCompileStatus("error");
    } finally {
      setIsCompiling(false);
    }
  };

  // Auto compile with debounce when enabled
  const hasMountedAutoCompile = useRef(false);
  useEffect(() => {
    if (!hasMountedAutoCompile.current) {
      hasMountedAutoCompile.current = true;
      return;
    }
    if (!autoCompile || isCompiling) return;

    const timer = setTimeout(() => {
      handleRecompile();
    }, 2000);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, autoCompile]);

  // Jump to specific file and line from Outline
  const jumpToOutlineItem = (item: OutlineItem) => {
    if (activeFileName !== item.fileName) {
      setActiveFileName(item.fileName);
    }
    setTimeout(() => {
      if (!editorRef.current) return;
      const oneBasedLine = item.lineIndex + 1;
      editorRef.current.revealLineInCenter(oneBasedLine);
      editorRef.current.setPosition({ lineNumber: oneBasedLine, column: 1 });
      editorRef.current.focus();
    }, 70);
  };

  // Jump to specific line from Outline
  const jumpToLine = (targetLine: number) => {
    const targetDocName = mainFile ? mainFile.name : activeFileName;
    if (targetDocName && activeFileName !== targetDocName) {
      setActiveFileName(targetDocName);
    }
    setTimeout(() => {
      if (!editorRef.current) return;
      const oneBasedLine = targetLine + 1;
      editorRef.current.revealLineInCenter(oneBasedLine);
      editorRef.current.setPosition({ lineNumber: oneBasedLine, column: 1 });
      editorRef.current.focus();
    }, 50);
  };

  const [downloadPopup, setDownloadPopup] = useState<{
    type: "PDF" | "ZIP" | "DOCX";
    fileName: string;
    details: string;
  } | null>(null);
  const downloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pdfTextPages, setPdfTextPages] = useState<PdfTextPage[]>([]);

  useEffect(() => {
    if (!pdfUrl) {
      setPdfTextPages([]);
      return;
    }
    let cancelled = false;
    extractPdfTextPages(pdfUrl)
      .then((pages) => {
        if (!cancelled) {
          setPdfTextPages(pages);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPdfTextPages([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pdfUrl]);

  const handlePdfDoubleClick = (
    pageIdx: number,
    clickedSpanText: string,
    spanTopPct: number
  ) => {
    const selectedText = window.getSelection()?.toString().trim() || "";
    const queryText = selectedText || clickedSpanText.trim();
    const pageItems = pdfTextPages[pageIdx]?.items || [];
    const lineContext = pageItems
      .filter((item) => Math.abs(item.topPct - spanTopPct) <= 1.2)
      .sort((a, b) => a.leftPct - b.leftPct)
      .map((item) => item.str)
      .join(" ");

    const target = findLatexSourceLine(
      files,
      activeFileName,
      latexCode,
      queryText,
      lineContext
    );
    if (!target) return;

    const focusLine = () => {
      if (!editorRef.current) return;
      editorRef.current.revealLineInCenter(target.lineNumber);
      editorRef.current.setPosition({
        lineNumber: target.lineNumber,
        column: target.column,
      });
      editorRef.current.focus();
    };

    if (target.fileName !== activeFileName) {
      setActiveFileName(target.fileName);
      setTimeout(focusLine, 70);
    } else {
      focusLine();
    }
  };

  const showDownloadSuccess = (type: "PDF" | "ZIP" | "DOCX", fileName: string, details: string) => {
    setDownloadPopup({ type, fileName, details });
    if (downloadTimerRef.current) {
      clearTimeout(downloadTimerRef.current);
    }
    downloadTimerRef.current = setTimeout(() => {
      setDownloadPopup(null);
    }, 3800);
  };

  // Download compiled PDF
  const handleDownloadPdf = () => {
    if (!pdfUrl) {
      alert("No compiled PDF available to download yet. Try compiling with Ctrl+S first.");
      return;
    }
    const fileName = `${project.title || "coral-document"}.pdf`;
    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showDownloadSuccess("PDF", fileName, "Compiled PDF downloaded successfully.");
  };

  // Export entire project as a ZIP archive
  const handleExportZip = async () => {
    if (files.length === 0) return;
    const zip = new JSZip();
    for (const file of files) {
      const content = file.name === activeFileName ? latexCode : file.content;
      if (content.startsWith("data:")) {
        const b64Idx = content.indexOf(";base64,");
        if (b64Idx !== -1) {
          zip.file(file.name, content.slice(b64Idx + 8), { base64: true });
          continue;
        }
      }
      zip.file(file.name, content);
    }
    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const safeTitle = (project.title || "coral-project").replace(/[<>:"/\\|?*]+/g, "_");
    const zipName = `${safeTitle}.zip`;
    const a = document.createElement("a");
    a.href = url;
    a.download = zipName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showDownloadSuccess(
      "ZIP",
      zipName,
      `Exported ${files.length} project ${files.length === 1 ? "file" : "files"}.`
    );
  };

  // Export document as Word (.docx)
  const handleExportDocx = async () => {
    const syncedFiles = files.map((f) =>
      f.name === activeFileName ? { ...f, content: latexCode } : f
    );
    const rootTex =
      findRootTexDocument(syncedFiles, activeFileName) ||
      syncedFiles.find((f) => f.name.toLowerCase().endsWith(".tex")) ||
      syncedFiles[0];

    if (!rootTex) {
      alert("No LaTeX document found to export.");
      return;
    }

    const blob = await generateDocxFromLatex(
      rootTex.content,
      syncedFiles,
      project.title || "coral-document"
    );
    const url = URL.createObjectURL(blob);
    const safeTitle = (project.title || "coral-document").replace(/[<>:"/\\|?*]+/g, "_");
    const docxName = `${safeTitle}.docx`;
    const a = document.createElement("a");
    a.href = url;
    a.download = docxName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showDownloadSuccess(
      "DOCX",
      docxName,
      `Exported ${rootTex.name} to Word (.docx).`
    );
  };

  // Check if editor has active text selection
  const hasEditorSelection = () => {
    if (!editorRef.current) return false;
    const sel = editorRef.current.getSelection();
    return sel && !sel.isEmpty();
  };

  // Check if snippet contains preamble-level directives
  const isPreambleApplicable = (snippet: string) => {
    if (!latexCode.includes("\\begin{document}")) return false;
    return /\\(title|author|usepackage|documentclass|geometry|newcommand|renewcommand|date|affil)\b/i.test(
      snippet
    );
  };

  // AI assistant prompt execution
  const handleAiPromptSubmit = async (e?: React.FormEvent, customPrompt?: string) => {
    if (e) e.preventDefault();
    const promptText = (customPrompt ?? chatPrompt).trim();
    if (!promptText) return;

    // Check if API key is configured
    const apiKey = getActiveApiKey(aiSettings);
    if (!apiKey) {
      setIsAiSettingsOpen(true);
      return;
    }

    setIsAiGenerating(true);
    setAiError(null);
    setAiResponse(null);

    // Get selected text and context from editor
    let selectedText = "";
    if (editorRef.current) {
      const selection = editorRef.current.getSelection();
      if (selection && !selection.isEmpty()) {
        const model = editorRef.current.getModel();
        if (model) {
          selectedText = model.getValueInRange(selection);
        }
      }
    }

    // Append user message immediately to chat history
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: "user",
      content: promptText,
      timestamp: Date.now(),
      fileName: activeFileName,
    };
    const nextChats = [...chatMessages, userMsg];
    saveChatMessages(nextChats);
    setActiveOverlayMessage(userMsg);
    setChatPrompt("");

    try {
      const result = await executeAiCompletion({
        userPrompt: promptText,
        activeFileName,
        selectedText,
        contextCode: latexCode,
        compilerLog: compileLogs, // Passes compiler errors/logs
        chatHistory: nextChats,
        settings: aiSettings,
      });

      const snippet = extractLatexSnippet(result);
      const assistantMsg: ChatMessage = {
        id: `asst-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "assistant",
        content: result,
        snippet: snippet !== result ? snippet : undefined,
        timestamp: Date.now(),
        fileName: activeFileName,
      };

      const finalChats = [...nextChats, assistantMsg];
      saveChatMessages(finalChats);
      setAiResponse(result);
      setActiveOverlayMessage(assistantMsg);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setAiError(msg);
    } finally {
      setIsAiGenerating(false);
    }
  };

  const insertAiSnippetIntoEditor = (
    rawText: string,
    mode: "cursor" | "selection" | "preamble" | "body_end" = "cursor"
  ) => {
    const snippet = extractLatexSnippet(rawText);
    const currentCode = editorRef.current ? editorRef.current.getValue() : latexCode;

    if (mode === "preamble") {
      const beginDocIdx = currentCode.indexOf("\\begin{document}");
      if (beginDocIdx !== -1) {
        const before = currentCode.slice(0, beginDocIdx);
        const after = currentCode.slice(beginDocIdx);
        const updated = `${before.trimEnd()}\n\n% Added by Coral AI\n${snippet}\n\n${after}`;
        updateActiveContent(updated);
        if (editorRef.current) {
          editorRef.current.setValue(updated);
        }
        setAiResponse(null);
        return;
      }
    } else if (mode === "body_end") {
      const endDocIdx = currentCode.lastIndexOf("\\end{document}");
      if (endDocIdx !== -1) {
        const before = currentCode.slice(0, endDocIdx);
        const after = currentCode.slice(endDocIdx);
        const updated = `${before.trimEnd()}\n\n${snippet}\n\n${after}`;
        updateActiveContent(updated);
        if (editorRef.current) {
          editorRef.current.setValue(updated);
        }
        setAiResponse(null);
        return;
      }
    }

    if (!editorRef.current) {
      updateActiveContent(latexCode + "\n" + snippet);
      setAiResponse(null);
      return;
    }

    const selection = editorRef.current.getSelection();
    if (mode === "selection" && selection && !selection.isEmpty()) {
      editorRef.current.executeEdits("coral-ai", [
        {
          range: selection,
          text: snippet,
          forceMoveMarkers: true,
        },
      ]);
    } else {
      const position = editorRef.current.getPosition();
      editorRef.current.executeEdits("coral-ai", [
        {
          range: {
            startLineNumber: position?.lineNumber || 1,
            startColumn: position?.column || 1,
            endLineNumber: position?.lineNumber || 1,
            endColumn: position?.column || 1,
          },
          text: `\n${snippet}\n`,
          forceMoveMarkers: true,
        },
      ]);
    }
    const updated = editorRef.current.getValue();
    updateActiveContent(updated);
    setAiResponse(null);
  };

  // Quick formatting toolbar actions (Overleaf style)
  const handleToolbarWrap = (before: string, after: string, defaultText = "") => {
    if (!editorRef.current) return;
    const selection = editorRef.current.getSelection();
    const model = editorRef.current.getModel();
    if (!model) return;

    if (selection && !selection.isEmpty()) {
      const selectedText = model.getValueInRange(selection);
      const replacement = `${before}${selectedText}${after}`;
      editorRef.current.executeEdits("toolbar", [
        {
          range: selection,
          text: replacement,
          forceMoveMarkers: true,
        },
      ]);
      editorRef.current.focus();
    } else {
      const pos = editorRef.current.getPosition() || { lineNumber: 1, column: 1 };
      const textToInsert = `${before}${defaultText}${after}`;
      editorRef.current.executeEdits("toolbar", [
        {
          range: {
            startLineNumber: pos.lineNumber,
            startColumn: pos.column,
            endLineNumber: pos.lineNumber,
            endColumn: pos.column,
          },
          text: textToInsert,
          forceMoveMarkers: true,
        },
      ]);
      const newCol = pos.column + before.length + defaultText.length;
      editorRef.current.setPosition({ lineNumber: pos.lineNumber, column: newCol });
      editorRef.current.focus();
    }
    const updated = editorRef.current.getValue();
    updateActiveContent(updated);
  };

  const handleToolbarInsert = (text: string, cursorOffsetInside = 0) => {
    if (!editorRef.current) return;
    const pos = editorRef.current.getPosition() || { lineNumber: 1, column: 1 };
    const selection = editorRef.current.getSelection();
    const targetRange =
      selection && !selection.isEmpty()
        ? selection
        : {
          startLineNumber: pos.lineNumber,
          startColumn: pos.column,
          endLineNumber: pos.lineNumber,
          endColumn: pos.column,
        };

    editorRef.current.executeEdits("toolbar", [
      {
        range: targetRange,
        text: text,
        forceMoveMarkers: true,
      },
    ]);

    if (cursorOffsetInside > 0) {
      editorRef.current.setPosition({
        lineNumber: targetRange.startLineNumber,
        column: targetRange.startColumn + cursorOffsetInside,
      });
    }
    editorRef.current.focus();
    const updated = editorRef.current.getValue();
    updateActiveContent(updated);
  };

  const handleToolbarToggleComment = () => {
    if (!editorRef.current) return;
    const selection = editorRef.current.getSelection();
    const model = editorRef.current.getModel();
    if (!model) return;

    const startLine = selection
      ? selection.startLineNumber
      : editorRef.current.getPosition()?.lineNumber || 1;
    const endLine = selection ? selection.endLineNumber : startLine;
    let allCommented = true;

    for (let line = startLine; line <= endLine; line++) {
      const lineContent = model.getLineContent(line);
      if (lineContent.trim() && !lineContent.trim().startsWith("%")) {
        allCommented = false;
        break;
      }
    }

    const edits = [];
    for (let line = startLine; line <= endLine; line++) {
      const lineContent = model.getLineContent(line);
      if (allCommented) {
        const match = lineContent.match(/^(\s*)%\s?/);
        if (match) {
          edits.push({
            range: {
              startLineNumber: line,
              startColumn: match[1].length + 1,
              endLineNumber: line,
              endColumn: match[0].length + 1,
            },
            text: "",
          });
        }
      } else {
        edits.push({
          range: {
            startLineNumber: line,
            startColumn: 1,
            endLineNumber: line,
            endColumn: 1,
          },
          text: "% ",
        });
      }
    }

    if (edits.length > 0) {
      editorRef.current.executeEdits("toolbar", edits);
    }
    editorRef.current.focus();
    updateActiveContent(editorRef.current.getValue());
  };

  // Configure Monaco Theme & Syntax Provider before mounting
  const handleEditorWillMount: BeforeMount = (monaco) => {
    monacoRef.current = monaco;

    // Register LaTeX language if needed
    monaco.languages.register({ id: "latex" });
    monaco.languages.setLanguageConfiguration("latex", {
      comments: {
        lineComment: "%",
      },
    });

    // Custom monarch tokens provider matching the reference styling
    monaco.languages.setMonarchTokensProvider("latex", {
      tokenizer: {
        root: [
          [/\\[%$&_{}#\\]/, "tag.latex"],
          [/%.*$/, "comment.latex"],
          [
            /\\(documentclass|usepackage|begin|end|section|subsection|subsubsection|title|author|date|maketitle|setlength|textbf|textit|emph|cite|ref|label|input|include|centering|caption)\b/,
            "keyword.latex",
          ],
          [/\\[a-zA-Z@]+/, "tag.latex"],
          [/\$\$[^\$]+\$\$/, "string.math.latex"],
          [/\$[^\$]+\$/, "string.math.latex"],
          [/\[[^\]]*\]/, "delimiter.bracket.latex"],
          [/\{[^}]*\}/, "string.latex"],
          [/[{}()\[\]]/, "@brackets"],
        ],
      },
    });

    // Register LaTeX IntelliSense (autocomplete, citation/label hover, Ctrl+Click go-to-source)
    registerLatexIntelliSense(monaco, {
      getFiles: () => filesRef.current,
      navigateTo: (targetFileName: string, lineNumber: number) => {
        if (activeFileNameRef.current !== targetFileName) {
          setActiveFileName(targetFileName);
        }
        setTimeout(() => {
          if (!editorRef.current) return;
          editorRef.current.revealLineInCenter(lineNumber);
          editorRef.current.setPosition({ lineNumber, column: 1 });
          editorRef.current.focus();
        }, 70);
      },
    });

    // Custom theme "coral-dark" (VS Code dark palette tuned to #0e0e0e)
    monaco.editor.defineTheme("coral-dark", {
      base: "vs-dark",
      inherit: true,
      rules: [
        { token: "keyword.latex", foreground: "4ade80", fontStyle: "bold" },
        { token: "tag.latex", foreground: "4ade80" },
        { token: "string.latex", foreground: "fde047" },
        { token: "delimiter.bracket.latex", foreground: "fbbf24" },
        { token: "comment.latex", foreground: "71717a", fontStyle: "italic" },
        { token: "string.math.latex", foreground: "38bdf8" },
      ],
      colors: {
        "editor.background": "#0e0e0e",
        "editor.foreground": "#d4d4d8",
        "editorLineNumber.foreground": "#52525b",
        "editorLineNumber.activeForeground": "#e4e4e7",
        "editorCursor.foreground": "#ffffff",
        "editor.lineHighlightBackground": "#ffffff06",
        "editor.selectionBackground": "#2563eb33",
        "editorIndentGuide.background1": "#27272a",
        "editorIndentGuide.activeBackground1": "#3f3f46",
        "editorGutter.background": "#0e0e0e",
      },
    });

    // Soft Sage-Alabaster Light theme "coral-light"
    monaco.editor.defineTheme("coral-light", {
      base: "vs",
      inherit: true,
      rules: [
        { token: "keyword.latex", foreground: "15803d", fontStyle: "bold" },
        { token: "tag.latex", foreground: "166534" },
        { token: "string.latex", foreground: "92400e" },
        { token: "delimiter.bracket.latex", foreground: "b45309" },
        { token: "comment.latex", foreground: "7d8277", fontStyle: "italic" },
        { token: "string.math.latex", foreground: "0369a1" },
      ],
      colors: {
        "editor.background": "#fafbf8",
        "editor.foreground": "#1c1e1b",
        "editorLineNumber.foreground": "#71756c",
        "editorLineNumber.activeForeground": "#1c1e1b",
        "editorCursor.foreground": "#1c1e1b",
        "editor.lineHighlightBackground": "#1c1e1b08",
        "editor.selectionBackground": "#0284c720",
        "editorIndentGuide.background1": "#e2e4de",
        "editorIndentGuide.activeBackground1": "#b2b6ad",
        "editorGutter.background": "#fafbf8",
      },
    });
  };

  // Configure Monaco Editor once mounted
  const handleEditorDidMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    // Attach Ctrl+S shortcut to compile
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      handleRecompile();
    });

    // Track active cursor position to highlight current outline heading
    editor.onDidChangeCursorPosition((e) => {
      setCursorLine(e.position.lineNumber);
    });

    // Right-click context menu action for the offline rule-based paraphraser
    editor.addAction({
      id: "coral.paraphraseSelection",
      label: "Paraphrase Text (Rule-Based)",
      contextMenuGroupId: "9_cutcopypaste",
      contextMenuOrder: 5,
      run: () => {
        openParaphraserRef.current?.();
      },
    });

    // Focus editor
    editor.focus();
  };

  const filteredFiles = files.filter((f) =>
    f.name.toLowerCase().includes(fileFilter.toLowerCase())
  );

  const filteredFolders = folders.filter((fl) =>
    fl.toLowerCase().includes(fileFilter.toLowerCase())
  );

  const treeNodes = React.useMemo(() => {
    return buildFileTree(filteredFiles, filteredFolders);
  }, [filteredFiles, filteredFolders]);

  const projectSearchResults = React.useMemo(() => {
    const q = projectSearchQuery.trim().toLowerCase();
    if (!q) return [];
    const matches: { fileName: string; lineNumber: number; lineText: string }[] = [];
    for (const f of files) {
      if (f.content.startsWith("data:")) continue;
      const content = f.name === activeFileName ? latexCode : f.content;
      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(q)) {
          matches.push({
            fileName: f.name,
            lineNumber: i + 1,
            lineText: lines[i].trim(),
          });
          if (matches.length >= 100) return matches;
        }
      }
    }
    return matches;
  }, [files, activeFileName, latexCode, projectSearchQuery]);

  const parsedDiagnostics = React.useMemo(() => {
    if (!compileLogs) return [];
    const items: { level: "error" | "warning"; message: string; line?: number }[] = [];
    for (const rawLine of compileLogs.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      const lineMatch = line.match(/(?:\.tex:(\d+):|line (\d+)|l\.(\d+))/);
      const lineNum = lineMatch ? Number(lineMatch[1] || lineMatch[2] || lineMatch[3]) : undefined;
      if (line.startsWith("!") || line.includes(": error:")) {
        items.push({ level: "error", message: line.replace(/^!\s*/, ""), line: lineNum });
      } else if (
        line.includes("Warning:") ||
        line.startsWith("Overfull ") ||
        line.startsWith("Underfull ")
      ) {
        items.push({ level: "warning", message: line, line: lineNum });
      }
      if (items.length >= 60) break;
    }
    return items;
  }, [compileLogs]);

  const handleActivityClick = (
    tab: "chats" | "files" | "search" | "history" | "notifications" | "debug" | "git" | "cite"
  ) => {
    if (sidebarOpen && activeTab === tab) {
      setSidebarOpen(false);
    } else {
      setActiveTab(tab);
      setSidebarOpen(true);
    }
  };

  /* ── Git & GitHub Integration State ── */
  const [gitStatus, setGitStatus] = useState<GitStatusResult | null>(null);
  const [gitCommits, setGitCommits] = useState<GitCommitEntry[]>([]);
  const [ghUser, setGhUser] = useState<GitHubUser | null>(() => getCachedGitHubUser());
  const [isGitBusy, setIsGitBusy] = useState(false);
  const [gitError, setGitError] = useState<string | null>(null);
  const [gitNotice, setGitNotice] = useState<string | null>(null);
  const [showGitSettingsModal, setShowGitSettingsModal] = useState(false);
  const [showPublishGitHubModal, setShowPublishGitHubModal] = useState(false);
  const [diffModalState, setDiffModalState] = useState<{
    isOpen: boolean;
    filePath: string;
    diffText: string;
  }>({ isOpen: false, filePath: "", diffText: "" });

  const applySyncedFilesFromGit = (syncedFiles: ProjectFile[] | null) => {
    if (!syncedFiles) return;
    setFiles(syncedFiles);
    idbSet(storageKey, syncedFiles);
    const currentStillExists = syncedFiles.find((f) => f.name === activeFileName);
    const nextActive = currentStillExists || findRootTexDocument(syncedFiles, activeFileName) || syncedFiles[0];
    if (nextActive) {
      setActiveFileName(nextActive.name);
    }
    handleRecompile(syncedFiles);
  };

  const refreshGitState = async (silent = false) => {
    if (!silent) {
      setIsGitBusy(true);
      setGitError(null);
    }
    try {
      const status = await gitGetStatus(project.id, files);
      setGitStatus(status);
      if (status.initialized) {
        const log = await gitLog(project.id, 25);
        setGitCommits(log);
      } else {
        setGitCommits([]);
      }
    } catch (err: unknown) {
      if (!silent) {
        setGitError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (!silent) setIsGitBusy(false);
    }
  };

  useEffect(() => {
    const settings = getGitSettings();
    if (settings.githubToken && !ghUser) {
      fetchGitHubUser(settings.githubToken)
        .then((u) => {
          setGhUser(u);
          setCachedGitHubUser(u);
        })
        .catch(() => {});
    }
  }, [ghUser]);

  useEffect(() => {
    if (!sidebarOpen || activeTab !== "git") return;
    const timer = setTimeout(() => {
      refreshGitState(true);
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidebarOpen, activeTab, files]);

  const handleGitInit = async () => {
    setIsGitBusy(true);
    setGitError(null);
    setGitNotice(null);
    try {
      const status = await gitInit(project.id, files);
      setGitStatus(status);
      setGitNotice("Git repository initialized.");
    } catch (err: unknown) {
      setGitError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGitBusy(false);
    }
  };

  const handleGitStage = async (paths: string[], all = false) => {
    setIsGitBusy(true);
    setGitError(null);
    try {
      const status = await gitStageFiles(project.id, paths, all);
      setGitStatus(status);
    } catch (err: unknown) {
      setGitError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGitBusy(false);
    }
  };

  const handleGitUnstage = async (paths: string[], all = false) => {
    setIsGitBusy(true);
    setGitError(null);
    try {
      const status = await gitUnstageFiles(project.id, paths, all);
      setGitStatus(status);
    } catch (err: unknown) {
      setGitError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGitBusy(false);
    }
  };

  const handleGitDiscard = async (path: string, isUntracked: boolean) => {
    setIsGitBusy(true);
    setGitError(null);
    setGitNotice(null);
    try {
      const res = await gitDiscardFile(project.id, path, isUntracked);
      applySyncedFilesFromGit(res.files);
      setGitNotice(res.message);
      await refreshGitState(true);
    } catch (err: unknown) {
      setGitError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGitBusy(false);
    }
  };

  const handleGitViewDiff = async (path: string, staged: boolean) => {
    setGitError(null);
    try {
      const diffText = await gitDiffFile(project.id, path, staged);
      setDiffModalState({ isOpen: true, filePath: path, diffText });
    } catch (err: unknown) {
      setGitError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleGitCommit = async (message: string, pushAfter = false) => {
    setIsGitBusy(true);
    setGitError(null);
    setGitNotice(null);
    try {
      const settings = getGitSettings();
      const status = await gitCommit(
        project.id,
        message,
        settings.authorName || ghUser?.name || ghUser?.login,
        settings.authorEmail || ghUser?.email || (ghUser ? `${ghUser.login}@users.noreply.github.com` : undefined)
      );
      setGitStatus(status);
      const log = await gitLog(project.id, 25);
      setGitCommits(log);
      if (pushAfter && status.remote_url) {
        const pushRes = await gitPush(project.id, status.branch, settings.githubToken);
        setGitNotice(pushRes.message);
        await refreshGitState(true);
      } else {
        setGitNotice("Committed changes.");
      }
    } catch (err: unknown) {
      setGitError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGitBusy(false);
    }
  };

  const handleGitCheckoutBranch = async (branch: string, create = false) => {
    setIsGitBusy(true);
    setGitError(null);
    setGitNotice(null);
    try {
      const res = await gitCheckoutBranch(project.id, branch, create);
      applySyncedFilesFromGit(res.files);
      setGitNotice(res.message);
      await refreshGitState(true);
    } catch (err: unknown) {
      setGitError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGitBusy(false);
    }
  };

  const handleGitPush = async () => {
    if (!gitStatus) return;
    setIsGitBusy(true);
    setGitError(null);
    setGitNotice(null);
    try {
      const settings = getGitSettings();
      const res = await gitPush(project.id, gitStatus.branch, settings.githubToken);
      setGitNotice(res.message);
      await refreshGitState(true);
    } catch (err: unknown) {
      setGitError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGitBusy(false);
    }
  };

  const handleGitPull = async () => {
    if (!gitStatus) return;
    setIsGitBusy(true);
    setGitError(null);
    setGitNotice(null);
    try {
      const settings = getGitSettings();
      const res = await gitPull(project.id, gitStatus.branch, settings.githubToken);
      applySyncedFilesFromGit(res.files);
      setGitNotice(res.message);
      await refreshGitState(true);
    } catch (err: unknown) {
      setGitError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGitBusy(false);
    }
  };

  const handlePublishNewGitHubRepo = async (repo: GitHubRepo) => {
    setIsGitBusy(true);
    setGitError(null);
    setGitNotice(null);
    try {
      let currentStatus = await gitSetRemote(project.id, repo.clone_url);
      const log = await gitLog(project.id, 1);
      if (log.length === 0) {
        const settings = getGitSettings();
        await gitStageFiles(project.id, [], true);
        currentStatus = await gitCommit(
          project.id,
          "Initial commit from Coral TeX",
          settings.authorName || ghUser?.name || ghUser?.login,
          settings.authorEmail || ghUser?.email || (ghUser ? `${ghUser.login}@users.noreply.github.com` : undefined)
        );
      }
      const settings = getGitSettings();
      const pushRes = await gitPush(project.id, currentStatus.branch, settings.githubToken);
      setGitNotice(`Published to ${repo.full_name} (${pushRes.message})`);
      await refreshGitState(true);
    } finally {
      setIsGitBusy(false);
    }
  };

  const handleLinkRemoteUrl = async (url: string) => {
    setIsGitBusy(true);
    setGitError(null);
    try {
      const status = await gitSetRemote(project.id, url);
      setGitStatus(status);
      setGitNotice("Remote origin updated.");
    } finally {
      setIsGitBusy(false);
    }
  };

  const targetBibFile =
    files.find((f) => f.name.toLowerCase() === "references.bib") ||
    files.find((f) => f.name.toLowerCase().endsWith(".bib")) ||
    null;

  const handleCitePaper = (paper: ScholarPaper) => {
    const { key, bibtex } = formatBibtexEntry(paper);
    const bibName = targetBibFile ? targetBibFile.name : "references.bib";
    const bibBaseName = bibName.replace(/\.bib$/i, "");

    // 1. Append BibTeX entry to .bib file (or create references.bib) if not already present
    const existingBib = files.find((f) => f.name === bibName);
    let nextFiles = [...files];
    if (existingBib) {
      const alreadyHasKey = new RegExp(`@\\w+\\{\\s*${key}\\s*,`).test(existingBib.content);
      const alreadyHasDoi = paper.doi ? existingBib.content.includes(paper.doi) : false;
      if (!alreadyHasKey && !alreadyHasDoi) {
        const sep = existingBib.content.trim().length > 0 ? "\n\n" : "";
        const updatedBibContent = `${existingBib.content.trimEnd()}${sep}${bibtex}\n`;
        nextFiles = nextFiles.map((f) =>
          f.name === bibName ? { ...f, content: updatedBibContent } : f
        );
      }
    } else {
      nextFiles = [...nextFiles, { name: bibName, content: `${bibtex}\n` }];
    }

    // 2. Insert \cite{key} at current Monaco cursor (or copy to clipboard if in preview)
    const citeSnippet = `\\cite{${key}}`;
    let insertedInEditor = false;
    if (editorRef.current && !showFileViewer) {
      const selection = editorRef.current.getSelection();
      if (selection) {
        editorRef.current.executeEdits("scholarly-cite", [
          { range: selection, text: citeSnippet, forceMoveMarkers: true },
        ]);
        insertedInEditor = true;
      }
    }
    if (!insertedInEditor) {
      navigator.clipboard.writeText(citeSnippet);
    }

    // 3. Ensure the root .tex file includes \bibliography{...} (or \addbibresource + \printbibliography)
    //    so LaTeX resolves \cite{key} instead of rendering [?].
    const rootTex = findRootTexDocument(nextFiles, activeFileName);
    if (rootTex) {
      const currentRootContent =
        rootTex.name === activeFileName && editorRef.current
          ? editorRef.current.getValue()
          : rootTex.content;

      let updatedRoot = currentRootContent;
      const usesBiblatex = /\\usepackage(?:\[[^\]]*\])?\{[^}]*\bbiblatex\b[^}]*\}/.test(updatedRoot);
      const hasBibliography =
        /\\bibliography\{/.test(updatedRoot) ||
        /\\begin\{thebibliography\}/.test(updatedRoot) ||
        /\\printbibliography/.test(updatedRoot);

      if (usesBiblatex) {
        if (!/\\addbibresource\{/.test(updatedRoot) && /\\begin\{document\}/.test(updatedRoot)) {
          updatedRoot = updatedRoot.replace(
            /\\begin\{document\}/,
            `\\addbibresource{${bibName}}\n\n\\begin{document}`
          );
        }
        if (!/\\printbibliography/.test(updatedRoot) && /\\end\{document\}/.test(updatedRoot)) {
          updatedRoot = updatedRoot.replace(
            /\\end\{document\}/,
            `\n\\printbibliography\n\n\\end{document}`
          );
        }
      } else if (!hasBibliography) {
        const bibBlock = `\\bibliographystyle{plain}\n\\bibliography{${bibBaseName}}`;
        if (/\\end\{document\}/.test(updatedRoot)) {
          updatedRoot = updatedRoot.replace(
            /\\end\{document\}/,
            `\n${bibBlock}\n\n\\end{document}`
          );
        } else {
          updatedRoot = `${updatedRoot.trimEnd()}\n\n${bibBlock}\n`;
        }
      }

      if (updatedRoot !== currentRootContent) {
        nextFiles = nextFiles.map((f) =>
          f.name === rootTex.name ? { ...f, content: updatedRoot } : f
        );
        if (rootTex.name === activeFileName && editorRef.current) {
          const model = editorRef.current.getModel();
          if (model) {
            const pos = editorRef.current.getPosition();
            editorRef.current.executeEdits("scholarly-bib-wire", [
              { range: model.getFullModelRange(), text: updatedRoot, forceMoveMarkers: false },
            ]);
            if (pos) editorRef.current.setPosition(pos);
          }
        }
      } else if (rootTex.name === activeFileName && editorRef.current) {
        nextFiles = nextFiles.map((f) =>
          f.name === rootTex.name ? { ...f, content: currentRootContent } : f
        );
      }
    }

    setFiles(nextFiles);
    idbSet(storageKey, nextFiles);
    if (insertedInEditor && editorRef.current) {
      editorRef.current.focus();
    }
  };

  const gitChangeCount = gitStatus
    ? gitStatus.staged.length + gitStatus.unstaged.length + gitStatus.untracked.length
    : 0;

  const activeExt = getExtension(activeFileName);
  const activeCanEditAsText = activeFile ? isTextEditableFile(activeFile) : true;
  const activeSupportsBoth = ["svg", "csv", "tsv", "md", "markdown"].includes(activeExt);
  const activeDefaultView: "preview" | "source" =
    !activeCanEditAsText || ["svg", "csv", "tsv"].includes(activeExt) ? "preview" : "source";
  const activeViewMode = activeFile
    ? sourceOverrideFiles[activeFile.name] ?? activeDefaultView
    : "source";
  const showFileViewer = Boolean(activeFile && activeViewMode === "preview");

  // ── Word count (strips LaTeX commands and counts words in content) ──
  const wordCount = (() => {
    const text = latexCode
      .replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?(\{[^{}]*\})?/g, " ") // strip commands
      .replace(/%.*$/gm, "")                                        // strip comments
      .replace(/[{}$\\]/g, " ");                                    // strip braces/math
    return text.split(/\s+/).filter((w) => w.length > 0).length;
  })();

  // ── Truncate active file name to 22 chars with middle ellipsis ──
  const truncatedFileName = (() => {
    const name = activeFileName;
    if (name.length <= 22) return name;
    return name.slice(0, 11) + "…" + name.slice(name.length - 8);
  })();

  // ── Search/replace helpers using Monaco find widget ──
  const executeFind = () => {
    if (!editorRef.current || !searchTerm) return;
    const model = editorRef.current.getModel();
    if (!model) return;
    const matches = model.findMatches(searchTerm, true, false, false, null, true);
    if (matches.length > 0) {
      editorRef.current.setSelection(matches[0].range);
      editorRef.current.revealLineInCenter(matches[0].range.startLineNumber);
    }
  };

  const executeReplace = () => {
    if (!editorRef.current || !searchTerm) return;
    const model = editorRef.current.getModel();
    if (!model) return;
    const selection = editorRef.current.getSelection();
    if (selection) {
      const selectedText = model.getValueInRange(selection);
      if (selectedText === searchTerm) {
        editorRef.current.executeEdits("replace", [{
          range: selection,
          text: replaceTerm,
        }]);
      }
    }
    executeFind();
  };

  const executeReplaceAll = () => {
    if (!editorRef.current || !searchTerm) return;
    const model = editorRef.current.getModel();
    if (!model) return;
    const matches = model.findMatches(searchTerm, true, false, false, null, true);
    if (matches.length === 0) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const edits = matches.map((m: any) => ({ range: m.range, text: replaceTerm }));
    editorRef.current.executeEdits("replace-all", edits);
  };

  return (
    <div
      className="flex flex-1 w-full h-full overflow-hidden bg-[#0d0d0d] text-zinc-100 select-none"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          handleUploadFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* ── 0. Vertical Activity Icon Rail ── */}
      <nav
        aria-label="Sidebar Navigation"
        className="w-10 flex flex-col items-center justify-between py-2 bg-[#121212] coral-dark-rail border-r border-white/[0.08] shrink-0 select-none z-20"
      >
        <div className="flex flex-col items-center gap-1 w-full px-1">
          {/* Top Logo */}
          <button
            onClick={onBack}
            title="Back to Projects"
            className="w-7 h-7 rounded-lg flex items-center justify-center mb-1.5 hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <CoralLogo className="w-4 h-4 object-contain" />
          </button>

          {/* 1. Files */}
          <button
            type="button"
            onClick={() => handleActivityClick("files")}
            title="Project Files & Outline"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer ${sidebarOpen && activeTab === "files"
              ? "bg-white/[0.12] text-white shadow-sm"
              : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]"
              }`}
          >
            <Files className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>

          {/* 2. Search */}
          <button
            type="button"
            onClick={() => handleActivityClick("search")}
            title="Search Across Project"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer ${sidebarOpen && activeTab === "search"
              ? "bg-white/[0.12] text-white shadow-sm"
              : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]"
              }`}
          >
            <Search className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>

          {/* 3. History */}
          <button
            type="button"
            onClick={() => handleActivityClick("history")}
            title="Compile History & Snapshots"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer ${sidebarOpen && activeTab === "history"
              ? "bg-white/[0.12] text-white shadow-sm"
              : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]"
              }`}
          >
            <History className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>

          {/* 4. Source Control (Git & GitHub) */}
          <button
            type="button"
            onClick={() => handleActivityClick("git")}
            title={`Source Control (Git & GitHub)${gitChangeCount > 0 ? ` (${gitChangeCount})` : ""}`}
            className={`relative w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer ${sidebarOpen && activeTab === "git"
              ? "bg-white/[0.12] text-white shadow-sm"
              : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]"
              }`}
          >
            <GitBranch className="w-3.5 h-3.5" strokeWidth={1.75} />
            {gitChangeCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-sky-500 text-[9px] font-semibold text-white flex items-center justify-center leading-none">
                {gitChangeCount > 99 ? "99" : gitChangeCount}
              </span>
            )}
          </button>

          {/* 5. Scholarly Search & Cite */}
          <button
            type="button"
            onClick={() => handleActivityClick("cite")}
            title="Scholarly Search & Cite"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer ${sidebarOpen && activeTab === "cite"
              ? "bg-white/[0.12] text-white shadow-sm"
              : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]"
              }`}
          >
            <GraduationCap className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>

          {/* 4. Diagnostics / Notifications */}
          <button
            type="button"
            onClick={() => handleActivityClick("notifications")}
            title={`Diagnostics (${parsedDiagnostics.length})`}
            className={`relative w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer ${sidebarOpen && activeTab === "notifications"
              ? "bg-white/[0.12] text-white shadow-sm"
              : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]"
              }`}
          >
            <Bell className="w-3.5 h-3.5" strokeWidth={1.75} />
            {(compileStatus === "error" || parsedDiagnostics.length > 0) && (
              <span
                className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${compileStatus === "error" ? "bg-rose-500" : "bg-amber-400"
                  }`}
              />
            )}
          </button>

          {/* 5. Compiler Logs / Debug */}
          <button
            type="button"
            onClick={() => handleActivityClick("debug")}
            title="Compiler Logs & Debug"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer ${sidebarOpen && activeTab === "debug"
              ? "bg-white/[0.12] text-white shadow-sm"
              : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]"
              }`}
          >
            <Bug className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Bottom: AI / Chats + Collapse / Expand Toggle */}
        <div className="flex flex-col items-center gap-1 w-full px-1">
          <button
            type="button"
            onClick={() => handleActivityClick("chats")}
            title={`Coral AI Chats${chatMessages.length > 0 ? ` (${chatMessages.length})` : ""}`}
            className={`relative w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer ${sidebarOpen && activeTab === "chats"
              ? "bg-white/[0.12] text-white shadow-sm"
              : "text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]"
              }`}
          >
            <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
            {chatMessages.length > 0 && !(sidebarOpen && activeTab === "chats") && (
              <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title={sidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <SidebarToggleIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </nav>

      {/* ── 1. Left Sidebar Panel ── */}
      {sidebarOpen && (
        <>
          <aside
            ref={sidebarRef}
            style={{ width: `${sidebarWidth}px` }}
            className="flex flex-col h-full p-2 bg-[#0d0d0d] coral-dark-sidebar shrink-0 border-r border-white/[0.08] overflow-hidden select-none"
          >
            {/* Panel Header */}
            <div className="flex items-center justify-between px-1 pb-2 mb-1 border-b border-white/5 shrink-0">
              <span className="text-[11px] font-semibold tracking-wider uppercase text-zinc-300">
                {activeTab === "files" && "Files"}
                {activeTab === "chats" && `Coral AI${chatMessages.length > 0 ? ` (${chatMessages.length})` : ""}`}
                {activeTab === "search" && "Search"}
                {activeTab === "history" && "History"}
                {activeTab === "git" && "Source Control"}
                {activeTab === "cite" && "Scholarly Cite"}
                {activeTab === "notifications" && `Diagnostics${parsedDiagnostics.length > 0 ? ` (${parsedDiagnostics.length})` : ""}`}
                {activeTab === "debug" && "Compiler Logs"}
              </span>

              <div className="flex items-center gap-1.5 text-zinc-400">
                {activeTab === "files" && (
                  <>
                    <button
                      onClick={() => setIsSearchingFiles(!isSearchingFiles)}
                      title="Filter files"
                      className={`transition-colors cursor-pointer p-1 rounded hover:bg-white/10 ${isSearchingFiles ? "text-white bg-white/10" : "hover:text-white"
                        }`}
                    >
                      <Search className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        setActiveTab("files");
                        setIsCreatingFolder(false);
                        setIsCreatingFile(true);
                      }}
                      title="New File"
                      className={`transition-colors cursor-pointer p-1 rounded hover:bg-white/10 ${isCreatingFile ? "text-white bg-white/10" : "hover:text-white"
                        }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        setActiveTab("files");
                        setIsCreatingFile(false);
                        setIsCreatingFolder(true);
                      }}
                      title="New Folder"
                      className={`transition-colors cursor-pointer p-1 rounded hover:bg-white/10 ${isCreatingFolder ? "text-white bg-white/10" : "hover:text-white"
                        }`}
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      multiple
                      onChange={(e) => handleUploadFiles(e.target.files)}
                      className="hidden"
                    />
                    <button
                      onClick={() => uploadInputRef.current?.click()}
                      title="Upload Files (Images, SVG, PDF, Word, TeX...)"
                      className="transition-colors cursor-pointer p-1 rounded hover:bg-white/10 hover:text-white"
                    >
                      <Upload className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                {activeTab === "chats" && chatMessages.length > 0 && (
                  <button
                    onClick={() => setShowClearChatsModal(true)}
                    title="Clear chat history"
                    className="transition-colors cursor-pointer p-1 rounded hover:bg-white/10 text-zinc-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {activeTab === "history" && (
                  <button
                    onClick={() =>
                      setCompileHistory((prev) => [
                        {
                          id: `snap-${Date.now()}`,
                          timestamp: Date.now(),
                          success: compileStatus === "success",
                          label: "Manual Snapshot",
                          files: files.map((f) => ({ ...f })),
                        },
                        ...prev.slice(0, 14),
                      ])
                    }
                    title="Save manual snapshot"
                    className="transition-colors cursor-pointer p-1 rounded hover:bg-white/10 hover:text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
                {activeTab === "git" && (
                  <>
                    <button
                      type="button"
                      onClick={() => refreshGitState(false)}
                      disabled={isGitBusy}
                      title="Refresh Git Status"
                      className="transition-colors cursor-pointer p-1 rounded hover:bg-white/10 hover:text-white disabled:opacity-40"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isGitBusy ? "animate-spin" : ""}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowGitSettingsModal(true)}
                      title="Git & GitHub Settings"
                      className="transition-colors cursor-pointer p-1 rounded hover:bg-white/10 hover:text-white"
                    >
                      <Settings className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* ── Active Sidebar Panel Content (Internally Scrollable) ── */}
            <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
              {activeTab === "files" ? (
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  {/* Inline Search Bar */}
                  {isSearchingFiles && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1 mb-1.5 rounded-lg bg-[#181818] border border-white/10 text-xs shrink-0">
                      <Search className="w-3 h-3 text-zinc-400 shrink-0" />
                      <input
                        type="text"
                        autoFocus
                        placeholder="Filter files..."
                        value={fileFilter}
                        onChange={(e) => setFileFilter(e.target.value)}
                        className="w-full bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none"
                      />
                      {fileFilter && (
                        <button
                          onClick={() => setFileFilter("")}
                          className="text-zinc-500 hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Inline New Folder Creator Row */}
                  {isCreatingFolder && (
                    <div className="flex items-center gap-2 px-2.5 py-1.5 mb-1.5 rounded-lg bg-[#1e1e1e] border border-white/20 shadow-sm text-xs shrink-0">
                      <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <input
                        type="text"
                        autoFocus
                        placeholder="folder/name"
                        value={newFolderNameInput}
                        onChange={(e) => setNewFolderNameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleCreateFolder();
                          } else if (e.key === "Escape") {
                            setIsCreatingFolder(false);
                            setNewFolderNameInput("");
                          }
                        }}
                        onBlur={() => {
                          if (!newFolderNameInput.trim()) {
                            setIsCreatingFolder(false);
                          } else {
                            handleCreateFolder();
                          }
                        }}
                        className="w-full bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none font-mono"
                      />
                    </div>
                  )}

                  {/* Inline New File Creator Row (No Popup) */}
                  {isCreatingFile && (
                    <div className="flex items-center gap-2 px-2.5 py-1.5 mb-1.5 rounded-lg bg-[#1e1e1e] border border-white/20 shadow-sm text-xs shrink-0">
                      <FileCode className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <input
                        type="text"
                        autoFocus
                        placeholder="filename.tex"
                        value={newFileNameInput}
                        onChange={(e) => setNewFileNameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleCreateFile();
                          } else if (e.key === "Escape") {
                            setIsCreatingFile(false);
                            setNewFileNameInput("");
                          }
                        }}
                        onBlur={() => {
                          if (!newFileNameInput.trim()) {
                            setIsCreatingFile(false);
                          } else {
                            handleCreateFile();
                          }
                        }}
                        className="w-full bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none font-mono"
                      />
                    </div>
                  )}

                  {/* Modern Animated Tree View - Internally Scrollable */}
                  <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 overscroll-contain touch-pan-y space-y-1">
                    <TreeView
                      nodes={treeNodes}
                      selectedId={activeFileName}
                      onSelect={(path) => setActiveFileName(path)}
                      onDelete={(path, isFolder) => requestDeleteFile(path, isFolder)}
                      onNewFileInFolder={(folderPath) => {
                        setIsCreatingFolder(false);
                        setNewFileNameInput(`${folderPath}/`);
                        setIsCreatingFile(true);
                      }}
                    />
                  </div>
                </div>
              ) : activeTab === "chats" ? (
                /* Chats History Tab - Internally Scrollable */
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 overscroll-contain touch-pan-y space-y-3 pt-1">
                  {chatMessages.length === 0 ? (
                    <div className="py-6 px-3 text-center flex flex-col items-center">
                      <CoralLogo className="w-6 h-6 mx-auto mb-2 object-contain opacity-40" />
                      <p className="text-xs text-zinc-300 font-medium">No conversation yet</p>
                      <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                        Ask Coral AI to fix compiler errors, format equations, or generate tables.
                      </p>
                      <div className="flex flex-col gap-1.5 w-full mt-3">
                        {compileStatus === "error" && (
                          <button
                            onClick={() => handleAiPromptSubmit(undefined, "Diagnose and fix the current compilation error in this document")}
                            className="text-[11px] text-rose-300 bg-rose-950/30 hover:bg-rose-950/50 border border-rose-800/40 rounded-lg p-2 text-left transition-colors cursor-pointer"
                          >
                            Fix current compilation error
                          </button>
                        )}
                        <button
                          onClick={() => handleAiPromptSubmit(undefined, "Add a formal title, author, and date to the document preamble")}
                          className="text-[11px] text-zinc-300 bg-white/5 hover:bg-white/10 border border-white/5 rounded-lg p-2 text-left transition-colors cursor-pointer"
                        >
                          Add title and author to preamble
                        </button>
                        <button
                          onClick={() => handleAiPromptSubmit(undefined, "Create a clean 3-column scientific table with sample data")}
                          className="text-[11px] text-zinc-300 bg-white/5 hover:bg-white/10 border border-white/5 rounded-lg p-2 text-left transition-colors cursor-pointer"
                        >
                          Insert a scientific table
                        </button>
                      </div>
                    </div>
                  ) : (
                    chatMessages.map((msg) => {
                      const isUser = msg.role === "user";
                      return (
                        <div
                          key={msg.id}
                          className={`p-2.5 rounded-xl border text-xs leading-relaxed transition-all ${isUser
                            ? "bg-[#161616] border-white/10 text-zinc-200"
                            : "bg-[#111111] border-white/5 text-zinc-300"
                            }`}
                        >
                          <div className="flex items-center justify-between text-[10px] text-zinc-500 mb-1.5 font-mono">
                            <span className={isUser ? "text-zinc-400 font-medium" : "text-emerald-400 font-medium flex items-center gap-1"}>
                              {isUser ? "You" : "Coral AI"}
                            </span>
                            <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                          </div>
                          <p className="whitespace-pre-wrap select-text text-[11.5px]">{msg.content.slice(0, 160)}{msg.content.length > 160 ? "..." : ""}</p>

                          {msg.snippet && (
                            <div className="mt-2 p-1.5 rounded-md bg-[#080808] border border-white/10 font-mono text-[10.5px] text-emerald-300/90 overflow-hidden text-ellipsis whitespace-nowrap">
                              <code>{msg.snippet.slice(0, 80)}...</code>
                            </div>
                          )}

                          <div className="flex items-center justify-end gap-1.5 mt-2 pt-1 border-t border-white/5">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveOverlayMessage(msg);
                                setAiResponse(msg.content);
                                setAiError(null);
                              }}
                              className="text-[10px] text-zinc-400 hover:text-white px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 transition-colors cursor-pointer flex items-center gap-1"
                            >
                              <MessageSquare className="w-2.5 h-2.5" />
                              <span>View</span>
                            </button>
                            {msg.snippet && (
                              <button
                                type="button"
                                onClick={() => insertAiSnippetIntoEditor(msg.snippet!)}
                                className="text-[10px] text-black font-semibold bg-white hover:bg-zinc-200 px-2 py-0.5 rounded transition-colors cursor-pointer flex items-center gap-1"
                              >
                                <CornerDownLeft className="w-2.5 h-2.5" />
                                <span>Insert</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : activeTab === "search" ? (
                /* Project-Wide Search Panel */
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden pt-1">
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 mb-2 rounded-lg bg-[#181818] border border-white/10 text-xs shrink-0">
                    <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <input
                      type="text"
                      autoFocus
                      placeholder="Search in all files..."
                      value={projectSearchQuery}
                      onChange={(e) => setProjectSearchQuery(e.target.value)}
                      className="w-full bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none"
                    />
                    {projectSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setProjectSearchQuery("")}
                        className="text-zinc-500 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 space-y-1">
                    {!projectSearchQuery.trim() ? (
                      <p className="text-[11px] text-zinc-500 text-center py-6">
                        Type to search across all project files.
                      </p>
                    ) : projectSearchResults.length === 0 ? (
                      <p className="text-[11px] text-zinc-500 text-center py-6">
                        No matches found.
                      </p>
                    ) : (
                      projectSearchResults.map((hit, idx) => (
                        <button
                          key={`${hit.fileName}-${hit.lineNumber}-${idx}`}
                          type="button"
                          onClick={() => {
                            if (activeFileName !== hit.fileName) {
                              setActiveFileName(hit.fileName);
                            }
                            setTimeout(() => {
                              if (!editorRef.current) return;
                              editorRef.current.revealLineInCenter(hit.lineNumber);
                              editorRef.current.setPosition({
                                lineNumber: hit.lineNumber,
                                column: 1,
                              });
                              editorRef.current.focus();
                            }, 70);
                          }}
                          className="w-full text-left p-2 rounded-lg hover:bg-white/[0.06] transition-colors cursor-pointer border border-transparent hover:border-white/5"
                        >
                          <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mb-0.5">
                            <span className="truncate text-zinc-300">{hit.fileName}</span>
                            <span className="shrink-0 ml-2">L{hit.lineNumber}</span>
                          </div>
                          <p className="text-[11px] text-zinc-400 font-mono truncate">
                            {hit.lineText}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : activeTab === "history" ? (
                /* Compile History & Snapshots Panel */
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 space-y-2 pt-1">
                  {compileHistory.length === 0 ? (
                    <div className="py-8 px-3 text-center flex flex-col items-center">
                      <History className="w-5 h-5 text-zinc-600 mb-2 opacity-50" />
                      <p className="text-xs text-zinc-300 font-medium">No snapshots yet</p>
                      <p className="text-[11px] text-zinc-500 mt-1">
                        Successful compiles and manual snapshots (+) appear here.
                      </p>
                    </div>
                  ) : (
                    compileHistory.map((snap) => (
                      <div
                        key={snap.id}
                        className="p-2.5 rounded-xl bg-[#141414] border border-white/5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-zinc-200">{snap.label}</span>
                          <span className="text-[10px] font-mono text-zinc-500">
                            {new Date(snap.timestamp).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                            })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-zinc-500">
                          <span>{snap.files.length} files</span>
                          <button
                            type="button"
                            onClick={() => {
                              setFiles(snap.files);
                              idbSet(storageKey, snap.files);
                              handleRecompile(snap.files);
                            }}
                            className="text-[10px] px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-zinc-200 transition-colors cursor-pointer"
                          >
                            Restore
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : activeTab === "git" ? (
                <GitPanel
                  status={gitStatus}
                  commits={gitCommits}
                  ghUser={ghUser}
                  isBusy={isGitBusy}
                  error={gitError}
                  notice={gitNotice}
                  onInitRepo={handleGitInit}
                  onStageFiles={handleGitStage}
                  onUnstageFiles={handleGitUnstage}
                  onDiscardFile={handleGitDiscard}
                  onViewDiff={handleGitViewDiff}
                  onCommit={handleGitCommit}
                  onCheckoutBranch={handleGitCheckoutBranch}
                  onPush={handleGitPush}
                  onPull={handleGitPull}
                  onOpenPublishModal={() => setShowPublishGitHubModal(true)}
                  onOpenSettingsModal={() => setShowGitSettingsModal(true)}
                />
              ) : activeTab === "cite" ? (
                <ScholarPanel
                  bibFileName={targetBibFile ? targetBibFile.name : null}
                  onCitePaper={handleCitePaper}
                />
              ) : activeTab === "notifications" ? (
                /* Diagnostics & Warnings Panel */
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 space-y-1.5 pt-1">
                  {parsedDiagnostics.length === 0 ? (
                    <div className="py-8 px-3 text-center flex flex-col items-center">
                      <Check className="w-5 h-5 text-emerald-500/70 mb-2" />
                      <p className="text-xs text-zinc-300 font-medium">No issues detected</p>
                      <p className="text-[11px] text-zinc-500 mt-1">
                        Warnings and errors from your last build appear here.
                      </p>
                    </div>
                  ) : (
                    parsedDiagnostics.map((diag, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          if (diag.line && editorRef.current) {
                            editorRef.current.revealLineInCenter(diag.line);
                            editorRef.current.setPosition({ lineNumber: diag.line, column: 1 });
                            editorRef.current.focus();
                          }
                        }}
                        className={`w-full text-left p-2 rounded-lg border text-[11px] leading-snug transition-colors cursor-pointer ${diag.level === "error"
                          ? "bg-rose-950/30 border-rose-500/20 text-rose-200 hover:bg-rose-950/50"
                          : "bg-amber-950/20 border-amber-500/15 text-amber-200/90 hover:bg-amber-950/35"
                          }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono mb-0.5 opacity-80">
                          <span className="uppercase">{diag.level}</span>
                          {diag.line && <span>L{diag.line}</span>}
                        </div>
                        <p className="break-words">{diag.message}</p>
                      </button>
                    ))
                  )}
                </div>
              ) : (
                /* Compiler Logs / Debug Panel */
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden pt-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-2 px-1 shrink-0">
                    <span>
                      Status:{" "}
                      <strong
                        className={
                          compileStatus === "error"
                            ? "text-rose-400"
                            : compileStatus === "success"
                              ? "text-emerald-400"
                              : "text-zinc-300"
                        }
                      >
                        {compileStatus}
                      </strong>
                    </span>
                    {errorLine && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!editorRef.current) return;
                          editorRef.current.revealLineInCenter(errorLine);
                          editorRef.current.setPosition({ lineNumber: errorLine, column: 1 });
                          editorRef.current.focus();
                        }}
                        className="text-[10px] px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 cursor-pointer font-mono"
                      >
                        Jump L{errorLine}
                      </button>
                    )}
                  </div>
                  <pre className="flex-1 min-h-0 overflow-auto custom-scrollbar p-2 rounded-lg bg-[#090909] border border-white/5 text-[10.5px] font-mono text-zinc-400 whitespace-pre-wrap break-words select-text">
                    {compileLogs || "No compiler logs yet. Press Ctrl+S or Recompile to build."}
                  </pre>
                </div>
              )}
            </div>

            {/* Draggable Divider + Outline Accordion (only on Files tab) */}
            {activeTab === "files" && (
              <>
                {isOutlineOpen && (
                  <div
                    onMouseDown={startResizingFiles}
                    onDoubleClick={() => {
                      setOutlinePercent(30);
                      localStorage.setItem("coral_outline_percent", "30");
                    }}
                    className={`h-2.5 -my-0.5 cursor-row-resize hover:bg-white/10 active:bg-white/20 transition-colors z-10 shrink-0 relative flex items-center justify-center group ${isResizingFiles ? "bg-white/20" : "bg-transparent"
                      }`}
                    title="Drag to resize Files & Outline (double-click to reset to 30%)"
                  >
                    <div className="w-10 h-0.5 rounded-full bg-white/15 group-hover:bg-white/40 transition-colors" />
                  </div>
                )}

                {/* ── Modern Premium Outline Accordion (Internally Scrollable, 30% from bottom) ── */}
                <div
                  style={isOutlineOpen ? { height: `${outlinePercent}%` } : undefined}
                  className={`border-t border-white/5 flex flex-col min-h-0 shrink-0 ${isOutlineOpen ? "overflow-hidden pt-2" : "pt-2"
                    }`}
                >
                  {/* Header */}
                  <div className="shrink-0 flex items-center justify-between text-xs text-zinc-300 font-medium px-1 py-1 select-none">
                    <button
                      type="button"
                      onClick={() => setIsOutlineOpen(!isOutlineOpen)}
                      className="flex items-center gap-1.5 text-zinc-400 hover:text-white transition-colors cursor-pointer text-left min-w-0"
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-zinc-500 transition-transform duration-200 ${isOutlineOpen ? "" : "-rotate-90"
                          }`}
                      />
                      <div className="flex items-center gap-1.5">
                        <ListTree className="w-3.5 h-3.5 text-zinc-400" />
                        <span className="text-[11px] font-semibold tracking-wider uppercase text-zinc-300">
                          Outline
                        </span>
                      </div>
                    </button>

                    <div className="flex items-center gap-1">
                      {/* Search toggle button */}
                      {outlineItems.length > 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsSearchingOutline(!isSearchingOutline);
                            if (isSearchingOutline) setOutlineFilter("");
                          }}
                          title="Filter sections"
                          className={`p-1 rounded hover:bg-white/10 transition-colors cursor-pointer ${isSearchingOutline || outlineFilter ? "text-white bg-white/10" : "text-zinc-500 hover:text-zinc-300"
                            }`}
                        >
                          <Search className="w-3 h-3" />
                        </button>
                      )}

                      {outlineItems.length > 0 && (
                        <span className="text-[10px] font-mono text-zinc-400 bg-[#1e1e1e] border border-white/10 px-1.5 py-0.2 rounded-full">
                          {outlineItems.length}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Inline Outline Search Bar */}
                  {isOutlineOpen && isSearchingOutline && (
                    <div className="shrink-0 px-1 pt-1 pb-1.5">
                      <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#181818] border border-white/10 text-xs">
                        <Search className="w-3 h-3 text-zinc-500 shrink-0" />
                        <input
                          type="text"
                          autoFocus
                          placeholder="Filter headings..."
                          value={outlineFilter}
                          onChange={(e) => setOutlineFilter(e.target.value)}
                          className="w-full bg-transparent text-[11px] text-white placeholder:text-zinc-500 outline-none"
                        />
                        {outlineFilter && (
                          <button
                            type="button"
                            onClick={() => setOutlineFilter("")}
                            className="text-zinc-500 hover:text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Outline List / Tree Area - Internally Scrollable */}
                  {isOutlineOpen && (
                    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 relative overscroll-contain touch-pan-y pt-1 space-y-0.5">
                      {filteredOutlineItems.length > 0 ? (
                        filteredOutlineItems.map((item, idx) => {
                          const isPart = item.kind === "part";
                          const isChapter = item.kind === "chapter";
                          const isSection = item.kind === "section";
                          const isSubSection = item.kind === "subsection";
                          const isSubSubSection =
                            item.kind === "subsubsection" || item.kind === "paragraph";

                          const isActive = activeOutlineItem?.id === item.id;
                          const isCurrentFile = item.fileName === activeFileName;

                          // Stepped indentation matching TreeView guides (14px per level)
                          const indentLevel = isPart ? 0 : isChapter ? 0 : isSection ? 0 : isSubSection ? 1 : 2;
                          const paddingLeftPx = 8 + indentLevel * 14;

                          return (
                            <div
                              key={`outline-${item.id}-${idx}`}
                              onClick={() => jumpToOutlineItem(item)}
                              style={{ paddingLeft: `${paddingLeftPx}px` }}
                              className={`group relative flex items-center justify-between py-1.5 pr-2 rounded-md cursor-pointer select-none transition-all duration-150 ${isActive
                                ? "bg-white/[0.07] text-white font-medium before:absolute before:left-0.5 before:top-1.5 before:bottom-1.5 before:w-[2.5px] before:rounded-full before:bg-white"
                                : isPart || isChapter
                                  ? "text-zinc-100 font-semibold hover:bg-white/[0.04]"
                                  : isSection
                                    ? "text-zinc-300 font-medium hover:text-white hover:bg-white/[0.04]"
                                    : isSubSection
                                      ? "text-zinc-400 font-normal hover:text-zinc-200 hover:bg-white/[0.04]"
                                      : "text-zinc-500 font-normal hover:text-zinc-300 hover:bg-white/[0.04]"
                                }`}
                              title={`${item.title} (${item.fileName}: line ${item.lineIndex + 1})`}
                            >
                              {/* Indentation guide line for nested levels */}
                              {indentLevel > 0 && (
                                <span
                                  aria-hidden
                                  style={{ left: `${paddingLeftPx - 8}px` }}
                                  className={`absolute top-0 bottom-0 w-px transition-colors pointer-events-none ${isActive ? "bg-white/20" : "bg-white/[0.07] group-hover:bg-white/15"
                                    }`}
                                />
                              )}

                              {/* Left: Minimalist Icon / Node + Heading Title */}
                              <div className="flex items-center gap-2 truncate min-w-0 pr-1">
                                {isPart || isChapter ? (
                                  <span className="text-[9.5px] font-mono font-semibold tracking-wider text-zinc-400 uppercase shrink-0">
                                    {isPart ? "Part" : "Chapter"}
                                  </span>
                                ) : isSection ? (
                                  <Hash
                                    className={`w-3 h-3 shrink-0 transition-colors ${isActive ? "text-white" : "text-zinc-500 group-hover:text-zinc-300"
                                      }`}
                                  />
                                ) : isSubSection ? (
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 transition-all ${isActive
                                      ? "bg-white shadow-[0_0_6px_rgba(255,255,255,0.6)]"
                                      : "bg-zinc-600 group-hover:bg-zinc-300"
                                      }`}
                                  />
                                ) : (
                                  <span
                                    className={`w-1 h-1 rounded-full shrink-0 transition-all ${isActive ? "bg-white" : "bg-zinc-700 group-hover:bg-zinc-400"
                                      }`}
                                  />
                                )}

                                <span
                                  className={`truncate leading-snug ${isPart || isChapter
                                    ? "text-[12px] font-semibold tracking-tight"
                                    : isSection
                                      ? "text-[12px] font-medium"
                                      : isSubSection
                                        ? "text-[11.5px]"
                                        : "text-[11px]"
                                    }`}
                                >
                                  {item.title}
                                </span>
                              </div>

                              {/* Right: Multi-file tag + Line Number Badge */}
                              <div className="flex items-center gap-1.5 shrink-0 ml-auto pl-1">
                                {!isCurrentFile && (
                                  <span className="text-[9px] font-mono text-zinc-500 bg-white/[0.04] px-1 py-0.2 rounded border border-white/5 truncate max-w-[65px] opacity-70 group-hover:opacity-100 transition-opacity">
                                    {item.fileName.replace(/\.tex$/i, "")}
                                  </span>
                                )}

                                <span
                                  className={`text-[9.5px] font-mono transition-all duration-150 ${isActive
                                    ? "text-zinc-400 font-medium"
                                    : "text-zinc-600 opacity-0 group-hover:opacity-100"
                                    }`}
                                >
                                  L{item.lineIndex + 1}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="py-5 px-3 text-center flex flex-col items-center">
                          <ListTree className="w-5 h-5 text-zinc-600 mb-1.5 opacity-40" />
                          <p className="text-[11.5px] text-zinc-400 font-medium">
                            {outlineFilter ? "No matching sections" : "No sections detected"}
                          </p>
                          <p className="text-[10px] text-zinc-600 mt-0.5">
                            {outlineFilter
                              ? "Try a different search term"
                              : "Use \\section{...} to build an outline"}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>

          {/* Left Resize Handle (Sidebar divider) */}
          <div
            onMouseDown={startResizingSidebar}
            onDoubleClick={resetSidebarWidth}
            className={`w-1.5 -ml-1 cursor-col-resize hover:bg-white/20 active:bg-white/40 transition-colors z-20 shrink-0 relative ${isResizingSidebar ? "bg-white/30" : "bg-transparent"
              }`}
            title="Drag to resize sidebar (double-click to reset)"
          >
            <div className="absolute inset-y-0 -left-1 -right-1" />
          </div>
        </>
      )}

      {/* ── 2. Center Pane: VS Code-Grade Editor + AI Assistant ── */}
      <section
        style={{ backgroundColor: isLightTheme ? "#fafbf8" : "#0c0c0e" }}
        className="flex-1 flex flex-col bg-[#0c0c0e] border-r border-white/[0.08] overflow-hidden min-w-[280px]"
      >
        {/* Editor Top Bar */}
        <div className="shrink-0 bg-[#0e0e0e] border-b border-white/5">
          {/* Main ribbon row */}
          <div className="h-9 px-3 flex items-center gap-2">
            {/* Sidebar-closed back/open buttons */}
            {!sidebarOpen && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={onBack}
                  title="Back to Projects"
                  className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title="Open Sidebar"
                >
                  <SidebarToggleIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* File tab — truncated */}
            <div
              className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#1c1c1c] border border-white/5 text-[11.5px] text-zinc-300 shrink-0 max-w-[160px]"
              title={activeFileName}
            >
              <FileCode className="w-3 h-3 text-zinc-500 shrink-0" />
              <span className="truncate">{truncatedFileName}</span>
            </div>

            {/* Source/Preview toggle */}
            {activeSupportsBoth && activeFile && (
              <button
                type="button"
                onClick={() =>
                  setSourceOverrideFiles((prev) => ({
                    ...prev,
                    [activeFile.name]: activeViewMode === "preview" ? "source" : "preview",
                  }))
                }
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#1c1c1c] hover:bg-[#252525] border border-white/10 text-[11px] text-zinc-300 hover:text-white transition-colors cursor-pointer shrink-0"
                title={activeViewMode === "preview" ? "Switch to Source Editor" : "Switch to Visual Preview"}
              >
                {activeViewMode === "preview" ? (
                  <><Code2 className="w-3 h-3" /><span>Source</span></>
                ) : (
                  <><Eye className="w-3 h-3" /><span>Preview</span></>
                )}
              </button>
            )}

            {/* Spacer */}
            <div className="flex-1" />

            {/* Word count chip */}
            {!showFileViewer && (
              <span className="text-[11px] text-zinc-500 tabular-nums shrink-0 select-none">
                {wordCount.toLocaleString()} w
              </span>
            )}

            {/* Search toggle */}
            {!showFileViewer && (
              <button
                onClick={() => {
                  setShowSearchBar((v) => !v);
                  setTimeout(() => searchInputRef.current?.focus(), 60);
                }}
                className={`w-6 h-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  showSearchBar ? "bg-white/10 text-white" : "text-zinc-400 hover:text-white hover:bg-white/10"
                }`}
                title="Find / Replace (toggle)"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Error pill */}
            {compileStatus === "error" && (
              <button
                onClick={() => setShowLogDrawer(!showLogDrawer)}
                className="px-2 py-0.5 rounded-full bg-[#1e1e1e] hover:bg-[#252525] border border-white/10 text-zinc-200 text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                title="View compiler log"
              >
                <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                <span>Err{errorLine ? ` L${errorLine}` : ""}</span>
              </button>
            )}

            {/* Export DOCX */}
            <button
              onClick={handleExportDocx}
              className="px-2 py-0.5 rounded-full bg-[#1c1c1c] hover:bg-[#252525] border border-white/10 text-zinc-400 hover:text-white text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
              title="Export document as Word (.docx)"
            >
              <FileText className="w-3 h-3" />
              <span>DOCX</span>
            </button>

            {/* Export ZIP */}
            <button
              onClick={handleExportZip}
              className="px-2 py-0.5 rounded-full bg-[#1c1c1c] hover:bg-[#252525] border border-white/10 text-zinc-400 hover:text-white text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
              title="Export project files as ZIP"
            >
              <Archive className="w-3 h-3" />
              <span>ZIP</span>
            </button>

            {/* Tools */}
            <button
              onClick={() => setShowToolsModal(!showToolsModal)}
              className="px-2 py-0.5 rounded-full bg-[#1c1c1c] hover:bg-[#252525] border border-white/10 text-zinc-400 hover:text-white text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
              title="Compiler Settings & Tools"
            >
              <Grid className="w-3 h-3" />
              <span>Tools</span>
            </button>
          </div>

          {/* Search & Replace sub-row */}
          {showSearchBar && !showFileViewer && (
            <div
              className="flex items-center gap-1.5 px-3 pb-2"
              onKeyDown={(e) => {
                if (e.key === "Escape") { setShowSearchBar(false); setShowReplaceRow(false); }
                if (e.key === "Enter") { e.preventDefault(); executeFind(); }
              }}
            >
              {/* Toggle Replace */}
              <button
                onClick={() => setShowReplaceRow((v) => !v)}
                className={`w-5 h-5 rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  showReplaceRow ? "text-white bg-white/10" : "text-zinc-500 hover:text-white hover:bg-white/10"
                }`}
                title="Toggle Replace"
              >
                <ChevronRight className={`w-3 h-3 transition-transform ${showReplaceRow ? "rotate-90" : ""}`} />
              </button>

              <div className="flex flex-col gap-1 flex-1 min-w-0">
                {/* Find row */}
                <div className="flex items-center gap-1">
                  <div
                    className="flex items-center gap-1 flex-1 h-6 px-2 rounded bg-[#1c1c1c] border border-white/[0.08] focus-within:border-white/20"
                    style={isLightTheme ? { backgroundColor: "#fafbf8", borderColor: "rgba(28,30,27,0.14)" } : {}}
                  >
                    <Search className="w-3 h-3 text-zinc-500 shrink-0" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Find…"
                      className="flex-1 bg-transparent text-[11.5px] text-zinc-200 placeholder:text-zinc-600 outline-none min-w-0"
                      style={isLightTheme ? { color: "#1c1e1b" } : {}}
                    />
                    {searchTerm && (
                      <button onClick={() => setSearchTerm("")} className="text-zinc-500 hover:text-zinc-300 shrink-0 cursor-pointer">
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <button
                    onClick={executeFind}
                    disabled={!searchTerm}
                    className="h-6 px-2 rounded bg-[#1c1c1c] border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer transition-colors shrink-0"
                  >
                    Find
                  </button>
                </div>

                {/* Replace row */}
                {showReplaceRow && (
                  <div className="flex items-center gap-1">
                    <div
                      className="flex items-center gap-1 flex-1 h-6 px-2 rounded bg-[#1c1c1c] border border-white/[0.08] focus-within:border-white/20"
                      style={isLightTheme ? { backgroundColor: "#fafbf8", borderColor: "rgba(28,30,27,0.14)" } : {}}
                    >
                      <input
                        type="text"
                        value={replaceTerm}
                        onChange={(e) => setReplaceTerm(e.target.value)}
                        placeholder="Replace…"
                        className="flex-1 bg-transparent text-[11.5px] text-zinc-200 placeholder:text-zinc-600 outline-none min-w-0"
                        style={isLightTheme ? { color: "#1c1e1b" } : {}}
                      />
                    </div>
                    <button
                      onClick={executeReplace}
                      disabled={!searchTerm}
                      className="h-6 px-2 rounded bg-[#1c1c1c] border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer transition-colors shrink-0"
                    >
                      Replace
                    </button>
                    <button
                      onClick={executeReplaceAll}
                      disabled={!searchTerm}
                      className="h-6 px-2 rounded bg-[#1c1c1c] border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer transition-colors shrink-0"
                    >
                      All
                    </button>
                  </div>
                )}
              </div>

              {/* Close search bar */}
              <button
                onClick={() => { setShowSearchBar(false); setShowReplaceRow(false); }}
                className="w-5 h-5 rounded flex items-center justify-center text-zinc-500 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {/* ── LaTeX Formatting Toolbar (only for text/LaTeX editor mode) ── */}
        {!showFileViewer && (
          <EditorToolbar
            onWrap={handleToolbarWrap}
            onInsert={handleToolbarInsert}
            onToggleComment={handleToolbarToggleComment}
            onOpenParaphraser={openParaphraser}
          />
        )}

        {/* Center Content: Universal FileViewer OR Monaco Code Editor */}
        <div
          data-allow-context-menu={!showFileViewer ? "true" : undefined}
          className="flex-1 w-full h-full overflow-hidden relative"
        >
          {showFileViewer && activeFile ? (
            <FileViewer
              file={activeFile}
              onEditAsText={
                activeCanEditAsText
                  ? () =>
                    setSourceOverrideFiles((prev) => ({
                      ...prev,
                      [activeFile.name]: "source",
                    }))
                  : undefined
              }
              onInsertLatex={(latex) => {
                navigator.clipboard.writeText(latex);
              }}
            />
          ) : (
            <Editor
              height="100%"
              language={getMonacoLanguage(activeFileName)}
              theme={isLightTheme ? "coral-light" : "coral-dark"}
              value={latexCode}
              onChange={(val) => updateActiveContent(val || "")}
              beforeMount={handleEditorWillMount}
              onMount={handleEditorDidMount}
              options={{
                fontSize: editorFontSize,
                fontFamily:
                  "'Cascadia Code', 'Fira Code', Consolas, 'Courier New', monospace",
                fontLigatures: true,
                lineHeight: 22,
                minimap: { enabled: true, maxColumn: 80, scale: 1 },
                lineNumbers: "on",
                lineNumbersMinChars: 3,
                glyphMargin: true,
                folding: true,
                wordWrap: editorWordWrap,
                automaticLayout: true,
                scrollBeyondLastLine: false,
                cursorBlinking: "smooth",
                cursorSmoothCaretAnimation: "on",
                bracketPairColorization: { enabled: true },
                matchBrackets: "always",
                renderLineHighlight: "all",
                suggestOnTriggerCharacters: true,
                quickSuggestions: { other: "on", comments: "off", strings: "on" },
                snippetSuggestions: "inline",
                hover: { enabled: "on", delay: 200 },
                links: true,
                tabSize: 2,
                padding: { top: 12, bottom: 12 },
              }}
            />
          )}
        </div>

        {/* Compiler Log Drawer (if opened) */}
        {showLogDrawer && (
          <div
            style={{ height: `${logDrawerHeight}px` }}
            className="border-t border-white/10 bg-[#121212] flex flex-col shrink-0 relative"
          >
            {/* Top Resize Handle */}
            <div
              onMouseDown={startResizingLogDrawer}
              onDoubleClick={() => {
                setLogDrawerHeight(180);
                localStorage.setItem("coral_log_drawer_height", "180");
              }}
              className={`h-1.5 -top-1 inset-x-0 absolute cursor-row-resize hover:bg-white/20 active:bg-white/40 transition-colors z-20 ${isResizingLogDrawer ? "bg-white/30" : "bg-transparent"
                }`}
              title="Drag to resize compiler logs (double-click to reset)"
            />
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/5 bg-[#171717] text-xs font-mono shrink-0">
              <div className="flex items-center gap-2 text-zinc-400">
                <Terminal className="w-3.5 h-3.5" />
                <span>Compiler Log ({selectedEngine})</span>
              </div>
              <button
                onClick={() => setShowLogDrawer(false)}
                className="text-zinc-400 hover:text-white p-0.5 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <pre className="flex-1 p-3 text-[11px] font-mono text-zinc-300 overflow-auto custom-scrollbar whitespace-pre-wrap select-text">
              {compileLogs || "No logs available. Recompile with Ctrl+S."}
            </pre>
          </div>
        )}

        {/* Floating AI Overlay Card (Positioned Above Prompt Bar) */}
        {(isAiGenerating || aiResponse || aiError) && (
          <div className="mx-3 mb-2 p-3.5 rounded-2xl bg-[#181818] border border-white/10 shadow-2xl flex flex-col gap-2.5 max-h-[500px] transition-all select-text">
            {/* Header */}
            <div className="flex items-center justify-between text-xs pb-1 border-b border-white/5">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-full bg-white/5 flex items-center justify-center p-0.5 border border-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <CoralLogo className="w-3.5 h-3.5 object-contain opacity-90" />
                </div>
                <span className="font-semibold text-white text-[13px]">Coral AI</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-zinc-300 font-mono">
                  {aiSettings.provider === "gemini" ? "Gemini" : aiSettings.provider === "openrouter" ? "OpenRouter" : "OpenAI"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAiResponse(null);
                    setAiError(null);
                  }}
                  className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                  title="Close overlay"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Body */}
            {isAiGenerating ? (
              <div className="flex items-center gap-3 py-3 text-xs text-zinc-300">
                <PixelLoader size={3} />
                <span>Coral AI is crafting your LaTeX code...</span>
              </div>
            ) : aiError ? (
              <div className="flex flex-col gap-2 p-2.5 rounded-lg bg-rose-950/40 border border-rose-800/50 text-rose-300 text-xs">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="font-mono text-[11px] leading-relaxed break-words">{aiError}</span>
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setIsAiSettingsOpen(true)}
                    className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 text-zinc-200 text-[11px] font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>Check API Key</span>
                  </button>
                </div>
              </div>
            ) : (
              aiResponse && (() => {
                const snippet = extractLatexSnippet(aiResponse);
                const explanation = aiResponse.replace(/```(?:latex|tex)?[\s\S]*?```/gi, "").trim();

                return (
                  <div className="flex flex-col gap-2.5 overflow-hidden">
                    {explanation && (
                      <div className="max-h-[130px] overflow-y-auto custom-scrollbar text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap select-text p-2.5 rounded-xl bg-white/[0.03] border border-white/5">
                        {explanation}
                      </div>
                    )}
                    {snippet && (
                      <div className="w-full flex flex-col rounded-xl bg-[#0e0e0e] border border-white/10 overflow-hidden shadow-inner">
                        <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/5 bg-[#141414] text-xs text-zinc-400 shrink-0">
                          <span className="font-mono text-[11px] text-zinc-300 flex items-center gap-1.5">
                            <FileCode className="w-3.5 h-3.5 text-zinc-400" />
                            LaTeX Snippet
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setIsSnippetExpanded(!isSnippetExpanded)}
                              className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white text-[11px] transition-colors cursor-pointer"
                              title={isSnippetExpanded ? "Collapse to compact view" : "Expand to view all lines"}
                            >
                              {isSnippetExpanded ? (
                                <>
                                  <Minimize2 className="w-3 h-3 text-zinc-400" />
                                  <span>Compact</span>
                                </>
                              ) : (
                                <>
                                  <Maximize2 className="w-3 h-3 text-zinc-400" />
                                  <span>Expand</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(snippet);
                                setAiCopied(true);
                                setTimeout(() => setAiCopied(false), 2000);
                              }}
                              className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white text-[11px] transition-colors cursor-pointer"
                              title="Copy code"
                            >
                              {aiCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-zinc-400" />}
                              <span>{aiCopied ? "Copied" : "Copy"}</span>
                            </button>
                          </div>
                        </div>
                        <div
                          style={!isSnippetExpanded ? { height: `${snippetBoxHeight}px` } : { maxHeight: "60vh" }}
                          className="p-3 font-mono text-[12px] text-zinc-200 overflow-auto custom-scrollbar select-text leading-relaxed whitespace-pre"
                        >
                          <pre className="font-mono">{snippet}</pre>
                        </div>
                        {/* Draggable Bottom Resize Handle for Snippet Box */}
                        {!isSnippetExpanded && (
                          <div
                            onMouseDown={startResizingSnippet}
                            onDoubleClick={() => {
                              setSnippetBoxHeight(200);
                              localStorage.setItem("coral_snippet_height", "200");
                            }}
                            className={`h-2.5 cursor-row-resize hover:bg-white/10 active:bg-white/20 transition-colors shrink-0 flex items-center justify-center border-t border-white/5 group ${isResizingSnippet ? "bg-white/15" : "bg-transparent"
                              }`}
                            title="Drag to adjust snippet box height (double-click to reset)"
                          >
                            <div className="w-10 h-0.5 rounded-full bg-white/15 group-hover:bg-white/40 transition-colors" />
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {isPreambleApplicable(snippet) && (
                        <button
                          type="button"
                          onClick={() => insertAiSnippetIntoEditor(snippet, "preamble")}
                          className="px-3.5 py-1.5 rounded-full bg-[#242424] hover:bg-[#2c2c2c] text-zinc-200 text-xs font-medium transition-colors cursor-pointer border border-white/10 flex items-center gap-1.5 shadow-sm"
                          title="Safely insert before \begin{document} in preamble"
                        >
                          <ArrowUp className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Insert in Preamble</span>
                        </button>
                      )}
                      {hasEditorSelection() && (
                        <button
                          type="button"
                          onClick={() => insertAiSnippetIntoEditor(snippet, "selection")}
                          className="px-3.5 py-1.5 rounded-full bg-[#242424] hover:bg-[#2c2c2c] text-zinc-200 text-xs font-medium transition-colors cursor-pointer border border-white/10 flex items-center gap-1.5 shadow-sm"
                        >
                          <span>Replace Selection</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => insertAiSnippetIntoEditor(snippet, "cursor")}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white hover:bg-zinc-200 text-black text-xs font-semibold transition-colors shadow-sm cursor-pointer"
                      >
                        <CornerDownLeft className="w-3.5 h-3.5" />
                        <span>Insert into Document</span>
                      </button>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* Bottom Floating Prompt / Ask Anything Bar */}
        <div
          className="px-2.5 py-2"
          style={{
            background: isLightTheme
              ? "linear-gradient(to top, #f2f3ef 55%, rgba(242, 243, 239, 0))"
              : "linear-gradient(to top, #0e0e0e 55%, rgba(14, 14, 14, 0))",
          }}
        >
          <form
            onSubmit={handleAiPromptSubmit}
            className="rounded-full bg-[#1c1c1c] border border-white/10 px-3 py-1.5 flex items-center justify-between shadow-lg focus-within:border-white/25 transition-colors"
          >
            <button
              type="button"
              onClick={() => setIsAiSettingsOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 mr-2 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white text-[11px] font-medium transition-colors cursor-pointer shrink-0 border border-white/10"
              title="Configure AI API Key & Provider"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <CoralLogo className="w-3.5 h-3.5 object-contain opacity-80" />
              <span>{aiSettings.provider === "gemini" ? "Gemini" : aiSettings.provider === "openrouter" ? "OpenRouter" : "OpenAI"}</span>
            </button>
            <input
              type="text"
              placeholder={isAiGenerating ? "Generating..." : "Ask anything (e.g. 'table', 'equation', 'fix syntax', 'figure')"}
              value={chatPrompt}
              onChange={(e) => setChatPrompt(e.target.value)}
              disabled={isAiGenerating}
              className="w-full bg-transparent text-xs text-zinc-200 placeholder:text-zinc-500 outline-none pr-3 disabled:opacity-50"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsAiSettingsOpen(true)}
                title="AI Key & Provider Settings"
                className="text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer p-1"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                type="submit"
                disabled={isAiGenerating}
                style={
                  !isAiGenerating
                    ? {
                      backgroundColor: isLightTheme ? "#18181b" : "#ffffff",
                      color: isLightTheme ? "#fafaf8" : "#000000",
                    }
                    : undefined
                }
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer shadow-sm ${isAiGenerating
                  ? "bg-[#181818] border border-white/10 text-white cursor-wait"
                  : "hover:opacity-90"
                  }`}
              >
                {isAiGenerating ? (
                  <PixelLoader size={3} />
                ) : (
                  <ArrowUp className="w-4 h-4" />
                )}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Right Resize Handle (between Editor and PDF Preview) */}
      <div
        onMouseDown={startResizingPdf}
        onDoubleClick={resetPdfWidth}
        className={`w-1.5 -ml-1 cursor-col-resize hover:bg-white/20 active:bg-white/40 transition-colors z-20 shrink-0 relative ${isResizingPdf ? "bg-white/30" : "bg-transparent"
          }`}
        title="Drag to resize PDF preview (double-click to reset)"
      >
        <div className="absolute inset-y-0 -left-1 -right-1" />
      </div>

      {/* ── 3. Right Pane: PDF Preview / Document Viewer ── */}
      <section
        style={{
          width: `${pdfWidth}px`,
          backgroundColor: isLightTheme ? "#f4f5f1" : "#161619",
        }}
        className="flex flex-col bg-[#161619] overflow-hidden shrink-0 min-w-[260px]"
      >
        {/* Preview Header */}
        <div
          style={{ backgroundColor: isLightTheme ? "#f4f5f1" : "#17171b" }}
          className="h-9 px-3 flex items-center justify-between border-b border-white/[0.08] shrink-0 bg-[#17171b]"
        >
          {/* Split Recompile Button + Dropdown */}
          <div ref={recompileMenuRef} className="relative">
            <div className="flex items-center rounded-full border border-white/10 bg-[#1e1e1e] shadow-sm overflow-hidden">
              <button
                type="button"
                onClick={() => handleRecompile()}
                disabled={isCompiling}
                style={{ paddingLeft: "12px", paddingRight: "12px", paddingTop: "5px", paddingBottom: "5px" }}
                className="flex items-center gap-2 hover:bg-[#282828] text-zinc-200 text-xs transition-colors cursor-pointer disabled:opacity-70"
                title="Recompile (Ctrl+S)"
              >
                {isCompiling ? (
                  <RotateCw className="w-3.5 h-3.5 text-zinc-400 animate-spin shrink-0" />
                ) : compileStatus === "error" ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                ) : (
                  <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.5] shrink-0" />
                )}
                <span>
                  {isCompiling
                    ? "Compiling..."
                    : compileStatus === "error"
                      ? "Error"
                      : "Recompile"}
                </span>
              </button>
              <div className="w-px h-4 bg-white/10 shrink-0" />
              <button
                type="button"
                onClick={() => setShowRecompileMenu((prev) => !prev)}
                style={{ paddingLeft: "9px", paddingRight: "11px", paddingTop: "5px", paddingBottom: "5px" }}
                className={`hover:bg-[#282828] text-zinc-400 hover:text-white transition-colors cursor-pointer flex items-center justify-center ${showRecompileMenu ? "bg-[#282828] text-white" : ""
                  }`}
                title="Compiler options"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {showRecompileMenu && (
              <div
                style={{ width: "276px", padding: "10px", backgroundColor: "#181818" }}
                className="absolute left-0 top-full mt-2 rounded-2xl bg-[#181818] border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.85)] z-50 text-[12.5px] text-zinc-200 flex flex-col gap-0.5 animate-in fade-in zoom-in-95 duration-100"
              >
                {/* Auto compile */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoCompile;
                    setAutoCompile(next);
                    localStorage.setItem("coral_auto_compile", String(next));
                    setShowRecompileMenu(false);
                    if (next) handleRecompile();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-4 h-4 flex items-center justify-center shrink-0">
                      {autoCompile && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                    </span>
                    <span className="font-medium">Auto compile</span>
                  </div>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${autoCompile
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-white/5 text-zinc-500"
                      }`}
                  >
                    {autoCompile ? "On" : "Off"}
                  </span>
                </button>

                <div className="h-px bg-white/[0.07] my-1.5 mx-1" />
                <div className="px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Speed
                </div>

                {/* Skip images (draft mode) */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !draftMode;
                    setDraftMode(next);
                    localStorage.setItem("coral_draft_mode", String(next));
                    setShowRecompileMenu(false);
                    handleRecompile({ draftModeOverride: next });
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer flex items-center gap-3"
                >
                  <span className="w-4 h-4 flex items-center justify-center shrink-0">
                    {draftMode && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </span>
                  <span>Skip images (draft mode)</span>
                </button>

                <div className="h-px bg-white/[0.07] my-1.5 mx-1" />
                <div className="px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  On error
                </div>

                {/* Stop on first error */}
                <button
                  type="button"
                  onClick={() => {
                    setStopOnFirstError(true);
                    localStorage.setItem("coral_stop_on_error", "true");
                    setShowRecompileMenu(false);
                    handleRecompile({ stopOnErrorOverride: true });
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer flex items-center gap-3"
                >
                  <span className="w-4 h-4 flex items-center justify-center shrink-0">
                    {stopOnFirstError && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </span>
                  <span>Stop on first error</span>
                </button>

                {/* Try to compile despite errors */}
                <button
                  type="button"
                  onClick={() => {
                    setStopOnFirstError(false);
                    localStorage.setItem("coral_stop_on_error", "false");
                    setShowRecompileMenu(false);
                    handleRecompile({ stopOnErrorOverride: false });
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer flex items-center gap-3"
                >
                  <span className="w-4 h-4 flex items-center justify-center shrink-0">
                    {!stopOnFirstError && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </span>
                  <span>Try to compile despite errors</span>
                </button>

                <div className="h-px bg-white/[0.07] my-1.5 mx-1" />

                {/* Recompile from scratch */}
                <button
                  type="button"
                  onClick={() => {
                    setShowRecompileMenu(false);
                    handleRecompile({ cleanBuild: true });
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer flex items-center gap-3 text-zinc-200 hover:text-white"
                >
                  <span className="w-4 h-4 flex items-center justify-center shrink-0">
                    <RotateCw className="w-3.5 h-3.5 text-zinc-400" />
                  </span>
                  <span>Recompile from scratch</span>
                </button>
              </div>
            )}
          </div>

          {/* Right Preview Controls */}
          <div className="flex items-center gap-3 text-zinc-400">
            <button
              onClick={() => {
                setZoomLevel((prev) => (prev === 100 ? 125 : prev === 125 ? 75 : 100));
              }}
              className="flex items-center gap-1 text-xs hover:text-white transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{zoomLevel}%</span>
              <ChevronDown className="w-3 h-3 text-zinc-500" />
            </button>
            <button
              onClick={handleDownloadPdf}
              title="Download compiled PDF"
              className="hover:text-white transition-colors cursor-pointer p-1"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleExportDocx}
              title="Export as Word (.docx)"
              className="hover:text-white transition-colors cursor-pointer p-1"
            >
              <FileText className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleExportZip}
              title="Export project as ZIP"
              className="hover:text-white transition-colors cursor-pointer p-1"
            >
              <Archive className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setShowLogDrawer(!showLogDrawer)}
              title="Show build logs"
              className="hover:text-white transition-colors cursor-pointer p-1"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* PDF Document Canvas View */}
        <div
          style={{
            backgroundColor: isLightTheme ? "#eaede6" : "#151518",
          }}
          className="flex-1 overflow-auto p-4 flex items-center justify-center coral-pdf-canvas relative select-text"
        >
          {pdfPages.length > 0 ? (
            /* Multi-Page Rendered Canvas View */
            <div className="w-full h-full overflow-y-auto custom-scrollbar flex flex-col items-center gap-6 py-6 px-4">
              {pdfPages.map((pageBase64, idx) => (
                <div
                  key={idx}
                  className="relative shadow-2xl rounded-[3px] bg-white transition-transform"
                  style={{
                    containerType: "inline-size",
                    width: "min(720px, 100%)",
                    transform: `scale(${zoomLevel / 100})`,
                    transformOrigin: "top center",
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`data:image/jpeg;base64,${pageBase64}`}
                    alt={`Page ${idx + 1}`}
                    className="w-full h-auto block select-none pointer-events-none rounded-[2px]"
                  />
                  {pdfTextPages[idx] && (
                    <div
                      className="pdf-text-layer absolute inset-0 overflow-hidden cursor-text select-text"
                      data-allow-context-menu="true"
                      title="Drag to select text, or double-click to jump to source line"
                    >
                      {pdfTextPages[idx].items.map((item, sIdx) => (
                        <span
                          key={sIdx}
                          onDoubleClick={() =>
                            handlePdfDoubleClick(idx, item.str, item.topPct)
                          }
                          style={{
                            position: "absolute",
                            left: `${item.leftPct}%`,
                            top: `${item.topPct}%`,
                            width: `${item.widthPct}%`,
                            height: `${item.heightPct}%`,
                            fontSize: `${item.fontSizeCqw}cqw`,
                            lineHeight: 1,
                            whiteSpace: "pre",
                          }}
                        >
                          {item.str}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="absolute bottom-2 right-3 text-[10px] text-zinc-400 font-mono bg-white/90 px-1.5 py-0.5 rounded shadow-sm select-none pointer-events-none border border-black/5 z-10">
                    {idx + 1} / {pdfPages.length}
                  </div>
                </div>
              ))}
            </div>
          ) : pdfUrl ? (
            /* Fallback to Blob / Iframe if pages not ready */
            <div
              className="w-full h-full flex items-center justify-center transition-transform"
              style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: "top center" }}
            >
              <iframe
                src={`${pdfUrl}#toolbar=0&navpanes=0&scrollbar=1`}
                className="w-full h-full rounded-[4px] shadow-2xl border-0 bg-white"
                title="Compiled LaTeX Document"
              />
            </div>
          ) : (
            /* Fallback Typeset Paper Sheet */
            <div className="w-[430px] min-h-[580px] bg-white text-black shadow-2xl rounded-[3px] p-12 flex flex-col justify-between font-serif transition-all duration-300">
              <div>
                <div className="text-center pt-8 space-y-2">
                  <h1 className="text-lg font-normal tracking-wide text-zinc-900">
                    {docTitle}
                  </h1>
                  <p className="text-[12px] text-zinc-700">{docAuthor}</p>
                  <p className="text-[10px] text-zinc-500">
                    {new Date().toLocaleDateString("en-US", {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                </div>

                <div className="mt-10">
                  <h2 className="text-[13px] font-bold text-zinc-900">
                    1 Introduction
                  </h2>
                  <p className="text-[11px] leading-relaxed text-zinc-700 mt-2">
                    Welcome to Coral. Press Ctrl+S to compile your LaTeX document with pdflatex.
                  </p>
                </div>
              </div>

              <div className="text-center text-[10px] text-zinc-500 pb-2">
                1
              </div>
            </div>
          )}

          {/* Floating Bottom Navigator: Recompile, Undo, Go to PDF */}
          <div className="absolute bottom-5 inset-x-0 flex items-center justify-center pointer-events-none">
            <div className="pointer-events-auto rounded-full bg-[#181818]/95 backdrop-blur border border-white/10 px-4 py-2 flex items-center gap-4 text-xs text-zinc-300 shadow-2xl">
              <button
                onClick={() => handleRecompile()}
                className="hover:text-white transition-colors cursor-pointer"
                title="Recompile (Ctrl+S)"
              >
                <RotateCw
                  className={`w-3.5 h-3.5 ${isCompiling ? "animate-spin text-white" : ""
                    }`}
                />
              </button>
              <button
                onClick={() => {
                  if (editorRef.current) {
                    editorRef.current.trigger("keyboard", "undo", null);
                  }
                }}
                className="hover:text-white transition-colors cursor-pointer"
                title="Undo (Ctrl+Z)"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <div className="h-3 w-px bg-white/10" />
              <button
                onClick={handleDownloadPdf}
                className="flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5 text-zinc-500" />
                <span className="font-medium text-zinc-200">Go to PDF</span>
                <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
              </button>
            </div>
          </div>
        </div>
      </section>



      {/* ── Custom Delete Confirmation Popup ── */}
      {fileToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.75)", backdropFilter: "blur(4px)" }}
          onClick={() => {
            setFileToDelete(null);
            setDeleteIsFolder(false);
          }}
        >
          <div
            style={{
              width: "410px",
              maxWidth: "92vw",
              backgroundColor: "#181818",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: "24px",
              padding: "24px",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.8)",
              userSelect: "text",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top row: Badge + Title & Description */}
            <div style={{ display: "flex", gap: "16px", alignItems: "flex-start" }}>
              <div
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "9999px",
                  backgroundColor: "rgba(239, 68, 68, 0.12)",
                  border: "1px solid rgba(239, 68, 68, 0.25)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  marginTop: "1px",
                }}
              >
                <Trash2 style={{ width: "20px", height: "20px", color: "#f87171" }} />
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, color: "#ffffff", letterSpacing: "-0.01em" }}>
                  {deleteIsFolder ? "Delete Folder" : "Delete File"}
                </h3>
                <p style={{ margin: "6px 0 0 0", fontSize: "12.5px", lineHeight: "19px", color: "#a1a1aa" }}>
                  Are you sure you want to permanently delete{" "}
                  <span style={{ color: "#ffffff", fontFamily: "monospace", fontWeight: 600 }}>
                    {fileToDelete}
                  </span>
                  {deleteIsFolder ? " and all files inside it" : ""}? This action cannot be undone.
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "10px",
                marginTop: "22px",
                paddingTop: "16px",
                borderTop: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setFileToDelete(null);
                  setDeleteIsFolder(false);
                }}
                style={{
                  padding: "8px 20px",
                  borderRadius: "9999px",
                  fontSize: "12px",
                  fontWeight: 500,
                  color: "#d4d4d8",
                  backgroundColor: "#27272a",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                  cursor: "pointer",
                  transition: "background-color 0.15s ease",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                autoFocus
                onClick={confirmDeleteFile}
                style={{
                  padding: "8px 20px",
                  borderRadius: "9999px",
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#ffffff",
                  backgroundColor: "#dc2626",
                  border: "none",
                  cursor: "pointer",
                  boxShadow: "0 2px 6px rgba(220, 38, 38, 0.35)",
                  transition: "opacity 0.15s ease",
                }}
              >
                Delete File
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Tools & Settings ── */}
      {showToolsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.75)", backdropFilter: "blur(4px)" }}
          onClick={() => setShowToolsModal(false)}
        >
          <div
            style={{
              width: "430px",
              maxWidth: "92vw",
              backgroundColor: isLightTheme ? "#fafbf8" : "#181818",
              border: isLightTheme ? "1px solid rgba(28, 30, 27, 0.1)" : "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: "26px",
              padding: "26px",
              boxShadow: isLightTheme ? "0 20px 50px -12px rgba(0, 0, 0, 0.18)" : "0 25px 60px -15px rgba(0, 0, 0, 0.85)",
              userSelect: "text",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div
                  style={{
                    width: "32px",
                    height: "32px",
                    borderRadius: "9999px",
                    backgroundColor: isLightTheme ? "rgba(24, 24, 27, 0.06)" : "rgba(255, 255, 255, 0.06)",
                    border: isLightTheme ? "1px solid rgba(24, 24, 27, 0.1)" : "1px solid rgba(255, 255, 255, 0.1)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Grid style={{ width: "15px", height: "15px", color: isLightTheme ? "#27272a" : "#e4e4e7" }} />
                </div>
                <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, color: isLightTheme ? "#18181b" : "#ffffff", letterSpacing: "-0.01em" }}>
                  Compiler & Workspace Tools
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowToolsModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white transition-colors cursor-pointer"
                style={{ backgroundColor: isLightTheme ? "rgba(24, 24, 27, 0.05)" : "rgba(255, 255, 255, 0.05)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* LaTeX Engine Selection */}
            <div style={{ marginTop: "22px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: 500,
                  color: "#a1a1aa",
                  marginBottom: "8px",
                }}
              >
                LaTeX Engine
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
                {["pdflatex", "xelatex", "lualatex"].map((engine) => {
                  const isSelected = selectedEngine === engine;
                  return (
                    <button
                      key={engine}
                      type="button"
                      onClick={() => setSelectedEngine(engine)}
                      style={{
                        padding: "10px 0",
                        borderRadius: "14px",
                        fontFamily: "monospace",
                        fontSize: "12px",
                        fontWeight: isSelected ? 600 : 400,
                        textAlign: "center",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                        backgroundColor: isSelected ? "#0a2540" : "#222222",
                        border: isSelected ? "1px solid #174678" : "1px solid rgba(255, 255, 255, 0.06)",
                        color: isSelected ? "#38bdf8" : "#d4d4d8",
                        boxShadow: isSelected ? "0 2px 8px rgba(10, 37, 64, 0.5)" : "none",
                      }}
                    >
                      {engine}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Document Stats Box */}
            <div style={{ marginTop: "20px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: 500,
                  color: "#a1a1aa",
                  marginBottom: "8px",
                }}
              >
                Document Stats
              </label>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, 1fr)",
                  gap: "10px",
                  backgroundColor: isLightTheme ? "#f2f3ef" : "#121212",
                  border: isLightTheme ? "1px solid rgba(28, 30, 27, 0.09)" : "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: "16px",
                  padding: "14px 16px",
                  textAlign: "center",
                  fontFamily: "monospace",
                }}
              >
                <div>
                  <div style={{ color: isLightTheme ? "#52525b" : "#71717a", fontSize: "10px", letterSpacing: "0.06em" }}>LINES</div>
                  <div style={{ color: isLightTheme ? "#18181b" : "#ffffff", fontSize: "16px", fontWeight: 700, marginTop: "2px" }}>
                    {latexCode.split("\n").length}
                  </div>
                </div>
                <div>
                  <div style={{ color: isLightTheme ? "#52525b" : "#71717a", fontSize: "10px", letterSpacing: "0.06em" }}>WORDS</div>
                  <div style={{ color: isLightTheme ? "#18181b" : "#ffffff", fontSize: "16px", fontWeight: 700, marginTop: "2px" }}>
                    {latexCode.trim().split(/\s+/).filter(Boolean).length}
                  </div>
                </div>
                <div>
                  <div style={{ color: isLightTheme ? "#52525b" : "#71717a", fontSize: "10px", letterSpacing: "0.06em" }}>CHARS</div>
                  <div style={{ color: isLightTheme ? "#18181b" : "#ffffff", fontSize: "16px", fontWeight: 700, marginTop: "2px" }}>
                    {latexCode.length}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: "24px",
                paddingTop: "16px",
                borderTop: isLightTheme ? "1px solid rgba(24, 24, 27, 0.09)" : "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setShowLogDrawer(true);
                  setShowToolsModal(false);
                }}
                className="hover:text-white transition-colors cursor-pointer"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  color: isLightTheme ? "#52525b" : "#a1a1aa",
                  fontSize: "12px",
                  background: "transparent",
                  border: "none",
                  padding: "6px 10px",
                  borderRadius: "9999px",
                }}
              >
                <Terminal style={{ width: "14px", height: "14px" }} />
                <span>Open Raw Log</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowToolsModal(false);
                  handleRecompile();
                }}
                style={{
                  padding: "8px 22px",
                  borderRadius: "9999px",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  backgroundColor: isLightTheme ? "#18181b" : "#ffffff",
                  color: isLightTheme ? "#fafaf8" : "#000000",
                  border: "none",
                  cursor: "pointer",
                  boxShadow: isLightTheme ? "0 2px 8px rgba(0, 0, 0, 0.12)" : "0 2px 8px rgba(255, 255, 255, 0.15)",
                  transition: "background-color 0.15s ease",
                }}
              >
                Apply & Recompile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Assistant Setup Dialog */}
      <AiSettingsDialog
        isOpen={isAiSettingsOpen}
        onClose={() => setIsAiSettingsOpen(false)}
        onSaved={(saved) => setAiSettings(saved)}
      />

      {/* Clear AI Conversation History Confirmation Popup */}
      {showClearChatsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setShowClearChatsModal(false)}
        >
          <div
            className="w-[410px] max-w-[92vw] bg-[#181818] border border-white/10 rounded-3xl p-6 shadow-2xl select-text flex flex-col gap-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex gap-4 items-start">
              <div className="w-10 h-10 rounded-full bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0 mt-0.5">
                <Trash2 className="w-5 h-5 text-rose-400" />
              </div>
              <div className="flex-1">
                <h3 className="text-[15px] font-semibold text-white tracking-tight">
                  Clear Conversation History?
                </h3>
                <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                  Are you sure you want to clear all AI chat history for{" "}
                  <span className="text-white font-medium">&ldquo;{project.title}&rdquo;</span>?
                  This will remove all generated prompts, snippets, and explanations. This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-white/5">
              <button
                type="button"
                onClick={() => setShowClearChatsModal(false)}
                className="px-4 py-2 rounded-full border border-white/10 hover:bg-white/5 text-zinc-300 text-xs font-medium transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  saveChatMessages([]);
                  setAiResponse(null);
                  setAiError(null);
                  setShowClearChatsModal(false);
                }}
                className="px-5 py-2 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold transition-colors cursor-pointer shadow-sm"
              >
                Clear History
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Rule-Based LaTeX-Safe Paraphraser Modal */}
      {isParaphraserOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm animate-in fade-in duration-150"
          style={{
            padding: "16px",
            backgroundColor: isLightTheme ? "rgba(24, 24, 27, 0.35)" : "rgba(0, 0, 0, 0.72)",
          }}
          onClick={() => setIsParaphraserOpen(false)}
        >
          <div
            className="select-text flex flex-col overflow-hidden shadow-2xl"
            style={{
              width: "760px",
              maxWidth: "calc(100vw - 32px)",
              maxHeight: "calc(100vh - 32px)",
              borderRadius: "20px",
              backgroundColor: isLightTheme ? "#fafbf8" : "#181818",
              border: isLightTheme ? "1px solid rgba(28, 30, 27, 0.12)" : "1px solid rgba(255, 255, 255, 0.1)",
              color: isLightTheme ? "#1c1e1b" : "#f4f4f5",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between"
              style={{
                padding: "18px 24px",
                gap: "14px",
                borderBottom: isLightTheme ? "1px solid rgba(24, 24, 27, 0.1)" : "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <div className="flex items-center min-w-0" style={{ gap: "12px" }}>
                <div
                  className="flex items-center justify-center shrink-0"
                  style={{
                    width: "34px",
                    height: "34px",
                    borderRadius: "10px",
                    backgroundColor: isLightTheme ? "#eaede6" : "#242424",
                    border: isLightTheme ? "1px solid rgba(28, 30, 27, 0.09)" : "1px solid rgba(255, 255, 255, 0.08)",
                  }}
                >
                  <RefreshCw className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-[14px] font-semibold tracking-tight leading-snug">
                    Rule-Based Paraphraser
                  </h3>
                  <p
                    className="text-[11.5px] leading-snug"
                    style={{
                      marginTop: "2px",
                      color: isLightTheme ? "#52525b" : "#a1a1aa",
                    }}
                  >
                    Offline rewriting that keeps LaTeX math, citations, commands, and comments untouched.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsParaphraserOpen(false)}
                className="flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                style={{
                  width: "30px",
                  height: "30px",
                  borderRadius: "8px",
                  color: isLightTheme ? "#52525b" : "#a1a1aa",
                }}
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Selector & Variant Controls */}
            <div
              className="flex flex-wrap items-center justify-between"
              style={{
                padding: "12px 24px",
                gap: "12px",
                backgroundColor: isLightTheme ? "#f2f3ef" : "#141414",
                borderBottom: isLightTheme ? "1px solid rgba(28, 30, 27, 0.08)" : "1px solid rgba(255, 255, 255, 0.06)",
              }}
            >
              <div
                className="flex flex-wrap items-center"
                style={{
                  gap: "6px",
                }}
              >
                {(
                  [
                    { id: "academic", label: "Academic" },
                    { id: "concise", label: "Concise" },
                    { id: "formal", label: "Formal" },
                    { id: "standard", label: "Standard" },
                  ] as const
                ).map((m) => {
                  const active = paraphraseMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setParaphraseMode(m.id);
                        setParaphraseVariant(0);
                      }}
                      className="text-[12px] font-medium cursor-pointer transition-all"
                      style={{
                        padding: "6px 13px",
                        borderRadius: "8px",
                        backgroundColor: active
                          ? isLightTheme
                            ? "#18181b"
                            : "#ffffff"
                          : isLightTheme
                            ? "rgba(24, 24, 27, 0.06)"
                            : "rgba(255, 255, 255, 0.06)",
                        color: active
                          ? isLightTheme
                            ? "#fafaf8"
                            : "#09090b"
                          : isLightTheme
                            ? "#3f3f46"
                            : "#d4d4d8",
                      }}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setParaphraseVariant((v) => v + 1)}
                disabled={!paraphraseInput.trim()}
                className="text-[12px] font-medium flex items-center cursor-pointer disabled:opacity-40 transition-colors"
                style={{
                  padding: "6px 13px",
                  borderRadius: "8px",
                  gap: "6px",
                  backgroundColor: isLightTheme ? "#ffffff" : "#222222",
                  border: isLightTheme ? "1px solid rgba(28, 30, 27, 0.12)" : "1px solid rgba(255, 255, 255, 0.12)",
                  color: isLightTheme ? "#1c1e1b" : "#e4e4e7",
                }}
                title="Cycle rule variants for alternative phrasing"
              >
                <RotateCw className="w-3 h-3" />
                <span>Next Variant #{paraphraseVariant + 1}</span>
              </button>
            </div>

            {/* Source Input & Paraphrased Output */}
            <div
              className="grid grid-cols-1 md:grid-cols-2 overflow-y-auto"
              style={{
                padding: "20px 24px",
                gap: "18px",
              }}
            >
              <div className="flex flex-col" style={{ gap: "8px" }}>
                <div className="flex items-center justify-between text-[11.5px] font-medium">
                  <span style={{ color: isLightTheme ? "#52525b" : "#a1a1aa" }}>
                    Original Text
                  </span>
                  <span style={{ color: isLightTheme ? "#71717a" : "#71717a" }}>
                    {paraphraseResult.originalWords} words
                  </span>
                </div>
                <textarea
                  value={paraphraseInput}
                  onChange={(e) => setParaphraseInput(e.target.value)}
                  placeholder="Select text in the editor or paste a LaTeX paragraph here..."
                  rows={8}
                  className="w-full text-[12.5px] leading-relaxed font-mono resize-none focus:outline-none"
                  style={{
                    padding: "12px 14px",
                    borderRadius: "12px",
                    backgroundColor: isLightTheme ? "#ffffff" : "#0e0e0e",
                    border: isLightTheme ? "1px solid rgba(28, 30, 27, 0.1)" : "1px solid rgba(255, 255, 255, 0.08)",
                    color: isLightTheme ? "#1c1e1b" : "#e4e4e7",
                  }}
                />
              </div>

              <div className="flex flex-col" style={{ gap: "8px" }}>
                <div className="flex items-center justify-between text-[11.5px] font-medium">
                  <span style={{ color: isLightTheme ? "#52525b" : "#a1a1aa" }}>
                    Paraphrased Preview
                  </span>
                  <span style={{ color: isLightTheme ? "#15803d" : "#4ade80" }}>
                    {paraphraseResult.paraphrasedWords} words • {paraphraseResult.changesCount} edits
                  </span>
                </div>
                <textarea
                  readOnly
                  value={paraphraseResult.output}
                  placeholder="Paraphrased output appears instantaneously here..."
                  rows={8}
                  className="w-full text-[12.5px] leading-relaxed font-mono resize-none focus:outline-none"
                  style={{
                    padding: "12px 14px",
                    borderRadius: "12px",
                    backgroundColor: isLightTheme ? "#ffffff" : "#111111",
                    border: isLightTheme ? "1px solid rgba(28, 30, 27, 0.1)" : "1px solid rgba(255, 255, 255, 0.1)",
                    color: isLightTheme ? "#1c1e1b" : "#f4f4f5",
                  }}
                />
              </div>
            </div>

            {/* Footer */}
            <div
              className="flex flex-wrap items-center justify-between"
              style={{
                padding: "14px 24px",
                gap: "12px",
                borderTop: isLightTheme ? "1px solid rgba(28, 30, 27, 0.09)" : "1px solid rgba(255, 255, 255, 0.08)",
                backgroundColor: isLightTheme ? "#f2f3ef" : "#141414",
              }}
            >
              <div
                className="text-[11.5px] flex items-center"
                style={{ color: isLightTheme ? "#52525b" : "#a1a1aa" }}
              >
                <span>
                  {paraphraseResult.protectedCount} protected LaTeX{" "}
                  {paraphraseResult.protectedCount === 1 ? "token" : "tokens"}
                  {paraphraseResult.lexiconCount > 0 ? " • WordNet lexicon active" : ""}
                </span>
              </div>

              <div className="flex items-center" style={{ gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => setIsParaphraserOpen(false)}
                  className="text-xs font-medium cursor-pointer transition-colors"
                  style={{
                    padding: "8px 16px",
                    borderRadius: "8px",
                    border: isLightTheme ? "1px solid rgba(24, 24, 27, 0.15)" : "1px solid rgba(255, 255, 255, 0.12)",
                    color: isLightTheme ? "#3f3f46" : "#d4d4d8",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!paraphraseResult.output.trim()}
                  onClick={() => {
                    navigator.clipboard.writeText(paraphraseResult.output);
                    setParaphraseCopied(true);
                    setTimeout(() => setParaphraseCopied(false), 1500);
                  }}
                  className="text-xs font-medium flex items-center cursor-pointer disabled:opacity-40 transition-colors"
                  style={{
                    padding: "8px 16px",
                    borderRadius: "8px",
                    gap: "6px",
                    backgroundColor: isLightTheme ? "#ffffff" : "#222222",
                    border: isLightTheme ? "1px solid rgba(28, 30, 27, 0.12)" : "1px solid rgba(255, 255, 255, 0.12)",
                    color: isLightTheme ? "#1c1e1b" : "#f4f4f5",
                  }}
                >
                  {paraphraseCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                {paraphraseRangeRef.current && (
                  <button
                    type="button"
                    disabled={!paraphraseResult.output.trim()}
                    onClick={() => applyParaphrasedText(paraphraseResult.output)}
                    className="text-xs font-semibold cursor-pointer disabled:opacity-40 transition-colors shadow-sm"
                    style={{
                      padding: "8px 18px",
                      borderRadius: "8px",
                      backgroundColor: isLightTheme ? "#18181b" : "#ffffff",
                      color: isLightTheme ? "#fafaf8" : "#09090b",
                    }}
                  >
                    Replace in Editor
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Download Success Popup (PDF / ZIP) */}
      {downloadPopup && (
        <div
          className="fixed z-50 flex items-start shadow-2xl animate-in fade-in duration-150"
          style={{
            bottom: "20px",
            right: "20px",
            maxWidth: "360px",
            padding: "14px 16px",
            gap: "12px",
            borderRadius: "14px",
            backgroundColor: isLightTheme ? "#fafbf8" : "#181818",
            border: isLightTheme ? "1px solid rgba(28, 30, 27, 0.12)" : "1px solid rgba(255, 255, 255, 0.12)",
            color: isLightTheme ? "#1c1e1b" : "#f4f4f5",
          }}
        >
          <div
            className="flex items-center justify-center shrink-0"
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "9999px",
              backgroundColor: isLightTheme ? "rgba(21, 128, 61, 0.12)" : "rgba(74, 222, 128, 0.15)",
              color: isLightTheme ? "#15803d" : "#4ade80",
            }}
          >
            <Check className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold leading-tight">
              {downloadPopup.type === "PDF"
                ? "PDF Downloaded"
                : downloadPopup.type === "DOCX"
                  ? "DOCX Exported"
                  : "ZIP Exported"}
            </div>
            <div
              className="text-[12px] font-medium truncate"
              style={{
                marginTop: "3px",
                color: isLightTheme ? "#27272a" : "#e4e4e7",
              }}
              title={downloadPopup.fileName}
            >
              {downloadPopup.fileName}
            </div>
            <div
              className="text-[11px]"
              style={{
                marginTop: "2px",
                color: isLightTheme ? "#52525b" : "#a1a1aa",
              }}
            >
              {downloadPopup.details}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDownloadPopup(null)}
            className="flex items-center justify-center shrink-0 cursor-pointer"
            style={{
              width: "24px",
              height: "24px",
              borderRadius: "6px",
              color: isLightTheme ? "#52525b" : "#a1a1aa",
            }}
            title="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Git & GitHub Modals */}
      <GitHubSettingsModal
        isOpen={showGitSettingsModal}
        onClose={() => setShowGitSettingsModal(false)}
        onUpdated={(user) => setGhUser(user)}
      />
      <PublishGitHubModal
        isOpen={showPublishGitHubModal}
        defaultRepoName={project.title}
        currentRemoteUrl={gitStatus?.remote_url ?? null}
        onClose={() => setShowPublishGitHubModal(false)}
        onPublishNewRepo={handlePublishNewGitHubRepo}
        onLinkRemoteUrl={handleLinkRemoteUrl}
        onOpenSettings={() => setShowGitSettingsModal(true)}
      />
      <GitDiffModal
        isOpen={diffModalState.isOpen}
        filePath={diffModalState.filePath}
        diffText={diffModalState.diffText}
        onClose={() => setDiffModalState((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Dragging Overlay to prevent iframes/monaco/canvas from stealing mouse events */}
      {(isResizingSidebar || isResizingPdf || isResizingFiles || isResizingLogDrawer || isResizingSnippet) && (
        <div
          className={`fixed inset-0 z-50 ${isResizingFiles || isResizingLogDrawer || isResizingSnippet
            ? "cursor-row-resize"
            : "cursor-col-resize"
            } select-none pointer-events-auto bg-transparent`}
        />
      )}
    </div>
  );
}
