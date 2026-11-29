/**
 * Git & GitHub integration client for Coral TeX.
 * Communicates with the Tauri Rust backend for local Git operations
 * and the GitHub REST API for account, repository, and publishing workflows.
 */

export interface GitProjectFile {
  name: string;
  content: string;
}

export interface GitFileChange {
  path: string;
  status: string; // "M" | "A" | "D" | "R" | "?"
}

export interface GitStatusResult {
  git_available: boolean;
  gh_available: boolean;
  initialized: boolean;
  branch: string;
  branches: string[];
  ahead: number;
  behind: number;
  remote_url: string | null;
  staged: GitFileChange[];
  unstaged: GitFileChange[];
  untracked: GitFileChange[];
}

export interface GitCommitEntry {
  hash: string;
  short_hash: string;
  author: string;
  date: string;
  message: string;
}

export interface GitSyncResult {
  success: boolean;
  message: string;
  files: GitProjectFile[] | null;
}

export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
  email: string | null;
}

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  private: boolean;
  clone_url: string;
  html_url: string;
  default_branch: string;
  updated_at: string;
}

export interface GitSettings {
  githubToken: string;
  authorName: string;
  authorEmail: string;
}

const TOKEN_KEY = "coral_github_token";
const AUTHOR_NAME_KEY = "coral_git_author_name";
const AUTHOR_EMAIL_KEY = "coral_git_author_email";
const USER_CACHE_KEY = "coral_github_user";

export function getGitSettings(): GitSettings {
  if (typeof window === "undefined") {
    return { githubToken: "", authorName: "", authorEmail: "" };
  }
  return {
    githubToken: localStorage.getItem(TOKEN_KEY) || "",
    authorName: localStorage.getItem(AUTHOR_NAME_KEY) || "",
    authorEmail: localStorage.getItem(AUTHOR_EMAIL_KEY) || "",
  };
}

export function saveGitSettings(settings: GitSettings): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, settings.githubToken.trim());
  localStorage.setItem(AUTHOR_NAME_KEY, settings.authorName.trim());
  localStorage.setItem(AUTHOR_EMAIL_KEY, settings.authorEmail.trim());
}

export function getCachedGitHubUser(): GitHubUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as GitHubUser) : null;
  } catch {
    return null;
  }
}

export function setCachedGitHubUser(user: GitHubUser | null): void {
  if (typeof window === "undefined") return;
  if (user) {
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(USER_CACHE_KEY);
  }
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

export async function detectGhCliToken(): Promise<string | null> {
  try {
    return await tauriInvoke<string | null>("git_detect_gh_token");
  } catch {
    return null;
  }
}

export async function gitGetStatus(
  projectId: string,
  files: GitProjectFile[]
): Promise<GitStatusResult> {
  return tauriInvoke<GitStatusResult>("git_get_status", {
    projectId,
    files,
  });
}

export async function gitInit(
  projectId: string,
  files: GitProjectFile[]
): Promise<GitStatusResult> {
  return tauriInvoke<GitStatusResult>("git_init", {
    projectId,
    files,
  });
}

export async function gitStageFiles(
  projectId: string,
  paths: string[],
  stageAll = false
): Promise<GitStatusResult> {
  return tauriInvoke<GitStatusResult>("git_stage_files", {
    projectId,
    paths,
    stageAll,
  });
}

export async function gitUnstageFiles(
  projectId: string,
  paths: string[],
  unstageAll = false
): Promise<GitStatusResult> {
  return tauriInvoke<GitStatusResult>("git_unstage_files", {
    projectId,
    paths,
    unstageAll,
  });
}

export async function gitDiscardFile(
  projectId: string,
  path: string,
  isUntracked: boolean
): Promise<GitSyncResult> {
  return tauriInvoke<GitSyncResult>("git_discard_file", {
    projectId,
    path,
    isUntracked,
  });
}

export async function gitDiffFile(
  projectId: string,
  path: string,
  staged: boolean
): Promise<string> {
  return tauriInvoke<string>("git_diff_file", {
    projectId,
    path,
    staged,
  });
}

export async function gitCommit(
  projectId: string,
  message: string,
  authorName?: string,
  authorEmail?: string
): Promise<GitStatusResult> {
  return tauriInvoke<GitStatusResult>("git_commit", {
    projectId,
    message,
    authorName: authorName || null,
    authorEmail: authorEmail || null,
  });
}

export async function gitLog(
  projectId: string,
  limit = 25
): Promise<GitCommitEntry[]> {
  return tauriInvoke<GitCommitEntry[]>("git_log", {
    projectId,
    limit,
  });
}

export async function gitCheckoutBranch(
  projectId: string,
  branch: string,
  create = false
): Promise<GitSyncResult> {
  return tauriInvoke<GitSyncResult>("git_checkout_branch", {
    projectId,
    branch,
    create,
  });
}

export async function gitSetRemote(
  projectId: string,
  url: string
): Promise<GitStatusResult> {
  return tauriInvoke<GitStatusResult>("git_set_remote", {
    projectId,
    url,
  });
}

export async function gitPush(
  projectId: string,
  branch: string,
  token?: string
): Promise<GitSyncResult> {
  return tauriInvoke<GitSyncResult>("git_push", {
    projectId,
    branch,
    token: token || null,
  });
}

export async function gitPull(
  projectId: string,
  branch: string,
  token?: string
): Promise<GitSyncResult> {
  return tauriInvoke<GitSyncResult>("git_pull", {
    projectId,
    branch,
    token: token || null,
  });
}

export async function gitCloneRepo(
  projectId: string,
  url: string,
  token?: string
): Promise<GitProjectFile[]> {
  return tauriInvoke<GitProjectFile[]>("git_clone_repo", {
    projectId,
    url,
    token: token || null,
  });
}

export async function gitDeleteRepo(projectId: string): Promise<void> {
  try {
    await tauriInvoke<void>("git_delete_repo", { projectId });
  } catch {
    // Best-effort cleanup
  }
}

/* ── GitHub REST API ── */

function ghHeaders(token: string): Record<string, string> {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token.trim()}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

export async function fetchGitHubUser(token: string): Promise<GitHubUser> {
  const res = await fetch("https://api.github.com/user", {
    headers: ghHeaders(token),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.message || `GitHub auth failed (${res.status})`);
  }
  return res.json();
}

export async function fetchGitHubRepos(token: string): Promise<GitHubRepo[]> {
  const res = await fetch(
    "https://api.github.com/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator,organization_member",
    { headers: ghHeaders(token) }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.message || `Failed to load repositories (${res.status})`);
  }
  return res.json();
}

export async function createGitHubRepo(
  token: string,
  name: string,
  description: string,
  isPrivate: boolean
): Promise<GitHubRepo> {
  const res = await fetch("https://api.github.com/user/repos", {
    method: "POST",
    headers: {
      ...ghHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: name.trim(),
      description: description.trim() || undefined,
      private: isPrivate,
      auto_init: false,
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail = body?.errors?.[0]?.message || body?.message;
    throw new Error(detail || `Failed to create repository (${res.status})`);
  }
  return res.json();
}

export function extractGitHubRepoLabel(remoteUrl: string | null): string | null {
  if (!remoteUrl) return null;
  const match = remoteUrl.match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/i);
  return match ? match[1] : null;
}
