"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  GitBranch,
  GitCommit,
  Plus,
  Minus,
  Undo2,
  ArrowUp,
  ArrowDown,
  Check,
  Loader2,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  FileText,
} from "lucide-react";
import {
  GitStatusResult,
  GitCommitEntry,
  GitHubUser,
  extractGitHubRepoLabel,
} from "@/lib/git";
import { GitHubIcon } from "./GitHubModal";

interface GitPanelProps {
  status: GitStatusResult | null;
  commits: GitCommitEntry[];
  ghUser: GitHubUser | null;
  isBusy: boolean;
  error: string | null;
  notice: string | null;
  onInitRepo: () => void;
  onStageFiles: (paths: string[], all?: boolean) => void;
  onUnstageFiles: (paths: string[], all?: boolean) => void;
  onDiscardFile: (path: string, isUntracked: boolean) => void;
  onViewDiff: (path: string, staged: boolean) => void;
  onCommit: (message: string, pushAfter?: boolean) => Promise<void>;
  onCheckoutBranch: (branch: string, create?: boolean) => void;
  onPush: () => void;
  onPull: () => void;
  onOpenPublishModal: () => void;
  onOpenSettingsModal: () => void;
}

function StatusBadge({ code }: { code: string }) {
  const color =
    code === "M"
      ? "text-amber-400"
      : code === "A" || code === "?"
        ? "text-emerald-400"
        : code === "D"
          ? "text-rose-400"
          : "text-sky-400";
  const label = code === "?" ? "U" : code;
  return (
    <span className={`text-[10px] font-mono font-semibold w-3 text-center shrink-0 ${color}`}>
      {label}
    </span>
  );
}

export default function GitPanel({
  status,
  commits,
  ghUser,
  isBusy,
  error,
  notice,
  onInitRepo,
  onStageFiles,
  onUnstageFiles,
  onDiscardFile,
  onViewDiff,
  onCommit,
  onCheckoutBranch,
  onPush,
  onPull,
  onOpenPublishModal,
  onOpenSettingsModal,
}: GitPanelProps) {
  const [commitMessage, setCommitMessage] = useState("");
  const [showBranchMenu, setShowBranchMenu] = useState(false);
  const [showNewBranch, setShowNewBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [showHistory, setShowHistory] = useState(true);
  const branchMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (branchMenuRef.current && !branchMenuRef.current.contains(e.target as Node)) {
        setShowBranchMenu(false);
      }
    };
    if (showBranchMenu) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showBranchMenu]);

  const handleCommitSubmit = async (pushAfter = false) => {
    if (!commitMessage.trim() || !status || status.staged.length === 0) return;
    await onCommit(commitMessage.trim(), pushAfter);
    setCommitMessage("");
  };

  const handleCreateBranch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newBranchName.trim().replace(/\s+/g, "-");
    if (!clean) return;
    onCheckoutBranch(clean, true);
    setNewBranchName("");
    setShowNewBranch(false);
    setShowBranchMenu(false);
  };

  const repoLabel = extractGitHubRepoLabel(status?.remote_url ?? null);
  const totalChanges = status
    ? status.staged.length + status.unstaged.length + status.untracked.length
    : 0;
  const canCommit = Boolean(status?.initialized && commitMessage.trim() && status.staged.length > 0 && !isBusy);

  if (status && !status.git_available) {
    return (
      <div className="p-1 text-xs text-zinc-400">
        <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/20 text-rose-300 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-medium text-xs">Git not found</div>
            <p className="text-[11px] text-rose-300/80 mt-1 leading-relaxed">
              Install Git and ensure <code className="text-rose-200">git</code> is available on your system PATH.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full text-xs select-none pt-1">
      {/* Compact Account & Remote Strip */}
      <div className="flex items-center justify-between gap-1.5 mb-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenSettingsModal}
          className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-[#161616] hover:bg-[#1e1e1e] border border-white/5 min-w-0 cursor-pointer transition-colors"
          title="GitHub & Git Author Settings"
        >
          {ghUser ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={ghUser.avatar_url}
                alt={ghUser.login}
                className="w-3.5 h-3.5 rounded-full shrink-0"
              />
              <span className="text-[11px] text-zinc-300 truncate">@{ghUser.login}</span>
            </>
          ) : (
            <>
              <GitHubIcon className="w-3 h-3 text-zinc-400 shrink-0" />
              <span className="text-[11px] text-zinc-400 truncate">Connect GitHub</span>
            </>
          )}
        </button>

        {status?.initialized && (
          <div ref={branchMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowBranchMenu((v) => !v)}
              disabled={isBusy}
              className="flex items-center gap-1 px-2 py-1 rounded-full bg-[#161616] hover:bg-[#1e1e1e] border border-white/5 text-[11px] text-zinc-300 cursor-pointer transition-colors max-w-[125px]"
              title={`Current branch: ${status.branch}`}
            >
              <GitBranch className="w-3 h-3 text-zinc-400 shrink-0" />
              <span className="truncate">{status.branch}</span>
              <ChevronDown className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
            </button>

            {showBranchMenu && (
              <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-[#181818] border border-white/10 shadow-2xl z-30 py-1 overflow-hidden">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Switch Branch
                </div>
                <div className="max-h-36 overflow-y-auto custom-scrollbar">
                  {status.branches.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => {
                        setShowBranchMenu(false);
                        if (b !== status.branch) onCheckoutBranch(b, false);
                      }}
                      className="w-full px-2.5 py-1.5 text-left text-[11.5px] flex items-center justify-between gap-2 hover:bg-white/[0.06] text-zinc-200 cursor-pointer transition-colors"
                    >
                      <span className="truncate">{b}</span>
                      {b === status.branch && <Check className="w-3 h-3 text-emerald-400 shrink-0" />}
                    </button>
                  ))}
                </div>
                <div className="border-t border-white/5 mt-1 pt-1 px-2 pb-1">
                  {showNewBranch ? (
                    <form onSubmit={handleCreateBranch} className="flex items-center gap-1">
                      <input
                        type="text"
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                        placeholder="new-branch"
                        autoFocus
                        className="flex-1 min-w-0 h-6 px-2 rounded-md bg-[#121212] border border-white/10 text-[11px] text-zinc-200 outline-none focus:border-white/25"
                      />
                      <button
                        type="submit"
                        className="h-6 px-2 rounded-md bg-white text-black text-[10.5px] font-medium cursor-pointer shrink-0"
                      >
                        Go
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowNewBranch(true)}
                      className="w-full px-1.5 py-1 rounded-md text-left text-[11px] text-zinc-400 hover:text-white hover:bg-white/[0.06] flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New Branch…</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Status Notices / Errors */}
      {error && (
        <div className="mb-2.5 px-2.5 py-2 rounded-xl bg-rose-950/35 border border-rose-500/20 text-[11px] text-rose-300 break-words leading-snug">
          {error}
        </div>
      )}
      {notice && !error && (
        <div className="mb-2.5 px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-300 break-words leading-snug">
          {notice}
        </div>
      )}

      {/* Not Initialized State */}
      {!status || !status.initialized ? (
        <div className="p-3 rounded-xl bg-[#141414] border border-white/5 space-y-3">
          <p className="text-[11.5px] text-zinc-400 leading-relaxed">
            Initialize Git to track LaTeX edits, commit snapshots, and sync with GitHub.
          </p>
          <button
            type="button"
            onClick={onInitRepo}
            disabled={isBusy}
            className="w-full h-8 rounded-full bg-white text-black hover:bg-zinc-200 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shadow-sm"
          >
            {isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <GitBranch className="w-3.5 h-3.5" />
            )}
            Initialize Repository
          </button>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-3 pr-0.5">
          {/* Remote / GitHub Sync Card */}
          {status.remote_url ? (
            <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#141414] border border-white/5">
              <button
                type="button"
                onClick={onOpenPublishModal}
                className="flex items-center gap-1.5 min-w-0 text-[11px] text-zinc-300 hover:text-white cursor-pointer truncate transition-colors"
                title={status.remote_url}
              >
                <GitHubIcon className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                <span className="truncate">{repoLabel || status.remote_url}</span>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onPull}
                  disabled={isBusy}
                  title="Pull from GitHub"
                  className="h-6 px-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[10.5px] text-zinc-200 flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
                >
                  <ArrowDown className="w-2.5 h-2.5" />
                  {status.behind > 0 && <span>{status.behind}</span>}
                </button>
                <button
                  type="button"
                  onClick={onPush}
                  disabled={isBusy}
                  title="Push to GitHub"
                  className="h-6 px-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[10.5px] text-zinc-200 flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
                >
                  <ArrowUp className="w-2.5 h-2.5" />
                  {status.ahead > 0 && <span>{status.ahead}</span>}
                </button>
                {repoLabel && (
                  <a
                    href={`https://github.com/${repoLabel}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Open on GitHub"
                    className="w-6 h-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenPublishModal}
              className="w-full h-8 rounded-full bg-[#181818] hover:bg-[#222222] border border-white/10 text-[11.5px] font-medium text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <GitHubIcon className="w-3.5 h-3.5 text-zinc-300" />
              <span>Publish to GitHub</span>
            </button>
          )}

          {/* Commit Composer */}
          <div className="rounded-xl bg-[#141414] border border-white/5 focus-within:border-white/15 p-2 space-y-2 transition-colors">
            <textarea
              rows={2}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleCommitSubmit(false);
                }
              }}
              placeholder="Commit message (Ctrl+Enter)"
              className="w-full bg-transparent text-[11.5px] text-zinc-200 placeholder:text-zinc-600 outline-none resize-none leading-relaxed"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCommitSubmit(false)}
                disabled={!canCommit}
                className={`flex-1 h-7 rounded-full font-medium text-[11px] flex items-center justify-center gap-1.5 transition-all ${
                  canCommit
                    ? "bg-white text-black hover:bg-zinc-200 cursor-pointer shadow-sm"
                    : "bg-white/[0.06] text-zinc-500 cursor-not-allowed"
                }`}
              >
                <Check className="w-3 h-3" />
                <span>
                  {status.staged.length > 0 ? `Commit (${status.staged.length})` : "Commit"}
                </span>
              </button>
              {status.remote_url && (
                <button
                  type="button"
                  onClick={() => handleCommitSubmit(true)}
                  disabled={!canCommit}
                  title="Commit & Push to GitHub"
                  className={`h-7 px-3 rounded-full text-[11px] font-medium flex items-center gap-1 transition-all ${
                    canCommit
                      ? "bg-white/10 hover:bg-white/20 text-zinc-200 cursor-pointer"
                      : "bg-white/[0.04] text-zinc-600 cursor-not-allowed"
                  }`}
                >
                  <ArrowUp className="w-3 h-3" />
                  <span>Push</span>
                </button>
              )}
            </div>
          </div>

          {/* Staged Changes */}
          {status.staged.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                  Staged ({status.staged.length})
                </span>
                <button
                  type="button"
                  onClick={() => onUnstageFiles([], true)}
                  title="Unstage All"
                  className="text-zinc-400 hover:text-white p-1 rounded-md hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <Minus className="w-3 h-3" />
                </button>
              </div>
              <div className="space-y-0.5">
                {status.staged.map((item) => (
                  <div
                    key={`staged-${item.path}`}
                    className="group flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg hover:bg-white/[0.05] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onViewDiff(item.path, true)}
                      className="flex items-center gap-1.5 flex-1 min-w-0 text-left text-[11.5px] text-zinc-200 cursor-pointer"
                      title={`View staged diff: ${item.path}`}
                    >
                      <FileText className="w-3 h-3 text-zinc-500 shrink-0" />
                      <span className="truncate">{item.path}</span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUnstageFiles([item.path], false)}
                        title="Unstage"
                        className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-white p-0.5 rounded hover:bg-white/10 cursor-pointer transition-opacity"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <StatusBadge code={item.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Unstaged & Untracked Changes */}
          <div className="space-y-1">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                Changes ({status.unstaged.length + status.untracked.length})
              </span>
              {status.unstaged.length + status.untracked.length > 0 && (
                <button
                  type="button"
                  onClick={() => onStageFiles([], true)}
                  title="Stage All Changes"
                  className="text-zinc-400 hover:text-white p-1 rounded-md hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <Plus className="w-3 h-3" />
                </button>
              )}
            </div>

            {totalChanges === 0 ? (
              <div className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-[#141414]/70 border border-white/5 text-[11px] text-zinc-500">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500/70 shrink-0" />
                <span>Working tree clean</span>
              </div>
            ) : status.unstaged.length + status.untracked.length === 0 ? (
              <div className="px-2 py-1.5 text-[11px] text-zinc-500">
                All changes staged
              </div>
            ) : (
              <div className="space-y-0.5">
                {status.unstaged.map((item) => (
                  <div
                    key={`unstaged-${item.path}`}
                    className="group flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg hover:bg-white/[0.05] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onViewDiff(item.path, false)}
                      className="flex items-center gap-1.5 flex-1 min-w-0 text-left text-[11.5px] text-zinc-300 cursor-pointer"
                      title={`View diff: ${item.path}`}
                    >
                      <FileText className="w-3 h-3 text-zinc-500 shrink-0" />
                      <span className="truncate">{item.path}</span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onDiscardFile(item.path, false)}
                        title="Discard Changes"
                        className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-rose-400 p-0.5 rounded hover:bg-white/10 cursor-pointer transition-opacity"
                      >
                        <Undo2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStageFiles([item.path], false)}
                        title="Stage"
                        className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-white p-0.5 rounded hover:bg-white/10 cursor-pointer transition-opacity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <StatusBadge code={item.status} />
                    </div>
                  </div>
                ))}
                {status.untracked.map((item) => (
                  <div
                    key={`untracked-${item.path}`}
                    className="group flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg hover:bg-white/[0.05] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onViewDiff(item.path, false)}
                      className="flex items-center gap-1.5 flex-1 min-w-0 text-left text-[11.5px] text-emerald-300/90 cursor-pointer"
                      title={`Preview new file: ${item.path}`}
                    >
                      <FileText className="w-3 h-3 text-emerald-500/60 shrink-0" />
                      <span className="truncate">{item.path}</span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onStageFiles([item.path], false)}
                        title="Stage"
                        className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-white p-0.5 rounded hover:bg-white/10 cursor-pointer transition-opacity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <StatusBadge code="?" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Commits */}
          <div className="pt-2 border-t border-white/5">
            <button
              type="button"
              onClick={() => setShowHistory(!showHistory)}
              className="w-full flex items-center justify-between px-1 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200 cursor-pointer transition-colors"
            >
              <span>Commits ({commits.length})</span>
              {showHistory ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>
            {showHistory && (
              <div className="space-y-1.5 mt-1.5">
                {commits.length === 0 ? (
                  <div className="px-2 py-1.5 text-[11px] text-zinc-500">No commits yet.</div>
                ) : (
                  commits.map((c) => (
                    <div
                      key={c.hash}
                      className="p-2.5 rounded-xl bg-[#141414] border border-white/5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-zinc-200 font-medium truncate">
                          {c.message}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                          {c.short_hash}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
                        <GitCommit className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{c.author}</span>
                        <span>·</span>
                        <span className="shrink-0">{c.date}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
