# DigestLane Starter — Free Reporting Automation Kit (5-Minute Setup)

Export your Google Sheets `Report_Template` tab into a crisp, branded **A4 PDF** and email it automatically through **your own Gmail account**—with zero paid connectors, zero external servers, and zero ongoing code edits.

- Website: https://digestlane.com
- Support: support@digestlane.com

## What's Inside

- `src/PDF_Mailer.gs` — Core A4 PDF export (`SpreadsheetApp.flush()` + Sheets export API), branded HTML Gmail delivery, `Execution_Log` audit trail, and weekly trigger manager.
- `src/Menu_UI.gs` — Adds the **Client Report Engine** custom menu directly inside Google Sheets.
- `src/appsscript.json` — Minimal-privilege (least privilege) V8 Apps Script manifest.
- `demo-data/sample-report.csv` — Fictional paid media dataset (*Apex Outdoor Gear*, Google Ads + Meta Ads, This Week vs. Last Week) so you can test the full workflow in minutes.

---

## 5-Minute Setup Guide (No Coding Required After Paste)

### Step 1 — Create a Blank Google Sheet & Paste the Scripts (2 min)
1. Open [sheets.new](https://sheets.new) to create a new Google Sheet and name it `Weekly Client Report - Starter Kit`.
2. In the top bar, click **Extensions → Apps Script**.
3. In the left sidebar, click **Project Settings** (gear icon) and check **"Show `appsscript.json` manifest file in editor"**.
4. Return to **Editor** (`</>`):
   - Open `appsscript.json` and paste the contents of `src/appsscript.json`.
   - Rename `Code.gs` to `PDF_Mailer.gs` and paste `src/PDF_Mailer.gs`.
   - Click **+** → **Script**, name it `Menu_UI.gs`, and paste `src/Menu_UI.gs`.
5. Press `Ctrl + S` (or `Cmd + S`) to save all files.

### Step 2 — Initialize the 3 Tabs in One Click (30 sec)
1. Refresh your Google Sheet tab in the browser.
2. After a few seconds, a new menu called **Client Report Engine** appears next to **Help**.
3. Click **Client Report Engine → 1. Setup Starter Tabs (Settings / Report / Log)**.

### Step 3 — Safely Pass Google's "Unverified App" Screen (1 min)
Because this script runs inside **your own** Google account (BYOI — Bring Your Own Infrastructure) instead of a third-party SaaS server, Google displays a standard warning the first time you run it:
1. Click **Continue** and choose your Google account.
2. Click **Advanced** (bottom-left of the warning screen).
3. Click **Go to [Your Project Name] (unsafe)**.
4. Review the narrow permissions (Sheets, Gmail send, triggers) and click **Allow**.
5. Re-click **Client Report Engine → 1. Setup Starter Tabs** if the first run stopped at authorization.

### Step 4 — Configure `Settings` & Try the Demo Data (1 min)
1. Open the **`Settings`** tab and update:
   - `Agency_Name` and `Client_Name`
   - `Brand_Hex_Color` (e.g. `#1E3A8A`) and optional `Logo_URL` (must be `https://`)
   - `Test_Recipient_Email` (your own email address)
   - `Recipient_Emails` (client email addresses, comma-separated)
2. Open **`Report_Template`** — it already comes pre-loaded with demo KPIs matching `demo-data/sample-report.csv`. You can also import `demo-data/sample-report.csv` via **File → Import** to experiment with your own layout.

### Step 5 — Send Your First Test PDF & Enable Weekly Automation (30 sec)
1. Click **Client Report Engine → 2. Send Test A4 PDF (To Me)**.
2. Open your inbox to inspect the branded HTML email and attached A4 PDF, and check **`Execution_Log`** for the `SUCCESS` audit row.
3. When ready to automate, set `Schedule_Day` (e.g. `MONDAY`) and `Schedule_Hour` (e.g. `8`) on `Settings`, then click **Client Report Engine → 4. Enable Weekly Auto-Send**.

---

## `Settings` Tab Reference

| Setting_Key | Required | Example / Notes |
| --- | --- | --- |
| `Agency_Name` | Yes | `Northstar Performance` |
| `Client_Name` | Yes | `Apex Outdoor Gear` |
| `Logo_URL` | No | Public `https://...png` logo shown in email header |
| `Brand_Hex_Color` | No | `#1E3A8A` (hex color for email banner) |
| `Sender_Name` | No | Defaults to `Agency_Name` |
| `Reply_To_Email` | No | `account-manager@agency.com` |
| `Recipient_Emails` | Live send | Comma-separated client addresses |
| `CC_Emails` | No | Comma-separated internal or client CC addresses |
| `Test_Recipient_Email` | Test send | Your inbox for safe test previews |
| `Subject_Template` | No | Supports `{{Agency_Name}}`, `{{Client_Name}}`, `{{Report_Period}}`, `{{Date}}` |
| `Email_Intro` | No | Intro paragraph inside the branded email body |
| `Report_Period` | No | `Nov 30 - Dec 6, 2026 (WoW)` |
| `Report_Sheet_Name` | Yes | Exact tab name to export (`Report_Template`) |
| `PDF_Filename_Prefix` | No | `Weekly-Ad-Report` |
| `Error_Notification_Email` | No | Receives instant email alerts if a scheduled run fails |
| `Schedule_Day` | Auto-send | `MONDAY` through `SUNDAY` |
| `Schedule_Hour` | Auto-send | Integer `0`–`23` (uses spreadsheet timezone) |

---

## Top 5 Common Errors & Fixes

| # | Error / Symptom | Root Cause | Exact Fix |
| --- | --- | --- | --- |
| 1 | **"Google hasn't verified this app"** blocks first click | Personal Apps Script projects aren't submitted to Google's public OAuth store | Click **Advanced → Go to [Project Name] (unsafe) → Allow**. Your data never leaves your Google account. |
| 2 | **PDF export failed with HTTP 401 or 403** | OAuth token expired, missing `spreadsheets` scope, or script was run under a secondary browser profile | Sign out of multiple Chrome Google profiles (or use one profile), verify `src/appsscript.json` scopes match, and run **2. Send Test A4 PDF** once manually to refresh authorization. |
| 3 | **PDF is blank, cut off, or shows old numbers** | `Report_Sheet_Name` points to the wrong tab, wide columns overflow A4 portrait, or formulas were mid-recalculation | Verify `Settings.Report_Sheet_Name` matches `Report_Template` exactly (case-sensitive), keep table width within ~6 columns so `fitw=true` stays crisp, and let the script's built-in `SpreadsheetApp.flush()` finish before export. |
| 4 | **Gmail daily quota exceeded (`Service invoked too many times`)** | Free `@gmail.com` accounts allow ~100 recipients/day; Google Workspace allows ~1,500/day | Check `Execution_Log`, wait for Google's rolling 24-hour quota reset, or run from a Google Workspace account when scaling across dozens of clients. |
| 5 | **Weekly email arrives at the wrong hour** | Spreadsheet timezone (`File → Settings → Time zone`) differs from Apps Script manifest `timeZone` | Set your preferred timezone in **File → Settings → Time zone** AND update `"timeZone"` in `appsscript.json` (e.g. `"America/New_York"` or `"Europe/Istanbul"`), then run **5. Disable** followed by **4. Enable Weekly Auto-Send**. |
