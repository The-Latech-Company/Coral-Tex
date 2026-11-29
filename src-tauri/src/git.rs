use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::Manager;

use crate::hidden_cmd;

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct GitProjectFile {
    pub name: String,
    pub content: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct GitFileChange {
    pub path: String,
    pub status: String, // "M", "A", "D", "R", "?"
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct GitStatusResult {
    pub git_available: bool,
    pub gh_available: bool,
    pub initialized: bool,
    pub branch: String,
    pub branches: Vec<String>,
    pub ahead: u32,
    pub behind: u32,
    pub remote_url: Option<String>,
    pub staged: Vec<GitFileChange>,
    pub unstaged: Vec<GitFileChange>,
    pub untracked: Vec<GitFileChange>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct GitCommitEntry {
    pub hash: String,
    pub short_hash: String,
    pub author: String,
    pub date: String,
    pub message: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct GitSyncResult {
    pub success: bool,
    pub message: String,
    pub files: Option<Vec<GitProjectFile>>,
}

fn sanitize_project_id(project_id: &str) -> String {
    let cleaned: String = project_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "default".to_string()
    } else {
        cleaned
    }
}

fn get_repo_dir(app: &tauri::AppHandle, project_id: &str) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))?;
    Ok(base.join("repos").join(sanitize_project_id(project_id)))
}

fn is_git_installed() -> bool {
    hidden_cmd("git")
        .arg("--version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn is_gh_installed() -> bool {
    hidden_cmd("gh")
        .arg("--version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn run_git(repo_dir: &Path, args: &[&str]) -> Result<std::process::Output, String> {
    hidden_cmd("git")
        .current_dir(repo_dir)
        .args(args)
        .output()
        .map_err(|e| format!("Failed to execute git: {}", e))
}

fn decode_data_url_bytes(content: &str) -> Option<Vec<u8>> {
    if !content.starts_with("data:") {
        return None;
    }
    let idx = content.find(";base64,")?;
    let b64 = &content[idx + 8..];
    base64::engine::general_purpose::STANDARD.decode(b64).ok()
}

fn is_binary_extension(ext: &str) -> bool {
    matches!(
        ext,
        "png"
            | "jpg"
            | "jpeg"
            | "gif"
            | "webp"
            | "bmp"
            | "ico"
            | "pdf"
            | "eps"
            | "ttf"
            | "otf"
            | "woff"
            | "woff2"
            | "zip"
            | "docx"
            | "xlsx"
            | "pptx"
    )
}

fn mime_for_ext(ext: &str) -> &'static str {
    match ext {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "pdf" => "application/pdf",
        "svg" => "image/svg+xml",
        _ => "application/octet-stream",
    }
}

fn should_skip_repo_path(rel_path: &str) -> bool {
    let lower = rel_path.to_lowercase();
    if lower == ".git" || lower.starts_with(".git/") || lower.contains("/.git/") {
        return true;
    }
    if lower == ".ds_store" || lower == "thumbs.db" {
        return true;
    }
    false
}

/// Write project files from the Coral editor into the local git working tree.
/// Removes tracked/untracked files that were deleted in Coral, while preserving `.git` and `.gitignore`.
fn sync_files_to_dir(repo_dir: &Path, files: &[GitProjectFile]) -> Result<(), String> {
    fs::create_dir_all(repo_dir).map_err(|e| format!("Failed to create repo dir: {}", e))?;

    let mut expected_paths: HashSet<String> = HashSet::new();
    expected_paths.insert(".gitignore".to_string());

    for file in files {
        let rel = file.name.replace('\\', "/").trim_start_matches('/').to_string();
        if rel.is_empty() || rel.contains("..") || should_skip_repo_path(&rel) {
            continue;
        }
        expected_paths.insert(rel.clone());

        let target = repo_dir.join(&rel);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent dir for {}: {}", rel, e))?;
        }

        if let Some(bytes) = decode_data_url_bytes(&file.content) {
            let needs_write = match fs::read(&target) {
                Ok(existing) => existing != bytes,
                Err(_) => true,
            };
            if needs_write {
                fs::write(&target, &bytes)
                    .map_err(|e| format!("Failed to write {}: {}", rel, e))?;
            }
        } else {
            let needs_write = match fs::read_to_string(&target) {
                Ok(existing) => existing != file.content,
                Err(_) => true,
            };
            if needs_write {
                fs::write(&target, file.content.as_bytes())
                    .map_err(|e| format!("Failed to write {}: {}", rel, e))?;
            }
        }
    }

    // Remove files in working tree that are no longer in Coral's project file list
    fn prune_removed(
        base: &Path,
        current: &Path,
        expected: &HashSet<String>,
    ) -> Result<(), String> {
        let entries = match fs::read_dir(current) {
            Ok(e) => e,
            Err(_) => return Ok(()),
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let file_name = entry.file_name().to_string_lossy().to_string();
            if file_name == ".git" {
                continue;
            }
            if path.is_dir() {
                prune_removed(base, &path, expected)?;
                if fs::read_dir(&path)
                    .map(|mut d| d.next().is_none())
                    .unwrap_or(false)
                {
                    let _ = fs::remove_dir(&path);
                }
            } else if let Ok(rel) = path.strip_prefix(base) {
                let rel_str = rel.to_string_lossy().replace('\\', "/");
                if !expected.contains(&rel_str) && !should_skip_repo_path(&rel_str) {
                    let _ = fs::remove_file(&path);
                }
            }
        }
        Ok(())
    }

    prune_removed(repo_dir, repo_dir, &expected_paths)?;
    Ok(())
}

/// Read all project files from the git working tree back into Coral's format.
fn read_files_from_dir(repo_dir: &Path) -> Result<Vec<GitProjectFile>, String> {
    let mut result = Vec::new();

    fn walk(base: &Path, current: &Path, out: &mut Vec<GitProjectFile>) -> Result<(), String> {
        let entries = fs::read_dir(current)
            .map_err(|e| format!("Failed to read directory {:?}: {}", current, e))?;
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name == ".git" || name == ".DS_Store" || name == "Thumbs.db" {
                continue;
            }
            if path.is_dir() {
                walk(base, &path, out)?;
            } else if let Ok(rel) = path.strip_prefix(base) {
                let rel_str = rel.to_string_lossy().replace('\\', "/");
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase();

                if is_binary_extension(&ext) {
                    if let Ok(bytes) = fs::read(&path) {
                        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
                        let mime = mime_for_ext(&ext);
                        out.push(GitProjectFile {
                            name: rel_str,
                            content: format!("data:{};base64,{}", mime, b64),
                        });
                    }
                } else if let Ok(bytes) = fs::read(&path) {
                    match String::from_utf8(bytes.clone()) {
                        Ok(text) => {
                            out.push(GitProjectFile {
                                name: rel_str,
                                content: text,
                            });
                        }
                        Err(_) => {
                            let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
                            let mime = mime_for_ext(&ext);
                            out.push(GitProjectFile {
                                name: rel_str,
                                content: format!("data:{};base64,{}", mime, b64),
                            });
                        }
                    }
                }
            }
        }
        Ok(())
    }

    walk(repo_dir, repo_dir, &mut result)?;
    result.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(result)
}

fn ensure_default_gitignore(repo_dir: &Path) {
    let gitignore_path = repo_dir.join(".gitignore");
    if !gitignore_path.exists() {
        let content = "# LaTeX build artifacts\n*.aux\n*.log\n*.out\n*.toc\n*.lof\n*.lot\n*.fls\n*.fdb_latexmk\n*.synctex.gz\n*.nav\n*.snm\n*.vrb\n*.bcf\n*.run.xml\n*.bbl\n*.blg\n*.dvi\n*.pdf\n\n# OS files\n.DS_Store\nThumbs.db\n";
        let _ = fs::write(gitignore_path, content);
    }
}

fn parse_status(repo_dir: &Path) -> Result<GitStatusResult, String> {
    let git_available = is_git_installed();
    let gh_available = is_gh_installed();
    let initialized = git_available && repo_dir.join(".git").exists();

    if !initialized {
        return Ok(GitStatusResult {
            git_available,
            gh_available,
            initialized: false,
            branch: "main".to_string(),
            branches: Vec::new(),
            ahead: 0,
            behind: 0,
            remote_url: None,
            staged: Vec::new(),
            unstaged: Vec::new(),
            untracked: Vec::new(),
        });
    }

    let status_out = run_git(repo_dir, &["status", "--porcelain=v1", "-b", "-uall"])?;
    let status_str = String::from_utf8_lossy(&status_out.stdout);

    let mut branch = String::from("main");
    let mut ahead = 0u32;
    let mut behind = 0u32;
    let mut staged = Vec::new();
    let mut unstaged = Vec::new();
    let mut untracked = Vec::new();

    for line in status_str.lines() {
        if let Some(rest) = line.strip_prefix("## ") {
            // Examples:
            // "main...origin/main [ahead 1, behind 2]"
            // "No commits yet on main"
            if let Some(b) = rest.strip_prefix("No commits yet on ") {
                branch = b.trim().to_string();
            } else if let Some(b) = rest.strip_prefix("Initial commit on ") {
                branch = b.trim().to_string();
            } else {
                let main_part = rest.split("...").next().unwrap_or(rest);
                branch = main_part.split(' ').next().unwrap_or("main").trim().to_string();
                if let Some(bracket_start) = rest.find('[') {
                    let bracket = &rest[bracket_start..];
                    for part in bracket.trim_matches(|c| c == '[' || c == ']').split(',') {
                        let p = part.trim();
                        if let Some(n) = p.strip_prefix("ahead ") {
                            ahead = n.trim().parse().unwrap_or(0);
                        } else if let Some(n) = p.strip_prefix("behind ") {
                            behind = n.trim().parse().unwrap_or(0);
                        }
                    }
                }
            }
            continue;
        }

        if line.len() < 4 {
            continue;
        }
        let bytes = line.as_bytes();
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        let raw_path = line[3..].trim();
        let path = if let Some(arrow) = raw_path.rfind(" -> ") {
            raw_path[arrow + 4..].trim_matches('"').to_string()
        } else {
            raw_path.trim_matches('"').to_string()
        };

        if x == '?' && y == '?' {
            untracked.push(GitFileChange {
                path,
                status: "?".to_string(),
            });
            continue;
        }

        if x != ' ' && x != '?' {
            staged.push(GitFileChange {
                path: path.clone(),
                status: x.to_string(),
            });
        }
        if y != ' ' && y != '?' {
            unstaged.push(GitFileChange {
                path,
                status: y.to_string(),
            });
        }
    }

    // List local branches
    let mut branches = Vec::new();
    if let Ok(b_out) = run_git(repo_dir, &["branch", "--format=%(refname:short)"]) {
        for b in String::from_utf8_lossy(&b_out.stdout).lines() {
            let trimmed = b.trim();
            if !trimmed.is_empty() {
                branches.push(trimmed.to_string());
            }
        }
    }
    if branches.is_empty() && !branch.is_empty() {
        branches.push(branch.clone());
    }

    // Remote origin URL (strip any embedded credentials if present)
    let remote_url = run_git(repo_dir, &["remote", "get-url", "origin"])
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
        .map(|s| redact_url_token(&s));

    Ok(GitStatusResult {
        git_available,
        gh_available,
        initialized: true,
        branch,
        branches,
        ahead,
        behind,
        remote_url,
        staged,
        unstaged,
        untracked,
    })
}

fn redact_url_token(url: &str) -> String {
    if let Some(scheme_end) = url.find("://") {
        let after_scheme = &url[scheme_end + 3..];
        if let Some(at_pos) = after_scheme.find('@') {
            return format!("{}{}", &url[..scheme_end + 3], &after_scheme[at_pos + 1..]);
        }
    }
    url.to_string()
}

fn inject_github_token(url: &str, token: Option<&str>) -> String {
    let Some(tok) = token.map(|t| t.trim()).filter(|t| !t.is_empty()) else {
        return url.to_string();
    };
    if let Some(rest) = url.strip_prefix("https://") {
        let clean = rest.split('@').last().unwrap_or(rest);
        format!("https://x-access-token:{}@{}", tok, clean)
    } else {
        url.to_string()
    }
}

#[tauri::command]
pub fn git_detect_gh_token() -> Option<String> {
    let out = hidden_cmd("gh").args(["auth", "token"]).output().ok()?;
    if out.status.success() {
        let token = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !token.is_empty() {
            return Some(token);
        }
    }
    None
}

#[tauri::command]
pub async fn git_get_status(
    app: tauri::AppHandle,
    project_id: String,
    files: Vec<GitProjectFile>,
) -> Result<GitStatusResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        if is_git_installed() && repo_dir.join(".git").exists() {
            sync_files_to_dir(&repo_dir, &files)?;
        }
        parse_status(&repo_dir)
    })
    .await
    .map_err(|e| format!("Git status task error: {}", e))?
}

#[tauri::command]
pub async fn git_init(
    app: tauri::AppHandle,
    project_id: String,
    files: Vec<GitProjectFile>,
) -> Result<GitStatusResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !is_git_installed() {
            return Err("Git is not installed or not found on PATH.".to_string());
        }
        let repo_dir = get_repo_dir(&app, &project_id)?;
        fs::create_dir_all(&repo_dir)
            .map_err(|e| format!("Failed to create repository folder: {}", e))?;

        if !repo_dir.join(".git").exists() {
            let init_out = run_git(&repo_dir, &["init", "-b", "main"])?;
            if !init_out.status.success() {
                let fallback = run_git(&repo_dir, &["init"])?;
                if !fallback.status.success() {
                    return Err(String::from_utf8_lossy(&fallback.stderr).to_string());
                }
            }
        }

        ensure_default_gitignore(&repo_dir);
        sync_files_to_dir(&repo_dir, &files)?;
        parse_status(&repo_dir)
    })
    .await
    .map_err(|e| format!("Git init task error: {}", e))?
}

#[tauri::command]
pub async fn git_stage_files(
    app: tauri::AppHandle,
    project_id: String,
    paths: Vec<String>,
    stage_all: bool,
) -> Result<GitStatusResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        let out = if stage_all {
            run_git(&repo_dir, &["add", "-A"])?
        } else {
            let mut args = vec!["add", "--"];
            let refs: Vec<&str> = paths.iter().map(|s| s.as_str()).collect();
            args.extend(refs);
            run_git(&repo_dir, &args)?
        };
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
        parse_status(&repo_dir)
    })
    .await
    .map_err(|e| format!("Git stage task error: {}", e))?
}

#[tauri::command]
pub async fn git_unstage_files(
    app: tauri::AppHandle,
    project_id: String,
    paths: Vec<String>,
    unstage_all: bool,
) -> Result<GitStatusResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        let has_head = run_git(&repo_dir, &["rev-parse", "--verify", "HEAD"])
            .map(|o| o.status.success())
            .unwrap_or(false);

        let out = if !has_head {
            if unstage_all {
                run_git(&repo_dir, &["rm", "--cached", "-r", "-q", "."])?
            } else {
                let mut args = vec!["rm", "--cached", "-q", "--"];
                let refs: Vec<&str> = paths.iter().map(|s| s.as_str()).collect();
                args.extend(refs);
                run_git(&repo_dir, &args)?
            }
        } else if unstage_all {
            run_git(&repo_dir, &["reset", "HEAD"])?
        } else {
            let mut args = vec!["reset", "HEAD", "--"];
            let refs: Vec<&str> = paths.iter().map(|s| s.as_str()).collect();
            args.extend(refs);
            run_git(&repo_dir, &args)?
        };

        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
        parse_status(&repo_dir)
    })
    .await
    .map_err(|e| format!("Git unstage task error: {}", e))?
}

#[tauri::command]
pub async fn git_discard_file(
    app: tauri::AppHandle,
    project_id: String,
    path: String,
    is_untracked: bool,
) -> Result<GitSyncResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        if is_untracked {
            let target = repo_dir.join(&path);
            if target.exists() {
                fs::remove_file(&target)
                    .map_err(|e| format!("Failed to remove untracked file: {}", e))?;
            }
        } else {
            let out = run_git(&repo_dir, &["checkout", "--", &path])?;
            if !out.status.success() {
                return Err(String::from_utf8_lossy(&out.stderr).to_string());
            }
        }
        let files = read_files_from_dir(&repo_dir)?;
        Ok(GitSyncResult {
            success: true,
            message: format!("Discarded changes in {}", path),
            files: Some(files),
        })
    })
    .await
    .map_err(|e| format!("Git discard task error: {}", e))?
}

#[tauri::command]
pub async fn git_diff_file(
    app: tauri::AppHandle,
    project_id: String,
    path: String,
    staged: bool,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        let out = if staged {
            run_git(&repo_dir, &["diff", "--cached", "--", &path])?
        } else {
            run_git(&repo_dir, &["diff", "--", &path])?
        };
        let diff_str = String::from_utf8_lossy(&out.stdout).to_string();
        if diff_str.trim().is_empty() {
            // Untracked or newly added file: show file preview as added lines
            let target = repo_dir.join(&path);
            if let Ok(content) = fs::read_to_string(&target) {
                let mut preview = format!("--- /dev/null\n+++ b/{}\n", path);
                let lines: Vec<&str> = content.lines().collect();
                preview.push_str(&format!("@@ -0,0 +1,{} @@\n", lines.len()));
                for line in lines {
                    preview.push('+');
                    preview.push_str(line);
                    preview.push('\n');
                }
                return Ok(preview);
            }
        }
        Ok(diff_str)
    })
    .await
    .map_err(|e| format!("Git diff task error: {}", e))?
}

#[tauri::command]
pub async fn git_commit(
    app: tauri::AppHandle,
    project_id: String,
    message: String,
    author_name: Option<String>,
    author_email: Option<String>,
) -> Result<GitStatusResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        let msg = message.trim();
        if msg.is_empty() {
            return Err("Commit message cannot be empty.".to_string());
        }

        let mut cmd = hidden_cmd("git");
        cmd.current_dir(&repo_dir);
        if let Some(name) = author_name.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            cmd.args(["-c", &format!("user.name={}", name)]);
        }
        if let Some(email) = author_email.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            cmd.args(["-c", &format!("user.email={}", email)]);
        }
        cmd.args(["commit", "-m", msg]);

        let out = cmd
            .output()
            .map_err(|e| format!("Failed to execute git commit: {}", e))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).to_string();
            let stdout = String::from_utf8_lossy(&out.stdout).to_string();
            return Err(if err.trim().is_empty() { stdout } else { err });
        }
        parse_status(&repo_dir)
    })
    .await
    .map_err(|e| format!("Git commit task error: {}", e))?
}

#[tauri::command]
pub async fn git_log(
    app: tauri::AppHandle,
    project_id: String,
    limit: Option<u32>,
) -> Result<Vec<GitCommitEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        if !repo_dir.join(".git").exists() {
            return Ok(Vec::new());
        }
        let max_count = format!("-n{}", limit.unwrap_or(25));
        let out = run_git(
            &repo_dir,
            &[
                "log",
                &max_count,
                "--pretty=format:%H%x1f%h%x1f%an%x1f%ar%x1f%s",
            ],
        )?;
        if !out.status.success() {
            return Ok(Vec::new());
        }
        let text = String::from_utf8_lossy(&out.stdout);
        let mut commits = Vec::new();
        for line in text.lines() {
            let parts: Vec<&str> = line.split('\x1f').collect();
            if parts.len() >= 5 {
                commits.push(GitCommitEntry {
                    hash: parts[0].to_string(),
                    short_hash: parts[1].to_string(),
                    author: parts[2].to_string(),
                    date: parts[3].to_string(),
                    message: parts[4].to_string(),
                });
            }
        }
        Ok(commits)
    })
    .await
    .map_err(|e| format!("Git log task error: {}", e))?
}

#[tauri::command]
pub async fn git_checkout_branch(
    app: tauri::AppHandle,
    project_id: String,
    branch: String,
    create: bool,
) -> Result<GitSyncResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        let out = if create {
            run_git(&repo_dir, &["checkout", "-b", &branch])?
        } else {
            run_git(&repo_dir, &["checkout", &branch])?
        };
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
        let files = read_files_from_dir(&repo_dir)?;
        Ok(GitSyncResult {
            success: true,
            message: format!("Switched to branch {}", branch),
            files: Some(files),
        })
    })
    .await
    .map_err(|e| format!("Git checkout task error: {}", e))?
}

#[tauri::command]
pub async fn git_set_remote(
    app: tauri::AppHandle,
    project_id: String,
    url: String,
) -> Result<GitStatusResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        let clean_url = redact_url_token(url.trim());
        let has_origin = run_git(&repo_dir, &["remote", "get-url", "origin"])
            .map(|o| o.status.success())
            .unwrap_or(false);

        let out = if has_origin {
            run_git(&repo_dir, &["remote", "set-url", "origin", &clean_url])?
        } else {
            run_git(&repo_dir, &["remote", "add", "origin", &clean_url])?
        };
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
        parse_status(&repo_dir)
    })
    .await
    .map_err(|e| format!("Git remote task error: {}", e))?
}

#[tauri::command]
pub async fn git_push(
    app: tauri::AppHandle,
    project_id: String,
    branch: String,
    token: Option<String>,
) -> Result<GitSyncResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        let remote_out = run_git(&repo_dir, &["remote", "get-url", "origin"])?;
        if !remote_out.status.success() {
            return Err("No 'origin' remote configured. Link or publish to GitHub first.".to_string());
        }
        let clean_remote = String::from_utf8_lossy(&remote_out.stdout).trim().to_string();
        let auth_remote = inject_github_token(&clean_remote, token.as_deref());

        let refspec = format!("HEAD:{}", branch);
        let out = hidden_cmd("git")
            .current_dir(&repo_dir)
            .env("GIT_TERMINAL_PROMPT", "0")
            .args(["push", "-u", &auth_remote, &refspec])
            .output()
            .map_err(|e| format!("Failed to execute git push: {}", e))?;

        if !out.status.success() {
            let err = redact_url_token(&String::from_utf8_lossy(&out.stderr));
            return Err(err);
        }

        // Ensure upstream tracking is set for clean origin
        let _ = run_git(
            &repo_dir,
            &["branch", "--set-upstream-to", &format!("origin/{}", branch), &branch],
        );

        Ok(GitSyncResult {
            success: true,
            message: format!("Pushed to origin/{}", branch),
            files: None,
        })
    })
    .await
    .map_err(|e| format!("Git push task error: {}", e))?
}

#[tauri::command]
pub async fn git_pull(
    app: tauri::AppHandle,
    project_id: String,
    branch: String,
    token: Option<String>,
) -> Result<GitSyncResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        let remote_out = run_git(&repo_dir, &["remote", "get-url", "origin"])?;
        if !remote_out.status.success() {
            return Err("No 'origin' remote configured.".to_string());
        }
        let clean_remote = String::from_utf8_lossy(&remote_out.stdout).trim().to_string();
        let auth_remote = inject_github_token(&clean_remote, token.as_deref());

        let out = hidden_cmd("git")
            .current_dir(&repo_dir)
            .env("GIT_TERMINAL_PROMPT", "0")
            .args(["pull", &auth_remote, &branch])
            .output()
            .map_err(|e| format!("Failed to execute git pull: {}", e))?;

        if !out.status.success() {
            let err = redact_url_token(&String::from_utf8_lossy(&out.stderr));
            return Err(err);
        }

        let files = read_files_from_dir(&repo_dir)?;
        let msg = String::from_utf8_lossy(&out.stdout).trim().to_string();
        Ok(GitSyncResult {
            success: true,
            message: if msg.is_empty() {
                "Pulled latest changes".to_string()
            } else {
                msg
            },
            files: Some(files),
        })
    })
    .await
    .map_err(|e| format!("Git pull task error: {}", e))?
}

#[tauri::command]
pub async fn git_clone_repo(
    app: tauri::AppHandle,
    project_id: String,
    url: String,
    token: Option<String>,
) -> Result<Vec<GitProjectFile>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !is_git_installed() {
            return Err("Git is not installed or not found on PATH.".to_string());
        }
        let repo_dir = get_repo_dir(&app, &project_id)?;
        if repo_dir.exists() {
            let _ = fs::remove_dir_all(&repo_dir);
        }
        if let Some(parent) = repo_dir.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create repos dir: {}", e))?;
        }

        let clean_url = redact_url_token(url.trim());
        let auth_url = inject_github_token(&clean_url, token.as_deref());

        let out = hidden_cmd("git")
            .env("GIT_TERMINAL_PROMPT", "0")
            .args(["clone", &auth_url, &repo_dir.to_string_lossy()])
            .output()
            .map_err(|e| format!("Failed to execute git clone: {}", e))?;

        if !out.status.success() {
            let err = redact_url_token(&String::from_utf8_lossy(&out.stderr));
            return Err(err);
        }

        // Scrub token from origin remote URL inside .git/config
        let _ = run_git(&repo_dir, &["remote", "set-url", "origin", &clean_url]);

        read_files_from_dir(&repo_dir)
    })
    .await
    .map_err(|e| format!("Git clone task error: {}", e))?
}

#[tauri::command]
pub async fn git_delete_repo(app: tauri::AppHandle, project_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = get_repo_dir(&app, &project_id)?;
        if repo_dir.exists() {
            let _ = fs::remove_dir_all(&repo_dir);
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("Git delete repo task error: {}", e))?
}
