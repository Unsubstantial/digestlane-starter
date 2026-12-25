/**
 * Client Report Engine — Lead Magnet Edition (BYOI)
 * File: PDF_Mailer.gs
 *
 * Converts a single Google Sheets `Report_Template` tab into a branded A4 PDF
 * using configuration from the `Settings` tab and delivers it via Gmail.
 * Zero external servers, zero paid connectors, zero code edits for end users.
 */

var SHEET_NAMES = {
  SETTINGS: 'Settings',
  REPORT_TEMPLATE: 'Report_Template',
  EXECUTION_LOG: 'Execution_Log'
};

var LOG_HEADERS = ['Timestamp', 'Client_Name', 'Action', 'Status', 'Details'];

var WEEKLY_HANDLER_NAME = 'sendWeeklyClientReport';

var VALID_WEEKDAYS = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY'
];

var DEFAULT_SETTINGS = {
  Agency_Name: 'Your Performance Agency',
  Client_Name: 'Apex Outdoor Gear',
  Logo_URL: '',
  Brand_Hex_Color: '#1E3A8A',
  Sender_Name: '',
  Reply_To_Email: '',
  Recipient_Emails: '',
  CC_Emails: '',
  Test_Recipient_Email: '',
  Subject_Template: '[{{Agency_Name}}] Weekly Ad Performance Report - {{Client_Name}} ({{Report_Period}})',
  Email_Intro: 'Hi team, please find your weekly paid media performance summary attached as a print-ready A4 PDF.',
  Report_Period: 'Last 7 Days (WoW)',
  Report_Sheet_Name: 'Report_Template',
  PDF_Filename_Prefix: 'Weekly-Performance-Report',
  Error_Notification_Email: '',
  Schedule_Day: 'MONDAY',
  Schedule_Hour: '8'
};

/* ==========================================================================
 * Pure Helpers (Google-independent — unit-tested directly in Node.js)
 * ========================================================================== */

/**
 * Parses a 2D array from the `Settings` sheet (Column A = Key, Column B = Value)
 * into a normalized settings object merged with defaults.
 *
 * @param {Array<Array<*>>} rows
 * @returns {Object}
 */
function parseSettingsRows(rows) {
  var parsed = {};
  var key;
  for (key in DEFAULT_SETTINGS) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) {
      parsed[key] = DEFAULT_SETTINGS[key];
    }
  }

  if (!Array.isArray(rows)) {
    return parsed;
  }

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (!Array.isArray(row) || row.length < 2) {
      continue;
    }

    var rawKey = String(row[0] == null ? '' : row[0]).trim();
    if (!rawKey || rawKey.toLowerCase() === 'setting_key' || rawKey.toLowerCase() === 'key') {
      continue;
    }

    var rawValue = row[1] == null ? '' : String(row[1]).trim();
    if (rawValue !== '' || !Object.prototype.hasOwnProperty.call(parsed, rawKey)) {
      parsed[rawKey] = rawValue;
    }
  }

  parsed.Schedule_Day = String(parsed.Schedule_Day || 'MONDAY').trim().toUpperCase();
  parsed.Schedule_Hour = String(parsed.Schedule_Hour === '' ? '8' : parsed.Schedule_Hour).trim();

  if (!parsed.Sender_Name) {
    parsed.Sender_Name = parsed.Agency_Name;
  }

  return parsed;
}

/**
 * Splits a comma- or semicolon-delimited email list into unique trimmed addresses.
 *
 * @param {string} raw
 * @returns {string[]}
 */
function parseEmailList(raw) {
  if (!raw || typeof raw !== 'string') {
    return [];
  }

  var parts = raw.split(/[;,]+/);
  var seen = {};
  var result = [];

  for (var i = 0; i < parts.length; i++) {
    var email = parts[i].trim();
    if (!email) {
      continue;
    }
    var lower = email.toLowerCase();
    if (!seen[lower]) {
      seen[lower] = true;
      result.push(email);
    }
  }

  return result;
}

/**
 * Validates basic email syntax.
 *
 * @param {string} email
 * @returns {boolean}
 */
function isValidEmail(email) {
  if (!email || typeof email !== 'string') {
    return false;
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

/**
 * Validates hex color format (#RGB or #RRGGBB).
 *
 * @param {string} hex
 * @returns {boolean}
 */
function isValidHexColor(hex) {
  if (!hex || typeof hex !== 'string') {
    return false;
  }
  return /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/.test(hex.trim());
}

/**
 * Validates normalized settings before sending a PDF or creating a trigger.
 *
 * @param {Object} settings
 * @param {{ isTest?: boolean, fallbackTestEmail?: string }} [options]
 * @returns {{ valid: boolean, errors: string[], recipients: string[], cc: string[] }}
 */
function validateSettings(settings, options) {
  var opts = options || {};
  var errors = [];
  var isTest = Boolean(opts.isTest);

  if (!settings || typeof settings !== 'object') {
    return { valid: false, errors: ['Settings object is missing.'], recipients: [], cc: [] };
  }

  if (!String(settings.Agency_Name || '').trim()) {
    errors.push('Settings.Agency_Name is required.');
  }

  if (!String(settings.Client_Name || '').trim()) {
    errors.push('Settings.Client_Name is required.');
  }

  if (!String(settings.Report_Sheet_Name || '').trim()) {
    errors.push('Settings.Report_Sheet_Name is required.');
  }

  if (settings.Brand_Hex_Color && !isValidHexColor(settings.Brand_Hex_Color)) {
    errors.push('Settings.Brand_Hex_Color must be a valid hex code (e.g. #1E3A8A).');
  }

  if (settings.Logo_URL && !/^https:\/\/.+/i.test(settings.Logo_URL)) {
    errors.push('Settings.Logo_URL must start with https:// (or be left blank).');
  }

  if (settings.Reply_To_Email && !isValidEmail(settings.Reply_To_Email)) {
    errors.push('Settings.Reply_To_Email is not a valid email address: ' + settings.Reply_To_Email);
  }

  if (settings.Error_Notification_Email && !isValidEmail(settings.Error_Notification_Email)) {
    errors.push('Settings.Error_Notification_Email is not a valid email address: ' + settings.Error_Notification_Email);
  }

  var recipients = isTest
    ? parseEmailList(settings.Test_Recipient_Email || opts.fallbackTestEmail || '')
    : parseEmailList(settings.Recipient_Emails || '');

  if (recipients.length === 0) {
    errors.push(
      isTest
        ? 'No test recipient email found. Set Settings.Test_Recipient_Email.'
        : 'No client recipients found. Set Settings.Recipient_Emails.'
    );
  } else {
    for (var i = 0; i < recipients.length; i++) {
      if (!isValidEmail(recipients[i])) {
        errors.push('Invalid recipient email address: ' + recipients[i]);
      }
    }
  }

  var cc = isTest ? [] : parseEmailList(settings.CC_Emails || '');
  for (var j = 0; j < cc.length; j++) {
    if (!isValidEmail(cc[j])) {
      errors.push('Invalid CC email address: ' + cc[j]);
    }
  }

  var day = String(settings.Schedule_Day || 'MONDAY').toUpperCase();
  if (VALID_WEEKDAYS.indexOf(day) === -1) {
    errors.push('Settings.Schedule_Day must be one of: ' + VALID_WEEKDAYS.join(', '));
  }

  var hour = Number(settings.Schedule_Hour);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    errors.push('Settings.Schedule_Hour must be an integer between 0 and 23.');
  }

  return {
    valid: errors.length === 0,
    errors: errors,
    recipients: recipients,
    cc: cc
  };
}

/**
 * Replaces {{Placeholder}} tokens using values from context.
 *
 * @param {string} template
 * @param {Object} context
 * @returns {string}
 */
function interpolateTemplate(template, context) {
  var str = template == null ? '' : String(template);
  var ctx = context || {};
  return str.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, function (_, token) {
    if (Object.prototype.hasOwnProperty.call(ctx, token) && ctx[token] != null) {
      return String(ctx[token]);
    }
    return '';
  });
}

/**
 * Produces a filesystem-safe PDF filename ending in .pdf.
 *
 * @param {string} prefix
 * @param {string} clientName
 * @param {string} dateStamp
 * @returns {string}
 */
function buildPdfFilename(prefix, clientName, dateStamp) {
  var parts = [prefix || 'Weekly-Report', clientName || 'Client', dateStamp || '']
    .map(function (part) {
      return String(part || '')
        .trim()
        .replace(/[\\/:*?"<>|]+/g, '')
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    })
    .filter(function (part) {
      return part.length > 0;
    });

  var base = parts.join('_') || 'Weekly-Performance-Report';
  return base.toLowerCase().slice(-4) === '.pdf' ? base : base + '.pdf';
}

/**
 * Builds the Google Sheets A4 portrait PDF export URL for a single tab.
 *
 * @param {string} spreadsheetId
 * @param {number|string} sheetId
 * @returns {string}
 */
function buildPdfExportUrl(spreadsheetId, sheetId) {
  if (!spreadsheetId) {
    throw new Error('spreadsheetId is required to build PDF export URL.');
  }
  if (sheetId === undefined || sheetId === null || sheetId === '') {
    throw new Error('sheetId (gid) is required to build PDF export URL.');
  }

  return (
    'https://docs.google.com/spreadsheets/d/' +
    encodeURIComponent(String(spreadsheetId)) +
    '/export?exportFormat=pdf' +
    '&gid=' + encodeURIComponent(String(sheetId)) +
    '&size=A4' +
    '&portrait=true' +
    '&fitw=true' +
    '&gridlines=false' +
    '&printtitle=false' +
    '&sheetnames=false' +
    '&pagenumbers=false' +
    '&fzr=false' +
    '&top_margin=0.45' +
    '&bottom_margin=0.45' +
    '&left_margin=0.45' +
    '&right_margin=0.45'
  );
}

/**
 * Calculates deterministic Week-over-Week (WoW) change with zero-division safety.
 *
 * @param {number} currentValue
 * @param {number} previousValue
 * @returns {{ delta: number, percent: number|null, formatted: string, direction: string, isNew: boolean }}
 */
function calculateWoWChange(currentValue, previousValue) {
  var current = Number(currentValue);
  var previous = Number(previousValue);

  if (!isFinite(current) || !isFinite(previous)) {
    return {
      delta: 0,
      percent: null,
      formatted: 'N/A',
      direction: 'flat',
      isNew: false
    };
  }

  var delta = current - previous;

  if (previous === 0 && current === 0) {
    return {
      delta: 0,
      percent: 0,
      formatted: '0.0%',
      direction: 'flat',
      isNew: false
    };
  }

  if (previous === 0) {
    return {
      delta: delta,
      percent: null,
      formatted: current > 0 ? 'New (+100%)' : 'New (-100%)',
      direction: current > 0 ? 'up' : 'down',
      isNew: true
    };
  }

  var pct = (delta / Math.abs(previous)) * 100;
  var rounded = Math.round(pct * 10) / 10;
  var sign = rounded > 0 ? '+' : '';
  var direction = rounded > 0 ? 'up' : (rounded < 0 ? 'down' : 'flat');

  return {
    delta: delta,
    percent: rounded,
    formatted: sign + rounded.toFixed(1) + '%',
    direction: direction,
    isNew: false
  };
}

/**
 * Escapes HTML special characters for safe email rendering.
 *
 * @param {*} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Builds an inline-styled branded HTML email body for Gmail delivery.
 *
 * @param {Object} settings
 * @param {{ filename: string, dateStamp: string, isTest?: boolean }} context
 * @returns {string}
 */
function buildBrandedEmailHtml(settings, context) {
  var ctx = context || {};
  var brandColor = isValidHexColor(settings.Brand_Hex_Color) ? settings.Brand_Hex_Color : '#1E3A8A';
  var agency = escapeHtml(settings.Agency_Name);
  var client = escapeHtml(settings.Client_Name);
  var period = escapeHtml(settings.Report_Period);
  var intro = escapeHtml(settings.Email_Intro).replace(/\n/g, '<br>');
  var filename = escapeHtml(ctx.filename || 'Weekly-Performance-Report.pdf');
  var testBanner = ctx.isTest
    ? '<div style="background:#FEF3C7;color:#92400E;padding:10px 16px;font-size:12px;font-weight:600;border-bottom:1px solid #FDE68A;">TEST MODE — Sent only to internal test recipient</div>'
    : '';

  var logoHtml = settings.Logo_URL && /^https:\/\/.+/i.test(settings.Logo_URL)
    ? '<img src="' + escapeHtml(settings.Logo_URL) + '" alt="' + agency + ' Logo" style="max-height:36px;max-width:180px;display:block;margin-bottom:8px;">'
    : '';

  return [
    '<div style="font-family:Arial,Helvetica,sans-serif;background-color:#F8FAFC;padding:24px;color:#0F172A;">',
    '  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border-radius:8px;overflow:hidden;border:1px solid #E2E8F0;">',
    testBanner,
    '    <div style="background-color:' + brandColor + ';padding:20px 24px;color:#FFFFFF;">',
    logoHtml,
    '      <div style="font-size:18px;font-weight:700;letter-spacing:0.2px;">' + agency + '</div>',
    '      <div style="font-size:13px;opacity:0.9;margin-top:4px;">Client Performance Report &bull; ' + client + '</div>',
    '    </div>',
    '    <div style="padding:24px;">',
    '      <div style="display:inline-block;background:#EFF6FF;color:#1D4ED8;font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;margin-bottom:16px;">Reporting Period: ' + period + '</div>',
    '      <p style="font-size:14px;line-height:1.6;margin:0 0 16px 0;color:#334155;">' + intro + '</p>',
    '      <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:12px 16px;font-size:13px;color:#475569;">',
    '        <strong>Attached PDF:</strong> ' + filename,
    '      </div>',
    '    </div>',
    '    <div style="padding:14px 24px;background:#F1F5F9;font-size:12px;color:#64748B;border-top:1px solid #E2E8F0;">',
    '      Sent automatically via ' + agency + ' reporting workflow &bull; ' + escapeHtml(ctx.dateStamp || ''),
    '    </div>',
    '  </div>',
    '</div>'
  ].join('\n');
}

/**
 * Builds the plain-text email body fallback.
 *
 * @param {Object} settings
 * @param {{ filename: string, dateStamp: string, isTest?: boolean }} context
 * @returns {string}
 */
function buildBrandedEmailPlainText(settings, context) {
  var ctx = context || {};
  var lines = [];
  if (ctx.isTest) {
    lines.push('[TEST MODE — Sent only to internal test recipient]');
    lines.push('');
  }
  lines.push(settings.Agency_Name + ' — Weekly Performance Report');
  lines.push('Client: ' + settings.Client_Name);
  lines.push('Period: ' + settings.Report_Period);
  lines.push('');
  lines.push(settings.Email_Intro);
  lines.push('');
  lines.push('Attached PDF: ' + (ctx.filename || 'Weekly-Performance-Report.pdf'));
  lines.push('');
  lines.push('Generated on ' + (ctx.dateStamp || ''));
  return lines.join('\n');
}

/**
 * Formats a single deterministic Execution_Log row.
 *
 * @param {string} clientName
 * @param {string} action
 * @param {'SUCCESS'|'ERROR'} status
 * @param {string} details
 * @param {Date} [now]
 * @returns {Array<string>}
 */
function buildLogRow(clientName, action, status, details, now) {
  var ts = (now instanceof Date ? now : new Date()).toISOString();
  return [
    ts,
    String(clientName || 'N/A'),
    String(action || 'RUN'),
    String(status || 'ERROR'),
    String(details || '')
  ];
}

/* ==========================================================================
 * Google Apps Script Runtime Functions
 * ========================================================================== */

/**
 * Reads settings from the `Settings` sheet in a single batch I/O call.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @returns {Object}
 */
function readSettingsFromSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_NAMES.SETTINGS);
  if (!sheet) {
    throw new Error('Missing "' + SHEET_NAMES.SETTINGS + '" tab. Run "1. Setup Starter Tabs" from the menu first.');
  }
  var values = sheet.getDataRange().getValues();
  return parseSettingsRows(values);
}

/**
 * Batch-writes one or more rows to `Execution_Log`. Never uses appendRow() in loops.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Array<Array<string>>} rows
 */
function writeExecutionLogs_(ss, rows) {
  if (!rows || rows.length === 0) {
    return;
  }

  var logSheet = ss.getSheetByName(SHEET_NAMES.EXECUTION_LOG);
  if (!logSheet) {
    logSheet = ss.insertSheet(SHEET_NAMES.EXECUTION_LOG);
    logSheet.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]);
    logSheet.getRange(1, 1, 1, LOG_HEADERS.length).setFontWeight('bold');
    logSheet.setFrozenRows(1);
  } else if (logSheet.getLastRow() === 0) {
    logSheet.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]);
    logSheet.getRange(1, 1, 1, LOG_HEADERS.length).setFontWeight('bold');
    logSheet.setFrozenRows(1);
  }

  var startRow = logSheet.getLastRow() + 1;
  logSheet.getRange(startRow, 1, rows.length, LOG_HEADERS.length).setValues(rows);
}

/**
 * Exports the configured `Report_Template` tab as an A4 portrait PDF Blob.
 * Flushes all formulas/charts before export and validates HTTP 200 + PDF MIME type.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Object} settings
 * @param {string} dateStamp
 * @returns {GoogleAppsScript.Base.Blob}
 */
function exportReportSheetToPdf_(ss, settings, dateStamp) {
  var targetName = settings.Report_Sheet_Name || SHEET_NAMES.REPORT_TEMPLATE;
  var reportSheet = ss.getSheetByName(targetName);
  if (!reportSheet) {
    throw new Error('Report tab "' + targetName + '" was not found. Check Settings.Report_Sheet_Name.');
  }

  // Guarantee all formulas, conditional formatting, and charts recalculate before PDF snapshot.
  SpreadsheetApp.flush();

  var exportUrl = buildPdfExportUrl(ss.getId(), reportSheet.getSheetId());
  var response = UrlFetchApp.fetch(exportUrl, {
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken()
    },
    muteHttpExceptions: true
  });

  var statusCode = response.getResponseCode();
  if (statusCode !== 200) {
    throw new Error(
      'PDF export failed with HTTP ' + statusCode + '. Check Google Sheets permissions and re-authorize the script.'
    );
  }

  var blob = response.getBlob();
  var contentType = String(blob.getContentType() || '').toLowerCase();
  if (contentType.indexOf('pdf') === -1) {
    throw new Error(
      'PDF export returned unexpected content type "' + contentType + '" instead of application/pdf.'
    );
  }

  var filename = buildPdfFilename(settings.PDF_Filename_Prefix, settings.Client_Name, dateStamp);
  blob.setName(filename);
  return blob;
}

/**
 * Sends an error alert email when Settings.Error_Notification_Email is configured.
 * Logs any secondary notification error deterministically rather than failing silently.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Object} settings
 * @param {string} action
 * @param {string} errorMessage
 */
function notifyErrorIfConfigured_(ss, settings, action, errorMessage) {
  if (!settings || !isValidEmail(settings.Error_Notification_Email)) {
    return;
  }

  try {
    var subject = '[ERROR] ' + (settings.Agency_Name || 'Client Report Engine') + ' — ' + action;
    var body = [
      'Your automated report run encountered an error.',
      '',
      'Client: ' + (settings.Client_Name || 'Unknown'),
      'Action: ' + action,
      'Details: ' + errorMessage,
      'Spreadsheet: ' + ss.getUrl()
    ].join('\n');

    GmailApp.sendEmail(settings.Error_Notification_Email, subject, body, {
      name: settings.Sender_Name || settings.Agency_Name || 'Client Report Engine'
    });
  } catch (notifyErr) {
    writeExecutionLogs_(ss, [
      buildLogRow(
        settings.Client_Name || 'N/A',
        'ERROR_NOTIFICATION',
        'ERROR',
        'Failed to deliver error alert email: ' + (notifyErr && notifyErr.message ? notifyErr.message : String(notifyErr))
      )
    ]);
  }
}

/**
 * Core orchestration function: validates Settings, exports Report_Template to A4 PDF,
 * sends via Gmail, and writes deterministic audit trail to Execution_Log.
 *
 * @param {{ isTest?: boolean }} [options]
 * @returns {{ status: 'SUCCESS', filename: string, recipients: string[], subject: string }}
 */
function sendReportPdf(options) {
  var opts = options || {};
  var isTest = Boolean(opts.isTest);
  var action = isTest ? 'SEND_TEST_PDF' : 'SEND_WEEKLY_PDF';
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settings = null;

  try {
    settings = readSettingsFromSheet_(ss);

    var fallbackTestEmail = '';
    if (isTest && !settings.Test_Recipient_Email) {
      fallbackTestEmail = Session.getActiveUser().getEmail() || '';
    }

    var validation = validateSettings(settings, {
      isTest: isTest,
      fallbackTestEmail: fallbackTestEmail
    });

    if (!validation.valid) {
      throw new Error('Invalid Settings: ' + validation.errors.join(' | '));
    }

    var tz = ss.getSpreadsheetTimeZone() || 'Etc/UTC';
    var dateStamp = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    var pdfBlob = exportReportSheetToPdf_(ss, settings, dateStamp);
    var filename = pdfBlob.getName();

    var templateContext = {
      Agency_Name: settings.Agency_Name,
      Client_Name: settings.Client_Name,
      Report_Period: settings.Report_Period,
      Date: dateStamp
    };

    var rawSubject = interpolateTemplate(settings.Subject_Template, templateContext);
    var subject = isTest ? '[TEST] ' + rawSubject : rawSubject;

    var emailContext = {
      filename: filename,
      dateStamp: dateStamp,
      isTest: isTest
    };

    var plainBody = buildBrandedEmailPlainText(settings, emailContext);
    var htmlBody = buildBrandedEmailHtml(settings, emailContext);

    var mailOptions = {
      name: settings.Sender_Name || settings.Agency_Name,
      htmlBody: htmlBody,
      attachments: [pdfBlob]
    };

    if (settings.Reply_To_Email) {
      mailOptions.replyTo = settings.Reply_To_Email;
    }
    if (!isTest && validation.cc.length > 0) {
      mailOptions.cc = validation.cc.join(',');
    }

    GmailApp.sendEmail(validation.recipients.join(','), subject, plainBody, mailOptions);

    writeExecutionLogs_(ss, [
      buildLogRow(
        settings.Client_Name,
        action,
        'SUCCESS',
        'Sent "' + filename + '" to ' + validation.recipients.join(', ') +
          (validation.cc.length > 0 ? ' (CC: ' + validation.cc.join(', ') + ')' : '')
      )
    ]);

    return {
      status: 'SUCCESS',
      filename: filename,
      recipients: validation.recipients,
      subject: subject
    };
  } catch (err) {
    var message = err && err.message ? err.message : String(err);
    writeExecutionLogs_(ss, [
      buildLogRow(
        settings ? settings.Client_Name : 'N/A',
        action,
        'ERROR',
        message
      )
    ]);
    notifyErrorIfConfigured_(ss, settings, action, message);
    throw err;
  }
}

/**
 * Convenience entry point for sending a test PDF to the operator.
 */
function sendTestReportToSelf() {
  return sendReportPdf({ isTest: true });
}

/**
 * Trigger-safe entry point for scheduled weekly delivery.
 */
function sendWeeklyClientReport() {
  return sendReportPdf({ isTest: false });
}

/**
 * Installs (or replaces) the weekly time-based trigger based on Settings.Schedule_Day & Schedule_Hour.
 *
 * @returns {{ day: string, hour: number }}
 */
function installWeeklyTrigger() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var settings = null;

  try {
    settings = readSettingsFromSheet_(ss);
    var validation = validateSettings(settings, { isTest: false });
    if (!validation.valid) {
      throw new Error('Fix Settings before enabling automation: ' + validation.errors.join(' | '));
    }

    removeExistingTriggersByHandler_(WEEKLY_HANDLER_NAME);

    var weekDayEnum = ScriptApp.WeekDay[settings.Schedule_Day];
    if (!weekDayEnum) {
      throw new Error('Unsupported Schedule_Day: ' + settings.Schedule_Day);
    }

    var hour = Number(settings.Schedule_Hour);
    ScriptApp.newTrigger(WEEKLY_HANDLER_NAME)
      .timeBased()
      .onWeekDay(weekDayEnum)
      .atHour(hour)
      .create();

    writeExecutionLogs_(ss, [
      buildLogRow(
        settings.Client_Name,
        'ENABLE_WEEKLY_TRIGGER',
        'SUCCESS',
        'Scheduled weekly PDF delivery every ' + settings.Schedule_Day + ' around ' + hour + ':00.'
      )
    ]);

    return { day: settings.Schedule_Day, hour: hour };
  } catch (err) {
    var message = err && err.message ? err.message : String(err);
    writeExecutionLogs_(ss, [
      buildLogRow(settings ? settings.Client_Name : 'N/A', 'ENABLE_WEEKLY_TRIGGER', 'ERROR', message)
    ]);
    throw err;
  }
}

/**
 * Removes all weekly delivery triggers for this workbook.
 *
 * @returns {number} Count of removed triggers
 */
function removeWeeklyTrigger() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var removed = removeExistingTriggersByHandler_(WEEKLY_HANDLER_NAME);
  writeExecutionLogs_(ss, [
    buildLogRow(
      'ALL',
      'DISABLE_WEEKLY_TRIGGER',
      'SUCCESS',
      'Removed ' + removed + ' weekly automation trigger(s).'
    )
  ]);
  return removed;
}

/**
 * Deletes project triggers matching a handler function name.
 *
 * @param {string} handlerName
 * @returns {number}
 */
function removeExistingTriggersByHandler_(handlerName) {
  var triggers = ScriptApp.getProjectTriggers();
  var count = 0;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === handlerName) {
      ScriptApp.deleteTrigger(triggers[i]);
      count++;
    }
  }
  return count;
}

/**
 * Creates missing starter tabs (`Settings`, `Report_Template`, `Execution_Log`) using
 * batch `setValues()` calls so a new user can test PDF delivery in under 5 minutes.
 * Never overwrites tabs that already exist.
 *
 * @returns {string[]} Names of newly created tabs
 */
function initializeStarterSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var created = [];

  if (!ss.getSheetByName(SHEET_NAMES.SETTINGS)) {
    var settingsSheet = ss.insertSheet(SHEET_NAMES.SETTINGS);
    var settingsRows = [
      ['Setting_Key', 'Value', 'Description'],
      ['Agency_Name', 'Northstar Performance', 'Your agency or consultancy brand name'],
      ['Client_Name', 'Apex Outdoor Gear', 'Client name displayed in PDF filename & email'],
      ['Logo_URL', '', 'Optional public HTTPS PNG/JPG logo URL'],
      ['Brand_Hex_Color', '#1E3A8A', 'Primary brand hex color for email header'],
      ['Sender_Name', 'Northstar Reporting', 'Display name shown in client inbox'],
      ['Reply_To_Email', '', 'Reply-To email address (e.g. account@agency.com)'],
      ['Recipient_Emails', '', 'Comma-separated client recipient emails'],
      ['CC_Emails', '', 'Optional comma-separated CC emails'],
      ['Test_Recipient_Email', '', 'Your own email for test PDF previews'],
      ['Subject_Template', DEFAULT_SETTINGS.Subject_Template, 'Tokens: {{Agency_Name}}, {{Client_Name}}, {{Report_Period}}, {{Date}}'],
      ['Email_Intro', DEFAULT_SETTINGS.Email_Intro, 'Short executive intro paragraph in the email body'],
      ['Report_Period', 'Nov 30 - Dec 6, 2026 (WoW)', 'Reporting period label shown in subject & header'],
      ['Report_Sheet_Name', 'Report_Template', 'Exact tab name to export as A4 PDF'],
      ['PDF_Filename_Prefix', 'Weekly-Ad-Report', 'Prefix used for generated PDF file name'],
      ['Error_Notification_Email', '', 'Optional email to alert if a scheduled send fails'],
      ['Schedule_Day', 'MONDAY', 'MONDAY, TUESDAY, WEDNESDAY, THURSDAY, FRIDAY, SATURDAY, SUNDAY'],
      ['Schedule_Hour', '8', 'Local spreadsheet hour (0-23) for weekly auto-send']
    ];
    settingsSheet.getRange(1, 1, settingsRows.length, 3).setValues(settingsRows);
    settingsSheet.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#1E3A8A').setFontColor('#FFFFFF');
    settingsSheet.setFrozenRows(1);
    settingsSheet.setColumnWidths(1, 1, 220);
    settingsSheet.setColumnWidths(2, 1, 340);
    settingsSheet.setColumnWidths(3, 1, 380);
    created.push(SHEET_NAMES.SETTINGS);
  }

  if (!ss.getSheetByName(SHEET_NAMES.REPORT_TEMPLATE)) {
    var reportSheet = ss.insertSheet(SHEET_NAMES.REPORT_TEMPLATE);
    var templateRows = [
      ['=Settings!B2 & " — Weekly Paid Media Report"', '', '', '', '', ''],
      ['Client: ' , '=Settings!B3', 'Period:', '=Settings!B13', 'Generated:', '=TEXT(TODAY(),"yyyy-mm-dd")'],
      ['', '', '', '', '', ''],
      ['EXECUTIVE KPI SUMMARY (THIS WEEK VS. LAST WEEK)', '', '', '', '', ''],
      ['Metric', 'This Week', 'Last Week', 'WoW Change', 'Target', 'Status'],
      ['Total Ad Spend ($)', '=SUM(C14:C18)', 13950, '=IF(C6=0,IF(B6=0,0,1),(B6-C6)/C6)', 15000, 'On Budget'],
      ['Attributed Revenue ($)', '=SUM(F14:F18)', 57195, '=IF(C7=0,IF(B7=0,0,1),(B7-C7)/C7)', 60000, 'Above Target'],
      ['Blended ROAS', '=IF(B6=0,0,B7/B6)', '=IF(C6=0,0,C7/C6)', '=IF(C8=0,IF(B8=0,0,1),(B8-C8)/C8)', 4.0, 'Strong'],
      ['Conversions', '=SUM(E14:E18)', 358, '=IF(C9=0,IF(B9=0,0,1),(B9-C9)/C9)', 380, 'Above Target'],
      ['CPA ($)', '=IF(B9=0,0,B6/B9)', '=IF(C9=0,0,C6/C9)', '=IF(C10=0,IF(B10=0,0,1),(B10-C10)/C10)', 39.5, 'Efficient'],
      ['', '', '', '', '', ''],
      ['CHANNEL BREAKDOWN (DEMO DATA — REPLACE WITH YOUR OWN OR PASTE sample-report.csv)', '', '', '', '', ''],
      ['Channel', 'Campaign', 'Spend ($)', 'Clicks', 'Conversions', 'Revenue ($)'],
      ['Google Ads', 'Search - Brand Exact', 2140, 3890, 142, 24850],
      ['Google Ads', 'Search - NonBrand High Intent', 5420, 4120, 128, 20480],
      ['Google Ads', 'PMax - Winter Trail Collection', 4160, 5610, 94, 15980],
      ['Meta Ads', 'Prospecting - Lookalike 2%', 1980, 2940, 29, 4350],
      ['Meta Ads', 'Retargeting - Cart Abandoners 14d', 1120, 1480, 19, 2512],
      ['', '', '', '', '', ''],
      ['WEEKLY ANALYST TAKEAWAYS', '', '', '', '', ''],
      ['1. Revenue grew +19.2% WoW while spend rose +6.2%, lifting blended ROAS from 4.10x to 4.60x.', '', '', '', '', ''],
      ['2. Non-Brand Search CPA dropped to $42.34 after pausing 3 high-cost generic ad groups.', '', '', '', '', ''],
      ['3. Next week action: Shift +10% budget into PMax Winter Trail and refresh Meta retargeting creative.', '', '', '', '', '']
    ];
    reportSheet.getRange(1, 1, templateRows.length, 6).setValues(templateRows);
    reportSheet.getRange(1, 1, 1, 6).merge().setFontSize(16).setFontWeight('bold').setBackground('#1E3A8A').setFontColor('#FFFFFF');
    reportSheet.getRange(4, 1, 1, 6).merge().setFontWeight('bold').setBackground('#EFF6FF').setFontColor('#1E3A8A');
    reportSheet.getRange(5, 1, 1, 6).setFontWeight('bold').setBackground('#E2E8F0');
    reportSheet.getRange(12, 1, 1, 6).merge().setFontWeight('bold').setBackground('#EFF6FF').setFontColor('#1E3A8A');
    reportSheet.getRange(13, 1, 1, 6).setFontWeight('bold').setBackground('#E2E8F0');
    reportSheet.getRange(20, 1, 1, 6).merge().setFontWeight('bold').setBackground('#EFF6FF').setFontColor('#1E3A8A');
    reportSheet.getRange('B6:C7').setNumberFormat('$#,##0');
    reportSheet.getRange('E6:E7').setNumberFormat('$#,##0');
    reportSheet.getRange('B8:C8').setNumberFormat('0.00"x"');
    reportSheet.getRange('E8').setNumberFormat('0.00"x"');
    reportSheet.getRange('B10:C10').setNumberFormat('$#,##0.00');
    reportSheet.getRange('E10').setNumberFormat('$#,##0.00');
    reportSheet.getRange('D6:D10').setNumberFormat('+0.0%;-0.0%;0.0%');
    reportSheet.getRange('C14:C18').setNumberFormat('$#,##0');
    reportSheet.getRange('F14:F18').setNumberFormat('$#,##0');
    reportSheet.setColumnWidths(1, 1, 185);
    reportSheet.setColumnWidths(2, 1, 210);
    reportSheet.setColumnWidths(3, 4, 110);
    created.push(SHEET_NAMES.REPORT_TEMPLATE);
  }

  if (!ss.getSheetByName(SHEET_NAMES.EXECUTION_LOG)) {
    var logSheet = ss.insertSheet(SHEET_NAMES.EXECUTION_LOG);
    logSheet.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]);
    logSheet.getRange(1, 1, 1, LOG_HEADERS.length).setFontWeight('bold').setBackground('#0F172A').setFontColor('#FFFFFF');
    logSheet.setFrozenRows(1);
    logSheet.setColumnWidths(1, 1, 185);
    logSheet.setColumnWidths(2, 1, 160);
    logSheet.setColumnWidths(3, 1, 175);
    logSheet.setColumnWidths(4, 1, 95);
    logSheet.setColumnWidths(5, 1, 420);
    created.push(SHEET_NAMES.EXECUTION_LOG);
  }

  writeExecutionLogs_(ss, [
    buildLogRow(
      'SYSTEM',
      'INITIALIZE_STARTER_SHEETS',
      'SUCCESS',
      created.length > 0 ? 'Created tabs: ' + created.join(', ') : 'All starter tabs already existed.'
    )
  ]);

  return created;
}

/* ==========================================================================
 * Node.js CommonJS Export Hook (ignored safely inside Apps Script V8)
 * ========================================================================== */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SHEET_NAMES: SHEET_NAMES,
    LOG_HEADERS: LOG_HEADERS,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    VALID_WEEKDAYS: VALID_WEEKDAYS,
    parseSettingsRows: parseSettingsRows,
    parseEmailList: parseEmailList,
    isValidEmail: isValidEmail,
    isValidHexColor: isValidHexColor,
    validateSettings: validateSettings,
    interpolateTemplate: interpolateTemplate,
    buildPdfFilename: buildPdfFilename,
    buildPdfExportUrl: buildPdfExportUrl,
    calculateWoWChange: calculateWoWChange,
    escapeHtml: escapeHtml,
    buildBrandedEmailHtml: buildBrandedEmailHtml,
    buildBrandedEmailPlainText: buildBrandedEmailPlainText,
    buildLogRow: buildLogRow,
    sendReportPdf: sendReportPdf,
    sendTestReportToSelf: sendTestReportToSelf,
    sendWeeklyClientReport: sendWeeklyClientReport,
    installWeeklyTrigger: installWeeklyTrigger,
    removeWeeklyTrigger: removeWeeklyTrigger,
    initializeStarterSheets: initializeStarterSheets
  };
}
