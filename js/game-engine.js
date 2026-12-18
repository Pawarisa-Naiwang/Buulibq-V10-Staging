"use strict";

// BUU Library Quest — game-engine

const PHYSICS = {
  GRAVITY: 1580,
  MOVE_SPEED: 315,
  ACCEL: 2250,
  FRICTION: 2050,
  JUMP_VELOCITY: -630,
  MAX_FALL_SPEED: 880
};

// ============================================================
// 1. LEVEL BUILDER
// ============================================================

function computeJumpCapabilities() {

  const maxJumpHeight =
    (PHYSICS.JUMP_VELOCITY *
      PHYSICS.JUMP_VELOCITY) /
    (2 * PHYSICS.GRAVITY);

  const airTime =
    (2 * Math.abs(PHYSICS.JUMP_VELOCITY)) /
    PHYSICS.GRAVITY;

  const maxHorizontalJump =
    PHYSICS.MOVE_SPEED * airTime;

  return {
    safeMaxHeight:
      Math.floor(maxJumpHeight * 0.85),

    safeMaxGap:
      Math.floor(maxHorizontalJump * 0.65)
  };
}

function buildStageLevel(stage, questionsList) {

  const caps = computeJumpCapabilities();

  const activeQuestions =
    questionsList.filter(q => q.active !== false);

  let orderedQuestions = [...activeQuestions];

  if (stage.randomize) {

    for (let i = orderedQuestions.length - 1; i > 0; i--) {

      const j =
        Math.floor(Math.random() * (i + 1));

      [orderedQuestions[i], orderedQuestions[j]] =
        [orderedQuestions[j], orderedQuestions[i]];
    }
  }

  const groundY = 500;

  const platforms = [];
  const worms = [];
  const checkpoints = [];
  const questionBooks = [];

  let cursorX = 0;

  const startPlatW = 450;

  platforms.push({
    x: cursorX,
    y: groundY,
    w: startPlatW,
    h: 180,
    type: "ground",
    vx: 0
  });

  cursorX += startPlatW;

  for (let i = 0; i < orderedQuestions.length; i++) {

    const q = orderedQuestions[i];

    const pitWidth =
      Math.min(
        caps.safeMaxGap,
        112 + (i % 3) * 12
      );

    cursorX += pitWidth;

    const segW = 450 + (i % 2) * 70;

    platforms.push({
      x: cursorX,
      y: groundY,
      w: segW,
      h: 180,
      type: "ground",
      vx: 0
    });

    const elevW = 160;
    const elevX = cursorX + 95;

    const elevY =
      groundY -
      Math.min(
        caps.safeMaxHeight,
        88 + (i % 2) * 15
      );

    platforms.push({
      x: elevX,
      y: elevY,
      w: elevW,
      h: 24,
      type: "floating",
      vx: 0
    });

    let hasMovingPlat = false;
    let movPlat = null;

    if (i % 3 === 1) {

      hasMovingPlat = true;

      const movW = 135;
      const movStartX = elevX + elevW + 45;

      const movY =
        elevY -
        Math.min(82, caps.safeMaxHeight - 15);

      movPlat = {
        x: movStartX,
        y: movY,
        w: movW,
        h: 22,
        type: "moving",
        minX: movStartX - 25,
        maxX: movStartX + 65,
        vx: 48
      };

      platforms.push(movPlat);
    }

    if (hasMovingPlat && movPlat) {

      questionBooks.push({
        id: q.id,
        index: i,
        questionData: q,
        attachedPlatform: movPlat,
        offsetX: movPlat.w / 2 - 20,
        x: movPlat.x + movPlat.w / 2 - 20,
        y: movPlat.y - 50,
        w: 40,
        h: 40,
        collected: false,
        answeredCorrectly: null,
        bobPhase: i * 0.9
      });

    } else {

      const onElevated = i % 2 === 0;

      questionBooks.push({
        id: q.id,
        index: i,
        questionData: q,
        attachedPlatform: null,

        x: onElevated
          ? elevX + elevW / 2 - 20
          : cursorX + segW - 115,

        y: onElevated
          ? elevY - 50
          : groundY - 50,

        w: 40,
        h: 40,
        collected: false,
        answeredCorrectly: null,
        bobPhase: i * 0.9
      });
    }

    if (i % 2 === 1 && Math.random() < 0.7) {

      const patrolMin = cursorX + 50;
      const patrolMax = cursorX + segW - 90;

      if (patrolMax > patrolMin + 65) {

        worms.push({

          x: patrolMin +
            Math.random() *
            (patrolMax - patrolMin),

          y: groundY - 22,

          w: 38,
          h: 22,

          minX: patrolMin,
          maxX: patrolMax,

          vx:
            (Math.random() < 0.5 ? 1 : -1) *
            (50 + Math.random() * 24),

          phase: Math.random() * Math.PI * 2
        });
      }
    }

    if (
      (i + 1) % 3 === 0 &&
      i < orderedQuestions.length - 1
    ) {

      checkpoints.push({
        x: cursorX + segW - 48,
        y: groundY - 76,
        w: 36,
        h: 76,
        activated: false,
        spawnX: cursorX + segW - 72,
        spawnY: groundY - 78
      });
    }

    cursorX += segW;
  }

  cursorX += Math.min(caps.safeMaxGap, 120);

  const goalPlatW = 540;

  platforms.push({
    x: cursorX,
    y: groundY,
    w: goalPlatW,
    h: 180,
    type: "goal",
    vx: 0
  });

  const goalDesk = {
    x: cursorX + 240,
    y: groundY - 115,
    w: 210,
    h: 115,
    owlAngryTimer: 0,
    owlHappy: false
  };

  return {
    worldWidth: cursorX + goalPlatW,
    groundY,
    platforms,
    worms,
    checkpoints,
    questionBooks,
    goalDesk,
    totalQuestions: orderedQuestions.length
  };
}

// ============================================================
// 2. GAME STATE
// ============================================================

const canvas =
  document.getElementById("gameCanvas");

const ctx =
  canvas.getContext("2d");

const Game = {

  state: "MENU",

  playMode: "FREE",
  activityType: "FREE",

  roomId: null,
  sessionId: null,
  participantId: null,

  playerName: "",

  remoteAttemptId: null,
  remoteFinishPending: false,
  remoteFinalized: false,
  remoteResult: null,
  remoteFinishStatus: null,
  remoteOwnerUid: null,

  stage: null,
  level: null,

  elapsedTime: 0,
  playClockStart: 0,
  playClockOffset: 0,
  stars: 0,
  hearts: 5,
  maxHearts: 5,

  screenShake: 0,
  particles: [],
  toastTimer: null,

  touchMode: "auto",
  showMissingBookArrow: false,

  player: {

    x: 90,
    y: 420,

    w: 48,
    h: 66,

    vx: 0,
    vy: 0,

    facing: 1,

    onGround: false,
    standingPlatform: null,

    coyoteTimer: 0,
    jumpBufferTimer: 0,

    anim: "idle",

    emotion: "normal",
    emotionTimer: 0,

    invulnTimer: 0,

    spawnX: 90,
    spawnY: 420
  },

  camera: {
    x: 0,
    y: 0
  },

  keys: {
    left: false,
    right: false,
    jumpHeld: false
  },

  activeQuizBook: null,
  isPreviewQuiz: false
};

// ============================================================
// 3. CANVAS
// ============================================================

function resizeCanvas() {

  const dpr =
    Math.min(window.devicePixelRatio || 1, 2);

  canvas.width =
    window.innerWidth * dpr;

  canvas.height =
    window.innerHeight * dpr;

  ctx.setTransform(
    dpr, 0, 0, dpr, 0, 0
  );
}

window.addEventListener(
  "resize",
  resizeCanvas
);

resizeCanvas();

// ============================================================
// 4. TOUCH CONTROLS
// ============================================================

function updateTouchControlsVisibility() {

  const el =
    document.getElementById("touchControls");

  const isPlayingScreen = [

    "PLAYING",
    "PAUSED",
    "QUIZ",
    "DIALOG"

  ].includes(Game.state);

  if (!isPlayingScreen) {

    el.classList.add("hidden");

    return;
  }

  const isTouchDevice =

    "ontouchstart" in window ||

    navigator.maxTouchPoints > 0 ||

    window.innerWidth < 900;

  if (

    Game.touchMode === "on" ||

    (
      Game.touchMode === "auto" &&
      isTouchDevice
    )

  ) {

    el.classList.remove("hidden");

  } else {

    el.classList.add("hidden");
  }
}

// ============================================================
// 5. GAME TOAST
// ============================================================

function placeGameToast(toast) {

  const bar = document.querySelector(
    "#hudOverlay .hud-progress-card"
  );

  const below = bar
    ? bar.getBoundingClientRect().bottom + 6
    : 72;

  toast.style.left = "50%";
  toast.style.transform = "translateX(-50%)";
  toast.style.top = Math.max(8, Math.round(below)) + "px";
}

const CHECKPOINT_STORAGE_KEY = "buu-checkpoint";

function clearPlayCheckpoint() {
  try {
    sessionStorage.removeItem(CHECKPOINT_STORAGE_KEY);
  } catch (_) {}
}

function readPlayCheckpoint() {
  try {
    const record = JSON.parse(
      sessionStorage.getItem(CHECKPOINT_STORAGE_KEY) || "null"
    );
    return record && typeof record === "object" ? record : null;
  } catch (_) {
    return null;
  }
}

function checkpointPlayScope(attempt) {
  return {
    uid: String(Game.remoteOwnerUid || ""),
    room_id: Game.playMode === "ROOM"
      ? String(Game.roomId || "")
      : "FREE_PLAY",
    session_id: String(Game.sessionId || ""),
    attempt_id: String(
      attempt?.attempt_id || Game.remoteAttemptId || ""
    ),
    stage_id: String(Game.stage?.id || ""),
    activity_type: String(Game.activityType || "FREE")
  };
}

function checkpointScopeMatches(record, attempt) {
  const scope = checkpointPlayScope(attempt);
  return Boolean(
    record &&
    scope.uid &&
    scope.attempt_id &&
    scope.stage_id &&
    record.uid === scope.uid &&
    record.room_id === scope.room_id &&
    record.session_id === scope.session_id &&
    record.attempt_id === scope.attempt_id &&
    record.stage_id === scope.stage_id &&
    record.activity_type === scope.activity_type
  );
}

function savePlayCheckpoint(index) {
  const books = Game.level?.questionBooks || [];
  const record = {
    ...checkpointPlayScope(),
    index: index,
    question_ids: books.map(book => String(book.id))
  };

  if (!record.uid || !record.attempt_id || !record.stage_id) return;

  try {
    sessionStorage.setItem(
      CHECKPOINT_STORAGE_KEY,
      JSON.stringify(record)
    );
  } catch (_) {}
}

function restorePlayCheckpoint(attempt) {
  const record = readPlayCheckpoint();
  const status = String(attempt?.attempt_status || "").toUpperCase();

  if (!record) return;

  if (status !== "IN_PROGRESS" || !checkpointScopeMatches(record, attempt)) {
    clearPlayCheckpoint();
    return;
  }

  const ids = (Game.level?.questionBooks || []).map(
    book => String(book.id)
  );
  const storedIds = Array.isArray(record.question_ids)
    ? record.question_ids.map(id => String(id))
    : [];
  const index = Number(record.index);
  const checkpoints = Game.level?.checkpoints || [];

  if (
    storedIds.length !== ids.length ||
    storedIds.some((id, itemIndex) => id !== ids[itemIndex]) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= checkpoints.length
  ) {
    clearPlayCheckpoint();
    return;
  }

  const checkpoint = checkpoints[index];
  checkpoints.forEach((item, itemIndex) => {
    if (itemIndex <= index) item.activated = true;
  });

  Game.player.x = checkpoint.spawnX;
  Game.player.y = checkpoint.spawnY;
  Game.player.spawnX = checkpoint.spawnX;
  Game.player.spawnY = checkpoint.spawnY;

  const viewW = window.innerWidth || 800;
  Game.camera.x = Math.max(
    0,
    Math.min(
      Game.level.worldWidth - viewW,
      checkpoint.spawnX - viewW * 0.34
    )
  );
}

function showGameToast(
  message,
  variant = "info",
  duration = 2600
) {

  const toast =
    document.getElementById("gameToast");

  if (!toast) return;

  toast.textContent = message;

  toast.className =
    "fixed left-1/2 z-30 -translate-x-1/2 " +
    "px-3.5 py-1 rounded-full " +
    "text-xs sm:text-sm font-bold shadow-lg " +
    "border-2 text-center max-w-[92vw] " +
    "pointer-events-none whitespace-normal ";

  placeGameToast(toast);

  if (variant === "checkpoint") {

    toast.className +=
      "bg-emerald-100 border-emerald-500 text-emerald-900";

  } else if (variant === "hurt") {

    toast.className +=
      "bg-rose-100 border-rose-500 text-rose-900";

  } else {

    toast.className +=
      "bg-amber-100 border-amber-500 text-amber-950";
  }

  toast.classList.remove("hidden");

  if (Game.toastTimer) {

    clearTimeout(Game.toastTimer);
  }

  Game.toastTimer = setTimeout(() => {

    toast.classList.add("hidden");

  }, duration);
}

window.addEventListener("resize", () => {

  const toast = document.getElementById("gameToast");

  if (toast && !toast.classList.contains("hidden")) {

    placeGameToast(toast);
  }
});

// ============================================================
// 6. HEARTS HUD
// ============================================================

function playIsAssessment() {
  return Game.activityType === "PRE" || Game.activityType === "POST";
}

function formatPlayClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = total % 60;
  const clock = String(minutes).padStart(2, "0") + ":" + String(remaining).padStart(2, "0");
  return hours > 0 ? hours + ":" + clock : clock;
}

function beginPlayClock(startedAt) {
  const started = Date.parse(startedAt || "");
  const elapsed = Number.isFinite(started) ? (Date.now() - started) / 1000 : 0;
  Game.playClockStart = Date.now();
  Game.playClockOffset = elapsed >= 0 && elapsed <= 12 * 3600 ? elapsed : 0;
  Game.elapsedTime = Game.playClockOffset;
}

function currentPlaySeconds() {
  if (!Game.playClockStart) return Game.elapsedTime || 0;
  return Game.playClockOffset + (Date.now() - Game.playClockStart) / 1000;
}

function tickPlayClock() {
  if (Game.state !== "PLAYING" && Game.state !== "QUIZ") return;
  if (!playIsAssessment() && Game.state === "PAUSED") return;
  Game.elapsedTime = currentPlaySeconds();
  const timer = document.getElementById("hudTimer");
  if (timer) timer.textContent = formatPlayClock(Game.elapsedTime);
}

function renderHeartsHUD() {

  const container =
    document.getElementById("hudHearts");

  container.innerHTML = "";

  container.hidden = playIsAssessment();
  if (playIsAssessment()) return;
  for (let i = 1; i <= Game.maxHearts; i++) {

    const span =
      document.createElement("span");

    span.className =
      "inline-flex items-center justify-center " +
      "w-5 h-5 sm:w-6 sm:h-6 text-sm sm:text-base";

    if (Game.hearts >= i) {

      span.textContent = "❤️";

    } else if (Game.hearts >= i - 0.5) {

      span.innerHTML = `
        <span class="relative inline-block">
          <span class="opacity-30">🤍</span>
          <span class="absolute inset-0 overflow-hidden"
            style="width: 52%;">❤️</span>
        </span>
      `;

    } else {

      span.innerHTML =
        '<span class="opacity-35">🤍</span>';
    }

    container.appendChild(span);
  }
}

// ============================================================
// 7. UPDATE HUD
// ============================================================

function updateHUD() {

  document.getElementById(
    "hudPlayerName"
  ).textContent = Game.playerName;

  document.getElementById(
    "hudStageName"
  ).textContent = Game.stage
    ? Game.stage.name
    : "";

  const sessionBadge =
    document.getElementById("hudSessionBadge");

  if (

    Game.activityType === "PRE" ||

    Game.activityType === "POST"

  ) {

    sessionBadge.textContent =
      Game.activityType + "-TEST";

    sessionBadge.classList.remove("hidden");

  } else {

    sessionBadge.classList.add("hidden");
  }

  renderHeartsHUD();

  document.getElementById(
    "hudTimer"
  ).textContent = formatPlayClock(Game.elapsedTime);

  const roomLocked = Game.playMode === "ROOM";
  const pauseButton = document.getElementById("btnPauseToggle");
  const restartButton = document.getElementById("btnRestartGame");
  if (pauseButton) pauseButton.hidden = roomLocked;
  if (restartButton) restartButton.hidden = roomLocked;

  document.getElementById(
    "hudStars"
  ).textContent = Game.stars;

  if (Game.level) {

    const answeredCount =
      Game.level.questionBooks.filter(
        b => b.collected
      ).length;

    const totalQ =
      Game.level.totalQuestions;

    document.getElementById(
      "hudQuestionProgress"
    ).textContent =
      `📖 ${answeredCount}/${totalQ}`;

    const goalX =
      Game.level.goalDesk.x;

    const pct = Math.max(
      0,
      Math.min(
        100,
        (Game.player.x / Math.max(1, goalX)) * 100
      )
    );

    document.getElementById(
      "hudRulerFill"
    ).style.width = `${pct}%`;

    document.getElementById(
      "hudRulerMarker"
    ).style.left = `${pct}%`;
  }
}

// ============================================================
// 8. PARTICLE EFFECTS
// ============================================================

function spawnFireworks(
  worldX,
  worldY,
  count = 42
) {

  const palette = [

    "#FACC15",
    "#F472B6",
    "#A855F7",
    "#38BDF8",
    "#34D399",
    "#FB7185"

  ];

  for (let i = 0; i < count; i++) {

    const angle =
      (Math.PI * 2 * i) / count +
      (Math.random() - 0.5) * 0.3;

    const speed =
      110 + Math.random() * 230;

    Game.particles.push({

      x: worldX,
      y: worldY,

      vx: Math.cos(angle) * speed,

      vy: Math.sin(angle) * speed - 90,

      size: 4 + Math.random() * 4.5,

      color: palette[i % palette.length],

      life: 0.9 + Math.random() * 0.5,

      maxLife: 1.4,

      gravity: 340
    });
  }
}

function spawnRunningDust(worldX, worldY) {

  Game.particles.push({

    x: worldX,
    y: worldY,

    vx: (Math.random() - 0.5) * 35,

    vy: -15 - Math.random() * 25,

    size: 3 + Math.random() * 3,

    color: "rgba(255,255,255,0.7)",

    life: 0.35,

    maxLife: 0.35,

    gravity: 0
  });
}

// ============================================================
// 9. BACKEND GAME STATE
// ============================================================

let freeStartPending = false;
let pendingFreeCancel = null;

function showPlayLoading(text) {
  let overlay = document.getElementById("playLoadingOverlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "playLoadingOverlay";
    overlay.className = "hidden fixed inset-0 z-[70] flex items-center justify-center p-4 bg-purple-950/60 backdrop-blur-sm";
    overlay.setAttribute("role", "status");
    overlay.innerHTML =
      '<div class="bg-amber-50 border-4 border-purple-400 rounded-3xl px-8 py-6 text-center shadow-2xl">' +
      '<div class="mx-auto mb-3 h-10 w-10 rounded-full border-4 border-purple-200 border-t-purple-700 animate-spin"></div>' +
      '<p data-loading-text class="font-extrabold text-purple-950"></p>' +
      "</div>";
    document.body.appendChild(overlay);
  }
  overlay.querySelector("[data-loading-text]").textContent = text;
  overlay.classList.remove("hidden");
}

function hidePlayLoading() {
  document.getElementById("playLoadingOverlay")?.classList.add("hidden");
}

function cancelFreeAttemptInBackground() {
  const attemptId = Game.remoteAttemptId;
  const ownerUid = Game.remoteOwnerUid;
  Game.remoteFinalized = true;
  const job = (async () => {
    try {
      const player = await window.getCurrentPlayer();
      if (!player || player.uid !== ownerUid) return;
      await postGameAPI("cancelFreeGame", {
        attempt_id: attemptId,
        room_id: "FREE_PLAY"
      });
    } catch (error) {
      console.warn("[FREE] cancel failed:", error?.message);
    }
  })();
  pendingFreeCancel = job;
  job.finally(() => {
    if (pendingFreeCancel === job) pendingFreeCancel = null;
  });
}

let engineGeneration = 0;

let engineCountdown = null;

let roomSessionTimer = null;

function remoteGamePayload() {

  return {

    attempt_id:
      Game.remoteAttemptId,

    participant_id:
      Game.participantId,

    room_id:
      Game.roomId || "FREE_PLAY",

    session_id:
      Game.sessionId || "",

    stage_id:
      Game.stage?.id,

    session_type:
      Game.activityType
  };
}

// ============================================================
// 10. SAVE GAME RESULT TO APPS SCRIPT
// ============================================================

let finishSyncPromise = null;

async function finishFreeSync(status, options) {

  if (!Game.remoteAttemptId) {
    return false;
  }

  if (finishSyncPromise) {
    return finishSyncPromise;
  }

  if (Game.remoteFinalized) {

    return true;
  }

  Game.remoteFinishStatus = status;

  Game.remoteFinishPending = true;

  finishSyncPromise = finishFreeSyncRun(status, options);

  try {
    return await finishSyncPromise;
  } finally {
    finishSyncPromise = null;
  }
}

async function finishFreeSyncRun(status, options) {

  try {

    const user =
      await window.getCurrentPlayer();

    if (
      !user ||
      user.uid !== Game.remoteOwnerUid
    ) {

      throw new Error(
        "บัญชีผู้เล่นเปลี่ยนแปลง"
      );
    }

    const freeFinish =
      Game.playMode !== "ROOM" &&
      !playIsAssessment();

    const sendAnswers =
      (freeFinish || playIsAssessment()) &&
      typeof collectPendingFreeAnswers === "function";

    if (!sendAnswers && typeof flushQuizSaves === "function") {
      await flushQuizSaves();
    }

    const result =
      await postGameAPI(

        Game.playMode === "ROOM"
          ? "completeGame"
          : "finishFreeGame",

        {

          ...remoteGamePayload(),

          attempt_status: status,

          hearts_remaining:
            Math.floor(
              Math.max(
                0,
                Math.min(5, Game.hearts)
              )
            ),

          elapsed_seconds:
            Math.max(
              1,
              Math.round(currentPlaySeconds() || 0)
            ),

          answers: sendAnswers
            ? collectPendingFreeAnswers()
            : undefined
        }
      );

    if (
      sendAnswers &&
      typeof markPendingFreeAnswersSaved === "function"
    ) {
      markPendingFreeAnswersSaved();
    }

    Game.remoteResult = result;

    Game.remoteFinalized = true;
    clearPlayCheckpoint();

    showGameToast(
      "บันทึกผลลงฐานข้อมูลแล้ว",
      "success"
    );

    return true;

  } catch (err) {

    console.error(err);

    showGameToast(
      "ยังบันทึกผลไม่สำเร็จ: " + err.message,
      "hurt",
      5000
    );

    if (!options || !options.silent) {

      alert(
        "ยังบันทึกผลไม่สำเร็จ: " +
        err.message +
        " กรุณาลองบันทึกอีกครั้งก่อนออกจากเกม"
      );
    }

    return false;

  } finally {

    Game.remoteFinishPending = false;
  }
}

// ============================================================
// 11. START STAGE
// ============================================================

async function startStage(
  stageId,
  sessionMeta = null,
  options = {}
) {

  if (pendingFreeCancel) {
    await pendingFreeCancel;
  }

  if (
    freeStartPending ||
    Game.remoteFinishPending
  ) {

    return false;
  }

  if (
    Game.remoteAttemptId &&
    !Game.remoteFinalized
  ) {

    if (Game.remoteFinishStatus) {

      if (
        !await finishFreeSync(
          Game.remoteFinishStatus
        )
      ) {

        return false;
      }

    } else {

      alert(
        "ยังมีรอบการเล่นที่ไม่สิ้นสุด " +
        "กรุณาเล่นรอบเดิมให้จบ"
      );

      return false;
    }
  }

  freeStartPending = true;

  const generation =
    ++engineGeneration;

  let chosenStage;
  let qList;
  let remote;

  try {

    const user =
      await window.getCurrentPlayer();

    if (!user?.uid) {

      throw new Error(
        "กรุณาเข้าสู่ระบบด้วย Google"
      );
    }

    const backendStage =

      /^stage_[1-4]$/.test(stageId)

        ? "STG_0" + stageId.slice(-1)

        : String(stageId || "");

    if (!backendStage) {

      throw new Error(
        "กรุณาเลือกด่าน"
      );
    }

    const restartAttemptId = String(options?.restartAttemptId || "");

    let stage;

    // ========================================================
    // ROOM CODE
    // ========================================================

    if (sessionMeta) {

      stage =
        await postGameAPI(

          "getStageData",

          {
            stage_id: backendStage
          }
        );

      if (
        window.questRemoteRoomReady !== true
      ) {

        throw new Error(
          "ระบบตอบคำถาม Room ยังไม่พร้อม"
        );
      }

      if (

        !sessionMeta.roomId ||

        !sessionMeta.sessionId ||

        !sessionMeta.participantId ||

        !["PRE", "POST"].includes(
          sessionMeta.activityType
        )

      ) {

        throw new Error(
          "ข้อมูล Session ไม่ครบ"
        );
      }

      if (

        !stage ||

        String(stage.stage_id) !== backendStage

      ) {

        throw new Error(
          "ข้อมูลด่านไม่ถูกต้อง"
        );
      }

      remote =
        await postGameAPI(

          "getQuestions",

          {

            room_id:
              sessionMeta.roomId,

            session_id:
              sessionMeta.sessionId,

            participant_id:
              sessionMeta.participantId,

            session_type:
              sessionMeta.activityType,

            stage_id:
              backendStage
          }
        );

    } else {

      // ======================================================
      // FREE PLAY
      // startFreeGame already returns the stage, so this path
      // does not make a second getStageData request.
      // ======================================================

      remote =
        await postGameAPI(
          "startFreeGame",
          restartAttemptId
            ? {
                stage_id: backendStage,
                restart_attempt_id: restartAttemptId
              }
            : {
                stage_id: backendStage
              }
        );

      if (
        restartAttemptId &&
        String(remote?.attempt?.attempt_id || "") === restartAttemptId
      ) {
        await postGameAPI("cancelFreeGame", {
          attempt_id: restartAttemptId,
          room_id: "FREE_PLAY"
        });

        remote = await postGameAPI("startFreeGame", {
          stage_id: backendStage
        });
      }

      stage = remote?.stage;
    }

    if (

      !stage ||

      String(stage.stage_id) !== backendStage

    ) {

      throw new Error(
        "ข้อมูลด่านไม่ถูกต้อง"
      );
    }

    // ========================================================
    // VALIDATE ATTEMPT
    // ========================================================

    const attempt =
      remote?.attempt;

    if (

      !attempt?.attempt_id ||

      !attempt.participant_id ||

      !Array.isArray(remote.questions) ||

      !remote.questions.length

    ) {

      throw new Error(
        "ข้อมูลรอบการเล่นไม่ครบ"
      );
    }

    if (

      String(attempt.stage_id) !==
        backendStage ||

      String(attempt.room_id) !==
        String(
          sessionMeta?.roomId || "FREE_PLAY"
        ) ||

      String(attempt.session_id || "") !==
        String(
          sessionMeta?.sessionId || ""
        ) ||

      String(attempt.session_type) !==
        (
          sessionMeta?.activityType || "FREE"
        ) ||

      (
        sessionMeta &&

        String(attempt.participant_id) !==

        String(sessionMeta.participantId)
      )

    ) {

      throw new Error(
        "ข้อมูล Attempt ไม่ตรงกับคำขอ"
      );
    }

    const latestUser =
      await window.getCurrentPlayer();

    if (

      generation !== engineGeneration ||

      latestUser?.uid !== user.uid

    ) {

      return false;
    }

    // ========================================================
    // CONVERT BACKEND STAGE
    // ========================================================

    chosenStage = {

      ...stage,

      id: backendStage,

      name:
        stage.stage_name || backendStage,

      randomize: false
    };

    // ========================================================
    // CONVERT BACKEND QUESTIONS
    // ========================================================

    qList =
      remote.questions.map(q => ({

        id: q.question_id,

        question: q.question_text,

        options: [

          q.option_a,

          q.option_b,

          q.option_c,

          q.option_d

        ],

        image: q.image_url || "",

        stars: Number(q.score) || 100,

        active: true,

        correct_answer: sessionMeta
          ? ""
          : String(q.correct_answer || ""),

        explanation: sessionMeta
          ? ""
          : String(q.explanation || "")
      }));

    const answeredIds = new Set(
      (Array.isArray(remote.answered_question_ids)
        ? remote.answered_question_ids
        : []
      ).map(id => String(id))
    );

    if (answeredIds.size) {
      qList = qList.filter(
        question => !answeredIds.has(String(question.id))
      );
    }

    if (

      qList.some(q => !q.id) ||

      new Set(
        qList.map(q => q.id)
      ).size !== qList.length

    ) {

      throw new Error(
        "Question ID ไม่ถูกต้อง"
      );
    }

    // ========================================================
    // SAVE REMOTE ATTEMPT
    // ========================================================

    Game.remoteAttemptId =
      attempt.attempt_id;

    Game.remoteOwnerUid =
      user.uid;

    Game.remoteFinalized =
      false;

    Game.remoteResult =
      null;

    Game.remoteFinishStatus =
      null;

  } catch (err) {

    console.error(err);

    alert(
      "เริ่มเกมไม่ได้: " +
      err.message
    );

    if (

      sessionMeta &&

      Game.state === "COUNTDOWN"

    ) {

      Game.state = "LOBBY";

      document.getElementById(
        "roomLobbyModal"
      ).classList.remove("hidden");

      if (
        typeof lobbyStartedSessionId !== "undefined"
      ) {

        lobbyStartedSessionId = "";
      }
    }

    return false;

  } finally {

    freeStartPending = false;
  }

  // ==========================================================
  // SET GAME MODE
  // ==========================================================

  if (sessionMeta) {

    Game.playMode =
      "ROOM";

    Game.activityType =
      sessionMeta.activityType;

    Game.roomId =
      sessionMeta.roomId;

    Game.sessionId =
      sessionMeta.sessionId;

    Game.participantId =
      sessionMeta.participantId;

  } else {

    Game.playMode =
      "FREE";

    Game.activityType =
      "FREE";

    Game.roomId =
      null;

    Game.sessionId =
      null;

    Game.participantId =
      remote.attempt.participant_id;
  }

  // ==========================================================
  // BUILD LEVEL
  // ==========================================================

  Game.stage =
    chosenStage;

  Game.level =
    buildStageLevel(
      chosenStage,
      qList
    );

  beginPlayClock(remote.attempt?.started_at);

  const restoredScore = Number(remote.attempt.score);
  const restoredHearts = Number(remote.attempt.hearts_remaining);

  Game.stars =
    Number.isFinite(restoredScore) && restoredScore > 0
      ? restoredScore
      : 0;

  Game.hearts =
    Number.isFinite(restoredHearts)
      ? Math.max(0, Math.min(5, Math.floor(restoredHearts)))
      : 5;

  Game.screenShake = 0;

  Game.particles = [];

  Game.showMissingBookArrow = false;

  // ==========================================================
  // RESET PLAYER
  // ==========================================================

  Game.player.x = 90;

  Game.player.y =
    Game.level.groundY -
    Game.player.h;

  Game.player.vx = 0;

  Game.player.vy = 0;

  Game.player.facing = 1;

  Game.player.onGround = true;

  Game.player.standingPlatform = null;

  Game.player.coyoteTimer = 0;

  Game.player.jumpBufferTimer = 0;

  Game.player.anim = "idle";

  Game.player.emotion = "normal";

  Game.player.emotionTimer = 0;

  Game.player.invulnTimer = 0;

  Game.player.spawnX = 90;

  Game.player.spawnY =
    Game.level.groundY -
    Game.player.h;

  restorePlayCheckpoint(remote.attempt);

  Game.camera.x = Game.player.x === 90 ? 0 : Game.camera.x;

  Game.camera.y = 0;

  Game.state = "PLAYING";

  // ==========================================================
  // SHOW GAME SCREEN
  // ==========================================================

  document.getElementById(
    "startScreen"
  ).classList.add("hidden");

  document.getElementById(
    "roomLobbyModal"
  ).classList.add("hidden");

  document.getElementById(
    "countdownOverlay"
  ).classList.add("hidden");

  document.getElementById(
    "pauseModal"
  ).classList.add("hidden");

  document.getElementById(
    "quizModal"
  ).classList.add("hidden");

  document.getElementById(
    "angryOwlModal"
  ).classList.add("hidden");

  document.getElementById(
    "gameOverModal"
  ).classList.add("hidden");

  document.getElementById(
    "reviewModal"
  ).classList.add("hidden");

  document.getElementById(
    "victoryModal"
  ).classList.add("hidden");

  document.getElementById(
    "hudOverlay"
  ).classList.remove("hidden");

  document.getElementById(
    "btnPauseToggle"
  ).textContent = "⏸️";

  updateTouchControlsVisibility();

  updateHUD();

  if (typeof rememberPlace === "function") {
    rememberPlace({
      kind: "game",
      stageId: Game.stage?.id || "",
      sessionMeta: sessionMeta
    });
  }

  if (!playIsAssessment() && Game.hearts <= 0) {
    Game.state = "GAMEOVER";
    document.getElementById("gameOverModal").classList.remove("hidden");
    updateTouchControlsVisibility();
    void finishFreeSync("GAME_OVER");
  }

  watchRoomSession(generation);

  return true;
}

// ============================================================
// 12. ROOM COUNTDOWN
// ============================================================

function startSynchronizedCountdown(
  stageId,
  sessionMeta
) {

  Game.state = "COUNTDOWN";

  document.getElementById(
    "roomLobbyModal"
  ).classList.add("hidden");

  document.getElementById(
    "adminDashboardModal"
  ).classList.add("hidden");

  const overlay =
    document.getElementById(
      "countdownOverlay"
    );

  const labelEl =
    document.getElementById(
      "countdownLabel"
    );

  const numEl =
    document.getElementById(
      "countdownNumber"
    );

  labelEl.textContent =
    `เตรียมตัวให้พร้อม! ${sessionMeta.activityType}-TEST กำลังจะเริ่ม`;

  let count = 3;

  numEl.textContent = count;
  numEl.classList.remove("hidden");
  document.getElementById("countdownArt")?.classList.add("hidden");
  document.getElementById("countdownDetail")?.classList.add("hidden");

  overlay.classList.remove("hidden");

  sound.playTone(
    523.25,
    "sine",
    0.15,
    0.2
  );

  if (engineCountdown) {

    clearInterval(engineCountdown);
  }

  const timer =
    engineCountdown = setInterval(() => {

      if (Game.state !== "COUNTDOWN") {

        clearInterval(timer);

        engineCountdown = null;

        overlay.classList.add("hidden");

        return;
      }

      count -= 1;

      if (count > 0) {

        numEl.textContent = count;

        sound.playTone(
          523.25,
          "sine",
          0.15,
          0.2
        );

      } else if (count === 0) {

        numEl.textContent = "GO!";

        sound.playTone(
          880,
          "triangle",
          0.25,
          0.25
        );

      } else {

        clearInterval(timer);

        engineCountdown = null;

        labelEl.textContent = "กำลังเปิดประตูห้องสมุด";
        numEl.classList.add("hidden");
        document.getElementById("countdownDetail")?.classList.add("hidden");
        let art = document.getElementById("countdownArt");
        if (!art) {
          art = document.createElement("img");
          art.id = "countdownArt";
          art.src = "assets/training-room-loading.png";
          art.alt = "Training room";
          art.className = "mt-4 w-[min(86vw,420px)] h-auto rounded-[2rem] shadow-2xl";
          numEl.insertAdjacentElement("afterend", art);
        }
        art.classList.remove("hidden");
        overlay.classList.remove("hidden");

// V10.1 - Recover lobby if startup fails.
Promise.resolve(startStage(stageId, sessionMeta))
  .finally(() => {
    overlay.classList.add("hidden");
  })
  .then(ok => {
    if (!ok && Game.state === "COUNTDOWN") {
      Game.state = "LOBBY";

      document
        .getElementById("roomLobbyModal")
        .classList.remove("hidden");

      lobbyStartedSessionId = "";
    }
  })
  .catch(error => {
    console.error("[ROOM] Startup failed", error);

    if (Game.state === "COUNTDOWN") {
      Game.state = "LOBBY";

      document
        .getElementById("roomLobbyModal")
        .classList.remove("hidden");

      lobbyStartedSessionId = "";
    }
  });

      }

    }, 850);
}

// ============================================================
// 13. PLAYER DAMAGE
// ============================================================

function damagePlayer(
  amount,
  reasonText,
  respawnAtCheckpoint = false
) {

  if (

    !respawnAtCheckpoint &&

    Game.player.invulnTimer > 0

  ) {

    return;
  }

  Game.hearts =
    Math.max(
      0,
      Game.hearts - (playIsAssessment() ? 0 : amount)
    );

  Game.screenShake = 0.35;

  Game.player.emotion = "sad";

  Game.player.emotionTimer = 2.2;

  Game.player.anim = "hurt";

  Game.player.invulnTimer = 1.35;

  sound.hurt();

  updateHUD();

  if (!playIsAssessment() && Game.hearts <= 0) {

    Game.state = "GAMEOVER";

    void finishFreeSync(
      "GAME_OVER"
    );

    sound.gameOver();

    document.getElementById(
      "gameOverModal"
    ).classList.remove("hidden");

    updateTouchControlsVisibility();

    return;
  }

  showGameToast(
    reasonText,
    "hurt"
  );

  if (respawnAtCheckpoint) {

    Game.player.x =
      Game.player.spawnX;

    Game.player.y =
      Game.player.spawnY;

    Game.player.vx = 0;

    Game.player.vy = 0;

  } else {

    Game.player.vy = -260;
  }
}

// ============================================================
// 14. JUMP CONTROLS
// ============================================================

function triggerJumpPress() {

  if (Game.state !== "PLAYING") {

    return;
  }

  Game.keys.jumpHeld = true;

  Game.player.jumpBufferTimer = 0.14;
}

function triggerJumpRelease() {

  Game.keys.jumpHeld = false;

  if (Game.player.vy < -180) {

    Game.player.vy *= 0.55;
  }
}

// ============================================================
// 15. COLLISION DETECTION
// ============================================================

function aabbOverlap(a, b) {

  return (

    a.x < b.x + b.w &&

    a.x + a.w > b.x &&

    a.y < b.y + b.h &&

    a.y + a.h > b.y
  );
}

// ============================================================
// 16. GAME UPDATE
// ============================================================

function updateGame(dt) {

  if (

    Game.state !== "PLAYING" ||

    !Game.level

  ) {

    return;
  }

  Game.elapsedTime = currentPlaySeconds();

  const p = Game.player;

  const lvl = Game.level;

  // ==========================================================
  // MOVING PLATFORMS
  // ==========================================================

  for (const plat of lvl.platforms) {

    if (plat.type === "moving") {

      plat.prevX = plat.x;

      plat.x += plat.vx * dt;

      if (plat.x <= plat.minX) {

        plat.x = plat.minX;

        plat.vx =
          Math.abs(plat.vx);

      } else if (plat.x >= plat.maxX) {

        plat.x = plat.maxX;

        plat.vx =
          -Math.abs(plat.vx);
      }
    }
  }

  for (const book of lvl.questionBooks) {

    if (
      book.attachedPlatform &&
      !book.collected
    ) {

      book.x =
        book.attachedPlatform.x +
        book.offsetX;
    }
  }

  // ==========================================================
  // PLAYER TIMERS
  // ==========================================================

  if (p.invulnTimer > 0) {

    p.invulnTimer =
      Math.max(
        0,
        p.invulnTimer - dt
      );
  }

  if (p.emotionTimer > 0) {

    p.emotionTimer -= dt;

    if (p.emotionTimer <= 0) {

      p.emotion = "normal";
    }
  }

  if (Game.screenShake > 0) {

    Game.screenShake =
      Math.max(
        0,
        Game.screenShake - dt
      );
  }

  if (lvl.goalDesk.owlAngryTimer > 0) {

    lvl.goalDesk.owlAngryTimer =
      Math.max(
        0,
        lvl.goalDesk.owlAngryTimer - dt
      );
  }

  if (

    p.onGround &&

    p.standingPlatform &&

    p.standingPlatform.type === "moving"

  ) {

    p.x +=

      p.standingPlatform.x -

      (
        p.standingPlatform.prevX ??
        p.standingPlatform.x
      );
  }

  // ==========================================================
  // HORIZONTAL MOVEMENT
  // ==========================================================

  const moveDir =

    (Game.keys.right ? 1 : 0) -

    (Game.keys.left ? 1 : 0);

  if (moveDir !== 0) {

    p.facing = moveDir;

    p.vx +=
      moveDir *
      PHYSICS.ACCEL *
      dt;

    if (
      Math.abs(p.vx) >
      PHYSICS.MOVE_SPEED
    ) {

      p.vx =
        moveDir *
        PHYSICS.MOVE_SPEED;
    }

  } else {

    if (
      Math.abs(p.vx) <=
      PHYSICS.FRICTION * dt
    ) {

      p.vx = 0;

    } else {

      p.vx -=

        Math.sign(p.vx) *

        PHYSICS.FRICTION *

        dt;
    }
  }

  // ==========================================================
  // JUMP BUFFER
  // ==========================================================

  if (p.onGround) {

    p.coyoteTimer = 0.13;

  } else {

    p.coyoteTimer =
      Math.max(
        0,
        p.coyoteTimer - dt
      );
  }

  if (p.jumpBufferTimer > 0) {

    p.jumpBufferTimer =
      Math.max(
        0,
        p.jumpBufferTimer - dt
      );
  }

  if (

    p.jumpBufferTimer > 0 &&

    p.coyoteTimer > 0

  ) {

    p.vy =
      PHYSICS.JUMP_VELOCITY;

    p.onGround = false;

    p.standingPlatform = null;

    p.coyoteTimer = 0;

    p.jumpBufferTimer = 0;

    sound.jump();
  }

  p.x += p.vx * dt;

  if (p.x < 10) {

    p.x = 10;

    p.vx = 0;
  }

  if (
    p.x + p.w >
    lvl.worldWidth - 10
  ) {

    p.x =
      lvl.worldWidth - 10 - p.w;

    p.vx = 0;
  }

  // ==========================================================
  // GRAVITY
  // ==========================================================

  p.vy =
    Math.min(

      PHYSICS.MAX_FALL_SPEED,

      p.vy +
      PHYSICS.GRAVITY * dt
    );

  const prevBottom =
    p.y + p.h;

  p.y += p.vy * dt;

  p.onGround = false;

  p.standingPlatform = null;

  // ==========================================================
  // PLATFORM COLLISION
  // ==========================================================

  for (const plat of lvl.platforms) {

    if (

      p.x + p.w - 8 > plat.x &&

      p.x + 8 < plat.x + plat.w

    ) {

      if (

        p.vy >= 0 &&

        prevBottom <= plat.y + 15 &&

        p.y + p.h >= plat.y

      ) {

        p.y = plat.y - p.h;

        p.vy = 0;

        p.onGround = true;

        p.standingPlatform = plat;
      }
    }
  }

  // ==========================================================
  // FALL INTO PIT
  // ==========================================================

  if (p.y > lvl.groundY + 135) {

    damagePlayer(

      1,

      "⚠️ ตกหลุม! เสียพลังชีวิต -1 ❤️ กลับสู่จุดเช็กพอยต์",

      true
    );
  }

  // ==========================================================
  // WORM ENEMIES
  // ==========================================================

  for (const w of lvl.worms) {

    w.phase += dt * 7;

    w.x += w.vx * dt;

    if (w.x <= w.minX) {

      w.x = w.minX;

      w.vx = Math.abs(w.vx);

    } else if (w.x >= w.maxX) {

      w.x = w.maxX;

      w.vx = -Math.abs(w.vx);
    }

    const wormHitbox = {

      x: w.x + 4,

      y: w.y + 4,

      w: w.w - 8,

      h: w.h - 4
    };

    const playerHitbox = {

      x: p.x + 8,

      y: p.y + 8,

      w: p.w - 16,

      h: p.h - 10
    };

    if (
      aabbOverlap(
        playerHitbox,
        wormHitbox
      )
    ) {

      damagePlayer(

        0.5,

        "🐛 ชนหนอนกระดึ๊บ! เสียพลังชีวิต -0.5 ❤️",

        false
      );
    }
  }

  // ==========================================================
  // CHECKPOINT
  // ==========================================================

  for (const cp of lvl.checkpoints) {

    if (
      !cp.activated &&
      aabbOverlap(p, cp)
    ) {

      cp.activated = true;

      p.spawnX = cp.spawnX;

      p.spawnY = cp.spawnY;

      savePlayCheckpoint(lvl.checkpoints.indexOf(cp));

      sound.checkpoint();

      showGameToast(

        "🚩 ถึงจุด Checkpoint",

        "checkpoint"
      );

      spawnFireworks(
        cp.x + 18,
        cp.y + 10,
        20
      );
    }
  }

  // ==========================================================
  // QUESTION BOOKS
  // ==========================================================

  for (const book of lvl.questionBooks) {

    book.bobPhase += dt * 3.5;

    if (

      !book.collected &&

      aabbOverlap(p, book)

    ) {

      p.vx = 0;

      openQuizModal(
        book,
        false
      );

      return;
    }
  }

  // ==========================================================
  // GOAL DESK
  // ==========================================================

  const remainingBooks =
    lvl.questionBooks.filter(
      b => !b.collected
    );

  if (remainingBooks.length === 0) {

    Game.showMissingBookArrow = false;
  }

  if (
    aabbOverlap(
      p,
      lvl.goalDesk
    )
  ) {

    if (remainingBooks.length > 0) {

      p.x =
        lvl.goalDesk.x -
        p.w -
        16;

      p.vx = 0;

      lvl.goalDesk.owlAngryTimer = 4;

      Game.showMissingBookArrow = true;

      sound.angryOwl();

      Game.state = "DIALOG";

      document.getElementById(
        "angryOwlText"
      ).textContent =
        `ฮูก! คุณยังตอบคำถามไม่ครบเลย (เหลืออีก ${remainingBooks.length} ข้อ) กรุณาย้อนกลับไปเก็บหนังสือคำถามตามลูกศรนำทางให้ครบก่อน!`;

      document.getElementById(
        "angryOwlModal"
      ).classList.remove("hidden");

      return;

    } else {

      handleStageCleared();

      return;
    }
  }

  // ==========================================================
  // PLAYER ANIMATION
  // ==========================================================

  if (

    p.emotionTimer > 1.7 &&

    p.emotion === "sad"

  ) {

    p.anim = "hurt";

  } else if (

    p.emotionTimer > 1.8 &&

    p.emotion === "happy"

  ) {

    p.anim = "happy";

  } else if (!p.onGround) {

    p.anim =
      p.vy < 0
        ? "jump"
        : "fall";

  } else if (
    Math.abs(p.vx) > 220
  ) {

    p.anim = "run";

    sound.stepCooldown -= dt;

    if (sound.stepCooldown <= 0) {

      sound.footstep();

      sound.stepCooldown = 0.24;
    }

    if (Math.random() < 0.25) {

      spawnRunningDust(
        p.x + p.w / 2,
        p.y + p.h
      );
    }

  } else if (
    Math.abs(p.vx) > 15
  ) {

    p.anim = "walk";

    sound.stepCooldown -= dt;

    if (sound.stepCooldown <= 0) {

      sound.footstep();

      sound.stepCooldown = 0.34;
    }

  } else {

    p.anim = "idle";
  }

  // ==========================================================
  // CAMERA
  // ==========================================================

  const viewW =
    window.innerWidth;

  const targetCamX =
    Math.max(

      0,

      Math.min(

        lvl.worldWidth - viewW,

        p.x - viewW * 0.34
      )
    );

  Game.camera.x +=

    (targetCamX - Game.camera.x) *

    Math.min(
      1,
      dt * 8.5
    );

  // ==========================================================
  // PARTICLE UPDATE
  // ==========================================================

  for (
    let i = Game.particles.length - 1;
    i >= 0;
    i--
  ) {

    const pt =
      Game.particles[i];

    pt.x += pt.vx * dt;

    pt.y += pt.vy * dt;

    pt.vy += pt.gravity * dt;

    pt.life -= dt;

    if (pt.life <= 0) {

      Game.particles.splice(i, 1);
    }
  }

  updateHUD();
}

// ============================================================
// 17. KEYBOARD INPUT
// ============================================================

window.addEventListener(
  "keydown",
  e => {

    if (

      [
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "Space"
      ].includes(e.code) &&

      Game.state === "PLAYING"

    ) {

      e.preventDefault();
    }

    if (

      e.code === "ArrowLeft" ||

      e.code === "KeyA"

    ) {

      Game.keys.left = true;
    }

    if (

      e.code === "ArrowRight" ||

      e.code === "KeyD"

    ) {

      Game.keys.right = true;
    }

    if (

      e.code === "Space" ||

      e.code === "ArrowUp" ||

      e.code === "KeyW"

    ) {

      if (!e.repeat) {

        triggerJumpPress();
      }
    }

    if (

      e.code === "Escape" &&

      Game.playMode !== "ROOM" &&

      (
        Game.state === "PLAYING" ||
        Game.state === "PAUSED"
      )

    ) {

      togglePauseGame();
    }
  }
);

window.addEventListener(
  "keyup",
  e => {

    if (

      e.code === "ArrowLeft" ||

      e.code === "KeyA"

    ) {

      Game.keys.left = false;
    }

    if (

      e.code === "ArrowRight" ||

      e.code === "KeyD"

    ) {

      Game.keys.right = false;
    }

    if (

      e.code === "Space" ||

      e.code === "ArrowUp" ||

      e.code === "KeyW"

    ) {

      triggerJumpRelease();
    }
  }
);

// ============================================================
// 18. MOBILE TOUCH INPUT
// ============================================================

function bindHoldButton(
  btnId,
  onDown,
  onUp
) {

  const el =
    document.getElementById(btnId);

  const start = e => {

    e.preventDefault();

    el.classList.add("pressed");

    onDown();
  };

  const end = e => {

    e.preventDefault();

    el.classList.remove("pressed");

    onUp();
  };

  el.addEventListener(
    "touchstart",
    start,
    { passive: false }
  );

  el.addEventListener(
    "touchend",
    end,
    { passive: false }
  );

  el.addEventListener(
    "touchcancel",
    end,
    { passive: false }
  );

  el.addEventListener(
    "mousedown",
    start
  );

  el.addEventListener(
    "mouseup",
    end
  );

  el.addEventListener(
    "mouseleave",
    end
  );
}

bindHoldButton(

  "touchLeft",

  () => {

    Game.keys.left = true;
  },

  () => {

    Game.keys.left = false;
  }
);

bindHoldButton(

  "touchRight",

  () => {

    Game.keys.right = true;
  },

  () => {

    Game.keys.right = false;
  }
);

bindHoldButton(

  "touchJump",

  () => {

    triggerJumpPress();
  },

  () => {

    triggerJumpRelease();
  }
);

// ============================================================
// 19. PAUSE GAME
// ============================================================

function stopRoomSessionWatch() {

  if (roomSessionTimer) {

    clearInterval(roomSessionTimer);

    roomSessionTimer = null;
  }

  Game.roomHold = false;
}

function roomSessionStatus(status) {

  return String(
    status?.session?.session_status || ""
  ).toUpperCase();
}

function holdRoomSession(sessionStatus) {

  if (Game.roomHold || Game.playMode !== "ROOM") return;

  Game.roomHold = true;

  Game.keys.left = false;

  Game.keys.right = false;

  const hint = document.getElementById("pauseHint");

  if (hint) {

    hint.textContent = sessionStatus === "PAUSED"
      ? "วิทยากรพักกิจกรรมอยู่ กดเล่นต่อเมื่อกิจกรรมเดินต่อแล้ว"
      : "รอบกิจกรรมนี้จบหรือถูกปิดแล้ว";
  }

  if (Game.state === "PLAYING") {

    Game.state = "PAUSED";

    document.getElementById("pauseModal")?.classList.remove("hidden");

    const pauseButton = document.getElementById("btnPauseToggle");

    if (pauseButton) pauseButton.textContent = "▶️";
  } else {

    showGameToast(
      hint ? hint.textContent : "กิจกรรมถูกหยุด",
      "info",
      4000
    );
  }

  updateTouchControlsVisibility();
}

async function releaseRoomHold() {

  let status;

  try {

    status = await postGameAPI(
      "getSessionStatus",
      remoteGamePayload()
    );

  } catch (error) {

    showGameToast(
      "ยังตรวจสถานะกิจกรรมไม่ได้",
      "hurt",
      2500
    );

    return;
  }

  if (roomSessionStatus(status) !== "ACTIVE") {

    showGameToast(
      "กิจกรรมยังไม่เปิดให้เล่นต่อ",
      "info",
      2500
    );

    return;
  }

  Game.roomHold = false;

  Game.state = "PLAYING";

  document.getElementById("pauseModal")?.classList.add("hidden");

  const pauseButton = document.getElementById("btnPauseToggle");

  if (pauseButton) pauseButton.textContent = "⏸️";

  const hint = document.getElementById("pauseHint");

  if (hint) {

    hint.textContent = "พักหายใจสักครู่ แล้วกลับมาลุยต่อกันเถอะ!";
  }

  updateTouchControlsVisibility();
}

function watchRoomSession(generation) {

  stopRoomSessionWatch();

  if (Game.playMode !== "ROOM" || !Game.sessionId) return;

  const watchGeneration = generation;

  roomSessionTimer = setInterval(() => {

    if (
      watchGeneration !== engineGeneration ||
      Game.playMode !== "ROOM"
    ) {

      stopRoomSessionWatch();

      return;
    }

    if (!["PLAYING", "QUIZ", "PAUSED"].includes(Game.state)) return;

    postGameAPI(
      "getSessionStatus",
      remoteGamePayload()
    ).then(status => {

      if (watchGeneration !== engineGeneration) return;

      const sessionStatus = roomSessionStatus(status);

      if (sessionStatus === "ACTIVE") {

        if (!Game.roomHold) return;

        Game.roomHold = false;

        if (Game.state === "PAUSED") {

          Game.state = "PLAYING";

          document.getElementById("pauseModal")?.classList.add("hidden");

          const pauseButton = document.getElementById("btnPauseToggle");

          if (pauseButton) pauseButton.textContent = "⏸️";

          updateTouchControlsVisibility();
        }

        return;
      }

      holdRoomSession(sessionStatus);

    }).catch(error => {

      const message = String(error?.message || "");

      if (
        message.includes("ไม่มีสิทธิ์") ||
        message.includes("ถูกปิด")
      ) {

        holdRoomSession("CLOSED");
      }

    });

  }, 12000);
}

function togglePauseGame() {

  if (Game.playMode === "ROOM") {

    if (Game.roomHold) {

      void releaseRoomHold();
    }

    return;
  }

  if (Game.state === "PLAYING") {
    Game.playClockOffset = currentPlaySeconds();
    Game.playClockStart = 0;

    const pauseHint = document.getElementById("pauseHint");
    if (pauseHint) {
      pauseHint.textContent = "พักหายใจสักครู่ แล้วกลับมาลุยต่อกันเถอะ!";
    }

    Game.state = "PAUSED";

    document.getElementById(
      "btnPauseToggle"
    ).textContent = "▶️";

    document.getElementById(
      "pauseModal"
    ).classList.remove("hidden");

  } else if (Game.state === "PAUSED") {

    Game.playClockStart = Date.now();
    Game.state = "PLAYING";

    document.getElementById(
      "btnPauseToggle"
    ).textContent = "⏸️";

    document.getElementById(
      "pauseModal"
    ).classList.add("hidden");
  }
}

document.getElementById(
  "btnPauseToggle"
).addEventListener(
  "click",
  togglePauseGame
);

function syncFullscreenButton() {

  const button = document.getElementById("btnFullscreen");

  if (!button) return;

  const active = Boolean(
    document.fullscreenElement ||
    document.webkitFullscreenElement
  );

  button.textContent = active ? "🗗" : "⛶";
  button.title = active ? "ออกจากเต็มจอ" : "เต็มจอ";
  button.setAttribute("aria-pressed", active ? "true" : "false");
}

function togglePlayFullscreen() {

  const active = document.fullscreenElement || document.webkitFullscreenElement;

  if (active) {

    const exit = document.exitFullscreen || document.webkitExitFullscreen;

    if (exit) exit.call(document);

    return;
  }

  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;

  if (!request) {

    showGameToast(
      iosHomeScreenHint(),
      "info",
      9000
    );

    return;
  }

  Promise.resolve(request.call(root)).catch(() => {

    showGameToast(
      iosHomeScreenHint(),
      "info",
      9000
    );
  });
}

function iosHomeScreenHint() {

  const ua = navigator.userAgent || "";
  const inApp = /Line\/|FBAN|FBAV|Instagram|Musical|Twitter/i.test(ua);

  if (inApp) {

    return "ในแอปนี้ไม่มีเมนูนั้น กด ••• แล้วเลือก เปิดใน Safari จากนั้นกดแชร์ แล้วกด ดูเพิ่มเติม จึงจะเจอ เพิ่มไปยังหน้าจอโฮม";
  }

  return "เปิดใน Safari ก่อน กดแชร์หรือปุ่ม ••• แล้วกด ดูเพิ่มเติม รายการสั้น ๆ จะยังไม่ขึ้นชื่อนี้ ถ้ายังไม่เจอให้เลื่อนลงกด แก้ไขการทำงาน";
}

document.getElementById("btnFullscreen")?.addEventListener(
  "click",
  togglePlayFullscreen
);

["fullscreenchange", "webkitfullscreenchange"].forEach(eventName => {

  document.addEventListener(eventName, syncFullscreenButton);
});

document.getElementById(
  "btnResumeGame"
).addEventListener(
  "click",
  togglePauseGame
);

// ============================================================
// 20. RESTART GAME
// ============================================================

let freeExitPending = false;
function closePlayOverlays() {
  ["pauseModal", "quizModal", "gameOverModal", "angryOwlModal", "countdownOverlay"].forEach(id => {
    document.getElementById(id)?.classList.add("hidden");
  });
  if (typeof quizSubmitting !== "undefined") quizSubmitting = false;
}

async function cancelCurrentFreeAttempt() {
  if (!Game.remoteAttemptId || Game.remoteFinalized) return true;
  if (freeExitPending || freeStartPending) return false;

  freeExitPending=true;
  try {
    const player=await window.getCurrentPlayer();
    if (!player || player.uid!==Game.remoteOwnerUid) throw new Error("บัญชีผู้เล่นเปลี่ยนไป");
    const result=await postGameAPI("cancelFreeGame",{
      attempt_id: Game.remoteAttemptId,
      participant_id: Game.participantId || "",
      room_id: Game.roomId || "FREE_PLAY"
    });
    if(result?.attempt_status!=="CANCELLED") throw new Error("ยืนยันการยกเลิกไม่สำเร็จ");
    Game.remoteFinalized=true;
    return true;
  } catch(error) { alert(error.message || "ยกเลิกรอบไม่สำเร็จ กรุณาลองใหม่"); return false; }
  finally { freeExitPending=false; }
}

async function restartCurrentStage() {
  if (freeExitPending || freeStartPending || !Game.stage) return;

  if (
    Game.remoteAttemptId &&
    !Game.remoteFinalized &&
    (Game.remoteFinishStatus === "GAME_OVER" || Game.remoteFinishPending)
  ) {
    const saved = await finishFreeSync(
      Game.remoteFinishStatus || "GAME_OVER"
    );
    if (!saved) return;
  }

  const stageId = Game.stage.id;
  const roomMeta = Game.playMode === "ROOM"
    ? {
        activityType: Game.activityType,
        roomId: Game.roomId,
        sessionId: Game.sessionId,
        participantId: Game.participantId
      }
    : null;

  clearPlayCheckpoint();
  closePlayOverlays();
  Game.state = "LOADING";
  Game.keys.left = false;
  Game.keys.right = false;
  showPlayLoading("กำลังเริ่มด่านใหม่...");

  try {
    if (roomMeta) {
      if (Game.remoteAttemptId && !Game.remoteFinalized && !await cancelCurrentFreeAttempt()) return;
      await startStage(stageId, roomMeta);
      return;
    }

    let restartAttemptId = "";
    if (Game.remoteAttemptId && !Game.remoteFinalized && !Game.remoteFinishStatus) {
      restartAttemptId = Game.remoteAttemptId;
      Game.remoteFinalized = true;
    }

    const started = await startStage(stageId, null, { restartAttemptId });
    if (!started) await returnToHomeMenu();
  } finally {
    hidePlayLoading();
  }
}

document.getElementById(
  "btnRestartGame"
).addEventListener(
  "click",
  restartCurrentStage
);

document.getElementById(
  "btnPauseRestart"
).addEventListener(
  "click",
  restartCurrentStage
);

// ============================================================
// 21. RETURN TO HOME MENU
// ============================================================

async function returnToHomeMenu() {
  if (freeExitPending || freeStartPending) return;

  closePlayOverlays();

  if (

    Game.remoteAttemptId &&

    !Game.remoteFinalized

  ) {

    if (!Game.remoteFinishStatus) {

      if (Game.playMode === "FREE") {
        cancelFreeAttemptInBackground();
      } else if (!await cancelCurrentFreeAttempt()) {
        return;
      }
    }

    if (!Game.remoteFinalized) {
      showPlayLoading("กำลังบันทึกผล...");
      const saved = await finishFreeSync(Game.remoteFinishStatus);
      hidePlayLoading();
      if (!saved) return;
    }
  }

  clearPlayCheckpoint();
  if (typeof rememberPlace === "function") rememberPlace({ kind: "menu" });

  engineGeneration++;

  stopRoomSessionWatch();

  if (engineCountdown) {

    clearInterval(engineCountdown);
  }

  engineCountdown = null;

  document.getElementById(
    "countdownOverlay"
  ).classList.add("hidden");

  document.getElementById(
    "quizModal"
  ).classList.add("hidden");

  Game.remoteAttemptId = null;

  Game.remoteOwnerUid = null;

  Game.keys.jumpHeld = false;

  Game.state = "MENU";

  Game.keys.left = false;

  Game.keys.right = false;

  document.getElementById(
    "hudOverlay"
  ).classList.add("hidden");

  document.getElementById(
    "roomLobbyModal"
  ).classList.add("hidden");

  document.getElementById(
    "pauseModal"
  ).classList.add("hidden");

  document.getElementById(
    "gameOverModal"
  ).classList.add("hidden");

  document.getElementById(
    "reviewModal"
  ).classList.add("hidden");

  document.getElementById(
    "victoryModal"
  ).classList.add("hidden");

  document.getElementById(
    "angryOwlModal"
  ).classList.add("hidden");

  document.getElementById(
    "startScreen"
  ).classList.remove("hidden");

  updateTouchControlsVisibility();

  populateStartStageDropdown();

  validateStartInputs();
}

// ============================================================
// 22. HOME BUTTONS
// ============================================================

document.getElementById(
  "btnPauseHome"
).addEventListener(
  "click",
  returnToHomeMenu
);

document.getElementById(
  "btnGameOverHome"
).addEventListener(
  "click",
  returnToHomeMenu
);

document.getElementById(
  "btnVictoryHome"
).addEventListener(
  "click",
  returnToHomeMenu
);

document.getElementById(
  "btnLeaveLobby"
).addEventListener(
  "click",
  returnToHomeMenu
);

// ============================================================
// 23. RETRY GAME
// ============================================================

document.getElementById(
  "btnGameOverRetry"
).addEventListener(
  "click",
  () => {

    document.getElementById(
      "btnRestartGame"
    ).click();
  }
);

// ============================================================
// 24. NEXT STAGE
// ============================================================

document.getElementById(
  "btnVictoryNextStage"
).addEventListener(
  "click",
  e => {

    const nextId =
      e.currentTarget.dataset.nextStageId;

    if (nextId) {

      startStage(nextId);
    }
  }
);

// ============================================================
// 25. ANGRY OWL DIALOG
// ============================================================

document.getElementById(
  "btnCloseAngryOwl"
).addEventListener(
  "click",
  () => {

    document.getElementById(
      "angryOwlModal"
    ).classList.add("hidden");

    Game.state = "PLAYING";
  }
);

// ============================================================
// 26. REMOTE ROOM CONFIGURATION
// ============================================================

// เปิดใช้งานหลังจาก quiz.js และ leaderboard.js
// รองรับ Remote Room Actions เรียบร้อยแล้ว


/* V10.1 - Remote Room Readiness */

Object.defineProperty(window, "questRemoteRoomReady", {
  configurable: true,

  get() {
    return window.questRemoteQuizReady === true &&
      window.questRemoteLeaderboardReady === true &&
      typeof window.getCurrentPlayer === "function" &&
      typeof postGameAPI === "function" &&
      typeof startStage === "function" &&
      typeof startSynchronizedCountdown === "function" &&
      typeof submitQuizAnswer === "function" &&
      typeof finishFreeSync === "function";
  }
});


// ============================================================
// END OF GAME-ENGINE.JS
// ============================================================