// ============================================================
// BUU LIBRARY QUEST
// File: js/admin-leaderboard.js
// Version: 2.6.1
// Admin Leaderboard Management
// ============================================================

;(() => {

  "use strict";

  // ==========================================================
  // 1. MODULE STATE
  // ==========================================================

  let mutationPending = false;

  const LeaderboardState = {
    activityType: "ALL",
    stageId: "",
    roomId: "",
    visibility: "ALL",
    sortBy: "SCORE_DESC",
    search: ""
  };

  // ==========================================================
  // 2. ADMIN AUTHORIZATION
  // ==========================================================

  function requireLeaderboardAdmin() {
    if (
      !window.AdminAPI?.isLoggedIn() ||
      !window.AdminAPI.hasRole("ADMIN")
    ) {
      throw new Error(
        "ไม่มีสิทธิ์เข้าถึง Leaderboard Management"
      );
    }
  }

  function leaderboardIsCurrent(container, requestId) {
    return (
      adminIsCurrent(container, requestId) &&
      activeAdminTab === "leaderboard"
    );
  }

  // ==========================================================
  // 3. DATA NORMALIZATION
  // ==========================================================

  function normalizeNumber(value) {
    if (
      value === null ||
      value === undefined ||
      String(value).trim() === ""
    ) {
      return null;
    }

    const number = Number(value);

    return Number.isFinite(number) && number >= 0
      ? number
      : null;
  }

  function normalizeVisibility(value) {
    const text = String(value ?? "")
      .trim()
      .toUpperCase();

    if (text === "TRUE" || text === "1") {
      return true;
    }

    if (text === "FALSE" || text === "0") {
      return false;
    }

    return null;
  }

  function normalizeActivityType(value) {
    const type = String(value ?? "")
      .trim()
      .toUpperCase();

    if (type === "FREE" || type === "FREE_PLAY") {
      return "FREE";
    }

    if (type === "PRE" || type === "PRE_TEST") {
      return "PRE";
    }

    if (type === "POST" || type === "POST_TEST") {
      return "POST";
    }

    return type || "UNKNOWN";
  }

  function normalizeLeaderboardRow(row) {
    return {
      leaderboard_id: String(row.leaderboard_id ?? ""),
      attempt_id: String(row.attempt_id ?? ""),
      participant_id: String(row.participant_id ?? ""),
      player_name: String(row.player_name ?? ""),
      room_id: String(row.room_id ?? ""),
      stage_id: String(row.stage_id ?? ""),
      activity_type: normalizeActivityType(row.activity_type),
      score: normalizeNumber(row.score),
      duration: normalizeNumber(row.duration),
      created_at: String(row.created_at ?? ""),
      is_visible: normalizeVisibility(row.is_visible)
    };
  }

  // ==========================================================
  // 4. LOAD BACKEND DATA
  // ==========================================================

  async function loadAdminLeaderboard() {
    requireLeaderboardAdmin();

    const result = await AdminAPI.getAdminLeaderboard({
      mode: "ALL",
      include_hidden: true,
      limit: 500
    });

    const rows = adminArray(
      adminUnwrap(result),
      "leaderboard"
    );

    return rows.map(normalizeLeaderboardRow);
  }

  // ==========================================================
  // 5. FORMAT DISPLAY VALUES
  // ==========================================================

  const leaderboardStageNames = {};

  function leaderboardStageName(stageId) {
    if (!stageId) return "-";
    return leaderboardStageNames[stageId] || stageId;
  }

  function formatActivityType(type) {
    const labels = {
      FREE: "Free Play",
      PRE: "Pre-test",
      POST: "Post-test"
    };

    return labels[type] || type || "-";
  }

  function formatVisibility(value) {
    if (value === true) return "แสดง";
    if (value === false) return "ซ่อน";

    return "ไม่ทราบสถานะ";
  }

  function formatDuration(value) {
    if (value === null) return "-";

    const raw = Math.floor(value);
    const seconds = raw > 86400 && raw / 1000 <= 86400 ? Math.floor(raw / 1000) : raw;
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;

    const mm = String(minutes).padStart(2, "0");
    const ss = String(remainingSeconds).padStart(2, "0");

    if (hours > 0) {
      return `${hours}:${mm}:${ss}`;
    }

    return `${mm}:${ss}`;
  }

  function formatLeaderboardDate(value) {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return String(value);
    }

    return date.toLocaleString("th-TH", {
      timeZone: "Asia/Bangkok"
    });
  }

  // ==========================================================
  // 6. LEADERBOARD STATISTICS
  // ==========================================================

  function calculateLeaderboardStats(rows) {
    const validScores = rows
      .map(row => row.score)
      .filter(score => score !== null);

    const totalScore = validScores.reduce(
      (sum, score) => sum + score,
      0
    );

    return {
      total: rows.length,

      visible: rows.filter(
        row => row.is_visible === true
      ).length,

      hidden: rows.filter(
        row => row.is_visible === false
      ).length,

      unknown: rows.filter(
        row => row.is_visible === null
      ).length,

      highestScore: validScores.length
        ? validScores.reduce(
            (highest, score) => Math.max(highest, score),
            0
          )
        : null,

      averageScore: validScores.length
        ? totalScore / validScores.length
        : null
    };
  }

  // ==========================================================
  // 7. FILTER LEADERBOARD
  // ==========================================================

  function filterLeaderboard(rows, filters) {
    const search = String(filters.search ?? "")
      .trim()
      .toLowerCase();

    return rows.filter(row => {

      const matchActivity =
        filters.activityType === "ALL" ||
        row.activity_type === filters.activityType;

      const matchStage =
        !filters.stageId ||
        row.stage_id === filters.stageId;

      const matchRoom =
        !filters.roomId ||
        row.room_id === filters.roomId;

      const matchVisibility =
        filters.visibility === "ALL" ||
        (
          filters.visibility === "VISIBLE" &&
          row.is_visible === true
        ) ||
        (
          filters.visibility === "HIDDEN" &&
          row.is_visible === false
        ) ||
        (
          filters.visibility === "UNKNOWN" &&
          row.is_visible === null
        );

      const searchableText = [
        row.leaderboard_id,
        row.attempt_id,
        row.participant_id,
        row.player_name,
        row.stage_id,
        row.room_id
      ].join(" ").toLowerCase();

      return (
        matchActivity &&
        matchStage &&
        matchRoom &&
        matchVisibility &&
        searchableText.includes(search)
      );
    });
  }

  // ==========================================================
  // 8. SORT LEADERBOARD
  // ==========================================================

  function compareNumber(a, b, descending = false) {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;

    return descending ? b - a : a - b;
  }

  function sortLeaderboard(rows, sortBy) {
    return [...rows].sort((a, b) => {

      switch (sortBy) {

        case "SCORE_ASC":
          return (
            compareNumber(a.score, b.score) ||
            compareNumber(a.duration, b.duration)
          );

        case "DURATION_ASC":
          return (
            compareNumber(a.duration, b.duration) ||
            compareNumber(a.score, b.score, true)
          );

        case "DURATION_DESC":
          return (
            compareNumber(a.duration, b.duration, true) ||
            compareNumber(a.score, b.score, true)
          );

        case "NEWEST":
          return (
            (Date.parse(b.created_at) || 0) -
            (Date.parse(a.created_at) || 0)
          );

        case "SCORE_DESC":
        default:
          return (
            compareNumber(a.score, b.score, true) ||
            compareNumber(a.duration, b.duration)
          );
      }
    });
  }

  // ==========================================================
  // 9. CREATE FILTER OPTIONS
  // ==========================================================

  function createLeaderboardOptions(
    rows,
    key,
    defaultLabel
  ) {
    const values = [...new Set(
      rows.map(row => row[key]).filter(Boolean)
    )].sort();

    return [
      {
        value: "",
        label: defaultLabel
      },
      ...values.map(value => ({
        value,
        label: key === "stage_id" ? leaderboardStageName(value) : value
      }))
    ];
  }

  // ==========================================================
  // 10. RENDER KPI SUMMARY
  // ==========================================================

  function renderLeaderboardSummary(rows) {
    const stats = calculateLeaderboardStats(rows);

    const grid = createAdminUIElement(
      "div",
      "grid grid-cols-2 lg:grid-cols-3 gap-3"
    );

    grid.append(

      createAdminKPICard(
        "จำนวนรายการที่โหลดและกรอง",
        stats.total
      ),

      createAdminKPICard(
        "รายการที่แสดง",
        stats.visible
      ),

      createAdminKPICard(
        "รายการที่ซ่อน",
        stats.hidden
      ),

      createAdminKPICard(
        "คะแนนสูงสุด",
        stats.highestScore === null
          ? "-"
          : stats.highestScore
      ),

      createAdminKPICard(
        "คะแนนเฉลี่ย",
        stats.averageScore === null
          ? "-"
          : stats.averageScore.toFixed(2)
      ),

      createAdminKPICard(
        "ไม่ทราบสถานะ",
        stats.unknown
      )

    );

    return grid;
  }

  // ==========================================================
  // 11. RENDER LEADERBOARD TABLE
  // ==========================================================

  function renderLeaderboardTable(rows, onToggle) {
    return adminTable(

      [
        "ลำดับรายการ",
        "ผู้เล่น",
        "ประเภทกิจกรรม",
        "ด่าน",
        "ห้อง",
        "คะแนน",
        "เวลา",
        "สถานะ",
        "วันที่บันทึก",
        "Leaderboard ID",
        "จัดการ"
      ],

      rows.map((row, index) => [
        index + 1,
        row.player_name || row.participant_id || "-",
        formatActivityType(row.activity_type),
        leaderboardStageName(row.stage_id),
        row.room_id || "-",
        row.score ?? "-",
        formatDuration(row.duration),
        formatVisibility(row.is_visible),
        formatLeaderboardDate(row.created_at),
        row.leaderboard_id || "-",
        visibilityButton(row, onToggle)
      ])

    );
  }

  function visibilityButton(row, onToggle) {
    const button = adminGrayButton(
      row.is_visible === true ? "ซ่อน" : "แสดง",
      () => onToggle(row)
    );

    button.disabled =
      mutationPending ||
      !row.leaderboard_id ||
      row.is_visible === null;

    return button;
  }

  // ==========================================================
  // 11.1 BUILD RESET PAYLOAD
  // ==========================================================

  function buildResetPayload(activity, room, stage) {

    if (!["FREE", "PRE", "POST"].includes(activity)) {
      throw new Error("กรุณาเลือกประเภทกิจกรรม");
    }

    if (
      activity !== "FREE" &&
      (!room || room === "FREE_PLAY")
    ) {
      throw new Error(
        "กรุณาระบุห้องสำหรับ Pre-test หรือ Post-test"
      );
    }

    return {
      mode: activity === "FREE" ? "FREE" : "ROOM",
      activity_type: activity,
      room_id: activity === "FREE" ? "FREE_PLAY" : room,
      stage_id: stage || "",
      confirm_reset: true
    };
  }

  // ==========================================================
  // 12. MAIN ADMIN LEADERBOARD MODULE
  // ==========================================================

  async function renderBackendAdminLeaderboard(
    container,
    requestId
  ) {

    requireLeaderboardAdmin();

    const rows = await loadAdminLeaderboard();
    try {
      const stages = adminUnwrap(await AdminAPI.getAdminStages());
      (Array.isArray(stages) ? stages : []).forEach(stage => {
        leaderboardStageNames[stage.stage_id] = stage.stage_name || stage.stage_id;
      });
    } catch (error) {}

    if (!leaderboardIsCurrent(container, requestId)) {
      return;
    }

    const page = createAdminUIElement(
      "div",
      "space-y-4"
    );

    // --------------------------------------------------------
    // 12.1 Page header
    // --------------------------------------------------------

    const header = adminCard();

    header.append(
      adminHeading("🏆 Leaderboard Management"),

      createAdminUIElement(
        "p",
        "text-sm text-slate-500",
        "ระบบจัดการอันดับคะแนนผู้เล่น v2.6.1"
      )
    );

    // --------------------------------------------------------
    // 12.2 Filter controls
    // --------------------------------------------------------

    const filterCard = adminCard();

    const filterGrid = createAdminUIElement(
      "div",
      "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
    );

    const activitySelect = adminSelect(
      [
        { value: "ALL", label: "ทุกกิจกรรม" },
        { value: "FREE", label: "Free Play" },
        { value: "PRE", label: "Pre-test" },
        { value: "POST", label: "Post-test" }
      ],
      LeaderboardState.activityType
    );

    const stageSelect = adminSelect(
      createLeaderboardOptions(
        rows,
        "stage_id",
        "ทุกด่าน"
      ),
      LeaderboardState.stageId
    );

    const roomSelect = adminSelect(
      createLeaderboardOptions(
        rows,
        "room_id",
        "ทุกห้อง"
      ),
      LeaderboardState.roomId
    );

    const visibilitySelect = adminSelect(
      [
        { value: "ALL", label: "ทุกสถานะ" },
        { value: "VISIBLE", label: "แสดง" },
        { value: "HIDDEN", label: "ซ่อน" },
        { value: "UNKNOWN", label: "ไม่ทราบสถานะ" }
      ],
      LeaderboardState.visibility
    );

    const sortSelect = adminSelect(
      [
        {
          value: "SCORE_DESC",
          label: "คะแนนสูงสุดก่อน"
        },
        {
          value: "SCORE_ASC",
          label: "คะแนนต่ำสุดก่อน"
        },
        {
          value: "DURATION_ASC",
          label: "เวลาน้อยสุดก่อน"
        },
        {
          value: "DURATION_DESC",
          label: "เวลามากสุดก่อน"
        },
        {
          value: "NEWEST",
          label: "รายการล่าสุด"
        }
      ],
      LeaderboardState.sortBy
    );

    const searchInput = adminInput(
      LeaderboardState.search
    );

    searchInput.placeholder = "ค้นหาชื่อหรือรหัสผู้เล่น";

    filterGrid.append(
      adminField("ประเภทกิจกรรม", activitySelect),
      adminField("ด่าน", stageSelect),
      adminField("ห้อง", roomSelect),
      adminField("สถานะ", visibilitySelect),
      adminField("เรียงลำดับ", sortSelect),
      adminField("ค้นหา", searchInput)
    );

    // --------------------------------------------------------
    // 12.3 Results
    // --------------------------------------------------------

    const results = createAdminUIElement(
      "div",
      "space-y-4"
    );

    function updateResults() {

      if (!leaderboardIsCurrent(container, requestId)) {
        return;
      }

      LeaderboardState.activityType = activitySelect.value;
      LeaderboardState.stageId = stageSelect.value;
      LeaderboardState.roomId = roomSelect.value;
      LeaderboardState.visibility = visibilitySelect.value;
      LeaderboardState.sortBy = sortSelect.value;
      LeaderboardState.search = searchInput.value;

      const filtered = filterLeaderboard(
        rows,
        LeaderboardState
      );

      const sorted = sortLeaderboard(
        filtered,
        LeaderboardState.sortBy
      );

      results.replaceChildren(

        renderLeaderboardSummary(filtered),

        createAdminUIElement(
          "p",
          "text-sm text-slate-500",
          `แสดง ${sorted.length} จาก ${rows.length} รายการที่โหลด (สูงสุด 500 รายการ ไม่ใช่ข้อมูลทั้งหมด)`
        ),

        renderLeaderboardTable(sorted, toggleRow)

      );
    }

    // --------------------------------------------------------
    // 12.4 Reset Leaderboard controls
    // --------------------------------------------------------

    const resetCard = adminCard();

    const resetActivity = adminSelect(
      [
        { value: "", label: "เลือกกิจกรรม" },
        { value: "FREE", label: "Free Play" },
        { value: "PRE", label: "Pre-test" },
        { value: "POST", label: "Post-test" }
      ],
      ""
    );

    const resetRoom = adminSelect(
      createLeaderboardOptions(
        rows.filter(row => row.room_id !== "FREE_PLAY"),
        "room_id",
        "เลือกห้อง"
      ),
      ""
    );

    const resetStage = adminSelect(
      createLeaderboardOptions(
        rows,
        "stage_id",
        "ทุกด่าน"
      ),
      ""
    );

    function syncResetControls() {
      resetRoom.disabled =
        mutationPending ||
        resetActivity.value === "FREE";

      resetActivity.disabled = mutationPending;
      resetStage.disabled = mutationPending;
      resetButton.disabled = mutationPending;
    }

    // --------------------------------------------------------
    // 12.5 Backend mutation protection
    // --------------------------------------------------------

    async function mutate(work, successMessage) {

      if (
        mutationPending ||
        !leaderboardIsCurrent(container, requestId)
      ) {
        return;
      }

      requireLeaderboardAdmin();

      mutationPending = true;

      updateResults();
      syncResetControls();

      let committed = false;

      try {

        const result = await work();

        committed = true;

        if (leaderboardIsCurrent(container, requestId)) {
          window.alert(successMessage(result));
        }

      } catch (error) {

        window.alert(
          "คำขอไม่สำเร็จหรือไม่ทราบผล: " +
          (error.message || error) +
          " กรุณาโหลดข้อมูลใหม่ก่อนลองอีกครั้ง"
        );

      } finally {

        mutationPending = false;

        if (leaderboardIsCurrent(container, requestId)) {

          try {

            await renderAdminTabContent();

          } catch (error) {

            window.alert(
              (committed ? "บันทึกแล้ว แต่" : "") +
              "โหลดข้อมูลใหม่ไม่สำเร็จ: " +
              (error.message || error)
            );

          }
        }
      }
    }

    // --------------------------------------------------------
    // 12.6 Show / Hide leaderboard
    // --------------------------------------------------------

    async function toggleRow(row) {

      if (
        mutationPending ||
        row.is_visible === null ||
        !row.leaderboard_id
      ) {
        return;
      }

      const visible = !row.is_visible;

      const confirmed = window.confirm(
        `${visible ? "แสดง" : "ซ่อน"}อันดับ ${row.leaderboard_id} ?`
      );

      if (!confirmed) return;

      await mutate(

        async () => {

          const result = adminUnwrap(
            await AdminAPI.toggleLeaderboardVisibility({
              leaderboard_id: row.leaderboard_id,
              is_visible: visible
            })
          );

          if (result !== true) {
            throw new Error(
              "Backend ไม่ยืนยันการเปลี่ยนสถานะ"
            );
          }

          return result;
        },

        () => "เปลี่ยนสถานะสำเร็จ"

      );
    }

    // --------------------------------------------------------
    // 12.7 Reset Leaderboard
    // --------------------------------------------------------

    const resetButton = adminRedButton(
      "Reset Leaderboard",

      async () => {

        if (mutationPending) return;

        const payload = buildResetPayload(
          resetActivity.value,
          resetRoom.value,
          resetStage.value
        );

        const confirmed = window.confirm(
          `ซ่อนอันดับ ${payload.activity_type} ` +
          `ห้อง ${payload.room_id} ` +
          `ด่าน ${payload.stage_id || "ทุกด่าน"} ?\n` +
          "มีผลต่อทุกรายการที่ตรงขอบเขตในฐานข้อมูล " +
          "รวมรายการที่ไม่ได้โหลด"
        );

        if (!confirmed) return;

        await mutate(

          async () => {

            const result = adminUnwrap(
              await AdminAPI.resetLeaderboard(payload)
            );

            if (
              !Number.isInteger(result?.hidden_count) ||
              result.hidden_count < 0
            ) {
              throw new Error(
                "Backend ไม่ยืนยันจำนวนรายการ"
              );
            }

            return result;
          },

          result =>
            `ซ่อนอันดับ ${result.hidden_count} รายการ`

        );
      }
    );

    resetActivity.onchange = syncResetControls;

    resetCard.append(

      adminHeading("Reset Leaderboard"),

      createAdminUIElement(
        "p",
        "text-sm text-rose-700",
        "ซ่อนอันดับตามขอบเขตด้านล่าง ไม่ใช้ตัวกรองตาราง และไม่ลบประวัติการเล่น"
      ),

      adminField("กิจกรรม", resetActivity),

      adminField("ห้อง", resetRoom),

      adminField("ด่าน", resetStage),

      resetButton

    );

    syncResetControls();

    // --------------------------------------------------------
    // 12.8 Event listeners
    // --------------------------------------------------------

    activitySelect.onchange = updateResults;
    stageSelect.onchange = updateResults;
    roomSelect.onchange = updateResults;
    visibilitySelect.onchange = updateResults;
    sortSelect.onchange = updateResults;
    searchInput.oninput = updateResults;

    // --------------------------------------------------------
    // 12.9 Action buttons
    // --------------------------------------------------------

    const actions = adminActions();

    actions.append(

      adminGrayButton(
        "โหลดข้อมูลใหม่",
        renderAdminTabContent
      ),

      adminGrayButton(
        "ล้างตัวกรอง",

        () => {

          activitySelect.value = "ALL";
          stageSelect.value = "";
          roomSelect.value = "";
          visibilitySelect.value = "ALL";
          sortSelect.value = "SCORE_DESC";
          searchInput.value = "";

          updateResults();
        }
      )
    );

    filterCard.append(
      adminHeading("Filter Leaderboard"),
      filterGrid,
      actions
    );

    // --------------------------------------------------------
    // 12.10 Render page
    // --------------------------------------------------------

    page.append(
      header,
      filterCard,
      resetCard,
      results
    );

    container.replaceChildren(page);

    updateResults();
  }

  // ==========================================================
  // 13. MODULE TEST
  // ==========================================================

  function testAdminLeaderboardModule() {

    const sample = [

      {
        leaderboard_id: "LB_001",
        player_name: "Player A",
        activity_type: "FREE",
        stage_id: "STAGE_01",
        room_id: "FREE_PLAY",
        score: 100,
        duration: 60,
        is_visible: true
      },

      {
        leaderboard_id: "LB_002",
        player_name: "Player B",
        activity_type: "PRE",
        stage_id: "STAGE_01",
        room_id: "ROOM_001",
        score: 80,
        duration: 90,
        is_visible: false
      },

      {
        leaderboard_id: "LB_003",
        player_name: "Player C",
        activity_type: "POST",
        stage_id: "STAGE_02",
        room_id: "ROOM_001",
        score: 100,
        duration: 40,
        is_visible: "TRUE"
      }

    ].map(normalizeLeaderboardRow);

    const stats = calculateLeaderboardStats(sample);

    const emptyStats = calculateLeaderboardStats([]);

    const sorted = sortLeaderboard(
      sample,
      "SCORE_DESC"
    );

    const filtered = filterLeaderboard(
      sample,
      {
        activityType: "FREE",
        stageId: "",
        roomId: "",
        visibility: "ALL",
        search: ""
      }
    );

    const hidden = filterLeaderboard(
      sample,
      {
        activityType: "ALL",
        stageId: "",
        roomId: "",
        visibility: "HIDDEN",
        search: ""
      }
    );

    return adminTestResult(

      "Admin Leaderboard Management Test",

      {

        moduleReady:
          window.questAdminLeaderboardReady === true,

        apiAvailable:
          typeof window.AdminAPI
            ?.getAdminLeaderboard === "function",

        toggleAPI:
          typeof window.AdminAPI
            ?.toggleLeaderboardVisibility === "function",

        resetAPI:
          typeof window.AdminAPI
            ?.resetLeaderboard === "function",

        freeReset:
          buildResetPayload(
            "FREE",
            "",
            ""
          ).room_id === "FREE_PLAY",

        roomReset:
          buildResetPayload(
            "PRE",
            "ROOM_001",
            "STAGE_01"
          ).mode === "ROOM",

        rejectUnscoped: (() => {

          try {
            buildResetPayload("ALL", "", "");
            return false;
          } catch {
            return true;
          }

        })(),

        rejectMissingRoom: (() => {

          try {
            buildResetPayload("POST", "", "");
            return false;
          } catch {
            return true;
          }

        })(),

        total:
          stats.total === 3,

        visible:
          stats.visible === 2,

        hidden:
          stats.hidden === 1,

        highestScore:
          stats.highestScore === 100,

        averageScore:
          stats.averageScore.toFixed(2) === "93.33",

        emptyScore:
          emptyStats.averageScore === null,

        scoreSorting:
          sorted[0].leaderboard_id === "LB_003",

        activityFilter:
          filtered.length === 1,

        visibilityFilter:
          hidden.length === 1,

        durationFormat:
          formatDuration(65) === "01:05",

        zeroScore:
          normalizeNumber(0) === 0,

        missingScore:
          normalizeNumber("") === null,

        invalidScore:
          normalizeNumber("invalid") === null,

        invalidVisibility:
          normalizeVisibility("invalid") === null,

        freePlayType:
          normalizeActivityType("FREE_PLAY") === "FREE"

      }
    );
  }

  // ==========================================================
  // 14. REGISTER MODULE
  // ==========================================================

  window.questAdminLeaderboardReady = false;

  window.testAdminLeaderboardModule =
    testAdminLeaderboardModule;

  if (
    typeof window.registerBackendAdminModule !== "function"
  ) {

    console.error(
      "[BUU Library Quest] admin.js must load before admin-leaderboard.js"
    );

    return;
  }

  window.registerBackendAdminModule(
    "leaderboard",
    renderBackendAdminLeaderboard
  );

  window.renderBackendAdminLeaderboard =
    renderBackendAdminLeaderboard;

  window.questAdminLeaderboardReady = true;

  window.questAdminLeaderboardVersion = "2.6.1";

  console.info(
    "[BUU Library Quest] Leaderboard Management v2.6.1 Ready"
  );

})();

// ============================================================
// END OF FILE
// js/admin-leaderboard.js
// VERSION 2.6.1
// ============================================================