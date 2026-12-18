
// ============================================================
// BUU LIBRARY QUEST
// GameManager.gs
// Google Authentication / Synchronized Gameplay / Anti-Cheat
// ============================================================


// ============================================================
// 1. ADMIN: CREATE SESSION
// ============================================================

function createSession(token, payload) {

  const admin = checkAdminPermission(token, "ADMIN");

  payload = payload || {};

  const roomId = String(
    payload.room_id || ""
  ).trim();

  const sessionType = String(
    payload.session_type || "PRE"
  ).trim().toUpperCase();

  if (!roomId || !["PRE", "POST"].includes(sessionType)) {
    throw new Error("ข้อมูลการสร้างรอบกิจกรรมไม่ถูกต้อง");
  }

  return withScriptLock(() => {

    const room = getSheetDataAsObjects("GameRooms")
      .find(r => String(r.room_id) === roomId);

    if (!room) {
      throw new Error("ไม่พบห้องอบรม");
    }

    if (String(room.room_status) === "CLOSED") {
      throw new Error("ห้องอบรมถูกปิดแล้ว");
    }

    if (
      sessionType === "POST" &&
      String(room.pretest_status) !== "COMPLETED"
    ) {
      throw new Error("กรุณาดำเนินการ PRE-TEST ให้เสร็จก่อน");
    }

    const existing = getSheetDataAsObjects("RoomSessions")
      .find(s =>
        String(s.room_id) === roomId &&
        String(s.session_type) === sessionType &&
        String(s.session_status) === "PENDING"
      );

    if (existing) {
      return existing;
    }

    const newSession = {

      session_id: generateId("SESS"),
      room_id: roomId,
      session_type: sessionType,
      session_status: "PENDING",
      start_at: "",
      end_at: "",
      created_at: new Date().toISOString(),
      question_snapshot_id: "",
      cancelled_at: ""

    };

    appendRowObject("RoomSessions", newSession);

    logActivity(
      admin.admin_id,
      "",
      "CREATE_SESSION",
      "Created session " + newSession.session_id
    );

    return newSession;

  });

}


// ============================================================
// 2. ADMIN: START ACTIVITY
// ============================================================

function startActivity(token, payload) {

  const admin = checkAdminPermission(token, "ADMIN");

  payload = payload || {};

  const roomId = String(
    payload.room_id || ""
  ).trim();

  const sessionType = String(
    payload.session_type || "PRE"
  ).trim().toUpperCase();

  if (!roomId || !["PRE", "POST"].includes(sessionType)) {
    throw new Error("ข้อมูลการเริ่มกิจกรรมไม่ถูกต้อง");
  }

  return withScriptLock(() => {

    const room = getSheetDataAsObjects("GameRooms")
      .find(r => String(r.room_id) === roomId);

    if (!room) {
      throw new Error("ไม่พบห้องอบรม");
    }

    if (String(room.room_status) === "CLOSED") {
      throw new Error("ห้องอบรมถูกปิดแล้ว");
    }

    if (
      sessionType === "POST" &&
      String(room.pretest_status) !== "COMPLETED"
    ) {
      throw new Error("ต้องทำ PRE-TEST ให้เสร็จก่อน");
    }

    if (
      sessionType === "PRE" &&
      String(room.pretest_status) === "COMPLETED"
    ) {
      throw new Error("PRE-TEST เสร็จสิ้นแล้ว");
    }

    if (
      sessionType === "POST" &&
      String(room.posttest_status) === "COMPLETED"
    ) {
      throw new Error("POST-TEST เสร็จสิ้นแล้ว");
    }

    const sessions =
      getSheetDataAsObjects("RoomSessions");

    const running = sessions.some(s =>

      String(s.room_id) === roomId &&

      ["COUNTDOWN", "ACTIVE", "PAUSED"]
        .includes(String(s.session_status))

    );

    if (running) {
      throw new Error("มีกิจกรรมกำลังดำเนินการอยู่");
    }

    const stage = getSheetDataAsObjects("Stages", true)
      .find(s =>
        String(s.stage_id) === String(room.stage_id) &&
        String(s.status).toUpperCase() === "ACTIVE"
      );

    if (!stage) {
      throw new Error("ไม่พบด่านที่เปิดใช้งาน");
    }

    const questions = contentJsonMode_()
      ? (sessionType === "POST" ? contentReadSnapshot_("TRAINING",roomId) : contentPinSnapshot_("TRAINING",roomId,stage)).questions
      : gameStageQuestions_(stage.stage_id);

    if (!questions.length) {
      throw new Error("ไม่พบข้อสอบสำหรับด่านนี้");
    }

    const participants =
      getSheetDataAsObjects("Participants")

        .filter(p =>

          String(p.room_id) === roomId &&

          String(p.eligibility_status) === "ELIGIBLE"

        );

    if (!participants.length) {
      throw new Error("ยังไม่มีผู้เข้าร่วมที่มีสิทธิ์");
    }

    const pending = sessions.find(s =>

      String(s.room_id) === roomId &&

      String(s.session_type) === sessionType &&

      String(s.session_status) === "PENDING"

    );

    const nowMs = Date.now();

    const nowIso = new Date(nowMs).toISOString();

    const startAt = new Date(
      nowMs + 7000
    ).toISOString();

    const sessionId = pending
      ? pending.session_id
      : generateId("SESS");

    const snapshotId = generateId("SNAP");

    // บันทึกชุดข้อสอบประจำรอบ

    appendRowObject("QuestionSnapshots", {

      snapshot_id: snapshotId,
      session_id: sessionId,
      questions_json: JSON.stringify(questions),
      created_at: nowIso

    });

    // บันทึกรายชื่อผู้มีสิทธิ์เข้าร่วม

    const sessionParticipants = participants.map(p => ({

      session_participant_id: generateId("SP"),
      session_id: sessionId,
      participant_id: p.participant_id,
      eligibility_status: "ELIGIBLE",

      attendance_status:
        p.connection_status === "ONLINE"
          ? "PRESENT"
          : "DISCONNECTED",

      joined_at: nowIso

    }));

    appendRowObjectsBatch(
      "SessionParticipants",
      sessionParticipants
    );

    const roomSession = {

      session_id: sessionId,
      room_id: roomId,
      session_type: sessionType,
      session_status: "ACTIVE",
      start_at: startAt,
      end_at: "",
      created_at: pending ? pending.created_at : nowIso,
      question_snapshot_id: snapshotId,
      cancelled_at: "",
      passing_percent: roomPassingPercent_(room, sessions, sessionType)

    };

    if (pending) {

      updateRowById(
        "RoomSessions",
        "session_id",
        sessionId,
        roomSession
      );

    } else {

      appendRowObject(
        "RoomSessions",
        roomSession
      );

    }

    const updates = {

      room_status: "IN_PROGRESS"

    };

    if (sessionType === "PRE") {
      updates.pretest_status = "IN_PROGRESS";
    }

    if (sessionType === "POST") {
      updates.posttest_status = "IN_PROGRESS";
    }

    updateRowById(
      "GameRooms",
      "room_id",
      roomId,
      updates
    );

    logActivity(
      admin.admin_id,
      "",
      "START_ACTIVITY",
      "Started session " + sessionId
    );

    return {

      session: roomSession,
      participant_count: participants.length,
      question_count: questions.length,
      server_time: nowIso

    };

  });

}


// ============================================================
// 3. ADMIN: PAUSE ACTIVITY
// ============================================================

function pauseActivity(token, payload) {

  const admin = checkAdminPermission(token, "ADMIN");

  const sessionId = String(
    (payload || {}).session_id || ""
  ).trim();

  return withScriptLock(() => {

    const session = gameSession_(sessionId);

    if (!["ACTIVE", "COUNTDOWN"].includes(
      String(session.session_status)
    )) {
      throw new Error("รอบกิจกรรมไม่ได้อยู่ในสถานะที่หยุดได้");
    }

    const updated = updateRowById(

      "RoomSessions",
      "session_id",
      sessionId,

      {
        session_status: "PAUSED"
      }

    );

    logActivity(
      admin.admin_id,
      "",
      "PAUSE_ACTIVITY",
      sessionId
    );

    return updated;

  });

}


// ============================================================
// 4. ADMIN: RESUME ACTIVITY
// ============================================================

function resumeActivity(token, payload) {

  const admin = checkAdminPermission(token, "ADMIN");

  const sessionId = String(
    (payload || {}).session_id || ""
  ).trim();

  return withScriptLock(() => {

    const session = gameSession_(sessionId);

    if (String(session.session_status) !== "PAUSED") {
      throw new Error("รอบกิจกรรมไม่ได้อยู่ในสถานะหยุดชั่วคราว");
    }

    const updated = updateRowById(

      "RoomSessions",
      "session_id",
      sessionId,

      {
        session_status: "ACTIVE"
      }

    );

    logActivity(
      admin.admin_id,
      "",
      "RESUME_ACTIVITY",
      sessionId
    );

    return updated;

  });

}


// ============================================================
// 5. ADMIN: CANCEL ACTIVITY
// ============================================================

function cancelActivity(token, payload) {

  const admin = checkAdminPermission(token, "ADMIN");

  const sessionId = String(
    (payload || {}).session_id || ""
  ).trim();

  return withScriptLock(() => {

    const session = gameSession_(sessionId);

    if (!["PENDING", "COUNTDOWN", "ACTIVE", "PAUSED"]
      .includes(String(session.session_status))) {

      throw new Error("ไม่สามารถยกเลิกรอบกิจกรรมนี้ได้");

    }

    const nowIso = new Date().toISOString();

    const updated = updateRowById(

      "RoomSessions",
      "session_id",
      sessionId,

      {

        session_status: "CANCELLED",
        cancelled_at: nowIso,
        end_at: nowIso

      }

    );

    const attempts = sheetRowsByCell_(
      "GameAttempts",
      "session_id",
      sessionId
    ).filter(a =>

        String(a.attempt_status) === "IN_PROGRESS"

      );

    attempts.forEach(a => {

      updateRowById(

        "GameAttempts",
        "attempt_id",
        a.attempt_id,

        {

          attempt_status: "CANCELLED",
          completed_at: nowIso

        }

      );

    });

    const room = getSheetDataAsObjects("GameRooms")
      .find(r => String(r.room_id) === String(session.room_id));

    const updates = {};

    if (room && String(room.room_status) !== "CLOSED") {
      updates.room_status = "OPEN";
    }

    if (session.session_type === "PRE") {
      updates.pretest_status = "PENDING";
    }

    if (session.session_type === "POST") {
      updates.posttest_status = "PENDING";
    }

    // ไม่เปลี่ยนสถานะห้องหากยกเลิกเพียงรอบที่ยังไม่เริ่ม

    if (String(session.session_status) !== "PENDING") {

      updateRowById(

        "GameRooms",
        "room_id",
        session.room_id,
        updates

      );

    }

    logActivity(
      admin.admin_id,
      "",
      "CANCEL_ACTIVITY",
      sessionId
    );

    return updated;

  });

}


// ============================================================
// 6. COMPLETE SESSION
// Internal use only
// ============================================================

function completeSessionById(sessionId) {

  const session = gameSession_(sessionId);

  if (String(session.session_status) === "COMPLETED") {
    return session;
  }

  if (!["ACTIVE", "PAUSED"].includes(
    String(session.session_status)
  )) {
    throw new Error("ไม่สามารถจบรอบกิจกรรมนี้ได้");
  }

  const nowIso = new Date().toISOString();

  const updated = updateRowById(

    "RoomSessions",
    "session_id",
    sessionId,

    {

      session_status: "COMPLETED",
      end_at: nowIso

    }

  );

  const room = getSheetDataAsObjects("GameRooms")
    .find(r =>
      String(r.room_id) === String(session.room_id)
    );

  const updates = {};

  if (room && String(room.room_status) !== "CLOSED") {
    updates.room_status = "OPEN";
  }

  if (session.session_type === "PRE") {
    updates.pretest_status = "COMPLETED";
  }

  if (session.session_type === "POST") {
    updates.posttest_status = "COMPLETED";
  }

  updateRowById(

    "GameRooms",
    "room_id",
    session.room_id,
    updates

  );

  return updated;

}


// ============================================================
// 7. HELPER: GET SESSION
// ============================================================

function gameSession_(sessionId) {

  const session = getSheetDataAsObjects("RoomSessions")
    .find(s =>
      String(s.session_id) === String(sessionId)
    );

  if (!session) {
    throw new Error("ไม่พบรอบกิจกรรม");
  }

  return session;

}


// ============================================================
// 8. HELPER: VERIFY PLAYER ACCOUNT
// ============================================================

function gamePlayer_(payload) {

  payload = payload || {};

  const account = roomAccount_(payload);

  const roomId = String(
    payload.room_id || "FREE_PLAY"
  ).trim();

  const participantId = String(
    payload.participant_id || ""
  ).trim();

  // Free Play

  if (roomId === "FREE_PLAY") {

    if (participantId !== String(account.account_id)) {
      throw new Error("ไม่มีสิทธิ์ในข้อมูลผู้เล่นนี้");
    }

    const participant = sheetRowById_(
      "Participants",
      "participant_id",
      participantId
    );

    if (

      !participant ||

      String(participant.room_id) !== "FREE_PLAY" ||

      String(participant.eligibility_status) !== "ELIGIBLE"

    ) {
      throw new Error("ไม่พบผู้เล่น Free Play ที่มีสิทธิ์");
    }

    return participant;

  }

  // Room Code

  return requireRoomOwner_(payload);

}


// ============================================================
// 9. HELPER: VERIFY ATTEMPT OWNER
// ============================================================

function gameAttemptOwner_(payload) {

  payload = payload || {};

  const attemptId = String(
    payload.attempt_id || ""
  ).trim();

  if (!attemptId) {
    throw new Error("ไม่พบ attempt_id");
  }

  const attempt = findObjectById_(
    "GameAttempts",
    "attempt_id",
    attemptId
  );

  if (!attempt) {
    throw new Error("ไม่พบข้อมูลรอบการเล่น");
  }

  // ตรวจสอบข้อมูลที่ส่งมาว่าตรงกับ Attempt

  if (
    payload.participant_id &&
    String(payload.participant_id) !==
      String(attempt.participant_id)
  ) {
    throw new Error("รหัสผู้เล่นไม่ตรงกับรอบการเล่น");
  }

  if (
    payload.room_id &&
    String(payload.room_id) !== String(attempt.room_id)
  ) {
    throw new Error("ข้อมูลห้องไม่ตรงกับรอบการเล่น");
  }

  gamePlayer_({

    account_id: payload.account_id,

    participant_id: attempt.participant_id,

    room_id: attempt.room_id

  });

  return attempt;

}


// ============================================================
// 10. HELPER: VERIFY SESSION PARTICIPANT
// ============================================================

function gameSessionParticipant_(session, participantId) {

  const member =
    getSheetDataAsObjects("SessionParticipants")

      .find(p =>

        String(p.session_id) ===
          String(session.session_id) &&

        String(p.participant_id) ===
          String(participantId) &&

        String(p.eligibility_status) === "ELIGIBLE"

      );

  if (!member) {
    throw new Error("คุณไม่มีสิทธิ์เข้าร่วมรอบกิจกรรมนี้");
  }

  return member;

}


// ============================================================
// 11. HELPER: VERIFY SESSION IS PLAYABLE
// ============================================================

function gameEnsureSessionActive_(session) {

  const room = getSheetDataAsObjects("GameRooms")
    .find(r =>
      String(r.room_id) === String(session.room_id)
    );

  if (!room || String(room.room_status) === "CLOSED") {
    throw new Error("ห้องกิจกรรมถูกปิดแล้ว");
  }

  if (String(session.session_status) !== "ACTIVE") {

    throw new Error(
      "รอบกิจกรรมยังไม่เริ่ม ถูกหยุด หรือสิ้นสุดแล้ว"
    );

  }

  const startMs = new Date(session.start_at).getTime();

  if (!Number.isFinite(startMs) || Date.now() < startMs) {

    throw new Error(
      "กรุณารอจนกว่ากิจกรรมจะเริ่ม"
    );

  }

}


// ============================================================
// 12. HELPER: LOAD STAGE QUESTIONS
// ============================================================

function gameStageQuestions_(stageId) {
  if (contentJsonMode_()) return contentSelectStageQuestions_(contentGetQuestions_(),contentStageById_(stageId));

  const stage = getSheetDataAsObjects("Stages", true)

    .find(s =>

      String(s.stage_id) === String(stageId) &&

      String(s.status).toUpperCase() === "ACTIVE"

    );

  if (!stage) {
    throw new Error("ไม่พบด่านที่เปิดใช้งาน");
  }

  const limit = Number(stage.question_limit) > 0
    ? Math.floor(Number(stage.question_limit))
    : 10;

  return sheetRowsMatching_("Questions", "stage_id", stageId)

    .filter(q =>

      String(q.is_active).toUpperCase() !== "FALSE" &&

      q.is_active !== false

    )

    .sort((a, b) =>
      Number(a.sort_order) - Number(b.sort_order)
    )

    .slice(0, limit);

}


// ============================================================
// 13. HELPER: LOAD SNAPSHOT QUESTIONS
// ============================================================

function gameSnapshotQuestions_(session) {

  const snapshot =
    getSheetDataAsObjects("QuestionSnapshots")

      .find(s =>

        String(s.snapshot_id) ===
          String(session.question_snapshot_id) &&

        String(s.session_id) ===
          String(session.session_id)

      );

  if (!snapshot) {
    throw new Error("ไม่พบชุดข้อสอบประจำรอบ");
  }

  const questions = JSON.parse(
    snapshot.questions_json
  );

  if (!Array.isArray(questions) || !questions.length) {
    throw new Error("ข้อมูลชุดข้อสอบไม่ถูกต้อง");
  }

  return questions;

}


// ============================================================
// 14. HELPER: LOAD ATTEMPT QUESTIONS
// ============================================================

function gameAttemptQuestions_(attempt) {

  if (attempt.session_id) {

    const session = gameSession_(
      attempt.session_id
    );

    if (
      String(session.room_id) !== String(attempt.room_id) ||
      String(session.session_type) !== String(attempt.session_type)
    ) {
      throw new Error("ข้อมูลรอบกิจกรรมไม่ตรงกับ Attempt");
    }

    return gameSnapshotQuestions_(session);

  }

  if (
    String(attempt.room_id) !== "FREE_PLAY" ||
    String(attempt.session_type) !== "FREE"
  ) {
    throw new Error("ข้อมูลโหมดการเล่นไม่ถูกต้อง");
  }

  if (contentJsonMode_()) return contentReadSnapshot_("ATTEMPT",attempt.attempt_id).questions;
  return gameStageQuestions_(
    attempt.stage_id
  );

}


// ============================================================
// 15. HELPER: SANITIZE QUESTIONS
// ============================================================

function gameSanitizeQuestions_(questions, includeAnswerKey) {

  return questions.map((q, index) => {

    const row = {

      question_id: q.question_id,
      stage_id: q.stage_id,
      question_number: index + 1,
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      score: gamePointValue_(q),
      image_url: q.image_url || ""

    };

    // Free Play ส่งเฉลยมาด้วย เพื่อให้หน้าเว็บตรวจทันที
    // ห้อง PRE/POST ยังไม่ส่งเฉลย

    if (includeAnswerKey === true) {

      row.correct_answer = String(
        q.correct_answer || ""
      ).trim().toUpperCase();

      row.explanation = String(
        q.explanation || ""
      );

    }

    return row;

  });

}


// ============================================================
// 16. HELPER: SAFE SCORE
// ============================================================

function sheetZoneOffsetMs_(nowMs) {
  try {
    const tz = getSpreadsheet().getSpreadsheetTimeZone() ||
      Session.getScriptTimeZone() ||
      "Asia/Bangkok";
    const stamp = Utilities.formatDate(new Date(nowMs), tz, "Z");
    const match = String(stamp).match(/([+-])(\d{2})(\d{2})/);
    if (!match) return 7 * 3600000;
    const sign = match[1] === "-" ? -1 : 1;
    return sign * (Number(match[2]) * 60 + Number(match[3])) * 60000;
  } catch (error) {
    return 7 * 3600000;
  }
}

function gameInstantCandidates_(startedAt) {
  const found = [];

  const push = ms => {
    if (Number.isFinite(ms)) found.push(ms);
  };

  if (
    startedAt instanceof Date ||
    Object.prototype.toString.call(startedAt) === "[object Date]"
  ) {
    push(startedAt.getTime());
    return found;
  }

  const text = String(startedAt == null ? "" : startedAt)
    .trim()
    .replace(/^'+/, "");

  if (!text) return found;

  push(Date.parse(text));

  const dmy = text.match(
    /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );

  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      push(new Date(
        year,
        month - 1,
        day,
        Number(dmy[4] || 0),
        Number(dmy[5] || 0),
        Number(dmy[6] || 0)
      ).getTime());
    }
  }

  const serial = Number(text);
  if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
    push(Math.round((serial - 25569) * 86400000));
  }

  if (Number.isFinite(serial) && serial > 1e12 && serial < 1e14) {
    push(serial);
  }

  const isoLocal = text.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/
  );

  if (isoLocal) {
    push(new Date(
      Number(isoLocal[1]),
      Number(isoLocal[2]) - 1,
      Number(isoLocal[3]),
      Number(isoLocal[4]),
      Number(isoLocal[5]),
      Number(isoLocal[6] || 0)
    ).getTime());
  }

  return found;
}

function gameElapsedSeconds_(startedAt, nowMs) {
  const offset = sheetZoneOffsetMs_(nowMs);
  const options = [];

  gameInstantCandidates_(startedAt).forEach(ms => {
    options.push(ms);
    if (offset) {
      options.push(
        ms - offset,
        ms + offset,
        ms - 2 * offset,
        ms + 2 * offset
      );
    }
  });

  let best = null;

  options.forEach(ms => {
    const seconds = Math.round((nowMs - ms) / 1000);
    if (seconds < -90 || seconds > 86400) return;
    const rank = seconds < 0 ? 100000 + Math.abs(seconds) : seconds;
    if (!best || rank < best.rank) {
      best = {
        rank: rank,
        seconds: Math.max(1, seconds)
      };
    }
  });

  return best ? best.seconds : null;
}

function gameDurationSeconds_(startedAt, nowMs, hintedSeconds) {
  const fromSheet = gameElapsedSeconds_(startedAt, nowMs);
  if (fromSheet != null) return fromSheet;

  const hinted = Number(hintedSeconds);
  if (Number.isFinite(hinted) && hinted >= 1 && hinted <= 12 * 3600) {
    return Math.round(hinted);
  }

  return 1;
}

function gamePointValue_(question) {

  const score = Number(question.score);

  return Number.isFinite(score) && score > 0
    ? score
    : 100;

}


// ============================================================
// 17. HELPER: SAFE HEARTS
// ============================================================

function gameHearts_(value) {

  if (
    value === "" ||
    value === null ||
    value === undefined
  ) {
    return 5;
  }

  const hearts = Number(value);

  if (!Number.isFinite(hearts)) {
    return 5;
  }

  return Math.max(
    0,
    Math.min(5, Math.floor(hearts))
  );

}


// ============================================================
// 18. PLAYER: GET SESSION STATUS
// ============================================================

function getSessionStatus(payload) {
  const perfStarted = Date.now();

  try {

  payload = payload || {};

  const participant = requireRoomOwner_(payload);

  const session = gameSession_(
    payload.session_id
  );

  if (
    String(session.room_id) !==
      String(participant.room_id)
  ) {
    throw new Error("ไม่มีสิทธิ์เข้าถึงรอบกิจกรรมนี้");
  }

  gameSessionParticipant_(
    session,
    participant.participant_id
  );

  const attempts = sheetRowsByCell_(
    "GameAttempts",
    "session_id",
    session.session_id
  );

  const completed = attempts.filter(a =>

    ["COMPLETED", "GAME_OVER"]
      .includes(String(a.attempt_status))

  );

  return {

    session: session,

    attempts_total: attempts.length,

    attempts_completed: completed.length,

    server_time: new Date().toISOString()

  };

  } finally {
    perfMark_("game_validation", {
      fn: "getSessionStatus",
      ms: Date.now() - perfStarted
    });
  }

}


// ============================================================
// 19. PLAYER: GET ACTIVE SESSION
// ============================================================

function getActiveSession(payload) {

  payload = payload || {};

  const participant = gamePlayer_(payload);

  const sessions =
    getSheetDataAsObjects("RoomSessions")

      .filter(s =>

        String(s.room_id) ===
          String(participant.room_id)

      );

  const active = sessions.reverse().find(s =>

    ["COUNTDOWN", "ACTIVE", "PAUSED"]
      .includes(String(s.session_status))

  ) || null;

  return {

    session: active,

    server_time: new Date().toISOString()

  };

}


// ============================================================
// 20. GET STAGE DATA
// ============================================================

function getStageData(payload) {
  const perfStarted = Date.now();

  try {

  payload = payload || {};

  const stageId = String(
    payload.stage_id || ""
  ).trim();

  const stages =
    getSheetDataAsObjects("Stages", true)

      .filter(s =>

        String(s.status).toUpperCase() === "ACTIVE"

      );

  if (stageId) {

    const stage = stages.find(s =>

      String(s.stage_id) === stageId

    );

    if (!stage) {
      throw new Error("ไม่พบด่านหรือด่านถูกปิดใช้งาน");
    }

    return stage;

  }

  return stages;

  } finally {
    perfMark_("game_validation", {
      fn: "getStageData",
      ms: Date.now() - perfStarted
    });
  }

}


// ============================================================
// 21. PLAYER: GET QUESTIONS / CREATE ATTEMPT
// ============================================================

function getQuestions(payload) {

  payload = payload || {};

  const roomId = String(
    payload.room_id || "FREE_PLAY"
  ).trim();

  const sessionId = String(
    payload.session_id || ""
  ).trim();

  const participantId = String(
    payload.participant_id || ""
  ).trim();

  let stageId = String(
    payload.stage_id || "STG_01"
  ).trim();

  return withScriptLock(() => {

    gamePlayer_({

      ...payload,

      room_id: roomId,

      participant_id: participantId

    });

    let questions = [];

    let sessionType = "FREE";

    // Room Code: PRE / POST

    if (roomId !== "FREE_PLAY") {

      if (!sessionId) {
        throw new Error("ไม่พบรหัสรอบกิจกรรม");
      }

      const session = gameSession_(sessionId);

      if (String(session.room_id) !== roomId) {
        throw new Error("รอบกิจกรรมไม่ตรงกับห้อง");
      }

      gameEnsureSessionActive_(session);

      gameSessionParticipant_(
        session,
        participantId
      );

      sessionType = String(
        session.session_type
      ).toUpperCase();

      if (!["PRE", "POST"].includes(sessionType)) {
        throw new Error("ประเภทกิจกรรมไม่ถูกต้อง");
      }

      questions = gameSnapshotQuestions_(session);

      stageId = String(
        questions[0].stage_id
      );

    } else {

      // Free Play

      if (sessionId) {
        throw new Error("ข้อมูลโหมด Free Play ไม่ถูกต้อง");
      }

      if (!contentJsonMode_()) questions = gameStageQuestions_(stageId);

    }

    if (!questions.length && !(contentJsonMode_() && !sessionId)) {
      throw new Error("ไม่พบชุดข้อสอบ");
    }

    let attempt = null;
    let createdAttempt = false;

    if (sessionId) {

      const mine = sheetRowsByCell_(
        "GameAttempts",
        "session_id",
        sessionId
      ).filter(a =>

        String(a.participant_id) === participantId

      );

      const finished = mine.find(a => {

        const status = String(a.attempt_status);

        return status === "COMPLETED" || status === "GAME_OVER";

      });

      attempt = mine.find(a =>

        String(a.attempt_status) === "IN_PROGRESS"

      ) || null;

      if (!attempt && finished) {
        throw new Error("คุณได้ดำเนินการรอบนี้ไปแล้ว");
      }

    } else {

      const mine = sheetRowsByCell_(
        "GameAttempts",
        "participant_id",
        participantId
      );

      for (let i = mine.length - 1; i >= 0; i--) {

        const candidate = mine[i];

        if (

          String(candidate.stage_id) === stageId &&

          String(candidate.room_id) === "FREE_PLAY" &&

          String(candidate.session_type) === "FREE" &&

          String(candidate.attempt_status) === "IN_PROGRESS"

        ) {

          attempt = candidate;
          break;

        }

      }

    }

    if (!attempt) {

      attempt = {

        attempt_id: generateId("ATT"),
        session_id: sessionId,
        participant_id: participantId,
        room_id: roomId,
        stage_id: stageId,
        session_type: sessionType,
        score: 0,
        stars: 0,
        hearts_remaining: 5,
        duration: 0,
        attempt_status: "IN_PROGRESS",
        started_at: new Date().toISOString(),
        completed_at: ""

      };

      if (contentJsonMode_() && !sessionId) {
        questions = contentPinSnapshot_("ATTEMPT",attempt.attempt_id,contentStageById_(stageId)).questions;
      }
      appendRowObject(
        "GameAttempts",
        attempt
      );

      createdAttempt = true;

    }

    if (contentJsonMode_() && !sessionId) questions = contentReadSnapshot_("ATTEMPT",attempt.attempt_id).questions;

    const answeredQuestionIds = createdAttempt
      ? []
      : sheetRowsByCell_(
        "Answers",
        "attempt_id",
        attempt.attempt_id
      ).map(a => a.question_id);

    return {

      attempt: attempt,

      questions: gameSanitizeQuestions_(questions, !sessionId),

      answered_question_ids: answeredQuestionIds

    };

  });

}


// ============================================================
// 22. PLAYER: SUBMIT ANSWER
// ============================================================

function submitAnswer(payload) {

  payload = payload || {};

  const questionId = String(
    payload.question_id || ""
  ).trim();

  const selectedAnswer = String(
    payload.selected_answer || ""
  ).trim().toUpperCase();

  if (

    !questionId ||

    !["A", "B", "C", "D"].includes(selectedAnswer)

  ) {

    throw new Error("ข้อมูลคำตอบไม่ถูกต้อง");

  }

  return withScriptLock(() => {

    const perfValidationStarted = Date.now();

    const attempt = gameAttemptOwner_(payload);

    if (payload.require_free_mode === true && (String(attempt.room_id) !== "FREE_PLAY" || String(attempt.session_type) !== "FREE" || String(attempt.session_id || "") !== "")) throw new Error("ไม่ใช่รอบการเล่น Free Play");

    if (
      String(attempt.attempt_status) !== "IN_PROGRESS"
    ) {

      throw new Error("รอบการเล่นสิ้นสุดแล้ว");

    }

    if (attempt.session_id) {

      const session = gameSession_(
        attempt.session_id
      );

      gameEnsureSessionActive_(session);

      gameSessionParticipant_(

        session,

        attempt.participant_id

      );

    }

    const currentHearts = gameHearts_(
      attempt.hearts_remaining
    );

    const assessment = ["PRE", "POST"].includes(
      String(attempt.session_type).toUpperCase()
    );

    if (!assessment && currentHearts <= 0) {

      throw new Error("หัวใจหมดแล้ว กรุณาจบเกม");

    }

    const answers = sheetRowsByCell_(
      "Answers",
      "attempt_id",
      attempt.attempt_id
    );

    const duplicate = answers.some(a =>

      String(a.question_id) === questionId

    );

    if (duplicate) {

      throw new Error("คุณตอบคำถามข้อนี้แล้ว");

    }

    // ใช้เฉพาะคำถามที่อยู่ในชุดข้อสอบของ Attempt

    const questions =
      gameAttemptQuestions_(attempt);

    const question = questions.find(q =>

      String(q.question_id) === questionId

    );

    if (!question) {

      throw new Error(
        "คำถามนี้ไม่อยู่ในชุดข้อสอบของคุณ"
      );

    }

    const correctAnswer = String(
      question.correct_answer || ""
    ).trim().toUpperCase();

    if (!["A", "B", "C", "D"].includes(correctAnswer)) {
      throw new Error("ข้อมูลเฉลยไม่ถูกต้อง");
    }

    perfMark_("game_validation", {
      fn: "submitAnswer",
      ms: Date.now() - perfValidationStarted
    });

    const perfCalcStarted = Date.now();

    const isCorrect =
      selectedAnswer === correctAnswer;

    const scoreEarned = assessment

      ? (isCorrect ? 1 : 0)

      : (isCorrect ? gamePointValue_(question) : 0);

    const previousScore = answers.reduce(

      (sum, a) =>

        sum + (Number(a.score_earned) || 0),

      0

    );

    const newScore =
      previousScore + scoreEarned;

    const newHearts = assessment || isCorrect

      ? currentHearts

      : Math.max(0, currentHearts - 1);

    perfMark_("answer_calc", {
      fn: "submitAnswer",
      ms: Date.now() - perfCalcStarted
    });

    appendRowObject("Answers", {

      answer_id: generateId("ANS"),

      attempt_id: attempt.attempt_id,

      question_id: questionId,

      selected_answer: selectedAnswer,

      is_correct: isCorrect,

      score_earned: scoreEarned,

      answered_at: new Date().toISOString()

    });

    updateRowById(

      "GameAttempts",

      "attempt_id",

      attempt.attempt_id,

      {

        score: newScore,

        hearts_remaining: newHearts

      }

    );

    return {

      is_correct: isCorrect,

      score_earned: scoreEarned,

      total_score: newScore,

      hearts_remaining: newHearts,

      correct_answer: assessment ? undefined : correctAnswer,

      explanation: assessment ? "" : (question.explanation || ""),

      game_over: assessment ? false : newHearts === 0

    };

  });

}


// ============================================================
// 23. PLAYER: SAVE CHECKPOINT
// ============================================================

function saveFreeAnswersBatch_(payload) {

  payload = payload || {};

  const items = Array.isArray(payload.answers)
    ? payload.answers
    : [];

  return withScriptLock(() => {

    const attempt = gameAttemptOwner_(payload);

    if (
      String(attempt.room_id) !== "FREE_PLAY" ||
      String(attempt.session_type) !== "FREE" ||
      String(attempt.session_id || "") !== ""
    ) {
      throw new Error("ไม่ใช่รอบการเล่น Free Play");
    }

    if (String(attempt.attempt_status) !== "IN_PROGRESS") {
      throw new Error("รอบการเล่นสิ้นสุดแล้ว");
    }

    const existing = sheetRowsByCell_(
      "Answers",
      "attempt_id",
      attempt.attempt_id
    );

    const seen = {};

    let score = 0;

    existing.forEach(answer => {
      seen[String(answer.question_id)] = true;
      score += Number(answer.score_earned) || 0;
    });

    let hearts = gameHearts_(attempt.hearts_remaining);

    const questions = gameAttemptQuestions_(attempt);

    const rows = [];

    const saved = [];

    let failure = null;

    items.forEach(item => {

      if (failure) return;

      const questionId = String(
        item && item.question_id || ""
      ).trim();

      const selectedAnswer = String(
        item && item.selected_answer || ""
      ).trim().toUpperCase();

      if (
        !questionId ||
        !["A", "B", "C", "D"].includes(selectedAnswer)
      ) {
        failure = new Error("ข้อมูลคำตอบไม่ถูกต้อง");
        return;
      }

      if (seen[questionId]) {
        saved.push({
          duplicate: true,
          question_id: questionId
        });
        return;
      }

      if (hearts <= 0) {
        failure = new Error("หัวใจหมดแล้ว กรุณาจบเกม");
        return;
      }

      const question = questions.find(q =>
        String(q.question_id) === questionId
      );

      if (!question) {
        failure = new Error("คำถามนี้ไม่อยู่ในชุดข้อสอบของคุณ");
        return;
      }

      const correctAnswer = String(
        question.correct_answer || ""
      ).trim().toUpperCase();

      if (!["A", "B", "C", "D"].includes(correctAnswer)) {
        failure = new Error("ข้อมูลเฉลยไม่ถูกต้อง");
        return;
      }

      const isCorrect = selectedAnswer === correctAnswer;

      const scoreEarned = isCorrect
        ? gamePointValue_(question)
        : 0;

      if (!isCorrect) {
        hearts = Math.max(0, hearts - 1);
      }

      score += scoreEarned;

      seen[questionId] = true;

      rows.push({
        answer_id: generateId("ANS"),
        attempt_id: attempt.attempt_id,
        question_id: questionId,
        selected_answer: selectedAnswer,
        is_correct: isCorrect,
        score_earned: scoreEarned,
        answered_at: new Date().toISOString()
      });

      saved.push({
        is_correct: isCorrect,
        score_earned: scoreEarned,
        total_score: score,
        hearts_remaining: hearts,
        question_id: questionId
      });

    });

    if (rows.length) {

      appendRowObjectsBatch("Answers", rows);

      updateRowById(
        "GameAttempts",
        "attempt_id",
        attempt.attempt_id,
        {
          score: score,
          hearts_remaining: hearts
        }
      );

    }

    if (failure) throw failure;

    return {
      saved: saved,
      allAnswers: existing.concat(rows)
    };

  });

}

function saveAssessmentAnswersBatch_(payload) {

  payload = payload || {};

  const items = Array.isArray(payload.answers)
    ? payload.answers
    : [];

  return withScriptLock(() => {

    const attempt = gameAttemptOwner_(payload);

    const sessionType = String(
      attempt.session_type || ""
    ).toUpperCase();

    if (
      !["PRE", "POST"].includes(sessionType) ||
      !attempt.session_id
    ) {
      throw new Error("ไม่ใช่รอบการอบรม");
    }

    if (String(attempt.attempt_status) !== "IN_PROGRESS") {
      throw new Error("รอบการเล่นสิ้นสุดแล้ว");
    }

    const session = gameSession_(attempt.session_id);

    gameEnsureSessionActive_(session);

    gameSessionParticipant_(
      session,
      attempt.participant_id
    );

    const existing = sheetRowsByCell_(
      "Answers",
      "attempt_id",
      attempt.attempt_id
    );

    const seen = {};

    let score = 0;

    existing.forEach(answer => {
      seen[String(answer.question_id)] = true;
      score += Number(answer.score_earned) || 0;
    });

    const hearts = gameHearts_(attempt.hearts_remaining);

    const questions = gameAttemptQuestions_(attempt);

    const rows = [];

    const saved = [];

    let failure = null;

    items.forEach(item => {

      if (failure) return;

      const questionId = String(
        item && item.question_id || ""
      ).trim();

      const selectedAnswer = String(
        item && item.selected_answer || ""
      ).trim().toUpperCase();

      if (
        !questionId ||
        !["A", "B", "C", "D"].includes(selectedAnswer)
      ) {
        failure = new Error("ข้อมูลคำตอบไม่ถูกต้อง");
        return;
      }

      if (seen[questionId]) {
        saved.push({
          duplicate: true,
          question_id: questionId
        });
        return;
      }

      const question = questions.find(q =>
        String(q.question_id) === questionId
      );

      if (!question) {
        failure = new Error("คำถามนี้ไม่อยู่ในชุดข้อสอบของคุณ");
        return;
      }

      const correctAnswer = String(
        question.correct_answer || ""
      ).trim().toUpperCase();

      if (!["A", "B", "C", "D"].includes(correctAnswer)) {
        failure = new Error("ข้อมูลเฉลยไม่ถูกต้อง");
        return;
      }

      const isCorrect = selectedAnswer === correctAnswer;

      const scoreEarned = isCorrect ? 1 : 0;

      score += scoreEarned;

      seen[questionId] = true;

      rows.push({
        answer_id: generateId("ANS"),
        attempt_id: attempt.attempt_id,
        question_id: questionId,
        selected_answer: selectedAnswer,
        is_correct: isCorrect,
        score_earned: scoreEarned,
        answered_at: new Date().toISOString()
      });

      saved.push({
        question_id: questionId,
        duplicate: false
      });

    });

    if (rows.length) {

      appendRowObjectsBatch("Answers", rows);

      updateRowById(
        "GameAttempts",
        "attempt_id",
        attempt.attempt_id,
        {
          score: score,
          hearts_remaining: hearts
        }
      );

    }

    if (failure) throw failure;

    return {
      saved: saved,
      allAnswers: existing.concat(rows)
    };

  });

}

function saveCheckpoint(payload) {
  payload = payload || {};
  return {
    stored: "client",
    attempt_id: String(payload.attempt_id || "")
  };
}


// ============================================================
// 24. HELPER: AUTO COMPLETE SESSION
// ============================================================

function gameTryCompleteSession_(sessionId) {

  if (!sessionId) {
    return false;
  }

  const session = gameSession_(sessionId);

  if (String(session.session_status) !== "ACTIVE") {
    return false;
  }

  const members =
    sheetRowsByCell_(
      "SessionParticipants",
      "session_id",
      sessionId
    ).filter(p =>

      String(p.eligibility_status) === "ELIGIBLE"

    );

  const participants =
    sheetRowsByCell_(
      "Participants",
      "room_id",
      session.room_id
    );

  const eligible = members.filter(m =>

    participants.some(p =>

      String(p.participant_id) ===
        String(m.participant_id) &&

      String(p.room_id) ===
        String(session.room_id) &&

      String(p.eligibility_status) === "ELIGIBLE"

    )

  );

  if (!eligible.length) {
    return false;
  }

  const attempts = sheetRowsByCell_(
    "GameAttempts",
    "session_id",
    sessionId
  );

  const allFinished = eligible.every(p =>

    attempts.some(a =>

      String(a.participant_id) ===
        String(p.participant_id) &&

      ["COMPLETED", "GAME_OVER"]
        .includes(String(a.attempt_status))

    )

  );

  if (allFinished) {

    completeSessionById(sessionId);

    return true;

  }

  return false;

}


// ============================================================
// 25. PLAYER: COMPLETE GAME
// ============================================================

function gameAnswerReview_(questions, answers, revealKey) {

  const byQuestion = {};

  (answers || []).forEach(answer => {
    byQuestion[String(answer.question_id)] = answer;
  });

  return (questions || []).map((question, index) => {

    const saved = byQuestion[String(question.question_id)] || null;

    const selected = saved
      ? String(saved.selected_answer || "").trim().toUpperCase()
      : "";

    const correct = saved
      ? (
          saved.is_correct === true ||
          String(saved.is_correct).toUpperCase() === "TRUE"
        )
      : false;

    const row = {
      question_number: index + 1,
      question_text: String(question.question_text || ""),
      selected_answer: selected,
      is_correct: correct,
      option_a: String(question.option_a || ""),
      option_b: String(question.option_b || ""),
      option_c: String(question.option_c || ""),
      option_d: String(question.option_d || "")
    };

    if (revealKey) {
      row.correct_answer = String(
        question.correct_answer || ""
      ).trim().toUpperCase();
      row.explanation = String(question.explanation || "");
    }

    return row;

  });

}

function completeGame(payload) {

  payload = payload || {};

  return withScriptLock(() => {

    const attempt = gameAttemptOwner_(payload);

    // ป้องกันการส่งผลคะแนนซ้ำ

    if (

      ["COMPLETED", "GAME_OVER"]

        .includes(String(attempt.attempt_status))

    ) {

      return {

        attempt: attempt,

        already_completed: true

      };

    }

    if (
      String(attempt.attempt_status) !== "IN_PROGRESS"
    ) {
      throw new Error("ไม่สามารถบันทึกผลรอบการเล่นนี้ได้");
    }

    if (attempt.session_id) {

      const session = gameSession_(
        attempt.session_id
      );

      gameEnsureSessionActive_(session);

      gameSessionParticipant_(
        session,
        attempt.participant_id
      );

    }

    const questions =
      gameAttemptQuestions_(attempt);

    const answers = Array.isArray(payload.graded_answers)
      ? payload.graded_answers
      : sheetRowsByCell_(
        "Answers",
        "attempt_id",
        attempt.attempt_id
      );

    // ใช้คำตอบที่บันทึกในฐานข้อมูลเท่านั้น

    const score = answers.reduce(

      (sum, a) =>

        sum + (Number(a.score_earned) || 0),

      0

    );

    const correctCount = answers.filter(a =>

      a.is_correct === true ||

      String(a.is_correct).toUpperCase() === "TRUE"

    ).length;

    // ใช้จำนวนหัวใจจากเซิร์ฟเวอร์

    const hearts = gameHearts_(
      attempt.hearts_remaining
    );

    const answeredIds = new Set(

      answers.map(a =>
        String(a.question_id)
      )

    );

    const allAnswered = questions.every(q =>

      answeredIds.has(String(q.question_id))

    );

    let finalStatus = "";

    const assessment = ["PRE", "POST"].includes(
      String(attempt.session_type).toUpperCase()
    );

    const requestedStatus = String(
      payload.attempt_status || ""
    ).toUpperCase();

    let storedHearts = hearts;

    if (
      !assessment &&
      (hearts === 0 || requestedStatus === "GAME_OVER")
    ) {

      finalStatus = "GAME_OVER";
      storedHearts = 0;

    } else if (allAnswered) {

      finalStatus = "COMPLETED";

    } else {

      throw new Error(
        "ยังตอบคำถามไม่ครบ ไม่สามารถบันทึกผลจบเกมได้"
      );

    }

    const nowMs = Date.now();

    const nowIso = new Date(nowMs).toISOString();

    const duration = gameDurationSeconds_(
      attempt.started_at,
      nowMs,
      payload.elapsed_seconds
    );

    // คำนวณดาวตามสัดส่วนข้อสอบ

    const accuracy = questions.length > 0

      ? correctCount / questions.length

      : 0;

    let stars = 0;

    if (finalStatus === "COMPLETED") {

      if (accuracy >= 0.9 && hearts >= 4) {

        stars = 3;

      } else if (accuracy >= 0.6) {

        stars = 2;

      } else {

        stars = 1;

      }

    }

    const updates = {

      score: score,

      stars: stars,

      hearts_remaining: storedHearts,

      duration: duration,

      attempt_status: finalStatus,

      completed_at: nowIso

    };

    updateRowById(

      "GameAttempts",

      "attempt_id",

      attempt.attempt_id,

      updates

    );

    const updatedAttempt = {

      ...attempt,

      ...updates

    };

    // อัปเดตสถานะผู้เข้าร่วมรอบกิจกรรม

    if (attempt.session_id) {

      const member =
        sheetRowsByCell_(
          "SessionParticipants",
          "session_id",
          attempt.session_id
        ).find(p =>

          String(p.participant_id) ===
            String(attempt.participant_id)

        );

      if (member) {

        updateRowById(

          "SessionParticipants",

          "session_participant_id",

          member.session_participant_id,

          {

            attendance_status: finalStatus

          }

        );

      }

    }

    // ป้องกันการสร้าง Leaderboard ซ้ำ

    const leaderboardExists =
      sheetRowsByCell_(
        "Leaderboards",
        "attempt_id",
        attempt.attempt_id
      ).length > 0;

    if (!leaderboardExists) {

      appendRowObject("Leaderboards", {

        leaderboard_id: generateId("LB"),

        attempt_id: attempt.attempt_id,

        participant_id: attempt.participant_id,

        room_id: attempt.room_id || "FREE_PLAY",

        stage_id: attempt.stage_id,

        activity_type: attempt.session_type || "FREE",

        score: score,

        duration: duration,

        created_at: nowIso,

        is_visible: true

      });

    }

    // ตรวจสอบว่าผู้เข้าร่วมทุกคนเล่นเสร็จแล้วหรือยัง

    let sessionCompleted = false;

    if (attempt.session_id) {

      sessionCompleted = gameTryCompleteSession_(

        attempt.session_id

      );

    }

    try {
      const fresh = CacheService.getScriptCache();
      fresh.put("LOBBY_GEN", String(Date.now()), 21600);
      fresh.remove(
        "PROG_" + attempt.participant_id + "_" + (attempt.room_id || "")
      );
    } catch (error) {}

    return {

      attempt: updatedAttempt,

      correct_count: correctCount,

      total_answered: answers.length,

      stars: stars,

      duration: duration,

      session_completed: sessionCompleted,

      answer_review: assessment
        ? gameAnswerReview_(
            questions,
            answers,
            String(attempt.session_type).toUpperCase() === "POST"
          )
        : []

    };

  });

}


// ============================================================
// 26. PLAYER: SAVE GAME RESULT
// ============================================================

function saveGameResult(payload) {

  return completeGame(payload);

}


// ============================================================
// END OF GameManager.gs
// ============================================================

// V10: authenticated, idempotent Free Play cancellation; no leaderboard write.
function cancelFreeAttempt_(payload) {
  contentTestProperties_();
  return withScriptLock(() => {
    const attempt=gameAttemptOwner_(payload);
    if(String(attempt.room_id)!=='FREE_PLAY'||String(attempt.session_type)!=='FREE'||String(attempt.session_id||'')!=='') throw new Error('FREE_MODE_REQUIRED');
    if(attempt.attempt_status==='CANCELLED') return {attempt_status:'CANCELLED'};
    if(attempt.attempt_status!=='IN_PROGRESS') throw new Error('ATTEMPT_ALREADY_FINISHED');
    const updated=updateRowById('GameAttempts','attempt_id',attempt.attempt_id,{attempt_status:'CANCELLED',completed_at:new Date().toISOString()});
    if(!updated) throw new Error('ATTEMPT_UPDATE_FAILED');
    return {attempt_status:'CANCELLED'};
  });
}
