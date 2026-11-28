# Privacy Policy for Coral TeX

**Effective Date:** November 28, 2026  
**Publisher:** SHRØ (SREEHARI)  
**Repository / Support:** <https://github.com/The-Latech-Company/Coral-Tex>

## 1. Overview
Coral TeX is an offline-first desktop LaTeX editor and compiler for Windows. Coral TeX does not require user accounts, does not display advertisements, and does not collect analytics, behavioral tracking, or telemetry.

## 2. Information Stored Locally on Your Device
All workspace data stays on your device inside local application storage (IndexedDB, `localStorage`, and local temporary build directories used when invoking installed TeX engines):
- Your LaTeX source files, project metadata, uploaded images/documents, and rendered PDF previews.
- Editor preferences (theme, font size, word wrap, layout sizes, default TeX engine).
- Optional AI Assistant conversation history and any API key you choose to save locally.

The publisher (SHRØ) does not receive, access, or collect data stored locally on your device.

## 3. Offline Processing
Core features—including LaTeX editing, compilation through locally installed TeX distributions (`pdflatex`, `xelatex`, `lualatex`, `latexmk`), PDF previewing, and the built-in WordNet rule-based paraphraser—run entirely locally on your machine without transmitting document contents over the internet.

## 4. Optional Network Features Initiated by You
Coral TeX makes outbound network connections only when you explicitly trigger optional features:
- **Optional AI Assistant (Bring Your Own Key):** If you configure your own API key and send a prompt, Coral TeX sends only your prompt and selected LaTeX context directly over HTTPS from your device to the provider you chose (**Google Gemini** `generativelanguage.googleapis.com`, **OpenRouter** `openrouter.ai`, or **OpenAI** `api.openai.com`). Data sent to third-party AI providers is governed by those providers’ privacy policies.
- **Optional LaTeX Distribution Setup & External Links:** If no TeX distribution is installed and you click to install MiKTeX from Settings (via Windows Package Manager `winget` or by opening `miktex.org`), or click links to obtain an API key, your device connects to Microsoft/MiKTeX or the respective provider’s website.

## 5. Data Sharing and Retention
Coral TeX does not sell, rent, or share personal data with third parties. Locally stored projects, settings, API keys, and cached files remain on your device until you delete projects, clear AI chat history, remove saved keys, purge storage in Settings, or uninstall the application.

## 6. Children’s Privacy
Coral TeX does not knowingly collect personal information from anyone, including children under the age of 13 (or applicable local age threshold).

## 7. Changes to This Policy
If future updates change how Coral TeX handles data, this Privacy Policy will be updated with a revised effective date.

## 8. Contact Us
For privacy questions or support regarding Coral TeX, open an issue or reach out via <https://github.com/The-Latech-Company/Coral-Tex>.
