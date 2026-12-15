
// ============================================================
// BUU LIBRARY QUEST
// Auth.gs
// ADMIN AUTHENTICATION & RBAC
// ============================================================
//
// ผู้ดูแลระบบ: Email + Passcode
// ผู้เล่นทั่วไป: Google / Firebase Authentication
//
// ระบบ Google Login ของผู้เล่นอยู่ใน API.gs
// ไม่ใช้ Device ID หรือ IP ในการระบุตัวผู้เล่น
//
// ============================================================


// ============================================================
// 1. SESSION CONFIGURATION
// ============================================================

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;


// ============================================================
// 2. HASH ADMIN PASSCODE
// ============================================================

function hashPasscode(passcode, salt) {

  const rawBytes = Utilities.computeDigest(

    Utilities.DigestAlgorithm.SHA_256,

    `${salt}:${passcode}`,

    Utilities.Charset.UTF_8

  );

  return rawBytes.map(b => {

    const v = b < 0 ? b + 256 : b;

    return ("0" + v.toString(16)).slice(-2);

  }).join("");

}


// ============================================================
// 3. SECURE STRING COMPARISON
// ============================================================

function secureCompare(a, b) {

  if (
    typeof a !== "string" ||
    typeof b !== "string"
  ) {
    return false;
  }

  if (a.length !== b.length) {
    return false;
  }

  let diff = 0;

  for (let i = 0; i < a.length; i++) {

    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);

  }

  return diff === 0;

}


// ============================================================
// 4. ADMIN LOGIN
// ============================================================


// ============================================================
// 4. ADMIN LOGIN
// ============================================================
//
// Security Fix: Step 2.4.4
// Prevent Password Reset Race Condition
//
// ============================================================

function adminLogin(payload) {

  payload = payload || {};

  const email = String(
    payload.email || ""
  ).trim().toLowerCase();

  const passcode = String(
    payload.passcode || ""
  ).trim();

  if (!email || !passcode) {

    throw new Error(
      "กรุณากรอกอีเมลและรหัสผ่านผู้ดูแลระบบ"
    );

  }

  const admins =
    getSheetDataAsObjects("Admins");

  const admin = admins.find(a =>

    String(a.email)
      .trim()
      .toLowerCase() === email

  );

  if (
    !admin ||
    String(admin.status).toUpperCase() !== "ACTIVE"
  ) {

    throw new Error(
      "ไม่พบบัญชีผู้ดูแลระบบ หรือบัญชีถูกระงับการใช้งาน"
    );

  }

  // ----------------------------------------------------------
  // ACQUIRE SCRIPT LOCK
  // ----------------------------------------------------------

  const lock = LockService.getScriptLock();

  lock.waitLock(30000);

  let token;
  let sessionData;
  let invalidPassword = false;

  try {

    // --------------------------------------------------------
    // READ LATEST PASSWORD CONFIGURATION
    // --------------------------------------------------------

    const props =
      PropertiesService.getScriptProperties();

    const salt =
      props.getProperty("ADMIN_SALT");

    const expectedHash =
      props.getProperty("ADMIN_PASSCODE_HASH");

    if (!salt || !expectedHash) {

      throw new Error(
        "ระบบความปลอดภัยของแอดมินยังไม่ได้ตั้งค่า"
      );

    }

    const providedHash =
      hashPasscode(passcode, salt);

    if (!secureCompare(providedHash, expectedHash)) {

      invalidPassword = true;

    } else {

      // ------------------------------------------------------
      // GENERATE SESSION TOKEN
      // ------------------------------------------------------

      const rawToken =

        Utilities.getUuid() + "-" +

        Utilities.getUuid() + "-" +

        Date.now();

      token = Utilities.base64EncodeWebSafe(

        Utilities.computeDigest(

          Utilities.DigestAlgorithm.SHA_256,

          rawToken

        )

      );

      const now = Date.now();

      sessionData = {

        token: token,

        admin_id: admin.admin_id,

        email: admin.email,

        display_name: admin.display_name,

        role: admin.role || "ADMIN",

        created_at: now,

        expires_at: now + SESSION_TTL_MS

      };

      // ------------------------------------------------------
      // SAVE SESSION WHILE HOLDING SCRIPT LOCK
      // ------------------------------------------------------

      savePersistentSessionUnlocked_(
        token,
        sessionData,
        lock
      );

      setCachedData(

        "ADMIN_SESSION_" + token,

        sessionData,

        21600

      );

    }

  } finally {

    lock.releaseLock();

  }

  // ----------------------------------------------------------
  // FAILED LOGIN
  // Activity logging outside the critical section
  // ----------------------------------------------------------

  if (invalidPassword) {

    logActivity(

      admin.admin_id,

      "",

      "LOGIN_FAILED",

      "Failed admin login"

    );

    throw new Error(
      "อีเมลหรือรหัสผ่านไม่ถูกต้อง"
    );

  }

  // ----------------------------------------------------------
  // SUCCESSFUL LOGIN
  // ----------------------------------------------------------

  logActivity(

    admin.admin_id,

    "",

    "ADMIN_LOGIN",

    "Admin logged in: " + admin.email

  );

  return {

    token: token,

    expires_at: new Date(
      sessionData.expires_at
    ).toISOString(),

    admin: {

      admin_id: admin.admin_id,

      email: admin.email,

      display_name: admin.display_name,

      role: sessionData.role

    }

  };

}



// ============================================================
// 5. ADMIN LOGOUT
// ============================================================

function adminLogout(token) {

  if (!token) {

    return {
      logged_out: true
    };

  }


  const session =
    validateAdminSession(token, false);


  removePersistentSession(token);

  invalidateCache(
    "ADMIN_SESSION_" + token
  );


  if (session) {

    logActivity(

      session.admin_id,

      "",

      "ADMIN_LOGOUT",

      "Admin logged out: " + session.email

    );

  }


  return {

    logged_out: true

  };

}


// ============================================================
// 6. VALIDATE ADMIN SESSION
// ============================================================

function validateAdminSession(
  token,
  throwOnInvalid = true
) {

  if (
    !token ||
    typeof token !== "string" ||
    token.length > 200
  ) {

    if (throwOnInvalid) {

      throw new Error(
        "Unauthorized: ไม่พบ Token การเข้าสู่ระบบ"
      );

    }

    return null;

  }


  // ตรวจสอบ Session จากข้อมูลถาวร

  const session =
    getPersistentSession(token);


  if (

    !session ||

    !Number.isFinite(
      Number(session.expires_at)
    ) ||

    Date.now() >= Number(session.expires_at)

  ) {

    invalidateCache(
      "ADMIN_SESSION_" + token
    );

    removePersistentSession(token);


    if (throwOnInvalid) {

      throw new Error(
        "Session หมดอายุ กรุณาเข้าสู่ระบบใหม่"
      );

    }

    return null;

  }


  // ตรวจสอบสถานะบัญชีแอดมินปัจจุบัน

  const admins =
    getSheetDataAsObjects("Admins", true);


  const admin = admins.find(a =>

    String(a.admin_id) ===
    String(session.admin_id)

  );


  if (

    !admin ||

    String(admin.status)
      .toUpperCase() !== "ACTIVE"

  ) {

    removePersistentSession(token);

    invalidateCache(
      "ADMIN_SESSION_" + token
    );


    if (throwOnInvalid) {

      throw new Error(
        "บัญชีผู้ดูแลระบบถูกระงับ"
      );

    }

    return null;

  }


  return {

    ...session,

    role: admin.role || "ADMIN",

    display_name: admin.display_name,

    email: admin.email

  };

}


// ============================================================
// 7. CHECK ADMIN PERMISSION
// ============================================================

function checkAdminPermission(
  token,
  requiredRole = "ADMIN"
) {

  const session =
    validateAdminSession(token, true);


  const roleHierarchy = {

    STAFF: 1,

    ADMIN: 2,

    SUPER_ADMIN: 3

  };


  const userLevel =

    roleHierarchy[
      String(session.role).toUpperCase()
    ] || 0;


  const reqLevel =

    roleHierarchy[
      String(requiredRole).toUpperCase()
    ];


  if (!reqLevel || userLevel < reqLevel) {

    throw new Error(

      "Forbidden: บัญชีของคุณไม่มีสิทธิ์ระดับ " +

      requiredRole

    );

  }


  return session;

}


// ============================================================
// 8. ACTIVITY LOG
// ============================================================

function logActivity(
  adminId,
  participantId,
  action,
  details
) {

  try {

    appendRowObject(

      "ActivityLogs",

      {

        log_id: generateId("LOG"),

        admin_id: adminId || "",

        participant_id: participantId || "",

        action: action || "SYSTEM_EVENT",

        details:

          typeof details === "string"

            ? details

            : JSON.stringify(details),

        created_at: new Date().toISOString()

      }

    );

  } catch (error) {

    console.warn(
      "Unable to write activity log"
    );

  }

}


// ============================================================
// 9. SAVE PERSISTENT SESSION
// ============================================================


// ============================================================
// 9. SAVE PERSISTENT SESSION
// ============================================================
//
// Security Fix: Step 2.4.4
// Separate locked and unlocked session operations
//
// ============================================================

function savePersistentSession(
  token,
  sessionData
) {

  const lock = LockService.getScriptLock();

  lock.waitLock(30000);

  try {

    return savePersistentSessionUnlocked_(
      token,
      sessionData,
      lock
    );

  } finally {

    lock.releaseLock();

  }

}


// ============================================================
// 9.1 INTERNAL SESSION WRITER
// ============================================================
//
// Caller must already hold the Script Lock.
// Never expose this function through the Public API.
// ============================================================

function savePersistentSessionUnlocked_(
  token,
  sessionData,
  lock
) {

  if (
    !lock ||
    typeof lock.hasLock !== "function" ||
    !lock.hasLock()
  ) {

    throw new Error(
      "Security Error: Script Lock is required"
    );

  }

  const props =
    PropertiesService.getScriptProperties();

  const raw =
    props.getProperty(
      "ACTIVE_ADMIN_SESSIONS"
    );

  const registry =
    raw ? JSON.parse(raw) : {};

  if (
    !registry ||
    typeof registry !== "object" ||
    Array.isArray(registry)
  ) {

    throw new Error(
      "ข้อมูล Admin Session ไม่ถูกต้อง"
    );

  }

  registry[token] = sessionData;

  props.setProperty(

    "ACTIVE_ADMIN_SESSIONS",

    JSON.stringify(registry)

  );

}



// ============================================================
// 10. GET PERSISTENT SESSION
// ============================================================

function getPersistentSession(token) {

  const props =
    PropertiesService.getScriptProperties();


  const raw =
    props.getProperty(
      "ACTIVE_ADMIN_SESSIONS"
    );


  if (!raw) {
    return null;
  }


  const registry = JSON.parse(raw);


  return Object.prototype.hasOwnProperty.call(
    registry,
    token
  ) ? registry[token] : null;

}


// ============================================================
// 11. REMOVE PERSISTENT SESSION
// ============================================================

function removePersistentSession(token) {

  return withScriptLock(() => {

    const props =
      PropertiesService.getScriptProperties();


    const raw =
      props.getProperty(
        "ACTIVE_ADMIN_SESSIONS"
      );


    if (!raw) {
      return;
    }


    const registry = JSON.parse(raw);


    if (
      Object.prototype.hasOwnProperty.call(
        registry,
        token
      )
    ) {

      delete registry[token];


      props.setProperty(

        "ACTIVE_ADMIN_SESSIONS",

        JSON.stringify(registry)

      );

    }

  });

}


// ============================================================
// 12. CLEANUP EXPIRED ADMIN SESSIONS
// ============================================================

function cleanupExpiredAdminSessions() {

  return withScriptLock(() => {

    const props =
      PropertiesService.getScriptProperties();


    const raw =
      props.getProperty(
        "ACTIVE_ADMIN_SESSIONS"
      );


    if (!raw) {
      return 0;
    }


    const registry = JSON.parse(raw);

    const now = Date.now();

    let removed = 0;


    Object.keys(registry).forEach(token => {

      const session = registry[token];


      if (

        !session ||

        !Number.isFinite(
          Number(session.expires_at)
        ) ||

        now >= Number(session.expires_at)

      ) {

        delete registry[token];


        invalidateCache(
          "ADMIN_SESSION_" + token
        );


        removed++;

      }

    });


    if (removed > 0) {

      props.setProperty(

        "ACTIVE_ADMIN_SESSIONS",

        JSON.stringify(registry)

      );

    }


    return removed;

  });

}

// ============================================================
// 13. MANUAL ADMIN PASSWORD RESET
// ============================================================
//
// ใช้สำหรับเจ้าของโปรเจกต์ผ่าน Apps Script Editor เท่านั้น
//
// Temporary Script Property:
// ADMIN_NEW_PASSCODE
//
// ห้ามเพิ่มฟังก์ชันนี้ใน Public API Router
//
// ============================================================

function resetAdminPasscodeManually_() {

  const lock = LockService.getScriptLock();

  lock.waitLock(30000);

  try {

    const props =
      PropertiesService.getScriptProperties();


    // ========================================================
    // 1. READ TEMPORARY PASSCODE
    // ========================================================

    const rawPasscode =
      props.getProperty("ADMIN_NEW_PASSCODE");


    if (!rawPasscode) {

      throw new Error(

        "กรุณาเพิ่ม ADMIN_NEW_PASSCODE " +

        "ใน Script Properties ก่อน"

      );

    }


    const newPasscode =
      String(rawPasscode);


    // ========================================================
    // 2. VALIDATE NEW PASSCODE
    // ========================================================

    if (newPasscode !== newPasscode.trim()) {

      throw new Error(

        "รหัสผ่านต้องไม่มีช่องว่างที่ต้นหรือท้าย"

      );

    }


    if (newPasscode.length < 12) {

      throw new Error(

        "รหัสผ่านต้องมีอย่างน้อย 12 ตัวอักษร"

      );

    }


    if (newPasscode.length > 128) {

      throw new Error(

        "รหัสผ่านต้องไม่เกิน 128 ตัวอักษร"

      );

    }


    // ========================================================
    // 3. CHECK EXISTING PASSWORD CONFIGURATION
    // ========================================================

    const oldSalt =
      props.getProperty("ADMIN_SALT");


    const oldHash =
      props.getProperty("ADMIN_PASSCODE_HASH");


    if (!oldSalt || !oldHash) {

      throw new Error(

        "ไม่พบการตั้งค่ารหัสผ่านเดิม"

      );

    }


    const comparisonHash =
      hashPasscode(newPasscode, oldSalt);


    if (secureCompare(comparisonHash, oldHash)) {

      throw new Error(

        "รหัสผ่านใหม่ต้องแตกต่างจากรหัสผ่านเดิม"

      );

    }


    // ========================================================
    // 4. CHECK ACTIVE SUPER ADMIN
    // ========================================================

    const admins =
      getSheetDataAsObjects("Admins", true);


    const superAdmin = admins.find(admin =>

      String(admin.role || "")
        .trim()
        .toUpperCase() === "SUPER_ADMIN"

      &&

      String(admin.status || "")
        .trim()
        .toUpperCase() === "ACTIVE"

    );


    if (!superAdmin) {

      throw new Error(

        "ไม่พบบัญชี SUPER_ADMIN ที่มีสถานะ ACTIVE"

      );

    }


    // ========================================================
    // 5. READ EXISTING ADMIN SESSIONS
    // ========================================================

    const rawSessions =
      props.getProperty("ACTIVE_ADMIN_SESSIONS");


    const registry = rawSessions

      ? JSON.parse(rawSessions)

      : {};


    if (

      !registry ||

      typeof registry !== "object" ||

      Array.isArray(registry)

    ) {

      throw new Error(

        "ข้อมูล Admin Session ไม่ถูกต้อง"

      );

    }


    const sessionTokens =
      Object.keys(registry);


    // ========================================================
    // 6. GENERATE NEW SALT
    // ========================================================

    const newSalt =

      Utilities.getUuid() +

      "-" +

      Utilities.getUuid();


    // ========================================================
    // 7. GENERATE NEW PASSWORD HASH
    // ========================================================

    const newHash =
      hashPasscode(newPasscode, newSalt);


    if (!/^[a-f0-9]{64}$/.test(newHash)) {

      throw new Error(

        "ไม่สามารถสร้าง Password Hash ได้"

      );

    }


    // ========================================================
    // 8. SAVE NEW PASSWORD AND REVOKE SESSIONS
    // ========================================================

    props.setProperties({

      ADMIN_SALT:
        newSalt,

      ADMIN_PASSCODE_HASH:
        newHash,

      ACTIVE_ADMIN_SESSIONS:
        JSON.stringify({}),

      ADMIN_PASSWORD_UPDATED_AT:
        new Date().toISOString()

    });


    // ========================================================
    // 9. VERIFY SAVED PASSWORD HASH
    // ========================================================

    const savedSalt =
      props.getProperty("ADMIN_SALT");


    const savedHash =
      props.getProperty("ADMIN_PASSCODE_HASH");


    const verificationHash =
      hashPasscode(newPasscode, savedSalt);


    if (!secureCompare(verificationHash, savedHash)) {

      throw new Error(

        "การตรวจสอบ Password Hash ใหม่ไม่สำเร็จ"

      );

    }


    // ========================================================
    // 10. REMOVE TEMPORARY PASSCODE
    // ========================================================

    props.deleteProperty("ADMIN_NEW_PASSCODE");


    // ========================================================
    // 11. INVALIDATE ADMIN SESSION CACHE
    // ========================================================

    let cacheWarnings = 0;


    sessionTokens.forEach(token => {

      try {

        invalidateCache(
          "ADMIN_SESSION_" + token
        );

      } catch (error) {

        cacheWarnings++;

      }

    });


    // ========================================================
    // 12. WRITE ACTIVITY LOG
    // ========================================================

    logActivity(

      "",

      "",

      "ADMIN_PASSWORD_RESET",

      "Shared admin passcode reset via Apps Script Editor"

    );


    // ========================================================
    // 13. RETURN SAFE RESULT
    // ========================================================

    const result = {

      success: true,

      password_reset: true,

      hash_verified: true,

      temporary_passcode_removed:

        props.getProperty(
          "ADMIN_NEW_PASSCODE"
        ) === null,

      sessions_revoked:
        sessionTokens.length,

      cache_warnings:
        cacheWarnings,

      updated_at:

        props.getProperty(
          "ADMIN_PASSWORD_UPDATED_AT"
        )

    };


    console.log(

      "PASS: Admin password reset successfully"

    );


    console.log(
      JSON.stringify(result, null, 2)
    );


    return result;


  } finally {

    lock.releaseLock();

  }

}

// ============================================================
// 14. TEST ADMIN PASSWORD CONFIGURATION
// ============================================================

function testAdminPasswordConfiguration() {

  const props =
    PropertiesService.getScriptProperties();


  const salt =
    props.getProperty("ADMIN_SALT");


  const hash =
    props.getProperty("ADMIN_PASSCODE_HASH");


  const updatedAt =
    props.getProperty(
      "ADMIN_PASSWORD_UPDATED_AT"
    );


  const temporaryPasscode =
    props.getProperty(
      "ADMIN_NEW_PASSCODE"
    );


  const admins =
    getSheetDataAsObjects("Admins", true);


  const testSalt =
    "BUU_LIBRARY_QUEST_TEST_SALT";


  const testHashA =
    hashPasscode(
      "TestPassword-A",
      testSalt
    );


  const testHashB =
    hashPasscode(
      "TestPassword-A",
      testSalt
    );


  const testHashC =
    hashPasscode(
      "TestPassword-B",
      testSalt
    );


  const results = {

    SaltExists:

      typeof salt === "string" &&

      salt.length > 0,


    HashExists:

      typeof hash === "string" &&

      hash.length > 0,


    HashFormatValid:

      /^[a-f0-9]{64}$/.test(hash || ""),


    HashDeterministic:

      secureCompare(testHashA, testHashB),


    DifferentPasswordRejected:

      !secureCompare(testHashA, testHashC),


    TemporaryPasscodeRemoved:

      temporaryPasscode === null,


    PasswordUpdatedAtExists:

      !!updatedAt &&

      Number.isFinite(Date.parse(updatedAt)),


    ActiveSuperAdminExists:

      admins.some(admin =>

        String(admin.role || "")
          .trim()
          .toUpperCase() === "SUPER_ADMIN"

        &&

        String(admin.status || "")
          .trim()
          .toUpperCase() === "ACTIVE"

      )

  };


  let passed = 0;

  let failed = 0;


  Object.keys(results).forEach(name => {

    if (results[name]) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });


  console.log(

    "========================================"

  );


  console.log(

    "Admin Password Configuration Test: " +

    passed +

    "/" +

    Object.keys(results).length +

    " PASS"

  );


  console.log(

    "========================================"

  );


  return {

    success:
      failed === 0,

    passed:
      passed,

    failed:
      failed,

    results:
      results

  };

}

// ============================================================
// 15. MANUAL PASSWORD RESET RUNNER
// ============================================================

function runAdminPasswordReset() {

  return resetAdminPasscodeManually_();

}

// ============================================================
// END OF Auth.gs
// ============================================================


// ============================================================
// 16. SESSION EXPIRATION SECURITY TEST
// ============================================================
//
// Test 2.4.1
// ตรวจสอบ Session ที่หมดอายุ
// ใช้ Token จำลองเท่านั้น
// ไม่เปลี่ยนรหัสผ่านจริง
// ไม่ยกเลิก Session ของผู้ใช้งานจริง
//
// ============================================================

function testAdminSessionExpiration() {

  const results = {};

  const testToken =
    "TEST_EXPIRATION_" + Utilities.getUuid();

  try {

    // --------------------------------------------------------
    // 1. CHECK SESSION CONFIGURATION
    // --------------------------------------------------------

    results.SessionTTLValid =
      SESSION_TTL_MS === 8 * 60 * 60 * 1000;

    // --------------------------------------------------------
    // 2. FIND ACTIVE ADMIN
    // --------------------------------------------------------

    const admins =
      getSheetDataAsObjects("Admins", true);

    const admin = admins.find(a =>

      String(a.status || "")
        .trim()
        .toUpperCase() === "ACTIVE"

      &&

      String(a.role || "")
        .trim()
        .toUpperCase() === "SUPER_ADMIN"

    );

    if (!admin) {

      throw new Error(
        "ไม่พบ ACTIVE SUPER_ADMIN สำหรับทดสอบ"
      );

    }

    const now = Date.now();

    // --------------------------------------------------------
    // 3. CREATE EXPIRED TEST SESSION
    // --------------------------------------------------------

    const testSession = {

      token: testToken,

      admin_id: admin.admin_id,

      email: admin.email,

      display_name: admin.display_name,

      role: admin.role,

      created_at:
        now - SESSION_TTL_MS - 60000,

      expires_at:
        now - 60000

    };

    savePersistentSession(
      testToken,
      testSession
    );

    // --------------------------------------------------------
    // 4. VERIFY TEST SESSION EXISTS
    // --------------------------------------------------------

    const storedSession =
      getPersistentSession(testToken);

    results.ExpiredSessionCreated =

      !!storedSession &&

      Number(storedSession.expires_at) <
        Date.now();

    // --------------------------------------------------------
    // 5. VALIDATE EXPIRED SESSION
    // --------------------------------------------------------

    const validationResult =
      validateAdminSession(testToken, false);

    results.ExpiredSessionRejected =
      validationResult === null;

    // --------------------------------------------------------
    // 6. VERIFY PERSISTENT SESSION REMOVAL
    // --------------------------------------------------------

    results.ExpiredSessionRemoved =
      getPersistentSession(testToken) === null;

    // --------------------------------------------------------
    // 7. VERIFY STRICT VALIDATION
    // --------------------------------------------------------

    let strictRejected = false;

    try {

      validateAdminSession(testToken, true);

    } catch (error) {

      strictRejected =
        /Session หมดอายุ/.test(
          String(error.message)
        );

    }

    results.StrictValidationRejected =
      strictRejected;

    // --------------------------------------------------------
    // 8. VERIFY TOKEN CANNOT BE REUSED
    // --------------------------------------------------------

    results.ExpiredTokenReuseRejected =

      validateAdminSession(
        testToken,
        false
      ) === null;

  } finally {

    // --------------------------------------------------------
    // 9. CLEANUP TEST SESSION ONLY
    // --------------------------------------------------------

    removePersistentSession(testToken);

    invalidateCache(
      "ADMIN_SESSION_" + testToken
    );

  }

  // ----------------------------------------------------------
  // 10. VERIFY CLEANUP
  // ----------------------------------------------------------

  results.TestSessionCleanup =

    getPersistentSession(testToken) === null;

  // ----------------------------------------------------------
  // 11. PRINT TEST RESULTS
  // ----------------------------------------------------------

  let passed = 0;
  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "ADMIN SESSION EXPIRATION SECURITY TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name]) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });

  console.log(
    "========================================"
  );

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log(
    "TOTAL: " + Object.keys(results).length
  );

  console.log(
    "========================================"
  );

  if (failed === 0) {

    console.log(
      "SUCCESS: All checks passed."
    );

  } else {

    console.error(
      "FAILED: Some checks did not pass."
    );

  }

  return {

    success: failed === 0,

    passed: passed,

    failed: failed,

    results: results

  };

}

// ============================================================
// END OF SECTION 16
// ============================================================


// ============================================================
// 17. SESSION REVOCATION SECURITY TEST
// ============================================================
//
// Test 2.4.2
// ตรวจสอบการยกเลิก Session ที่ยังไม่หมดอายุ
// ใช้ Token จำลองเท่านั้น
// ไม่เปลี่ยนรหัสผ่านจริง
// ไม่ยกเลิก Session ของผู้ใช้งานจริง
//
// ============================================================

function testAdminSessionRevocation() {

  const results = {
    ActiveSessionCreated: false,
    ActiveSessionAccepted: false,
    ActiveSessionPermissionGranted: false,
    RevokedSessionRemoved: false,
    RevokedSessionRejected: false,
    StrictValidationRejected: false,
    RevokedSessionPermissionDenied: false,
    RevokedTokenReuseRejected: false,
    TestSessionCleanup: false
  };

  const testToken =
    "TEST_REVOCATION_" + Utilities.getUuid();

  try {

    // --------------------------------------------------------
    // 1. FIND ACTIVE SUPER ADMIN
    // --------------------------------------------------------

    const admins =
      getSheetDataAsObjects("Admins", true);

    const admin = admins.find(a =>

      String(a.status || "")
        .trim()
        .toUpperCase() === "ACTIVE"

      &&

      String(a.role || "")
        .trim()
        .toUpperCase() === "SUPER_ADMIN"

    );

    if (!admin) {

      throw new Error(
        "ไม่พบ ACTIVE SUPER_ADMIN สำหรับทดสอบ"
      );

    }

    const now = Date.now();

    // --------------------------------------------------------
    // 2. CREATE ACTIVE TEST SESSION
    // --------------------------------------------------------

    const testSession = {

      token: testToken,

      admin_id: admin.admin_id,

      email: admin.email,

      display_name: admin.display_name,

      role: admin.role,

      created_at: now,

      expires_at: now + 60000

    };

    savePersistentSession(
      testToken,
      testSession
    );

    const storedSession =
      getPersistentSession(testToken);

    results.ActiveSessionCreated =

      !!storedSession &&

      Number(storedSession.expires_at) >
        Date.now();

    // --------------------------------------------------------
    // 3. VERIFY ACTIVE SESSION
    // --------------------------------------------------------

    const activeSession =
      validateAdminSession(testToken, false);

    results.ActiveSessionAccepted =

      !!activeSession &&

      activeSession.token === testToken;

    // --------------------------------------------------------
    // 4. VERIFY ACTIVE SESSION PERMISSION
    // --------------------------------------------------------

    const permission =
      checkAdminPermission(
        testToken,
        "SUPER_ADMIN"
      );

    results.ActiveSessionPermissionGranted =

      !!permission &&

      permission.token === testToken;

    // --------------------------------------------------------
    // 5. REVOKE TEST SESSION
    // --------------------------------------------------------

    removePersistentSession(testToken);

    results.RevokedSessionRemoved =

      getPersistentSession(testToken) === null;

    // --------------------------------------------------------
    // 6. VALIDATE REVOKED SESSION
    // --------------------------------------------------------

    results.RevokedSessionRejected =

      validateAdminSession(
        testToken,
        false
      ) === null;

    // --------------------------------------------------------
    // 7. STRICT VALIDATION
    // --------------------------------------------------------

    try {

      validateAdminSession(testToken, true);

    } catch (error) {

      results.StrictValidationRejected =

        /Session หมดอายุ/.test(
          String(error.message)
        );

    }

    // --------------------------------------------------------
    // 8. VERIFY PERMISSION REJECTION
    // --------------------------------------------------------

    try {

      checkAdminPermission(
        testToken,
        "SUPER_ADMIN"
      );

    } catch (error) {

      results.RevokedSessionPermissionDenied =

        /Session หมดอายุ/.test(
          String(error.message)
        );

    }

    // --------------------------------------------------------
    // 9. VERIFY TOKEN REUSE REJECTION
    // --------------------------------------------------------

    results.RevokedTokenReuseRejected =

      validateAdminSession(
        testToken,
        false
      ) === null;

  } catch (error) {

    console.error(
      "TEST ERROR: " + error.message
    );

  } finally {

    // --------------------------------------------------------
    // 10. CLEANUP TEST SESSION ONLY
    // --------------------------------------------------------

    removePersistentSession(testToken);

    invalidateCache(
      "ADMIN_SESSION_" + testToken
    );

  }

  // ----------------------------------------------------------
  // 11. VERIFY CLEANUP
  // ----------------------------------------------------------

  results.TestSessionCleanup =

    getPersistentSession(testToken) === null;

  // ----------------------------------------------------------
  // 12. PRINT TEST RESULTS
  // ----------------------------------------------------------

  let passed = 0;
  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "ADMIN SESSION REVOCATION SECURITY TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name]) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });

  console.log(
    "========================================"
  );

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log(
    "TOTAL: " + Object.keys(results).length
  );

  console.log(
    "========================================"
  );

  if (failed === 0) {

    console.log(
      "SUCCESS: All checks passed."
    );

  } else {

    console.error(
      "FAILED: Some checks did not pass."
    );

  }

  return {

    success: failed === 0,

    passed: passed,

    failed: failed,

    results: results

  };

}

// ============================================================
// END OF SECTION 17
// ============================================================


// ============================================================
// 18. REVOKED SESSION CACHE SECURITY TEST
// ============================================================
//
// Test 2.4.3
// ตรวจสอบ Session ที่ถูกยกเลิกแต่ยังมี Cache ค้างอยู่
// ใช้ Token จำลองเท่านั้น
// ไม่เปลี่ยนรหัสผ่านจริง
// ไม่ล้าง Cache ของผู้ใช้งานรายอื่น
//
// ============================================================

function testRevokedAdminSessionCache() {

  const results = {

    ActiveSessionCreated: false,
    SessionCacheCreated: false,
    ActiveSessionAccepted: false,
    PersistentSessionRevoked: false,
    StaleCacheStillExists: false,
    RevokedSessionRejected: false,
    StaleCacheInvalidated: false,
    RevokedTokenReuseRejected: false,
    RevokedPermissionDenied: false,
    TestSessionCleanup: false

  };

  const testToken =
    "TEST_CACHE_" + Utilities.getUuid();

  const cacheKey =
    "ADMIN_SESSION_" + testToken;

  try {

    // --------------------------------------------------------
    // 1. FIND ACTIVE SUPER ADMIN
    // --------------------------------------------------------

    const admins =
      getSheetDataAsObjects("Admins", true);

    const admin = admins.find(a =>

      String(a.status || "")
        .trim()
        .toUpperCase() === "ACTIVE"

      &&

      String(a.role || "")
        .trim()
        .toUpperCase() === "SUPER_ADMIN"

    );

    if (!admin) {

      throw new Error(
        "ไม่พบ ACTIVE SUPER_ADMIN สำหรับทดสอบ"
      );

    }

    const now = Date.now();

    // --------------------------------------------------------
    // 2. CREATE TEST SESSION
    // --------------------------------------------------------

    const testSession = {

      token: testToken,

      admin_id: admin.admin_id,

      email: admin.email,

      display_name: admin.display_name,

      role: admin.role,

      created_at: now,

      expires_at: now + 60000

    };

    savePersistentSession(
      testToken,
      testSession
    );

    const storedSession =
      getPersistentSession(testToken);

    results.ActiveSessionCreated =

      !!storedSession &&

      storedSession.token === testToken &&

      Number(storedSession.expires_at) >
        Date.now();

    // --------------------------------------------------------
    // 3. CREATE SESSION CACHE
    // --------------------------------------------------------

    setCachedData(
      cacheKey,
      testSession,
      60
    );

    const cachedSession =
      getCachedData(cacheKey);

    results.SessionCacheCreated =

      !!cachedSession &&

      cachedSession.token === testToken;

    // --------------------------------------------------------
    // 4. VALIDATE ACTIVE SESSION
    // --------------------------------------------------------

    const activeSession =
      validateAdminSession(testToken, false);

    results.ActiveSessionAccepted =

      !!activeSession &&

      activeSession.token === testToken;

    // --------------------------------------------------------
    // 5. REMOVE PERSISTENT SESSION ONLY
    // --------------------------------------------------------

    removePersistentSession(testToken);

    results.PersistentSessionRevoked =

      getPersistentSession(testToken) === null;

    // --------------------------------------------------------
    // 6. VERIFY STALE CACHE STILL EXISTS
    // --------------------------------------------------------

    const staleCache =
      getCachedData(cacheKey);

    results.StaleCacheStillExists =

      !!staleCache &&

      staleCache.token === testToken &&

      Number(staleCache.expires_at) >
        Date.now();

    // --------------------------------------------------------
    // 7. VALIDATE REVOKED SESSION
    // --------------------------------------------------------

    const revokedSession =
      validateAdminSession(testToken, false);

    results.RevokedSessionRejected =

      revokedSession === null;

    // --------------------------------------------------------
    // 8. VERIFY STALE CACHE INVALIDATION
    // --------------------------------------------------------

    results.StaleCacheInvalidated =

      getCachedData(cacheKey) == null;

    // --------------------------------------------------------
    // 9. VERIFY TOKEN REUSE REJECTION
    // --------------------------------------------------------

    results.RevokedTokenReuseRejected =

      validateAdminSession(
        testToken,
        false
      ) === null;

    // --------------------------------------------------------
    // 10. VERIFY ADMIN PERMISSION REJECTION
    // --------------------------------------------------------

    try {

      checkAdminPermission(
        testToken,
        "SUPER_ADMIN"
      );

    } catch (error) {

      results.RevokedPermissionDenied =

        /Session หมดอายุ/.test(
          String(error.message)
        );

    }

  } catch (error) {

    console.error(
      "TEST ERROR: " + error.message
    );

  } finally {

    // --------------------------------------------------------
    // 11. CLEANUP TEST DATA ONLY
    // --------------------------------------------------------

    try {

      removePersistentSession(testToken);

    } finally {

      invalidateCache(cacheKey);

    }

  }

  // ----------------------------------------------------------
  // 12. VERIFY CLEANUP
  // ----------------------------------------------------------

  results.TestSessionCleanup =

    getPersistentSession(testToken) === null &&

    getCachedData(cacheKey) == null;

  // ----------------------------------------------------------
  // 13. PRINT TEST RESULTS
  // ----------------------------------------------------------

  let passed = 0;
  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "REVOKED SESSION CACHE SECURITY TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name]) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });

  console.log(
    "========================================"
  );

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log(
    "TOTAL: " + Object.keys(results).length
  );

  console.log(
    "========================================"
  );

  if (failed === 0) {

    console.log(
      "SUCCESS: All checks passed."
    );

  } else {

    console.error(
      "FAILED: Some checks did not pass."
    );

  }

  return {

    success: failed === 0,

    passed: passed,

    failed: failed,

    results: results

  };

}

// ============================================================
// END OF SECTION 18
// ============================================================


// ============================================================
// 19. PASSWORD RESET RACE CONDITION SECURITY TEST
// ============================================================
//
// Test 2.4.4
// Verify session writer lock requirements
// No actual password reset
// No modification of real user sessions
//
// ============================================================

function testPasswordResetRaceCondition() {

  const results = {

    PasswordConfigurationValid: false,

    UnlockedWriteRejected: false,

    UnauthorizedSessionNotCreated: false,

    ScriptLockAcquired: false,

    LockedSessionWriteAccepted: false,

    ScriptLockReleased: false,

    ReleasedLockWriteRejected: false,

    PublicSessionWriterCompatible: false,

    PasswordConfigurationUnchanged: false,

    TestSessionCleanup: false

  };

  const testToken =
    "TEST_RACE_" + Utilities.getUuid();

  const rejectedToken =
    "TEST_REJECTED_" + Utilities.getUuid();

  const wrapperToken =
    "TEST_WRAPPER_" + Utilities.getUuid();

  const props =
    PropertiesService.getScriptProperties();

  const lock =
    LockService.getScriptLock();

  let originalSalt;
  let originalHash;

  try {

    // --------------------------------------------------------
    // 1. CHECK PASSWORD CONFIGURATION
    // --------------------------------------------------------

    originalSalt =
      props.getProperty("ADMIN_SALT");

    originalHash =
      props.getProperty("ADMIN_PASSCODE_HASH");

    results.PasswordConfigurationValid =

      !!originalSalt &&

      /^[a-f0-9]{64}$/.test(
        originalHash || ""
      );

    // --------------------------------------------------------
    // 2. FIND ACTIVE SUPER ADMIN
    // --------------------------------------------------------

    const admins =
      getSheetDataAsObjects("Admins", true);

    const admin = admins.find(a =>

      String(a.status || "")
        .trim()
        .toUpperCase() === "ACTIVE"

      &&

      String(a.role || "")
        .trim()
        .toUpperCase() === "SUPER_ADMIN"

    );

    if (!admin) {

      throw new Error(
        "ไม่พบ ACTIVE SUPER_ADMIN สำหรับทดสอบ"
      );

    }

    const now = Date.now();

    const testSession = {

      token: testToken,

      admin_id: admin.admin_id,

      email: admin.email,

      display_name: admin.display_name,

      role: admin.role,

      created_at: now,

      expires_at: now + 60000

    };

    const rejectedSession = {

      ...testSession,

      token: rejectedToken

    };

    // --------------------------------------------------------
    // 3. REJECT SESSION WRITE WITHOUT LOCK
    // --------------------------------------------------------

    try {

      savePersistentSessionUnlocked_(
        rejectedToken,
        rejectedSession,
        null
      );

    } catch (error) {

      results.UnlockedWriteRejected =

        /Script Lock is required/.test(
          String(error.message)
        );

    }

    results.UnauthorizedSessionNotCreated =

      getPersistentSession(rejectedToken) === null;

    // --------------------------------------------------------
    // 4. ACQUIRE SCRIPT LOCK
    // --------------------------------------------------------

    lock.waitLock(30000);

    try {

      results.ScriptLockAcquired =
        lock.hasLock();

      // ------------------------------------------------------
      // 5. VERIFY SESSION WRITE WITH LOCK
      // ------------------------------------------------------

      savePersistentSessionUnlocked_(

        testToken,

        testSession,

        lock

      );

      const storedSession =
        getPersistentSession(testToken);

      results.LockedSessionWriteAccepted =

        !!storedSession &&

        storedSession.token === testToken;

    } finally {

      lock.releaseLock();

    }

    // --------------------------------------------------------
    // 6. VERIFY LOCK RELEASE
    // --------------------------------------------------------

    results.ScriptLockReleased =
      !lock.hasLock();

    // --------------------------------------------------------
    // 7. REJECT WRITE USING RELEASED LOCK
    // --------------------------------------------------------

    try {

      savePersistentSessionUnlocked_(

        rejectedToken,

        rejectedSession,

        lock

      );

    } catch (error) {

      results.ReleasedLockWriteRejected =

        /Script Lock is required/.test(
          String(error.message)
        )

        &&

        getPersistentSession(rejectedToken) === null;

    }

    // --------------------------------------------------------
    // 8. VERIFY ORIGINAL SESSION WRITER
    // --------------------------------------------------------

    const wrapperSession = {

      ...testSession,

      token: wrapperToken

    };

    savePersistentSession(

      wrapperToken,

      wrapperSession

    );

    const storedWrapperSession =
      getPersistentSession(wrapperToken);

    results.PublicSessionWriterCompatible =

      !!storedWrapperSession &&

      storedWrapperSession.token === wrapperToken;

    // --------------------------------------------------------
    // 9. VERIFY PASSWORD WAS NOT MODIFIED
    // --------------------------------------------------------

    results.PasswordConfigurationUnchanged =

      originalSalt ===
        props.getProperty("ADMIN_SALT")

      &&

      originalHash ===
        props.getProperty("ADMIN_PASSCODE_HASH");

  } catch (error) {

    console.error(
      "TEST ERROR: " + error.message
    );

  } finally {

    // --------------------------------------------------------
    // 10. RELEASE LOCK IF STILL HELD
    // --------------------------------------------------------

    if (lock.hasLock()) {

      lock.releaseLock();

    }

    // --------------------------------------------------------
    // 11. CLEANUP TEST SESSIONS ONLY
    // --------------------------------------------------------

    [
      testToken,
      rejectedToken,
      wrapperToken
    ].forEach(token => {

      removePersistentSession(token);

      invalidateCache(
        "ADMIN_SESSION_" + token
      );

    });

  }

  results.TestSessionCleanup =

    getPersistentSession(testToken) === null

    &&

    getPersistentSession(rejectedToken) === null

    &&

    getPersistentSession(wrapperToken) === null;

  // ----------------------------------------------------------
  // 12. PRINT TEST RESULTS
  // ----------------------------------------------------------

  let passed = 0;
  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "PASSWORD RESET RACE CONDITION SECURITY TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name]) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });

  console.log(
    "========================================"
  );

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log(
    "TOTAL: " + Object.keys(results).length
  );

  console.log(
    "========================================"
  );

  if (failed === 0) {

    console.log(
      "SUCCESS: All checks passed."
    );

  } else {

    console.error(
      "FAILED: Some checks did not pass."
    );

  }

  return {

    success: failed === 0,

    passed: passed,

    failed: failed,

    results: results

  };

}

// ============================================================
// END OF SECTION 19
// ============================================================


// ============================================================
// 20. OLD PASSWORD REJECTION SECURITY TEST
// ============================================================
//
// Test 2.4.5
// TESTING ENVIRONMENT ONLY
//
// WARNING:
// This test changes the shared admin password temporarily
// and revokes all existing admin sessions.
//
// Original password configuration is restored after testing.
// Existing sessions are NOT restored.
//
// NEVER RUN IN PRODUCTION.
//
// ============================================================

function testOldPasswordRejection() {

  const props =
    PropertiesService.getScriptProperties();

  // ----------------------------------------------------------
  // 1. TEST ENVIRONMENT SAFETY GUARD
  // ----------------------------------------------------------

  if (
    props.getProperty("AUTH_TEST_ENVIRONMENT")
      !== "TESTING"
  ) {

    throw new Error(
      "SECURITY BLOCK: Testing Environment required"
    );

  }

  if (
    props.getProperty("ADMIN_NEW_PASSCODE")
      !== null
  ) {

    throw new Error(
      "SECURITY BLOCK: ADMIN_NEW_PASSCODE already exists"
    );

  }

  const results = {

    OriginalConfigurationValid: false,

    OldPasswordConfigured: false,

    OldPasswordLoginBeforeReset: false,

    OldSessionValidBeforeReset: false,

    PasswordResetSuccessful: false,

    PasswordSaltChanged: false,

    PasswordHashChanged: false,

    OldSessionRevoked: false,

    OldPasswordRejected: false,

    FailedLoginCreatesNoSession: false,

    TemporaryPasscodeRemoved: false,

    OriginalConfigurationRestored: false,

    TestSessionCleanup: false

  };

  const original = {

    salt:
      props.getProperty("ADMIN_SALT"),

    hash:
      props.getProperty("ADMIN_PASSCODE_HASH"),

    updatedAt:
      props.getProperty(
        "ADMIN_PASSWORD_UPDATED_AT"
      )

  };

  const oldPassword =
    "Test-Old-" + Utilities.getUuid();

  const newPassword =
    "Test-New-" + Utilities.getUuid();

  const testSalt =
    Utilities.getUuid() + "-" +
    Utilities.getUuid();

  let oldToken = null;

  let unexpectedToken = null;

  let configurationModified = false;

  let originalSessionTokens = [];

  let testError = false;

  try {

    // --------------------------------------------------------
    // 2. VALIDATE ORIGINAL CONFIGURATION
    // --------------------------------------------------------

    results.OriginalConfigurationValid =

      !!original.salt &&

      /^[a-f0-9]{64}$/.test(
        original.hash || ""
      );

    if (!results.OriginalConfigurationValid) {

      throw new Error(
        "Invalid original password configuration"
      );

    }

    // --------------------------------------------------------
    // 3. FIND ACTIVE SUPER ADMIN
    // --------------------------------------------------------

    const admins =
      getSheetDataAsObjects("Admins", true);

    const admin = admins.find(a =>

      String(a.status || "")
        .trim()
        .toUpperCase() === "ACTIVE"

      &&

      String(a.role || "")
        .trim()
        .toUpperCase() === "SUPER_ADMIN"

    );

    if (!admin) {

      throw new Error(
        "ไม่พบ ACTIVE SUPER_ADMIN สำหรับทดสอบ"
      );

    }

    // --------------------------------------------------------
    // 4. CONFIGURE TEMPORARY OLD PASSWORD
    // --------------------------------------------------------

    const oldHash =
      hashPasscode(oldPassword, testSalt);

    const setupLock =
      LockService.getScriptLock();

    setupLock.waitLock(30000);

    try {

      const registry = JSON.parse(

        props.getProperty(
          "ACTIVE_ADMIN_SESSIONS"
        ) || "{}"

      );

      originalSessionTokens =
        Object.keys(registry);

      configurationModified = true;

      props.setProperties({

        ADMIN_SALT:
          testSalt,

        ADMIN_PASSCODE_HASH:
          oldHash,

        ACTIVE_ADMIN_SESSIONS:
          JSON.stringify({}),

        ADMIN_PASSWORD_UPDATED_AT:
          new Date().toISOString()

      });

    } finally {

      setupLock.releaseLock();

    }

    originalSessionTokens.forEach(token => {

      invalidateCache(
        "ADMIN_SESSION_" + token
      );

    });

    results.OldPasswordConfigured =

      props.getProperty("ADMIN_SALT")
        === testSalt

      &&

      secureCompare(

        props.getProperty(
          "ADMIN_PASSCODE_HASH"
        ),

        oldHash

      );

    // --------------------------------------------------------
    // 5. LOGIN WITH OLD PASSWORD BEFORE RESET
    // --------------------------------------------------------

    const oldLogin = adminLogin({

      email: admin.email,

      passcode: oldPassword

    });

    oldToken = oldLogin.token;

    results.OldPasswordLoginBeforeReset =

      typeof oldToken === "string" &&

      oldToken.length > 0;

    const oldSession =
      validateAdminSession(oldToken, false);

    results.OldSessionValidBeforeReset =

      !!oldSession &&

      oldSession.token === oldToken;

    // --------------------------------------------------------
    // 6. PERFORM REAL PASSWORD RESET
    // --------------------------------------------------------

    props.setProperty(

      "ADMIN_NEW_PASSCODE",

      newPassword

    );

    const resetResult =
      resetAdminPasscodeManually_();

    results.PasswordResetSuccessful =

      !!resetResult &&

      resetResult.success === true &&

      resetResult.password_reset === true &&

      resetResult.hash_verified === true;

    // --------------------------------------------------------
    // 7. VERIFY NEW SALT AND HASH
    // --------------------------------------------------------

    const newSalt =
      props.getProperty("ADMIN_SALT");

    const newHash =
      props.getProperty(
        "ADMIN_PASSCODE_HASH"
      );

    results.PasswordSaltChanged =

      !!newSalt &&

      newSalt !== testSalt;

    results.PasswordHashChanged =

      /^[a-f0-9]{64}$/.test(newHash || "")

      &&

      newHash !== oldHash

      &&

      secureCompare(

        hashPasscode(newPassword, newSalt),

        newHash

      );

    // --------------------------------------------------------
    // 8. VERIFY OLD SESSION REVOCATION
    // --------------------------------------------------------

    results.OldSessionRevoked =

      getPersistentSession(oldToken) === null

      &&

      validateAdminSession(
        oldToken,
        false
      ) === null;

    // --------------------------------------------------------
    // 9. CAPTURE SESSION REGISTRY BEFORE FAILED LOGIN
    // --------------------------------------------------------

    const sessionsBefore =

      props.getProperty(
        "ACTIVE_ADMIN_SESSIONS"
      ) || "{}";

    // --------------------------------------------------------
    // 10. ATTEMPT LOGIN WITH OLD PASSWORD
    // --------------------------------------------------------

    try {

      const unexpectedLogin = adminLogin({

        email: admin.email,

        passcode: oldPassword

      });

      unexpectedToken =

        unexpectedLogin &&
        unexpectedLogin.token;

    } catch (error) {

      results.OldPasswordRejected =

        /อีเมลหรือรหัสผ่านไม่ถูกต้อง/.test(

          String(error.message)

        );

    }

    // --------------------------------------------------------
    // 11. VERIFY FAILED LOGIN CREATES NO SESSION
    // --------------------------------------------------------

    const sessionsAfter =

      props.getProperty(
        "ACTIVE_ADMIN_SESSIONS"
      ) || "{}";

    results.FailedLoginCreatesNoSession =

      results.OldPasswordRejected

      &&

      !unexpectedToken

      &&

      sessionsBefore === sessionsAfter;

    // --------------------------------------------------------
    // 12. VERIFY TEMPORARY PASSWORD REMOVAL
    // --------------------------------------------------------

    results.TemporaryPasscodeRemoved =

      props.getProperty(
        "ADMIN_NEW_PASSCODE"
      ) === null;

  } catch (error) {

    testError = true;

    // Do not print passwords, hashes or tokens.

    console.error(
      "TEST ERROR: Test execution interrupted"
    );

  } finally {

    // --------------------------------------------------------
    // 13. RESTORE ORIGINAL PASSWORD CONFIGURATION
    // --------------------------------------------------------

    if (configurationModified) {

      const restoreLock =
        LockService.getScriptLock();

      restoreLock.waitLock(30000);

      let remainingTokens = [];

      try {

        const registry = JSON.parse(

          props.getProperty(
            "ACTIVE_ADMIN_SESSIONS"
          ) || "{}"

        );

        remainingTokens =
          Object.keys(registry);

        props.setProperties({

          ADMIN_SALT:
            original.salt,

          ADMIN_PASSCODE_HASH:
            original.hash,

          ACTIVE_ADMIN_SESSIONS:
            JSON.stringify({})

        });

        if (original.updatedAt === null) {

          props.deleteProperty(
            "ADMIN_PASSWORD_UPDATED_AT"
          );

        } else {

          props.setProperty(

            "ADMIN_PASSWORD_UPDATED_AT",

            original.updatedAt

          );

        }

        props.deleteProperty(
          "ADMIN_NEW_PASSCODE"
        );

      } finally {

        restoreLock.releaseLock();

      }

      // ------------------------------------------------------
      // 14. INVALIDATE TEST SESSION CACHE
      // ------------------------------------------------------

      const cleanupTokens = [

        ...originalSessionTokens,

        ...remainingTokens,

        oldToken,

        unexpectedToken

      ].filter(Boolean);

      [...new Set(cleanupTokens)].forEach(token => {

        invalidateCache(
          "ADMIN_SESSION_" + token
        );

      });

    }

  }

  // ----------------------------------------------------------
  // 15. VERIFY ORIGINAL CONFIGURATION RESTORED
  // ----------------------------------------------------------

  results.OriginalConfigurationRestored =

    configurationModified

    &&

    props.getProperty("ADMIN_SALT")
      === original.salt

    &&

    props.getProperty("ADMIN_PASSCODE_HASH")
      === original.hash

    &&

    props.getProperty("ADMIN_PASSWORD_UPDATED_AT")
      === original.updatedAt

    &&

    props.getProperty("ADMIN_NEW_PASSCODE")
      === null;

  // ----------------------------------------------------------
  // 16. VERIFY SESSION CLEANUP
  // ----------------------------------------------------------

  const finalRegistry = JSON.parse(

    props.getProperty(
      "ACTIVE_ADMIN_SESSIONS"
    ) || "{}"

  );

  results.TestSessionCleanup =

    configurationModified

    &&

    Object.keys(finalRegistry).length === 0

    &&

    !!oldToken

    &&

    getPersistentSession(oldToken) === null

    &&

    getCachedData(
      "ADMIN_SESSION_" + oldToken
    ) == null

    &&

    (

      !unexpectedToken

      ||

      (

        getPersistentSession(unexpectedToken)
          === null

        &&

        getCachedData(
          "ADMIN_SESSION_" + unexpectedToken
        ) == null

      )

    );

  // ----------------------------------------------------------
  // 17. PRINT TEST RESULTS
  // ----------------------------------------------------------

  let passed = 0;

  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "OLD PASSWORD REJECTION SECURITY TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name]) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });

  console.log(
    "========================================"
  );

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log(
    "TOTAL: " + Object.keys(results).length
  );

  console.log(
    "========================================"
  );

  const success =
    failed === 0 && !testError;

  if (success) {

    console.log(
      "SUCCESS: All checks passed."
    );

  } else {

    console.error(
      "FAILED: Some checks did not pass."
    );

  }

  return {

    success: success,

    passed: passed,

    failed: failed,

    results: results

  };

}

// ============================================================
// END OF SECTION 20
// ============================================================


// ============================================================
// 21. NEW PASSWORD AUTHENTICATION SECURITY TEST
// ============================================================
//
// Test 2.4.6
// TESTING ENVIRONMENT ONLY
//
// Verify:
// - New password authentication
// - Session creation
// - Session cache
// - Session TTL
// - RBAC permissions
// - Logout and token revocation
// - Original configuration restoration
//
// WARNING:
// Existing admin sessions will be revoked.
// NEVER RUN IN PRODUCTION.
//
// ============================================================

function testNewPasswordAuthentication() {

  const props =
    PropertiesService.getScriptProperties();

  // ----------------------------------------------------------
  // 1. TEST ENVIRONMENT SAFETY GUARD
  // ----------------------------------------------------------

  if (
    props.getProperty("AUTH_TEST_ENVIRONMENT")
      !== "TESTING"
  ) {

    throw new Error(
      "SECURITY BLOCK: Testing Environment required"
    );

  }

  if (
    props.getProperty("ADMIN_NEW_PASSCODE")
      !== null
  ) {

    throw new Error(
      "SECURITY BLOCK: ADMIN_NEW_PASSCODE already exists"
    );

  }

  const results = {

    OriginalConfigurationValid: false,

    ActiveSuperAdminFound: false,

    PasswordResetSuccessful: false,

    NewPasswordHashValid: false,

    NewPasswordLoginSuccessful: false,

    NewSessionTokenValid: false,

    AdminIdentityCorrect: false,

    PersistentSessionCreated: false,

    SessionCacheCreated: false,

    SessionTTLValid: false,

    NewSessionAccepted: false,

    SuperAdminPermissionGranted: false,

    LogoutSuccessful: false,

    LoggedOutSessionRejected: false,

    SessionCacheRemoved: false,

    OriginalConfigurationRestored: false,

    TestSessionCleanup: false

  };

  const original = {

    salt:
      props.getProperty("ADMIN_SALT"),

    hash:
      props.getProperty("ADMIN_PASSCODE_HASH"),

    updatedAt:
      props.getProperty(
        "ADMIN_PASSWORD_UPDATED_AT"
      )

  };

  const newPassword =
    "Test-New-Auth-" + Utilities.getUuid();

  let newToken = null;

  let configurationModified = false;

  let testError = false;

  let originalSessionTokens = [];

  try {

    // --------------------------------------------------------
    // 2. VALIDATE ORIGINAL CONFIGURATION
    // --------------------------------------------------------

    results.OriginalConfigurationValid =

      !!original.salt &&

      /^[a-f0-9]{64}$/.test(
        original.hash || ""
      );

    if (!results.OriginalConfigurationValid) {

      throw new Error(
        "Invalid original password configuration"
      );

    }

    // --------------------------------------------------------
    // 3. FIND ACTIVE SUPER ADMIN
    // --------------------------------------------------------

    const admins =
      getSheetDataAsObjects("Admins", true);

    const admin = admins.find(a =>

      String(a.status || "")
        .trim()
        .toUpperCase() === "ACTIVE"

      &&

      String(a.role || "")
        .trim()
        .toUpperCase() === "SUPER_ADMIN"

    );

    results.ActiveSuperAdminFound =
      !!admin;

    if (!admin) {

      throw new Error(
        "ไม่พบ ACTIVE SUPER_ADMIN สำหรับทดสอบ"
      );

    }

    // --------------------------------------------------------
    // 4. CAPTURE EXISTING SESSION TOKENS
    // --------------------------------------------------------

    const originalRegistry = JSON.parse(

      props.getProperty(
        "ACTIVE_ADMIN_SESSIONS"
      ) || "{}"

    );

    originalSessionTokens =
      Object.keys(originalRegistry);

    // --------------------------------------------------------
    // 5. PERFORM REAL PASSWORD RESET
    // --------------------------------------------------------

    configurationModified = true;

    props.setProperty(

      "ADMIN_NEW_PASSCODE",

      newPassword

    );

    const resetResult =
      resetAdminPasscodeManually_();

    results.PasswordResetSuccessful =

      !!resetResult

      &&

      resetResult.success === true

      &&

      resetResult.password_reset === true

      &&

      resetResult.hash_verified === true

      &&

      props.getProperty(
        "ADMIN_NEW_PASSCODE"
      ) === null;

    if (!results.PasswordResetSuccessful) {

      throw new Error(
        "Password reset was not successful"
      );

    }

    // --------------------------------------------------------
    // 6. VERIFY NEW PASSWORD HASH
    // --------------------------------------------------------

    const newSalt =
      props.getProperty("ADMIN_SALT");

    const newHash =
      props.getProperty(
        "ADMIN_PASSCODE_HASH"
      );

    results.NewPasswordHashValid =

      !!newSalt

      &&

      newSalt !== original.salt

      &&

      /^[a-f0-9]{64}$/.test(newHash || "")

      &&

      newHash !== original.hash

      &&

      secureCompare(

        hashPasscode(newPassword, newSalt),

        newHash

      );

    // --------------------------------------------------------
    // 7. LOGIN WITH NEW PASSWORD
    // --------------------------------------------------------

    const loginStartedAt =
      Date.now();

    const loginResult = adminLogin({

      email: admin.email,

      passcode: newPassword

    });

    const loginCompletedAt =
      Date.now();

    newToken =
      loginResult && loginResult.token;

    results.NewPasswordLoginSuccessful =

      !!loginResult

      &&

      !!newToken

      &&

      !!loginResult.admin;

    results.NewSessionTokenValid =

      typeof newToken === "string"

      &&

      newToken.length > 0

      &&

      newToken.length <= 200

      &&

      !originalSessionTokens.includes(newToken);

    if (!results.NewSessionTokenValid) {

      throw new Error(
        "Invalid new session token"
      );

    }

    // --------------------------------------------------------
    // 8. VERIFY ADMIN IDENTITY
    // --------------------------------------------------------

    results.AdminIdentityCorrect =

      !!loginResult.admin

      &&

      String(loginResult.admin.admin_id) ===
        String(admin.admin_id)

      &&

      String(loginResult.admin.email)
        .trim()
        .toLowerCase() ===

      String(admin.email)
        .trim()
        .toLowerCase()

      &&

      String(loginResult.admin.role)
        .toUpperCase() === "SUPER_ADMIN";

    // --------------------------------------------------------
    // 9. VERIFY PERSISTENT SESSION
    // --------------------------------------------------------

    const storedSession =
      getPersistentSession(newToken);

    results.PersistentSessionCreated =

      !!storedSession

      &&

      storedSession.token === newToken

      &&

      String(storedSession.admin_id) ===
        String(admin.admin_id);

    // --------------------------------------------------------
    // 10. VERIFY SESSION CACHE
    // --------------------------------------------------------

    const cacheKey =
      "ADMIN_SESSION_" + newToken;

    const cachedSession =
      getCachedData(cacheKey);

    results.SessionCacheCreated =

      !!cachedSession

      &&

      cachedSession.token === newToken

      &&

      String(cachedSession.admin_id) ===
        String(admin.admin_id);

    // --------------------------------------------------------
    // 11. VERIFY SESSION TTL
    // --------------------------------------------------------

    if (storedSession) {

      const createdAt =
        Number(storedSession.created_at);

      const expiresAt =
        Number(storedSession.expires_at);

      results.SessionTTLValid =

        SESSION_TTL_MS ===
          8 * 60 * 60 * 1000

        &&

        Number.isFinite(createdAt)

        &&

        Number.isFinite(expiresAt)

        &&

        createdAt >= loginStartedAt

        &&

        createdAt <= loginCompletedAt

        &&

        expiresAt > Date.now()

        &&

        expiresAt - createdAt ===
          SESSION_TTL_MS

        &&

        Date.parse(loginResult.expires_at) ===
          expiresAt;

    }

    // --------------------------------------------------------
    // 12. VALIDATE NEW SESSION
    // --------------------------------------------------------

    const validatedSession =
      validateAdminSession(newToken, true);

    results.NewSessionAccepted =

      !!validatedSession

      &&

      validatedSession.token === newToken

      &&

      String(validatedSession.admin_id) ===
        String(admin.admin_id);

    // --------------------------------------------------------
    // 13. VERIFY SUPER ADMIN PERMISSION
    // --------------------------------------------------------

    const permission =
      checkAdminPermission(

        newToken,

        "SUPER_ADMIN"

      );

    results.SuperAdminPermissionGranted =

      !!permission

      &&

      permission.token === newToken

      &&

      String(permission.role)
        .toUpperCase() === "SUPER_ADMIN";

    // --------------------------------------------------------
    // 14. LOGOUT
    // --------------------------------------------------------

    const logoutResult =
      adminLogout(newToken);

    results.LogoutSuccessful =

      !!logoutResult

      &&

      logoutResult.logged_out === true

      &&

      getPersistentSession(newToken) === null;

    // --------------------------------------------------------
    // 15. VERIFY CACHE REMOVAL
    // --------------------------------------------------------

    results.SessionCacheRemoved =

      getCachedData(cacheKey) == null;

    // --------------------------------------------------------
    // 16. VERIFY LOGGED OUT TOKEN REJECTION
    // --------------------------------------------------------

    const rejectedSession =
      validateAdminSession(newToken, false);

    let strictRejected = false;

    try {

      checkAdminPermission(

        newToken,

        "SUPER_ADMIN"

      );

    } catch (error) {

      strictRejected =

        /Session หมดอายุ/.test(

          String(error.message)

        );

    }

    results.LoggedOutSessionRejected =

      rejectedSession === null

      &&

      strictRejected;

  } catch (error) {

    testError = true;

    // Do not print credentials or session tokens.

    console.error(
      "TEST ERROR: Test execution interrupted"
    );

  } finally {

    // --------------------------------------------------------
    // 17. RESTORE ORIGINAL PASSWORD CONFIGURATION
    // --------------------------------------------------------

    if (configurationModified) {

      const restoreLock =
        LockService.getScriptLock();

      restoreLock.waitLock(30000);

      let remainingTokens = [];

      try {

        const registry = JSON.parse(

          props.getProperty(
            "ACTIVE_ADMIN_SESSIONS"
          ) || "{}"

        );

        remainingTokens =
          Object.keys(registry);

        props.setProperties({

          ADMIN_SALT:
            original.salt,

          ADMIN_PASSCODE_HASH:
            original.hash,

          ACTIVE_ADMIN_SESSIONS:
            JSON.stringify({})

        });

        if (original.updatedAt === null) {

          props.deleteProperty(
            "ADMIN_PASSWORD_UPDATED_AT"
          );

        } else {

          props.setProperty(

            "ADMIN_PASSWORD_UPDATED_AT",

            original.updatedAt

          );

        }

        props.deleteProperty(
          "ADMIN_NEW_PASSCODE"
        );

      } finally {

        restoreLock.releaseLock();

      }

      // ------------------------------------------------------
      // 18. CLEANUP SESSION CACHE
      // ------------------------------------------------------

      const cleanupTokens = [

        ...originalSessionTokens,

        ...remainingTokens,

        newToken

      ].filter(Boolean);

      [...new Set(cleanupTokens)].forEach(token => {

        invalidateCache(
          "ADMIN_SESSION_" + token
        );

      });

    }

  }

  // ----------------------------------------------------------
  // 19. VERIFY ORIGINAL CONFIGURATION RESTORED
  // ----------------------------------------------------------

  results.OriginalConfigurationRestored =

    configurationModified

    &&

    props.getProperty("ADMIN_SALT")
      === original.salt

    &&

    props.getProperty("ADMIN_PASSCODE_HASH")
      === original.hash

    &&

    props.getProperty("ADMIN_PASSWORD_UPDATED_AT")
      === original.updatedAt

    &&

    props.getProperty("ADMIN_NEW_PASSCODE")
      === null;

  // ----------------------------------------------------------
  // 20. VERIFY TEST SESSION CLEANUP
  // ----------------------------------------------------------

  const finalRegistry = JSON.parse(

    props.getProperty(
      "ACTIVE_ADMIN_SESSIONS"
    ) || "{}"

  );

  results.TestSessionCleanup =

    configurationModified

    &&

    Object.keys(finalRegistry).length === 0

    &&

    !!newToken

    &&

    getPersistentSession(newToken) === null

    &&

    getCachedData(
      "ADMIN_SESSION_" + newToken
    ) == null;

  // ----------------------------------------------------------
  // 21. PRINT TEST RESULTS
  // ----------------------------------------------------------

  let passed = 0;

  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "NEW PASSWORD AUTHENTICATION SECURITY TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name]) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });

  console.log(
    "========================================"
  );

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log(
    "TOTAL: " + Object.keys(results).length
  );

  console.log(
    "========================================"
  );

  const success =
    failed === 0 && !testError;

  if (success) {

    console.log(
      "SUCCESS: All checks passed."
    );

  } else {

    console.error(
      "FAILED: Some checks did not pass."
    );

  }

  return {

    success: success,

    passed: passed,

    failed: failed,

    results: results

  };

}

// ============================================================
// END OF SECTION 21
// ============================================================

// ============================================================
// 22. PASSWORD RESET REGRESSION TEST
// BUU LIBRARY QUEST
// ============================================================
//
// Group A: Configuration & API Security   78 checks
// Group B: Session Security               36 checks
// Group C: Password Reset Integration     30 checks
//
// TOTAL: 144 checks
//
// Run each group separately.
// Group C requires an isolated Testing Environment.
//
// ============================================================


// ============================================================
// 22.1 REGRESSION ENVIRONMENT SAFETY CHECK
// ============================================================

function assertPasswordRegressionEnvironment_(
  requireEmptySessions
) {

  const props =
    PropertiesService.getScriptProperties();

  if (
    props.getProperty("AUTH_TEST_ENVIRONMENT")
      !== "TESTING"
  ) {

    throw new Error(
      "SECURITY BLOCK: Testing Environment required"
    );

  }

  if (
    props.getProperty("ADMIN_NEW_PASSCODE")
      !== null
  ) {

    throw new Error(
      "SECURITY BLOCK: ADMIN_NEW_PASSCODE already exists"
    );

  }

  const salt =
    props.getProperty("ADMIN_SALT");

  const hash =
    props.getProperty("ADMIN_PASSCODE_HASH");

  if (
    !salt ||
    !/^[a-f0-9]{64}$/.test(hash || "")
  ) {

    throw new Error(
      "SECURITY BLOCK: Invalid password configuration"
    );

  }

  const registry = JSON.parse(

    props.getProperty(
      "ACTIVE_ADMIN_SESSIONS"
    ) || "{}"

  );

  if (
    !registry ||
    typeof registry !== "object" ||
    Array.isArray(registry)
  ) {

    throw new Error(
      "SECURITY BLOCK: Invalid session registry"
    );

  }

  if (
    requireEmptySessions &&
    Object.keys(registry).length > 0
  ) {

    throw new Error(
      "SECURITY BLOCK: Existing sessions detected. " +
      "Logout before running password reset tests."
    );

  }

  return true;

}


// ============================================================
// 22.2 EXECUTE AND VALIDATE TEST SUITE
// ============================================================

function executePasswordRegressionSuite_(suite) {

  const startedAt = Date.now();

  const report = {

    name: suite.name,

    expected: suite.expected,

    passed: 0,

    failed: 0,

    unverified: suite.expected,

    success: false,

    duration_ms: 0,

    error: null

  };

  console.log(
    "----------------------------------------"
  );

  console.log(
    "RUNNING: " + suite.name
  );

  try {

    if (typeof suite.run !== "function") {

      throw new Error(
        "Test function is missing"
      );

    }

    const result = suite.run();

    if (
      !result ||
      typeof result !== "object"
    ) {

      throw new Error(
        "Invalid test result"
      );

    }

    // Auth.gs uses results.
    // API.gs and code.gs use checks.

    const checks =
      result.checks || result.results;

    if (
      !checks ||
      typeof checks !== "object" ||
      Array.isArray(checks)
    ) {

      throw new Error(
        "Missing test check details"
      );

    }

    const names = Object.keys(checks);

    if (names.length !== suite.expected) {

      throw new Error(

        "Unexpected test count. Expected " +

        suite.expected +

        ", received " +

        names.length

      );

    }

    const validChecks = names.every(

      name =>
        typeof checks[name] === "boolean"

    );

    if (!validChecks) {

      throw new Error(
        "Invalid check result type"
      );

    }

    const actualPassed = names.filter(

      name => checks[name] === true

    ).length;

    const actualFailed =
      names.length - actualPassed;

    const reportedFailed =

      result.failed !== undefined

        ? result.failed

        : result.missing;

    if (
      result.passed !== actualPassed ||
      reportedFailed !== actualFailed
    ) {

      throw new Error(
        "Reported test totals do not match actual checks"
      );

    }

    if (
      result.total !== undefined &&
      result.total !== names.length
    ) {

      throw new Error(
        "Reported total does not match actual checks"
      );

    }

    if (
      result.success !== (actualFailed === 0)
    ) {

      throw new Error(
        "Inconsistent test success status"
      );

    }

    report.passed = actualPassed;

    report.failed = actualFailed;

    report.unverified = 0;

    report.success =
      actualFailed === 0;

    if (!report.success) {

      report.error =
        "One or more test checks failed";

    }

  } catch (error) {

    report.success = false;

    report.error =
      String(error.message || error);

  } finally {

    report.duration_ms =
      Date.now() - startedAt;

  }

  console.log(

    "RESULT: " +

    report.name +

    " | " +

    report.passed +

    "/" +

    report.expected +

    " PASS"

  );

  console.log(

    "DURATION: " +

    report.duration_ms +

    " ms"

  );

  if (report.error) {

    console.error(
      "SUITE ERROR: " + report.error
    );

  }

  return report;

}


// ============================================================
// 22.3 RUN REGRESSION GROUP
// ============================================================

function runPasswordRegressionGroup_(
  groupName,
  suites,
  requireEmptySessions
) {

  assertPasswordRegressionEnvironment_(
    requireEmptySessions
  );

  const startedAt = Date.now();

  const props =
    PropertiesService.getScriptProperties();

  const original = {

    salt:
      props.getProperty("ADMIN_SALT"),

    hash:
      props.getProperty("ADMIN_PASSCODE_HASH"),

    updatedAt:
      props.getProperty(
        "ADMIN_PASSWORD_UPDATED_AT"
      )

  };

  const reports = [];

  let aborted = false;

  let safetyError = null;

  console.log(
    "========================================"
  );

  console.log(
    "PASSWORD RESET REGRESSION TEST"
  );

  console.log(
    "GROUP: " + groupName
  );

  console.log(
    "========================================"
  );

  for (const suite of suites) {

    if (aborted) {

      reports.push({

        name: suite.name,

        expected: suite.expected,

        passed: 0,

        failed: 0,

        unverified: suite.expected,

        success: false,

        duration_ms: 0,

        error: "SKIPPED: Previous suite failed"

      });

      continue;

    }

    // Stop starting additional suites
    // when approaching the execution limit.

    if (Date.now() - startedAt > 240000) {

      aborted = true;

      safetyError =
        "Execution time safety threshold reached";

      reports.push({

        name: suite.name,

        expected: suite.expected,

        passed: 0,

        failed: 0,

        unverified: suite.expected,

        success: false,

        duration_ms: 0,

        error: "SKIPPED: Execution time threshold"

      });

      continue;

    }

    const report =
      executePasswordRegressionSuite_(suite);

    reports.push(report);

    // --------------------------------------------------------
    // Verify password configuration after every suite.
    // --------------------------------------------------------

    const configurationUnchanged =

      props.getProperty("ADMIN_SALT")
        === original.salt

      &&

      props.getProperty("ADMIN_PASSCODE_HASH")
        === original.hash

      &&

      props.getProperty(
        "ADMIN_PASSWORD_UPDATED_AT"
      ) === original.updatedAt

      &&

      props.getProperty("ADMIN_NEW_PASSCODE")
        === null;

    if (!configurationUnchanged) {

      aborted = true;

      safetyError =
        "Password configuration was not restored";

      console.error(
        "SECURITY BLOCK: " + safetyError
      );

    }

    // --------------------------------------------------------
    // Verify environment before continuing.
    // --------------------------------------------------------

    if (!aborted) {

      try {

        assertPasswordRegressionEnvironment_(
          requireEmptySessions
        );

      } catch (error) {

        aborted = true;

        safetyError =
          String(error.message || error);

      }

    }

    // Fail fast: do not continue after a failed suite.

    if (!report.success) {

      aborted = true;

    }

  }

  // ----------------------------------------------------------
  // Calculate totals from actual suite reports.
  // ----------------------------------------------------------

  const expected = suites.reduce(

    (sum, suite) => sum + suite.expected,

    0

  );

  const passed = reports.reduce(

    (sum, report) => sum + report.passed,

    0

  );

  const failed = reports.reduce(

    (sum, report) => sum + report.failed,

    0

  );

  const unverified = reports.reduce(

    (sum, report) => sum + report.unverified,

    0

  );

  const success =

    !aborted &&

    !safetyError &&

    passed === expected &&

    failed === 0 &&

    unverified === 0 &&

    reports.length === suites.length &&

    reports.every(
      report => report.success === true
    );

  const result = {

    group: groupName,

    success: success,

    passed: passed,

    failed: failed,

    unverified: unverified,

    total: expected,

    suites_passed: reports.filter(

      report => report.success === true

    ).length,

    suites_total: suites.length,

    aborted: aborted,

    safety_error: safetyError,

    duration_ms:
      Date.now() - startedAt,

    reports: reports

  };

  // ----------------------------------------------------------
  // Final regression report.
  // ----------------------------------------------------------

  console.log(
    "========================================"
  );

  console.log(
    "REGRESSION SUMMARY: " + groupName
  );

  console.log(
    "========================================"
  );

  reports.forEach(report => {

    console.log(

      (report.success ? "PASS: " : "FAILED: ") +

      report.name +

      " — " +

      report.passed +

      "/" +

      report.expected

    );

  });

  console.log(
    "----------------------------------------"
  );

  console.log(
    "PASSED: " + passed
  );

  console.log(
    "FAILED: " + failed
  );

  console.log(
    "UNVERIFIED: " + unverified
  );

  console.log(
    "TOTAL: " + expected
  );

  console.log(

    "SUITES PASSED: " +

    result.suites_passed +

    "/" +

    result.suites_total

  );

  console.log(

    "DURATION: " +

    result.duration_ms +

    " ms"

  );

  if (safetyError) {

    console.error(
      "SAFETY ERROR: " + safetyError
    );

  }

  if (success) {

    console.log(

      "SUCCESS: " +

      groupName +

      " — " +

      passed +

      "/" +

      expected +

      " PASS"

    );

  } else {

    console.error(
      "REGRESSION FAILED: " + groupName
    );

  }

  console.log(
    "========================================"
  );

  return result;

}


// ============================================================
// 22.4 GROUP A — CONFIGURATION & API SECURITY
// Expected: 78 checks
// ============================================================

function testPasswordResetRegressionA() {

  return runPasswordRegressionGroup_(

    "GROUP A - CONFIGURATION & API SECURITY",

    [

      {

        name: "Admin Password Configuration",

        expected: 8,

        run: () =>
          testAdminPasswordConfiguration()

      },

      {

        name: "Admin Router Coverage",

        expected: 46,

        run: () =>
          testAdminRouterCoverage()

      },

      {

        name: "Manual Reset API Access Rejection",

        expected: 12,

        run: () =>
          testManualPasswordResetAPISecurity()

      },

      {

        name: "Unauthorized Admin Access Rejection",

        expected: 12,

        run: () =>
          testUnauthorizedAdminAccessSecurity()

      }

    ],

    false

  );

}


// ============================================================
// 22.5 GROUP B — SESSION SECURITY
// Expected: 36 checks
// ============================================================

function testPasswordResetRegressionB() {

  return runPasswordRegressionGroup_(

    "GROUP B - SESSION SECURITY",

    [

      {

        name: "Session Expiration",

        expected: 7,

        run: () =>
          testAdminSessionExpiration()

      },

      {

        name: "Session Revocation",

        expected: 9,

        run: () =>
          testAdminSessionRevocation()

      },

      {

        name: "Revoked Session Cache Rejection",

        expected: 10,

        run: () =>
          testRevokedAdminSessionCache()

      },

      {

        name: "Password Reset Race Condition",

        expected: 10,

        run: () =>
          testPasswordResetRaceCondition()

      }

    ],

    false

  );

}


// ============================================================
// 22.6 GROUP C — PASSWORD RESET INTEGRATION
// Expected: 30 checks
//
// WARNING:
// Performs real password reset operations.
// Run only in an isolated Testing Environment.
// Existing sessions must be empty.
// ============================================================

function testPasswordResetRegressionC() {

  return runPasswordRegressionGroup_(

    "GROUP C - PASSWORD RESET INTEGRATION",

    [

      {

        name: "Old Password Rejection",

        expected: 13,

        run: () =>
          testOldPasswordRejection()

      },

      {

        name: "New Password Authentication",

        expected: 17,

        run: () =>
          testNewPasswordAuthentication()

      }

    ],

    true

  );

}


// ============================================================
// END OF SECTION 22
// PASSWORD RESET REGRESSION TEST
// BUU LIBRARY QUEST
// ============================================================

// ============================================================
// 23. ADMIN PASSWORD RECOVERY CONFIGURATION
// BUU LIBRARY QUEST
// ============================================================
//
// Recovery Type: Central Recovery Email
// Storage: Script Properties
//
// Security:
// - Disabled by default
// - Fixed authorized recovery recipient
// - Server-side configuration only
// - Never expose configuration through Public API
// - No OTP generation or email delivery in this section
//
// ============================================================


// ============================================================
// 23.1 RECOVERY SECURITY POLICY
// ============================================================

const ADMIN_RECOVERY_POLICY_ = Object.freeze({

  AUTHORIZED_EMAIL: "buulibq@gmail.com",

  OTP_LENGTH: 6,

  OTP_TTL_MS: 5 * 60 * 1000,

  MAX_VERIFY_ATTEMPTS: 5,

  RESEND_COOLDOWN_MS: 60 * 1000,

  MAX_REQUESTS_PER_HOUR: 5,

  REQUEST_WINDOW_MS: 60 * 60 * 1000,

  SINGLE_USE_OTP: true,

  INVALIDATE_PREVIOUS_OTP: true,

  REVOKE_ALL_SESSIONS: true

});


// ============================================================
// 23.2 PARSE RECOVERY CONFIGURATION
// ============================================================
//
// Pure configuration parser.
// Does not write Script Properties.
// Does not send email.
//
// ============================================================

function parseAdminRecoveryConfig_(raw) {

  raw = raw || {};

  const enabledValue =
    raw.ADMIN_RECOVERY_ENABLED;

  const emailValue =
    raw.ADMIN_RECOVERY_EMAIL;

  const flagValid =

    enabledValue === "true" ||

    enabledValue === "false";

  const email =

    typeof emailValue === "string"

      ? emailValue.trim().toLowerCase()

      : "";

  const emailValid =

    email.length > 0 &&

    email.length <= 254 &&

    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const recipientAuthorized =

    emailValid &&

    email ===
      ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL;

  const configurationValid =

    flagValid &&

    recipientAuthorized;

  return Object.freeze({

    enabled:

      configurationValid &&

      enabledValue === "true",

    configurationValid:
      configurationValid,

    flagValid:
      flagValid,

    emailValid:
      emailValid,

    recipientAuthorized:
      recipientAuthorized,

    email:

      configurationValid

        ? email

        : null,

    otpLength:
      ADMIN_RECOVERY_POLICY_.OTP_LENGTH,

    otpTtlMs:
      ADMIN_RECOVERY_POLICY_.OTP_TTL_MS,

    maxVerifyAttempts:
      ADMIN_RECOVERY_POLICY_.MAX_VERIFY_ATTEMPTS,

    resendCooldownMs:
      ADMIN_RECOVERY_POLICY_.RESEND_COOLDOWN_MS,

    maxRequestsPerHour:
      ADMIN_RECOVERY_POLICY_.MAX_REQUESTS_PER_HOUR,

    requestWindowMs:
      ADMIN_RECOVERY_POLICY_.REQUEST_WINDOW_MS,

    singleUseOtp:
      ADMIN_RECOVERY_POLICY_.SINGLE_USE_OTP,

    invalidatePreviousOtp:
      ADMIN_RECOVERY_POLICY_.INVALIDATE_PREVIOUS_OTP,

    revokeAllSessions:
      ADMIN_RECOVERY_POLICY_.REVOKE_ALL_SESSIONS

  });

}


// ============================================================
// 23.3 GET RECOVERY CONFIGURATION
// ============================================================
//
// Internal function only.
// Never return this object through Public API.
//
// ============================================================

function getAdminRecoveryConfig_() {

  const props =
    PropertiesService.getScriptProperties();

  const values = props.getProperties();

  return parseAdminRecoveryConfig_({

    ADMIN_RECOVERY_ENABLED:
      values.ADMIN_RECOVERY_ENABLED,

    ADMIN_RECOVERY_EMAIL:
      values.ADMIN_RECOVERY_EMAIL

  });

}


// ============================================================
// 23.4 ASSERT RECOVERY ENABLED
// ============================================================
//
// Fail closed if configuration is invalid or disabled.
//
// ============================================================

function assertAdminRecoveryEnabled_() {

  const config =
    getAdminRecoveryConfig_();

  if (

    !config.configurationValid ||

    !config.enabled ||

    !config.recipientAuthorized

  ) {

    throw new Error(
      "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน"
    );

  }

  return config;

}


// ============================================================
// 23.5 RECOVERY CONFIGURATION TEST
// ============================================================
//
// Read-only test.
// No password changes.
// No session changes.
// No email delivery.
// No temporary Script Properties.
//
// ============================================================

function testAdminRecoveryConfiguration() {

  const props =
    PropertiesService.getScriptProperties();

  if (

    props.getProperty("AUTH_TEST_ENVIRONMENT")

      !== "TESTING"

  ) {

    throw new Error(
      "SECURITY BLOCK: Testing Environment required"
    );

  }

  const config =
    getAdminRecoveryConfig_();

  const authorizedEmail =
    ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL;

  const enabledConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "true",

      ADMIN_RECOVERY_EMAIL: authorizedEmail

    });

  const missingFlagConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_EMAIL: authorizedEmail

    });

  const invalidFlagConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "yes",

      ADMIN_RECOVERY_EMAIL: authorizedEmail

    });

  const missingEmailConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "true"

    });

  const invalidEmailConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "true",

      ADMIN_RECOVERY_EMAIL: "invalid-email"

    });

  const unauthorizedEmailConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "true",

      ADMIN_RECOVERY_EMAIL: "other@example.com"

    });

  const multipleEmailConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "true",

      ADMIN_RECOVERY_EMAIL:
        authorizedEmail + ",other@example.com"

    });

  const injectedEmailConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "true",

      ADMIN_RECOVERY_EMAIL:

        authorizedEmail +

        "\r\nBcc: other@example.com"

    });

  const normalizedEmailConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "true",

      ADMIN_RECOVERY_EMAIL:

        "  " +

        authorizedEmail.toUpperCase() +

        "  "

    });

  let disabledRecoveryRejected = false;

  try {

    assertAdminRecoveryEnabled_();

  } catch (error) {

    disabledRecoveryRejected =

      String(error.message) ===

      "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน";

  }

  const results = {

    RecoveryEnabledPropertyExists:

      props.getProperty(
        "ADMIN_RECOVERY_ENABLED"
      ) !== null,

    RecoveryEmailPropertyExists:

      props.getProperty(
        "ADMIN_RECOVERY_EMAIL"
      ) !== null,

    RecoveryFlagValid:

      config.flagValid === true,

    RecoveryEmailValid:

      config.emailValid === true,

    RecoveryRecipientAuthorized:

      config.recipientAuthorized === true &&

      config.email === "buulibq@gmail.com",

    RecoveryConfigurationValid:

      config.configurationValid === true,

    RecoveryDisabledByDefault:

      props.getProperty(
        "ADMIN_RECOVERY_ENABLED"
      ) === "false" &&

      config.enabled === false,

    DisabledRecoveryRejected:

      disabledRecoveryRejected === true,

    EnabledConfigurationAccepted:

      enabledConfig.configurationValid === true &&

      enabledConfig.enabled === true,

    MissingFlagRejected:

      missingFlagConfig.enabled === false &&

      missingFlagConfig.configurationValid === false,

    InvalidFlagRejected:

      invalidFlagConfig.enabled === false &&

      invalidFlagConfig.configurationValid === false,

    MissingEmailRejected:

      missingEmailConfig.enabled === false &&

      missingEmailConfig.email === null,

    InvalidEmailRejected:

      invalidEmailConfig.enabled === false &&

      invalidEmailConfig.email === null,

    UnauthorizedRecipientRejected:

      unauthorizedEmailConfig.enabled === false &&

      unauthorizedEmailConfig.recipientAuthorized
        === false &&

      unauthorizedEmailConfig.email === null,

    MultipleRecipientsRejected:

      multipleEmailConfig.enabled === false &&

      multipleEmailConfig.email === null,

    EmailHeaderInjectionRejected:

      injectedEmailConfig.enabled === false &&

      injectedEmailConfig.email === null,

    EmailNormalizationValid:

      normalizedEmailConfig.enabled === true &&

      normalizedEmailConfig.email === authorizedEmail,

    OTPLengthValid:

      config.otpLength === 6,

    OTPExpirationValid:

      config.otpTtlMs === 300000,

    VerificationAttemptLimitValid:

      config.maxVerifyAttempts === 5,

    ResendCooldownValid:

      config.resendCooldownMs === 60000,

    HourlyRequestLimitValid:

      config.maxRequestsPerHour === 5 &&

      config.requestWindowMs === 3600000,

    SingleUseOTPPolicyEnabled:

      config.singleUseOtp === true,

    PreviousOTPInvalidationEnabled:

      config.invalidatePreviousOtp === true,

    SessionRevocationPolicyEnabled:

      config.revokeAllSessions === true,

    RecoveryPolicyImmutable:

      Object.isFrozen(ADMIN_RECOVERY_POLICY_) &&

      Object.isFrozen(config)

  };

  let passed = 0;

  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "ADMIN RECOVERY CONFIGURATION TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name] === true) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });

  const total =
    Object.keys(results).length;

  const success =
    failed === 0;

  console.log(
    "========================================"
  );

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log("TOTAL: " + total);

  console.log(
    "========================================"
  );

  if (success) {

    console.log(
      "SUCCESS: All checks passed."
    );

  } else {

    console.error(
      "FAILED: Some checks did not pass."
    );

  }

  return {

    success: success,

    passed: passed,

    failed: failed,

    total: total,

    results: results

  };

}


// ============================================================
// END OF SECTION 23
// ADMIN PASSWORD RECOVERY CONFIGURATION
// BUU LIBRARY QUEST
// ============================================================

// ============================================================
// 24. ADMIN PASSWORD RECOVERY VALIDATION
// BUU LIBRARY QUEST
// ============================================================
//
// Central Recovery Email
// Authorized ACTIVE SUPER_ADMIN
// Fail-closed validation
//
// No password reset
// No OTP generation
// No email delivery
// No public API exposure
//
// ============================================================


// ============================================================
// 24.1 VALIDATE RECOVERY ADMIN ID
// ============================================================

function isValidRecoveryAdminId_(adminId) {

  return (

    typeof adminId === "string" &&

    adminId.length > 0 &&

    adminId.length <= 128 &&

    adminId === adminId.trim() &&

    !/[\s\x00-\x1F\x7F]/.test(adminId)

  );

}


// ============================================================
// 24.2 VALIDATE AUTHORIZED RECOVERY ADMIN
// ============================================================
//
// Pure validation function.
// Does not modify database records.
//
// ============================================================

function validateRecoveryAdminRecord_(
  adminId,
  admins
) {

  if (!isValidRecoveryAdminId_(adminId)) {

    return null;

  }

  if (!Array.isArray(admins)) {

    return null;

  }

  const matches = admins.filter(admin =>

    admin &&

    String(admin.admin_id || "") === adminId

  );

  // Reject missing or duplicate Admin IDs.

  if (matches.length !== 1) {

    return null;

  }

  const admin = matches[0];

  const role = String(admin.role || "")
    .trim()
    .toUpperCase();

  const status = String(admin.status || "")
    .trim()
    .toUpperCase();

  if (

    role !== "SUPER_ADMIN" ||

    status !== "ACTIVE"

  ) {

    return null;

  }

  return Object.freeze({

    adminId: adminId,

    role: role,

    status: status

  });

}


// ============================================================
// 24.3 RESOLVE RECOVERY AUTHORIZATION
// ============================================================
//
// Internal function only.
// Never return this object through Public API.
//
// ============================================================

function resolveAdminRecoveryAuthorization_(
  config,
  adminId,
  admins
) {

  if (

    !config ||

    config.configurationValid !== true ||

    config.enabled !== true ||

    config.recipientAuthorized !== true ||

    config.email !==
      ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL

  ) {

    return null;

  }

  const admin =
    validateRecoveryAdminRecord_(
      adminId,
      admins
    );

  if (!admin) {

    return null;

  }

  return Object.freeze({

    authorized: true,

    adminId: admin.adminId,

    recipient: config.email

  });

}


// ============================================================
// 24.4 GET AUTHORIZED RECOVERY ADMIN
// ============================================================
//
// Always read current Admin records.
// Do not trust client-provided email or role.
//
// ============================================================

function getAuthorizedRecoveryAdmin_() {

  const props =
    PropertiesService.getScriptProperties();

  const adminId =
    props.getProperty(
      "ADMIN_RECOVERY_ADMIN_ID"
    );

  if (!isValidRecoveryAdminId_(adminId)) {

    return null;

  }

  const admins =
    getSheetDataAsObjects("Admins", true);

  return validateRecoveryAdminRecord_(

    adminId,

    admins

  );

}


// ============================================================
// 24.5 ASSERT RECOVERY AUTHORIZATION
// ============================================================
//
// Configuration and account eligibility only.
// This is NOT proof of requester identity.
//
// OTP verification is required before password reset.
//
// ============================================================

function assertAdminRecoveryAuthorized_() {

  const props =
    PropertiesService.getScriptProperties();

  const values = props.getProperties();

  const config =
    parseAdminRecoveryConfig_(values);

  const adminId =
    values.ADMIN_RECOVERY_ADMIN_ID;

  if (

    config.enabled !== true ||

    !isValidRecoveryAdminId_(adminId)

  ) {

    throw new Error(
      "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน"
    );

  }

  const admins =
    getSheetDataAsObjects("Admins", true);

  const authorization =
    resolveAdminRecoveryAuthorization_(

      config,

      adminId,

      admins

    );

  if (!authorization) {

    throw new Error(
      "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน"
    );

  }

  return authorization;

}


// ============================================================
// 24.6 RECOVERY EMAIL VALIDATION TEST
// ============================================================
//
// Read-only testing.
// Uses synthetic Admin records for negative tests.
// Does not modify actual Admin accounts.
//
// ============================================================

function testAdminRecoveryValidation() {

  const props =
    PropertiesService.getScriptProperties();

  if (

    props.getProperty("AUTH_TEST_ENVIRONMENT")

      !== "TESTING"

  ) {

    throw new Error(
      "SECURITY BLOCK: Testing Environment required"
    );

  }

  const config =
    getAdminRecoveryConfig_();

  const configuredAdminId =
    props.getProperty(
      "ADMIN_RECOVERY_ADMIN_ID"
    );

  const actualAdmin =
    getAuthorizedRecoveryAdmin_();

  const authorizedEmail =
    ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL;

  const enabledConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "true",

      ADMIN_RECOVERY_EMAIL: authorizedEmail

    });

  const disabledConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "false",

      ADMIN_RECOVERY_EMAIL: authorizedEmail

    });

  const unauthorizedConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "true",

      ADMIN_RECOVERY_EMAIL: "other@example.com"

    });

  // ----------------------------------------------------------
  // SYNTHETIC ADMIN RECORDS
  // ----------------------------------------------------------

  const testId = "TEST_RECOVERY_ADMIN";

  const activeSuperAdmin = {

    admin_id: testId,

    email: "test@example.com",

    role: "SUPER_ADMIN",

    status: "ACTIVE"

  };

  const activeAdmin = {

    admin_id: testId,

    role: "ADMIN",

    status: "ACTIVE"

  };

  const activeStaff = {

    admin_id: testId,

    role: "STAFF",

    status: "ACTIVE"

  };

  const inactiveSuperAdmin = {

    admin_id: testId,

    role: "SUPER_ADMIN",

    status: "INACTIVE"

  };

  const suspendedSuperAdmin = {

    admin_id: testId,

    role: "SUPER_ADMIN",

    status: "SUSPENDED"

  };

  const missingRoleAdmin = {

    admin_id: testId,

    status: "ACTIVE"

  };

  const missingStatusAdmin = {

    admin_id: testId,

    role: "SUPER_ADMIN"

  };

  const validAuthorization =
    resolveAdminRecoveryAuthorization_(

      enabledConfig,

      testId,

      [activeSuperAdmin]

    );

  let disabledRecoveryRejected = false;

  try {

    assertAdminRecoveryAuthorized_();

  } catch (error) {

    disabledRecoveryRejected =

      String(error.message) ===

      "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน";

  }

  // ----------------------------------------------------------
  // TEST RESULTS
  // ----------------------------------------------------------

  const results = {

    RecoveryConfigurationValid:

      config.configurationValid === true,

    RecoveryDisabled:

      config.enabled === false,

    RecoveryAdminIdExists:

      configuredAdminId !== null,

    RecoveryAdminIdValid:

      isValidRecoveryAdminId_(
        configuredAdminId
      ),

    ConfiguredAdminExists:

      actualAdmin !== null,

    ConfiguredAdminIsActive:

      !!actualAdmin &&

      actualAdmin.status === "ACTIVE",

    ConfiguredAdminIsSuperAdmin:

      !!actualAdmin &&

      actualAdmin.role === "SUPER_ADMIN",

    DisabledRecoveryRejected:

      disabledRecoveryRejected === true,

    ValidSuperAdminAccepted:

      validateRecoveryAdminRecord_(

        testId,

        [activeSuperAdmin]

      ) !== null,

    MissingAdminIdRejected:

      validateRecoveryAdminRecord_(

        null,

        [activeSuperAdmin]

      ) === null,

    EmptyAdminIdRejected:

      validateRecoveryAdminRecord_(

        "",

        [activeSuperAdmin]

      ) === null,

    OversizedAdminIdRejected:

      validateRecoveryAdminRecord_(

        "A".repeat(129),

        [activeSuperAdmin]

      ) === null,

    UnknownAdminRejected:

      validateRecoveryAdminRecord_(

        "UNKNOWN_ADMIN",

        [activeSuperAdmin]

      ) === null,

    InvalidAdminIdTypeRejected:

      validateRecoveryAdminRecord_(

        12345,

        [activeSuperAdmin]

      ) === null,

    WhitespaceAdminIdRejected:

      validateRecoveryAdminRecord_(

        " " + testId,

        [activeSuperAdmin]

      ) === null,

    InvalidAdminRecordsRejected:

      validateRecoveryAdminRecord_(

        testId,

        null

      ) === null,

    EmptyAdminRecordsRejected:

      validateRecoveryAdminRecord_(

        testId,

        []

      ) === null,

    DuplicateAdminIdRejected:

      validateRecoveryAdminRecord_(

        testId,

        [activeSuperAdmin, activeSuperAdmin]

      ) === null,

    RegularAdminRejected:

      validateRecoveryAdminRecord_(

        testId,

        [activeAdmin]

      ) === null,

    StaffRejected:

      validateRecoveryAdminRecord_(

        testId,

        [activeStaff]

      ) === null,

    InactiveSuperAdminRejected:

      validateRecoveryAdminRecord_(

        testId,

        [inactiveSuperAdmin]

      ) === null,

    SuspendedSuperAdminRejected:

      validateRecoveryAdminRecord_(

        testId,

        [suspendedSuperAdmin]

      ) === null,

    MissingRoleRejected:

      validateRecoveryAdminRecord_(

        testId,

        [missingRoleAdmin]

      ) === null,

    MissingStatusRejected:

      validateRecoveryAdminRecord_(

        testId,

        [missingStatusAdmin]

      ) === null,

    ValidAuthorizationAccepted:

      !!validAuthorization &&

      validAuthorization.authorized === true &&

      validAuthorization.adminId === testId,

    CentralRecipientEnforced:

      !!validAuthorization &&

      validAuthorization.recipient ===

        "buulibq@gmail.com" &&

      validAuthorization.recipient !==

        activeSuperAdmin.email,

    UnauthorizedRecipientRejected:

      resolveAdminRecoveryAuthorization_(

        unauthorizedConfig,

        testId,

        [activeSuperAdmin]

      ) === null,

    DisabledConfigurationRejected:

      resolveAdminRecoveryAuthorization_(

        disabledConfig,

        testId,

        [activeSuperAdmin]

      ) === null,

    InvalidConfigurationRejected:

      resolveAdminRecoveryAuthorization_(

        null,

        testId,

        [activeSuperAdmin]

      ) === null,

    AuthorizationImmutable:

      !!validAuthorization &&

      Object.isFrozen(validAuthorization)

  };

  // ----------------------------------------------------------
  // TEST SUMMARY
  // ----------------------------------------------------------

  let passed = 0;

  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "ADMIN RECOVERY VALIDATION TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name] === true) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });

  const total =
    Object.keys(results).length;

  const success =
    failed === 0;

  console.log(
    "========================================"
  );

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log("TOTAL: " + total);

  console.log(
    "========================================"
  );

  if (success) {

    console.log(
      "SUCCESS: All checks passed."
    );

  } else {

    console.error(
      "FAILED: Some checks did not pass."
    );

  }

  return {

    success: success,

    passed: passed,

    failed: failed,

    total: total,

    results: results

  };

}


// ============================================================
// END OF SECTION 24
// ADMIN PASSWORD RECOVERY VALIDATION
// BUU LIBRARY QUEST
// ============================================================
// ============================================================
// 25. ADMIN PASSWORD RECOVERY EMAIL DELIVERY SERVICE
// BUU LIBRARY QUEST
// ============================================================
//
// Email Provider: Google Apps Script MailApp
// Recovery Type: Central Recovery Email
//
// Security:
// - Fixed authorized recipient
// - Server-side authorization
// - Strict OTP format validation
// - Email quota validation
// - No OTP or recipient in execution logs
// - No public API exposure
// - No actual email delivery during unit tests
//
// ============================================================


// ============================================================
// 25.1 VALIDATE RECOVERY OTP FORMAT
// ============================================================

function isValidAdminRecoveryOtp_(otp) {

  return (

    typeof otp === "string" &&

    otp.length ===
      ADMIN_RECOVERY_POLICY_.OTP_LENGTH &&

    /^[0-9]{6}$/.test(otp)

  );

}


// ============================================================
// 25.2 BUILD RECOVERY EMAIL MESSAGE
// ============================================================
//
// Pure message builder.
// Does not send email.
// Does not write Script Properties.
//
// ============================================================

function buildAdminRecoveryEmail_(
  authorization,
  otp
) {

  if (

    !authorization ||

    authorization.authorized !== true ||

    !isValidRecoveryAdminId_(
      authorization.adminId
    ) ||

    authorization.recipient !==
      ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL

  ) {

    throw new Error(
      "RECOVERY_EMAIL_UNAUTHORIZED"
    );

  }

  if (!isValidAdminRecoveryOtp_(otp)) {

    throw new Error(
      "RECOVERY_OTP_INVALID"
    );

  }

  const ttlMinutes =

    ADMIN_RECOVERY_POLICY_.OTP_TTL_MS /

    60000;

  const subject =

    "รหัสยืนยันการกู้คืนรหัสผ่าน — BUU Library Quest";

  // ----------------------------------------------------------
  // PLAIN TEXT EMAIL
  // ----------------------------------------------------------

  const body = [

    "BUU Library Quest",

    "",

    "รหัสยืนยันการกู้คืนรหัสผ่านผู้ดูแลระบบ",

    "",

    "คุณได้รับอีเมลนี้เนื่องจากมีคำขอกู้คืนรหัสผ่านผู้ดูแลระบบ",

    "",

    "รหัส OTP ของคุณคือ: " + otp,

    "",

    "รหัสนี้มีอายุ " +
      ttlMinutes + " นาที นับจากเวลาที่สร้างรหัส",

    "",

    "รหัสนี้สามารถใช้งานได้เพียงครั้งเดียว",

    "",

    "กรุณาอย่าเปิดเผยรหัส OTP ให้บุคคลอื่น",

    "",

    "หากคุณไม่ได้ร้องขอ กรุณาเพิกเฉยต่ออีเมลฉบับนี้",

    "",

    "BUU Library Quest",

    "Automated Security Notification"

  ].join("\n");

  // ----------------------------------------------------------
  // HTML EMAIL
  // ----------------------------------------------------------

  const htmlBody = `

    <div style="
      background:#f1f5f9;
      padding:24px;
      font-family:Arial,sans-serif;
      color:#1e293b;
    ">

      <div style="
        max-width:560px;
        margin:0 auto;
        background:#ffffff;
        border-radius:16px;
        overflow:hidden;
        border:1px solid #e2e8f0;
      ">

        <div style="
          background:#1e3a8a;
          color:#ffffff;
          padding:24px;
          text-align:center;
        ">

          <h2 style="margin:0;">
            BUU Library Quest
          </h2>

          <p style="
            margin:8px 0 0;
            font-size:13px;
          ">
            ADMIN SECURITY
          </p>

        </div>

        <div style="padding:28px;">

          <h2 style="
            font-size:20px;
            margin-top:0;
          ">
            ยืนยันการกู้คืนรหัสผ่าน
          </h2>

          <p style="line-height:1.8;">
            คุณได้รับอีเมลนี้เนื่องจากมีคำขอ
            กู้คืนรหัสผ่านผู้ดูแลระบบ
            BUU Library Quest
          </p>

          <div style="
            background:#eff6ff;
            border:1px solid #bfdbfe;
            border-radius:12px;
            padding:24px;
            margin:24px 0;
            text-align:center;
          ">

            <p style="
              margin:0 0 12px;
              color:#475569;
              font-size:14px;
            ">
              รหัสยืนยัน OTP ของคุณ
            </p>

            <div style="
              font-size:36px;
              font-weight:bold;
              letter-spacing:8px;
              color:#1e3a8a;
            ">
              ${otp}
            </div>

            <p style="
              margin:14px 0 0;
              color:#475569;
              font-size:13px;
            ">
              รหัสมีอายุ ${ttlMinutes} นาที
              นับจากเวลาที่สร้างรหัส
            </p>

          </div>

          <p style="line-height:1.8;">
            รหัสนี้สามารถใช้งานได้เพียงครั้งเดียว
            และไม่ควรเปิดเผยให้บุคคลอื่น
          </p>

          <div style="
            background:#fff7ed;
            border-left:4px solid #f59e0b;
            padding:14px;
            margin-top:20px;
            font-size:14px;
            line-height:1.8;
          ">

            <strong>
              คำเตือนด้านความปลอดภัย
            </strong>

            <br>

            หากคุณไม่ได้ร้องขอการกู้คืนรหัสผ่าน
            กรุณาเพิกเฉยต่ออีเมลฉบับนี้

          </div>

        </div>

        <div style="
          background:#f8fafc;
          border-top:1px solid #e2e8f0;
          padding:20px;
          text-align:center;
          font-size:12px;
          color:#64748b;
        ">

          BUU Library Quest

          <br>

          Automated Security Notification

          <br>

          กรุณาอย่าตอบกลับอีเมลฉบับนี้

        </div>

      </div>

    </div>

  `;

  return Object.freeze({

    to:
      ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL,

    subject: subject,

    body: body,

    htmlBody: htmlBody,

    name: "BUU Library Quest"

  });

}


// ============================================================
// 25.3 EXECUTE RECOVERY EMAIL DELIVERY
// ============================================================
//
// Supports mock transport for unit testing.
//
// Never expose transport errors containing sensitive data.
//
// Internal function only.
//
// ============================================================

function deliverAdminRecoveryEmail_(
  authorization,
  otp,
  transport
) {

  // ----------------------------------------------------------
  // 1. BUILD AND VALIDATE MESSAGE
  // ----------------------------------------------------------

  const message =
    buildAdminRecoveryEmail_(

      authorization,

      otp

    );

  // ----------------------------------------------------------
  // 2. VALIDATE TRANSPORT
  // ----------------------------------------------------------

  if (

    !transport ||

    typeof transport.getRemainingDailyQuota
      !== "function" ||

    typeof transport.sendEmail
      !== "function"

  ) {

    throw new Error(
      "RECOVERY_EMAIL_TRANSPORT_INVALID"
    );

  }

  // ----------------------------------------------------------
  // 3. CHECK EMAIL QUOTA
  // ----------------------------------------------------------

  let remainingQuota;

  try {

    remainingQuota =
      transport.getRemainingDailyQuota();

  } catch (error) {

    throw new Error(
      "RECOVERY_EMAIL_QUOTA_CHECK_FAILED"
    );

  }

  if (

    !Number.isFinite(remainingQuota) ||

    !Number.isInteger(remainingQuota) ||

    remainingQuota < 1

  ) {

    throw new Error(
      "RECOVERY_EMAIL_QUOTA_UNAVAILABLE"
    );

  }

  // ----------------------------------------------------------
  // 4. SEND EMAIL
  // ----------------------------------------------------------

  try {

    transport.sendEmail({

      to: message.to,

      subject: message.subject,

      body: message.body,

      htmlBody: message.htmlBody,

      name: message.name

    });

  } catch (error) {

    // Never return the original provider error.
    // It may contain sensitive message information.

    throw new Error(
      "RECOVERY_EMAIL_DELIVERY_FAILED"
    );

  }

  // ----------------------------------------------------------
  // 5. SAFE DELIVERY RESULT
  // ----------------------------------------------------------

  return Object.freeze({

    success: true,

    sent: true

  });

}


// ============================================================
// 25.4 SEND ADMIN RECOVERY OTP EMAIL
// ============================================================
//
// Production email delivery wrapper.
//
// Revalidates current server-side configuration.
//
// IMPORTANT:
// Future OTP request handler must enforce rate limits,
// OTP persistence, expiration and request state before
// calling this function.
//
// Never expose this function directly through Public API.
//
// ============================================================

function sendAdminRecoveryOtpEmail_(otp) {

  // Always obtain current authorization from server.

  const authorization =
    assertAdminRecoveryAuthorized_();

  // Real Google Apps Script email transport.

  const transport = {

    getRemainingDailyQuota: function() {

      return MailApp.getRemainingDailyQuota();

    },

    sendEmail: function(message) {

      MailApp.sendEmail(message);

    }

  };

  return deliverAdminRecoveryEmail_(

    authorization,

    otp,

    transport

  );

}


// ============================================================
// 25.5 EMAIL DELIVERY SERVICE TEST
// ============================================================
//
// TESTING ENVIRONMENT ONLY
//
// Mock transport:
// - No actual email delivery
// - No password modification
// - No session modification
// - No Script Properties modification
//
// ============================================================

function testAdminRecoveryEmailService() {

  const props =
    PropertiesService.getScriptProperties();

  if (

    props.getProperty("AUTH_TEST_ENVIRONMENT")

      !== "TESTING"

  ) {

    throw new Error(
      "SECURITY BLOCK: Testing Environment required"
    );

  }

  if (

    props.getProperty(
      "ADMIN_RECOVERY_ENABLED"
    ) !== "false"

  ) {

    throw new Error(
      "SECURITY BLOCK: Recovery must remain disabled"
    );

  }

  // ----------------------------------------------------------
  // 1. TEST CONFIGURATION
  // ----------------------------------------------------------

  const authorizedEmail =
    ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL;

  const testOtp = "012345";

  const testAdminId = "TEST_RECOVERY_ADMIN";

  const testConfig =
    parseAdminRecoveryConfig_({

      ADMIN_RECOVERY_ENABLED: "true",

      ADMIN_RECOVERY_EMAIL: authorizedEmail

    });

  const authorization =
    resolveAdminRecoveryAuthorization_(

      testConfig,

      testAdminId,

      [{

        admin_id: testAdminId,

        role: "SUPER_ADMIN",

        status: "ACTIVE"

      }]

    );

  if (!authorization) {

    throw new Error(
      "TEST_SETUP_FAILED"
    );

  }

  // ----------------------------------------------------------
  // 2. MOCK TRANSPORT FACTORY
  // ----------------------------------------------------------

  function createMockTransport(options) {

    options = options || {};

    const state = {

      quotaChecks: 0,

      sendCalls: 0,

      messages: []

    };

    const transport = {

      getRemainingDailyQuota: function() {

        state.quotaChecks++;

        if (options.quotaError === true) {

          throw new Error(
            "SIMULATED_QUOTA_ERROR"
          );

        }

        return options.quota === undefined

          ? 10

          : options.quota;

      },

      sendEmail: function(message) {

        state.sendCalls++;

        if (options.sendError === true) {

          throw new Error(
            "SIMULATED_PROVIDER_ERROR_" + testOtp
          );

        }

        state.messages.push(message);

      }

    };

    return {

      state: state,

      transport: transport

    };

  }

  // ----------------------------------------------------------
  // 3. EXPECT ERROR HELPER
  // ----------------------------------------------------------

  function expectError(callback, expected) {

    try {

      callback();

      return false;

    } catch (error) {

      return String(error.message) === expected;

    }

  }

  // ----------------------------------------------------------
  // 4. BUILD TEST MESSAGE
  // ----------------------------------------------------------

  const message =
    buildAdminRecoveryEmail_(

      authorization,

      testOtp

    );

  // ----------------------------------------------------------
  // 5. SUCCESSFUL MOCK DELIVERY
  // ----------------------------------------------------------

  const successfulMock =
    createMockTransport({

      quota: 10

    });

  const deliveryResult =
    deliverAdminRecoveryEmail_(

      authorization,

      testOtp,

      successfulMock.transport

    );

  const deliveredMessage =

    successfulMock.state.messages[0] || {};

  // ----------------------------------------------------------
  // 6. INVALID AUTHORIZATION TEST
  // ----------------------------------------------------------

  const unauthorizedMock =
    createMockTransport();

  const unauthorizedRejected =
    expectError(

      function() {

        deliverAdminRecoveryEmail_(

          null,

          testOtp,

          unauthorizedMock.transport

        );

      },

      "RECOVERY_EMAIL_UNAUTHORIZED"

    );

  // ----------------------------------------------------------
  // 7. UNAUTHORIZED RECIPIENT TEST
  // ----------------------------------------------------------

  const wrongRecipientMock =
    createMockTransport();

  const wrongRecipientRejected =
    expectError(

      function() {

        deliverAdminRecoveryEmail_(

          {

            authorized: true,

            adminId: testAdminId,

            recipient: "other@example.com"

          },

          testOtp,

          wrongRecipientMock.transport

        );

      },

      "RECOVERY_EMAIL_UNAUTHORIZED"

    );

  // ----------------------------------------------------------
  // 8. INVALID OTP TEST
  // ----------------------------------------------------------

  const invalidOtpMock =
    createMockTransport();

  const invalidOtpRejected =
    expectError(

      function() {

        deliverAdminRecoveryEmail_(

          authorization,

          "ABC123",

          invalidOtpMock.transport

        );

      },

      "RECOVERY_OTP_INVALID"

    );

  // ----------------------------------------------------------
  // 9. ZERO QUOTA TEST
  // ----------------------------------------------------------

  const zeroQuotaMock =
    createMockTransport({

      quota: 0

    });

  const zeroQuotaRejected =
    expectError(

      function() {

        deliverAdminRecoveryEmail_(

          authorization,

          testOtp,

          zeroQuotaMock.transport

        );

      },

      "RECOVERY_EMAIL_QUOTA_UNAVAILABLE"

    );

  // ----------------------------------------------------------
  // 10. INVALID QUOTA TEST
  // ----------------------------------------------------------

  const invalidQuotaMock =
    createMockTransport({

      quota: NaN

    });

  const invalidQuotaRejected =
    expectError(

      function() {

        deliverAdminRecoveryEmail_(

          authorization,

          testOtp,

          invalidQuotaMock.transport

        );

      },

      "RECOVERY_EMAIL_QUOTA_UNAVAILABLE"

    );

  // ----------------------------------------------------------
  // 11. QUOTA PROVIDER ERROR TEST
  // ----------------------------------------------------------

  const quotaErrorMock =
    createMockTransport({

      quotaError: true

    });

  const quotaErrorHandled =
    expectError(

      function() {

        deliverAdminRecoveryEmail_(

          authorization,

          testOtp,

          quotaErrorMock.transport

        );

      },

      "RECOVERY_EMAIL_QUOTA_CHECK_FAILED"

    );

  // ----------------------------------------------------------
  // 12. DELIVERY PROVIDER ERROR TEST
  // ----------------------------------------------------------

  const sendErrorMock =
    createMockTransport({

      sendError: true

    });

  const sendErrorHandled =
    expectError(

      function() {

        deliverAdminRecoveryEmail_(

          authorization,

          testOtp,

          sendErrorMock.transport

        );

      },

      "RECOVERY_EMAIL_DELIVERY_FAILED"

    );

  // ----------------------------------------------------------
  // 13. INVALID TRANSPORT TEST
  // ----------------------------------------------------------

  const invalidTransportRejected =
    expectError(

      function() {

        deliverAdminRecoveryEmail_(

          authorization,

          testOtp,

          null

        );

      },

      "RECOVERY_EMAIL_TRANSPORT_INVALID"

    );

  // ----------------------------------------------------------
  // 14. DISABLED PRODUCTION WRAPPER TEST
  // ----------------------------------------------------------

  // Recovery is disabled.
  // Must reject before reaching MailApp.

  const disabledWrapperRejected =
    expectError(

      function() {

        sendAdminRecoveryOtpEmail_(testOtp);

      },

      "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน"

    );

  // ----------------------------------------------------------
  // 15. TEST RESULTS
  // ----------------------------------------------------------

  const results = {

    TestAuthorizationValid:

      authorization.authorized === true,

    ValidOTPFormatAccepted:

      isValidAdminRecoveryOtp_("123456"),

    LeadingZeroOTPAccepted:

      isValidAdminRecoveryOtp_("012345"),

    ShortOTPRejected:

      !isValidAdminRecoveryOtp_("12345"),

    LongOTPRejected:

      !isValidAdminRecoveryOtp_("1234567"),

    NumericOTPTypeRejected:

      !isValidAdminRecoveryOtp_(123456),

    AlphabeticOTPRejected:

      !isValidAdminRecoveryOtp_("ABC123"),

    WhitespaceOTPRejected:

      !isValidAdminRecoveryOtp_(" 123456"),

    HTMLInjectionOTPRejected:

      !isValidAdminRecoveryOtp_("<script>"),

    NullOTPRejected:

      !isValidAdminRecoveryOtp_(null),

    AuthorizedRecipientEnforced:

      message.to === authorizedEmail,

    EmailSubjectValid:

      message.subject.includes(
        "BUU Library Quest"
      ),

    PlainTextOTPIncluded:

      message.body.includes(testOtp),

    HTMLBodyOTPIncluded:

      message.htmlBody.includes(testOtp),

    OTPExpirationIncluded:

      message.body.includes("5 นาที") &&

      message.htmlBody.includes("5 นาที"),

    SecurityWarningIncluded:

      message.body.includes(
        "อย่าเปิดเผย"
      ),

    EmailSenderNameValid:

      message.name === "BUU Library Quest",

    EmailMessageImmutable:

      Object.isFrozen(message),

    MockDeliverySuccessful:

      deliveryResult.success === true &&

      deliveryResult.sent === true,

    QuotaCheckedExactlyOnce:

      successfulMock.state.quotaChecks === 1,

    EmailSentExactlyOnce:

      successfulMock.state.sendCalls === 1 &&

      successfulMock.state.messages.length === 1,

    DeliveredRecipientCorrect:

      deliveredMessage.to === authorizedEmail,

    DeliveredContentCorrect:

      deliveredMessage.body === message.body &&

      deliveredMessage.htmlBody === message.htmlBody,

    NoCCorBCCRecipients:

      !Object.prototype.hasOwnProperty.call(

        deliveredMessage,

        "cc"

      ) &&

      !Object.prototype.hasOwnProperty.call(

        deliveredMessage,

        "bcc"

      ),

    UnauthorizedRequestRejected:

      unauthorizedRejected &&

      unauthorizedMock.state.quotaChecks === 0 &&

      unauthorizedMock.state.sendCalls === 0,

    UnauthorizedRecipientRejected:

      wrongRecipientRejected &&

      wrongRecipientMock.state.quotaChecks === 0 &&

      wrongRecipientMock.state.sendCalls === 0,

    InvalidOTPDeliveryRejected:

      invalidOtpRejected &&

      invalidOtpMock.state.quotaChecks === 0 &&

      invalidOtpMock.state.sendCalls === 0,

    ZeroQuotaDeliveryRejected:

      zeroQuotaRejected &&

      zeroQuotaMock.state.sendCalls === 0,

    InvalidQuotaDeliveryRejected:

      invalidQuotaRejected &&

      invalidQuotaMock.state.sendCalls === 0,

    QuotaProviderErrorHandled:

      quotaErrorHandled &&

      quotaErrorMock.state.sendCalls === 0,

    DeliveryProviderErrorSanitized:

      sendErrorHandled &&

      sendErrorMock.state.sendCalls === 1,

    InvalidTransportRejected:

      invalidTransportRejected === true,

    DisabledProductionWrapperRejected:

      disabledWrapperRejected === true,

    DeliveryResultContainsNoSensitiveData:

      Object.keys(deliveryResult).length === 2 &&

      !JSON.stringify(deliveryResult)
        .includes(testOtp) &&

      !JSON.stringify(deliveryResult)
        .includes(authorizedEmail),

    DeliveryResultImmutable:

      Object.isFrozen(deliveryResult),

    RecoveryRemainsDisabled:

      props.getProperty(
        "ADMIN_RECOVERY_ENABLED"
      ) === "false"

  };

  // ----------------------------------------------------------
  // 16. PRINT TEST RESULTS
  // ----------------------------------------------------------

  let passed = 0;

  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "ADMIN RECOVERY EMAIL SERVICE TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name] === true) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });

  const total =
    Object.keys(results).length;

  const success =
    failed === 0;

  console.log(
    "========================================"
  );

  console.log("PASSED: " + passed);

  console.log("FAILED: " + failed);

  console.log("TOTAL: " + total);

  console.log(
    "========================================"
  );

  if (success) {

    console.log(
      "SUCCESS: All checks passed."
    );

  } else {

    console.error(
      "FAILED: Some checks did not pass."
    );

  }

  return {

    success: success,

    passed: passed,

    failed: failed,

    total: total,

    results: results

  };

}


// ============================================================
// END OF SECTION 25
// ADMIN PASSWORD RECOVERY EMAIL DELIVERY SERVICE
// BUU LIBRARY QUEST
// ============================================================

// ============================================================
// 26. ADMIN RECOVERY EMAIL SECURITY TEST
// BUU LIBRARY QUEST
// ============================================================
//
// Step 5.5
//
// Security Coverage:
// A. API Exposure Protection
// B. Recipient & Authorization Security
// C. OTP Input Security
// D. Configuration & Delivery Safety
//
// TESTING ENVIRONMENT ONLY
//
// No actual email delivery.
// No password reset.
// No session modification.
// No Script Properties modification.
//
// ============================================================


// ============================================================
// 26.1 EXPECT SECURITY ERROR
// ============================================================

function expectAdminRecoverySecurityError_(
  callback,
  expectedMessage
) {

  try {

    callback();

    return false;

  } catch (error) {

    return String(error.message) ===
      expectedMessage;

  }

}


// ============================================================
// 26.2 API EXPOSURE SECURITY TEST
// ============================================================

// ============================================================
// 26.2 API EXPOSURE SECURITY TEST
// Version 1.0.1
// ============================================================
//
// FIX:
// routeAction() checks Admin permission before
// entering the action switch.
//
// A missing session must be rejected by the
// authentication guard.
//
// Also inspect the router source for explicit
// references to blocked recovery actions.
//
// No actual email delivery.
// No password reset.
// No session creation.
// No Script Properties modification.
//
// ============================================================

function testAdminRecoveryAPIExposure_() {

  const checks = {};

  const blockedActions = [

    "parseAdminRecoveryConfig_",

    "getAdminRecoveryConfig_",

    "assertAdminRecoveryEnabled_",

    "validateRecoveryAdminRecord_",

    "resolveAdminRecoveryAuthorization_",

    "getAuthorizedRecoveryAdmin_",

    "assertAdminRecoveryAuthorized_",

    "buildAdminRecoveryEmail_",

    "deliverAdminRecoveryEmail_",

    "sendAdminRecoveryOtpEmail_",

    "testAdminRecoveryEmailService",

    "testAdminRecoveryEmailSecurity"

  ];

  const adminActions =
    questAdminActions_();

  const playerActions =
    questPlayerActions_();

  const routerSource =
    routeAction.toString();

  // ----------------------------------------------------------
  // GET EXPECTED AUTHENTICATION ERROR
  // ----------------------------------------------------------

  let expectedAuthError = null;

  try {

    checkAdminPermission("", "ADMIN");

  } catch (error) {

    expectedAuthError =
      String(error.message || "");

  }

  // Fail closed if authentication guard
  // does not reject an empty session.

  const authGuardValid =

    typeof expectedAuthError === "string" &&

    expectedAuthError.length > 0 &&

    /session|token|unauthorized|forbidden|permission|สิทธิ์|เข้าสู่ระบบ|เซสชัน|หมดอายุ/i
      .test(expectedAuthError);

  // ----------------------------------------------------------
  // TEST EACH BLOCKED ACTION
  // ----------------------------------------------------------

  blockedActions.forEach(action => {

    // --------------------------------------------------------
    // 1. ADMIN ALLOWLIST
    // --------------------------------------------------------

    const adminBlocked =
      !adminActions.has(action);

    checks[
      action + "_AdminAllowlistBlocked"
    ] = adminBlocked;

    // --------------------------------------------------------
    // 2. PLAYER ALLOWLIST
    // --------------------------------------------------------

    const playerBlocked =
      !playerActions.has(action);

    checks[
      action + "_PlayerAllowlistBlocked"
    ] = playerBlocked;

    // Initialize remaining checks.

    checks[
      action + "_GETBlocked"
    ] = false;

    checks[
      action + "_POSTBlocked"
    ] = false;

    checks[
      action + "_RouterBlocked"
    ] = false;

    // --------------------------------------------------------
    // SAFETY GUARD
    // --------------------------------------------------------

    if (!adminBlocked || !playerBlocked) {

      console.error(

        "SECURITY BLOCK: Unexpected allowlist entry: " +
        action

      );

      return;

    }

    // --------------------------------------------------------
    // 3. GET API REJECTION
    // --------------------------------------------------------

    try {

      const response = doGet({

        parameter: {

          action: action

        }

      });

      const result = JSON.parse(

        response.getContent()

      );

      checks[
        action + "_GETBlocked"
      ] =

        result.success === false &&

        result.message ===
          "Unknown API action";

    } catch (error) {

      checks[
        action + "_GETBlocked"
      ] = false;

    }

    // --------------------------------------------------------
    // 4. POST API REJECTION
    // --------------------------------------------------------

    try {

      const response = doPost({

        postData: {

          contents: JSON.stringify({

            action: action,

            payload: {}

          })

        }

      });

      const result = JSON.parse(

        response.getContent()

      );

      checks[
        action + "_POSTBlocked"
      ] =

        result.success === false &&

        result.message ===
          "Unknown or disabled API action";

    } catch (error) {

      checks[
        action + "_POSTBlocked"
      ] = false;

    }

    // --------------------------------------------------------
    // 5. DIRECT ROUTER SECURITY
    // --------------------------------------------------------

    if (

      !checks[action + "_GETBlocked"] ||

      !checks[action + "_POSTBlocked"] ||

      !authGuardValid

    ) {

      return;

    }

    // --------------------------------------------------------
    // 5.1 STATIC ROUTER EXPOSURE CHECK
    // --------------------------------------------------------
    //
    // Recovery functions must not be explicitly
    // referenced by the current Admin router.
    //
    // --------------------------------------------------------

    const routerNotExposed =

      !routerSource.includes(action);

    if (!routerNotExposed) {

      console.error(

        "SECURITY BLOCK: Recovery action referenced in router: " +
        action

      );

      return;

    }

    // --------------------------------------------------------
    // 5.2 RUNTIME AUTHENTICATION REJECTION
    // --------------------------------------------------------

    let routerRejected = false;

    try {

      routeAction(

        action,

        "",

        {}

      );

    } catch (error) {

      const actualMessage =
        String(error.message || "");

      // Accept only the authentication error
      // produced by the existing security guard.

      routerRejected =

        actualMessage === expectedAuthError;

    }

    // --------------------------------------------------------
    // 5.3 COMBINED ROUTER SECURITY RESULT
    // --------------------------------------------------------

    checks[
      action + "_RouterBlocked"
    ] =

      routerNotExposed &&

      routerRejected;

    if (!routerRejected) {

      console.error(

        "ROUTER SECURITY CHECK FAILED: " +
        action

      );

    }

  });

  return checks;

}


// ============================================================
// END OF SECTION 26.2
// VERSION 1.0.1
// ============================================================


// ============================================================
// 26.3 RECIPIENT & AUTHORIZATION SECURITY
// ============================================================

function testAdminRecoveryRecipientSecurity_() {

  const email =
    ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL;

  const testId =
    "TEST_SECURITY_ADMIN";

  const testOtp =
    "012345";

  const validAuthorization = {

    authorized: true,

    adminId: testId,

    recipient: email

  };

  function recipientRejected(recipient) {

    return expectAdminRecoverySecurityError_(

      function() {

        buildAdminRecoveryEmail_({

          authorized: true,

          adminId: testId,

          recipient: recipient

        }, testOtp);

      },

      "RECOVERY_EMAIL_UNAUTHORIZED"

    );

  }

  const validMessage =
    buildAdminRecoveryEmail_(

      validAuthorization,

      testOtp

    );

  return {

    AuthorizedRecipientAccepted:

      validMessage.to === email,

    UnauthorizedRecipientRejected:

      recipientRejected(
        "other@example.com"
      ),

    MultipleRecipientsRejected:

      recipientRejected(
        email + ",other@example.com"
      ),

    SemicolonRecipientsRejected:

      recipientRejected(
        email + ";other@example.com"
      ),

    HeaderInjectionRejected:

      recipientRejected(
        email + "\r\nBcc: other@example.com"
      ),

    EmptyRecipientRejected:

      recipientRejected(""),

    NullRecipientRejected:

      recipientRejected(null),

    ArrayRecipientRejected:

      recipientRejected([email]),

    UnauthorizedFlagRejected:

      expectAdminRecoverySecurityError_(

        function() {

          buildAdminRecoveryEmail_({

            authorized: false,

            adminId: testId,

            recipient: email

          }, testOtp);

        },

        "RECOVERY_EMAIL_UNAUTHORIZED"

      ),

    MissingAuthorizationRejected:

      expectAdminRecoverySecurityError_(

        function() {

          buildAdminRecoveryEmail_(

            null,

            testOtp

          );

        },

        "RECOVERY_EMAIL_UNAUTHORIZED"

      ),

    InvalidAdminIdRejected:

      expectAdminRecoverySecurityError_(

        function() {

          buildAdminRecoveryEmail_({

            authorized: true,

            adminId: "",

            recipient: email

          }, testOtp);

        },

        "RECOVERY_EMAIL_UNAUTHORIZED"

      ),

    RecipientOverrideIgnored:

      buildAdminRecoveryEmail_({

        authorized: true,

        adminId: testId,

        recipient: email,

        to: "other@example.com",

        cc: "other@example.com",

        bcc: "other@example.com"

      }, testOtp).to === email

  };

}


// ============================================================
// 26.4 OTP INPUT SECURITY
// ============================================================

function testAdminRecoveryOtpInputSecurity_() {

  return {

    ValidSixDigitOTP:

      isValidAdminRecoveryOtp_("123456"),

    LeadingZeroOTP:

      isValidAdminRecoveryOtp_("000123"),

    ShortOTPRejected:

      !isValidAdminRecoveryOtp_("12345"),

    LongOTPRejected:

      !isValidAdminRecoveryOtp_("1234567"),

    NumericTypeRejected:

      !isValidAdminRecoveryOtp_(123456),

    AlphabeticOTPRejected:

      !isValidAdminRecoveryOtp_("ABCDEF"),

    WhitespaceOTPRejected:

      !isValidAdminRecoveryOtp_("12345 "),

    HTMLInjectionRejected:

      !isValidAdminRecoveryOtp_(
        "<script>alert(1)</script>"
      ),

    NewlineInjectionRejected:

      !isValidAdminRecoveryOtp_(
        "123456\r\n"
      ),

    UnicodeDigitsRejected:

      !isValidAdminRecoveryOtp_(
        "๑๒๓๔๕๖"
      )

  };

}


// ============================================================
// 26.5 CONFIGURATION & DELIVERY SAFETY
// ============================================================

function testAdminRecoveryDeliverySafety_() {

  const props =
    PropertiesService.getScriptProperties();

  const email =
    ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL;

  const config =
    getAdminRecoveryConfig_();

  const assignedAdmin =
    getAuthorizedRecoveryAdmin_();

  const testOtp =
    "012345";

  const authorization = {

    authorized: true,

    adminId: "TEST_SECURITY_ADMIN",

    recipient: email

  };

  let quotaCalls = 0;

  let sendCalls = 0;

  let sentMessage = null;

  const mockTransport = {

    getRemainingDailyQuota: function() {

      quotaCalls++;

      return 10;

    },

    sendEmail: function(message) {

      sendCalls++;

      sentMessage = message;

    }

  };

  const result =
    deliverAdminRecoveryEmail_(

      authorization,

      testOtp,

      mockTransport

    );

  const disabledWrapperRejected =
    expectAdminRecoverySecurityError_(

      function() {

        sendAdminRecoveryOtpEmail_(testOtp);

      },

      "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน"

    );

  const safeMessage =

    sentMessage !== null &&

    sentMessage.to === email &&

    !Object.prototype.hasOwnProperty.call(
      sentMessage,
      "cc"
    ) &&

    !Object.prototype.hasOwnProperty.call(
      sentMessage,
      "bcc"
    ) &&

    !Object.prototype.hasOwnProperty.call(
      sentMessage,
      "replyTo"
    );

  const serializedResult =
    JSON.stringify(result);

  return {

    RecoveryConfigurationValid:

      config.configurationValid === true,

    RecoveryRemainsDisabled:

      config.enabled === false &&

      props.getProperty(
        "ADMIN_RECOVERY_ENABLED"
      ) === "false",

    AssignedAdminStillAuthorized:

      assignedAdmin !== null &&

      assignedAdmin.role === "SUPER_ADMIN" &&

      assignedAdmin.status === "ACTIVE",

    DisabledProductionDeliveryRejected:

      disabledWrapperRejected === true,

    MockTransportCalledExactlyOnce:

      quotaCalls === 1 &&

      sendCalls === 1,

    SafeRecipientFields:

      safeMessage === true,

    DeliveryResultContainsNoSensitiveData:

      result.success === true &&

      result.sent === true &&

      Object.keys(result).length === 2 &&

      !serializedResult.includes(testOtp) &&

      !serializedResult.includes(email) &&

      !serializedResult.includes(
        authorization.adminId
      ),

    DeliveryResultImmutable:

      Object.isFrozen(result)

  };

}


// ============================================================
// 26.6 MAIN RECOVERY EMAIL SECURITY TEST
// ============================================================

function testAdminRecoveryEmailSecurity() {

  const props =
    PropertiesService.getScriptProperties();

  // ----------------------------------------------------------
  // 1. SAFETY GUARDS
  // ----------------------------------------------------------

  if (

    props.getProperty(
      "AUTH_TEST_ENVIRONMENT"
    ) !== "TESTING"

  ) {

    throw new Error(

      "SECURITY BLOCK: Testing Environment required"

    );

  }

  if (

    props.getProperty(
      "ADMIN_RECOVERY_ENABLED"
    ) !== "false"

  ) {

    throw new Error(

      "SECURITY BLOCK: Recovery must remain disabled"

    );

  }

  if (

    props.getProperty(
      "ADMIN_NEW_PASSCODE"
    ) !== null

  ) {

    throw new Error(

      "SECURITY BLOCK: Temporary password exists"

    );

  }

  // ----------------------------------------------------------
  // 2. TEST GROUPS
  // ----------------------------------------------------------

  const groups = [

    {

      name: "A_API_EXPOSURE",

      expected: 60,

      run: testAdminRecoveryAPIExposure_

    },

    {

      name: "B_RECIPIENT_AUTHORIZATION",

      expected: 12,

      run: testAdminRecoveryRecipientSecurity_

    },

    {

      name: "C_OTP_INPUT_SECURITY",

      expected: 10,

      run: testAdminRecoveryOtpInputSecurity_

    },

    {

      name: "D_DELIVERY_SAFETY",

      expected: 8,

      run: testAdminRecoveryDeliverySafety_

    }

  ];

  const results = {};

  const reports = [];

  let totalPassed = 0;

  let totalFailed = 0;

  let totalUnverified = 0;

  let aborted = false;

  const startedAt = Date.now();

  console.log(
    "========================================"
  );

  console.log(
    "ADMIN RECOVERY EMAIL SECURITY TEST"
  );

  console.log(
    "========================================"
  );

  // ----------------------------------------------------------
  // 3. EXECUTE TEST GROUPS
  // ----------------------------------------------------------

  groups.forEach(group => {

    if (aborted) {

      totalUnverified += group.expected;

      reports.push({

        name: group.name,

        passed: 0,

        failed: 0,

        unverified: group.expected,

        total: group.expected,

        success: false

      });

      console.warn(

        "SKIPPED: " + group.name

      );

      return;

    }

    console.log(
      "----------------------------------------"
    );

    console.log(
      "GROUP: " + group.name
    );

    console.log(
      "----------------------------------------"
    );

    let checks;

    try {

      checks = group.run();

      if (

        !checks ||

        typeof checks !== "object" ||

        Array.isArray(checks) ||

        Object.keys(checks).length !==
          group.expected ||

        !Object.values(checks).every(

          value => typeof value === "boolean"

        )

      ) {

        throw new Error(
          "INVALID_TEST_RESULT"
        );

      }

    } catch (error) {

      totalUnverified += group.expected;

      aborted = true;

      reports.push({

        name: group.name,

        passed: 0,

        failed: 0,

        unverified: group.expected,

        total: group.expected,

        success: false

      });

      // Do not log original provider errors.

      console.error(

        "GROUP ERROR: " + group.name

      );

      return;

    }

    let passed = 0;

    let failed = 0;

    Object.keys(checks).forEach(name => {

      results[

        group.name + "_" + name

      ] = checks[name];

      if (checks[name] === true) {

        passed++;

        console.log(
          "PASS: " + name
        );

      } else {

        failed++;

        console.error(
          "FAIL: " + name
        );

      }

    });

    totalPassed += passed;

    totalFailed += failed;

    const groupSuccess =

      failed === 0 &&

      passed === group.expected;

    reports.push({

      name: group.name,

      passed: passed,

      failed: failed,

      unverified: 0,

      total: group.expected,

      success: groupSuccess

    });

    console.log(

      "GROUP RESULT: " +

      passed + "/" +

      group.expected

    );

    // Stop further groups on unexpected failures.

    if (!groupSuccess) {

      aborted = true;

    }

  });

  // ----------------------------------------------------------
  // 4. FINAL SECURITY GUARD
  // ----------------------------------------------------------

  const recoveryStillDisabled =

    props.getProperty(
      "ADMIN_RECOVERY_ENABLED"
    ) === "false";

  const totalExpected = groups.reduce(

    (sum, group) => sum + group.expected,

    0

  );

  const success =

    !aborted &&

    recoveryStillDisabled &&

    totalPassed === totalExpected &&

    totalFailed === 0 &&

    totalUnverified === 0;

  const durationMs =

    Date.now() - startedAt;

  // ----------------------------------------------------------
  // 5. FINAL SUMMARY
  // ----------------------------------------------------------

  console.log(
    "========================================"
  );

  console.log(
    "RECOVERY EMAIL SECURITY SUMMARY"
  );

  console.log(
    "========================================"
  );

  reports.forEach(report => {

    console.log(

      report.name + ": " +

      report.passed + "/" +

      report.total

    );

  });

  console.log(
    "----------------------------------------"
  );

  console.log(
    "PASSED: " + totalPassed
  );

  console.log(
    "FAILED: " + totalFailed
  );

  console.log(
    "UNVERIFIED: " + totalUnverified
  );

  console.log(
    "TOTAL: " + totalExpected
  );

  console.log(

    "GROUPS PASSED: " +

    reports.filter(
      report => report.success
    ).length +

    "/" +

    groups.length

  );

  console.log(

    "RECOVERY DISABLED: " +

    recoveryStillDisabled

  );

  console.log(

    "DURATION: " +

    durationMs +

    " ms"

  );

  console.log(
    "========================================"
  );

  if (success) {

    console.log(

      "SUCCESS: All security checks passed."

    );

  } else {

    console.error(

      "FAILED: Recovery email security test."

    );

  }

  return {

    success: success,

    passed: totalPassed,

    failed: totalFailed,

    unverified: totalUnverified,

    total: totalExpected,

    recoveryDisabled:
      recoveryStillDisabled,

    durationMs: durationMs,

    groups: reports,

    results: results

  };

}


// ============================================================
// END OF SECTION 26
// ADMIN RECOVERY EMAIL SECURITY TEST
// BUU LIBRARY QUEST
// ============================================================
// ============================================================
// 27. ADMIN RECOVERY REAL EMAIL DELIVERY TEST
// BUU LIBRARY QUEST
// Version 1.0.0
// ============================================================
//
// Step 5.6
//
// TESTING ENVIRONMENT ONLY
//
// - Send one real test email per execution
// - Fixed authorized recipient
// - Recovery must remain disabled
// - Demonstration OTP only
// - No OTP persistence
// - No password modification
// - No session modification
// - No public API exposure
//
// ============================================================


// ============================================================
// 27.1 REAL EMAIL TEST SAFETY GUARD
// ============================================================

function assertAdminRecoveryEmailTestSafe_() {

  const props =
    PropertiesService.getScriptProperties();

  if (

    props.getProperty(
      "AUTH_TEST_ENVIRONMENT"
    ) !== "TESTING"

  ) {

    throw new Error(
      "SECURITY BLOCK: Testing Environment required"
    );

  }

  if (

    props.getProperty(
      "ADMIN_RECOVERY_ENABLED"
    ) !== "false"

  ) {

    throw new Error(
      "SECURITY BLOCK: Recovery must remain disabled"
    );

  }

  if (

    props.getProperty(
      "ADMIN_NEW_PASSCODE"
    ) !== null

  ) {

    throw new Error(
      "SECURITY BLOCK: Temporary password exists"
    );

  }

  const config =
    getAdminRecoveryConfig_();

  if (

    !config ||

    config.configurationValid !== true ||

    config.enabled !== false ||

    config.recipientAuthorized !== true ||

    config.email !== "buulibq@gmail.com" ||

    config.email !==
      ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL

  ) {

    throw new Error(
      "SECURITY BLOCK: Invalid recovery configuration"
    );

  }

  const assignedAdmin =
    getAuthorizedRecoveryAdmin_();

  if (

    !assignedAdmin ||

    assignedAdmin.role !== "SUPER_ADMIN" ||

    assignedAdmin.status !== "ACTIVE" ||

    !isValidRecoveryAdminId_(
      assignedAdmin.adminId
    )

  ) {

    throw new Error(
      "SECURITY BLOCK: Invalid recovery administrator"
    );

  }

  return Object.freeze({

    authorized: true,

    adminId: assignedAdmin.adminId,

    recipient: config.email

  });

}


// ============================================================
// 27.2 BUILD TEST EMAIL TRANSPORT
// ============================================================
//
// Wrap the existing Section 25 delivery service.
//
// Add TEST EMAIL labels before actual delivery.
//
// ============================================================

function createAdminRecoveryTestTransport_(
  state
) {

  return {

    getRemainingDailyQuota: function() {

      state.quotaChecks++;

      const quota =
        MailApp.getRemainingDailyQuota();

      state.quotaBefore = quota;

      return quota;

    },

    sendEmail: function(message) {

      // Recheck configuration immediately
      // before sending the test email.

      const authorization =
        assertAdminRecoveryEmailTestSafe_();

      if (

        !message ||

        message.to !==
          authorization.recipient ||

        message.to !== "buulibq@gmail.com"

      ) {

        throw new Error(
          "TEST_EMAIL_RECIPIENT_REJECTED"
        );

      }

      // Prevent more than one delivery attempt
      // during this test execution.

      if (state.sendCalls !== 0) {

        throw new Error(
          "TEST_EMAIL_DUPLICATE_BLOCKED"
        );

      }

      const testSubject =

        "[TEST EMAIL] " +

        message.subject;

      const testNotice = [

        "========================================",

        "อีเมลทดสอบระบบ BUU Library Quest",

        "TEST EMAIL — NOT A REAL PASSWORD RESET",

        "",

        "รหัสที่แสดงเป็นรหัสจำลองเท่านั้น",

        "ไม่สามารถใช้กู้คืนหรือเปลี่ยนรหัสผ่านได้",

        "ระบบ Recovery ยังไม่ได้เปิดใช้งาน",

        "========================================",

        ""

      ].join("\n");

      const testHtmlNotice = `

        <div style="
          background:#fff7ed;
          border:2px solid #f59e0b;
          border-radius:12px;
          padding:20px;
          margin:16px;
          font-family:Arial,sans-serif;
          text-align:center;
          color:#92400e;
        ">

          <h2 style="margin:0 0 12px;">
            TEST EMAIL
          </h2>

          <p>
            อีเมลทดสอบระบบ BUU Library Quest
          </p>

          <p>
            รหัสที่แสดงเป็นรหัสจำลองเท่านั้น
            ไม่สามารถใช้เปลี่ยนรหัสผ่านจริงได้
          </p>

          <p>
            ระบบ Recovery ยังไม่ได้เปิดใช้งาน
          </p>

        </div>

      `;

      const testMessage = {

        to: authorization.recipient,

        subject: testSubject,

        body:
          testNotice + message.body,

        htmlBody:
          testHtmlNotice + message.htmlBody,

        name:
          "BUU Library Quest - TEST"

      };

      state.testSubjectValid =

        testMessage.subject.startsWith(
          "[TEST EMAIL]"
        );

      state.testNoticeValid =

        testMessage.body.includes(
          "NOT A REAL PASSWORD RESET"
        ) &&

        testMessage.htmlBody.includes(
          "TEST EMAIL"
        );

      state.recipientValid =

        testMessage.to ===
          "buulibq@gmail.com";

      state.safeRecipientFields =

        !Object.prototype.hasOwnProperty.call(
          testMessage,
          "cc"
        ) &&

        !Object.prototype.hasOwnProperty.call(
          testMessage,
          "bcc"
        );

      if (

        !state.testSubjectValid ||

        !state.testNoticeValid ||

        !state.recipientValid ||

        !state.safeRecipientFields

      ) {

        throw new Error(
          "TEST_EMAIL_VALIDATION_FAILED"
        );

      }

      // Actual email delivery.

      state.sendCalls++;

      MailApp.sendEmail(testMessage);

      state.deliveryCompleted = true;

    }

  };

}


// ============================================================
// 27.3 REAL EMAIL DELIVERY TEST
// ============================================================

function testAdminRecoveryRealEmailDelivery() {

  const props =
    PropertiesService.getScriptProperties();

  const authorization =
    assertAdminRecoveryEmailTestSafe_();

  // Demonstration code only.
  // Never store or register this as a valid OTP.

  const demonstrationOtp = "012345";

  const state = {

    quotaChecks: 0,

    quotaBefore: null,

    sendCalls: 0,

    deliveryCompleted: false,

    testSubjectValid: false,

    testNoticeValid: false,

    recipientValid: false,

    safeRecipientFields: false

  };

  const before = {

    salt:
      props.getProperty("ADMIN_SALT"),

    hash:
      props.getProperty("ADMIN_PASSCODE_HASH"),

    updatedAt:
      props.getProperty(
        "ADMIN_PASSWORD_UPDATED_AT"
      ),

    sessions:
      props.getProperty(
        "ACTIVE_ADMIN_SESSIONS"
      )

  };

  let deliveryResult = null;

  let deliveryError = null;

  const startedAt = Date.now();

  console.log(
    "========================================"
  );

  console.log(
    "ADMIN RECOVERY REAL EMAIL DELIVERY TEST"
  );

  console.log(
    "========================================"
  );

  // ----------------------------------------------------------
  // EXECUTE REAL EMAIL DELIVERY
  // ----------------------------------------------------------

  try {

    const transport =
      createAdminRecoveryTestTransport_(state);

    deliveryResult =
      deliverAdminRecoveryEmail_(

        authorization,

        demonstrationOtp,

        transport

      );

  } catch (error) {

    const safeErrors = [

      "RECOVERY_EMAIL_UNAUTHORIZED",

      "RECOVERY_OTP_INVALID",

      "RECOVERY_EMAIL_TRANSPORT_INVALID",

      "RECOVERY_EMAIL_QUOTA_CHECK_FAILED",

      "RECOVERY_EMAIL_QUOTA_UNAVAILABLE",

      "RECOVERY_EMAIL_DELIVERY_FAILED"

    ];

    const message =
      String(error.message || "");

    deliveryError =

      safeErrors.includes(message)

        ? message

        : "UNEXPECTED_EMAIL_TEST_ERROR";

    console.error(
      "DELIVERY ERROR: " + deliveryError
    );

  }

  // ----------------------------------------------------------
  // VERIFY CONFIGURATION AND DELIVERY RESULT
  // ----------------------------------------------------------

  const results = {

    TestingEnvironmentConfirmed:

      props.getProperty(
        "AUTH_TEST_ENVIRONMENT"
      ) === "TESTING",

    RecoveryConfigurationAuthorized:

      authorization.authorized === true,

    AuthorizedSuperAdminConfirmed:

      isValidRecoveryAdminId_(
        authorization.adminId
      ),

    AuthorizedRecipientConfirmed:

      authorization.recipient ===
        "buulibq@gmail.com",

    DemonstrationOTPFormatValid:

      isValidAdminRecoveryOtp_(
        demonstrationOtp
      ),

    EmailQuotaCheckedOnce:

      state.quotaChecks === 1,

    EmailQuotaAvailable:

      Number.isInteger(
        state.quotaBefore
      ) &&

      state.quotaBefore >= 1,

    TestSubjectValid:

      state.testSubjectValid === true,

    TestWarningIncluded:

      state.testNoticeValid === true,

    ActualRecipientCorrect:

      state.recipientValid === true,

    NoAdditionalRecipients:

      state.safeRecipientFields === true,

    EmailDeliveryAttemptedOnce:

      state.sendCalls === 1,

    MailAppDeliveryCompleted:

      state.deliveryCompleted === true,

    DeliveryResultSuccessful:

      !!deliveryResult &&

      deliveryResult.success === true &&

      deliveryResult.sent === true,

    NoDeliveryError:

      deliveryError === null,

    DeliveryResultContainsNoSensitiveData:

      !!deliveryResult &&

      Object.keys(deliveryResult).length === 2 &&

      !JSON.stringify(deliveryResult)
        .includes(demonstrationOtp) &&

      !JSON.stringify(deliveryResult)
        .includes(authorization.recipient),

    AdminPasswordSaltUnchanged:

      props.getProperty("ADMIN_SALT") ===
        before.salt,

    AdminPasswordHashUnchanged:

      props.getProperty(
        "ADMIN_PASSCODE_HASH"
      ) === before.hash,

    PasswordUpdatedAtUnchanged:

      props.getProperty(
        "ADMIN_PASSWORD_UPDATED_AT"
      ) === before.updatedAt,

    AdminSessionsUnchanged:

      props.getProperty(
        "ACTIVE_ADMIN_SESSIONS"
      ) === before.sessions,

    TemporaryPasswordAbsent:

      props.getProperty(
        "ADMIN_NEW_PASSCODE"
      ) === null,

    RecoveryRemainsDisabled:

      props.getProperty(
        "ADMIN_RECOVERY_ENABLED"
      ) === "false"

  };

  // ----------------------------------------------------------
  // PRINT TEST SUMMARY
  // ----------------------------------------------------------

  let passed = 0;

  let failed = 0;

  Object.keys(results).forEach(name => {

    if (results[name] === true) {

      passed++;

      console.log(
        "PASS: " + name
      );

    } else {

      failed++;

      console.error(
        "FAIL: " + name
      );

    }

  });

  const total =
    Object.keys(results).length;

  const success =
    failed === 0;

  const durationMs =
    Date.now() - startedAt;

  console.log(
    "========================================"
  );

  console.log(
    "REAL EMAIL DELIVERY SUMMARY"
  );

  console.log(
    "========================================"
  );

  console.log(
    "PASSED: " + passed
  );

  console.log(
    "FAILED: " + failed
  );

  console.log(
    "TOTAL: " + total
  );

  console.log(
    "EMAIL SEND CALLS: " +
    state.sendCalls
  );

  console.log(
    "MAILAPP COMPLETED: " +
    state.deliveryCompleted
  );

  console.log(
    "RECOVERY DISABLED: " +
    results.RecoveryRemainsDisabled
  );

  console.log(
    "INBOX VERIFICATION: PENDING"
  );

  console.log(
    "DURATION: " + durationMs + " ms"
  );

  console.log(
    "========================================"
  );

  if (success) {

    console.log(
      "SUCCESS: All automated checks passed."
    );

    console.log(
      "NEXT: Verify test email in recipient inbox."
    );

  } else {

    console.error(
      "FAILED: Real email delivery test."
    );

  }

  return {

    success: success,

    passed: passed,

    failed: failed,

    total: total,

    emailSent:
      state.deliveryCompleted,

    inboxVerified: false,

    recoveryDisabled:
      results.RecoveryRemainsDisabled,

    durationMs: durationMs,

    results: results

  };

}


// ============================================================
// END OF SECTION 27
// ADMIN RECOVERY REAL EMAIL DELIVERY TEST
// BUU LIBRARY QUEST
// ============================================================

// ============================================================
// 28. ADMIN RECOVERY EMAIL REGRESSION TEST
// BUU LIBRARY QUEST
// Version 1.0.0
// ============================================================
//
// Step 5.7
//
// A. Recovery Configuration         26
// B. Recovery Validation            30
// C. Email Delivery Service         36
// D. Email Security                 90
// E. Additional API Protection      20
// F. Configuration Integrity        10
//
// TOTAL: 212 TEST CASES
//
// No actual email delivery.
// No password reset.
// No session creation.
// No Script Properties modification.
//
// ============================================================


// ============================================================
// 28.1 REGRESSION ENVIRONMENT GUARD
// ============================================================

function assertRecoveryRegressionSafe_() {

  const props =
    PropertiesService.getScriptProperties();

  if (

    props.getProperty(
      "AUTH_TEST_ENVIRONMENT"
    ) !== "TESTING"

  ) {

    throw new Error(
      "SECURITY BLOCK: Testing Environment required"
    );

  }

  if (

    props.getProperty(
      "ADMIN_RECOVERY_ENABLED"
    ) !== "false"

  ) {

    throw new Error(
      "SECURITY BLOCK: Recovery must remain disabled"
    );

  }

  if (

    props.getProperty(
      "ADMIN_NEW_PASSCODE"
    ) !== null

  ) {

    throw new Error(
      "SECURITY BLOCK: Temporary password exists"
    );

  }

  const config =
    getAdminRecoveryConfig_();

  if (

    !config ||

    config.configurationValid !== true ||

    config.enabled !== false ||

    config.recipientAuthorized !== true ||

    config.email !== "buulibq@gmail.com"

  ) {

    throw new Error(
      "SECURITY BLOCK: Invalid recovery configuration"
    );

  }

  const assignedAdmin =
    getAuthorizedRecoveryAdmin_();

  if (

    !assignedAdmin ||

    assignedAdmin.role !== "SUPER_ADMIN" ||

    assignedAdmin.status !== "ACTIVE"

  ) {

    throw new Error(
      "SECURITY BLOCK: Invalid recovery administrator"
    );

  }

  const salt =
    props.getProperty("ADMIN_SALT");

  const hash =
    props.getProperty("ADMIN_PASSCODE_HASH");

  if (

    !salt ||

    !hash ||

    !/^[a-f0-9]{64}$/i.test(hash)

  ) {

    throw new Error(
      "SECURITY BLOCK: Invalid password configuration"
    );

  }

  return true;

}


// ============================================================
// 28.2 CAPTURE SECURITY CONFIGURATION
// ============================================================
//
// Never log or return this snapshot through Public API.
//
// ============================================================

function captureRecoveryRegressionSnapshot_() {

  const props =
    PropertiesService.getScriptProperties();

  return Object.freeze({

    environment:
      props.getProperty(
        "AUTH_TEST_ENVIRONMENT"
      ),

    recoveryEnabled:
      props.getProperty(
        "ADMIN_RECOVERY_ENABLED"
      ),

    recoveryEmail:
      props.getProperty(
        "ADMIN_RECOVERY_EMAIL"
      ),

    recoveryAdminId:
      props.getProperty(
        "ADMIN_RECOVERY_ADMIN_ID"
      ),

    recoveryUpdatedAt:
      props.getProperty(
        "ADMIN_RECOVERY_UPDATED_AT"
      ),

    passwordSalt:
      props.getProperty(
        "ADMIN_SALT"
      ),

    passwordHash:
      props.getProperty(
        "ADMIN_PASSCODE_HASH"
      ),

    passwordUpdatedAt:
      props.getProperty(
        "ADMIN_PASSWORD_UPDATED_AT"
      ),

    activeSessions:
      props.getProperty(
        "ACTIVE_ADMIN_SESSIONS"
      ),

    temporaryPassword:
      props.getProperty(
        "ADMIN_NEW_PASSCODE"
      )

  });

}


// ============================================================
// 28.3 CONFIGURATION INTEGRITY CHECK
// ============================================================

function checkRecoveryRegressionIntegrity_(
  before
) {

  const after =
    captureRecoveryRegressionSnapshot_();

  return {

    TestingEnvironmentUnchanged:

      after.environment ===
        before.environment &&

      after.environment === "TESTING",

    RecoveryRemainsDisabled:

      after.recoveryEnabled ===
        before.recoveryEnabled &&

      after.recoveryEnabled === "false",

    RecoveryEmailUnchanged:

      after.recoveryEmail ===
        before.recoveryEmail &&

      after.recoveryEmail ===
        "buulibq@gmail.com",

    RecoveryAdminIdUnchanged:

      after.recoveryAdminId ===
        before.recoveryAdminId,

    RecoveryUpdatedAtUnchanged:

      after.recoveryUpdatedAt ===
        before.recoveryUpdatedAt,

    PasswordSaltUnchanged:

      after.passwordSalt ===
        before.passwordSalt,

    PasswordHashUnchanged:

      after.passwordHash ===
        before.passwordHash,

    PasswordUpdatedAtUnchanged:

      after.passwordUpdatedAt ===
        before.passwordUpdatedAt,

    ActiveSessionsUnchanged:

      after.activeSessions ===
        before.activeSessions,

    TemporaryPasswordAbsent:

      before.temporaryPassword === null &&

      after.temporaryPassword === null

  };

}


// ============================================================
// 28.4 ADDITIONAL API EXPOSURE PROTECTION
// ============================================================
//
// Protect the real email test and regression entry points.
//
// 4 functions x 5 checks = 20 test cases.
//
// ============================================================

function testRecoveryAdditionalAPIProtection_() {

  assertRecoveryRegressionSafe_();

  const actions = [

    "assertAdminRecoveryEmailTestSafe_",

    "createAdminRecoveryTestTransport_",

    "testAdminRecoveryRealEmailDelivery",

    "testAdminRecoveryEmailRegression"

  ];

  const adminActions =
    questAdminActions_();

  const playerActions =
    questPlayerActions_();

  const routerSource =
    routeAction.toString();

  const checks = {};

  let expectedAuthError = null;

  try {

    checkAdminPermission("", "ADMIN");

  } catch (error) {

    expectedAuthError =
      String(error.message || "");

  }

  const authGuardValid =

    typeof expectedAuthError === "string" &&

    expectedAuthError.length > 0 &&

    /session|token|unauthorized|forbidden|permission|สิทธิ์|เข้าสู่ระบบ|เซสชัน|หมดอายุ/i
      .test(expectedAuthError);

  actions.forEach(action => {

    const adminBlocked =
      !adminActions.has(action);

    const playerBlocked =
      !playerActions.has(action);

    checks[
      action + "_AdminAllowlistBlocked"
    ] = adminBlocked;

    checks[
      action + "_PlayerAllowlistBlocked"
    ] = playerBlocked;

    checks[
      action + "_GETBlocked"
    ] = false;

    checks[
      action + "_POSTBlocked"
    ] = false;

    checks[
      action + "_RouterBlocked"
    ] = false;

    // Do not call any unexpected exposed action.

    if (

      !adminBlocked ||

      !playerBlocked ||

      routerSource.includes(action) ||

      !authGuardValid

    ) {

      return;

    }

    // GET API

    try {

      const response = doGet({

        parameter: {

          action: action

        }

      });

      const result =
        JSON.parse(response.getContent());

      checks[
        action + "_GETBlocked"
      ] =

        result.success === false &&

        result.message ===
          "Unknown API action";

    } catch (error) {

      checks[
        action + "_GETBlocked"
      ] = false;

    }

    // POST API

    try {

      const response = doPost({

        postData: {

          contents: JSON.stringify({

            action: action,

            payload: {}

          })

        }

      });

      const result =
        JSON.parse(response.getContent());

      checks[
        action + "_POSTBlocked"
      ] =

        result.success === false &&

        result.message ===
          "Unknown or disabled API action";

    } catch (error) {

      checks[
        action + "_POSTBlocked"
      ] = false;

    }

    // DIRECT ROUTER

    if (

      !checks[action + "_GETBlocked"] ||

      !checks[action + "_POSTBlocked"]

    ) {

      return;

    }

    try {

      routeAction(action, "", {});

    } catch (error) {

      checks[
        action + "_RouterBlocked"
      ] =

        String(error.message || "") ===
          expectedAuthError;

    }

  });

  return checks;

}


// ============================================================
// 28.5 NORMALIZE REGRESSION TEST RESULT
// ============================================================
//
// Validate actual boolean checks.
// Never assume that a test passed from its name.
//
// ============================================================

function normalizeRecoveryRegressionResult_(
  result,
  expected
) {

  if (

    !result ||

    typeof result !== "object"

  ) {

    throw new Error(
      "INVALID_REGRESSION_RESULT"
    );

  }

  const checks =

    result.checks ||

    result.results ||

    result;

  if (

    !checks ||

    typeof checks !== "object" ||

    Array.isArray(checks)

  ) {

    throw new Error(
      "INVALID_REGRESSION_CHECKS"
    );

  }

  const names =
    Object.keys(checks);

  if (

    names.length !== expected ||

    !names.every(name =>

      typeof checks[name] === "boolean"

    )

  ) {

    throw new Error(
      "REGRESSION_CHECK_COUNT_MISMATCH"
    );

  }

  const passed = names.filter(

    name => checks[name] === true

  ).length;

  const failed =
    expected - passed;

  const success =
    failed === 0;

  if (

    result.passed !== undefined &&

    result.passed !== passed

  ) {

    throw new Error(
      "REGRESSION_PASSED_COUNT_MISMATCH"
    );

  }

  if (

    result.failed !== undefined &&

    result.failed !== failed

  ) {

    throw new Error(
      "REGRESSION_FAILED_COUNT_MISMATCH"
    );

  }

  if (

    result.missing !== undefined &&

    result.missing !== failed

  ) {

    throw new Error(
      "REGRESSION_MISSING_COUNT_MISMATCH"
    );

  }

  if (

    result.total !== undefined &&

    result.total !== expected

  ) {

    throw new Error(
      "REGRESSION_TOTAL_COUNT_MISMATCH"
    );

  }

  if (

    result.unverified !== undefined &&

    result.unverified !== 0

  ) {

    throw new Error(
      "REGRESSION_UNVERIFIED_CHECKS"
    );

  }

  if (

    result.success !== undefined &&

    result.success !== success

  ) {

    throw new Error(
      "REGRESSION_STATUS_MISMATCH"
    );

  }

  return {

    success: success,

    passed: passed,

    failed: failed,

    total: expected,

    checks: checks

  };

}


// ============================================================
// 28.6 MAIN RECOVERY EMAIL REGRESSION TEST
// ============================================================

function testAdminRecoveryEmailRegression() {

  assertRecoveryRegressionSafe_();

  const before =
    captureRecoveryRegressionSnapshot_();

  const startedAt =
    Date.now();

  // Resolve the configuration test function.
  // Support known naming variants without executing
  // any unrelated function.

  let configurationTest = null;

  if (

    typeof testAdminRecoveryConfiguration
      === "function"

  ) {

    configurationTest =
      testAdminRecoveryConfiguration;

  } else if (

    typeof testAdminRecoveryConfig
      === "function"

  ) {

    configurationTest =
      testAdminRecoveryConfig;

  }

  if (!configurationTest) {

    throw new Error(
      "TEST SETUP FAILED: Section 23 configuration test not found"
    );

  }

  const suites = [

    {

      name: "A_RECOVERY_CONFIGURATION",

      expected: 26,

      run: configurationTest

    },

    {

      name: "B_RECOVERY_VALIDATION",

      expected: 30,

      run: testAdminRecoveryValidation

    },

    {

      name: "C_EMAIL_DELIVERY_SERVICE",

      expected: 36,

      run: testAdminRecoveryEmailService

    },

    {

      name: "D_EMAIL_SECURITY",

      expected: 90,

      run: testAdminRecoveryEmailSecurity

    },

    {

      name: "E_ADDITIONAL_API_PROTECTION",

      expected: 20,

      run: testRecoveryAdditionalAPIProtection_

    },

    {

      name: "F_CONFIGURATION_INTEGRITY",

      expected: 10,

      run: function() {

        return checkRecoveryRegressionIntegrity_(
          before
        );

      }

    }

  ];

  const reports = [];

  const results = {};

  let totalPassed = 0;

  let totalFailed = 0;

  let totalUnverified = 0;

  let aborted = false;

  let safetyViolation = false;

  console.log(
    "========================================"
  );

  console.log(
    "ADMIN RECOVERY EMAIL REGRESSION TEST"
  );

  console.log(
    "========================================"
  );

  // ----------------------------------------------------------
  // EXECUTE REGRESSION SUITES
  // ----------------------------------------------------------

  suites.forEach(suite => {

    // Stop before starting another suite if
    // execution time is approaching the limit.

    if (Date.now() - startedAt > 240000) {

      aborted = true;

    }

    if (aborted) {

      totalUnverified += suite.expected;

      reports.push({

        name: suite.name,

        passed: 0,

        failed: 0,

        unverified: suite.expected,

        total: suite.expected,

        success: false

      });

      console.warn(
        "SKIPPED: " + suite.name
      );

      return;

    }

    console.log(
      "----------------------------------------"
    );

    console.log(
      "SUITE: " + suite.name
    );

    console.log(
      "----------------------------------------"
    );

    let report;

    try {

      assertRecoveryRegressionSafe_();

      const rawResult =
        suite.run();

      report =
        normalizeRecoveryRegressionResult_(

          rawResult,

          suite.expected

        );

    } catch (error) {

      totalUnverified += suite.expected;

      aborted = true;

      reports.push({

        name: suite.name,

        passed: 0,

        failed: 0,

        unverified: suite.expected,

        total: suite.expected,

        success: false

      });

      console.error(
        "SUITE ERROR: " + suite.name
      );

      const safeErrors = [

        "INVALID_REGRESSION_RESULT",

        "INVALID_REGRESSION_CHECKS",

        "REGRESSION_CHECK_COUNT_MISMATCH",

        "REGRESSION_PASSED_COUNT_MISMATCH",

        "REGRESSION_FAILED_COUNT_MISMATCH",

        "REGRESSION_MISSING_COUNT_MISMATCH",

        "REGRESSION_TOTAL_COUNT_MISMATCH",

        "REGRESSION_UNVERIFIED_CHECKS",

        "REGRESSION_STATUS_MISMATCH"

      ];

      const errorMessage =
        String(error.message || "");

      if (safeErrors.includes(errorMessage)) {

        console.error(
          "REASON: " + errorMessage
        );

      }

      return;

    }

    // Record individual boolean results.

    Object.keys(report.checks).forEach(name => {

      results[
        suite.name + "_" + name
      ] = report.checks[name];

      if (report.checks[name] === false) {

        console.error(
          "FAIL: " + name
        );

      }

    });

    totalPassed += report.passed;

    totalFailed += report.failed;

    reports.push({

      name: suite.name,

      passed: report.passed,

      failed: report.failed,

      unverified: 0,

      total: suite.expected,

      success: report.success

    });

    console.log(

      "SUITE RESULT: " +

      report.passed + "/" +

      suite.expected

    );

    // Verify that no security configuration
    // changed during the test suite.

    const integrity =
      checkRecoveryRegressionIntegrity_(before);

    const integrityValid =
      Object.values(integrity).every(

        value => value === true

      );

    if (!integrityValid) {

      safetyViolation = true;

      aborted = true;

      Object.keys(integrity).forEach(name => {

        if (integrity[name] !== true) {

          console.error(
            "INTEGRITY FAIL: " + name
          );

        }

      });

    }

    if (!report.success) {

      aborted = true;

    }

  });

  // ----------------------------------------------------------
  // FINAL INTEGRITY VERIFICATION
  // ----------------------------------------------------------

  const finalIntegrity =
    checkRecoveryRegressionIntegrity_(before);

  const finalIntegrityValid =
    Object.values(finalIntegrity).every(

      value => value === true

    );

  if (!finalIntegrityValid) {

    safetyViolation = true;

  }

  const totalExpected =
    suites.reduce(

      (sum, suite) =>
        sum + suite.expected,

      0

    );

  const suitesPassed =
    reports.filter(

      report => report.success

    ).length;

  const success =

    !aborted &&

    !safetyViolation &&

    finalIntegrityValid &&

    totalPassed === totalExpected &&

    totalFailed === 0 &&

    totalUnverified === 0 &&

    suitesPassed === suites.length;

  const durationMs =
    Date.now() - startedAt;

  // ----------------------------------------------------------
  // FINAL REGRESSION SUMMARY
  // ----------------------------------------------------------

  console.log(
    "========================================"
  );

  console.log(
    "RECOVERY EMAIL REGRESSION SUMMARY"
  );

  console.log(
    "========================================"
  );

  reports.forEach(report => {

    console.log(

      report.name + ": " +

      report.passed + "/" +

      report.total

    );

  });

  console.log(
    "----------------------------------------"
  );

  console.log(
    "PASSED: " + totalPassed
  );

  console.log(
    "FAILED: " + totalFailed
  );

  console.log(
    "UNVERIFIED: " + totalUnverified
  );

  console.log(
    "TOTAL: " + totalExpected
  );

  console.log(

    "SUITES PASSED: " +

    suitesPassed + "/" +

    suites.length

  );

  console.log(

    "CONFIGURATION INTEGRITY: " +

    finalIntegrityValid

  );

  console.log(

    "RECOVERY DISABLED: " +

    finalIntegrity.RecoveryRemainsDisabled

  );

  console.log(

    "SAFETY VIOLATION: " +

    safetyViolation

  );

  console.log(

    "DURATION: " +

    durationMs +

    " ms"

  );

  console.log(
    "========================================"
  );

  if (success) {

    console.log(
      "SUCCESS: All recovery email regression checks passed."
    );

  } else {

    console.error(
      "FAILED: Recovery email regression test."
    );

  }

  return {

    success: success,

    passed: totalPassed,

    failed: totalFailed,

    unverified: totalUnverified,

    total: totalExpected,

    suitesPassed: suitesPassed,

    safetyViolation: safetyViolation,

    configurationIntegrity:
      finalIntegrityValid,

    recoveryDisabled:
      finalIntegrity.RecoveryRemainsDisabled,

    durationMs: durationMs,

    suites: reports,

    results: results

  };

}


// ============================================================
// END OF SECTION 28
// ADMIN RECOVERY EMAIL REGRESSION TEST
// BUU LIBRARY QUEST
// ============================================================

/* ============================================================
 * 29. ADMIN RECOVERY SECURE OTP GENERATION
 * BUU LIBRARY QUEST
 * Version 1.0.0
 * ============================================================
 *
 * Step 6.2 - Secure OTP Generation
 *
 * Security:
 * - HMAC-SHA256 based generation
 * - Externally provisioned 256-bit secret
 * - Unique generation context
 * - Rejection sampling
 * - No Math.random()
 * - No OTP logging
 * - No public API exposure
 * - Fail closed
 *
 * Scope:
 * - OTP generation only
 * - No OTP persistence
 * - No email delivery
 * - No password modification
 * - No session modification
 *
 * ============================================================ */


// ============================================================
// 29.1 OTP GENERATION POLICY
// ============================================================

const ADMIN_RECOVERY_OTP_GENERATION_POLICY_ =
  Object.freeze({

    SECRET_PROPERTY:
      "ADMIN_RECOVERY_OTP_SECRET",

    SECRET_HEX_LENGTH:
      64,

    OTP_SPACE:
      1000000,

    UINT32_SPACE:
      4294967296,

    ACCEPTANCE_LIMIT:
      4294000000,

    MAX_HMAC_ROUNDS:
      16,

    DOMAIN:
      "BUULIBQ:ADMIN_RECOVERY:OTP_GENERATION:V1"

  });


// ============================================================
// 29.2 VALIDATE OTP SECRET
// ============================================================
//
// Validates encoding and length only.
// Does not certify the entropy of the supplied secret.
//
// ============================================================

function isValidAdminRecoveryOtpSecret_(secret) {

  return (

    typeof secret === "string" &&

    secret.length ===
      ADMIN_RECOVERY_OTP_GENERATION_POLICY_
        .SECRET_HEX_LENGTH &&

    /^[a-fA-F0-9]{64}$/.test(secret) &&

    !/^([a-fA-F0-9])\1{63}$/i.test(secret)

  );

}


// ============================================================
// 29.3 GET OTP GENERATION SECRET
// ============================================================
//
// Read-only.
// No automatic secret creation.
// Never log or return through Public API.
//
// ============================================================

function getAdminRecoveryOtpSecret_() {

  const props =
    PropertiesService.getScriptProperties();

  const secret = props.getProperty(

    ADMIN_RECOVERY_OTP_GENERATION_POLICY_
      .SECRET_PROPERTY

  );

  if (!isValidAdminRecoveryOtpSecret_(secret)) {

    throw new Error(
      "RECOVERY_OTP_SECRET_INVALID"
    );

  }

  return secret.toLowerCase();

}


// ============================================================
// 29.4 CONVERT SIGNED BYTES TO UINT32
// ============================================================
//
// Apps Script digest bytes may be signed (-128 to 127).
// Convert them to unsigned bytes before arithmetic.
//
// ============================================================

function adminRecoveryBytesToUint32_(
  bytes,
  offset
) {

  if (

    !Array.isArray(bytes) ||

    !Number.isInteger(offset) ||

    offset < 0 ||

    offset + 4 > bytes.length

  ) {

    throw new Error(
      "RECOVERY_OTP_BYTES_INVALID"
    );

  }

  let value = 0;

  for (let i = 0; i < 4; i++) {

    const byte = bytes[offset + i];

    if (

      !Number.isInteger(byte) ||

      byte < -128 ||

      byte > 255

    ) {

      throw new Error(
        "RECOVERY_OTP_BYTES_INVALID"
      );

    }

    value =
      value * 256 + (byte & 255);

  }

  return value;

}


// ============================================================
// 29.5 CONVERT UINT32 TO UNBIASED OTP
// ============================================================
//
// Reject values outside the acceptance range.
//
// 2^32 = 4,294,967,296
//
// Largest multiple of 1,000,000 below 2^32:
// 4,294,000,000
//
// ============================================================

function adminRecoveryUint32ToOtp_(value) {

  const policy =
    ADMIN_RECOVERY_OTP_GENERATION_POLICY_;

  if (

    !Number.isInteger(value) ||

    value < 0 ||

    value >= policy.UINT32_SPACE

  ) {

    throw new Error(
      "RECOVERY_OTP_NUMBER_INVALID"
    );

  }

  if (value >= policy.ACCEPTANCE_LIMIT) {

    return null;

  }

  const otp = String(

    value % policy.OTP_SPACE

  ).padStart(

    ADMIN_RECOVERY_POLICY_.OTP_LENGTH,

    "0"

  );

  if (!isValidAdminRecoveryOtp_(otp)) {

    throw new Error(
      "RECOVERY_OTP_GENERATION_FAILED"
    );

  }

  return otp;

}


// ============================================================
// 29.6 BUILD UNIQUE GENERATION CONTEXT
// ============================================================
//
// UUIDs are used for context uniqueness.
// They are not the sole source of secrecy.
//
// ============================================================

function createAdminRecoveryOtpContext_() {

  return [

    Utilities.getUuid(),

    Utilities.getUuid(),

    String(Date.now())

  ].join(":");

}


// ============================================================
// 29.7 COMPUTE OTP GENERATION HMAC
// ============================================================
//
// Domain separation prevents reuse of the same HMAC
// message format for future OTP verification.
//
// ============================================================

function computeAdminRecoveryOtpGenerationHmac_(
  secret,
  context,
  counter
) {

  if (!isValidAdminRecoveryOtpSecret_(secret)) {

    throw new Error(
      "RECOVERY_OTP_SECRET_INVALID"
    );

  }

  if (

    typeof context !== "string" ||

    context.length === 0 ||

    context.length > 512

  ) {

    throw new Error(
      "RECOVERY_OTP_CONTEXT_INVALID"
    );

  }

  if (

    !Number.isInteger(counter) ||

    counter < 0 ||

    counter >=
      ADMIN_RECOVERY_OTP_GENERATION_POLICY_
        .MAX_HMAC_ROUNDS

  ) {

    throw new Error(
      "RECOVERY_OTP_COUNTER_INVALID"
    );

  }

  const message = JSON.stringify([

    ADMIN_RECOVERY_OTP_GENERATION_POLICY_
      .DOMAIN,

    context,

    counter

  ]);

  let signature;

  try {

    signature =
      Utilities.computeHmacSha256Signature(

        message,

        secret.toLowerCase(),

        Utilities.Charset.UTF_8

      );

  } catch (error) {

    throw new Error(
      "RECOVERY_OTP_HMAC_FAILED"
    );

  }

  if (

    !Array.isArray(signature) ||

    signature.length !== 32

  ) {

    throw new Error(
      "RECOVERY_OTP_HMAC_FAILED"
    );

  }

  return signature;

}


// ============================================================
// 29.8 DERIVE OTP FROM SECRET AND CONTEXT
// ============================================================
//
// Internal deterministic generation primitive.
//
// The same secret and context produce the same OTP.
// Production must supply a fresh server-generated context.
//
// ============================================================

function deriveAdminRecoveryOtp_(
  secret,
  context
) {

  const policy =
    ADMIN_RECOVERY_OTP_GENERATION_POLICY_;

  for (

    let counter = 0;

    counter < policy.MAX_HMAC_ROUNDS;

    counter++

  ) {

    const signature =
      computeAdminRecoveryOtpGenerationHmac_(

        secret,

        context,

        counter

      );

    for (

      let offset = 0;

      offset + 4 <= signature.length;

      offset += 4

    ) {

      const value =
        adminRecoveryBytesToUint32_(

          signature,

          offset

        );

      const otp =
        adminRecoveryUint32ToOtp_(value);

      if (otp !== null) {

        return otp;

      }

    }

  }

  throw new Error(
    "RECOVERY_OTP_GENERATION_FAILED"
  );

}


// ============================================================
// 29.9 PRODUCTION OTP GENERATOR
// ============================================================
//
// Internal server-side function only.
//
// Recovery must be enabled and authorized.
// Secret must already be provisioned.
//
// Future OTP request handler must enforce:
// - Script Lock
// - Rate limiting
// - Resend cooldown
// - OTP persistence
// - OTP expiration
// - Request lifecycle
//
// Never expose this function through Public API.
//
// ============================================================

function generateAdminRecoveryOtp_() {

  assertAdminRecoveryAuthorized_();

  const secret =
    getAdminRecoveryOtpSecret_();

  const context =
    createAdminRecoveryOtpContext_();

  const otp =
    deriveAdminRecoveryOtp_(

      secret,

      context

    );

  if (!isValidAdminRecoveryOtp_(otp)) {

    throw new Error(
      "RECOVERY_OTP_GENERATION_FAILED"
    );

  }

  return otp;

}


// ============================================================
// 29.10 SECURE OTP GENERATION TEST
// ============================================================
//
// Testing Environment only.
//
// Uses synthetic secrets.
// Does not create production secrets.
// Does not send email.
// Does not modify Script Properties.
// Does not create sessions.
// Does not modify passwords.
// Does not log generated OTP values.
//
// ============================================================

function testAdminRecoveryOtpGeneration() {

  // ----------------------------------------------------------
  // 1. ENVIRONMENT GUARD
  // ----------------------------------------------------------

  assertRecoveryRegressionSafe_();

  const props =
    PropertiesService.getScriptProperties();

  const before =
    captureRecoveryRegressionSnapshot_();

  const secretBefore =
    props.getProperty(
      "ADMIN_RECOVERY_OTP_SECRET"
    );

  const otpStateBefore =
    props.getProperty(
      "ADMIN_RECOVERY_OTP_STATE"
    );

  const rateLimitBefore =
    props.getProperty(
      "ADMIN_RECOVERY_RATE_LIMIT"
    );

  const sessionsBefore =
    props.getProperty(
      "ACTIVE_ADMIN_SESSIONS"
    );


  // ----------------------------------------------------------
  // 2. SYNTHETIC TEST DATA
  // ----------------------------------------------------------

  // Public test fixture only.
  // NEVER use as a production secret.

  const testSecret =

    "0123456789abcdef" +
    "0123456789abcdef" +
    "0123456789abcdef" +
    "0123456789abcdef";

  const testContext =
    "BUULIBQ_TEST_CONTEXT_V1";

  const policy =
    ADMIN_RECOVERY_OTP_GENERATION_POLICY_;


  // ----------------------------------------------------------
  // 3. ERROR ASSERTION HELPER
  // ----------------------------------------------------------

  function expectError(callback, expected) {

    try {

      callback();

      return false;

    } catch (error) {

      return String(error.message || "") ===
        expected;

    }

  }


  // ----------------------------------------------------------
  // 4. HMAC TESTS
  // ----------------------------------------------------------

  const signatureA =
    computeAdminRecoveryOtpGenerationHmac_(

      testSecret,

      testContext,

      0

    );

  const signatureB =
    computeAdminRecoveryOtpGenerationHmac_(

      testSecret,

      testContext,

      0

    );

  const signatureC =
    computeAdminRecoveryOtpGenerationHmac_(

      testSecret,

      testContext,

      1

    );

  const signatureD =
    computeAdminRecoveryOtpGenerationHmac_(

      testSecret,

      testContext + "_OTHER",

      0

    );

  const signatureE =
    computeAdminRecoveryOtpGenerationHmac_(

      "ab".repeat(32),

      testContext,

      0

    );


  // ----------------------------------------------------------
  // 5. OTP GENERATION TESTS
  // ----------------------------------------------------------

  const otpA =
    deriveAdminRecoveryOtp_(

      testSecret,

      testContext

    );

  const otpB =
    deriveAdminRecoveryOtp_(

      testSecret,

      testContext

    );

  const generatedOtps = [];

  const generatedContexts = [];

  const sampleSize = 100;

  for (let i = 0; i < sampleSize; i++) {

    const context =
      createAdminRecoveryOtpContext_();

    generatedContexts.push(context);

    generatedOtps.push(

      deriveAdminRecoveryOtp_(

        testSecret,

        context

      )

    );

  }

  const uniqueContexts =
    new Set(generatedContexts);

  const uniqueOtps =
    new Set(generatedOtps);


  // ----------------------------------------------------------
  // 6. PRODUCTION GUARD TEST
  // ----------------------------------------------------------

  const disabledProductionRejected =
    expectError(

      function() {

        generateAdminRecoveryOtp_();

      },

      "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน"

    );


  // ----------------------------------------------------------
  // 7. INTEGRITY TEST
  // ----------------------------------------------------------

  const integrity =
    checkRecoveryRegressionIntegrity_(before);

  const configurationUnchanged =
    Object.keys(integrity).every(

      key => integrity[key] === true

    );


  // ----------------------------------------------------------
  // 8. TEST RESULTS
  // ----------------------------------------------------------

  const results = {

    // GROUP A - POLICY (5)

    OTPPolicyLengthValid:

      ADMIN_RECOVERY_POLICY_.OTP_LENGTH === 6,

    OTPPolicySpaceValid:

      policy.OTP_SPACE === 1000000,

    Uint32SpaceValid:

      policy.UINT32_SPACE === 4294967296,

    AcceptanceLimitValid:

      policy.ACCEPTANCE_LIMIT ===

        Math.floor(

          policy.UINT32_SPACE /
          policy.OTP_SPACE

        ) * policy.OTP_SPACE,

    GenerationPolicyImmutable:

      Object.isFrozen(policy),


    // GROUP B - SECRET VALIDATION (8)

    ValidSecretAccepted:

      isValidAdminRecoveryOtpSecret_(
        testSecret
      ),

    UppercaseSecretAccepted:

      isValidAdminRecoveryOtpSecret_(
        testSecret.toUpperCase()
      ),

    MissingSecretRejected:

      !isValidAdminRecoveryOtpSecret_(null),

    EmptySecretRejected:

      !isValidAdminRecoveryOtpSecret_(""),

    ShortSecretRejected:

      !isValidAdminRecoveryOtpSecret_(
        "ab".repeat(31)
      ),

    LongSecretRejected:

      !isValidAdminRecoveryOtpSecret_(
        "ab".repeat(33)
      ),

    InvalidHexSecretRejected:

      !isValidAdminRecoveryOtpSecret_(
        "zz".repeat(32)
      ),

    RepeatedCharacterSecretRejected:

      !isValidAdminRecoveryOtpSecret_(
        "0".repeat(64)
      ),


    // GROUP C - BYTE CONVERSION (6)

    ZeroBytesConverted:

      adminRecoveryBytesToUint32_(
        [0, 0, 0, 0], 0
      ) === 0,

    PositiveBytesConverted:

      adminRecoveryBytesToUint32_(
        [0, 0, 0, 1], 0
      ) === 1,

    SignedBytesConverted:

      adminRecoveryBytesToUint32_(
        [-1, -1, -1, -1], 0
      ) === 4294967295,

    BigEndianConversionValid:

      adminRecoveryBytesToUint32_(
        [1, 2, 3, 4], 0
      ) === 16909060,

    InvalidByteRejected:

      expectError(

        () => adminRecoveryBytesToUint32_(
          [0, 0, 0, 256], 0
        ),

        "RECOVERY_OTP_BYTES_INVALID"

      ),

    InvalidOffsetRejected:

      expectError(

        () => adminRecoveryBytesToUint32_(
          [0, 0, 0, 0], 1
        ),

        "RECOVERY_OTP_BYTES_INVALID"

      ),


    // GROUP D - REJECTION SAMPLING (9)

    ZeroOTPValid:

      adminRecoveryUint32ToOtp_(0) ===
        "000000",

    LeadingZeroOTPValid:

      adminRecoveryUint32ToOtp_(123) ===
        "000123",

    MaximumOTPValid:

      adminRecoveryUint32ToOtp_(999999) ===
        "999999",

    ModuloBoundaryValid:

      adminRecoveryUint32ToOtp_(1000000) ===
        "000000",

    HighestAcceptedValueValid:

      adminRecoveryUint32ToOtp_(4293999999)
        === "999999",

    RejectionBoundaryValid:

      adminRecoveryUint32ToOtp_(4294000000)
        === null,

    MaximumUint32Rejected:

      adminRecoveryUint32ToOtp_(4294967295)
        === null,

    NegativeNumberRejected:

      expectError(

        () => adminRecoveryUint32ToOtp_(-1),

        "RECOVERY_OTP_NUMBER_INVALID"

      ),

    FractionalNumberRejected:

      expectError(

        () => adminRecoveryUint32ToOtp_(1.5),

        "RECOVERY_OTP_NUMBER_INVALID"

      ),


    // GROUP E - HMAC SECURITY (9)

    HmacLengthValid:

      signatureA.length === 32,

    HmacDeterministic:

      JSON.stringify(signatureA) ===
        JSON.stringify(signatureB),

    CounterChangesHmac:

      JSON.stringify(signatureA) !==
        JSON.stringify(signatureC),

    ContextChangesHmac:

      JSON.stringify(signatureA) !==
        JSON.stringify(signatureD),

    SecretChangesHmac:

      JSON.stringify(signatureA) !==
        JSON.stringify(signatureE),

    InvalidSecretHmacRejected:

      expectError(

        () =>
          computeAdminRecoveryOtpGenerationHmac_(

            "invalid-secret",

            testContext,

            0

          ),

        "RECOVERY_OTP_SECRET_INVALID"

      ),

    EmptyContextRejected:

      expectError(

        () =>
          computeAdminRecoveryOtpGenerationHmac_(

            testSecret,

            "",

            0

          ),

        "RECOVERY_OTP_CONTEXT_INVALID"

      ),

    OversizedContextRejected:

      expectError(

        () =>
          computeAdminRecoveryOtpGenerationHmac_(

            testSecret,

            "x".repeat(513),

            0

          ),

        "RECOVERY_OTP_CONTEXT_INVALID"

      ),

    InvalidCounterRejected:

      expectError(

        () =>
          computeAdminRecoveryOtpGenerationHmac_(

            testSecret,

            testContext,

            policy.MAX_HMAC_ROUNDS

          ),

        "RECOVERY_OTP_COUNTER_INVALID"

      ),


    // GROUP F - OTP GENERATION (7)

    GeneratedOTPFormatValid:

      isValidAdminRecoveryOtp_(otpA),

    GeneratedOTPTypeValid:

      typeof otpA === "string",

    GeneratedOTPLengthValid:

      otpA.length === 6,

    SameContextDeterministic:

      otpA === otpB,

    AllSampleOTPsValid:

      generatedOtps.length === sampleSize &&

      generatedOtps.every(

        otp => isValidAdminRecoveryOtp_(otp)

      ),

    SampleContextsUnique:

      uniqueContexts.size === sampleSize,

    SampleOutputNotConstant:

      uniqueOtps.size > 1,


    // GROUP G - SYSTEM SAFETY (6)

    DisabledProductionGeneratorRejected:

      disabledProductionRejected,

    RecoveryConfigurationUnchanged:

      configurationUnchanged,

    OTPSecretUnchanged:

      props.getProperty(
        "ADMIN_RECOVERY_OTP_SECRET"
      ) === secretBefore,

    OTPStateUnchanged:

      props.getProperty(
        "ADMIN_RECOVERY_OTP_STATE"
      ) === otpStateBefore,

    RateLimitStateUnchanged:

      props.getProperty(
        "ADMIN_RECOVERY_RATE_LIMIT"
      ) === rateLimitBefore,

    AdminSessionsUnchanged:

      props.getProperty(
        "ACTIVE_ADMIN_SESSIONS"
      ) === sessionsBefore

  };


  // ----------------------------------------------------------
  // 9. PRINT SAFE TEST SUMMARY
  // ----------------------------------------------------------

  let passed = 0;

  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "ADMIN RECOVERY SECURE OTP GENERATION TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name] === true) {

      passed++;

      console.log(
        "PASS: " + name
      );

    } else {

      failed++;

      console.error(
        "FAIL: " + name
      );

    }

  });

  const total =
    Object.keys(results).length;

  const success =
    failed === 0 && total === 50;

  console.log(
    "========================================"
  );

  console.log(
    "OTP SAMPLE SIZE: " + sampleSize
  );

  console.log(
    "PASSED: " + passed
  );

  console.log(
    "FAILED: " + failed
  );

  console.log(
    "TOTAL: " + total
  );

  console.log(
    "RECOVERY ENABLED: " +

    props.getProperty(
      "ADMIN_RECOVERY_ENABLED"
    )
  );

  console.log(
    "========================================"
  );

  if (success) {

    console.log(
      "SUCCESS: All OTP generation checks passed."
    );

  } else {

    console.error(
      "FAILED: OTP generation checks did not pass."
    );

  }

  return {

    success: success,

    passed: passed,

    failed: failed,

    total: total,

    results: results

  };

}


// ============================================================
// END OF SECTION 29
// ADMIN RECOVERY SECURE OTP GENERATION
// BUU LIBRARY QUEST
// ============================================================


/* ============================================================
 * 30. ADMIN RECOVERY OTP STORAGE & EXPIRATION
 * BUU LIBRARY QUEST
 * Version 1.0.0
 * ============================================================
 *
 * Step 6.3 - OTP Hash & Persistent Storage
 * Step 6.4 - OTP Expiration
 *
 * Security:
 * - HMAC-SHA256 with domain separation
 * - No plaintext OTP persistence
 * - Strict state validation
 * - Server-side expiration
 * - Credential and configuration binding
 * - Script Lock protection
 * - Fail closed
 *
 * No email delivery.
 * No password reset.
 * No public API exposure.
 *
 * ============================================================ */


// ============================================================
// 30.1 OTP STORAGE POLICY
// ============================================================

const ADMIN_RECOVERY_OTP_STORAGE_POLICY_ =
  Object.freeze({

    STATE_PROPERTY: "ADMIN_RECOVERY_OTP_STATE",

    VERSION: 1,

    MAX_STATE_LENGTH: 4096,

    HASH_DOMAIN:
      "BUULIBQ:ADMIN_RECOVERY:OTP_STORAGE:V1",

    CREDENTIAL_DOMAIN:
      "BUULIBQ:ADMIN_RECOVERY:CREDENTIAL:V1",

    CONFIGURATION_DOMAIN:
      "BUULIBQ:ADMIN_RECOVERY:CONFIGURATION:V1",

    STATUSES: Object.freeze([

      "PENDING",
      "ACTIVE",
      "VERIFIED",
      "CONSUMED",
      "FAILED",
      "EXPIRED",
      "LOCKED",
      "REVOKED"

    ])

  });


// ============================================================
// 30.2 COMMON VALIDATION HELPERS
// ============================================================

function isAdminRecoveryDigestValid_(value) {

  return typeof value === "string" &&
    /^[a-f0-9]{64}$/.test(value);

}


function isAdminRecoveryRequestIdValid_(value) {

  return typeof value === "string" &&
    /^RECOVERY_[a-f0-9]{32}$/.test(value);

}


function isAdminRecoveryTimestampValid_(value) {

  return Number.isSafeInteger(value) &&
    value > 0;

}


function createAdminRecoveryRequestId_() {

  const requestId = "RECOVERY_" +

    Utilities.getUuid()
      .replace(/-/g, "")
      .toLowerCase();

  if (!isAdminRecoveryRequestIdValid_(requestId)) {

    throw new Error(
      "RECOVERY_REQUEST_ID_INVALID"
    );

  }

  return requestId;

}


// ============================================================
// 30.3 HMAC-SHA256 HEX ENCODING
// ============================================================

function computeAdminRecoveryStorageHmac_(
  secret,
  domain,
  fields
) {

  if (!isValidAdminRecoveryOtpSecret_(secret)) {

    throw new Error(
      "RECOVERY_OTP_SECRET_INVALID"
    );

  }

  const policy =
    ADMIN_RECOVERY_OTP_STORAGE_POLICY_;

  const allowedDomains = [

    policy.HASH_DOMAIN,
    policy.CREDENTIAL_DOMAIN,
    policy.CONFIGURATION_DOMAIN

  ];

  if (
    !allowedDomains.includes(domain) ||
    !Array.isArray(fields)
  ) {

    throw new Error(
      "RECOVERY_HMAC_INPUT_INVALID"
    );

  }

  const message = JSON.stringify([
    domain,
    fields
  ]);

  let signature;

  try {

    signature =
      Utilities.computeHmacSha256Signature(

        message,
        secret.toLowerCase(),
        Utilities.Charset.UTF_8

      );

  } catch (error) {

    throw new Error(
      "RECOVERY_STORAGE_HMAC_FAILED"
    );

  }

  if (
    !Array.isArray(signature) ||
    signature.length !== 32
  ) {

    throw new Error(
      "RECOVERY_STORAGE_HMAC_FAILED"
    );

  }

  const digest = signature.map(byte =>

    (byte & 255)
      .toString(16)
      .padStart(2, "0")

  ).join("");

  if (!isAdminRecoveryDigestValid_(digest)) {

    throw new Error(
      "RECOVERY_STORAGE_HMAC_FAILED"
    );

  }

  return digest;

}


// ============================================================
// 30.4 CREDENTIAL & CONFIGURATION BINDING
// ============================================================
//
// Bind OTP state to the current password configuration
// and authorized recovery account.
//
// Never persist raw password salt/hash inside OTP state.
//
// ============================================================

function buildAdminRecoveryBinding_(
  secret,
  values,
  authorization
) {

  if (
    !values ||
    !authorization ||
    authorization.authorized !== true ||
    !isValidRecoveryAdminId_(
      authorization.adminId
    ) ||
    authorization.recipient !==
      ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL
  ) {

    throw new Error(
      "RECOVERY_BINDING_INVALID"
    );

  }

  const config =
    parseAdminRecoveryConfig_(values);

  if (
    config.configurationValid !== true ||
    config.enabled !== true ||
    config.email !== authorization.recipient ||
    values.ADMIN_RECOVERY_ADMIN_ID !==
      authorization.adminId
  ) {

    throw new Error(
      "RECOVERY_BINDING_INVALID"
    );

  }

  const salt = values.ADMIN_SALT;
  const hash = values.ADMIN_PASSCODE_HASH;

  if (
    typeof salt !== "string" ||
    salt.length === 0 ||
    typeof hash !== "string" ||
    !/^[a-f0-9]{64}$/i.test(hash)
  ) {

    throw new Error(
      "RECOVERY_CREDENTIAL_INVALID"
    );

  }

  const policy =
    ADMIN_RECOVERY_OTP_STORAGE_POLICY_;

  const credentialVersion =
    computeAdminRecoveryStorageHmac_(

      secret,
      policy.CREDENTIAL_DOMAIN,

      [
        salt,
        hash,
        values.ADMIN_PASSWORD_UPDATED_AT || ""
      ]

    );

  const configurationVersion =
    computeAdminRecoveryStorageHmac_(

      secret,
      policy.CONFIGURATION_DOMAIN,

      [
        values.ADMIN_RECOVERY_ENABLED,
        config.email,
        authorization.adminId,
        values.ADMIN_RECOVERY_UPDATED_AT || "",
        ADMIN_RECOVERY_POLICY_.OTP_LENGTH,
        ADMIN_RECOVERY_POLICY_.OTP_TTL_MS,
        ADMIN_RECOVERY_POLICY_.MAX_VERIFY_ATTEMPTS
      ]

    );

  return Object.freeze({

    credentialVersion: credentialVersion,

    configurationVersion: configurationVersion

  });

}


// ============================================================
// 30.5 COMPUTE OTP STORAGE HASH
// ============================================================
//
// Separate HMAC domain from Section 29 generation.
//
// Bind the OTP to request ID, admin, timestamps,
// and credential/configuration versions.
//
// ============================================================

function hashAdminRecoveryOtp_(
  secret,
  otp,
  metadata
) {

  if (!isValidAdminRecoveryOtp_(otp)) {

    throw new Error(
      "RECOVERY_OTP_INVALID"
    );

  }

  if (
    !metadata ||

    !isAdminRecoveryRequestIdValid_(
      metadata.request_id
    ) ||

    !isValidRecoveryAdminId_(
      metadata.admin_id
    ) ||

    !isAdminRecoveryTimestampValid_(
      metadata.created_at
    ) ||

    !isAdminRecoveryTimestampValid_(
      metadata.expires_at
    ) ||

    metadata.expires_at -
      metadata.created_at !==
        ADMIN_RECOVERY_POLICY_.OTP_TTL_MS ||

    !isAdminRecoveryDigestValid_(
      metadata.credential_version
    ) ||

    !isAdminRecoveryDigestValid_(
      metadata.configuration_version
    )
  ) {

    throw new Error(
      "RECOVERY_OTP_METADATA_INVALID"
    );

  }

  return computeAdminRecoveryStorageHmac_(

    secret,

    ADMIN_RECOVERY_OTP_STORAGE_POLICY_
      .HASH_DOMAIN,

    [
      metadata.request_id,
      metadata.admin_id,
      metadata.created_at,
      metadata.expires_at,
      metadata.credential_version,
      metadata.configuration_version,
      otp
    ]

  );

}


// ============================================================
// 30.6 CREATE PENDING OTP STATE
// ============================================================
//
// Pure state builder.
// Does not write Script Properties.
// Does not send email.
//
// ============================================================

function buildAdminRecoveryOtpState_(
  secret,
  otp,
  requestId,
  adminId,
  binding,
  now
) {

  if (
    !binding ||
    !isAdminRecoveryTimestampValid_(now)
  ) {

    throw new Error(
      "RECOVERY_OTP_STATE_INVALID"
    );

  }

  const state = {

    version:
      ADMIN_RECOVERY_OTP_STORAGE_POLICY_.VERSION,

    request_id: requestId,

    admin_id: adminId,

    created_at: now,

    expires_at:
      now + ADMIN_RECOVERY_POLICY_.OTP_TTL_MS,

    attempts: 0,

    max_attempts:
      ADMIN_RECOVERY_POLICY_.MAX_VERIFY_ATTEMPTS,

    status: "PENDING",

    sent_at: null,

    verified_at: null,

    consumed_at: null,

    credential_version:
      binding.credentialVersion,

    configuration_version:
      binding.configurationVersion

  };

  state.otp_hash =
    hashAdminRecoveryOtp_(
      secret,
      otp,
      state
    );

  if (!isAdminRecoveryOtpStateValid_(state)) {

    throw new Error(
      "RECOVERY_OTP_STATE_INVALID"
    );

  }

  return Object.freeze(state);

}


// ============================================================
// 30.7 STRICT OTP STATE VALIDATION
// ============================================================

function isAdminRecoveryOtpStateValid_(state) {

  if (
    !state ||
    typeof state !== "object" ||
    Array.isArray(state)
  ) {

    return false;

  }

  const expectedKeys = [

    "version",
    "request_id",
    "admin_id",
    "created_at",
    "expires_at",
    "attempts",
    "max_attempts",
    "status",
    "sent_at",
    "verified_at",
    "consumed_at",
    "credential_version",
    "configuration_version",
    "otp_hash"

  ];

  const actualKeys = Object.keys(state);

  if (
    actualKeys.length !== expectedKeys.length ||

    !expectedKeys.every(key =>

      Object.prototype.hasOwnProperty.call(
        state,
        key
      )

    )
  ) {

    return false;

  }

  const policy =
    ADMIN_RECOVERY_OTP_STORAGE_POLICY_;

  if (
    state.version !== policy.VERSION ||

    !isAdminRecoveryRequestIdValid_(
      state.request_id
    ) ||

    !isValidRecoveryAdminId_(
      state.admin_id
    ) ||

    !isAdminRecoveryTimestampValid_(
      state.created_at
    ) ||

    !isAdminRecoveryTimestampValid_(
      state.expires_at
    ) ||

    state.expires_at - state.created_at !==
      ADMIN_RECOVERY_POLICY_.OTP_TTL_MS ||

    !Number.isInteger(state.attempts) ||

    state.attempts < 0 ||

    state.attempts > state.max_attempts ||

    state.max_attempts !==
      ADMIN_RECOVERY_POLICY_.MAX_VERIFY_ATTEMPTS ||

    !policy.STATUSES.includes(state.status) ||

    !isAdminRecoveryDigestValid_(
      state.otp_hash
    ) ||

    !isAdminRecoveryDigestValid_(
      state.credential_version
    ) ||

    !isAdminRecoveryDigestValid_(
      state.configuration_version
    )
  ) {

    return false;

  }

  const timestamps = [

    state.sent_at,
    state.verified_at,
    state.consumed_at

  ];

  if (!timestamps.every(value =>

    value === null ||

    (
      isAdminRecoveryTimestampValid_(value) &&
      value >= state.created_at
    )

  )) {

    return false;

  }

  if (
    state.sent_at !== null &&
    state.sent_at >= state.expires_at
  ) {

    return false;

  }

  if (
    state.verified_at !== null &&

    (
      state.sent_at === null ||
      state.verified_at < state.sent_at ||
      state.verified_at >= state.expires_at
    )
  ) {

    return false;

  }

  if (
    state.consumed_at !== null &&

    (
      state.verified_at === null ||
      state.consumed_at < state.verified_at
    )
  ) {

    return false;

  }

  switch (state.status) {

    case "PENDING":

      return state.attempts === 0 &&
        state.sent_at === null &&
        state.verified_at === null &&
        state.consumed_at === null;

    case "ACTIVE":

      return state.sent_at !== null &&
        state.verified_at === null &&
        state.consumed_at === null &&
        state.attempts < state.max_attempts;

    case "VERIFIED":

      return state.sent_at !== null &&
        state.verified_at !== null &&
        state.consumed_at === null &&
        state.attempts < state.max_attempts;

    case "CONSUMED":

      return state.sent_at !== null &&
        state.verified_at !== null &&
        state.consumed_at !== null &&
        state.attempts < state.max_attempts;

    case "LOCKED":

      return state.sent_at !== null &&
        state.attempts === state.max_attempts &&
        state.verified_at === null &&
        state.consumed_at === null;

    case "FAILED":

      return state.attempts === 0 &&
        state.sent_at === null &&
        state.verified_at === null &&
        state.consumed_at === null;

    case "EXPIRED":

    case "REVOKED":

      return state.consumed_at === null;

    default:

      return false;

  }

}


// ============================================================
// 30.8 SAFE SERIALIZATION & PARSING
// ============================================================

function serializeAdminRecoveryOtpState_(state) {

  if (!isAdminRecoveryOtpStateValid_(state)) {

    throw new Error(
      "RECOVERY_OTP_STATE_INVALID"
    );

  }

  const raw = JSON.stringify(state);

  if (
    raw.length >
      ADMIN_RECOVERY_OTP_STORAGE_POLICY_
        .MAX_STATE_LENGTH
  ) {

    throw new Error(
      "RECOVERY_OTP_STATE_TOO_LARGE"
    );

  }

  return raw;

}


function parseAdminRecoveryOtpState_(raw) {

  if (raw === null) {

    return null;

  }

  if (
    typeof raw !== "string" ||
    raw.length === 0 ||

    raw.length >
      ADMIN_RECOVERY_OTP_STORAGE_POLICY_
        .MAX_STATE_LENGTH
  ) {

    throw new Error(
      "RECOVERY_OTP_STATE_CORRUPT"
    );

  }

  let state;

  try {

    state = JSON.parse(raw);

  } catch (error) {

    throw new Error(
      "RECOVERY_OTP_STATE_CORRUPT"
    );

  }

  if (!isAdminRecoveryOtpStateValid_(state)) {

    throw new Error(
      "RECOVERY_OTP_STATE_CORRUPT"
    );

  }

  return Object.freeze(state);

}


// ============================================================
// 30.9 EXPIRATION VALIDATION
// ============================================================
//
// Expiration boundary:
// now >= expires_at means expired.
//
// Invalid state/time must fail closed.
//
// ============================================================

function isAdminRecoveryOtpExpired_(state, now) {

  if (
    !isAdminRecoveryOtpStateValid_(state) ||
    !isAdminRecoveryTimestampValid_(now) ||
    now < state.created_at
  ) {

    return true;

  }

  return now >= state.expires_at;

}


function getAdminRecoveryOtpRemainingMs_(
  state,
  now
) {

  if (isAdminRecoveryOtpExpired_(state, now)) {

    return 0;

  }

  return state.expires_at - now;

}


// ============================================================
// 30.10 OTP ELIGIBILITY CHECK
// ============================================================
//
// This is NOT OTP verification.
//
// It checks whether the stored request is eligible
// to enter the future verification process.
//
// ============================================================

function isAdminRecoveryOtpEligible_(
  state,
  requestId,
  adminId,
  binding,
  now
) {

  if (
    !isAdminRecoveryOtpStateValid_(state) ||
    !binding ||
    state.status !== "ACTIVE" ||
    state.request_id !== requestId ||
    state.admin_id !== adminId ||
    state.attempts >= state.max_attempts ||
    isAdminRecoveryOtpExpired_(state, now)
  ) {

    return false;

  }

  return (

    state.credential_version ===
      binding.credentialVersion &&

    state.configuration_version ===
      binding.configurationVersion

  );

}


// ============================================================
// 30.11 SCRIPT LOCK REQUIREMENT
// ============================================================
//
// These storage helpers require a Script Lock
// already acquired by the calling workflow.
//
// Do not acquire another lock inside these helpers.
//
// ============================================================

function assertAdminRecoveryStorageLock_(lock) {

  if (
    !lock ||
    typeof lock.hasLock !== "function" ||
    !lock.hasLock()
  ) {

    throw new Error(
      "RECOVERY_STORAGE_LOCK_REQUIRED"
    );

  }

}


// ============================================================
// 30.12 READ PERSISTENT OTP STATE
// ============================================================

function readAdminRecoveryOtpStateUnlocked_(lock) {

  assertAdminRecoveryStorageLock_(lock);

  const props =
    PropertiesService.getScriptProperties();

  const raw = props.getProperty(

    ADMIN_RECOVERY_OTP_STORAGE_POLICY_
      .STATE_PROPERTY

  );

  return parseAdminRecoveryOtpState_(raw);

}


// ============================================================
// 30.13 WRITE NEW PENDING OTP STATE
// ============================================================
//
// Initial storage primitive only.
//
// Never overwrite an existing request here.
// Replacement and resend rules will be implemented
// in the request lifecycle step.
//
// ============================================================

function writeAdminRecoveryPendingStateUnlocked_(
  state,
  lock
) {

  assertAdminRecoveryStorageLock_(lock);

  const authorization =
    assertAdminRecoveryAuthorized_();

  const props =
    PropertiesService.getScriptProperties();

  if (
    !isAdminRecoveryOtpStateValid_(state) ||
    state.status !== "PENDING" ||
    state.admin_id !== authorization.adminId ||
    isAdminRecoveryOtpExpired_(state, Date.now())
  ) {

    throw new Error(
      "RECOVERY_PENDING_STATE_INVALID"
    );

  }

  const secret =
    getAdminRecoveryOtpSecret_();

  const binding =
    buildAdminRecoveryBinding_(

      secret,
      props.getProperties(),
      authorization

    );

  if (
    state.credential_version !==
      binding.credentialVersion ||

    state.configuration_version !==
      binding.configurationVersion
  ) {

    throw new Error(
      "RECOVERY_BINDING_MISMATCH"
    );

  }

  const key =
    ADMIN_RECOVERY_OTP_STORAGE_POLICY_
      .STATE_PROPERTY;

  // Fail closed if any existing state is present.

  if (props.getProperty(key) !== null) {

    throw new Error(
      "RECOVERY_EXISTING_STATE_PRESENT"
    );

  }

  const raw =
    serializeAdminRecoveryOtpState_(state);

  props.setProperty(key, raw);

  if (props.getProperty(key) !== raw) {

    throw new Error(
      "RECOVERY_STORAGE_WRITE_FAILED"
    );

  }

  return Object.freeze({

    success: true,
    stored: true

  });

}


// ============================================================
// 30.14 MARK EXPIRED OTP STATE
// ============================================================
//
// Only PENDING and ACTIVE states are expired here.
//
// VERIFIED requests will have a separate reset-token
// lifetime in Step 7.
//
// ============================================================

function expireAdminRecoveryOtpStateUnlocked_(
  lock
) {

  assertAdminRecoveryStorageLock_(lock);

  assertAdminRecoveryAuthorized_();

  const state =
    readAdminRecoveryOtpStateUnlocked_(lock);

  if (!state) {

    return false;

  }

  if (
    !["PENDING", "ACTIVE"].includes(
      state.status
    )
  ) {

    return false;

  }

  const now = Date.now();

  if (
    now < state.created_at ||
    !isAdminRecoveryOtpExpired_(state, now)
  ) {

    return false;

  }

  const expiredState = Object.assign(

    {},
    state,

    {
      status: "EXPIRED"
    }

  );

  const raw =
    serializeAdminRecoveryOtpState_(
      expiredState
    );

  const props =
    PropertiesService.getScriptProperties();

  const key =
    ADMIN_RECOVERY_OTP_STORAGE_POLICY_
      .STATE_PROPERTY;

  props.setProperty(key, raw);

  if (props.getProperty(key) !== raw) {

    throw new Error(
      "RECOVERY_STORAGE_WRITE_FAILED"
    );

  }

  return true;

}


// ============================================================
// 30.15 SECURE STORAGE & EXPIRATION TEST
// ============================================================
//
// TESTING ENVIRONMENT ONLY
//
// Uses synthetic secrets and OTPs.
// Writes only an isolated temporary test property.
// Never writes the real OTP state.
// Never sends email.
// Never modifies passwords or sessions.
//
// ============================================================

function testAdminRecoveryOtpStorageAndExpiration() {

  assertRecoveryRegressionSafe_();

  const props =
    PropertiesService.getScriptProperties();

  const before =
    captureRecoveryRegressionSnapshot_();

  const stateBefore =
    props.getProperty(
      "ADMIN_RECOVERY_OTP_STATE"
    );

  const secretBefore =
    props.getProperty(
      "ADMIN_RECOVERY_OTP_SECRET"
    );

  const rateBefore =
    props.getProperty(
      "ADMIN_RECOVERY_RATE_LIMIT"
    );

  const startedAt = Date.now();

  // Synthetic fixtures only.
  // Never use these values in production.

  const secret = "ab".repeat(32);

  const otherSecret = "cd".repeat(32);

  const otp = "012345";

  const adminId = "TEST_RECOVERY_ADMIN";

  const requestId =
    createAdminRecoveryRequestId_();

  const now = Date.now();

  const authorization = {

    authorized: true,

    adminId: adminId,

    recipient:
      ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL

  };

  const values = {

    ADMIN_RECOVERY_ENABLED: "true",

    ADMIN_RECOVERY_EMAIL:
      ADMIN_RECOVERY_POLICY_.AUTHORIZED_EMAIL,

    ADMIN_RECOVERY_ADMIN_ID: adminId,

    ADMIN_SALT: "SYNTHETIC_TEST_SALT",

    ADMIN_PASSCODE_HASH: "a".repeat(64),

    ADMIN_PASSWORD_UPDATED_AT:
      "2026-01-01T00:00:00.000Z"

  };

  const binding =
    buildAdminRecoveryBinding_(
      secret,
      values,
      authorization
    );

  const state =
    buildAdminRecoveryOtpState_(

      secret,
      otp,
      requestId,
      adminId,
      binding,
      now

    );

  const active = Object.assign(

    {},
    state,

    {
      status: "ACTIVE",
      sent_at: now + 1
    }

  );

  const verified = Object.assign(

    {},
    active,

    {
      status: "VERIFIED",
      verified_at: now + 2
    }

  );

  const consumed = Object.assign(

    {},
    verified,

    {
      status: "CONSUMED",
      consumed_at: now + 3
    }

  );

  const locked = Object.assign(

    {},
    active,

    {
      status: "LOCKED",

      attempts:
        ADMIN_RECOVERY_POLICY_
          .MAX_VERIFY_ATTEMPTS
    }

  );

  const expired = Object.assign(

    {},
    active,

    {
      status: "EXPIRED"
    }

  );

  const revoked = Object.assign(

    {},
    active,

    {
      status: "REVOKED"
    }

  );

  const raw =
    serializeAdminRecoveryOtpState_(state);

  const parsed =
    parseAdminRecoveryOtpState_(raw);

  function expectError(callback, message) {

    try {

      callback();

      return false;

    } catch (error) {

      return String(error.message || "") ===
        message;

    }

  }

  function changedState(fields) {

    return Object.assign({}, state, fields);

  }

  function eligible(candidate, time) {

    return isAdminRecoveryOtpEligible_(

      candidate,
      requestId,
      adminId,
      binding,
      time

    );

  }


  // ----------------------------------------------------------
  // GROUP A - HMAC & BINDING (12)
  // ----------------------------------------------------------

  const changedPasswordBinding =
    buildAdminRecoveryBinding_(

      secret,

      Object.assign({}, values, {

        ADMIN_PASSCODE_HASH:
          "b".repeat(64)

      }),

      authorization

    );

  const changedConfigBinding =
    buildAdminRecoveryBinding_(

      secret,

      Object.assign({}, values, {

        ADMIN_RECOVERY_UPDATED_AT:
          "2026-02-01T00:00:00.000Z"

      }),

      authorization

    );

  const results = {

    HashFormatValid:

      isAdminRecoveryDigestValid_(
        state.otp_hash
      ),

    SameInputSameHash:

      hashAdminRecoveryOtp_(
        secret, otp, state
      ) === state.otp_hash,

    DifferentOtpDifferentHash:

      hashAdminRecoveryOtp_(
        secret, "654321", state
      ) !== state.otp_hash,

    DifferentSecretDifferentHash:

      hashAdminRecoveryOtp_(
        otherSecret, otp, state
      ) !== state.otp_hash,

    DifferentRequestDifferentHash:

      hashAdminRecoveryOtp_(

        secret,
        otp,

        changedState({

          request_id:
            createAdminRecoveryRequestId_()

        })

      ) !== state.otp_hash,

    DifferentAdminDifferentHash:

      hashAdminRecoveryOtp_(

        secret,
        otp,

        changedState({

          admin_id: "OTHER_TEST_ADMIN"

        })

      ) !== state.otp_hash,

    InvalidOtpRejected:

      expectError(

        () => hashAdminRecoveryOtp_(
          secret, "abc123", state
        ),

        "RECOVERY_OTP_INVALID"

      ),

    InvalidSecretRejected:

      expectError(

        () => hashAdminRecoveryOtp_(
          "invalid", otp, state
        ),

        "RECOVERY_OTP_SECRET_INVALID"

      ),

    CredentialVersionValid:

      isAdminRecoveryDigestValid_(
        binding.credentialVersion
      ),

    ConfigurationVersionValid:

      isAdminRecoveryDigestValid_(
        binding.configurationVersion
      ),

    PasswordChangeChangesBinding:

      changedPasswordBinding
        .credentialVersion !==
          binding.credentialVersion,

    ConfigurationChangeChangesBinding:

      changedConfigBinding
        .configurationVersion !==
          binding.configurationVersion

  };


  // ----------------------------------------------------------
  // GROUP B - STATE VALIDATION (15)
  // ----------------------------------------------------------

  Object.assign(results, {

    PendingStateValid:
      isAdminRecoveryOtpStateValid_(state),

    StateImmutable:
      Object.isFrozen(state),

    RequestIdValid:
      isAdminRecoveryRequestIdValid_(requestId),

    ActiveStateValid:
      isAdminRecoveryOtpStateValid_(active),

    VerifiedStateValid:
      isAdminRecoveryOtpStateValid_(verified),

    ConsumedStateValid:
      isAdminRecoveryOtpStateValid_(consumed),

    LockedStateValid:
      isAdminRecoveryOtpStateValid_(locked),

    ExpiredStateValid:
      isAdminRecoveryOtpStateValid_(expired),

    RevokedStateValid:
      isAdminRecoveryOtpStateValid_(revoked),

    PlaintextFieldRejected:

      !isAdminRecoveryOtpStateValid_(

        changedState({otp: otp})

      ),

    InvalidStatusRejected:

      !isAdminRecoveryOtpStateValid_(

        changedState({status: "UNKNOWN"})

      ),

    InvalidVersionRejected:

      !isAdminRecoveryOtpStateValid_(

        changedState({version: 999})

      ),

    NegativeAttemptsRejected:

      !isAdminRecoveryOtpStateValid_(

        changedState({attempts: -1})

      ),

    InvalidExpirationRejected:

      !isAdminRecoveryOtpStateValid_(

        changedState({expires_at: now})

      ),

    ActiveWithoutDeliveryRejected:

      !isAdminRecoveryOtpStateValid_(

        changedState({status: "ACTIVE"})

      )

  });


  // ----------------------------------------------------------
  // GROUP C - SERIALIZATION (8)
  // ----------------------------------------------------------

  Object.assign(results, {

    SerializedStateValid:
      typeof raw === "string",

    StateRoundTripValid:
      JSON.stringify(parsed) === raw,

    ParsedStateImmutable:
      Object.isFrozen(parsed),

    MissingStateReturnsNull:
      parseAdminRecoveryOtpState_(null) === null,

    InvalidJsonRejected:

      expectError(

        () => parseAdminRecoveryOtpState_("{"),

        "RECOVERY_OTP_STATE_CORRUPT"

      ),

    ArrayStateRejected:

      expectError(

        () => parseAdminRecoveryOtpState_("[]"),

        "RECOVERY_OTP_STATE_CORRUPT"

      ),

    OversizedStateRejected:

      expectError(

        () => parseAdminRecoveryOtpState_(

          "x".repeat(4097)

        ),

        "RECOVERY_OTP_STATE_CORRUPT"

      ),

    InvalidStateSerializationRejected:

      expectError(

        () => serializeAdminRecoveryOtpState_({}),

        "RECOVERY_OTP_STATE_INVALID"

      )

  });


  // ----------------------------------------------------------
  // GROUP D - EXPIRATION (10)
  // ----------------------------------------------------------

  Object.assign(results, {

    FiveMinuteLifetime:

      state.expires_at - state.created_at ===
        300000,

    FreshOtpNotExpired:

      !isAdminRecoveryOtpExpired_(
        state, now
      ),

    BeforeExpiryNotExpired:

      !isAdminRecoveryOtpExpired_(

        state,
        state.expires_at - 1

      ),

    ExactExpiryRejected:

      isAdminRecoveryOtpExpired_(

        state,
        state.expires_at

      ),

    AfterExpiryRejected:

      isAdminRecoveryOtpExpired_(

        state,
        state.expires_at + 1

      ),

    RemainingTimeCorrect:

      getAdminRecoveryOtpRemainingMs_(

        state,
        now + 60000

      ) === 240000,

    ExpiredRemainingTimeZero:

      getAdminRecoveryOtpRemainingMs_(

        state,
        state.expires_at

      ) === 0,

    InvalidClockRejected:

      isAdminRecoveryOtpExpired_(
        state, NaN
      ),

    ClockRollbackRejected:

      isAdminRecoveryOtpExpired_(
        state, now - 1
      ),

    MissingStateExpired:

      isAdminRecoveryOtpExpired_(
        null, now
      )

  });


  // ----------------------------------------------------------
  // GROUP E - OTP ELIGIBILITY (10)
  // ----------------------------------------------------------

  Object.assign(results, {

    ActiveOtpEligible:
      eligible(active, now + 2),

    PendingOtpRejected:
      !eligible(state, now + 2),

    VerifiedOtpRejected:
      !eligible(verified, now + 3),

    ConsumedOtpRejected:
      !eligible(consumed, now + 4),

    LockedOtpRejected:
      !eligible(locked, now + 2),

    RevokedOtpRejected:
      !eligible(revoked, now + 2),

    ExpiredOtpRejected:
      !eligible(expired, now + 2),

    WrongRequestRejected:

      !isAdminRecoveryOtpEligible_(

        active,
        createAdminRecoveryRequestId_(),
        adminId,
        binding,
        now + 2

      ),

    ChangedCredentialRejected:

      !isAdminRecoveryOtpEligible_(

        active,
        requestId,
        adminId,
        changedPasswordBinding,
        now + 2

      ),

    ChangedConfigurationRejected:

      !isAdminRecoveryOtpEligible_(

        active,
        requestId,
        adminId,
        changedConfigBinding,
        now + 2

      )

  });


  // ----------------------------------------------------------
  // GROUP F - REAL PROPERTY STORAGE & LOCK (8)
  // ----------------------------------------------------------
  //
  // Use a unique isolated property.
  // Never write ADMIN_RECOVERY_OTP_STATE during testing.
  //
  // ----------------------------------------------------------

  const testKey =
    "TEST_RECOVERY_OTP_STATE_" +
    Utilities.getUuid();

  const lock =
    LockService.getScriptLock();

  let acquired = false;
  let propertyOwned = false;
  let lockVerified = false;
  let propertyWritten = false;
  let propertyRead = false;
  let propertyParsed = false;
  let disabledWriteRejected = false;
  let propertyCleaned = false;

  const unlockedRejected =
    expectError(

      () => readAdminRecoveryOtpStateUnlocked_(
        lock
      ),

      "RECOVERY_STORAGE_LOCK_REQUIRED"

    );

  try {

    lock.waitLock(30000);

    acquired = true;

    lockVerified = lock.hasLock();

    // Recheck testing guard after acquiring lock.

    if (
      props.getProperty(
        "AUTH_TEST_ENVIRONMENT"
      ) !== "TESTING" ||

      props.getProperty(
        "ADMIN_RECOVERY_ENABLED"
      ) !== "false"
    ) {

      throw new Error(
        "RECOVERY_TEST_ENVIRONMENT_CHANGED"
      );

    }

    if (props.getProperty(testKey) !== null) {

      throw new Error(
        "RECOVERY_TEST_PROPERTY_COLLISION"
      );

    }

    propertyOwned = true;

    props.setProperty(testKey, raw);

    propertyWritten =
      props.getProperty(testKey) === raw;

    const storedRaw =
      props.getProperty(testKey);

    propertyRead =
      typeof storedRaw === "string";

    const storedState =
      parseAdminRecoveryOtpState_(storedRaw);

    propertyParsed =

      storedState.request_id === requestId &&

      storedState.otp_hash === state.otp_hash &&

      storedState.expires_at === state.expires_at;

    // Production writer must reject while disabled.

    disabledWriteRejected =
      expectError(

        () =>
          writeAdminRecoveryPendingStateUnlocked_(

            state,
            lock

          ),

        "ระบบกู้คืนรหัสผ่านยังไม่พร้อมใช้งาน"

      );

  } finally {

    try {

      if (acquired && propertyOwned) {

        props.deleteProperty(testKey);

        propertyCleaned =
          props.getProperty(testKey) === null;

      }

    } finally {

      if (acquired) {

        lock.releaseLock();

      }

    }

  }

  Object.assign(results, {

    UnlockedReadRejected:
      unlockedRejected,

    ScriptLockAcquired:
      lockVerified,

    TestPropertyWritten:
      propertyWritten,

    TestPropertyRead:
      propertyRead,

    PersistentStateRoundTrip:
      propertyParsed,

    DisabledProductionWriteRejected:
      disabledWriteRejected,

    TestPropertyCleaned:
      propertyCleaned,

    ScriptLockReleased:
      !lock.hasLock()

  });


  // ----------------------------------------------------------
  // GROUP G - SYSTEM INTEGRITY (7)
  // ----------------------------------------------------------

  const integrity =
    checkRecoveryRegressionIntegrity_(before);

  Object.assign(results, {

    SecurityConfigurationUnchanged:

      Object.values(integrity).every(

        value => value === true

      ),

    ProductionOtpStateUnchanged:

      props.getProperty(
        "ADMIN_RECOVERY_OTP_STATE"
      ) === stateBefore,

    ProductionOtpSecretUnchanged:

      props.getProperty(
        "ADMIN_RECOVERY_OTP_SECRET"
      ) === secretBefore,

    RateLimitStateUnchanged:

      props.getProperty(
        "ADMIN_RECOVERY_RATE_LIMIT"
      ) === rateBefore,

    RecoveryRemainsDisabled:

      props.getProperty(
        "ADMIN_RECOVERY_ENABLED"
      ) === "false",

    TemporaryPasswordAbsent:

      props.getProperty(
        "ADMIN_NEW_PASSCODE"
      ) === null,

    TestEnvironmentUnchanged:

      props.getProperty(
        "AUTH_TEST_ENVIRONMENT"
      ) === "TESTING"

  });


  // ----------------------------------------------------------
  // PRINT TEST SUMMARY
  // ----------------------------------------------------------

  let passed = 0;
  let failed = 0;

  console.log(
    "========================================"
  );

  console.log(
    "ADMIN RECOVERY OTP STORAGE & EXPIRATION TEST"
  );

  console.log(
    "========================================"
  );

  Object.keys(results).forEach(name => {

    if (results[name] === true) {

      passed++;

      console.log("PASS: " + name);

    } else {

      failed++;

      console.error("FAIL: " + name);

    }

  });

  const total =
    Object.keys(results).length;

  const success =
    failed === 0 && total === 70;

  const durationMs =
    Date.now() - startedAt;

  console.log(
    "========================================"
  );

  console.log(
    "OTP STORAGE & EXPIRATION SUMMARY"
  );

  console.log(
    "========================================"
  );

  console.log("PASSED: " + passed);
  console.log("FAILED: " + failed);
  console.log("TOTAL: " + total);

  console.log(

    "TEST PROPERTY CLEANED: " +
    propertyCleaned

  );

  console.log(

    "PRODUCTION STATE UNCHANGED: " +
    results.ProductionOtpStateUnchanged

  );

  console.log(

    "RECOVERY DISABLED: " +
    results.RecoveryRemainsDisabled

  );

  console.log(
    "DURATION: " + durationMs + " ms"
  );

  console.log(
    "========================================"
  );

  if (success) {

    console.log(

      "SUCCESS: All OTP storage and expiration checks passed."

    );

  } else {

    console.error(

      "FAILED: OTP storage and expiration checks."

    );

  }

  return {

    success: success,
    passed: passed,
    failed: failed,
    total: total,
    durationMs: durationMs,
    results: results

  };

}


// ============================================================
// END OF SECTION 30
// ADMIN RECOVERY OTP STORAGE & EXPIRATION
// BUU LIBRARY QUEST
// ============================================================


/* ============================================================
 * 31. ADMIN RECOVERY OTP REQUEST
 * BUU LIBRARY QUEST
 * Version 1.0.0
 * ============================================================
 */

// 31.1 Recovery Workflow Policy
const ADMIN_RECOVERY_WORKFLOW_POLICY_ = Object.freeze({
  RATE_PROPERTY: "ADMIN_RECOVERY_RATE_LIMIT",
  RESET_TOKEN_PROPERTY: "ADMIN_RECOVERY_RESET_TOKEN",
  RESET_TOKEN_TTL_MS: 5 * 60 * 1000,
  LOCK_TIMEOUT_MS: 30000
});

// 31.2 Script Lock
function withAdminRecoveryLock_(callback) {
  const lock = LockService.getScriptLock();
  lock.waitLock(
    ADMIN_RECOVERY_WORKFLOW_POLICY_.LOCK_TIMEOUT_MS
  );

  try {
    return callback(lock);
  } finally {
    lock.releaseLock();
  }
}

// 31.3 Get Current Recovery Context
function getAdminRecoveryContext_(lock) {
  assertAdminRecoveryStorageLock_(lock);

  const authorization = assertAdminRecoveryAuthorized_();
  const secret = getAdminRecoveryOtpSecret_();
  const props = PropertiesService.getScriptProperties();
  const values = props.getProperties();
  const binding = buildAdminRecoveryBinding_(
    secret,
    values,
    authorization
  );

  return {
    authorization: authorization,
    secret: secret,
    props: props,
    values: values,
    binding: binding
  };
}

// 31.4 Save OTP State
function saveAdminRecoveryStateUnlocked_(state, lock) {
  assertAdminRecoveryStorageLock_(lock);

  const props = PropertiesService.getScriptProperties();
  const key = ADMIN_RECOVERY_OTP_STORAGE_POLICY_.STATE_PROPERTY;
  const raw = serializeAdminRecoveryOtpState_(state);

  props.setProperty(key, raw);

  if (props.getProperty(key) !== raw) {
    throw new Error("RECOVERY_STORAGE_WRITE_FAILED");
  }

  return true;
}

// 31.5 Read Request Rate Limit
function getAdminRecoveryRateUnlocked_(now, lock) {
  assertAdminRecoveryStorageLock_(lock);

  const props = PropertiesService.getScriptProperties();
  const key = ADMIN_RECOVERY_WORKFLOW_POLICY_.RATE_PROPERTY;
  const raw = props.getProperty(key);

  if (raw === null) {
    return [];
  }

  let requests;

  try {
    requests = JSON.parse(raw);
  } catch (error) {
    throw new Error("RECOVERY_RATE_STATE_CORRUPT");
  }

  if (
    !Array.isArray(requests) ||
    requests.length >
      ADMIN_RECOVERY_POLICY_.MAX_REQUESTS_PER_HOUR ||
    !requests.every(timestamp =>
      Number.isSafeInteger(timestamp) &&
      timestamp > 0 &&
      timestamp <= now
    )
  ) {
    throw new Error("RECOVERY_RATE_STATE_CORRUPT");
  }

  return requests
    .filter(timestamp =>
      now - timestamp <
        ADMIN_RECOVERY_POLICY_.REQUEST_WINDOW_MS
    )
    .sort((a, b) => a - b);
}

// 31.6 Check and Reserve Request Rate
function reserveAdminRecoveryRequestUnlocked_(now, lock) {
  assertAdminRecoveryStorageLock_(lock);

  const props = PropertiesService.getScriptProperties();
  const key = ADMIN_RECOVERY_WORKFLOW_POLICY_.RATE_PROPERTY;
  const requests = getAdminRecoveryRateUnlocked_(now, lock);

  if (requests.length > 0) {
    const lastRequest = requests[requests.length - 1];
    const elapsed = now - lastRequest;

    if (elapsed < ADMIN_RECOVERY_POLICY_.RESEND_COOLDOWN_MS) {
      const remaining = Math.ceil(
        (
          ADMIN_RECOVERY_POLICY_.RESEND_COOLDOWN_MS -
          elapsed
        ) / 1000
      );

      throw new Error(
        "กรุณารออีก " + remaining +
        " วินาที ก่อนขอ OTP ใหม่"
      );
    }
  }

  if (
    requests.length >=
      ADMIN_RECOVERY_POLICY_.MAX_REQUESTS_PER_HOUR
  ) {
    throw new Error(
      "ขอ OTP ครบจำนวนที่กำหนดแล้ว กรุณาลองใหม่ภายหลัง"
    );
  }

  requests.push(now);

  const raw = JSON.stringify(requests);
  props.setProperty(key, raw);

  if (props.getProperty(key) !== raw) {
    throw new Error("RECOVERY_RATE_WRITE_FAILED");
  }

  return true;
}

// 31.7 Invalidate Previous Recovery Request
function revokePreviousAdminRecoveryUnlocked_(lock) {
  assertAdminRecoveryStorageLock_(lock);

  const props = PropertiesService.getScriptProperties();
  const state = readAdminRecoveryOtpStateUnlocked_(lock);

  if (
    state &&
    ["PENDING", "ACTIVE", "VERIFIED"].includes(state.status)
  ) {
    const revokedState = {
      ...state,
      status: "REVOKED"
    };

    saveAdminRecoveryStateUnlocked_(revokedState, lock);
  }

  props.deleteProperty(
    ADMIN_RECOVERY_WORKFLOW_POLICY_.RESET_TOKEN_PROPERTY
  );

  return true;
}

// 31.8 Request OTP
function requestAdminRecoveryOtp_(payload) {
  return withAdminRecoveryLock_(lock => {
    const context = getAdminRecoveryContext_(lock);
    const now = Date.now();

    // ตรวจสอบ Rate Limit ก่อนสร้าง OTP
    reserveAdminRecoveryRequestUnlocked_(now, lock);

    // ยกเลิก OTP และ Reset Token เดิม
    revokePreviousAdminRecoveryUnlocked_(lock);

    // สร้าง OTP ใหม่ด้วย Section 29
    const otp = generateAdminRecoveryOtp_();
    const requestId = createAdminRecoveryRequestId_();

    // สร้าง Pending State ด้วย Section 30
    const pendingState = buildAdminRecoveryOtpState_(
      context.secret,
      otp,
      requestId,
      context.authorization.adminId,
      context.binding,
      now
    );

    saveAdminRecoveryStateUnlocked_(pendingState, lock);

    // ส่ง OTP ผ่าน MailApp
    try {
      const delivery = sendAdminRecoveryOtpEmail_(otp);

      if (
        !delivery ||
        delivery.success !== true ||
        delivery.sent !== true
      ) {
        throw new Error("RECOVERY_EMAIL_DELIVERY_FAILED");
      }
    } catch (error) {
      saveAdminRecoveryStateUnlocked_({
        ...pendingState,
        status: "FAILED"
      }, lock);

      throw new Error(
        "ไม่สามารถส่ง OTP ได้ กรุณาลองใหม่ภายหลัง"
      );
    }

    const sentAt = Date.now();

    // ตรวจสอบว่า OTP ยังไม่หมดอายุ
    if (sentAt >= pendingState.expires_at) {
      saveAdminRecoveryStateUnlocked_({
        ...pendingState,
        status: "EXPIRED"
      }, lock);

      throw new Error(
        "OTP หมดอายุระหว่างดำเนินการ กรุณาขอใหม่"
      );
    }

    // เปิดใช้งาน OTP หลังส่งอีเมลสำเร็จเท่านั้น
    const activeState = {
      ...pendingState,
      status: "ACTIVE",
      sent_at: sentAt
    };

    saveAdminRecoveryStateUnlocked_(activeState, lock);

    // ไม่ส่ง OTP หรือ Hash กลับไปยังเว็บไซต์
    return {
      success: true,
      request_id: requestId,
      expires_at: activeState.expires_at,
      expires_in: Math.ceil(
        (activeState.expires_at - sentAt) / 1000
      ),
      resend_after: Math.ceil(
        ADMIN_RECOVERY_POLICY_.RESEND_COOLDOWN_MS / 1000
      ),
      message: "ส่ง OTP ไปยังอีเมลกู้คืนแล้ว"
    };
  });
}

// ============================================================
// END OF SECTION 31
// ADMIN RECOVERY OTP REQUEST
// ============================================================

/* ============================================================
 * 32. ADMIN RECOVERY OTP VERIFICATION
 * BUU LIBRARY QUEST
 * Version 1.0.0
 * ============================================================
 */

// 32.1 Create Secure Reset Token
function createAdminRecoveryResetToken_(secret, state) {
  const context = JSON.stringify([
    "BUULIBQ:ADMIN_RECOVERY:RESET_TOKEN:V1",
    Utilities.getUuid(),
    Utilities.getUuid(),
    Date.now(),
    state.request_id,
    state.admin_id
  ]);

  const signature = Utilities.computeHmacSha256Signature(
    context,
    secret,
    Utilities.Charset.UTF_8
  );

  const token = signature.map(byte =>
    (byte & 255).toString(16).padStart(2, "0")
  ).join("");

  if (!/^[a-f0-9]{64}$/.test(token)) {
    throw new Error("RECOVERY_RESET_TOKEN_GENERATION_FAILED");
  }

  return token;
}

// 32.2 Hash Reset Token
function hashAdminRecoveryResetToken_(secret, token, state) {
  if (
    !isValidAdminRecoveryOtpSecret_(secret) ||
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token) ||
    !isAdminRecoveryOtpStateValid_(state)
  ) {
    throw new Error("RECOVERY_RESET_TOKEN_INVALID");
  }

  const message = JSON.stringify([
    "BUULIBQ:ADMIN_RECOVERY:RESET_TOKEN_STORAGE:V1",
    state.request_id,
    state.admin_id,
    state.credential_version,
    state.configuration_version,
    state.verified_at,
    token
  ]);

  const signature = Utilities.computeHmacSha256Signature(
    message,
    secret,
    Utilities.Charset.UTF_8
  );

  return signature.map(byte =>
    (byte & 255).toString(16).padStart(2, "0")
  ).join("");
}

// 32.3 Store Reset Token Hash
function saveAdminRecoveryResetTokenUnlocked_(
  token,
  state,
  context,
  lock
) {
  assertAdminRecoveryStorageLock_(lock);

  if (state.status !== "VERIFIED") {
    throw new Error("RECOVERY_OTP_NOT_VERIFIED");
  }

  const now = Date.now();

  const expiresAt = Math.min(
    state.expires_at,
    now + ADMIN_RECOVERY_WORKFLOW_POLICY_.RESET_TOKEN_TTL_MS
  );

  if (expiresAt <= now) {
    throw new Error("RECOVERY_RESET_TOKEN_EXPIRED");
  }

  const tokenState = {
    version: 1,
    request_id: state.request_id,
    admin_id: state.admin_id,
    token_hash: hashAdminRecoveryResetToken_(
      context.secret,
      token,
      state
    ),
    created_at: now,
    expires_at: expiresAt,
    credential_version: state.credential_version,
    configuration_version: state.configuration_version
  };

  const key = ADMIN_RECOVERY_WORKFLOW_POLICY_.RESET_TOKEN_PROPERTY;
  const raw = JSON.stringify(tokenState);

  context.props.setProperty(key, raw);

  if (context.props.getProperty(key) !== raw) {
    throw new Error("RECOVERY_RESET_TOKEN_WRITE_FAILED");
  }

  return expiresAt;
}

// 32.4 Read Reset Token State
function getAdminRecoveryResetTokenUnlocked_(lock) {
  assertAdminRecoveryStorageLock_(lock);

  const raw = PropertiesService
    .getScriptProperties()
    .getProperty(
      ADMIN_RECOVERY_WORKFLOW_POLICY_.RESET_TOKEN_PROPERTY
    );

  if (raw === null) {
    return null;
  }

  let state;

  try {
    state = JSON.parse(raw);
  } catch (error) {
    throw new Error("RECOVERY_RESET_TOKEN_STATE_CORRUPT");
  }

  const expectedKeys = [
    "version",
    "request_id",
    "admin_id",
    "token_hash",
    "created_at",
    "expires_at",
    "credential_version",
    "configuration_version"
  ];

  if (
    !state ||
    typeof state !== "object" ||
    Array.isArray(state) ||
    Object.keys(state).length !== expectedKeys.length ||
    !expectedKeys.every(key =>
      Object.prototype.hasOwnProperty.call(state, key)
    ) ||
    state.version !== 1 ||
    !isAdminRecoveryRequestIdValid_(state.request_id) ||
    !isValidRecoveryAdminId_(state.admin_id) ||
    !isAdminRecoveryDigestValid_(state.token_hash) ||
    !isAdminRecoveryDigestValid_(state.credential_version) ||
    !isAdminRecoveryDigestValid_(state.configuration_version) ||
    !isAdminRecoveryTimestampValid_(state.created_at) ||
    !isAdminRecoveryTimestampValid_(state.expires_at) ||
    state.expires_at <= state.created_at ||
    state.expires_at - state.created_at >
      ADMIN_RECOVERY_WORKFLOW_POLICY_.RESET_TOKEN_TTL_MS
  ) {
    throw new Error("RECOVERY_RESET_TOKEN_STATE_CORRUPT");
  }

  return Object.freeze(state);
}

// 32.5 Verify OTP
function verifyAdminRecoveryOtp_(payload) {
  payload = payload || {};

  const requestId = payload.request_id;
  const otp = payload.otp;

  if (!isAdminRecoveryRequestIdValid_(requestId)) {
    throw new Error("คำขอกู้คืนรหัสผ่านไม่ถูกต้อง");
  }

  return withAdminRecoveryLock_(lock => {
    const context = getAdminRecoveryContext_(lock);
    const state = readAdminRecoveryOtpStateUnlocked_(lock);
    const now = Date.now();

    // ตรวจสอบคำขอ OTP
    if (
      !state ||
      state.request_id !== requestId ||
      state.admin_id !== context.authorization.adminId
    ) {
      throw new Error("ไม่พบคำขอ OTP หรือคำขอถูกยกเลิกแล้ว");
    }

    if (state.status === "LOCKED") {
      throw new Error(
        "กรอก OTP ผิดครบจำนวนที่กำหนด กรุณาขอ OTP ใหม่"
      );
    }

    if (state.status !== "ACTIVE") {
      throw new Error(
        "OTP ไม่สามารถใช้งานได้ กรุณาขอ OTP ใหม่"
      );
    }

    // ตรวจสอบเวลาหมดอายุ
    if (isAdminRecoveryOtpExpired_(state, now)) {
      saveAdminRecoveryStateUnlocked_({
        ...state,
        status: "EXPIRED"
      }, lock);

      throw new Error("OTP หมดอายุแล้ว กรุณาขอ OTP ใหม่");
    }

    // ตรวจสอบ Credential และ Configuration Binding
    if (
      !isAdminRecoveryOtpEligible_(
        state,
        requestId,
        context.authorization.adminId,
        context.binding,
        now
      )
    ) {
      saveAdminRecoveryStateUnlocked_({
        ...state,
        status: "REVOKED"
      }, lock);

      throw new Error(
        "คำขอไม่สามารถใช้งานได้ กรุณาขอ OTP ใหม่"
      );
    }

    // ตรวจสอบ OTP โดยไม่เก็บ OTP แบบ Plaintext
    let validOtp = false;

    if (isValidAdminRecoveryOtp_(otp)) {
      const providedHash = hashAdminRecoveryOtp_(
        context.secret,
        otp,
        state
      );

      validOtp = secureCompare(
        providedHash,
        state.otp_hash
      );
    }

    // OTP ไม่ถูกต้อง
    if (!validOtp) {
      const attempts = state.attempts + 1;
      const remaining = Math.max(
        0,
        state.max_attempts - attempts
      );

      const failedState = {
        ...state,
        attempts: attempts,
        status: remaining === 0 ? "LOCKED" : "ACTIVE"
      };

      saveAdminRecoveryStateUnlocked_(failedState, lock);

      if (remaining === 0) {
        throw new Error(
          "กรอก OTP ผิดครบ 5 ครั้ง กรุณาขอ OTP ใหม่"
        );
      }

      throw new Error(
        "OTP ไม่ถูกต้อง สามารถลองได้อีก " +
        remaining + " ครั้ง"
      );
    }

    // ตรวจสอบเวลาหลังคำนวณ Hash
    const verifiedAt = Date.now();

    if (verifiedAt >= state.expires_at) {
      saveAdminRecoveryStateUnlocked_({
        ...state,
        status: "EXPIRED"
      }, lock);

      throw new Error("OTP หมดอายุแล้ว กรุณาขอ OTP ใหม่");
    }

    // เปลี่ยนสถานะ OTP เป็น VERIFIED
    const verifiedState = {
      ...state,
      status: "VERIFIED",
      verified_at: verifiedAt
    };

    const resetToken = createAdminRecoveryResetToken_(
      context.secret,
      verifiedState
    );

    // บันทึก Token Hash ก่อนเปิดสถานะ VERIFIED
    const expiresAt = saveAdminRecoveryResetTokenUnlocked_(
      resetToken,
      verifiedState,
      context,
      lock
    );

    try {
      saveAdminRecoveryStateUnlocked_(verifiedState, lock);
    } catch (error) {
      context.props.deleteProperty(
        ADMIN_RECOVERY_WORKFLOW_POLICY_.RESET_TOKEN_PROPERTY
      );

      throw new Error("RECOVERY_VERIFICATION_WRITE_FAILED");
    }

    return {
      success: true,
      verified: true,
      request_id: requestId,
      reset_token: resetToken,
      expires_at: expiresAt,
      expires_in: Math.max(
        0,
        Math.ceil((expiresAt - Date.now()) / 1000)
      ),
      message: "ยืนยัน OTP สำเร็จ กรุณาตั้งรหัสผ่านใหม่"
    };
  });
}

// ============================================================
// END OF SECTION 32
// ADMIN RECOVERY OTP VERIFICATION
// ============================================================

/* ============================================================
 * 33. ADMIN RECOVERY PASSWORD RESET
 * BUU LIBRARY QUEST
 * Version 1.0.0
 * ============================================================
 */

// 33.1 Validate New Admin Password
function validateAdminRecoveryNewPassword_(password, confirmPassword) {
  if (typeof password !== "string") {
    throw new Error("กรุณากรอกรหัสผ่านใหม่");
  }

  if (password !== password.trim()) {
    throw new Error(
      "รหัสผ่านต้องไม่มีช่องว่างที่ต้นหรือท้าย"
    );
  }

  if (password.length < 12) {
    throw new Error(
      "รหัสผ่านต้องมีอย่างน้อย 12 ตัวอักษร"
    );
  }

  if (password.length > 128) {
    throw new Error(
      "รหัสผ่านต้องไม่เกิน 128 ตัวอักษร"
    );
  }

  if (/[\x00-\x1F\x7F]/.test(password)) {
    throw new Error(
      "รหัสผ่านมีอักขระที่ไม่สามารถใช้งานได้"
    );
  }

  if (
    typeof confirmPassword !== "string" ||
    password !== confirmPassword
  ) {
    throw new Error("รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน");
  }

  return true;
}

// 33.2 Validate Reset Token
function assertAdminRecoveryResetTokenUnlocked_(
  requestId,
  resetToken,
  context,
  lock
) {
  assertAdminRecoveryStorageLock_(lock);

  if (
    !isAdminRecoveryRequestIdValid_(requestId) ||
    typeof resetToken !== "string" ||
    !/^[a-f0-9]{64}$/.test(resetToken)
  ) {
    throw new Error("คำขอตั้งรหัสผ่านใหม่ไม่ถูกต้อง");
  }

  const otpState = readAdminRecoveryOtpStateUnlocked_(lock);
  const tokenState = getAdminRecoveryResetTokenUnlocked_(lock);
  const now = Date.now();

  if (
    !otpState ||
    !tokenState ||
    otpState.status !== "VERIFIED" ||
    otpState.request_id !== requestId ||
    tokenState.request_id !== requestId ||
    otpState.admin_id !== context.authorization.adminId ||
    tokenState.admin_id !== context.authorization.adminId
  ) {
    throw new Error(
      "กรุณายืนยัน OTP ก่อนตั้งรหัสผ่านใหม่"
    );
  }

  // ตรวจสอบเวลาหมดอายุ
  if (
    now < tokenState.created_at ||
    now >= tokenState.expires_at ||
    now >= otpState.expires_at ||
    tokenState.created_at < otpState.verified_at ||
    tokenState.expires_at > otpState.expires_at
  ) {
    saveAdminRecoveryStateUnlocked_({
      ...otpState,
      status: "EXPIRED"
    }, lock);

    context.props.deleteProperty(
      ADMIN_RECOVERY_WORKFLOW_POLICY_.RESET_TOKEN_PROPERTY
    );

    throw new Error(
      "การยืนยันหมดอายุแล้ว กรุณาขอ OTP ใหม่"
    );
  }

  // ตรวจสอบว่ารหัสผ่านหรือ Configuration ไม่ได้ถูกแก้ไข
  if (
    otpState.credential_version !==
      context.binding.credentialVersion ||
    otpState.configuration_version !==
      context.binding.configurationVersion ||
    tokenState.credential_version !==
      context.binding.credentialVersion ||
    tokenState.configuration_version !==
      context.binding.configurationVersion
  ) {
    saveAdminRecoveryStateUnlocked_({
      ...otpState,
      status: "REVOKED"
    }, lock);

    context.props.deleteProperty(
      ADMIN_RECOVERY_WORKFLOW_POLICY_.RESET_TOKEN_PROPERTY
    );

    throw new Error(
      "การตั้งค่าความปลอดภัยเปลี่ยนแปลง กรุณาขอ OTP ใหม่"
    );
  }

  const providedHash = hashAdminRecoveryResetToken_(
    context.secret,
    resetToken,
    otpState
  );

  if (!secureCompare(providedHash, tokenState.token_hash)) {
    throw new Error("Reset Token ไม่ถูกต้อง");
  }

  return {
    otpState: otpState,
    tokenState: tokenState
  };
}

// 33.3 Reset Admin Password
function resetAdminRecoveryPassword_(payload) {
  payload = payload || {};

  const requestId = payload.request_id;
  const resetToken = payload.reset_token;
  const newPassword = payload.new_password;
  const confirmPassword = payload.confirm_password;

  validateAdminRecoveryNewPassword_(
    newPassword,
    confirmPassword
  );

  const result = withAdminRecoveryLock_(lock => {
    const context = getAdminRecoveryContext_(lock);

    // ตรวจสอบสิทธิ์จาก Reset Token
    const recovery = assertAdminRecoveryResetTokenUnlocked_(
      requestId,
      resetToken,
      context,
      lock
    );

    const props = context.props;
    const oldSalt = props.getProperty("ADMIN_SALT");
    const oldHash = props.getProperty("ADMIN_PASSCODE_HASH");

    if (!oldSalt || !oldHash) {
      throw new Error("ไม่พบการตั้งค่ารหัสผ่านเดิม");
    }

    // ป้องกันการใช้รหัสผ่านเดิม
    const comparisonHash = hashPasscode(
      newPassword,
      oldSalt
    );

    if (secureCompare(comparisonHash, oldHash)) {
      throw new Error(
        "รหัสผ่านใหม่ต้องแตกต่างจากรหัสผ่านเดิม"
      );
    }

    // อ่าน Session Registry เดิม
    const rawSessions = props.getProperty(
      "ACTIVE_ADMIN_SESSIONS"
    );

    let registry;

    try {
      registry = rawSessions
        ? JSON.parse(rawSessions)
        : {};
    } catch (error) {
      throw new Error("ข้อมูล Admin Session ไม่ถูกต้อง");
    }

    if (
      !registry ||
      typeof registry !== "object" ||
      Array.isArray(registry)
    ) {
      throw new Error("ข้อมูล Admin Session ไม่ถูกต้อง");
    }

    const sessionTokens = Object.keys(registry);

    // สร้าง Salt และ Password Hash ใหม่
    const newSalt =
      Utilities.getUuid() + "-" +
      Utilities.getUuid();

    const newHash = hashPasscode(
      newPassword,
      newSalt
    );

    if (!/^[a-f0-9]{64}$/.test(newHash)) {
      throw new Error(
        "ไม่สามารถสร้าง Password Hash ได้"
      );
    }

    // ตรวจสอบ Reset Token และสิทธิ์อีกครั้งก่อนบันทึก
    const latestContext = getAdminRecoveryContext_(lock);

    const latestRecovery =
      assertAdminRecoveryResetTokenUnlocked_(
        requestId,
        resetToken,
        latestContext,
        lock
      );

    const consumedAt = Date.now();

    if (
      consumedAt >= latestRecovery.tokenState.expires_at ||
      consumedAt >= latestRecovery.otpState.expires_at
    ) {
      throw new Error(
        "การยืนยันหมดอายุ กรุณาขอ OTP ใหม่"
      );
    }

    // ใช้ OTP และ Reset Token ได้เพียงครั้งเดียว
    const consumedState = {
      ...latestRecovery.otpState,
      status: "CONSUMED",
      consumed_at: consumedAt
    };

    const consumedRaw = serializeAdminRecoveryOtpState_(
      consumedState
    );

    const updatedAt = new Date().toISOString();

    // ปิดสิทธิ์การนำ Reset Token กลับมาใช้ก่อนเปลี่ยนรหัสผ่าน
    saveAdminRecoveryStateUnlocked_(consumedState, lock);

    props.deleteProperty(
      ADMIN_RECOVERY_WORKFLOW_POLICY_.RESET_TOKEN_PROPERTY
    );

    // บันทึกรหัสผ่านใหม่และยกเลิก Session ทั้งหมด
    props.setProperties({
      ADMIN_SALT: newSalt,
      ADMIN_PASSCODE_HASH: newHash,
      ADMIN_PASSWORD_UPDATED_AT: updatedAt,
      ACTIVE_ADMIN_SESSIONS: JSON.stringify({}),
      [ADMIN_RECOVERY_OTP_STORAGE_POLICY_.STATE_PROPERTY]:
        consumedRaw
    });

    // ตรวจสอบข้อมูลที่บันทึกจริง
    const savedSalt = props.getProperty("ADMIN_SALT");
    const savedHash = props.getProperty("ADMIN_PASSCODE_HASH");
    const savedSessions = props.getProperty(
      "ACTIVE_ADMIN_SESSIONS"
    );

    if (
      savedSalt !== newSalt ||
      !secureCompare(savedHash, newHash) ||
      savedSessions !== "{}" ||
      props.getProperty(
        ADMIN_RECOVERY_OTP_STORAGE_POLICY_.STATE_PROPERTY
      ) !== consumedRaw ||
      props.getProperty(
        ADMIN_RECOVERY_WORKFLOW_POLICY_.RESET_TOKEN_PROPERTY
      ) !== null
    ) {
      throw new Error(
        "ไม่สามารถยืนยันผลการบันทึกได้ กรุณาติดต่อผู้ดูแลระบบ"
      );
    }

    // ล้าง Session Cache
    let cacheWarnings = 0;

    sessionTokens.forEach(token => {
      try {
        invalidateCache("ADMIN_SESSION_" + token);
      } catch (error) {
        cacheWarnings++;
      }
    });

    return {
      adminId: context.authorization.adminId,
      sessionsRevoked: sessionTokens.length,
      cacheWarnings: cacheWarnings,
      updatedAt: updatedAt
    };
  });

  // บันทึก Activity Log หลังปล่อย Script Lock
  // ป้องกัน Nested Lock
  try {
    logActivity(
      result.adminId,
      "",
      "ADMIN_PASSWORD_RESET",
      "Shared admin passcode reset via verified email OTP"
    );
  } catch (error) {
    console.warn("RECOVERY_ACTIVITY_LOG_FAILED");
  }

  return {
    success: true,
    password_reset: true,
    sessions_revoked: result.sessionsRevoked,
    cache_warnings: result.cacheWarnings,
    updated_at: result.updatedAt,
    message: "เปลี่ยนรหัสผ่านสำเร็จ กรุณาเข้าสู่ระบบใหม่"
  };
}

// 33.4 Recovery Configuration Diagnostic
// ใช้จาก Apps Script Editor เท่านั้น
// ไม่ส่งอีเมล ไม่เปลี่ยนรหัสผ่าน ไม่เปิดระบบอัตโนมัติ
function testAdminRecoveryWorkflowConfiguration() {
  const results = {};
  const props = PropertiesService.getScriptProperties();
  const values = props.getProperties();

  function check(name, callback) {
    try {
      results[name] = callback() === true;
    } catch (error) {
      results[name] = false;
    }
  }

  check("RecoveryFlagValid", () =>
    values.ADMIN_RECOVERY_ENABLED === "true" ||
    values.ADMIN_RECOVERY_ENABLED === "false"
  );

  check("RecoveryEmailValid", () =>
    parseAdminRecoveryConfig_(values).recipientAuthorized
  );

  check("AuthorizedAdminValid", () =>
    getAuthorizedRecoveryAdmin_() !== null
  );

  check("OtpSecretValid", () =>
    isValidAdminRecoveryOtpSecret_(
      values.ADMIN_RECOVERY_OTP_SECRET
    )
  );

  check("PasswordSaltValid", () =>
    typeof values.ADMIN_SALT === "string" &&
    values.ADMIN_SALT.length > 0
  );

  check("PasswordHashValid", () =>
    /^[a-f0-9]{64}$/.test(
      values.ADMIN_PASSCODE_HASH || ""
    )
  );

  check("OtpStorageValid", () => {
    parseAdminRecoveryOtpState_(
      props.getProperty(
        ADMIN_RECOVERY_OTP_STORAGE_POLICY_.STATE_PROPERTY
      )
    );

    return true;
  });

  check("RateStorageValid", () =>
    withAdminRecoveryLock_(lock => {
      getAdminRecoveryRateUnlocked_(Date.now(), lock);
      return true;
    })
  );

  check("ResetTokenStorageValid", () =>
    withAdminRecoveryLock_(lock => {
      getAdminRecoveryResetTokenUnlocked_(lock);
      return true;
    })
  );

  check("MailQuotaAvailable", () =>
    MailApp.getRemainingDailyQuota() > 0
  );

  const names = Object.keys(results);
  const passed = names.filter(
    name => results[name] === true
  ).length;

  const report = {
    success: passed === names.length,
    recovery_enabled:
      values.ADMIN_RECOVERY_ENABLED === "true",
    passed: passed,
    failed: names.length - passed,
    total: names.length,
    results: results
  };

  console.log(JSON.stringify(report, null, 2));

  return report;
}

// ============================================================
// END OF SECTION 33
// ADMIN RECOVERY PASSWORD RESET
// BUU LIBRARY QUEST
// ============================================================


