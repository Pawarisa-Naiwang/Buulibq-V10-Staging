
 // ============================================================
 // BUU LIBRARY QUEST
 // File: js/admin-reviews.js
 // Version 2.5.0
 // Review & Satisfaction Management
 // ============================================================

;(() => {

  "use strict";

  // ==========================================================
  // 1. REVIEW STATE
  // ==========================================================

  const ReviewState = {
    roomId: "",
    sessionId: "",
    rating: "ALL",
    search: ""
  };


  // ==========================================================
  // 2. ADMIN PERMISSION
  // ==========================================================

  function requireReviewAdmin() {

    if (
      !window.AdminAPI?.isLoggedIn() ||
      !window.AdminAPI.hasRole("ADMIN")
    ) {
      throw new Error("กรุณาเข้าสู่ระบบ Admin");
    }

  }


  function reviewIsCurrent(container, requestId) {

    return (
      adminIsCurrent(container, requestId) &&
      activeAdminTab === "reviews"
    );

  }


  // ==========================================================
  // 3. LOAD REVIEWS
  // ==========================================================

  async function loadReviews() {

    requireReviewAdmin();

    const result = await AdminAPI.getReviews({});

    return adminArray(
      adminUnwrap(result),
      "reviews"
    );

  }


  // ==========================================================
  // 4. VALIDATE RATING
  // ==========================================================

  function isValidRating(value) {

    const rating = Number(value);

    return (
      Number.isInteger(rating) &&
      rating >= 1 &&
      rating <= 5
    );

  }


  // ==========================================================
  // 5. CALCULATE STATISTICS
  // ==========================================================

  function calculateReviewStats(reviews) {

    const validReviews = reviews.filter(
      item => isValidRating(item.rating)
    );

    const distribution = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0
    };

    let sum = 0;

    validReviews.forEach(item => {

      const rating = Number(item.rating);

      sum += rating;
      distribution[rating]++;

    });

    const total = validReviews.length;

    return {

      total: reviews.length,

      validTotal: total,

      average: total ? sum / total : null,

      satisfaction: total
        ? (
            (distribution[4] + distribution[5]) /
            total
          ) * 100
        : null,

      comments: reviews.filter(
        item => String(item.comment ?? "").trim()
      ).length,

      distribution

    };

  }


  // ==========================================================
  // 6. FILTER REVIEWS
  // ==========================================================

  function filterReviews(reviews) {

    const search = ReviewState.search
      .trim()
      .toLowerCase();

    return reviews.filter(item => {

      const matchRoom =
        !ReviewState.roomId ||
        String(item.room_id ?? "") ===
          ReviewState.roomId;

      const matchSession =
        !ReviewState.sessionId ||
        String(item.session_id ?? "") ===
          ReviewState.sessionId;

      const matchRating =
        ReviewState.rating === "ALL" ||
        Number(item.rating) ===
          Number(ReviewState.rating);

      const searchableText = [

        item.review_id,
        item.participant_id,
        item.room_id,
        item.session_id,
        item.comment

      ].map(value => String(value ?? ""))
        .join(" ")
        .toLowerCase();

      return (
        matchRoom &&
        matchSession &&
        matchRating &&
        searchableText.includes(search)
      );

    });

  }


  // ==========================================================
  // 7. FORMAT VALUES
  // ==========================================================

  function formatReviewRating(value) {

    if (!isValidRating(value)) {
      return "-";
    }

    const rating = Number(value);

    return (
      "★".repeat(rating) +
      "☆".repeat(5 - rating) +
      ` (${rating}/5)`
    );

  }


  function formatReviewDate(value) {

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
  // 8. KPI SUMMARY
  // ==========================================================

  function renderReviewSummary(reviews) {

    const stats = calculateReviewStats(reviews);

    const grid = createAdminUIElement(
      "div",
      "grid grid-cols-2 lg:grid-cols-4 gap-3"
    );

    grid.append(

      createAdminKPICard(
        "จำนวนรีวิว",
        stats.total
      ),

      createAdminKPICard(
        "คะแนนเฉลี่ย",
        stats.average === null
          ? "-"
          : stats.average.toFixed(2) + " / 5"
      ),

      createAdminKPICard(
        "ความพึงพอใจ 4–5 ดาว",
        stats.satisfaction === null
          ? "-"
          : stats.satisfaction.toFixed(2) + "%"
      ),

      createAdminKPICard(
        "รีวิวที่มีความคิดเห็น",
        stats.comments
      )

    );

    return grid;

  }


  // ==========================================================
  // 9. RATING DISTRIBUTION
  // ==========================================================

  function renderRatingDistribution(reviews) {

    const stats = calculateReviewStats(reviews);

    const card = adminCard();

    card.appendChild(
      adminHeading("Rating Distribution")
    );

    for (let rating = 5; rating >= 1; rating--) {

      const count = stats.distribution[rating];

      const percent = stats.validTotal
        ? count / stats.validTotal * 100
        : 0;

      const row = createAdminUIElement(
        "div",
        "flex items-center gap-3"
      );

      const label = createAdminUIElement(
        "span",
        "w-12 font-bold text-amber-500",
        `${rating} ★`
      );

      const track = createAdminUIElement(
        "div",
        "flex-1 h-4 bg-slate-100 rounded-full overflow-hidden"
      );

      const bar = createAdminUIElement(
        "div",
        "h-full bg-purple-500 rounded-full"
      );

      bar.style.width = `${percent}%`;

      track.appendChild(bar);

      const value = createAdminUIElement(
        "span",
        "w-28 text-right text-sm text-slate-600",
        `${count} (${percent.toFixed(1)}%)`
      );

      row.append(label, track, value);

      card.appendChild(row);

    }

    return card;

  }


  // ==========================================================
  // 10. REVIEW TABLE
  // ==========================================================

  function renderReviewTable(reviews) {

    const sorted = [...reviews].sort((a, b) => {

      const timeA = Date.parse(a.created_at) || 0;
      const timeB = Date.parse(b.created_at) || 0;

      return timeB - timeA;

    });

    return adminTable(

      [
        "Review ID",
        "Participant",
        "Room",
        "Session",
        "Rating",
        "Comment",
        "Created At"
      ],

      sorted.map(item => [

        item.review_id || "-",

        item.participant_id || "-",

        item.room_id || "-",

        item.session_id || "-",

        formatReviewRating(item.rating),

        item.comment || "-",

        formatReviewDate(item.created_at)

      ])

    );

  }


  // ==========================================================
  // 11. CSV EXPORT
  // ==========================================================

  function escapeReviewCSV(value) {

    let text = String(value ?? "");

    // Prevent spreadsheet formula injection

    if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(text)) {
      text = "'" + text;
    }

    return '"' + text.replace(/"/g, '""') + '"';

  }


  function exportReviewCSV(reviews) {

    requireReviewAdmin();

    const headers = [

      "review_id",
      "participant_id",
      "room_id",
      "session_id",
      "rating",
      "comment",
      "created_at"

    ];

    const rows = [

      headers,

      ...reviews.map(item =>
        headers.map(key => item[key] ?? "")
      )

    ];

    const csv = rows.map(row =>
      row.map(escapeReviewCSV).join(",")
    ).join("\r\n");

    const blob = new Blob(

      ["\uFEFF", csv],

      {
        type: "text/csv;charset=utf-8;"
      }

    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download =
      `BUU_Reviews_${adminToday()}.csv`;

    document.body.appendChild(link);

    link.click();

    link.remove();

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);

  }


  // ==========================================================
  // 12. FILTER OPTIONS
  // ==========================================================

  function createReviewOptions(
    reviews,
    key,
    defaultLabel
  ) {

    const values = [...new Set(

      reviews.map(
        item => String(item[key] ?? "")
      ).filter(Boolean)

    )].sort();

    return [

      {
        value: "",
        label: defaultLabel
      },

      ...values.map(value => ({

        value,
        label: value

      }))

    ];

  }


  // ==========================================================
  // 13. MAIN REVIEW MANAGEMENT
  // ==========================================================

  async function renderBackendAdminReviews(
    container,
    requestId
  ) {

    requireReviewAdmin();

    const reviews = await loadReviews();

    if (!reviewIsCurrent(container, requestId)) {
      return;
    }

    const page = createAdminUIElement(
      "div",
      "space-y-4"
    );

    const header = adminCard();

    header.append(

      adminHeading("⭐ Review Management"),

      createAdminUIElement(
        "p",
        "text-sm text-slate-500",
        "ระบบจัดการรีวิวและประเมินความพึงพอใจของผู้เล่น v2.5.0"
      )

    );


    // Filter controls

    const filters = adminCard();

    const filterGrid = createAdminUIElement(
      "div",
      "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3"
    );

    const roomSelect = adminSelect(

      createReviewOptions(
        reviews,
        "room_id",
        "ทุกห้อง"
      ),

      ReviewState.roomId

    );

    const sessionSelect = adminSelect(

      createReviewOptions(
        reviews,
        "session_id",
        "ทุกเซสชัน"
      ),

      ReviewState.sessionId

    );

    const ratingSelect = adminSelect(

      [

        {
          value: "ALL",
          label: "ทุกคะแนน"
        },

        ...[5, 4, 3, 2, 1].map(rating => ({

          value: String(rating),
          label: `${rating} ดาว`

        }))

      ],

      ReviewState.rating

    );

    const searchInput = adminInput(
      ReviewState.search
    );

    searchInput.placeholder =
      "ค้นหารีวิวหรือรหัสผู้เล่น";

    filterGrid.append(

      adminField("Room", roomSelect),

      adminField("Session", sessionSelect),

      adminField("Rating", ratingSelect),

      adminField("Search", searchInput)

    );

    const results = createAdminUIElement(
      "div",
      "space-y-4"
    );


    // Update filtered results

    function updateResults() {

      if (!reviewIsCurrent(container, requestId)) {
        return;
      }

      ReviewState.roomId = roomSelect.value;

      ReviewState.sessionId = sessionSelect.value;

      ReviewState.rating = ratingSelect.value;

      ReviewState.search = searchInput.value;

      const filtered = filterReviews(reviews);

      results.replaceChildren(

        renderReviewSummary(filtered),

        renderRatingDistribution(filtered),

        createAdminUIElement(
          "p",
          "text-sm text-slate-500",
          `แสดง ${filtered.length} จาก ${reviews.length} รีวิว`
        ),

        renderReviewTable(filtered)

      );

    }


    roomSelect.onchange = updateResults;

    sessionSelect.onchange = updateResults;

    ratingSelect.onchange = updateResults;

    searchInput.oninput = updateResults;


    // Action buttons

    const actions = adminActions();

    actions.append(

      adminGrayButton(
        "โหลดข้อมูลใหม่",
        renderAdminTabContent
      ),

      adminGrayButton(
        "ล้างตัวกรอง",
        () => {

          roomSelect.value = "";

          sessionSelect.value = "";

          ratingSelect.value = "ALL";

          searchInput.value = "";

          updateResults();

        }
      ),

      adminGreenButton(
        "Export CSV",
        () => {

          if (!reviewIsCurrent(container, requestId)) {
            return;
          }

          exportReviewCSV(
            filterReviews(reviews)
          );

        }
      )

    );

    filters.append(

      adminHeading("Filter Reviews"),

      filterGrid,

      actions

    );

    page.append(

      header,

      filters,

      results

    );

    container.replaceChildren(page);

    updateResults();

  }


  // ==========================================================
  // 14. MODULE TEST
  // ==========================================================

  function testAdminReviewModule() {

    const sample = [

      { rating: 5, comment: "ดีมาก" },
      { rating: 4, comment: "สนุก" },
      { rating: 3, comment: "" },
      { rating: 5, comment: "เข้าใจง่าย" }

    ];

    const stats = calculateReviewStats(sample);

    const empty = calculateReviewStats([]);

    return adminTestResult(

      "Admin Review Management Test",

      {

        total:
          stats.total === 4,

        average:
          stats.average === 4.25,

        satisfaction:
          stats.satisfaction === 75,

        comments:
          stats.comments === 3,

        distribution:
          stats.distribution[5] === 2,

        invalidRating:
          !isValidRating(6) &&
          !isValidRating(0) &&
          !isValidRating(2.5),

        emptyReviews:
          empty.average === null &&
          empty.satisfaction === null,

        csvSafety:
          escapeReviewCSV("=1+1") === "\"'=1+1\"",

        moduleReady:
          window.questAdminReviewsReady === true

      }

    );

  }


  // ==========================================================
  // 15. REGISTER REVIEW MODULE
  // ==========================================================

  window.questAdminReviewsReady = false;

  window.testAdminReviewModule =
    testAdminReviewModule;

  if (
    typeof window.registerBackendAdminModule !==
    "function"
  ) {

    console.error(
      "[BUU Library Quest] admin.js must load before admin-reviews.js"
    );

    return;

  }

  window.registerBackendAdminModule(

    "reviews",

    renderBackendAdminReviews

  );

  window.renderBackendAdminReviews =
    renderBackendAdminReviews;

  window.questAdminReviewsReady = true;

  window.questAdminReviewsVersion = "2.5.0";

  console.info(
    "[BUU Library Quest] Review Management v2.5.0 Ready"
  );

})();


// ============================================================
// END OF js/admin-reviews.js
// VERSION 2.5.0
// ============================================================
