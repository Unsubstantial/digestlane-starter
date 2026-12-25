'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');
const DEMO_CSV_PATH = path.join(ROOT_DIR, 'demo-data', 'sample-report.csv');

/**
 * Loads one or more .gs files into an isolated VM sandbox with optional Apps Script mocks.
 */
function loadAppsScriptSandbox(mockGlobals) {
  const sandbox = Object.assign(
    {
      console,
      Date,
      Math,
      Number,
      String,
      Boolean,
      Array,
      Object,
      RegExp,
      Error,
      isFinite,
      encodeURIComponent,
      module: { exports: {} }
    },
    mockGlobals || {}
  );
  sandbox.exports = sandbox.module.exports;

  const pdfMailerCode = fs.readFileSync(path.join(SRC_DIR, 'PDF_Mailer.gs'), 'utf8');
  const menuUiCode = fs.readFileSync(path.join(SRC_DIR, 'Menu_UI.gs'), 'utf8');

  vm.createContext(sandbox);
  vm.runInContext(pdfMailerCode, sandbox, { filename: 'PDF_Mailer.gs' });
  const pdfExports = sandbox.module.exports;

  sandbox.module = { exports: {} };
  sandbox.exports = sandbox.module.exports;
  vm.runInContext(menuUiCode, sandbox, { filename: 'Menu_UI.gs' });
  const menuExports = sandbox.module.exports;

  return { pdf: pdfExports, menu: menuExports, sandbox };
}

/**
 * Minimal in-memory Google Spreadsheet mock for deterministic end-to-end testing.
 */
function createMockEnvironment(options) {
  const opts = options || {};
  const callLog = [];
  const sentEmails = [];
  const sheets = {};
  const triggers = (opts.initialTriggers || []).slice();

  function makeSheet(name, id, initialValues) {
    let grid = (initialValues || []).map((r) => r.slice());
    let appendRowCalled = false;

    const sheetObj = {
      _name: name,
      _id: id,
      _getGrid: () => grid,
      _wasAppendRowCalled: () => appendRowCalled,
      getName: () => name,
      getSheetId: () => id,
      getLastRow: () => grid.length,
      appendRow: () => {
        appendRowCalled = true;
        throw new Error('appendRow() must not be called; use batch setValues() instead.');
      },
      getDataRange: () => ({
        getValues: () => grid.map((r) => r.slice())
      }),
      getRange: (row, col, numRows, numCols) => {
        const rangeObj = {
          setValues: (values) => {
            callLog.push(`setValues:${name}:${row}:${values.length}x${values[0].length}`);
            for (let r = 0; r < values.length; r++) {
              const targetRow = row - 1 + r;
              while (grid.length <= targetRow) {
                grid.push([]);
              }
              for (let c = 0; c < values[r].length; c++) {
                grid[targetRow][col - 1 + c] = values[r][c];
              }
            }
            return rangeObj;
          },
          setFontWeight: () => rangeObj,
          setFontSize: () => rangeObj,
          setBackground: () => rangeObj,
          setFontColor: () => rangeObj,
          setNumberFormat: () => rangeObj,
          merge: () => rangeObj
        };
        return rangeObj;
      },
      setFrozenRows: () => sheetObj,
      setColumnWidths: () => sheetObj
    };

    sheets[name] = sheetObj;
    return sheetObj;
  }

  if (opts.sheets) {
    Object.keys(opts.sheets).forEach((name, idx) => {
      makeSheet(name, 100 + idx, opts.sheets[name]);
    });
  }

  let nextSheetId = 500;
  const spreadsheet = {
    getId: () => opts.spreadsheetId || 'SPREADSHEET_TEST_ID_123',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/SPREADSHEET_TEST_ID_123/edit',
    getSpreadsheetTimeZone: () => 'America/New_York',
    getSheetByName: (name) => sheets[name] || null,
    insertSheet: (name) => makeSheet(name, nextSheetId++, [])
  };

  const mockGlobals = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      flush: () => {
        callLog.push('SpreadsheetApp.flush');
      },
      getUi: () => {
        const menuChain = {
          addItem: (label, fn) => {
            callLog.push(`menu.addItem:${label}->${fn}`);
            return menuChain;
          },
          addSeparator: () => {
            callLog.push('menu.addSeparator');
            return menuChain;
          },
          addToUi: () => {
            callLog.push('menu.addToUi');
          }
        };
        return {
          createMenu: (title) => {
            callLog.push(`menu.create:${title}`);
            return menuChain;
          },
          alert: () => 'OK',
          ButtonSet: { OK: 'OK', YES_NO: 'YES_NO' },
          Button: { YES: 'YES', NO: 'NO' }
        };
      }
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        callLog.push('UrlFetchApp.fetch');
        callLog.push(`fetch.url:${url}`);
        callLog.push(`fetch.auth:${params && params.headers ? params.headers.Authorization : ''}`);

        const statusCode = opts.httpStatusCode !== undefined ? opts.httpStatusCode : 200;
        const contentType = opts.httpContentType !== undefined ? opts.httpContentType : 'application/pdf';
        let blobName = 'export.pdf';

        return {
          getResponseCode: () => statusCode,
          getBlob: () => ({
            getContentType: () => contentType,
            setName: (n) => {
              blobName = n;
            },
            getName: () => blobName
          })
        };
      }
    },
    GmailApp: {
      sendEmail: (recipient, subject, body, mailOptions) => {
        callLog.push('GmailApp.sendEmail');
        sentEmails.push({ recipient, subject, body, options: mailOptions });
      }
    },
    ScriptApp: {
      getOAuthToken: () => 'MOCK_OAUTH_TOKEN_XYZ',
      WeekDay: {
        SUNDAY: 'SUNDAY',
        MONDAY: 'MONDAY',
        TUESDAY: 'TUESDAY',
        WEDNESDAY: 'WEDNESDAY',
        THURSDAY: 'THURSDAY',
        FRIDAY: 'FRIDAY',
        SATURDAY: 'SATURDAY'
      },
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => {
        const idx = triggers.indexOf(t);
        if (idx !== -1) triggers.splice(idx, 1);
      },
      newTrigger: (handlerName) => {
        const draft = { handlerName, day: null, hour: null };
        const builder = {
          timeBased: () => builder,
          onWeekDay: (d) => {
            draft.day = d;
            return builder;
          },
          atHour: (h) => {
            draft.hour = h;
            return builder;
          },
          create: () => {
            triggers.push({
              getHandlerFunction: () => draft.handlerName,
              day: draft.day,
              hour: draft.hour
            });
            callLog.push(`trigger.create:${draft.handlerName}:${draft.day}:${draft.hour}`);
          }
        };
        return builder;
      }
    },
    Utilities: {
      formatDate: () => opts.dateStamp || '2026-12-07'
    },
    Session: {
      getActiveUser: () => ({
        getEmail: () => (opts.activeUserEmail !== undefined ? opts.activeUserEmail : 'operator@northstar.io')
      })
    }
  };

  return { mockGlobals, callLog, sentEmails, sheets, triggers };
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function getTests() {
  const { pdf, menu } = loadAppsScriptSandbox();

  return [
    {
      name: 'appsscript.json uses V8 runtime and strict least-privilege OAuth scopes',
      fn: () => {
        const manifest = JSON.parse(fs.readFileSync(path.join(SRC_DIR, 'appsscript.json'), 'utf8'));
        assert.strictEqual(manifest.runtimeVersion, 'V8');
        assert.ok(Array.isArray(manifest.oauthScopes), 'oauthScopes must be an array');
        assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/spreadsheets'));
        assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/script.external_request'));
        assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/gmail.send'));
        assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/script.scriptapp'));
        assert.ok(!manifest.oauthScopes.includes('https://www.googleapis.com/auth/drive'), 'Must not request broad Drive write scope');
        assert.ok(!manifest.oauthScopes.includes('https://mail.google.com/'), 'Must not request full Gmail mailbox scope');
      }
    },
    {
      name: 'parseSettingsRows merges defaults, trims values, and normalizes Schedule_Day',
      fn: () => {
        const rows = [
          ['Setting_Key', 'Value', 'Description'],
          ['Agency_Name', '  Northstar PPC  ', 'Agency'],
          ['Client_Name', 'Apex Outdoor Gear', 'Client'],
          ['Schedule_Day', ' tuesday ', 'Day'],
          ['', 'ignored', ''],
          ['Recipient_Emails', 'cmo@apex.com, vp@apex.com', '']
        ];
        const s = pdf.parseSettingsRows(rows);
        assert.strictEqual(s.Agency_Name, 'Northstar PPC');
        assert.strictEqual(s.Sender_Name, 'Northstar PPC');
        assert.strictEqual(s.Schedule_Day, 'TUESDAY');
        assert.strictEqual(s.Report_Sheet_Name, 'Report_Template');
        assert.strictEqual(s.Recipient_Emails, 'cmo@apex.com, vp@apex.com');
      }
    },
    {
      name: 'parseEmailList splits comma/semicolon lists and deduplicates case-insensitively',
      fn: () => {
        const list = pdf.parseEmailList('Alice@Agency.com; bob@client.com, alice@agency.com ,  ');
        assert.deepStrictEqual(plain(list), ['Alice@Agency.com', 'bob@client.com']);
      }
    },
    {
      name: 'validateSettings accepts valid live settings and rejects malformed fields',
      fn: () => {
        const validSettings = pdf.parseSettingsRows([
          ['Agency_Name', 'Northstar'],
          ['Client_Name', 'Apex'],
          ['Brand_Hex_Color', '#0F172A'],
          ['Logo_URL', 'https://cdn.example.com/logo.png'],
          ['Reply_To_Email', 'ops@northstar.io'],
          ['Recipient_Emails', 'ceo@apex.com, marketing@apex.com'],
          ['CC_Emails', 'am@northstar.io'],
          ['Schedule_Day', 'MONDAY'],
          ['Schedule_Hour', '9']
        ]);
        const ok = pdf.validateSettings(validSettings, { isTest: false });
        assert.strictEqual(ok.valid, true);
        assert.deepStrictEqual(plain(ok.recipients), ['ceo@apex.com', 'marketing@apex.com']);
        assert.deepStrictEqual(plain(ok.cc), ['am@northstar.io']);

        const badSettings = pdf.parseSettingsRows([
          ['Agency_Name', 'Northstar'],
          ['Client_Name', 'Apex'],
          ['Brand_Hex_Color', 'blue'],
          ['Logo_URL', 'http://insecure.example.com/logo.png'],
          ['Recipient_Emails', 'not-an-email'],
          ['Schedule_Day', 'FUNDAY'],
          ['Schedule_Hour', '25']
        ]);
        const bad = pdf.validateSettings(badSettings, { isTest: false });
        assert.strictEqual(bad.valid, false);
        assert.ok(bad.errors.length >= 5, 'Expected at least 5 validation errors, got: ' + bad.errors.join('; '));
      }
    },
    {
      name: 'interpolateTemplate and buildPdfFilename handle tokens and unsafe characters safely',
      fn: () => {
        const subject = pdf.interpolateTemplate(
          '[{{Agency_Name}}] Report - {{Client_Name}} ({{Report_Period}}) {{Unknown}}',
          { Agency_Name: 'Northstar', Client_Name: 'Apex Gear', Report_Period: 'Wk 49' }
        );
        assert.strictEqual(subject, '[Northstar] Report - Apex Gear (Wk 49) ');

        const filename = pdf.buildPdfFilename('Weekly: Report?', 'Apex / Outdoor * Gear', '2026-12-07');
        assert.strictEqual(filename, 'Weekly-Report_Apex-Outdoor-Gear_2026-12-07.pdf');
      }
    },
    {
      name: 'buildPdfExportUrl builds required A4 portrait fitw no-gridlines export URL',
      fn: () => {
        const url = pdf.buildPdfExportUrl('SHEET_ID_ABC', 987654);
        assert.ok(url.startsWith('https://docs.google.com/spreadsheets/d/SHEET_ID_ABC/export?'));
        assert.ok(url.includes('exportFormat=pdf'));
        assert.ok(url.includes('gid=987654'));
        assert.ok(url.includes('size=A4'));
        assert.ok(url.includes('portrait=true'));
        assert.ok(url.includes('fitw=true'));
        assert.ok(url.includes('gridlines=false'));
        assert.ok(url.includes('printtitle=false'));
        assert.throws(() => pdf.buildPdfExportUrl('', 123));
      }
    },
    {
      name: 'calculateWoWChange prevents division-by-zero errors (0->10, 10->0, 0->0, normal)',
      fn: () => {
        const zeroToTen = pdf.calculateWoWChange(10, 0);
        assert.strictEqual(zeroToTen.formatted, 'New (+100%)');
        assert.strictEqual(zeroToTen.direction, 'up');
        assert.strictEqual(zeroToTen.isNew, true);
        assert.strictEqual(zeroToTen.percent, null);

        const tenToZero = pdf.calculateWoWChange(0, 10);
        assert.strictEqual(tenToZero.formatted, '-100.0%');
        assert.strictEqual(tenToZero.direction, 'down');
        assert.strictEqual(tenToZero.percent, -100);

        const zeroToZero = pdf.calculateWoWChange(0, 0);
        assert.strictEqual(zeroToZero.formatted, '0.0%');
        assert.strictEqual(zeroToZero.direction, 'flat');

        const revWoW = pdf.calculateWoWChange(68172, 57195);
        assert.strictEqual(revWoW.formatted, '+19.2%');
        assert.strictEqual(revWoW.direction, 'up');

        const invalid = pdf.calculateWoWChange(NaN, 10);
        assert.strictEqual(invalid.formatted, 'N/A');
      }
    },
    {
      name: 'buildBrandedEmailHtml escapes unsafe HTML and renders brand color & test banner',
      fn: () => {
        const settings = pdf.parseSettingsRows([
          ['Agency_Name', 'Northstar <script>alert(1)</script>'],
          ['Client_Name', 'Apex & Co'],
          ['Brand_Hex_Color', '#1E3A8A'],
          ['Logo_URL', 'https://cdn.northstar.io/logo.png']
        ]);
        const html = pdf.buildBrandedEmailHtml(settings, {
          filename: 'Weekly-Ad-Report_Apex_2026-12-07.pdf',
          dateStamp: '2026-12-07',
          isTest: true
        });
        assert.ok(!html.includes('<script>'), 'Raw script tag must be HTML-escaped');
        assert.ok(html.includes('&lt;script&gt;'));
        assert.ok(html.includes('#1E3A8A'));
        assert.ok(html.includes('TEST MODE'));
        assert.ok(html.includes('https://cdn.northstar.io/logo.png'));
      }
    },
    {
      name: 'formatHealthCheckMessage reports READY and NEEDS ATTENTION accurately',
      fn: () => {
        const s = pdf.parseSettingsRows([
          ['Agency_Name', 'Northstar'],
          ['Client_Name', 'Apex'],
          ['Recipient_Emails', 'client@apex.com']
        ]);
        const val = pdf.validateSettings(s, { isTest: false });
        const readyMsg = menu.formatHealthCheckMessage(s, val, true, true);
        assert.ok(readyMsg.includes('Status: READY'));
        assert.ok(readyMsg.includes('ACTIVE (MONDAY @ 8:00)'));

        const missingTabMsg = menu.formatHealthCheckMessage(s, val, false, false);
        assert.ok(missingTabMsg.includes('Status: NEEDS ATTENTION'));
        assert.ok(missingTabMsg.includes('(MISSING)'));
      }
    },
    {
      name: 'E2E: sendTestReportToSelf flushes sheet before PDF export, sends Gmail, and logs SUCCESS',
      fn: () => {
        const env = createMockEnvironment({
          sheets: {
            Settings: [
              ['Setting_Key', 'Value'],
              ['Agency_Name', 'Northstar PPC'],
              ['Client_Name', 'Apex Outdoor Gear'],
              ['Recipient_Emails', 'client@apex.com'],
              ['Test_Recipient_Email', 'me@northstar.io'],
              ['Report_Sheet_Name', 'Report_Template'],
              ['PDF_Filename_Prefix', 'Weekly-Ad-Report']
            ],
            Report_Template: [['Header'], ['Row 1']]
          }
        });

        const runtime = loadAppsScriptSandbox(env.mockGlobals);
        const result = runtime.pdf.sendTestReportToSelf();

        assert.strictEqual(result.status, 'SUCCESS');
        assert.strictEqual(result.filename, 'Weekly-Ad-Report_Apex-Outdoor-Gear_2026-12-07.pdf');
        assert.deepStrictEqual(plain(result.recipients), ['me@northstar.io']);

        const flushIdx = env.callLog.indexOf('SpreadsheetApp.flush');
        const fetchIdx = env.callLog.indexOf('UrlFetchApp.fetch');
        assert.ok(flushIdx !== -1 && fetchIdx !== -1 && flushIdx < fetchIdx, 'SpreadsheetApp.flush() must run before UrlFetchApp.fetch()');
        assert.ok(env.callLog.includes('fetch.auth:Bearer MOCK_OAUTH_TOKEN_XYZ'));

        assert.strictEqual(env.sentEmails.length, 1);
        assert.strictEqual(env.sentEmails[0].recipient, 'me@northstar.io');
        assert.ok(env.sentEmails[0].subject.startsWith('[TEST] '));
        assert.strictEqual(env.sentEmails[0].options.attachments.length, 1);

        const logGrid = env.sheets.Execution_Log._getGrid();
        assert.strictEqual(logGrid.length, 2);
        assert.strictEqual(logGrid[1][1], 'Apex Outdoor Gear');
        assert.strictEqual(logGrid[1][2], 'SEND_TEST_PDF');
        assert.strictEqual(logGrid[1][3], 'SUCCESS');
      }
    },
    {
      name: 'E2E: HTTP 403 export error writes deterministic ERROR to Execution_Log and alerts admin',
      fn: () => {
        const env = createMockEnvironment({
          httpStatusCode: 403,
          sheets: {
            Settings: [
              ['Setting_Key', 'Value'],
              ['Agency_Name', 'Northstar PPC'],
              ['Client_Name', 'Apex Outdoor Gear'],
              ['Recipient_Emails', 'client@apex.com'],
              ['Error_Notification_Email', 'alerts@northstar.io'],
              ['Report_Sheet_Name', 'Report_Template']
            ],
            Report_Template: [['Header']]
          }
        });

        const runtime = loadAppsScriptSandbox(env.mockGlobals);
        assert.throws(() => runtime.pdf.sendWeeklyClientReport(), /HTTP 403/);

        const logGrid = env.sheets.Execution_Log._getGrid();
        assert.strictEqual(logGrid.length, 2);
        assert.strictEqual(logGrid[1][3], 'ERROR');
        assert.ok(logGrid[1][4].includes('HTTP 403'));

        assert.strictEqual(env.sentEmails.length, 1);
        assert.strictEqual(env.sentEmails[0].recipient, 'alerts@northstar.io');
        assert.ok(env.sentEmails[0].subject.includes('[ERROR]'));
      }
    },
    {
      name: 'E2E: installWeeklyTrigger replaces duplicate triggers and initializeStarterSheets uses batch I/O',
      fn: () => {
        const env = createMockEnvironment({
          initialTriggers: [{ getHandlerFunction: () => 'sendWeeklyClientReport' }]
        });
        const runtime = loadAppsScriptSandbox(env.mockGlobals);

        const created = runtime.pdf.initializeStarterSheets();
        assert.deepStrictEqual(plain(created), ['Settings', 'Report_Template', 'Execution_Log']);
        assert.deepStrictEqual(plain(runtime.pdf.initializeStarterSheets()), []);

        // Add client recipient in Settings so weekly trigger validation passes
        const settingsGrid = env.sheets.Settings._getGrid();
        const recipRow = settingsGrid.find((r) => r[0] === 'Recipient_Emails');
        recipRow[1] = 'client@apex.com';

        const schedule = runtime.pdf.installWeeklyTrigger();
        assert.deepStrictEqual(plain(schedule), { day: 'MONDAY', hour: 8 });
        assert.strictEqual(env.triggers.length, 1);
        assert.strictEqual(runtime.pdf.removeWeeklyTrigger(), 1);
        assert.strictEqual(env.triggers.length, 0);
      }
    },
    {
      name: 'E2E: onOpen registers the custom zero-code Client Report Engine menu',
      fn: () => {
        const env = createMockEnvironment();
        const runtime = loadAppsScriptSandbox(env.mockGlobals);
        runtime.menu.onOpen();
        assert.ok(env.callLog.includes('menu.create:Client Report Engine'));
        assert.ok(env.callLog.includes('menu.addItem:2. Send Test A4 PDF (To Me)->uiSendTestPdf'));
        assert.ok(env.callLog.includes('menu.addItem:4. Enable Weekly Auto-Send->uiEnableWeeklyTrigger'));
        assert.ok(env.callLog.includes('menu.addToUi'));
      }
    },
    {
      name: 'demo-data/sample-report.csv is valid and matches Report_Template KPI totals',
      fn: () => {
        const raw = fs.readFileSync(DEMO_CSV_PATH, 'utf8').trim();
        const lines = raw.split(/\r?\n/);
        assert.strictEqual(lines.length, 11, 'Expected header + 10 campaign rows');

        const headers = lines[0].split(',');
        assert.deepStrictEqual(headers, [
          'Week_Start',
          'Week_End',
          'Period',
          'Channel',
          'Campaign',
          'Impressions',
          'Clicks',
          'CTR_Pct',
          'Spend_USD',
          'Conversions',
          'CPA_USD',
          'Revenue_USD',
          'ROAS'
        ]);

        const totals = {
          This_Week: { spend: 0, conv: 0, rev: 0, rows: 0 },
          Last_Week: { spend: 0, conv: 0, rev: 0, rows: 0 }
        };

        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',');
          const period = cols[2];
          assert.ok(totals[period], 'Unexpected period: ' + period);
          totals[period].rows += 1;
          totals[period].spend += Number(cols[8]);
          totals[period].conv += Number(cols[9]);
          totals[period].rev += Number(cols[11]);
        }

        assert.strictEqual(totals.This_Week.rows, 5);
        assert.strictEqual(totals.Last_Week.rows, 5);
        assert.strictEqual(totals.This_Week.spend, 14820);
        assert.strictEqual(totals.This_Week.conv, 412);
        assert.strictEqual(totals.This_Week.rev, 68172);
        assert.strictEqual(totals.Last_Week.spend, 13950);
        assert.strictEqual(totals.Last_Week.conv, 358);
        assert.strictEqual(totals.Last_Week.rev, 57195);
      }
    }
  ];
}

module.exports = { getTests };
