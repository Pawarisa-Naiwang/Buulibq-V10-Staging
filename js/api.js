// ============================================================
// BUU LIBRARY QUEST
// File: js/api.js
// Version 2.2.0
// Google Authentication / Player API / Admin API
// ============================================================

// ============================================================
// 1. API CONFIGURATION
// ============================================================

const API_URL =
  "https://script.google.com/macros/s/AKfycbw9FPA9UUMTC065sR6ZzGW50uEVCZQidZodWA9KLfrH5wDq3nH_w9lfST6gqsxWaUewaQ/exec";

const API_TIMEOUT = 30000;

const PERF_CLIENT_ACTIONS = new Set([
  "submitFreeAnswer",
  "saveFreeAnswers",
  "submitAnswer",
  "getStageData",
  "startFreeGame",
  "finishFreeGame",
  "getSessionStatus",
]);

function logClientPerf(action, fields) {
  if (!PERF_CLIENT_ACTIONS.has(action)) {
    return;
  }

  const entry = {
    perf: "client",
    action: action,
  };

  ["request_ms", "token_ms", "client_ms", "ok"].forEach((key) => {
    if (fields && fields[key] !== undefined) {
      entry[key] = fields[key];
    }
  });

  console.info(JSON.stringify(entry));
}

const ADMIN_API_TIMEOUT = 60000;

// ============================================================
// 2. PUBLIC API ACTIONS
// ============================================================

const PUBLIC_API_ACTIONS = new Set([
  "health",
  "getStages",
  "getQuestions",
  "getLeaderboard",
]);

// ============================================================
// 3. PLAYER API ACTIONS
// ============================================================

const PLAYER_API_ACTIONS = new Set([
  // PLAYER ACCOUNT

  "playerAccount",
  "recordPlayerLogin",

  // FREE PLAY

  "startFreeGame",
  "submitFreeAnswer",
  "saveFreeAnswers",
  "cancelFreeGame",
  "finishFreeGame",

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
  "submitReview",
]);

// ============================================================
// 4. ADMIN API ACTIONS
// ============================================================

const ADMIN_API_ACTIONS = new Set([
  // SYSTEM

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
  "restoreBackupJSON",
]);

// ============================================================
// 5. SUPER ADMIN ACTIONS
// ============================================================

const SUPER_ADMIN_API_ACTIONS = new Set([
  "initializeDatabase",
  "updateSystemSettings",
  "exportBackupJSON",
  "validateBackupJSON",
  "restoreBackupJSON",
]);

// ============================================================
// 6. API ERROR CLASS
// ============================================================

class QuestAPIError extends Error {
  constructor(message, code = "API_ERROR", details = null) {
    super(String(message || "เกิดข้อผิดพลาด"));

    this.name = "QuestAPIError";

    this.code = code;

    this.details = details;
  }
}

// ============================================================
// 7. REQUEST VALIDATION
// ============================================================

function validateAPIParams(params) {
  if (!params || typeof params !== "object" || Array.isArray(params)) {
    throw new QuestAPIError(
      "รูปแบบข้อมูลที่ส่งไปยัง API ไม่ถูกต้อง",

      "INVALID_PARAMS",
    );
  }

  return params;
}

// ============================================================
// 8. FETCH WITH TIMEOUT
// ============================================================

async function fetchWithTimeout(url, options = {}, timeout = API_TIMEOUT) {
  const controller = new AbortController();

  const timer = setTimeout(
    () => controller.abort(),

    timeout,
  );

  try {
    const response = await fetch(url, {
      ...options,

      signal: controller.signal,

      redirect: "follow",

      credentials: "omit",

      cache: "no-store",
    });

    if (!response.ok) {
      throw new QuestAPIError(
        "HTTP Error: " + response.status,

        "HTTP_ERROR",
      );
    }

    return await response.text();
  } catch (error) {
    if (error.name === "AbortError") {
      throw new QuestAPIError(
        "หมดเวลารอการตอบกลับจากเซิร์ฟเวอร์ กรุณาตรวจสอบข้อมูลก่อนส่งคำสั่งซ้ำ",

        "REQUEST_TIMEOUT",
      );
    }

    if (error instanceof QuestAPIError) {
      throw error;
    }

    throw new QuestAPIError(
      "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ต",

      "NETWORK_ERROR",
    );
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================
// 9. PARSE API RESPONSE
// ============================================================

function parseAPIResponse(raw) {
  let result;

  try {
    result = JSON.parse(raw);
  } catch (_) {
    throw new QuestAPIError(
      "เซิร์ฟเวอร์ไม่ได้ส่งข้อมูล JSON กลับมา กรุณาตรวจสอบ Apps Script Deployment",

      "INVALID_RESPONSE",
    );
  }

  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new QuestAPIError(
      "รูปแบบข้อมูลจากเซิร์ฟเวอร์ไม่ถูกต้อง",

      "INVALID_RESPONSE",
    );
  }

  if (result.success !== true) {
    throw new QuestAPIError(
      result.message || result.error || "Backend ปฏิเสธคำขอ",

      result.code || "BACKEND_ERROR",
    );
  }

  return result;
}

// ============================================================
// 10. SANITIZE REQUEST PARAMETERS
// ============================================================

function sanitizePlayerParams(params = {}) {
  validateAPIParams(params);

  const blocked = new Set([
    "action",
    "payload",

    "player_token",
    "token",

    "firebase_uid",
    "account_id",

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

    "include_hidden",

    "__proto__",
    "constructor",
    "prototype",
  ]);

  return Object.fromEntries(
    Object.entries(params).filter(
      ([key, value]) => !blocked.has(key) && value !== undefined,
    ),
  );
}

function sanitizeAdminParams(params = {}) {
  validateAPIParams(params);

  const blocked = new Set([
    "action",
    "payload",

    "token",
    "admin_token",
    "admin_session",
    "session_token",

    "player_token",

    "__proto__",
    "constructor",
    "prototype",
  ]);

  return Object.fromEntries(
    Object.entries(params).filter(
      ([key, value]) => !blocked.has(key) && value !== undefined,
    ),
  );
}

// ============================================================
// 11. PUBLIC GET API
// ============================================================

async function callAPI(action, params = {}) {
  action = String(action || "").trim();

  if (!PUBLIC_API_ACTIONS.has(action)) {
    throw new QuestAPIError(
      "ไม่อนุญาตให้เรียก Public API: " + action,

      "ACTION_NOT_ALLOWED",
    );
  }

  validateAPIParams(params);

  const url = new URL(API_URL);

  const allowedParams = {
    health: [],

    getStages: [],

    getQuestions: ["stage_id"],

    getLeaderboard: ["stage_id", "room_id", "activity_type", "limit"],
  };

  url.searchParams.set("action", action);

  const allowed = allowedParams[action] || [];

  Object.entries(params).forEach(([key, value]) => {
    if (allowed.includes(key) && value !== undefined && value !== null) {
      url.searchParams.set(
        key,

        String(value),
      );
    }
  });

  const raw = await fetchWithTimeout(
    url.toString(),

    {
      method: "GET",
    },
  );

  return parseAPIResponse(raw);
}

// ============================================================
// 12. DATABASE CONNECTION
// ============================================================

async function checkBackend() {
  return callAPI("health");
}

// ============================================================
// 13. PUBLIC STAGES
// ============================================================

async function fetchStages() {
  const result = await callAPI("getStages");

  return result.data;
}

// ============================================================
// 14. PUBLIC QUESTIONS
// ============================================================

async function fetchQuestions(stageId = "") {
  const result = await callAPI(
    "getQuestions",

    {
      stage_id: stageId,
    },
  );

  return result.data;
}

// ============================================================
// 15. REQUIRE GOOGLE PLAYER TOKEN
// ============================================================

async function requirePlayerToken(forceRefresh = false) {
  if (typeof window.getPlayerToken !== "function") {
    throw new QuestAPIError(
      "ระบบ Google Authentication ยังไม่พร้อม",

      "AUTH_NOT_READY",
    );
  }

  const token = await window.getPlayerToken(forceRefresh === true);

  if (typeof token !== "string" || !token) {
    throw new QuestAPIError(
      "กรุณาเข้าสู่ระบบด้วย Google",

      "PLAYER_AUTH_REQUIRED",
    );
  }

  return token;
}

// ============================================================
// 16. AUTHENTICATED PLAYER POST API
// ============================================================

async function postGameAPI(action, params = {}) {
  action = String(action || "").trim();

  if (!PLAYER_API_ACTIONS.has(action)) {
    throw new QuestAPIError(
      "ไม่อนุญาตให้เรียก Player API: " + action,

      "ACTION_NOT_ALLOWED",
    );
  }

  if (typeof window.getCurrentPlayer !== "function") {
    throw new QuestAPIError(
      "ระบบ Google Authentication ยังไม่พร้อม",

      "AUTH_NOT_READY",
    );
  }

  const player = await window.getCurrentPlayer();

  if (!player?.uid) {
    throw new QuestAPIError(
      "กรุณาเข้าสู่ระบบด้วย Google",

      "PLAYER_AUTH_REQUIRED",
    );
  }

  const originalUid = player.uid;

  const clientStarted =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  const tokenStarted = clientStarted;

  const token = await requirePlayerToken();

  const tokenMs = Math.round(
    (typeof performance !== "undefined" ? performance.now() : Date.now()) -
      tokenStarted,
  );

  const cleanParams = sanitizePlayerParams(params);

  const currentPlayer = await window.getCurrentPlayer();

  if (currentPlayer?.uid !== originalUid) {
    throw new QuestAPIError(
      "บัญชี Google มีการเปลี่ยนแปลง",

      "PLAYER_ACCOUNT_CHANGED",
    );
  }

  const requestStarted =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  let requestOk = false;

  try {

  const raw = await fetchWithTimeout(
    API_URL,

    {
      method: "POST",

      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },

      body: JSON.stringify({
        ...cleanParams,

        action: action,

        player_token: token,
      }),
    },
  );

  const result = parseAPIResponse(raw);

  const latestPlayer = await window.getCurrentPlayer();

  if (latestPlayer?.uid !== originalUid) {
    throw new QuestAPIError(
      "บัญชี Google เปลี่ยนระหว่างดำเนินการ กรุณาตรวจสอบข้อมูลก่อนทำรายการซ้ำ",

      "PLAYER_ACCOUNT_CHANGED",
    );
  }

  if (action === "playerAccount") {
    if (
      !result.data ||
      typeof result.data.account_id !== "string" ||
      !result.data.account_id ||
      typeof result.data.player_name !== "string" ||
      !result.data.player_name
    ) {
      throw new QuestAPIError(
        "ข้อมูลบัญชีผู้เล่นจาก Backend ไม่ถูกต้อง",

        "INVALID_ACCOUNT_RESPONSE",
      );
    }
  }

  requestOk = true;

  return result.data;

  } finally {
    const now =
      typeof performance !== "undefined" ? performance.now() : Date.now();

    logClientPerf(action, {
      request_ms: Math.round(now - requestStarted),
      token_ms: tokenMs,
      client_ms: Math.round(now - clientStarted),
      ok: requestOk,
    });
  }
}

// ============================================================
// 17. PLAYER ACCOUNT
// ============================================================

async function savePlayerAccount(nickname) {
  return postGameAPI(
    "playerAccount",

    {
      player_name: nickname,
    },
  );
}

// ============================================================
// 18. FREE PLAY API
// ============================================================

async function startFreePlay(stageId) {
  return postGameAPI(
    "startFreeGame",

    {
      stage_id: stageId,
    },
  );
}

async function submitFreePlayAnswer(params) {
  return postGameAPI(
    "submitFreeAnswer",

    params,
  );
}

async function finishFreePlay(params) {
  return postGameAPI(
    "finishFreeGame",

    params,
  );
}

// ============================================================
// 19. ROOM PIN VALIDATION
// ============================================================

function normalizeRoomPin(value) {
  const pin = String(value || "")
    .normalize("NFKC")

    .trim();

  if (!/^\d{4,6}$/.test(pin)) {
    throw new QuestAPIError(
      "รหัสห้องต้องเป็นตัวเลข 4–6 หลัก",

      "INVALID_ROOM_PIN",
    );
  }

  return pin;
}

// ============================================================
// 20. ROOM CODE API
// ============================================================

async function checkRoomCode(roomPin) {
  return postGameAPI(
    "checkRoomPin",

    {
      room_pin: normalizeRoomPin(roomPin),
    },
  );
}

async function joinGameRoom(roomPin, params = {}) {
  return postGameAPI(
    "joinRoom",

    {
      ...params,

      room_pin: normalizeRoomPin(roomPin),
    },
  );
}

async function fetchPlayerStatus(params) {
  return postGameAPI(
    "getPlayerStatus",

    params,
  );
}

async function sendPlayerHeartbeat(params) {
  return postGameAPI(
    "updateHeartbeat",

    params,
  );
}

async function reconnectGamePlayer(params) {
  return postGameAPI(
    "reconnectPlayer",

    params,
  );
}

async function fetchPlayerProgress(params) {
  return postGameAPI(
    "getPlayerProgress",

    params,
  );
}

// ============================================================
// 21. SESSION API
// ============================================================

async function fetchRoomSessionStatus(params) {
  return postGameAPI(
    "getSessionStatus",

    params,
  );
}

async function fetchActiveRoomSession(params) {
  return postGameAPI(
    "getActiveSession",

    params,
  );
}

// ============================================================
// 22. GAMEPLAY API
// ============================================================

async function fetchGameStageData(params) {
  const payload = typeof params === "string" ? { stage_id: params } : params;

  return postGameAPI(
    "getStageData",

    payload,
  );
}

async function fetchGameQuestions(params) {
  return postGameAPI(
    "getQuestions",

    params,
  );
}

async function submitGameAnswer(params) {
  return postGameAPI(
    "submitAnswer",

    params,
  );
}

async function saveGameCheckpoint(params) {
  return { stored: "client", attempt_id: String(params?.attempt_id || "") };
}

async function finishGameSession(params) {
  return postGameAPI(
    "completeGame",

    params,
  );
}

// ============================================================
// 23. LEADERBOARD / HISTORY / REVIEW
// ============================================================

async function fetchLeaderboard(params = {}) {
  const result = await callAPI(
    "getLeaderboard",

    params,
  );

  return result.data;
}

async function fetchPlayerHistory(params = {}) {
  return postGameAPI(
    "getPlayerHistory",

    params,
  );
}

async function submitPlayerReview(params) {
  return postGameAPI(
    "submitReview",

    params,
  );
}

// ============================================================
// 24. PLAYER GUARD
// Google Account Only
// ============================================================

const PlayerGuard = (() => {
  "use strict";

  let currentAccount = null;

  let accountOwnerUid = "";

  let claimInProgress = false;

  let accountGeneration = 0;

  const initializedInputs = new WeakSet();

  // ----------------------------------------------------------
  // 24.1 Normalize nickname
  // ----------------------------------------------------------

  function normalize(value) {
    return String(value || "")
      .normalize("NFKC")

      .trim();
  }

  // ----------------------------------------------------------
  // 24.2 Validate nickname
  // ----------------------------------------------------------

  function validate(value) {
    const name = normalize(value);

    if (name.length < 2 || name.length > 40) {
      return {
        allowed: false,

        valid: false,

        message: "ชื่อเล่นต้องมีความยาว 2–40 ตัวอักษร",
      };
    }

    if (/^[=+@-]/.test(name) || /[<>&"'`\u0000-\u001F\u007F]/.test(name)) {
      return {
        allowed: false,

        valid: false,

        message: "ชื่อเล่นมีอักขระที่ไม่อนุญาต",
      };
    }

    return {
      allowed: true,

      valid: true,

      name: name,

      message: "สามารถใช้รูปแบบชื่อเล่นนี้ได้",
    };
  }

  // ----------------------------------------------------------
  // 24.3 Create or update account
  // ----------------------------------------------------------

  async function claim(value) {
    const validation = validate(value);

    if (!validation.allowed) {
      return validation;
    }

    if (claimInProgress) {
      return {
        allowed: false,

        valid: false,

        message: "กำลังตรวจสอบชื่อเล่น กรุณารอสักครู่",
      };
    }

    claimInProgress = true;

    const generation = accountGeneration;

    try {
      if (typeof window.getCurrentPlayer !== "function") {
        throw new Error("ระบบ Google Authentication ยังไม่พร้อม");
      }

      const player = await window.getCurrentPlayer();

      if (!player?.uid) {
        throw new Error("กรุณาเข้าสู่ระบบด้วย Google");
      }

      const originalUid = player.uid;

      const account = await savePlayerAccount(validation.name);

      const latestPlayer = await window.getCurrentPlayer();

      if (
        latestPlayer?.uid !== originalUid ||
        generation !== accountGeneration
      ) {
        throw new Error("บัญชี Google มีการเปลี่ยนแปลง");
      }

      if (
        !account?.account_id ||
        !account?.player_name ||
        account.firebase_uid !== originalUid
      ) {
        throw new Error("ข้อมูลบัญชีผู้เล่นไม่ตรงกับ Google Account");
      }

      if (typeof window.savePlayerNickname === "function") {
        await window.savePlayerNickname(account.player_name);
      }

      if (generation !== accountGeneration) {
        throw new Error("บัญชีผู้เล่นมีการเปลี่ยนแปลง");
      }

      currentAccount = {
        account_id: account.account_id,

        firebase_uid: originalUid,

        player_name: account.player_name,
      };

      accountOwnerUid = originalUid;

      return {
        allowed: true,

        valid: true,

        message: "บันทึกชื่อเล่นสำเร็จ",

        ...currentAccount,
      };
    } catch (error) {
      return {
        allowed: false,

        valid: false,

        message: error?.message || "ไม่สามารถบันทึกชื่อเล่นได้",
      };
    } finally {
      claimInProgress = false;
    }
  }

  // ----------------------------------------------------------
  // 24.4 Get account information
  // ----------------------------------------------------------

  function getAccount() {
    return currentAccount ? { ...currentAccount } : null;
  }

  function getAccountId() {
    return currentAccount?.account_id || "";
  }

  function getPlayerName() {
    return currentAccount?.player_name || "";
  }

  // ----------------------------------------------------------
  // 24.5 Clear account
  // ----------------------------------------------------------

  function clear() {
    accountGeneration++;

    currentAccount = null;

    accountOwnerUid = "";
  }

  // ----------------------------------------------------------
  // 24.6 Initialize nickname input
  // ----------------------------------------------------------

  function init(
    input = document.getElementById("playerNameInput"),

    feedback = document.getElementById("playerNameStatus") ||
      document.getElementById("nameFeedbackMsg"),
  ) {
    if (typeof input === "string") {
      input = document.getElementById(input);
    }

    if (typeof feedback === "string") {
      feedback = document.getElementById(feedback);
    }

    if (!input || initializedInputs.has(input)) {
      return;
    }

    initializedInputs.add(input);

    input.maxLength = 40;

    input.readOnly = false;

    function refresh() {
      const result = validate(input.value);

      if (feedback) {
        feedback.textContent = input.value.trim() ? result.message : "";
      }

      return result;
    }

    input.addEventListener(
      "input",

      refresh,
    );

    input.addEventListener(
      "blur",

      refresh,
    );

    refresh();
  }

  // ----------------------------------------------------------
  // 24.7 Authentication state changes
  // ----------------------------------------------------------

  window.addEventListener(
    "player-auth-changed",

    (event) => {
      const detail = event.detail || {};

      if (
        !detail.loggedIn ||
        (accountOwnerUid && detail.uid !== accountOwnerUid)
      ) {
        clear();
      }
    },
  );

  // ----------------------------------------------------------
  // 24.8 Public interface
  // ----------------------------------------------------------

  return Object.freeze({
    normalize,

    validate,

    claim,

    init,

    getAccount,

    getAccountId,

    getPlayerName,

    clear,
  });
})();

// ============================================================
// 25. ADMIN API
// ============================================================

const AdminAPI = (() => {
  "use strict";

  let sessionToken = "";

  let adminProfile = null;

  let sessionGeneration = 0;

  let loginPending = false;

  let logoutPending = false;

  const ROLE_LEVELS = Object.freeze({
    STAFF: 1,

    ADMIN: 2,

    SUPER_ADMIN: 3,
  });

  // ----------------------------------------------------------
  // 25.1 Dispatch authentication event
  // ----------------------------------------------------------

  function dispatchAuthChange() {
    window.dispatchEvent(
      new CustomEvent(
        "admin-auth-changed",

        {
          detail: {
            loggedIn: isLoggedIn(),

            admin: getProfile(),
          },
        },
      ),
    );
  }

  // ----------------------------------------------------------
  // 25.2 Clear session
  // ----------------------------------------------------------

  function clearSession() {
    sessionGeneration++;

    sessionToken = "";

    adminProfile = null;

    dispatchAuthChange();
  }

  // ----------------------------------------------------------
  // 25.3 Check login
  // ----------------------------------------------------------

  function isLoggedIn() {
    return Boolean(sessionToken && adminProfile?.admin_id);
  }

  // ----------------------------------------------------------
  // 25.4 Get admin profile
  // ----------------------------------------------------------

  function getProfile() {
    return adminProfile ? { ...adminProfile } : null;
  }

  // ----------------------------------------------------------
  // 25.5 Check role
  // ----------------------------------------------------------

  function hasRole(requiredRole = "ADMIN") {
    if (!isLoggedIn()) {
      return false;
    }

    const current = String(adminProfile.role || "").toUpperCase();

    const required = String(requiredRole || "").toUpperCase();

    if (!ROLE_LEVELS[current] || !ROLE_LEVELS[required]) {
      return false;
    }

    return ROLE_LEVELS[current] >= ROLE_LEVELS[required];
  }

  // ----------------------------------------------------------
  // 25.6 Admin request
  // ----------------------------------------------------------

  async function request(
    action,

    params = {},

    token = "",
  ) {
    const cleanParams = sanitizeAdminParams(params);

    const raw = await fetchWithTimeout(
      API_URL,

      {
        method: "POST",

        headers: {
          "Content-Type": "text/plain;charset=utf-8",
        },

        body: JSON.stringify({
          ...cleanParams,

          action: action,

          token: token,
        }),
      },

      ADMIN_API_TIMEOUT,
    );

    const result = parseAPIResponse(raw);

    return result.data;
  }

  // ----------------------------------------------------------
  // 25.7 Normalize admin profile
  // ----------------------------------------------------------

  function normalizeProfile(profile) {
    if (!profile || typeof profile !== "object" || !profile.admin_id) {
      throw new QuestAPIError(
        "ไม่พบข้อมูล Admin จาก Backend",

        "INVALID_ADMIN_PROFILE",
      );
    }

    const role = String(profile.role || "").toUpperCase();

    if (!ROLE_LEVELS[role]) {
      throw new QuestAPIError(
        "สิทธิ์ Admin ไม่ถูกต้อง",

        "INVALID_ADMIN_ROLE",
      );
    }

    return {
      admin_id: String(profile.admin_id),

      email: String(profile.email || ""),

      display_name: String(
        profile.display_name || profile.email || profile.admin_id,
      ),

      role: role,
    };
  }

  // ----------------------------------------------------------
  // 25.8 Admin login
  // ----------------------------------------------------------

  async function login(email, passcode) {
    if (loginPending || logoutPending) {
      throw new QuestAPIError(
        "กำลังดำเนินการ กรุณารอสักครู่",

        "AUTH_BUSY",
      );
    }

    const cleanEmail = String(email || "")
      .trim()

      .toLowerCase();

    const password = String(passcode || "");

    if (!cleanEmail || !password) {
      throw new QuestAPIError(
        "กรุณากรอกอีเมลและรหัสผ่าน Admin",

        "MISSING_CREDENTIALS",
      );
    }

    if (cleanEmail.length > 254 || password.length > 256) {
      throw new QuestAPIError(
        "ข้อมูลเข้าสู่ระบบยาวเกินกำหนด",

        "INVALID_CREDENTIALS",
      );
    }

    loginPending = true;

    clearSession();

    const generation = sessionGeneration;

    try {
      const response = await request(
        "adminLogin",

        {
          email: cleanEmail,

          passcode: password,
        },
      );

      const data = response?.data ?? response;

      const token =
        data?.token || data?.session_token || data?.sessionToken || "";

      if (typeof token !== "string" || !token) {
        throw new QuestAPIError(
          "Backend ไม่ได้ส่ง Admin Session Token",

          "INVALID_ADMIN_SESSION",
        );
      }

      const profile = normalizeProfile(
        data.admin || data.profile || data.session || data,
      );

      if (generation !== sessionGeneration) {
        // ยกเลิก session ที่ได้รับมา
        // หากหน้าเว็บยกเลิกการเข้าสู่ระบบไปแล้ว

        try {
          await request(
            "adminLogout",

            {},

            token,
          );
        } catch (_) {}

        throw new QuestAPIError(
          "การเข้าสู่ระบบถูกยกเลิก",

          "LOGIN_CANCELLED",
        );
      }

      sessionToken = token;

      adminProfile = profile;

      dispatchAuthChange();

      return getProfile();
    } catch (error) {
      if (generation === sessionGeneration) {
        clearSession();
      }

      throw error;
    } finally {
      loginPending = false;
    }
  }

  // ----------------------------------------------------------
  // 25.9 Validate admin session
  // ----------------------------------------------------------

  async function validateSession() {
    if (!isLoggedIn()) {
      return false;
    }

    const generation = sessionGeneration;

    const token = sessionToken;

    try {
      const response = await request(
        "validateSession",

        {},

        token,
      );

      if (generation !== sessionGeneration) {
        return false;
      }

      const data = response?.data ?? response;

      if (
        !data ||
        data.valid === false ||
        data.success === false ||
        data.active === false
      ) {
        clearSession();

        return false;
      }

      const profile =
        data.admin ||
        data.profile ||
        data.session ||
        (data.admin_id ? data : null);

      if (profile) {
        const normalized = normalizeProfile(profile);

        if (normalized.admin_id !== adminProfile.admin_id) {
          clearSession();

          return false;
        }

        adminProfile = normalized;
      } else if (
        data !== true &&
        data.valid !== true &&
        data.success !== true
      ) {
        clearSession();

        return false;
      }

      return true;
    } catch (error) {
      if (generation === sessionGeneration) {
        clearSession();
      }

      return false;
    }
  }

  // ----------------------------------------------------------
  // 25.10 Admin logout
  // ----------------------------------------------------------

  async function logout() {
    if (logoutPending) {
      return false;
    }

    logoutPending = true;

    const token = sessionToken;

    clearSession();

    try {
      if (token) {
        await request(
          "adminLogout",

          {},

          token,
        );
      }

      return true;
    } finally {
      logoutPending = false;
    }
  }

  // ----------------------------------------------------------
  // 25.11 Protected admin action
  // ----------------------------------------------------------

  async function call(
    action,

    params = {},
  ) {
    action = String(action || "").trim();

    if (!ADMIN_API_ACTIONS.has(action)) {
      throw new QuestAPIError(
        "ไม่อนุญาตให้เรียก Admin API: " + action,

        "ACTION_NOT_ALLOWED",
      );
    }

    if (!isLoggedIn()) {
      throw new QuestAPIError(
        "กรุณาเข้าสู่ระบบ Admin",

        "ADMIN_AUTH_REQUIRED",
      );
    }

    if (!hasRole("ADMIN")) {
      throw new QuestAPIError(
        "บัญชีนี้ไม่มีสิทธิ์จัดการระบบ",

        "ADMIN_PERMISSION_DENIED",
      );
    }

    if (SUPER_ADMIN_API_ACTIONS.has(action) && !hasRole("SUPER_ADMIN")) {
      throw new QuestAPIError(
        "คำสั่งนี้ต้องใช้สิทธิ์ SUPER_ADMIN",

        "SUPER_ADMIN_REQUIRED",
      );
    }

    const generation = sessionGeneration;

    const token = sessionToken;

    try {
      const data = await request(
        action,

        params,

        token,
      );

      if (generation !== sessionGeneration || !isLoggedIn()) {
        throw new QuestAPIError(
          "Admin Session มีการเปลี่ยนแปลง กรุณาตรวจสอบข้อมูลก่อนส่งคำสั่งซ้ำ",

          "ADMIN_SESSION_CHANGED",
        );
      }

      return data;
    } catch (error) {
      const sessionErrors = new Set([
        "INVALID_SESSION",

        "SESSION_EXPIRED",

        "ADMIN_AUTH_REQUIRED",

        "UNAUTHORIZED",
      ]);

      if (generation === sessionGeneration && sessionErrors.has(error.code)) {
        clearSession();
      }

      throw error;
    }
  }

  // ----------------------------------------------------------
  // 25.12 Create action wrapper
  // ----------------------------------------------------------

  function actionWrapper(action) {
    return function (params = {}) {
      return call(action, params);
    };
  }

  // ----------------------------------------------------------
  // 25.13 Public admin interface
  // ----------------------------------------------------------

  return Object.freeze({
    version: "2.2.0",

    login,

    logout,

    validateSession,

    clearSession,

    isLoggedIn,

    getProfile,

    getAdmin: getProfile,

    hasRole,

    call,

    // SYSTEM

    initializeDatabase: actionWrapper("initializeDatabase"),

    getDashboardOverview: actionWrapper("getDashboardOverview"),

    getSystemSettings: actionWrapper("getSystemSettings"),

    updateSystemSettings: actionWrapper("updateSystemSettings"),

    // ROOM MANAGEMENT

    createRoom: actionWrapper("createRoom"),

    getRooms: actionWrapper("getRooms"),

    getRoomDetails: actionWrapper("getRoomDetails"),

    updateRoom: actionWrapper("updateRoom"),

    closeRoom: actionWrapper("closeRoom"),

    deleteRoom: actionWrapper("deleteRoom"),

    getRoomParticipants: actionWrapper("getRoomParticipants"),

    disqualifyParticipant: actionWrapper("disqualifyParticipant"),

    // ACTIVITY CONTROL

    createSession: actionWrapper("createSession"),

    startActivity: actionWrapper("startActivity"),

    pauseActivity: actionWrapper("pauseActivity"),

    resumeActivity: actionWrapper("resumeActivity"),

    cancelActivity: actionWrapper("cancelActivity"),

    // STAGE MANAGEMENT

    getAdminStages: actionWrapper("getAdminStages"),

    createStage: actionWrapper("createStage"),

    updateStage: actionWrapper("updateStage"),

    deleteStage: actionWrapper("deleteStage"),

    // QUESTION BANK

    getAdminQuestions: actionWrapper("getAdminQuestions"),

    addQuestion: actionWrapper("addQuestion"),

    updateQuestion: actionWrapper("updateQuestion"),

    deleteQuestion: actionWrapper("deleteQuestion"),

    toggleQuestion: actionWrapper("toggleQuestion"),

    reorderQuestions: actionWrapper("reorderQuestions"),

    resetDefaultQuestions: actionWrapper("resetDefaultQuestions"),

    // REPORTS

    getPrePostReport: actionWrapper("getPrePostReport"),

    getAdminLeaderboard: actionWrapper("getAdminLeaderboard"),

    getAdminPlayerHistory: actionWrapper("getAdminPlayerHistory"),

    resetLeaderboard: actionWrapper("resetLeaderboard"),

    toggleLeaderboardVisibility: actionWrapper("toggleLeaderboardVisibility"),

    exportReportCSV: actionWrapper("exportReportCSV"),

    exportPlayerCSV: actionWrapper("exportPlayerCSV"),

    getReviews: actionWrapper("getReviews"),

    // GOOGLE DRIVE

    uploadAsset: actionWrapper("uploadAsset"),

    // BACKUP & RESTORE

    exportQuestionsJSON: actionWrapper("exportQuestionsJSON"),

    previewQuestionsImport: actionWrapper("previewQuestionsImport"),
    importQuestionsJSON: actionWrapper("importQuestionsJSON"),

    exportBackupJSON: actionWrapper("exportBackupJSON"),

    validateBackupJSON: actionWrapper("validateBackupJSON"),

    restoreBackupJSON: actionWrapper("restoreBackupJSON"),
  });
})();

// ============================================================
// 26. API DIAGNOSTIC
// Local checks only
// ============================================================

function testFrontendAPI() {
  const checks = {
    publicHealth: PUBLIC_API_ACTIONS.has("health"),

    publicStages: PUBLIC_API_ACTIONS.has("getStages"),

    publicQuestions: PUBLIC_API_ACTIONS.has("getQuestions"),

    publicLeaderboard: PUBLIC_API_ACTIONS.has("getLeaderboard"),

    publicCannotReadAdminStages: !PUBLIC_API_ACTIONS.has("getAdminStages"),

    publicCannotReadAdminQuestions:
      !PUBLIC_API_ACTIONS.has("getAdminQuestions"),

    playerAccount: PLAYER_API_ACTIONS.has("playerAccount"),

    freePlay: PLAYER_API_ACTIONS.has("startFreeGame"),

    roomCode: PLAYER_API_ACTIONS.has("joinRoom"),

    playerHistory: PLAYER_API_ACTIONS.has("getPlayerHistory"),

    playerReview: PLAYER_API_ACTIONS.has("submitReview"),

    playerCannotRestoreBackup: !PLAYER_API_ACTIONS.has("restoreBackupJSON"),

    adminStages: ADMIN_API_ACTIONS.has("getAdminStages"),

    adminLeaderboard: ADMIN_API_ACTIONS.has("getAdminLeaderboard"),

    adminPlayerHistory: ADMIN_API_ACTIONS.has("getAdminPlayerHistory"),

    backupValidation: ADMIN_API_ACTIONS.has("validateBackupJSON"),

    superAdminRestore: SUPER_ADMIN_API_ACTIONS.has("restoreBackupJSON"),

    superAdminSettings: SUPER_ADMIN_API_ACTIONS.has("updateSystemSettings"),

    playerGuardReady: typeof PlayerGuard.claim === "function",

    adminAPIReady: typeof AdminAPI.call === "function",

    nicknameValidation: PlayerGuard.validate("Library01").allowed === true,

    invalidNicknameBlocked: PlayerGuard.validate("=SUM(A1)").allowed === false,

    shortNicknameBlocked: PlayerGuard.validate("A").allowed === false,

    roomPinPreserved: normalizeRoomPin("0123") === "0123",

    playerIdentityProtected: !Object.prototype.hasOwnProperty.call(
      sanitizePlayerParams({
        account_id: "TEST_ACCOUNT",

        firebase_uid: "TEST_UID",
      }),

      "account_id",
    ),

    adminTokenProtected: !Object.prototype.hasOwnProperty.call(
      sanitizeAdminParams({
        token: "TEST_TOKEN",
      }),

      "token",
    ),
  };

  const names = Object.keys(checks);

  const failed = names.filter((name) => !checks[name]);

  console.table(
    names.map((name) => ({
      test: name,

      result: checks[name] ? "PASS" : "FAIL",
    })),
  );

  const result = {
    success: failed.length === 0,

    passed: names.length - failed.length,

    failed: failed.length,

    total: names.length,

    failed_checks: failed,
  };

  console.log(
    "[BUU Library Quest] API Test",

    result,
  );

  return result;
}

// ============================================================
// 27. EXPORT GLOBAL API
// ============================================================

Object.assign(window, {
  QuestAPIError,

  callAPI,

  checkBackend,

  fetchStages,

  fetchQuestions,

  requirePlayerToken,

  postGameAPI,

  savePlayerAccount,

  startFreePlay,

  submitFreePlayAnswer,

  finishFreePlay,

  normalizeRoomPin,

  checkRoomCode,

  joinGameRoom,

  fetchPlayerStatus,

  sendPlayerHeartbeat,

  reconnectGamePlayer,

  fetchPlayerProgress,

  fetchRoomSessionStatus,

  fetchActiveRoomSession,

  fetchGameStageData,

  fetchGameQuestions,

  submitGameAnswer,

  saveGameCheckpoint,

  finishGameSession,

  fetchLeaderboard,

  fetchPlayerHistory,

  submitPlayerReview,

  PlayerGuard,

  AdminAPI,

  testFrontendAPI,
});

// ============================================================
// 28. API READY STATUS
// ============================================================

window.questAPIReady = true;

window.questAdminAPIReady = true;

window.questAPIVersion = "2.2.0";

window.dispatchEvent(
  new CustomEvent(
    "quest-api-ready",

    {
      detail: {
        version: "2.2.0",

        playerAPI: true,

        adminAPI: true,
      },
    },
  ),
);

console.info("[BUU Library Quest] API v2.2.0 Ready");

// ============================================================
// END OF js/api.js
// VERSION 2.2.0
// ============================================================
