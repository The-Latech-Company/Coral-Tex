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
} from "lucide-react";
import AiSettingsDialog from "./components/AiSettingsDialog";
import { getAiSettings, getActiveApiKey, AiSettings } from "@/lib/ai";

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
function PaperThumbnail({ project }: { project: Project }) {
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

  if (thumbUrl) {
    return (
      <div className="w-32 h-24 bg-white rounded-[6px] shadow-sm overflow-hidden transition-transform duration-200 hover:scale-[1.03] cursor-pointer select-none border border-white/10 flex items-center justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumbUrl}
          alt={project.title}
          className="w-full h-full object-cover object-top"
        />
      </div>
    );
  }

  if (pdfUrl) {
    return (
      <div className="w-32 h-24 bg-white rounded-[6px] shadow-sm overflow-hidden transition-transform duration-200 hover:scale-[1.03] cursor-pointer select-none border border-white/10 relative">
        <iframe
          src={`${pdfUrl}#toolbar=0&navpanes=0&scrollbar=0&view=Fit`}
          className="w-[200%] h-[200%] origin-top-left scale-50 pointer-events-none border-0 bg-white"
          title={project.title}
        />
      </div>
    );
  }

  // Fallback: Real Typeset Page Preview showing actual document title
  return (
    <div className="w-32 h-24 bg-white text-black rounded-[6px] shadow-sm p-2 flex flex-col justify-between overflow-hidden transition-transform duration-200 hover:scale-[1.03] cursor-pointer select-none border border-white/10 font-serif">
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
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [defaultEngine, setDefaultEngine] = useState("pdflatex");
  const [editorFontSize, setEditorFontSize] = useState("13");
  const [editorWordWrap, setEditorWordWrap] = useState(true);
  const [cacheCleaned, setCacheCleaned] = useState(false);
  const [isAiDialogOpen, setIsAiDialogOpen] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => getAiSettings());

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedEngine = localStorage.getItem("coral_default_engine") || localStorage.getItem("helix_default_engine");
      if (savedEngine) setDefaultEngine(savedEngine);
      const savedFontSize = localStorage.getItem("coral_editor_font_size") || localStorage.getItem("helix_editor_font_size");
      if (savedFontSize) setEditorFontSize(savedFontSize);
      const savedWordWrap = localStorage.getItem("coral_editor_word_wrap") || localStorage.getItem("helix_editor_word_wrap");
      if (savedWordWrap !== null) setEditorWordWrap(savedWordWrap !== "false");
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
          "tex",
          "bib",
          "cls",
          "sty",
          "txt",
          "md",
          "bbl",
          "bst",
          "cfg",
          "def",
          "dtx",
          "ins",
          "ltx",
        ].includes(ext);

        let content = "";
        if (isText) {
          content = await zipEntry.async("text");
        } else {
          const b64 = await zipEntry.async("base64");
          content = `data:application/octet-stream;base64,${b64}`;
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

  const confirmDeleteProject = () => {
    if (!projectToDelete) return;
    const targetId = projectToDelete.id;
    const updated = projects.filter((p) => p.id !== targetId);
    saveProjects(updated);
    idbDelete(`coral_project_files_${targetId}`);
    idbDelete(`coral_project_thumb_${targetId}`);
    idbDelete(`coral_project_pdf_${targetId}`);
    idbDelete(`helix_project_files_${targetId}`);
    idbDelete(`helix_project_thumb_${targetId}`);
    idbDelete(`helix_project_pdf_${targetId}`);
    setProjectToDelete(null);
  };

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
      
      {/* Frameless window title bar — draggable, blends with page */}
      <div
        className="flex items-center justify-between h-9 px-3 shrink-0 select-none bg-[#0d0d0d]"
        style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
      >
        {/* Left: app name */}
        <div className="flex items-center gap-2 min-w-0 max-w-[calc(100%-140px)]">
          <span
            className="text-[11px] text-zinc-500 font-medium tracking-wide truncate shrink"
            title={activeProject ? activeProject.title : "Coral"}
          >
            Coral {activeProject ? `— ${activeProject.title}` : ""}
          </span>
        </div>

        {/* Right: Windows-style window controls */}
        <div
          className="flex items-center"
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
        >
          {/* Minimize — dash */}
          <button
            onClick={handleMinimize}
            className="w-11 h-9 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
            title="Minimize"
          >
            <svg width="10" height="1" viewBox="0 0 10 1" fill="currentColor">
              <rect width="10" height="1" />
            </svg>
          </button>

          {/* Maximize — box */}
          <button
            onClick={handleMaximize}
            className="w-11 h-9 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
            title="Maximize"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1">
              <rect x="0.5" y="0.5" width="9" height="9" />
            </svg>
          </button>

          {/* Close — X */}
          <button
            onClick={handleClose}
            className="w-11 h-9 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[#c42b1c] transition-colors"
            title="Close"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round">
              <line x1="0" y1="0" x2="10" y2="10" />
              <line x1="10" y1="0" x2="0" y2="10" />
            </svg>
          </button>
        </div>
      </div>

      {/* Main content below titlebar */}
      {activeProject ? (
        <ProjectEditor
          project={activeProject}
          onBack={() => setActiveProject(null)}
        />
      ) : (
        <div className="flex flex-1 text-zinc-100 overflow-hidden font-sans select-none min-h-0">
        {/* Sidebar */}
        <aside className="w-64 flex flex-col justify-between py-3.5 px-3 bg-[#0d0d0d] shrink-0 border-r border-transparent">
          {/* Top Section */}
          <div className="flex flex-col space-y-3.5">
            {/* Sidebar Header: Logo & Collapse Button */}
            <div className="flex items-center justify-between px-1.5 pt-0.5">
              <button className="text-zinc-300 hover:text-white transition-colors">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/coralsvg.svg" alt="Coral" className="w-6 h-6 object-contain" />
              </button>
              <button className="text-zinc-400 hover:text-zinc-200 transition-colors p-1 rounded hover:bg-white/5">
                <SidebarToggleIcon className="w-4 h-4 text-zinc-400" />
              </button>
            </div>

            {/* Navigation Item: "Your Projects" */}
            <nav>
              <button className="w-full flex items-center px-3.5 py-2.5 rounded-lg bg-[#252525] text-white text-[13px] font-medium transition-colors">
                Your Projects
              </button>
            </nav>
          </div>

          {/* Bottom Section: Settings & Sign In */}
          <div className="pt-2 border-t border-white/5 space-y-1">
            <button
              onClick={() => setIsSettingsOpen(true)}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-white/5 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer group text-left"
            >
              <Settings className="w-4 h-4 text-zinc-400 group-hover:text-zinc-200 transition-colors" />
              <span className="text-[13px] font-normal">Settings</span>
            </button>
            <button className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-white/5 text-zinc-300 transition-colors">
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/coralsvg.svg" alt="Coral" className="w-4 h-4 object-contain opacity-70" />
                <span className="text-[13px] font-normal text-zinc-200">Sign In</span>
              </div>
              <ChevronsUpDown className="w-3.5 h-3.5 text-zinc-500" />
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 flex flex-col bg-[#1a1a1a] rounded-tl-2xl rounded-bl-2xl overflow-hidden my-2 mr-2">
          {/* Top Header Bar */}
          <header className="h-16 px-8 flex items-center justify-between border-b border-transparent shrink-0">
            {/* Page Title */}
            <h1 className="text-base font-semibold text-white tracking-tight">
              Your Projects
            </h1>

            {/* Top Controls */}
            <div className="flex items-center gap-3">
              {/* Search Input Pill */}
              <div className="relative flex items-center w-72 h-9 px-3.5 bg-[#252525] hover:bg-[#282828] focus-within:bg-[#282828] border border-white/5 focus-within:border-zinc-600 rounded-full transition-all">
                <Search className="w-4 h-4 text-zinc-400 shrink-0 mr-2.5" />
                <input
                  type="text"
                  placeholder="Search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-transparent text-[13px] text-zinc-200 placeholder:text-zinc-500 outline-none"
                />
              </div>

              {/* View Switcher Capsule (List / 9-dots Grid) */}
              <div className="flex items-center bg-[#252525] p-1 rounded-full border border-white/5">
                <button
                  onClick={() => setViewMode("list")}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                    viewMode === "list"
                      ? "bg-[#424242] text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                  title="List View"
                >
                  <ListViewIcon className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setViewMode("grid")}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                    viewMode === "grid"
                      ? "bg-[#424242] text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                  title="Grid View"
                >
                  <DotsGridIcon className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Hidden Zip File Input */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,application/zip"
                onChange={handleZipImport}
                className="hidden"
              />

              {/* Import Dropdown Pill */}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-4 rounded-full bg-[#252525] hover:bg-[#2c2c2c] border border-white/5 text-zinc-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Import Project from Zip"
              >
                <span>Import</span>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
              </button>

              {/* + New Button — Opens Popup */}
              <button
                onClick={() => {
                  setNewProjectName("");
                  setIsNewModalOpen(true);
                }}
                className="h-9 px-4 rounded-full bg-white hover:bg-zinc-200 text-black text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-black stroke-[2.5]" />
                <span>New</span>
                <ChevronDown className="w-3.5 h-3.5 text-black stroke-[2.5]" />
              </button>
            </div>
          </header>

          {/* Projects View */}
          <section className="flex-1 px-8 pt-4 overflow-y-auto custom-scrollbar">
            {filteredProjects.length === 0 ? (
              <div className="flex flex-col items-center justify-center min-h-[460px] h-full text-center select-none py-6 pointer-events-none">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/epty.png"
                  alt="No projects yet"
                  style={{ mixBlendMode: "screen" }}
                  className="w-72 sm:w-80 max-w-full h-auto object-contain mb-3 select-none pointer-events-none opacity-80"
                />
                <p className="text-sm font-medium text-zinc-300">
                  {searchQuery ? "No matching projects" : "No projects yet"}
                </p>
                <p className="text-xs text-zinc-500 mt-1 max-w-xs">
                  {searchQuery
                    ? "Try a different search query."
                    : "Click '+ New' above to create your first LaTeX project."}
                </p>
              </div>
            ) : viewMode === "grid" ? (
              <div className="flex flex-wrap gap-7">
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
              <div className="flex flex-col divide-y divide-zinc-800/60 max-w-3xl">
                {filteredProjects.map((project) => (
                  <div
                    key={project.id}
                    onClick={() => openProject(project)}
                    className="group flex items-center justify-between py-3 px-3 hover:bg-white/[0.03] rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-7 bg-white rounded flex items-center justify-center shrink-0">
                        <div className="w-5 h-0.5 bg-zinc-400 rounded" />
                      </div>
                      <span className="text-xs font-medium text-zinc-200">
                        {project.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-zinc-500">{project.updated}</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setProjectToDelete(project);
                        }}
                        title="Delete project"
                        className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-rose-400 transition-opacity p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
      )}

      {/* Create Project Modal Popup */}
      {isNewModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.75)", backdropFilter: "blur(4px)" }}
          onClick={() => setIsNewModalOpen(false)}
        >
          <div
            style={{
              width: "420px",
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
            {/* Modal Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 600, color: "#ffffff", letterSpacing: "-0.01em" }}>
                Create New Project
              </h3>
              <button
                type="button"
                onClick={() => setIsNewModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white transition-colors cursor-pointer"
                style={{ backgroundColor: "rgba(255, 255, 255, 0.05)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body / Form */}
            <form onSubmit={handleCreateProject} style={{ marginTop: "22px" }}>
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "12.5px",
                    fontWeight: 500,
                    color: "#a1a1aa",
                    marginBottom: "8px",
                  }}
                >
                  Project Name
                </label>
                <input
                  type="text"
                  autoFocus
                  placeholder="e.g. Research Paper, Thesis, Resume"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setIsNewModalOpen(false);
                    }
                  }}
                  style={{
                    width: "100%",
                    height: "44px",
                    padding: "0 16px",
                    backgroundColor: "#121212",
                    border: "1px solid rgba(255, 255, 255, 0.1)",
                    borderRadius: "14px",
                    fontSize: "13px",
                    color: "#ffffff",
                    outline: "none",
                    boxSizing: "border-box",
                    transition: "border-color 0.15s ease",
                  }}
                  onFocus={(e) => (e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.35)")}
                  onBlur={(e) => (e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.1)")}
                />
              </div>

              {/* Modal Actions */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  gap: "10px",
                  marginTop: "26px",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setIsNewModalOpen(false);
                    setNewProjectName("");
                  }}
                  style={{
                    padding: "8px 20px",
                    borderRadius: "9999px",
                    fontSize: "12.5px",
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
                  type="submit"
                  style={{
                    padding: "8px 24px",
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
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Project Confirmation Modal Popup */}
      {projectToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.75)", backdropFilter: "blur(4px)" }}
          onClick={() => setProjectToDelete(null)}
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
                  Delete Project
                </h3>
                <p style={{ margin: "6px 0 0 0", fontSize: "12.5px", lineHeight: "19px", color: "#a1a1aa" }}>
                  Are you sure you want to permanently delete{" "}
                  <span style={{ color: "#ffffff", fontWeight: 600 }}>
                    &ldquo;{projectToDelete.title}&rdquo;
                  </span>
                  ? This will delete all files in this project.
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
                onClick={() => setProjectToDelete(null)}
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
                onClick={confirmDeleteProject}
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
                Delete Project
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal Popup */}
      {isSettingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.75)", backdropFilter: "blur(4px)" }}
          onClick={() => setIsSettingsOpen(false)}
        >
          <div
            style={{
              width: "520px",
              maxWidth: "94vw",
              backgroundColor: "#181818",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: "24px",
              padding: "24px",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.8)",
              userSelect: "text",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "9999px",
                    backgroundColor: "rgba(255, 255, 255, 0.06)",
                    border: "1px solid rgba(255, 255, 255, 0.1)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Settings style={{ width: "18px", height: "18px", color: "#e4e4e7" }} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 600, color: "#ffffff", letterSpacing: "-0.01em" }}>
                    Settings
                  </h3>
                  <p style={{ margin: "2px 0 0 0", fontSize: "12px", color: "#a1a1aa" }}>
                    Configure default compiler and editor options
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "9999px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "transparent",
                  border: "none",
                  color: "#a1a1aa",
                  cursor: "pointer",
                }}
                className="hover:bg-white/10 hover:text-white transition-colors"
              >
                <X style={{ width: "16px", height: "16px" }} />
              </button>
            </div>

            {/* Content Sections */}
            <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
              {/* LaTeX Compiler Engine */}
              <div
                style={{
                  padding: "14px 16px",
                  backgroundColor: "#202020",
                  borderRadius: "16px",
                  border: "1px solid rgba(255, 255, 255, 0.06)",
                }}
              >
                <div style={{ fontSize: "12.5px", fontWeight: 600, color: "#f4f4f5", marginBottom: "4px" }}>
                  Default TeX Engine
                </div>
                <div style={{ fontSize: "11.5px", color: "#9ca3af", marginBottom: "12px" }}>
                  Used when building LaTeX documents in Coral projects
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
                  {[
                    { id: "pdflatex", label: "pdfLaTeX", tag: "Standard / Fast" },
                    { id: "xelatex", label: "XeLaTeX", tag: "Unicode & Fonts" },
                    { id: "lualatex", label: "LuaLaTeX", tag: "Modern Lua" },
                  ].map((engine) => {
                    const isSelected = defaultEngine === engine.id;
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
                          borderRadius: "12px",
                          backgroundColor: isSelected ? "#333333" : "#282828",
                          border: isSelected
                            ? "1px solid rgba(255, 255, 255, 0.25)"
                            : "1px solid rgba(255, 255, 255, 0.05)",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                        }}
                        className="hover:bg-[#303030]"
                      >
                        <span
                          style={{
                            fontSize: "12px",
                            fontWeight: isSelected ? 600 : 500,
                            color: isSelected ? "#ffffff" : "#d4d4d8",
                          }}
                        >
                          {engine.label}
                        </span>
                        <span style={{ fontSize: "10px", color: isSelected ? "#a1a1aa" : "#71717a", marginTop: "2px" }}>
                          {engine.tag}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Editor Preferences */}
              <div
                style={{
                  padding: "14px 16px",
                  backgroundColor: "#202020",
                  borderRadius: "16px",
                  border: "1px solid rgba(255, 255, 255, 0.06)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "14px",
                }}
              >
                {/* Font Size */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontSize: "12.5px", fontWeight: 600, color: "#f4f4f5" }}>
                      Editor Font Size
                    </div>
                    <div style={{ fontSize: "11.5px", color: "#9ca3af" }}>
                      Monaco code editor font size
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "4px" }}>
                    {["12", "13", "14", "15", "16"].map((size) => {
                      const isSelected = editorFontSize === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => updateEditorFontSize(size)}
                          style={{
                            padding: "4px 10px",
                            borderRadius: "8px",
                            fontSize: "11.5px",
                            fontWeight: isSelected ? 600 : 500,
                            backgroundColor: isSelected ? "#3f3f46" : "#282828",
                            color: isSelected ? "#ffffff" : "#a1a1aa",
                            border: isSelected
                              ? "1px solid rgba(255, 255, 255, 0.2)"
                              : "1px solid rgba(255, 255, 255, 0.05)",
                            cursor: "pointer",
                          }}
                        >
                          {size}px
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Word Wrap */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontSize: "12.5px", fontWeight: 600, color: "#f4f4f5" }}>
                      Word Wrap
                    </div>
                    <div style={{ fontSize: "11.5px", color: "#9ca3af" }}>
                      Wrap long lines in the code editor
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      onClick={() => updateEditorWordWrap(true)}
                      style={{
                        padding: "4px 12px",
                        borderRadius: "8px",
                        fontSize: "11.5px",
                        fontWeight: editorWordWrap ? 600 : 500,
                        backgroundColor: editorWordWrap ? "#3f3f46" : "#282828",
                        color: editorWordWrap ? "#ffffff" : "#a1a1aa",
                        border: editorWordWrap
                          ? "1px solid rgba(255, 255, 255, 0.2)"
                          : "1px solid rgba(255, 255, 255, 0.05)",
                        cursor: "pointer",
                      }}
                    >
                      On
                    </button>
                    <button
                      type="button"
                      onClick={() => updateEditorWordWrap(false)}
                      style={{
                        padding: "4px 12px",
                        borderRadius: "8px",
                        fontSize: "11.5px",
                        fontWeight: !editorWordWrap ? 600 : 500,
                        backgroundColor: !editorWordWrap ? "#3f3f46" : "#282828",
                        color: !editorWordWrap ? "#ffffff" : "#a1a1aa",
                        border: !editorWordWrap
                          ? "1px solid rgba(255, 255, 255, 0.2)"
                          : "1px solid rgba(255, 255, 255, 0.05)",
                        cursor: "pointer",
                      }}
                    >
                      Off
                    </button>
                  </div>
                </div>
              </div>

              {/* AI Assistant Configuration */}
              <div
                style={{
                  padding: "14px 16px",
                  backgroundColor: "#202020",
                  borderRadius: "16px",
                  border: "1px solid rgba(255, 255, 255, 0.06)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <div style={{ fontSize: "12.5px", fontWeight: 600, color: "#f4f4f5" }}>
                      AI Assistant
                    </div>
                    <span
                      style={{
                        fontSize: "10px",
                        padding: "2px 8px",
                        borderRadius: "9999px",
                        backgroundColor: getActiveApiKey(aiSettings) ? "rgba(34, 197, 94, 0.15)" : "rgba(255, 255, 255, 0.06)",
                        color: getActiveApiKey(aiSettings) ? "#4ade80" : "#a1a1aa",
                        border: getActiveApiKey(aiSettings) ? "1px solid rgba(34, 197, 94, 0.3)" : "1px solid rgba(255, 255, 255, 0.1)",
                      }}
                    >
                      {getActiveApiKey(aiSettings)
                        ? `${aiSettings.provider === "gemini" ? "Gemini" : aiSettings.provider === "openrouter" ? "OpenRouter" : "OpenAI"} Active`
                        : "No API Key"}
                    </span>
                  </div>
                  <div style={{ fontSize: "11.5px", color: "#9ca3af", marginTop: "2px" }}>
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
                    padding: "6px 14px",
                    borderRadius: "9999px",
                    fontSize: "11.5px",
                    fontWeight: 500,
                    backgroundColor: "#282828",
                    color: "#f4f4f5",
                    border: "1px solid rgba(255, 255, 255, 0.1)",
                    cursor: "pointer",
                  }}
                  className="hover:bg-white/10 transition-colors"
                >
                  <SlidersHorizontal style={{ width: "13px", height: "13px", color: "#a1a1aa" }} />
                  <span>Configure</span>
                </button>
              </div>

              {/* Maintenance / Storage */}
              <div
                style={{
                  padding: "14px 16px",
                  backgroundColor: "#202020",
                  borderRadius: "16px",
                  border: "1px solid rgba(255, 255, 255, 0.06)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div style={{ fontSize: "12.5px", fontWeight: 600, color: "#f4f4f5" }}>
                    Storage Maintenance
                  </div>
                  <div style={{ fontSize: "11.5px", color: "#9ca3af" }}>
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
                    padding: "6px 14px",
                    borderRadius: "9999px",
                    fontSize: "11.5px",
                    fontWeight: 500,
                    backgroundColor: cacheCleaned ? "rgba(34, 197, 94, 0.2)" : "#282828",
                    color: cacheCleaned ? "#4ade80" : "#d4d4d8",
                    border: cacheCleaned
                      ? "1px solid rgba(34, 197, 94, 0.4)"
                      : "1px solid rgba(255, 255, 255, 0.1)",
                    cursor: "pointer",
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

            {/* Bottom Actions */}
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                marginTop: "20px",
                paddingTop: "16px",
                borderTop: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                style={{
                  padding: "8px 24px",
                  borderRadius: "9999px",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  color: "#000000",
                  backgroundColor: "#ffffff",
                  border: "none",
                  cursor: "pointer",
                  transition: "opacity 0.15s ease",
                }}
                className="hover:opacity-90"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Assistant Setup Dialog */}
      <AiSettingsDialog
        isOpen={isAiDialogOpen}
        onClose={() => setIsAiDialogOpen(false)}
        onSaved={(saved) => setAiSettings(saved)}
      />
    </div>
  );
}
