
// ============================================================
// BUU LIBRARY QUEST
// PlayerName.gs
// Version 1.1.0
// Legacy Device ID System - Disabled
// Google Authentication / Firebase UID
// ============================================================


// ============================================================
// 1. CONFIGURATION
// ============================================================

const PLAYER_NAME_AUTH_PROVIDER = "google.com";

const PLAYER_NAME_LEGACY_ENABLED = false;


// ============================================================
// 2. DISABLED LEGACY PLAYER NAME ACTION
// ============================================================

/**
 * ยกเลิกระบบจองชื่อด้วย Device ID และ IP Address
 *
 * ระบบใหม่ใช้ Google Authentication ผ่าน Firebase
 *
 * การตรวจสอบบัญชีดำเนินการผ่าน API.gs
 *
 * verifyGooglePlayer_()
 * playerAccountId_()
 * upsertPlayerAccount_()
 * normalizePlayerName_()
 *
 * รักษาฟังก์ชัน playerNameAction ไว้
 * เพื่อรองรับโค้ดเก่าที่ยังอาจเรียกใช้งาน
 *
 * ฟังก์ชันนี้จะไม่สร้างบัญชี
 * ไม่จองชื่อ
 * ไม่บันทึก Device ID
 * ไม่บันทึก IP Address
 * ไม่แก้ไขข้อมูลใน Google Sheets
 */

function playerNameAction(p = {}) {

  return {

    success: false,

    code: "LEGACY_PLAYER_NAME_DISABLED",

    data: {

      allowed: false,

      login_required: true,

      google_login_required: true,

      legacy_enabled: false,

      auth_provider: PLAYER_NAME_AUTH_PROVIDER

    },

    message:

      "ระบบจองชื่อด้วยอุปกรณ์ถูกยกเลิกแล้ว " +

      "กรุณาเข้าสู่ระบบด้วย Google"

  };

}


// ============================================================
// 3. TEST PLAYER NAME SYSTEM
// ============================================================

/**
 * ตรวจสอบความพร้อมของระบบบัญชีผู้เล่น
 *
 * ไม่สร้างบัญชี
 * ไม่แก้ไขฐานข้อมูล
 * ไม่ลบข้อมูล
 * ไม่เปลี่ยนแปลง Script Properties
 */

function testPlayerName() {

  const checks = {

    playerNameAction:

      typeof playerNameAction === "function",

    legacySystemDisabled:

      PLAYER_NAME_LEGACY_ENABLED === false,

    googleAuthProvider:

      PLAYER_NAME_AUTH_PROVIDER === "google.com",

    verifyGooglePlayer:

      typeof verifyGooglePlayer_ === "function",

    playerAccountId:

      typeof playerAccountId_ === "function",

    upsertPlayerAccount:

      typeof upsertPlayerAccount_ === "function",

    normalizePlayerName:

      typeof normalizePlayerName_ === "function",

    getSheetDataAsObjects:

      typeof getSheetDataAsObjects === "function",

    appendRowObject:

      typeof appendRowObject === "function",

    updateRowById:

      typeof updateRowById === "function",

    withScriptLock:

      typeof withScriptLock === "function",

    registerFreePlayer:

      typeof registerFreePlayer === "function",

    DB_SCHEMA:

      typeof DB_SCHEMA !== "undefined",

    SCHEMA_VERSION:

      typeof SCHEMA_VERSION !== "undefined"

  };

  let passed = 0;

  let missing = 0;

  console.log("==========================");

  console.log("PLAYER NAME SYSTEM TEST");

  console.log("==========================");

  Object.keys(checks).forEach(name => {

    if (checks[name]) {

      passed++;

      console.log("PASS: " + name);

    } else {

      missing++;

      console.error("MISSING: " + name);

    }

  });

  console.log("==========================");

  console.log("PASSED: " + passed);

  console.log("MISSING: " + missing);

  console.log(

    "TOTAL: " + Object.keys(checks).length

  );

  console.log("==========================");

  return {

    passed: passed,

    missing: missing,

    total: Object.keys(checks).length,

    checks: checks

  };

}


// ============================================================
// 4. TEST LEGACY SYSTEM SECURITY
// ============================================================

/**
 * ทดสอบว่าระบบจองชื่อแบบเดิมถูกปิดจริง
 *
 * ใช้ข้อมูลจำลองเท่านั้น
 * ไม่เรียก Firebase
 * ไม่สร้างบัญชี
 * ไม่แก้ไข Google Sheets
 */

function testPlayerNameSecurity() {

  let passed = 0;

  let failed = 0;

  function runTest(name, callback) {

    try {

      if (callback() !== true) {

        throw new Error(
          "Unexpected test result"
        );

      }

      passed++;

      console.log("PASS: " + name);

    } catch (err) {

      failed++;

      console.error(

        "FAIL: " +

        name +

        " | " +

        String(err.message || err)

      );

    }

  }

  console.log("==========================");

  console.log("PLAYER NAME SECURITY TEST");

  console.log("==========================");


  // ----------------------------------------------------------
  // TEST 1: Legacy system disabled
  // ----------------------------------------------------------

  runTest("Legacy system disabled", () => {

    return PLAYER_NAME_LEGACY_ENABLED === false;

  });


  // ----------------------------------------------------------
  // TEST 2: Reject empty request
  // ----------------------------------------------------------

  runTest("Reject empty request", () => {

    const result = playerNameAction();

    return result.success === false;

  });


  // ----------------------------------------------------------
  // TEST 3: Reject Device ID
  // ----------------------------------------------------------

  runTest("Reject Device ID", () => {

    const result = playerNameAction({

      action: "claimPlayerName",

      player_name: "TestPlayer",

      device_id: "TEST_DEVICE_ID"

    });

    return (

      result.success === false &&

      result.data.allowed === false

    );

  });


  // ----------------------------------------------------------
  // TEST 4: Reject IP Address
  // ----------------------------------------------------------

  runTest("Reject IP Address", () => {

    const result = playerNameAction({

      player_name: "TestPlayer",

      ip_address: "192.0.2.1"

    });

    return (

      result.success === false &&

      result.data.allowed === false

    );

  });


  // ----------------------------------------------------------
  // TEST 5: Google Login required
  // ----------------------------------------------------------

  runTest("Google Login required", () => {

    const result = playerNameAction();

    return (

      result.data.login_required === true &&

      result.data.google_login_required === true

    );

  });


  // ----------------------------------------------------------
  // TEST 6: Google authentication provider
  // ----------------------------------------------------------

  runTest("Google authentication provider", () => {

    const result = playerNameAction();

    return result.data.auth_provider === "google.com";

  });


  // ----------------------------------------------------------
  // TEST 7: Legacy error code
  // ----------------------------------------------------------

  runTest("Legacy error code", () => {

    const result = playerNameAction();

    return (

      result.code === "LEGACY_PLAYER_NAME_DISABLED"

    );

  });


  // ----------------------------------------------------------
  // TEST 8: Reject legacy name check
  // ----------------------------------------------------------

  runTest("Reject legacy name check", () => {

    const result = playerNameAction({

      action: "checkPlayerName",

      player_name: "TestPlayer"

    });

    return (

      result.success === false &&

      result.data.allowed === false

    );

  });


  // ----------------------------------------------------------
  // TEST 9: Reject legacy name claim
  // ----------------------------------------------------------

  runTest("Reject legacy name claim", () => {

    const result = playerNameAction({

      action: "claimPlayerName",

      player_name: "TestPlayer"

    });

    return (

      result.success === false &&

      result.data.allowed === false

    );

  });


  // ----------------------------------------------------------
  // TEST 10: Reject forged account data
  // ----------------------------------------------------------

  runTest("Reject forged account data", () => {

    const result = playerNameAction({

      firebase_uid: "FAKE_FIREBASE_UID",

      account_id: "FAKE_ACCOUNT_ID",

      player_name: "TestPlayer"

    });

    return (

      result.success === false &&

      result.data.allowed === false

    );

  });


  // ----------------------------------------------------------
  // TEST 11: Deterministic Account ID
  // ----------------------------------------------------------

  runTest("Deterministic Account ID", () => {

    const uid = "TEST_FIREBASE_UID";

    const first = playerAccountId_(uid);

    const second = playerAccountId_(uid);

    return first === second;

  });


  // ----------------------------------------------------------
  // TEST 12: Different UID produces different Account ID
  // ----------------------------------------------------------

  runTest("Different UID produces different Account ID", () => {

    const first = playerAccountId_("TEST_UID_1");

    const second = playerAccountId_("TEST_UID_2");

    return first !== second;

  });


  // ----------------------------------------------------------
  // TEST 13: Account ID format
  // ----------------------------------------------------------

  runTest("Account ID format", () => {

    const accountId = playerAccountId_(

      "TEST_FIREBASE_UID"

    );

    return /^ACC_[a-f0-9]{64}$/.test(accountId);

  });


  // ----------------------------------------------------------
  // TEST 14: Legacy response remains compatible
  // ----------------------------------------------------------

  runTest("Legacy response compatibility", () => {

    const result = playerNameAction(null);

    return (

      result.success === false &&

      typeof result.message === "string" &&

      result.data.allowed === false

    );

  });


  console.log("==========================");

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log("TOTAL: " + (passed + failed));

  console.log("==========================");

  return {

    passed: passed,

    failed: failed,

    total: passed + failed

  };

}


// ============================================================
// 5. TEST PLAYER ACCOUNT DATABASE SCHEMA
// ============================================================

/**
 * ตรวจสอบโครงสร้างบัญชีผู้เล่น
 * อ่านข้อมูลเท่านั้น
 */

function testPlayerNameData() {

  let passed = 0;

  let failed = 0;

  function runTest(name, callback) {

    try {

      if (callback() !== true) {

        throw new Error(
          "Unexpected test result"
        );

      }

      passed++;

      console.log("PASS: " + name);

    } catch (err) {

      failed++;

      console.error(

        "FAIL: " +

        name +

        " | " +

        String(err.message || err)

      );

    }

  }

  console.log("==========================");

  console.log("PLAYER NAME DATABASE TEST");

  console.log("==========================");


  // ----------------------------------------------------------
  // TEST 1: PlayerAccounts schema exists
  // ----------------------------------------------------------

  runTest("PlayerAccounts schema exists", () => {

    return Array.isArray(

      DB_SCHEMA.PlayerAccounts

    );

  });


  // ----------------------------------------------------------
  // TEST 2: Required PlayerAccounts columns
  // ----------------------------------------------------------

  runTest("PlayerAccounts required columns", () => {

    const required = [

      "account_id",

      "firebase_uid",

      "player_name",

      "created_at",

      "last_login",

      "status"

    ];

    return required.every(column =>

      DB_SCHEMA.PlayerAccounts.includes(column)

    );

  });


  // ----------------------------------------------------------
  // TEST 3: Participants schema exists
  // ----------------------------------------------------------

  runTest("Participants schema exists", () => {

    return Array.isArray(

      DB_SCHEMA.Participants

    );

  });


  // ----------------------------------------------------------
  // TEST 4: Participants account_id column
  // ----------------------------------------------------------

  runTest("Participants account_id column", () => {

    return DB_SCHEMA.Participants.includes(

      "account_id"

    );

  });


  // ----------------------------------------------------------
  // TEST 5: Read PlayerAccounts table
  // ----------------------------------------------------------

  runTest("Read PlayerAccounts table", () => {

    const rows = getSheetDataAsObjects(

      "PlayerAccounts",

      true

    );

    if (!Array.isArray(rows)) {

      return false;

    }

    console.log(

      "PlayerAccounts rows: " + rows.length

    );

    return true;

  });


  // ----------------------------------------------------------
  // TEST 6: Read Participants table
  // ----------------------------------------------------------

  runTest("Read Participants table", () => {

    const rows = getSheetDataAsObjects(

      "Participants",

      true

    );

    if (!Array.isArray(rows)) {

      return false;

    }

    console.log(

      "Participants rows: " + rows.length

    );

    return true;

  });


  // ----------------------------------------------------------
  // TEST 7: Unique Firebase UID
  // ----------------------------------------------------------

  runTest("Unique Firebase UID", () => {

    const accounts = getSheetDataAsObjects(

      "PlayerAccounts",

      true

    );

    const seen = new Set();

    for (const account of accounts) {

      const uid = String(

        account.firebase_uid || ""

      ).trim();

      if (!uid || seen.has(uid)) {

        return false;

      }

      seen.add(uid);

    }

    return true;

  });


  // ----------------------------------------------------------
  // TEST 8: Unique Account ID
  // ----------------------------------------------------------

  runTest("Unique Account ID", () => {

    const accounts = getSheetDataAsObjects(

      "PlayerAccounts",

      true

    );

    const seen = new Set();

    for (const account of accounts) {

      const id = String(

        account.account_id || ""

      ).trim();

      if (!id || seen.has(id)) {

        return false;

      }

      seen.add(id);

    }

    return true;

  });


  // ----------------------------------------------------------
  // TEST 9: Account ID matches Firebase UID
  // ----------------------------------------------------------

  runTest("Account ID matches Firebase UID", () => {

    const accounts = getSheetDataAsObjects(

      "PlayerAccounts",

      true

    );

    return accounts.every(account => {

      const uid = String(

        account.firebase_uid || ""

      ).trim();

      const accountId = String(

        account.account_id || ""

      ).trim();

      return (

        uid !== "" &&

        playerAccountId_(uid) === accountId

      );

    });

  });


  // ----------------------------------------------------------
  // TEST 10: Participant account references
  // ----------------------------------------------------------

  runTest("Participant account references", () => {

    const accounts = getSheetDataAsObjects(

      "PlayerAccounts",

      true

    );

    const participants = getSheetDataAsObjects(

      "Participants",

      true

    );

    const accountIds = new Set(

      accounts.map(account =>

        String(account.account_id || "").trim()

      )

    );

    let legacyCount = 0;

    let invalidCount = 0;

    participants.forEach(participant => {

      let accountId = String(

        participant.account_id || ""

      ).trim();

      const participantId = String(

        participant.participant_id || ""

      ).trim();

      const roomId = String(

        participant.room_id || ""

      ).trim();

      // รองรับ Free Play เดิมที่ใช้
      // Account ID เป็น Participant ID

      if (

        !accountId &&

        roomId === "FREE_PLAY" &&

        /^ACC_[a-f0-9]{64}$/.test(participantId)

      ) {

        accountId = participantId;

      }

      // ไม่จับคู่ข้อมูลเก่าด้วย IP หรือชื่อเล่น

      if (!accountId) {

        legacyCount++;

        return;

      }

      if (!accountIds.has(accountId)) {

        invalidCount++;

      }

    });

    console.log(

      "Legacy participants: " + legacyCount

    );

    console.log(

      "Invalid account references: " + invalidCount

    );

    return invalidCount === 0;

  });


  console.log("==========================");

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log("TOTAL: " + (passed + failed));

  console.log("==========================");

  return {

    passed: passed,

    failed: failed,

    total: passed + failed

  };

}


// ============================================================
// END OF PlayerName.gs
// BUU LIBRARY QUEST
// ============================================================

