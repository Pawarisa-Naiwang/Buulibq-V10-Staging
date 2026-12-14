
;

// ============================================================
// BUU LIBRARY QUEST — BACKEND STORE
// Version 2.0.0
// Google Account / Apps Script Integration
// ============================================================

const BackendStore = (() => {

  "use strict";

  // ==========================================================
  // 1. LOCAL PREFERENCES
  // ==========================================================

  const PREFERENCE_KEY =
    "buu_lq_v3_preferences";

  const DEFAULT_PREFERENCES =
    Object.freeze({

      soundEnabled: true,

      musicEnabled: true,

      soundVolume: 0.8,

      musicVolume: 0.5,

      touchMode: "auto"
    });

  // ==========================================================
  // 2. MEMORY CACHE
  // ==========================================================

  const cache = new Map();

  const pendingRequests = new Map();

  const CACHE_TTL = 30000;

  let cacheGeneration = 0;

  function clone(value) {

    if (value === undefined) {

      return undefined;
    }

    return JSON.parse(
      JSON.stringify(value)
    );
  }

  // ==========================================================
  // 3. NORMALIZE PREFERENCES
  // ==========================================================

  function normalizeVolume(
    value,
    fallback
  ) {

    const number = Number(value);

    if (!Number.isFinite(number)) {

      return fallback;
    }

    return Math.max(
      0,
      Math.min(1, number)
    );
  }

  function normalizePreferences(raw = {}) {

    return {

      soundEnabled:

        typeof raw.soundEnabled === "boolean"

          ? raw.soundEnabled

          : DEFAULT_PREFERENCES.soundEnabled,

      musicEnabled:

        typeof raw.musicEnabled === "boolean"

          ? raw.musicEnabled

          : DEFAULT_PREFERENCES.musicEnabled,

      soundVolume:

        normalizeVolume(

          raw.soundVolume,

          DEFAULT_PREFERENCES.soundVolume
        ),

      musicVolume:

        normalizeVolume(

          raw.musicVolume,

          DEFAULT_PREFERENCES.musicVolume
        ),

      touchMode:

        ["auto", "on", "off"]
          .includes(raw.touchMode)

          ? raw.touchMode

          : DEFAULT_PREFERENCES.touchMode
    };
  }

  // ==========================================================
  // 4. READ LOCAL PREFERENCES
  // ==========================================================

  function getPreferences() {

    try {

      const raw =
        localStorage.getItem(
          PREFERENCE_KEY
        );

      if (!raw) {

        return {
          ...DEFAULT_PREFERENCES
        };
      }

      return normalizePreferences(

        JSON.parse(raw)
      );

    } catch (error) {

      console.warn(

        "[STORE] Cannot read preferences:",

        error.message
      );

      return {
        ...DEFAULT_PREFERENCES
      };
    }
  }

  // ==========================================================
  // 5. SAVE LOCAL PREFERENCES
  // ==========================================================

  function savePreferences(updates = {}) {

    const preferences =
      normalizePreferences({

        ...getPreferences(),

        ...updates
      });

    try {

      localStorage.setItem(

        PREFERENCE_KEY,

        JSON.stringify(preferences)
      );

    } catch (error) {

      console.warn(

        "[STORE] Cannot save preferences:",

        error.message
      );
    }

    return preferences;
  }

  function resetPreferences() {

    try {

      localStorage.removeItem(
        PREFERENCE_KEY
      );

    } catch (error) {

      console.warn(error.message);
    }

    return {
      ...DEFAULT_PREFERENCES
    };
  }

  // ==========================================================
  // 6. CACHE MANAGEMENT
  // ==========================================================

  function clearCache() {

    cacheGeneration++;

    cache.clear();

    pendingRequests.clear();
  }

  async function cachedRequest(
    key,
    loader,
    forceRefresh = false
  ) {

    const existing =
      cache.get(key);

    if (

      !forceRefresh &&

      existing &&

      Date.now() < existing.expiresAt

    ) {

      return clone(existing.data);
    }

    if (pendingRequests.has(key)) {

      return clone(

        await pendingRequests.get(key)
      );
    }

    const generation =
      cacheGeneration;

    const request =
      Promise.resolve()

        .then(loader)

        .then(data => {

          if (
            generation === cacheGeneration
          ) {

            cache.set(key, {

              data: clone(data),

              expiresAt:
                Date.now() + CACHE_TTL
            });
          }

          return data;
        });

    pendingRequests.set(
      key,
      request
    );

    try {

      return clone(await request);

    } finally {

      if (
        pendingRequests.get(key) === request
      ) {

        pendingRequests.delete(key);
      }
    }
  }

  // ==========================================================
  // 7. API VALIDATION
  // ==========================================================

  function requireAPI() {

    if (

      typeof window.callAPI !== "function" ||

      typeof window.postGameAPI !== "function"

    ) {

      throw new Error(

        "ระบบ Apps Script API ยังไม่พร้อม"
      );
    }
  }

  async function requireGoogleAccount() {

    if (

      typeof window.getCurrentPlayer
        !== "function"

    ) {

      throw new Error(

        "ระบบ Google Authentication ยังไม่พร้อม"
      );
    }

    const user =
      await window.getCurrentPlayer();

    if (!user?.uid) {

      throw new Error(

        "กรุณาเข้าสู่ระบบด้วย Google"
      );
    }

    return user;
  }

  // ==========================================================
  // 8. PUBLIC API
  // ==========================================================

  async function publicRequest(
    action,
    params = {}
  ) {

    requireAPI();

    const response =
      await window.callAPI(
        action,
        params
      );

    if (

      !response ||

      response.success !== true

    ) {

      throw new Error(

        response?.message ||

        "ไม่สามารถอ่านข้อมูลจาก Backend"
      );
    }

    return response.data;
  }

  // ==========================================================
  // 9. AUTHENTICATED PLAYER API
  // ==========================================================

  async function playerRequest(
    action,
    params = {}
  ) {

    requireAPI();

    const user =
      await requireGoogleAccount();

    const result =
      await window.postGameAPI(

        action,

        params
      );

    const latestUser =
      await requireGoogleAccount();

    if (
      latestUser.uid !== user.uid
    ) {

      throw new Error(

        "บัญชี Google เปลี่ยนแปลงระหว่างทำรายการ"
      );
    }

    return result;
  }

  // ==========================================================
  // 10. NORMALIZE STAGE
  // ==========================================================

  function normalizeStage(raw) {

    if (!raw?.stage_id) {

      throw new Error(

        "ไม่พบ Stage ID จาก Backend"
      );
    }

    return {

      ...raw,

      id: String(raw.stage_id),

      name: String(

        raw.stage_name ||

        raw.stage_id
      ),

      description: String(

        raw.description || ""
      ),

      theme: String(

        raw.theme || "opac"
      ),

      background: String(

        raw.background || ""
      ),

      characterImage: String(

        raw.character_image || ""
      ),

      status: String(

        raw.status || ""
      ).toUpperCase(),

      questionLimit:

        Number(raw.question_limit) || 0,

      randomize: false
    };
  }

  // ==========================================================
  // 11. GET STAGES
  // ==========================================================

  async function getStages(
    forceRefresh = false
  ) {

    return cachedRequest(

      "public:stages",

      async () => {

        const data =
          await publicRequest(
            "getStages"
          );

        const stages =
          Array.isArray(data)

            ? data

            : data?.stages;

        if (!Array.isArray(stages)) {

          throw new Error(

            "ข้อมูลด่านจาก Backend ไม่ถูกต้อง"
          );
        }

        return stages

          .filter(stage =>

            stage?.stage_id &&

            String(stage.status)
              .toUpperCase() === "ACTIVE"
          )

          .map(normalizeStage);
      },

      forceRefresh
    );
  }

  // ==========================================================
  // 12. GET STAGE DATA
  // ==========================================================

  async function getStageData(stageId) {

    if (!stageId) {

      throw new Error(
        "กรุณาระบุ Stage ID"
      );
    }

    const data =
      await playerRequest(

        "getStageData",

        {

          stage_id: String(stageId)
        }
      );

    return normalizeStage(

      data?.stage || data
    );
  }

  // ==========================================================
  // 13. NORMALIZE PUBLIC QUESTION
  // ==========================================================

  function normalizeQuestion(raw) {

    if (!raw?.question_id) {

      throw new Error(

        "ไม่พบ Question ID"
      );
    }

    const score =
      Number(raw.score);

    // ไม่คัดลอก correct_answer
    // ไม่คัดลอก explanation
    // ไม่เก็บเฉลยไว้ใน Player Store

    return {

      id: String(raw.question_id),

      stageId: String(

        raw.stage_id || ""
      ),

      question: String(

        raw.question_text || ""
      ),

      options: [

        String(raw.option_a ?? ""),

        String(raw.option_b ?? ""),

        String(raw.option_c ?? ""),

        String(raw.option_d ?? "")
      ],

      image: String(

        raw.image_url || ""
      ),

      stars:

        Number.isFinite(score) &&
        score >= 0

          ? score

          : 0,

      active: true
    };
  }

  // ==========================================================
  // 14. PUBLIC QUESTIONS
  // ==========================================================

  async function getStageQuestions(stageId) {

    if (!stageId) {

      throw new Error(
        "กรุณาระบุ Stage ID"
      );
    }

    const data =
      await publicRequest(

        "getQuestions",

        {

          stage_id: String(stageId)
        }
      );

    const questions =
      Array.isArray(data)

        ? data

        : data?.questions;

    if (!Array.isArray(questions)) {

      throw new Error(

        "ข้อมูลคำถามจาก Backend ไม่ถูกต้อง"
      );
    }

    return questions.map(
      normalizeQuestion
    );
  }

  // ==========================================================
  // 15. PLAYER ACCOUNT
  // ==========================================================

  async function savePlayerAccount(name) {

    if (!window.PlayerGuard) {

      throw new Error(

        "ระบบตรวจสอบชื่อเล่นยังไม่พร้อม"
      );
    }

    const result =
      await window.PlayerGuard.claim(
        name
      );

    if (!result?.allowed) {

      throw new Error(

        result?.message ||

        "ไม่สามารถใช้ชื่อเล่นนี้ได้"
      );
    }

    return result;
  }

  function getPlayerAccount() {

    const account =
      window.PlayerGuard?.getAccount();

    return account

      ? clone(account)

      : null;
  }

  // ==========================================================
  // 16. ROOM CODE
  // ==========================================================

  async function findRoomByPin(pin) {

    const roomPin =
      String(pin || "")
        .normalize("NFKC")
        .trim();

    if (!/^\d{4,6}$/.test(roomPin)) {

      throw new Error(

        "กรุณากรอกรหัสห้อง 4–6 หลัก"
      );
    }

    return playerRequest(

      "checkRoomPin",

      {

        room_pin: roomPin
      }
    );
  }

  async function joinRoom(pin) {

    const roomPin =
      String(pin || "")
        .normalize("NFKC")
        .trim();

    if (!/^\d{4,6}$/.test(roomPin)) {

      throw new Error(

        "รหัสห้องไม่ถูกต้อง"
      );
    }

    return playerRequest(

      "joinRoom",

      {

        room_pin: roomPin
      }
    );
  }

  // ==========================================================
  // 17. ROOM CONTEXT
  // ==========================================================

  function createRoomPayload(
    roomId,
    participantId
  ) {

    if (!roomId || !participantId) {

      throw new Error(

        "ข้อมูลห้องหรือ Participant ไม่ครบ"
      );
    }

    return {

      room_id: String(roomId),

      participant_id:
        String(participantId)
    };
  }

  async function getPlayerStatus(
    roomId,
    participantId
  ) {

    return playerRequest(

      "getPlayerStatus",

      createRoomPayload(

        roomId,

        participantId
      )
    );
  }

  async function getPlayerProgress(
    roomId,
    participantId
  ) {

    return playerRequest(

      "getPlayerProgress",

      createRoomPayload(

        roomId,

        participantId
      )
    );
  }

  async function getActiveSession(
    roomId,
    participantId
  ) {

    return playerRequest(

      "getActiveSession",

      createRoomPayload(

        roomId,

        participantId
      )
    );
  }

  // ==========================================================
  // 18. HEARTBEAT AND RECONNECT
  // ==========================================================

  async function updateHeartbeat(
    roomId,
    participantId
  ) {

    return playerRequest(

      "updateHeartbeat",

      createRoomPayload(

        roomId,

        participantId
      )
    );
  }

  async function reconnectPlayer(
    roomId,
    participantId
  ) {

    return playerRequest(

      "reconnectPlayer",

      createRoomPayload(

        roomId,

        participantId
      )
    );
  }

  // ==========================================================
  // 19. START FREE PLAY
  // ==========================================================

  async function startFreeGame(stageId) {

    if (!stageId) {

      throw new Error(

        "กรุณาเลือกด่าน"
      );
    }

    return playerRequest(

      "startFreeGame",

      {

        stage_id: String(stageId)
      }
    );
  }

  // ==========================================================
  // 20. LOAD ROOM QUESTIONS
  // ==========================================================

  async function getRoomQuestions(params) {

    return playerRequest(

      "getQuestions",

      params
    );
  }

  // ==========================================================
  // 21. SUBMIT ANSWER
  // ==========================================================

  async function submitAnswer(
    params,
    mode = "FREE"
  ) {

    if (

      !params?.attempt_id ||

      !params?.question_id ||

      !["A", "B", "C", "D"].includes(

        params.selected_answer
      )

    ) {

      throw new Error(

        "ข้อมูลคำตอบไม่ครบถ้วน"
      );
    }

    if (!["FREE", "ROOM"].includes(mode)) {

      throw new Error(

        "โหมดการเล่นไม่ถูกต้อง"
      );
    }

    return playerRequest(

      mode === "ROOM"

        ? "submitAnswer"

        : "submitFreeAnswer",

      params
    );
  }

  // ==========================================================
  // 22. SAVE CHECKPOINT
  // ==========================================================

  async function saveCheckpoint(params) {

    if (!params?.attempt_id) {

      throw new Error(

        "ไม่พบ Attempt ID"
      );
    }

    return playerRequest(

      "saveCheckpoint",

      params
    );
  }

  // ==========================================================
  // 23. COMPLETE GAME
  // ==========================================================

  async function completeGame(
    params,
    mode = "FREE"
  ) {

    if (!params?.attempt_id) {

      throw new Error(

        "ไม่พบ Attempt ID"
      );
    }

    if (!["FREE", "ROOM"].includes(mode)) {

      throw new Error(

        "โหมดการเล่นไม่ถูกต้อง"
      );
    }

    const result =
      await playerRequest(

        mode === "ROOM"

          ? "completeGame"

          : "finishFreeGame",

        params
      );

    clearCache();

    return result;
  }

  // ==========================================================
  // 24. LEADERBOARD
  // ==========================================================

  async function getLeaderboard(
    filters = {}
  ) {

    const params = {};

    if (filters.stage_id) {

      params.stage_id =
        String(filters.stage_id);
    }

    if (filters.room_id) {

      params.room_id =
        String(filters.room_id);
    }

    if (

      ["FREE", "PRE", "POST"].includes(

        filters.activity_type
      )

    ) {

      params.activity_type =
        filters.activity_type;
    }

    const limit =
      Number(filters.limit);

    params.limit =

      Number.isFinite(limit)

        ? Math.max(

            1,

            Math.min(
              100,
              Math.floor(limit)
            )
          )

        : 10;

    // ไม่ Cache Leaderboard
    // เพื่อให้คะแนนล่าสุดแสดงได้ทันที

    return publicRequest(

      "getLeaderboard",

      params
    );
  }

  // ==========================================================
  // 25. PLAYER HISTORY
  // ==========================================================

  async function getPlayerHistory(
    filters = {}
  ) {

    const params = {};

    if (filters.stage_id) {

      params.stage_id =
        String(filters.stage_id);
    }

    if (filters.room_id) {

      params.room_id =
        String(filters.room_id);
    }

    if (

      ["FREE", "PRE", "POST"].includes(

        filters.activity_type
      )

    ) {

      params.activity_type =
        filters.activity_type;
    }

    return playerRequest(

      "getPlayerHistory",

      params
    );
  }

  // ==========================================================
  // 26. SUBMIT REVIEW
  // ==========================================================

  async function submitReview(params) {

    const rating =
      Number(params?.rating);

    if (

      !Number.isInteger(rating) ||

      rating < 1 ||

      rating > 5

    ) {

      throw new Error(

        "คะแนนประเมินต้องอยู่ระหว่าง 1–5"
      );
    }

    const comment =
      String(params?.comment || "")
        .trim();

    if (comment.length > 1000) {

      throw new Error(

        "ความคิดเห็นต้องไม่เกิน 1,000 ตัวอักษร"
      );
    }

    if (!params?.participant_id) {

      throw new Error(

        "ไม่พบ Participant ID"
      );
    }

    return playerRequest(

      "submitReview",

      {

        participant_id:
          params.participant_id,

        room_id:
          params.room_id || "FREE_PLAY",

        session_id:
          params.session_id || "",

        attempt_id:
          params.attempt_id || "",

        rating,

        comment
      }
    );
  }

  // ==========================================================
  // 27. AUTHENTICATION CHANGED
  // ==========================================================

  window.addEventListener(

    "player-auth-changed",

    () => {

      clearCache();
    }
  );

  // ==========================================================
  // 28. PUBLIC INTERFACE
  // ==========================================================

  return Object.freeze({

    version: "2.0.0",

    storageMode: "BACKEND",

    getPreferences,

    savePreferences,

    resetPreferences,

    clearCache,

    getStages,

    getStageData,

    getStageQuestions,

    savePlayerAccount,

    getPlayerAccount,

    findRoomByPin,

    joinRoom,

    getPlayerStatus,

    getPlayerProgress,

    getActiveSession,

    updateHeartbeat,

    reconnectPlayer,

    startFreeGame,

    getRoomQuestions,

    submitAnswer,

    saveCheckpoint,

    completeGame,

    getLeaderboard,

    getPlayerHistory,

    submitReview
  });

})();

// ============================================================
// 29. EXPORT BACKEND STORE
// ============================================================

window.BackendStore = BackendStore;

window.questBackendStoreReady = true;

console.info(

  "[BUU Library Quest] Backend Store v2.0.0 Ready"
);

// ============================================================
// END OF BACKEND STORE
// ============================================================
