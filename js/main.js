
"use strict";

// ============================================================
// BUU LIBRARY QUEST — MAIN
// Version 2.0.0
// Google Authentication Only
// ============================================================

// ============================================================
// 1. GAME ANIMATION LOOP
// ============================================================

let lastTimestamp = 0;
let globalTime = 0;

function mainLoop(timestamp) {

  if (!lastTimestamp) {
    lastTimestamp = timestamp;
  }

  const dt = Math.min(
    0.05,
    (timestamp - lastTimestamp) / 1000
  );

  lastTimestamp = timestamp;
  globalTime += dt;

  renderStartPreview(dt);
  if (typeof tickPlayClock === "function") tickPlayClock();
  updateGame(dt);
  renderGameWorld(globalTime);

  requestAnimationFrame(mainLoop);
}

// ============================================================
// 2. PLAYER LOGIN SYSTEM
// ============================================================

function initPlayerLoginUI() {

  const $ = id =>
    document.getElementById(id);

  // ==========================================================
  // 3. DOM REFERENCES
  // ==========================================================

  const nicknameInput =
    $("playerNameInput");

  const freeTab =
    $("tabModeFree");

  const roomTab =
    $("tabModeRoom");

  const freePanel =
    $("panelFreePlay");

  const roomPanel =
    $("panelRoomCode");

  const stageSelect =
    $("stageSelect");

  const startButton =
    $("btnStartGame");

  if (
    !nicknameInput ||
    !freeTab ||
    !roomTab ||
    !freePanel ||
    !roomPanel ||
    !stageSelect ||
    !startButton
  ) {

    console.error(
      "[MAIN] Player UI elements missing"
    );

    if (startButton) {
      startButton.disabled = true;
    }

    return;
  }

  if ($("playerLoginPanel")) {
    return;
  }

  const nicknameGroup =
    nicknameInput.parentElement;

  const modeGroup =
    freeTab.parentElement;

  const controlsGuide =
    roomPanel.nextElementSibling;

  const actionGroup =
    startButton.parentElement;

  const parent =
    modeGroup.parentElement;

  let currentAccount = null;
  let busy = false;
  let stagesReady = false;
  let stageRequestId = 0;

  // ==========================================================
  // 4. GAME SELECTION PANEL
  // ==========================================================

  const gamePanel =
    document.createElement("div");

  gamePanel.id =
    "playerGameSelection";

  gamePanel.className =
    "flex flex-col gap-3.5";

  gamePanel.style.display =
    "none";

  parent.insertBefore(
    gamePanel,
    modeGroup
  );

  [
    nicknameGroup,
    modeGroup,
    freePanel,
    roomPanel,
    controlsGuide,
    actionGroup

  ].forEach(element => {

    if (
      element &&
      element !== gamePanel &&
      !element.contains(gamePanel)
    ) {

      gamePanel.appendChild(element);
    }
  });

  // ==========================================================
  // 5. NICKNAME INPUT
  // ==========================================================

  const nicknameLabel =
    nicknameGroup.querySelector("label");

  if (nicknameLabel) {

    nicknameLabel.textContent =
      "ชื่อเล่นในเกม";
  }

  nicknameInput.maxLength = 40;
  nicknameInput.value = "";
  nicknameInput.readOnly = false;

  nicknameInput.autocomplete = "off";

  nicknameInput.placeholder =
    "กรอกชื่อเล่นที่ต้องการใช้ในเกม";

  const nicknameStatus =
    $("playerNameStatus") ||
    $("nameFeedbackMsg") ||
    document.createElement("p");

  if (!nicknameStatus.isConnected) {

    nicknameStatus.id =
      "playerNameStatus";

    nicknameGroup.appendChild(
      nicknameStatus
    );
  }

  nicknameStatus.textContent =
    "ชื่อเล่นสำหรับแสดงในเกมและตารางอันดับ";

  // ==========================================================
  // 6. ACCOUNT PANEL
  // ==========================================================

  const accountPanel =
    document.createElement("div");

  accountPanel.id =
    "playerAccountPanel";

  accountPanel.className =
    "flex flex-col gap-2";

  accountPanel.style.display =
    "none";

  accountPanel.innerHTML = `
    <div class="flex items-center justify-between
      gap-3 p-3 rounded-2xl bg-purple-100
      border border-purple-300">

      <div class="flex items-center gap-3 min-w-0">

        <div class="w-11 h-11 rounded-full
          bg-purple-700 text-white flex
          items-center justify-center text-xl
          shrink-0">
          👤
        </div>

        <div class="min-w-0">

          <p class="text-xs text-purple-600">
            บัญชี Google
          </p>

          <p id="currentAccountName"
            class="font-extrabold text-purple-900
            truncate">
          </p>

          <p class="text-xs text-emerald-600 font-bold">
            ● เข้าสู่ระบบแล้ว
          </p>

        </div>

      </div>

      <button id="btnPlayerLogout"
        type="button"
        class="px-3 py-2 rounded-xl text-xs
        font-bold text-rose-600 bg-white
        border border-rose-200 hover:bg-rose-50
        disabled:opacity-50">

        ออกจากระบบ

      </button>

    </div>

    <p id="accountFeedback"
      role="status"
      aria-live="polite"
      class="hidden text-xs font-bold text-rose-600">
    </p>
  `;

  parent.insertBefore(
    accountPanel,
    gamePanel
  );

  // ==========================================================
  // 7. GOOGLE LOGIN PANEL
  // ==========================================================

  const loginPanel =
    document.createElement("div");

  loginPanel.id =
    "playerLoginPanel";

  loginPanel.className =
    "flex flex-col gap-4";

  loginPanel.innerHTML = `

    <div class="text-center py-2">

      <div class="text-4xl mb-3">
        🎮
      </div>

      <h2 class="text-xl font-extrabold text-purple-900">
        เข้าสู่ระบบผู้เล่น
      </h2>

      <p class="text-sm text-purple-600 mt-2">
        เข้าสู่ระบบด้วยบัญชี Google
        เพื่อเริ่มต้นการผจญภัย
      </p>

      <p class="text-xs text-purple-500 mt-1">
        บันทึกคะแนนและประวัติการเล่น
        ไว้กับบัญชีของคุณ
      </p>

    </div>

    <button id="btnGoogleLogin"
      type="button"
      disabled
      class="w-full py-3 rounded-2xl bg-white
      border-2 border-purple-200 hover:bg-purple-50
      font-bold text-purple-900 flex items-center
      justify-center gap-3 shadow-sm
      disabled:opacity-50
      disabled:cursor-not-allowed">

      <svg width="22" height="22"
        viewBox="0 0 48 48"
        aria-hidden="true">

        <path fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22
          9.2 3.6l6.85-6.85C35.9 2.38
          30.47 0 24 0 14.62 0 6.51
          5.38 2.56 13.22l7.98 6.19
          C12.43 13.72 17.74 9.5 24 9.5z"/>

        <path fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09
          -.38-4.55H24v9.02h12.94
          c-.58 2.96-2.26 5.48-4.78
          7.18l7.73 6C44.4 38.04
          46.98 31.88 46.98 24.55z"/>

        <path fill="#FBBC05"
          d="M10.53 28.59C10.05 27.14
          9.77 25.6 9.77 24s.27-3.14
          .76-4.59l-7.98-6.19
          C.92 16.46 0 20.12 0 24
          s.92 7.54 2.56 10.78
          l7.97-6.19z"/>

        <path fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13
          15.91-5.8l-7.73-6
          c-2.15 1.45-4.92 2.3-8.18
          2.3-6.26 0-11.57-4.22
          -13.47-9.91l-7.98 6.19
          C6.51 42.62 14.62 48 24 48z"/>

      </svg>

      <span id="googleLoginText">
        กำลังโหลดระบบ...
      </span>

    </button>

    <p id="playerLoginFeedback"
      role="status"
      aria-live="polite"
      class="hidden">
    </p>

    <div class="rounded-xl bg-purple-50
      border border-purple-100 p-3">

      <p class="text-xs text-purple-700
        text-center leading-relaxed">

        🔒 ไม่ต้องสมัครสมาชิกเพิ่มเติม<br>
        สามารถเปลี่ยนชื่อเล่นได้ภายหลัง<br>
        รีเฟรชหน้านี้แล้วจะยังอยู่ที่เดิม

      </p>

    </div>
  `;

  parent.insertBefore(
    loginPanel,
    accountPanel
  );

  // ==========================================================
  // 8. FEEDBACK REFERENCES
  // ==========================================================

  const googleButton =
    $("btnGoogleLogin");

  const logoutButton =
    $("btnPlayerLogout");

  const feedback =
    $("playerLoginFeedback");

  const accountFeedback =
    $("accountFeedback");

  // ==========================================================
  // 9. FEEDBACK FUNCTIONS
  // ==========================================================

  function showFeedback(
    message,
    success = false
  ) {

    feedback.textContent =
      String(message || "");

    feedback.className =
      "rounded-xl p-3 text-xs font-bold " +
      (
        success
          ? "bg-emerald-100 text-emerald-800"
          : "bg-rose-100 text-rose-700"
      );
  }

  function clearFeedback() {

    feedback.textContent = "";

    feedback.classList.add("hidden");
  }

  function showAccountFeedback(
    message,
    success = false
  ) {

    accountFeedback.textContent =
      String(message || "");

    accountFeedback.className =
      "rounded-xl p-3 text-xs font-bold " +
      (
        success
          ? "bg-emerald-100 text-emerald-800"
          : "bg-rose-100 text-rose-700"
      );
  }

  function clearAccountFeedback() {

    accountFeedback.textContent = "";

    accountFeedback.classList.add(
      "hidden"
    );
  }

  function authError(error) {

    return typeof window.getAuthErrorMessage
      === "function"

      ? window.getAuthErrorMessage(error)

      : error?.message ||
        "เกิดข้อผิดพลาด กรุณาลองใหม่";
  }

  // ==========================================================
  // 10. VALIDATE PLAYER NICKNAME
  // ==========================================================

  function validateNickname() {

    if (
      !window.PlayerGuard ||
      typeof PlayerGuard.validate !== "function"
    ) {

      return {
        allowed: false,
        message: "ระบบตรวจสอบชื่อเล่นยังไม่พร้อม"
      };
    }

    return PlayerGuard.validate(
      nicknameInput.value
    );
  }

  // ==========================================================
  // 11. VALIDATE GAME INPUTS
  // ==========================================================

  function refreshGameButton() {

    const validName =
      validateNickname();

    const isFreePlay =
      startSelectedMode === "FREE";

    const validStage =
      !isFreePlay ||
      (
        stagesReady &&
        Boolean(stageSelect.value)
      );

    const validRoom =
      isFreePlay ||
      /^\d{4,6}$/.test(
        roomCodeInput.value.trim()
      );

    const allowed = Boolean(

      window.playerAuthReady &&
      currentAccount &&
      currentAccount.uid &&
      validName.allowed &&
      validStage &&
      validRoom &&
      !busy &&
      !claimingName

    );

    startButton.disabled =
      !allowed;

    return allowed;
  }

  // รักษาฟังก์ชันตรวจสอบเดิมของ room.js
  // และเพิ่มเงื่อนไข Google Authentication

  const originalValidateStartInputs =
    validateStartInputs;

  validateStartInputs = function () {

    const originalResult =
      originalValidateStartInputs();

    const allowed =
      refreshGameButton();

    return Boolean(
      originalResult && allowed
    );
  };

  // ==========================================================
  // 12. BUTTON LOADING STATE
  // ==========================================================

  function setBusy(value) {

    busy = Boolean(value);

    googleButton.disabled =
      busy || !window.playerAuthReady;

    logoutButton.disabled =
      busy || !window.playerAuthReady;

    nicknameInput.disabled =
      busy;

    roomCodeInput.disabled =
      busy;

    stageSelect.disabled =
      busy || !stagesReady;

    freeTab.disabled =
      busy;

    roomTab.disabled =
      busy;

    $("googleLoginText").textContent =
      busy

        ? "กำลังประมวลผล..."

        : !window.playerAuthReady

          ? "กำลังโหลดระบบ..."

          : "เข้าสู่ระบบด้วย Google";

    refreshGameButton();
  }

  // ==========================================================
  // 13. NICKNAME STATUS
  // ==========================================================

  function updateNicknameStatus() {

    const result =
      validateNickname();

    if (!nicknameInput.value.trim()) {

      nicknameStatus.textContent =
        "กรุณาตั้งชื่อเล่น 2–40 ตัวอักษร";

      nicknameStatus.className =
        "mt-1 text-xs font-bold text-gray-500";

    } else {

      nicknameStatus.textContent =
        result.allowed

          ? "สามารถเปลี่ยนชื่อเล่นได้ " +
            "ระบบจะตรวจสอบชื่อซ้ำเมื่อเริ่มเกม"

          : result.message;

      nicknameStatus.className =
        "mt-1 text-xs font-bold " +
        (
          result.allowed
            ? "text-purple-600"
            : "text-rose-600"
        );
    }

    refreshGameButton();
  }

  nicknameInput.addEventListener(
    "input",
    updateNicknameStatus
  );

  nicknameInput.addEventListener(
    "blur",
    () => {

      nicknameInput.value =
        String(nicknameInput.value || "")
          .normalize("NFKC")
          .trim();

      updateNicknameStatus();
    }
  );

  stageSelect.addEventListener(
    "change",
    refreshGameButton
  );

  roomCodeInput.addEventListener(
    "input",
    refreshGameButton
  );

  freeTab.addEventListener(
    "click",
    refreshGameButton
  );

  roomTab.addEventListener(
    "click",
    refreshGameButton
  );

  // ==========================================================
  // 14. LOAD STAGES FROM APPS SCRIPT
  // ==========================================================

  async function loadBackendStages() {

    const requestId =
      ++stageRequestId;

    const ownerUid =
      currentAccount?.uid;

    stagesReady = false;

    stageSelect.disabled = true;

    stageSelect.replaceChildren(
      new Option("กำลังโหลดด่าน...", "")
    );

    refreshGameButton();

    try {

      const data =
        await fetchStages();

      if (
        requestId !== stageRequestId ||
        currentAccount?.uid !== ownerUid
      ) {
        return false;
      }

      const stages =
        Array.isArray(data)

          ? data

          : Array.isArray(data?.stages)

            ? data.stages

            : null;

      if (!stages) {

        throw new Error(
          "ข้อมูลด่านจาก Backend ไม่ถูกต้อง"
        );
      }

      const activeStages =
        stages.filter(stage => {

          return Boolean(

            stage &&
            stage.stage_id &&
            (
              !stage.status ||
              String(stage.status)
                .toUpperCase() === "ACTIVE"
            )

          );
        });

      stageSelect.replaceChildren(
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

        stageSelect.appendChild(
          option
        );
      });

      if (!activeStages.length) {

        showAccountFeedback(
          "ยังไม่มีด่านที่เปิดใช้งาน"
        );

        return false;
      }

      stagesReady = true;

      stageSelect.disabled =
        busy;

      return true;

    } catch (error) {

      if (
        requestId !== stageRequestId
      ) {
        return false;
      }

      stageSelect.replaceChildren(
        new Option("โหลดด่านไม่สำเร็จ", "")
      );

      showAccountFeedback(
        "ไม่สามารถโหลดด่านได้: " +
        authError(error)
      );

      return false;

    } finally {

      if (
        requestId === stageRequestId
      ) {

        refreshGameButton();
      }
    }
  }

  // ==========================================================
  // 15. RELOAD STAGES BUTTON
  // ==========================================================

  const reloadStagesButton =
    document.createElement("button");

  reloadStagesButton.type =
    "button";

  reloadStagesButton.className =
    "text-xs font-bold text-purple-700 " +
    "underline mt-1 disabled:opacity-50";

  reloadStagesButton.textContent =
    "โหลดรายการด่านใหม่";

  stageSelect.parentElement.appendChild(
    reloadStagesButton
  );

  reloadStagesButton.addEventListener(
    "click",
    async () => {

      if (
        busy ||
        claimingName ||
        !currentAccount
      ) {
        return;
      }

      reloadStagesButton.disabled =
        true;

      clearAccountFeedback();

      try {

        await loadBackendStages();

      } finally {

        reloadStagesButton.disabled =
          false;
      }
    }
  );

  // ==========================================================
  // 16. LOGIN SUCCESS
  // ==========================================================

  async function completeLogin(user) {

    if (
      !user ||
      !user.uid ||
      user.provider !== "google.com"
    ) {

      throw new Error(
        "กรุณาเข้าสู่ระบบด้วยบัญชี Google"
      );
    }

    currentAccount = {

      uid: user.uid,

      email: user.email || "",

      provider: "google.com"

    };

    $("currentAccountName").textContent =
      user.email ||
      "ผู้เล่น Google";

    // ไม่ใช้ Google Display Name
    // เป็นชื่อเล่นโดยอัตโนมัติ
    //
    // ชื่อเล่นจริงต้องผ่าน PlayerAccounts

    const savedNickname =
      String(user.nickname || "")
        .normalize("NFKC")
        .trim();

    nicknameInput.value =
      PlayerGuard.validate(savedNickname).allowed

        ? savedNickname

        : "";

    roomCodeInput.value = "";

    loginPanel.style.display =
      "none";

    accountPanel.style.display =
      "flex";

    gamePanel.style.display =
      "flex";

    clearFeedback();

    clearAccountFeedback();

    setStartMode("FREE");

    updateNicknameStatus();

    // โหลดเฉพาะด่านที่เปิดใช้งาน
    // จาก Apps Script

    await loadBackendStages();

    refreshGameButton();

    nicknameInput.focus();
  }

  // ==========================================================
  // 17. GOOGLE LOGIN
  // ==========================================================

  googleButton.addEventListener(
    "click",
    async () => {

      if (
        busy ||
        !window.playerAuthReady
      ) {
        return;
      }

      clearFeedback();

      setBusy(true);

      try {

        const user =
          await window.loginWithGoogle();

        await completeLogin(user);

      } catch (error) {

        currentAccount = null;

        try {

          await window.logoutPlayer();

        } catch (_) {}

        resetPlayerUI();

        showFeedback(
          authError(error)
        );

      } finally {

        setBusy(false);
      }
    }
  );

  // ==========================================================
  // 18. PROTECT START GAME
  // ==========================================================

  startButton.addEventListener(

    "click",

    event => {

      function stopStart(message) {

        event.preventDefault();

        event.stopImmediatePropagation();

        if (currentAccount) {

          showAccountFeedback(message);

        } else {

          showFeedback(message);
        }
      }

      if (
        busy ||
        claimingName
      ) {

        stopStart(
          "กำลังดำเนินการ กรุณารอสักครู่"
        );

        return;
      }

      if (
        !currentAccount ||
        !window.playerAuthReady
      ) {

        stopStart(
          "กรุณาเข้าสู่ระบบด้วย Google ก่อน"
        );

        return;
      }

      nicknameInput.value =
        String(nicknameInput.value || "")
          .normalize("NFKC")
          .trim();

      const result =
        validateNickname();

      if (!result.allowed) {

        stopStart(result.message);

        return;
      }

      if (!refreshGameButton()) {

        stopStart(
          "กรุณาตรวจสอบชื่อเล่น ด่าน หรือรหัสห้อง"
        );

        return;
      }

      clearAccountFeedback();

      // room.js จะเรียก PlayerGuard.claim()
      //
      // PlayerGuard.claim() จะส่ง playerAccount
      // พร้อม Firebase ID Token ไปยัง API.gs
      //
      // ไม่เรียก claim ซ้ำใน main.js
      // เพื่อป้องกันการบันทึกบัญชีซ้ำ

    },

    true
  );

  // ==========================================================
  // 19. RESET PLAYER UI
  // ==========================================================

  function resetPlayerUI() {

    currentAccount = null;

    stagesReady = false;

    // ยกเลิกผลลัพธ์จากคำขอโหลดด่านเดิม

    stageRequestId++;

    if (
      window.PlayerGuard &&
      typeof PlayerGuard.clear === "function"
    ) {

      PlayerGuard.clear();
    }

    nicknameInput.value = "";

    roomCodeInput.value = "";

    $("currentAccountName").textContent =
      "";

    stageSelect.replaceChildren(
      new Option("กรุณาเลือกด่าน", "")
    );

    Game.playerName = "";

    currentLobbyRoomId = null;

    currentLobbyParticipantId = null;

    accountPanel.style.display =
      "none";

    gamePanel.style.display =
      "none";

    loginPanel.style.display =
      "flex";

    clearAccountFeedback();

    setStartMode("FREE");

    updateNicknameStatus();

    refreshGameButton();
  }

  // ==========================================================
  // 20. PLAYER LOGOUT
  // ==========================================================

  logoutButton.addEventListener(
    "click",
    async () => {

      if (busy) {
        return;
      }

      if (
        claimingName ||
        Game.state === "LOBBY"
      ) {

        showAccountFeedback(
          "กรุณาออกจากห้องหรือรอการดำเนินการให้เสร็จ"
        );

        return;
      }

      setBusy(true);

      clearAccountFeedback();

      try {

        await window.logoutPlayer();

        resetPlayerUI();

        // โหลดหน้าใหม่เพื่อล้างสถานะเกม
        // และข้อมูลบัญชีในหน่วยความจำ

        window.location.reload();

      } catch (error) {

        showAccountFeedback(
          authError(error)
        );

      } finally {

        setBusy(false);
      }
    }
  );

  // ==========================================================
  // 21. AUTHENTICATION STATE CHANGED
  // ==========================================================

  window.addEventListener(

    "player-auth-changed",

    event => {

      const detail =
        event.detail || {};

      if (
        currentAccount &&
        (
          !detail.loggedIn ||
          detail.uid !== currentAccount.uid
        )
      ) {

        resetPlayerUI();

        if (!busy) {

          window.location.reload();
        }
      }
    }
  );

  // ==========================================================
  // 22. FIREBASE READY
  // ==========================================================

  async function handleAuthReady() {

    if (busy) {
      return;
    }

    clearFeedback();

    setBusy(true);

    try {

      const user =
        await window.getCurrentPlayer();

      if (user) {

        await completeLogin(user);

        if (typeof restoreRememberedPlace === "function") {
          await restoreRememberedPlace();
        }

      } else {

        resetPlayerUI();
      }

    } catch (error) {

      currentAccount = null;

      showFeedback(
        authError(error)
      );

    } finally {

      setBusy(false);
    }
  }

  window.addEventListener(

    "player-auth-ready",

    handleAuthReady

  );

  window.addEventListener(

    "player-auth-error",

    event => {

      setBusy(false);

      const message =
        authError(event.detail);

      if (currentAccount) {

        showAccountFeedback(message);

      } else {

        showFeedback(message);
      }
    }
  );

  // ==========================================================
  // 23. AUTHENTICATION TIMEOUT
  // ==========================================================

  setTimeout(() => {

    if (!window.playerAuthReady) {

      showFeedback(
        "ระบบเข้าสู่ระบบยังไม่พร้อม " +
        "กรุณาตรวจสอบอินเทอร์เน็ต " +
        "และรีเฟรชหน้าเว็บไซต์"
      );
    }

  }, 15000);

  // ==========================================================
  // 24. INITIAL STATE
  // ==========================================================

  setBusy(false);

  updateNicknameStatus();

  refreshGameButton();

  // รองรับกรณี Firebase พร้อมก่อน main.js

  if (window.playerAuthReady) {

    handleAuthReady();
  }
}

// ============================================================
// 25. CHECK BACKEND CONNECTION
// ============================================================

async function testBUUConnection() {

  try {

    if (
      typeof checkBackend !== "function"
    ) {

      throw new Error(
        "API module is not ready"
      );
    }

    const health =
      await checkBackend();

    console.info(
      "[BUU] Backend connection successful",
      health
    );

    return true;

  } catch (error) {

    console.error(
      "[BUU] Backend connection failed:",
      error?.message || "Unknown error"
    );

    return false;
  }
}

// ============================================================
// 26. INITIALIZE APPLICATION
// ============================================================

let applicationInitialized = false;

function initializeBUUApplication() {

  if (applicationInitialized) {
    return;
  }

  applicationInitialized = true;

  const isAdminPage =
    document.body.dataset.page === "admin";

  // ==========================================================
  // PLAYER PAGE
  // ==========================================================

  if (!isAdminPage) {

    initPlayerLoginUI();

    validateStartInputs();

  } else {

    // รักษาการทำงานเดิมของหน้า Admin

    if (
      typeof populateStartStageDropdown
        === "function"
    ) {

      populateStartStageDropdown();
    }

    if (
      typeof validateStartInputs
        === "function"
    ) {

      validateStartInputs();
    }
  }

  // ==========================================================
  // GAME ANIMATION
  // ==========================================================

  requestAnimationFrame(
    mainLoop
  );

  // ==========================================================
  // BACKEND HEALTH CHECK
  // ==========================================================

  testBUUConnection();

  // ==========================================================
  // ADMIN ENTRY
  // ==========================================================

  if (isAdminPage) {

    const adminButton =
      document.getElementById(
        "btnOpenAdmin"
      );

    if (adminButton) {

      adminButton.click();
    }
  }

  console.info(
    "[BUU Library Quest] Main v2.0.0 Ready"
  );
}

// ============================================================
// 27. DOM READY
// ============================================================

if (
  document.readyState === "loading"
) {

  document.addEventListener(

    "DOMContentLoaded",

    initializeBUUApplication,

    {
      once: true
    }
  );

} else {

  initializeBUUApplication();
}

// ============================================================
// END OF MAIN.JS
// ============================================================
