
// ============================================================
// BUU LIBRARY QUEST
// File: code.gs
// Version 2.2.0
// ADMIN ROUTER, SYSTEM SETTINGS & TRIGGERS
// ============================================================

// 1. STANDARD JSON RESPONSE

function createJsonResponse(
  success,
  message,
  data = null,
  error = null
) {
  return ContentService
    .createTextOutput(JSON.stringify({
      success: Boolean(success),
      message: String(message || ""),
      data: data,
      error: error ? String(error) : null
    }))
    .setMimeType(ContentService.MimeType.JSON);
}


// 2. ADMIN ACTION ROUTER


// ============================================================
// 2. ADMIN ACTION ROUTER
// ============================================================
function routeAction(action, token, payload) {
  action = String(action || "").trim();
  token = String(token || "");
  payload = payload || {};

  // PUBLIC SYSTEM ACTIONS
  if (action === "ping") {
    return {
      server_time: new Date().toISOString(),
      schema_version: SCHEMA_VERSION
    };
  }

  if (action === "adminLogin") {
    return adminLogin(payload);
  }

  if (action === "adminLogout") {
    return adminLogout(token);
  }

  if (action === "validateSession") {
    return validateAdminSession(token, true);
  }

  // PLAYER ACTIONS MUST USE API.gs
  const legacyPlayerActions = new Set([
    "checkPlayerName",
    "claimPlayerName",
    "playerAccount",
    "checkRoomPin",
    "joinRoom",
    "registerFreePlayer",
    "getPlayerStatus",
    "updateHeartbeat",
    "reconnectPlayer",
    "getPlayerProgress",
    "getSessionStatus",
    "getActiveSession",
    "getStageData",
    "getQuestions",
    "submitAnswer",
    "saveCheckpoint",
    "completeGame",
    "saveGameResult",
    "getLeaderboard",
    "getPlayerHistory",
    "submitReview",
    "startFreeGame",
    "submitFreeAnswer",
    "saveFreeAnswers",
    "finishFreeGame"
  ]);

  if (legacyPlayerActions.has(action)) {
    throw new Error(
      "คำขอนี้ต้องผ่านระบบตรวจสอบบัญชีผู้เล่นใน API.gs"
    );
  }

  // ADMIN PERMISSION
  checkAdminPermission(token, "ADMIN");

  const superAdminActions = new Set([
    "initializeDatabase",
    "updateSystemSettings",
    "exportBackupJSON",
    "validateBackupJSON",
    "restoreBackupJSON"
  ]);

  if (superAdminActions.has(action)) {
    checkAdminPermission(token, "SUPER_ADMIN");
  }

  switch (action) {
    // SYSTEM MANAGEMENT
    case "initializeDatabase":
      return initializeDatabase();

    case "getDashboardOverview":
      return getDashboardOverview(token);

    case "getSystemSettings":
      return getSystemSettings(token);

    case "updateSystemSettings":
      return updateSystemSettings(token, payload);

    // ROOM MANAGEMENT
    case "createRoom":
      return createRoom(token, payload);

    case "getRooms":
      return getRooms(token, payload);

    case "getRoomDetails":
      return getRoomDetails(token, payload);

    case "updateRoom":
      return updateRoom(token, payload);

    case "closeRoom":
      return closeRoom(token, payload);

    case "deleteRoom":
      return deleteRoom(token, payload);

    case "getRoomParticipants":
      return getRoomParticipants(token, payload);

    case "disqualifyParticipant":
      return disqualifyParticipant(token, payload);

    // ACTIVITY CONTROL
    case "createSession":
      return createSession(token, payload);

    case "startActivity":
      return startActivity(token, payload);

    case "pauseActivity":
      return pauseActivity(token, payload);

    case "resumeActivity":
      return resumeActivity(token, payload);

    case "cancelActivity":
      return cancelActivity(token, payload);

    // STAGE MANAGEMENT
    case "getAdminStages":
      return getAdminStages(token, payload);

    case "createStage":
      return createStage(token, payload);

    case "updateStage":
      return updateStage(token, payload);

    case "deleteStage":
      return deleteStage(token, payload);

    // QUESTION BANK MANAGEMENT
    case "getAdminQuestions":
      return getAdminQuestions(token, payload);

    case "addQuestion":
      return addQuestion(token, payload);

    case "updateQuestion":
      return updateQuestion(token, payload);

    case "deleteQuestion":
      return deleteQuestion(token, payload);

    case "toggleQuestion":
      return toggleQuestion(token, payload);

    case "reorderQuestions":
      return reorderQuestions(token, payload);

    case "resetDefaultQuestions":
      return resetDefaultQuestions(token, payload);

    // REPORTS & ANALYTICS
    case "getPrePostReport":
      return getPrePostReport(token, payload);

    case "getAdminLeaderboard":
      return getAdminLeaderboard(token, payload);

    case "getAdminPlayerHistory":
      return getAdminPlayerHistory(token, payload);

    case "resetLeaderboard":
      return resetLeaderboard(token, payload);

    case "toggleLeaderboardVisibility":
      return toggleLeaderboardVisibility(
        token,
        payload
      );

    case "exportReportCSV":
      return exportReportCSV(token, payload);

    case "exportPlayerCSV":
      return exportPlayerCSV(token, payload);

    case "getReviews":
      return getReviews(token, payload);

    // GOOGLE DRIVE ASSETS
    case "uploadAsset":
      return uploadAsset(token, payload);

    // BACKUP & RESTORE
    case "exportQuestionsJSON":
      return exportQuestionsJSON(token, payload);

    case "previewQuestionsImport":
      return previewQuestionsImport(token,payload);
    case "importQuestionsJSON":
      return importQuestionsJSON(token, payload);

    case "exportBackupJSON":
      return exportBackupJSON(token);

    case "validateBackupJSON":
      // คงระบบป้องกันเดิมไว้
      throw new Error(
        "ระบบตรวจสอบ Backup ยังไม่พร้อมใช้งาน"
      );

    case "restoreBackupJSON":
      return restoreBackupJSON(token, payload);

    // UNKNOWN ACTION
    default:
      throw new Error(
        "Unknown API action: " + action
      );
  }
}

// ============================================================
// 2.1 ADMIN PASSWORD RECOVERY ROUTER
// ============================================================
// Internal router สำหรับระบบกู้คืนรหัสผ่านเท่านั้น
// ไม่สร้าง Admin Session
// ไม่อนุญาตคำสั่งจัดการระบบอื่น
// ============================================================
function routeAdminRecoveryAction_(action, payload) {
  action = String(action || "").trim();

  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    payload = {};
  }

  // ตรวจสอบว่าเป็น Recovery Action ที่อนุญาตเท่านั้น
  if (!questAdminRecoveryActions_().has(action)) {
    throw new Error("Unknown recovery action");
  }

  // ตรวจสอบสถานะระบบกู้คืน
  assertAdminRecoveryEnabled_();

  switch (action) {
    // --------------------------------------------------------
    // REQUEST OTP
    // Auth.gs Section 31
    // --------------------------------------------------------
    case "requestAdminRecoveryOtp":
      // ไม่รับอีเมลผู้รับหรือ Admin ID จาก Client
      return requestAdminRecoveryOtp_({});

    // --------------------------------------------------------
    // VERIFY OTP
    // Auth.gs Section 32
    // --------------------------------------------------------
    case "verifyAdminRecoveryOtp":
      return verifyAdminRecoveryOtp_({
        request_id: payload.request_id,
        otp: payload.otp
      });

    // --------------------------------------------------------
    // RESET PASSWORD
    // Auth.gs Section 33
    // --------------------------------------------------------
    case "resetAdminRecoveryPassword":
      return resetAdminRecoveryPassword_({
        request_id: payload.request_id,
        reset_token: payload.reset_token,
        new_password: payload.new_password,
        confirm_password: payload.confirm_password
      });

    default:
      throw new Error("Unknown recovery action");
  }
}

// ============================================================
// END OF SECTION 2
// ============================================================


// ============================================================
// 3. ADMIN DASHBOARD OVERVIEW
// ============================================================

function getDashboardOverview(token) {

  checkAdminPermission(token, "ADMIN");

  const rooms =
    getSheetDataAsObjects("GameRooms");

  const participants =
    getSheetDataAsObjects("Participants");

  const sessions =
    getSheetDataAsObjects("RoomSessions");

  const attempts =
    getSheetDataAsObjects("GameAttempts");

  const logs =
    readSheetTailObjects_("ActivityLogs", 250);

  const activePlayers = participants.filter(p =>

    String(p.connection_status)
      .toUpperCase() === "ONLINE" &&

    String(p.eligibility_status)
      .toUpperCase() !== "DISQUALIFIED"

  ).length;

  const completedSessions = sessions.filter(s =>

    String(s.session_status)
      .toUpperCase() === "COMPLETED"

  ).length;

  const preMap = new Map();
  const postMap = new Map();

  attempts.forEach(a => {

    if (
      String(a.attempt_status)
        .toUpperCase() !== "COMPLETED"
    ) {
      return;
    }

    const key = JSON.stringify([
      String(a.room_id),
      String(a.participant_id)
    ]);

    const type =
      String(a.session_type).toUpperCase();

    if (type !== "PRE" && type !== "POST") {
      return;
    }

    const target =
      type === "PRE" ? preMap : postMap;

    const timestamp = new Date(
      a.completed_at || a.started_at || 0
    ).getTime();

    const previous = target.get(key);

    if (
      !previous ||
      timestamp >= previous.timestamp
    ) {
      target.set(key, {
        score: Number(a.score) || 0,
        timestamp: timestamp
      });
    }
  });

  let pairedCount = 0;
  let totalDiff = 0;

  postMap.forEach((post, key) => {

    const pre = preMap.get(key);

    if (pre) {
      pairedCount++;
      totalDiff += post.score - pre.score;
    }
  });

  const avgScoreGain = pairedCount > 0
    ? Math.round(
        totalDiff / pairedCount * 100
      ) / 100
    : 0;

  return {
    kpis: {
      total_rooms: rooms.length,
      active_players: activePlayers,
      completed_sessions: completedSessions,
      avg_score_gain: avgScoreGain
    },
    recent_logs: logs.slice(-25).reverse(),
    admin_login_logs: logs.filter(x => x.action === "ADMIN_LOGIN").slice(-100).reverse(),
    player_login_logs: logs.filter(x => x.action === "PLAYER_LOGIN").slice(-100).reverse()
  };
}


// ============================================================
// 4. GET SYSTEM SETTINGS
// ============================================================

function getSystemSettings(token) {

  checkAdminPermission(token, "ADMIN");

  return getSheetDataAsObjects(
    "SystemSettings"
  );
}


// ============================================================
// 5. UPDATE SYSTEM SETTINGS
// ============================================================

function updateSystemSettings(token, payload) {

  const session =
    checkAdminPermission(token, "SUPER_ADMIN");

  payload = payload || {};

  const updates = payload.settings || [];

  if (!Array.isArray(updates)) {
    throw new Error(
      "รูปแบบข้อมูลการตั้งค่าไม่ถูกต้อง"
    );
  }

  // Validate all entries before writing.

  const cleanUpdates = [];

  updates.forEach(item => {

    if (!item || !item.setting_key) {
      return;
    }

    const settingKey =
      String(item.setting_key).trim();

    if (
      !settingKey ||
      settingKey.toUpperCase() === "SCHEMA_VERSION"
    ) {
      return;
    }

    const settingValue =
      String(item.setting_value ?? "");

    if (
      /^[=+@-]/.test(settingKey) ||
      /^[=+@-]/.test(settingValue)
    ) {
      throw new Error(
        "ค่าการตั้งค่ามีอักขระที่ไม่อนุญาต"
      );
    }

    cleanUpdates.push({
      setting_key: settingKey,
      setting_value: settingValue
    });
  });

  const nowIso = new Date().toISOString();

  return withScriptLock(() => {

    cleanUpdates.forEach(item => {

      const updated = updateRowById(
        "SystemSettings",
        "setting_key",
        item.setting_key,
        {
          setting_value: item.setting_value,
          updated_at: nowIso
        }
      );

      if (!updated) {
        appendRowObject(
          "SystemSettings",
          {
            setting_key: item.setting_key,
            setting_value: item.setting_value,
            updated_at: nowIso
          }
        );
      }
    });

    logActivity(
      session.admin_id,
      "",
      "UPDATE_SETTINGS",
      "Updated system settings"
    );

    return getSheetDataAsObjects(
      "SystemSettings"
    );
  });
}


// ============================================================
// 6. SCHEDULED MAINTENANCE TRIGGER
// ============================================================

function scheduledMaintenanceTrigger() {

  withScriptLock(() => {

    const ss = getSpreadsheet();

    const sheet =
      ss.getSheetByName("Participants");

    if (!sheet || sheet.getLastRow() <= 1) {
      return;
    }

    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();

    const data = sheet.getRange(
      1,
      1,
      lastRow,
      lastCol
    ).getValues();

    const headers = data[0].map(String);

    const statusIdx =
      headers.indexOf("connection_status");

    const lastSeenIdx =
      headers.indexOf("last_seen");

    if (statusIdx < 0 || lastSeenIdx < 0) {
      return;
    }

    const nowMs = Date.now();
    const thresholdMs = 45 * 1000;

    let modified = false;

    for (let i = 1; i < data.length; i++) {

      const status =
        String(data[i][statusIdx]).toUpperCase();

      const lastSeen = data[i][lastSeenIdx];

      if (status !== "ONLINE" || !lastSeen) {
        continue;
      }

      const seenTime =
        new Date(lastSeen).getTime();

      if (
        Number.isFinite(seenTime) &&
        nowMs - seenTime > thresholdMs
      ) {
        data[i][statusIdx] = "OFFLINE";
        modified = true;
      }
    }

    if (modified) {

      const statuses = data
        .slice(1)
        .map(row => [row[statusIdx]]);

      sheet.getRange(
        2,
        statusIdx + 1,
        lastRow - 1,
        1
      ).setValues(statuses);

      if (typeof invalidateCache === "function") {
        invalidateCache(
          "SHEET_DATA_Participants"
        );
      }
    }
  });

  // Cleanup outside the Script Lock.

  if (
    typeof cleanupExpiredAdminSessions === "function"
  ) {
    cleanupExpiredAdminSessions();
  } else {
    console.warn(
      "Admin session cleanup function is missing"
    );
  }
}


// ============================================================
// 7. TEST RESULT HELPER
// ============================================================

function codePrintTestResult_(title, checks) {

  const names = Object.keys(checks);

  const missing = names.filter(
    name => !checks[name]
  );

  console.log(
    "========================================"
  );

  console.log(title);

  names.forEach(name => {

    if (checks[name]) {
      console.log("PASS: " + name);
    } else {
      console.error("MISSING: " + name);
    }
  });

  const result = {
    success: missing.length === 0,
    passed: names.length - missing.length,
    missing: missing.length,
    total: names.length,
    missing_functions: missing,
    checks: checks
  };

  console.log(
    "========================================"
  );

  console.log("PASSED: " + result.passed);
  console.log("MISSING: " + result.missing);
  console.log("TOTAL: " + result.total);

  console.log(
    "========================================"
  );

  return result;
}


// ============================================================
// 8. CHECK BACKEND FUNCTIONS
// ============================================================

function testBackendFunctions() {

  const checks = {

    doGet:
      typeof doGet === "function",

    doPost:
      typeof doPost === "function",

    getSpreadsheet:
      typeof getSpreadsheet === "function",

    getSheetDataAsObjects:
      typeof getSheetDataAsObjects === "function",

    appendRowObject:
      typeof appendRowObject === "function",

    updateRowById:
      typeof updateRowById === "function",

    withScriptLock:
      typeof withScriptLock === "function",

    adminLogin:
      typeof adminLogin === "function",

    adminLogout:
      typeof adminLogout === "function",

    validateAdminSession:
      typeof validateAdminSession === "function",

    checkAdminPermission:
      typeof checkAdminPermission === "function",

    hashPasscode:
      typeof hashPasscode === "function",

    logActivity:
      typeof logActivity === "function",

    cleanupExpiredAdminSessions:
      typeof cleanupExpiredAdminSessions === "function",

    verifyGooglePlayer:
      typeof verifyGooglePlayer_ === "function",

    playerAccountId:
      typeof playerAccountId_ === "function",

    upsertPlayerAccount:
      typeof upsertPlayerAccount_ === "function",

    normalizePlayerName:
      typeof normalizePlayerName_ === "function",

    registerFreePlayer:
      typeof registerFreePlayer === "function",

    getQuestions:
      typeof getQuestions === "function",

    submitAnswer:
      typeof submitAnswer === "function",

    completeGame:
      typeof completeGame === "function"
  };

  return codePrintTestResult_(
    "BUU LIBRARY QUEST BACKEND TEST",
    checks
  );
}


// ============================================================
// 9. TEST ADMIN STAGE & QUESTION MANAGEMENT
// ============================================================

function testAdminStageQuestionManagement() {

  const checks = {

    adminLogin:
      typeof adminLogin === "function",

    validateAdminSession:
      typeof validateAdminSession === "function",

    checkAdminPermission:
      typeof checkAdminPermission === "function",

    routeAction:
      typeof routeAction === "function",

    doGet:
      typeof doGet === "function",

    doPost:
      typeof doPost === "function",

    getSpreadsheet:
      typeof getSpreadsheet === "function",

    getSheetDataAsObjects:
      typeof getSheetDataAsObjects === "function",

    appendRowObject:
      typeof appendRowObject === "function",

    updateRowById:
      typeof updateRowById === "function",

    withScriptLock:
      typeof withScriptLock === "function",

    getAdminStages:
      typeof getAdminStages === "function",

    createStage:
      typeof createStage === "function",

    updateStage:
      typeof updateStage === "function",

    deleteStage:
      typeof deleteStage === "function",

    getAdminQuestions:
      typeof getAdminQuestions === "function",

    addQuestion:
      typeof addQuestion === "function",

    updateQuestion:
      typeof updateQuestion === "function",

    deleteQuestion:
      typeof deleteQuestion === "function",

    toggleQuestion:
      typeof toggleQuestion === "function",

    reorderQuestions:
      typeof reorderQuestions === "function",

    resetDefaultQuestions:
      typeof resetDefaultQuestions === "function",

    uploadAsset:
      typeof uploadAsset === "function",

    ensureDriveFolderStructure:
      typeof ensureDriveFolderStructure === "function",

    exportQuestionsJSON:
      typeof exportQuestionsJSON === "function",

    importQuestionsJSON:
      typeof importQuestionsJSON === "function"
  };

  return codePrintTestResult_(
    "ADMIN STAGE & QUESTION MANAGEMENT TEST",
    checks
  );
}


// ============================================================
// 10. TEST ADMIN REPORT MANAGEMENT
// ============================================================

function testAdminReportManagement() {

  const checks = {

    getPrePostReport:
      typeof getPrePostReport === "function",

    getLeaderboard:
      typeof getLeaderboard === "function",

    getAdminLeaderboard:
      typeof getAdminLeaderboard === "function",

    getPlayerHistory:
      typeof getPlayerHistory === "function",

    getAdminPlayerHistory:
      typeof getAdminPlayerHistory === "function",

    resetLeaderboard:
      typeof resetLeaderboard === "function",

    toggleLeaderboardVisibility:
      typeof toggleLeaderboardVisibility === "function",

    exportReportCSV:
      typeof exportReportCSV === "function",

    exportPlayerCSV:
      typeof exportPlayerCSV === "function",

    submitReview:
      typeof submitReview === "function",

    getReviews:
      typeof getReviews === "function"
  };

  return codePrintTestResult_(
    "ADMIN REPORT MANAGEMENT TEST",
    checks
  );
}


// ============================================================
// 11. TEST ADMIN ROUTER COVERAGE
// ============================================================

function testAdminRouterCoverage() {

  if (typeof questAdminActions_ !== "function") {
    throw new Error(
      "กรุณาอัปเดต API.gs เป็น Version 2.1.0"
    );
  }

  const allowed = questAdminActions_();

  const source = routeAction.toString();

  const publicActions = new Set([
    "ping",
    "adminLogin",
    "adminLogout",
    "validateSession"
  ]);

  const checks = {};

  allowed.forEach(action => {

    if (publicActions.has(action)) {

      checks[action] =
        source.includes(
          'action === "' + action + '"'
        );

    } else {

      checks[action] =
        source.includes(
          'case "' + action + '":'
        );
    }
  });

  return codePrintTestResult_(
    "ADMIN ROUTER COVERAGE TEST",
    checks
  );
}


// ============================================================
// 12. TEST BACKUP FUNCTIONS
// ============================================================

function testAdminBackupManagement() {

  const checks = {

    exportQuestionsJSON:
      typeof exportQuestionsJSON === "function",

    importQuestionsJSON:
      typeof importQuestionsJSON === "function",

    exportBackupJSON:
      typeof exportBackupJSON === "function",

    validateBackupJSON:
      typeof validateBackupJSON === "function",

    restoreBackupJSON:
      typeof restoreBackupJSON === "function"
  };

  return codePrintTestResult_(
    "ADMIN BACKUP MANAGEMENT TEST",
    checks
  );
}


// ============================================================
// 13. RUN ALL CODE.GS TESTS
// ============================================================

function testAllCodeGS() {

  const results = [
    testBackendFunctions(),
    testAdminStageQuestionManagement(),
    testAdminReportManagement(),
    testAdminRouterCoverage(),
    testAdminBackupManagement()
  ];

  const passed = results.reduce(
    (sum, result) => sum + result.passed,
    0
  );

  const missing = results.reduce(
    (sum, result) => sum + result.missing,
    0
  );

  const total = results.reduce(
    (sum, result) => sum + result.total,
    0
  );

  const result = {
    success: missing === 0,
    passed: passed,
    missing: missing,
    total: total,
    results: results
  };

  console.log(
    "========================================"
  );

  console.log(
    "BUU LIBRARY QUEST — ALL CODE.GS TESTS"
  );

  console.log("PASSED: " + passed);
  console.log("MISSING: " + missing);
  console.log("TOTAL: " + total);

  console.log(
    "========================================"
  );

  return result;
}


// ============================================================
// END OF code.gs
// VERSION 2.2.0
// ============================================================

