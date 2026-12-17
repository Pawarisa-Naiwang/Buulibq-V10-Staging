// ============================================================
// BUU LIBRARY QUEST
// File: ReportManager.gs
// Version: 1.1.1
// Google Login / Free Play / Room Code
// Reports / Leaderboards / Reviews / CSV Export
//
// CHANGELOG v1.1.1
// - Explicit leaderboard visibility
// - Idempotent visibility control
// - Scoped leaderboard reset
// - Reset confirmation validation
// - SUPER_ADMIN protection for global reset
// - Preserve existing database schema
// ============================================================


// ============================================================
// 1. REPORT HELPERS
// ============================================================

function reportText_(value) {
  return String(
    value === null || value === undefined ? "" : value
  ).trim();
}


function reportNumber_(value, fallback = 0) {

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


function reportBoolean_(value) {

  return value === true ||
    String(value).trim().toUpperCase() === "TRUE";

}


function reportRound_(value) {

  return Math.round(value * 100) / 100;

}


function reportDateTime_(value) {

  const time = new Date(value || "").getTime();

  return Number.isFinite(time) ? time : 0;

}


function reportCompletedAttempt_(attempt) {

  return [
    "COMPLETED",
    "GAME_OVER"
  ].includes(
    reportText_(attempt.attempt_status).toUpperCase()
  );

}


// ============================================================
// 2. CSV ESCAPE
// ============================================================

function escapeCsvCell(value) {

  if (value === null || value === undefined) {
    return "";
  }

  let str = String(value);

  // ป้องกัน CSV Formula Injection
  // ไม่เปลี่ยนค่าที่เป็นตัวเลขจริง

  if (
    typeof value === "string" &&
    (
      /^[\t\r\n]/.test(str) ||
      /^\s*[=+@-]/.test(str)
    )
  ) {
    str = "'" + str;
  }

  if (/[",\r\n]/.test(str)) {

    return '"' +
      str.replace(/"/g, '""') +
      '"';

  }

  return str;

}


// ============================================================
// 3. UTF-8 BOM CSV
// ============================================================

function buildUtf8BomCsv(headers, rowsMatrix) {

  const bom = "\uFEFF";

  const headerLine = headers
    .map(escapeCsvCell)
    .join(",");

  const bodyLines = rowsMatrix.map(row =>
    row.map(escapeCsvCell).join(",")
  );

  return bom +
    [headerLine]
      .concat(bodyLines)
      .join("\r\n");

}


// ============================================================
// 4. BUILD REPORT LOOKUP MAPS
// ============================================================

function reportLookupMaps_() {

  const accounts = getSheetDataAsObjects(
    "PlayerAccounts"
  );

  const participants = getSheetDataAsObjects(
    "Participants"
  );

  const stages = getSheetDataAsObjects(
    "Stages",
    true
  );

  const rooms = getSheetDataAsObjects(
    "GameRooms"
  );

  const accountMap = new Map();
  const participantMap = new Map();
  const stageMap = new Map();
  const roomMap = new Map();

  accounts.forEach(account => {

    accountMap.set(
      reportText_(account.account_id),
      account
    );

  });

  participants.forEach(participant => {

    participantMap.set(
      reportText_(participant.participant_id),
      participant
    );

  });

  stages.forEach(stage => {

    stageMap.set(
      reportText_(stage.stage_id),
      stage
    );

  });

  rooms.forEach(room => {

    roomMap.set(
      reportText_(room.room_id),
      room
    );

  });

  return {

    accounts: accounts,
    participants: participants,
    stages: stages,
    rooms: rooms,

    accountMap: accountMap,
    participantMap: participantMap,
    stageMap: stageMap,
    roomMap: roomMap

  };

}


// ============================================================
// 5. RESOLVE GOOGLE ACCOUNT ID
// ============================================================

function reportParticipantAccountId_(participant) {

  if (!participant) {
    return "";
  }

  const accountId = reportText_(
    participant.account_id
  );

  if (accountId) {
    return accountId;
  }

  // รองรับข้อมูล Free Play เดิม
  // ที่ใช้ Account ID เป็น Participant ID

  const participantId = reportText_(
    participant.participant_id
  );

  if (
    reportText_(participant.room_id) === "FREE_PLAY" &&
    /^ACC_[a-f0-9]{64}$/.test(participantId)
  ) {

    return participantId;

  }

  // ไม่ผูกบัญชีด้วยชื่อเล่นหรือ IP

  return "";

}


// ============================================================
// 6. RESOLVE CURRENT PLAYER NAME
// ============================================================

function reportPlayerName_(participantId, maps) {

  const participant = maps.participantMap.get(
    reportText_(participantId)
  );

  if (!participant) {
    return "Unknown Explorer";
  }

  const accountId =
    reportParticipantAccountId_(participant);

  const account = maps.accountMap.get(accountId);

  if (
    account &&
    reportText_(account.player_name)
  ) {

    return reportText_(account.player_name);

  }

  return reportText_(participant.player_name) ||
    "Unknown Explorer";

}


// ============================================================
// 7. RESOLVE STAGE NAME
// ============================================================

function reportStageName_(stageId, maps) {

  const id = reportText_(stageId);

  const stage = maps.stageMap.get(id);

  return stage
    ? stage.stage_name
    : id;

}


// ============================================================
// 8. RESOLVE ROOM NAME
// ============================================================

function reportRoomName_(roomId, maps) {

  const id = reportText_(roomId);

  if (id === "FREE_PLAY") {
    return "Free Play";
  }

  const room = maps.roomMap.get(id);

  return room
    ? room.activity_name
    : id;

}


// ============================================================
// 9. VERIFY PLAYER ACCOUNT
// ============================================================

// ตรวจสอบ Firebase ID Token โดยตรง
// ไม่เชื่อถือ account_id ที่ส่งจากหน้าเว็บไซต์

function reportRequirePlayerAccount_(payload) {

  const p = payload || {};

  if (typeof verifyGooglePlayer_ !== "function") {

    throw new Error(
      "ไม่พบระบบตรวจสอบบัญชี Google"
    );

  }

  const identity = verifyGooglePlayer_(
    p.player_token
  );

  const account = getSheetDataAsObjects(
    "PlayerAccounts"
  ).find(a =>

    reportText_(a.account_id) ===
      reportText_(identity.account_id) &&

    reportText_(a.firebase_uid) ===
      reportText_(identity.firebase_uid) &&

    reportText_(a.status).toUpperCase() === "ACTIVE"

  );

  if (!account) {

    throw new Error(
      "ไม่พบบัญชีผู้เล่นหรือบัญชีถูกระงับ"
    );

  }

  return account;

}


// ============================================================
// 10. VERIFY PARTICIPANT OWNERSHIP
// ============================================================

function reportRequireParticipantOwner_(payload, account) {
  const p = payload || {};

  if (!account || !account.account_id) {
    throw new Error(
      "ไม่พบข้อมูลบัญชีผู้เล่นที่ผ่านการตรวจสอบ"
    );
  }

  const accountId = reportText_(account.account_id);
  const participantId = reportText_(p.participant_id);
  const roomId = reportText_(p.room_id);

  if (!participantId) {
    throw new Error("กรุณาระบุ participant_id");
  }

  const participant = getSheetDataAsObjects(
    "Participants", true
  ).find(item =>
    reportText_(item.participant_id) === participantId
  );

  if (!participant) {
    throw new Error("ไม่พบข้อมูลผู้เล่น");
  }

  const actualRoomId = reportText_(participant.room_id);

  if (roomId && actualRoomId !== roomId) {
    throw new Error("ข้อมูลผู้เล่นไม่ตรงกับห้อง");
  }

  const ownerAccountId =
    reportParticipantAccountId_(participant);

  if (ownerAccountId && ownerAccountId !== accountId) {
    throw new Error(
      "Unauthorized: ไม่มีสิทธิ์เข้าถึงข้อมูลผู้เล่นนี้"
    );
  }

  if (!ownerAccountId) {
    const expectedId = actualRoomId === "FREE_PLAY"
      ? accountId
      : roomParticipantId_(accountId, actualRoomId);

    if (!actualRoomId || participantId !== expectedId) {
      throw new Error(
        "Unauthorized: ไม่มีสิทธิ์เข้าถึงข้อมูลผู้เล่นนี้"
      );
    }
  }

  return participant;
}


// ============================================================
// 11. SELECT LATEST COMPLETED ATTEMPT
// ============================================================

function reportLatestAttempt_(attempts, type) {

  return attempts

    .filter(attempt =>

      reportText_(
        attempt.session_type
      ).toUpperCase() === type &&

      reportCompletedAttempt_(attempt)

    )

    .sort((a, b) =>

      reportDateTime_(
        b.completed_at || b.started_at
      ) -

      reportDateTime_(
        a.completed_at || a.started_at
      )

    )[0] || null;

}


// ============================================================
// END OF PART 1/5
// ============================================================
// ============================================================
// BUU LIBRARY QUEST
// ReportManager.gs v1.1.1
// PART 2/5
// ============================================================


// ============================================================
// 12. PRE-TEST / POST-TEST REPORT
// ============================================================

function reportAttemptAssessment_(attempt, snapshotCount, correctByAttempt) {
  if (!attempt) return null;
  if (String(attempt.attempt_status || "").toUpperCase() !== "COMPLETED") return null;
  const total = snapshotCount.get(reportText_(attempt.session_id)) || 0;
  if (!total) return null;
  const correct = correctByAttempt.get(reportText_(attempt.attempt_id)) || 0;
  const raw = correct / total * 100;
  return { correct: correct, total: total, raw: raw, display: Math.round(raw * 100) / 100 };
}

function reportSessionPassing_(sessions, attempt) {
  if (!attempt) return 60;
  const session = (sessions || []).find(item => reportText_(item.session_id) === reportText_(attempt.session_id));
  const value = Number(session && session.passing_percent);
  return Number.isInteger(value) && value >= 0 && value <= 100 ? value : 60;
}

function reportRoomPassing_(sessions, room) {
  const snapped = (sessions || []).map(session => Number(session.passing_percent)).find(value =>
    Number.isInteger(value) && value >= 0 && value <= 100
  );
  if (snapped !== undefined) return snapped;
  const current = Number(room && room.passing_percent);
  return Number.isInteger(current) && current >= 0 && current <= 100 ? current : 60;
}

function getPrePostReport(token, payload) {

  checkAdminPermission(token, "ADMIN");

  const p = payload || {};

  const roomId = reportText_(p.room_id);

  if (!roomId) {
    throw new Error(
      "กรุณาระบุ room_id สำหรับออกรายงาน"
    );
  }

  const maps = reportLookupMaps_();

  const room = maps.roomMap.get(roomId);

  if (!room) {
    throw new Error(
      "ไม่พบห้องอบรมที่ระบุ"
    );
  }


  // ----------------------------------------------------------
  // 12.1 Read system settings
  // ----------------------------------------------------------

  const settings = getSheetDataAsObjects(
    "SystemSettings"
  );

  const passSetting = settings.find(s =>
    reportText_(s.setting_key) ===
      "PASSING_SCORE_PERCENT"
  );

  const pointsSetting = settings.find(s =>
    reportText_(s.setting_key) ===
      "POINTS_PER_QUESTION"
  );

  const passingPercent = Math.max(
    0,
    Math.min(
      100,
      reportNumber_(
        passSetting
          ? passSetting.setting_value
          : 60,
        60
      )
    )
  );

  const pointsPerQuestion = Math.max(
    1,
    reportNumber_(
      pointsSetting
        ? pointsSetting.setting_value
        : 100,
      100
    )
  );


  // ----------------------------------------------------------
  // 12.2 Calculate configured score threshold
  // ----------------------------------------------------------

  const stage = maps.stageMap.get(
    reportText_(room.stage_id)
  );

  const questionLimit = Math.max(
    1,
    Math.floor(
      reportNumber_(
        stage ? stage.question_limit : 10,
        10
      ) || 10
    )
  );

  const maxPossibleScore =
    questionLimit * pointsPerQuestion;

  const passingScoreThreshold =
    maxPossibleScore * passingPercent / 100;


  // ----------------------------------------------------------
  // 12.3 Get eligible participants
  // ----------------------------------------------------------

  const participants = maps.participants.filter(
    participant =>

      reportText_(participant.room_id) === roomId &&

      reportText_(
        participant.eligibility_status
      ).toUpperCase() !== "DISQUALIFIED"
  );


  // ----------------------------------------------------------
  // 12.4 Read game attempts
  // ----------------------------------------------------------

  const preSessionId = reportText_(
    p.pre_session_id
  );

  const postSessionId = reportText_(
    p.post_session_id
  );

  const attempts = getSheetDataAsObjects(
    "GameAttempts"
  ).filter(attempt =>

    reportText_(attempt.room_id) === roomId &&

    (
      !preSessionId ||
      reportText_(
        attempt.session_type
      ).toUpperCase() !== "PRE" ||
      reportText_(attempt.session_id) === preSessionId
    ) &&

    (
      !postSessionId ||
      reportText_(
        attempt.session_type
      ).toUpperCase() !== "POST" ||
      reportText_(attempt.session_id) === postSessionId
    )

  );

  const attemptMap = new Map();

  attempts.forEach(attempt => {

    const id = reportText_(
      attempt.participant_id
    );

    if (!attemptMap.has(id)) {
      attemptMap.set(id, []);
    }

    attemptMap.get(id).push(attempt);

  });


  // ----------------------------------------------------------
  // 12.5 Calculate individual results
  // ----------------------------------------------------------

  let sumPre = 0;
  let countPre = 0;

  let sumPost = 0;
  let countPost = 0;

  let pairedPre = 0, pairedPost = 0;
  let sumDiff = 0;
  let countPaired = 0;

  let passCount = 0;
  const snapshotMax = new Map();
  const snapshotCount = new Map();
  const reportSessions = getSheetDataAsObjects("RoomSessions").filter(x => reportText_(x.room_id) === roomId);
  const snapshots = getSheetDataAsObjects("QuestionSnapshots");
  reportSessions.forEach(session => {
    const snapshot = snapshots.find(x => reportText_(x.session_id) === reportText_(session.session_id) && reportText_(x.snapshot_id) === reportText_(session.question_snapshot_id));
    if (!snapshot) return;
    try {
      const qs = JSON.parse(snapshot.questions_json);
      if (Array.isArray(qs) && qs.length) {
        snapshotCount.set(reportText_(session.session_id), qs.length);
        snapshotMax.set(reportText_(session.session_id), qs.reduce((sum,q) => sum + gamePointValue_(q),0));
      }
    } catch (e) { console.warn("REPORT_INVALID_SNAPSHOT"); }
  });
  const correctByAttempt = new Map();
  getSheetDataAsObjects("Answers").forEach(answer => {
    const id = reportText_(answer.attempt_id);
    if (!correctByAttempt.has(id)) correctByAttempt.set(id, 0);
    if (answer.is_correct === true || String(answer.is_correct).toUpperCase() === "TRUE") {
      correctByAttempt.set(id, correctByAttempt.get(id) + 1);
    }
  });
  const usedMax = new Set();

  const rows = participants.map(participant => {

    const participantId = reportText_(
      participant.participant_id
    );

    const playerAttempts =
      attemptMap.get(participantId) || [];

    const pre = reportLatestAttempt_(
      playerAttempts,
      "PRE"
    );

    const post = reportLatestAttempt_(
      playerAttempts,
      "POST"
    );

    const preScore = pre
      ? reportNumber_(pre.score, null)
      : null;

    const postScore = post
      ? reportNumber_(post.score, null)
      : null;

    const preAssessment = reportAttemptAssessment_(pre, snapshotCount, correctByAttempt);
    const postAssessment = reportAttemptAssessment_(post, snapshotCount, correctByAttempt);
    const postPassing = reportSessionPassing_(reportSessions, post);
    const diff = preAssessment && postAssessment
      ? Math.round((postAssessment.raw - preAssessment.raw) * 100) / 100
      : null;
    const actualMax = post ? snapshotMax.get(reportText_(post.session_id)) : null;
    const effectiveMax = actualMax || maxPossibleScore;
    if (post) usedMax.add(effectiveMax);
    const disqualified = String(participant.eligibility_status || "").toUpperCase() === "DISQUALIFIED";
    const passed = !disqualified && !!postAssessment && postAssessment.raw >= postPassing;
    const resultStatus = disqualified
      ? "DISQUALIFIED"
      : postAssessment
        ? (passed ? "PASS" : "FAIL")
        : "INCOMPLETE";

    if (preAssessment) {

      sumPre += preAssessment.display;
      countPre++;

    }

    if (postAssessment && !disqualified) {

      sumPost += postAssessment.display;
      countPost++;

      if (passed) {
        passCount++;
      }

    }

    if (diff !== null) {

      pairedPre += preAssessment.display;
      pairedPost += postAssessment.display;
      sumDiff += diff;
      countPaired++;

    }

    return {

      participant_id: participantId,

      account_id:
        reportParticipantAccountId_(participant),

      player_name:
        reportPlayerName_(participantId, maps),

      connection_status:
        participant.connection_status,

      pre_score: preScore,

      pre_duration: pre
        ? reportNumber_(pre.duration, null)
        : null,

      pre_completed_at: pre
        ? pre.completed_at
        : "",

      pre_attempt_id: pre
        ? pre.attempt_id
        : "",

      pre_session_id: pre
        ? pre.session_id
        : "",

      post_score: postScore,

      post_duration: post
        ? reportNumber_(post.duration, null)
        : null,

      post_completed_at: post
        ? post.completed_at
        : "",

      post_attempt_id: post
        ? post.attempt_id
        : "",

      post_session_id: post
        ? post.session_id
        : "",

      progress_diff: diff,
      post_max_possible_score: post ? effectiveMax : null,
      score_basis: actualMax ? "SNAPSHOT" : "CONFIG_FALLBACK",
      pre_percent: preAssessment ? preAssessment.display : null,
      post_percent: postAssessment ? postAssessment.display : null,
      pre_correct: preAssessment ? preAssessment.correct : null,
      pre_total: preAssessment ? preAssessment.total : null,
      post_correct: postAssessment ? postAssessment.correct : null,
      post_total: postAssessment ? postAssessment.total : null,
      passing_percent: postPassing,
      min_correct_answers: postAssessment ? Math.ceil(postAssessment.total * postPassing / 100) : null,
      knowledge_level: postAssessment ? knowledgeLevel_(postAssessment.raw) : "",
      result_status: resultStatus,

      passed: passed

    };

  });


  // ----------------------------------------------------------
  // 12.6 Summary statistics
  // ----------------------------------------------------------

  return {

    room: room,

    summary: {

      total_participants: participants.length,

      pre_completed_count: countPre,

      post_completed_count: countPost,

      paired_completed_count: countPaired,

      avg_pre: countPre > 0
        ? reportRound_(sumPre / countPre)
        : 0,

      avg_post: countPost > 0
        ? reportRound_(sumPost / countPost)
        : 0,

      paired_avg_pre: countPaired ? reportRound_(pairedPre / countPaired) : null,
      paired_avg_post: countPaired ? reportRound_(pairedPost / countPaired) : null,
      avg_diff: countPaired > 0
        ? reportRound_(sumDiff / countPaired)
        : 0,

      pass_count: passCount,

      pass_rate: countPost > 0
        ? reportRound_(
            passCount / countPost * 100
          )
        : 0,

      passing_percent: reportRoomPassing_(reportSessions, room),

      min_correct_answers: (rows.find(function(row) { return row.min_correct_answers; }) || {}).min_correct_answers || null,

      passing_threshold: usedMax.size === 1 ? [...usedMax][0] * passingPercent / 100 : usedMax.size > 1 ? null : passingScoreThreshold,

      max_possible_score: usedMax.size === 1 ? [...usedMax][0] : usedMax.size > 1 ? null : maxPossibleScore

    },

    records: rows

  };

}


// ============================================================
// 13. LEADERBOARD FILTER
// ============================================================

function reportLeaderboardMatches_(entry, payload) {

  const p = payload || {};

  const mode = reportText_(
    p.mode
  ).toUpperCase();

  const roomId = reportText_(p.room_id);

  const stageId = reportText_(p.stage_id);

  const activityType = reportText_(
    p.activity_type
  ).toUpperCase();

  const entryRoom = reportText_(entry.room_id);

  const entryType = reportText_(
    entry.activity_type
  ).toUpperCase();

  const isFree =
    entryRoom === "FREE_PLAY" ||
    entryType === "FREE";

  if (
    mode &&
    !["FREE", "ROOM", "ALL"].includes(mode)
  ) {

    throw new Error(
      "Leaderboard mode ไม่ถูกต้อง"
    );

  }

  if (mode === "FREE" && !isFree) {
    return false;
  }

  if (mode === "ROOM" && isFree) {
    return false;
  }

  if (roomId && entryRoom !== roomId) {
    return false;
  }

  if (
    stageId &&
    reportText_(entry.stage_id) !== stageId
  ) {
    return false;
  }

  if (
    activityType &&
    entryType !== activityType
  ) {
    return false;
  }

  return true;

}


// ============================================================
// 14. GET PUBLIC LEADERBOARD
// ============================================================

function getLeaderboard(payload) {

  // Public API ไม่สามารถขอดูอันดับที่ถูกซ่อน

  return reportGetLeaderboard_(
    payload || {},
    false
  );

}


// ============================================================
// 15. GET ADMIN LEADERBOARD
// ============================================================

function getAdminLeaderboard(token, payload) {

  checkAdminPermission(token, "ADMIN");

  const p = payload || {};

  return reportGetLeaderboard_(
    p,
    reportBoolean_(p.include_hidden)
  );

}


// ============================================================
// 16. LEADERBOARD INTERNAL IMPLEMENTATION
// ============================================================

function reportGetLeaderboard_(
  payload,
  includeHidden
) {

  const p = payload || {};

  const limit = Math.max(
    1,
    Math.min(
      500,
      Math.floor(
        reportNumber_(p.limit, 50) || 50
      )
    )
  );

  const maps = reportLookupMaps_();

  let entries = getSheetDataAsObjects(
    "Leaderboards"
  );

  entries = entries.filter(entry => {

    if (
      !includeHidden &&
      !reportBoolean_(entry.is_visible)
    ) {

      return false;

    }

    return reportLeaderboardMatches_(
      entry,
      p
    );

  });


  // คะแนนมากไปน้อย
  // เวลาน้อยไปมาก

  entries.sort((a, b) => {

    const scoreDiff =
      reportNumber_(b.score) -
      reportNumber_(a.score);

    if (scoreDiff !== 0) {
      return scoreDiff;
    }

    const durationDiff =
      reportNumber_(
        a.duration,
        Number.MAX_SAFE_INTEGER
      ) -
      reportNumber_(
        b.duration,
        Number.MAX_SAFE_INTEGER
      );

    if (durationDiff !== 0) {
      return durationDiff;
    }

    return reportDateTime_(a.created_at) -
      reportDateTime_(b.created_at);

  });


  return entries

    .slice(0, limit)

    .map((item, index) => ({

      rank: index + 1,

      leaderboard_id: item.leaderboard_id,

      attempt_id: item.attempt_id,

      participant_id: item.participant_id,

      player_name: reportPlayerName_(
        item.participant_id,
        maps
      ),

      room_id: item.room_id,

      room_name: reportRoomName_(
        item.room_id,
        maps
      ),

      stage_id: item.stage_id,

      stage_name: reportStageName_(
        item.stage_id,
        maps
      ),

      activity_type: item.activity_type,

      score: reportNumber_(item.score),

      duration: reportNumber_(item.duration),

      created_at: item.created_at,

      is_visible: reportBoolean_(
        item.is_visible
      )

    }));

}


// ============================================================
// 17. RESET LEADERBOARD
// ============================================================

// Version 1.1.1
// ซ่อนอันดับเท่านั้น
// ไม่ลบ GameAttempts หรือ Answers
// บังคับยืนยันและระบุขอบเขตก่อน Reset

function resetLeaderboard(token, payload) {

  const session = checkAdminPermission(
    token,
    "ADMIN"
  );

  const p = payload || {};

  const mode = reportText_(
    p.mode
  ).toUpperCase();


  // ----------------------------------------------------------
  // 17.1 Validate reset confirmation
  // ----------------------------------------------------------

  if (p.confirm_reset !== true) {

    throw new Error(
      "กรุณายืนยันการซ่อนอันดับ"
    );

  }


  // ----------------------------------------------------------
  // 17.2 Validate reset mode
  // ----------------------------------------------------------

  if (
    !["FREE", "ROOM", "ALL"].includes(mode)
  ) {

    throw new Error(
      "กรุณาระบุขอบเขตการ Reset"
    );

  }


  // ----------------------------------------------------------
  // 17.3 Require room ID for room reset
  // ----------------------------------------------------------

  if (
    mode === "ROOM" &&
    !reportText_(p.room_id)
  ) {

    throw new Error(
      "กรุณาระบุห้องที่ต้องการ Reset"
    );

  }


  // ----------------------------------------------------------
  // 17.4 Protect global reset
  // ----------------------------------------------------------

  if (
    mode === "ALL" &&
    !reportText_(p.room_id) &&
    !reportText_(p.stage_id) &&
    !reportText_(p.activity_type)
  ) {

    checkAdminPermission(
      token,
      "SUPER_ADMIN"
    );

    if (p.confirm_all !== true) {

      throw new Error(
        "กรุณายืนยันการ Reset ทั้งระบบ"
      );

    }

  }


  // ----------------------------------------------------------
  // 17.5 Execute reset with script lock
  // ----------------------------------------------------------

  return withScriptLock(() => {

    const entries = getSheetDataAsObjects(
      "Leaderboards"
    );

    let hiddenCount = 0;

    entries.forEach(entry => {

      if (

        reportLeaderboardMatches_(entry, p) &&

        reportBoolean_(entry.is_visible)

      ) {

        const updated = updateRowById(

          "Leaderboards",

          "leaderboard_id",

          entry.leaderboard_id,

          {
            is_visible: false
          }

        );

        if (updated) {
          hiddenCount++;
        }

      }

    });


    // --------------------------------------------------------
    // 17.6 Activity log
    // --------------------------------------------------------

    logActivity(

      session.admin_id,

      "",

      "RESET_LEADERBOARD",

      "Hid " + hiddenCount +
        " leaderboard entries"

    );


    // --------------------------------------------------------
    // 17.7 Return original response structure
    // --------------------------------------------------------

    return {

      hidden_count: hiddenCount

    };

  });

}


// ============================================================
// 18. TOGGLE LEADERBOARD VISIBILITY
// ============================================================

// Version 1.1.1
// ใช้ค่า is_visible จาก Frontend โดยตรง
// ป้องกันการสลับสถานะกลับเมื่อส่งคำสั่งซ้ำ

function toggleLeaderboardVisibility(
  token,
  payload
) {

  const session = checkAdminPermission(
    token,
    "ADMIN"
  );

  const p = payload || {};

  const leaderboardId = reportText_(
    p.leaderboard_id
  );


  // ----------------------------------------------------------
  // 18.1 Validate leaderboard ID
  // ----------------------------------------------------------

  if (!leaderboardId) {

    throw new Error(
      "กรุณาระบุ leaderboard_id"
    );

  }


  // ----------------------------------------------------------
  // 18.2 Validate explicit visibility value
  // ----------------------------------------------------------

  if (typeof p.is_visible !== "boolean") {

    throw new Error(
      "กรุณาระบุ is_visible เป็น boolean"
    );

  }

  const visible = p.is_visible;


  // ----------------------------------------------------------
  // 18.3 Execute update with script lock
  // ----------------------------------------------------------

  return withScriptLock(() => {

    const target = getSheetDataAsObjects(
      "Leaderboards"
    ).find(entry =>

      reportText_(entry.leaderboard_id) ===
        leaderboardId

    );

    if (!target) {

      throw new Error(
        "ไม่พบรายการอันดับที่ระบุ"
      );

    }


    // --------------------------------------------------------
    // 18.4 Idempotent visibility control
    // --------------------------------------------------------

    if (
      reportBoolean_(target.is_visible) === visible
    ) {

      return true;

    }


    // --------------------------------------------------------
    // 18.5 Update leaderboard visibility
    // --------------------------------------------------------

    const updated = updateRowById(

      "Leaderboards",

      "leaderboard_id",

      leaderboardId,

      {
        is_visible: visible
      }

    );


    // --------------------------------------------------------
    // 18.6 Activity log
    // --------------------------------------------------------

    logActivity(

      session.admin_id,

      "",

      "TOGGLE_LEADERBOARD",

      leaderboardId +
        " visibility=" +
        visible

    );


    // --------------------------------------------------------
    // 18.7 Return original response structure
    // --------------------------------------------------------

    return updated;

  });

}


// ============================================================
// END OF PART 2/5
// ============================================================
// ============================================================
// BUU LIBRARY QUEST
// ReportManager.gs v1.1.1
// PART 3/5
// ============================================================


// ============================================================
// 19. PLAYER HISTORY
// ============================================================

// ผู้เล่นดูได้เฉพาะประวัติของบัญชีตัวเอง
// ต้องส่ง Firebase ID Token

function getPlayerHistory(payload) {

  const p = payload || {};

  const account = reportRequirePlayerAccount_(p);

  const maps = reportLookupMaps_();

  let participants = maps.participants.filter(
    participant =>

      reportParticipantAccountId_(participant) ===
        reportText_(account.account_id)

  );

  if (p.participant_id) {

    const participant =
      reportRequireParticipantOwner_(
        p,
        account
      );

    participants = [participant];

  }

  if (p.room_id) {

    participants = participants.filter(
      participant =>

        reportText_(participant.room_id) ===
          reportText_(p.room_id)

    );

  }

  const allowedIds = new Set(

    participants.map(participant =>

      reportText_(participant.participant_id)

    )

  );

  return reportBuildHistory_(
    allowedIds,
    p,
    maps
  );

}


// ============================================================
// 20. ADMIN PLAYER HISTORY
// ============================================================

function getAdminPlayerHistory(token, payload) {

  checkAdminPermission(token, "ADMIN");

  const p = payload || {};

  const participantId = reportText_(
    p.participant_id
  );

  const accountId = reportText_(
    p.account_id
  );

  if (!participantId && !accountId) {

    throw new Error(
      "กรุณาระบุ participant_id หรือ account_id"
    );

  }

  const maps = reportLookupMaps_();

  const allowedIds = new Set(

    maps.participants

      .filter(participant =>

        (
          !participantId ||

          reportText_(
            participant.participant_id
          ) === participantId
        ) &&

        (
          !accountId ||

          reportParticipantAccountId_(
            participant
          ) === accountId
        )

      )

      .map(participant =>

        reportText_(
          participant.participant_id
        )

      )

  );

  return reportBuildHistory_(
    allowedIds,
    p,
    maps
  );

}


// ============================================================
// 21. BUILD HISTORY RECORDS
// ============================================================

function reportBuildHistory_(
  allowedIds,
  payload,
  maps
) {

  const p = payload || {};

  const limit = Math.max(
    1,
    Math.min(
      1000,
      Math.floor(
        reportNumber_(p.limit, 500) || 500
      )
    )
  );

  return getSheetDataAsObjects("GameAttempts")

    .filter(attempt =>

      allowedIds.has(
        reportText_(attempt.participant_id)
      ) &&

      (
        !p.room_id ||

        reportText_(attempt.room_id) ===
          reportText_(p.room_id)
      ) &&

      (
        !p.stage_id ||

        reportText_(attempt.stage_id) ===
          reportText_(p.stage_id)
      )

    )

    .sort((a, b) =>

      reportDateTime_(
        b.completed_at || b.started_at
      ) -

      reportDateTime_(
        a.completed_at || a.started_at
      )

    )

    .slice(0, limit)

    .map(attempt => ({

      ...attempt,

      player_name: reportPlayerName_(
        attempt.participant_id,
        maps
      ),

      stage_name: reportStageName_(
        attempt.stage_id,
        maps
      ),

      room_name: reportRoomName_(
        attempt.room_id,
        maps
      )

    }));

}


// ============================================================
// 22. EXPORT PRE-POST REPORT CSV
// ============================================================

function exportReportCSV(token, payload) {

  const report = getPrePostReport(
    token,
    payload
  );

  const headers = [

    "รหัสผู้เข้าร่วม (Participant ID)",

    "ชื่อผู้เรียน (Player Name)",

    "คะแนน Pre-test",

    "เวลาที่ใช้ Pre-test (วินาที)",

    "คะแนน Post-test",

    "เวลาที่ใช้ Post-test (วินาที)",

    "ผลต่างเปอร์เซ็นต์คะแนน (Percentage Points)",

    "สถานะการผ่านเกณฑ์ (Pass Status)"

  ];

  const rows = report.records.map(record => [

    record.participant_id,

    record.player_name,

    record.pre_score !== null
      ? record.pre_score
      : "-",

    record.pre_duration !== null
      ? record.pre_duration
      : "-",

    record.post_score !== null
      ? record.post_score
      : "-",

    record.post_duration !== null
      ? record.post_duration
      : "-",

    record.progress_diff !== null
      ? record.progress_diff
      : "-",

    record.post_score === null

      ? "ยังไม่สอบ Post-test"

      : record.passed

        ? "ผ่านเกณฑ์ (PASS)"

        : "ไม่ผ่านเกณฑ์ (FAIL)"

  ]);

  const date = Utilities.formatDate(
    new Date(),
    "Asia/Bangkok",
    "yyyy-MM-dd"
  );

  const roomPin = reportText_(
    report.room.room_pin
  ).replace(/[^a-zA-Z0-9_-]/g, "");

  return {

    filename:
      "BUU_Library_PrePost_Report_" +
      roomPin +
      "_" +
      date +
      ".csv",

    csv: buildUtf8BomCsv(
      headers,
      rows
    )

  };

}


// ============================================================
// 23. EXPORT PLAYER CSV
// ============================================================

function exportPlayerCSV(token, payload) {

  checkAdminPermission(token, "ADMIN");

  const p = payload || {};

  const roomId = reportText_(p.room_id);

  const maps = reportLookupMaps_();

  let participants = maps.participants;

  if (roomId) {

    participants = participants.filter(
      participant =>

        reportText_(participant.room_id) ===
          roomId

    );

  }

  const headers = [

    "รหัสผู้เข้าร่วม (Participant ID)",

    "ห้องอบรม (Room)",

    "ชื่อผู้เรียน (Player Name)",

    "เวลาเข้าร่วม (Joined At)",

    "สถานะการเชื่อมต่อ (Connection)",

    "ใช้งานล่าสุด (Last Seen)",

    "สิทธิ์การเข้าสอบ (Eligibility)",

    "รหัสบัญชีผู้เล่น (Account ID)",

    "สถานะการเชื่อมบัญชี Google"

  ];

  const rows = participants.map(participant => {

    const accountId =
      reportParticipantAccountId_(
        participant
      );

    const account = maps.accountMap.get(
      accountId
    );

    const room = maps.roomMap.get(
      reportText_(participant.room_id)
    );

    const roomName = room

      ? room.activity_name +
        " (PIN: " + room.room_pin + ")"

      : reportRoomName_(
          participant.room_id,
          maps
        );

    return [

      participant.participant_id,

      roomName,

      reportPlayerName_(
        participant.participant_id,
        maps
      ),

      participant.joined_at,

      participant.connection_status,

      participant.last_seen,

      participant.eligibility_status,

      accountId,

      account

        ? "เชื่อมบัญชีแล้ว"

        : "ยังไม่เชื่อมบัญชี"

    ];

  });

  const date = Utilities.formatDate(
    new Date(),
    "Asia/Bangkok",
    "yyyy-MM-dd"
  );

  const safeRoomId = (
    roomId || "ALL"
  ).replace(/[^a-zA-Z0-9_-]/g, "");

  return {

    filename:

      "BUU_Library_Players_" +

      safeRoomId +

      "_" +

      date +

      ".csv",

    csv: buildUtf8BomCsv(
      headers,
      rows
    )

  };

}


// ============================================================
// END OF PART 3/5
// ============================================================
// ============================================================
// BUU LIBRARY QUEST
// ReportManager.gs v1.1.1
// PART 4/5
// ============================================================


// ============================================================
// 24. SUBMIT PLAYER REVIEW
// ============================================================

function submitReview(payload) {
  return submitReviewVerified_(payload, verifyGooglePlayer_((payload || {}).player_token));
}

function submitReviewVerified_(payload, identity) {
  const p = payload || {};
  const account = getSheetDataAsObjects("PlayerAccounts").find(a => reportText_(a.account_id) === reportText_(identity.account_id) && reportText_(a.firebase_uid) === reportText_(identity.firebase_uid) && reportText_(a.status).toUpperCase() === "ACTIVE");
  if (!account) throw new Error("ไม่พบบัญชีผู้เล่นหรือบัญชีถูกระงับ");

  const rating = Number(p.rating);

  const comment = reportText_(
    p.comment
  ).slice(0, 1000);

  let sessionId = reportText_(
    p.session_id
  );

  if (
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 5
  ) {

    throw new Error(
      "กรุณาให้คะแนนความพึงพอใจระหว่าง 1 ถึง 5 ดาว"
    );

  }

  return withScriptLock(() => {

    const participant =
      reportRequireParticipantOwner_(
        p,
        account
      );

    const participantId = reportText_(
      participant.participant_id
    );

    const roomId = reportText_(
      participant.room_id
    );

    if (

      reportText_(
        participant.eligibility_status
      ).toUpperCase() === "DISQUALIFIED"

    ) {

      throw new Error(
        "ผู้เล่นไม่มีสิทธิ์ส่งแบบประเมิน"
      );

    }


    // --------------------------------------------------------
    // Verify session belongs to participant's room
    // --------------------------------------------------------

    if (roomId !== "FREE_PLAY") {
      const attempt = getSheetDataAsObjects("GameAttempts").find(a =>
        reportText_(a.attempt_id) === reportText_(p.attempt_id) &&
        reportText_(a.participant_id) === participantId &&
        reportText_(a.room_id) === roomId &&
        reportText_(a.session_type).toUpperCase() === "POST" &&
        reportCompletedAttempt_(a)
      );
      if (!attempt || !attempt.session_id) throw new Error("ไม่พบผล Post-test ที่บันทึกแล้ว");
      sessionId = reportText_(attempt.session_id);
    }

    if (sessionId) {

      const session = getSheetDataAsObjects(
        "RoomSessions"
      ).find(item =>

        reportText_(item.session_id) ===
          sessionId &&

        reportText_(item.room_id) ===
          roomId

      );

      if (!session) {

        throw new Error(
          "ไม่พบกิจกรรมที่ตรงกับห้องของผู้เล่น"
        );

      }

      const membership = getSheetDataAsObjects(
        "SessionParticipants"
      ).find(item =>

        reportText_(item.session_id) ===
          sessionId &&

        reportText_(item.participant_id) ===
          participantId

      );

      if (!membership) {

        throw new Error(
          "ผู้เล่นไม่ได้เข้าร่วมกิจกรรมนี้"
        );

      }

    }


    // --------------------------------------------------------
    // Update existing review instead of creating duplicates
    // --------------------------------------------------------

    const existing = getSheetDataAsObjects(
      "Reviews"
    ).find(review =>

      reportText_(review.participant_id) ===
        participantId &&

      reportText_(review.room_id) ===
        roomId &&

      reportText_(review.session_id) ===
        sessionId

    );

    if (existing) {

      return updateRowById(

        "Reviews",

        "review_id",

        existing.review_id,

        {

          rating: rating,

          comment: comment

        }

      );

    }


    // --------------------------------------------------------
    // Create review
    // --------------------------------------------------------

    const review = {

      review_id: generateId("REV"),

      participant_id: participantId,

      room_id: roomId,

      session_id: sessionId,

      rating: rating,

      comment: comment,

      created_at: new Date().toISOString()

    };

    appendRowObject(
      "Reviews",
      review
    );

    return review;

  });

}


// ============================================================
// 25. GET ADMIN REVIEWS
// ============================================================

function getReviews(token, payload) {

  checkAdminPermission(token, "ADMIN");

  const p = payload || {};

  const roomId = reportText_(p.room_id);

  const sessionId = reportText_(
    p.session_id
  );

  const maps = reportLookupMaps_();

  return getSheetDataAsObjects("Reviews")

    .filter(review =>

      (
        !roomId ||

        reportText_(review.room_id) === roomId
      ) &&

      (
        !sessionId ||

        reportText_(review.session_id) === sessionId
      )

    )

    .sort((a, b) =>

      reportDateTime_(b.created_at) -

      reportDateTime_(a.created_at)

    )

    .map(review => ({

      ...review,

      player_name: reportPlayerName_(
        review.participant_id,
        maps
      ),

      room_name: reportRoomName_(
        review.room_id,
        maps
      )

    }));

}


// ============================================================
// 26. TEST REPORT MANAGER
// ============================================================

// Read-only test
// ไม่เพิ่ม ไม่แก้ไข ไม่ลบข้อมูล

function testReportManager() {

  const checks = {

    escapeCsvCell:
      typeof escapeCsvCell === "function",

    buildUtf8BomCsv:
      typeof buildUtf8BomCsv === "function",

    getPrePostReport:
      typeof getPrePostReport === "function",

    getLeaderboard:
      typeof getLeaderboard === "function",

    getAdminLeaderboard:
      typeof getAdminLeaderboard === "function",

    resetLeaderboard:
      typeof resetLeaderboard === "function",

    toggleLeaderboardVisibility:
      typeof toggleLeaderboardVisibility === "function",

    getPlayerHistory:
      typeof getPlayerHistory === "function",

    getAdminPlayerHistory:
      typeof getAdminPlayerHistory === "function",

    exportReportCSV:
      typeof exportReportCSV === "function",

    exportPlayerCSV:
      typeof exportPlayerCSV === "function",

    submitReview:
      typeof submitReview === "function",

    getReviews:
      typeof getReviews === "function",

    verifyGooglePlayer:
      typeof verifyGooglePlayer_ === "function",

    checkAdminPermission:
      typeof checkAdminPermission === "function",

    getSheetDataAsObjects:
      typeof getSheetDataAsObjects === "function",

    withScriptLock:
      typeof withScriptLock === "function",

    updateRowById:
      typeof updateRowById === "function",

    appendRowObject:
      typeof appendRowObject === "function",

    generateId:
      typeof generateId === "function",

    logActivity:
      typeof logActivity === "function"

  };

  let passed = 0;
  let missing = 0;

  console.log("==========================");
  console.log("REPORT MANAGER TEST");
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
// 27. TEST REPORT DATA
// ============================================================

// ตรวจสอบการอ่านฐานข้อมูลและการจัดอันดับ
// ไม่แก้ไขข้อมูลจริง

function testReportData() {

  const tables = [

    "PlayerAccounts",

    "Participants",

    "GameRooms",

    "Stages",

    "GameAttempts",

    "Leaderboards",

    "Reviews",

    "RoomSessions",

    "SessionParticipants",

    "SystemSettings"

  ];

  let passed = 0;
  let failed = 0;

  console.log("==========================");
  console.log("REPORT DATA TEST");
  console.log("==========================");

  tables.forEach(name => {

    try {

      const rows = getSheetDataAsObjects(name);

      if (!Array.isArray(rows)) {

        throw new Error(
          "Invalid table data"
        );

      }

      passed++;

      console.log(

        "PASS: " + name +

        " | Rows: " + rows.length

      );

    } catch (err) {

      failed++;

      console.error(

        "FAIL: " + name +

        " | " + String(err.message || err)

      );

    }

  });


  // ----------------------------------------------------------
  // Test public leaderboard
  // ----------------------------------------------------------

  try {

    const leaderboard = getLeaderboard({

      mode: "ALL",

      limit: 10,

      include_hidden: true

    });

    if (!Array.isArray(leaderboard)) {

      throw new Error(
        "Invalid leaderboard result"
      );

    }

    if (

      leaderboard.some(
        item => item.is_visible !== true
      )

    ) {

      throw new Error(
        "Hidden leaderboard entry exposed"
      );

    }

    passed++;

    console.log(
      "PASS: Public leaderboard"
    );

  } catch (err) {

    failed++;

    console.error(

      "FAIL: Public leaderboard | " +

      String(err.message || err)

    );

  }


  // ----------------------------------------------------------
  // Test UTF-8 BOM CSV
  // ----------------------------------------------------------

  try {

    const csv = buildUtf8BomCsv(

      ["ชื่อผู้เล่น", "คะแนน"],

      [["ผู้เล่นทดสอบ", 100]]

    );

    if (csv.charCodeAt(0) !== 65279) {

      throw new Error(
        "UTF-8 BOM not found"
      );

    }

    passed++;

    console.log(
      "PASS: UTF-8 BOM CSV"
    );

  } catch (err) {

    failed++;

    console.error(

      "FAIL: CSV | " +

      String(err.message || err)

    );

  }


  // ----------------------------------------------------------
  // Test CSV formula protection
  // ----------------------------------------------------------

  try {

    const test = escapeCsvCell("=1+1");

    if (test !== "'=1+1") {

      throw new Error(
        "CSV formula protection failed"
      );

    }

    passed++;

    console.log(
      "PASS: CSV formula protection"
    );

  } catch (err) {

    failed++;

    console.error(

      "FAIL: CSV protection | " +

      String(err.message || err)

    );

  }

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
// 28. TEST LEADERBOARD FILTER CONTRACT v1.1.1
// ============================================================

// ทดสอบด้วยข้อมูลจำลองเท่านั้น
// ไม่อ่านหรือแก้ไขข้อมูลใน Google Sheets
// ไม่เรียก resetLeaderboard หรือ toggleLeaderboardVisibility

function testLeaderboardFilterContract() {

  const freeEntry = {

    leaderboard_id: "TEST_FREE_001",
    room_id: "FREE_PLAY",
    stage_id: "STAGE_001",
    activity_type: "FREE",
    is_visible: true

  };

  const preEntry = {

    leaderboard_id: "TEST_PRE_001",
    room_id: "ROOM_001",
    stage_id: "STAGE_001",
    activity_type: "PRE",
    is_visible: true

  };

  const postEntry = {

    leaderboard_id: "TEST_POST_001",
    room_id: "ROOM_001",
    stage_id: "STAGE_001",
    activity_type: "POST",
    is_visible: true

  };

  const otherRoomEntry = {

    leaderboard_id: "TEST_PRE_002",
    room_id: "ROOM_002",
    stage_id: "STAGE_002",
    activity_type: "PRE",
    is_visible: true

  };

  const checks = [

    {

      name: "ALL mode accepts Free Play",

      run: () =>

        reportLeaderboardMatches_(
          freeEntry,
          { mode: "ALL" }
        ) === true

    },

    {

      name: "ALL mode accepts Room",

      run: () =>

        reportLeaderboardMatches_(
          preEntry,
          { mode: "ALL" }
        ) === true

    },

    {

      name: "FREE mode accepts Free Play",

      run: () =>

        reportLeaderboardMatches_(
          freeEntry,
          { mode: "FREE" }
        ) === true

    },

    {

      name: "FREE mode excludes Room",

      run: () =>

        reportLeaderboardMatches_(
          preEntry,
          { mode: "FREE" }
        ) === false

    },

    {

      name: "ROOM mode excludes Free Play",

      run: () =>

        reportLeaderboardMatches_(
          freeEntry,
          { mode: "ROOM" }
        ) === false

    },

    {

      name: "ROOM mode accepts selected room",

      run: () =>

        reportLeaderboardMatches_(
          preEntry,
          {
            mode: "ROOM",
            room_id: "ROOM_001"
          }
        ) === true

    },

    {

      name: "ROOM mode excludes other rooms",

      run: () =>

        reportLeaderboardMatches_(
          otherRoomEntry,
          {
            mode: "ROOM",
            room_id: "ROOM_001"
          }
        ) === false

    },

    {

      name: "PRE filter accepts Pre-test",

      run: () =>

        reportLeaderboardMatches_(
          preEntry,
          {
            mode: "ROOM",
            room_id: "ROOM_001",
            activity_type: "PRE"
          }
        ) === true

    },

    {

      name: "PRE filter excludes Post-test",

      run: () =>

        reportLeaderboardMatches_(
          postEntry,
          {
            mode: "ROOM",
            room_id: "ROOM_001",
            activity_type: "PRE"
          }
        ) === false

    },

    {

      name: "POST filter accepts Post-test",

      run: () =>

        reportLeaderboardMatches_(
          postEntry,
          {
            mode: "ROOM",
            room_id: "ROOM_001",
            activity_type: "POST"
          }
        ) === true

    },

    {

      name: "POST filter excludes Pre-test",

      run: () =>

        reportLeaderboardMatches_(
          preEntry,
          {
            mode: "ROOM",
            room_id: "ROOM_001",
            activity_type: "POST"
          }
        ) === false

    },

    {

      name: "Stage filter accepts selected stage",

      run: () =>

        reportLeaderboardMatches_(
          freeEntry,
          {
            mode: "FREE",
            stage_id: "STAGE_001"
          }
        ) === true

    },

    {

      name: "Stage filter excludes other stages",

      run: () =>

        reportLeaderboardMatches_(
          freeEntry,
          {
            mode: "FREE",
            stage_id: "STAGE_002"
          }
        ) === false

    },

    {

      name: "Combined room and stage filter",

      run: () =>

        reportLeaderboardMatches_(
          preEntry,
          {
            mode: "ROOM",
            room_id: "ROOM_001",
            stage_id: "STAGE_001",
            activity_type: "PRE"
          }
        ) === true

    },

    {

      name: "Invalid mode is rejected",

      run: () => {

        try {

          reportLeaderboardMatches_(
            freeEntry,
            { mode: "INVALID" }
          );

          return false;

        } catch (err) {

          return true;

        }

      }

    }

  ];

  let passed = 0;
  let failed = 0;

  const results = [];

  console.log("==========================");
  console.log("LEADERBOARD FILTER CONTRACT TEST");
  console.log("VERSION: 1.1.1");
  console.log("==========================");

  checks.forEach(test => {

    try {

      const success = test.run() === true;

      if (success) {

        passed++;

        console.log("PASS: " + test.name);

      } else {

        failed++;

        console.error("FAIL: " + test.name);

      }

      results.push({

        name: test.name,

        passed: success

      });

    } catch (err) {

      failed++;

      const message = String(
        err.message || err
      );

      console.error(

        "FAIL: " +

        test.name +

        " | " +

        message

      );

      results.push({

        name: test.name,

        passed: false,

        error: message

      });

    }

  });

  console.log("==========================");

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log("TOTAL: " + checks.length);

  console.log("==========================");

  return {

    version: "1.1.1",

    passed: passed,

    failed: failed,

    total: checks.length,

    results: results

  };

}


// ============================================================
// END OF PART 4/5
// ============================================================
// ============================================================
// BUU LIBRARY QUEST
// ReportManager.gs v1.1.1
// PART 5/5
// ============================================================


// ============================================================
// 29. REPAIR PARTICIPANTS DATABASE SCHEMA
// ============================================================

function repairParticipantsSchema() {

  // ----------------------------------------------------------
  // 29.1 Database configuration
  // ----------------------------------------------------------

  const spreadsheetId =
    "13v-V1Ye-ih4L6jufMLL1uajfjCzfepic2PyNNUFhxmA";

  if (!spreadsheetId) {

    throw new Error(
      "กรุณาระบุ Spreadsheet ID ของฐานข้อมูลก่อน Run"
    );

  }

  if (typeof withScriptLock !== "function") {

    throw new Error(
      "ไม่พบฟังก์ชัน withScriptLock"
    );

  }

  return withScriptLock(() => {

    console.log("==========================");
    console.log("PARTICIPANTS SCHEMA REPAIR");
    console.log("VERSION: 1.1.1");
    console.log("==========================");


    // --------------------------------------------------------
    // 29.2 Open database
    // --------------------------------------------------------

    const spreadsheet =
      SpreadsheetApp.openById(spreadsheetId);

    console.log(
      "Database: " + spreadsheet.getName()
    );

    const sheet =
      spreadsheet.getSheetByName("Participants");

    if (!sheet) {

      throw new Error(
        "ไม่พบตาราง Participants"
      );

    }

    console.log(
      "PASS: Participants sheet found"
    );


    // --------------------------------------------------------
    // 29.3 Read existing schema
    // --------------------------------------------------------

    const lastColumn = sheet.getLastColumn();

    const beforeRows = sheet.getLastRow();

    if (lastColumn < 1 || beforeRows < 1) {

      throw new Error(
        "ตาราง Participants ไม่มีหัวคอลัมน์"
      );

    }

    const headers = sheet
      .getRange(1, 1, 1, lastColumn)
      .getValues()[0]
      .map(value => String(value).trim());

    console.log(
      "Existing columns: " + headers.join(", ")
    );

    console.log(
      "Rows before: " + beforeRows
    );


    // --------------------------------------------------------
    // 29.4 Validate existing required columns
    // --------------------------------------------------------

    const requiredHeaders = [

      "participant_id",

      "room_id",

      "player_name",

      "joined_at",

      "connection_status",

      "last_seen",

      "eligibility_status",

      "participant_token_hash"

    ];

    const missingHeaders =
      requiredHeaders.filter(
        header => !headers.includes(header)
      );

    if (missingHeaders.length > 0) {

      throw new Error(

        "ตาราง Participants ขาดคอลัมน์: " +

        missingHeaders.join(", ")

      );

    }

    console.log(
      "PASS: Existing required columns"
    );


    // --------------------------------------------------------
    // 29.5 Check duplicate account_id columns
    // --------------------------------------------------------

    const existingColumns = headers.filter(

      header => header === "account_id"

    );

    if (existingColumns.length > 1) {

      throw new Error(
        "พบคอลัมน์ account_id ซ้ำ"
      );

    }


    // --------------------------------------------------------
    // 29.6 Skip repair if account_id already exists
    // --------------------------------------------------------

    if (existingColumns.length === 1) {

      const columnIndex =
        headers.indexOf("account_id") + 1;

      const actualHeader = sheet
        .getRange(1, columnIndex)
        .getValue();

      if (actualHeader !== "account_id") {

        throw new Error(
          "หัวคอลัมน์ account_id มีช่องว่างหรือรูปแบบไม่ถูกต้อง"
        );

      }

      console.log(
        "PASS: account_id already exists"
      );

      console.log(
        "Column index: " + columnIndex
      );

      console.log(
        "No database changes required"
      );

      console.log("==========================");

      return {

        success: true,

        changed: false,

        table: "Participants",

        column: "account_id",

        column_index: columnIndex,

        message: "account_id already exists"

      };

    }


    // --------------------------------------------------------
    // 29.7 Prepare new column
    // --------------------------------------------------------

    const targetColumn = lastColumn + 1;

    if (targetColumn > sheet.getMaxColumns()) {

      sheet.insertColumnAfter(lastColumn);

    }

    const targetCell =
      sheet.getRange(1, targetColumn);

    if (!targetCell.isBlank()) {

      throw new Error(
        "คอลัมน์เป้าหมายไม่ว่าง ยกเลิกการซ่อมแซม"
      );

    }


    // --------------------------------------------------------
    // 29.8 Add account_id header
    // --------------------------------------------------------

    targetCell.setValue("account_id");

    SpreadsheetApp.flush();

    console.log(
      "PASS: account_id column added"
    );

    console.log(
      "Column index: " + targetColumn
    );


    // --------------------------------------------------------
    // 29.9 Verify new column
    // --------------------------------------------------------

    const actualHeader = sheet
      .getRange(1, targetColumn)
      .getValue();

    if (actualHeader !== "account_id") {

      throw new Error(
        "ไม่สามารถตรวจสอบคอลัมน์ account_id ได้"
      );

    }

    console.log(
      "PASS: account_id header verified"
    );


    // --------------------------------------------------------
    // 29.10 Verify existing row count
    // --------------------------------------------------------

    const afterRows = sheet.getLastRow();

    console.log(
      "Rows before: " + beforeRows
    );

    console.log(
      "Rows after: " + afterRows
    );

    if (beforeRows !== afterRows) {

      throw new Error(
        "จำนวนแถวเปลี่ยนแปลง กรุณาตรวจสอบฐานข้อมูล"
      );

    }

    console.log(
      "PASS: Row count preserved"
    );


    // --------------------------------------------------------
    // 29.11 Verify final database schema
    // --------------------------------------------------------

    const finalHeaders = sheet
      .getRange(
        1,
        1,
        1,
        sheet.getLastColumn()
      )
      .getValues()[0]
      .map(value => String(value).trim());

    const finalRequiredHeaders = [

      ...requiredHeaders,

      "account_id"

    ];

    const finalMissingHeaders =
      finalRequiredHeaders.filter(

        header => !finalHeaders.includes(header)

      );

    if (finalMissingHeaders.length > 0) {

      throw new Error(

        "Schema verification failed: " +

        finalMissingHeaders.join(", ")

      );

    }

    const finalAccountColumns =
      finalHeaders.filter(
        header => header === "account_id"
      );

    if (finalAccountColumns.length !== 1) {

      throw new Error(
        "จำนวนคอลัมน์ account_id ไม่ถูกต้อง"
      );

    }

    console.log(
      "PASS: Final database schema verified"
    );


    // --------------------------------------------------------
    // 29.12 Return repair result
    // --------------------------------------------------------

    console.log("==========================");

    console.log(
      "SCHEMA REPAIR COMPLETED"
    );

    console.log("==========================");

    return {

      success: true,

      changed: true,

      table: "Participants",

      column: "account_id",

      column_index: targetColumn,

      rows_before: beforeRows,

      rows_after: afterRows,

      message: "Participants schema repaired"

    };

  });

}


// ============================================================
// END OF PART 5/5
// ============================================================

// ============================================================
// END OF FILE
// BUU LIBRARY QUEST
// ReportManager.gs
// Version: 1.1.1
// ============================================================
// ============================================================
// TEMPORARY INTEGRATION TEST
// Step 18.10.10.4.2
// Leaderboard Data Retrieval
// ============================================================

function testLeaderboardDataRetrieval() {

  let passed = 0;
  let failed = 0;

  const results = [];

  function check(name, condition) {

    if (condition) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

    results.push({
      name: name,
      passed: Boolean(condition)
    });

  }

  console.log("==============================");
  console.log("LEADERBOARD DATA RETRIEVAL TEST");
  console.log("==============================");

  try {

    const raw = getSheetDataAsObjects(
      "Leaderboards"
    );

    check(
      "01 - Database returns array",
      Array.isArray(raw)
    );

    console.log(
      "Database records: " + raw.length
    );

    const visibleRows = raw.filter(row =>
      reportBoolean_(row.is_visible)
    );

    console.log(
      "Visible records: " + visibleRows.length
    );

    console.log(
      "Hidden records: " +
      (raw.length - visibleRows.length)
    );

    const data = getLeaderboard({
      mode: "ALL",
      limit: 500
    });

    check(
      "02 - Public leaderboard returns array",
      Array.isArray(data)
    );

    check(
      "03 - Public leaderboard record count",
      data.length === Math.min(
        visibleRows.length,
        500
      )
    );

    check(
      "04 - Hidden records excluded",
      data.every(row =>
        row.is_visible === true
      )
    );

    check(
      "05 - Leaderboard IDs available",
      data.every(row =>
        Boolean(row.leaderboard_id)
      )
    );

    check(
      "06 - Participant IDs available",
      data.every(row =>
        Boolean(row.participant_id)
      )
    );

    check(
      "07 - Player names available",
      data.every(row =>
        typeof row.player_name === "string" &&
        row.player_name.trim().length > 0
      )
    );

    check(
      "08 - Scores are valid numbers",
      data.every(row =>
        Number.isFinite(row.score)
      )
    );

    check(
      "09 - Durations are valid numbers",
      data.every(row =>
        Number.isFinite(row.duration) &&
        row.duration >= 0
      )
    );

    check(
      "10 - Rank sequence correct",
      data.every((row, index) =>
        row.rank === index + 1
      )
    );

    check(
      "11 - Score sorting correct",
      data.every((row, index) =>
        index === 0 ||
        data[index - 1].score >= row.score
      )
    );

    check(
      "12 - Limit parameter respected",
      getLeaderboard({
        mode: "ALL",
        limit: 1
      }).length === Math.min(
        visibleRows.length,
        1
      )
    );

    const adminData = reportGetLeaderboard_(
      {
        mode: "ALL",
        limit: 500
      },
      true
    );

    check(
      "13 - Internal admin retrieval returns array",
      Array.isArray(adminData)
    );

    check(
      "14 - Internal admin retrieval includes all records",
      adminData.length === Math.min(
        raw.length,
        500
      )
    );

    const rawIds = new Set(
      raw.map(row =>
        String(row.leaderboard_id).trim()
      )
    );

    check(
      "15 - Returned records exist in database",
      adminData.every(row =>
        rawIds.has(
          String(row.leaderboard_id).trim()
        )
      )
    );

    console.log("------------------------------");

    console.log(
      "Public records: " + data.length
    );

    console.log(
      "Internal admin records: " +
      adminData.length
    );

    if (data.length === 0) {

      console.warn(
        "WARNING: No visible records. " +
        "Record-level tests require sample data."
      );

    }

    if (adminData.length === 0) {

      console.warn(
        "WARNING: Leaderboard database is empty."
      );

    }

  } catch (error) {

    failed++;

    console.error(
      "FATAL ERROR: " +
      String(error.message || error)
    );

  }

  console.log("==============================");

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log("TOTAL EXECUTED: " + (passed + failed));

  console.log("EXPECTED CHECKS: 15");

  console.log("==============================");

  return {

    passed: passed,

    failed: failed,

    expected: 15,

    success: passed === 15 && failed === 0,

    results: results

  };

}

// ============================================================
// END OF TEMPORARY INTEGRATION TEST
// ============================================================