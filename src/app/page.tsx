"use client";

import React, { useState, useEffect } from "react";
import { Window } from "@tauri-apps/api/window";
import SplashScreen from "./components/SplashScreen";
import {
  Search,
  ChevronDown,
  AlertCircle,
  ChevronsUpDown,
  LayoutGrid,
} from "lucide-react";

// Geometric Rosette Logo matching the screenshot
function HelixLogo({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className={className}
    >
      <circle cx="12" cy="12" r="10" strokeOpacity="0.3" />
      <path
        d="M12 2C8.5 6 8.5 10 12 12C15.5 10 15.5 6 12 2Z"
        strokeOpacity="0.8"
      />
      <path
        d="M22 12C18 8.5 14 8.5 12 12C14 15.5 18 15.5 22 12Z"
        strokeOpacity="0.8"
      />
      <path
        d="M12 22C15.5 18 15.5 14 12 12C8.5 14 8.5 18 12 22Z"
        strokeOpacity="0.8"
      />
      <path
        d="M2 12C6 15.5 10 15.5 12 12C10 8.5 6 8.5 2 12Z"
        strokeOpacity="0.8"
      />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" fillOpacity="0.7" />
    </svg>
  );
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

// List view icon (two parallel bars with dots)
function ListViewIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className={className}
    >
      <line x1="3" y1="8" x2="5" y2="8" />
      <line x1="8" y1="8" x2="21" y2="8" />
      <line x1="3" y1="16" x2="5" y2="16" />
      <line x1="8" y1="16" x2="21" y2="16" />
    </svg>
  );
}

// Paper preview thumbnail representing compiled LaTeX page
function PaperThumbnail({ variant = 1 }: { variant?: number }) {
  return (
    <div className="w-32 h-24 bg-white rounded-[6px] shadow-sm flex flex-col p-2.5 overflow-hidden transition-transform duration-200 hover:scale-[1.02] cursor-pointer select-none">
      {variant === 1 ? (
        <div className="w-full h-full flex flex-col justify-start space-y-1">
          {/* Paper Title */}
          <div className="h-1 bg-zinc-700 w-16 mx-auto rounded-full mb-0.5" />
          <div className="h-0.5 bg-zinc-400 w-10 mx-auto rounded-full mb-1.5" />

          {/* Abstract / 2-column text mock */}
          <div className="grid grid-cols-2 gap-1.5 mt-0.5">
            <div className="space-y-0.5">
              <div className="h-0.5 bg-zinc-300 w-full rounded" />
              <div className="h-0.5 bg-zinc-300 w-10/12 rounded" />
              <div className="h-0.5 bg-zinc-300 w-11/12 rounded" />
              <div className="h-0.5 bg-zinc-300 w-8/12 rounded" />
              {/* Formula box */}
              <div className="h-2 border border-zinc-200 rounded my-0.5 flex items-center justify-center">
                <div className="h-0.5 bg-zinc-400 w-4 rounded" />
              </div>
              <div className="h-0.5 bg-zinc-300 w-full rounded" />
              <div className="h-0.5 bg-zinc-300 w-9/12 rounded" />
            </div>
            <div className="space-y-0.5">
              <div className="h-0.5 bg-zinc-300 w-full rounded" />
              <div className="h-0.5 bg-zinc-300 w-11/12 rounded" />
              <div className="h-0.5 bg-zinc-300 w-8/12 rounded" />
              <div className="h-0.5 bg-zinc-300 w-10/12 rounded" />
              <div className="h-0.5 bg-zinc-300 w-full rounded" />
              <div className="h-0.5 bg-zinc-300 w-7/12 rounded" />
              <div className="h-0.5 bg-zinc-300 w-9/12 rounded" />
            </div>
          </div>
        </div>
      ) : (
        <div className="w-full h-full flex flex-col justify-start space-y-1">
          {/* Sparse header mock */}
          <div className="h-1 bg-zinc-600 w-12 mx-auto rounded-full mt-1 mb-1" />
          <div className="h-0.5 bg-zinc-300 w-6 mx-auto rounded-full mb-2" />
          <div className="space-y-0.5 px-1">
            <div className="h-0.5 bg-zinc-200 w-full rounded" />
            <div className="h-0.5 bg-zinc-200 w-4/5 rounded" />
          </div>
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [isTauri, setIsTauri] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    // detect tauri at runtime only
    setIsTauri(typeof window !== "undefined" && "__TAURI_INTERNALS__" in window);
  }, []);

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

  const projects = [
    { id: "1", title: "New Project", updated: "12m", variant: 1 },
    { id: "2", title: "New Project", updated: "15m", variant: 2 },
  ];

  return (
    <div className="flex flex-col h-screen w-screen bg-[#0d0d0d] overflow-hidden">
      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}
      {/* Frameless window title bar — draggable, blends with page */}
      <div
        className="flex items-center justify-between h-9 px-3 shrink-0 select-none bg-[#0d0d0d]"
        style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
      >
        {/* Left: just the app name — no logo in ribbon */}
        <span className="text-[11px] text-zinc-500 font-medium tracking-wide">Helix</span>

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
      <div className="flex flex-1 text-zinc-100 overflow-hidden font-sans select-none min-h-0">
      {/* Sidebar */}
      <aside className="w-64 flex flex-col justify-between py-3.5 px-3 bg-[#0d0d0d] shrink-0 border-r border-transparent">
        {/* Top Section */}
        <div className="flex flex-col space-y-3.5">
          {/* Sidebar Header: Logo & Collapse Button */}
          <div className="flex items-center justify-between px-1.5 pt-0.5">
            <button className="text-zinc-300 hover:text-white transition-colors">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/helixsvg.svg" alt="Helix" className="w-6 h-6 object-contain" />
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

        {/* Bottom Section: User / Sign In */}
        <div className="pt-2">
          <button className="w-full flex items-center justify-between px-2 py-2 rounded-lg hover:bg-white/5 text-zinc-300 transition-colors">
            <div className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/helixsvg.svg" alt="Helix" className="w-4 h-4 object-contain opacity-70" />
              <span className="text-[13px] font-normal text-zinc-200">Sign In</span>
            </div>
            <ChevronsUpDown className="w-3.5 h-3.5 text-zinc-500" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col bg-[#1a1a1a] rounded-tl-2xl rounded-bl-2xl overflow-hidden my-2 mr-2">
        {/* Top Header Bar */}
        <header className="h-14 px-6 flex items-center justify-between border-b border-transparent shrink-0">
          {/* Page Title */}
          <h1 className="text-[17px] font-semibold text-zinc-100 tracking-tight">
            Your Projects
          </h1>

          {/* Top Controls */}
          <div className="flex items-center gap-2.5">
            {/* Search Input */}
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-8 pl-8 pr-3 bg-[#242424] hover:bg-[#282828] focus:bg-[#282828] border border-white/5 focus:border-zinc-600 rounded-full text-xs text-zinc-200 placeholder:text-zinc-500 outline-none transition-all"
              />
            </div>

            {/* View Switcher (List / Grid) */}
            <div className="flex items-center bg-[#252525] p-0.5 rounded-md border border-white/5">
              <button
                onClick={() => setViewMode("list")}
                className={`p-1 rounded transition-colors ${
                  viewMode === "list"
                    ? "bg-[#383838] text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
                title="List View"
              >
                <ListViewIcon className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setViewMode("grid")}
                className={`p-1 rounded transition-colors ${
                  viewMode === "grid"
                    ? "bg-[#383838] text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
                title="Grid View"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Import Dropdown Button */}
            <button className="h-8 px-3.5 rounded-full bg-[#2a2a2a] hover:bg-[#323232] border border-white/5 text-zinc-200 text-xs font-medium flex items-center gap-1.5 transition-colors">
              <span>Import</span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            </button>

            {/* + New Dropdown Button */}
            <button className="h-8 px-3.5 rounded-full bg-white hover:bg-zinc-200 text-black text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm">
              <span>+ New</span>
              <ChevronDown className="w-3.5 h-3.5 text-black" />
            </button>
          </div>
        </header>

        {/* Projects View */}
        <section className="flex-1 px-8 pt-4 overflow-y-auto">
          {viewMode === "grid" ? (
            <div className="flex flex-wrap gap-7">
              {projects
                .filter((p) =>
                  p.title.toLowerCase().includes(searchQuery.toLowerCase())
                )
                .map((project) => (
                  <div
                    key={project.id}
                    className="flex flex-col items-center group w-32"
                  >
                    {/* Thumbnail preview */}
                    <PaperThumbnail variant={project.variant} />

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
              {projects.map((project) => (
                <div
                  key={project.id}
                  className="flex items-center justify-between py-3 px-3 hover:bg-white/[0.03] rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-7 bg-white rounded flex items-center justify-center shrink-0">
                      <div className="w-5 h-0.5 bg-zinc-400 rounded" />
                    </div>
                    <span className="text-xs font-medium text-zinc-200">
                      {project.title}
                    </span>
                  </div>
                  <span className="text-xs text-zinc-500">{project.updated}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
      </div>
    </div>
  );
}
