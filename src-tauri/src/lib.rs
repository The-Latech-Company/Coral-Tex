use base64::Engine;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

#[derive(serde::Serialize, serde::Deserialize, Debug)]
pub struct CompileResult {
    pub success: bool,
    pub pdf_base64: Option<String>,
    pub thumb_base64: Option<String>,
    pub logs: String,
    pub error_message: Option<String>,
    pub error_line: Option<u32>,
}

#[derive(serde::Serialize, serde::Deserialize, Debug)]
pub struct EngineStatus {
    pub available: bool,
    pub engines: Vec<String>,
}

#[tauri::command]
fn check_latex_engines() -> EngineStatus {
    let candidates = ["pdflatex", "xelatex", "lualatex", "latexmk"];
    let mut available_engines = Vec::new();

    for &engine in &candidates {
        let mut cmd = Command::new(engine);
        cmd.arg("--version");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        if let Ok(output) = cmd.output() {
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
fn compile_latex(
    project_id: String,
    code: String,
    files: Option<HashMap<String, String>>,
    engine: Option<String>,
    root_file: Option<String>,
) -> Result<CompileResult, String> {
    let chosen_engine = engine.unwrap_or_else(|| "pdflatex".to_string());
    let chosen_root = root_file.unwrap_or_else(|| "main.tex".to_string());
    let stem = std::path::Path::new(&chosen_root)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("main");

    let work_dir: PathBuf = std::env::temp_dir().join("helix_builds").join(&project_id);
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

    // Write all project files if provided
    if let Some(file_map) = files {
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
                        let _ = fs::write(&file_path, bytes);
                        continue;
                    }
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
    fs::write(&tex_file, code).map_err(|e| format!("Failed to write {}: {}", chosen_root, e))?;

    // Remove any stale or corrupt compiler artifacts from previous runs
    let stale_exts = [
        "aux",
        "out",
        "log",
        "toc",
        "lof",
        "lot",
        "fls",
        "fdb_latexmk",
        "synctex",
        "synctex.gz",
        "nav",
        "snm",
        "vrb",
    ];
    for ext in &stale_exts {
        let p = work_dir.join(format!("{}.{}", stem, ext));
        if p.exists() {
            let _ = fs::remove_file(p);
        }
        let p_main = work_dir.join(format!("main.{}", ext));
        if p_main.exists() {
            let _ = fs::remove_file(p_main);
        }
    }

    let mut cmd = Command::new(&chosen_engine);
    cmd.arg("-file-line-error")
        .arg("-interaction=nonstopmode")
        .arg("-halt-on-error")
        .arg(&chosen_root)
        .current_dir(&work_dir);

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = match cmd.output() {
        Ok(out) => out,
        Err(err) => {
            return Ok(CompileResult {
                success: false,
                pdf_base64: None,
                thumb_base64: None,
                logs: format!(
                    "Failed to execute '{}': {}. Ensure MiKTeX or TeX Live is installed and available on your PATH.",
                    chosen_engine, err
                ),
                error_message: Some(format!("Could not run {}", chosen_engine)),
                error_line: None,
            });
        }
    };

    let stdout_str = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr_str = String::from_utf8_lossy(&output.stderr).to_string();
    let combined_logs = format!("{}\n{}", stdout_str, stderr_str);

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
        // Generate rendered PNG thumbnail via pdftoppm if available
        let thumb_file = work_dir.join("thumb-1.png");
        let mut thumb_cmd = Command::new("pdftoppm");
        thumb_cmd
            .arg("-png")
            .arg("-f")
            .arg("1")
            .arg("-l")
            .arg("1")
            .arg("-scale-to")
            .arg("320")
            .arg(&target_pdf)
            .arg("thumb")
            .current_dir(&work_dir);

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            thumb_cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let _ = thumb_cmd.output();

        let thumb_base64 = if thumb_file.exists() {
            fs::read(&thumb_file).ok().map(|b| base64::engine::general_purpose::STANDARD.encode(&b))
        } else {
            None
        };

        match fs::read(&target_pdf) {
            Ok(bytes) => {
                let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
                Ok(CompileResult {
                    success: output.status.success(),
                    pdf_base64: Some(encoded),
                    thumb_base64,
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
            logs: combined_logs,
            error_message: detected_msg.or_else(|| Some("No PDF produced. Check compiler log for details.".to_string())),
            error_line: detected_line,
        })
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_log::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            check_latex_engines,
            compile_latex
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
