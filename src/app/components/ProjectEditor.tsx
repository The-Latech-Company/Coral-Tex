"use client";

import React, { useState, useEffect, useRef } from "react";
import Editor, { OnMount, BeforeMount } from "@monaco-editor/react";
import { idbGet, idbSet, idbDelete } from "@/lib/storage";
import {
  ChevronDown,
  ChevronsUpDown,
  Search,
  Plus,
  Check,
  RotateCw,
  Undo2,
  ChevronLeft,
  ChevronRight,
  Maximize2,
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
} from "lucide-react";
import AiSettingsDialog from "./AiSettingsDialog";
import TreeView from "./TreeView";
import {
  AiSettings,
  ChatMessage,
  getAiSettings,
  getActiveApiKey,
  getActiveModel,
  executeAiCompletion,
  extractLatexSnippet,
} from "@/lib/ai";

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

function buildFileTree(files: ProjectFile[]): FileTreeNode[] {
  const root: FileTreeNode[] = [];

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
Welcome to Helix LaTeX Studio. This workspace is powered by a VS Code-grade editor with real-time compilation, full syntax highlighting, bracket colorization, and smart error diagnostics.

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
  const [activeTab, setActiveTab] = useState<"files" | "chats">("files");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isOutlineOpen, setIsOutlineOpen] = useState(true);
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
      const saved = localStorage.getItem("helix_default_engine");
      if (saved) return saved;
    }
    return "pdflatex";
  });
  const [editorFontSize, setEditorFontSize] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("helix_editor_font_size");
      if (saved) return Number(saved) || 13;
    }
    return 13;
  });
  const [editorWordWrap, setEditorWordWrap] = useState<"on" | "off">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("helix_editor_word_wrap");
      if (saved === "false") return "off";
    }
    return "on";
  });
  const [zoomLevel, setZoomLevel] = useState<number>(100);

  // AI Assistant states
  const [isAiSettingsOpen, setIsAiSettingsOpen] = useState(false);
  const [isAiGenerating, setIsAiGenerating] = useState(false);
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiCopied, setAiCopied] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => getAiSettings());
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [activeOverlayMessage, setActiveOverlayMessage] = useState<ChatMessage | null>(null);

  // File management
  const storageKey = `helix_project_files_${project.id}`;
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [isFilesLoaded, setIsFilesLoaded] = useState(false);
  const [activeFileName, setActiveFileName] = useState<string>("");
  const [isCreatingFile, setIsCreatingFile] = useState(false);
  const [isSearchingFiles, setIsSearchingFiles] = useState(false);
  const [newFileNameInput, setNewFileNameInput] = useState("");
  const [fileFilter, setFileFilter] = useState("");
  const [fileToDelete, setFileToDelete] = useState<string | null>(null);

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
            name === ".gitignore" ||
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

    idbGet<string[]>(`helix_project_pages_${project.id}`).then((savedPages) => {
      if (!isCancelled && savedPages && savedPages.length > 0) {
        setPdfPages(savedPages);
      }
    });

    idbGet<string>(`helix_project_pdf_${project.id}`).then((savedPdf) => {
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

    idbGet<ChatMessage[]>(`helix_project_chats_${project.id}`).then((savedChats) => {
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
    idbSet(`helix_project_chats_${project.id}`, newChats);
  };

  // Monaco editor instance refs
  const editorRef = useRef<any>(null);
  const monacoRef = useRef<any>(null);

  // Active file content
  const activeFile = files.find((f) => f.name === activeFileName) || files[0];
  const latexCode = activeFile ? activeFile.content : "";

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
    const raw = newFileNameInput.trim();
    if (!raw) {
      setIsCreatingFile(false);
      return;
    }
    const name = raw.includes(".") ? raw : `${raw}.tex`;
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

  // Request delete file confirmation
  const requestDeleteFile = (fileName: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (fileName === "main.tex") return;
    setFileToDelete(fileName);
  };

  // Confirm and execute delete
  const confirmDeleteFile = () => {
    if (!fileToDelete) return;
    const target = fileToDelete;
    const nextFiles = files.filter((f) => f.name !== target);
    setFiles(nextFiles);
    idbSet(storageKey, nextFiles);
    if (activeFileName === target) {
      setActiveFileName(nextFiles[0]?.name || "");
    }
    setFileToDelete(null);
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

  const mainFile = findRootTexDocument(files, activeFileName) || files[0];

  // Document metadata parsed for preview fallback
  const titleMatch = (mainFile ? mainFile.content : latexCode).match(/\\title\{([^}]+)\}/);
  const docTitle = titleMatch ? titleMatch[1] : project.title || "Untitled";

  const authorMatch = (mainFile ? mainFile.content : latexCode).match(/\\author\{([^}]+)\}/);
  const docAuthor = authorMatch ? authorMatch[1] : "Author Name";

  // Compile LaTeX via Tauri Native Backend (MiKTeX/TeX Live)
  const handleRecompile = async (targetFiles?: ProjectFile[] | any) => {
    const currentFiles = Array.isArray(targetFiles) ? targetFiles : files;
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
        });

        setCompileLogs(result.logs || "");

        if (result.pages_base64 && result.pages_base64.length > 0) {
          setPdfPages(result.pages_base64);
          idbSet(`helix_project_pages_${project.id}`, result.pages_base64);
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
          idbSet(`helix_project_pdf_${project.id}`, result.pdf_base64);
        }

        if (result.thumb_base64) {
          const thumbUrl = `data:image/png;base64,${result.thumb_base64}`;
          idbSet(`helix_project_thumb_${project.id}`, thumbUrl);
        }

        if (result.success) {
          setCompileStatus("success");
          setErrorLine(null);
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

  // Download compiled PDF
  const handleDownloadPdf = () => {
    if (!pdfUrl) {
      alert("No compiled PDF available to download yet. Try compiling with Ctrl+S first.");
      return;
    }
    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = `${project.title || "helix-document"}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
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
        const updated = `${before.trimEnd()}\n\n% Added by Helix AI\n${snippet}\n\n${after}`;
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
      editorRef.current.executeEdits("helix-ai", [
        {
          range: selection,
          text: snippet,
          forceMoveMarkers: true,
        },
      ]);
    } else {
      const position = editorRef.current.getPosition();
      editorRef.current.executeEdits("helix-ai", [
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

  // Configure Monaco Theme & Syntax Provider before mounting
  const handleEditorWillMount: BeforeMount = (monaco) => {
    monacoRef.current = monaco;

    // Register LaTeX language if needed
    monaco.languages.register({ id: "latex" });

    // Custom monarch tokens provider matching the reference styling
    monaco.languages.setMonarchTokensProvider("latex", {
      tokenizer: {
        root: [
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

    // Custom theme "helix-dark" (VS Code dark palette tuned to #0e0e0e)
    monaco.editor.defineTheme("helix-dark", {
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
  };

  // Configure Monaco Editor once mounted
  const handleEditorDidMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    // Attach Ctrl+S shortcut to compile
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      handleRecompile();
    });

    // Focus editor
    editor.focus();
  };

  const filteredFiles = files.filter((f) =>
    f.name.toLowerCase().includes(fileFilter.toLowerCase())
  );

  const treeNodes = React.useMemo(() => {
    return buildFileTree(filteredFiles);
  }, [filteredFiles]);

  return (
    <div className="flex flex-1 w-full h-full overflow-hidden bg-[#0d0d0d] text-zinc-100 select-none">
      {/* ── 1. Left Sidebar ── */}
      {sidebarOpen && (
        <aside className="w-64 flex flex-col justify-between py-3 px-3 bg-[#0d0d0d] shrink-0 border-r border-white/5">
          <div className="flex flex-col space-y-3">
            {/* Top Header: Logo + Collapse & Back Buttons */}
            <div className="flex items-center justify-between px-1.5 pt-0.5">
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/helixsvg.svg"
                  alt="Helix"
                  className="w-6 h-6 object-contain"
                />
              </div>

              <div className="flex items-center gap-1">
                {/* Round arrow Back to Projects button */}
                <button
                  onClick={onBack}
                  title="Back to Projects"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                {/* Sidebar Collapse Button */}
                <button
                  onClick={() => setSidebarOpen(false)}
                  title="Collapse Sidebar"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <SidebarToggleIcon className="w-4 h-4 text-zinc-400" />
                </button>
              </div>
            </div>

            {/* Project Title Dropdown */}
            <button
              onClick={onBack}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/5 text-zinc-200 text-[13px] font-medium transition-colors cursor-pointer w-full text-left"
            >
              <span className="truncate">{project.title || "New Project"}</span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            </button>

            {/* Files / Chats Tab Switcher + Action Icons */}
            <div className="flex items-center justify-between px-2 pt-1 border-b border-white/5 pb-2">
              <div className="flex items-center gap-4 text-xs font-medium">
                <button
                  onClick={() => setActiveTab("files")}
                  className={`pb-0.5 cursor-pointer transition-colors ${
                    activeTab === "files"
                      ? "text-white border-b-2 border-white font-semibold"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  Files
                </button>
                <button
                  onClick={() => setActiveTab("chats")}
                  className={`pb-0.5 cursor-pointer transition-colors ${
                    activeTab === "chats"
                      ? "text-white border-b-2 border-white font-semibold"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  Chats {chatMessages.length > 0 && `(${chatMessages.length})`}
                </button>
              </div>

              <div className="flex items-center gap-2 text-zinc-400">
                {activeTab === "files" ? (
                  <>
                    <button
                      onClick={() => setIsSearchingFiles(!isSearchingFiles)}
                      title="Search files"
                      className={`transition-colors cursor-pointer p-0.5 ${
                        isSearchingFiles ? "text-white" : "hover:text-white"
                      }`}
                    >
                      <Search className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        setActiveTab("files");
                        setIsCreatingFile(true);
                      }}
                      title="New File"
                      className={`transition-colors cursor-pointer p-0.5 ${
                        isCreatingFile ? "text-white" : "hover:text-white"
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  chatMessages.length > 0 && (
                    <button
                      onClick={() => {
                        if (confirm("Clear AI conversation history for this project?")) {
                          saveChatMessages([]);
                        }
                      }}
                      title="Clear chat history"
                      className="transition-colors cursor-pointer p-0.5 text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )
                )}
              </div>
            </div>

            {/* File List or Chat History */}
            {activeTab === "files" ? (
              <div className="space-y-1 pt-1 max-h-[340px] overflow-y-auto custom-scrollbar pr-1">
                {/* Inline Search Bar */}
                {isSearchingFiles && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 mb-1.5 rounded-lg bg-[#181818] border border-white/10 text-xs">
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

                {/* Inline New File Creator Row (No Popup) */}
                {isCreatingFile && (
                  <div className="flex items-center gap-2 px-2.5 py-1.5 mb-1.5 rounded-lg bg-[#1e1e1e] border border-cyan-500/60 shadow-sm text-xs">
                    <FileCode className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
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

                {/* Modern Animated Tree View */}
                <TreeView
                  nodes={treeNodes}
                  selectedId={activeFileName}
                  onSelect={(path) => setActiveFileName(path)}
                  onDelete={(path) => requestDeleteFile(path)}
                />
              </div>
            ) : (
              /* Chats History Tab */
              <div className="space-y-3 pt-1 max-h-[340px] overflow-y-auto custom-scrollbar pr-1">
                {chatMessages.length === 0 ? (
                  <div className="py-6 px-3 text-center flex flex-col items-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/helixsvg.svg"
                      alt="Helix"
                      className="w-6 h-6 mx-auto mb-2 object-contain opacity-40"
                    />
                    <p className="text-xs text-zinc-300 font-medium">No conversation yet</p>
                    <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                      Ask Helix AI to fix compiler errors, format equations, or generate tables.
                    </p>
                    <div className="flex flex-col gap-1.5 w-full mt-3">
                      {compileStatus === "error" && (
                        <button
                          onClick={() => handleAiPromptSubmit(undefined, "Diagnose and fix the current compilation error in this document")}
                          className="text-[11px] text-rose-300 bg-rose-950/30 hover:bg-rose-950/50 border border-rose-800/40 rounded-lg p-2 text-left transition-colors cursor-pointer"
                        >
                          ⚠️ Fix current compilation error
                        </button>
                      )}
                      <button
                        onClick={() => handleAiPromptSubmit(undefined, "Add a formal title, author, and date to the document preamble")}
                        className="text-[11px] text-zinc-300 bg-white/5 hover:bg-white/10 border border-white/5 rounded-lg p-2 text-left transition-colors cursor-pointer"
                      >
                        ✍️ Add title and author to preamble
                      </button>
                      <button
                        onClick={() => handleAiPromptSubmit(undefined, "Create a clean 3-column scientific table with sample data")}
                        className="text-[11px] text-zinc-300 bg-white/5 hover:bg-white/10 border border-white/5 rounded-lg p-2 text-left transition-colors cursor-pointer"
                      >
                        📊 Insert a scientific table
                      </button>
                    </div>
                  </div>
                ) : (
                  chatMessages.map((msg) => {
                    const isUser = msg.role === "user";
                    return (
                      <div
                        key={msg.id}
                        className={`p-2.5 rounded-xl border text-xs leading-relaxed transition-all ${
                          isUser
                            ? "bg-[#161616] border-white/10 text-zinc-200"
                            : "bg-[#111111] border-white/5 text-zinc-300"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] text-zinc-500 mb-1.5 font-mono">
                          <span className={isUser ? "text-zinc-400 font-medium" : "text-emerald-400 font-medium flex items-center gap-1"}>
                            {isUser ? "You" : "Helix AI"}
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
            )}

            {/* Outline Accordion */}
            <div className="pt-2 border-t border-white/5">
              <button
                onClick={() => setIsOutlineOpen(!isOutlineOpen)}
                className="flex items-center justify-between text-xs text-zinc-300 hover:text-white font-medium cursor-pointer w-full px-1 py-1"
              >
                <div className="flex items-center gap-1.5">
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                      isOutlineOpen ? "" : "-rotate-90"
                    }`}
                  />
                  <span>Outline</span>
                </div>
                {outlineItems.length > 0 && (
                  <span className="text-[10px] font-mono text-zinc-400 bg-white/5 px-1.5 py-0.5 rounded-full border border-white/5">
                    {outlineItems.length}
                  </span>
                )}
              </button>
              {isOutlineOpen && (
                <div className="pt-1.5 space-y-0.5 max-h-56 overflow-y-auto custom-scrollbar pr-1 relative">
                  {outlineItems.length > 0 ? (
                    outlineItems.map((item, idx) => {
                      const isPart = item.kind === "part";
                      const isChapter = item.kind === "chapter";
                      const isSection = item.kind === "section";
                      const isSubSection = item.kind === "subsection";
                      const isSubSubSection =
                        item.kind === "subsubsection" || item.kind === "paragraph";

                      const indentPx = isPart
                        ? 2
                        : isChapter
                        ? 4
                        : isSection
                        ? 14
                        : isSubSection
                        ? 24
                        : 34;

                      return (
                        <div
                          key={`outline-${item.id}-${idx}`}
                          onClick={() => jumpToOutlineItem(item)}
                          style={{ paddingLeft: `${indentPx}px` }}
                          className={`group flex items-center justify-between py-1 pr-1.5 rounded-md text-xs cursor-pointer transition-colors ${
                            isPart || isChapter
                              ? "text-zinc-100 font-semibold hover:bg-white/5"
                              : isSection
                              ? "text-zinc-300 font-medium hover:bg-white/5 hover:text-white"
                              : isSubSection
                              ? "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                              : "text-zinc-500 hover:bg-white/5 hover:text-zinc-300"
                          }`}
                          title={`${item.title} (${item.fileName}: line ${item.lineIndex + 1})`}
                        >
                          <div className="flex items-center gap-1.5 truncate">
                            {isPart ? (
                              <span className="text-[8.5px] font-mono px-1 py-0.2 rounded bg-amber-950/70 border border-amber-800/60 text-amber-300 shrink-0 uppercase tracking-wider font-bold">
                                PART
                              </span>
                            ) : isChapter ? (
                              <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-cyan-950/70 border border-cyan-800/60 text-cyan-300 shrink-0 uppercase tracking-wider font-bold">
                                CH
                              </span>
                            ) : isSection ? (
                              <span className="text-zinc-500 font-mono text-[11px] shrink-0 font-bold">
                                §
                              </span>
                            ) : isSubSection ? (
                              <span className="w-1.5 h-1.5 rounded-full bg-zinc-600 group-hover:bg-cyan-400 shrink-0 transition-colors" />
                            ) : (
                              <span className="w-1 h-1 rounded-full bg-zinc-700 shrink-0" />
                            )}
                            <span className="truncate leading-snug">{item.title}</span>
                          </div>

                          <span className="text-[9.5px] font-mono text-zinc-600 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1.5">
                            L{item.lineIndex + 1}
                          </span>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-3 px-2 text-center">
                      <p className="text-xs text-zinc-600 italic">No sections detected</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Section: Sign In + Duplicate Button */}
          <div className="pt-2 border-t border-white/5 flex items-center justify-between">
            <button className="flex items-center gap-2 hover:bg-white/5 px-2 py-1.5 rounded-lg text-zinc-300 transition-colors cursor-pointer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/helixsvg.svg"
                alt="Helix"
                className="w-4 h-4 object-contain opacity-70"
              />
              <span className="text-xs font-normal text-zinc-300">Sign in</span>
              <ChevronsUpDown className="w-3 h-3 text-zinc-500" />
            </button>

            <button
              onClick={() => {
                const dupTitle = `${project.title} (Copy)`;
                alert(`Duplicate created: ${dupTitle}`);
              }}
              className="px-3 py-1 rounded-full bg-[#242424] hover:bg-[#2d2d2d] border border-white/5 text-zinc-300 text-[11px] font-medium transition-colors cursor-pointer"
            >
              Duplicate
            </button>
          </div>
        </aside>
      )}

      {/* ── 2. Center Pane: VS Code-Grade Editor + AI Assistant ── */}
      <section className="flex-1 flex flex-col bg-[#0e0e0e] border-r border-white/5 overflow-hidden min-w-[340px]">
        {/* Editor Top Bar */}
        <div className="h-11 px-4 flex items-center justify-between border-b border-white/5 shrink-0 bg-[#0e0e0e]">
          {/* Active File Tab */}
          <div className="flex items-center gap-2 min-w-0 flex-1 mr-3">
            {!sidebarOpen && (
              <div className="flex items-center gap-1 mr-1 shrink-0">
                <button
                  onClick={onBack}
                  title="Back to Projects"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title="Open Sidebar"
                >
                  <SidebarToggleIcon className="w-4 h-4" />
                </button>
              </div>
            )}
            <div
              className="flex items-center gap-2 px-3 py-1 rounded-md bg-[#202020] border border-white/5 text-xs text-zinc-200 min-w-0 max-w-[180px] sm:max-w-[240px] md:max-w-[300px]"
              title={activeFileName}
            >
              <FileCode className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">{activeFileName}</span>
            </div>
          </div>

          {/* Right Tools & Error Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {compileStatus === "error" && (
              <button
                onClick={() => setShowLogDrawer(!showLogDrawer)}
                className="px-3 py-1 rounded-full bg-[#1e1e1e] hover:bg-[#252525] border border-white/10 text-zinc-200 text-xs flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                title="View compiler log"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>Error {errorLine ? `(line ${errorLine})` : ""}</span>
              </button>
            )}
            <button
              onClick={() => setShowToolsModal(!showToolsModal)}
              className="px-3 py-1 rounded-full bg-[#1e1e1e] hover:bg-[#252525] border border-white/10 text-zinc-300 hover:text-white text-xs font-normal flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
              title="Compiler Settings & Tools"
            >
              <span>Tools</span>
              <Grid className="w-3.5 h-3.5 text-zinc-400" />
            </button>
          </div>
        </div>

        {/* VS Code Monaco Editor Area */}
        <div className="flex-1 w-full h-full overflow-hidden relative">
          <Editor
            height="100%"
            language={activeFileName.endsWith(".bib") ? "bibtex" : "latex"}
            theme="helix-dark"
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
              tabSize: 2,
              padding: { top: 12, bottom: 12 },
            }}
          />
        </div>

        {/* Compiler Log Drawer (if opened) */}
        {showLogDrawer && (
          <div className="h-44 border-t border-white/10 bg-[#121212] flex flex-col shrink-0">
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/5 bg-[#171717] text-xs font-mono">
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
          <div className="mx-3 mb-2 p-3.5 rounded-2xl bg-[#181818] border border-white/10 shadow-2xl flex flex-col gap-2.5 max-h-[380px] transition-all select-text">
            {/* Header */}
            <div className="flex items-center justify-between text-xs pb-1 border-b border-white/5">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-full bg-white/5 flex items-center justify-center p-0.5 border border-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/helixsvg.svg" alt="Helix" className="w-3.5 h-3.5 object-contain opacity-90" />
                </div>
                <span className="font-semibold text-white text-[13px]">Helix AI</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-zinc-300 font-mono">
                  {aiSettings.provider === "gemini" ? "Gemini" : aiSettings.provider === "openrouter" ? "OpenRouter" : "OpenAI"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {aiResponse && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(extractLatexSnippet(aiResponse));
                      setAiCopied(true);
                      setTimeout(() => setAiCopied(false), 2000);
                    }}
                    className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white text-[11px] transition-colors cursor-pointer"
                    title="Copy code"
                  >
                    {aiCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-zinc-400" />}
                    <span>{aiCopied ? "Copied" : "Copy"}</span>
                  </button>
                )}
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
              <div className="flex items-center gap-2.5 py-3 text-xs text-zinc-300">
                <RotateCw className="w-3.5 h-3.5 animate-spin text-zinc-400" />
                <span>Helix AI is crafting your LaTeX code...</span>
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
                  <div className="flex flex-col gap-2 overflow-y-auto custom-scrollbar max-h-[300px] pr-1">
                    {explanation && (
                      <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap select-text">
                        {explanation}
                      </p>
                    )}
                    {snippet && (
                      <div className="rounded-xl bg-[#0c0c0c] border border-white/10 p-3 font-mono text-[11.5px] text-emerald-300/90 overflow-x-auto custom-scrollbar select-text leading-relaxed">
                        <pre>{snippet}</pre>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {isPreambleApplicable(snippet) && (
                        <button
                          type="button"
                          onClick={() => insertAiSnippetIntoEditor(snippet, "preamble")}
                          className="px-3 py-1.5 rounded-full bg-cyan-950/50 hover:bg-cyan-900/60 text-cyan-300 text-xs font-medium transition-colors cursor-pointer border border-cyan-700/50 flex items-center gap-1.5 shadow-sm"
                          title="Safely insert before \begin{document} in preamble"
                        >
                          <ArrowUp className="w-3.5 h-3.5 text-cyan-300" />
                          <span>Insert in Preamble</span>
                        </button>
                      )}
                      {hasEditorSelection() && (
                        <button
                          type="button"
                          onClick={() => insertAiSnippetIntoEditor(snippet, "selection")}
                          className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-zinc-200 text-xs font-medium transition-colors cursor-pointer border border-white/10 flex items-center gap-1.5"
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
        <div className="p-3 bg-gradient-to-t from-[#0e0e0e] via-[#0e0e0e] to-transparent">
          <form
            onSubmit={handleAiPromptSubmit}
            className="rounded-full bg-[#1c1c1c] border border-white/10 px-3 py-1.5 flex items-center justify-between shadow-2xl focus-within:border-white/25 transition-colors"
          >
            <button
              type="button"
              onClick={() => setIsAiSettingsOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 mr-2 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white text-[11px] font-medium transition-colors cursor-pointer shrink-0 border border-white/10"
              title="Configure AI API Key & Provider"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/helixsvg.svg" alt="Helix" className="w-3.5 h-3.5 object-contain opacity-80" />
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
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer shadow-sm ${
                  isAiGenerating
                    ? "bg-zinc-700 text-zinc-300 cursor-not-allowed"
                    : "bg-white hover:bg-zinc-200 text-black"
                }`}
              >
                {isAiGenerating ? (
                  <RotateCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowUp className="w-4 h-4" />
                )}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* ── 3. Right Pane: PDF Preview / Document Viewer ── */}
      <section className="flex-1 flex flex-col bg-[#141414] overflow-hidden min-w-[360px]">
        {/* Preview Header */}
        <div className="h-11 px-4 flex items-center justify-between border-b border-white/5 shrink-0 bg-[#141414]">
          {/* Compiled Status Pill */}
          <button
            onClick={() => handleRecompile()}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-white/10 bg-[#1e1e1e] hover:bg-[#252525] text-zinc-200 text-xs transition-colors cursor-pointer shadow-sm"
          >
            {isCompiling ? (
              <RotateCw className="w-3.5 h-3.5 text-zinc-400 animate-spin" />
            ) : compileStatus === "error" ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.5]" />
            )}
            <span>
              {isCompiling
                ? "Compiling..."
                : compileStatus === "error"
                ? "Error"
                : "Compiled"}
            </span>
            <ChevronDown className="w-3 h-3 text-zinc-400" />
          </button>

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
              onClick={() => setShowLogDrawer(!showLogDrawer)}
              title="Show build logs"
              className="hover:text-white transition-colors cursor-pointer p-1"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* PDF Document Canvas View */}
        <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-[#171717] relative select-text">
          {pdfPages.length > 0 ? (
            /* Multi-Page Rendered Canvas View */
            <div className="w-full h-full overflow-y-auto custom-scrollbar flex flex-col items-center gap-6 py-6 px-4">
              {pdfPages.map((pageBase64, idx) => (
                <div
                  key={idx}
                  className="relative shadow-2xl rounded-[3px] bg-white transition-transform"
                  style={{
                    transform: `scale(${zoomLevel / 100})`,
                    transformOrigin: "top center",
                    maxWidth: "100%",
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`data:image/png;base64,${pageBase64}`}
                    alt={`Page ${idx + 1}`}
                    className="w-full max-w-[720px] h-auto block select-none rounded-[2px]"
                  />
                  <div className="absolute bottom-2 right-3 text-[10px] text-zinc-400 font-mono bg-white/90 px-1.5 py-0.5 rounded shadow-sm select-none border border-black/5">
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
                    Welcome to Helix. Press Ctrl+S to compile your LaTeX document with pdflatex.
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
                  className={`w-3.5 h-3.5 ${
                    isCompiling ? "animate-spin text-white" : ""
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
          onClick={() => setFileToDelete(null)}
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
                  Delete File
                </h3>
                <p style={{ margin: "6px 0 0 0", fontSize: "12.5px", lineHeight: "19px", color: "#a1a1aa" }}>
                  Are you sure you want to permanently delete{" "}
                  <span style={{ color: "#ffffff", fontFamily: "monospace", fontWeight: 600 }}>
                    {fileToDelete}
                  </span>
                  ? This action cannot be undone.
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
                onClick={() => setFileToDelete(null)}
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
              backgroundColor: "#181818",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: "26px",
              padding: "26px",
              boxShadow: "0 25px 60px -15px rgba(0, 0, 0, 0.85)",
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
                    backgroundColor: "rgba(255, 255, 255, 0.06)",
                    border: "1px solid rgba(255, 255, 255, 0.1)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Grid style={{ width: "15px", height: "15px", color: "#e4e4e7" }} />
                </div>
                <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, color: "#ffffff", letterSpacing: "-0.01em" }}>
                  Compiler & Workspace Tools
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowToolsModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white transition-colors cursor-pointer"
                style={{ backgroundColor: "rgba(255, 255, 255, 0.05)" }}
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
                  backgroundColor: "#121212",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: "16px",
                  padding: "14px 16px",
                  textAlign: "center",
                  fontFamily: "monospace",
                }}
              >
                <div>
                  <div style={{ color: "#71717a", fontSize: "10px", letterSpacing: "0.06em" }}>LINES</div>
                  <div style={{ color: "#ffffff", fontSize: "16px", fontWeight: 700, marginTop: "2px" }}>
                    {latexCode.split("\n").length}
                  </div>
                </div>
                <div>
                  <div style={{ color: "#71717a", fontSize: "10px", letterSpacing: "0.06em" }}>WORDS</div>
                  <div style={{ color: "#ffffff", fontSize: "16px", fontWeight: 700, marginTop: "2px" }}>
                    {latexCode.trim().split(/\s+/).filter(Boolean).length}
                  </div>
                </div>
                <div>
                  <div style={{ color: "#71717a", fontSize: "10px", letterSpacing: "0.06em" }}>CHARS</div>
                  <div style={{ color: "#ffffff", fontSize: "16px", fontWeight: 700, marginTop: "2px" }}>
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
                borderTop: "1px solid rgba(255, 255, 255, 0.08)",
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
                  color: "#a1a1aa",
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
                  backgroundColor: "#ffffff",
                  color: "#000000",
                  border: "none",
                  cursor: "pointer",
                  boxShadow: "0 2px 8px rgba(255, 255, 255, 0.15)",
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
    </div>
  );
}
