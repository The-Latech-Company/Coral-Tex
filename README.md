<div align="center">
  <img src="public/logo/corallogosvg.svg" alt="Coral TeX Logo" width="96" height="96" />
  <h1>Coral TeX</h1>
  <p><strong>An offline-first LaTeX IDE & compiler for Windows with live PDF preview, LaTeX IntelliSense, and an offline WordNet paraphraser.</strong></p>

  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/Rust-Edition_2024-DEA584?logo=rust&logoColor=black" alt="Rust" />
    <img src="https://img.shields.io/badge/Platform-Windows_10%2F11_x64-0078D6?logo=windows&logoColor=white" alt="Windows x64" />
  </p>

  <p>
    <a href="#features">Features</a> •
    <a href="#tech-stack">Tech Stack</a> •
    <a href="#getting-started">Getting Started</a> •
    <a href="#building-windows-msix">MSIX Build</a> •
    <a href="CONTRIBUTING.md">Contributing</a> •
    <a href="PRIVACY.md">Privacy</a>
  </p>
</div>

---

## Overview

**Coral TeX** (`SHR.CoralTex`) is a fast, local-first desktop LaTeX workspace powered by **Rust + Tauri v2** and **Next.js + Monaco Editor**. It compiles projects locally through your installed TeX distribution—keeping documents, citations, assets, and compiled previews private on your device with zero cloud dependency or subscription lock-in.

---

## Features

| Capability | Details |
| :--- | :--- |
| **Multi-Engine TeX Compilation** | Compiles locally using `pdflatex`, `xelatex`, `lualatex`, or `latexmk` with multi-pass resolution for TOC, `\ref`, and `bibtex` / `biber`. |
| **Live Split-Pane PDF Preview** | Fast page-by-page preview via `pdftoppm`, interactive zoom controls, thumbnail previews, compiler diagnostics, and jump-to-error line highlighting. |
| **Monaco LaTeX IntelliSense** | Syntax highlighting, command snippets, autocomplete, live document outline tree, project-wide search, and formatting toolbar. |
| **Offline LaTeX-Safe Paraphraser** | Rewrites prose right from the toolbar or editor context menu in **Academic**, **Concise**, **Formal**, and **Standard** modes—combining curated rules, antonym flips, and an offline Rust WordNet lexicon while preserving math spans, `\cite{}`, `\ref{}`, commands, and `% comments`. |
| **Universal File Workspace** | Manage multi-file projects, folders, images, `.bib` files, and supporting attachments via `FileViewer` and persistent local IndexedDB storage. |
| **Guided TeX Setup** | Settings detects installed TeX engines (`pdflatex`, `xelatex`, `lualatex`, `latexmk`) and offers one-click MiKTeX setup guidance when none is found. |
| **Dark & Calm Light Themes** | Purpose-built low-glare Light theme and focused Dark workspace persisted locally. |
| **Optional BYOK AI Assistant** | Bring your own API key (Google Gemini, OpenRouter, or OpenAI) when you want AI chat or LaTeX snippet assistance—disabled unless configured. |

---

## Tech Stack

- **Desktop Runtime & Backend**: [Tauri v2](https://v2.tauri.app/) (Rust Edition 2024), `thesaurus` (offline WordNet lexicon), `base64`, `serde`
- **Frontend UI**: [Next.js 16](https://nextjs.org/) (static export), React 19, TypeScript, Tailwind CSS v4
- **Editor & Document Tools**: `@monaco-editor/react`, `pdfjs-dist`, `jszip`, `lucide-react`
- **Packaging**: Windows App SDK / Windows 10/11 SDK (`makeappx.exe`, `makepri.exe`, `signtool.exe`)

---

## Project Structure

```text
├── src/
│   ├── app/
│   │   ├── components/       # ProjectEditor, EditorToolbar, FileViewer, Settings, Modals
│   │   ├── globals.css       # Dark & Calm Light theme rules
│   │   ├── layout.tsx        # Root Next.js layout
│   │   └── page.tsx          # Dashboard (grid/list views, settings, project creation)
│   └── lib/
│       ├── ai.ts             # Optional BYOK AI client (Gemini, OpenRouter, OpenAI)
│       ├── latexIntelliSense.ts # Autocomplete, hover info, go-to-definition
│       ├── paraphraser.ts    # LaTeX-safe masking, rules, antonym flips, WordNet adapter
│       └── storage.ts        # IndexedDB project persistence & localStorage cleanup
├── src-tauri/
│   ├── src/
│   │   ├── lib.rs            # Tauri commands: compile_latex, check_latex_engines,
│   │   │                     # install_latex_distribution, lookup_thesaurus_words
│   │   └── main.rs           # Windows entry point
│   ├── icons/                # App & Windows Store icon assets
│   ├── Cargo.toml            # Rust dependencies & release LTO profile
│   └── tauri.conf.json       # Tauri bundle & window config
└── scripts/
    └── build-msix.ps1        # Optimized Store & local MSIX build/verification script
```

---

## Getting Started

### Prerequisites

- **Node.js** (v20+) and **pnpm** (`pnpm@10.29.3`)
- **Rust toolchain** (`rustup`, MSVC Build Tools on Windows)
- **Local TeX distribution** (such as [MiKTeX](https://miktex.org/download) or [TeX Live](https://tug.org/texlive/)) and `pdftoppm` on `PATH` for compilation/preview testing

### Run in Development

```powershell
# 1. Install JavaScript dependencies
pnpm install

# 2. Launch the Tauri desktop app (starts Next.js dev server + Rust backend)
pnpm exec tauri dev
```

### Verification Commands

```powershell
# Frontend TypeScript check
pnpm exec tsc --noEmit

# Frontend production static export
pnpm build

# Rust backend check
cargo check --manifest-path src-tauri/Cargo.toml
```

---

## Building Windows MSIX

Coral TeX ships a repeatable Windows packaging script at [`scripts/build-msix.ps1`](scripts/build-msix.ps1) requiring the Windows 10/11 SDK (`makeappx.exe` & `makepri.exe`):

```powershell
# Build Next.js export + stripped LTO CoralTeX.exe + unplated icons/resources.pri + unsigned MSIX
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-msix.ps1
```

Outputs land in `dist/` (e.g., `SHR.CoralTex_1.0.0.0_x64.msix` and its SHA-256 verification receipt).

---

## Documentation & Governance

- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)
- [Privacy Policy](PRIVACY.md)
- [MIT License](LICENSE)

---

## Acknowledgments & Third-Party Licenses

Coral TeX is licensed under the [MIT License](LICENSE). Third-party components retain their respective licenses:
- WordNet lexical data bundled via the Rust `thesaurus` crate (Princeton WordNet License).
- TeX, LaTeX, MiKTeX, TeX Live, and Poppler (`pdftoppm`) are external tools owned by their respective authors.
