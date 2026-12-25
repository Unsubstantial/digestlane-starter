# DigestLane Starter — Google Sheets to Branded A4 PDF & Automated Gmail Reports

[![Unit Tests](https://img.shields.io/badge/Node.js%20Unit%20Tests-14%2F14%20Passing-16a34a)](#run-local-unit-tests)
[![Runtime](https://img.shields.io/badge/Google%20Apps%20Script-V8-2563eb)](#architecture--least-privilege-security)
[![Infrastructure](https://img.shields.io/badge/External%20Servers-Zero%20(BYOI)-0f172a)](#why-zero-server-byoi)
[![License: MIT](https://img.shields.io/badge/License-MIT-475569)](LICENSE)

Zero-subscription **Google Apps Script (V8)** automation that converts a single Google Sheets `Report_Template` tab into a **clean, branded A4 portrait PDF** and emails it automatically every week from your own **Gmail** account.

Built as a reliable, zero-server **BYOI (Bring Your Own Infrastructure)** alternative to broken Looker Studio scheduled PDFs and `$100–$250/month` third-party reporting connectors.

![DigestLane 5-Minute Zero-Code Setup Walkthrough](assets/setup-walkthrough-poster.png)

**Watch the 35-second setup walkthrough video:** [digestlane.com/#setup-video](https://digestlane.com/#setup-video)  
**Prefer a packaged ZIP download ($0)?** [digestlane.gumroad.com/l/starter](https://digestlane.gumroad.com/l/starter)

---

## Why Zero-Server BYOI?

- **No broken Looker Studio PDF boxes:** Calls `SpreadsheetApp.flush()` immediately before PDF export so formulas finish recalculating, and verifies `HTTP 200` + `application/pdf` MIME type so Gmail never attaches a corrupted HTML error page.
- **Zero external servers or OAuth proxies:** Your ad performance and client emails never leave your own Google Workspace / Gmail account.
- **Zero code edits for daily use:** Agency name, brand hex color, recipients, subject tokens, and weekly schedule live inside the `Settings` tab and are controlled via a custom Google Sheets top menu (`Client Report Engine`).
- **Deterministic audit trail:** Zero silent `catch {}` blocks—every execution writes a `SUCCESS` or `ERROR` row to `Execution_Log` and emails an admin alert if anything fails.

---

## 5-Minute Quick Start

Full step-by-step instructions (including screenshots/explanations for Google's standard private-script authorization screen and top 5 error fixes) are in **[START_HERE.md](START_HERE.md)**.

1. Create a new Google Sheet (`sheets.new`) and open **Extensions → Apps Script**.
2. In **Project Settings** (gear icon), enable **"Show 'appsscript.json' manifest file in editor"**.
3. Copy the 3 files from [`src/`](src/) into Apps Script and save:
   - `src/appsscript.json`
   - `src/PDF_Mailer.gs`
   - `src/Menu_UI.gs`
4. Reload your Google Sheet. Open the new top menu **`Client Report Engine`** → click **`1. Setup Starter Tabs`** (creates `Settings`, `Report_Template` pre-loaded with demo Google + Meta Ads data, and `Execution_Log`).
5. Update your agency name, brand hex color, and recipient emails in `Settings`, then click **`2. Send Test A4 PDF (To Me)`**.
6. Once your test PDF looks crisp in Gmail, click **`4. Enable Weekly Auto-Send`**.

---

## Repository Structure

```text
digestlane-starter/
├── src/
│   ├── appsscript.json        # V8 runtime + strict least-privilege OAuth scopes
│   ├── PDF_Mailer.gs          # flush() + A4 PDF MIME-checked exporter + Gmail mailer + Execution_Log
│   └── Menu_UI.gs             # Zero-code Google Sheets menu & weekly trigger controls
├── demo-data/
│   └── sample-report.csv      # Realistic 10-row Google Ads + Meta Ads WoW demo dataset
├── tests/
│   ├── lead-magnet.test.js    # 14 zero-dependency Node.js VM unit & E2E tests
│   └── run-tests.js           # Local test runner
├── assets/
│   └── setup-walkthrough-poster.png
├── START_HERE.md              # 5-minute setup guide & top 5 troubleshooting FAQ
└── LICENSE                    # MIT License (Starter Edition)
```

---

## Architecture & Least-Privilege Security

Audit [`src/appsscript.json`](src/appsscript.json) directly before authorizing—this script requests only the 4 minimal OAuth scopes required to render and mail your single active spreadsheet:

- `https://www.googleapis.com/auth/spreadsheets.currentonly` *(only the active sheet—no access to other Google Drive files)*
- `https://www.googleapis.com/auth/script.external_request` *(fetches Google Sheets' native `/export?exportFormat=pdf` endpoint)*
- `https://www.googleapis.com/auth/gmail.send` *(sends reports via your Gmail—cannot read your inbox)*
- `https://www.googleapis.com/auth/script.scriptapp` *(creates/removes the weekly auto-send trigger)*

---

## Run Local Unit Tests

Requires Node.js (`>= 18`), **zero `npm install` needed**:

```bash
node tests/run-tests.js
```

Expected output: `Summary: 14 passed, 0 failed.`

---

## Need Native GA4, Google Ads MCC & Unlimited Multi-Client Automation?

This open-source **Starter Edition** handles a single client sheet cleanly for free forever. When you want automated cross-platform data ingestion and multi-client agency scaling—still **100% inside your own Google Workspace with zero monthly subscriptions**:

| Feature | Starter (This Repo) | DigestLane Pro ($49 one-time) | DigestLane Agency ($69 one-time) |
| --- | :---: | :---: | :---: |
| Branded A4 PDF + `flush()` + MIME Check + Gmail | ✅ | ✅ | ✅ |
| No-Code `Settings` Tab & `Execution_Log` Audit | ✅ | ✅ | ✅ |
| Native **GA4 Data API v1beta** Connector (`GA4_Connector.gs`) | — | ✅ | ✅ |
| Automated **Google Ads / MCC Script** (GAQL) Sync | — | ✅ | ✅ |
| Zero-Division WoW KPI Engine + Auto 3-Bullet Takeaways | — | ✅ | ✅ |
| Client Accounts | 1 | Up to 5 | **Unlimited** |
| **4.5-Min Apps Script Timeout Guard** & Auto-Resume Trigger | — | — | ✅ |
| Dynamic Header-Mapped **Meta Ads CSV** Ingestion | — | — | ✅ |
| Per-Client White-Label Colors, Logos & Unlimited Seats | — | — | ✅ |
| 14-Day Unconditional Money-Back Guarantee | Free | ✅ | ✅ |

👉 **Compare editions & watch the live walkthrough:** [https://digestlane.com/#pricing](https://digestlane.com/#pricing)

---

## Support & Feedback

Found an edge case or want to suggest an integration? Open an issue here or email **support@digestlane.com**.
