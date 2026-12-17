
// ============================================================
// BUU LIBRARY QUEST
// File: js/admin-reports.js
// Version 2.4.0
// Report & Analytics Management
// Google Sheets Backend Integration
// ============================================================

;(() => {

  "use strict";

  const ReportState = {
    roomId: "",
    preSessionId: "",
    postSessionId: "",
    search: "",
    filter: "ALL",
    busy: false,
    generation: 0
  };


  // ==========================================================
  // 1. ADMIN PERMISSION
  // ==========================================================

  function requireReportAdmin() {

    if (
      !window.AdminAPI?.isLoggedIn() ||
      !window.AdminAPI.hasRole("ADMIN")
    ) {
      throw new Error("กรุณาเข้าสู่ระบบ Admin");
    }

  }


  function reportIsCurrent(container, requestId) {

    return (
      adminIsCurrent(container, requestId) &&
      activeAdminTab === "reports"
    );

  }


  // ==========================================================
  // 2. BACKEND REQUEST
  // ==========================================================

  async function reportAPI(action, payload = {}) {

    requireReportAdmin();

    return adminUnwrap(
      await AdminAPI.call(action, payload)
    );

  }


  function reportPayload() {

    const payload = {
      room_id: ReportState.roomId
    };

    if (ReportState.preSessionId) {
      payload.pre_session_id = ReportState.preSessionId;
    }

    if (ReportState.postSessionId) {
      payload.post_session_id = ReportState.postSessionId;
    }

    return payload;

  }


  // ==========================================================
  // 3. FORMAT VALUES
  // ==========================================================

  function reportNumber(value, decimals = 0) {

    if (
      value === null ||
      value === undefined ||
      value === ""
    ) {
      return "-";
    }

    return formatAdminNumber(value, decimals);

  }


  function reportDuration(value) {

    if (
      value === null ||
      value === undefined ||
      value === ""
    ) {
      return "-";
    }

    const number = Number(value);

    if (!Number.isFinite(number) || number < 0) {
      return "-";
    }

    const seconds = Math.floor(number);

    const minutes = Math.floor(seconds / 60);

    const remainder = seconds % 60;

    return minutes + ":" +
      String(remainder).padStart(2, "0");

  }


  function reportDifference(value) {

    if (
      value === null ||
      value === undefined ||
      value === ""
    ) {
      return "-";
    }

    const number = Number(value);

    if (!Number.isFinite(number)) {
      return "-";
    }

    return (number > 0 ? "+" : "") +
      reportNumber(number, 2) + " pp";

  }


  function reportAssessmentCell(record, prefix) {
    const percent = record[prefix + "_percent"];
    if (percent === null || percent === undefined || percent === "") {
      const score = record[prefix + "_score"];
      return score === null || score === undefined ? "-" : reportNumber(score);
    }
    const correct = record[prefix + "_correct"];
    const total = record[prefix + "_total"];
    const count = Number.isFinite(Number(correct)) && Number.isFinite(Number(total))
      ? " (" + correct + "/" + total + ")"
      : "";
    return reportNumber(percent, 2) + "%" + count;
  }

  function reportPassStatus(record) {

    const status = String(record.result_status || "").toUpperCase();
    if (status === "DISQUALIFIED") return "ตัดสิทธิ์";
    if (status === "INCOMPLETE") return "ยังทำไม่เสร็จ";
    if (status === "PASS") return "ผ่านเกณฑ์";
    if (status === "FAIL") return "ไม่ผ่านเกณฑ์";

    if (
      record.post_score === null ||
      record.post_score === undefined
    ) {
      return "ยังไม่สอบ POST";
    }

    return adminIsTrue(record.passed)
      ? "ผ่านเกณฑ์"
      : "ไม่ผ่านเกณฑ์";

  }


  // ==========================================================
  // 4. VALIDATE REPORT RESPONSE
  // ==========================================================

  function validateReport(data, roomId) {

    if (
      !data ||
      typeof data !== "object" ||
      !data.room ||
      !data.summary ||
      !Array.isArray(data.records)
    ) {
      throw new Error(
        "รูปแบบรายงานจาก Backend ไม่ถูกต้อง"
      );
    }

    if (
      String(data.room.room_id) !== String(roomId)
    ) {
      throw new Error(
        "ข้อมูลรายงานไม่ตรงกับห้องที่เลือก"
      );
    }

    return data;

  }


  // ==========================================================
  // 5. LOAD REPORT
  // ==========================================================

  async function loadReport(payload) {

    const data = await reportAPI(
      "getPrePostReport",
      payload
    );

    return validateReport(
      data,
      payload.room_id
    );

  }


  // ==========================================================
  // 6. CSV DOWNLOAD
  // ==========================================================

  function downloadReportCSV(data) {

    if (
      !data ||
      typeof data.csv !== "string" ||
      !data.csv.length
    ) {
      throw new Error(
        "ไม่พบข้อมูล CSV จาก Backend"
      );
    }

    let filename = String(
      data.filename || "BUU_Library_Report.csv"
    );

    filename = filename
      .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "_")
      .slice(0, 180);

    if (!filename.toLowerCase().endsWith(".csv")) {
      filename += ".csv";
    }

    const content = data.csv.startsWith("\uFEFF")
      ? data.csv
      : "\uFEFF" + data.csv;

    const blob = new Blob(
      [content],
      {
        type: "text/csv;charset=utf-8;"
      }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download = filename;

    document.body.appendChild(link);

    try {

      link.click();

    } finally {

      link.remove();

      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);

    }

  }


  // ==========================================================
  // 7. EXPORT REPORT
  // ==========================================================

  async function exportBackendReport(
    container,
    requestId,
    action,
    payload,
    button
  ) {

    if (
      ReportState.busy ||
      !reportIsCurrent(container, requestId)
    ) {
      return;
    }

    requireReportAdmin();

    ReportState.busy = true;

    const oldText = button.textContent;

    button.disabled = true;

    button.textContent = "กำลังส่งออก...";

    try {

      const data = await reportAPI(
        action,
        payload
      );

      if (
        !reportIsCurrent(container, requestId)
      ) {
        return;
      }

      downloadReportCSV(data);

    } catch (error) {

      if (
        reportIsCurrent(container, requestId)
      ) {
        window.alert(error.message);
      }

    } finally {

      ReportState.busy = false;

      if (button.isConnected) {

        button.disabled = false;

        button.textContent = oldText;

      }

    }

  }


  // ==========================================================
  // 8. REPORT SUMMARY CARDS
  // ==========================================================

  function createReportSummary(summary) {

    const grid = createAdminUIElement(
      "div",
      "grid grid-cols-2 lg:grid-cols-4 gap-3"
    );

    const items = [

      [
        "ผู้เข้าร่วมทั้งหมด",
        reportNumber(summary.total_participants)
      ],

      [
        "สอบ PRE แล้ว",
        reportNumber(summary.pre_completed_count)
      ],

      [
        "สอบ POST แล้ว",
        reportNumber(summary.post_completed_count)
      ],

      [
        "สอบครบทั้งสองครั้ง",
        reportNumber(summary.paired_completed_count)
      ],

      [
        "คะแนนเฉลี่ย PRE",
        Number(summary.pre_completed_count) > 0
          ? reportNumber(summary.avg_pre, 2)
          : "-"
      ],

      [
        "คะแนนเฉลี่ย POST",
        Number(summary.post_completed_count) > 0
          ? reportNumber(summary.avg_post, 2)
          : "-"
      ],

      ["PRE เฉลี่ย (เฉพาะผู้สอบครบ)", reportNumber(summary.paired_avg_pre, 2)],
      ["POST เฉลี่ย (เฉพาะผู้สอบครบ)", reportNumber(summary.paired_avg_post, 2)],
      [
        "พัฒนาการเฉลี่ยรายคู่",
        Number(summary.paired_completed_count) > 0
          ? reportDifference(summary.avg_diff)
          : "-"
      ],

      [
        "อัตราผ่านเกณฑ์ POST",
        Number(summary.post_completed_count) > 0
          ? reportNumber(summary.pass_rate, 2) + "%"
          : "-"
      ]

    ];

    items.forEach(([label, value]) => {

      grid.appendChild(
        createAdminKPICard(label, value)
      );

    });

    return grid;

  }


  // ==========================================================
  // 9. SCORE COMPARISON CHART
  // ==========================================================

  function createReportChart(summary) {

    const card = adminCard();

    card.appendChild(
      adminHeading("เปรียบเทียบคะแนนเฉลี่ย")
    );

    const maxScore = Math.max(
      1,
      Number(summary.max_possible_score) || 0,
      Number(summary.avg_pre) || 0,
      Number(summary.avg_post) || 0
    );

    const values = [

      {
        label: "PRE-TEST",
        score: summary.avg_pre,
        count: summary.pre_completed_count,
        color: "bg-blue-500"
      },

      {
        label: "POST-TEST",
        score: summary.avg_post,
        count: summary.post_completed_count,
        color: "bg-emerald-500"
      }

    ];

    values.forEach(item => {

      const row = createAdminUIElement(
        "div",
        "space-y-2"
      );

      const available = Number(item.count) > 0;

      const value = available
        ? Math.max(0, Number(item.score) || 0)
        : 0;

      const percent = Math.min(
        100,
        value / maxScore * 100
      );

      const header = createAdminUIElement(
        "div",
        "flex justify-between text-sm font-bold"
      );

      header.append(

        createAdminUIElement(
          "span",
          "text-slate-700",
          item.label
        ),

        createAdminUIElement(
          "span",
          "text-slate-800",
          available
            ? reportNumber(value, 2)
            : "ยังไม่มีข้อมูล"
        )

      );

      const track = createAdminUIElement(
        "div",
        "w-full h-5 bg-slate-100 rounded-full overflow-hidden"
      );

      const bar = createAdminUIElement(
        "div",
        "h-full rounded-full " + item.color
      );

      bar.style.width = percent + "%";

      track.appendChild(bar);

      row.append(header, track);

      card.appendChild(row);

    });

    card.appendChild(
      createAdminUIElement(
        "p",
        "text-xs text-slate-500",
        "คะแนนเฉลี่ย PRE และ POST อาจมาจากผู้เล่นคนละกลุ่ม " +
        "ให้ใช้พัฒนาการเฉลี่ยรายคู่สำหรับเปรียบเทียบผู้เล่นที่สอบครบ"
      )
    );

    return card;

  }


  // ==========================================================
  // 10. PASSING SCORE INFORMATION
  // ==========================================================

  function createPassingInformation(summary) {

    const card = adminCard();

    card.append(

      adminHeading("เกณฑ์การประเมิน"),

      createAdminUIElement(
        "p",
        "text-sm text-slate-700",
        "เกณฑ์ผ่านถูกบันทึกไว้กับรอบประเมิน: " +
        reportNumber(summary.passing_percent, 0) +
        "%"
      ),

      createAdminUIElement(
        "p",
        "text-sm text-slate-700",
        "ต้องตอบถูกอย่างน้อย: " +
        (summary.min_correct_answers == null ? "-" : summary.min_correct_answers + " ข้อ")
      ),

      createAdminUIElement(
        "p",
        "text-sm font-bold text-emerald-700",
        "ผู้ผ่านเกณฑ์: " +
        reportNumber(summary.pass_count) +
        " คน"
      ),

      createAdminUIElement(
        "p",
        "text-xs text-slate-500",
        "เกณฑ์นี้คำนวณจากการตั้งค่าปัจจุบันของ Backend"
      )

    );

    return card;

  }


  // ==========================================================
  // 11. PLAYER HISTORY
  // ==========================================================

  async function showReportPlayerHistory(
    container,
    requestId,
    record,
    roomId,
    historyArea
  ) {

    if (!reportIsCurrent(container, requestId)) {
      return;
    }

    const generation = ++ReportState.generation;

    historyArea.replaceChildren(
      createAdminNotice("กำลังโหลดประวัติผู้เล่น...")
    );

    try {

      const data = await reportAPI(
        "getAdminPlayerHistory",
        {
          participant_id: record.participant_id,
          room_id: roomId,
          limit: 100
        }
      );

      if (
        generation !== ReportState.generation ||
        !reportIsCurrent(container, requestId) ||
        !historyArea.isConnected
      ) {
        return;
      }

      const history = adminArray(
        data,
        "history"
      );

      const card = adminCard();

      const actions = adminActions();

      actions.appendChild(
        adminGrayButton("ปิดประวัติ", () => {

          ReportState.generation++;

          historyArea.replaceChildren();

        })
      );

      card.append(

        adminHeading(
          "ประวัติ: " + record.player_name
        ),

        createAdminUIElement(
          "p",
          "text-xs text-slate-500 break-all",
          "Participant ID: " + record.participant_id
        ),

        actions,

        adminTable(

          [
            "วันที่",
            "ประเภท",
            "ด่าน",
            "คะแนน",
            "ดาว",
            "เวลา",
            "สถานะ"
          ],

          history.map(attempt => [

            formatAdminDate(
              attempt.completed_at ||
              attempt.started_at
            ),

            attempt.session_type,

            attempt.stage_name ||
              attempt.stage_id,

            reportNumber(attempt.score),

            reportNumber(attempt.stars),

            reportDuration(attempt.duration),

            attempt.attempt_status

          ])

        )

      );

      historyArea.replaceChildren(card);

      historyArea.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
      });

    } catch (error) {

      if (
        generation === ReportState.generation &&
        reportIsCurrent(container, requestId)
      ) {

        historyArea.replaceChildren(
          createAdminNotice(error.message, true)
        );

      }

    }

  }


  // ==========================================================
  // 12. FILTER REPORT RECORDS
  // ==========================================================

  function filterReportRecords(records) {

    const keyword = ReportState.search
      .normalize("NFKC")
      .trim()
      .toLowerCase();

    return records.filter(record => {

      const searchable = [
        record.player_name,
        record.participant_id,
        record.account_id
      ].join(" ")
        .normalize("NFKC")
        .toLowerCase();

      if (
        keyword &&
        !searchable.includes(keyword)
      ) {
        return false;
      }

      const hasPre =
        record.pre_score !== null &&
        record.pre_score !== undefined;

      const hasPost =
        record.post_score !== null &&
        record.post_score !== undefined;

      switch (ReportState.filter) {

        case "PAIRED":
          return hasPre && hasPost;

        case "INCOMPLETE":
          return !hasPre || !hasPost;

        case "PASS":
          return hasPost &&
            adminIsTrue(record.passed);

        case "FAIL":
          return hasPost &&
            !adminIsTrue(record.passed);

        case "IMPROVED":
          return hasPre &&
            hasPost &&
            Number(record.progress_diff) > 0;

        case "ALL":
        default:
          return true;

      }

    });

  }


  // ==========================================================
  // 13. REPORT RECORD TABLE
  // ==========================================================

  function createReportRecordSection(
    container,
    requestId,
    report,
    historyArea
  ) {

    const card = adminCard();

    const search = adminInput(
      ReportState.search,
      "search"
    );

    search.placeholder = "ค้นหาชื่อผู้เล่น...";

    const filter = adminSelect(

      [
        {
          value: "ALL",
          label: "ผู้เล่นทั้งหมด"
        },
        {
          value: "PAIRED",
          label: "สอบครบ PRE และ POST"
        },
        {
          value: "INCOMPLETE",
          label: "สอบยังไม่ครบ"
        },
        {
          value: "PASS",
          label: "ผ่านเกณฑ์"
        },
        {
          value: "FAIL",
          label: "ไม่ผ่านเกณฑ์"
        },
        {
          value: "IMPROVED",
          label: "คะแนนเพิ่มขึ้น"
        }
      ],

      ReportState.filter

    );

    const controls = createAdminUIElement(
      "div",
      "grid grid-cols-1 md:grid-cols-2 gap-3"
    );

    controls.append(
      adminField("ค้นหาผู้เล่น", search),
      adminField("กรองผลการประเมิน", filter)
    );

    const count = createAdminUIElement(
      "p",
      "text-xs text-slate-500"
    );

    const tableArea = document.createElement("div");

    function renderTable() {

      const records = filterReportRecords(
        report.records
      );

      count.textContent =
        "แสดง " + records.length +
        " จาก " + report.records.length + " คน";

      const rows = records.map(record => {

        const difference = Number(
          record.progress_diff
        );

        const diff = createAdminUIElement(

          "span",

          record.progress_diff === null
            ? "text-slate-500"
            : difference > 0
              ? "text-green-700 font-bold"
              : difference < 0
                ? "text-red-700 font-bold"
                : "text-slate-700",

          reportDifference(
            record.progress_diff
          )

        );

        const statusText = reportPassStatus(
          record
        );

        const status = createAdminUIElement(

          "span",

          statusText === "ผ่านเกณฑ์"
            ? "text-green-700 font-bold"
            : statusText === "ไม่ผ่านเกณฑ์"
              ? "text-red-700 font-bold"
              : "text-slate-500",

          statusText

        );

        const historyButton =
          createAdminActionButton(

            "ประวัติ",

            () => showReportPlayerHistory(
              container,
              requestId,
              record,
              report.room.room_id,
              historyArea
            )

          );

        return [

          record.player_name,

          reportAssessmentCell(record, "pre"),

          reportDuration(record.pre_duration),

          reportAssessmentCell(record, "post"),

          reportDuration(record.post_duration),

          diff,

          record.knowledge_level || "-",

          status,

          historyButton

        ];

      });

      tableArea.replaceChildren(

        adminTable(

          [
            "ชื่อผู้เล่น",
            "PRE",
            "เวลา PRE",
            "POST",
            "เวลา POST",
            "ผลต่าง",
            "ระดับความรู้",
            "ผลประเมิน",
            "ประวัติ"
          ],

          rows

        )

      );

    }

    search.oninput = () => {

      ReportState.search = search.value;

      renderTable();

    };

    filter.onchange = () => {

      ReportState.filter = filter.value;

      renderTable();

    };

    card.append(

      adminHeading("ผลคะแนนรายบุคคล"),

      controls,

      count,

      tableArea

    );

    renderTable();

    return card;

  }


  // ==========================================================
  // 14. SESSION FILTERS
  // ==========================================================

  function createReportSessionSelector(
    sessions,
    type,
    selected
  ) {

    const options = [

      {
        value: "",
        label: "ใช้ผลล่าสุด"
      },

      ...sessions

        .filter(session =>

          adminStatus(session.session_type) === type

        )

        .map(session => ({

          value: session.session_id,

          label:

            type + " | " +

            formatAdminDate(
              session.start_at ||
              session.created_at
            ) +

            " | " + session.session_status

        }))

    ];

    const select = adminSelect(
      options,
      selected
    );

    select.value = options.some(
      item => item.value === selected
    )
      ? selected
      : "";

    return select;

  }


  // ==========================================================
  // 15. MAIN REPORT RENDERER
  // ==========================================================

  async function renderBackendAdminReports(
    container,
    requestId
  ) {

    requireReportAdmin();

    const rooms = await adminLoadRooms();

    if (!reportIsCurrent(container, requestId)) {
      return;
    }

    if (!rooms.length) {

      container.replaceChildren(
        createAdminNotice(
          "ยังไม่มีห้องอบรมสำหรับออกรายงาน"
        )
      );

      return;

    }

    const room = rooms.find(
      item => item.room_id === ReportState.roomId
    ) ||

    rooms.find(
      item => item.room_id === adminSelectedRoomId
    ) ||

    rooms[0];

    if (ReportState.roomId !== room.room_id) {

      ReportState.preSessionId = "";

      ReportState.postSessionId = "";

    }

    ReportState.roomId = room.room_id;

    adminSelectedRoomId = room.room_id;

    const details = await adminLoadRoomDetails(
      room.room_id
    );

    if (!reportIsCurrent(container, requestId)) {
      return;
    }

    const sessions = adminRoomSessions(details);

    const roomSelect = adminSelect(

      rooms.map(item => ({

        value: item.room_id,

        label:
          "PIN " + item.room_pin +
          " — " + item.activity_name

      })),

      room.room_id

    );

    const preSelect = createReportSessionSelector(

      sessions,

      "PRE",

      ReportState.preSessionId

    );

    const postSelect = createReportSessionSelector(

      sessions,

      "POST",

      ReportState.postSessionId

    );

    ReportState.preSessionId = preSelect.value;

    ReportState.postSessionId = postSelect.value;

    const payload = reportPayload();

    const report = await loadReport(payload);

    if (!reportIsCurrent(container, requestId)) {
      return;
    }

    roomSelect.onchange = () => {

      ReportState.roomId = roomSelect.value;

      ReportState.preSessionId = "";

      ReportState.postSessionId = "";

      ReportState.search = "";

      ReportState.filter = "ALL";

      adminSelectedRoomId = roomSelect.value;

      renderAdminTabContent();

    };

    preSelect.onchange = () => {

      ReportState.preSessionId = preSelect.value;

      renderAdminTabContent();

    };

    postSelect.onchange = () => {

      ReportState.postSessionId = postSelect.value;

      renderAdminTabContent();

    };

    const selectors = createAdminUIElement(
      "div",
      "grid grid-cols-1 md:grid-cols-3 gap-3"
    );

    selectors.append(

      adminField("ห้องอบรม", roomSelect),

      adminField("PRE Session", preSelect),

      adminField("POST Session", postSelect)

    );

    const toolbar = adminActions();

    const exportReportButton = adminGreenButton(

      "ส่งออกผลคะแนน CSV",

      () => exportBackendReport(

        container,

        requestId,

        "exportReportCSV",

        payload,

        exportReportButton

      )

    );

    const exportPlayerButton = adminGrayButton(

      "ส่งออกรายชื่อผู้เล่น CSV",

      () => exportBackendReport(

        container,

        requestId,

        "exportPlayerCSV",

        {
          room_id: room.room_id
        },

        exportPlayerButton

      )

    );

    toolbar.append(

      adminGrayButton(
        "รีเฟรชข้อมูล",
        renderAdminTabContent
      ),

      exportReportButton,

      exportPlayerButton

    );

    const historyArea = document.createElement("div");

    const header = adminCard();

    header.append(

      adminHeading("Report & Analytics"),

      createAdminUIElement(
        "p",
        "text-sm font-bold text-purple-800",
        room.activity_name +
        " | PIN " + room.room_pin
      ),

      createAdminUIElement(
        "p",
        "text-xs text-slate-500",
        "วันที่จัดกิจกรรม: " +
        formatAdminDate(room.activity_date)
      ),

      selectors,

      toolbar

    );

    container.replaceChildren(

      header,

      createReportSummary(report.summary),

      createReportChart(report.summary),

      createPassingInformation(report.summary),

      createReportRecordSection(

        container,

        requestId,

        report,

        historyArea

      ),

      historyArea

    );

  }


  // ==========================================================
  // 16. CLEAR PRIVATE REPORT DATA
  // ==========================================================

  window.addEventListener(

    "admin-auth-changed",

    event => {

      if (!event.detail?.loggedIn) {

        ReportState.generation++;

        ReportState.roomId = "";

        ReportState.preSessionId = "";

        ReportState.postSessionId = "";

        ReportState.search = "";

        ReportState.filter = "ALL";

      }

    }

  );


  // ==========================================================
  // 17. REPORT MODULE DIAGNOSTIC
  // ==========================================================

  function testAdminReportModule() {

    const checks = {

      adminAPI:
        typeof window.AdminAPI?.call === "function",

      moduleRegistry:
        typeof window.registerBackendAdminModule ===
          "function",

      adminPermission:
        typeof window.AdminAPI?.hasRole === "function",

      reportRenderer:
        typeof renderBackendAdminReports === "function",

      reportLoader:
        typeof loadReport === "function",

      reportValidation:
        typeof validateReport === "function",

      csvExport:
        typeof downloadReportCSV === "function",

      playerHistory:
        typeof showReportPlayerHistory === "function",

      reportSummary:
        typeof createReportSummary === "function",

      reportChart:
        typeof createReportChart === "function",

      passingInformation:
        typeof createPassingInformation === "function",

      reportTable:
        typeof createReportRecordSection === "function",

      reportFilter:
        typeof filterReportRecords === "function",

      sessionFilter:
        typeof createReportSessionSelector === "function",

      durationFormat:
        reportDuration(125) === "2:05",

      missingDuration:
        reportDuration(null) === "-",

      missingScore:
        reportNumber(null) === "-",

      positiveDifference:
        reportDifference(100) === "+100.00 pp",

      passingStatus:
        reportPassStatus({
          post_score: 800,
          passed: true
        }) === "ผ่านเกณฑ์",

      missingPost:
        reportPassStatus({
          post_score: null,
          passed: false
        }) === "ยังไม่สอบ POST",

      moduleReady:
        window.questAdminReportsReady === true

    };

    return adminTestResult(

      "Admin Report & Analytics Test",

      checks

    );

  }


  // ==========================================================
  // 18. REGISTER REPORT MODULE
  // ==========================================================

  window.questAdminReportsReady = false;

  window.testAdminReportModule =
    testAdminReportModule;

  if (
    typeof window.registerBackendAdminModule !==
    "function"
  ) {

    console.error(
      "[BUU Library Quest] admin.js must load before admin-reports.js"
    );

    return;

  }

  window.registerBackendAdminModule(

    "reports",

    renderBackendAdminReports

  );

  window.selectAdminReportRoom = roomId => {
    ReportState.roomId = String(roomId);
    ReportState.preSessionId = "";
    ReportState.postSessionId = "";
    ReportState.search = "";
    ReportState.filter = "ALL";
    ReportState.generation++;
  };

  window.renderBackendAdminReports =
    renderBackendAdminReports;

  window.questAdminReportsReady = true;

  window.questAdminReportsVersion = "2.4.0";

  console.info(
    "[BUU Library Quest] Report & Analytics v2.4.0 Ready"
  );

})();


// ============================================================
// END OF js/admin-reports.js
// VERSION 2.4.0
// ============================================================
