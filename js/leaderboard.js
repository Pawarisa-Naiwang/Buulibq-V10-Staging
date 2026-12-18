
"use strict";

// ============================================================
// BUU LIBRARY QUEST — LEADERBOARD
// Version 2.0.0
// Google Account / Apps Script Backend
// ============================================================

// ============================================================
// 1. CONFIGURATION
// ============================================================

const LEADERBOARD_LIMIT = 10;

let selectedReviewRating = 5;

let reviewSubmitting = false;

let victoryProcessing = false;

let victoryRequestId = 0;

let standaloneRequestId = 0;

let victoryFinalTime = 0;

let leaderboardRooms = new Map();

// ============================================================
// 2. DOM HELPERS
// ============================================================

function lbElement(id) {
  return document.getElementById(id);
}

function lbSetText(id, value) {

  const element = lbElement(id);

  if (element) {

    element.textContent =
      String(value ?? "");
  }
}

function lbSetHidden(id, hidden) {

  const element = lbElement(id);

  if (element) {

    element.classList.toggle(
      "hidden",
      Boolean(hidden)
    );
  }
}

function lbNumber(value, fallback = 0) {

  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : fallback;
}

function lbFormatTime(seconds) {

  const raw = Math.max(0, Math.floor(lbNumber(seconds)));
  const total = raw > 86400 && raw / 1000 <= 86400 ? Math.floor(raw / 1000) : raw;

  const minutes = Math.floor(total / 60);

  const remaining = total % 60;

  return (

    String(minutes).padStart(2, "0") +

    ":" +

    String(remaining).padStart(2, "0")
  );
}

// ============================================================
// 3. TABLE MESSAGE
// ============================================================

function renderLeaderboardMessage(
  tbody,
  message,
  columns = 4
) {

  if (!tbody) {
    return;
  }

  tbody.replaceChildren();

  const row =
    document.createElement("tr");

  const cell =
    document.createElement("td");

  cell.colSpan = columns;

  cell.className =
    "py-6 text-center text-slate-400 font-semibold";

  cell.textContent =
    String(message || "");

  row.appendChild(cell);

  tbody.appendChild(row);
}

// ============================================================
// 4. SAFE TABLE CELL
// ============================================================

function createLeaderboardCell(
  value,
  className = ""
) {

  const cell =
    document.createElement("td");

  cell.className = className;

  cell.textContent =
    String(value ?? "");

  return cell;
}

// ============================================================
// 5. NORMALIZE LEADERBOARD RECORD
// ============================================================

function normalizeLeaderboardRecord(raw) {

  if (!raw || typeof raw !== "object") {
    return null;
  }

  return {

    rank:
      lbNumber(raw.rank),

    leaderboardId:
      String(raw.leaderboard_id || ""),

    attemptId:
      String(raw.attempt_id || ""),

    participantId:
      String(raw.participant_id || ""),

    playerName:
      String(raw.player_name || "ผู้เล่น"),

    roomId:
      String(raw.room_id || ""),

    roomName:
      String(raw.room_name || ""),

    stageId:
      String(raw.stage_id || ""),

    stageName:
      String(
        raw.stage_name ||
        raw.stage_id ||
        ""
      ),

    activityType:
      String(
        raw.activity_type || ""
      ).toUpperCase(),

    stars:
      Math.max(
        0,
        lbNumber(raw.score)
      ),

    timeSeconds:
      Math.max(
        0,
        lbNumber(raw.duration)
      ),

    createdAt:
      String(raw.created_at || "")
  };
}

// ============================================================
// 6. FETCH LEADERBOARD FROM APPS SCRIPT
// ============================================================

async function fetchBackendLeaderboard({
  activityType = "",
  stageId = "",
  roomId = "",
  limit = LEADERBOARD_LIMIT
} = {}) {

  const params = {

    limit: Math.max(

      1,

      Math.min(
        500,
        Math.floor(
          lbNumber(limit, LEADERBOARD_LIMIT)
        )
      )
    )
  };

  const type =
    String(activityType || "")
      .toUpperCase();

  if (
    ["FREE", "PRE", "POST"].includes(type)
  ) {

    params.activity_type = type;
  }

  if (stageId && stageId !== "ALL") {

    params.stage_id =
      String(stageId);
  }

  if (type === "FREE") {

    params.room_id = "FREE_PLAY";

  } else if (roomId && roomId !== "ALL") {

    params.room_id =
      String(roomId);
  }

  // callAPI() ใช้ Public GET API
  // Backend จะไม่ส่งรายการที่ถูกซ่อน

  const response =
    await callAPI(
      "getLeaderboard",
      params
    );

  const records =
    response?.data;

  if (!Array.isArray(records)) {

    throw new Error(
      "รูปแบบข้อมูล Leaderboard ไม่ถูกต้อง"
    );
  }

  return records

    .filter(record =>

      record &&

      (
        record.is_visible === true ||

        String(record.is_visible)
          .toUpperCase() === "TRUE"
      )
    )

    .map(normalizeLeaderboardRecord)

    .filter(Boolean);
}

// ============================================================
// 7. GET TOP 10
// ============================================================

async function getFilteredTop10({
  activityType,
  stageId,
  roomId
} = {}) {

  const records =
    await fetchBackendLeaderboard({

      activityType,

      stageId,

      roomId,

      limit: LEADERBOARD_LIMIT
    });

  // Backend จัดอันดับคะแนนมากไปน้อย
  // และเวลาเล่นน้อยไปมากแล้ว

  return records.slice(
    0,
    LEADERBOARD_LIMIT
  );
}

// ============================================================
// 8. RENDER VICTORY LEADERBOARD
// ============================================================

function renderVictoryLeaderboardRows(
  tbodyEl,
  records,
  highlightParticipantId = ""
) {

  if (!tbodyEl) {
    return;
  }

  tbodyEl.replaceChildren();

  if (!records.length) {

    renderLeaderboardMessage(

      tbodyEl,

      "ยังไม่มีสถิติผู้เล่นในหมวดนี้",

      4
    );

    return;
  }

  const medals = [
    "🥇",
    "🥈",
    "🥉"
  ];

  records.forEach((record, index) => {

    // ใช้ Participant ID แทนชื่อเล่น
    // เพื่อไม่ให้ระบุผู้เล่นผิดบัญชี

    const isMe = Boolean(

      highlightParticipantId &&

      String(record.participantId) ===

      String(highlightParticipantId)
    );

    const row =
      document.createElement("tr");

    row.className = isMe

      ? "bg-amber-100/90 text-purple-950 font-extrabold"

      : "text-slate-700";

    row.appendChild(

      createLeaderboardCell(

        medals[index] ||
        `#${index + 1}`,

        "py-2 px-2"
      )
    );

    row.appendChild(

      createLeaderboardCell(

        record.playerName +
        (isMe ? " (คุณ)" : ""),

        "py-2 px-2 truncate max-w-[160px]"
      )
    );

    row.appendChild(

      createLeaderboardCell(

        `⭐ ${record.stars}`,

        "py-2 px-2 text-right text-amber-600 font-extrabold"
      )
    );

    row.appendChild(

      createLeaderboardCell(

        lbFormatTime(record.timeSeconds),

        "py-2 px-2 text-right text-sky-700"
      )
    );

    tbodyEl.appendChild(row);
  });
}

// ============================================================
// 9. REVIEW STARS
// ============================================================

function updateReviewStarsUI(rating) {

  const value = Number(rating);

  if (

    !Number.isInteger(value) ||

    value < 1 ||

    value > 5

  ) {

    return;
  }

  selectedReviewRating = value;

  const labels = {

    1: "1 ดาว — ควรปรับปรุง",

    2: "2 ดาว — พอใช้",

    3: "3 ดาว — ปานกลาง",

    4: "4 ดาว — ดีมาก",

    5: "5 ดาว — ประทับใจมากที่สุด!"
  };

  lbSetText(

    "reviewStarLabel",

    labels[value]
  );

  document.querySelectorAll(
    ".review-star"
  ).forEach(button => {

    const star =
      Number(button.dataset.star);

    button.style.opacity =
      star <= value ? "1" : "0.3";

    button.style.transform =
      star <= value

        ? "scale(1.12)"

        : "scale(0.95)";

    button.setAttribute(

      "aria-pressed",

      String(star <= value)
    );
  });
}

document.querySelectorAll(
  ".review-star"
).forEach(button => {

  button.addEventListener(
    "click",
    () => {

      if (reviewSubmitting) {
        return;
      }

      sound.uiClick();

      updateReviewStarsUI(

        Number(button.dataset.star)
      );
    }
  );
});

// ============================================================
// 10. VERIFY GOOGLE ACCOUNT
// ============================================================

async function verifyLeaderboardAccount() {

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

  if (

    !Game.remoteOwnerUid ||

    String(user.uid) !==

    String(Game.remoteOwnerUid)

  ) {

    throw new Error(
      "บัญชี Google ไม่ตรงกับเจ้าของรอบการเล่น"
    );
  }

  return user;
}

// ============================================================
// 11. NORMALIZE FINAL GAME RESULT
// ============================================================

function normalizeFinalGameResult(raw) {

  if (!raw || typeof raw !== "object") {

    throw new Error(
      "ไม่พบผลการเล่นจาก Backend"
    );
  }

  // รองรับผลที่ส่ง Attempt โดยตรง
  // หรือส่งอยู่ในฟิลด์ attempt

  const attempt =
    raw.attempt &&
    typeof raw.attempt === "object"

      ? raw.attempt

      : raw;

  const attemptId =
    String(attempt.attempt_id || "");

  if (

    !attemptId ||

    attemptId !==
      String(Game.remoteAttemptId)

  ) {

    throw new Error(
      "Attempt ID ของผลการเล่นไม่ตรงกัน"
    );
  }

  if (

    attempt.participant_id &&

    String(attempt.participant_id) !==

    String(Game.participantId)

  ) {

    throw new Error(
      "Participant ID ของผลการเล่นไม่ตรงกัน"
    );
  }

  const status =
    String(
      attempt.attempt_status || ""
    ).toUpperCase();

  if (status !== "COMPLETED") {

    throw new Error(
      "Backend ยังไม่ได้ยืนยันว่ารอบนี้เสร็จสมบูรณ์"
    );
  }

  const rawScore =
    attempt.score;

  const rawDuration =
    attempt.duration;

  if (

    rawScore === undefined ||

    rawScore === null ||

    rawScore === "" ||

    rawDuration === undefined ||

    rawDuration === null ||

    rawDuration === ""

  ) {

    throw new Error(
      "Backend ส่งคะแนนหรือเวลาไม่ครบ"
    );
  }

  const score =
    Number(rawScore);

  const duration =
    Number(rawDuration);

  if (

    !Number.isFinite(score) ||

    !Number.isFinite(duration) ||

    score < 0 ||

    duration < 0

  ) {

    throw new Error(
      "ผลการเล่นจาก Backend ไม่ถูกต้อง"
    );
  }

  return {

    attemptId,

    score,

    duration: Math.floor(duration),

    status
  };
}

// ============================================================
// 12. REVIEW POLICY
// ============================================================

function shouldRequestGameReview() {

  // ค่าเริ่มต้นชั่วคราว
  // จนกว่าจะมี Public API สำหรับ Review Policy
  //
  // FREE : ขอแบบประเมิน
  // PRE  : ไม่ขอแบบประเมิน
  // POST : ขอแบบประเมิน

  return (

    Game.activityType === "FREE" ||

    Game.activityType === "POST"
  );
}

// ============================================================
// 13. OPEN REVIEW MODAL
// ============================================================

function answerChoiceLabel(letter, row) {

  const key = String(letter || "").trim().toUpperCase();

  const names = { A: "ก.", B: "ข.", C: "ค.", D: "ง." };

  const text = row
    ? String(row["option_" + key.toLowerCase()] || "")
    : "";

  if (!names[key]) return "ไม่ได้ตอบ";

  return text ? names[key] + " " + text : names[key];
}

function openAnswerSheet(onContinue) {

  const review = Array.isArray(Game.remoteResult?.answer_review)
    ? Game.remoteResult.answer_review
    : [];

  if (!review.length) {
    onContinue();
    return;
  }

  let modal = document.getElementById("answerSheetModal");

  if (!modal) {

    modal = document.createElement("div");
    modal.id = "answerSheetModal";
    modal.className = "fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-3 bg-purple-950/85 backdrop-blur-md";
    modal.innerHTML =
      '<div class="flex max-h-[88vh] w-full max-w-lg flex-col rounded-3xl border-4 border-amber-300 bg-amber-50 p-4 shadow-2xl">' +
      '<p class="text-center text-xs font-extrabold text-purple-700">ใบตรวจคำตอบ</p>' +
      '<h2 data-title class="text-center text-xl font-extrabold text-purple-950"></h2>' +
      '<p data-note class="mt-1 text-center text-xs font-bold text-purple-800"></p>' +
      '<div data-sheet class="mt-3 flex-1 space-y-2 overflow-y-auto pr-1"></div>' +
      '<button type="button" data-next class="btn-3d mt-3 w-full rounded-2xl bg-purple-700 py-3 font-extrabold text-white">ดูคะแนนรวม</button>' +
      "</div>";
    document.body.appendChild(modal);
  }

  const correctCount = review.filter(item => item.is_correct).length;

  modal.querySelector("[data-title]").textContent =
    "ถูก " + correctCount + " จาก " + review.length + " ข้อ";

  modal.querySelector("[data-note]").textContent =
    Game.activityType === "POST"
      ? "เฉลยแต่ละข้ออยู่ด้านล่าง"
      : "รอบ PRE บอกแค่ถูกหรือผิด เฉลยตัวเลือกจะเปิดเมื่อจบ POST-TEST";

  const sheet = modal.querySelector("[data-sheet]");
  sheet.replaceChildren();

  review.forEach(item => {

    const card = document.createElement("article");
    card.className = item.is_correct
      ? "rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3"
      : "rounded-2xl border-2 border-rose-300 bg-rose-50 p-3";

    const title = document.createElement("p");
    title.className = "text-xs font-extrabold";
    title.textContent = "ข้อ " + item.question_number +
      (item.is_correct ? " • ถูก" : " • ผิด");
    card.appendChild(title);

    const question = document.createElement("p");
    question.className = "mt-1 text-sm font-bold text-slate-900";
    question.textContent = String(item.question_text || "");
    card.appendChild(question);

    const picked = document.createElement("p");
    picked.className = "mt-1 text-xs font-semibold text-slate-700";
    picked.textContent = "คุณเลือก " + answerChoiceLabel(item.selected_answer, item);
    card.appendChild(picked);

    if (item.correct_answer) {

      const key = document.createElement("p");
      key.className = "mt-1 text-xs font-extrabold text-purple-900";
      key.textContent = "เฉลย " + answerChoiceLabel(item.correct_answer, item);
      card.appendChild(key);
    }

    if (item.explanation) {

      const note = document.createElement("p");
      note.className = "mt-1 text-xs font-semibold text-slate-600";
      note.textContent = String(item.explanation);
      card.appendChild(note);
    }

    sheet.appendChild(card);
  });

  modal.querySelector("[data-next]").onclick = () => {
    modal.classList.add("hidden");
    onContinue();
  };

  modal.classList.remove("hidden");
  updateTouchControlsVisibility();
}

function openBackendReviewModal() {

  Game.state = "REVIEW";

  updateReviewStarsUI(5);
  lbSetHidden("btnSkipReview", true);

  const comment =
    lbElement("reviewCommentInput");

  if (comment) {

    comment.value = "";

    comment.maxLength = 1000;
  }

  lbSetHidden(
    "reviewErrorMsg",
    true
  );

  lbSetHidden(
    "reviewModal",
    false
  );

  updateTouchControlsVisibility();
}

// ============================================================
// 14. STAGE CLEARED
// ============================================================

async function handleStageCleared() {

  if (

    victoryProcessing ||

    Game.state !== "PLAYING"

  ) {

    return;
  }

  if (!Game.remoteAttemptId) {

    alert(
      "ไม่พบรอบการเล่นจาก Backend"
    );

    return;
  }

  if (

    Game.level?.questionBooks.some(
      book => !book.collected
    )

  ) {

    showGameToast(

      "กรุณาตอบคำถามให้ครบทุกข้อ",

      "hurt"
    );

    return;
  }

  victoryProcessing = true;

  // หยุดการเคลื่อนไหว
  // ระหว่างบันทึกผล

  Game.state = "SAVING";

  Game.keys.left = false;

  Game.keys.right = false;

  Game.keys.jumpHeld = false;

  Game.player.vx = 0;

  const attemptId =
    Game.remoteAttemptId;

  updateTouchControlsVisibility();

  showGameToast(

    "กำลังบันทึกผลการเล่น...",

    "info",

    10000
  );

  try {

    await verifyLeaderboardAccount();

    // ต้องรอ Backend ยืนยันก่อนแสดง Victory

    const saved =
      await finishFreeSync(
        "COMPLETED",
        { silent: true }
      );

    if (!saved || !Game.remoteFinalized) {

      throw new Error(
        "ยังบันทึกผลการเล่นไม่สำเร็จ"
      );
    }

    if (
      attemptId !== Game.remoteAttemptId
    ) {

      return;
    }

    await verifyLeaderboardAccount();

    if (
      attemptId !== Game.remoteAttemptId
    ) {

      return;
    }

    const finalResult =
      normalizeFinalGameResult(
        Game.remoteResult
      );

    // ใช้คะแนนและเวลาจาก Backend

    Game.stars =
      finalResult.score;

    victoryFinalTime =
      finalResult.duration;

    Game.elapsedTime =
      finalResult.duration;

    if (Game.level?.goalDesk) {

      Game.level.goalDesk.owlHappy =
        true;
    }

    Game.player.emotion =
      "happy";

    Game.player.anim =
      "happy";

    sound.victory();

    spawnFireworks(

      Game.player.x + 24,

      Game.player.y - 40,

      75
    );

    updateHUD();

    // ไม่บันทึก Attempt ซ้ำใน Local Store
    // ไม่สร้าง Leaderboard ID เอง
    // ไม่สร้าง Session ID เอง

    const afterAnswerSheet = async () => {

      if (shouldRequestGameReview()) {

        openBackendReviewModal();

      } else {

        await showVictorySummaryModal(
          victoryFinalTime
        );
      }
    };

    openAnswerSheet(afterAnswerSheet);

  } catch (error) {

    console.error(

      "[LEADERBOARD] Complete game failed:",

      error?.message
    );

    if (
      attemptId === Game.remoteAttemptId
    ) {

      if (Game.level?.goalDesk && Game.player) {

        Game.player.x =
          Game.level.goalDesk.x -
          Game.player.w -
          28;

        Game.player.vx = 0;

        Game.player.vy = 0;
      }

      Game.state = "PAUSED";

      lbSetHidden(
        "pauseModal",
        false
      );

      lbSetText(
        "btnPauseToggle",
        "▶️"
      );

      lbSetText(
        "pauseHint",
        "ยังบันทึกผลไม่สำเร็จ กรุณากดเล่นต่อ แล้วเดินไปที่เคาน์เตอร์อีกครั้ง"
      );

      showGameToast(

        "บันทึกผลไม่สำเร็จ กดเล่นต่อแล้วเดินไปที่เคาน์เตอร์อีกครั้ง",

        "hurt",

        5000
      );

      updateTouchControlsVisibility();
    }

  } finally {

    victoryProcessing = false;
  }
}

// ============================================================
// 15. REVIEW ERROR
// ============================================================

function showReviewError(message) {

  lbSetText(

    "reviewErrorMsg",

    message
  );

  lbSetHidden(

    "reviewErrorMsg",

    false
  );
}

// ============================================================
// 16. LOCK REVIEW CONTROLS
// ============================================================

function setReviewBusy(busy) {

  const value = Boolean(busy);

  const button =
    lbElement("btnSubmitReview");

  const comment =
    lbElement("reviewCommentInput");

  if (button) {

    if (!button.dataset.originalLabel) {

      button.dataset.originalLabel =
        button.textContent;
    }

    button.disabled = value;

    button.textContent = value

      ? "กำลังบันทึกแบบประเมิน..."

      : button.dataset.originalLabel;
  }

  if (comment) {

    comment.disabled = value;
  }

  document.querySelectorAll(
    ".review-star"
  ).forEach(star => {

    star.disabled = value;
  });
}

// ============================================================
// 17. SUBMIT REVIEW TO APPS SCRIPT
// ============================================================

async function submitBackendReview() {

  if (

    reviewSubmitting ||

    Game.state !== "REVIEW"

  ) {

    return;
  }

  if (!Game.remoteFinalized) {

    showReviewError(
      "กรุณาบันทึกผลการเล่นให้สำเร็จก่อน"
    );

    return;
  }

  const comment =
    String(

      lbElement("reviewCommentInput")
        ?.value || ""

    ).trim();

  const rating =
    Number(selectedReviewRating);

  if (

    !Number.isInteger(rating) ||

    rating < 1 ||

    rating > 5

  ) {

    showReviewError(
      "กรุณาเลือกคะแนนความพึงพอใจ 1–5 ดาว"
    );

    return;
  }

  if (comment.length > 1000) {

    showReviewError(
      "ความคิดเห็นต้องไม่เกิน 1,000 ตัวอักษร"
    );

    return;
  }

  if (!Game.participantId) {

    showReviewError(
      "ไม่พบ Participant ID"
    );

    return;
  }

  if (

    Game.playMode === "ROOM" &&

    (
      !Game.roomId ||
      !Game.remoteAttemptId
    )

  ) {

    showReviewError(
      "ข้อมูลห้องกิจกรรมไม่ครบถ้วน"
    );

    lbSetHidden("btnSkipReview", false);
    return;
  }

  const attemptId =
    Game.remoteAttemptId;

  reviewSubmitting = true;

  setReviewBusy(true);

  lbSetHidden(
    "reviewErrorMsg",
    true
  );

  try {

    await verifyLeaderboardAccount();

    const result =
      await postGameAPI(

        "submitReview",

        {

          participant_id:
            Game.participantId,

          room_id:
            Game.roomId || "FREE_PLAY",

          session_id:
            Game.sessionId || "",

          attempt_id:
            Game.remoteAttemptId,

          rating,

          comment
        }
      );

    if (!result) {

      throw new Error(
        "Backend ไม่ได้ส่งผลการบันทึกกลับมา"
      );
    }

    if (

      attemptId !== Game.remoteAttemptId ||

      Game.state !== "REVIEW"

    ) {

      return;
    }

    // API already verifies the account before and after the request.
    await showVictorySummaryModal(
      victoryFinalTime
    );

  } catch (error) {

    console.error(

      "[REVIEW] Submit failed:",

      error?.message
    );

    if (attemptId !== Game.remoteAttemptId || Game.state !== "REVIEW") return;
    if (Game.playMode === "ROOM" && Game.activityType === "POST") lbSetHidden("btnSkipReview", false);
    showReviewError(

      "บันทึกแบบประเมินไม่สำเร็จ: " +

      (error?.message || "กรุณาลองใหม่")
    );

  } finally {

    reviewSubmitting = false;

    setReviewBusy(false);
  }
}

lbElement("btnSkipReview")?.addEventListener("click", async () => {
  if (reviewSubmitting || Game.state !== "REVIEW" || !Game.remoteFinalized || Game.playMode !== "ROOM" || Game.activityType !== "POST") return;
  if (!confirm("ไปดูคะแนนโดยไม่ยืนยันการบันทึกแบบประเมิน?")) return;
  try { await showVictorySummaryModal(victoryFinalTime); } catch (error) { showReviewError(error.message); }
});

lbElement(
  "btnSubmitReview"
)?.addEventListener(

  "click",

  submitBackendReview
);

// ============================================================
// 18. LOAD ACTIVE STAGES
// ============================================================

async function loadLeaderboardStages() {

  const data =
    await fetchStages();

  const stages = Array.isArray(data)

    ? data

    : data?.stages;

  if (!Array.isArray(stages)) {

    throw new Error(
      "ข้อมูลด่านจาก Backend ไม่ถูกต้อง"
    );
  }

  return stages.filter(stage =>

    stage?.stage_id &&

    (
      !stage.status ||

      String(stage.status)
        .toUpperCase() === "ACTIVE"
    )
  );
}

// ============================================================
// 19. NEXT STAGE BUTTON
// ============================================================

async function updateVictoryNextStage(
  requestId
) {

  const nextButton =
    lbElement("btnVictoryNextStage");

  if (!nextButton) {
    return;
  }

  nextButton.classList.add("hidden");

  delete nextButton.dataset.nextStageId;

  if (Game.playMode !== "FREE") {
    return;
  }

  try {

    const stages =
      await loadLeaderboardStages();

    if (

      requestId !== victoryRequestId ||

      Game.state !== "VICTORY"

    ) {

      return;
    }

    const currentStageId =
      String(Game.stage?.id || "");

    const currentIndex =
      stages.findIndex(stage =>

        String(stage.stage_id) ===
        currentStageId
      );

    if (

      currentIndex >= 0 &&

      currentIndex < stages.length - 1

    ) {

      nextButton.dataset.nextStageId =

        String(

          stages[currentIndex + 1].stage_id
        );

      nextButton.classList.remove(
        "hidden"
      );
    }

  } catch (error) {

    console.warn(

      "[LEADERBOARD] Next stage unavailable:",

      error?.message
    );
  }
}

// ============================================================
// 20. VICTORY SUMMARY
// ============================================================

async function showVictorySummaryModal(
  finalTime
) {

  if (!Game.remoteFinalized) {

    alert(
      "ยังไม่ได้บันทึกผลการเล่น"
    );

    return;
  }

  const finalResult =
    normalizeFinalGameResult(
      Game.remoteResult
    );

  const requestId =
    ++victoryRequestId;

  const attemptId =
    Game.remoteAttemptId;

  Game.state = "VICTORY";

  Game.stars =
    finalResult.score;

  victoryFinalTime =
    finalResult.duration;

  lbSetText(

    "victoryStageTitle",

    Game.stage?.name || "-"
  );

  const typeLabel =

    Game.activityType === "FREE"

      ? "โหมดเล่นอิสระ (Free Play)"

      : `ห้องอบรม (${Game.activityType}-TEST)`;

  lbSetText(

    "victoryPlayerSubtitle",

    `ผู้พิชิต: ${Game.playerName} • ${typeLabel}`
  );

  const heading = lbElement("victoryLeaderboardHeading");
  if (heading) {
    heading.textContent = Game.playMode === "ROOM"
      ? "อันดับห้องนี้"
      : "🏆 อันดับผู้เล่นสูงสุด (Top 10)";
  }

  if (Game.playMode === "ROOM" && Game.roomId && Game.participantId) {
    void fetchPlayerProgress({
      room_id: Game.roomId,
      participant_id: Game.participantId
    }).then(progress => {
      if (requestId !== victoryRequestId) return;
      const pre = Number(progress?.pre_percent);
      const post = Number(progress?.post_percent);
      const diff = Number(progress?.percent_diff);
      if (!Number.isFinite(pre) && !Number.isFinite(post)) return;
      const preText = Number.isFinite(pre) ? pre.toFixed(2) + "%" : "-";
      const postText = Number.isFinite(post) ? post.toFixed(2) + "%" : "-";
      const diffText = Number.isFinite(diff)
        ? (diff > 0 ? "+" : "") + diff.toFixed(2) + " จุดเปอร์เซ็นต์"
        : "-";
      const levelText = progress?.post_level ? " • ระดับ " + progress.post_level : "";
      lbSetText(
        "victoryPlayerSubtitle",
        `ผู้พิชิต: ${Game.playerName} • ${typeLabel} • PRE ${preText} / POST ${postText} • ผลต่าง ${diffText}${levelText}`
      );
    }).catch(() => {});
  }

  lbSetText(

    "victoryStars",

    finalResult.score
  );

  lbSetText(

    "victoryTime",

    lbFormatTime(
      finalResult.duration
    )
  );

  lbSetHidden(
    "reviewModal",
    true
  );

  lbSetHidden(
    "victoryModal",
    false
  );

  lbSetHidden(
    "btnVictoryNextStage",
    true
  );

  updateTouchControlsVisibility();

  const tbody =
    lbElement("victoryLeaderboardBody");

  renderLeaderboardMessage(

    tbody,

    "กำลังโหลดอันดับจากฐานข้อมูล...",

    4
  );

  // โหลดอันดับและด่านถัดไปแยกกัน

  void updateVictoryNextStage(
    requestId
  );

  try {

    const records =
      await getFilteredTop10({

        activityType:
          Game.activityType,

        stageId:
          Game.stage?.id,

        roomId:
          Game.roomId || "FREE_PLAY"
      });

    if (

      requestId !== victoryRequestId ||

      attemptId !== Game.remoteAttemptId ||

      Game.state !== "VICTORY"

    ) {

      return;
    }

    renderVictoryLeaderboardRows(

      tbody,

      records,

      Game.participantId
    );

  } catch (error) {

    if (
      requestId !== victoryRequestId
    ) {

      return;
    }

    renderLeaderboardMessage(

      tbody,

      "โหลดอันดับไม่สำเร็จ แต่ผลการเล่นถูกบันทึกแล้ว",

      4
    );

    console.warn(

      "[LEADERBOARD] Load victory ranking failed:",

      error?.message
    );
  }
}

// ============================================================
// 21. RENDER STANDALONE LEADERBOARD
// ============================================================

function renderStandaloneLeaderboardRows(
  tbody,
  records
) {

  if (!tbody) {
    return;
  }

  tbody.replaceChildren();

  if (!records.length) {

    renderLeaderboardMessage(

      tbody,

      "ยังไม่มีข้อมูลอันดับในหมวดนี้",

      5
    );

    return;
  }

  const medals = [
    "🥇",
    "🥈",
    "🥉"
  ];

  records.forEach((record, index) => {

    const row =
      document.createElement("tr");

    row.className =
      "text-slate-700";

    row.appendChild(

      createLeaderboardCell(

        medals[index] ||
        `#${index + 1}`,

        "py-2 px-2"
      )
    );

    row.appendChild(

      createLeaderboardCell(

        record.playerName,

        "py-2 px-2 font-bold text-purple-950"
      )
    );

    row.appendChild(

      createLeaderboardCell(

        record.stageName,

        "py-2 px-2 text-xs text-slate-500 truncate max-w-[140px]"
      )
    );

    row.appendChild(

      createLeaderboardCell(

        `⭐ ${record.stars}`,

        "py-2 px-2 text-right text-amber-600 font-extrabold"
      )
    );

    row.appendChild(

      createLeaderboardCell(

        lbFormatTime(
          record.timeSeconds
        ),

        "py-2 px-2 text-right text-sky-700"
      )
    );

    tbody.appendChild(row);
  });
}

// ============================================================
// 22. REFRESH STANDALONE LEADERBOARD
// ============================================================

async function refreshStandaloneLeaderboard() {

  const requestId =
    ++standaloneRequestId;

  const typeSelect =
    lbElement("lbFilterType");

  const roomSelect =
    lbElement("lbFilterRoom");

  const stageSelect =
    lbElement("lbFilterStage");

  const tbody =
    lbElement("standaloneLbBody");

  if (

    !typeSelect ||

    !roomSelect ||

    !stageSelect ||

    !tbody

  ) {

    return;
  }

  const activityType =
    typeSelect.value;

  lbSetHidden(

    "lbRoomFilterWrap",

    activityType === "FREE"
  );

  renderLeaderboardMessage(

    tbody,

    "กำลังโหลดอันดับ...",

    5
  );

  try {

    const records =
      await getFilteredTop10({

        activityType,

        stageId:
          stageSelect.value,

        roomId:

          activityType === "FREE"

            ? "FREE_PLAY"

            : roomSelect.value
      });

    if (
      requestId !== standaloneRequestId
    ) {

      return;
    }

    renderStandaloneLeaderboardRows(

      tbody,

      records
    );

  } catch (error) {

    if (
      requestId !== standaloneRequestId
    ) {

      return;
    }

    renderLeaderboardMessage(

      tbody,

      "โหลดอันดับไม่สำเร็จ กรุณาลองใหม่",

      5
    );

    console.error(

      "[LEADERBOARD] Refresh failed:",

      error?.message
    );
  }
}

// ============================================================
// 23. POPULATE STAGE FILTER
// ============================================================

async function populateLeaderboardStageFilter() {

  const select =
    lbElement("lbFilterStage");

  if (!select) {
    return;
  }

  const previous =
    select.value;

  const stages =
    await loadLeaderboardStages();

  select.replaceChildren(

    new Option(
      "ทุกด่าน (All Stages)",
      "ALL"
    )
  );

  stages.forEach(stage => {

    select.appendChild(

      new Option(

        String(
          stage.stage_name ||
          stage.stage_id
        ),

        String(stage.stage_id)
      )
    );
  });

  if (

    Array.from(select.options)
      .some(option =>

        option.value === previous
      )

  ) {

    select.value = previous;
  }
}

// ============================================================
// 24. POPULATE ROOM FILTER
// ============================================================

async function populateLeaderboardRoomFilter() {

  const select =
    lbElement("lbFilterRoom");

  if (!select) {
    return;
  }

  const previous =
    select.value;

  leaderboardRooms = new Map();

  // ไม่มี Public getRooms ใน API ปัจจุบัน
  //
  // จึงใช้เฉพาะข้อมูลห้องที่ปรากฏ
  // ใน Public Leaderboard
  //
  // ไม่เปิดเผย PIN ของห้อง

  const results =
    await Promise.all([

      fetchBackendLeaderboard({

        activityType: "PRE",

        limit: 500
      }),

      fetchBackendLeaderboard({

        activityType: "POST",

        limit: 500
      })
    ]);

  results.flat().forEach(record => {

    if (

      record.roomId &&

      record.roomId !== "FREE_PLAY"

    ) {

      leaderboardRooms.set(

        record.roomId,

        record.roomName ||
        record.roomId
      );
    }
  });

  select.replaceChildren(

    new Option(

      "ทุกห้องอบรม",

      "ALL"
    )
  );

  leaderboardRooms.forEach(
    (roomName, roomId) => {

      select.appendChild(

        new Option(
          roomName,
          roomId
        )
      );
    }
  );

  if (
    leaderboardRooms.has(previous)
  ) {

    select.value = previous;
  }
}

// ============================================================
// 25. OPEN STANDALONE LEADERBOARD
// ============================================================

async function openStandaloneLeaderboard() {

  const modal =
    lbElement(
      "standaloneLeaderboardModal"
    );

  if (!modal) {
    return;
  }

  modal.classList.remove("hidden");

  const requestId =
    ++standaloneRequestId;

  const tbody =
    lbElement("standaloneLbBody");

  renderLeaderboardMessage(

    tbody,

    "กำลังเชื่อมต่อฐานข้อมูลกลาง...",

    5
  );

  const results =
    await Promise.allSettled([

      populateLeaderboardStageFilter(),

      populateLeaderboardRoomFilter()
    ]);

  if (
    requestId !== standaloneRequestId
  ) {

    return;
  }

  results.forEach(result => {

    if (result.status === "rejected") {

      console.warn(

        "[LEADERBOARD] Filter unavailable:",

        result.reason?.message
      );
    }
  });

  await refreshStandaloneLeaderboard();
}

lbElement(
  "btnLeaderboardStart"
)?.addEventListener(

  "click",

  openStandaloneLeaderboard
);

// ============================================================
// 26. FILTER EVENTS
// ============================================================

[
  "lbFilterType",
  "lbFilterRoom",
  "lbFilterStage"
].forEach(id => {

  lbElement(id)?.addEventListener(

    "change",

    refreshStandaloneLeaderboard
  );
});

// ============================================================
// 27. CLOSE STANDALONE LEADERBOARD
// ============================================================

lbElement(
  "btnCloseStandaloneLb"
)?.addEventListener(

  "click",

  () => {

    standaloneRequestId++;

    lbSetHidden(

      "standaloneLeaderboardModal",

      true
    );
  }
);

// ============================================================
// 28. PLAYER HISTORY API
// ============================================================

async function loadBackendPlayerHistory(
  filters = {}
) {

  const user =
    await window.getCurrentPlayer();

  if (!user?.uid) {

    throw new Error(
      "กรุณาเข้าสู่ระบบด้วย Google"
    );
  }

  const params = {};

  // ไม่รับ account_id หรือ firebase_uid
  // จากผู้ใช้เพื่อระบุเจ้าของประวัติ
  //
  // API.gs จะตรวจสอบเจ้าของจาก Token

  if (filters.stageId) {

    params.stage_id =
      String(filters.stageId);
  }

  if (filters.roomId) {

    params.room_id =
      String(filters.roomId);
  }

  if (

    ["FREE", "PRE", "POST"].includes(
      filters.activityType
    )

  ) {

    params.activity_type =
      filters.activityType;
  }

  if (filters.limit) {

    params.limit = Math.max(

      1,

      Math.min(
        100,
        Math.floor(
          lbNumber(filters.limit, 50)
        )
      )
    );
  }

  const result =
    await postGameAPI(

      "getPlayerHistory",

      params
    );

  const latestUser =
    await window.getCurrentPlayer();

  if (
    latestUser?.uid !== user.uid
  ) {

    throw new Error(
      "บัญชีมีการเปลี่ยนแปลง"
    );
  }

  return result;
}

// ============================================================
// 29. AUTHENTICATION CHANGED
// ============================================================

window.addEventListener(

  "player-auth-changed",

  event => {

    const detail =
      event.detail || {};

    const changed =

      !detail.loggedIn ||

      (
        Game.remoteOwnerUid &&

        String(detail.uid || "") !==

        String(Game.remoteOwnerUid)
      );

    if (!changed) {
      return;
    }

    victoryRequestId++;

    standaloneRequestId++;

    if (

      ["REVIEW", "VICTORY", "SAVING"]
        .includes(Game.state)

    ) {

      lbSetHidden(
        "reviewModal",
        true
      );

      lbSetHidden(
        "victoryModal",
        true
      );

      Game.state = "PAUSED";

      lbSetHidden(
        "pauseModal",
        false
      );

      updateTouchControlsVisibility();
    }
  }
);

// ============================================================
// 30. EXPORT PUBLIC FUNCTIONS
// ============================================================

window.loadBackendPlayerHistory =
  loadBackendPlayerHistory;

window.fetchBackendLeaderboard =
  fetchBackendLeaderboard;

window.questRemoteLeaderboardReady =
  true;

// Room Code ยังไม่เปิดใช้งาน
// จนกว่าจะตรวจสอบ Backend และ Store ครบ

console.info(

  "[BUU Library Quest] Leaderboard v2.0.0 Ready"
);

// ============================================================
// END OF LEADERBOARD.JS
// ============================================================
