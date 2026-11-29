use base64::Engine;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

mod git;

#[derive(serde::Serialize, serde::Deserialize, Debug)]
pub struct CompileResult {
    pub success: bool,
    pub pdf_base64: Option<String>,
    pub thumb_base64: Option<String>,
    pub pages_base64: Option<Vec<String>>,
    pub logs: String,
    pub error_message: Option<String>,
    pub error_line: Option<u32>,
}

#[derive(serde::Serialize, serde::Deserialize, Debug)]
pub struct EngineStatus {
    pub available: bool,
    pub engines: Vec<String>,
}

#[derive(serde::Serialize, serde::Deserialize, Debug)]
pub struct InstallResult {
    pub success: bool,
    pub method: String,
    pub message: String,
    pub logs: String,
}

pub(crate) fn hidden_cmd(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Resolve a TeX/PDF binary name, checking PATH first and then common Windows MiKTeX / TeX Live install folders.
fn resolve_tex_binary(bin: &str) -> String {
    if let Ok(out) = hidden_cmd(bin).arg("--version").output() {
        if out.status.success() {
            return bin.to_string();
        }
    }

    #[cfg(windows)]
    {
        let exe = if bin.to_lowercase().ends_with(".exe") {
            bin.to_string()
        } else {
            format!("{}.exe", bin)
        };

        let mut candidate_dirs: Vec<PathBuf> = Vec::new();
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            candidate_dirs.push(PathBuf::from(local_app).join("Programs").join("MiKTeX").join("miktex").join("bin").join("x64"));
        }
        if let Ok(prog_files) = std::env::var("ProgramFiles") {
            let pf = PathBuf::from(prog_files);
            candidate_dirs.push(pf.join("MiKTeX").join("miktex").join("bin").join("x64"));
            candidate_dirs.push(pf.join("MiKTeX 2.9").join("miktex").join("bin").join("x64"));
        }
        for year in ["2027", "2026", "2025", "2024", "2023", "2022"] {
            candidate_dirs.push(PathBuf::from(format!("C:\\texlive\\{}\\bin\\windows", year)));
            candidate_dirs.push(PathBuf::from(format!("C:\\texlive\\{}\\bin\\win32", year)));
        }

        for dir in candidate_dirs {
            let full = dir.join(&exe);
            if full.exists() {
                return full.to_string_lossy().to_string();
            }
        }
    }

    bin.to_string()
}

#[tauri::command]
fn check_latex_engines() -> EngineStatus {
    let candidates = ["pdflatex", "xelatex", "lualatex", "latexmk"];
    let mut available_engines = Vec::new();

    for &engine in &candidates {
        let resolved = resolve_tex_binary(engine);
        if let Ok(output) = hidden_cmd(&resolved).arg("--version").output() {
            if output.status.success() {
                available_engines.push(engine.to_string());
            }
        }
    }

    EngineStatus {
        available: !available_engines.is_empty(),
        engines: available_engines,
    }
}

#[tauri::command]
async fn install_latex_distribution() -> Result<InstallResult, String> {
    tauri::async_runtime::spawn_blocking(|| install_latex_distribution_inner())
        .await
        .map_err(|e| format!("Installer thread error: {}", e))?
}

fn install_latex_distribution_inner() -> Result<InstallResult, String> {
    #[cfg(not(windows))]
    {
        return Ok(InstallResult {
            success: false,
            method: "unsupported".to_string(),
            message: "Automatic installation is currently supported on Windows. Please install TeX Live or MacTeX using your package manager.".to_string(),
            logs: String::new(),
        });
    }

    #[cfg(windows)]
    {
        let mut logs = String::new();

        // 1. Try winget silent install of MiKTeX (includes pdflatex, xelatex, lualatex)
        if let Ok(winget_check) = hidden_cmd("winget").arg("--version").output() {
            if winget_check.status.success() {
                logs.push_str("Attempting MiKTeX install via winget...\n");
                let winget_res = hidden_cmd("winget")
                    .args([
                        "install",
                        "--id",
                        "MiKTeX.MiKTeX",
                        "--exact",
                        "--accept-package-agreements",
                        "--accept-source-agreements",
                        "--silent",
                    ])
                    .output();

                if let Ok(out) = winget_res {
                    let stdout = String::from_utf8_lossy(&out.stdout);
                    let stderr = String::from_utf8_lossy(&out.stderr);
                    logs.push_str(&stdout);
                    logs.push_str("\n");
                    logs.push_str(&stderr);

                    let status_after = check_latex_engines();
                    if status_after.available {
                        return Ok(InstallResult {
                            success: true,
                            method: "winget".to_string(),
                            message: format!(
                                "MiKTeX installed successfully ({}).",
                                status_after.engines.join(", ")
                            ),
                            logs,
                        });
                    }
                }
            }
        }

        // 2. Fallback: download official MiKTeX 64-bit basic installer and run unattended
        let installer_path = std::env::temp_dir().join("basic-miktex-x64.exe");
        let installer_url =
            "https://miktex.org/download/ctan/systems/win32/miktex/setup/windows-x64/basic-miktex-x64.exe";
        logs.push_str("\nDownloading official MiKTeX installer...\n");

        let dl_out = hidden_cmd("curl.exe")
            .args([
                "-L",
                "--fail",
                "--retry",
                "2",
                "-o",
                &installer_path.to_string_lossy(),
                installer_url,
            ])
            .output();

        let downloaded = match dl_out {
            Ok(out) if out.status.success() && installer_path.exists() => true,
            _ => {
                // PowerShell Invoke-WebRequest fallback
                let ps_cmd = format!(
                    "Invoke-WebRequest -Uri '{}' -OutFile '{}' -UseBasicParsing",
                    installer_url,
                    installer_path.to_string_lossy().replace('\'', "''")
                );
                matches!(
                    hidden_cmd("powershell").args(["-NoProfile", "-Command", &ps_cmd]).output(),
                    Ok(out) if out.status.success() && installer_path.exists()
                )
            }
        };

        if !downloaded {
            return Ok(InstallResult {
                success: false,
                method: "download".to_string(),
                message: "Could not download MiKTeX installer automatically. Please check your internet connection or download from miktex.org.".to_string(),
                logs,
            });
        }

        logs.push_str("Running MiKTeX installer (unattended)...\n");
        let run_res = hidden_cmd(&installer_path.to_string_lossy())
            .args(["--unattended", "--auto-install=yes", "--shared=no"])
            .output();

        let _ = fs::remove_file(&installer_path);

        match run_res {
            Ok(out) => {
                logs.push_str(&String::from_utf8_lossy(&out.stdout));
                logs.push_str(&String::from_utf8_lossy(&out.stderr));
                let status_after = check_latex_engines();
                if status_after.available || out.status.success() {
                    return Ok(InstallResult {
                        success: status_after.available,
                        method: "miktex-installer".to_string(),
                        message: if status_after.available {
                            format!(
                                "MiKTeX installed successfully ({}).",
                                status_after.engines.join(", ")
                            )
                        } else {
                            "MiKTeX installer finished. Click Re-check or restart Coral if engines don't appear yet.".to_string()
                        },
                        logs,
                    });
                }
                Ok(InstallResult {
                    success: false,
                    method: "miktex-installer".to_string(),
                    message: "MiKTeX installer did not complete unattended. You can download and run it manually from miktex.org.".to_string(),
                    logs,
                })
            }
            Err(e) => Ok(InstallResult {
                success: false,
                method: "miktex-installer".to_string(),
                message: format!("Failed to launch MiKTeX installer: {}", e),
                logs,
            }),
        }
    }
}

#[tauri::command]
async fn compile_latex(
    project_id: String,
    code: String,
    files: Option<HashMap<String, String>>,
    engine: Option<String>,
    root_file: Option<String>,
    draft_mode: Option<bool>,
    stop_on_error: Option<bool>,
    clean_build: Option<bool>,
) -> Result<CompileResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        compile_latex_inner(
            project_id,
            code,
            files,
            engine,
            root_file,
            draft_mode.unwrap_or(false),
            stop_on_error.unwrap_or(true),
            clean_build.unwrap_or(false),
        )
    })
    .await
    .map_err(|e| format!("Compiler thread error: {}", e))?
}

fn compile_latex_inner(
    project_id: String,
    code: String,
    files: Option<HashMap<String, String>>,
    engine: Option<String>,
    root_file: Option<String>,
    draft_mode: bool,
    stop_on_error: bool,
    clean_build: bool,
) -> Result<CompileResult, String> {
    let chosen_engine = engine.unwrap_or_else(|| "pdflatex".to_string());
    let mut chosen_root = root_file.unwrap_or_else(|| "main.tex".to_string());

    // Defensive safeguard: Ensure chosen_root is strictly a .tex file
    if !chosen_root.to_lowercase().ends_with(".tex") {
        if let Some(ref map) = files {
            if let Some((tex_name, _)) = map.iter().find(|(k, v)| {
                k.to_lowercase().ends_with(".tex")
                    && v.contains("\\documentclass")
                    && v.contains("\\begin{document}")
            }) {
                chosen_root = tex_name.clone();
            } else if let Some((tex_name, _)) = map.iter().find(|(k, v)| {
                k.to_lowercase().ends_with(".tex") && v.contains("\\documentclass")
            }) {
                chosen_root = tex_name.clone();
            } else if let Some((tex_name, _)) = map.iter().find(|(k, _)| k.to_lowercase().ends_with(".tex")) {
                chosen_root = tex_name.clone();
            } else {
                chosen_root = "main.tex".to_string();
            }
        } else {
            chosen_root = "main.tex".to_string();
        }
    }

    let stem = std::path::Path::new(&chosen_root)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("main");

    let work_dir: PathBuf = std::env::temp_dir().join("coral_builds").join(&project_id);
    if clean_build && work_dir.exists() {
        let _ = fs::remove_dir_all(&work_dir);
    }
    fs::create_dir_all(&work_dir).map_err(|e| format!("Failed to create workspace: {}", e))?;

    // Helper to filter out temporary LaTeX compiler artifacts
    let is_build_artifact = |name: &str| -> bool {
        let l = name.to_lowercase();
        l.ends_with(".aux")
            || l.ends_with(".log")
            || l.ends_with(".out")
            || l.ends_with(".toc")
            || l.ends_with(".lof")
            || l.ends_with(".lot")
            || l.ends_with(".fls")
            || l.ends_with(".fdb_latexmk")
            || l.ends_with(".synctex")
            || l.ends_with(".synctex.gz")
            || l.ends_with(".nav")
            || l.ends_with(".snm")
            || l.ends_with(".vrb")
            || l.ends_with(".bcf")
            || l.ends_with(".run.xml")
            || l.ends_with(".dvi")
    };

    // Write all project files if provided (skip unchanged files for speed)
    if let Some(file_map) = files.as_ref() {
        for (filename, content) in file_map {
            if is_build_artifact(&filename) {
                continue;
            }
            let file_path = work_dir.join(&filename);
            if let Some(parent) = file_path.parent() {
                let _ = fs::create_dir_all(parent);
            }

            // Decode base64 data URIs for images/binary assets
            if let Some(b64_part) = content.strip_prefix("data:") {
                if let Some(idx) = b64_part.find(";base64,") {
                    let raw_b64 = &b64_part[idx + 8..];
                    if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(raw_b64) {
                        // Skip writing if file already exists with same size (binary assets rarely change)
                        if let Ok(existing) = fs::metadata(&file_path) {
                            if existing.len() == bytes.len() as u64 {
                                continue;
                            }
                        }
                        let _ = fs::write(&file_path, bytes);
                        continue;
                    }
                }
            }

            // Skip writing if text content is identical to what's on disk
            if let Ok(existing) = fs::read_to_string(&file_path) {
                if existing == *content {
                    continue;
                }
            }

            let _ = fs::write(file_path, content);
        }
    }

    // Write the root document
    let tex_file = work_dir.join(&chosen_root);
    if let Some(parent) = tex_file.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let final_code = if code.trim().is_empty() {
        if let Some(ref map) = files {
            map.get(&chosen_root).cloned().unwrap_or(code)
        } else {
            code
        }
    } else {
        code
    };
    let final_code = if draft_mode {
        if let Some(idx) = final_code.find("\\documentclass") {
            let mut patched = String::with_capacity(final_code.len() + 40);
            patched.push_str(&final_code[..idx]);
            patched.push_str("\\PassOptionsToPackage{draft}{graphicx}");
            patched.push_str(&final_code[idx..]);
            patched
        } else {
            format!("\\PassOptionsToPackage{{draft}}{{graphicx}}{}", final_code)
        }
    } else {
        final_code
    };
    fs::write(&tex_file, &final_code).map_err(|e| format!("Failed to write {}: {}", chosen_root, e))?;

    // Helper closure to invoke the chosen LaTeX compiler engine
    // `draft_pass`: when true, uses -draftmode to skip PDF generation (faster intermediate passes)
    let run_latex = |engine: &str, file: &str, dir: &std::path::Path, draft_pass: bool| -> Result<std::process::Output, std::io::Error> {
        let resolved_engine = resolve_tex_binary(engine);
        let mut cmd = hidden_cmd(&resolved_engine);
        cmd.arg("-file-line-error")
            .arg("-interaction=nonstopmode")
            .arg("-no-shell-escape");
        if draft_pass && engine != "xelatex" && engine != "lualatex" {
            // -draftmode skips PDF output — only produces .aux/.toc/.bbl (pdflatex only)
            cmd.arg("-draftmode");
        }
        if stop_on_error {
            cmd.arg("-halt-on-error");
        }
        cmd.arg(file).current_dir(dir);
        cmd.output()
    };

    // First compiler pass (draft: produce aux files only, skip PDF generation)
    let mut output = match run_latex(&chosen_engine, &chosen_root, &work_dir, true) {
        Ok(out) => out,
        Err(err) => {
            return Ok(CompileResult {
                success: false,
                pdf_base64: None,
                thumb_base64: None,
                pages_base64: None,
                logs: format!(
                    "Failed to execute '{}': {}. Ensure MiKTeX or TeX Live is installed and available on your PATH.",
                    chosen_engine, err
                ),
                error_message: Some(format!("Could not run {}", chosen_engine)),
                error_line: None,
            });
        }
    };

    let mut stdout_str = String::from_utf8_lossy(&output.stdout).to_string();
    let mut stderr_str = String::from_utf8_lossy(&output.stderr).to_string();

    // Citation & Cross-Reference Multi-Pass Resolution
    // LaTeX requires running bibtex/biber and subsequent passes to replace [?] with real numbers
    if output.status.success() {
        let aux_path = work_dir.join(format!("{}.aux", stem));
        let bcf_path = work_dir.join(format!("{}.bcf", stem));
        let mut ran_bib = false;

        if bcf_path.exists() {
            // Document uses biblatex with biber
            let mut biber_cmd = hidden_cmd(&resolve_tex_binary("biber"));
            biber_cmd.arg(&stem).current_dir(&work_dir);
            if let Ok(biber_out) = biber_cmd.output() {
                if biber_out.status.success() {
                    ran_bib = true;
                }
            }
        } else if aux_path.exists() {
            if let Ok(aux_content) = fs::read_to_string(&aux_path) {
                // If document references an external .bib file, run bibtex
                if aux_content.contains("\\bibdata{") {
                    let mut bib_cmd = hidden_cmd(&resolve_tex_binary("bibtex"));
                    bib_cmd.arg(&stem).current_dir(&work_dir);
                    if let Ok(bib_out) = bib_cmd.output() {
                        if bib_out.status.success() {
                            ran_bib = true;
                        }
                    }
                }
            }
        }

        // Check if another pass is required to resolve citations or cross-references
        let combined_first = format!("{}\n{}", stdout_str, stderr_str);
        let has_toc = final_code.contains("\\tableofcontents")
            || final_code.contains("\\listoffigures")
            || final_code.contains("\\listoftables");
        let needs_rerun = ran_bib
            || has_toc
            || combined_first.contains("Rerun to get cross-references right")
            || combined_first.contains("Rerun to get")
            || combined_first.contains("Citation")
            || combined_first.contains("undefined")
            || combined_first.contains("Label(s) may have changed")
            || combined_first.contains("No file");

        if needs_rerun {
            if ran_bib {
                // Second pass (draft): resolve citations without generating PDF
                if let Ok(out2) = run_latex(&chosen_engine, &chosen_root, &work_dir, true) {
                    if out2.status.success() {
                        // Third pass (final): generate the PDF with everything resolved
                        if let Ok(out3) = run_latex(&chosen_engine, &chosen_root, &work_dir, false) {
                            stdout_str = String::from_utf8_lossy(&out3.stdout).to_string();
                            stderr_str = String::from_utf8_lossy(&out3.stderr).to_string();
                            output = out3;
                        }
                    } else {
                        stdout_str = String::from_utf8_lossy(&out2.stdout).to_string();
                        stderr_str = String::from_utf8_lossy(&out2.stderr).to_string();
                        output = out2;
                    }
                }
            } else {
                // Second pass (final): resolves TOC, \ref, cross-references and generates PDF
                if let Ok(out2) = run_latex(&chosen_engine, &chosen_root, &work_dir, false) {
                    stdout_str = String::from_utf8_lossy(&out2.stdout).to_string();
                    stderr_str = String::from_utf8_lossy(&out2.stderr).to_string();
                    output = out2;
                }
            }
        } else {
            // No rerun needed — do a single final pass to generate the PDF
            if let Ok(out_final) = run_latex(&chosen_engine, &chosen_root, &work_dir, false) {
                stdout_str = String::from_utf8_lossy(&out_final.stdout).to_string();
                stderr_str = String::from_utf8_lossy(&out_final.stderr).to_string();
                output = out_final;
            }
        }
    }
    // Strip harmless MiKTeX update reminder noise so real LaTeX diagnostics stay clear
    let clean_stderr: Vec<&str> = stderr_str
        .lines()
        .filter(|l| !l.contains("So far, you have not checked for MiKTeX updates"))
        .collect();
    let mut combined_logs = format!("{}\n{}", stdout_str.trim_end(), clean_stderr.join("\n"))
        .trim()
        .to_string();

    // Ensure full .log diagnostics are available if compilation failed with sparse console output
    if !output.status.success() {
        let log_file_path = work_dir.join(format!("{}.log", stem));
        if let Ok(disk_log) = fs::read_to_string(&log_file_path) {
            if !combined_logs.contains("!") && disk_log.contains("!") {
                combined_logs = format!("{}\n\n--- {}.log ---\n{}", combined_logs, stem, disk_log);
            }
        }
    }

    // Extract error line number if available (e.g., "./main.tex:21: Undefined control sequence" or "l.21")
    let mut detected_line: Option<u32> = None;
    let mut detected_msg: Option<String> = None;

    for line in combined_logs.lines() {
        if line.contains(": error:") || line.starts_with("!") || line.contains(".tex:") {
            if let Some(idx) = line.find(".tex:") {
                let rest = &line[idx + 5..];
                if let Some(colon_idx) = rest.find(':') {
                    if let Ok(num) = rest[..colon_idx].trim().parse::<u32>() {
                        detected_line = Some(num);
                        detected_msg = Some(rest[colon_idx + 1..].trim().to_string());
                        break;
                    }
                }
            } else if line.starts_with('!') {
                detected_msg = Some(line.trim_start_matches('!').trim().to_string());
            }
        }
        if detected_line.is_none() && line.starts_with("l.") {
            let rest = &line[2..];
            let num_str: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
            if let Ok(num) = num_str.parse::<u32>() {
                detected_line = Some(num);
            }
        }
    }

    let pdf_filename = format!("{}.pdf", stem);
    let pdf_path = work_dir.join(&pdf_filename);
    let target_pdf = if pdf_path.exists() {
        pdf_path
    } else {
        work_dir.join("main.pdf")
    };

    if target_pdf.exists() {
        // Clean any old page and thumbnail images from previous compiles
        if let Ok(read_dir) = fs::read_dir(&work_dir) {
            for entry in read_dir.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if (name.starts_with("page-") || name.starts_with("thumb-"))
                    && (name.ends_with(".png") || name.ends_with(".jpg"))
                {
                    let _ = fs::remove_file(entry.path());
                }
            }
        }

        // Render preview pages at 120 DPI using JPEG (faster encoding, smaller IPC payload)
        let mut ppm_cmd = Command::new("pdftoppm");
        ppm_cmd
            .arg("-jpeg")
            .arg("-jpegopt")
            .arg("quality=80,progressive=y")
            .arg("-r")
            .arg("120")
            .arg("-f")
            .arg("1")
            .arg(&target_pdf)
            .arg("page")
            .current_dir(&work_dir);

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            ppm_cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let _ = ppm_cmd.output();

        // Collect all generated page images dynamically by sorting page numbers
        let mut page_files: Vec<(u32, std::path::PathBuf)> = Vec::new();
        if let Ok(read_dir) = fs::read_dir(&work_dir) {
            for entry in read_dir.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with("page-") && (name.ends_with(".png") || name.ends_with(".jpg")) {
                    let ext_len = if name.ends_with(".jpg") { 4 } else { 4 };
                    let num_str = &name[5..name.len() - ext_len];
                    if let Ok(n) = num_str.parse::<u32>() {
                        page_files.push((n, entry.path()));
                    }
                }
            }
        }
        page_files.sort_by_key(|(n, _)| *n);

        let mut page_images = Vec::new();
        for (_, path) in page_files.into_iter() {
            if let Ok(bytes) = fs::read(&path) {
                page_images.push(base64::engine::general_purpose::STANDARD.encode(&bytes));
            }
        }

        let thumb_base64 = page_images.first().cloned();

        match fs::read(&target_pdf) {
            Ok(bytes) => {
                let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
                Ok(CompileResult {
                    success: output.status.success(),
                    pdf_base64: Some(encoded),
                    thumb_base64,
                    pages_base64: if page_images.is_empty() { None } else { Some(page_images) },
                    logs: combined_logs,
                    error_message: if output.status.success() {
                        None
                    } else {
                        detected_msg.or_else(|| Some("Compiled with warnings".to_string()))
                    },
                    error_line: detected_line,
                })
            }
            Err(e) => Ok(CompileResult {
                success: false,
                pdf_base64: None,
                thumb_base64: None,
                pages_base64: None,
                logs: format!("{}\nCould not read output PDF: {}", combined_logs, e),
                error_message: Some("Failed to read compiled PDF".to_string()),
                error_line: None,
            }),
        }
    } else {
        Ok(CompileResult {
            success: false,
            pdf_base64: None,
            thumb_base64: None,
            pages_base64: None,
            logs: combined_logs,
            error_message: detected_msg.or_else(|| Some("No PDF produced. Check compiler log for details.".to_string())),
            error_line: detected_line,
        })
    }
}

#[tauri::command]
fn lookup_thesaurus_words(words: Vec<String>) -> HashMap<String, Vec<String>> {
    let mut results = HashMap::new();
    for raw in words.into_iter().take(120) {
        let key = raw.trim().to_lowercase();
        if key.len() < 3 || !key.chars().all(|c| c.is_ascii_alphabetic()) {
            continue;
        }
        if results.contains_key(&key) {
            continue;
        }

        let mut syns: Vec<String> = Vec::new();
        let mut seen = std::collections::HashSet::new();
        seen.insert(key.clone());

        let push_clean = |candidates: Vec<String>, syns: &mut Vec<String>, seen: &mut std::collections::HashSet<String>| {
            for cand in candidates {
                let normalized = cand.replace('_', " ").trim().to_lowercase();
                if normalized.len() < 3 || normalized.split_whitespace().count() > 2 {
                    continue;
                }
                if !normalized.chars().all(|c| c.is_ascii_alphabetic() || c == ' ' || c == '-') {
                    continue;
                }
                if seen.insert(normalized.clone()) {
                    syns.push(normalized);
                    if syns.len() >= 12 {
                        break;
                    }
                }
            }
        };

        push_clean(thesaurus::synonyms(&key), &mut syns, &mut seen);

        // Fallback lookup on regular English singular/base forms if inflected word had few hits
        if syns.is_empty() && key.len() > 5 {
            if let Some(stem) = key.strip_suffix("ies") {
                let base = format!("{}y", stem);
                for base_syn in thesaurus::synonyms(&base) {
                    if let Some(s_stem) = base_syn.strip_suffix('y') {
                        push_clean(vec![format!("{}ies", s_stem)], &mut syns, &mut seen);
                    }
                }
            } else if let Some(base) = key.strip_suffix('s') {
                if !key.ends_with("ss") && !key.ends_with("us") && !key.ends_with("is") {
                    for base_syn in thesaurus::synonyms(base) {
                        if !base_syn.contains(' ') && !base_syn.ends_with('s') {
                            let plural = if base_syn.ends_with("sh") || base_syn.ends_with("ch") || base_syn.ends_with('x') {
                                format!("{}es", base_syn)
                            } else {
                                format!("{}s", base_syn)
                            };
                            push_clean(vec![plural], &mut syns, &mut seen);
                        }
                    }
                }
            }
        }

        if !syns.is_empty() {
            results.insert(key, syns);
        }
    }
    results
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_log::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            check_latex_engines,
            compile_latex,
            install_latex_distribution,
            lookup_thesaurus_words,
            git::git_detect_gh_token,
            git::git_get_status,
            git::git_init,
            git::git_stage_files,
            git::git_unstage_files,
            git::git_discard_file,
            git::git_diff_file,
            git::git_commit,
            git::git_log,
            git::git_checkout_branch,
            git::git_set_remote,
            git::git_push,
            git::git_pull,
            git::git_clone_repo,
            git::git_delete_repo
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
