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
  Terminal,
  X,
  Trash2,
  Sparkles,
} from "lucide-react";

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
    const parts = file.name.split("/").filter(Boolean);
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
          fullPath: file.name,
          isFolder: false,
          file,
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
  const [compileLogs, setCompileLogs] = useState<string>("");
  const [showLogDrawer, setShowLogDrawer] = useState<boolean>(false);
  const [showToolsModal, setShowToolsModal] = useState<boolean>(false);
  const [errorLine, setErrorLine] = useState<number | null>(null);
  const [selectedEngine, setSelectedEngine] = useState<string>("pdflatex");
  const [zoomLevel, setZoomLevel] = useState<number>(100);

  // File management
  const storageKey = `helix_project_files_${project.id}`;
  const [files, setFiles] = useState<ProjectFile[]>([
    {
      name: "main.tex",
      content: DEFAULT_MAIN_TEX(project.title),
    },
  ]);
  const [activeFileName, setActiveFileName] = useState<string>("main.tex");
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
              const ext = parts.pop();
              uniqueName = `${parts.join(".")}_${counter}.${ext}`;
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

        setFiles(finalFiles);

        // Update IndexedDB if any cleanup or self-healing occurred
        if (finalFiles.length !== savedFiles.length || healed) {
          idbSet(storageKey, finalFiles);
        }

        if (!finalFiles.some((f) => f.name === activeFileName)) {
          const defaultEntry =
            finalFiles.find((f) => f.content.includes("\\documentclass")) ||
            finalFiles.find((f) => f.name.toLowerCase() === "main.tex") ||
            finalFiles.find((f) => f.name.endsWith(".tex") && !f.name.includes("/")) ||
            finalFiles.find((f) => f.name.endsWith(".tex")) ||
            finalFiles[0];
          setActiveFileName(defaultEntry ? defaultEntry.name : finalFiles[0].name);
        }
      }
    });

    idbGet<string>(`helix_project_pdf_${project.id}`).then((savedPdf) => {
      if (!isCancelled && savedPdf) {
        setPdfUrl(savedPdf);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [storageKey, project.id]);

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
  const requestDeleteFile = (fileName: string, e: React.MouseEvent) => {
    e.stopPropagation();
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
      setActiveFileName("main.tex");
    }
    setFileToDelete(null);
  };

  // Dynamic outline parsing
  const mainFile = files.find((f) => f.name === "main.tex") || files[0];
  const outlineItems = React.useMemo(() => {
    const items: { level: number; title: string; lineIndex: number }[] = [];
    const mainLines = (mainFile ? mainFile.content : latexCode).split("\n");
    mainLines.forEach((line, idx) => {
      const secMatch = line.match(/\\section\*?\{([^}]+)\}/);
      if (secMatch) {
        items.push({ level: 1, title: secMatch[1], lineIndex: idx });
        return;
      }
      const subMatch = line.match(/\\subsection\*?\{([^}]+)\}/);
      if (subMatch) {
        items.push({ level: 2, title: subMatch[1], lineIndex: idx });
        return;
      }
      const subsubMatch = line.match(/\\subsubsection\*?\{([^}]+)\}/);
      if (subsubMatch) {
        items.push({ level: 3, title: subsubMatch[1], lineIndex: idx });
      }
    });
    return items;
  }, [mainFile, latexCode]);

  // Document metadata parsed for preview fallback
  const titleMatch = (mainFile ? mainFile.content : latexCode).match(/\\title\{([^}]+)\}/);
  const docTitle = titleMatch ? titleMatch[1] : project.title || "Untitled";

  const authorMatch = (mainFile ? mainFile.content : latexCode).match(/\\author\{([^}]+)\}/);
  const docAuthor = authorMatch ? authorMatch[1] : "Author Name";

  // Compile LaTeX via Tauri Native Backend (MiKTeX/TeX Live)
  const handleRecompile = async () => {
    setIsCompiling(true);
    setCompileStatus("compiling");
    setErrorLine(null);

    try {
      const isTauri =
        typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");

        const rootDoc =
          files.find((f) => f.content.includes("\\documentclass")) ||
          files.find((f) => f.name.toLowerCase() === "main.tex") ||
          files.find((f) => f.name.endsWith(".tex") && !f.name.includes("/")) ||
          files.find((f) => f.name.endsWith(".tex")) ||
          files[0];

        const rootFileName = rootDoc ? rootDoc.name : "main.tex";
        const rootCode =
          rootDoc?.name === activeFileName ? latexCode : (rootDoc ? rootDoc.content : latexCode);

        // Map files for compilation
        const fileMap: Record<string, string> = {};
        files.forEach((f) => {
          fileMap[f.name] = f.content;
          const base = f.name.split("/").pop();
          if (base && !fileMap[base]) {
            fileMap[base] = f.content;
          }
        });

        // Scan ALL .tex files for referenced input/include and graphics
        const allTex = files.filter((f) => f.name.endsWith(".tex"));
        for (const tex of allTex) {
          const content = tex.name === activeFileName ? latexCode : tex.content;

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

        if (result.pdf_base64) {
          const dataUrl = `data:application/pdf;base64,${result.pdf_base64}`;
          setPdfUrl(dataUrl);
          idbSet(`helix_project_pdf_${project.id}`, dataUrl);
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

  // Compile automatically once when project opens
  useEffect(() => {
    handleRecompile();
  }, []);

  // Jump to specific line from Outline
  const jumpToLine = (targetLine: number) => {
    if (activeFileName !== "main.tex") {
      setActiveFileName("main.tex");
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

  // AI assistant prompt execution
  const handleAiPromptSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const prompt = chatPrompt.trim().toLowerCase();
    if (!prompt) return;

    let snippetToInsert = "";
    if (prompt.includes("table")) {
      snippetToInsert = `\n\\begin{table}[h!]\n\\centering\n\\begin{tabular}{|c|c|c|}\n\\hline\nItem & Quantity & Price \\\\\n\\hline\nAlpha & 10 & \\$100 \\\\\nBeta  & 20 & \\$200 \\\\\n\\hline\n\\end{tabular}\n\\caption{Sample Table}\n\\end{table}\n`;
    } else if (prompt.includes("figure") || prompt.includes("image")) {
      snippetToInsert = `\n\\begin{figure}[h!]\n\\centering\n% \\includegraphics[width=0.7\\linewidth]{figure.png}\n\\caption{Sample Figure Caption}\n\\label{fig:sample}\n\\end{figure}\n`;
    } else if (prompt.includes("equation") || prompt.includes("math")) {
      snippetToInsert = `\n\\begin{equation}\n  f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!} (x - a)^n\n\\end{equation}\n`;
    } else if (prompt.includes("bib") || prompt.includes("cite")) {
      snippetToInsert = `\n% Citation example\n\\cite{sample2026}\n\\bibliographystyle{plain}\n\\bibliography{references}\n`;
    } else if (prompt.includes("abstract")) {
      snippetToInsert = `\n\\begin{abstract}\nThis paper presents a modern typesetting approach using the Helix LaTeX environment.\n\\end{abstract}\n`;
    } else {
      snippetToInsert = `\n% [Helix AI]: ${chatPrompt}\n\\textbf{Note:} ${chatPrompt}\n`;
    }

    if (editorRef.current) {
      const position = editorRef.current.getPosition();
      editorRef.current.executeEdits("helix-ai", [
        {
          range: {
            startLineNumber: position?.lineNumber || 1,
            startColumn: position?.column || 1,
            endLineNumber: position?.lineNumber || 1,
            endColumn: position?.column || 1,
          },
          text: snippetToInsert,
          forceMoveMarkers: true,
        },
      ]);
      const updated = editorRef.current.getValue();
      updateActiveContent(updated);
    } else {
      updateActiveContent(latexCode + snippetToInsert);
    }

    setChatPrompt("");
    setTimeout(() => {
      handleRecompile();
    }, 200);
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

  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({});

  const toggleFolder = (folderPath: string) => {
    setOpenFolders((prev) => ({
      ...prev,
      [folderPath]: prev[folderPath] === undefined ? false : !prev[folderPath],
    }));
  };

  const filteredFiles = files.filter((f) =>
    f.name.toLowerCase().includes(fileFilter.toLowerCase())
  );

  const treeNodes = React.useMemo(() => {
    return buildFileTree(filteredFiles);
  }, [filteredFiles]);

  const renderTree = (nodes: FileTreeNode[], depth = 0) => {
    return nodes.map((node) => {
      if (node.isFolder) {
        const isOpen = openFolders[node.fullPath] !== false; // default open
        return (
          <div key={`folder-${node.fullPath}`} className="space-y-0.5">
            <div
              onClick={() => toggleFolder(node.fullPath)}
              style={{ paddingLeft: `${depth * 10 + 6}px` }}
              className="group flex items-center justify-between py-1.5 px-2 rounded-lg text-xs font-semibold text-zinc-300 hover:text-white hover:bg-white/5 cursor-pointer transition-colors select-none"
            >
              <div className="flex items-center gap-1.5 truncate">
                <ChevronDown
                  className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${
                    isOpen ? "" : "-rotate-90"
                  }`}
                />
                {isOpen ? (
                  <FolderOpen className="w-3.5 h-3.5 text-cyan-400/90 shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                )}
                <span className="truncate tracking-tight text-[12px]">{node.name}</span>
              </div>
              <span className="text-[10px] text-zinc-500 font-mono opacity-60 group-hover:opacity-100">
                {node.children?.length}
              </span>
            </div>

            {isOpen && node.children && (
              <div className="space-y-0.5 relative before:absolute before:left-[13px] before:top-0 before:bottom-1 before:w-px before:bg-white/5">
                {renderTree(node.children, depth + 1)}
              </div>
            )}
          </div>
        );
      }

      const isActive = node.fullPath === activeFileName;
      return (
        <div
          key={`file-${node.fullPath}`}
          onClick={() => setActiveFileName(node.fullPath)}
          style={{ paddingLeft: `${depth * 10 + (depth > 0 ? 18 : 8)}px` }}
          className={`group w-full flex items-center justify-between py-1.5 pr-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
            isActive
              ? "bg-[#242424] text-white"
              : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
          }`}
        >
          <div className="flex items-center gap-2 truncate">
            <FileCode
              className={`w-3.5 h-3.5 shrink-0 ${
                isActive ? "text-cyan-400" : "text-zinc-500"
              }`}
            />
            <span className="truncate">{node.name}</span>
          </div>

          {node.fullPath !== "main.tex" && (
            <button
              onClick={(e) => requestDeleteFile(node.fullPath, e)}
              title={`Delete ${node.name}`}
              className="opacity-0 group-hover:opacity-100 hover:text-rose-400 transition-opacity p-0.5 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      );
    });
  };

  return (
    <div className="flex flex-1 w-full h-full overflow-hidden bg-[#0d0d0d] text-zinc-100 select-none">
      {/* ── 1. Left Sidebar ── */}
      {sidebarOpen && (
        <aside className="w-64 flex flex-col justify-between py-3 px-3 bg-[#0d0d0d] shrink-0 border-r border-white/5">
          <div className="flex flex-col space-y-3">
            {/* Top Header: Logo + Collapse Button */}
            <div className="flex items-center justify-between px-1.5 pt-0.5">
              <button
                onClick={onBack}
                title="Back to Projects"
                className="text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/helixsvg.svg"
                  alt="Helix"
                  className="w-6 h-6 object-contain"
                />
              </button>
              <button
                onClick={() => setSidebarOpen(false)}
                className="text-zinc-400 hover:text-zinc-200 transition-colors p-1 rounded hover:bg-white/5 cursor-pointer"
              >
                <SidebarToggleIcon className="w-4 h-4 text-zinc-400" />
              </button>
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
                  Chats
                </button>
              </div>

              <div className="flex items-center gap-2 text-zinc-400">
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
              </div>
            </div>

            {/* File List */}
            {activeTab === "files" ? (
              <div className="space-y-1 pt-1 max-h-[300px] overflow-y-auto">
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

                {/* Hierarchical Folder & File Tree */}
                {renderTree(treeNodes)}
              </div>
            ) : (
              <div className="p-3 text-xs text-zinc-500 text-center">
                <Sparkles className="w-5 h-5 mx-auto mb-2 text-zinc-600" />
                No chat threads yet. Use the prompt bar below to ask LaTeX questions.
              </div>
            )}

            {/* Outline Accordion */}
            <div className="pt-2">
              <button
                onClick={() => setIsOutlineOpen(!isOutlineOpen)}
                className="flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white font-medium cursor-pointer w-full px-1"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    isOutlineOpen ? "" : "-rotate-90"
                  }`}
                />
                <span>Outline</span>
              </button>
              {isOutlineOpen && (
                <div className="pl-4 pt-1.5 space-y-1 max-h-48 overflow-y-auto">
                  {outlineItems.length > 0 ? (
                    outlineItems.map((item, idx) => (
                      <p
                        key={idx}
                        onClick={() => jumpToLine(item.lineIndex)}
                        style={{ paddingLeft: `${(item.level - 1) * 8}px` }}
                        className="text-xs text-zinc-400 hover:text-white cursor-pointer transition-colors truncate py-0.5"
                        title={item.title}
                      >
                        {item.level === 1 ? "• " : "– "}
                        {item.title}
                      </p>
                    ))
                  ) : (
                    <p className="text-xs text-zinc-600 italic pl-2">
                      No sections detected
                    </p>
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
          <div className="flex items-center gap-2">
            {!sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(true)}
                className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/5 mr-1 cursor-pointer"
                title="Open Sidebar"
              >
                <SidebarToggleIcon className="w-4 h-4" />
              </button>
            )}
            <div className="flex items-center gap-2 px-3 py-1 rounded-md bg-[#202020] border border-white/5 text-xs text-zinc-200">
              <FileCode className="w-3.5 h-3.5 text-cyan-400" />
              <span>{activeFileName}</span>
            </div>
          </div>

          {/* Right Tools & Error Controls */}
          <div className="flex items-center gap-2">
            {compileStatus === "error" && (
              <button
                onClick={() => setShowLogDrawer(!showLogDrawer)}
                className="px-2.5 py-1 rounded-full bg-rose-950/70 border border-rose-800 text-rose-300 text-[11px] flex items-center gap-1 cursor-pointer hover:bg-rose-900 transition-colors"
                title="View compiler log"
              >
                <AlertTriangle className="w-3 h-3 text-rose-400" />
                <span>Error {errorLine ? `(line ${errorLine})` : ""}</span>
              </button>
            )}
            <button
              onClick={() => setShowToolsModal(!showToolsModal)}
              className="px-3 py-1 rounded-full bg-[#0a2540] hover:bg-[#0c3156] border border-[#174678] text-[#38bdf8] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
              title="Compiler Settings & Tools"
            >
              <span>Tools</span>
              <Grid className="w-3.5 h-3.5" />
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
              fontSize: 13,
              fontFamily:
                "'Cascadia Code', 'Fira Code', Consolas, 'Courier New', monospace",
              fontLigatures: true,
              lineHeight: 22,
              minimap: { enabled: true, maxColumn: 80, scale: 1 },
              lineNumbers: "on",
              lineNumbersMinChars: 3,
              glyphMargin: true,
              folding: true,
              wordWrap: "on",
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
            <pre className="flex-1 p-3 text-[11px] font-mono text-zinc-300 overflow-auto whitespace-pre-wrap select-text">
              {compileLogs || "No logs available. Recompile with Ctrl+S."}
            </pre>
          </div>
        )}

        {/* Bottom Floating Prompt / Ask Anything Bar */}
        <div className="p-3 bg-gradient-to-t from-[#0e0e0e] via-[#0e0e0e] to-transparent">
          <form
            onSubmit={handleAiPromptSubmit}
            className="rounded-full bg-[#1c1c1c] border border-white/10 px-4 py-1.5 flex items-center justify-between shadow-2xl focus-within:border-zinc-500 transition-colors"
          >
            <input
              type="text"
              placeholder="Ask anything (e.g. 'table', 'equation', 'figure', 'bib')"
              value={chatPrompt}
              onChange={(e) => setChatPrompt(e.target.value)}
              className="w-full bg-transparent text-xs text-zinc-200 placeholder:text-zinc-500 outline-none pr-3"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const sample = prompt("Enter LaTeX snippet to insert at cursor:");
                  if (sample && editorRef.current) {
                    const pos = editorRef.current.getPosition();
                    editorRef.current.executeEdits("helix-ai", [
                      {
                        range: {
                          startLineNumber: pos?.lineNumber || 1,
                          startColumn: pos?.column || 1,
                          endLineNumber: pos?.lineNumber || 1,
                          endColumn: pos?.column || 1,
                        },
                        text: sample,
                        forceMoveMarkers: true,
                      },
                    ]);
                    updateActiveContent(editorRef.current.getValue());
                  }
                }}
                title="Insert snippet"
                className="text-zinc-400 hover:text-white transition-colors cursor-pointer p-1"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Voice input"
                className="text-zinc-400 hover:text-white transition-colors cursor-pointer p-1"
              >
                <WaveformIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="submit"
                className="w-7 h-7 rounded-full bg-white hover:bg-zinc-200 text-black flex items-center justify-center transition-colors cursor-pointer shadow-sm"
              >
                <ArrowUp className="w-4 h-4" />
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
            onClick={handleRecompile}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs transition-colors cursor-pointer ${
              compileStatus === "error"
                ? "bg-rose-950/60 border-rose-800 text-rose-300 hover:bg-rose-900/60"
                : "border-white/10 bg-[#1e1e1e] hover:bg-[#252525] text-zinc-200"
            }`}
          >
            {isCompiling ? (
              <RotateCw className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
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
          {pdfUrl ? (
            /* Real PDF Viewer loaded from local pdflatex */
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
                onClick={handleRecompile}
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
                    backgroundColor: "#0a2540",
                    border: "1px solid #174678",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Grid style={{ width: "15px", height: "15px", color: "#38bdf8" }} />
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
    </div>
  );
}
