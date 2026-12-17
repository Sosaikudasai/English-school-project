/**
 * Приёмник анонимной анкеты «Хронотип и успеваемость».
 * Google Apps Script → приватная Google-таблица.
 *
 * Как подключить — см. README.md в корне репозитория.
 */

var SHEET_NAME = 'Ответы';

var HEADERS = [
  'submission_id',
  'submitted_at',
  'started_at',
  'duration_sec',
  'form_version',
  'source',
  'msfsc_h',
  'msf_h',
  'msw_h',
  'sjl_h',
  'sd_w_h',
  'sd_f_h',
  'sleep_debt_h',
  'weekly_sleep_h',
  'pdss_total',
  'grades_mean',
  'grades_count',
  'grade_math',
  'grade_russian',
  'grade_social',
  'grade_biology',
  'bed_w',
  'latency_w',
  'wake_w',
  'fresh_w',
  'alarm_w',
  'bed_f',
  'latency_f',
  'wake_f',
  'fresh_f',
  'alarm_f',
  'no_alarm_days',
  'school_days',
  'naps',
  'nap_days',
  'nap_duration',
  'pdss_1',
  'pdss_2',
  'pdss_3',
  'pdss_4',
  'pdss_5',
  'pdss_6',
  'pdss_7',
  'pdss_8',
  'consent_grade',
  'consent_voluntary',
  'consent_parents',
  'raw_json'
];

function doGet() {
  return jsonResponse({ ok: true, service: 'chronotype-survey', version: '1.0' });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'empty_request' });
    }

    var payload = JSON.parse(e.postData.contents);

    if (!payload.submission_id || !payload.mctq || !Array.isArray(payload.pdss) || payload.pdss.length !== 8) {
      return jsonResponse({ ok: false, error: 'invalid_payload' });
    }

    var lock = LockService.getScriptLock();
    lock.waitLock(10000);

    try {
      var sheet = getOrCreateSheet_();

      // Защита от повторной отправки одного и того же ответа
      var lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        var idColumn = HEADERS.indexOf('submission_id') + 1;
        var ids = sheet.getRange(2, idColumn, lastRow - 1, 1).getValues();
        for (var i = 0; i < ids.length; i++) {
          if (String(ids[i][0]) === String(payload.submission_id)) {
            return jsonResponse({ ok: true, duplicate: true });
          }
        }
      }

      sheet.appendRow(buildRow_(payload));
      return jsonResponse({ ok: true });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function getOrCreateSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#eaf1ff');
    sheet.setFrozenRows(1);
  }

  return sheet;
}

function buildRow_(payload) {
  var c = payload.computed || {};
  var m = payload.mctq || {};
  var g = payload.grades || {};
  var consent = payload.consent || {};
  var pdss = payload.pdss || [];

  var record = {
    submission_id: payload.submission_id,
    submitted_at: payload.submitted_at,
    started_at: payload.started_at,
    duration_sec: payload.duration_sec,
    form_version: payload.form_version,
    source: payload.source,

    msfsc_h: c.msfsc_h,
    msf_h: c.msf_h,
    msw_h: c.msw_h,
    sjl_h: c.sjl_h,
    sd_w_h: c.sd_w_h,
    sd_f_h: c.sd_f_h,
    sleep_debt_h: c.sleep_debt_h,
    weekly_sleep_h: c.weekly_sleep_h,
    pdss_total: c.pdss_total,
    grades_mean: c.grades_mean,
    grades_count: c.grades_count,

    grade_math: g.math,
    grade_russian: g.russian,
    grade_social: g.social,
    grade_biology: g.biology,

    bed_w: m.bed_w,
    latency_w: m.latency_w,
    wake_w: m.wake_w,
    fresh_w: m.fresh_w,
    alarm_w: boolToInt_(m.alarm_w),

    bed_f: m.bed_f,
    latency_f: m.latency_f,
    wake_f: m.wake_f,
    fresh_f: m.fresh_f,
    alarm_f: boolToInt_(m.alarm_f),

    no_alarm_days: m.no_alarm_days,
    school_days: m.school_days,
    naps: boolToInt_(m.naps),
    nap_days: m.nap_days,
    nap_duration: m.nap_duration,

    pdss_1: pdss[0],
    pdss_2: pdss[1],
    pdss_3: pdss[2],
    pdss_4: pdss[3],
    pdss_5: pdss[4],
    pdss_6: pdss[5],
    pdss_7: pdss[6],
    pdss_8: pdss[7],

    consent_grade: boolToInt_(consent.grade),
    consent_voluntary: boolToInt_(consent.voluntary),
    consent_parents: boolToInt_(consent.parents),

    raw_json: JSON.stringify(payload)
  };

  return HEADERS.map(function (header) {
    var value = record[header];
    return value === undefined || value === null ? '' : value;
  });
}

function boolToInt_(value) {
  if (value === true) return 1;
  if (value === false) return 0;
  return '';
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
