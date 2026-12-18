
// ============================================================
// BUU LIBRARY QUEST API
// File: API.gs
// Version 2.1.0
// Google Login / Free Play / Room Code / Admin API
// ============================================================


// ============================================================
// 1. GET API
// ============================================================

function doGet(e) {

  const p = (e && e.parameter) || {};

  const action = String(
    p.action ||
    ((p.mode === "health" || p.api === "1") ? "health" : "")
  ).trim();

  try {

    let data;

    switch (action) {

      case "health": {

        const db = getSpreadsheet();

        const required = [
          "Admins",
          "GameRooms",
          "Participants",
          "Stages",
          "Questions",
          "RoomSessions",
          "GameAttempts",
          "Answers",
          "Reviews",
          "Leaderboards",
          "PlayerCheckpoints",
          "ActivityLogs",
          "SystemSettings",
          "QuestionSnapshots",
          "SessionParticipants",
          "PlayerAccounts"
        ];

        const missing = required.filter(
          name => !db.getSheetByName(name)
        );

        if (missing.length > 0) {

          throw new Error(
            "Database not initialized: " +
            missing.join(", ")
          );

        }

        data = {
          status: "ok",
          database_ready: true,
          authentication: "google",
          api_version: "2.1.0",
          total_tables: required.length
        };

        break;
      }


      case "checkPlayerName":
      case "claimPlayerName":

        throw new Error(
          "ระบบเข้าสู่เกมด้วยอุปกรณ์ถูกยกเลิกแล้ว กรุณาเข้าสู่ระบบด้วย Google"
        );


      case "getStages":

        data = getSheetDataAsObjects("Stages")
          .filter(s =>
            String(s.status).toUpperCase() === "ACTIVE"
          );

        break;


      case "getQuestions": {

        const activeStages = new Set(

          getSheetDataAsObjects("Stages")

            .filter(s =>
              String(s.status).toUpperCase() === "ACTIVE"
            )

            .map(s => String(s.stage_id))
        );

        data = (contentJsonMode_() ? contentGetQuestions_() : getSheetDataAsObjects("Questions"))

          .filter(q =>

            activeStages.has(String(q.stage_id)) &&

            (
              !p.stage_id ||
              String(q.stage_id) === String(p.stage_id)
            ) &&

            String(q.is_active).toUpperCase() === "TRUE"
          )

          .sort((a, b) =>
            Number(a.sort_order) - Number(b.sort_order)
          )

          .map(q => ({

            question_id: q.question_id,

            stage_id: q.stage_id,

            question_text: q.question_text,

            option_a: q.option_a,

            option_b: q.option_b,

            option_c: q.option_c,

            option_d: q.option_d,

            score: Number(q.score) || 0,

            image_url: q.image_url || ""

          }));

        break;
      }


      case "getLeaderboard":

        data = getLeaderboard({

          stage_id: p.stage_id || "",

          room_id: p.room_id || "",

          activity_type: p.activity_type || "",

          limit: p.limit || 100,

          include_hidden: false

        });

        break;


      default:

        throw new Error("Unknown API action");

    }

    return questJsonResponse_({

      success: true,

      data: data

    });

  } catch (err) {

    console.error(String(err.message || err));

    return questJsonResponse_({

      success: false,

      message: String(err.message || err)

    });

  }

}


// ============================================================
// 2. ADMIN ACTION ALLOWLIST
// ============================================================


// ============================================================
// 2. ADMIN ACTION ALLOWLIST
// ============================================================
function questAdminActions_() {
  return new Set([
    // SYSTEM & AUTHENTICATION
    "ping",
    "adminLogin",
    "adminLogout",
    "validateSession",
    "initializeDatabase",
    "getDashboardOverview",
    "getSystemSettings",
    "updateSystemSettings",

    // ROOM MANAGEMENT
    "createRoom",
    "getRooms",
    "getRoomDetails",
    "updateRoom",
    "closeRoom",
    "deleteRoom",
    "getRoomParticipants",
    "disqualifyParticipant",

    // ACTIVITY CONTROL
    "createSession",
    "startActivity",
    "pauseActivity",
    "resumeActivity",
    "cancelActivity",

    // STAGE MANAGEMENT
    "getAdminStages",
    "createStage",
    "updateStage",
    "deleteStage",

    // QUESTION BANK
    "getAdminQuestions",
    "addQuestion",
    "updateQuestion",
    "deleteQuestion",
    "toggleQuestion",
    "reorderQuestions",
    "resetDefaultQuestions",

    // REPORTS & ANALYTICS
    "getPrePostReport",
    "getAdminLeaderboard",
    "getAdminPlayerHistory",
    "resetLeaderboard",
    "toggleLeaderboardVisibility",
    "exportReportCSV",
    "exportPlayerCSV",
    "getReviews",

    // GOOGLE DRIVE
    "uploadAsset",

    // BACKUP & RESTORE
    "exportQuestionsJSON",
    "importQuestionsJSON",
    "previewQuestionsImport",
    "exportBackupJSON",
    "validateBackupJSON",
    "restoreBackupJSON"
  ]);
}

// ============================================================
// 2.1 ADMIN RECOVERY ACTION ALLOWLIST
// ============================================================
// Public POST API สำหรับกู้คืนรหัสผ่านเท่านั้น
// ไม่ให้สิทธิ์เข้าถึงระบบจัดการแอดมิน
// ============================================================
function questAdminRecoveryActions_() {
  return new Set([
    "requestAdminRecoveryOtp",
    "verifyAdminRecoveryOtp",
    "resetAdminRecoveryPassword"
  ]);
}

// ============================================================
// 2.2 ADMIN RECOVERY SAFE ERROR RESPONSE
// ============================================================
function questAdminRecoveryError_(error) {
  const message = String(
    error && error.message ? error.message : ""
  );

  const allowedMessages = new Set([
    "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน",
    "ขอ OTP ครบจำนวนที่กำหนดแล้ว กรุณาลองใหม่ภายหลัง",
    "ไม่สามารถส่ง OTP ได้ กรุณาลองใหม่ภายหลัง",
    "OTP หมดอายุระหว่างดำเนินการ กรุณาขอใหม่",
    "คำขอกู้คืนรหัสผ่านไม่ถูกต้อง",
    "ไม่พบคำขอ OTP หรือคำขอถูกยกเลิกแล้ว",
    "กรอก OTP ผิดครบจำนวนที่กำหนด กรุณาขอ OTP ใหม่",
    "OTP ไม่สามารถใช้งานได้ กรุณาขอ OTP ใหม่",
    "OTP หมดอายุแล้ว กรุณาขอ OTP ใหม่",
    "คำขอไม่สามารถใช้งานได้ กรุณาขอ OTP ใหม่",
    "กรอก OTP ผิดครบ 5 ครั้ง กรุณาขอ OTP ใหม่",
    "กรุณากรอกรหัสผ่านใหม่",
    "รหัสผ่านต้องไม่มีช่องว่างที่ต้นหรือท้าย",
    "รหัสผ่านต้องมีอย่างน้อย 12 ตัวอักษร",
    "รหัสผ่านต้องไม่เกิน 128 ตัวอักษร",
    "รหัสผ่านมีอักขระที่ไม่สามารถใช้งานได้",
    "รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน",
    "คำขอตั้งรหัสผ่านใหม่ไม่ถูกต้อง",
    "กรุณายืนยัน OTP ก่อนตั้งรหัสผ่านใหม่",
    "การยืนยันหมดอายุแล้ว กรุณาขอ OTP ใหม่",
    "การตั้งค่าความปลอดภัยเปลี่ยนแปลง กรุณาขอ OTP ใหม่",
    "Reset Token ไม่ถูกต้อง",
    "รหัสผ่านใหม่ต้องแตกต่างจากรหัสผ่านเดิม",
    "การยืนยันหมดอายุ กรุณาขอ OTP ใหม่",
    "ไม่สามารถยืนยันผลการบันทึกได้ กรุณาติดต่อผู้ดูแลระบบ"
  ]);

  if (allowedMessages.has(message)) {
    return message;
  }

  if (
    /^กรุณารออีก [0-9]{1,3} วินาที ก่อนขอ OTP ใหม่$/
      .test(message) ||
    /^OTP ไม่ถูกต้อง สามารถลองได้อีก [1-4] ครั้ง$/
      .test(message)
  ) {
    return message;
  }

  // ไม่เปิดเผย Internal Error หรือข้อมูลความปลอดภัย
  return "ระบบกู้คืนรหัสผ่านไม่สามารถดำเนินการได้ กรุณาลองใหม่ภายหลัง";
}

// ============================================================
// 2.3 ADMIN RECOVERY API HANDLER
// ============================================================
function questHandleAdminRecovery_(action, payload) {
  try {
    if (!questAdminRecoveryActions_().has(action)) {
      throw new Error("Unknown recovery action");
    }

    const result = routeAdminRecoveryAction_(
      action,
      payload
    );

    if (!result || result.success !== true) {
      throw new Error("RECOVERY_INVALID_RESPONSE");
    }

    // ส่งเฉพาะข้อมูลที่ Frontend ต้องใช้
    let data;

    switch (action) {
      case "requestAdminRecoveryOtp":
        data = {
          success: true,
          request_id: result.request_id,
          expires_at: result.expires_at,
          expires_in: result.expires_in,
          resend_after: result.resend_after
        };
        break;

      case "verifyAdminRecoveryOtp":
        data = {
          success: true,
          verified: true,
          request_id: result.request_id,
          reset_token: result.reset_token,
          expires_at: result.expires_at,
          expires_in: result.expires_in
        };
        break;

      case "resetAdminRecoveryPassword":
        data = {
          success: true,
          password_reset: true
        };
        break;

      default:
        throw new Error("Unknown recovery action");
    }

    return createJsonResponse(
      true,
      result.message || "Success",
      data,
      null
    );

  } catch (error) {
    // ไม่บันทึก Payload, OTP, Password หรือ Reset Token
    console.warn(
      "ADMIN_RECOVERY_REQUEST_FAILED: " + action
    );

    return createJsonResponse(
      false,
      questAdminRecoveryError_(error),
      null,
      "RECOVERY_FAILED"
    );
  }
}



// ============================================================
// 3. PLAYER ACTION ALLOWLIST
// ============================================================

function questPlayerActions_() {

  return new Set([

    "playerAccount",
    "recordPlayerLogin",

    // FREE PLAY

    "startFreeGame",
    "submitFreeAnswer",
    "saveFreeAnswers",
    "finishFreeGame",
    "cancelFreeGame",

    // ROOM CODE

    "checkRoomPin",
    "joinRoom",
    "getPlayerStatus",
    "getLobbySnapshot",
    "updateHeartbeat",
    "reconnectPlayer",
    "getPlayerProgress",

    // SESSION

    "getSessionStatus",
    "getActiveSession",
    "getStageData",

    // GAMEPLAY

    "getQuestions",
    "submitAnswer",
    "saveCheckpoint",
    "completeGame",
    "saveGameResult",

    // HISTORY & REVIEW

    "getPlayerHistory",
    "submitReview"

  ]);

}


// ============================================================
// 4. POST API
// ============================================================


// ============================================================
// 4. POST API
// ============================================================
function doPost(e) {
  perfRequestStart_();
  let perfOk = false;

  try {
    // --------------------------------------------------------
    // 4.1 Validate request
    // --------------------------------------------------------
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("ไม่พบข้อมูลที่ส่งมา");
    }

    const request = JSON.parse(e.postData.contents);

    if (
      !request ||
      typeof request !== "object" ||
      Array.isArray(request)
    ) {
      throw new Error("Invalid request body");
    }

    const action = String(request.action || "").trim();
    perfArm_(action);

    const payload =
      request.payload &&
      typeof request.payload === "object" &&
      !Array.isArray(request.payload)
        ? request.payload
        : {};

    const p = {
      ...payload,
      ...request,
      action: action
    };

    // --------------------------------------------------------
    // 4.1.1 Admin Password Recovery API
    // --------------------------------------------------------
    // ต้องตรวจสอบก่อน Admin Session และ Firebase Token
    // เพราะผู้ที่ลืมรหัสผ่านยังไม่สามารถ Login ได้
    // --------------------------------------------------------
    if (questAdminRecoveryActions_().has(action)) {
      return questHandleAdminRecovery_(
        action,
        p
      );
    }

    // --------------------------------------------------------
    // 4.2 Admin API
    // --------------------------------------------------------
    const adminActions = questAdminActions_();

    if (adminActions.has(action)) {
      const token = String(p.token || "");

      const authActions = [
        "ping",
        "adminLogin",
        "adminLogout",
        "validateSession"
      ];

      if (!authActions.includes(action)) {
        checkAdminPermission(token, "ADMIN");
      }

      // SUPER_ADMIN ONLY
      const superAdminActions = [
        "initializeDatabase",
        "updateSystemSettings",
        "exportBackupJSON",
        "validateBackupJSON",
        "restoreBackupJSON"
      ];

      if (superAdminActions.includes(action)) {
        checkAdminPermission(token, "SUPER_ADMIN");
      }

      const result = routeAction(action, token, p);
      if (["createRoom","updateRoom","closeRoom","deleteRoom","disqualifyParticipant","createSession","startActivity","pauseActivity","resumeActivity","cancelActivity"].includes(action)) hybridPublishLobbySignal_();

      return createJsonResponse(
        true,
        "Success",
        result,
        null
      );
    }

    // --------------------------------------------------------
    // 4.3 Disable legacy device authentication
    // --------------------------------------------------------

    if (

      action === "checkPlayerName" ||

      action === "claimPlayerName"

    ) {

      throw new Error(
        "กรุณาเข้าสู่ระบบด้วยบัญชี Google"
      );

    }


    // --------------------------------------------------------
    // 4.4 Allowed player actions
    // --------------------------------------------------------

    const playerActions = questPlayerActions_();

    if (!playerActions.has(action)) {

      throw new Error(
        "Unknown or disabled API action"
      );

    }


    // --------------------------------------------------------
    // 4.5 Verify Firebase Google Token
    // --------------------------------------------------------

    const identity = verifyGooglePlayer_(
      p.player_token
    );


    // --------------------------------------------------------
    // 4.6 Create or update player account
    // --------------------------------------------------------

    if (action === "recordPlayerLogin") {
      logActivity("", identity.account_id, "PLAYER_LOGIN", "Google login");
      return questJsonResponse_({success:true,data:{recorded:true}});
    }
    if (action === "playerAccount") {

      const account = upsertPlayerAccount_(

        identity,

        p.player_name

      );

      return questJsonResponse_({

        success: true,

        data: account

      });

    }


    // --------------------------------------------------------
    // 4.7 Verify active player account
    // --------------------------------------------------------

    const account = sheetRowById_(

      "PlayerAccounts",

      "account_id",

      identity.account_id

    );

    if (

      !account ||

      String(account.firebase_uid) !==
        String(identity.firebase_uid) ||

      String(account.status).toUpperCase() !== "ACTIVE"

    ) {

      throw new Error(
        "กรุณาสร้างบัญชีผู้เล่นและตั้งชื่อเล่นก่อนเริ่มเกม"
      );

    }


    // --------------------------------------------------------
    // 4.8 Trusted player payload
    // --------------------------------------------------------

    const safePayload = {

      ...p,

      account_id: identity.account_id,

      firebase_uid: identity.firebase_uid,

      player_name: account.player_name

    };

    // ไม่ใช้ข้อมูลระบุตัวตนจากอุปกรณ์
    // ไม่รับสิทธิ์ Admin จากข้อมูลผู้เล่น

    [

      "player_token",
      "token",
      "payload",

      "device_id",
      "deviceId",

      "ip_address",
      "ipAddress",
      "ip",

      "admin_id",
      "admin_token",
      "admin_session",
      "session_token",
      "role",

      "include_hidden"

    ].forEach(key => {

      delete safePayload[key];

    });

    let data;


    // --------------------------------------------------------
    // 4.9 Player action router
    // --------------------------------------------------------

    switch (action) {


      // ======================================================
      // FREE PLAY
      // ======================================================

      case "startFreeGame": {

        const perfHandlerStarted = Date.now();

        const stageId = String(
          p.stage_id || ""
        ).trim();

        if (!stageId) {

          throw new Error("กรุณาเลือกด่าน");

        }

        data = withScriptLock(() => {

          const reg = registerFreePlayer({

            account_id: identity.account_id,

            firebase_uid: identity.firebase_uid,

            player_name: account.player_name,

            stage_id: stageId

          });

          const restartAttemptId = String(
            p.restart_attempt_id || ""
          ).trim();

          if (restartAttemptId) {
            const previous = findObjectById_(
              "GameAttempts",
              "attempt_id",
              restartAttemptId
            );
            if (
              previous &&
              String(previous.participant_id) === String(identity.account_id) &&
              String(previous.room_id) === "FREE_PLAY" &&
              String(previous.session_type) === "FREE" &&
              String(previous.attempt_status) === "IN_PROGRESS"
            ) {
              updateRowById("GameAttempts", "attempt_id", restartAttemptId, {
                attempt_status: "CANCELLED",
                completed_at: new Date().toISOString()
              });
              SpreadsheetApp.flush();
            }
          }

          const game = getQuestions({

            account_id: identity.account_id,

            firebase_uid: identity.firebase_uid,

            participant_id:
              reg.participant.participant_id,

            player_name: account.player_name,

            room_id: "FREE_PLAY",

            session_id: "",

            stage_id: stageId

          });

          if (

            !game ||

            !Array.isArray(game.questions) ||

            !game.questions.length

          ) {

            throw new Error("ไม่มีคำถามในด่าน");

          }

          return {

            ...questSanitizeGameQuestions_(game),

            participant: reg.participant,

            stage: reg.stage,

            server_time: new Date().toISOString()

          };

        });

        perfMark_("handler", {
          fn: "startFreeGame",
          ms: Date.now() - perfHandlerStarted
        });

        break;
      }


      case "submitFreeAnswer": {

        const perfHandlerStarted = Date.now();

        data = submitAnswer({
          require_free_mode: true,

          ...safePayload,

          account_id: identity.account_id,

          participant_id: identity.account_id,

          room_id: "FREE_PLAY"

        });

        perfMark_("handler", {
          fn: "submitFreeAnswer",
          ms: Date.now() - perfHandlerStarted
        });

        break;
      }


      case "saveFreeAnswers": {

        const perfHandlerStarted = Date.now();

        const incoming = Array.isArray(p.answers)
          ? p.answers
          : [];

        if (!incoming.length || incoming.length > 20) {

          throw new Error("ข้อมูลคำตอบไม่ถูกต้อง");

        }

        // ตรวจทั้งชุดในหน่วยความจำ แล้วเขียนคำตอบครั้งเดียว
        // คำตอบซ้ำถือว่าบันทึกแล้ว ไม่บวกคะแนนซ้ำ

        data = saveFreeAnswersBatch_({

          attempt_id: safePayload.attempt_id,

          participant_id: identity.account_id,

          account_id: identity.account_id,

          firebase_uid: identity.firebase_uid,

          room_id: "FREE_PLAY",

          session_id: "",

          stage_id: safePayload.stage_id,

          session_type: "FREE",

          answers: incoming

        });

        perfMark_("handler", {
          fn: "saveFreeAnswers",
          ms: Date.now() - perfHandlerStarted
        });

        break;
      }


      case "cancelFreeGame": {
        data = withScriptLock(() => {
          const attempt = gameAttemptOwner_({
            ...safePayload,
            account_id: identity.account_id,
            participant_id: safePayload.participant_id || identity.account_id,
            room_id: safePayload.room_id || "FREE_PLAY"
          });
          if (
            String(attempt.room_id) !== "FREE_PLAY" ||
            String(attempt.session_type) !== "FREE" ||
            String(attempt.session_id || "") !== ""
          ) {
            throw new Error("ไม่ใช่รอบการเล่น Free Play");
          }
          if (attempt.attempt_status === "CANCELLED") return {attempt_status:"CANCELLED"};
          if (attempt.attempt_status !== "IN_PROGRESS") throw new Error("Attempt already ended");
          const updated = updateRowById("GameAttempts", "attempt_id", attempt.attempt_id, {attempt_status:"CANCELLED", completed_at:new Date().toISOString()});
          if (!updated) throw new Error("ATTEMPT_UPDATE_FAILED");
          return {attempt_status:"CANCELLED"};
        });
        break;
      }
      case "finishFreeGame": {

        const incoming = Array.isArray(p.answers)
          ? p.answers
          : [];

        if (incoming.length > 40) {
          throw new Error("ข้อมูลคำตอบไม่ถูกต้อง");
        }

        data = withScriptLock(() => {

          let gradedAnswers = null;

          if (incoming.length) {

            const batch = saveFreeAnswersBatch_({

              attempt_id: safePayload.attempt_id,

              participant_id: identity.account_id,

              account_id: identity.account_id,

              firebase_uid: identity.firebase_uid,

              room_id: "FREE_PLAY",

              session_id: "",

              stage_id: safePayload.stage_id,

              session_type: "FREE",

              answers: incoming

            });

            gradedAnswers = batch.allAnswers;

          }

          const attempt = gameAttemptOwner_({

            ...safePayload,

            room_id: "FREE_PLAY",

            participant_id: identity.account_id

          });

          if (

            String(attempt.room_id) !== "FREE_PLAY" ||

            String(attempt.session_type) !== "FREE" ||

            String(attempt.session_id || "") !== ""

          ) {

            throw new Error(
              "ไม่ใช่รอบการเล่น Free Play"
            );

          }

          const finishPayload = questFinishPayload_(

            p,

            attempt

          );

          return completeGame({

            ...finishPayload,

            account_id: identity.account_id,

            firebase_uid: identity.firebase_uid,

            participant_id: attempt.participant_id,

            attempt_id: attempt.attempt_id,

            room_id: "FREE_PLAY",

            graded_answers: gradedAnswers

          });

        });

        break;
      }


      // ======================================================
      // ROOM CODE
      // ======================================================

      case "checkRoomPin": {

        const pin = String(

          p.room_pin || p.pin || ""

        ).trim();

        if (!/^\d{4,6}$/.test(pin)) {

          throw new Error(
            "รหัสห้องต้องเป็นตัวเลข 4–6 หลัก"
          );

        }

        data = checkRoomPin({

          room_pin: pin,

          pin: pin

        });

        break;
      }


      case "joinRoom": {

        const pin = String(

          p.room_pin || p.pin || ""

        ).trim();

        if (!/^\d{4,6}$/.test(pin)) {

          throw new Error(
            "รหัสห้องต้องเป็นตัวเลข 4–6 หลัก"
          );

        }

        data = joinRoom({

          account_id: identity.account_id,

          firebase_uid: identity.firebase_uid,

          player_name: account.player_name,

          room_id: String(
            p.room_id || ""
          ).trim(),

          room_pin: pin,

          pin: pin

        });

        if (typeof hybridPublishLobbySignal_ === "function") {
          hybridPublishLobbySignal_();
        }

        break;
      }


      case "getLobbySnapshot":
        requireRoomOwner_(safePayload);
        data = hybridLobbySnapshot_(safePayload);
        break;

      case "getPlayerStatus":

        requireRoomOwner_(safePayload);

        data = getPlayerStatus(safePayload);

        break;


      case "updateHeartbeat":

        requireRoomOwner_(safePayload);

        data = updateHeartbeat(safePayload);

        break;


      case "reconnectPlayer":

        requireRoomOwner_(safePayload);

        data = reconnectPlayer(safePayload);

        break;


      case "getPlayerProgress":

        requireRoomOwner_(safePayload);

        data = getPlayerProgress(safePayload);

        break;


      // ======================================================
      // PRE-TEST / POST-TEST
      // ======================================================

      case "getSessionStatus": {
        const perfHandlerStarted = Date.now();

        data = getSessionStatus(safePayload);

        perfMark_("handler", {
          fn: "getSessionStatus",
          ms: Date.now() - perfHandlerStarted
        });

        break;
      }


      case "getActiveSession":

        requireRoomOwner_(safePayload);

        data = getActiveSession(safePayload);

        break;


      case "getStageData": {
        const perfHandlerStarted = Date.now();

        const stageId = String(
          p.stage_id || ""
        ).trim();

        if (!stageId) {

          throw new Error("ไม่พบ Stage ID");

        }

        data = getStageData({

          stage_id: stageId

        });

        perfMark_("handler", {
          fn: "getStageData",
          ms: Date.now() - perfHandlerStarted
        });

        break;
      }


      // ======================================================
      // GAMEPLAY
      // ======================================================

      case "getQuestions":

        gamePlayer_(safePayload);

        data = questSanitizeGameQuestions_(

          getQuestions(safePayload)

        );

        break;


      case "submitAnswer": {

        const perfHandlerStarted = Date.now();

        data = submitAnswer({

          ...safePayload,

          account_id: identity.account_id

        });

        perfMark_("handler", {
          fn: "submitAnswer",
          ms: Date.now() - perfHandlerStarted
        });

        break;
      }


      case "saveCheckpoint":
        data = {
          stored: "client",
          attempt_id: String(safePayload.attempt_id || "")
        };
        break;


      case "completeGame":
      case "saveGameResult": {

        const incoming = Array.isArray(p.answers)
          ? p.answers
          : [];

        if (incoming.length > 80) {
          throw new Error("ข้อมูลคำตอบไม่ถูกต้อง");
        }

        data = withScriptLock(() => {

          const opened = gameAttemptOwner_(
            safePayload
          );

          const assessment = ["PRE", "POST"].includes(
            String(opened.session_type || "").toUpperCase()
          );

          let gradedAnswers = null;

          if (assessment && incoming.length) {

            const batch = saveAssessmentAnswersBatch_({

              attempt_id: opened.attempt_id,

              participant_id: opened.participant_id,

              account_id: identity.account_id,

              firebase_uid: identity.firebase_uid,

              room_id: opened.room_id,

              session_id: opened.session_id,

              stage_id: opened.stage_id,

              session_type: opened.session_type,

              answers: incoming

            });

            gradedAnswers = batch.allAnswers;

          }

          const attempt = gameAttemptOwner_(
            safePayload
          );

          const finishPayload = questFinishPayload_(

            p,

            attempt

          );

          return completeGame({

            ...finishPayload,

            account_id: identity.account_id,

            firebase_uid: identity.firebase_uid,

            attempt_id: attempt.attempt_id,

            participant_id: attempt.participant_id,

            room_id: attempt.room_id,

            graded_answers: gradedAnswers

          });

        });

        break;
      }


      // ======================================================
      // PLAYER HISTORY
      // ======================================================

      case "getPlayerHistory":

        data = getPlayerHistory({

          ...safePayload,

          account_id: identity.account_id,

          firebase_uid: identity.firebase_uid,

          player_token: p.player_token

        });

        break;


      // ======================================================
      // PLAYER REVIEW
      // ======================================================

      case "submitReview":

        data = submitReviewVerified_({

          ...safePayload,

          account_id: identity.account_id,

          firebase_uid: identity.firebase_uid,

          player_token: p.player_token

        }, identity);

        break;


      default:

        throw new Error("Unknown API action");

    }


    // --------------------------------------------------------
    // 4.10 Success response
    // --------------------------------------------------------

    perfOk = true;

    return questJsonResponse_({

      success: true,

      data: data

    });

  } catch (err) {


    // --------------------------------------------------------
    // 4.11 Error response
    // --------------------------------------------------------

    console.error(String(err.message || err));

    return questJsonResponse_({

      success: false,

      message: String(err.message || err)

    });

  } finally {

    perfRequestFinish_(perfOk);

  }

}


// ============================================================
// 5. JSON RESPONSE
// ============================================================

function questJsonResponse_(data) {

  return ContentService

    .createTextOutput(JSON.stringify(data))

    .setMimeType(ContentService.MimeType.JSON);

}


// ============================================================
// 6. SANITIZE GAME QUESTIONS
// Free Play ส่งเฉลยมากับข้อสอบ
// ห้อง PRE/POST ยังไม่ส่งเฉลย
// ============================================================

function questSanitizeGameQuestions_(game) {

  if (

    !game ||

    typeof game !== "object" ||

    !Array.isArray(game.questions)

  ) {

    throw new Error(
      "รูปแบบข้อมูลคำถามไม่ถูกต้อง"
    );

  }

  const attempt = game.attempt || {};

  const freePlay =

    String(attempt.room_id) === "FREE_PLAY" &&

    String(attempt.session_type) === "FREE" &&

    String(attempt.session_id || "") === "";

  const questions = game.questions.map(q => {

    const row = {

      question_id: q.question_id,

      stage_id: q.stage_id,

      question_text: q.question_text,

      option_a: q.option_a,

      option_b: q.option_b,

      option_c: q.option_c,

      option_d: q.option_d,

      score: Number(q.score) || 0,

      image_url: q.image_url || "",

      sort_order: Number(q.sort_order) || 0

    };

    if (freePlay) {

      row.correct_answer = String(
        q.correct_answer || ""
      ).trim().toUpperCase();

      row.explanation = String(
        q.explanation || ""
      );

    }

    return row;

  });

  return {

    attempt: game.attempt,

    questions: questions,

    stage: game.stage,

    session: game.session,

    participant: game.participant,

    server_time: game.server_time,

    answered_question_ids: Array.isArray(game.answered_question_ids)
      ? game.answered_question_ids
      : []

  };

}


// ============================================================
// 7. FINISH GAME PAYLOAD
// ใช้จำนวนหัวใจจาก Backend
// ไม่รับคะแนนหรือดาวจาก Client
// ============================================================

function questFinishPayload_(payload, attempt) {

  payload = payload || {};

  if (!attempt || !attempt.attempt_id) {

    throw new Error("ไม่พบรอบการเล่น");

  }

  const requestedStatus = String(

    payload.attempt_status || "COMPLETED"

  ).trim().toUpperCase();

  if (

    !["COMPLETED", "GAME_OVER"]

      .includes(requestedStatus)

  ) {

    throw new Error(
      "สถานะสิ้นสุดเกมไม่ถูกต้อง"
    );

  }

  const rawHearts = attempt.hearts_remaining;

  if (

    rawHearts === "" ||

    rawHearts === null ||

    rawHearts === undefined

  ) {

    throw new Error(
      "ไม่พบข้อมูลหัวใจของรอบการเล่น"
    );

  }

  const hearts = Number(rawHearts);

  if (

    !Number.isInteger(hearts) ||

    hearts < 0 ||

    hearts > 5

  ) {

    throw new Error(
      "ข้อมูลหัวใจใน Backend ไม่ถูกต้อง"
    );

  }

  const hinted = Number(payload.elapsed_seconds);

  return {

    attempt_status:

      hearts === 0 || requestedStatus === "GAME_OVER"

        ? "GAME_OVER"

        : "COMPLETED",

    hearts_remaining: hearts,

    elapsed_seconds:
      Number.isFinite(hinted) && hinted >= 1 && hinted <= 12 * 3600
        ? Math.round(hinted)
        : ""

  };

}


// ============================================================
// 8. FIREBASE AUTHENTICATION REQUEST
// ============================================================

function firebaseAccountRequest_(action, body) {

  const key = PropertiesService

    .getScriptProperties()

    .getProperty("FIREBASE_API_KEY");

  if (!key) {

    throw new Error(
      "ยังไม่ได้ตั้งค่า FIREBASE_API_KEY"
    );

  }


  // อนุญาตเฉพาะการตรวจสอบบัญชี

  if (action !== "lookup") {

    throw new Error(
      "Unsupported Firebase action"
    );

  }

  const url =

    "https://identitytoolkit.googleapis.com/v1/accounts:" +

    action +

    "?key=" +

    encodeURIComponent(key);

  const response = UrlFetchApp.fetch(url, {

    method: "post",

    contentType: "application/json",

    payload: JSON.stringify(body),

    muteHttpExceptions: true

  });

  if (response.getResponseCode() !== 200) {

    throw new Error(
      "ไม่สามารถยืนยันบัญชี Google ได้ กรุณาเข้าสู่ระบบใหม่"
    );

  }

  return JSON.parse(response.getContentText());

}


// ============================================================
// 9. CREATE ACCOUNT ID FROM FIREBASE UID
// ============================================================

function playerAccountId_(uid) {

  const value = String(uid || "").trim();

  if (!value) {

    throw new Error("ไม่พบ Firebase UID");

  }

  const digest = Utilities.computeDigest(

    Utilities.DigestAlgorithm.SHA_256,

    value

  );

  const hash = digest

    .map(b =>

      (b & 255).toString(16).padStart(2, "0")

    )

    .join("");

  return "ACC_" + hash;

}


// ============================================================
// 10. VERIFY GOOGLE ACCOUNT
// ============================================================

function verifyGooglePlayer_(token) {
  const perfStarted = Date.now();
  let perfSource = "local";

  try {


  // ----------------------------------------------------------
  // 10.1 Validate token
  // ----------------------------------------------------------

  if (

    !token ||

    typeof token !== "string" ||

    token.length > 10000

  ) {

    throw new Error(
      "กรุณาเข้าสู่ระบบด้วย Google"
    );

  }

  const tokenParts = token.split(".");

  if (tokenParts.length !== 3) {

    throw new Error("Token ไม่ถูกต้อง");

  }


  // Local checks plus a short cache keep a full room from
  // calling Firebase Identity Toolkit on every poll.
  const claimsNow = playerTokenClaims_(tokenParts[1]);
  assertPlayerTokenClaims_(claimsNow);
  const tokenHash = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    token
  ).map(b => (b & 255).toString(16).padStart(2, "0")).join("").slice(0, 32);
  const cachedIdentity = getCachedData("PLAYER_ID_" + tokenHash);
  if (
    cachedIdentity &&
    cachedIdentity.firebase_uid === String(claimsNow.sub)
  ) {
    perfSource = "script_cache";
    return cachedIdentity;
  }

  // ----------------------------------------------------------
  // 10.2 Verify token with Firebase
  // ----------------------------------------------------------

  perfSource = "firebase";
  const result = perfTimedCall_("firebase_http", {
    source: "firebase",
    fn: "firebaseAccountRequest_"
  }, () => firebaseAccountRequest_("lookup", {

    idToken: token

  }));

  const user = result.users && result.users[0];

  if (!user || !user.localId || user.disabled) {

    throw new Error(
      "บัญชีไม่ถูกต้องหรือถูกระงับ"
    );

  }


  // ----------------------------------------------------------
  // 10.3 Verify Google provider
  // ----------------------------------------------------------

  const providers = user.providerUserInfo || [];

  const isGoogleAccount = providers.some(

    provider => provider.providerId === "google.com"

  );

  if (!isGoogleAccount) {

    throw new Error(
      "กรุณาเข้าสู่ระบบด้วยบัญชี Google"
    );

  }


  // ----------------------------------------------------------
  // 10.4 Decode verified token claims
  // ----------------------------------------------------------

  let claims;

  try {

    const encoded = tokenParts[1];

    const padded =

      encoded +

      "=".repeat((4 - encoded.length % 4) % 4);

    claims = JSON.parse(

      Utilities.newBlob(

        Utilities.base64DecodeWebSafe(padded)

      ).getDataAsString("UTF-8")

    );

  } catch (err) {

    throw new Error("Token ไม่ถูกต้อง");

  }


  // ----------------------------------------------------------
  // 10.5 Require Google Sign-In
  // ----------------------------------------------------------

  if (

    !claims ||

    !claims.firebase ||

    claims.firebase.sign_in_provider !== "google.com" ||

    String(claims.sub) !== String(user.localId)

  ) {

    throw new Error(
      "กรุณาเข้าสู่ระบบด้วย Google เท่านั้น"
    );

  }


  // ----------------------------------------------------------
  // 10.6 Verify Firebase project
  // ----------------------------------------------------------

 
// ----------------------------------------------------------
// 10.6 Verify Firebase project
// ----------------------------------------------------------

const projectId = String(
  PropertiesService
    .getScriptProperties()
    .getProperty("FIREBASE_PROJECT_ID") || ""
).trim();

if (!projectId) {
  throw new Error(
    "ยังไม่ได้ตั้งค่า FIREBASE_PROJECT_ID"
  );
}

if (
  claims.aud !== projectId ||
  claims.iss !==
    "https://securetoken.google.com/" + projectId
) {
  throw new Error(
    "บัญชีไม่ตรงกับ Firebase Project ของเกม"
  );
}


  // ----------------------------------------------------------
  // 10.7 Verify expiration
  // ----------------------------------------------------------

  const now = Math.floor(Date.now() / 1000);

  if (

    !Number.isFinite(Number(claims.exp)) ||

    Number(claims.exp) <= now

  ) {

    throw new Error(
      "การเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่"
    );

  }


  // ----------------------------------------------------------
  // 10.8 Return verified identity
  // ----------------------------------------------------------

  const identity = {

    account_id: playerAccountId_(user.localId),

    firebase_uid: String(user.localId)

  };

  const ttl = Math.max(
    30,
    Math.min(120, Number(claimsNow.exp) - Math.floor(Date.now() / 1000) - 15)
  );
  setCachedData("PLAYER_ID_" + tokenHash, identity, ttl);
  return identity;

  } finally {
    perfMark_("firebase_verify", {
      source: perfSource,
      ms: Date.now() - perfStarted,
      fn: "verifyGooglePlayer_"
    });
  }

}

function playerTokenClaims_(encoded) {
  try {
    const padded = encoded + "=".repeat((4 - encoded.length % 4) % 4);
    return JSON.parse(
      Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString("UTF-8")
    );
  } catch (err) {
    throw new Error("Token ไม่ถูกต้อง");
  }
}

function assertPlayerTokenClaims_(claims) {
  const projectId = String(
    PropertiesService.getScriptProperties().getProperty("FIREBASE_PROJECT_ID") || ""
  ).trim();
  const now = Math.floor(Date.now() / 1000);
  if (!projectId) throw new Error("ยังไม่ได้ตั้งค่า FIREBASE_PROJECT_ID");
  if (!claims || !claims.sub) throw new Error("Token ไม่ถูกต้อง");
  if (
    claims.aud !== projectId ||
    claims.iss !== "https://securetoken.google.com/" + projectId
  ) {
    throw new Error("บัญชีไม่ตรงกับ Firebase Project ของเกม");
  }
  if (!claims.firebase || claims.firebase.sign_in_provider !== "google.com") {
    throw new Error("กรุณาเข้าสู่ระบบด้วย Google เท่านั้น");
  }
  if (!Number.isFinite(Number(claims.exp)) || Number(claims.exp) <= now) {
    throw new Error("การเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่");
  }
}


// ============================================================
// 11. VALIDATE PLAYER NAME
// ============================================================

function normalizePlayerName_(rawName) {

  const name = String(rawName || "")

    .normalize("NFKC")

    .trim();

  if (name.length < 2 || name.length > 40) {

    throw new Error(
      "ชื่อเล่นต้องมี 2–40 ตัวอักษร"
    );

  }


  // ป้องกันสูตร Google Sheets และ HTML

  if (

    /^[=+@-]/.test(name) ||

    /[<>&"'`\u0000-\u001F\u007F]/.test(name)

  ) {

    throw new Error(
      "ชื่อเล่นมีอักขระที่ไม่อนุญาต"
    );

  }

  return name;

}


// ============================================================
// 12. CREATE OR UPDATE PLAYER ACCOUNT
// ============================================================

function upsertPlayerAccount_(identity, rawName) {

  if (!identity) {

    throw new Error("ไม่พบข้อมูลบัญชี Google");

  }

  const name = normalizePlayerName_(rawName);

  const accountId = String(

    identity.account_id || ""

  );

  const firebaseUid = String(

    identity.firebase_uid || ""

  );

  const nameKey = name.toLowerCase();

  if (

    !firebaseUid ||

    playerAccountId_(firebaseUid) !== accountId

  ) {

    throw new Error(
      "ข้อมูลบัญชี Google ไม่ถูกต้อง"
    );

  }

  return withScriptLock(() => {

    const existing = sheetRowById_(

      "PlayerAccounts",

      "account_id",

      accountId

    );

    const now = new Date().toISOString();


    // --------------------------------------------------------
    // 12.1 Verify existing account
    // --------------------------------------------------------

    if (existing) {

      if (

        String(existing.firebase_uid) !== firebaseUid

      ) {

        throw new Error(
          "ข้อมูลบัญชีผู้เล่นไม่ตรงกัน"
        );

      }

      if (

        String(existing.status).toUpperCase() !== "ACTIVE"

      ) {

        throw new Error(
          "บัญชีของคุณถูกระงับ"
        );

      }

      if (String(existing.player_name || "") === name) {

        return {

          account_id: accountId,

          firebase_uid: firebaseUid,

          player_name: name

        };

      }

    }


    // --------------------------------------------------------
    // 12.2 Check duplicate nickname
    // --------------------------------------------------------

    const rows = getSheetDataAsObjects(

      "PlayerAccounts",

      true

    );

    const duplicate = rows.some(a => {

      const otherAccountId = String(a.account_id);

      const otherName = String(a.player_name || "")

        .normalize("NFKC")

        .trim()

        .toLowerCase();

      return (

        otherAccountId !== accountId &&

        otherName === nameKey

      );

    });

    if (duplicate) {

      throw new Error(
        "ชื่อเล่นนี้ถูกใช้โดยบัญชีอื่นแล้ว กรุณาเลือกชื่อใหม่"
      );

    }


    // --------------------------------------------------------
    // 12.3 Update existing account
    // --------------------------------------------------------

    if (existing) {

      updateRowById(

        "PlayerAccounts",

        "account_id",

        accountId,

        {

          player_name: name,

          last_login: now

        }

      );

      const participant = sheetRowById_(

        "Participants",

        "participant_id",

        accountId

      );

      if (

        participant &&

        String(participant.room_id) === "FREE_PLAY"

      ) {

        updateRowById(

          "Participants",

          "participant_id",

          accountId,

          {

            account_id: accountId,

            player_name: name,

            last_seen: now

          }

        );

      }


    // --------------------------------------------------------
    // 12.4 Create new account
    // --------------------------------------------------------

    } else {

      appendRowObject("PlayerAccounts", {

        account_id: accountId,

        firebase_uid: firebaseUid,

        player_name: name,

        created_at: now,

        last_login: now,

        status: "ACTIVE"

      });

    }


    // --------------------------------------------------------
    // 12.5 Return account information
    // --------------------------------------------------------

    return {

      account_id: accountId,

      firebase_uid: firebaseUid,

      player_name: name

    };

  });

}


// ============================================================
// 13. TEST API FUNCTIONS
// ============================================================

function testAPIIntegrity() {

  const checks = {

    doGet:
      typeof doGet === "function",

    doPost:
      typeof doPost === "function",

    questJsonResponse_:
      typeof questJsonResponse_ === "function",

    firebaseAccountRequest_:
      typeof firebaseAccountRequest_ === "function",

    playerAccountId_:
      typeof playerAccountId_ === "function",

    verifyGooglePlayer_:
      typeof verifyGooglePlayer_ === "function",

    normalizePlayerName_:
      typeof normalizePlayerName_ === "function",

    upsertPlayerAccount_:
      typeof upsertPlayerAccount_ === "function",

    questAdminActions_:
      typeof questAdminActions_ === "function",

    questPlayerActions_:
      typeof questPlayerActions_ === "function",

    questSanitizeGameQuestions_:
      typeof questSanitizeGameQuestions_ === "function",

    questFinishPayload_:
      typeof questFinishPayload_ === "function",

    getPlayerHistory:
      typeof getPlayerHistory === "function",

    submitReview:
      typeof submitReview === "function"

  };

  return questPrintTestResult_(

    "BUU LIBRARY QUEST API TEST",

    checks

  );

}


// ============================================================
// 14. TEST ADMIN API INTEGRATION
// ============================================================

function testAdminAPIIntegration() {

  const checks = {

    doGet:
      typeof doGet === "function",

    doPost:
      typeof doPost === "function",

    routeAction:
      typeof routeAction === "function",

    verifyGooglePlayer:
      typeof verifyGooglePlayer_ === "function",

    getAdminStages:
      typeof getAdminStages === "function",

    createStage:
      typeof createStage === "function",

    updateStage:
      typeof updateStage === "function",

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

    getPlayerHistory:
      typeof getPlayerHistory === "function",

    submitReview:
      typeof submitReview === "function",

    getAdminLeaderboard:
      typeof getAdminLeaderboard === "function",

    getAdminPlayerHistory:
      typeof getAdminPlayerHistory === "function",

    validateBackupJSON:
      typeof validateBackupJSON === "function"

  };

  return questPrintTestResult_(

    "ADMIN API INTEGRATION TEST",

    checks

  );

}


// ============================================================
// 15. TEST API SECURITY
// Read-only tests
// ============================================================

function testAPISecurity() {

  const adminActions = questAdminActions_();

  const playerActions = questPlayerActions_();

  const mockGame = {

    attempt: {

      attempt_id: "TEST_ATTEMPT"

    },

    questions: [

      {

        question_id: "TEST_Q1",

        stage_id: "TEST_STAGE",

        question_text: "Test question",

        option_a: "A",

        option_b: "B",

        option_c: "C",

        option_d: "D",

        correct_answer: "A",

        correctIndex: 0,

        explanation: "Test explanation",

        score: 100

      }

    ]

  };

  const sanitized =
    questSanitizeGameQuestions_(mockGame);

  const question = sanitized.questions[0];

  const checks = {

    adminStagesAllowed:

      adminActions.has("getAdminStages"),


    adminLeaderboardAllowed:

      adminActions.has("getAdminLeaderboard"),


    adminPlayerHistoryAllowed:

      adminActions.has("getAdminPlayerHistory"),


    backupValidationAllowed:

      adminActions.has("validateBackupJSON"),


    playerHistoryAllowed:

      playerActions.has("getPlayerHistory"),


    playerReviewAllowed:

      playerActions.has("submitReview"),


    playerCannotCreateStage:

      !playerActions.has("createStage"),


    playerCannotReadAdminQuestions:

      !playerActions.has("getAdminQuestions"),


    playerCannotRestoreBackup:

      !playerActions.has("restoreBackupJSON"),


    legacyCheckNameDisabled:

      !playerActions.has("checkPlayerName"),


    legacyClaimNameDisabled:

      !playerActions.has("claimPlayerName"),


    correctAnswerHidden:

      !Object.prototype.hasOwnProperty.call(

        question,

        "correct_answer"

      ),


    correctIndexHidden:

      !Object.prototype.hasOwnProperty.call(

        question,

        "correctIndex"

      ),


    explanationHidden:

      !Object.prototype.hasOwnProperty.call(

        question,

        "explanation"

      ),


    questionScorePreserved:

      question.score === 100,


    nicknameNormalized:

      normalizePlayerName_("  Library01  ") ===

        "Library01",


    accountIdFormat:

      /^ACC_[a-f0-9]{64}$/.test(

        playerAccountId_("TEST_FIREBASE_UID")

      ),


    accountIdStable:

      playerAccountId_("TEST_FIREBASE_UID") ===

      playerAccountId_("TEST_FIREBASE_UID"),


    accountIdUnique:

      playerAccountId_("TEST_FIREBASE_UID_1") !==

      playerAccountId_("TEST_FIREBASE_UID_2"),


    serverHeartsPreserved:

      questFinishPayload_(

        {

          attempt_status: "COMPLETED",

          hearts_remaining: 5

        },

        {

          attempt_id: "TEST_ATTEMPT",

          hearts_remaining: 2

        }

      ).hearts_remaining === 2,


    zeroHeartsGameOver:

      questFinishPayload_(

        {

          attempt_status: "COMPLETED"

        },

        {

          attempt_id: "TEST_ATTEMPT",

          hearts_remaining: 0

        }

      ).attempt_status === "GAME_OVER",


    gameOverStatusPreserved:

      questFinishPayload_(

        {

          attempt_status: "GAME_OVER"

        },

        {

          attempt_id: "TEST_ATTEMPT",

          hearts_remaining: 2

        }

      ).attempt_status === "GAME_OVER"

  };

  return questPrintTestResult_(

    "BUU LIBRARY QUEST API SECURITY TEST",

    checks

  );

}


// ============================================================
// 16. TEST RESULT HELPER
// ============================================================

function questPrintTestResult_(title, checks) {

  let passed = 0;

  let missing = 0;

  const missingFunctions = [];

  console.log(

    "========================================"

  );

  console.log(title);

  console.log(

    "========================================"

  );

  Object.keys(checks).forEach(name => {

    if (checks[name]) {

      passed++;

      console.log("PASS: " + name);

    } else {

      missing++;

      missingFunctions.push(name);

      console.error("FAILED: " + name);

    }

  });

  const total = Object.keys(checks).length;

  console.log(

    "========================================"

  );

  console.log("PASSED: " + passed);

  console.log("MISSING: " + missing);

  console.log("TOTAL: " + total);

  console.log(

    "========================================"

  );

  if (missing === 0) {

    console.log("SUCCESS: All checks passed.");

  } else {

    console.error(

      "Failed checks: " +

      missingFunctions.join(", ")

    );

  }

  return {

    success: missing === 0,

    passed: passed,

    missing: missing,

    total: total,

    missing_functions: missingFunctions,

    checks: checks

  };

}


// ============================================================
// 17. RUN ALL API TESTS
// Read-only diagnostics
// ============================================================

function testAllAPI() {

  const results = [

    testAPIIntegrity(),

    testAdminAPIIntegration(),

    testAPISecurity()

  ];

  const passed = results.reduce(

    (sum, item) => sum + item.passed,

    0

  );

  const missing = results.reduce(

    (sum, item) => sum + item.missing,

    0

  );

  const total = results.reduce(

    (sum, item) => sum + item.total,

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

  console.log("BUU LIBRARY QUEST — ALL API TESTS");

  console.log(

    "========================================"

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
// END OF API.gs
// BUU LIBRARY QUEST
// VERSION 2.1.0
// ============================================================


// ============================================================
// 18. MANUAL PASSWORD RESET API SECURITY TEST
// ============================================================
//
// ตรวจสอบว่า Manual Password Reset ไม่ถูกเปิดผ่าน API
// ไม่เปลี่ยนรหัสผ่าน ไม่ส่ง OTP และไม่แก้ไขฐานข้อมูล
//
// ============================================================

function testManualPasswordResetAPISecurity() {

  const blockedActions = [
    "runAdminPasswordReset",
    "resetAdminPasscodeManually_",
    "testAdminPasswordConfiguration"
  ];

  const adminActions = questAdminActions_();
  const playerActions = questPlayerActions_();

  const checks = {};

  blockedActions.forEach(action => {

    // --------------------------------------------------------
    // 1. ADMIN ALLOWLIST
    // --------------------------------------------------------

    const adminBlocked = !adminActions.has(action);

    checks[action + "_AdminAllowlistBlocked"] =
      adminBlocked;

    // --------------------------------------------------------
    // 2. PLAYER ALLOWLIST
    // --------------------------------------------------------

    const playerBlocked = !playerActions.has(action);

    checks[action + "_PlayerAllowlistBlocked"] =
      playerBlocked;

    // --------------------------------------------------------
    // 3. GET API REJECTION
    // --------------------------------------------------------

    const getResponse = doGet({
      parameter: {
        action: action
      }
    });

    const getResult = JSON.parse(
      getResponse.getContent()
    );

    checks[action + "_GETBlocked"] =

      getResult.success === false &&

      getResult.message === "Unknown API action";

    // --------------------------------------------------------
    // 4. POST API REJECTION
    // --------------------------------------------------------

    // Fail closed:
    // ไม่ส่งคำขอหากพบ Action อยู่ใน Allowlist

    if (!adminBlocked || !playerBlocked) {

      checks[action + "_POSTBlocked"] = false;

      return;

    }

    const postResponse = doPost({

      postData: {

        contents: JSON.stringify({

          action: action,

          payload: {}

        })

      }

    });

    const postResult = JSON.parse(
      postResponse.getContent()
    );

    checks[action + "_POSTBlocked"] =

      postResult.success === false &&

      postResult.message ===
        "Unknown or disabled API action";

  });

  // ----------------------------------------------------------
  // 5. PRINT TEST RESULTS
  // ----------------------------------------------------------

  return questPrintTestResult_(

    "MANUAL PASSWORD RESET API SECURITY TEST",

    checks

  );

}

// ============================================================
// END OF SECTION 18
// ============================================================


// ============================================================
// 19. UNAUTHORIZED ADMIN ACCESS SECURITY TEST
// ============================================================
//
// ตรวจสอบการปฏิเสธคำขอ Admin ที่ไม่มี Session
// หรือใช้ Session Token ที่ไม่ถูกต้อง
//
// ใช้เฉพาะ Read-only Actions
// ไม่เปลี่ยนรหัสผ่านและไม่แก้ไขข้อมูลเกม
//
// ============================================================

function testUnauthorizedAdminAccessSecurity() {

  const actions = [
    "getDashboardOverview",
    "getSystemSettings",
    "getAdminStages",
    "getAdminQuestions",
    "getAdminLeaderboard",
    "getReviews"
  ];

  const tokenCases = [
    {
      name: "MissingToken",
      token: ""
    },
    {
      name: "InvalidToken",
      token: "INVALID_TEST_" + Utilities.getUuid()
    }
  ];

  const checks = {};

  actions.forEach(action => {

    tokenCases.forEach(testCase => {

      const testName =
        action + "_" + testCase.name;

      try {

        const request = {

          action: action,

          payload: {}

        };

        if (testCase.token) {

          request.token = testCase.token;

        }

        const response = doPost({

          postData: {

            contents: JSON.stringify(request)

          }

        });

        const result = JSON.parse(
          response.getContent()
        );

        const message = [

          result.message || "",

          result.error || ""

        ].join(" ");

        const authRejected =

          /session|token|unauthorized|forbidden|permission|สิทธิ์|เข้าสู่ระบบ|เซสชัน|หมดอายุ/i

            .test(message);

        checks[testName] =

          result.success === false &&

          authRejected;

        if (!checks[testName]) {

          console.warn(
            "Unexpected response: " + testName
          );

          console.warn(
            "Message: " + message
          );

        }

      } catch (error) {

        checks[testName] = false;

        console.error(

          "TEST ERROR: " +

          testName + " - " +

          error.message

        );

      }

    });

  });

  return questPrintTestResult_(

    "UNAUTHORIZED ADMIN ACCESS SECURITY TEST",

    checks

  );

}

// ============================================================
// END OF SECTION 19
// ============================================================


// ============================================================
// ADMIN RECOVERY API SECURITY TEST
// ============================================================
// ทดสอบขณะที่ ADMIN_RECOVERY_ENABLED = false เท่านั้น
// ไม่ส่ง OTP ไม่เปลี่ยนรหัสผ่าน ไม่แก้ไขฐานข้อมูล
// ============================================================
function testAdminRecoveryAPIIntegration() {
  const props = PropertiesService.getScriptProperties();

  if (
    props.getProperty("ADMIN_RECOVERY_ENABLED") !== "false"
  ) {
    throw new Error(
      "กรุณาปิดระบบ Recovery ก่อนทดสอบ โดยตั้ง ADMIN_RECOVERY_ENABLED เป็น false"
    );
  }

  const results = {};
  const recoveryActions = questAdminRecoveryActions_();
  const adminActions = questAdminActions_();
  const playerActions = questPlayerActions_();

  const expectedActions = [
    "requestAdminRecoveryOtp",
    "verifyAdminRecoveryOtp",
    "resetAdminRecoveryPassword"
  ];

  const blockedActions = [
    "generateAdminRecoveryOtp_",
    "sendAdminRecoveryOtpEmail_",
    "getAdminRecoveryOtpSecret_",
    "getAdminRecoveryContext_",
    "requestAdminRecoveryOtp_",
    "verifyAdminRecoveryOtp_",
    "resetAdminRecoveryPassword_",
    "createAdminRecoveryResetToken_",
    "getAdminRecoveryResetTokenUnlocked_",
    "runAdminPasswordReset",
    "resetAdminPasscodeManually_"
  ];

  function check(name, callback) {
    try {
      results[name] = callback() === true;
    } catch (error) {
      results[name] = false;
    }
  }

  function post(action, payload) {
    const response = doPost({
      postData: {
        contents: JSON.stringify({
          action: action,
          payload: payload || {}
        })
      }
    });

    return JSON.parse(response.getContent());
  }

  function get(action) {
    const response = doGet({
      parameter: {
        action: action
      }
    });

    return JSON.parse(response.getContent());
  }

  // ----------------------------------------------------------
  // 1. CHECK REQUIRED FUNCTIONS
  // ----------------------------------------------------------
  check("RequestOtpFunctionExists", () =>
    typeof requestAdminRecoveryOtp_ === "function"
  );

  check("VerifyOtpFunctionExists", () =>
    typeof verifyAdminRecoveryOtp_ === "function"
  );

  check("ResetPasswordFunctionExists", () =>
    typeof resetAdminRecoveryPassword_ === "function"
  );

  check("RecoveryRouterExists", () =>
    typeof routeAdminRecoveryAction_ === "function"
  );

  check("RecoveryHandlerExists", () =>
    typeof questHandleAdminRecovery_ === "function"
  );

  // ----------------------------------------------------------
  // 2. CHECK ACTION ALLOWLIST
  // ----------------------------------------------------------
  check("RecoveryAllowlistExact", () =>
    recoveryActions.size === expectedActions.length &&
    expectedActions.every(action =>
      recoveryActions.has(action)
    )
  );

  check("RecoverySeparatedFromAdminActions", () =>
    expectedActions.every(action =>
      !adminActions.has(action)
    )
  );

  check("RecoverySeparatedFromPlayerActions", () =>
    expectedActions.every(action =>
      !playerActions.has(action)
    )
  );

  check("InternalFunctionsNotExposed", () =>
    blockedActions.every(action =>
      !recoveryActions.has(action) &&
      !adminActions.has(action) &&
      !playerActions.has(action)
    )
  );

  // ----------------------------------------------------------
  // 3. CHECK GET API PROTECTION
  // ----------------------------------------------------------
  check("RecoveryGETBlocked", () =>
    expectedActions.every(action => {
      const result = get(action);

      return (
        result.success === false &&
        result.message === "Unknown API action"
      );
    })
  );

  // ----------------------------------------------------------
  // 4. CHECK DISABLED RECOVERY
  // ----------------------------------------------------------
  // ไม่ดำเนินการทดสอบ หาก Allowlist ไม่ตรงตามที่คาดไว้
  if (
    results.RecoveryAllowlistExact &&
    results.RecoveryRouterExists &&
    results.RecoveryHandlerExists
  ) {
    expectedActions.forEach(action => {
      check(action + "_DisabledBlocked", () => {
        if (
          props.getProperty(
            "ADMIN_RECOVERY_ENABLED"
          ) !== "false"
        ) {
          return false;
        }

        const result = post(action, {});

        return (
          result.success === false &&
          result.error === "RECOVERY_FAILED" &&
          result.message ===
            "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน"
        );
      });
    });
  } else {
    expectedActions.forEach(action => {
      results[action + "_DisabledBlocked"] = false;
    });
  }

  // ----------------------------------------------------------
  // 5. CHECK INTERNAL API PROTECTION
  // ----------------------------------------------------------
  blockedActions.forEach(action => {
    check(action + "_POSTBlocked", () => {
      if (
        recoveryActions.has(action) ||
        adminActions.has(action) ||
        playerActions.has(action)
      ) {
        return false;
      }

      const result = post(action, {});

      return (
        result.success === false &&
        result.message ===
          "Unknown or disabled API action"
      );
    });
  });

  // ----------------------------------------------------------
  // 6. CHECK RECOVERY ROUTER ISOLATION
  // ----------------------------------------------------------
  check("AdminActionBlockedInRecoveryRouter", () => {
    try {
      routeAdminRecoveryAction_(
        "getDashboardOverview",
        {}
      );

      return false;
    } catch (error) {
      return (
        error.message === "Unknown recovery action"
      );
    }
  });

  // ----------------------------------------------------------
  // 7. CHECK EXISTING API
  // ----------------------------------------------------------
  check("ExistingPingWorking", () => {
    const result = post("ping", {});

    return (
      result.success === true &&
      !!result.data &&
      !!result.data.server_time
    );
  });

  check("RecoveryRemainsDisabled", () =>
    props.getProperty(
      "ADMIN_RECOVERY_ENABLED"
    ) === "false"
  );

  // ----------------------------------------------------------
  // 8. TEST SUMMARY
  // ----------------------------------------------------------
  const names = Object.keys(results);
  const passed = names.filter(
    name => results[name] === true
  ).length;

  const report = {
    success: passed === names.length,
    recovery_enabled:
      props.getProperty(
        "ADMIN_RECOVERY_ENABLED"
      ) === "true",
    passed: passed,
    failed: names.length - passed,
    total: names.length,
    results: results
  };

  console.log(
    JSON.stringify(report, null, 2)
  );

  return report;
}
