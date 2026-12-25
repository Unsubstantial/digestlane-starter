/**
 * Client Report Engine — Lead Magnet Edition (BYOI)
 * File: Menu_UI.gs
 *
 * Adds a zero-code custom menu to Google Sheets so agencies and freelancers
 * can initialize tabs, preview A4 PDFs, send reports, and toggle weekly automation
 * without opening the Apps Script editor.
 */

var MENU_TITLE = 'Client Report Engine';

/**
 * Formats a concise health-check summary for the Sheets alert dialog.
 * Pure helper (unit-tested in Node.js).
 *
 * @param {Object} settings
 * @param {{ valid: boolean, errors: string[], recipients: string[], cc: string[] }} validation
 * @param {boolean} reportTabExists
 * @param {boolean} hasWeeklyTrigger
 * @returns {string}
 */
function formatHealthCheckMessage(settings, validation, reportTabExists, hasWeeklyTrigger) {
  var lines = [
    'Agency: ' + (settings.Agency_Name || '(not set)'),
    'Client: ' + (settings.Client_Name || '(not set)'),
    'Report Tab: ' + (settings.Report_Sheet_Name || '(not set)') + (reportTabExists ? ' (Found)' : ' (MISSING)'),
    'Weekly Schedule: ' + (hasWeeklyTrigger ? ('ACTIVE (' + settings.Schedule_Day + ' @ ' + settings.Schedule_Hour + ':00)') : 'OFF'),
    ''
  ];

  var allErrors = (validation && validation.errors) ? validation.errors.slice() : [];
  if (!reportTabExists) {
    allErrors.push('Report tab "' + (settings.Report_Sheet_Name || '') + '" does not exist.');
  }

  if (validation && validation.valid && reportTabExists) {
    lines.push('Status: READY');
    lines.push('Recipients: ' + validation.recipients.join(', '));
    if (validation.cc && validation.cc.length > 0) {
      lines.push('CC: ' + validation.cc.join(', '));
    }
  } else {
    lines.push('Status: NEEDS ATTENTION');
    for (var i = 0; i < allErrors.length; i++) {
      lines.push('- ' + allErrors[i]);
    }
  }

  return lines.join('\n');
}

/**
 * Runs automatically when the Google Sheet is opened.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu(MENU_TITLE)
    .addItem('1. Setup Starter Tabs (Settings / Report / Log)', 'uiInitializeStarterSheets')
    .addItem('2. Send Test A4 PDF (To Me)', 'uiSendTestPdf')
    .addItem('3. Send Branded A4 PDF to Client Now', 'uiSendClientReport')
    .addSeparator()
    .addItem('4. Enable Weekly Auto-Send', 'uiEnableWeeklyTrigger')
    .addItem('5. Disable Weekly Auto-Send', 'uiDisableWeeklyTrigger')
    .addSeparator()
    .addItem('Check Settings & Automation Status', 'uiCheckHealth')
    .addToUi();
}

/**
 * Menu handler: creates missing starter tabs without overwriting existing data.
 */
function uiInitializeStarterSheets() {
  var ui = SpreadsheetApp.getUi();
  try {
    var created = initializeStarterSheets();
    if (created.length === 0) {
      ui.alert(MENU_TITLE, 'All starter tabs (Settings, Report_Template, Execution_Log) already exist.', ui.ButtonSet.OK);
    } else {
      ui.alert(
        MENU_TITLE,
        'Created starter tabs: ' + created.join(', ') + '.\n\nNext: Fill in your emails on the Settings tab and run "2. Send Test A4 PDF (To Me)".',
        ui.ButtonSet.OK
      );
    }
  } catch (err) {
    ui.alert(MENU_TITLE + ' — Setup Error', err && err.message ? err.message : String(err), ui.ButtonSet.OK);
  }
}

/**
 * Menu handler: generates A4 PDF and sends it only to the operator's test email.
 */
function uiSendTestPdf() {
  var ui = SpreadsheetApp.getUi();
  try {
    var result = sendTestReportToSelf();
    ui.alert(
      MENU_TITLE + ' — Test Sent',
      'Test A4 PDF "' + result.filename + '" was sent to:\n' + result.recipients.join(', ') + '\n\nCheck Execution_Log for the full audit entry.',
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert(
      MENU_TITLE + ' — Test Failed',
      (err && err.message ? err.message : String(err)) + '\n\nSee Execution_Log for details.',
      ui.ButtonSet.OK
    );
  }
}

/**
 * Menu handler: asks confirmation before emailing actual client recipients.
 */
function uiSendClientReport() {
  var ui = SpreadsheetApp.getUi();
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var settings = readSettingsFromSheet_(ss);
    var validation = validateSettings(settings, { isTest: false });
    if (!validation.valid) {
      ui.alert(MENU_TITLE + ' — Fix Settings First', validation.errors.join('\n'), ui.ButtonSet.OK);
      return;
    }

    var confirmPrompt =
      'Send A4 PDF report for "' + settings.Client_Name + '" right now?\n\n' +
      'To: ' + validation.recipients.join(', ') +
      (validation.cc.length > 0 ? '\nCC: ' + validation.cc.join(', ') : '');

    var choice = ui.alert(MENU_TITLE + ' — Confirm Client Send', confirmPrompt, ui.ButtonSet.YES_NO);
    if (choice !== ui.Button.YES) {
      return;
    }

    var result = sendWeeklyClientReport();
    ui.alert(
      MENU_TITLE + ' — Report Delivered',
      'Branded A4 PDF "' + result.filename + '" was sent to:\n' + result.recipients.join(', '),
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert(
      MENU_TITLE + ' — Send Failed',
      (err && err.message ? err.message : String(err)) + '\n\nSee Execution_Log for details.',
      ui.ButtonSet.OK
    );
  }
}

/**
 * Menu handler: installs weekly time-based trigger from Settings.
 */
function uiEnableWeeklyTrigger() {
  var ui = SpreadsheetApp.getUi();
  try {
    var schedule = installWeeklyTrigger();
    ui.alert(
      MENU_TITLE + ' — Automation Active',
      'Weekly report delivery is now scheduled for every ' + schedule.day + ' around ' + schedule.hour + ':00 (spreadsheet timezone).',
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert(MENU_TITLE + ' — Trigger Error', err && err.message ? err.message : String(err), ui.ButtonSet.OK);
  }
}

/**
 * Menu handler: removes weekly automation triggers.
 */
function uiDisableWeeklyTrigger() {
  var ui = SpreadsheetApp.getUi();
  try {
    var removed = removeWeeklyTrigger();
    ui.alert(
      MENU_TITLE + ' — Automation Stopped',
      removed > 0
        ? 'Weekly auto-send has been disabled (' + removed + ' trigger removed).'
        : 'No active weekly auto-send trigger was found.',
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert(MENU_TITLE + ' — Trigger Error', err && err.message ? err.message : String(err), ui.ButtonSet.OK);
  }
}

/**
 * Menu handler: validates Settings, report tab existence, and weekly trigger status.
 */
function uiCheckHealth() {
  var ui = SpreadsheetApp.getUi();
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var settings = readSettingsFromSheet_(ss);
    var validation = validateSettings(settings, { isTest: false });
    var reportTabExists = Boolean(ss.getSheetByName(settings.Report_Sheet_Name));
    var triggers = ScriptApp.getProjectTriggers();
    var hasWeekly = false;
    for (var i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === WEEKLY_HANDLER_NAME) {
        hasWeekly = true;
        break;
      }
    }

    ui.alert(
      MENU_TITLE + ' — Health Check',
      formatHealthCheckMessage(settings, validation, reportTabExists, hasWeekly),
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert(MENU_TITLE + ' — Health Check Error', err && err.message ? err.message : String(err), ui.ButtonSet.OK);
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MENU_TITLE: MENU_TITLE,
    formatHealthCheckMessage: formatHealthCheckMessage,
    onOpen: onOpen
  };
}
