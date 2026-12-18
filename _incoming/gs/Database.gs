
// ============================================================
// BUU LIBRARY QUEST
// Database.gs
// Schema Version 1.1.0
// Google Login / Free Play / Room Code
// Safe Migration / Database Management
// ============================================================

const SCHEMA_VERSION = "1.1.0";
const CACHE_TTL_SECONDS = 300;

let DB_LOCK_DEPTH_ = 0;
let DB_SPREADSHEET_HANDLE_ = null;
let DB_LOBBY_READ_CACHE_ = null;
let DB_SHEET_MEMO_ = new Map();
let DB_MUTATED_ = false;

// Timing only. Spans never include tokens, names, or answers.
const PERF_WATCH_ = new Set([
  "submitFreeAnswer",
  "saveFreeAnswers",
  "submitAnswer",
  "getStageData",
  "startFreeGame",
  "finishFreeGame",
  "getSessionStatus"
]);

let PERF_T0_ = 0;
let PERF_ACTION_ = "";
let PERF_SPANS_ = null;

function perfRequestStart_() {
  PERF_T0_ = Date.now();
  PERF_ACTION_ = "";
  PERF_SPANS_ = null;
}

function perfArm_(action) {
  action = String(action || "");

  if (!PERF_WATCH_.has(action)) {
    PERF_ACTION_ = "";
    PERF_SPANS_ = null;
    return;
  }

  PERF_ACTION_ = action;
  PERF_SPANS_ = [];
}

function perfMark_(op, detail) {
  if (!PERF_ACTION_ || !PERF_SPANS_) {
    return;
  }

  const row = { op: String(op || "") };
  const allowed = [
    "sheet",
    "source",
    "rows",
    "cells",
    "ms",
    "fn",
    "nested",
    "acquired",
    "phase"
  ];

  if (detail && typeof detail === "object") {
    allowed.forEach(key => {
      if (detail[key] !== undefined) {
        row[key] = detail[key];
      }
    });
  }

  PERF_SPANS_.push(row);
}

function perfTimedCall_(op, detail, fn) {
  const started = Date.now();

  try {
    return fn();
  } finally {
    perfMark_(op, Object.assign({}, detail, {
      ms: Date.now() - started
    }));
  }
}

function perfRequestFinish_(ok) {
  if (!PERF_ACTION_) {
    PERF_SPANS_ = null;
    return;
  }

  console.log(JSON.stringify({
    perf: "api",
    action: PERF_ACTION_,
    ok: ok === true,
    total_ms: Date.now() - PERF_T0_,
    spans: PERF_SPANS_
  }));

  PERF_ACTION_ = "";
  PERF_SPANS_ = null;
}


// ============================================================
// 1. DATABASE SCHEMA
// ============================================================

const DB_SCHEMA = {

  Admins: [
    "admin_id",
    "email",
    "display_name",
    "role",
    "status",
    "created_at"
  ],

  GameRooms: [
    "room_id",
    "room_pin",
    "activity_name",
    "description",
    "stage_id",
    "room_status",
    "created_at",
    "activity_date",
    "pretest_status",
    "posttest_status",
    "passing_percent"
  ],

  PlayerAccounts: [
    "account_id",
    "firebase_uid",
    "player_name",
    "created_at",
    "last_login",
    "status"
  ],

  Participants: [
    "participant_id",
    "room_id",
    "player_name",
    "joined_at",
    "connection_status",
    "last_seen",
    "eligibility_status",
    "account_id"
  ],

  Stages: [
    "stage_id",
    "stage_name",
    "description",
    "theme",
    "background",
    "character_image",
    "status",
    "question_limit",
    "created_at",
    "updated_at"
  ],

  Questions: [
    "question_id",
    "stage_id",
    "question_text",
    "option_a",
    "option_b",
    "option_c",
    "option_d",
    "correct_answer",
    "explanation",
    "score",
    "image_url",
    "sort_order",
    "is_active"
  ],

  RoomSessions: [
    "session_id",
    "room_id",
    "session_type",
    "session_status",
    "start_at",
    "end_at",
    "created_at",
    "question_snapshot_id",
    "cancelled_at",
    "passing_percent"
  ],

  GameAttempts: [
    "attempt_id",
    "session_id",
    "participant_id",
    "room_id",
    "stage_id",
    "session_type",
    "score",
    "stars",
    "hearts_remaining",
    "duration",
    "attempt_status",
    "started_at",
    "completed_at"
  ],

  Answers: [
    "answer_id",
    "attempt_id",
    "question_id",
    "selected_answer",
    "is_correct",
    "score_earned",
    "answered_at"
  ],

  Reviews: [
    "review_id",
    "participant_id",
    "room_id",
    "session_id",
    "rating",
    "comment",
    "created_at"
  ],

  Leaderboards: [
    "leaderboard_id",
    "attempt_id",
    "participant_id",
    "room_id",
    "stage_id",
    "activity_type",
    "score",
    "duration",
    "created_at",
    "is_visible"
  ],

  PlayerCheckpoints: [
    "checkpoint_id",
    "participant_id",
    "attempt_id",
    "stage_id",
    "checkpoint_position",
    "updated_at"
  ],

  ActivityLogs: [
    "log_id",
    "admin_id",
    "participant_id",
    "action",
    "details",
    "created_at"
  ],

  QuestionSnapshots: [
    "snapshot_id",
    "session_id",
    "questions_json",
    "created_at"
  ],

  SessionParticipants: [
    "session_participant_id",
    "session_id",
    "participant_id",
    "eligibility_status",
    "attendance_status",
    "joined_at"
  ],

  SystemSettings: [
    "setting_key",
    "setting_value",
    "updated_at"
  ]

};


// ============================================================
// 2. SECURITY SENSITIVE TABLES
// ============================================================

// คะแนนและคำตอบต้องอ่านจากชีตทุกคำขอใหม่
// ตารางอื่นใช้แคชตาม DB_SHARED_CACHE_SECONDS_
// และทุกตารางจำผลอ่านไว้ในคำขอเดียวกัน

const DB_NO_CACHE_TABLES_ = new Set([
  "GameAttempts",
  "Answers"
]);

const DB_SHARED_CACHE_SECONDS_ = {
  Stages: 300,
  Questions: 300,
  SystemSettings: 300,
  Admins: 120,
  QuestionSnapshots: 300,
  PlayerAccounts: 30,
  GameRooms: 8,
  Participants: 8,
  RoomSessions: 8,
  SessionParticipants: 8,
  Leaderboards: 20,
  Reviews: 30,
  PlayerCheckpoints: 30
};


// ============================================================
// 3. GENERATE UNIQUE ID
// ============================================================

function generateId(prefix) {

  const safePrefix = String(prefix || "ID")
    .replace(/[^a-zA-Z0-9_]/g, "")
    .toUpperCase();

  const ts = Date.now()
    .toString(36)
    .toUpperCase();

  const uuid = Utilities.getUuid()
    .replace(/-/g, "")
    .toUpperCase();

  return safePrefix + "_" + ts + uuid;

}


// ============================================================
// 4. SCRIPT LOCK
// ============================================================

function withScriptLock(callback, timeoutMs = 15000) {

  if (typeof callback !== "function") {
    throw new Error("Invalid lock callback");
  }

  // รองรับการเรียกฟังก์ชันที่มี Lock ซ้อนกัน
  // ภายใน execution เดียวกัน

  if (DB_LOCK_DEPTH_ > 0) {

    DB_LOCK_DEPTH_++;
    perfMark_("lock_wait", {
      ms: 0,
      nested: true,
      acquired: true,
      fn: "withScriptLock"
    });

    try {
      return callback();
    } finally {
      DB_LOCK_DEPTH_--;
    }

  }

  const lock = LockService.getScriptLock();

  const waitStart = Date.now();
  const acquired = lock.tryLock(timeoutMs);
  const waited = Date.now() - waitStart;
  perfMark_("lock_wait", {
    ms: waited,
    nested: false,
    acquired: acquired === true,
    fn: "withScriptLock"
  });
  if (waited > 500) console.info("DB lock wait ms: " + waited);

  if (!acquired) {
    throw new Error(
      "ระบบกำลังประมวลผลคำขอจำนวนมาก กรุณาลองใหม่อีกครั้ง (Lock Timeout)"
    );
  }

  DB_LOCK_DEPTH_ = 1;
  DB_SHEET_MEMO_ = new Map();
  DB_MUTATED_ = false;

  try {

    return callback();

  } finally {

    try {
      if (DB_MUTATED_) {
        perfTimedCall_("spreadsheet_flush", {
          fn: "withScriptLock"
        }, () => SpreadsheetApp.flush());
      }
    } finally {
      DB_MUTATED_ = false;
      DB_LOCK_DEPTH_ = 0;
      lock.releaseLock();
    }

  }

}


// ============================================================
// 5. GET SPREADSHEET
// ============================================================

function getSpreadsheet() {
  if (DB_SPREADSHEET_HANDLE_) return DB_SPREADSHEET_HANDLE_;

  const ssId = PropertiesService
    .getScriptProperties()
    .getProperty("SPREADSHEET_ID");

  if (!ssId) {
    throw new Error(
      "กรุณาตั้งค่า SPREADSHEET_ID ใน Script Properties"
    );
  }

  return (DB_SPREADSHEET_HANDLE_ = SpreadsheetApp.openById(ssId));

}


// ============================================================
// 6. GET DATABASE SHEET
// ============================================================

function getDatabaseSheet_(sheetName) {

  if (
    !Object.prototype.hasOwnProperty.call(
      DB_SCHEMA,
      sheetName
    )
  ) {
    throw new Error(
      "ไม่พบ Schema สำหรับตาราง: " + sheetName
    );
  }

  const sheet = getSpreadsheet()
    .getSheetByName(sheetName);

  if (!sheet) {
    throw new Error(
      "ไม่พบตารางข้อมูล: " + sheetName
    );
  }

  return sheet;

}


// ============================================================
// 7. READ ACTUAL SHEET HEADERS
// ============================================================

function findRowNumberByCell_(sheet, columnNumber, value, height) {
  if (height <= 0) {
    return 0;
  }

  const found = perfTimedCall_("sheet_read", {
    sheet: sheet.getName(),
    source: "textfinder",
    rows: height,
    cells: 1,
    fn: "findRowNumberByCell_"
  }, () => sheet
    .getRange(2, columnNumber, height, 1)
    .createTextFinder(String(value))
    .matchEntireCell(true)
    .findNext());

  return found ? found.getRow() : 0;
}

function readRowObjectAt_(sheet, headers, rowNumber) {
  const values = perfTimedCall_("sheet_read", {
    sheet: sheet.getName(),
    source: "sheet",
    rows: 1,
    cells: headers.length,
    fn: "readRowObjectAt_"
  }, () => sheet.getRange(rowNumber, 1, 1, headers.length).getValues())[0];

  const obj = {};

  headers.forEach((header, index) => {
    if (
      header &&
      header !== "__proto__" &&
      header !== "constructor" &&
      header !== "prototype"
    ) {
      obj[header] = databaseReadValue_(values[index]);
    }
  });

  return obj;
}

function findObjectById_(sheetName, idCol, idVal) {
  if (DB_SHEET_MEMO_.has(sheetName)) {
    const rows = DB_SHEET_MEMO_.get(sheetName);
    perfMark_("sheet_read", {
      sheet: sheetName,
      source: "memo",
      rows: rows.length,
      cells: 0,
      ms: 0,
      fn: "findObjectById_"
    });
    return rows.find(row => String(row[idCol]) === String(idVal)) || null;
  }

  const sheet = getDatabaseSheet_(sheetName);
  const headers = getSheetHeaders_(sheet);
  const idIndex = headers.indexOf(idCol);

  if (idIndex === -1) {
    throw new Error(
      "ไม่พบคอลัมน์ " + idCol + " ในตาราง " + sheetName
    );
  }

  const lastRow = sheet.getLastRow();

  if (lastRow <= 1) {
    return null;
  }

  const rowNumber = findRowNumberByCell_(
    sheet,
    idIndex + 1,
    idVal,
    lastRow - 1
  );

  if (!rowNumber) {
    return null;
  }

  return readRowObjectAt_(sheet, headers, rowNumber);
}

function sheetRowObject_(headers, values) {
  const obj = {};

  headers.forEach((header, index) => {
    if (
      header &&
      header !== "__proto__" &&
      header !== "constructor" &&
      header !== "prototype"
    ) {
      obj[header] = databaseReadValue_(values[index]);
    }
  });

  return obj;
}

function sheetRowsByCell_(sheetName, columnName, value) {
  const needle = String(value);

  if (DB_SHEET_MEMO_.has(sheetName)) {
    const rows = DB_SHEET_MEMO_.get(sheetName);
    perfMark_("sheet_read", {
      sheet: sheetName,
      source: "memo",
      rows: rows.length,
      cells: 0,
      ms: 0,
      fn: "sheetRowsByCell_"
    });
    return rows.filter(row => String(row[columnName]) === needle);
  }

  if (!needle) {
    return getSheetDataAsObjects(sheetName).filter(
      row => String(row[columnName]) === needle
    );
  }

  const sheet = getDatabaseSheet_(sheetName);
  const headers = getSheetHeaders_(sheet);
  validateSheetHeaders_(sheetName, headers);
  const columnIndex = headers.indexOf(columnName);

  if (columnIndex === -1) {
    throw new Error(
      "ไม่พบคอลัมน์ " + columnName + " ในตาราง " + sheetName
    );
  }

  const lastRow = sheet.getLastRow();

  if (lastRow <= 1) {
    perfMark_("sheet_read", {
      sheet: sheetName,
      source: "textfinder",
      rows: 0,
      cells: 0,
      ms: 0,
      fn: "sheetRowsByCell_"
    });
    return [];
  }

  const height = lastRow - 1;
  const found = perfTimedCall_("sheet_read", {
    sheet: sheetName,
    source: "textfinder",
    rows: height,
    cells: height,
    fn: "sheetRowsByCell_"
  }, () => sheet
    .getRange(2, columnIndex + 1, height, 1)
    .createTextFinder(needle)
    .matchEntireCell(true)
    .matchCase(true)
    .findAll());

  if (!found.length) {
    return [];
  }

  const rowNumbers = found
    .map(range => range.getRow())
    .sort((a, b) => a - b);
  const span = rowNumbers[rowNumbers.length - 1] - rowNumbers[0] + 1;

  if (span > 800 && rowNumbers.length * 8 < span) {
    return rowNumbers.map(rowNumber =>
      readRowObjectAt_(sheet, headers, rowNumber)
    );
  }

  const values = perfTimedCall_("sheet_read", {
    sheet: sheetName,
    source: "sheet",
    rows: span,
    cells: span * headers.length,
    fn: "sheetRowsByCell_"
  }, () => sheet.getRange(
    rowNumbers[0],
    1,
    span,
    headers.length
  ).getValues());

  const wanted = new Set(rowNumbers);

  return values.reduce((rows, row, index) => {
    if (wanted.has(rowNumbers[0] + index)) {
      rows.push(sheetRowObject_(headers, row));
    }
    return rows;
  }, []);
}

// ใช้แคชทั้งตารางเมื่อมีอยู่แล้ว
// ถ้าไม่มี ให้อ่านเฉพาะแถวที่ตรงช่อง ไม่เปิดทั้งชีต

function warmSheetCache_(sheetName) {
  if (
    DB_SHEET_MEMO_.has(sheetName) ||
    DB_NO_CACHE_TABLES_.has(sheetName)
  ) {
    return;
  }

  const cacheStarted = Date.now();
  const cached = getCachedData("SHEET_DATA_" + sheetName);

  if (!Array.isArray(cached)) {
    return;
  }

  DB_SHEET_MEMO_.set(sheetName, cached);
  perfMark_("sheet_read", {
    sheet: sheetName,
    source: "script_cache",
    rows: cached.length,
    cells: 0,
    ms: Date.now() - cacheStarted,
    fn: "warmSheetCache_"
  });
}

function sheetRowById_(sheetName, idCol, idVal) {
  warmSheetCache_(sheetName);
  return findObjectById_(sheetName, idCol, idVal);
}

function sheetRowsMatching_(sheetName, columnName, value) {
  warmSheetCache_(sheetName);
  return sheetRowsByCell_(sheetName, columnName, value);
}

function getColumnsAsObjects_(sheetName, columnNames) {
  if (DB_SHEET_MEMO_.has(sheetName)) {
    const rows = DB_SHEET_MEMO_.get(sheetName);
    perfMark_("sheet_read", {
      sheet: sheetName,
      source: "memo",
      rows: rows.length,
      cells: 0,
      ms: 0,
      fn: "getColumnsAsObjects_"
    });
    return rows.slice();
  }

  const sheet = getDatabaseSheet_(sheetName);
  const headers = getSheetHeaders_(sheet);
  const indexes = columnNames.map(name => {
    const index = headers.indexOf(name);

    if (index === -1) {
      throw new Error(
        "ไม่พบคอลัมน์ " + name + " ในตาราง " + sheetName
      );
    }

    return index;
  });

  const lastRow = sheet.getLastRow();

  if (lastRow <= 1) {
    perfMark_("sheet_read", {
      sheet: sheetName,
      source: "sheet",
      rows: 0,
      cells: 0,
      ms: 0,
      fn: "getColumnsAsObjects_"
    });
    return [];
  }

  const start = Math.min.apply(null, indexes);
  const end = Math.max.apply(null, indexes);
  const width = end - start + 1;
  const height = lastRow - 1;
  const values = perfTimedCall_("sheet_read", {
    sheet: sheetName,
    source: "sheet",
    rows: height,
    cells: height * width,
    fn: "getColumnsAsObjects_"
  }, () => sheet.getRange(2, start + 1, height, width).getValues());

  const rows = [];

  for (let r = 0; r < values.length; r++) {
    const obj = {};
    let blank = true;

    for (let c = 0; c < columnNames.length; c++) {
      const value = databaseReadValue_(
        values[r][indexes[c] - start]
      );

      if (value !== "" && value !== null && value !== undefined) {
        blank = false;
      }

      obj[columnNames[c]] = value;
    }

    if (!blank) {
      rows.push(obj);
    }
  }

  return rows;
}

function readSheetTailObjects_(sheetName, limit) {

  const count = Math.max(
    1,
    Math.floor(Number(limit) || 1)
  );

  const sheet = getDatabaseSheet_(sheetName);
  const headers = getSheetHeaders_(sheet);
  validateSheetHeaders_(sheetName, headers);

  const lastRow = sheet.getLastRow();

  if (lastRow <= 1 || !headers.length) {
    return [];
  }

  const startRow = Math.max(2, lastRow - count + 1);
  const height = lastRow - startRow + 1;
  const values = sheet
    .getRange(startRow, 1, height, headers.length)
    .getValues();

  return values.map(row =>
    sheetRowObject_(headers, row)
  );

}

function getSheetHeaders_(sheet) {

  const lastCol = sheet.getLastColumn();

  if (lastCol === 0) {
    return [];
  }

  return perfTimedCall_("sheet_read", {
    sheet: sheet.getName(),
    source: "sheet",
    rows: 1,
    cells: lastCol,
    fn: "getSheetHeaders_"
  }, () => sheet.getRange(1, 1, 1, lastCol).getValues())[0]
    .map(value => String(value).trim());

}


// ============================================================
// 8. VALIDATE SHEET HEADERS
// ============================================================

function validateSheetHeaders_(sheetName, headers) {

  const expected = DB_SCHEMA[sheetName];

  if (!expected) {
    throw new Error(
      "Unknown schema: " + sheetName
    );
  }

  const nonEmptyHeaders = headers.filter(Boolean);

  if (
    new Set(nonEmptyHeaders).size !==
    nonEmptyHeaders.length
  ) {
    throw new Error(
      "พบชื่อคอลัมน์ซ้ำในตาราง " + sheetName
    );
  }

  const missing = expected.filter(
    header => !headers.includes(header)
  );

  if (missing.length > 0) {
    throw new Error(
      "ตาราง " + sheetName +
      " ขาดคอลัมน์: " + missing.join(", ")
    );
  }

  return true;

}


// ============================================================
// 9. ENSURE SHEET CAPACITY
// ============================================================

function ensureSheetCapacity_(sheet, rows, columns) {

  const maxRows = sheet.getMaxRows();
  const maxColumns = sheet.getMaxColumns();

  if (rows > maxRows) {

    sheet.insertRowsAfter(
      maxRows,
      rows - maxRows
    );

  }

  if (columns > maxColumns) {

    sheet.insertColumnsAfter(
      maxColumns,
      columns - maxColumns
    );

  }

}


// ============================================================
// 10. SAFE CELL VALUE
// ============================================================

function databaseCellValue_(value) {

  if (value === undefined || value === null) {
    return "";
  }

  // ป้องกันข้อความจากผู้ใช้ถูกประมวลผลเป็นสูตร

  if (typeof value === "string") {

    // เวลาแบบ ISO ต้องเป็นข้อความ
    // ถ้าปล่อยให้ชีตแปลงเป็นวันที่ เวลาที่อ่านกลับจะเลื่อนไปหลายชั่วโมง

    if (
      /^\s*[=+@-]/.test(value) ||
      /^\d{4}-\d{2}-\d{2}T/.test(value.trim())
    ) {
      return "'" + value;
    }
  }

  if (
    typeof value === "object" &&
    !(value instanceof Date)
  ) {
    return JSON.stringify(value);
  }

  return value;

}


// ============================================================
// 11. NORMALIZE READ VALUE
// ============================================================

function databaseReadValue_(value) {

  if (value instanceof Date) {
    return value.toISOString();
  }

  return value;

}


// ============================================================
// 12. SAFE SCHEMA MIGRATION
// ============================================================

// เพิ่มเฉพาะตารางหรือคอลัมน์ที่ขาด
// ไม่ลบตาราง
// ไม่ลบข้อมูล
// ไม่สลับลำดับคอลัมน์เดิม

function migrateDatabaseSchema() {

  return withScriptLock(() => {

    const ss = getSpreadsheet();

    const result = {
      schema_version: SCHEMA_VERSION,
      created_sheets: [],
      added_columns: []
    };

    Object.keys(DB_SCHEMA).forEach(sheetName => {

      const expectedHeaders = DB_SCHEMA[sheetName];

      let sheet = ss.getSheetByName(sheetName);

      // สร้างเฉพาะตารางที่ยังไม่มี

      if (!sheet) {

        sheet = ss.insertSheet(sheetName);

        result.created_sheets.push(sheetName);

        sheet.setFrozenRows(1);

      }

      const currentHeaders = getSheetHeaders_(sheet);

      const nonEmptyHeaders =
        currentHeaders.filter(Boolean);

      if (
        new Set(nonEmptyHeaders).size !==
        nonEmptyHeaders.length
      ) {
        throw new Error(
          "พบชื่อคอลัมน์ซ้ำในตาราง " + sheetName
        );
      }

      const missingHeaders = expectedHeaders.filter(
        header => !currentHeaders.includes(header)
      );

      if (missingHeaders.length > 0) {

        const startCol = currentHeaders.length + 1;

        ensureSheetCapacity_(
          sheet,
          1,
          startCol + missingHeaders.length - 1
        );

        sheet.getRange(
          1,
          startCol,
          1,
          missingHeaders.length
        )
          .setValues([missingHeaders])
          .setFontWeight("bold")
          .setBackground("#E8EAF6");

        missingHeaders.forEach(header => {

          result.added_columns.push(
            sheetName + "." + header
          );

        });

        sheet.setFrozenRows(1);

      }

    });

    if (
      result.created_sheets.length > 0 ||
      result.added_columns.length > 0
    ) {
      invalidateAllCaches();
    }

    console.log("==========================");
    console.log("DATABASE SCHEMA MIGRATION");
    console.log("==========================");

    console.log(
      "Created sheets: " +
      result.created_sheets.length
    );

    console.log(
      "Added columns: " +
      result.added_columns.length
    );

    result.added_columns.forEach(name => {
      console.log("ADDED: " + name);
    });

    console.log("MIGRATION COMPLETED");

    return result;

  });

}


// ============================================================
// 13. INITIALIZE DATABASE
// ============================================================

// สำหรับติดตั้งระบบหรือเตรียมฐานข้อมูล
// ไม่ควรใช้แทนการทดสอบฐานข้อมูล

function initializeDatabase() {

  return withScriptLock(() => {

    const ss = getSpreadsheet();

    const nowIso = new Date().toISOString();

    migrateDatabaseSchema();

    // --------------------------------------------------------
    // 13.1 Default system settings
    // --------------------------------------------------------

    const settings = getSheetDataAsObjects(
      "SystemSettings"
    );

    const existingKeys = new Set(
      settings.map(s => String(s.setting_key))
    );

    const defaultSettings = [

      {
        setting_key: "SCHEMA_VERSION",
        setting_value: SCHEMA_VERSION,
        updated_at: nowIso
      },

      {
        setting_key: "PASSING_SCORE_PERCENT",
        setting_value: "60",
        updated_at: nowIso
      },

      {
        setting_key: "HEARTBEAT_INTERVAL_MS",
        setting_value: "10000",
        updated_at: nowIso
      },

      {
        setting_key: "DEFAULT_HEARTS",
        setting_value: "5",
        updated_at: nowIso
      },

      {
        setting_key: "POINTS_PER_QUESTION",
        setting_value: "100",
        updated_at: nowIso
      }

    ];

    defaultSettings.forEach(item => {

      if (!existingKeys.has(item.setting_key)) {

        appendRowObject(
          "SystemSettings",
          item
        );

      } else if (
        item.setting_key === "SCHEMA_VERSION"
      ) {

        updateRowById(
          "SystemSettings",
          "setting_key",
          "SCHEMA_VERSION",
          {
            setting_value: SCHEMA_VERSION,
            updated_at: nowIso
          }
        );

      }

    });


    // --------------------------------------------------------
    // 13.2 Verify existing admin configuration
    // --------------------------------------------------------

    // ไม่เปลี่ยนรหัสผ่านแอดมินเดิม
    // ไม่สร้างรหัสผ่านตายตัวอัตโนมัติ

    const props = PropertiesService
      .getScriptProperties();

    if (
      !props.getProperty("ADMIN_SALT") ||
      !props.getProperty("ADMIN_PASSCODE_HASH")
    ) {

      console.warn(
        "ยังไม่ได้ตั้งค่ารหัสผ่านผู้ดูแลระบบ"
      );

    }

    const admins = getSheetDataAsObjects("Admins");

    if (admins.length === 0) {

      console.warn(
        "ยังไม่มีบัญชีผู้ดูแลระบบในตาราง Admins"
      );

    }


    // --------------------------------------------------------
    // 13.3 Default demo room
    // --------------------------------------------------------

    const rooms = getSheetDataAsObjects("GameRooms");

    if (rooms.length === 0) {

      appendRowObject("GameRooms", {

        room_id: "ROOM_DEMO01",
        room_pin: "1234",

        activity_name:
          "ปฐมนิเทศการใช้ห้องสมุด BUU Library (Demo)",

        description:
          "ห้องทดสอบระบบการเรียนรู้ทักษะสารสนเทศและสืบค้นทรัพยากรห้องสมุด",

        stage_id: "STG_01",
        room_status: "OPEN",
        created_at: nowIso,
        activity_date: nowIso.split("T")[0],
        pretest_status: "PENDING",
        posttest_status: "PENDING"

      });

    }


    // --------------------------------------------------------
    // 13.4 Default stages and questions
    // --------------------------------------------------------

    const stages = getSheetDataAsObjects("Stages");
    const questions = getSheetDataAsObjects("Questions");

    if (
      stages.length === 0 &&
      questions.length === 0 &&
      typeof seedDefaultStagesAndQuestions === "function"
    ) {

      seedDefaultStagesAndQuestions();

    }

    invalidateAllCaches();

    return {

      schema_version: SCHEMA_VERSION,
      spreadsheet_id: ss.getId(),
      spreadsheet_url: ss.getUrl()

    };

  });

}


// ============================================================
// 14. READ SHEET AS OBJECTS
// ============================================================

function getSheetDataAsObjects(
  sheetName,
  useCache = false
) {

  const cacheKey = "SHEET_DATA_" + sheetName;

  if (DB_SHEET_MEMO_.has(sheetName)) {
    const memoStarted = Date.now();
    const copy = DB_SHEET_MEMO_.get(sheetName).slice();
    perfMark_("sheet_read", {
      sheet: sheetName,
      source: "memo",
      rows: copy.length,
      cells: 0,
      ms: Date.now() - memoStarted,
      fn: "getSheetDataAsObjects"
    });
    return copy;
  }

  const sharedTtl = DB_NO_CACHE_TABLES_.has(sheetName)
    ? 0
    : (DB_SHARED_CACHE_SECONDS_[sheetName] || (useCache ? CACHE_TTL_SECONDS : 0));

  if (sharedTtl > 0) {
    const cacheStarted = Date.now();
    const cached = getCachedData(cacheKey);
    if (Array.isArray(cached)) {
      DB_SHEET_MEMO_.set(sheetName, cached);
      perfMark_("sheet_read", {
        sheet: sheetName,
        source: "script_cache",
        rows: cached.length,
        cells: 0,
        ms: Date.now() - cacheStarted,
        fn: "getSheetDataAsObjects"
      });
      return cached.slice();
    }
  }

  const sheet = getDatabaseSheet_(sheetName);

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastCol === 0) {
    perfMark_("sheet_read", {
      sheet: sheetName,
      source: "sheet",
      rows: 0,
      cells: 0,
      ms: 0,
      fn: "getSheetDataAsObjects"
    });
    return [];
  }

  const fetchRows = Math.max(lastRow, 1);
  const values = perfTimedCall_("sheet_read", {
    sheet: sheetName,
    source: "sheet",
    rows: fetchRows,
    cells: fetchRows * lastCol,
    fn: "getSheetDataAsObjects"
  }, () => sheet.getRange(
    1,
    1,
    fetchRows,
    lastCol
  ).getValues());

  const headers = values[0].map(
    value => String(value).trim()
  );

  validateSheetHeaders_(sheetName, headers);

  const rows = [];

  for (let i = 1; i < values.length; i++) {

    const row = values[i];

    if (
      row.every(
        cell => cell === "" ||
                cell === null ||
                cell === undefined
      )
    ) {
      continue;
    }

    const obj = {};

    headers.forEach((header, index) => {

      if (
        header &&
        header !== "__proto__" &&
        header !== "constructor" &&
        header !== "prototype"
      ) {

        obj[header] = databaseReadValue_(
          row[index]
        );

      }

    });

    rows.push(obj);

  }

  DB_SHEET_MEMO_.set(sheetName, rows);

  if (sharedTtl > 0) {
    setCachedData(cacheKey, rows, sharedTtl);
  }

  if (DB_LOBBY_READ_CACHE_ && DB_LOCK_DEPTH_ === 0) {
    DB_LOBBY_READ_CACHE_.set(sheetName, JSON.stringify(rows));
  }

  return rows.slice();

}


// ============================================================
// 15. APPEND SINGLE ROW
// ============================================================

function appendRowObject(sheetName, obj) {

  return withScriptLock(() => {

    const sheet = getDatabaseSheet_(sheetName);

    const headers = getSheetHeaders_(sheet);

    validateSheetHeaders_(sheetName, headers);

    const rowValues = headers.map(header => {

      if (!header) {
        return "";
      }

      return databaseCellValue_(
        Object.prototype.hasOwnProperty.call(obj, header)
          ? obj[header]
          : ""
      );

    });

    const targetRow = sheet.getLastRow() + 1;

    ensureSheetCapacity_(
      sheet,
      targetRow,
      headers.length
    );

    perfTimedCall_("sheet_write", {
      sheet: sheetName,
      source: "sheet",
      rows: 1,
      cells: headers.length,
      fn: "appendRowObject"
    }, () => sheet.getRange(
      targetRow,
      1,
      1,
      headers.length
    ).setValues([rowValues]));

    invalidateCache(
      "SHEET_DATA_" + sheetName
    );

    return obj;

  });

}


// ============================================================
// 16. APPEND MULTIPLE ROWS
// ============================================================

function appendRowObjectsBatch(
  sheetName,
  objectsArray
) {

  if (
    !Array.isArray(objectsArray) ||
    objectsArray.length === 0
  ) {
    return [];
  }

  return withScriptLock(() => {

    const sheet = getDatabaseSheet_(sheetName);

    const headers = getSheetHeaders_(sheet);

    validateSheetHeaders_(sheetName, headers);

    const matrix = objectsArray.map(obj =>

      headers.map(header =>

        databaseCellValue_(
          header &&
          Object.prototype.hasOwnProperty.call(obj, header)
            ? obj[header]
            : ""
        )

      )

    );

    const startRow = sheet.getLastRow() + 1;

    ensureSheetCapacity_(
      sheet,
      startRow + matrix.length - 1,
      headers.length
    );

    perfTimedCall_("sheet_write", {
      sheet: sheetName,
      source: "sheet",
      rows: matrix.length,
      cells: matrix.length * headers.length,
      fn: "appendRowObjectsBatch"
    }, () => sheet.getRange(
      startRow,
      1,
      matrix.length,
      headers.length
    ).setValues(matrix));

    invalidateCache(
      "SHEET_DATA_" + sheetName
    );

    return objectsArray;

  });

}


// ============================================================
// 17. UPDATE ROW BY ID
// ============================================================

function updateRowById(
  sheetName,
  idCol,
  idVal,
  updatesObj
) {

  return withScriptLock(() => {

    const sheet = getDatabaseSheet_(sheetName);

    const headers = getSheetHeaders_(sheet);

    validateSheetHeaders_(sheetName, headers);

    const idIndex = headers.indexOf(idCol);

    if (idIndex === -1) {

      throw new Error(
        "ไม่พบคอลัมน์ " + idCol +
        " ในตาราง " + sheetName
      );

    }

    const lastRow = sheet.getLastRow();

    if (lastRow <= 1) {
      return null;
    }

    const rowNumber = findRowNumberByCell_(
      sheet,
      idIndex + 1,
      idVal,
      lastRow - 1
    );

    if (!rowNumber) {
      return null;
    }

    // ตรวจสอบชื่อคอลัมน์ก่อนเขียน

    const keys = Object.keys(updatesObj);

    keys.forEach(key => {

      if (!headers.includes(key)) {

        throw new Error(
          "ไม่พบคอลัมน์ " + key +
          " ในตาราง " + sheetName
        );

      }

    });

    const currentValues = perfTimedCall_("sheet_read", {
      sheet: sheetName,
      source: "sheet",
      rows: 1,
      cells: headers.length,
      fn: "updateRowById"
    }, () => sheet.getRange(
      rowNumber,
      1,
      1,
      headers.length
    ).getValues())[0];

    const columns = keys.map(key => headers.indexOf(key));
    const start = Math.min.apply(null, columns);
    const end = Math.max.apply(null, columns);
    const span = currentValues.slice(start, end + 1);

    keys.forEach(key => {
      span[headers.indexOf(key) - start] = databaseCellValue_(
        updatesObj[key]
      );
    });

    // เขียนช่วงคอลัมน์ที่แก้ครั้งเดียว
    // คอลัมน์คั่นกลางใช้ค่าที่เพิ่งอ่าน จึงไม่เปลี่ยนสูตรนอกช่วงนี้

    perfTimedCall_("sheet_write", {
      sheet: sheetName,
      source: "sheet",
      rows: 1,
      cells: span.length,
      fn: "updateRowById"
    }, () => sheet.getRange(
      rowNumber,
      start + 1,
      1,
      span.length
    ).setValues([span]));

    const updatedValues = currentValues.slice();

    keys.forEach(key => {
      updatedValues[headers.indexOf(key)] = updatesObj[key];
    });

    const updatedRecord = {};

    headers.forEach((header, i) => {

      if (header) {

        updatedRecord[header] =
          databaseReadValue_(updatedValues[i]);

      }

    });

    invalidateCache(
      "SHEET_DATA_" + sheetName
    );

    return updatedRecord;

  });

}


// ============================================================
// 18. DELETE ROW BY ID
// ============================================================

function deleteRowById(
  sheetName,
  idCol,
  idVal
) {

  return withScriptLock(() => {

    const sheet = getSpreadsheet()
      .getSheetByName(sheetName);

    if (!sheet) {
      return false;
    }

    const lastRow = sheet.getLastRow();

    if (lastRow <= 1) {
      return false;
    }

    const headers = getSheetHeaders_(sheet);

    const idIndex = headers.indexOf(idCol);

    if (idIndex === -1) {
      return false;
    }

    const ids = perfTimedCall_("sheet_read", {
      sheet: sheetName,
      source: "sheet",
      rows: lastRow - 1,
      cells: lastRow - 1,
      fn: "deleteRowById"
    }, () => sheet.getRange(
      2,
      idIndex + 1,
      lastRow - 1,
      1
    ).getValues());

    const index = ids.findIndex(row =>
      String(row[0]) === String(idVal)
    );

    if (index === -1) {
      return false;
    }

    perfTimedCall_("sheet_write", {
      sheet: sheetName,
      source: "sheet",
      rows: 1,
      cells: 0,
      fn: "deleteRowById"
    }, () => sheet.deleteRow(index + 2));

    invalidateCache(
      "SHEET_DATA_" + sheetName
    );

    return true;

  });

}


// ============================================================
// 19. REPLACE SHEET DATA
// ============================================================

// ใช้สำหรับระบบ Backup / Restore / Reorder
// เป็นฟังก์ชันเขียนทับข้อมูล ไม่ใช่ฟังก์ชันทดสอบ

function replaceSheetData(
  sheetName,
  objectsArray
) {

  if (!Array.isArray(objectsArray)) {
    throw new Error("Invalid replacement data");
  }

  return withScriptLock(() => {

    const sheet = getDatabaseSheet_(sheetName);

    const headers = getSheetHeaders_(sheet);

    validateSheetHeaders_(sheetName, headers);

    const oldLastRow = sheet.getLastRow();

    // เตรียมข้อมูลก่อนแก้ไขตาราง

    const matrix = objectsArray.map(obj =>

      headers.map(header =>

        databaseCellValue_(
          header &&
          Object.prototype.hasOwnProperty.call(obj, header)
            ? obj[header]
            : ""
        )

      )

    );

    if (matrix.length > 0) {

      ensureSheetCapacity_(
        sheet,
        matrix.length + 1,
        headers.length
      );

      perfTimedCall_("sheet_write", {
        sheet: sheetName,
        source: "sheet",
        rows: matrix.length,
        cells: matrix.length * headers.length,
        fn: "replaceSheetData"
      }, () => sheet.getRange(
        2,
        1,
        matrix.length,
        headers.length
      ).setValues(matrix));

    }

    // ล้างเฉพาะแถวเดิมส่วนที่เกิน

    const firstExtraRow = matrix.length + 2;

    if (oldLastRow >= firstExtraRow) {

      perfTimedCall_("sheet_write", {
        sheet: sheetName,
        source: "sheet",
        rows: oldLastRow - firstExtraRow + 1,
        cells: (oldLastRow - firstExtraRow + 1) * headers.length,
        fn: "replaceSheetData"
      }, () => sheet.getRange(
        firstExtraRow,
        1,
        oldLastRow - firstExtraRow + 1,
        headers.length
      ).clearContent());

    }

    invalidateCache(
      "SHEET_DATA_" + sheetName
    );

  });

}


// ============================================================
// 20. GET CACHE
// ============================================================

function getCachedData(key) {

  try {

    const raw = CacheService
      .getScriptCache()
      .get(key);

    if (!raw) {
      return null;
    }

    return JSON.parse(raw);

  } catch (err) {

    return null;

  }

}


// ============================================================
// 21. SET CACHE
// ============================================================

function setCachedData(
  key,
  value,
  ttlSeconds = CACHE_TTL_SECONDS
) {

  try {

    const serialized = JSON.stringify(value);

    const bytes = Utilities
      .newBlob(serialized)
      .getBytes()
      .length;

    if (bytes < 95000) {

      CacheService
        .getScriptCache()
        .put(
          key,
          serialized,
          Math.max(
            1,
            Math.min(
              Number(ttlSeconds) || CACHE_TTL_SECONDS,
              21600
            )
          )
        );

    }

  } catch (err) {

    // Cache เป็นตัวช่วยเพิ่มประสิทธิภาพ
    // หาก Cache ล้มเหลวให้ระบบทำงานต่อได้

  }

}


// ============================================================
// 22. INVALIDATE CACHE
// ============================================================

function invalidateCache(key) {

  const name = String(key || "");

  if (name.indexOf("SHEET_DATA_") === 0) {
    DB_MUTATED_ = true;
    DB_SHEET_MEMO_.delete(name.slice("SHEET_DATA_".length));
  }

  try {

    CacheService
      .getScriptCache()
      .remove(key);

  } catch (err) {

    // Ignore cache error

  }

}


// ============================================================
// 23. INVALIDATE ALL CACHES
// ============================================================

function invalidateAllCaches() {

  try {

    const keys = Object.keys(DB_SCHEMA).map(
      name => "SHEET_DATA_" + name
    );

    CacheService
      .getScriptCache()
      .removeAll(keys);

  } catch (err) {

    // Ignore cache error

  }

}


// ============================================================
// 24. MIGRATE GOOGLE PLAYER ACCOUNTS
// ============================================================

// ผูกเฉพาะ Free Play เดิมที่ participant_id
// ตรงกับ account_id และตรวจสอบ Firebase UID ได้
//
// ไม่ผูกบัญชีจากชื่อเล่น
// ไม่ผูกบัญชีจาก IP
// ไม่ผูกบัญชีจาก Device ID
// ไม่แก้ไขประวัติคะแนนเดิม

function migrateGooglePlayerAccounts() {

  return withScriptLock(() => {

    const accounts = getSheetDataAsObjects(
      "PlayerAccounts"
    );

    const participants = getSheetDataAsObjects(
      "Participants"
    );

    const validAccounts = new Map();

    accounts.forEach(account => {

      const uid = String(
        account.firebase_uid || ""
      );

      const accountId = String(
        account.account_id || ""
      );

      if (
        uid &&
        typeof playerAccountId_ === "function" &&
        playerAccountId_(uid) === accountId
      ) {

        validAccounts.set(
          accountId,
          account
        );

      }

    });

    let updated = 0;
    let alreadyLinked = 0;
    let skipped = 0;
    let conflicts = 0;

    participants.forEach(participant => {

      const participantId = String(
        participant.participant_id || ""
      );

      const existingAccountId = String(
        participant.account_id || ""
      );

      const roomId = String(
        participant.room_id || ""
      );

      if (existingAccountId) {

        if (
          !validAccounts.has(existingAccountId) ||
          (
            roomId === "FREE_PLAY" &&
            existingAccountId !== participantId
          )
        ) {

          conflicts++;

        } else {

          alreadyLinked++;

        }

        return;

      }

      if (
        roomId === "FREE_PLAY" &&
        validAccounts.has(participantId)
      ) {

        const result = updateRowById(

          "Participants",

          "participant_id",

          participantId,

          {
            account_id: participantId
          }

        );

        if (result) {
          updated++;
        }

      } else {

        skipped++;

      }

    });

    const result = {

      total_accounts: accounts.length,
      total_participants: participants.length,
      updated: updated,
      already_linked: alreadyLinked,
      skipped: skipped,
      conflicts: conflicts

    };

    console.log("==========================");
    console.log("GOOGLE ACCOUNT MIGRATION");
    console.log("==========================");

    console.log(
      "TOTAL ACCOUNTS: " + accounts.length
    );

    console.log(
      "TOTAL PARTICIPANTS: " + participants.length
    );

    console.log("UPDATED: " + updated);
    console.log("ALREADY LINKED: " + alreadyLinked);
    console.log("SKIPPED: " + skipped);
    console.log("CONFLICTS: " + conflicts);

    return result;

  });

}


// ============================================================
// 25. TEST DATABASE CONNECTION
// ============================================================

// Read-only test
// ไม่เพิ่ม ไม่แก้ไข ไม่ลบข้อมูล

function testDatabaseConnection() {

  const ss = getSpreadsheet();

  const requiredSheets = Object.keys(DB_SCHEMA);

  let passed = 0;
  let missing = 0;

  console.log("==========================");
  console.log("DATABASE CONNECTION TEST");
  console.log("==========================");

  console.log("Database: " + ss.getName());

  requiredSheets.forEach(name => {

    const sheet = ss.getSheetByName(name);

    if (sheet) {

      passed++;

      console.log(

        "OK: " + name +

        " | Columns: " +

        sheet.getLastColumn() +

        " | Data rows: " +

        Math.max(
          0,
          sheet.getLastRow() - 1
        )

      );

    } else {

      missing++;

      console.error("MISSING: " + name);

    }

  });

  console.log("==========================");
  console.log("PASSED: " + passed);
  console.log("MISSING: " + missing);
  console.log("TOTAL: " + requiredSheets.length);

  if (missing === 0) {

    console.log(
      "SUCCESS: Database connected"
    );

  }

  return {

    passed: passed,
    missing: missing,
    total: requiredSheets.length

  };

}


// ============================================================
// 26. TEST DATABASE SCHEMA
// ============================================================

// ตรวจสอบทุกตารางและทุกคอลัมน์
// ไม่เขียนข้อมูลลง Google Sheets

function testDatabaseSchema() {

  const ss = getSpreadsheet();

  let passed = 0;
  let missing = 0;

  const issues = [];

  console.log("==========================");
  console.log("DATABASE SCHEMA TEST");
  console.log("==========================");

  Object.keys(DB_SCHEMA).forEach(name => {

    const sheet = ss.getSheetByName(name);

    if (!sheet) {

      missing++;

      issues.push(
        "Missing sheet: " + name
      );

      console.error(
        "MISSING SHEET: " + name
      );

      return;

    }

    const headers = getSheetHeaders_(sheet);

    try {

      validateSheetHeaders_(name, headers);

      passed++;

      console.log(

        "PASS: " + name +

        " | Required columns: " +

        DB_SCHEMA[name].length

      );

    } catch (err) {

      missing++;

      issues.push(
        String(err.message || err)
      );

      console.error(
        "FAIL: " + name +
        " | " + String(err.message || err)
      );

    }

  });

  console.log("==========================");
  console.log("PASSED: " + passed);
  console.log("MISSING: " + missing);
  console.log("TOTAL: " + Object.keys(DB_SCHEMA).length);

  if (missing === 0) {

    console.log(
      "SUCCESS: All database schemas are valid"
    );

  }

  return {

    passed: passed,
    missing: missing,
    total: Object.keys(DB_SCHEMA).length,
    issues: issues

  };

}


// ============================================================
// 27. TEST GOOGLE ACCOUNT SCHEMA
// ============================================================

function testGoogleAccountSchema() {

  const ss = getSpreadsheet();

  const required = {

    PlayerAccounts: [
      "account_id",
      "firebase_uid",
      "player_name",
      "status"
    ],

    Participants: [
      "participant_id",
      "account_id",
      "room_id",
      "player_name"
    ],

    GameAttempts: [
      "attempt_id",
      "participant_id",
      "room_id",
      "session_id"
    ],

    Answers: [
      "answer_id",
      "attempt_id",
      "question_id"
    ],

    Leaderboards: [
      "leaderboard_id",
      "attempt_id",
      "participant_id"
    ],

    PlayerCheckpoints: [
      "checkpoint_id",
      "participant_id",
      "attempt_id"
    ]

  };

  let passed = 0;
  let missing = 0;

  console.log("==========================");
  console.log("GOOGLE ACCOUNT SCHEMA TEST");
  console.log("==========================");

  Object.keys(required).forEach(name => {

    const sheet = ss.getSheetByName(name);

    const headers = sheet
      ? getSheetHeaders_(sheet)
      : [];

    required[name].forEach(column => {

      if (headers.includes(column)) {

        passed++;

        console.log(
          "PASS: " + name + "." + column
        );

      } else {

        missing++;

        console.error(
          "MISSING: " + name + "." + column
        );

      }

    });

  });

  console.log("==========================");
  console.log("PASSED: " + passed);
  console.log("MISSING: " + missing);
  console.log("TOTAL: " + (passed + missing));

  return {

    passed: passed,
    missing: missing,
    total: passed + missing

  };

}


// ============================================================
// END OF Database.gs
// BUU LIBRARY QUEST
// ============================================================
