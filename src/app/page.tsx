"use client";

import React, { useState, useEffect, useRef } from "react";
import JSZip from "jszip";
import { Window } from "@tauri-apps/api/window";
import SplashScreen from "./components/SplashScreen";
import ProjectEditor from "./components/ProjectEditor";
import ProjectLoadingScreen from "./components/ProjectLoadingScreen";
import {
  idbGet,
  idbSet,
  idbDelete,
  purgeBloatedLocalStorage,
} from "@/lib/storage";
import {
  Search,
  ChevronDown,
  ChevronsUpDown,
  LayoutGrid,
  X,
  Plus,
  Trash2,
  Settings,
  Check,
  SlidersHorizontal,
  Download,
  RotateCw,
  AlertTriangle,
  Folder,
  Upload,
} from "lucide-react";
import AiSettingsDialog from "./components/AiSettingsDialog";
import { CloneGitHubModal, GitHubSettingsModal, GitHubIcon } from "./components/GitHubModal";
import { gitCloneRepo, gitDeleteRepo, getGitSettings } from "@/lib/git";
import { ExpandingSearch } from "@/components/ExpandingSearch";
import {
  Dialog,
  dialogPrimaryBtn,
  dialogSecondaryBtn,
  dialogDangerBtn,
} from "@/components/Dialog";
import CoralLogo from "./components/CoralLogo";
import { getAiSettings, getActiveApiKey, AiSettings } from "@/lib/ai";
import { getMimeTypeForExt } from "./components/FileViewer";

interface Project {
  id: string;
  title: string;
  updated: string;
  createdAt: number;
  variant: number;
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

// List view icon (bullet dots + horizontal lines)
function ListViewIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <circle cx="5.5" cy="8" r="2" />
      <rect x="10.5" y="7" width="9.5" height="2" rx="1" />
      <circle cx="5.5" cy="16" r="2" />
      <rect x="10.5" y="15" width="9.5" height="2" rx="1" />
    </svg>
  );
}

// 3x3 Dots Grid view icon
function DotsGridIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <circle cx="5.5" cy="5.5" r="1.6" />
      <circle cx="12" cy="5.5" r="1.6" />
      <circle cx="18.5" cy="5.5" r="1.6" />
      <circle cx="5.5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="18.5" cy="12" r="1.6" />
      <circle cx="5.5" cy="18.5" r="1.6" />
      <circle cx="12" cy="18.5" r="1.6" />
      <circle cx="18.5" cy="18.5" r="1.6" />
    </svg>
  );
}

// Real rendered PDF preview thumbnail
function PaperThumbnail({
  project,
  size = "grid",
}: {
  project: Project;
  size?: "grid" | "list";
}) {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!project?.id) return;
    let isCancelled = false;
    idbGet<string>(`coral_project_thumb_${project.id}`).then((thumb) => {
      if (isCancelled) return;
      if (thumb) {
        setThumbUrl(thumb);
      } else {
        idbGet<string>(`coral_project_pdf_${project.id}`).then((pdf) => {
          if (!isCancelled && pdf) setPdfUrl(pdf);
        });
      }
    });
    return () => {
      isCancelled = true;
    };
  }, [project?.id]);

  const boxClass =
    size === "list"
      ? "w-10 h-12 bg-white rounded-[4px] shadow-sm overflow-hidden shrink-0 select-none border border-black/10"
      : "w-32 h-24 bg-white rounded-[6px] shadow-sm overflow-hidden transition-transform duration-200 hover:scale-[1.03] cursor-pointer select-none border border-white/10";

  if (thumbUrl) {
    return (
      <div className={`${boxClass} flex items-center justify-center`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumbUrl}
          alt={project.title}
          className="w-full h-full object-cover object-top"
        />
      </div>
    );
  }

  if (pdfUrl && size === "grid") {
    return (
      <div className={`${boxClass} relative`}>
        <iframe
          src={`${pdfUrl}#toolbar=0&navpanes=0&scrollbar=0&view=Fit`}
          className="w-[200%] h-[200%] origin-top-left scale-50 pointer-events-none border-0 bg-white"
          title={project.title}
        />
      </div>
    );
  }

  // Fallback: Real Typeset Page Preview showing actual document title
  if (size === "list") {
    return (
      <div className={`${boxClass} text-black p-1.5 flex flex-col justify-between font-serif`}>
        <div className="space-y-0.5 pt-0.5">
          <div className="h-[2px] bg-zinc-700 w-4/5 mx-auto rounded" />
          <div className="h-[1.5px] bg-zinc-300 w-full rounded mt-1" />
          <div className="h-[1.5px] bg-zinc-300 w-5/6 rounded" />
          <div className="h-[1.5px] bg-zinc-300 w-2/3 rounded" />
        </div>
        <div className="h-[1.5px] bg-zinc-300 w-2 mx-auto rounded" />
      </div>
    );
  }

  return (
    <div className={`${boxClass} text-black p-2 flex flex-col justify-between font-serif`}>
      <div>
        <div className="text-center pt-1 space-y-0.5">
          <p className="text-[7.5px] font-bold text-zinc-900 truncate px-1 tracking-tight">
            {project.title || "Untitled"}
          </p>
          <p className="text-[5px] text-zinc-600">Author Name</p>
          <p className="text-[4px] text-zinc-400">
            {new Date(project.createdAt || Date.now()).toLocaleDateString("en-US", {
              month: "short",
              year: "numeric",
            })}
          </p>
        </div>
        <div className="mt-1.5 px-1">
          <div className="h-0.5 bg-zinc-300 w-full rounded mb-0.5" />
          <div className="h-0.5 bg-zinc-300 w-11/12 rounded mb-0.5" />
          <div className="h-0.5 bg-zinc-300 w-4/6 rounded mb-0.5" />
        </div>
      </div>
      <div className="text-center text-[5px] text-zinc-400 pb-0.5">1</div>
    </div>
  );
}

export default function Home() {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [isTauri, setIsTauri] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  // Dynamic projects state
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [loadingProject, setLoadingProject] = useState<Project | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [isCloneModalOpen, setIsCloneModalOpen] = useState(false);
  const [isGitSettingsOpen, setIsGitSettingsOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<"projects" | "settings">("projects");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [defaultEngine, setDefaultEngine] = useState("pdflatex");
  const [editorFontSize, setEditorFontSize] = useState("13");
  const [editorWordWrap, setEditorWordWrap] = useState(true);
  const [cacheCleaned, setCacheCleaned] = useState(false);
  const [isAiDialogOpen, setIsAiDialogOpen] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => getAiSettings());
  const [engineStatus, setEngineStatus] = useState<{ available: boolean; engines: string[] } | null>(null);
  const [isCheckingEngines, setIsCheckingEngines] = useState(false);
  const [isInstallingLatex, setIsInstallingLatex] = useState(false);
  const [installFeedback, setInstallFeedback] = useState<{ success: boolean; message: string } | null>(null);

  const checkAvailableEngines = async () => {
    const runningInTauri =
      typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
    if (!runningInTauri) {
      setEngineStatus(null);
      return;
    }
    setIsCheckingEngines(true);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const status = await invoke<{ available: boolean; engines: string[] }>(
        "check_latex_engines"
      );
      setEngineStatus(status);
    } catch {
      setEngineStatus({ available: false, engines: [] });
    } finally {
      setIsCheckingEngines(false);
    }
  };

  useEffect(() => {
    if (activeNav === "settings") {
      checkAvailableEngines();
    }
  }, [activeNav]);

  const handleAutoInstallLatex = async () => {
    const runningInTauri =
      typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
    if (!runningInTauri) {
      window.open("https://miktex.org/download", "_blank", "noopener,noreferrer");
      return;
    }
    setIsInstallingLatex(true);
    setInstallFeedback(null);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const res = await invoke<{
        success: boolean;
        method: string;
        message: string;
        logs: string;
      }>("install_latex_distribution");
      setInstallFeedback({ success: res.success, message: res.message });
      await checkAvailableEngines();
    } catch (err: any) {
      setInstallFeedback({
        success: false,
        message: err?.message || "Failed to install LaTeX distribution.",
      });
    } finally {
      setIsInstallingLatex(false);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedEngine = localStorage.getItem("coral_default_engine") || localStorage.getItem("helix_default_engine");
      if (savedEngine) setDefaultEngine(savedEngine);
      const savedFontSize = localStorage.getItem("coral_editor_font_size") || localStorage.getItem("helix_editor_font_size");
      if (savedFontSize) setEditorFontSize(savedFontSize);
      const savedWordWrap = localStorage.getItem("coral_editor_word_wrap") || localStorage.getItem("helix_editor_word_wrap");
      if (savedWordWrap !== null) setEditorWordWrap(savedWordWrap !== "false");
      localStorage.setItem("coral_theme", "dark");
      document.documentElement.setAttribute("data-theme", "dark");
    }
  }, []);

  const updateDefaultEngine = (eng: string) => {
    setDefaultEngine(eng);
    if (typeof window !== "undefined") localStorage.setItem("coral_default_engine", eng);
  };
  const updateEditorFontSize = (size: string) => {
    setEditorFontSize(size);
    if (typeof window !== "undefined") localStorage.setItem("coral_editor_font_size", size);
  };
  const updateEditorWordWrap = (wrap: boolean) => {
    setEditorWordWrap(wrap);
    if (typeof window !== "undefined") localStorage.setItem("coral_editor_word_wrap", String(wrap));
  };

  const handlePurgeCache = () => {
    purgeBloatedLocalStorage();
    setCacheCleaned(true);
    setTimeout(() => setCacheCleaned(false), 3000);
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleZipImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const zip = await JSZip.loadAsync(file);
      const extractedFiles: { name: string; content: string }[] = [];
      let mainTexContent: string | null = null;
      let detectedTitle: string | null = null;

      // Filter all non-directory valid entries
      const validEntries = Object.keys(zip.files).filter((rawPath) => {
        const entry = zip.files[rawPath];
        if (entry.dir) return false;

        const normalized = rawPath.replace(/\\/g, "/");
        const baseName = normalized.split("/").pop() || "";
        if (
          !baseName ||
          baseName === ".keep" ||
          baseName === ".gitkeep" ||
          baseName === ".gitignore" ||
          baseName === "Thumbs.db" ||
          baseName.startsWith("._") ||
          normalized.includes("__MACOSX") ||
          normalized.includes(".DS_Store")
        ) {
          return false;
        }

        const ext = baseName.toLowerCase().split(".").pop() || "";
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

        return !isBuildArtifact;
      });

      // Detect if all files share a common single root directory (e.g., "my-paper/...")
      let prefixToStrip = "";
      if (validEntries.length > 0) {
        const firstParts = validEntries[0].replace(/\\/g, "/").split("/");
        if (firstParts.length > 1) {
          const candidate = firstParts[0] + "/";
          if (validEntries.every((p) => p.replace(/\\/g, "/").startsWith(candidate))) {
            prefixToStrip = candidate;
          }
        }
      }

      for (const rawPath of validEntries) {
        const zipEntry = zip.files[rawPath];
        const normalized = rawPath.replace(/\\/g, "/");
        const relativePath = prefixToStrip ? normalized.slice(prefixToStrip.length) : normalized;
        const baseName = relativePath.split("/").pop() || relativePath;
        const ext = baseName.toLowerCase().split(".").pop() || "";

        const isText = [
          "tex", "ltx", "bib", "bbl", "cls", "sty", "bst", "cfg", "def", "dtx", "ins",
          "txt", "md", "markdown", "json", "csv", "tsv", "yaml", "yml", "toml", "ini",
          "xml", "html", "htm", "css", "scss", "js", "jsx", "ts", "tsx", "py", "lua",
          "sh", "bash", "ps1", "rs", "c", "cpp", "h", "hpp", "java", "go", "svg", "eps",
          "ps", "log",
        ].includes(ext);

        let content = "";
        if (isText) {
          content = await zipEntry.async("text");
        } else {
          const b64 = await zipEntry.async("base64");
          const mime = getMimeTypeForExt(ext);
          content = `data:${mime};base64,${b64}`;
        }

        extractedFiles.push({
          name: relativePath,
          content,
        });

        if (relativePath.toLowerCase() === "main.tex" || (!mainTexContent && relativePath.endsWith("main.tex"))) {
          mainTexContent = content;
        } else if (!mainTexContent && relativePath.endsWith(".tex")) {
          mainTexContent = content;
        }
      }

      if (extractedFiles.length === 0) {
        alert("The selected zip file does not contain any readable files.");
        return;
      }

      // Detect title from any .tex file containing \title{...}
      for (const f of extractedFiles) {
        if (f.name.endsWith(".tex")) {
          const titleMatch = f.content.match(/\\title\{([^}]+)\}/);
          if (titleMatch) {
            detectedTitle = titleMatch[1].replace(/\\\\/g, " ").trim();
            break;
          }
        }
      }

      const cleanName = file.name.replace(/\.zip$/i, "").trim();
      const projectTitle = detectedTitle || cleanName || "Imported Project";

      const newProj: Project = {
        id: Date.now().toString(),
        title: projectTitle,
        updated: "Just now",
        createdAt: Date.now(),
        variant: (projects.length % 2) + 1,
      };

      // Save files directly to IndexedDB (no 5MB storage quota limit)
      await idbSet(`coral_project_files_${newProj.id}`, extractedFiles);

      const updated = [newProj, ...projects];
      saveProjects(updated);
      setActiveProject(newProj);
      setLoadingProject(newProj);
    } catch (err: any) {
      console.error("Failed to import zip file", err);
      alert(`Could not import zip file: ${err?.message || err}`);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleCloneFromGitHub = async (url: string, repoName: string) => {
    const newId = Date.now().toString();
    const settings = getGitSettings();
    const clonedFiles = await gitCloneRepo(newId, url, settings.githubToken);

    let detectedTitle = "";
    for (const f of clonedFiles) {
      if (f.name.endsWith(".tex")) {
        const titleMatch = f.content.match(/\\title\{([^}]+)\}/);
        if (titleMatch) {
          detectedTitle = titleMatch[1].replace(/\\\\/g, " ").trim();
          break;
        }
      }
    }

    const newProj: Project = {
      id: newId,
      title: detectedTitle || repoName || "GitHub Project",
      updated: "Just now",
      createdAt: Date.now(),
      variant: (projects.length % 2) + 1,
    };

    await idbSet(`coral_project_files_${newProj.id}`, clonedFiles);
    const updated = [newProj, ...projects];
    saveProjects(updated);
    setActiveProject(newProj);
    setLoadingProject(newProj);
  };

  const confirmDeleteProject = () => {
    if (!projectToDelete) return;
    const targetId = projectToDelete.id;
    const updated = projects.filter((p) => p.id !== targetId);
    saveProjects(updated);
    idbDelete(`coral_project_files_${targetId}`);
    idbDelete(`coral_project_thumb_${targetId}`);
    gitDeleteRepo(targetId);
    idbDelete(`coral_project_pdf_${targetId}`);
    idbDelete(`helix_project_files_${targetId}`);
    idbDelete(`helix_project_thumb_${targetId}`);
    idbDelete(`helix_project_pdf_${targetId}`);
    setProjectToDelete(null);
  };

  useEffect(() => {
    // Disable browser/WebView2 right-click menu (Refresh/Inspect) everywhere except inside the editor pane
    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(".monaco-editor, [data-allow-context-menu='true']")) {
        return;
      }
      e.preventDefault();
    };

    // Disable browser/WebView2 Find-in-Page bar (Ctrl+F / F3 / Ctrl+G) outside the Monaco editor
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(".monaco-editor, [data-allow-context-menu='true']")) {
        return;
      }
      const key = e.key.toLowerCase();
      if (((e.ctrlKey || e.metaKey) && (key === "f" || key === "g")) || e.key === "F3") {
        e.preventDefault();
      }
    };

    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    // Purge any bloated base64 PDFs or thumbs from localStorage
    purgeBloatedLocalStorage();

    // Detect tauri at runtime only
    setIsTauri(typeof window !== "undefined" && "__TAURI_INTERNALS__" in window);

    // Load persisted projects
    const saved = localStorage.getItem("coral_projects") || localStorage.getItem("helix_projects");
    if (saved) {
      try {
        setProjects(JSON.parse(saved));
      } catch {
        setProjects([]);
      }
    }
  }, []);

  const saveProjects = (updatedList: Project[]) => {
    setProjects(updatedList);
    try {
      localStorage.setItem("coral_projects", JSON.stringify(updatedList));
    } catch (e) {
      console.error("Failed to save projects to localStorage", e);
    }
  };

  const handleCreateProject = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const title = newProjectName.trim() || "Untitled Project";
    const newProj: Project = {
      id: Date.now().toString(),
      title,
      updated: "Just now",
      createdAt: Date.now(),
      variant: (projects.length % 2) + 1,
    };
    const updated = [newProj, ...projects];
    saveProjects(updated);
    setNewProjectName("");
    setIsNewModalOpen(false);
    setActiveProject(newProj);
    setLoadingProject(newProj);
  };

  const openProject = (project: Project) => {
    setActiveProject(project);
    setLoadingProject(project);
  };

  const handleClose = async () => {
    if (!isTauri) return;
    const appWindow = new Window("main");
    await appWindow.close();
  };

  const handleMinimize = async () => {
    if (!isTauri) return;
    const appWindow = new Window("main");
    await appWindow.minimize();
  };

  const handleMaximize = async () => {
    if (!isTauri) return;
    const appWindow = new Window("main");
    await appWindow.toggleMaximize();
  };

  const filteredProjects = projects.filter((p) =>
    p.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col h-screen w-screen bg-[#0d0d0d] overflow-hidden">
      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}
      {loadingProject && (
        <ProjectLoadingScreen
          projectName={loadingProject.title}
          onDone={() => {
            setLoadingProject(null);
          }}
        />
      )}

      {/* Frameless window title bar — shown when a project editor is open */}
      {activeProject && (
        <div
          className="flex items-center justify-between h-8 px-3 shrink-0 select-none"
          style={{
            WebkitAppRegion: "drag",
            backgroundColor: "#0d0d0d",
          } as React.CSSProperties}
        >
          {/* Left: app name — truncated to avoid overflowing titlebar */}
          <div className="flex items-center gap-2 min-w-0 overflow-hidden max-w-[calc(100%-144px)]">
            <span
              className="text-[11px] font-medium tracking-wide shrink-0"
              style={{ color: "#71717a" }}
            >
              Coral
            </span>
            <span
              className="text-[11px] shrink-0"
              style={{ color: "#3f3f46" }}
            >—</span>
            <span
              className="text-[11px] truncate min-w-0"
              style={{ color: "#52525b" }}
              title={activeProject.title}
            >
              {activeProject.title}
            </span>
          </div>

          {/* Right: Windows-style window controls */}
          <div
            className="flex items-center"
            style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          >
            <button
              onClick={handleMinimize}
              className="w-10 h-8 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="Minimize"
            >
              <svg width="10" height="1" viewBox="0 0 10 1" fill="currentColor">
                <rect width="10" height="1" />
              </svg>
            </button>
            <button
              onClick={handleMaximize}
              className="w-10 h-8 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="Maximize"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1">
                <rect x="0.5" y="0.5" width="9" height="9" />
              </svg>
            </button>
            <button
              onClick={handleClose}
              className="w-10 h-8 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[#c42b1c] transition-colors"
              title="Close"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round">
                <line x1="0" y1="0" x2="10" y2="10" />
                <line x1="10" y1="0" x2="0" y2="10" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Main content below titlebar */}
      {activeProject ? (
        <ProjectEditor
          project={activeProject}
          onBack={() => setActiveProject(null)}
        />
      ) : (
        <div className="flex flex-col flex-1 w-full min-w-0 text-zinc-100 overflow-hidden font-sans select-none min-h-0 bg-[#0d0d0d]">
          {/* Hidden Zip File Input (shared by top bar & sidebar) */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,application/zip"
            onChange={handleZipImport}
            className="hidden"
          />

          {/* Unified Top Navigation & Window Ribbon */}
          <div
            className="w-full min-w-0 flex items-center justify-between bg-[#0d0d0d] shrink-0"
            style={{
              WebkitAppRegion: "drag",
              position: "relative",
              height: "48px",
              paddingLeft: "18px",
              paddingRight: "8px",
            } as React.CSSProperties}
          >
            {/* Left: Brand + Sidebar Toggle */}
            <div
              className="flex items-center gap-3 shrink-0"
              style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
            >
              <button
                type="button"
                onClick={() => setActiveNav("projects")}
                className="flex items-center gap-2 text-zinc-200 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <CoralLogo className="w-5 h-5 object-contain" />
                <span className="text-[12.5px] font-semibold tracking-[0.1em] text-zinc-100">
                  CORAL TEX
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                title={sidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer shrink-0"
              >
                <SidebarToggleIcon className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Center: Pill Navigation + Search + Import + New */}
            <div
              className="flex items-center gap-2 shrink-0"
              style={{
                WebkitAppRegion: "no-drag",
                position: "absolute",
                left: "50%",
                transform: "translateX(-50%)",
              } as React.CSSProperties}
            >
              <nav className="flex items-center bg-[#161616] p-1 rounded-full border border-white/5">
                <button
                  type="button"
                  onClick={() => setActiveNav("projects")}
                  className={`px-3.5 py-1 rounded-full text-[12px] font-medium transition-all cursor-pointer ${
                    activeNav === "projects"
                      ? "bg-[#282828] text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Your Projects
                </button>
                <button
                  type="button"
                  onClick={() => setActiveNav("settings")}
                  className={`px-3.5 py-1 rounded-full text-[12px] font-medium transition-all cursor-pointer ${
                    activeNav === "settings"
                      ? "bg-[#282828] text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Settings
                </button>
              </nav>

              {/* Expanding Search Pill */}
              <ExpandingSearch
                placeholder="Search projects"
                width={200}
                value={searchQuery}
                onQueryChange={(q) => {
                  setSearchQuery(q);
                  if (q && activeNav !== "projects") setActiveNav("projects");
                }}
              />

              {/* Import Pill */}
              <button
                onClick={() => fileInputRef.current?.click()}
                style={{ height: "32px" }}
                className="px-3 rounded-full bg-[#161616] hover:bg-[#222222] border border-white/5 text-zinc-200 text-[12px] font-medium flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                title="Import Project from Zip"
              >
                <span>Import</span>
                <ChevronDown className="w-3 h-3 text-zinc-400" />
              </button>

              {/* + New Button — Opens Popup */}
              <button
                onClick={() => {
                  setNewProjectName("");
                  setIsNewModalOpen(true);
                }}
                style={{ height: "32px" }}
                className="px-3.5 rounded-full bg-white hover:bg-zinc-200 text-black text-[12px] font-semibold flex items-center gap-1 transition-colors shadow-sm cursor-pointer shrink-0"
              >
                <Plus className="w-3 h-3 text-black stroke-[2.5]" />
                <span>New</span>
                <ChevronDown className="w-3 h-3 text-black stroke-[2.5]" />
              </button>
            </div>

            {/* Right: Window Controls */}
            <div
              className="flex items-center shrink-0"
              style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
            >
              <div className="flex items-center shrink-0">
                <button
                  onClick={handleMinimize}
                  style={{ width: "38px", height: "32px" }}
                  className="rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                  title="Minimize"
                >
                  <svg width="10" height="1" viewBox="0 0 10 1" fill="currentColor" className="shrink-0">
                    <rect width="10" height="1" />
                  </svg>
                </button>
                <button
                  onClick={handleMaximize}
                  style={{ width: "38px", height: "32px" }}
                  className="rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                  title="Maximize"
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1" className="shrink-0">
                    <rect x="0.5" y="0.5" width="9" height="9" />
                  </svg>
                </button>
                <button
                  onClick={handleClose}
                  style={{ width: "38px", height: "32px" }}
                  className="rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[#c42b1c] transition-colors cursor-pointer shrink-0"
                  title="Close"
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" className="shrink-0">
                    <line x1="0" y1="0" x2="10" y2="10" />
                    <line x1="10" y1="0" x2="0" y2="10" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          {/* Two-Column Body: Floating Sidebar + Floating Main Card */}
          <div className="flex flex-1 min-h-0 gap-2.5 p-2.5 overflow-hidden">
            {/* Left Sidebar */}
            {sidebarOpen && (
              <aside className="w-56 flex flex-col justify-between p-2.5 rounded-2xl bg-[#121212] shrink-0 overflow-hidden">
                <div className="flex flex-col space-y-4">
                  {/* Workspace Section */}
                  <div className="space-y-1">
                    <div className="px-2.5 pb-1 text-[10.5px] font-medium tracking-wider uppercase text-zinc-500">
                      Workspace
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveNav("projects")}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[12.5px] font-medium transition-colors cursor-pointer ${
                        activeNav === "projects"
                          ? "bg-[#252525] text-white"
                          : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                      }`}
                    >
                      <Folder className="w-3.5 h-3.5 shrink-0" />
                      <span>Your Projects</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[12.5px] text-zinc-400 hover:bg-white/5 hover:text-zinc-100 transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span>Import .zip</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCloneModalOpen(true)}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[12.5px] text-zinc-400 hover:bg-white/5 hover:text-zinc-100 transition-colors cursor-pointer"
                    >
                      <GitHubIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Clone GitHub</span>
                    </button>
                  </div>

                  {/* Preferences Section */}
                  <div className="space-y-1">
                    <div className="px-2.5 pb-1 text-[10.5px] font-medium tracking-wider uppercase text-zinc-500">
                      Preferences
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveNav("settings")}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[12.5px] transition-colors cursor-pointer ${
                        activeNav === "settings"
                          ? "bg-[#252525] text-white font-medium"
                          : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                      }`}
                    >
                      <Settings className="w-3.5 h-3.5 shrink-0" />
                      <span>Settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAiDialogOpen(true)}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[12.5px] text-zinc-400 hover:bg-white/5 hover:text-zinc-100 transition-colors cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                      <span>AI Assistant</span>
                    </button>
                  </div>
                </div>

              </aside>
            )}

            {/* Main Content Area */}
            <main className="relative flex-1 min-w-0 flex flex-col bg-[#0d0d0d] overflow-hidden">
            {activeNav === "settings" ? (
              <>
                {/* Settings Page (Modern, Non-Containerized, Centered) */}
                <section
                  className="flex-1 overflow-y-auto custom-scrollbar select-text"
                  style={{ padding: "28px 24px" }}
                >
                  {(() => {
                    const isLight = false;
                    const textPrimary = isLight ? "#1c1e1b" : "#ffffff";
                    const textLabel = isLight ? "#1c1e1b" : "#f4f4f5";
                    const textMuted = isLight ? "#5c6057" : "#71717a";
                    const textSub = isLight ? "#5c6057" : "#8e8e93";
                    const dividerColor = isLight ? "rgba(28, 30, 27, 0.09)" : "rgba(255, 255, 255, 0.06)";
                    const trackBg = isLight ? "rgba(28, 30, 27, 0.05)" : "rgba(255, 255, 255, 0.03)";
                    const pillActiveBg = isLight ? "#ffffff" : "#2c2c2e";
                    const btnBg = isLight ? "#eaede6" : "rgba(255, 255, 255, 0.06)";

                    return (
                      <div style={{ maxWidth: "560px", width: "100%", margin: "0 auto" }}>
                        {/* Centered Heading */}
                        <div
                          style={{
                            textAlign: "center",
                            paddingBottom: "28px",
                            borderBottom: `1px solid ${dividerColor}`,
                          }}
                        >
                          <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 600, color: textPrimary, letterSpacing: "-0.02em" }}>
                            Settings
                          </h1>
                          <p style={{ margin: "6px 0 0 0", fontSize: "13px", color: textSub }}>
                            Configure appearance, default compiler, editor options, and storage
                          </p>
                        </div>

                        {/* Default TeX Engine */}
                        <div
                          style={{
                            padding: "22px 0",
                            borderBottom: `1px solid ${dividerColor}`,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px", marginBottom: "14px" }}>
                            <div>
                              <div style={{ fontSize: "13.5px", fontWeight: 500, color: textLabel }}>
                                Default TeX Engine
                              </div>
                              <div style={{ fontSize: "12px", color: textMuted, marginTop: "2px" }}>
                                Used when building LaTeX documents in Coral projects
                              </div>
                            </div>
                            {isTauri && (
                              <button
                                type="button"
                                onClick={checkAvailableEngines}
                                disabled={isCheckingEngines}
                                title="Re-check installed TeX engines"
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "5px",
                                  padding: "5px 10px",
                                  borderRadius: "8px",
                                  fontSize: "11px",
                                  fontWeight: 500,
                                  backgroundColor: btnBg,
                                  color: textSub,
                                  border: "none",
                                  cursor: "pointer",
                                  opacity: isCheckingEngines ? 0.6 : 1,
                                }}
                              >
                                <RotateCw
                                  className={isCheckingEngines ? "animate-spin" : ""}
                                  style={{ width: "11px", height: "11px" }}
                                />
                                <span>{isCheckingEngines ? "Checking..." : "Re-check"}</span>
                              </button>
                            )}
                          </div>
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                              gap: "6px",
                              padding: "4px",
                              borderRadius: "12px",
                              backgroundColor: trackBg,
                            }}
                          >
                            {[
                              { id: "pdflatex", label: "pdfLaTeX", tag: "Standard / Fast" },
                              { id: "xelatex", label: "XeLaTeX", tag: "Unicode & Fonts" },
                              { id: "lualatex", label: "LuaLaTeX", tag: "Modern Lua" },
                            ].map((engine) => {
                              const isSelected = defaultEngine === engine.id;
                              const isInstalled = engineStatus?.engines.includes(engine.id);
                              const showMissing = engineStatus !== null && !isInstalled;
                              return (
                                <button
                                  key={engine.id}
                                  type="button"
                                  onClick={() => updateDefaultEngine(engine.id)}
                                  style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    padding: "10px 8px",
                                    borderRadius: "9px",
                                    backgroundColor: isSelected ? pillActiveBg : "transparent",
                                    border: "none",
                                    boxShadow: isSelected && isLight ? "0 1px 2px rgba(28,26,21,0.08)" : "none",
                                    cursor: "pointer",
                                    transition: "all 0.15s ease",
                                  }}
                                >
                                  <span
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "5px",
                                      fontSize: "12.5px",
                                      fontWeight: isSelected ? 600 : 500,
                                      color: isSelected ? textPrimary : textSub,
                                    }}
                                  >
                                    <span>{engine.label}</span>
                                    {engineStatus !== null && (
                                      <span
                                        title={isInstalled ? `${engine.label} installed` : `${engine.label} not found`}
                                        style={{
                                          width: "6px",
                                          height: "6px",
                                          borderRadius: "9999px",
                                          backgroundColor: isInstalled
                                            ? isLight ? "#15803d" : "#4ade80"
                                            : isLight ? "#b45309" : "#fbbf24",
                                        }}
                                      />
                                    )}
                                  </span>
                                  <span style={{ fontSize: "10.5px", color: isSelected ? textMuted : textSub, marginTop: "2px" }}>
                                    {showMissing ? "Not installed" : engine.tag}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Missing LaTeX Distribution Auto-Install Banner */}
                          {engineStatus !== null &&
                            (!engineStatus.available ||
                              ["pdflatex", "xelatex", "lualatex"].some(
                                (e) => !engineStatus.engines.includes(e)
                              )) && (
                              <div
                                style={{
                                  marginTop: "12px",
                                  padding: "12px 14px",
                                  borderRadius: "12px",
                                  backgroundColor: isLight
                                    ? "rgba(217, 119, 6, 0.08)"
                                    : "rgba(245, 158, 11, 0.09)",
                                  border: isLight
                                    ? "1px solid rgba(217, 119, 6, 0.22)"
                                    : "1px solid rgba(245, 158, 11, 0.2)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: "12px",
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "flex-start", gap: "10px", minWidth: 0 }}>
                                  <AlertTriangle
                                    style={{
                                      width: "15px",
                                      height: "15px",
                                      color: isLight ? "#b45309" : "#fbbf24",
                                      flexShrink: 0,
                                      marginTop: "2px",
                                    }}
                                  />
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: "12px", fontWeight: 600, color: textLabel }}>
                                      {engineStatus.available
                                        ? "Some TeX engines are missing"
                                        : "No LaTeX compiler found on system"}
                                    </div>
                                    <div style={{ fontSize: "11px", color: textMuted, marginTop: "2px" }}>
                                      Download &amp; install MiKTeX to enable pdfLaTeX, XeLaTeX, and LuaLaTeX.
                                    </div>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={handleAutoInstallLatex}
                                  disabled={isInstallingLatex}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "6px",
                                    padding: "7px 14px",
                                    borderRadius: "9px",
                                    fontSize: "11.5px",
                                    fontWeight: 600,
                                    backgroundColor: isLight ? "#18181b" : "#ffffff",
                                    color: isLight ? "#fafaf8" : "#000000",
                                    border: "none",
                                    cursor: isInstallingLatex ? "wait" : "pointer",
                                    opacity: isInstallingLatex ? 0.7 : 1,
                                    flexShrink: 0,
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  <Download
                                    className={isInstallingLatex ? "animate-bounce" : ""}
                                    style={{ width: "13px", height: "13px" }}
                                  />
                                  <span>
                                    {isInstallingLatex
                                      ? "Installing..."
                                      : "Download & Auto-Install"}
                                  </span>
                                </button>
                              </div>
                            )}

                          {installFeedback && (
                            <div
                              style={{
                                marginTop: "10px",
                                padding: "10px 12px",
                                borderRadius: "10px",
                                fontSize: "11.5px",
                                backgroundColor: installFeedback.success
                                  ? isLight ? "rgba(22, 163, 74, 0.12)" : "rgba(34, 197, 94, 0.14)"
                                  : isLight ? "rgba(225, 29, 72, 0.09)" : "rgba(244, 63, 94, 0.14)",
                                color: installFeedback.success
                                  ? isLight ? "#15803d" : "#4ade80"
                                  : isLight ? "#be123c" : "#fda4af",
                              }}
                            >
                              {installFeedback.message}
                            </div>
                          )}
                        </div>

                        {/* Editor Font Size */}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "16px",
                            padding: "20px 0",
                            borderBottom: `1px solid ${dividerColor}`,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: "13.5px", fontWeight: 500, color: textLabel }}>
                              Editor Font Size
                            </div>
                            <div style={{ fontSize: "12px", color: textMuted, marginTop: "2px" }}>
                              Monaco code editor font size
                            </div>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              gap: "2px",
                              padding: "3px",
                              borderRadius: "10px",
                              backgroundColor: trackBg,
                            }}
                          >
                            {["12", "13", "14", "15", "16"].map((size) => {
                              const isSelected = editorFontSize === size;
                              return (
                                <button
                                  key={size}
                                  type="button"
                                  onClick={() => updateEditorFontSize(size)}
                                  style={{
                                    padding: "5px 10px",
                                    borderRadius: "7px",
                                    fontSize: "12px",
                                    fontWeight: isSelected ? 600 : 500,
                                    backgroundColor: isSelected ? pillActiveBg : "transparent",
                                    color: isSelected ? textPrimary : textSub,
                                    border: "none",
                                    boxShadow: isSelected && isLight ? "0 1px 2px rgba(28,26,21,0.08)" : "none",
                                    cursor: "pointer",
                                    transition: "all 0.15s ease",
                                  }}
                                >
                                  {size}px
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Word Wrap */}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "16px",
                            padding: "20px 0",
                            borderBottom: `1px solid ${dividerColor}`,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: "13.5px", fontWeight: 500, color: textLabel }}>
                              Word Wrap
                            </div>
                            <div style={{ fontSize: "12px", color: textMuted, marginTop: "2px" }}>
                              Wrap long lines in the code editor
                            </div>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              gap: "2px",
                              padding: "3px",
                              borderRadius: "10px",
                              backgroundColor: trackBg,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => updateEditorWordWrap(true)}
                              style={{
                                padding: "5px 14px",
                                borderRadius: "7px",
                                fontSize: "12px",
                                fontWeight: editorWordWrap ? 600 : 500,
                                backgroundColor: editorWordWrap ? pillActiveBg : "transparent",
                                color: editorWordWrap ? textPrimary : textSub,
                                border: "none",
                                boxShadow: editorWordWrap && isLight ? "0 1px 2px rgba(28,26,21,0.08)" : "none",
                                cursor: "pointer",
                                transition: "all 0.15s ease",
                              }}
                            >
                              On
                            </button>
                            <button
                              type="button"
                              onClick={() => updateEditorWordWrap(false)}
                              style={{
                                padding: "5px 14px",
                                borderRadius: "7px",
                                fontSize: "12px",
                                fontWeight: !editorWordWrap ? 600 : 500,
                                backgroundColor: !editorWordWrap ? pillActiveBg : "transparent",
                                color: !editorWordWrap ? textPrimary : textSub,
                                border: "none",
                                boxShadow: !editorWordWrap && isLight ? "0 1px 2px rgba(28,26,21,0.08)" : "none",
                                cursor: "pointer",
                                transition: "all 0.15s ease",
                              }}
                            >
                              Off
                            </button>
                          </div>
                        </div>

                        {/* AI Assistant Configuration */}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "16px",
                            padding: "20px 0",
                            borderBottom: `1px solid ${dividerColor}`,
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <span style={{ fontSize: "13.5px", fontWeight: 500, color: textLabel }}>
                                AI Assistant
                              </span>
                              <span
                                style={{
                                  fontSize: "10.5px",
                                  padding: "2px 8px",
                                  borderRadius: "9999px",
                                  backgroundColor: getActiveApiKey(aiSettings)
                                    ? isLight ? "rgba(22, 163, 74, 0.14)" : "rgba(34, 197, 94, 0.14)"
                                    : trackBg,
                                  color: getActiveApiKey(aiSettings)
                                    ? isLight ? "#15803d" : "#4ade80"
                                    : textSub,
                                }}
                              >
                                {getActiveApiKey(aiSettings)
                                  ? `${aiSettings.provider === "gemini" ? "Gemini" : aiSettings.provider === "openrouter" ? "OpenRouter" : "OpenAI"} Active`
                                  : "No API Key"}
                              </span>
                            </div>
                            <div style={{ fontSize: "12px", color: textMuted, marginTop: "2px" }}>
                              Provider, model & API keys for bottom prompt bar
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsAiDialogOpen(true)}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                              padding: "7px 14px",
                              borderRadius: "9px",
                              fontSize: "12px",
                              fontWeight: 500,
                              backgroundColor: btnBg,
                              color: textLabel,
                              border: "none",
                              cursor: "pointer",
                              flexShrink: 0,
                            }}
                          >
                            <SlidersHorizontal style={{ width: "13px", height: "13px", color: textSub }} />
                            <span>Configure</span>
                          </button>
                        </div>

                        {/* Storage Maintenance */}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "16px",
                            padding: "20px 0",
                          }}
                        >
                          <div>
                            <div style={{ fontSize: "13.5px", fontWeight: 500, color: textLabel }}>
                              Storage Maintenance
                            </div>
                            <div style={{ fontSize: "12px", color: textMuted, marginTop: "2px" }}>
                              Purge redundant localStorage cache & bloat
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handlePurgeCache}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                              padding: "7px 14px",
                              borderRadius: "9px",
                              fontSize: "12px",
                              fontWeight: 500,
                              backgroundColor: cacheCleaned
                                ? isLight ? "rgba(22, 163, 74, 0.16)" : "rgba(34, 197, 94, 0.18)"
                                : btnBg,
                              color: cacheCleaned ? (isLight ? "#15803d" : "#4ade80") : textLabel,
                              border: "none",
                              cursor: "pointer",
                              flexShrink: 0,
                              transition: "all 0.15s ease",
                            }}
                          >
                            {cacheCleaned ? (
                              <>
                                <Check style={{ width: "13px", height: "13px" }} />
                                <span>Cleaned</span>
                              </>
                            ) : (
                              <span>Purge Cache</span>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </section>
              </>
            ) : (
              <>
                {/* Top Header Bar */}
                <header className="relative z-10 h-12 px-5 flex items-center justify-between shrink-0">
                  {/* Page Title */}
                  <h1 className="text-[13.5px] font-semibold text-white tracking-tight">
                    Your Projects
                  </h1>

                  {/* Top Controls */}
                  <div className="flex items-center gap-2">
                    {/* View Switcher Capsule (List / 9-dots Grid) */}
                    <div className="flex items-center bg-[#252525] p-0.5 rounded-full border border-white/5">
                      <button
                        onClick={() => setViewMode("list")}
                        className={`w-6 h-6 rounded-full flex items-center justify-center transition-all cursor-pointer ${viewMode === "list"
                          ? "bg-[#424242] text-white shadow-sm"
                          : "text-zinc-400 hover:text-zinc-200"
                          }`}
                        title="List View"
                      >
                        <ListViewIcon className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => setViewMode("grid")}
                        className={`w-6 h-6 rounded-full flex items-center justify-center transition-all cursor-pointer ${viewMode === "grid"
                          ? "bg-[#424242] text-white shadow-sm"
                          : "text-zinc-400 hover:text-zinc-200"
                          }`}
                        title="Grid View"
                      >
                        <DotsGridIcon className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Clone from GitHub Pill */}
                    <button
                      onClick={() => setIsCloneModalOpen(true)}
                      className="h-8 px-3 rounded-full bg-[#252525] hover:bg-[#2c2c2c] border border-white/5 text-zinc-200 text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Clone Repository from GitHub"
                    >
                      <GitHubIcon className="w-3.5 h-3.5 text-zinc-300" />
                      <span>GitHub</span>
                    </button>
                  </div>
                </header>

                {/* Projects View */}
                <section className="relative z-10 flex-1 px-5 pt-4 overflow-y-auto custom-scrollbar">
                  {filteredProjects.length === 0 ? (
                    <div className="flex flex-col items-center justify-center min-h-[380px] h-full text-center select-none py-4 pointer-events-none">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/epty.png"
                        alt="No projects yet"
                        style={{
                          opacity: 0.88,
                        }}
                        className="w-64 sm:w-72 max-w-full h-auto object-contain mb-2.5 select-none pointer-events-none"
                      />
                      <p className="text-[13px] font-medium text-zinc-300">
                        {searchQuery ? "No matching projects" : "No projects yet"}
                      </p>
                      <p className="text-[11.5px] text-zinc-500 mt-1 max-w-xs">
                        {searchQuery
                          ? "Try a different search query."
                          : "Click '+ New' above to create your first LaTeX project."}
                      </p>
                    </div>
                  ) : viewMode === "grid" ? (
                    <div className="flex flex-wrap gap-5">
                      {filteredProjects.map((project) => (
                        <div
                          key={project.id}
                          onClick={() => openProject(project)}
                          className="flex flex-col items-center group w-32 cursor-pointer relative"
                        >
                          {/* Delete hover icon */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setProjectToDelete(project);
                            }}
                            title="Delete project"
                            className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-[#181818] border border-white/10 text-zinc-400 hover:text-rose-400 hover:border-rose-500/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-md z-10 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>

                          {/* Real Rendered PDF Thumbnail preview */}
                          <PaperThumbnail project={project} />

                          {/* Project Title */}
                          <span className="text-[12px] font-medium text-zinc-100 mt-2.5 text-center truncate max-w-full group-hover:text-white transition-colors">
                            {project.title}
                          </span>

                          {/* Updated Timestamp */}
                          <span className="text-[11px] text-zinc-500 mt-0.5 text-center">
                            {project.updated}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="w-full max-w-5xl pb-8">
                      {/* List Column Header */}
                      <div
                        style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 130px 110px 64px" }}
                        className="items-center px-2.5 pb-2 border-b border-white/5 text-[10.5px] font-medium uppercase tracking-wider text-zinc-500"
                      >
                        <span>Project</span>
                        <span>Created</span>
                        <span>Updated</span>
                        <span className="text-right">Actions</span>
                      </div>

                      {/* Project Rows */}
                      <div className="divide-y divide-white/5">
                        {filteredProjects.map((project) => (
                          <div
                            key={project.id}
                            onClick={() => openProject(project)}
                            style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 130px 110px 64px" }}
                            className="group items-center py-2 px-2.5 hover:bg-white/[0.04] rounded-lg transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-3.5 min-w-0 pr-4">
                              <PaperThumbnail project={project} size="list" />
                              <div className="min-w-0">
                                <div className="text-[13px] font-medium text-zinc-100 group-hover:text-white truncate transition-colors">
                                  {project.title}
                                </div>
                                <div className="text-[11px] text-zinc-500 mt-0.5">
                                  LaTeX Document
                                </div>
                              </div>
                            </div>

                            <div className="text-xs text-zinc-400">
                              {new Date(project.createdAt || Date.now()).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </div>

                            <div className="text-xs text-zinc-400">
                              {project.updated}
                            </div>

                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setProjectToDelete(project);
                                }}
                                title="Delete project"
                                className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-rose-400 transition-all p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              </>
            )}
          </main>
          </div>
        </div>
      )}

      {/* Create Project Modal Popup */}
      <Dialog
        open={isNewModalOpen}
        onOpenChange={(open) => {
          setIsNewModalOpen(open);
          if (!open) setNewProjectName("");
        }}
        title="Create New Project"
        description="Start a new LaTeX project in your local workspace."
        className="w-[420px]"
      >
        <form onSubmit={handleCreateProject} className="mt-5">
          <div>
            <label className="block text-[12.5px] font-medium text-zinc-300 mb-1.5">
              Project Name
            </label>
            <input
              type="text"
              data-autofocus
              placeholder="e.g. Research Paper, Thesis, Resume"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              className="h-10 w-full rounded-xl bg-[#121212] border border-white/10 px-3.5 text-[13px] text-white placeholder:text-zinc-600 outline-hidden focus-visible:border-white/30 transition-colors"
            />
          </div>

          <div className="mt-6 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setIsNewModalOpen(false);
                setNewProjectName("");
              }}
              className={dialogSecondaryBtn}
            >
              Cancel
            </button>
            <button type="submit" className={dialogPrimaryBtn}>
              Create
            </button>
          </div>
        </form>
      </Dialog>

      {/* Delete Project Confirmation Modal Popup */}
      <Dialog
        open={Boolean(projectToDelete)}
        onOpenChange={(open) => {
          if (!open) setProjectToDelete(null);
        }}
        role="alertdialog"
        title={projectToDelete ? `Delete "${projectToDelete.title}"?` : "Delete Project"}
        description="All files and local snapshots in this project will be permanently deleted. This can't be undone."
        className="w-[400px]"
      >
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            data-autofocus
            onClick={() => setProjectToDelete(null)}
            className={dialogSecondaryBtn}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmDeleteProject}
            className={dialogDangerBtn}
          >
            Delete Project
          </button>
        </div>
      </Dialog>

      {/* AI Assistant Setup Dialog */}
      <AiSettingsDialog
        isOpen={isAiDialogOpen}
        onClose={() => setIsAiDialogOpen(false)}
        onSaved={(saved) => setAiSettings(saved)}
      />

      {/* GitHub Clone & Settings Modals */}
      <CloneGitHubModal
        isOpen={isCloneModalOpen}
        onClose={() => setIsCloneModalOpen(false)}
        onClone={handleCloneFromGitHub}
        onOpenSettings={() => setIsGitSettingsOpen(true)}
      />
      <GitHubSettingsModal
        isOpen={isGitSettingsOpen}
        onClose={() => setIsGitSettingsOpen(false)}
      />
    </div>
  );
}
