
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
      posttest_status: "PENDING"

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

  const rooms =
    getSheetDataAsObjects("GameRooms");

  const stages =
    getSheetDataAsObjects("Stages", true);

  const participants =
    getSheetDataAsObjects("Participants");

  const stageMap = {};

  stages.forEach(s => {
    stageMap[s.stage_id] = s.stage_name;
  });

  return rooms.map(r => {

    const roomParts = participants.filter(p =>
      String(p.room_id) === String(r.room_id)
    );

    const onlineCount = roomParts.filter(p =>
      String(p.connection_status) === "ONLINE"
    ).length;

    return Object.assign({}, r, {

      stage_name:
        stageMap[r.stage_id] || r.stage_id,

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

    const pre = pAttempts.find(a =>
      a.session_type === "PRE"
    );

    const post = pAttempts.find(a =>
      a.session_type === "POST"
    );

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

  const accounts =
    getSheetDataAsObjects("PlayerAccounts", true);

  const account = accounts.find(a =>

    String(a.account_id) === accountId &&

    String(a.status).toUpperCase() === "ACTIVE"

  );

  if (!account) {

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
        last_seen: nowIso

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
        eligibility_status: "ELIGIBLE"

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

    const participants =
      getSheetDataAsObjects("Participants");

    let participant = participants.find(p =>

      String(p.participant_id) === accountId

    );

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

      const updates = {

        player_name: playerName,
        last_seen: nowIso,
        connection_status: "ONLINE"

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
        eligibility_status: "ELIGIBLE"

      };

      appendRowObject(
        "Participants",
        participant
      );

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

  const rooms =
    getSheetDataAsObjects("GameRooms");

  const room = rooms.find(r =>
    String(r.room_id) === roomId
  );

  if (!room) {
    throw new Error("ไม่พบห้องอบรม");
  }

  const participants =
    getSheetDataAsObjects("Participants")

      .filter(p =>
        String(p.room_id) === roomId
      );

  const me = participants.find(p =>
    String(p.participant_id) === participantId
  );

  if (!me) {

    throw new Error(
      "ไม่พบข้อมูลผู้เข้าร่วมในห้องนี้"
    );

  }

  const sessions =
    getSheetDataAsObjects("RoomSessions")

      .filter(s =>
        String(s.room_id) === roomId
      );

  const currentSession = sessions.reverse().find(s =>

    ["COUNTDOWN", "ACTIVE", "PAUSED"].includes(
      String(s.session_status).toUpperCase()
    )

  ) || null;

  const lobbyList = participants

    .filter(p =>
      String(p.eligibility_status) === "ELIGIBLE"
    )

    .map(p => ({

      participant_id: p.participant_id,
      player_name: p.player_name,
      connection_status: p.connection_status

    }));

  return {

    server_time: new Date().toISOString(),

    room_status: room.room_status,

    pretest_status: room.pretest_status,

    posttest_status: room.posttest_status,

    eligibility_status: me.eligibility_status,

    active_session: currentSession,

    participants: lobbyList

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

  const nowIso = new Date().toISOString();

  updateRowById(

    "Participants",
    "participant_id",
    participantId,

    {

      last_seen: nowIso,
      connection_status: "ONLINE"

    }

  );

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

  let checkpoint = null;

  let answeredQuestionIds = [];

  let activeSession = null;

  if (activeAttempt) {

    const checkpoints =
      getSheetDataAsObjects("PlayerCheckpoints");

    checkpoint = checkpoints.find(c =>

      String(c.attempt_id) ===
        String(activeAttempt.attempt_id)

    ) || null;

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

    checkpoint: checkpoint,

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

  const attempts =
    getSheetDataAsObjects("GameAttempts")

      .filter(a =>

        String(a.participant_id) === participantId &&

        String(a.room_id) === roomId

      );

  return {

    pre_attempt:

      attempts.find(a =>
        a.session_type === "PRE"
      ) || null,

    post_attempt:

      attempts.find(a =>
        a.session_type === "POST"
      ) || null

  };

}


// ============================================================
// END OF RoomManager.gs
// ============================================================

