# Contributing to Coral TeX

Thank you for your interest in contributing to **Coral TeX**! Whether you are fixing a bug, improving LaTeX ergonomics, expanding the offline paraphraser, or refining the UI across Dark and Light themes, your help is welcome.

---

## Development Setup

### Prerequisites
- **Windows 10/11** (primary target platform for MSIX packaging)
- **Node.js 20+** and **pnpm** (`corepack enable` or install `pnpm`)
- **Rust toolchain** (`rustup` stable with `x86_64-pc-windows-msvc`)
- **MiKTeX** or **TeX Live** (with `pdflatex` / `xelatex` / `lualatex` and `pdftoppm`) for testing compilation end-to-end

### Local Workflow

```powershell
git clone https://github.com/The-Latech-Company/Coral-Tex.git
cd Coral-Tex

pnpm install
pnpm exec tauri dev
```

---

## Project Conventions

1. **Offline-First Core**: Core editing, local compilation, PDF previewing, file management, and the paraphraser must always work with **zero network access**. Keep any AI or external lookups strictly opt-in.
2. **Dark & Light Theme Support**: All modals, menus, toolbars, and custom UI controls must be tested in both Dark Mode (`data-theme="dark"`) and Light Mode (`data-theme="light"`). Ensure high text contrast and explicit inline/theme-aware styling where needed.
3. **LaTeX Safety**:
   - Never run shell-escape commands during compilation (`-no-shell-escape`).
   - Protect TeX macros, math (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`), `\cite{}`, `\ref{}`, `\label{}`, and `% comments` whenever adding text transformation or paraphrasing rules in `src/lib/paraphraser.ts`.
4. **Desktop & Web Compatibility**: Frontend code that calls Tauri commands (`@tauri-apps/api/core` `invoke`) should dynamically import or catch errors gracefully when inspected in a plain browser dev tab.
5. **Code Quality**: Keep changes focused, preserve unrelated comments/docstrings, and avoid duplicating helper utilities across components.

---

## Verification Checklist Before Opening a PR

Run these checks locally before submitting changes:

```powershell
# 1. TypeScript type checking
pnpm exec tsc --noEmit

# 2. Linting
pnpm lint

# 3. Rust compiler check (when touching src-tauri/)
cargo check --manifest-path src-tauri/Cargo.toml

# 4. Production Next.js export
pnpm build
```

If modifying packaging or Windows integration (`scripts/build-msix.ps1`, `src-tauri/tauri.conf.json`, icons), also verify the packaged build:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-msix.ps1
```

---

## Pull Request Process

1. Fork the repository and create a descriptive branch from `main` (e.g., `fix/miktex-log-parser` or `feat/paraphraser-rules`).
2. Keep commits clear and focused; follow Conventional Commits where practical (`feat:`, `fix:`, `docs:`, `refactor:`).
3. Include screenshots or screen recordings for UI changes (ideally showing **both Dark and Light modes**).
4. Explain *why* the change is needed and list which verification checks you ran in the PR description.
