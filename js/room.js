
"use strict";

// ============================================================
// BUU LIBRARY QUEST — ROOM
// Version 2.0.0
// Google Account / Apps Script Backend
// ============================================================

// ============================================================
// 1. ROOM CONFIGURATION
// ============================================================

const ROOM_POLL_INTERVAL = 5000;
const ROOM_HEARTBEAT_INTERVAL = 20000;

let startSelectedMode = "FREE";

let currentLobbyRoomId = null;
let currentLobbyParticipantId = null;

let currentLobbyRoom = null;
let currentLobbyStage = null;

let claimingName = false;

let lobbyPollingTimer = null;
let hybridUnsubscribe = null;
let hybridPending = false;
let hybridRefreshTimer = null;
let lobbyHeartbeatTimer = null;

let lobbyPollingBusy = false;
let lobbyHeartbeatBusy = false;

let lobbyGeneration = 0;

let lobbyStartedSessionId = "";

let roomStageRequestId = 0;

// ============================================================
// 2. DOM REFERENCES
// ============================================================

const tabModeFree =
  document.getElementById("tabModeFree");

const tabModeRoom =
  document.getElementById("tabModeRoom");

const panelFreePlay =
  document.getElementById("panelFreePlay");

const panelRoomCode =
  document.getElementById("panelRoomCode");

const nameInput =
  document.getElementById("playerNameInput");

const roomCodeInput =
  document.getElementById("roomCodeInput");

const btnStart =
  document.getElementById("btnStartGame");

const nameFeedback =
  document.getElementById("nameFeedbackMsg");

const roomFeedback =
  document.getElementById("roomFeedbackMsg");

// ============================================================
// 3. DOM HELPERS
// ============================================================

function roomSetText(id, value) {

  const element =
    document.getElementById(id);

  if (element) {

    element.textContent =
      String(value ?? "");
  }
}

function roomSetHidden(id, hidden) {

  const element =
    document.getElementById(id);

  if (element) {

    element.classList.toggle(
      "hidden",
      Boolean(hidden)
    );
  }
}

// ============================================================
// 4. ERROR MESSAGES
// ============================================================

function roomErrorMessage(error) {

  if (
    typeof window.getAuthErrorMessage
      === "function"
  ) {

    return window.getAuthErrorMessage(
      error
    );
  }

  return error?.message ||
    "เกิดข้อผิดพลาด กรุณาลองใหม่";
}

function showRoomFeedback(
  message,
  success = false
) {

  if (!roomFeedback) {
    return;
  }

  roomFeedback.textContent =
    String(message || "");

  roomFeedback.className =
    "text-xs font-bold mt-1 " +
    (
      success
        ? "text-emerald-600"
        : "text-rose-600"
    );
}

function showRoomNameFeedback(
  message,
  success = false
) {

  if (!nameFeedback) {
    return;
  }

  nameFeedback.textContent =
    String(message || "");

  nameFeedback.className =
    "text-xs font-bold mt-1 " +
    (
      success
        ? "text-emerald-600"
        : "text-rose-600"
    );
}

function clearRoomFeedback() {

  if (roomFeedback) {

    roomFeedback.textContent = "";

    roomFeedback.classList.add(
      "hidden"
    );
  }
}

// ============================================================
// 5. SWITCH GAME MODE
// ============================================================

function setStartMode(mode) {

  if (claimingName) {
    return;
  }

  startSelectedMode =
    mode === "ROOM"
      ? "ROOM"
      : "FREE";

  if (
    typeof sound !== "undefined" &&
    typeof sound.uiClick === "function"
  ) {

    sound.uiClick();
  }

  if (startSelectedMode === "FREE") {

    tabModeFree.className =
      "py-2 px-3 rounded-xl font-extrabold " +
      "text-xs sm:text-sm bg-purple-700 " +
      "text-white shadow transition";

    tabModeRoom.className =
      "py-2 px-3 rounded-xl font-extrabold " +
      "text-xs sm:text-sm text-purple-900 " +
      "hover:bg-white/60 transition";

    panelFreePlay.classList.remove(
      "hidden"
    );

    panelRoomCode.classList.add(
      "hidden"
    );

    btnStart.textContent =
      "🚀 เริ่มผจญภัย (Free Play)";

  } else {

    tabModeRoom.className =
      "py-2 px-3 rounded-xl font-extrabold " +
      "text-xs sm:text-sm bg-amber-500 " +
      "text-purple-950 shadow transition";

    tabModeFree.className =
      "py-2 px-3 rounded-xl font-extrabold " +
      "text-xs sm:text-sm text-purple-900 " +
      "hover:bg-white/60 transition";

    panelRoomCode.classList.remove(
      "hidden"
    );

    panelFreePlay.classList.add(
      "hidden"
    );

    btnStart.textContent =
      "🏫 เข้าร่วมห้องอบรม";
  }

  clearRoomFeedback();

  validateStartInputs();
}

tabModeFree?.addEventListener(
  "click",
  () => setStartMode("FREE")
);

tabModeRoom?.addEventListener(
  "click",
  () => setStartMode("ROOM")
);

// ============================================================
// 6. LOAD STAGES FROM BACKEND
// ============================================================

async function populateStartStageDropdown() {

  const select =
    document.getElementById("stageSelect");

  if (!select) {
    return false;
  }

  const requestId =
    ++roomStageRequestId;

  const previousValue =
    select.value;

  // หน้า Player มี main.js รับผิดชอบ
  // การโหลดรายการด่านหลัง Login
  //
  // ถ้ามีรายการด่านจาก Backend อยู่แล้ว
  // ให้รักษารายการเดิมไว้

  if (
    document.body.dataset.page !== "admin" &&
    select.dataset.backendLoaded === "true" &&
    select.options.length > 1
  ) {

    return true;
  }

  try {

    const result =
      await fetchStages();

    if (
      requestId !== roomStageRequestId
    ) {
      return false;
    }

    const stages =
      Array.isArray(result)

        ? result

        : Array.isArray(result?.stages)

          ? result.stages

          : null;

    if (!stages) {

      throw new Error(
        "ข้อมูลด่านจาก Backend ไม่ถูกต้อง"
      );
    }

    const activeStages =
      stages.filter(stage =>

        stage &&
        stage.stage_id &&
        (
          !stage.status ||
          String(stage.status)
            .toUpperCase() === "ACTIVE"
        )
      );

    select.replaceChildren(
      new Option("กรุณาเลือกด่าน", "")
    );

    activeStages.forEach(stage => {

      const option =
        document.createElement("option");

      option.value =
        String(stage.stage_id);

      option.textContent =
        String(
          stage.stage_name ||
          stage.stage_id
        );

      select.appendChild(option);
    });

    if (

      previousValue &&

      activeStages.some(stage =>

        String(stage.stage_id) ===
        previousValue

      )

    ) {

      select.value =
        previousValue;
    }

    select.dataset.backendLoaded =
      "true";

    validateStartInputs();

    return true;

  } catch (error) {

    if (
      requestId !== roomStageRequestId
    ) {
      return false;
    }

    console.error(
      "[ROOM] Load stages failed:",
      error?.message
    );

    return false;
  }
}

// ============================================================
// 7. VALIDATE START INPUTS
// ============================================================

function validateStartInputs() {

  if (
    !nameInput ||
    !roomCodeInput ||
    !btnStart
  ) {
    return false;
  }

  const validName =
    window.PlayerGuard?.validate(
      nameInput.value
    );

  const stageSelect =
    document.getElementById("stageSelect");

  const validStage =
    startSelectedMode !== "FREE" ||
    Boolean(stageSelect?.value);

  const validRoom =
    startSelectedMode === "FREE" ||
    /^\d{4,6}$/.test(
      roomCodeInput.value.trim()
    );

  const allowed = Boolean(

    window.playerAuthReady &&

    validName?.allowed &&

    validStage &&

    validRoom &&

    !claimingName

  );

  btnStart.disabled =
    !allowed;

  return allowed;
}

nameInput?.addEventListener(
  "input",
  validateStartInputs
);

roomCodeInput?.addEventListener(
  "input",
  () => {

    clearRoomFeedback();

    validateStartInputs();
  }
);

document.getElementById(
  "stageSelect"
)?.addEventListener(
  "change",
  validateStartInputs
);

window.PlayerGuard?.init("playerNameInput", "nameFeedbackMsg");

// ============================================================
// 8. LOCK START CONTROLS
// ============================================================

function lockRoomStartControls(locked) {

  const value =
    Boolean(locked);

  nameInput.disabled = value;

  roomCodeInput.disabled = value;

  tabModeFree.disabled = value;

  tabModeRoom.disabled = value;

  const stageSelect =
    document.getElementById("stageSelect");

  if (stageSelect) {

    stageSelect.disabled =
      value ||
      stageSelect.options.length <= 1;
  }

  if (value) {

    btnStart.disabled = true;

    btnStart.textContent =
      "กำลังตรวจสอบข้อมูล...";

  } else {

    btnStart.textContent =
      startSelectedMode === "FREE"

        ? "🚀 เริ่มผจญภัย (Free Play)"

        : "🏫 เข้าร่วมห้องอบรม";

    validateStartInputs();
  }
}

// ============================================================
// 9. CHECK ROOM CODE
// ============================================================

async function findBackendRoom(pin) {

  const cleanPin =
    String(pin || "")
      .normalize("NFKC")
      .trim();

  if (!/^\d{4,6}$/.test(cleanPin)) {

    throw new Error(
      "กรุณากรอกรหัสห้อง 4–6 หลัก"
    );
  }

  const result =
    await checkRoomCode(cleanPin);

  const room =
    result?.room;

  if (!room || !room.room_id) {

    throw new Error(
      "ไม่พบข้อมูลห้องอบรม"
    );
  }

  const roomStatus =
    String(
      room.room_status || ""
    ).toUpperCase();

  if (

    !["OPEN", "IN_PROGRESS"]
      .includes(roomStatus)

  ) {

    throw new Error(
      "ห้องอบรมนี้ไม่ได้เปิดรับผู้เข้าร่วม"
    );
  }

  return result;
}

// ============================================================
// 10. JOIN BACKEND ROOM
// ============================================================

async function registerBackendRoom(
  pin,
  roomId
) {

  const result =
    await joinGameRoom(
      pin,
      {
        room_id: roomId
      }
    );

  const room =
    result?.room;

  const participant =
    result?.participant;

  if (

    !room ||

    !room.room_id ||

    !participant ||

    !participant.participant_id

  ) {

    throw new Error(
      "Backend ส่งข้อมูลผู้เข้าร่วมไม่ครบถ้วน"
    );
  }

  if (

    String(room.room_id) !==
    String(roomId) ||

    String(participant.room_id) !==
    String(roomId)

  ) {

    throw new Error(
      "ข้อมูลห้องไม่ตรงกับคำขอ"
    );
  }

  if (

    String(
      participant.eligibility_status || ""
    ).toUpperCase() !== "ELIGIBLE"

  ) {

    throw new Error(
      "บัญชีนี้ไม่มีสิทธิ์เข้าร่วมกิจกรรม"
    );
  }

  return result;
}

// ============================================================
// 11. START GAME BUTTON
// ============================================================

btnStart?.addEventListener(
  "click",
  async () => {

    void sound.ensureContext();
    if (

      claimingName ||

      !validateStartInputs()

    ) {
      return;
    }

    const requestedMode =
      startSelectedMode;

    const requestedName =
      PlayerGuard.normalize(
        nameInput.value
      );

    const requestedPin =
      roomCodeInput.value.trim();

    const requestedStage =
      document.getElementById(
        "stageSelect"
      )?.value || "";

    claimingName = true;

    lockRoomStartControls(true);

    clearRoomFeedback();

    try {

      const user =
        await window.getCurrentPlayer();

      if (!user || !user.uid) {

        throw new Error(
          "กรุณาเข้าสู่ระบบด้วย Google"
        );
      }

      // ======================================================
      // REGISTER OR UPDATE PLAYER ACCOUNT
      // ======================================================

      const account =
        await PlayerGuard.claim(
          requestedName
        );

      if (!account?.allowed) {

        showRoomNameFeedback(

          account?.message ||
          "ไม่สามารถใช้ชื่อเล่นนี้ได้"

        );

        return;
      }

      if (!account.account_id) {

        throw new Error(
          "ไม่พบ Account ID จาก Backend"
        );
      }

      const latestUser =
        await window.getCurrentPlayer();

      if (

        !latestUser ||

        latestUser.uid !== user.uid

      ) {

        throw new Error(
          "บัญชีมีการเปลี่ยนแปลง กรุณาลองใหม่"
        );
      }

      const cleanName =
        account.player_name;

      nameInput.value =
        cleanName;

      Game.playerName =
        cleanName;

      Game.accountId =
        account.account_id;

      Game.firebaseUid =
        user.uid;

      showRoomNameFeedback(
        "ยืนยันชื่อเล่นสำเร็จ",
        true
      );

      sound.ensureContext();

      // ======================================================
      // FREE PLAY
      // ======================================================

      if (requestedMode === "FREE") {

        if (!requestedStage) {

          throw new Error(
            "กรุณาเลือกด่าน"
          );
        }

        stopLobbyPolling();

        currentLobbyRoomId = null;

        currentLobbyParticipantId = null;

        currentLobbyRoom = null;

        currentLobbyStage = null;

        await startStage(
          requestedStage,
          null
        );

        return;
      }

      // ======================================================
      // ROOM CODE
      // ======================================================

      showRoomFeedback(
        "กำลังตรวจสอบรหัสห้อง...",
        true
      );

      const roomInfo =
        await findBackendRoom(
          requestedPin
        );

      const joined =
        await registerBackendRoom(

          requestedPin,

          roomInfo.room.room_id

        );

      const confirmedUser =
        await window.getCurrentPlayer();

      if (
        !confirmedUser ||
        confirmedUser.uid !== user.uid
      ) {

        throw new Error(
          "บัญชีมีการเปลี่ยนแปลง กรุณาลองใหม่"
        );
      }

      currentLobbyRoom =
        joined.room;

      currentLobbyStage =
        roomInfo.stage || null;

      currentLobbyRoomId =
        String(
          joined.room.room_id
        );

      currentLobbyParticipantId =
        String(
          joined.participant.participant_id
        );

      Game.playerName =
        joined.participant.player_name ||
        cleanName;

      // ตรวจสอบความคืบหน้าจาก Backend

      const progress =
        await fetchPlayerProgress(
          getLobbyPayload()
        );

      const donePre =
        isRoomAttemptCompleted(
          progress?.pre_attempt
        );

      const donePost =
        isRoomAttemptCompleted(
          progress?.post_attempt
        );

      if (donePre && donePost) {

        showRoomFeedback(

          "คุณทำ PRE-TEST และ POST-TEST " +
          "ครบทั้งสองรอบแล้ว"

        );

        clearLobbyContext();

        return;
      }

      showRoomFeedback(
        "เข้าร่วมห้องสำเร็จ",
        true
      );

      openRoomLobby(

        joined.room,

        joined.participant,

        roomInfo.stage

      );

    } catch (error) {

      console.error(

        "[ROOM] Start failed:",

        error?.message

      );

      if (requestedMode === "ROOM") {

        showRoomFeedback(

          "❌ " +
          roomErrorMessage(error)

        );

      } else {

        showRoomNameFeedback(

          "❌ " +
          roomErrorMessage(error)

        );
      }

    } finally {

      claimingName = false;

      lockRoomStartControls(false);
    }
  }
);

// ============================================================
// 12. ROOM PAYLOAD
// ============================================================

function getLobbyPayload() {

  if (

    !currentLobbyRoomId ||

    !currentLobbyParticipantId

  ) {

    throw new Error(
      "ข้อมูลห้องหรือผู้เข้าร่วมไม่ครบถ้วน"
    );
  }

  return {

    room_id:
      currentLobbyRoomId,

    participant_id:
      currentLobbyParticipantId

  };
}

// ============================================================
// 13. CHECK COMPLETED ATTEMPT
// ============================================================

function isRoomAttemptCompleted(attempt) {

  if (!attempt) {
    return false;
  }

  const status =
    String(
      attempt.attempt_status || ""
    ).toUpperCase();

  return [

    "COMPLETED",

    "GAME_OVER"

  ].includes(status);
}

// ============================================================
// 14. OPEN ROOM LOBBY
// ============================================================

function rememberPlace(place) {
  try {
    sessionStorage.setItem("buu-place", JSON.stringify(place));
  } catch (_) {}
}

async function restoreRememberedPlace() {
  let place = null;
  try {
    place = JSON.parse(sessionStorage.getItem("buu-place") || "null");
  } catch (_) {
    place = null;
  }
  if (!place || place.kind === "menu") return;
  if (place.kind === "lobby" && place.room && place.participant) {
    openRoomLobby(place.room, place.participant, place.stage || null);
    return;
  }
  if (place.kind === "game" && place.stageId && typeof startStage === "function") {
    await startStage(place.stageId, place.sessionMeta || null);
  }
}

function openRoomLobby(
  room,
  participant,
  stage = null
) {

  stopLobbyPolling();

  currentLobbyRoom =
    room;

  currentLobbyStage =
    stage || currentLobbyStage;

  currentLobbyRoomId =
    String(room.room_id);

  currentLobbyParticipantId =
    String(
      participant.participant_id
    );

  lobbyStartedSessionId = "";

  rememberPlace({
    kind: "lobby",
    room: room,
    participant: participant,
    stage: stage || currentLobbyStage || null
  });

  Game.state = "LOBBY";

  Game.playMode = "ROOM";

  Game.roomId =
    currentLobbyRoomId;

  Game.participantId =
    currentLobbyParticipantId;

  roomSetHidden(
    "startScreen",
    true
  );

  roomSetHidden(
    "roomLobbyModal",
    false
  );

  roomSetText(

    "lobbyRoomPin",

    room.room_pin

  );

  roomSetText(

    "lobbyRoomTitle",

    room.activity_name ||
    "ห้องอบรม"

  );

  roomSetText(

    "lobbyRoomDesc",

    room.description || ""

  );

  roomSetText(

    "lobbyPlayerName",

    Game.playerName

  );

  roomSetText(

    "lobbyStageName",

    currentLobbyStage?.stage_name ||
    room.stage_id ||
    "-"

  );

  roomSetText(

    "lobbySessionMode",

    "กำลังเชื่อมต่อฐานข้อมูลกลาง..."

  );

  startLobbyPolling();
}

// ============================================================
// 15. RENDER PARTICIPANT LIST
// ============================================================

function renderLobbyParticipants(
  participants
) {

  const list =
    document.getElementById(
      "lobbyParticipantList"
    );

  if (!list) {
    return;
  }

  const players =
    Array.isArray(participants)
      ? participants
      : [];

  roomSetText(

    "lobbyParticipantCount",

    players.length

  );

  list.replaceChildren();

  players.forEach(player => {

    const span =
      document.createElement("span");

    const isMe =

      String(player.participant_id) ===

      String(currentLobbyParticipantId);

    const online =

      String(
        player.connection_status || ""
      ).toUpperCase() === "ONLINE";

    span.className =

      "px-2.5 py-1 rounded-full " +
      "text-xs font-bold " +

      (
        isMe

          ? "bg-purple-700 text-white"

          : "bg-purple-100 text-purple-900"
      );

    // ใช้ textContent
    // ป้องกัน HTML Injection

    span.textContent =

      (
        online ? "🟢 " : "⚪ "
      ) +

      String(
        player.player_name || "ผู้เล่น"
      ) +

      (
        isMe ? " (คุณ)" : ""
      );

    list.appendChild(span);
  });
}

// ============================================================
// 16. RENDER ROOM STATUS
// ============================================================

function renderLobbyStatus(
  status,
  progress
) {

  const donePre =
    isRoomAttemptCompleted(
      progress?.pre_attempt
    );

  const donePost =
    isRoomAttemptCompleted(
      progress?.post_attempt
    );

  let attemptText =
    "⏳ ยังไม่ได้ทำ PRE-TEST";

  if (donePre && donePost) {

    attemptText =
      "✔️ ทำแบบทดสอบครบทั้งสองรอบแล้ว";

  } else if (donePre) {

    attemptText =
      "✔️ ผ่านรอบ PRE-TEST แล้ว " +
      "(รอ POST-TEST)";
  }

  const prePercent = Number(progress?.pre_percent);
  const postPercent = Number(progress?.post_percent);
  const percentDiff = Number(progress?.percent_diff);
  if (Number.isFinite(prePercent) || Number.isFinite(postPercent)) {
    const preText = Number.isFinite(prePercent) ? prePercent.toFixed(2) + "%" : "-";
    const postText = Number.isFinite(postPercent) ? postPercent.toFixed(2) + "%" : "-";
    const diffText = Number.isFinite(percentDiff)
      ? (percentDiff > 0 ? "+" : "") + percentDiff.toFixed(2) + " จุดเปอร์เซ็นต์"
      : "รอผลทั้งสองรอบ";
    if (progress?.post_level) attemptText += " • ระดับ " + progress.post_level;
    attemptText += " • PRE " + preText + " / POST " + postText + " • ผลต่าง " + diffText;
  }

  roomSetText(

    "lobbyAttemptStatus",

    attemptText

  );

  const session =
    status?.active_session;

  const sessionType =
    String(
      session?.session_type || ""
    ).toUpperCase();

  const sessionStatus =
    String(
      session?.session_status || ""
    ).toUpperCase();

  let statusText =
    "รอวิทยากรเริ่มรอบกิจกรรม";

  if (donePre && donePost) {

    statusText =
      "ทำกิจกรรมครบแล้ว";

  } else if (sessionStatus === "PAUSED") {

    statusText =
      "⏸️ วิทยากรหยุดกิจกรรมชั่วคราว";

  } else if (sessionStatus === "COUNTDOWN") {

    statusText =
      "⏳ กำลังเตรียมเริ่ม " +
      sessionType +
      "-TEST";

  } else if (sessionStatus === "ACTIVE") {

    statusText =
      "🟢 กำลังเปิดรอบ " +
      sessionType +
      "-TEST";

  } else if (donePre && !donePost) {

    statusText =
      "⏸️ รอวิทยากรเปิด POST-TEST";
  }

  roomSetText(

    "lobbySessionMode",

    "สถานะ: " + statusText

  );

  renderLobbyParticipants(
    status?.participants
  );
}


// ============================================================
// 17. START ACTIVE ROOM SESSION
// V10.1 HOTFIX — BUG-005
// ============================================================

async function tryStartLobbySession(
  status,
  progress
) {

  if (Game.state !== "LOBBY") {
    return;
  }

  const session =
    status?.active_session;

  if (!session?.session_id) {
    return;
  }

  const sessionId =
    String(session.session_id);

  const sessionType =
    String(
      session.session_type || ""
    ).toUpperCase();

  const sessionStatus =
    String(
      session.session_status || ""
    ).toUpperCase();

  // รอจน Backend เปิดรอบจริง
  // ไม่เริ่มเกมขณะ PAUSED หรือ COUNTDOWN

  if (sessionStatus !== "ACTIVE") {
    return;
  }

  // ตรวจสอบว่าตรงกับห้องปัจจุบัน

  if (
    String(session.room_id) !==
    String(currentLobbyRoomId)
  ) {
    return;
  }

  // ป้องกันการเริ่ม Session ซ้ำ

  if (
    lobbyStartedSessionId === sessionId
  ) {
    return;
  }

  // ตรวจสอบความคืบหน้าของผู้เล่น

  const donePre =
    isRoomAttemptCompleted(
      progress?.pre_attempt
    );

  const donePost =
    isRoomAttemptCompleted(
      progress?.post_attempt
    );

  // ไม่อนุญาตให้ทำ PRE-TEST ซ้ำ

  if (sessionType === "PRE" && donePre) {
    return;
  }

  // ต้องผ่าน PRE ก่อนเริ่ม POST

  if (
    sessionType === "POST" &&
    (!donePre || donePost)
  ) {
    return;
  }

  // รองรับเฉพาะ PRE และ POST

  if (
    !["PRE", "POST"]
      .includes(sessionType)
  ) {
    return;
  }

  // ตรวจสอบด่านของห้องกิจกรรม

  const stageId =
    String(
      currentLobbyRoom?.stage_id ||
      currentLobbyStage?.stage_id ||
      ""
    );

  if (!stageId) {

    throw new Error(
      "ไม่พบด่านของห้องกิจกรรม"
    );
  }

  // ใช้ Session ID จริงจาก Apps Script
  // ไม่สร้าง Session ID จำลอง

  const sessionMeta = {

    activityType:
      sessionType,

    roomId:
      currentLobbyRoomId,

    sessionId:
      sessionId,

    participantId:
      currentLobbyParticipantId,

    stageId:
      stageId,

    startAt:
      session.start_at || "",

    serverTime:
      status.server_time || "",

    remote:
      true

  };

  // ========================================================
  // V10.1 HOTFIX
  // ตรวจสอบความพร้อมของ Remote Room Mode
  // ========================================================

  if (
    window.questRemoteRoomReady !== true
  ) {

    roomSetText(

      "lobbySessionMode",

      "เปิดรอบ " +
      sessionType +
      "-TEST แล้ว " +
      "แต่ระบบเกมออนไลน์ยังไม่พร้อม"

    );

    return;
  }

  // ========================================================
  // V10.1 HOTFIX
  // ตรวจสอบเวลาเริ่มกิจกรรมจาก Server
  // ========================================================

  const startMs =
    Date.parse(
      session.start_at || ""
    );

  const serverMs =
    Date.parse(
      status.server_time || ""
    );

  // ตรวจสอบความถูกต้องของข้อมูลเวลา

  if (
    !Number.isFinite(startMs) ||
    !Number.isFinite(serverMs)
  ) {

    throw new Error(
      "ข้อมูลเวลาเริ่มกิจกรรมไม่ถูกต้อง"
    );
  }

  // ป้องกันการเริ่มเกมก่อนเวลาที่กำหนด
  // ใช้เวลาจาก Server ไม่ใช่เวลาของมือถือ

  if (serverMs < startMs) {

    roomSetText(

      "lobbySessionMode",

      "กำลังรอเวลาเริ่ม " +
      sessionType +
      "-TEST"

    );

    return;
  }

  // ========================================================
  // START SYNCHRONIZED COUNTDOWN
  // ========================================================

  lobbyStartedSessionId =
    sessionId;

  try {

    startSynchronizedCountdown(

      stageId,

      sessionMeta

    );

  } catch (error) {

    // อนุญาตให้ระบบลองเริ่มใหม่
    // หากเกิดข้อผิดพลาด

    lobbyStartedSessionId = "";

    throw error;
  }
}



// ============================================================
// 18. REFRESH LOBBY FROM BACKEND
// ============================================================

async function refreshLobbyUI() {

  if (

    Game.state !== "LOBBY" ||

    !currentLobbyRoomId ||

    !currentLobbyParticipantId ||

    lobbyPollingBusy

  ) {
    return;
  }

  const generation =
    lobbyGeneration;

  lobbyPollingBusy = true;

  try {

    const payload =
      getLobbyPayload();

    let status, progress;
    try {
      const snapshot = await postGameAPI("getLobbySnapshot", payload);
      if (!snapshot?.status || !snapshot?.progress) throw new Error("Invalid lobby snapshot");
      ({status, progress} = snapshot);
    } catch (error) {
      // Older staging backend remains compatible.
      if (!/unknown|disabled/i.test(String(error?.message))) throw error;
      [status, progress] = await Promise.all([fetchPlayerStatus(payload),fetchPlayerProgress(payload)]);
    }

    if (

      generation !== lobbyGeneration ||

      Game.state !== "LOBBY"

    ) {
      return;
    }

    if (!status) {

      throw new Error(
        "ไม่ได้รับสถานะห้องจาก Backend"
      );
    }

    const roomStatus =
      String(
        status.room_status || ""
      ).toUpperCase();

    const eligibility =
      String(
        status.eligibility_status || ""
      ).toUpperCase();

    if (

      ["CLOSED", "CANCELLED", "DELETED"]
        .includes(roomStatus)

    ) {

      leaveBackendLobby(
        "ห้องอบรมถูกปิดแล้ว"
      );

      return;
    }

    if (eligibility !== "ELIGIBLE") {

      leaveBackendLobby(
        "คุณไม่มีสิทธิ์เข้าร่วมกิจกรรมนี้"
      );

      return;
    }

    currentLobbyRoom = {

      ...currentLobbyRoom,

      room_status:
        status.room_status,

      pretest_status:
        status.pretest_status,

      posttest_status:
        status.posttest_status

    };

    renderLobbyStatus(

      status,

      progress

    );

    await tryStartLobbySession(

      status,

      progress

    );

  } catch (error) {

    if (
      generation !== lobbyGeneration
    ) {
      return;
    }

    console.warn(

      "[ROOM] Lobby polling failed:",

      error?.message

    );

    roomSetText(

      "lobbySessionMode",

      "⚠️ เชื่อมต่อห้องไม่สำเร็จ: " +
      roomErrorMessage(error) +
      " — ระบบจะลองใหม่"

    );

  } finally {

    if (
      generation === lobbyGeneration
    ) {

      lobbyPollingBusy = false;
      if (hybridPending) { hybridPending = false; refreshLobbyUI(); }
    }
  }
}

// ============================================================
// 19. HEARTBEAT
// ============================================================

async function sendLobbyHeartbeat() {

  if (

    !currentLobbyRoomId ||

    !currentLobbyParticipantId ||

    lobbyHeartbeatBusy

  ) {
    return;
  }

  if (Game.state === "MENU") {

    clearLobbyContext();

    return;
  }

  const generation =
    lobbyGeneration;

  lobbyHeartbeatBusy = true;

  try {

    await sendPlayerHeartbeat(

      getLobbyPayload()

    );

  } catch (error) {

    if (
      generation === lobbyGeneration
    ) {

      console.warn(

        "[ROOM] Heartbeat failed:",

        error?.message

      );
    }

  } finally {

    if (
      generation === lobbyGeneration
    ) {

      lobbyHeartbeatBusy = false;
    }
  }
}

// ============================================================
// 20. START LOBBY POLLING
// ============================================================

function startLobbyPolling() {

  stopLobbyPolling();

  refreshLobbyUI();

  sendLobbyHeartbeat();
  const generation = lobbyGeneration;
  import('./hybrid-realtime.js').then(module => {
    if (generation !== lobbyGeneration) return;
    hybridUnsubscribe = module.subscribeLobbySignal(() => {
      if (generation !== lobbyGeneration || Game.state !== "LOBBY") return;
      if (hybridRefreshTimer !== null) return;
      hybridRefreshTimer = setTimeout(() => {
        hybridRefreshTimer = null;
        if (generation !== lobbyGeneration || Game.state !== "LOBBY") return;
        if (lobbyPollingBusy) hybridPending = true;
        else refreshLobbyUI();
      }, 100 + Math.floor(Math.random()*500));
    });
  }).catch(() => {});

  const scheduleLobbyPoll = () => {

    lobbyPollingTimer = setTimeout(

      () => {

        if (generation !== lobbyGeneration) return;

        if (Game.state === "MENU") {

          clearLobbyContext();

          return;
        }

        if (Game.state === "LOBBY") {

          refreshLobbyUI();
        }

        if (generation === lobbyGeneration) {

          scheduleLobbyPoll();
        }

      },

      ROOM_POLL_INTERVAL +
      Math.floor(Math.random() * 2000)

    );

  };

  scheduleLobbyPoll();

  lobbyHeartbeatTimer =
    setInterval(

      sendLobbyHeartbeat,

      ROOM_HEARTBEAT_INTERVAL

    );
}

// ============================================================
// 21. STOP LOBBY POLLING
// ============================================================

function stopLobbyPolling() {

  lobbyGeneration++;
  if (hybridUnsubscribe) hybridUnsubscribe();
  hybridUnsubscribe = null;
  if (hybridRefreshTimer !== null) clearTimeout(hybridRefreshTimer);
  hybridRefreshTimer = null;
  hybridPending = false;

  if (lobbyPollingTimer !== null) {

    clearInterval(
      lobbyPollingTimer
    );

    lobbyPollingTimer = null;
  }

  if (lobbyHeartbeatTimer !== null) {

    clearInterval(
      lobbyHeartbeatTimer
    );

    lobbyHeartbeatTimer = null;
  }

  lobbyPollingBusy = false;

  lobbyHeartbeatBusy = false;
}

// ============================================================
// 22. CLEAR LOBBY CONTEXT
// ============================================================

function clearLobbyContext() {

  stopLobbyPolling();

  currentLobbyRoomId = null;

  currentLobbyParticipantId = null;

  currentLobbyRoom = null;

  currentLobbyStage = null;

  lobbyStartedSessionId = "";

  Game.roomId = null;

  Game.sessionId = null;

  Game.participantId = null;
}

// ============================================================
// 23. LEAVE ROOM
// ============================================================

function leaveBackendLobby(
  message = ""
) {

  clearLobbyContext();

  returnToHomeMenu();

  if (message) {

    setStartMode("ROOM");

    showRoomFeedback(message);
  }
}

document.getElementById(
  "btnLeaveLobby"
)?.addEventListener(

  "click",

  event => {

    event.preventDefault();

    event.stopImmediatePropagation();

    leaveBackendLobby();

  },

  true
);

// ============================================================
// 24. RECONNECT ROOM
// ============================================================

async function reconnectCurrentLobby() {

  if (

    !currentLobbyRoomId ||

    !currentLobbyParticipantId

  ) {

    return false;
  }

  try {

    await reconnectGamePlayer(

      getLobbyPayload()

    );

    if (Game.state === "LOBBY") {

      await refreshLobbyUI();
    }

    return true;

  } catch (error) {

    console.warn(

      "[ROOM] Reconnect failed:",

      error?.message

    );

    return false;
  }
}

// ============================================================
// 25. NETWORK RECONNECTED
// ============================================================

window.addEventListener(

  "online",

  () => {

    if (

      currentLobbyRoomId &&

      currentLobbyParticipantId

    ) {

      reconnectCurrentLobby();
    }
  }
);

window.addEventListener(

  "offline",

  () => {

    if (Game.state === "LOBBY") {

      roomSetText(

        "lobbySessionMode",

        "⚠️ อินเทอร์เน็ตขาดการเชื่อมต่อ"

      );
    }
  }
);

// ============================================================
// 26. AUTHENTICATION CHANGED
// ============================================================

window.addEventListener(

  "player-auth-changed",

  event => {

    const detail =
      event.detail || {};

    if (

      !detail.loggedIn ||

      (
        Game.firebaseUid &&
        detail.uid !== Game.firebaseUid
      )

    ) {

      const wasInLobby =
        Game.state === "LOBBY";

      clearLobbyContext();

      Game.accountId = null;

      Game.firebaseUid = null;

      Game.playerName = "";

      if (wasInLobby) {

        returnToHomeMenu();
      }
    }
  }
);

// ============================================================
// 27. OPEN ADMIN FROM LOBBY
// ============================================================

document.getElementById(
  "btnLobbyOpenAdmin"
)?.addEventListener(

  "click",

  () => {

    document.getElementById(
      "btnOpenAdmin"
    )?.click();
  }
);

// ============================================================
// 28. TOUCH CONTROL PREFERENCE
// ============================================================

document.getElementById(
  "btnToggleTouchPref"
)?.addEventListener(

  "click",

  event => {

    const modes = [

      "auto",

      "on",

      "off"

    ];

    const labels = {

      auto:
        "🎮 ปุ่มสัมผัสบนจอ: อัตโนมัติ",

      on:
        "🎮 ปุ่มสัมผัสบนจอ: เปิดตลอด",

      off:
        "🎮 ปุ่มสัมผัสบนจอ: ปิด"

    };

    const next =

      modes[

        (
          modes.indexOf(
            Game.touchMode
          ) + 1
        ) % modes.length

      ];

    Game.touchMode =
      next;

    event.currentTarget.textContent =
      labels[next];

    if (

      typeof updateTouchControlsVisibility
        === "function"

    ) {

      updateTouchControlsVisibility();
    }
  }
);

// ============================================================
// 29. PAGE CLEANUP
// ============================================================

window.addEventListener(

  "pagehide",

  () => {

    stopLobbyPolling();
  }
);

// ============================================================
// 30. ROOM API READY
// ============================================================

window.questRoomReady = true;

console.info(

  "[BUU Library Quest] Room v2.0.0 Ready"

);

// ============================================================
// END OF ROOM.JS
// ============================================================
