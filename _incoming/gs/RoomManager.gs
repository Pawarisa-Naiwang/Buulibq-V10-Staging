
// ============================================================
// BUU LIBRARY QUEST
// RoomManager.gs
// Room & Participant Manager
// Google Authentication / Firebase UID
// ============================================================


// ============================================================
// 1. GENERATE ROOM PIN
// ============================================================

function generateRoomPin(digits = 4) {

  const rooms = getSheetDataAsObjects("GameRooms");

  const activePins = new Set(
    rooms
      .filter(r =>
        String(r.room_status).toUpperCase() !== "CLOSED"
      )
      .map(r => String(r.room_pin))
  );

  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;

  for (let attempt = 0; attempt < 200; attempt++) {

    const candidate = String(
      Math.floor(min + Math.random() * (max - min + 1))
    );

    if (!activePins.has(candidate)) {
      return candidate;
    }

  }

  throw new Error(
    "ไม่สามารถสร้างรหัส PIN ห้องอบรมได้ กรุณาลองใหม่อีกครั้ง"
  );

}


// ============================================================
// 2. ADMIN: CREATE ROOM
// ============================================================

function createRoom(token, payload) {

  const session = checkAdminPermission(token, "ADMIN");

  payload = payload || {};

  const activityName = String(
    payload.activity_name || ""
  ).trim();

  const description = String(
    payload.description || ""
  ).trim();

  const stageId = String(
    payload.stage_id || "STG_01"
  ).trim();

  const activityDate = String(
    payload.activity_date ||
    new Date().toISOString().split("T")[0]
  ).trim();

  const customPin = String(
    payload.room_pin || ""
  ).trim();

  if (!activityName) {
    throw new Error("กรุณาระบุชื่อกิจกรรมอบรม");
  }

  return withScriptLock(() => {

    try { migrateDatabaseSchema(); } catch (error) {}

    const stages = getSheetDataAsObjects("Stages", true);

    const stageExists = stages.some(s =>
      String(s.stage_id) === stageId
    );

    if (!stageExists) {
      throw new Error(
        "ไม่พบด่านที่เลือก (" + stageId + ")"
      );
    }

    let pin = customPin;

    if (pin) {

      if (!/^\d{4,6}$/.test(pin)) {
        throw new Error(
          "รหัส PIN ต้องเป็นตัวเลข 4–6 หลักเท่านั้น"
        );
      }

      const rooms = getSheetDataAsObjects("GameRooms");

      const duplicate = rooms.some(r =>
        String(r.room_pin) === pin &&
        String(r.room_status).toUpperCase() !== "CLOSED"
      );

      if (duplicate) {
        throw new Error(
          "รหัส PIN " + pin +
          " กำลังถูกใช้งานในห้องอื่น"
        );
      }

    } else {

      pin = generateRoomPin(4);

    }

    const nowIso = new Date().toISOString();

    const newRoom = {

      room_id: generateId("ROOM"),
      room_pin: pin,
      activity_name: activityName,
      description: description,
      stage_id: stageId,
      room_status: "OPEN",
      created_at: nowIso,
      activity_date: activityDate,
      pretest_status: "PENDING",
      posttest_status: "PENDING",
      passing_percent: roomPassingInput_(payload.passing_percent)

    };

    appendRowObject("GameRooms", newRoom);

    logActivity(
      session.admin_id,
      "",
      "CREATE_ROOM",
      "Created room " + newRoom.room_id +
      " (PIN: " + pin + ")"
    );

    return newRoom;

  });

}


// ============================================================
// 3. ADMIN: GET ALL ROOMS
// ============================================================

function getRooms(token, payload) {

  checkAdminPermission(token, "ADMIN");

  try { migrateDatabaseSchema(); } catch (error) {}
  try { purgeInactiveRoomPlayers_(); } catch (error) {}

  const rooms =
    getSheetDataAsObjects("GameRooms");

  const stages =
    getSheetDataAsObjects("Stages", true);

  const participants =
    getSheetDataAsObjects("Participants");

  const stageMap = {};

  stages.forEach(s => {
    stageMap[s.stage_id] = s;
  });

  const sessions = getSheetDataAsObjects("RoomSessions");

  return rooms.map(r => {

    const roomParts = participants.filter(p =>
      String(p.room_id) === String(r.room_id)
    );

    const onlineCount = roomParts.filter(p =>
      String(p.connection_status) === "ONLINE"
    ).length;

    const stage = stageMap[r.stage_id] || null;
    const passing = roomPassingInput_(r.passing_percent, true);
    const questionLimit = Math.max(0, Math.floor(Number(stage && stage.question_limit) || 0));

    return Object.assign({}, r, {

      stage_name:
        stage ? stage.stage_name : r.stage_id,

      passing_percent: passing,

      passing_locked: roomPassingLocked_(sessions, r.room_id),

      min_correct_answers: questionLimit
        ? Math.ceil(questionLimit * passing / 100)
        : null,

      total_participants:
        roomParts.length,

      online_participants:
        onlineCount

    });

  }).reverse();

}


// ============================================================
// 4. ADMIN: GET ROOM DETAILS
// ============================================================

function getRoomDetails(token, payload) {

  checkAdminPermission(token, "ADMIN");

  payload = payload || {};

  const roomId = String(
    payload.room_id || ""
  ).trim();

  if (!roomId) {
    throw new Error("กรุณาระบุ room_id");
  }

  const rooms = getSheetDataAsObjects("GameRooms");

  const room = rooms.find(r =>
    String(r.room_id) === roomId
  );

  if (!room) {
    throw new Error("ไม่พบห้องอบรมที่ระบุ");
  }

  const stages =
    getSheetDataAsObjects("Stages", true);

  const stage = stages.find(s =>
    String(s.stage_id) === String(room.stage_id)
  ) || null;

  const participants =
    getSheetDataAsObjects("Participants")
      .filter(p =>
        String(p.room_id) === roomId
      );

  const sessions =
    getSheetDataAsObjects("RoomSessions")
      .filter(s =>
        String(s.room_id) === roomId
      );

  return {

    room: room,
    stage: stage,
    participants: participants,
    sessions: sessions

  };

}


// ============================================================
// 5. ADMIN: UPDATE ROOM
// ============================================================

function updateRoom(token, payload) {

  const session =
    checkAdminPermission(token, "ADMIN");

  payload = payload || {};

  const roomId = String(
    payload.room_id || ""
  ).trim();

  if (!roomId) {
    throw new Error("กรุณาระบุ room_id");
  }

  return withScriptLock(() => {

    const updates = {};

    if (payload.activity_name !== undefined) {
      updates.activity_name =
        String(payload.activity_name).trim();
    }

    if (payload.description !== undefined) {
      updates.description =
        String(payload.description).trim();
    }

    if (payload.stage_id !== undefined) {
      updates.stage_id =
        String(payload.stage_id).trim();
    }

    if (payload.activity_date !== undefined) {
      updates.activity_date =
        String(payload.activity_date).trim();
    }

    if (payload.passing_percent !== undefined) {
      const sessions = getSheetDataAsObjects("RoomSessions");
      if (roomPassingLocked_(sessions, roomId)) {
        throw new Error("ไม่สามารถเปลี่ยนเกณฑ์ผ่านหลังจากเริ่ม Pre-test แล้ว");
      }
      updates.passing_percent = roomPassingInput_(payload.passing_percent);
    }

    if (payload.room_status !== undefined) {
      updates.room_status =
        String(payload.room_status)
          .trim()
          .toUpperCase();
    }

    const updated = updateRowById(
      "GameRooms",
      "room_id",
      roomId,
      updates
    );

    if (!updated) {
      throw new Error(
        "ไม่พบห้องอบรมที่ต้องการแก้ไข"
      );
    }

    logActivity(
      session.admin_id,
      "",
      "UPDATE_ROOM",
      "Updated room " + roomId
    );

    return updated;

  });

}


// ============================================================
// 6. ADMIN: CLOSE ROOM
// ============================================================

function closeRoom(token, payload) {

  const session =
    checkAdminPermission(token, "ADMIN");

  payload = payload || {};

  const roomId = String(
    payload.room_id || ""
  ).trim();

  if (!roomId) {
    throw new Error("กรุณาระบุ room_id");
  }

  return withScriptLock(() => {

    const updated = updateRowById(

      "GameRooms",
      "room_id",
      roomId,

      {
        room_status: "CLOSED"
      }

    );

    if (!updated) {
      throw new Error(
        "ไม่พบห้องอบรมที่ต้องการปิด"
      );
    }

    logActivity(
      session.admin_id,
      "",
      "CLOSE_ROOM",
      "Closed room " + roomId
    );

    return updated;

  });

}


// ============================================================
// 7. ADMIN: DELETE ROOM
// ============================================================

function deleteRoom(token, payload) {

  const session =
    checkAdminPermission(token, "ADMIN");

  payload = payload || {};

  const roomId = String(
    payload.room_id || ""
  ).trim();

  if (!roomId) {
    throw new Error("กรุณาระบุ room_id");
  }

  return withScriptLock(() => {

    const attempts =
      getSheetDataAsObjects("GameAttempts")
        .filter(a =>
          String(a.room_id) === roomId
        );

    if (

      attempts.length > 0 &&

      String(session.role).toUpperCase() !== "SUPER_ADMIN"

    ) {

      throw new Error(
        "ไม่สามารถลบห้องที่มีประวัติการทำแบบทดสอบแล้วได้ กรุณาใช้คำสั่งปิดห้องแทน"
      );

    }

    const deleted = deleteRowById(
      "GameRooms",
      "room_id",
      roomId
    );

    if (!deleted) {
      throw new Error(
        "ไม่พบห้องอบรมที่ต้องการลบ"
      );
    }

    logActivity(
      session.admin_id,
      "",
      "DELETE_ROOM",
      "Deleted room " + roomId
    );

    return {

      deleted: true,
      room_id: roomId

    };

  });

}


// Prefer a finished attempt over an older cancelled or in-progress row.
function roomPickAttempt_(attempts, type) {
  const rank = {
    COMPLETED: 3,
    GAME_OVER: 3,
    IN_PROGRESS: 2
  };
  let best = null;
  let bestRank = -1;
  let bestTime = -1;

  (attempts || []).forEach(attempt => {
    if (String(attempt.session_type).toUpperCase() !== type) return;
    const status = String(attempt.attempt_status).toUpperCase();
    const score = Object.prototype.hasOwnProperty.call(rank, status) ? rank[status] : 1;
    const time = new Date(attempt.completed_at || attempt.started_at || 0).getTime();
    const stamp = Number.isFinite(time) ? time : 0;
    if (score > bestRank || (score === bestRank && stamp >= bestTime)) {
      best = attempt;
      bestRank = score;
      bestTime = stamp;
    }
  });

  return best;
}


// ============================================================
// 8. ADMIN: GET ROOM PARTICIPANTS
// ============================================================

function getRoomParticipants(token, payload) {

  checkAdminPermission(token, "ADMIN");

  payload = payload || {};

  const roomId = String(
    payload.room_id || ""
  ).trim();

  if (!roomId) {
    throw new Error("กรุณาระบุ room_id");
  }

  const roster = roomReadShared_(
    "ROSTER_" + roomId + "_" + roomLobbyGeneration_(),
    2,
    () => {
      const participants =
        getSheetDataAsObjects("Participants")
          .filter(p =>
            String(p.room_id) === roomId
          );

      const attempts =
        getSheetDataAsObjects("GameAttempts")
          .filter(a =>
            String(a.room_id) === roomId
          );

      return participants.map(p => {

    const pAttempts = attempts.filter(a =>
      String(a.participant_id) ===
      String(p.participant_id)
    );

    const pre = roomPickAttempt_(pAttempts, "PRE");

    const post = roomPickAttempt_(pAttempts, "POST");

    return Object.assign({}, p, {

      pre_status:
        pre ? pre.attempt_status : "NOT_STARTED",

      pre_score:
        pre ? Number(pre.score) : null,

      post_status:
        post ? post.attempt_status : "NOT_STARTED",

      post_score:
        post ? Number(post.score) : null

    });

      });
    }
  );

  return roomApplyPresence_(roster || []);

}


// ============================================================
// 9. ADMIN: DISQUALIFY PARTICIPANT
// ============================================================

function disqualifyParticipant(token, payload) {

  const session =
    checkAdminPermission(token, "ADMIN");

  payload = payload || {};

  const participantId = String(
    payload.participant_id || ""
  ).trim();

  if (!participantId) {
    throw new Error("กรุณาระบุ participant_id");
  }

  return withScriptLock(() => {

    const updated = updateRowById(

      "Participants",
      "participant_id",
      participantId,

      {

        eligibility_status: "DISQUALIFIED",
        connection_status: "OFFLINE"

      }

    );

    if (!updated) {
      throw new Error("ไม่พบข้อมูลผู้เข้าร่วม");
    }

    logActivity(
      session.admin_id,
      participantId,
      "DISQUALIFY_PLAYER",
      "Disqualified participant " + participantId
    );

    return updated;

  });

}


// ============================================================
// 10. PLAYER: CHECK ROOM PIN
// ============================================================

function checkRoomPin(payload) {

  payload = payload || {};

  const pin = String(
    payload.room_pin || ""
  ).trim();

  if (!/^\d{4,6}$/.test(pin)) {

    throw new Error(
      "กรุณากรอกรหัส Room PIN 4–6 หลัก"
    );

  }

  const rooms =
    getSheetDataAsObjects("GameRooms");

  const room = rooms.find(r =>

    String(r.room_pin) === pin &&

    ["OPEN", "IN_PROGRESS"].includes(
      String(r.room_status).toUpperCase()
    )

  );

  if (!room) {

    throw new Error(
      "ไม่พบห้องอบรมที่เปิดใช้งานสำหรับรหัส PIN นี้"
    );

  }

  const stages =
    getSheetDataAsObjects("Stages", true);

  const stage = stages.find(s =>
    String(s.stage_id) === String(room.stage_id)
  ) || null;

  return {

    room: {

      room_id: room.room_id,
      room_pin: room.room_pin,
      activity_name: room.activity_name,
      description: room.description,
      stage_id: room.stage_id,
      room_status: room.room_status,
      pretest_status: room.pretest_status,
      posttest_status: room.posttest_status

    },

    stage: stage,

    server_time: new Date().toISOString()

  };

}


// ============================================================
// 11. GOOGLE ACCOUNT: ROOM PARTICIPANT ID
// ============================================================

// สร้าง Participant ID จาก Account ID และ Room ID
// ไม่ใช้ IP Address หรือ Device ID

function roomParticipantId_(accountId, roomId) {

  const digest = Utilities.computeDigest(

    Utilities.DigestAlgorithm.SHA_256,

    JSON.stringify([
      String(accountId),
      String(roomId)
    ])

  );

  const hash = digest.map(b =>

    (b & 255)
      .toString(16)
      .padStart(2, "0")

  ).join("");

  return "PART_" + hash;

}


// ============================================================
// 12. GOOGLE ACCOUNT: VALIDATE ACCOUNT
// ============================================================

// account_id ต้องถูกกำหนดโดย API.gs
// หลังตรวจสอบ Firebase Token สำเร็จเท่านั้น

function roomAccount_(payload) {

  payload = payload || {};

  const accountId = String(
    payload.account_id || ""
  );

  if (!/^ACC_[a-f0-9]{64}$/.test(accountId)) {

    throw new Error(
      "กรุณาเข้าสู่ระบบด้วย Google"
    );

  }

  const account = sheetRowById_(
    "PlayerAccounts",
    "account_id",
    accountId
  );

  if (

    !account ||

    String(account.status) !== "ACTIVE"

  ) {

    throw new Error(
      "ไม่พบบัญชีผู้เล่นหรือบัญชีถูกระงับ"
    );

  }

  const firebaseUid = String(
    account.firebase_uid || ""
  );

  if (

    !firebaseUid ||

    playerAccountId_(firebaseUid) !== accountId

  ) {

    throw new Error(
      "ข้อมูลบัญชี Google ไม่ถูกต้อง"
    );

  }

  return account;

}


// ============================================================
// 13. GOOGLE ACCOUNT: VERIFY ROOM OWNERSHIP
// ============================================================

function requireRoomOwner_(payload) {

  payload = payload || {};

  const account = roomAccount_(payload);

  const roomId = String(
    payload.room_id || ""
  ).trim();

  if (!roomId || roomId === "FREE_PLAY") {

    throw new Error(
      "ไม่พบห้องกิจกรรม"
    );

  }

  const expectedId = roomParticipantId_(
    account.account_id,
    roomId
  );

  const participantId = String(
    payload.participant_id || ""
  );

  if (participantId !== expectedId) {

    throw new Error(
      "ไม่มีสิทธิ์ในข้อมูลผู้เล่นนี้"
    );

  }

  const participant =
    getSheetDataAsObjects("Participants", true)

      .find(p =>

        String(p.participant_id) === expectedId &&

        String(p.room_id) === roomId

      );

  if (

    !participant ||

    String(participant.eligibility_status)
      .toUpperCase() !== "ELIGIBLE"

  ) {

    throw new Error(
      "ไม่พบผู้เข้าร่วมหรือบัญชีถูกตัดสิทธิ์"
    );

  }

  return participant;

}


// ============================================================
// 14. PLAYER: JOIN ROOM WITH GOOGLE ACCOUNT
// ============================================================

function joinRoom(payload) {

  payload = payload || {};

  const roomId = String(
    payload.room_id || ""
  ).trim();

  const roomPin = String(
    payload.room_pin || ""
  ).trim();

  if (!/^\d{4,6}$/.test(roomPin)) {

    throw new Error(
      "กรุณากรอก Room PIN 4–6 หลัก"
    );

  }

  return withScriptLock(() => {

    // ตรวจสอบบัญชี Google

    const account = roomAccount_(payload);

    // ใช้ชื่อเล่นจากฐานข้อมูล

    const playerName = normalizePlayerName_(
      account.player_name
    );

    // ตรวจสอบห้องและ PIN

    const rooms =
      getSheetDataAsObjects("GameRooms", true);

    const room = rooms.find(r =>

      String(r.room_pin) === roomPin &&

      (
        !roomId ||
        String(r.room_id) === roomId
      ) &&

      ["OPEN", "IN_PROGRESS"].includes(
        String(r.room_status).toUpperCase()
      )

    );

    if (!room) {

      throw new Error(
        "ไม่พบห้องอบรมที่เปิดใช้งาน"
      );

    }

    // สร้างรหัสผู้เข้าร่วมจากบัญชีและห้อง

    const participantId = roomParticipantId_(

      account.account_id,

      room.room_id

    );

    const participants =
      getSheetDataAsObjects("Participants", true);

    let participant = participants.find(p =>

      String(p.participant_id) === participantId

    );

    const nowIso = new Date().toISOString();

    // ตรวจสอบผู้เล่นเดิม

    if (participant) {

      if (

        String(participant.room_id) !==
          String(room.room_id) ||

        String(participant.eligibility_status)
          .toUpperCase() !== "ELIGIBLE"

      ) {

        throw new Error(
          "ไม่สามารถเข้าร่วมกิจกรรมนี้ได้"
        );

      }

    } else {

      // ไม่อนุญาตผู้เล่นใหม่เข้าระหว่างทำแบบทดสอบ

      const activeSession =
        getSheetDataAsObjects("RoomSessions", true)

          .some(s =>

            String(s.room_id) ===
              String(room.room_id) &&

            ["ACTIVE", "COUNTDOWN", "PAUSED"]
              .includes(
                String(s.session_status).toUpperCase()
              )

          );

      if (activeSession) {

        throw new Error(
          "กิจกรรมกำลังดำเนินการ ไม่สามารถเพิ่มผู้เล่นใหม่ได้"
        );

      }

    }

    // ตรวจสอบชื่อเล่นซ้ำภายในห้อง

    const duplicate = participants.some(p =>

      String(p.room_id) === String(room.room_id) &&

      String(p.participant_id) !== participantId &&

      String(p.eligibility_status)
        .toUpperCase() !== "DISQUALIFIED" &&

      String(p.player_name || "")
        .trim()
        .normalize("NFKC")
        .toLowerCase() === playerName.toLowerCase()

    );

    if (duplicate) {

      throw new Error(
        "ชื่อเล่นนี้มีผู้ใช้งานในห้องแล้ว"
      );

    }

    // บัญชีเดิม: กลับเข้าห้องเดิม

    if (participant) {

      const updates = {

        player_name: playerName,
        connection_status: "ONLINE",
        last_seen: nowIso,
        account_id: account.account_id

      };

      updateRowById(

        "Participants",
        "participant_id",
        participantId,
        updates

      );

      participant = {

        ...participant,
        ...updates

      };

    }

    // บัญชีใหม่: เพิ่มผู้เข้าร่วม

    else {

      participant = {
        participant_id: participantId,
       room_id: room.room_id,
       player_name: playerName,
       joined_at: nowIso,
       connection_status: "ONLINE",
      last_seen: nowIso,
      eligibility_status: "ELIGIBLE",
      account_id: account.account_id
};

      appendRowObject(
        "Participants",
        participant
      );

      logActivity(

        "",
        participantId,
        "JOIN_ROOM",
        "Joined room " + room.room_id

      );

    }

    return {

      participant: participant,
      room: room,
      server_time: nowIso

    };

  });

}


// ============================================================
// 15. PLAYER: REGISTER FREE PLAY
// ============================================================

function registerFreePlayer(payload) {

  payload = payload || {};

  const stageId = String(
    payload.stage_id || "STG_01"
  ).trim();

  const accountId = String(
    payload.account_id || ""
  );

  if (!/^ACC_[a-f0-9]{64}$/.test(accountId)) {

    throw new Error(
      "บัญชีผู้เล่นไม่ถูกต้อง กรุณาเข้าสู่ระบบด้วย Google"
    );

  }

  return withScriptLock(() => {

    // ตรวจสอบด่าน

    const stages =
      getSheetDataAsObjects("Stages", true);

    const stage = stages.find(s =>

      String(s.stage_id) === stageId &&

      String(s.status).toUpperCase() === "ACTIVE"

    );

    if (!stage) {

      throw new Error(
        "ไม่พบด่านที่เลือกหรือด่านถูกปิดใช้งาน"
      );

    }

    // ตรวจสอบบัญชี Google

    const account = roomAccount_(payload);

    const playerName = normalizePlayerName_(
      account.player_name
    );

    const nowIso = new Date().toISOString();

    let participant = sheetRowById_(
      "Participants",
      "participant_id",
      accountId
    );

    let participantChanged = false;

    // บัญชีเดิม

    if (participant) {

      if (String(participant.room_id) !== "FREE_PLAY") {

        throw new Error(
          "ข้อมูลผู้เล่นไม่ตรงกับโหมดเกม"
        );

      }

      if (

        String(participant.eligibility_status)
          .toUpperCase() === "DISQUALIFIED"

      ) {

        throw new Error(
          "บัญชีผู้เล่นถูกตัดสิทธิ์"
        );

      }

      const samePlayer =

        String(participant.player_name) === playerName &&

        String(participant.account_id) === accountId &&

        String(participant.connection_status).toUpperCase() === "ONLINE";

      // แถวเดิมตรงอยู่แล้ว ไม่เขียนซ้ำทุกครั้งที่กดเริ่มเกม

      if (!samePlayer) {

        const updates = {

          player_name: playerName,
          last_seen: nowIso,
          connection_status: "ONLINE",
          account_id: accountId

        };

        updateRowById(

          "Participants",
          "participant_id",
          accountId,
          updates

        );

        participant = {

          ...participant,
          ...updates

        };

        participantChanged = true;

      }

    }

    // บัญชีใหม่

    else {

      participant = {

        participant_id: accountId,
        room_id: "FREE_PLAY",
        player_name: playerName,
        joined_at: nowIso,
        connection_status: "ONLINE",
        last_seen: nowIso,
        eligibility_status: "ELIGIBLE",
        account_id: accountId

      };

      appendRowObject(
        "Participants",
        participant
      );

      participantChanged = true;

    }

    // แถวที่เพิ่งเขียนต้องถึงชีตก่อนการค้นหาแถวถัดไป
    if (participantChanged) {
      SpreadsheetApp.flush();
    }

    return {

      participant: participant,
      stage: stage,
      server_time: nowIso

    };

  });

}


// ============================================================
// 16. PLAYER: GET PLAYER STATUS
// ============================================================

function getPlayerStatus(payload) {

  payload = payload || {};

  // ตรวจสอบเจ้าของบัญชีก่อน

  requireRoomOwner_(payload);

  const roomId = String(
    payload.room_id || ""
  ).trim();

  const participantId = String(
    payload.participant_id || ""
  ).trim();

  if (!roomId || !participantId) {

    throw new Error(
      "ข้อมูลการเชื่อมต่อไม่ครบถ้วน"
    );

  }

  const view = roomLobbyView_(roomId);

  if (!view) {
    throw new Error("ไม่พบห้องอบรม");
  }

  const me = view.members.find(p =>
    String(p.participant_id) === participantId
  );

  if (!me) {

    throw new Error(
      "ไม่พบข้อมูลผู้เข้าร่วมในห้องนี้"
    );

  }

  return {

    server_time: new Date().toISOString(),

    room_status: view.room_status,

    pretest_status: view.pretest_status,

    posttest_status: view.posttest_status,

    eligibility_status: me.eligibility_status,

    active_session: view.active_session,

    participants: roomApplyPresence_(view.participants)

  };

}


// ============================================================
// 17. PLAYER: UPDATE HEARTBEAT
// ============================================================

function updateHeartbeat(payload) {

  payload = payload || {};

  // ตรวจสอบเจ้าของบัญชี

  requireRoomOwner_(payload);

  const participantId = String(
    payload.participant_id || ""
  ).trim();

  if (!participantId) {
    return { ok: false };
  }

  const cache = CacheService.getScriptCache();
  const nowIso = new Date().toISOString();
  try { cache.put("PRESENCE_" + participantId, String(Date.now()), 120); } catch (e) {}
  if (cache.get("HB_SHEET_" + participantId)) {
    return { ok: true, server_time: nowIso };
  }

  const participant =
    getSheetDataAsObjects("Participants")

      .find(p =>
        String(p.participant_id) === participantId
      );

  if (

    !participant ||

    String(participant.eligibility_status)
      .toUpperCase() === "DISQUALIFIED"

  ) {

    return { ok: false };

  }

  updateRowById(

    "Participants",
    "participant_id",
    participantId,

    {

      last_seen: nowIso,
      connection_status: "ONLINE"

    }

  );

  try { cache.put("HB_SHEET_" + participantId, "1", 40); } catch (e) {}

  return {

    ok: true,
    server_time: nowIso

  };

}


// ============================================================
// 18. PLAYER: RECONNECT
// ============================================================

function reconnectPlayer(payload) {

  payload = payload || {};

  // ตรวจสอบเจ้าของบัญชี

  requireRoomOwner_(payload);

  const participantId = String(
    payload.participant_id || ""
  ).trim();

  const roomId = String(
    payload.room_id || ""
  ).trim();

  if (!participantId) {

    throw new Error(
      "ไม่พบรหัสผู้เล่นสำหรับการกู้คืนสถานะ"
    );

  }

  const participants =
    getSheetDataAsObjects("Participants");

  const participant = participants.find(p =>

    String(p.participant_id) === participantId

  );

  if (!participant) {

    throw new Error(
      "ไม่พบข้อมูลผู้เล่นในระบบ"
    );

  }

  if (

    roomId &&

    String(participant.room_id) !== roomId

  ) {

    throw new Error(
      "ข้อมูลผู้เล่นไม่ตรงกับห้องอบรม"
    );

  }

  if (

    String(participant.eligibility_status)
      .toUpperCase() === "DISQUALIFIED"

  ) {

    throw new Error(
      "บัญชีของคุณถูกตัดสิทธิ์จากการเข้าร่วมกิจกรรมนี้"
    );

  }

  const nowIso = new Date().toISOString();

  updateRowById(

    "Participants",
    "participant_id",
    participantId,

    {

      connection_status: "ONLINE",
      last_seen: nowIso

    }

  );

  const rooms =
    getSheetDataAsObjects("GameRooms");

  const room = rooms.find(r =>

    String(r.room_id) ===
      String(roomId || participant.room_id)

  ) || null;

  const attempts =
    getSheetDataAsObjects("GameAttempts");

  const activeAttempt = attempts.reverse().find(a =>

    String(a.participant_id) === participantId &&

    String(a.attempt_status) === "IN_PROGRESS"

  ) || null;

  let answeredQuestionIds = [];

  let activeSession = null;

  if (activeAttempt) {

    const answers =
      getSheetDataAsObjects("Answers");

    answeredQuestionIds = answers

      .filter(ans =>

        String(ans.attempt_id) ===
          String(activeAttempt.attempt_id)

      )

      .map(ans => ans.question_id);

    if (activeAttempt.session_id) {

      const sessions =
        getSheetDataAsObjects("RoomSessions");

      activeSession = sessions.find(s =>

        String(s.session_id) ===
          String(activeAttempt.session_id)

      ) || null;

    }

  } else if (room) {

    const sessions =
      getSheetDataAsObjects("RoomSessions");

    activeSession = sessions.reverse().find(s =>

      String(s.room_id) === String(room.room_id) &&

      ["COUNTDOWN", "ACTIVE", "PAUSED"].includes(
        String(s.session_status).toUpperCase()
      )

    ) || null;

  }

  return {

    participant: {

      ...participant,

      connection_status: "ONLINE",

      last_seen: nowIso

    },

    room: room,

    active_session: activeSession,

    active_attempt: activeAttempt,

    checkpoint: null,

    answered_question_ids: answeredQuestionIds,

    server_time: nowIso

  };

}


// ============================================================
// 19. PLAYER: GET PRE / POST PROGRESS
// ============================================================

function getPlayerProgress(payload) {

  payload = payload || {};

  // ตรวจสอบเจ้าของบัญชี

  requireRoomOwner_(payload);

  const participantId = String(
    payload.participant_id || ""
  ).trim();

  const roomId = String(
    payload.room_id || ""
  ).trim();

  const progressKey = "PROG_" + participantId + "_" + roomId;
  const cachedProgress = roomCacheGet_(progressKey);
  if (cachedProgress) return cachedProgress;

  const attempts = roomRoomAttempts_(roomId).filter(a =>
    String(a.participant_id) === participantId
  );

  const preAttempt = roomPickAttempt_(attempts, "PRE");

  const postAttempt = roomPickAttempt_(attempts, "POST");

  const prePercent = roomAttemptPercent_(preAttempt);

  const postPercent = roomAttemptPercent_(postAttempt);

  const progress = {

    pre_attempt: preAttempt,

    post_attempt: postAttempt,

    pre_percent: prePercent,

    post_percent: postPercent,

    percent_diff: prePercent == null || postPercent == null
      ? null
      : Math.round((postPercent - prePercent) * 100) / 100,

    pre_level: knowledgeLevel_(prePercent),

    post_level: knowledgeLevel_(postPercent)

  };

  roomCachePut_(progressKey, progress, 12);
  return progress;

}

function roomPassingInput_(value, fallback) {
  if (value === undefined || value === null || value === "") return 60;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 100) {
    if (fallback) return 60;
    throw new Error("เกณฑ์ผ่านต้องเป็นจำนวนเต็ม 0–100");
  }
  return number;
}

function roomPassingLocked_(sessions, roomId) {
  return (sessions || []).some(session =>
    String(session.room_id) === String(roomId) &&
    String(session.session_type).toUpperCase() === "PRE" &&
    ["COUNTDOWN", "ACTIVE", "PAUSED", "COMPLETED"].includes(
      String(session.session_status).toUpperCase()
    )
  );
}

function roomPassingPercent_(room, sessions, sessionType) {
  if (String(sessionType).toUpperCase() === "POST") {
    const snapped = (sessions || []).find(session =>
      String(session.room_id) === String(room.room_id) &&
      String(session.session_type).toUpperCase() === "PRE" &&
      Number.isInteger(Number(session.passing_percent)) &&
      Number(session.passing_percent) >= 0 &&
      Number(session.passing_percent) <= 100
    );
    if (snapped) return Number(snapped.passing_percent);
  }
  return roomPassingInput_(room && room.passing_percent, true);
}

function knowledgeLevel_(percent) {
  if (!Number.isFinite(percent)) return "";
  if (percent >= 80) return "ดีมาก";
  if (percent >= 70) return "ดี";
  if (percent >= 60) return "ปานกลาง";
  if (percent >= 50) return "พอใช้";
  return "ควรปรับปรุง";
}

function purgeInactiveRoomPlayers_() {
  const cache = CacheService.getScriptCache();
  if (cache.get("buu_purge_15d")) return;
  const now = Date.now();
  const limit = 15 * 24 * 60 * 60 * 1000;
  const participants = getSheetDataAsObjects("Participants").filter(player => {
    if (String(player.room_id) === "FREE_PLAY") return false;
    const seen = Date.parse(player.last_seen || player.joined_at || "");
    return Number.isFinite(seen) && now - seen > limit;
  });
  if (!participants.length) {
    cache.put("buu_purge_15d", "1", 3600);
    return;
  }
  const ids = {};
  participants.forEach(player => { ids[String(player.participant_id)] = true; });
  const attempts = getSheetDataAsObjects("GameAttempts").filter(attempt =>
    ids[String(attempt.participant_id)] && String(attempt.room_id) !== "FREE_PLAY"
  );
  const attemptIds = {};
  attempts.forEach(attempt => { attemptIds[String(attempt.attempt_id)] = true; });
  getSheetDataAsObjects("Answers").forEach(answer => {
    if (attemptIds[String(answer.attempt_id)]) {
      deleteRowById("Answers", "answer_id", answer.answer_id);
    }
  });
  attempts.forEach(attempt => deleteRowById("GameAttempts", "attempt_id", attempt.attempt_id));
  getSheetDataAsObjects("Leaderboards").forEach(row => {
    if (ids[String(row.participant_id)] && String(row.room_id) !== "FREE_PLAY") {
      deleteRowById("Leaderboards", "leaderboard_id", row.leaderboard_id);
    }
  });
  participants.forEach(player => deleteRowById("Participants", "participant_id", player.participant_id));
  cache.put("buu_purge_15d", "1", 3600);
}

function roomAttemptPercent_(attempt) {

  if (!attempt) return null;

  const status = String(attempt.attempt_status || "").toUpperCase();

  if (status !== "COMPLETED") return null;

  const sessionId = String(attempt.session_id || "").trim();

  if (!sessionId) return null;

  let total = 0;

  try {

    total = roomSnapshotSize_(sessionId);

  } catch (error) {

    return null;

  }

  if (!total) return null;

  const counts = roomCorrectCounts_();
  const correct = Number(counts[String(attempt.attempt_id)]) || 0;

  return Math.round(correct / total * 10000) / 100;

}

function roomCacheGet_(key) {
  try {
    const raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function roomCachePut_(key, value, seconds) {
  try {
    const raw = JSON.stringify(value);
    if (Utilities.newBlob(raw).getBytes().length >= 90000) return;
    CacheService.getScriptCache().put(key, raw, Math.max(1, Math.min(seconds, 21600)));
  } catch (error) {}
}

function roomReadShared_(key, seconds, builder) {
  const hit = roomCacheGet_(key);
  if (hit) return hit;
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    locked = lock.tryLock(2000);
    const again = roomCacheGet_(key);
    if (again) return again;
    if (!locked) {
      Utilities.sleep(400);
      const later = roomCacheGet_(key);
      if (later) return later;
    }
    const value = builder();
    if (value) roomCachePut_(key, value, seconds);
    return value;
  } finally {
    if (locked) lock.releaseLock();
  }
}

function roomLobbyGeneration_() {
  return CacheService.getScriptCache().get("LOBBY_GEN") || "0";
}

function roomLobbyView_(roomId) {
  return roomReadShared_(
    "LOBBY_VIEW_" + roomId + "_" + roomLobbyGeneration_(),
    3,
    () => {
      const room = getSheetDataAsObjects("GameRooms").find(r =>
        String(r.room_id) === String(roomId)
      );
      if (!room) return null;
      const members = getSheetDataAsObjects("Participants")
        .filter(p => String(p.room_id) === String(roomId))
        .map(p => ({
          participant_id: p.participant_id,
          player_name: p.player_name,
          connection_status: p.connection_status,
          eligibility_status: p.eligibility_status
        }));
      const active = getSheetDataAsObjects("RoomSessions")
        .filter(s => String(s.room_id) === String(roomId))
        .reverse()
        .find(s => ["COUNTDOWN", "ACTIVE", "PAUSED"].includes(
          String(s.session_status).toUpperCase()
        )) || null;
      return {
        room_status: room.room_status,
        pretest_status: room.pretest_status,
        posttest_status: room.posttest_status,
        active_session: active,
        members: members,
        participants: members.filter(p =>
          String(p.eligibility_status).toUpperCase() === "ELIGIBLE"
        ).map(p => ({
          participant_id: p.participant_id,
          player_name: p.player_name,
          connection_status: p.connection_status
        }))
      };
    }
  );
}

function roomApplyPresence_(players) {
  const list = (players || []).map(p => Object.assign({}, p));
  const cache = CacheService.getScriptCache();
  for (let i = 0; i < list.length; i += 100) {
    const slice = list.slice(i, i + 100);
    let found = {};
    try {
      found = cache.getAll(slice.map(p => "PRESENCE_" + p.participant_id)) || {};
    } catch (error) {
      found = {};
    }
    slice.forEach(p => {
      if (found["PRESENCE_" + p.participant_id]) p.connection_status = "ONLINE";
    });
  }
  return list;
}

function roomRoomAttempts_(roomId) {
  return roomReadShared_("ATTEMPTS_" + roomId + "_" + roomLobbyGeneration_(), 8, () =>
    getSheetDataAsObjects("GameAttempts").filter(a =>
      String(a.room_id) === String(roomId)
    )
  ) || [];
}

function roomCorrectCounts_() {
  return roomReadShared_("ANSWER_CORRECT_" + roomLobbyGeneration_(), 8, () => {
    const counts = {};
    getSheetDataAsObjects("Answers").forEach(answer => {
      if (answer.is_correct === true || String(answer.is_correct).toUpperCase() === "TRUE") {
        const id = String(answer.attempt_id);
        counts[id] = (counts[id] || 0) + 1;
      }
    });
    return counts;
  }) || {};
}

function roomSnapshotSize_(sessionId) {
  const key = "SNAP_N_" + sessionId;
  const hit = roomCacheGet_(key);
  if (typeof hit === "number") return hit;
  const total = gameSnapshotQuestions_(gameSession_(sessionId)).length;
  roomCachePut_(key, total, 600);
  return total;
}


// ============================================================
// END OF RoomManager.gs
// ============================================================

// Read-only scope: never shared across HTTP requests or mutation paths.
function hybridLobbySnapshot_(payload) {
  const previous = DB_LOBBY_READ_CACHE_;
  DB_LOBBY_READ_CACHE_ = new Map();
  try {
    return {status:getPlayerStatus(payload),progress:getPlayerProgress(payload)};
  } finally { DB_LOBBY_READ_CACHE_ = previous; }
}
