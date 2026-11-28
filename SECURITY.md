# Security Policy

## Supported Versions

Security updates are applied to the latest release series of **Coral TeX** (`1.x`).

| Version | Supported |
| :--- | :--- |
| `1.0.x` | Yes |
| `< 1.0.0` | No |

## Security Architecture Notes

Coral TeX runs as a packaged Windows desktop application (`runFullTrust`, `mediumIL`) that invokes local TeX distributions (`pdflatex`, `xelatex`, `lualatex`, `latexmk`, `bibtex`, `biber`, `pdftoppm`). By design:
- Compilers run with `-no-shell-escape` to prevent arbitrary shell command execution triggered by untrusted `.tex` documents.
- Compilation workspaces are isolated inside per-project temporary build directories.
- Optional AI provider API keys are stored only in local application storage and are never transmitted to any developer-controlled server.

## Reporting a Vulnerability

If you discover a security vulnerability (for example: path traversal during project extraction/compilation, command injection in compiler wrappers, or WebView2/CSP bypasses):

1. **Do not** open a public GitHub issue with exploit details.
2. Report privately via **GitHub Security Advisories** at <https://github.com/The-Latech-Company/Coral-Tex/security/advisories/new> (or contact the maintainer directly via GitHub).
3. Include steps to reproduce, affected version, and potential impact. We will review and respond promptly.
