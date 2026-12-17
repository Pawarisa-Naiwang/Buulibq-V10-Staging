
// ============================================================
// BUU LIBRARY QUEST
// File: js/admin.js
// Version 2.3.0
// Backend Admin Dashboard & Question Bank
// ============================================================

"use strict";

let activeAdminTab = "overview";
let adminLeaderboardStage = "ALL";
let adminSelectedRoomId = null;
let adminSelectedStageId = null;
let adminDashboardRequestId = 0;
let adminLoginBusy = false;
let adminSessionTimer = null;
let activityRosterTimer = null;
let activityRosterUnsub = null;
let activityRosterBusy = false;

const backendAdminModules = new Map();

const AdminState = {
  busy: false,
  questionSearch: "",
  questionStatus: "ALL"
};


// ============================================================
// 1. UI UTILITIES
// ============================================================

function adminElement(id) {
  return document.getElementById(id);
}

function adminSetHidden(id, hidden) {
  adminElement(id)?.classList.toggle("hidden", hidden);
}

function adminSetText(id, value) {
  const el = adminElement(id);
  if (el) el.textContent = String(value ?? "");
}

function createAdminUIElement(tag, className = "", text = "") {
  const el = document.createElement(tag);

  if (className) el.className = className;

  el.textContent = String(text ?? "");

  return el;
}

function createAdminNotice(message, isError = false) {
  return createAdminUIElement(
    "div",
    isError
      ? "p-3 rounded-xl bg-red-50 text-red-700 text-sm font-bold"
      : "p-3 rounded-xl bg-purple-50 text-purple-800 text-sm",
    message
  );
}

function createAdminActionButton(label, callback, className = "") {
  const button = createAdminUIElement(
    "button",
    className ||
      "px-3 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-sm font-bold",
    label
  );

  button.type = "button";

  button.addEventListener("click", async () => {
    try {
      if (/^รีเฟรช/.test(label) && !window.confirm("แน่ใจหรือไม่ว่าคุณจะรีเฟรชหน้านี้? ข้อมูลที่ยังไม่ได้บันทึกจะหายไป")) return;
      await callback();
    } catch (error) {
      window.alert(error.message || "เกิดข้อผิดพลาด");
    }
  });

  return button;
}

function formatAdminNumber(value, decimals = 0) {
  const number = Number(value);

  return Number.isFinite(number)
    ? number.toLocaleString("th-TH", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
      })
    : "-";
}

function formatAdminDate(value) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok"
  });
}

function adminLogDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function adminLoginHistory(title, rows, accountKey) {
  const details = createAdminUIElement(
    "details",
    "bg-white border border-slate-200 rounded-2xl p-3"
  );
  const summary = document.createElement("summary");
  summary.className = "cursor-pointer font-extrabold text-slate-800";
  summary.textContent = title + " (" + rows.length + ")";
  const filterRow = createAdminUIElement(
    "div",
    "mt-3 flex flex-wrap items-center gap-2"
  );
  const filter = document.createElement("input");
  filter.type = "date";
  filter.className = "px-3 py-2 border border-slate-300 rounded-xl text-sm";
  filterRow.append(
    createAdminUIElement("span", "text-xs font-bold text-slate-600", "กรองวันที่"),
    filter
  );
  const host = createAdminUIElement("div", "mt-3 overflow-x-auto");
  const render = () => {
    const day = filter.value;
    const filtered = rows.filter(row => !day || adminLogDay(row.created_at) === day);
    host.replaceChildren(adminTable(
      ["วันเวลา", "บัญชี"],
      filtered.map(row => [formatAdminDate(row.created_at), row[accountKey] || "-"])
    ));
  };
  filter.addEventListener("change", render);
  details.append(summary, filterRow, host);
  render();
  return details;
}

function adminToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function adminCard() {
  return createAdminUIElement(
    "section",
    "bg-white border border-purple-200 rounded-2xl p-4 space-y-3"
  );
}

function adminHeading(text) {
  return createAdminUIElement(
    "h3",
    "text-xl font-extrabold text-purple-950",
    text
  );
}

function adminInput(value = "", type = "text") {
  const input = createAdminUIElement(
    "input",
    "w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
  );

  input.type = type;
  input.value = value ?? "";

  return input;
}

function adminTextarea(value = "") {
  const input = createAdminUIElement(
    "textarea",
    "w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
  );

  input.rows = 3;
  input.value = value ?? "";

  return input;
}

function adminSelect(options, selected = "") {
  const select = createAdminUIElement(
    "select",
    "w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-sm font-bold"
  );

  options.forEach(item => {
    const option = document.createElement("option");

    option.value = String(item.value);
    option.textContent = String(item.label);

    select.appendChild(option);
  });

  if (selected !== "") {
    select.value = String(selected);
  }

  return select;
}

function adminField(label, input) {
  const wrapper = createAdminUIElement(
    "label",
    "block space-y-1"
  );

  wrapper.append(
    createAdminUIElement(
      "span",
      "block text-xs font-bold text-slate-700",
      label
    ),
    input
  );

  return wrapper;
}

function adminActions() {
  return createAdminUIElement(
    "div",
    "flex flex-wrap items-center gap-2"
  );
}

function adminGreenButton(label, callback) {
  return createAdminActionButton(
    label,
    callback,
    "px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
  );
}

function adminGrayButton(label, callback) {
  return createAdminActionButton(
    label,
    callback,
    "px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold"
  );
}

function adminRedButton(label, callback) {
  return createAdminActionButton(
    label,
    callback,
    "px-3 py-2 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-700 text-sm font-bold"
  );
}

function adminArray(data, key) {
  if (Array.isArray(data)) return data;

  if (Array.isArray(data?.[key])) {
    return data[key];
  }

  if (Array.isArray(data?.data)) {
    return data.data;
  }

  if (Array.isArray(data?.data?.[key])) {
    return data.data[key];
  }

  throw new Error("รูปแบบข้อมูล Backend ไม่ถูกต้อง: " + key);
}

function adminUnwrap(data) {
  return data?.data ?? data;
}

function adminIsTrue(value) {
  return value === true ||
    String(value).toUpperCase() === "TRUE";
}

function adminStatus(value) {
  return String(value || "").toUpperCase();
}

function adminText(value, label, max = 1000, required = true) {
  const text = String(value ?? "").trim();

  if (required && !text) {
    throw new Error("กรุณาระบุ" + label);
  }

  if (text.length > max) {
    throw new Error(label + "ยาวเกินกำหนด");
  }

  if (/^[=+@-]/.test(text)) {
    throw new Error(label + "ขึ้นต้นด้วยอักขระที่ไม่อนุญาต");
  }

  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text)) {
    throw new Error(label + "มีอักขระที่ไม่อนุญาต");
  }

  return text;
}

function adminInteger(value, label, min, max) {
  const number = Number(value);

  if (
    !Number.isInteger(number) ||
    number < min ||
    number > max
  ) {
    throw new Error(
      label + "ต้องอยู่ระหว่าง " + min + "–" + max
    );
  }

  return number;
}

function adminImageURL(value) {
  const text = String(value || "").trim();

  if (!text) return "";

  if (text.length > 2000) {
    throw new Error("URL รูปภาพยาวเกินกำหนด");
  }

  let url;

  try {
    url = new URL(text);
  } catch (_) {
    throw new Error("URL รูปภาพไม่ถูกต้อง");
  }

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password
  ) {
    throw new Error("กรุณาใช้ URL แบบ HTTPS");
  }

  return url.href;
}

function adminTable(headers, rows) {
  const wrapper = createAdminUIElement(
    "div",
    "overflow-x-auto border border-purple-100 rounded-xl"
  );

  const table = createAdminUIElement(
    "table",
    "w-full text-left text-xs sm:text-sm"
  );

  const thead = createAdminUIElement(
    "thead",
    "bg-purple-100 text-purple-900"
  );

  const headerRow = document.createElement("tr");

  headers.forEach(header => {
    headerRow.appendChild(
      createAdminUIElement(
        "th",
        "p-3 whitespace-nowrap",
        header
      )
    );
  });

  thead.appendChild(headerRow);

  const tbody = createAdminUIElement(
    "tbody",
    "divide-y divide-slate-100"
  );

  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = createAdminUIElement(
      "td",
      "p-5 text-center text-slate-500",
      "ยังไม่มีข้อมูล"
    );

    td.colSpan = headers.length;

    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  rows.forEach(row => {
    const tr = document.createElement("tr");

    row.forEach(value => {
      const td = createAdminUIElement("td", "p-3");

      if (value instanceof Node) {
        td.appendChild(value);
      } else {
        td.textContent = String(value ?? "-");
      }

      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  });

  table.append(thead, tbody);
  wrapper.appendChild(table);

  return wrapper;
}

function createAdminKPICard(label, value) {
  const card = adminCard();

  card.append(
    createAdminUIElement(
      "div",
      "text-xs font-bold text-slate-500",
      label
    ),
    createAdminUIElement(
      "div",
      "text-3xl font-extrabold text-purple-800",
      value
    )
  );

  return card;
}

function adminImagePreview(value) {
  if (!value) return null;

  try {
    const image = createAdminUIElement(
      "img",
      "max-h-40 max-w-full object-contain rounded-xl"
    );

    image.src = adminImageURL(value);
    image.alt = "รูปภาพประกอบ";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";

    image.onerror = () => image.remove();

    return image;
  } catch (_) {
    return null;
  }
}


// ============================================================
// 2. ADMIN AUTHENTICATION
// ============================================================

function requireBackendAdmin() {
  if (
    !window.AdminAPI?.isLoggedIn() ||
    !window.AdminAPI.hasRole("ADMIN")
  ) {
    throw new Error("กรุณาเข้าสู่ระบบ Admin");
  }
}

function setupAdminEmailInput() {
  let input = adminElement("adminEmailInput");

  if (input) return input;

  const password = adminElement("adminPasswordInput");

  if (!password || !password.parentNode) {
    return null;
  }

  input = adminInput("", "email");
  input.id = "adminEmailInput";
  input.placeholder = "อีเมลผู้ดูแลระบบ";
  input.autocomplete = "username";
  input.required = true;

  const wrapper = adminField("อีเมล Admin", input);

  password.parentNode.insertBefore(wrapper, password);

  password.type = "password";
  password.autocomplete = "current-password";

  return input;
}

function showAdminLoginError(message) {
  adminSetText("adminLoginError", message);
  adminSetHidden("adminLoginError", false);
}

function showAdminLogin() {
  setupAdminEmailInput();

  const password = adminElement("adminPasswordInput");

  if (password) password.value = "";

  adminSetHidden("adminLoginError", true);
  adminSetHidden("adminLoginModal", false);

  adminElement("adminEmailInput")?.focus();
}

async function attemptAdminLogin() {
  if (adminLoginBusy) return;

  const email = setupAdminEmailInput();
  const password = adminElement("adminPasswordInput");
  const submit = adminElement("btnSubmitAdminLogin");

  if (!email || !password) return;

  if (!window.AdminAPI) {
    showAdminLoginError("AdminAPI ยังไม่พร้อม");
    return;
  }

  adminLoginBusy = true;

  if (submit) submit.disabled = true;

  adminSetHidden("adminLoginError", true);

  try {
    await AdminAPI.login(
      email.value.trim(),
      password.value
    );

    password.value = "";

    if (!AdminAPI.hasRole("ADMIN")) {
      await AdminAPI.logout();

      throw new Error("บัญชีนี้ไม่มีสิทธิ์จัดการระบบ");
    }

    adminSetHidden("adminLoginModal", true);

    openAdminDashboard("overview");

    startAdminSessionMonitor();

  } catch (error) {
    showAdminLoginError(error.message);
  } finally {
    adminLoginBusy = false;

    if (submit) submit.disabled = false;
  }
}

function startAdminSessionMonitor() {
  stopAdminSessionMonitor();

  adminSessionTimer = setInterval(async () => {
    if (!window.AdminAPI?.isLoggedIn()) {
      stopAdminSessionMonitor();
      return;
    }

    const valid = await AdminAPI.validateSession();

    if (!valid) {
      closeBackendAdminDashboard();
      showAdminLogin();
      showAdminLoginError("Session หมดอายุ กรุณาเข้าสู่ระบบใหม่");
    }
  }, 60000);
}

function stopAdminSessionMonitor() {
  if (adminSessionTimer) {
    clearInterval(adminSessionTimer);
    adminSessionTimer = null;
  }
}

function stopActivityRosterWatch() {
  if (activityRosterTimer) {
    clearTimeout(activityRosterTimer);
    activityRosterTimer = null;
  }

  if (typeof activityRosterUnsub === "function") {
    activityRosterUnsub();
    activityRosterUnsub = null;
  }

  activityRosterBusy = false;
}

function closeBackendAdminDashboard() {
  stopActivityRosterWatch();
  adminDashboardRequestId++;

  adminSetHidden("adminDashboardModal", true);

  adminElement("adminTabContent")?.replaceChildren();
}

async function logoutBackendAdmin() {
  stopAdminSessionMonitor();

  closeBackendAdminDashboard();

  try {
    await window.AdminAPI?.logout();
  } finally {
    adminSelectedRoomId = null;
    adminSelectedStageId = null;
    AdminState.questionSearch = "";
    AdminState.questionStatus = "ALL";
  }
}

function renderAdminProfileBar() {
  const modal = adminElement("adminDashboardModal");

  if (!modal) return;

  let bar = adminElement("backendAdminProfileBar");

  if (!bar) {
    bar = adminActions();
    bar.id = "backendAdminProfileBar";

    const close = adminElement("btnCloseAdminDashboard");

    if (close?.parentNode) {
      close.parentNode.appendChild(bar);
    } else {
      modal.prepend(bar);
    }
  }

  bar.replaceChildren();

  const profile = AdminAPI.getProfile();

  bar.append(
    createAdminUIElement(
      "span",
      "text-xs font-bold text-purple-800",
      (profile?.display_name || profile?.email || "Admin") +
        " • " + (profile?.role || "")
    ),
    adminRedButton(
      "ออกจากระบบ",
      logoutBackendAdmin
    )
  );
}


// ============================================================
// 3. DASHBOARD NAVIGATION
// ============================================================

function updateAdminNavStyles() {
  document.querySelectorAll(".admin-nav-btn").forEach(btn => {
    const selected = btn.dataset.adminTab === activeAdminTab;

    btn.className = selected
      ? "admin-nav-btn text-left px-3 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold bg-purple-700 text-white shadow whitespace-nowrap"
      : "admin-nav-btn text-left px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-slate-700 hover:bg-purple-50 whitespace-nowrap";
  });
}

function openAdminDashboard(tab = "overview") {
  if (
    !window.AdminAPI?.isLoggedIn() ||
    !window.AdminAPI.hasRole("ADMIN")
  ) {
    showAdminLogin();
    return;
  }

  activeAdminTab = tab;

  adminSetHidden("adminDashboardModal", false);

  renderAdminProfileBar();
  updateAdminNavStyles();
  renderAdminTabContent();
}

function adminIsCurrent(container, requestId) {
  return Boolean(
    container?.isConnected &&
    window.AdminAPI?.isLoggedIn() &&
    window.AdminAPI.hasRole("ADMIN") &&
    requestId === adminDashboardRequestId
  );
}

function registerBackendAdminModule(tab, renderer) {
  if (
    typeof tab !== "string" ||
    typeof renderer !== "function"
  ) {
    throw new Error("Admin Module ไม่ถูกต้อง");
  }

  backendAdminModules.set(tab, renderer);
}

async function renderAdminTabContent() {
  stopActivityRosterWatch();

  const container = adminElement("adminTabContent");

  if (!container) return;

  if (
    !window.AdminAPI?.isLoggedIn() ||
    !window.AdminAPI.hasRole("ADMIN")
  ) {
    closeBackendAdminDashboard();
    return;
  }

  const requestId = ++adminDashboardRequestId;

  container.replaceChildren(
    createAdminNotice("กำลังโหลดข้อมูล...")
  );

  if (AdminState.busy) {
    container.replaceChildren(
      createAdminNotice("กำลังบันทึกข้อมูล กรุณารอสักครู่"),
      adminGrayButton("โหลดใหม่", renderAdminTabContent)
    );

    return;
  }

  const renderer = backendAdminModules.get(activeAdminTab);

  if (!renderer) {
    container.replaceChildren(
      adminHeading("เมนูอยู่ระหว่างปรับปรุง"),
      createAdminNotice(
        "เมนูนี้ยังไม่เปิดใช้งาน เพื่อป้องกันการใช้ข้อมูล Local Storage เดิม"
      )
    );

    return;
  }

  try {
    await renderer(container, requestId);
  } catch (error) {
    if (adminIsCurrent(container, requestId)) {
      container.replaceChildren(
        createAdminNotice(error.message, true),
        adminGrayButton("ลองใหม่", renderAdminTabContent)
      );
    }
  }
}


// ============================================================
// 4. SAFE ADMIN MUTATIONS
// ============================================================

async function adminMutation(
  container,
  requestId,
  operation,
  confirmation = "",
  refreshOnFailure = false
) {
  requireBackendAdmin();

  if (
    AdminState.busy ||
    !adminIsCurrent(container, requestId)
  ) {
    return false;
  }

  if (confirmation && !window.confirm(confirmation)) {
    return false;
  }

  AdminState.busy = true;

  const controls = Array.from(
    container.querySelectorAll("button,input,select,textarea")
  ).map(element => ({
    element,
    disabled: element.disabled
  }));

  controls.forEach(item => {
    item.element.disabled = true;
  });

  let success = false;

  try {
    await operation();

    success = true;

  } catch (error) {
    if (adminIsCurrent(container, requestId)) {
      window.alert(
        error.message +
        "\nกรุณาตรวจสอบข้อมูลล่าสุดก่อนส่งคำสั่งซ้ำ"
      );
    }
  } finally {
    AdminState.busy = false;

    controls.forEach(item => {
      if (item.element.isConnected) {
        item.element.disabled = item.disabled;
      }
    });
  }

  if (
    (success || refreshOnFailure) &&
    adminIsCurrent(container, requestId)
  ) {
    await renderAdminTabContent();
  }

  return success;
}


// ============================================================
// 5. BACKEND DATA HELPERS
// ============================================================

async function adminLoadRooms() {
  return adminArray(
    await AdminAPI.getRooms(),
    "rooms"
  );
}

async function adminLoadStages() {
  return adminArray(
    await AdminAPI.getAdminStages(),
    "stages"
  );
}

async function adminLoadQuestions(stageId) {
  const data = await AdminAPI.getAdminQuestions({
    stage_id: stageId
  });

  return adminArray(data, "questions")
    .filter(q => String(q.stage_id) === String(stageId))
    .sort((a, b) =>
      Number(a.sort_order || 0) -
      Number(b.sort_order || 0)
    );
}

async function adminLoadRoomDetails(roomId) {
  return adminUnwrap(
    await AdminAPI.getRoomDetails({
      room_id: roomId
    })
  );
}

async function adminLoadParticipants(roomId) {
  return adminArray(
    await AdminAPI.getRoomParticipants({
      room_id: roomId
    }),
    "participants"
  );
}

function adminRoomSessions(details) {
  if (Array.isArray(details?.sessions)) {
    return details.sessions;
  }

  if (Array.isArray(details?.room_sessions)) {
    return details.room_sessions;
  }

  if (details?.active_session) {
    return [details.active_session];
  }

  return [];
}

function adminSessionRunning(session) {
  return [
    "ACTIVE",
    "COUNTDOWN",
    "PAUSED"
  ].includes(adminStatus(session.session_status));
}

function adminRoomHasActiveSession(details) {
  return adminRoomSessions(details).some(
    adminSessionRunning
  );
}

async function adminEnsureStageEditable(stageId) {
  const rooms = await adminLoadRooms();

  const related = rooms.filter(room =>
    String(room.stage_id) === String(stageId)
  );

  for (const room of related) {
    if (adminStatus(room.room_status) === "IN_PROGRESS") {
      throw new Error(
        "ไม่สามารถแก้ไขด่านหรือคำถามขณะมีกิจกรรมกำลังดำเนินอยู่"
      );
    }

    if (adminStatus(room.room_status) === "OPEN") {
      const details = await adminLoadRoomDetails(
        room.room_id
      );

      if (adminRoomHasActiveSession(details)) {
        throw new Error(
          "ด่านนี้กำลังถูกใช้ในกิจกรรม"
        );
      }
    }
  }
}

function adminChooseRoom(rooms) {
  const room = rooms.find(
    item => item.room_id === adminSelectedRoomId
  ) || rooms[0];

  adminSelectedRoomId = room?.room_id || null;

  return room;
}

function adminChooseStage(stages) {
  const stage = stages.find(
    item => item.stage_id === adminSelectedStageId
  ) || stages[0];

  adminSelectedStageId = stage?.stage_id || null;

  return stage;
}

function adminRoomSelector(rooms) {
  const select = adminSelect(
    rooms.map(room => ({
      value: room.room_id,
      label:
        "PIN " + room.room_pin +
        " — " + room.activity_name
    })),
    adminSelectedRoomId || ""
  );

  select.onchange = () => {
    adminSelectedRoomId = select.value;
    renderAdminTabContent();
  };

  return adminField("เลือกห้องอบรม", select);
}

function adminStageSelector(stages) {
  const select = adminSelect(
    stages.map(stage => ({
      value: stage.stage_id,
      label:
        stage.stage_name +
        (
          adminStatus(stage.status) === "ACTIVE"
            ? ""
            : " (ปิดใช้งาน)"
        )
    })),
    adminSelectedStageId || ""
  );

  select.onchange = () => {
    adminSelectedStageId = select.value;
    renderAdminTabContent();
  };

  return adminField("เลือกด่าน", select);
}


// ============================================================
// 6. DASHBOARD OVERVIEW
// ============================================================

async function renderBackendAdminOverview(
  container,
  requestId
) {
  const data = adminUnwrap(
    await AdminAPI.getDashboardOverview()
  );

  if (!adminIsCurrent(container, requestId)) return;

  const kpis = data?.kpis || {};

  const grid = createAdminUIElement(
    "div",
    "grid grid-cols-2 lg:grid-cols-4 gap-3"
  );

  grid.append(
    createAdminKPICard(
      "ห้องอบรมทั้งหมด",
      formatAdminNumber(kpis.total_rooms)
    ),
    createAdminKPICard(
      "ผู้เล่นออนไลน์",
      formatAdminNumber(kpis.active_players)
    ),
    createAdminKPICard(
      "กิจกรรมที่เสร็จสิ้น",
      formatAdminNumber(kpis.completed_sessions)
    ),
    createAdminKPICard(
      "ผลต่างคะแนนเฉลี่ย",
      formatAdminNumber(kpis.avg_score_gain, 2)
    )
  );

  const shortcuts = adminActions();

  shortcuts.append(
    adminGreenButton(
      "+ สร้างห้องอบรม",
      () => openAdminDashboard("rooms")
    ),
    createAdminActionButton(
      "ควบคุมกิจกรรม",
      () => openAdminDashboard("activity")
    ),
    createAdminActionButton(
      "จัดการคลังข้อสอบ",
      () => openAdminDashboard("questions")
    ),
    adminGrayButton(
      "รีเฟรช",
      renderAdminTabContent
    )
  );

  const logs = Array.isArray(data?.recent_logs)
    ? data.recent_logs
    : [];

  container.replaceChildren(
    adminHeading("Dashboard Overview"),
    grid,
    shortcuts,
    adminLoginHistory(
      "ประวัติการเข้าสู่ระบบ Admin",
      Array.isArray(data.admin_login_logs) ? data.admin_login_logs : [],
      "admin_id"
    ),
    adminLoginHistory(
      "ประวัติการเข้าสู่ระบบผู้เล่น",
      Array.isArray(data.player_login_logs) ? data.player_login_logs : [],
      "participant_id"
    ),
    adminHeading("กิจกรรมล่าสุด"),
    adminTable(
      ["วันเวลา", "Admin", "คำสั่ง", "รายละเอียด"],
      logs.map(log => [
        formatAdminDate(log.created_at),
        log.admin_id,
        log.action,
        log.details
      ])
    )
  );
}


// ============================================================
// 7. GAME ROOM MANAGEMENT
// ============================================================

function adminRenderRoomEditor(
  editor,
  container,
  requestId,
  stages,
  room = null
) {
  editor.replaceChildren();

  const editing = Boolean(room);

  const form = adminCard();

  const pin = adminInput(
    room?.room_pin || ""
  );

  pin.inputMode = "numeric";
  pin.maxLength = 6;
  pin.disabled = editing;

  const name = adminInput(
    room?.activity_name || ""
  );

  const description = adminTextarea(
    room?.description || ""
  );

  const stage = adminSelect(
    stages
      .filter(item =>
        adminStatus(item.status) === "ACTIVE" ||
        item.stage_id === room?.stage_id
      )
      .map(item => ({
        value: item.stage_id,
        label: item.stage_name
      })),
    room?.stage_id || ""
  );

  stage.disabled = editing;

  const date = adminInput(
    room?.activity_date
      ? String(room.activity_date).slice(0, 10)
      : adminToday(),
    "date"
  );

  const passing = adminInput(
    room?.passing_percent ?? 60,
    "number"
  );
  passing.min = "0";
  passing.max = "100";
  passing.step = "1";
  passing.disabled = Boolean(room?.passing_locked);
  const passingHint = createAdminUIElement(
    "p",
    "text-xs font-bold text-purple-800",
    ""
  );
  const refreshPassingHint = () => {
    const selected = stages.find(item => item.stage_id === stage.value);
    const total = Math.max(0, Math.floor(Number(selected?.question_limit) || 0));
    const percent = Math.min(100, Math.max(0, Math.round(Number(passing.value))));
    const minimum = total ? Math.ceil(total * percent / 100) : null;
    passingHint.textContent = minimum == null
      ? "เกณฑ์ผ่าน " + percent + "% ของจำนวนข้อในด่าน"
      : "ต้องตอบถูกอย่างน้อย " + minimum + " จาก " + total + " ข้อ (" + percent + "%)";
  };
  stage.addEventListener("change", refreshPassingHint);
  passing.addEventListener("input", refreshPassingHint);
  refreshPassingHint();

  const actions = adminActions();

  if (!editing) {
    actions.appendChild(
      adminGrayButton("สุ่ม PIN", () => {
        pin.value = String(
          100000 + Math.floor(Math.random() * 900000)
        );
      })
    );
  }

  actions.append(
    adminGreenButton(
      "บันทึกห้อง",
      async () => {
        const payload = {
          activity_name: adminText(
            name.value,
            "ชื่อกิจกรรม",
            200
          ),
          description: adminText(
            description.value,
            "รายละเอียด",
            2000,
            false
          ),
          activity_date: date.value,
          passing_percent: Math.round(Number(passing.value))
        };

        if (!payload.activity_date) {
          throw new Error("กรุณาเลือกวันที่จัดกิจกรรม");
        }

        if (!Number.isInteger(payload.passing_percent) || payload.passing_percent < 0 || payload.passing_percent > 100) {
          throw new Error("เกณฑ์ผ่านต้องเป็นจำนวนเต็ม 0–100");
        }

        if (editing && room.passing_locked) {
          delete payload.passing_percent;
        }

        if (!editing) {
          payload.room_pin = pin.value.trim();
          payload.stage_id = stage.value;

          if (!/^\d{4,6}$/.test(payload.room_pin)) {
            throw new Error("PIN ต้องเป็นตัวเลข 4–6 หลัก");
          }

          if (!payload.stage_id) {
            throw new Error("กรุณาเลือกด่าน");
          }
        }

        await adminMutation(
          container,
          requestId,
          async () => {
            if (editing) {
              const latest = await adminLoadRoomDetails(
                room.room_id
              );

              if (adminRoomHasActiveSession(latest)) {
                throw new Error(
                  "ไม่สามารถแก้ไขห้องระหว่างกิจกรรม"
                );
              }

              return AdminAPI.updateRoom({
                ...payload,
                room_id: room.room_id
              });
            }

            const result = adminUnwrap(
              await AdminAPI.createRoom(payload)
            );

            adminSelectedRoomId =
              result?.room?.room_id ||
              result?.room_id ||
              adminSelectedRoomId;
          }
        );
      }
    ),
    adminGrayButton("ยกเลิก", () => {
      editor.replaceChildren();
    })
  );

  form.append(
    adminHeading(
      editing ? "แก้ไขห้องอบรม" : "สร้างห้องอบรมใหม่"
    ),
    adminField("รหัสห้อง PIN", pin),
    adminField("ชื่อกิจกรรม", name),
    adminField("ด่าน", stage),
    adminField("รายละเอียด", description),
    adminField("วันที่จัดกิจกรรม", date),
    adminField("เกณฑ์ผ่าน (%)", passing),
    passingHint,
    actions
  );

  editor.appendChild(form);
}

async function renderBackendRoomManagement(
  container,
  requestId
) {
  const [rooms, stages] = await Promise.all([
    adminLoadRooms(),
    adminLoadStages()
  ]);

  if (!adminIsCurrent(container, requestId)) return;

  const editor = document.createElement("div");

  const toolbar = adminActions();

  toolbar.append(
    adminGreenButton("+ สร้างห้อง", () => {
      adminRenderRoomEditor(
        editor,
        container,
        requestId,
        stages
      );
    }),
    adminGrayButton("รีเฟรช", renderAdminTabContent)
  );

  const list = createAdminUIElement(
    "div",
    "space-y-3"
  );

  rooms.forEach(room => {
    const card = adminCard();

    const actions = adminActions();

    actions.append(
      createAdminActionButton(
        "ควบคุมกิจกรรม",
        () => {
          adminSelectedRoomId = room.room_id;
          openAdminDashboard("activity");
        }
      ),
      adminGrayButton(
        "รายชื่อผู้เล่น",
        () => {
          adminSelectedRoomId = room.room_id;
          openAdminDashboard("players");
        }
      ),
      adminGrayButton("คะแนน PRE / POST", () => {
        adminSelectedRoomId = room.room_id;
        window.selectAdminReportRoom(room.room_id);
        openAdminDashboard("reports");
      }),
      adminRedButton("ลบห้อง", () =>
        adminMutation(
          container,
          requestId,
          () => AdminAPI.deleteRoom({ room_id: room.room_id }),
          "ลบห้อง PIN " + room.room_pin + " และข้อมูลห้องนี้?"
        )
      ),
      adminGrayButton("แก้ไข", () => {
        adminRenderRoomEditor(
          editor,
          container,
          requestId,
          stages,
          room
        );
      })
    );

    if (
      ["OPEN", "IN_PROGRESS"].includes(
        adminStatus(room.room_status)
      )
    ) {
      actions.appendChild(
        adminRedButton("ปิดห้อง", () =>
          adminMutation(
            container,
            requestId,
            async () => {
              const details = await adminLoadRoomDetails(
                room.room_id
              );

              if (adminRoomHasActiveSession(details)) {
                throw new Error(
                  "กรุณาจัดการกิจกรรมที่กำลังดำเนินอยู่ก่อนปิดห้อง"
                );
              }

              return AdminAPI.closeRoom({
                room_id: room.room_id
              });
            },
            "ยืนยันการปิดห้อง PIN " + room.room_pin + "?"
          )
        )
      );
    }

    card.append(
      adminHeading(
        "PIN " + room.room_pin + " — " + room.activity_name
      ),
      createAdminUIElement(
        "p",
        "text-sm text-slate-600",
        room.description || ""
      ),
      createAdminUIElement(
        "p",
        "text-xs font-bold text-purple-800",
        "สถานะ: " + room.room_status +
        " | PRE: " + room.pretest_status +
        " | POST: " + room.posttest_status +
        " | เกณฑ์ผ่าน: " + (room.passing_percent ?? 60) + "%" +
        (room.min_correct_answers ? " (อย่างน้อย " + room.min_correct_answers + " ข้อ)" : "") +
        (room.passing_locked ? " | ล็อกเกณฑ์แล้ว" : "")
      ),
      actions
    );

    list.appendChild(card);
  });

  if (!rooms.length) {
    list.appendChild(
      createAdminNotice("ยังไม่มีห้องอบรม")
    );
  }

  container.replaceChildren(
    adminHeading("Game Room Management"),
    toolbar,
    editor,
    list
  );
}


// ============================================================
// 8. ACTIVITY CONTROL
// ============================================================

function paintActivityRoster(countNotice, tableHost, startButtons, participants) {
  const eligible = participants.filter(
    p => adminStatus(p.eligibility_status) === "ELIGIBLE"
  );

  const online = eligible.filter(
    p => adminStatus(p.connection_status) === "ONLINE"
  );

  countNotice.textContent =
    "ผู้มีสิทธิ์ " + eligible.length +
    " คน | ออนไลน์ " + online.length +
    " คน | อัปเดตอัตโนมัติ";

  startButtons.forEach(button => {
    button.disabled =
      button.dataset.blocked === "1" ||
      eligible.length === 0;
  });

  tableHost.replaceChildren(
    adminTable(
      ["ชื่อผู้เล่น", "การเชื่อมต่อ", "สิทธิ์"],
      participants.map(p => [
        p.player_name,
        p.connection_status,
        p.eligibility_status
      ])
    )
  );
}

function watchActivityRoster(container, requestId, roomId, apply) {
  stopActivityRosterWatch();

  async function pullRoster() {
    if (
      !adminIsCurrent(container, requestId) ||
      activityRosterBusy ||
      AdminState.busy
    ) {
      return;
    }

    activityRosterBusy = true;

    try {
      const participants = await adminLoadParticipants(roomId);

      if (adminIsCurrent(container, requestId)) {
        apply(participants);
      }
    } catch (error) {
      console.warn(
        "[ADMIN] roster refresh failed:",
        error?.message
      );
    } finally {
      activityRosterBusy = false;
    }
  }

  function loop() {
    activityRosterTimer = setTimeout(async () => {
      await pullRoster();

      if (adminIsCurrent(container, requestId)) {
        loop();
      }
    }, 1500);
  }

  loop();

  const script = document.querySelector('script[src*="admin.js"]');
  const base = script
    ? script.src.replace(/admin\.js(?:\?.*)?$/, "")
    : "js/";

  import(base + "hybrid-realtime.js").then(module => {
    if (!adminIsCurrent(container, requestId)) return;

    activityRosterUnsub = module.subscribeLobbySignal(() => {
      pullRoster();
    });
  }).catch(() => {});
}

async function renderBackendActivityControl(
  container,
  requestId
) {
  const rooms = await adminLoadRooms();

  if (!adminIsCurrent(container, requestId)) return;

  const room = adminChooseRoom(rooms);

  if (!room) {
    container.replaceChildren(
      createAdminNotice("กรุณาสร้างห้องอบรมก่อน")
    );

    return;
  }

  const [details, participants] = await Promise.all([
    adminLoadRoomDetails(room.room_id),
    adminLoadParticipants(room.room_id)
  ]);

  if (!adminIsCurrent(container, requestId)) return;

  const currentRoom = details?.room || room;

  const sessions = adminRoomSessions(details);

  const activeSessions = sessions.filter(
    adminSessionRunning
  );

  const eligible = participants.filter(
    p => adminStatus(p.eligibility_status) === "ELIGIBLE"
  );

  const toolbar = adminActions();

  toolbar.append(
    adminGrayButton("รีเฟรชสถานะ", renderAdminTabContent),
    adminGrayButton(
      "รายชื่อผู้เล่น",
      () => openAdminDashboard("players")
    )
  );

  const sessionGrid = createAdminUIElement(
    "div",
    "grid grid-cols-1 md:grid-cols-2 gap-3"
  );

  ["PRE", "POST"].forEach(type => {
    const card = adminCard();

    const status = type === "PRE"
      ? currentRoom.pretest_status
      : currentRoom.posttest_status;

    const start = adminGreenButton(
      "เริ่ม " + type + "-TEST",
      () => adminMutation(
        container,
        requestId,
        async () => {
          const latest = await adminLoadRoomDetails(
            room.room_id
          );

          if (adminRoomHasActiveSession(latest)) {
            throw new Error("มีกิจกรรมกำลังดำเนินอยู่");
          }

          return AdminAPI.startActivity({
            room_id: room.room_id,
            session_type: type
          });
        },
        "ยืนยันเริ่ม " + type +
          "-TEST ห้อง PIN " + room.room_pin + "?"
      )
    );

    const blocked =
      activeSessions.length > 0 ||
      !["OPEN", "IN_PROGRESS"].includes(
        adminStatus(currentRoom.room_status)
      ) ||
      (
        type === "POST" &&
        adminStatus(currentRoom.pretest_status) !== "COMPLETED"
      ) ||
      adminStatus(status) === "COMPLETED";

    start.dataset.blocked = blocked ? "1" : "0";
    start.disabled = blocked || eligible.length === 0;

    card.append(
      adminHeading(type + "-TEST"),
      createAdminNotice("สถานะ: " + status),
      start
    );

    sessionGrid.appendChild(card);
  });

  const sessionList = createAdminUIElement(
    "div",
    "space-y-3"
  );

  activeSessions.forEach(session => {
    const card = adminCard();

    const actions = adminActions();

    const payload = {
      room_id: room.room_id,
      session_id: session.session_id
    };

    if (adminStatus(session.session_status) === "ACTIVE") {
      actions.appendChild(
        adminGrayButton("พักกิจกรรม", () =>
          adminMutation(
            container,
            requestId,
            () => AdminAPI.pauseActivity(payload),
            "ต้องการพักกิจกรรมหรือไม่?", true
          )
        )
      );
    }

    if (adminStatus(session.session_status) === "PAUSED") {
      actions.appendChild(
        adminGreenButton("ดำเนินกิจกรรมต่อ", () =>
          adminMutation(
            container,
            requestId,
            () => AdminAPI.resumeActivity(payload), "", true
          )
        )
      );
    }

    actions.appendChild(
      adminRedButton("ยกเลิกกิจกรรม", () =>
        adminMutation(
          container,
          requestId,
          () => AdminAPI.cancelActivity(payload),
          "ยืนยันการยกเลิกกิจกรรมนี้?", true
        )
      )
    );

    card.append(
      adminHeading(
        session.session_type + " — " + session.session_status
      ),
      createAdminUIElement(
        "p",
        "text-xs text-slate-500",
        "Session ID: " + session.session_id
      ),
      actions
    );

    sessionList.appendChild(card);
  });

  const countNotice = createAdminNotice("");
  const tableHost = document.createElement("div");
  const startButtons = [...sessionGrid.querySelectorAll("button")];

  paintActivityRoster(
    countNotice,
    tableHost,
    startButtons,
    participants
  );

  container.replaceChildren(
    adminHeading("Activity Control"),
    adminRoomSelector(rooms),
    toolbar,
    countNotice,
    sessionGrid,
    sessionList,
    adminHeading("ผู้เข้าร่วมกิจกรรม"),
    tableHost
  );

  watchActivityRoster(
    container,
    requestId,
    room.room_id,
    nextParticipants => paintActivityRoster(
      countNotice,
      tableHost,
      startButtons,
      nextParticipants
    )
  );
}


// ============================================================
// 9. PARTICIPANT MANAGEMENT
// ============================================================

async function renderBackendParticipantManagement(
  container,
  requestId
) {
  const rooms = await adminLoadRooms();

  if (!adminIsCurrent(container, requestId)) return;

  const room = adminChooseRoom(rooms);

  if (!room) {
    container.replaceChildren(
      createAdminNotice("ยังไม่มีห้องอบรม")
    );

    return;
  }

  const participants = await adminLoadParticipants(
    room.room_id
  );

  if (!adminIsCurrent(container, requestId)) return;

  const search = adminInput("", "search");
  search.placeholder = "ค้นหาชื่อผู้เล่น";

  const status = adminSelect([
    { value: "ALL", label: "ทุกสถานะ" },
    { value: "ONLINE", label: "ออนไลน์" },
    { value: "OFFLINE", label: "ออฟไลน์" },
    { value: "DISQUALIFIED", label: "ถูกตัดสิทธิ์" }
  ]);

  const tableArea = document.createElement("div");

  function renderList() {
    const keyword = search.value.trim().toLowerCase();

    const filtered = participants.filter(p => {
      const matchName = String(p.player_name || "")
        .toLowerCase()
        .includes(keyword);

      const matchStatus =
        status.value === "ALL" ||
        adminStatus(p.connection_status) === status.value ||
        adminStatus(p.eligibility_status) === status.value;

      return matchName && matchStatus;
    });

    tableArea.replaceChildren(
      adminTable(
        [
          "ชื่อผู้เล่น",
          "การเชื่อมต่อ",
          "สิทธิ์",
          "บัญชี",
          "จัดการ"
        ],
        filtered.map(p => {
          const action = adminRedButton(
            "ตัดสิทธิ์",
            () => adminMutation(
              container,
              requestId,
              async () => {
                const latest = await adminLoadParticipants(
                  room.room_id
                );

                const target = latest.find(item =>
                  item.participant_id === p.participant_id
                );

                if (!target) {
                  throw new Error("ไม่พบผู้เล่นในห้องนี้");
                }

                if (
                  adminStatus(target.eligibility_status) ===
                  "DISQUALIFIED"
                ) {
                  throw new Error("ผู้เล่นถูกตัดสิทธิ์แล้ว");
                }

                return AdminAPI.disqualifyParticipant({
                  room_id: room.room_id,
                  participant_id: p.participant_id
                });
              },
              "ยืนยันตัดสิทธิ์ " + p.player_name + "?"
            )
          );

          action.disabled =
            adminStatus(p.eligibility_status) === "DISQUALIFIED";

          return [
            p.player_name,
            p.connection_status,
            p.eligibility_status,
            p.account_id ? "เชื่อมบัญชีแล้ว" : "ไม่พบ Account ID",
            action
          ];
        })
      )
    );
  }

  search.oninput = renderList;
  status.onchange = renderList;

  container.replaceChildren(
    adminHeading("Participant Management"),
    adminRoomSelector(rooms),
    adminGrayButton("รีเฟรช", renderAdminTabContent),
    createAdminNotice(
      "ผู้เข้าร่วมทั้งหมด " + participants.length + " คน"
    ),
    adminField("ค้นหา", search),
    adminField("กรองสถานะ", status),
    tableArea
  );

  renderList();
}


// ============================================================
// 10. STAGE MANAGEMENT
// ============================================================

function adminRenderStageEditor(
  editor,
  container,
  requestId,
  stage = null
) {
  editor.replaceChildren();

  const editing = Boolean(stage);

  const card = adminCard();

  const name = adminInput(stage?.stage_name || "");
  const description = adminTextarea(stage?.description || "");

  const themes = [
    { value: "opac", label: "OPAC ห้องสมุดยามค่ำ" },
    { value: "explorer", label: "Explorer ห้องสำรวจ" },
    { value: "haunted", label: "Haunted ห้องลึกลับ" },
    { value: "christmas", label: "Christmas ห้องสมุดคริสต์มาส" }
  ];

  if (stage?.theme && !themes.some(item => item.value === stage.theme)) {
    themes.push({ value: stage.theme, label: stage.theme });
  }

  const theme = adminSelect(
    themes,
    stage?.theme || "explorer"
  );

  const limit = adminInput(
    stage?.question_limit ?? 10,
    "number"
  );

  limit.min = "1";
  limit.max = "100";
  limit.step = "1";

  const status = adminSelect(
    [
      { value: "ACTIVE", label: "เปิดใช้งาน" },
      { value: "INACTIVE", label: "ปิดใช้งาน" }
    ],
    editing
      ? adminStatus(stage.status)
      : "INACTIVE"
  );

  status.disabled = !editing;

  const actions = adminActions();

  actions.append(
    adminGreenButton("บันทึกด่าน", async () => {
      const payload = {
        stage_name: adminText(
          name.value,
          "ชื่อด่าน",
          200
        ),
        description: adminText(
          description.value,
          "รายละเอียด",
          2000,
          false
        ),
        theme: theme.value,
        question_limit: adminInteger(
          limit.value,
          "จำนวนคำถาม",
          1,
          100
        ),
        status: editing ? status.value : "INACTIVE"
      };

      await adminMutation(
        container,
        requestId,
        async () => {
          if (editing) {
            await adminEnsureStageEditable(stage.stage_id);

            if (payload.status === "ACTIVE") {
              const questions = await adminLoadQuestions(
                stage.stage_id
              );

              const active = questions.filter(
                q => adminIsTrue(q.is_active)
              );

              if (active.length < payload.question_limit) {
                throw new Error(
                  "จำนวนคำถามที่เปิดใช้งานไม่เพียงพอ"
                );
              }
            }

            return AdminAPI.updateStage({
              ...payload,
              stage_id: stage.stage_id
            });
          }

          return AdminAPI.createStage(payload);
        }
      );
    }),
    adminGrayButton("ยกเลิก", () => {
      editor.replaceChildren();
    })
  );

  card.append(
    adminHeading(editing ? "แก้ไขด่าน" : "เพิ่มด่าน"),
    adminField("ชื่อด่าน", name),
    adminField("รายละเอียด", description),
    adminField("ธีม", theme),
    adminField("จำนวนคำถามต่อเกม", limit),
    adminField("สถานะ", status),
    actions
  );

  editor.appendChild(card);
}

async function renderBackendStageManagement(
  container,
  requestId
) {
  const stages = await adminLoadStages();

  if (!adminIsCurrent(container, requestId)) return;

  const editor = document.createElement("div");

  const toolbar = adminActions();

  toolbar.append(
    adminGreenButton("+ เพิ่มด่าน", () => {
      adminRenderStageEditor(
        editor,
        container,
        requestId
      );
    }),
    adminGrayButton("รีเฟรช", renderAdminTabContent)
  );

  const list = createAdminUIElement("div", "space-y-3");

  stages.forEach(stage => {
    const card = adminCard();

    const actions = adminActions();

    actions.append(
      createAdminActionButton(
        "คลังข้อสอบ",
        () => {
          adminSelectedStageId = stage.stage_id;
          openAdminDashboard("questions");
        }
      ),
      adminGrayButton("แก้ไขด่าน", () => {
        adminRenderStageEditor(
          editor,
          container,
          requestId,
          stage
        );
      })
    );

    card.append(
      adminHeading(stage.stage_name),
      createAdminUIElement(
        "p",
        "text-sm text-slate-600",
        stage.description || ""
      ),
      createAdminUIElement(
        "p",
        "text-xs font-bold text-purple-800",
        "สถานะ: " + stage.status +
        " | ธีม: " + stage.theme +
        " | คำถามต่อเกม: " + stage.question_limit
      ),
      createAdminUIElement(
        "p",
        "text-xs text-slate-500",
        "คำถามที่เปิดใช้งาน: " +
          (stage.active_question_count ?? "-") +
        " / " + (stage.question_count ?? "-")
      ),
      actions
    );

    const image = adminImagePreview(stage.background);

    if (image) card.appendChild(image);

    list.appendChild(card);
  });

  if (!stages.length) {
    list.appendChild(
      createAdminNotice("ยังไม่มีด่าน")
    );
  }

  container.replaceChildren(
    adminHeading("Stage Management"),
    toolbar,
    editor,
    list
  );
}


// ============================================================
// 11. QUESTION BANK VALIDATION
// ============================================================

function adminValidateQuestion(raw) {
  const options = [
    raw.option_a,
    raw.option_b,
    raw.option_c,
    raw.option_d
  ].map((value, index) =>
    adminText(
      value,
      "ตัวเลือก " + ["A", "B", "C", "D"][index],
      1000
    )
  );

  const normalized = options.map(value =>
    value.normalize("NFKC").toLowerCase()
  );

  if (new Set(normalized).size !== 4) {
    throw new Error("ตัวเลือกคำตอบต้องไม่ซ้ำกัน");
  }

  const correct = adminStatus(raw.correct_answer);

  if (!["A", "B", "C", "D"].includes(correct)) {
    throw new Error("กรุณาเลือกคำตอบที่ถูกต้อง");
  }

  if (!raw.stage_id) {
    throw new Error("ไม่พบ Stage ID");
  }

  return {
    stage_id: String(raw.stage_id),

    question_text: adminText(
      raw.question_text,
      "คำถาม",
      2000
    ),

    option_a: options[0],
    option_b: options[1],
    option_c: options[2],
    option_d: options[3],

    correct_answer: correct,

    explanation: adminText(
      raw.explanation,
      "คำอธิบาย",
      3000,
      false
    ),

    score: adminInteger(
      raw.score,
      "คะแนน",
      1,
      10000
    ),

    image_url: adminImageURL(raw.image_url),

    sort_order: adminInteger(
      raw.sort_order,
      "ลำดับคำถาม",
      1,
      100000
    ),

    is_active: adminIsTrue(raw.is_active)
  };
}


// ============================================================
// 12. QUESTION EDITOR
// ============================================================

function adminRenderQuestionEditor(
  editor,
  container,
  requestId,
  stage,
  questions,
  question = null
) {
  if (AdminState.busy) return;

  if (
    editor.childElementCount &&
    !window.confirm("ยกเลิกข้อมูลที่ยังไม่ได้บันทึกหรือไม่?")
  ) {
    return;
  }

  editor.replaceChildren();

  const editing = Boolean(question);

  const card = adminCard();

  const text = adminTextarea(
    question?.question_text || ""
  );

  text.maxLength = 2000;

  const optionA = adminInput(question?.option_a || "");
  const optionB = adminInput(question?.option_b || "");
  const optionC = adminInput(question?.option_c || "");
  const optionD = adminInput(question?.option_d || "");

  const correct = adminSelect(
    [
      { value: "", label: "-- เลือกเฉลย --" },
      { value: "A", label: "ตัวเลือก A" },
      { value: "B", label: "ตัวเลือก B" },
      { value: "C", label: "ตัวเลือก C" },
      { value: "D", label: "ตัวเลือก D" }
    ],
    adminStatus(question?.correct_answer)
  );

  const explanation = adminTextarea(
    question?.explanation || ""
  );

  const score = adminInput(
    question?.score ?? 100,
    "number"
  );

  score.min = "1";
  score.max = "10000";

  const maxOrder = questions.reduce(
    (max, q) =>
      Math.max(max, Number(q.sort_order) || 0),
    0
  );

  const order = adminInput(
    question?.sort_order ?? maxOrder + 1,
    "number"
  );

  order.min = "1";
  order.max = "100000";

  const status = adminSelect(
    [
      { value: "TRUE", label: "เปิดใช้งาน" },
      { value: "FALSE", label: "ปิดใช้งาน" }
    ],
    editing
      ? String(adminIsTrue(question.is_active)).toUpperCase()
      : "TRUE"
  );

  const imageURL = adminInput(
    question?.image_url || "",
    "url"
  );

  imageURL.placeholder = "https://...";

  const preview = document.createElement("div");

  function updatePreview() {
    preview.replaceChildren();

    const image = adminImagePreview(imageURL.value);

    if (image) preview.appendChild(image);
  }

  let imageId = question?.image_id || null;
  let selectedImage = null;
  const picker = document.createElement("input");
  picker.type = "file"; picker.accept = "image/png,image/jpeg,image/webp";
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 2097152) { picker.value=''; alert('รองรับ JPG PNG WebP ไม่เกิน 2 MB'); return; }
    selectedImage = file;
    const reader = new FileReader();
    reader.onload = () => { if(selectedImage !== file)return; const img = document.createElement('img'); img.src=reader.result; img.style.maxWidth='240px'; preview.replaceChildren(img); };
    reader.onerror = () => { selectedImage=null; picker.value=''; alert('อ่านรูปไม่ได้'); };
    reader.readAsDataURL(file);
  };
  const removeImage = adminGrayButton('นำรูปออก',()=>{selectedImage=null;imageId=null;picker.value='';imageURL.value='';updatePreview();});
  imageURL.onchange = () => { selectedImage=null;imageId=null;picker.value='';updatePreview(); };

  updatePreview();

  const optionsGrid = createAdminUIElement(
    "div",
    "grid grid-cols-1 md:grid-cols-2 gap-3"
  );

  optionsGrid.append(
    adminField("ตัวเลือก A", optionA),
    adminField("ตัวเลือก B", optionB),
    adminField("ตัวเลือก C", optionC),
    adminField("ตัวเลือก D", optionD)
  );

  const settingsGrid = createAdminUIElement(
    "div",
    "grid grid-cols-1 md:grid-cols-3 gap-3"
  );

  settingsGrid.append(
    adminField("คะแนน", score),
    adminField("ลำดับ", order),
    adminField("สถานะ", status)
  );

  const actions = adminActions();

  actions.append(
    adminGreenButton(
      editing ? "บันทึกการแก้ไข" : "เพิ่มคำถาม",
      async () => {
        const payload = adminValidateQuestion({
          stage_id: stage.stage_id,
          question_text: text.value,
          option_a: optionA.value,
          option_b: optionB.value,
          option_c: optionC.value,
          option_d: optionD.value,
          correct_answer: correct.value,
          explanation: explanation.value,
          score: score.value,
          image_url: imageURL.value,
          sort_order: order.value,
          is_active: status.value === "TRUE"
        });

        await adminMutation(
          container,
          requestId,
          async () => {
            await adminEnsureStageEditable(stage.stage_id);
            if(selectedImage){
              const file=selectedImage;
              const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});
              const uploaded=await AdminAPI.uploadAsset({category:'Questions',fileName:file.name,mimeType:file.type,base64Data:data.split(',')[1]});
              payload.image_url=uploaded.url;imageId=uploaded.fileId;imageURL.value=uploaded.url;selectedImage=null;picker.value='';updatePreview();
            }
            payload.image_id=imageId;
            if (editing) {
              return AdminAPI.updateQuestion({
                ...payload,
                question_id: question.question_id
              });
            }

            return AdminAPI.addQuestion(payload);
          }
        );
      }
    ),
    adminGrayButton("ยกเลิก", () => {
      editor.replaceChildren();
    })
  );

  card.append(
    adminHeading(
      editing ? "แก้ไขคำถาม" : "เพิ่มคำถามใหม่"
    ),
    createAdminNotice("ด่าน: " + stage.stage_name),
    adminField("โจทย์คำถาม", text),
    optionsGrid,
    adminField("คำตอบที่ถูกต้อง", correct),
    adminField("คำอธิบายเฉลย", explanation),
    settingsGrid,
    adminField("URL รูปภาพ", imageURL),
    adminField("Upload Image (2 MB)", picker),
    removeImage,
    preview,
    actions
  );

  editor.appendChild(card);

  editor.scrollIntoView({
    behavior: "smooth",
    block: "nearest"
  });
}


// ============================================================
// 13. QUESTION BANK MANAGEMENT
// ============================================================

async function renderBackendAdminQuestions(
  container,
  requestId
) {
  const stages = await adminLoadStages();

  if (!adminIsCurrent(container, requestId)) return;

  const stage = adminChooseStage(stages);

  if (!stage) {
    container.replaceChildren(
      createAdminNotice("กรุณาสร้างด่านก่อนเพิ่มคำถาม")
    );

    return;
  }

  const questions = await adminLoadQuestions(
    stage.stage_id
  );

  if (!adminIsCurrent(container, requestId)) return;

  const editor = document.createElement("div");

  const toolbar = adminActions();

  toolbar.append(
    adminGreenButton("+ เพิ่มคำถาม", () => {
      adminRenderQuestionEditor(
        editor,
        container,
        requestId,
        stage,
        questions
      );
    }),
    adminGrayButton("รีเฟรช", () => {
      if (
        editor.childElementCount &&
        !window.confirm("ยกเลิกข้อมูลที่ยังไม่ได้บันทึกหรือไม่?")
      ) {
        return;
      }

      renderAdminTabContent();
    })
  );

   const importFile = document.createElement('input');
  importFile.type = 'file';
  importFile.accept = '.json,application/json';
  const importNotice = createAdminUIElement('p', 'text-sm font-bold text-slate-700', 'เลือกไฟล์ JSON เพื่อนำเข้าด่าน ' + stage.stage_id);
  const saveImport = adminGreenButton('บันทึกไฟล์', async () => {
    if (saveImport.disabled || AdminState.busy) return;
    saveImport.disabled = true;
    importFile.disabled = true;
    try {
      const file = importFile.files[0];
      if (!file || !/\.json$/i.test(file.name) || file.size > 2000000) throw new Error('เลือกไฟล์ JSON ไม่เกิน 2 MB');
      const doc = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      const rows = Array.isArray(doc) ? doc : doc?.questions;
      if (!Array.isArray(rows) || !rows.length || rows.length > 5000) throw new Error('ต้องมีคำถาม 1–5000 ข้อ');
      const now = new Date().toISOString();
      const normalized = rows.map((q, i) => {
        if (!q || typeof q !== 'object') throw new Error('คำถามข้อ ' + (i+1) + ' ไม่ถูกต้อง');
        const opts = Array.isArray(q.options) ? q.options : Array.isArray(q.choices) ? q.choices : [q.option_a,q.option_b,q.option_c,q.option_d];
        const text = v => typeof v === 'string' ? v.trim() : '';
        const choices = opts.map(text);
        const question = text(q.question_text ?? q.question);
        const index = q.correctAnswerIndex;
        if (index !== undefined && (!Number.isInteger(index) || index < 0 || index > 3)) throw new Error('ข้อ '+(i+1)+': correctAnswerIndex ต้องเป็น 0–3');
        const raw = text(q.correct_answer ?? q.answer ?? (index === undefined ? '' : 'ABCD'[index]));
        const letter = raw.toUpperCase();
        const answer = /^[A-D]$/.test(letter) ? letter : choices.includes(raw) ? 'ABCD'[choices.indexOf(raw)] : '';
        if (!question || choices.length !== 4 || choices.some(v=>!v) || new Set(choices.map(v=>v.normalize('NFKC').toLowerCase())).size !== 4 || !answer) throw new Error('ข้อ '+(i+1)+': ตรวจสอบคำถาม ตัวเลือก 4 ข้อ และเฉลย A–D');
        return {question_id:'QST_'+crypto.randomUUID(),stage_id:String(stage.stage_id),question_text:question,option_a:choices[0],option_b:choices[1],option_c:choices[2],option_d:choices[3],correct_answer:answer,explanation:text(q.explanation),score:Number(q.score ?? 100),sort_order:Math.max(0,...questions.map(v=>Number(v.sort_order)||0))+i+1,is_active:q.is_active == null ? true : adminIsTrue(q.is_active),image_url:text(q.image_url),image_id:q.image_id ?? null,created_at:now,updated_at:now};
      });
      normalized.forEach(q => adminValidateQuestion(q));
      const payload = {schema_version:'1.0.0',questions:normalized,mode:'APPEND',stage_id:String(stage.stage_id)};
      importNotice.textContent = 'กำลังตรวจสอบไฟล์และเชื่อมต่อระบบ...';
      let preview;
      try { await adminEnsureStageEditable(stage.stage_id); preview = adminUnwrap(await AdminAPI.previewQuestionsImport(payload)); }
      catch(e) { throw new Error('ตรวจสอบก่อนนำเข้าไม่สำเร็จ: '+e.message); }
      if (!adminIsCurrent(container, requestId)) return;
      if (!preview || !Number.isInteger(preview.added) || !preview.expected_version || !preview.preview_hash) throw new Error('ผล Preview ไม่ถูกต้อง');
      if (!window.confirm('เพิ่ม '+preview.added+' ข้อในด่าน '+stage.stage_id+' โดยไม่ลบคำถามเดิม ยืนยันหรือไม่?')) { importNotice.textContent='ยกเลิกการนำเข้า'; return; }
      importNotice.textContent='กำลังบันทึกคำถาม...';
      const ok = await adminMutation(container,requestId,async()=>{
        await adminEnsureStageEditable(stage.stage_id);
        const result=adminUnwrap(await AdminAPI.importQuestionsJSON({...payload,expected_version:preview.expected_version,preview_hash:preview.preview_hash,confirmed:true}));
        window.alert('บันทึกสำเร็จ: '+result.added+' ข้อ');
      });
      if (!ok) importNotice.textContent='ยังไม่ยืนยันการบันทึก กรุณารีเฟรชตรวจสอบก่อนลองใหม่';
    } catch(e) { importNotice.textContent=e.message; window.alert(e.message); }
    finally { saveImport.disabled=false; importFile.disabled=false; }
  });
  saveImport.disabled = true;
  importFile.addEventListener('change',()=>{saveImport.disabled=!importFile.files.length;importNotice.textContent=importFile.files.length?'เลือกไฟล์แล้ว: '+importFile.files[0].name:'ยังไม่ได้เลือกไฟล์';});
  importFile.hidden = true;
  const fileActions = createAdminUIElement("div", "flex flex-row flex-nowrap items-center gap-2 overflow-x-auto");
  const exportScope=adminSelect([{value:'STAGE',label:'ด่านนี้'},{value:'ALL',label:'ทั้งหมด'}],'STAGE');
  exportScope.className = exportScope.className.replace("w-full", "w-auto shrink-0");
  fileActions.append(
    importFile,
    adminGrayButton("Import JSON", () => importFile.click()),
    exportScope,
    adminGrayButton("Export JSON", async () => {
      try{const doc=adminUnwrap(await AdminAPI.exportQuestionsJSON(exportScope.value==='STAGE'?{stage_id:stage.stage_id}:{}));const url=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='buulibq-questions-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){alert(e.message);}
    }),
    saveImport
  );
  toolbar.append(fileActions, importNotice);


  const activeCount = questions.filter(
    q => adminIsTrue(q.is_active)
  ).length;

  const stats = createAdminUIElement(
    "div",
    "grid grid-cols-2 lg:grid-cols-4 gap-3"
  );

  stats.append(
    createAdminKPICard("คำถามทั้งหมด", questions.length),
    createAdminKPICard("เปิดใช้งาน", activeCount),
    createAdminKPICard(
      "ปิดใช้งาน",
      questions.length - activeCount
    ),
    createAdminKPICard(
      "จำนวนข้อต่อเกม",
      stage.question_limit
    )
  );

  const stageSelect = adminSelect(
    stages.map(item => ({
      value: item.stage_id,
      label: item.stage_name
    })),
    stage.stage_id
  );

  stageSelect.onchange = () => {
    if (
      editor.childElementCount &&
      !window.confirm("ยกเลิกข้อมูลที่ยังไม่ได้บันทึกหรือไม่?")
    ) {
      stageSelect.value = stage.stage_id;
      return;
    }

    adminSelectedStageId = stageSelect.value;
    AdminState.questionSearch = "";
    AdminState.questionStatus = "ALL";

    renderAdminTabContent();
  };

  const search = adminInput(
    AdminState.questionSearch,
    "search"
  );

  search.placeholder = "ค้นหาคำถาม...";

  const filter = adminSelect(
    [
      { value: "ALL", label: "ทุกสถานะ" },
      { value: "ACTIVE", label: "เปิดใช้งาน" },
      { value: "INACTIVE", label: "ปิดใช้งาน" }
    ],
    AdminState.questionStatus
  );

  const list = createAdminUIElement(
    "div",
    "space-y-3"
  );

  const count = createAdminUIElement(
    "p",
    "text-xs text-slate-500"
  );

  function renderList() {
    if (AdminState.busy) return;

    list.replaceChildren();

    const keyword = search.value
      .normalize("NFKC")
      .trim()
      .toLowerCase();

    const filtered = questions.filter(q => {
      const active = adminIsTrue(q.is_active);

      const statusMatch =
        filter.value === "ALL" ||
        (filter.value === "ACTIVE" && active) ||
        (filter.value === "INACTIVE" && !active);

      const searchable = [
        q.question_id,
        q.question_text,
        q.option_a,
        q.option_b,
        q.option_c,
        q.option_d,
        q.explanation
      ].join(" ")
        .normalize("NFKC")
        .toLowerCase();

      return statusMatch && searchable.includes(keyword);
    });

    count.textContent =
      "แสดง " + filtered.length +
      " จาก " + questions.length + " คำถาม";

    filtered.forEach(question => {
      const card = adminCard();

      const active = adminIsTrue(question.is_active);

      const index = questions.findIndex(
        q => q.question_id === question.question_id
      );

      const meta = createAdminUIElement(
        "div",
        "text-xs font-bold text-purple-800",
        "ข้อ " + question.sort_order +
        " | " + question.score + " คะแนน | "
      );

      meta.append(
        createAdminUIElement(
          "span",
          active ? "text-green-600" : "text-red-600",
          active ? "เปิดใช้งาน" : "ปิดใช้งาน"
        )
      );

      card.append(
        meta,
        createAdminUIElement(
          "h4",
          "font-extrabold text-slate-800 whitespace-pre-wrap",
          question.question_text
        )
      );

      const image = adminImagePreview(question.image_url);

      if (image) card.appendChild(image);

      const optionGrid = createAdminUIElement(
        "div",
        "grid grid-cols-1 md:grid-cols-2 gap-2"
      );

      ["A", "B", "C", "D"].forEach(letter => {
        const correct =
          adminStatus(question.correct_answer) === letter;

        optionGrid.appendChild(
          createAdminUIElement(
            "div",
            correct
              ? "p-2 rounded-xl bg-green-50 border border-green-300 text-green-800 text-sm"
              : "p-2 rounded-xl bg-slate-50 border border-slate-200 text-sm",
            letter + ". " +
            question["option_" + letter.toLowerCase()] +
            (correct ? " ✓" : "")
          )
        );
      });

      const actions = adminActions();

      const edit = createAdminActionButton(
        "แก้ไข",
        () => adminRenderQuestionEditor(
          editor,
          container,
          requestId,
          stage,
          questions,
          question
        )
      );

      const toggle = adminGrayButton(
        active ? "ปิดใช้งาน" : "เปิดใช้งาน",
        () => adminMutation(
          container,
          requestId,
          async () => {
            await adminEnsureStageEditable(stage.stage_id);

            const latest = await adminLoadQuestions(
              stage.stage_id
            );

            const target = latest.find(q =>
              q.question_id === question.question_id
            );

            if (!target) {
              throw new Error("ไม่พบคำถาม");
            }

            if (adminIsTrue(target.is_active) === !active) {
              return;
            }

            if (active && adminStatus(stage.status) === "ACTIVE") {
              const remaining = latest.filter(q =>
                q.question_id !== question.question_id &&
                adminIsTrue(q.is_active)
              ).length;

              if (remaining < Number(stage.question_limit)) {
                throw new Error(
                  "จำนวนคำถามที่เปิดใช้งานจะไม่เพียงพอต่อเกม"
                );
              }
            }

            return AdminAPI.updateQuestion({
              question_id: question.question_id,
              is_active: !active
            });
          },
          "ยืนยันเปลี่ยนสถานะคำถาม?"
        )
      );

      async function moveQuestion(direction) {
        const targetIndex = index + direction;

        if (
          targetIndex < 0 ||
          targetIndex >= questions.length
        ) {
          return;
        }

        const orderedIds = questions.map(
          q => q.question_id
        );

        [
          orderedIds[index],
          orderedIds[targetIndex]
        ] = [
          orderedIds[targetIndex],
          orderedIds[index]
        ];

        await adminMutation(
          container,
          requestId,
          async () => {
            await adminEnsureStageEditable(stage.stage_id);

            const latest = await adminLoadQuestions(
              stage.stage_id
            );

            const latestIds = latest.map(
              q => q.question_id
            );

            const originalIds = questions.map(
              q => q.question_id
            );

            if (
              JSON.stringify(latestIds) !==
              JSON.stringify(originalIds)
            ) {
              throw new Error(
                "ลำดับคำถามถูกเปลี่ยน กรุณารีเฟรชข้อมูล"
              );
            }

            return AdminAPI.reorderQuestions({
              stage_id: stage.stage_id,
              ordered_ids: orderedIds
            });
          }
        );
      }

      const up = adminGrayButton(
        "↑ เลื่อนขึ้น",
        () => moveQuestion(-1)
      );

      const down = adminGrayButton(
        "↓ เลื่อนลง",
        () => moveQuestion(1)
      );

      const remove = adminRedButton(
        "ลบคำถาม",
        () => adminMutation(
          container,
          requestId,
          async () => {
            await adminEnsureStageEditable(stage.stage_id);

            const latest = await adminLoadQuestions(
              stage.stage_id
            );

            const target = latest.find(q =>
              q.question_id === question.question_id
            );

            if (!target) {
              throw new Error("ไม่พบคำถาม");
            }

            if (
              adminIsTrue(target.is_active) &&
              adminStatus(stage.status) === "ACTIVE"
            ) {
              const remaining = latest.filter(q =>
                q.question_id !== question.question_id &&
                adminIsTrue(q.is_active)
              ).length;

              if (remaining < Number(stage.question_limit)) {
                throw new Error(
                  "จำนวนคำถามที่เปิดใช้งานจะไม่เพียงพอต่อเกม"
                );
              }
            }

            return AdminAPI.deleteQuestion({
              question_id: question.question_id
            });
          },
          "ลบคำถามข้อนี้ถาวรออกจากคลัง? กู้คืนไม่ได้ และไม่ใช่แค่ปิดใช้งาน"
        )
      );

      up.disabled = index <= 0;
      down.disabled = index >= questions.length - 1;

      actions.append(edit, toggle, up, down, remove);

      card.append(
        optionGrid,
        createAdminUIElement(
          "p",
          "text-sm font-bold text-green-700",
          "เฉลย: " + question.correct_answer
        ),
        createAdminUIElement(
          "p",
          "text-sm text-slate-600 whitespace-pre-wrap",
          "คำอธิบาย: " + (question.explanation || "-")
        ),
        actions,
        createAdminUIElement(
          "p",
          "text-xs text-slate-400 break-all",
          question.question_id
        )
      );

      list.appendChild(card);
    });

    if (!filtered.length) {
      list.appendChild(
        createAdminNotice("ไม่พบคำถาม")
      );
    }
  }

  search.oninput = () => {
    AdminState.questionSearch = search.value;
    renderList();
  };

  filter.onchange = () => {
    AdminState.questionStatus = filter.value;
    renderList();
  };

  container.replaceChildren(
    adminHeading("Question Bank Management"),
    toolbar,
    stats,
    adminField("เลือกด่าน", stageSelect),
    adminField("ค้นหาคำถาม", search),
    adminField("กรองสถานะ", filter),
    editor,
    count,
    list
  );

  renderList();
}


// ============================================================
// 14. REGISTER BACKEND MODULES
// ============================================================

registerBackendAdminModule(
  "overview",
  renderBackendAdminOverview
);

registerBackendAdminModule(
  "rooms",
  renderBackendRoomManagement
);

registerBackendAdminModule(
  "activity",
  renderBackendActivityControl
);

registerBackendAdminModule(
  "players",
  renderBackendParticipantManagement
);

registerBackendAdminModule(
  "stages",
  renderBackendStageManagement
);

registerBackendAdminModule(
  "questions",
  renderBackendAdminQuestions
);


// ============================================================
// 15. INITIALIZE ADMIN UI
// ============================================================

function initializeBackendAdminUI() {
  if (window.questAdminUIInitialized) return;

  window.questAdminUIInitialized = true;

  setupAdminEmailInput();

  adminElement("btnOpenAdmin")?.addEventListener(
    "click",
    () => {
      if (window.AdminAPI?.isLoggedIn()) {
        openAdminDashboard(activeAdminTab);
      } else {
        showAdminLogin();
      }
    }
  );

  adminElement("btnCancelAdminLogin")?.addEventListener(
    "click",
    () => {
      if (!adminLoginBusy) {
        adminSetHidden("adminLoginModal", true);
      }
    }
  );

  adminElement("btnSubmitAdminLogin")?.addEventListener(
    "click",
    event => {
      event.preventDefault();
      attemptAdminLogin();
    }
  );

  adminElement("adminPasswordInput")?.addEventListener(
    "keydown",
    event => {
      if (event.key === "Enter") {
        event.preventDefault();
        attemptAdminLogin();
      }
    }
  );

  adminElement("adminEmailInput")?.addEventListener(
    "keydown",
    event => {
      if (event.key === "Enter") {
        event.preventDefault();
        adminElement("adminPasswordInput")?.focus();
      }
    }
  );

  adminElement("btnCloseAdminDashboard")?.addEventListener(
    "click",
    async () => {
      try {
        await logoutBackendAdmin();
      } catch (error) {
        console.warn("Admin logout:", error.message);
      }

      if (typeof populateStartStageDropdown === "function") {
        try {
          await populateStartStageDropdown();
        } catch (error) {
          console.warn(error.message);
        }
      }

      if (typeof validateStartInputs === "function") {
        validateStartInputs();
      }
    }
  );

  document.querySelectorAll(".admin-nav-btn").forEach(
    button => {
      button.addEventListener("click", () => {
        if (AdminState.busy) return;

        if (!window.AdminAPI?.isLoggedIn()) {
          showAdminLogin();
          return;
        }

        activeAdminTab = button.dataset.adminTab;

        updateAdminNavStyles();
        renderAdminTabContent();
      });
    }
  );
}


// ============================================================
// 16. ADMIN AUTH STATE
// ============================================================

window.addEventListener(
  "admin-auth-changed",
  event => {
    if (!event.detail?.loggedIn) {
      stopAdminSessionMonitor();
      closeBackendAdminDashboard();

      adminSelectedRoomId = null;
      adminSelectedStageId = null;

      AdminState.questionSearch = "";
      AdminState.questionStatus = "ALL";
    }
  }
);

window.addEventListener(
  "pagehide",
  stopAdminSessionMonitor
);


// ============================================================
// 17. LOCAL ADMIN MODULE TESTS
// ============================================================

function testQuestionBankModule() {
  const checks = {
    adminAPI:
      typeof window.AdminAPI?.call === "function",

    getAdminStages:
      typeof window.AdminAPI?.getAdminStages === "function",

    getAdminQuestions:
      typeof window.AdminAPI?.getAdminQuestions === "function",

    addQuestion:
      typeof window.AdminAPI?.addQuestion === "function",

    updateQuestion:
      typeof window.AdminAPI?.updateQuestion === "function",

    reorderQuestions:
      typeof window.AdminAPI?.reorderQuestions === "function",

    moduleRegistered:
      backendAdminModules.has("questions"),

    activeBoolean:
      adminIsTrue(true) === true,

    inactiveBoolean:
      adminIsTrue(false) === false,

    activeString:
      adminIsTrue("TRUE") === true,

    inactiveString:
      adminIsTrue("FALSE") === false,

    validImage:
      adminImageURL("https://example.com/image.png") ===
      "https://example.com/image.png"
  };

  return adminTestResult(
    "Question Bank Test",
    checks
  );
}

function adminTestResult(title, checks) {
  const names = Object.keys(checks);

  const failed = names.filter(
    name => !checks[name]
  );

  console.table(
    names.map(name => ({
      test: name,
      result: checks[name] ? "PASS" : "FAIL"
    }))
  );

  const result = {
    success: failed.length === 0,
    passed: names.length - failed.length,
    failed: failed.length,
    total: names.length,
    failed_checks: failed
  };

  console.log(title, result);

  return result;
}

function testAdminDashboardModules() {
  const checks = {
    adminLogin:
      typeof window.AdminAPI?.login === "function",

    adminLogout:
      typeof window.AdminAPI?.logout === "function",

    adminSession:
      typeof window.AdminAPI?.validateSession === "function",

    overview:
      backendAdminModules.has("overview"),

    rooms:
      backendAdminModules.has("rooms"),

    activity:
      backendAdminModules.has("activity"),

    players:
      backendAdminModules.has("players"),

    stages:
      backendAdminModules.has("stages"),

    questions:
      backendAdminModules.has("questions"),

    dashboardRenderer:
      typeof renderAdminTabContent === "function",

    questionValidator:
      typeof adminValidateQuestion === "function",

    mutationHandler:
      typeof adminMutation === "function",

    roomAPI:
      typeof window.AdminAPI?.getRooms === "function",

    stageAPI:
      typeof window.AdminAPI?.getAdminStages === "function",

    questionAPI:
      typeof window.AdminAPI?.getAdminQuestions === "function",

    activityAPI:
      typeof window.AdminAPI?.startActivity === "function",

    participantAPI:
      typeof window.AdminAPI?.getRoomParticipants === "function"
  };

  return adminTestResult(
    "Admin Dashboard Modules Test",
    checks
  );
}

function testAllAdminModules() {
  const results = [
    testAdminDashboardModules(),
    testQuestionBankModule()
  ];

  const result = {
    success: results.every(item => item.success),

    passed: results.reduce(
      (sum, item) => sum + item.passed,
      0
    ),

    failed: results.reduce(
      (sum, item) => sum + item.failed,
      0
    ),

    total: results.reduce(
      (sum, item) => sum + item.total,
      0
    )
  };

  console.log(
    "BUU LIBRARY QUEST — ALL ADMIN TESTS",
    result
  );

  return result;
}


// ============================================================
// 18. GLOBAL EXPORTS
// ============================================================

Object.assign(window, {
  openAdminDashboard,
  closeBackendAdminDashboard,
  logoutBackendAdmin,
  renderAdminTabContent,
  updateAdminNavStyles,
  registerBackendAdminModule,

  renderBackendAdminOverview,
  renderBackendRoomManagement,
  renderBackendActivityControl,
  renderBackendParticipantManagement,
  renderBackendStageManagement,
  renderBackendAdminQuestions,

  testQuestionBankModule,
  testAdminDashboardModules,
  testAllAdminModules
});

window.questAdminVersion = "2.3.0";

window.questAdminDashboardReady = true;
window.questAdminRoomsReady = true;
window.questAdminActivityReady = true;
window.questAdminPlayersReady = true;
window.questAdminStagesReady = true;
window.questQuestionBankReady = true;

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initializeBackendAdminUI,
    { once: true }
  );
} else {
  initializeBackendAdminUI();
}

console.info(
  "[BUU Library Quest] Admin v2.3.0 Ready"
);


// ============================================================
// END OF js/admin.js
// VERSION 2.3.0
// ============================================================
