"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Key,
  Check,
  Loader2,
  Lock,
  Globe,
  Search,
  FolderGit2,
  LogOut,
  Sparkles,
} from "lucide-react";

export function GitHubIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}
import {
  GitHubUser,
  GitHubRepo,
  GitSettings,
  getGitSettings,
  saveGitSettings,
  getCachedGitHubUser,
  setCachedGitHubUser,
  fetchGitHubUser,
  fetchGitHubRepos,
  createGitHubRepo,
  detectGhCliToken,
} from "@/lib/git";

/* ── 1. GitHub Account & Git Author Settings Modal ── */

interface GitHubSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdated?: (user: GitHubUser | null, settings: GitSettings) => void;
}

export function GitHubSettingsModal({
  isOpen,
  onClose,
  onUpdated,
}: GitHubSettingsModalProps) {
  const [token, setToken] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [authorEmail, setAuthorEmail] = useState("");
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const s = getGitSettings();
    setToken(s.githubToken);
    setAuthorName(s.authorName);
    setAuthorEmail(s.authorEmail);
    setUser(getCachedGitHubUser());
    setError(null);
    setSavedNotice(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAutoDetect = async () => {
    setIsDetecting(true);
    setError(null);
    try {
      const detected = await detectGhCliToken();
      if (!detected) {
        setError("No active GitHub CLI (gh) session found. Paste a Personal Access Token below.");
        return;
      }
      setToken(detected);
      const profile = await fetchGitHubUser(detected);
      setUser(profile);
      setCachedGitHubUser(profile);
      const nextName = authorName || profile.name || profile.login;
      const nextEmail = authorEmail || profile.email || `${profile.login}@users.noreply.github.com`;
      setAuthorName(nextName);
      setAuthorEmail(nextEmail);
      const nextSettings = {
        githubToken: detected,
        authorName: nextName,
        authorEmail: nextEmail,
      };
      saveGitSettings(nextSettings);
      onUpdated?.(profile, nextSettings);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsDetecting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsTesting(true);
    try {
      let resolvedUser: GitHubUser | null = null;
      let nextName = authorName.trim();
      let nextEmail = authorEmail.trim();

      if (token.trim()) {
        resolvedUser = await fetchGitHubUser(token.trim());
        setCachedGitHubUser(resolvedUser);
        if (!nextName) nextName = resolvedUser.name || resolvedUser.login;
        if (!nextEmail) nextEmail = resolvedUser.email || `${resolvedUser.login}@users.noreply.github.com`;
        setAuthorName(nextName);
        setAuthorEmail(nextEmail);
      } else {
        setCachedGitHubUser(null);
      }

      setUser(resolvedUser);
      const nextSettings: GitSettings = {
        githubToken: token.trim(),
        authorName: nextName,
        authorEmail: nextEmail,
      };
      saveGitSettings(nextSettings);
      setSavedNotice(true);
      onUpdated?.(resolvedUser, nextSettings);
      setTimeout(() => {
        onClose();
      }, 400);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to verify GitHub token.");
    } finally {
      setIsTesting(false);
    }
  };

  const handleDisconnect = () => {
    setToken("");
    setUser(null);
    setCachedGitHubUser(null);
    const nextSettings = { githubToken: "", authorName, authorEmail };
    saveGitSettings(nextSettings);
    onUpdated?.(null, nextSettings);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[440px] rounded-xl bg-[#181818] border border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <GitHubIcon className="w-4 h-4 text-zinc-200" />
            <h3 className="text-sm font-semibold text-white">Git & GitHub Settings</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-4 space-y-4">
          {user && (
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.04] border border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={user.avatar_url}
                  alt={user.login}
                  className="w-8 h-8 rounded-full border border-white/15 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate">
                    {user.name || user.login}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">@{user.login}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
              >
                <LogOut className="w-3 h-3" />
                Disconnect
              </button>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-zinc-400" />
                GitHub Personal Access Token
              </label>
              <button
                type="button"
                onClick={handleAutoDetect}
                disabled={isDetecting}
                className="flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer disabled:opacity-50"
              >
                {isDetecting ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
                Detect from gh CLI
              </button>
            </div>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="ghp_... or github_pat_..."
              className="w-full h-8 px-2.5 rounded-lg bg-[#121212] border border-white/10 text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-white/25"
            />
            <p className="mt-1 text-[10.5px] text-zinc-500 leading-relaxed">
              Needs <code className="text-zinc-400">repo</code> scope (or fine-grained Contents read/write) to push, pull, and create repositories.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Git Author Name
              </label>
              <input
                type="text"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder="Your Name"
                className="w-full h-8 px-2.5 rounded-lg bg-[#121212] border border-white/10 text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-white/25"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Git Author Email
              </label>
              <input
                type="email"
                value={authorEmail}
                onChange={(e) => setAuthorEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-8 px-2.5 rounded-lg bg-[#121212] border border-white/10 text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-white/25"
              />
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-500/30 text-[11.5px] text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/10 text-xs text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isTesting}
              className="h-8 px-3.5 rounded-lg bg-white text-black hover:bg-zinc-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isTesting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : savedNotice ? (
                <Check className="w-3.5 h-3.5" />
              ) : null}
              {savedNotice ? "Saved" : "Save Settings"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── 2. Publish to GitHub / Link Remote Modal ── */

interface PublishGitHubModalProps {
  isOpen: boolean;
  defaultRepoName: string;
  currentRemoteUrl: string | null;
  onClose: () => void;
  onPublishNewRepo: (repo: GitHubRepo) => Promise<void>;
  onLinkRemoteUrl: (url: string) => Promise<void>;
  onOpenSettings: () => void;
}

export function PublishGitHubModal({
  isOpen,
  defaultRepoName,
  currentRemoteUrl,
  onClose,
  onPublishNewRepo,
  onLinkRemoteUrl,
  onOpenSettings,
}: PublishGitHubModalProps) {
  const [mode, setMode] = useState<"create" | "existing">("create");
  const [repoName, setRepoName] = useState("");
  const [description, setDescription] = useState("");
  const [isPrivate, setIsPrivate] = useState(true);
  const [remoteUrl, setRemoteUrl] = useState("");
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const settings = getGitSettings();
  const hasToken = Boolean(settings.githubToken);

  useEffect(() => {
    if (!isOpen) return;
    const slug = defaultRepoName
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "coral-latex-project";
    setRepoName(slug);
    setDescription("LaTeX project created in Coral TeX");
    setRemoteUrl(currentRemoteUrl || "");
    setError(null);
    setMode(hasToken ? "create" : "existing");
  }, [isOpen, defaultRepoName, currentRemoteUrl, hasToken]);

  useEffect(() => {
    if (!isOpen || mode !== "existing" || !hasToken) return;
    setLoadingRepos(true);
    fetchGitHubRepos(settings.githubToken)
      .then(setRepos)
      .catch(() => {})
      .finally(() => setLoadingRepos(false));
  }, [isOpen, mode, hasToken, settings.githubToken]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "create") {
        if (!hasToken) {
          throw new Error("Connect your GitHub token first to create a repository.");
        }
        const created = await createGitHubRepo(
          settings.githubToken,
          repoName,
          description,
          isPrivate
        );
        await onPublishNewRepo(created);
        onClose();
      } else {
        if (!remoteUrl.trim()) {
          throw new Error("Enter a valid Git remote URL.");
        }
        await onLinkRemoteUrl(remoteUrl.trim());
        onClose();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] rounded-xl bg-[#181818] border border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <GitHubIcon className="w-4 h-4 text-zinc-200" />
            <h3 className="text-sm font-semibold text-white">GitHub Repository</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="px-4 pt-3 flex items-center gap-1 border-b border-white/10">
          <button
            type="button"
            onClick={() => setMode("create")}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              mode === "create"
                ? "border-white text-white"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Create New Repo
          </button>
          <button
            type="button"
            onClick={() => setMode("existing")}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              mode === "existing"
                ? "border-white text-white"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Link Existing Remote
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          {mode === "create" ? (
            <>
              {!hasToken && (
                <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-500/25 flex items-center justify-between gap-2">
                  <span className="text-[11.5px] text-amber-200">
                    Connect a GitHub account to create & push repos.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSettings();
                    }}
                    className="px-2.5 py-1 rounded bg-white text-black text-[11px] font-medium shrink-0 cursor-pointer"
                  >
                    Connect
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Repository Name
                </label>
                <input
                  type="text"
                  required
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#121212] border border-white/10 text-xs text-zinc-100 outline-none focus:border-white/25"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#121212] border border-white/10 text-xs text-zinc-100 outline-none focus:border-white/25"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsPrivate(true)}
                  className={`flex items-center gap-2 p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                    isPrivate
                      ? "bg-white/10 border-white/25 text-white"
                      : "bg-[#121212] border-white/10 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <div>
                    <div className="text-xs font-medium">Private</div>
                    <div className="text-[10px] text-zinc-500">Only you can see</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrivate(false)}
                  className={`flex items-center gap-2 p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                    !isPrivate
                      ? "bg-white/10 border-white/25 text-white"
                      : "bg-[#121212] border-white/10 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <div>
                    <div className="text-xs font-medium">Public</div>
                    <div className="text-[10px] text-zinc-500">Visible on GitHub</div>
                  </div>
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Remote Repository URL
                </label>
                <input
                  type="url"
                  required
                  value={remoteUrl}
                  onChange={(e) => setRemoteUrl(e.target.value)}
                  placeholder="https://github.com/username/repo.git"
                  className="w-full h-8 px-2.5 rounded-lg bg-[#121212] border border-white/10 text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-white/25"
                />
              </div>

              {hasToken && (
                <div>
                  <div className="text-[11px] font-medium text-zinc-400 mb-1.5">
                    Or pick one of your GitHub repositories:
                  </div>
                  <div className="max-h-36 overflow-y-auto custom-scrollbar rounded-lg border border-white/10 bg-[#121212] divide-y divide-white/5">
                    {loadingRepos ? (
                      <div className="p-3 text-center text-xs text-zinc-500">
                        Loading repositories...
                      </div>
                    ) : repos.length === 0 ? (
                      <div className="p-3 text-center text-xs text-zinc-500">
                        No repositories found.
                      </div>
                    ) : (
                      repos.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setRemoteUrl(r.clone_url)}
                          className="w-full px-2.5 py-1.5 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="text-xs text-zinc-200 truncate">{r.full_name}</span>
                          <span className="text-[10px] text-zinc-500 shrink-0">
                            {r.private ? "Private" : "Public"}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-500/30 text-[11.5px] text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/10 text-xs text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (mode === "create" && !hasToken)}
              className="h-8 px-3.5 rounded-lg bg-white text-black hover:bg-zinc-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {mode === "create" ? "Create & Push" : "Save Remote"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── 3. Clone from GitHub Modal (Dashboard) ── */

interface CloneGitHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  onClone: (url: string, name: string) => Promise<void>;
  onOpenSettings: () => void;
}

export function CloneGitHubModal({
  isOpen,
  onClose,
  onClone,
  onOpenSettings,
}: CloneGitHubModalProps) {
  const [url, setUrl] = useState("");
  const [search, setSearch] = useState("");
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const settings = getGitSettings();
  const hasToken = Boolean(settings.githubToken);

  useEffect(() => {
    if (!isOpen) return;
    setUrl("");
    setSearch("");
    setError(null);
    if (hasToken) {
      setLoadingRepos(true);
      fetchGitHubRepos(settings.githubToken)
        .then(setRepos)
        .catch(() => {})
        .finally(() => setLoadingRepos(false));
    }
  }, [isOpen, hasToken, settings.githubToken]);

  if (!isOpen) return null;

  const filtered = repos.filter((r) =>
    r.full_name.toLowerCase().includes(search.toLowerCase())
  );

  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUrl = url.trim();
    if (!targetUrl) return;
    setError(null);
    setCloning(true);
    try {
      const repoName =
        targetUrl
          .split("/")
          .pop()
          ?.replace(/\.git$/i, "")
          .trim() || "GitHub Project";
      await onClone(targetUrl, repoName);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCloning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[480px] rounded-xl bg-[#181818] border border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <FolderGit2 className="w-4 h-4 text-zinc-200" />
            <h3 className="text-sm font-semibold text-white">Clone from GitHub</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
            >
              {hasToken ? "GitHub Connected" : "Connect Account"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleCloneSubmit} className="p-4 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">
              Repository URL
            </label>
            <input
              type="text"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://github.com/owner/latex-paper.git"
              className="w-full h-8 px-2.5 rounded-lg bg-[#121212] border border-white/10 text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-white/25"
            />
          </div>

          {hasToken && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 h-7 px-2 rounded-lg bg-[#121212] border border-white/10">
                <Search className="w-3 h-3 text-zinc-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter your GitHub repositories..."
                  className="flex-1 bg-transparent text-xs text-zinc-200 placeholder:text-zinc-600 outline-none"
                />
              </div>

              <div className="max-h-44 overflow-y-auto custom-scrollbar rounded-lg border border-white/10 bg-[#121212] divide-y divide-white/5">
                {loadingRepos ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    Loading your repositories...
                  </div>
                ) : filtered.length === 0 ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    No matching repositories.
                  </div>
                ) : (
                  filtered.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setUrl(r.clone_url)}
                      className={`w-full px-3 py-2 text-left hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer ${
                        url === r.clone_url ? "bg-white/10" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-200 truncate">
                          {r.full_name}
                        </div>
                        {r.description && (
                          <div className="text-[10.5px] text-zinc-500 truncate">
                            {r.description}
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400 shrink-0">
                        {r.private ? "Private" : "Public"}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-500/30 text-[11.5px] text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/10 text-xs text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={cloning || !url.trim()}
              className="h-8 px-3.5 rounded-lg bg-white text-black hover:bg-zinc-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {cloning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {cloning ? "Cloning..." : "Clone Repository"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── 4. Diff Viewer Modal ── */

interface GitDiffModalProps {
  isOpen: boolean;
  filePath: string;
  diffText: string;
  onClose: () => void;
}

export function GitDiffModal({
  isOpen,
  filePath,
  diffText,
  onClose,
}: GitDiffModalProps) {
  if (!isOpen) return null;

  const lines = diffText.split("\n");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[80vh] flex flex-col rounded-xl bg-[#141414] border border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 bg-[#181818] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-white">Diff</span>
            <span className="text-xs font-mono text-zinc-400 truncate">{filePath}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto custom-scrollbar p-3 font-mono text-[11.5px] leading-5">
          {diffText.trim() === "" ? (
            <div className="py-10 text-center text-zinc-500">No textual differences.</div>
          ) : (
            lines.map((line, idx) => {
              let cls = "text-zinc-300";
              if (line.startsWith("+") && !line.startsWith("+++")) {
                cls = "bg-emerald-500/15 text-emerald-300";
              } else if (line.startsWith("-") && !line.startsWith("---")) {
                cls = "bg-rose-500/15 text-rose-300";
              } else if (line.startsWith("@@")) {
                cls = "text-sky-400 bg-sky-500/10";
              } else if (
                line.startsWith("diff ") ||
                line.startsWith("index ") ||
                line.startsWith("---") ||
                line.startsWith("+++")
              ) {
                cls = "text-zinc-500";
              }
              return (
                <div key={idx} className={`px-2 whitespace-pre-wrap break-all ${cls}`}>
                  {line || " "}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
