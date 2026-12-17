
// ============================================================
// BUU LIBRARY QUEST
// BackupManager.gs
// Version 1.1.0
// Google Login / Firebase UID / PlayerAccounts
// Backup / Restore / Import / Export
// ============================================================


// ============================================================
// 1. CONFIGURATION
// ============================================================

const BACKUP_SYSTEM_NAME = "BUU Library Quest";

const BACKUP_QUESTIONS_TYPE =
  "BUU_LIBRARY_QUEST_QUESTIONS";

const BACKUP_MAX_QUESTION_IMPORT = 5000;

const BACKUP_MAX_JSON_BYTES =
  20 * 1024 * 1024;

const BACKUP_PRIMARY_KEYS = {

  Admins: "admin_id",

  GameRooms: "room_id",

  Participants: "participant_id",

  Stages: "stage_id",

  Questions: "question_id",

  RoomSessions: "session_id",

  GameAttempts: "attempt_id",

  Answers: "answer_id",

  Reviews: "review_id",

  Leaderboards: "leaderboard_id",

  PlayerCheckpoints: "checkpoint_id",

  ActivityLogs: "log_id",

  SystemSettings: "setting_key",

  QuestionSnapshots: "snapshot_id",

  SessionParticipants: "session_participant_id",

  PlayerAccounts: "account_id"

};


// ============================================================
// 2. GENERAL HELPERS
// ============================================================

function backupText_(value) {

  return String(
    value === null || value === undefined
      ? ""
      : value
  ).trim();

}


function backupIsObject_(value) {

  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);

}


function backupNumber_(value, fallback) {

  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return fallback;
  }

  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : fallback;

}


function backupBoolean_(value, fallback = true) {

  if (
    value === undefined ||
    value === null ||
    value === ""
  ) {
    return fallback;
  }

  if (value === true || value === false) {
    return value;
  }

  const text = backupText_(value).toUpperCase();

  if (["TRUE", "1", "YES"].includes(text)) {
    return true;
  }

  if (["FALSE", "0", "NO"].includes(text)) {
    return false;
  }

  throw new Error(
    "ค่า Boolean ไม่ถูกต้อง: " + text
  );

}


function backupSchemaVersion_() {

  if (typeof SCHEMA_VERSION === "undefined") {

    throw new Error(
      "ไม่พบ SCHEMA_VERSION ใน Database.gs"
    );

  }

  return String(SCHEMA_VERSION);

}


function backupTableNames_() {

  if (typeof DB_SCHEMA === "undefined") {

    throw new Error(
      "ไม่พบ DB_SCHEMA ใน Database.gs"
    );

  }

  return Object.keys(DB_SCHEMA);

}


// ============================================================
// 3. SPREADSHEET FORMULA PROTECTION
// ============================================================

function backupSafeCell_(value) {

  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {

    if (
      /^[\t\r\n]/.test(value) ||
      /^\s*[=+@-]/.test(value)
    ) {

      return "'" + value;

    }

    return value;

  }

  if (
    typeof value === "number" ||
    typeof value === "boolean"
  ) {

    return value;

  }

  if (value instanceof Date) {

    return value.toISOString();

  }

  throw new Error(
    "พบข้อมูลชนิดที่ไม่รองรับในเซลล์"
  );

}


// ============================================================
// 4. NORMALIZE TABLE ROW
// ============================================================

function backupNormalizeRow_(tableName, row) {

  if (!backupIsObject_(row)) {

    throw new Error(
      "ข้อมูลแถวไม่ถูกต้องในตาราง " +
      tableName
    );

  }

  const headers = DB_SCHEMA[tableName];

  if (!Array.isArray(headers)) {

    throw new Error(
      "ไม่พบโครงสร้างตาราง " + tableName
    );

  }

  const result = {};

  headers.forEach(header => {

    result[header] = backupSafeCell_(
      row[header]
    );

  });

  return result;

}


// ============================================================
// 5. VALIDATE JSON SIZE
// ============================================================

function backupValidateJsonSize_(data) {

  let json;

  try {

    json = JSON.stringify(data);

  } catch (err) {

    throw new Error(
      "ไม่สามารถแปลงข้อมูลเป็น JSON ได้"
    );

  }

  if (typeof json !== "string") {

    throw new Error(
      "ข้อมูล JSON ไม่ถูกต้อง"
    );

  }

  const bytes = Utilities.newBlob(json)
    .getBytes().length;

  if (bytes > BACKUP_MAX_JSON_BYTES) {

    throw new Error(
      "ไฟล์ JSON มีขนาดเกิน 20MB"
    );

  }

  return json;

}


// ============================================================
// 6. ACTIVITY LOG HELPER
// ============================================================

function backupLog_(
  adminId,
  action,
  details
) {

  try {

    logActivity(
      adminId,
      "",
      action,
      details
    );

  } catch (err) {

    console.warn(
      "Backup activity log failed: " +
      String(err.message || err)
    );

  }

}


// ============================================================
// 7. EXPORT QUESTIONS JSON
// ============================================================

function exportQuestionsJSON(token, payload) {
  if(contentJsonMode_()) return contentAdminExport_(token,payload);

  const session = checkAdminPermission(
    token,
    "ADMIN"
  );

  const p = payload || {};

  const stageId = backupText_(
    p.stage_id
  );

  let questions = getSheetDataAsObjects(
    "Questions"
  );

  if (stageId) {

    questions = questions.filter(q =>

      backupText_(q.stage_id) === stageId

    );

  }

  const result = {

    export_type: BACKUP_QUESTIONS_TYPE,

    schema_version: backupSchemaVersion_(),

    exported_at: new Date().toISOString(),

    count: questions.length,

    questions: questions

  };

  backupValidateJsonSize_(result);

  backupLog_(

    session.admin_id,

    "EXPORT_QUESTIONS_JSON",

    "Exported " +
      questions.length +
      " questions"

  );

  return result;

}


// ============================================================
// 8. VALIDATE QUESTION IMPORT MODE
// ============================================================

function backupValidateImportMode_(mode) {

  const value = (
    backupText_(mode) || "APPEND"
  ).toUpperCase();

  if (
    !["APPEND", "REPLACE_STAGE"].includes(value)
  ) {

    throw new Error(
      "Import mode ต้องเป็น APPEND หรือ REPLACE_STAGE"
    );

  }

  return value;

}


// ============================================================
// 9. VALIDATE QUESTION
// ============================================================

function backupValidateQuestion_(
  question,
  index,
  validStageIds
) {

  if (!backupIsObject_(question)) {

    throw new Error(
      "ข้อสอบลำดับที่ " +
      (index + 1) +
      " ไม่ถูกต้อง"
    );

  }

  const stageId = backupText_(
    question.stage_id
  );

  const questionText = backupText_(
    question.question_text
  );

  const answer = backupText_(
    question.correct_answer
  ).toUpperCase();

  if (!stageId || !questionText) {

    throw new Error(
      "ข้อสอบลำดับที่ " +
      (index + 1) +
      " มีข้อมูลไม่ครบ"
    );

  }

  if (!validStageIds.has(stageId)) {

    throw new Error(
      "ไม่พบด่าน " +
      stageId +
      " ของข้อสอบลำดับที่ " +
      (index + 1)
    );

  }

  if (!["A", "B", "C", "D"].includes(answer)) {

    throw new Error(
      "เฉลยข้อสอบลำดับที่ " +
      (index + 1) +
      " ไม่ถูกต้อง"
    );

  }

  const options = [

    question.option_a,

    question.option_b,

    question.option_c,

    question.option_d

  ];

  if (
    options.some(option =>
      !backupText_(option)
    )
  ) {

    throw new Error(
      "ตัวเลือกข้อสอบลำดับที่ " +
      (index + 1) +
      " ไม่ครบ 4 ตัวเลือก"
    );

  }

  const score = backupNumber_(
    question.score,
    100
  );

  if (
    !Number.isFinite(score) ||
    score < 0
  ) {

    throw new Error(
      "คะแนนข้อสอบไม่ถูกต้อง"
    );

  }

  return true;

}


// ============================================================
// 10. GENERATE UNIQUE QUESTION ID
// ============================================================

function backupUniqueQuestionId_(
  requestedId,
  usedIds
) {

  let questionId = backupText_(
    requestedId
  );

  if (
    !questionId ||
    !/^[a-zA-Z0-9_-]+$/.test(questionId) ||
    usedIds.has(questionId)
  ) {

    do {

      questionId = generateId("QST");

    } while (usedIds.has(questionId));

  }

  usedIds.add(questionId);

  return questionId;

}


// ============================================================
// 11. PREPARE QUESTION IMPORT
// ============================================================

function backupPrepareQuestions_(
  questions,
  usedIds,
  validStageIds
) {

  return questions.map((q, index) => {

    backupValidateQuestion_(
      q,
      index,
      validStageIds
    );

    const sortOrder = Math.max(

      1,

      Math.floor(
        backupNumber_(
          q.sort_order,
          index + 1
        )
      )

    );

    const prepared = {

      question_id: backupUniqueQuestionId_(

        q.question_id,

        usedIds

      ),

      stage_id: backupText_(q.stage_id),

      question_text: backupText_(
        q.question_text
      ),

      option_a: backupText_(q.option_a),

      option_b: backupText_(q.option_b),

      option_c: backupText_(q.option_c),

      option_d: backupText_(q.option_d),

      correct_answer: backupText_(
        q.correct_answer
      ).toUpperCase(),

      explanation: backupText_(
        q.explanation
      ),

      score: backupNumber_(q.score, 100),

      image_url: backupText_(q.image_url),

      sort_order: sortOrder,

      is_active: backupBoolean_(
        q.is_active,
        true
      )

    };

    return backupNormalizeRow_(
      "Questions",
      prepared
    );

  });

}


// ============================================================
// 12. IMPORT QUESTIONS JSON
// ============================================================

function importQuestionsJSON(token, payload) {
  if(contentJsonMode_()) return contentAdminImport_(token,payload,false);

  const session = checkAdminPermission(
    token,
    "ADMIN"
  );

  const p = payload || {};

  const questions = p.questions;

  const mode = backupValidateImportMode_(
    p.mode
  );

  if (
    !Array.isArray(questions) ||
    questions.length === 0
  ) {

    throw new Error(
      "ไม่พบรายการข้อสอบในไฟล์ JSON"
    );

  }

  if (
    questions.length >
    BACKUP_MAX_QUESTION_IMPORT
  ) {

    throw new Error(
      "นำเข้าข้อสอบได้ไม่เกิน 5000 ข้อต่อครั้ง"
    );

  }

  backupValidateJsonSize_(questions);

  const result = withScriptLock(() => {
    if (p.preview_hash || p.expected_version || p.confirmed) {
      const preview = sheetAppendPreview_(p);
      if (p.confirmed !== true || p.expected_version !== preview.expected_version || p.preview_hash !== preview.preview_hash) throw new Error('PREVIEW_REQUIRED_OR_STALE');
    }

    const stages = getSheetDataAsObjects(
      "Stages",
      true
    );

    const validStageIds = new Set(

      stages.map(stage =>

        backupText_(stage.stage_id)

      )

    );

    const existing = getSheetDataAsObjects(
      "Questions",
      true
    );

    questions.forEach((q, index) => {

      backupValidateQuestion_(
        q,
        index,
        validStageIds
      );

    });

    const targetStages = new Set(

      questions.map(q =>

        backupText_(q.stage_id)

      )

    );

    let kept = existing;

    if (mode === "REPLACE_STAGE") {

      kept = existing.filter(q =>

        !targetStages.has(
          backupText_(q.stage_id)
        )

      );

      // ป้องกันการลบข้อสอบระหว่างกิจกรรม

      const sessions = getSheetDataAsObjects(
        "RoomSessions",
        true
      );

      const activeSession = sessions.some(s =>

        targetStages.has(
          backupText_(s.stage_id)
        ) &&

        [
          "ACTIVE",
          "RUNNING",
          "STARTED",
          "PAUSED",
          "IN_PROGRESS"
        ].includes(

          backupText_(
            s.status || s.session_status
          ).toUpperCase()

        )

      );

      if (activeSession) {

        throw new Error(
          "ไม่สามารถแทนที่ข้อสอบระหว่างกิจกรรม"
        );

      }

    }

    const usedIds = new Set(

      kept.map(q =>

        backupText_(q.question_id)

      )

    );

    const prepared = backupPrepareQuestions_(

      questions,

      usedIds,

      validStageIds

    );

    // ป้องกันการลบ Question ID
    // ที่มีประวัติการตอบคำถามแล้ว

    if (mode === "REPLACE_STAGE") {

      const newIds = new Set(

        kept.concat(prepared).map(q =>

          backupText_(q.question_id)

        )

      );

      const removedIds = new Set(

        existing

          .map(q => backupText_(q.question_id))

          .filter(id => !newIds.has(id))

      );

      const answers = getSheetDataAsObjects(
        "Answers",
        true
      );

      const snapshots = getSheetDataAsObjects(
        "QuestionSnapshots",
        true
      );

      const referenced = answers
        .concat(snapshots)
        .some(row =>

          removedIds.has(
            backupText_(row.question_id)
          )

        );

      if (referenced) {

        throw new Error(
          "ข้อสอบที่ต้องการแทนที่มีประวัติการใช้งานแล้ว กรุณาใช้ APPEND หรือปิดใช้งานข้อสอบเดิม"
        );

      }

    }

    const nextRows = kept.concat(prepared);

    try {

      if (mode === "REPLACE_STAGE") {

        replaceSheetData(
          "Questions",
          nextRows
        );

      } else {

        appendRowObjectsBatch(
          "Questions",
          prepared
        );

      }

      invalidateAllCaches();

    } catch (err) {

      // พยายามคืนข้อมูลเดิม

      try {

        replaceSheetData(
          "Questions",
          existing.map(row =>

            backupNormalizeRow_(
              "Questions",
              row
            )

          )
        );

        invalidateAllCaches();

      } catch (rollbackError) {

        console.error(
          "QUESTION IMPORT ROLLBACK FAILED: " +
          String(rollbackError.message || rollbackError)
        );

        throw new Error(
          "นำเข้าข้อสอบล้มเหลวและคืนข้อมูลเดิมไม่สำเร็จ กรุณาหยุดใช้งานระบบและตรวจสอบฐานข้อมูล"
        );

      }

      throw new Error(
        "นำเข้าข้อสอบไม่สำเร็จ ระบบคืนข้อมูลเดิมแล้ว"
      );

    }

    return {

      imported_count: prepared.length,
      added: prepared.length,

      mode: mode,

      affected_stages: Array.from(
        targetStages
      )

    };

  });

  backupLog_(

    session.admin_id,

    "IMPORT_QUESTIONS_JSON",

    "Imported " +
      result.imported_count +
      " questions; mode=" +
      mode

  );

  return result;

}


// ============================================================
// 13. CREATE DATABASE SNAPSHOT
// ============================================================

function backupCreateSnapshot_(adminEmail) {

  const tables = {};

  const counts = {};

  const tableNames = backupTableNames_();

  tableNames.forEach(tableName => {

    const rows = getSheetDataAsObjects(

      tableName,

      true

    );

    if (!Array.isArray(rows)) {

      throw new Error(
        "ไม่สามารถอ่านตาราง " + tableName
      );

    }

    tables[tableName] = rows;

    counts[tableName] = rows.length;

  });

  return {

    system: BACKUP_SYSTEM_NAME,

    schema_version: backupSchemaVersion_(),

    exported_at: new Date().toISOString(),

    exported_by: backupText_(adminEmail),

    table_count: tableNames.length,

    record_counts: counts,

    tables: tables

  };

}


// ============================================================
// 14. GENERATE BACKUP FILE NAME
// ============================================================

function backupFileName_(prefix) {

  const timestamp = Utilities.formatDate(

    new Date(),

    "Asia/Bangkok",

    "yyyyMMdd_HHmmss"

  );

  const uniqueId = Utilities.getUuid()

    .replace(/-/g, "")

    .slice(0, 8);

  return (

    "BUU_Library_Quest_" +

    prefix +

    "_" +

    timestamp +

    "_" +

    uniqueId +

    ".json"

  );

}


// ============================================================
// 15. VERIFY BACKUP FOLDER
// ============================================================

function backupGetPrivateFolder_() {

  const folderMap =
    ensureDriveFolderStructure();

  const rootFolder = DriveApp.getFolderById(
    folderMap.ROOT
  );

  const backupFolder = DriveApp.getFolderById(
    folderMap.Backups
  );

  if (
    rootFolder.isTrashed() ||
    backupFolder.isTrashed()
  ) {

    throw new Error(
      "ไม่พบโฟลเดอร์สำรองข้อมูลที่ใช้งานได้"
    );

  }

  // ไม่อนุญาตให้จัดเก็บข้อมูลสำรอง
  // ในโฟลเดอร์ที่เปิดสาธารณะ

  if (

    rootFolder.getSharingAccess() !==
      DriveApp.Access.PRIVATE ||

    backupFolder.getSharingAccess() !==
      DriveApp.Access.PRIVATE

  ) {

    throw new Error(
      "โฟลเดอร์ Backup ต้องไม่เปิดสิทธิ์สาธารณะหรือแชร์ทั้งองค์กร"
    );

  }

  // ตรวจสอบสิทธิ์ผู้ร่วมใช้งานที่ระบุชื่อ
  // อนุญาตเฉพาะโฟลเดอร์ที่ไม่มีผู้ร่วมใช้งานอื่น

  if (

    rootFolder.getEditors().length > 0 ||

    rootFolder.getViewers().length > 0 ||

    backupFolder.getEditors().length > 0 ||

    backupFolder.getViewers().length > 0

  ) {

    throw new Error(
      "โฟลเดอร์ Backup มีการแชร์กับบัญชีอื่น กรุณาตรวจสอบสิทธิ์ก่อนสำรองข้อมูล"
    );

  }

  return backupFolder;

}


// ============================================================
// 16. SAVE BACKUP TO GOOGLE DRIVE
// ============================================================

function backupArchiveToDrive_(
  backupPackage,
  prefix
) {

  const json = backupValidateJsonSize_(
    backupPackage
  );

  const folder = backupGetPrivateFolder_();

  const filename = backupFileName_(
    prefix
  );

  let file = null;

  try {

    const blob = Utilities.newBlob(

      json,

      "application/json",

      filename

    );

    file = folder.createFile(blob);

    // ห้ามเปิด Anyone with the link

    file.setSharing(

      DriveApp.Access.PRIVATE,

      DriveApp.Permission.NONE

    );

    if (

      file.getSharingAccess() !==
        DriveApp.Access.PRIVATE ||

      file.getEditors().length > 0 ||

      file.getViewers().length > 0

    ) {

      throw new Error(
        "ไฟล์สำรองไม่ได้อยู่ในสถานะส่วนตัว"
      );

    }

    return {

      file_id: file.getId(),

      filename: filename,

      url: file.getUrl()

    };

  } catch (err) {

    if (file) {

      try {

        file.setTrashed(true);

      } catch (cleanupError) {

        console.error(
          "BACKUP CLEANUP FAILED: " +
          String(cleanupError.message || cleanupError)
        );

      }

    }

    throw err;

  }

}


// ============================================================
// 17. EXPORT FULL BACKUP JSON
// ============================================================

function exportBackupJSON(token) {
  if(contentJsonMode_()) { checkAdminPermission(token,"SUPER_ADMIN"); throw new Error("JSON_FULL_BACKUP_NOT_READY"); }

  // Full backup contains private player data.
  // SUPER_ADMIN only.

  const session = checkAdminPermission(

    token,

    "SUPER_ADMIN"

  );

  const result = withScriptLock(() => {

    const backupPackage =
      backupCreateSnapshot_(
        session.email
      );

    backupValidateJsonSize_(
      backupPackage
    );

    let archive = null;

    let archiveError = "";

    try {

      archive = backupArchiveToDrive_(

        backupPackage,

        "Backup"

      );

    } catch (err) {

      archiveError = String(
        err.message || err
      );

      console.warn(
        "BACKUP ARCHIVE FAILED: " +
        archiveError
      );

    }

    return {

      filename: archive

        ? archive.filename

        : backupFileName_("Backup"),

      drive_backup_url: archive

        ? archive.url

        : "",

      drive_backup_file_id: archive

        ? archive.file_id

        : "",

      archive_saved: Boolean(archive),

      archive_error: archiveError,

      backup: backupPackage

    };

  });

  backupLog_(

    session.admin_id,

    "EXPORT_FULL_BACKUP",

    "Exported " +

      result.backup.table_count +

      " tables; archive_saved=" +

      result.archive_saved

  );

  return result;

}


// ============================================================
// 18. VALIDATE SCHEMA VERSION
// ============================================================

function backupValidateSchemaVersion_(
  backupVersion
) {

  const current = backupSchemaVersion_();

  const incoming = backupText_(
    backupVersion
  );

  // ใช้เวอร์ชันตรงกันเพื่อป้องกัน
  // การนำ Backup เก่ามาลบคอลัมน์ใหม่

  if (!incoming || incoming !== current) {

    throw new Error(

      "Schema Version ไม่ตรงกัน: " +

      "Backup=" +

      (incoming || "ไม่ระบุ") +

      ", Current=" +

      current

    );

  }

  return true;

}


// ============================================================
// 19. VALIDATE PRIMARY KEYS
// ============================================================

function backupValidatePrimaryKeys_(tables) {

  const indexes = {};

  backupTableNames_().forEach(tableName => {

    const primaryKey =
      BACKUP_PRIMARY_KEYS[tableName];

    if (!primaryKey) {

      throw new Error(
        "ยังไม่ได้กำหนด Primary Key ของ " +
        tableName
      );

    }

    if (
      !DB_SCHEMA[tableName].includes(primaryKey)
    ) {

      throw new Error(
        "Primary Key ไม่ตรงกับ DB_SCHEMA: " +
        tableName
      );

    }

    const seen = new Set();

    tables[tableName].forEach((row, index) => {

      const id = backupText_(
        row[primaryKey]
      );

      if (!id) {

        throw new Error(

          "ตาราง " +

          tableName +

          " แถวที่ " +

          (index + 1) +

          " ไม่มี Primary Key"

        );

      }

      if (
        /^[\t\r\n]/.test(id) ||
        /^\s*[=+@-]/.test(id)
      ) {

        throw new Error(
          "Primary Key มีรูปแบบไม่ปลอดภัย: " +
          tableName
        );

      }

      if (seen.has(id)) {

        throw new Error(

          "พบ Primary Key ซ้ำใน " +

          tableName +

          ": " +

          id

        );

      }

      seen.add(id);

    });

    indexes[tableName] = seen;

  });

  return indexes;

}


// ============================================================
// 20. VALIDATE GOOGLE PLAYER ACCOUNTS
// ============================================================

function backupValidatePlayerAccounts_(tables) {

  if (!Array.isArray(tables.PlayerAccounts)) {

    throw new Error(
      "ไม่พบตาราง PlayerAccounts"
    );

  }

  const uidSet = new Set();

  const nicknameSet = new Set();

  tables.PlayerAccounts.forEach(
    (account, index) => {

      const accountId = backupText_(
        account.account_id
      );

      const firebaseUid = backupText_(
        account.firebase_uid
      );

      const playerName = backupText_(
        account.player_name
      );

      const status = backupText_(
        account.status
      ).toUpperCase();

      if (
        !/^ACC_[a-f0-9]{64}$/.test(accountId)
      ) {

        throw new Error(
          "Account ID ไม่ถูกต้องในแถวที่ " +
          (index + 1)
        );

      }

      if (!firebaseUid) {

        throw new Error(
          "ไม่พบ Firebase UID ใน PlayerAccounts"
        );

      }

      if (uidSet.has(firebaseUid)) {

        throw new Error(
          "พบ Firebase UID ซ้ำ"
        );

      }

      uidSet.add(firebaseUid);

      if (
        typeof playerAccountId_ !== "function"
      ) {

        throw new Error(
          "ไม่พบฟังก์ชัน playerAccountId_"
        );

      }

      if (

        playerAccountId_(firebaseUid) !==
          accountId

      ) {

        throw new Error(
          "Account ID ไม่ตรงกับ Firebase UID"
        );

      }

      if (
        !playerName ||
        playerName.length < 2 ||
        playerName.length > 40 ||
        /[<>\x00-\x1F\x7F]/.test(playerName) ||
        /^\s*[=+@-]/.test(playerName)
      ) {

        throw new Error(
          "ชื่อเล่นใน PlayerAccounts ไม่ถูกต้อง"
        );

      }

      if (!status) {

        throw new Error(
          "ไม่พบสถานะบัญชีผู้เล่น"
        );

      }

      const normalizedName = playerName

        .normalize("NFKC")

        .toLowerCase();

      if (nicknameSet.has(normalizedName)) {

        throw new Error(
          "พบชื่อเล่นซ้ำใน PlayerAccounts"
        );

      }

      nicknameSet.add(normalizedName);

    }
  );

  return true;

}


// ============================================================
// 21. VALIDATE FOREIGN KEY HELPER
// ============================================================

function backupValidateReference_(
  tables,
  indexes,
  sourceTable,
  sourceColumn,
  targetTable,
  options = {}
) {

  const sourceRows = tables[sourceTable];

  const targetIds = indexes[targetTable];

  if (
    !Array.isArray(sourceRows) ||
    !targetIds
  ) {

    throw new Error(
      "ไม่พบตารางสำหรับตรวจสอบ Foreign Key"
    );

  }

  if (
    !DB_SCHEMA[sourceTable].includes(
      sourceColumn
    )
  ) {

    throw new Error(
      "ไม่พบคอลัมน์ " +
      sourceTable +
      "." +
      sourceColumn
    );

  }

  const allowEmpty =
    options.allowEmpty === true;

  const allowedValues = new Set(
    options.allowedValues || []
  );

  sourceRows.forEach((row, index) => {

    const value = backupText_(
      row[sourceColumn]
    );

    if (!value && allowEmpty) {
      return;
    }

    if (allowedValues.has(value)) {
      return;
    }

    if (!targetIds.has(value)) {

      throw new Error(

        "Foreign Key ไม่ถูกต้อง: " +

        sourceTable +

        "." +

        sourceColumn +

        " แถวที่ " +

        (index + 1) +

        " อ้างอิงถึง " +

        targetTable +

        " ที่ไม่มีอยู่"

      );

    }

  });

}


// ============================================================
// 22. VALIDATE DATABASE RELATIONSHIPS
// ============================================================

function backupValidateForeignKeys_(
  tables,
  indexes
) {

  // Questions -> Stages

  backupValidateReference_(

    tables,
    indexes,

    "Questions",
    "stage_id",

    "Stages"

  );


  // GameRooms -> Stages

  backupValidateReference_(

    tables,
    indexes,

    "GameRooms",
    "stage_id",

    "Stages"

  );


  // Participants -> GameRooms

  backupValidateReference_(

    tables,
    indexes,

    "Participants",
    "room_id",

    "GameRooms",

    {
      allowedValues: ["FREE_PLAY"]
    }

  );


  // Participants -> PlayerAccounts

  backupValidateReference_(

    tables,
    indexes,

    "Participants",
    "account_id",

    "PlayerAccounts",

    {
      allowEmpty: true
    }

  );


  // RoomSessions -> GameRooms

  backupValidateReference_(

    tables,
    indexes,

    "RoomSessions",
    "room_id",

    "GameRooms"

  );


  // GameAttempts -> Participants

  backupValidateReference_(

    tables,
    indexes,

    "GameAttempts",
    "participant_id",

    "Participants"

  );


  // GameAttempts -> Stages

  backupValidateReference_(

    tables,
    indexes,

    "GameAttempts",
    "stage_id",

    "Stages"

  );


  // Answers -> GameAttempts

  backupValidateReference_(

    tables,
    indexes,

    "Answers",
    "attempt_id",

    "GameAttempts"

  );


  // Reviews -> Participants

  backupValidateReference_(

    tables,
    indexes,

    "Reviews",
    "participant_id",

    "Participants"

  );


  // Leaderboards -> Participants

  backupValidateReference_(

    tables,
    indexes,

    "Leaderboards",
    "participant_id",

    "Participants"

  );


  // SessionParticipants -> Participants

  backupValidateReference_(

    tables,
    indexes,

    "SessionParticipants",
    "participant_id",

    "Participants"

  );


  // SessionParticipants -> RoomSessions

  backupValidateReference_(

    tables,
    indexes,

    "SessionParticipants",
    "session_id",

    "RoomSessions"

  );

  return true;

}


// ============================================================
// 23. VALIDATE PARTICIPANT ACCOUNT OWNERSHIP
// ============================================================

function backupValidateParticipantAccounts_(tables) {

  const accountIds = new Set(

    tables.PlayerAccounts.map(account =>

      backupText_(account.account_id)

    )

  );

  const membershipSet = new Set();

  tables.Participants.forEach(participant => {

    const participantId = backupText_(
      participant.participant_id
    );

    const roomId = backupText_(
      participant.room_id
    );

    let accountId = backupText_(
      participant.account_id
    );

    // รองรับ Free Play เดิมที่ใช้
    // account_id เป็น participant_id

    if (

      !accountId &&

      roomId === "FREE_PLAY" &&

      /^ACC_[a-f0-9]{64}$/.test(
        participantId
      )

    ) {

      accountId = participantId;

    }

    // ข้อมูลเก่าที่ยังไม่ผูกบัญชี
    // ไม่จับคู่ด้วยชื่อเล่นหรือ IP

    if (!accountId) {
      return;
    }

    if (!accountIds.has(accountId)) {

      throw new Error(
        "Participant อ้างอิงบัญชี Google ที่ไม่มีอยู่"
      );

    }

    if (

      roomId === "FREE_PLAY" &&

      /^ACC_[a-f0-9]{64}$/.test(participantId) &&

      participantId !== accountId

    ) {

      throw new Error(
        "Free Play Participant ไม่ตรงกับ Account ID"
      );

    }

    const key = JSON.stringify([

      roomId,

      accountId

    ]);

    if (membershipSet.has(key)) {

      throw new Error(
        "พบผู้เล่นบัญชีเดียวกันซ้ำในห้องเดียวกัน"
      );

    }

    membershipSet.add(key);

  });

  return true;

}


// ============================================================
// 24. VALIDATE ADMIN RECOVERY
// ============================================================

function backupValidateAdmins_(
  tables,
  currentAdminId
) {

  const activeSuperAdmins = tables.Admins.filter(
    admin =>

      backupText_(admin.role)
        .toUpperCase() === "SUPER_ADMIN" &&

      backupText_(admin.status)
        .toUpperCase() === "ACTIVE"

  );

  if (activeSuperAdmins.length === 0) {

    throw new Error(
      "Backup ไม่มีบัญชี SUPER_ADMIN ที่ใช้งานได้"
    );

  }

  if (currentAdminId) {

    const currentExists =
      activeSuperAdmins.some(admin =>

        backupText_(admin.admin_id) ===
          backupText_(currentAdminId)

      );

    if (!currentExists) {

      throw new Error(
        "Backup ไม่มีบัญชี SUPER_ADMIN ปัจจุบัน ระบบจึงปฏิเสธการกู้คืนเพื่อป้องกันการสูญเสียสิทธิ์"
      );

    }

  }

  return true;

}


// ============================================================
// 25. VALIDATE BACKUP PACKAGE
// ============================================================

function backupValidatePackage_(
  backupData,
  currentAdminId
) {

  if (

    !backupIsObject_(backupData) ||

    !backupIsObject_(backupData.tables)

  ) {

    throw new Error(
      "โครงสร้าง Backup JSON ไม่ถูกต้อง"
    );

  }

  if (

    backupText_(backupData.system) !==
      BACKUP_SYSTEM_NAME

  ) {

    throw new Error(
      "ไฟล์นี้ไม่ใช่ Backup ของ BUU Library Quest"
    );

  }

  backupValidateSchemaVersion_(
    backupData.schema_version
  );

  backupValidateJsonSize_(backupData);

  const tableNames = backupTableNames_();

  const incomingNames = Object.keys(
    backupData.tables
  );

  const unknownTables = incomingNames.filter(
    name => !tableNames.includes(name)
  );

  if (unknownTables.length > 0) {

    throw new Error(

      "พบตารางที่ระบบไม่รองรับ: " +

      unknownTables.join(", ")

    );

  }

  const tables = {};

  const counts = {};

  tableNames.forEach(tableName => {

    const rows = backupData.tables[
      tableName
    ];

    if (!Array.isArray(rows)) {

      throw new Error(
        "Backup ขาดตาราง " + tableName
      );

    }

    const headers = DB_SCHEMA[
      tableName
    ];

    rows.forEach((row, index) => {

      if (!backupIsObject_(row)) {

        throw new Error(
          "ข้อมูลแถวไม่ถูกต้อง: " +
          tableName
        );

      }

      headers.forEach(header => {

        if (

          !Object.prototype.hasOwnProperty.call(

            row,

            header

          )

        ) {

          throw new Error(

            "Backup ขาดคอลัมน์ " +

            tableName +

            "." +

            header +

            " แถวที่ " +

            (index + 1)

          );

        }

      });

    });

    tables[tableName] = rows;

    counts[tableName] = rows.length;

    if (

      backupData.record_counts &&

      backupData.record_counts[tableName] !==
        undefined &&

      Number(
        backupData.record_counts[tableName]
      ) !== rows.length

    ) {

      throw new Error(
        "จำนวนข้อมูลไม่ตรงกับ record_counts: " +
        tableName
      );

    }

  });

  const indexes =
    backupValidatePrimaryKeys_(tables);

  backupValidatePlayerAccounts_(tables);

  backupValidateForeignKeys_(
    tables,
    indexes
  );

  backupValidateParticipantAccounts_(
    tables
  );

  backupValidateAdmins_(

    tables,

    currentAdminId

  );

  const normalizedTables = {};

  tableNames.forEach(tableName => {

    normalizedTables[tableName] =

      tables[tableName].map(row =>

        backupNormalizeRow_(
          tableName,
          row
        )

      );

  });

  return {

    valid: true,

    schema_version: backupSchemaVersion_(),

    table_count: tableNames.length,

    record_counts: counts,

    tables: normalizedTables

  };

}


// ============================================================
// 26. VALIDATE BACKUP WITHOUT RESTORE
// ============================================================

// ตรวจสอบไฟล์ Backup เท่านั้น
// ไม่แก้ไขฐานข้อมูล

function validateBackupJSON(token, payload) {

  const session = checkAdminPermission(

    token,

    "SUPER_ADMIN"

  );

  const p = payload || {};

  const result = backupValidatePackage_(

    p.backupData,

    session.admin_id

  );

  return {

    valid: result.valid,

    schema_version: result.schema_version,

    table_count: result.table_count,

    record_counts: result.record_counts

  };

}


// ============================================================
// 27. CHECK ACTIVE GAME SESSIONS
// ============================================================

function backupAssertNoActiveGames_() {

  const sessions = getSheetDataAsObjects(

    "RoomSessions",

    true

  );

  const attempts = getSheetDataAsObjects(

    "GameAttempts",

    true

  );

  const activeStatuses = [

    "ACTIVE",

    "RUNNING",

    "STARTED",

    "PAUSED",

    "IN_PROGRESS",

    "PLAYING"

  ];

  const activeSession = sessions.some(s =>

    activeStatuses.includes(

      backupText_(
        s.session_status || s.status
      ).toUpperCase()

    )

  );

  const activeAttempt = attempts.some(a =>

    activeStatuses.includes(

      backupText_(
        a.attempt_status || a.status
      ).toUpperCase()

    )

  );

  if (activeSession || activeAttempt) {

    throw new Error(
      "ยังมีกิจกรรมหรือผู้เล่นที่กำลังเล่นเกมอยู่ ไม่สามารถ Restore ได้"
    );

  }

  return true;

}


// ============================================================
// 28. RESTORE TABLE DATA
// ============================================================

function backupRestoreTables_(tables) {

  const tableNames = backupTableNames_();

  tableNames.forEach(tableName => {

    replaceSheetData(

      tableName,

      tables[tableName]

    );

  });

  SpreadsheetApp.flush();

  invalidateAllCaches();

}


// ============================================================
// 29. VERIFY RESTORED RECORD COUNTS
// ============================================================

function backupVerifyRecordCounts_(counts) {

  backupTableNames_().forEach(tableName => {

    const actual = getSheetDataAsObjects(

      tableName,

      true

    ).length;

    const expected = Number(
      counts[tableName]
    );

    if (actual !== expected) {

      throw new Error(

        "จำนวนข้อมูลหลัง Restore ไม่ตรงกัน: " +

        tableName +

        " expected=" +

        expected +

        " actual=" +

        actual

      );

    }

  });

  return true;

}


// ============================================================
// 30. RESTORE FULL BACKUP JSON
// ============================================================

// SUPER_ADMIN only
// Requires a private pre-restore backup.
// Best-effort rollback, not a database transaction.

function restoreBackupJSON(token, payload) {
  if(contentJsonMode_()) { checkAdminPermission(token,"SUPER_ADMIN"); throw new Error("JSON_FULL_BACKUP_NOT_READY"); }

  const session = checkAdminPermission(

    token,

    "SUPER_ADMIN"

  );

  const p = payload || {};

  if (p.confirmRestore !== true) {

    throw new Error(
      "กรุณายืนยัน confirmRestore: true"
    );

  }

  const backupData = p.backupData;

  const validated = backupValidatePackage_(

    backupData,

    session.admin_id

  );

  const result = withScriptLock(() => {

    backupAssertNoActiveGames_();

    // --------------------------------------------------------
    // 30.1 Create emergency backup
    // --------------------------------------------------------

    const currentBackup =
      backupCreateSnapshot_(
        session.email
      );

    const rollbackTables = {};

    backupTableNames_().forEach(tableName => {

      rollbackTables[tableName] =

        currentBackup.tables[tableName]

          .map(row =>

            backupNormalizeRow_(
              tableName,
              row
            )

          );

    });

    // หากสำรองก่อน Restore ไม่สำเร็จ
    // จะไม่อนุญาตให้เขียนฐานข้อมูล

    const emergencyArchive =
      backupArchiveToDrive_(

        currentBackup,

        "Before_Restore"

      );


    // --------------------------------------------------------
    // 30.2 Restore incoming data
    // --------------------------------------------------------

    try {

      backupRestoreTables_(
        validated.tables
      );

      backupVerifyRecordCounts_(
        validated.record_counts
      );

      const restoredSnapshot =
        backupCreateSnapshot_(
          session.email
        );

      backupValidatePackage_(

        restoredSnapshot,

        session.admin_id

      );

    } catch (restoreError) {


      // ------------------------------------------------------
      // 30.3 Attempt rollback
      // ------------------------------------------------------

      console.error(

        "RESTORE FAILED: " +

        String(
          restoreError.message ||
          restoreError
        )

      );

      try {

        backupRestoreTables_(
          rollbackTables
        );

        backupVerifyRecordCounts_(
          currentBackup.record_counts
        );

      } catch (rollbackError) {

        console.error(

          "CRITICAL: ROLLBACK FAILED: " +

          String(
            rollbackError.message ||
            rollbackError
          )

        );

        throw new Error(

          "Restore และ Rollback ไม่สำเร็จ " +

          "กรุณาหยุดใช้งานระบบ " +

          "ไฟล์สำรองก่อน Restore: " +

          emergencyArchive.filename

        );

      }

      throw new Error(

        "Restore ไม่สำเร็จ " +

        "ระบบดำเนินการ Rollback และตรวจสอบจำนวนแถวแล้ว " +

        "ไฟล์สำรอง: " +

        emergencyArchive.filename

      );

    }


    // --------------------------------------------------------
    // 30.4 Restore completed
    // --------------------------------------------------------

    return {

      restored: true,

      schema_version:
        validated.schema_version,

      restored_at:
        new Date().toISOString(),

      table_count:
        validated.table_count,

      record_counts:
        validated.record_counts,

      emergency_backup_url:
        emergencyArchive.url,

      emergency_backup_file_id:
        emergencyArchive.file_id,

      emergency_backup_filename:
        emergencyArchive.filename

    };

  });

  backupLog_(

    session.admin_id,

    "RESTORE_FULL_BACKUP",

    "Restored " +

      result.table_count +

      " tables; emergency_backup=" +

      result.emergency_backup_filename

  );

  return result;

}


// ============================================================
// 31. TEST BACKUP MANAGER
// ============================================================

// Read-only function availability test.

function testBackupManager() {

  const checks = {

    exportQuestionsJSON:

      typeof exportQuestionsJSON === "function",

    importQuestionsJSON:

      typeof importQuestionsJSON === "function",

    exportBackupJSON:

      typeof exportBackupJSON === "function",

    restoreBackupJSON:

      typeof restoreBackupJSON === "function",

    validateBackupJSON:

      typeof validateBackupJSON === "function",

    backupCreateSnapshot:

      typeof backupCreateSnapshot_ === "function",

    backupValidatePackage:

      typeof backupValidatePackage_ === "function",

    backupValidatePrimaryKeys:

      typeof backupValidatePrimaryKeys_ === "function",

    backupValidatePlayerAccounts:

      typeof backupValidatePlayerAccounts_ === "function",

    backupValidateForeignKeys:

      typeof backupValidateForeignKeys_ === "function",

    backupValidateParticipantAccounts:

      typeof backupValidateParticipantAccounts_ === "function",

    backupArchiveToDrive:

      typeof backupArchiveToDrive_ === "function",

    backupRestoreTables:

      typeof backupRestoreTables_ === "function",

    backupVerifyRecordCounts:

      typeof backupVerifyRecordCounts_ === "function",

    checkAdminPermission:

      typeof checkAdminPermission === "function",

    getSheetDataAsObjects:

      typeof getSheetDataAsObjects === "function",

    replaceSheetData:

      typeof replaceSheetData === "function",

    appendRowObjectsBatch:

      typeof appendRowObjectsBatch === "function",

    invalidateAllCaches:

      typeof invalidateAllCaches === "function",

    withScriptLock:

      typeof withScriptLock === "function",

    ensureDriveFolderStructure:

      typeof ensureDriveFolderStructure === "function",

    playerAccountId:

      typeof playerAccountId_ === "function",

    generateId:

      typeof generateId === "function",

    logActivity:

      typeof logActivity === "function",

    DB_SCHEMA:

      typeof DB_SCHEMA !== "undefined",

    SCHEMA_VERSION:

      typeof SCHEMA_VERSION !== "undefined"

  };

  let passed = 0;

  let missing = 0;

  console.log("==========================");

  console.log("BACKUP MANAGER TEST");

  console.log("==========================");

  Object.keys(checks).forEach(name => {

    if (checks[name]) {

      passed++;

      console.log("PASS: " + name);

    } else {

      missing++;

      console.error("MISSING: " + name);

    }

  });

  console.log("==========================");

  console.log("PASSED: " + passed);

  console.log("MISSING: " + missing);

  console.log(
    "TOTAL: " + Object.keys(checks).length
  );

  console.log("==========================");

  return {

    passed: passed,

    missing: missing,

    total: Object.keys(checks).length,

    checks: checks

  };

}


// ============================================================
// 32. TEST BACKUP SECURITY
// ============================================================

// Tests validation rules.
// No database writes.
// No Drive file creation.

function testBackupSecurity() {

  let passed = 0;

  let failed = 0;

  function runTest(name, callback) {

    try {

      if (callback() !== true) {

        throw new Error(
          "Unexpected result"
        );

      }

      passed++;

      console.log("PASS: " + name);

    } catch (err) {

      failed++;

      console.error(

        "FAIL: " +

        name +

        " | " +

        String(err.message || err)

      );

    }

  }

  function expectError(callback) {

    try {

      callback();

      return false;

    } catch (err) {

      return true;

    }

  }

  console.log("==========================");

  console.log("BACKUP SECURITY TEST");

  console.log("==========================");


  // Test 1

  runTest("Primary keys for 16 tables", () => {

    return Object.keys(
      BACKUP_PRIMARY_KEYS
    ).length === 16;

  });


  // Test 2

  runTest("PlayerAccounts primary key", () => {

    return BACKUP_PRIMARY_KEYS.PlayerAccounts
      === "account_id";

  });


  // Test 3

  runTest("APPEND import mode", () => {

    return backupValidateImportMode_(
      "APPEND"
    ) === "APPEND";

  });


  // Test 4

  runTest("REPLACE_STAGE import mode", () => {

    return backupValidateImportMode_(
      "REPLACE_STAGE"
    ) === "REPLACE_STAGE";

  });


  // Test 5

  runTest("Reject invalid import mode", () => {

    return expectError(() => {

      backupValidateImportMode_(
        "DELETE_ALL"
      );

    });

  });


  // Test 6

  runTest("Boolean TRUE", () => {

    return backupBoolean_("TRUE") === true;

  });


  // Test 7

  runTest("Boolean FALSE", () => {

    return backupBoolean_("FALSE") === false;

  });


  // Test 8

  runTest("Formula protection", () => {

    return backupSafeCell_("=1+1")
      === "'=1+1";

  });


  // Test 9

  runTest("Preserve numeric value", () => {

    return backupSafeCell_(-100) === -100;

  });


  // Test 10

  runTest("Preserve zero score", () => {

    return backupNumber_(0, 100) === 0;

  });


  // Test 11

  runTest("Current schema version", () => {

    return backupValidateSchemaVersion_(
      backupSchemaVersion_()
    ) === true;

  });


  // Test 12

  runTest("Reject incompatible schema", () => {

    return expectError(() => {

      backupValidateSchemaVersion_(
        "INVALID_VERSION"
      );

    });

  });


  // Test 13

  runTest("Reject missing backup data", () => {

    return expectError(() => {

      backupValidatePackage_(null, "");

    });

  });


  // Test 14

  runTest("Reject missing PlayerAccounts", () => {

    return expectError(() => {

      backupValidatePlayerAccounts_({});

    });

  });


  // Test 15

  runTest("Reject invalid Account ID", () => {

    return expectError(() => {

      backupValidatePlayerAccounts_({

        PlayerAccounts: [{

          account_id: "INVALID",

          firebase_uid: "TEST_UID",

          player_name: "Test Player",

          status: "ACTIVE"

        }]

      });

    });

  });


  // Test 16

  runTest("Reject duplicate Firebase UID", () => {

    const uid = "TEST_FIREBASE_UID";

    const accountId = playerAccountId_(uid);

    return expectError(() => {

      backupValidatePlayerAccounts_({

        PlayerAccounts: [

          {

            account_id: accountId,

            firebase_uid: uid,

            player_name: "Test Player One",

            status: "ACTIVE"

          },

          {

            account_id: accountId,

            firebase_uid: uid,

            player_name: "Test Player Two",

            status: "ACTIVE"

          }

        ]

      });

    });

  });


  // Test 17

  runTest("Reject backup without SUPER_ADMIN", () => {

    return expectError(() => {

      backupValidateAdmins_({

        Admins: []

      }, "");

    });

  });


  // Test 18

  runTest("Backup size limit", () => {

    return BACKUP_MAX_JSON_BYTES
      === 20971520;

  });


  // Test 19

  runTest("Question import limit", () => {

    return BACKUP_MAX_QUESTION_IMPORT
      === 5000;

  });


  // Test 20

  runTest("Google Account ID validation", () => {

    const uid = "TEST_GOOGLE_UID";

    const accountId = playerAccountId_(uid);

    return backupValidatePlayerAccounts_({

      PlayerAccounts: [{

        account_id: accountId,

        firebase_uid: uid,

        player_name: "Google Test",

        status: "ACTIVE"

      }]

    }) === true;

  });

  console.log("==========================");

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log("TOTAL: " + (passed + failed));

  console.log("==========================");

  return {

    passed: passed,

    failed: failed,

    total: passed + failed

  };

}


// ============================================================
// 33. TEST BACKUP DATA
// ============================================================

// Read-only database test.
// Does not export private records to the log.
// Does not create files.
// Does not restore data.

function testBackupData() {

  let passed = 0;

  let failed = 0;

  function runTest(name, callback) {

    try {

      callback();

      passed++;

      console.log("PASS: " + name);

    } catch (err) {

      failed++;

      console.error(

        "FAIL: " +

        name +

        " | " +

        String(err.message || err)

      );

    }

  }

  console.log("==========================");

  console.log("BACKUP DATA TEST");

  console.log("==========================");

  const tableNames = backupTableNames_();

  tableNames.forEach(tableName => {

    runTest(tableName, () => {

      const rows = getSheetDataAsObjects(

        tableName,

        true

      );

      if (!Array.isArray(rows)) {

        throw new Error(
          "Invalid table data"
        );

      }

      console.log(
        "Rows: " + rows.length
      );

    });

  });

  let snapshot = null;

  runTest("Create database snapshot", () => {

    snapshot = withScriptLock(() => {

      return backupCreateSnapshot_(
        "BACKUP_TEST"
      );

    });

  });

  runTest("Validate snapshot integrity", () => {

    if (!snapshot) {

      throw new Error(
        "Snapshot unavailable"
      );

    }

    backupValidatePackage_(
      snapshot,
      ""
    );

  });

  runTest("Validate snapshot JSON size", () => {

    if (!snapshot) {

      throw new Error(
        "Snapshot unavailable"
      );

    }

    backupValidateJsonSize_(
      snapshot
    );

  });

  runTest("PlayerAccounts schema", () => {

    const headers = DB_SCHEMA.PlayerAccounts;

    const required = [

      "account_id",

      "firebase_uid",

      "player_name",

      "created_at",

      "last_login",

      "status"

    ];

    if (

      !Array.isArray(headers) ||

      !required.every(
        header => headers.includes(header)
      )

    ) {

      throw new Error(
        "PlayerAccounts schema ไม่ครบ"
      );

    }

  });

  runTest("Participants account_id", () => {

    if (

      !DB_SCHEMA.Participants.includes(
        "account_id"
      )

    ) {

      throw new Error(
        "Participants ขาด account_id"
      );

    }

  });

  console.log("==========================");

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log("TOTAL: " + (passed + failed));

  console.log("==========================");

  return {

    passed: passed,

    failed: failed,

    total: passed + failed

  };

}


// ============================================================
// END OF BackupManager.gs
// BUU LIBRARY QUEST
// ============================================================
