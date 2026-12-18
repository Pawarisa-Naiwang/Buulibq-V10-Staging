
"use strict";

// ============================================================
// BUU LIBRARY QUEST — QUIZ
// Version 2.0.0
// Google Account / Apps Script Backend
// ============================================================

// ============================================================
// 1. QUIZ CONFIGURATION
// ============================================================

const QUIZ_ANSWER_KEYS = Object.freeze([
  "A",
  "B",
  "C",
  "D"
]);

const QUIZ_ANSWER_LABELS = Object.freeze([
  "ก.",
  "ข.",
  "ค.",
  "ง."
]);

let quizSubmitting = false;

let quizGeneration = 0;

// ============================================================
// 2. DOM HELPERS
// ============================================================

function quizElement(id) {

  return document.getElementById(id);
}

function quizSetText(id, value) {

  const element = quizElement(id);

  if (element) {

    element.textContent =
      String(value ?? "");
  }
}

function quizSetHidden(id, hidden) {

  const element = quizElement(id);

  if (element) {

    element.classList.toggle(
      "hidden",
      Boolean(hidden)
    );
  }
}

function quizGetButtons() {

  return Array.from(
    document.querySelectorAll(
      "#quizOptionsContainer button"
    )
  );
}

function quizDisableOptions(disabled) {

  quizGetButtons().forEach(button => {

    button.disabled =
      Boolean(disabled);
  });
}

function quizDisableContinue(disabled) {

  const button =
    quizElement("btnQuizContinue");

  if (button) {

    button.disabled =
      Boolean(disabled);
  }
}

// ============================================================
// 3. NORMALIZE QUESTION DATA
// ============================================================

function normalizeQuizQuestion(raw) {

  if (!raw || typeof raw !== "object") {

    throw new Error(
      "ไม่พบข้อมูลคำถาม"
    );
  }

  const options =
    Array.isArray(raw.options)

      ? raw.options

      : [
          raw.option_a,
          raw.option_b,
          raw.option_c,
          raw.option_d
        ];

  if (options.length !== 4) {

    throw new Error(
      "คำถามต้องมี 4 ตัวเลือก"
    );
  }

  let correctIndex = -1;

  if (

    raw.correctIndex !== undefined &&

    raw.correctIndex !== null &&

    raw.correctIndex !== ""

  ) {

    correctIndex =
      Number(raw.correctIndex);

  } else if (raw.correct_answer) {

    correctIndex =
      QUIZ_ANSWER_KEYS.indexOf(

        String(raw.correct_answer)
          .trim()
          .toUpperCase()
      );
  }

  const rawScore =
    Number(
      raw.stars ?? raw.score ?? 100
    );

  return {

    id: String(
      raw.id ||
      raw.question_id ||
      ""
    ),

    question: String(
      raw.question ||
      raw.question_text ||
      ""
    ),

    options: options.map(option =>
      String(option ?? "")
    ),

    image: String(
      raw.image ||
      raw.image_url ||
      ""
    ),

    stars:

      Number.isFinite(rawScore) &&
      rawScore >= 0

        ? rawScore

        : 100,

    correctIndex,

    explanation: String(
      raw.explanation || ""
    )
  };
}

// ============================================================
// 4. SAFE IMAGE URL
// ============================================================

function getSafeQuizImage(rawUrl) {

  const value =
    String(rawUrl || "").trim();

  if (!value) {
    return "";
  }

  try {

    const url =
      new URL(
        value,
        window.location.href
      );

    if (

      url.protocol !== "https:" &&

      url.protocol !== "http:"

    ) {

      return "";
    }

    return url.href;

  } catch (_) {

    return "";
  }
}

// ============================================================
// 5. RESET QUIZ RESULT
// ============================================================

function resetQuizResult() {

  const box =
    quizElement("quizResultBox");

  if (box) {

    box.classList.remove(

      "bg-emerald-50",
      "border-emerald-400",
      "text-emerald-950",

      "bg-rose-50",
      "border-rose-400",
      "text-rose-950"
    );

    box.classList.add("hidden");
  }

  quizSetText("quizResultIcon", "");

  quizSetText("quizResultTitle", "");

  quizSetText("quizExplanationText", "");

  quizDisableContinue(true);
}

// ============================================================
// 6. OPEN QUIZ MODAL
// ============================================================

function openQuizModal(
  bookItem,
  isPreview = false
) {

  if (quizSubmitting) {
    return;
  }

  if (!bookItem?.questionData) {

    console.error(
      "[QUIZ] Missing question data"
    );

    return;
  }

  if (!isPreview && bookItem.collected) {
    return;
  }

  let question;

  try {

    question =
      normalizeQuizQuestion(
        bookItem.questionData
      );

  } catch (error) {

    alert(error.message);

    return;
  }

  // ผู้เล่นจริงต้องมี Attempt จาก Backend

  if (

    !isPreview &&

    (
      !Game.remoteAttemptId ||
      !Game.remoteOwnerUid ||
      !question.id
    )

  ) {

    showGameToast(

      "ไม่พบข้อมูลรอบการเล่นจากเซิร์ฟเวอร์",

      "hurt",

      3500
    );

    return;
  }

  quizGeneration++;

  Game.activeQuizBook =
    bookItem;

  Game.isPreviewQuiz =
    Boolean(isPreview);

  if (!isPreview) {

    Game.state = "QUIZ";

    Game.keys.left = false;

    Game.keys.right = false;

    Game.keys.jumpHeld = false;

    sound.bookOpen();
  }

  const total =
    Game.level?.totalQuestions || 0;

  const questionNumber =
    Number(bookItem.index || 0) + 1;

  quizSetText(

    "quizBadge",

    isPreview

      ? "📖 ตัวอย่างคำถาม"

      : `📖 คำถามข้อที่ ${questionNumber}/${total}`
  );

  quizSetHidden(

    "quizPreviewTag",

    !isPreview
  );

  quizSetText(

    "quizStarReward",

    (Game.playMode === "ROOM" || playIsAssessment())
      ? "ห้องอบรม"
      : `+${question.stars}`
  );

  quizSetText(

    "quizQuestionText",

    question.question
  );

  // ==========================================================
  // QUESTION IMAGE
  // ==========================================================

  const imageBox =
    quizElement("quizImageContainer");

  const image =
    quizElement("quizImage");

  const safeImage =
    getSafeQuizImage(
      question.image
    );

  if (image && imageBox) {

    image.onerror = null;

    if (safeImage) {

      image.onerror = () => {

        imageBox.classList.add(
          "hidden"
        );
      };

      image.src = safeImage;

      imageBox.classList.remove(
        "hidden"
      );

    } else {

      image.removeAttribute("src");

      imageBox.classList.add(
        "hidden"
      );
    }
  }

  // ==========================================================
  // QUESTION OPTIONS
  // ==========================================================

  const container =
    quizElement(
      "quizOptionsContainer"
    );

  if (!container) {

    console.error(
      "[QUIZ] Missing options container"
    );

    return;
  }

  container.replaceChildren();

  question.options.forEach(
    (optionText, index) => {

      const button =
        document.createElement("button");

      button.type = "button";

      button.className =

        "btn-3d w-full text-left " +
        "px-4 py-3 rounded-2xl " +
        "bg-white hover:bg-purple-50 " +
        "border-2 border-purple-300 " +
        "font-bold text-sm sm:text-base " +
        "text-purple-950 shadow-sm " +
        "flex items-center gap-3 transition";

      button.dataset.answer =
        QUIZ_ANSWER_KEYS[index];

      const label =
        document.createElement("span");

      label.className =

        "w-8 h-8 rounded-xl " +
        "bg-purple-100 text-purple-800 " +
        "font-extrabold flex items-center " +
        "justify-center shrink-0";

      label.textContent =
        QUIZ_ANSWER_LABELS[index];

      const text =
        document.createElement("span");

      text.className = "flex-1";

      // ป้องกัน HTML Injection

      text.textContent =
        optionText;

      button.appendChild(label);

      button.appendChild(text);

      button.addEventListener(

        "click",

        () => handleQuizAnswer(index)
      );

      container.appendChild(button);
    }
  );

  resetQuizResult();

  quizSetHidden(
    "quizModal",
    false
  );

  if (
    typeof updateTouchControlsVisibility
      === "function"
  ) {

    updateTouchControlsVisibility();
  }
}

// ============================================================
// 7. BUILD ANSWER PAYLOAD
// ============================================================

function buildQuizAnswerPayload(
  questionId,
  selectedIndex
) {

  if (!Game.remoteAttemptId) {

    throw new Error(
      "ไม่พบ Attempt ID"
    );
  }

  if (!Game.participantId) {

    throw new Error(
      "ไม่พบ Participant ID"
    );
  }

  const answer =
    QUIZ_ANSWER_KEYS[selectedIndex];

  if (!answer) {

    throw new Error(
      "ตัวเลือกคำตอบไม่ถูกต้อง"
    );
  }

  const payload = {

    attempt_id:
      Game.remoteAttemptId,

    participant_id:
      Game.participantId,

    room_id:
      Game.roomId || "FREE_PLAY",

    session_id:
      Game.sessionId || "",

    stage_id:
      Game.stage?.id || "",

    session_type:
      Game.activityType || "FREE",

    question_id:
      String(questionId),

    selected_answer:
      answer
  };

  if (Game.playMode === "ROOM") {

    if (

      !Game.roomId ||

      !Game.sessionId ||

      !["PRE", "POST"].includes(
        Game.activityType
      )

    ) {

      throw new Error(
        "ข้อมูลรอบกิจกรรมไม่ครบถ้วน"
      );
    }
  }

  return payload;
}

// ============================================================
// 8. VALIDATE BACKEND ANSWER RESPONSE
// ============================================================

function normalizeQuizAnswerResult(result) {

  if (!result || typeof result !== "object") {

    throw new Error(
      "ไม่ได้รับผลตรวจคำตอบจาก Backend"
    );
  }

  const rawCorrect =
    result.is_correct;

  let isCorrect;

  if (

    rawCorrect === true ||

    String(rawCorrect).toUpperCase()
      === "TRUE"

  ) {

    isCorrect = true;

  } else if (

    rawCorrect === false ||

    String(rawCorrect).toUpperCase()
      === "FALSE"

  ) {

    isCorrect = false;

  } else {

    throw new Error(
      "Backend ส่งสถานะคำตอบไม่ถูกต้อง"
    );
  }

  if (

    result.score_earned === undefined ||

    result.score_earned === null ||

    result.total_score === undefined ||

    result.total_score === null

  ) {

    throw new Error(
      "Backend ไม่ได้ส่งข้อมูลคะแนนกลับมา"
    );
  }

  const scoreEarned =
    Number(result.score_earned);

  const totalScore =
    Number(result.total_score);

  if (

    !Number.isFinite(scoreEarned) ||

    !Number.isFinite(totalScore) ||

    scoreEarned < 0 ||

    totalScore < 0

  ) {

    throw new Error(
      "คะแนนจาก Backend ไม่ถูกต้อง"
    );
  }

  const correctAnswer =
    String(
      result.correct_answer || ""
    ).trim().toUpperCase();

  const correctIndex =
    QUIZ_ANSWER_KEYS.indexOf(
      correctAnswer
    );

  if (correctIndex < 0 && !playIsAssessment()) {

    throw new Error(
      "Backend ส่งเฉลยไม่ถูกต้อง"
    );
  }

  return {

    isCorrect,

    scoreEarned,

    totalScore,

    correctAnswer,

    correctIndex,

    explanation: String(
      result.explanation || ""
    ),

    serverHearts:

      result.hearts_remaining === undefined

        ? null

        : Number(result.hearts_remaining)
  };
}

// ============================================================
// 9. RENDER ANSWER OPTIONS
// ============================================================

function renderQuizAnswerOptions(
  selectedIndex,
  correctIndex
) {

  quizGetButtons().forEach(
    (button, index) => {

      button.disabled = true;

      button.classList.remove(

        "border-purple-300",

        "hover:bg-purple-50",

        "border-emerald-500",

        "bg-emerald-100",

        "text-emerald-950",

        "border-rose-500",

        "bg-rose-100",

        "text-rose-950",

        "border-purple-500",

        "bg-purple-100",

        "text-purple-950",

        "opacity-55"
      );

      if (correctIndex === "kept" && index === selectedIndex) {

        button.classList.add(

          "border-purple-500",

          "bg-purple-100",

          "text-purple-950"
        );

      } else if (index === correctIndex) {

        button.classList.add(

          "border-emerald-500",

          "bg-emerald-100",

          "text-emerald-950"
        );

      } else if (index === selectedIndex) {

        button.classList.add(

          "border-rose-500",

          "bg-rose-100",

          "text-rose-950"
        );

      } else {

        button.classList.add(
          "opacity-55"
        );
      }
    }
  );
}

// ============================================================
// 10. SHOW QUIZ RESULT
// ============================================================

function showQuizAnswerResult({
  isCorrect,
  title,
  explanation
}) {

  const resultBox =
    quizElement("quizResultBox");

  if (resultBox) {

    resultBox.classList.remove(

      "hidden",

      "bg-emerald-50",

      "border-emerald-400",

      "text-emerald-950",

      "bg-rose-50",

      "border-rose-400",

      "text-rose-950",

      "bg-purple-50",

      "border-purple-400",

      "text-purple-950"
    );

    if (isCorrect === true) {

      resultBox.classList.add(

        "bg-emerald-50",

        "border-emerald-400",

        "text-emerald-950"
      );

    } else if (isCorrect === false) {

      resultBox.classList.add(

        "bg-rose-50",

        "border-rose-400",

        "text-rose-950"
      );

    } else {

      resultBox.classList.add(

        "bg-purple-50",

        "border-purple-400",

        "text-purple-950"
      );
    }
  }

  quizSetText(

    "quizResultIcon",

    isCorrect === true ? "🎉" : (isCorrect === false ? "😢" : "📝")
  );

  quizSetText(

    "quizResultTitle",

    title
  );

  quizSetText(

    "quizExplanationText",

    explanation
  );

  quizDisableContinue(false);
}

// ============================================================
// 11. ADMIN PREVIEW
// ============================================================

function handleQuizPreview(
  question,
  selectedIndex
) {

  const correctIndex =
    question.correctIndex;

  if (

    !Number.isInteger(correctIndex) ||

    correctIndex < 0 ||

    correctIndex > 3

  ) {

    alert(
      "คำถามตัวอย่างยังไม่ได้กำหนดเฉลย"
    );

    return;
  }

  const isCorrect =
    selectedIndex === correctIndex;

  const correctLabel =

    QUIZ_ANSWER_LABELS[correctIndex] +

    " " +

    question.options[correctIndex];

  renderQuizAnswerOptions(

    selectedIndex,

    correctIndex
  );

  showQuizAnswerResult({

    isCorrect,

    title:

      isCorrect

        ? "ตัวอย่าง: ตอบถูกต้อง!"

        : "ตัวอย่าง: ตอบผิด",

    explanation:

      Game.activityType === "PRE" ? "" : "เฉลย: " +

      correctLabel +

      (
        question.explanation

          ? "\n" + question.explanation

          : ""
      )
  });

  // Admin Preview ไม่ส่ง API
  // ไม่บันทึกคะแนน
  // ไม่เปลี่ยนพลังชีวิต
}

// ============================================================
// 12. VERIFY CURRENT GOOGLE ACCOUNT
// ============================================================

async function verifyQuizAccount() {

  if (

    typeof window.getCurrentPlayer
      !== "function"

  ) {

    throw new Error(
      "Firebase Authentication ยังไม่พร้อม"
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
// 13. SUBMIT ANSWER TO APPS SCRIPT
// ============================================================

async function submitQuizAnswer(
  question,
  selectedIndex
) {

  await verifyQuizAccount();

  const payload =
    buildQuizAnswerPayload(

      question.id,

      selectedIndex
    );

  let action;

  if (Game.playMode === "ROOM") {

    action = "submitAnswer";

  } else if (Game.playMode === "FREE") {

    action = "submitFreeAnswer";

  } else {

    throw new Error(
      "โหมดการเล่นไม่ถูกต้อง"
    );
  }

  // Firebase Token ถูกแนบโดย postGameAPI()
  // ไม่ส่งเฉลยหรือคะแนนที่คำนวณเอง

  let result;
  const originalAttempt = Game.remoteAttemptId;
  for (let retry = 0; ; retry++) {
    try { result = await postGameAPI(action, payload); break; }
    catch (error) {
      if (action !== "submitAnswer" || retry >= 2 || !/\(Lock Timeout\)/.test(String(error.message))) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * (retry + 1) + Math.random() * 700));
      if (Game.remoteAttemptId !== originalAttempt || Game.playMode !== "ROOM") throw error;
      await verifyQuizAccount();
    }
  }
  return normalizeQuizAnswerResult(
    result
  );
}

let quizSaveTail = Promise.resolve();

function gradeFreePlayAnswer(question, selectedIndex) {

  if (

    Game.playMode !== "FREE" ||

    playIsAssessment() ||

    !Number.isInteger(question.correctIndex) ||

    question.correctIndex < 0 ||

    question.correctIndex > 3

  ) {

    return null;
  }

  const isCorrect =
    selectedIndex === question.correctIndex;

  const pointValue =
    Number(question.stars);

  const scoreEarned = isCorrect

    ? (
        Number.isFinite(pointValue) &&
        pointValue > 0
          ? pointValue
          : 100
      )

    : 0;

  const totalScore =
    (Number(Game.stars) || 0) + scoreEarned;

  const hearts = Math.max(
    0,
    Number(Game.hearts) || 0
  );

  return {

    isCorrect,

    scoreEarned,

    totalScore,

    correctAnswer:
      QUIZ_ANSWER_KEYS[question.correctIndex],

    correctIndex: question.correctIndex,

    explanation: String(
      question.explanation || ""
    ),

    serverHearts: isCorrect
      ? hearts
      : Math.max(0, hearts - 1)
  };
}

async function saveQuizAnswer(question, selectedIndex) {

  try {

    return await submitQuizAnswer(
      question,
      selectedIndex
    );

  } catch (error) {

    const message = String(
      error && error.message || ""
    );

    if (message.includes("ตอบคำถามข้อนี้แล้ว")) {
      return null;
    }

    return submitQuizAnswer(
      question,
      selectedIndex
    );
  }
}

const quizSaveJobs = [];

function pendingFreeAnswerKey() {

  return "buuFreeAns:" + String(
    Game.remoteAttemptId || ""
  );
}

function rememberPendingFreeAnswer(question, selectedIndex) {

  if (!Game.remoteAttemptId) return;

  const one = buildQuizAnswerPayload(
    question.id,
    selectedIndex
  );

  const key = pendingFreeAnswerKey();

  let list = [];

  try {

    list = JSON.parse(
      sessionStorage.getItem(key) || "[]"
    );

  } catch (error) {

    list = [];
  }

  if (
    !list.some(item =>
      String(item.question_id) === String(one.question_id)
    )
  ) {

    list.push({

      question_id: one.question_id,

      selected_answer: one.selected_answer
    });

    sessionStorage.setItem(
      key,
      JSON.stringify(list)
    );
  }
}

function collectPendingFreeAnswers() {

  const map = new Map();

  try {

    const stored = JSON.parse(
      sessionStorage.getItem(pendingFreeAnswerKey()) || "[]"
    );

    stored.forEach(item => {

      const questionId = String(
        item && item.question_id || ""
      ).trim();

      const selected = String(
        item && item.selected_answer || ""
      ).trim().toUpperCase();

      if (questionId && ["A", "B", "C", "D"].includes(selected)) {

        map.set(questionId, selected);
      }
    });

  } catch (error) {

    // คิวในเครื่องอ่านไม่ได้ ก็ใช้คิวที่ยังอยู่ในหน้านี้
  }

  quizSaveJobs.forEach(job => {

    if (job.done) return;

    const one = buildQuizAnswerPayload(
      job.question.id,
      job.selectedIndex
    );

    map.set(
      String(one.question_id),
      String(one.selected_answer).toUpperCase()
    );
  });

  return [...map.entries()].map(
    ([question_id, selected_answer]) => ({

      question_id,

      selected_answer
    })
  );
}

function markPendingFreeAnswersSaved() {

  quizSaveJobs.forEach(job => {

    job.done = true;
  });

  try {

    sessionStorage.removeItem(pendingFreeAnswerKey());

  } catch (error) {

    // ไม่มีที่เก็บในเครื่องก็ไม่ต้องลบ
  }
}

function enqueueQuizSave(question, selectedIndex) {

  const job = {

    question,

    selectedIndex,

    started: false,

    cancelled: false,

    done: false
  };

  if (

    Game.playMode === "FREE" &&

    !playIsAssessment()

  ) {

    job.promise = Promise.resolve();

    quizSaveJobs.push(job);

    rememberPendingFreeAnswer(
      question,
      selectedIndex
    );

    return job.promise;
  }

  job.promise = quizSaveTail
    .catch(() => {})
    .then(async () => {

      if (job.cancelled || job.done) {
        return;
      }

      job.started = true;

      await saveQuizAnswer(
        question,
        selectedIndex
      );

      job.done = true;
    });

  quizSaveTail = job.promise;

  quizSaveJobs.push(job);

  return job.promise;
}

async function saveFreeAnswersBatch(jobs) {

  await verifyQuizAccount();

  const first = buildQuizAnswerPayload(
    jobs[0].question.id,
    jobs[0].selectedIndex
  );

  const chunkSize = 20;

  for (let index = 0; index < jobs.length; index += chunkSize) {

    const chunk = jobs.slice(index, index + chunkSize);

    await postGameAPI("saveFreeAnswers", {

      attempt_id: first.attempt_id,

      participant_id: first.participant_id,

      room_id: "FREE_PLAY",

      session_id: "",

      stage_id: first.stage_id,

      session_type: "FREE",

      answers: chunk.map(job => {

        const one = buildQuizAnswerPayload(
          job.question.id,
          job.selectedIndex
        );

        return {

          question_id: one.question_id,

          selected_answer: one.selected_answer
        };
      })
    });
  }
}

async function flushQuizSaves() {

  const pending = quizSaveJobs.filter(job => !job.done);

  if (!pending.length) {
    return;
  }

  const inFlight = pending.filter(job => job.started);

  const waiting = pending.filter(job => !job.started);

  waiting.forEach(job => {
    job.cancelled = true;
  });

  for (const job of inFlight) {

    try {

      await job.promise;

    } catch (error) {

      await saveQuizAnswer(
        job.question,
        job.selectedIndex
      );

      job.done = true;
    }
  }

  const rest = waiting.filter(job => !job.done);

  if (!rest.length) {
    return;
  }

  if (

    rest.length > 1 &&

    Game.playMode === "FREE" &&

    !playIsAssessment()

  ) {

    try {

      await saveFreeAnswersBatch(rest);

      rest.forEach(job => {
        job.done = true;
      });

      return;

    } catch (error) {

      console.warn(
        "[FREE] batch save failed:",
        error && error.message
      );
    }
  }

  for (const job of rest) {

    if (job.done) {
      continue;
    }

    await saveQuizAnswer(
      job.question,
      job.selectedIndex
    );

    job.done = true;
  }
}


// ============================================================
// 14. HANDLE CORRECT ANSWER
// ============================================================

function applyQuizCorrectAnswer(
  book,
  question,
  result,
  selectedIndex
) {

  book.collected = true;

  book.answeredCorrectly = true;

  book.scoreEarned =
    result.scoreEarned;

  // ใช้คะแนนรวมจาก Backend เท่านั้น

  Game.stars =
    result.totalScore;

  Game.player.emotion =
    "happy";

  Game.player.emotionTimer =
    2.6;

  Game.player.anim =
    "happy";

  sound.correct();

  spawnFireworks(

    Game.player.x +
      Game.player.w / 2,

    Game.player.y - 20,

    48
  );

  renderQuizAnswerOptions(

    selectedIndex,

    playIsAssessment() ? selectedIndex : result.correctIndex
  );

  showQuizAnswerResult({

    isCorrect: true,

    title:

      `ถูกต้อง! รับไปเลย +${result.scoreEarned} ⭐`,

    explanation:

      playIsAssessment() ? "" : (result.explanation || "ยอดเยี่ยมมาก!")
  });

  updateHUD();
}

// ============================================================
// 15. HANDLE WRONG ANSWER
// ============================================================

async function applyQuizWrongAnswer(
  book,
  question,
  result,
  selectedIndex
) {

  book.collected = true;

  book.answeredCorrectly = false;

  book.scoreEarned =
    result.scoreEarned;

  Game.stars =
    result.totalScore;

  // รักษาความเสียหายจากหนอนและการตกหลุม
  // ไม่ให้หัวใจเพิ่มขึ้นจากค่าฝั่ง Backend

  const localHearts =
    Math.max(

      0,

      Number(Game.hearts) - (playIsAssessment() ? 0 : 1)
    );

  const serverHearts =
    result.serverHearts;

  Game.hearts =

    serverHearts !== null &&

    Number.isFinite(serverHearts)

      ? Math.max(

          0,

          Math.min(

            localHearts,

            serverHearts,

            Game.maxHearts
          )
        )

      : localHearts;

  Game.screenShake =
    0.42;

  Game.player.emotion =
    "sad";

  Game.player.emotionTimer =
    2.8;

  Game.player.anim =
    "hurt";

  sound.wrong();

  const correctLabel =

    QUIZ_ANSWER_LABELS[
      result.correctIndex
    ] +

    " " +

    question.options[
      result.correctIndex
    ];

  renderQuizAnswerOptions(

    selectedIndex,

      playIsAssessment() ? -1 : result.correctIndex
  );

  showQuizAnswerResult({

    isCorrect: false,

    title:

      playIsAssessment() ? "ตอบผิด" : "ตอบผิด เสียพลังชีวิต 1 ❤️",

    explanation:

      playIsAssessment() ? "" : "เฉลย: " +

      correctLabel +

      (
        result.explanation

          ? "\n" + result.explanation

          : ""
      )
  });

  updateHUD();

  // ==========================================================
  // GAME OVER
  // ==========================================================

  if (!playIsAssessment() && Game.hearts <= 0) {

    quizSetHidden(

      "quizModal",

      true
    );

    Game.activeQuizBook =
      null;

    Game.isPreviewQuiz =
      false;

    Game.state =
      "GAMEOVER";

    sound.gameOver();

    quizSetHidden(

      "gameOverModal",

      false
    );

    updateTouchControlsVisibility();

    // บันทึกผลด้วย Game Engine

    await finishFreeSync(
      "GAME_OVER"
    );
  }
}

// ============================================================
// 16. HANDLE QUIZ ANSWER
// ============================================================

async function handleQuizAnswer(
  selectedIndex
) {

  const book =
    Game.activeQuizBook;

  if (!book) {
    return;
  }

  if (

    !Number.isInteger(selectedIndex) ||

    selectedIndex < 0 ||

    selectedIndex > 3

  ) {

    return;
  }

  if (

    quizSubmitting ||

    book.sending ||

    book.collected

  ) {

    return;
  }

  let question;

  try {

    question =
      normalizeQuizQuestion(
        book.questionData
      );

  } catch (error) {

    alert(error.message);

    return;
  }

  // ==========================================================
  // ADMIN PREVIEW
  // ==========================================================

  if (Game.isPreviewQuiz) {

    handleQuizPreview(

      question,

      selectedIndex
    );

    return;
  }

  // ==========================================================
  // REAL GAME
  // ==========================================================

  if (Game.state !== "QUIZ") {
    return;
  }

  if (!Game.remoteAttemptId) {

    alert(
      "ไม่พบรอบการเล่นจาก Backend"
    );

    return;
  }

  const generation =
    quizGeneration;

  const attemptId =
    Game.remoteAttemptId;

  quizSubmitting = true;

  book.sending = true;

  quizDisableOptions(true);

  quizDisableContinue(true);

  const localResult =
    gradeFreePlayAnswer(
      question,
      selectedIndex
    );

  if (localResult) {

    sound.uiClick();

    try {

      enqueueQuizSave(
        question,
        selectedIndex
      );

      if (localResult.isCorrect) {

        applyQuizCorrectAnswer(

          book,

          question,

          localResult,

          selectedIndex
        );

      } else {

        await applyQuizWrongAnswer(

          book,

          question,

          localResult,

          selectedIndex
        );
      }

    } finally {

      book.sending = false;

      quizSubmitting = false;
    }

    return;
  }

  if (Game.playMode === "ROOM" || playIsAssessment()) {

    sound.uiClick();

    try {

      rememberPendingFreeAnswer(
        question,
        selectedIndex
      );

      book.collected = true;

      renderQuizAnswerOptions(
        selectedIndex,
        "kept"
      );

      showQuizAnswerResult({

        isCorrect: null,

        title: "ตอบแล้ว ไปต่อได้เลย",

        explanation: "ห้องอบรมจะตรวจคำตอบตอนจบด่าน"
      });

      quizDisableContinue(false);

    } finally {

      book.sending = false;

      quizSubmitting = false;
    }

    return;
  }

  const pending = document.createElement("p");
  pending.setAttribute("role", "status");
  pending.className = "mt-2 text-sm font-bold text-purple-700";
  pending.textContent = "กำลังส่งและตรวจคำตอบ…";
  quizElement("quizOptionsContainer")?.after(pending);
  const started = performance.now();
  sound.uiClick();

  let answerAccepted = false;

  let requestStarted = false;

  try {

    // submitQuizAnswer verifies the current account before sending.
    requestStarted = true;

    const result =
      await submitQuizAnswer(

        question,

        selectedIndex
      );

    answerAccepted = true;

    // ตรวจสอบว่าไม่ได้เปลี่ยนรอบ
    // หรือเปลี่ยนบัญชีระหว่างส่งคำตอบ

    if (

      generation !== quizGeneration ||

      attemptId !== Game.remoteAttemptId ||

      Game.activeQuizBook !== book ||

      Game.state !== "QUIZ"

    ) {

      return;
    }

    await verifyQuizAccount();

    if (

      generation !== quizGeneration ||

      attemptId !== Game.remoteAttemptId ||

      Game.activeQuizBook !== book ||

      Game.state !== "QUIZ"

    ) {

      return;
    }

    // ========================================================
    // BACKEND RESULT
    // ========================================================

    if (result.isCorrect) {

      applyQuizCorrectAnswer(

        book,

        question,

        result,

        selectedIndex
      );

    } else {

      await applyQuizWrongAnswer(

        book,

        question,

        result,

        selectedIndex
      );
    }

  } catch (error) {

    console.error(

      "[QUIZ] Submit answer failed:",

      error?.message
    );

    if (

      generation !== quizGeneration ||

      attemptId !== Game.remoteAttemptId ||

      Game.activeQuizBook !== book

    ) {

      return;
    }

    // ไม่ใช้เฉลยในเครื่อง
    // ไม่เพิ่มคะแนนเอง
    // ไม่หักหัวใจหากยังไม่ทราบผล

    if (answerAccepted) {

      alert(

        "เซิร์ฟเวอร์รับคำตอบแล้ว " +

        "แต่แสดงผลไม่สำเร็จ " +

        "กรุณาอย่าส่งคำตอบซ้ำ"
      );

      quizDisableOptions(true);

    } else if (requestStarted) {

      const message =
        String(error?.message || "");

      if (
        message.includes(
          "ตอบคำถามข้อนี้ไปแล้ว"
        )
      ) {

        alert(

          "คำตอบข้อนี้ถูกบันทึกแล้ว " +

          "แต่ยังไม่สามารถกู้คืนผลคำตอบได้"
        );

        quizDisableOptions(true);

      } else {

        alert(

          "ส่งคำตอบไม่สำเร็จ: " +

          message +

          "\nกรุณาตรวจสอบอินเทอร์เน็ต " +

          "ก่อนลองส่งคำตอบเดิมอีกครั้ง"
        );

        quizGetButtons().forEach(
          (button, index) => {

            // ให้ลองส่งได้เฉพาะคำตอบเดิม
            button.disabled =
              index !== selectedIndex;
          }
        );
      }

    } else {

      alert(

        "ไม่สามารถส่งคำตอบได้: " +

        (error?.message || "")
      );

      quizDisableOptions(false);
    }

  } finally {

    pending.remove();
    console.info("[BUU timing] answer total ms:", Math.round(performance.now() - started));
    book.sending = false;

    quizSubmitting = false;
  }
}

// ============================================================
// 17. CONTINUE GAME
// ============================================================

function continueAfterQuiz() {

  if (quizSubmitting) {
    return;
  }

  // ==========================================================
  // CLOSE ADMIN PREVIEW
  // ==========================================================

  if (Game.isPreviewQuiz) {

    quizGeneration++;

    quizSetHidden(

      "quizModal",

      true
    );

    Game.isPreviewQuiz =
      false;

    Game.activeQuizBook =
      null;

    resetQuizResult();

    return;
  }

  // ==========================================================
  // REAL GAME
  // ==========================================================

  const book =
    Game.activeQuizBook;

  if (!book?.collected) {

    return;
  }

  quizGeneration++;

  quizSetHidden(

    "quizModal",

    true
  );

  Game.activeQuizBook =
    null;

  Game.isPreviewQuiz =
    false;

  resetQuizResult();

  if (Game.hearts <= 0) {

    Game.state =
      "GAMEOVER";

    return;
  }

  Game.keys.left =
    false;

  Game.keys.right =
    false;

  Game.keys.jumpHeld =
    false;

  Game.player.vx =
    0;

  Game.state = Game.roomHold ? "PAUSED" : "PLAYING";

  if (Game.roomHold) {

    document.getElementById("pauseModal")?.classList.remove("hidden");
  }

  updateHUD();

  updateTouchControlsVisibility();
}

// ============================================================
// 18. CONTINUE BUTTON
// ============================================================

quizElement(
  "btnQuizContinue"
)?.addEventListener(

  "click",

  continueAfterQuiz
);

// ============================================================
// 19. AUTHENTICATION CHANGED
// ============================================================

window.addEventListener(

  "player-auth-changed",

  event => {

    const detail =
      event.detail || {};

    if (Game.isPreviewQuiz) {
      return;
    }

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

    quizGeneration++;

    if (Game.state === "QUIZ") {

      quizDisableOptions(true);

      quizDisableContinue(true);

      quizSetHidden(

        "quizModal",

        true
      );

      Game.activeQuizBook =
        null;

      Game.isPreviewQuiz =
        false;

      // หยุดเกมเมื่อบัญชีไม่ตรงกับเจ้าของ Attempt

      Game.state =
        "PAUSED";

      quizSetHidden(

        "pauseModal",

        false
      );

      updateTouchControlsVisibility();
    }
  }
);

// ============================================================
// 20. QUIZ MODULE READY
// ============================================================

window.questRemoteQuizReady = true;

// ยังไม่เปิด Room Code เต็มรูปแบบ
// ต้องตรวจสอบ leaderboard.js และ Backend เพิ่มเติม

console.info(

  "[BUU Library Quest] Quiz v2.0.0 Ready"
);

// ============================================================
// END OF QUIZ.JS
// ============================================================
