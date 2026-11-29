"use client";

import React, { useState } from "react";
import {
  GitBranch,
  GitCommit,
  Plus,
  Minus,
  Undo2,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Check,
  Loader2,
  ExternalLink,
  Settings,
  ChevronDown,
  ChevronRight,
  AlertCircle,
} from "lucide-react";
import { GitHubIcon } from "./GitHubModal";
import {
  GitStatusResult,
  GitCommitEntry,
  GitHubUser,
  extractGitHubRepoLabel,
} from "@/lib/git";

interface GitPanelProps {
  status: GitStatusResult | null;
  commits: GitCommitEntry[];
  ghUser: GitHubUser | null;
  isBusy: boolean;
  error: string | null;
  notice: string | null;
  onRefresh: () => void;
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
  return <span className={`text-[10px] font-mono font-semibold shrink-0 ${color}`}>{label}</span>;
}

export default function GitPanel({
  status,
  commits,
  ghUser,
  isBusy,
  error,
  notice,
  onRefresh,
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
  const [showNewBranch, setShowNewBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [showHistory, setShowHistory] = useState(true);

  const handleCommitSubmit = async (pushAfter = false) => {
    if (!commitMessage.trim()) return;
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
  };

  const repoLabel = extractGitHubRepoLabel(status?.remote_url ?? null);

  if (status && !status.git_available) {
    return (
      <div className="p-2 text-xs text-zinc-400 space-y-2">
        <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-500/25 text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-medium">Git not found</div>
            <p className="text-[11px] text-rose-300/80 mt-0.5">
              Install Git for Windows/macOS/Linux and ensure <code className="text-rose-200">git</code> is on your PATH.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full text-xs select-none">
      {/* GitHub Account Pill + Quick Actions */}
      <div className="flex items-center justify-between gap-1.5 pb-2 mb-2 border-b border-white/5">
        <button
          type="button"
          onClick={onOpenSettingsModal}
          className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] min-w-0 cursor-pointer transition-colors"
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
              <span className="text-[11px] text-zinc-200 truncate">@{ghUser.login}</span>
            </>
          ) : (
            <>
              <GitHubIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="text-[11px] text-zinc-400 truncate">Connect GitHub</span>
            </>
          )}
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isBusy}
            title="Refresh Git Status"
            className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isBusy ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={onOpenSettingsModal}
            title="Git & GitHub Settings"
            className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <Settings className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Status Notices / Errors */}
      {error && (
        <div className="mb-2 px-2.5 py-1.5 rounded-md bg-rose-950/45 border border-rose-500/30 text-[11px] text-rose-300 break-words">
          {error}
        </div>
      )}
      {notice && !error && (
        <div className="mb-2 px-2.5 py-1.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300 break-words">
          {notice}
        </div>
      )}

      {/* Not Initialized State */}
      {!status || !status.initialized ? (
        <div className="py-4 px-1 space-y-3">
          <p className="text-[11.5px] text-zinc-400 leading-relaxed">
            This project is not yet a Git repository. Initialize version control to track changes, commit snapshots, and sync with GitHub.
          </p>
          <button
            type="button"
            onClick={onInitRepo}
            disabled={isBusy}
            className="w-full h-8 rounded-lg bg-white text-black hover:bg-zinc-200 font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
          >
            {isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <GitBranch className="w-3.5 h-3.5" />
            )}
            Initialize Git Repository
          </button>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto custom-scrollbar space-y-3 pr-0.5">
          {/* Branch & Remote Sync Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1">
              <div className="flex items-center gap-1 flex-1 min-w-0 h-7 px-2 rounded-md bg-white/[0.04] border border-white/[0.07]">
                <GitBranch className="w-3 h-3 text-zinc-400 shrink-0" />
                <select
                  value={status.branch}
                  onChange={(e) => onCheckoutBranch(e.target.value, false)}
                  disabled={isBusy}
                  className="flex-1 min-w-0 bg-transparent text-[11px] text-zinc-200 outline-none cursor-pointer truncate"
                >
                  {status.branches.map((b) => (
                    <option key={b} value={b} className="bg-[#181818] text-zinc-200">
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setShowNewBranch(!showNewBranch)}
                title="Create New Branch"
                className="w-7 h-7 rounded-md bg-white/[0.04] hover:bg-white/10 border border-white/[0.07] flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {showNewBranch && (
              <form onSubmit={handleCreateBranch} className="flex items-center gap-1">
                <input
                  type="text"
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="feature/new-section"
                  autoFocus
                  className="flex-1 min-w-0 h-7 px-2 rounded-md bg-[#121212] border border-white/15 text-[11px] text-zinc-200 outline-none"
                />
                <button
                  type="submit"
                  className="h-7 px-2 rounded-md bg-white text-black text-[11px] font-medium cursor-pointer shrink-0"
                >
                  Create
                </button>
              </form>
            )}

            {/* Remote / GitHub Sync Controls */}
            {status.remote_url ? (
              <div className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-md bg-white/[0.03] border border-white/[0.06]">
                <button
                  type="button"
                  onClick={onOpenPublishModal}
                  className="flex items-center gap-1.5 min-w-0 text-[11px] text-zinc-300 hover:text-white cursor-pointer truncate"
                  title={status.remote_url}
                >
                  <GitHubIcon className="w-3 h-3 shrink-0 text-zinc-400" />
                  <span className="truncate">{repoLabel || status.remote_url}</span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onPull}
                    disabled={isBusy}
                    title="Pull from GitHub"
                    className="h-5 px-1.5 rounded bg-white/[0.06] hover:bg-white/15 text-[10.5px] text-zinc-200 flex items-center gap-0.5 cursor-pointer disabled:opacity-50"
                  >
                    <ArrowDown className="w-2.5 h-2.5" />
                    {status.behind > 0 && <span>{status.behind}</span>}
                  </button>
                  <button
                    type="button"
                    onClick={onPush}
                    disabled={isBusy}
                    title="Push to GitHub"
                    className="h-5 px-1.5 rounded bg-white/[0.06] hover:bg-white/15 text-[10.5px] text-zinc-200 flex items-center gap-0.5 cursor-pointer disabled:opacity-50"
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
                      className="w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10"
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
                className="w-full h-7 rounded-md bg-white/[0.05] hover:bg-white/10 border border-white/[0.08] text-[11px] text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <GitHubIcon className="w-3.5 h-3.5" />
                Publish to GitHub
              </button>
            )}
          </div>

          {/* Commit Box */}
          <div className="space-y-1.5">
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
              className="w-full p-2 rounded-lg bg-[#121212] border border-white/10 text-[11.5px] text-zinc-200 placeholder:text-zinc-600 outline-none focus:border-white/25 resize-none"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCommitSubmit(false)}
                disabled={isBusy || !commitMessage.trim() || status.staged.length === 0}
                className="flex-1 h-7 rounded-md bg-white text-black hover:bg-zinc-200 font-medium text-[11px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
              >
                <Check className="w-3 h-3" />
                Commit ({status.staged.length})
              </button>
              {status.remote_url && (
                <button
                  type="button"
                  onClick={() => handleCommitSubmit(true)}
                  disabled={isBusy || !commitMessage.trim() || status.staged.length === 0}
                  title="Commit & Push to GitHub"
                  className="h-7 px-2.5 rounded-md bg-white/[0.08] hover:bg-white/15 border border-white/10 text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
                >
                  <ArrowUp className="w-3 h-3" />
                  Push
                </button>
              )}
            </div>
          </div>

          {/* Staged Changes */}
          {status.staged.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                  Staged Changes ({status.staged.length})
                </span>
                <button
                  type="button"
                  onClick={() => onUnstageFiles([], true)}
                  title="Unstage All"
                  className="text-zinc-400 hover:text-white p-0.5 rounded hover:bg-white/10 cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
              </div>
              <div className="space-y-0.5">
                {status.staged.map((item) => (
                  <div
                    key={`staged-${item.path}`}
                    className="group flex items-center justify-between gap-1.5 px-1.5 py-1 rounded hover:bg-white/[0.05]"
                  >
                    <button
                      type="button"
                      onClick={() => onViewDiff(item.path, true)}
                      className="flex-1 min-w-0 text-left text-[11.5px] text-zinc-200 truncate cursor-pointer"
                      title={`View staged diff: ${item.path}`}
                    >
                      {item.path}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUnstageFiles([item.path], false)}
                        title="Unstage"
                        className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-white p-0.5 rounded hover:bg-white/10 cursor-pointer"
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
                  className="text-zinc-400 hover:text-white p-0.5 rounded hover:bg-white/10 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              )}
            </div>

            {status.unstaged.length + status.untracked.length === 0 ? (
              <div className="px-2 py-2 text-[11px] text-zinc-500">
                Working tree clean
              </div>
            ) : (
              <div className="space-y-0.5">
                {status.unstaged.map((item) => (
                  <div
                    key={`unstaged-${item.path}`}
                    className="group flex items-center justify-between gap-1.5 px-1.5 py-1 rounded hover:bg-white/[0.05]"
                  >
                    <button
                      type="button"
                      onClick={() => onViewDiff(item.path, false)}
                      className="flex-1 min-w-0 text-left text-[11.5px] text-zinc-300 truncate cursor-pointer"
                      title={`View diff: ${item.path}`}
                    >
                      {item.path}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onDiscardFile(item.path, false)}
                        title="Discard Changes"
                        className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-rose-400 p-0.5 rounded hover:bg-white/10 cursor-pointer"
                      >
                        <Undo2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStageFiles([item.path], false)}
                        title="Stage"
                        className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-white p-0.5 rounded hover:bg-white/10 cursor-pointer"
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
                    className="group flex items-center justify-between gap-1.5 px-1.5 py-1 rounded hover:bg-white/[0.05]"
                  >
                    <button
                      type="button"
                      onClick={() => onViewDiff(item.path, false)}
                      className="flex-1 min-w-0 text-left text-[11.5px] text-emerald-300/90 truncate cursor-pointer"
                      title={`Preview new file: ${item.path}`}
                    >
                      {item.path}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onStageFiles([item.path], false)}
                        title="Stage"
                        className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-white p-0.5 rounded hover:bg-white/10 cursor-pointer"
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
          <div className="pt-1 border-t border-white/5">
            <button
              type="button"
              onClick={() => setShowHistory(!showHistory)}
              className="w-full flex items-center justify-between px-1 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              <span>Commits ({commits.length})</span>
              {showHistory ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>
            {showHistory && (
              <div className="space-y-1 mt-1">
                {commits.length === 0 ? (
                  <div className="px-2 py-1.5 text-[11px] text-zinc-500">No commits yet.</div>
                ) : (
                  commits.map((c) => (
                    <div
                      key={c.hash}
                      className="px-2 py-1.5 rounded-md bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.04]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11.5px] text-zinc-200 font-medium truncate">
                          {c.message}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                          {c.short_hash}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-zinc-500">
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
