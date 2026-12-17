
function testStagingSetup() {
  const props =
    PropertiesService.getScriptProperties();

  const spreadsheetId =
    props.getProperty("SPREADSHEET_ID");

  const folderId =
    props.getProperty("CONTENT_ROOT_FOLDER_ID");

  const testOnly =
    props.getProperty("CONTENT_TEST_ONLY");

  const productionId =
    "13v-V1Ye-ih4L6jufMLL1uajfjCzfepic2PyNNUFhxmA";

  if (testOnly !== "YES") {
    throw new Error("TEST_PROJECT_REQUIRED");
  }

  if (!spreadsheetId || !folderId) {
    throw new Error("MISSING_CONFIGURATION");
  }

  if (spreadsheetId === productionId) {
    throw new Error("PRODUCTION_DATABASE_BLOCKED");
  }

  if (props.getProperty("CONTENT_STORAGE_MODE") === "JSON") {
    throw new Error("JSON_MODE_ENABLED_TOO_EARLY");
  }

  const ss =
    SpreadsheetApp.openById(spreadsheetId);

  const folder =
    DriveApp.getFolderById(folderId);

  const isPrivate =
    folder.getSharingAccess() ===
    DriveApp.Access.PRIVATE;

  if (!isPrivate) {
    throw new Error("FOLDER_NOT_PRIVATE");
  }

  const result = {
    status: "PASS",
    environment: "STAGING",
    spreadsheetName: ss.getName(),
    folderName: folder.getName(),
    privateFolder: isPrivate,
    testOnly: true,
    jsonMode: false,
    sheetCount: ss.getSheets().length
  };

  console.log(JSON.stringify(result, null, 2));

  return result;
}

function testStagingMigrationDryRun() {
  testStagingSetup();

  const result = contentDryRunMigrationTest();

  console.log(JSON.stringify(result, null, 2));

  if (
    result.verified !== true ||
    result.committed !== false ||
    result.question_count !== 40 ||
    result.stage_count !== 4
  ) {
    throw new Error("MIGRATION_DRY_RUN_FAILED");
  }

  console.log("PASS: MIGRATION_DRY_RUN");

  return result;
}

function testStagingCommitJSON() {
  // 1. ตรวจสอบว่าเป็น Staging
  testStagingSetup();

  // 2. ตรวจสอบ Dry-run อีกครั้ง
  const dryRun = contentDryRunMigrationTest();

  if (
    dryRun.verified !== true ||
    dryRun.committed !== false ||
    dryRun.question_count !== 40 ||
    dryRun.stage_count !== 4
  ) {
    throw new Error("DRY_RUN_NOT_READY");
  }

  // 3. ป้องกันการ Commit ซ้ำ
  const existing = contentGetActivePointer_();

  if (existing) {
    throw new Error("CONTENT_ALREADY_COMMITTED");
  }

  // 4. สร้างไฟล์ JSON จริง
  const pointer = contentMigrateFromSheet_(false);

  if (
    !pointer ||
    !pointer.file_id ||
    !pointer.content_version ||
    !pointer.hash
  ) {
    throw new Error("INVALID_COMMIT_RESULT");
  }

  // 5. ตรวจสอบข้อมูลหลัง Commit
  const result = testStagingVerifyJSON();

  console.log("PASS: JSON_COMMIT");

  return result;
}

function testStagingVerifyJSON() {
  testStagingSetup();

  const props =
    PropertiesService.getScriptProperties();

  // 1. อ่าน Active Pointer
  const pointer = contentGetActivePointer_();

  if (!pointer) {
    throw new Error("ACTIVE_POINTER_NOT_FOUND");
  }

  // 2. เปิดไฟล์ JSON จริง
  const file = DriveApp.getFileById(
    pointer.file_id
  );

  if (file.isTrashed()) {
    throw new Error("JSON_FILE_TRASHED");
  }

  // 3. ตรวจสอบสิทธิ์ไฟล์
  const isPrivate =
    file.getSharingAccess() ===
    DriveApp.Access.PRIVATE;

  if (!isPrivate) {
    throw new Error("JSON_FILE_NOT_PRIVATE");
  }

  // 4. ตรวจสอบตำแหน่งจัดเก็บ
  const expectedFolderId =
    props.getProperty("CONTENT_ROOT_FOLDER_ID");

  const parents = file.getParents();

  let correctFolder = false;

  while (parents.hasNext()) {
    if (
      parents.next().getId() ===
      expectedFolderId
    ) {
      correctFolder = true;
    }
  }

  if (!correctFolder) {
    throw new Error("JSON_WRONG_FOLDER");
  }

  // 5. ตรวจสอบ SHA-256
  const raw = file.getBlob()
    .getDataAsString("UTF-8");

  const actualHash = contentHash_(raw);

  if (actualHash !== pointer.hash) {
    throw new Error("JSON_HASH_MISMATCH");
  }

  // 6. อ่าน JSON ผ่าน Repository
  const doc = contentReadVersion_(pointer);

  // 7. อ่านข้อมูลต้นฉบับจาก Sheet
  const rows =
    getSheetDataAsObjects("Questions", false);

  const stages =
    getSheetDataAsObjects("Stages", false);

  // 8. ตรวจสอบทุก Field
  const verification =
    contentVerifyMigration_(rows, doc, stages);

  if (verification.verified !== true) {
    throw new Error("FIELD_VERIFICATION_FAILED");
  }

  // 9. ตรวจสอบจำนวนข้อมูล
  if (
    rows.length !== 40 ||
    doc.question_count !== 40 ||
    doc.questions.length !== 40 ||
    stages.length !== 4
  ) {
    throw new Error("QUESTION_COUNT_MISMATCH");
  }

  // 10. ตรวจสอบจำนวนข้อแต่ละด่าน
  const stageSummary = stages.map(stage => {
    const questions = doc.questions.filter(
      q => String(q.stage_id) ===
           String(stage.stage_id)
    );

    return {
      stage_id: stage.stage_id,
      question_count: questions.length
    };
  });

  if (
    stageSummary.some(
      stage => stage.question_count !== 10
    )
  ) {
    throw new Error("STAGE_COUNT_MISMATCH");
  }

  // 11. ตรวจสอบว่ายังไม่เปิด JSON Mode
  if (contentJsonMode_()) {
    throw new Error("JSON_MODE_ENABLED_TOO_EARLY");
  }

  // 12. สรุปผลโดยไม่แสดงเฉลย
  const result = {
    status: "PASS",
    environment: "STAGING",
    schema_version: doc.schema_version,
    content_version: doc.content_version,
    file_name: file.getName(),
    file_size_bytes: file.getSize(),
    private_file: isPrivate,
    correct_folder: correctFolder,
    hash_verified: true,
    field_verified: true,
    sheet_question_count: rows.length,
    json_question_count: doc.questions.length,
    stage_count: stages.length,
    stage_summary: stageSummary,
    json_mode_enabled: false
  };

  console.log(
    JSON.stringify(result, null, 2)
  );

  console.log("PASS: JSON_VERIFICATION");

  return result;
}

function testStagingRepositoryIntegration() {

  const props =
    PropertiesService.getScriptProperties();

  const results = [];

  function check(id, condition, description) {
    if (!condition) {
      console.error("FAIL: " + id + " - " + description);
      throw new Error(id + ": " + description);
    }

    results.push({
      test_id: id,
      status: "PASS",
      description: description
    });

    console.log("PASS: " + id + " - " + description);
  }

  // REP-01: Staging guard
  check(
    "REP-01",
    props.getProperty("CONTENT_TEST_ONLY") === "YES" &&
    !!props.getProperty("SPREADSHEET_ID") &&
    props.getProperty("SPREADSHEET_ID") !==
      "13v-V1Ye-ih4L6jufMLL1uajfjCzfepic2PyNNUFhxmA",
    "Staging environment"
  );

  // REP-02: JSON mode
  check(
    "REP-02",
    contentJsonMode_() === true,
    "JSON mode enabled"
  );

  // REP-03: Active version
  const pointer = contentGetActivePointer_();

  check(
    "REP-03",
    !!pointer &&
    !!pointer.file_id &&
    !!pointer.content_version &&
    !!pointer.hash,
    "Active content pointer"
  );

  const doc = contentReadVersion_(pointer);

  // REP-04: Repository read
  const questions = contentGetQuestions_();

  check(
    "REP-04",
    Array.isArray(questions) &&
    questions.length === 40 &&
    JSON.stringify(questions) ===
      JSON.stringify(doc.questions),
    "Repository returns 40 JSON questions"
  );

  // REP-05: Migration integrity
  const stages =
    getSheetDataAsObjects("Stages", false);

  const sheetQuestions =
    getSheetDataAsObjects("Questions", false);

  const verification =
    contentVerifyMigration_(
      sheetQuestions,
      doc,
      stages
    );

  check(
    "REP-05",
    verification.verified === true &&
    stages.length === 4,
    "JSON matches original Sheet data"
  );

  const stageResults = [];

  let validStageCounts = true;
  let validOrder = true;
  let safePayload = true;
  let validGameFields = true;

  const forbiddenFields = [
    "correct_answer",
    "explanation"
  ];

  for (const stage of stages) {

    // Actual GameManager question selection
    const gameQuestions =
      gameStageQuestions_(stage.stage_id);

    const expected =
      contentSelectStageQuestions_(
        questions,
        stage
      );

    if (gameQuestions.length !== 10) {
      validStageCounts = false;
    }

    if (
      JSON.stringify(gameQuestions) !==
      JSON.stringify(expected)
    ) {
      validOrder = false;
    }

    // Actual player payload sanitizer
    const publicQuestions =
      gameSanitizeQuestions_(gameQuestions);

    for (let i = 0; i < publicQuestions.length; i++) {

      const q = publicQuestions[i];
      const original = gameQuestions[i];

      if (
        forbiddenFields.some(
          key => Object.prototype.hasOwnProperty.call(q, key)
        )
      ) {
        safePayload = false;
      }

      if (
        q.question_id !== original.question_id ||
        q.stage_id !== original.stage_id ||
        q.question_text !== original.question_text ||
        q.question_number !== i + 1 ||
        q.option_a !== original.option_a ||
        q.option_b !== original.option_b ||
        q.option_c !== original.option_c ||
        q.option_d !== original.option_d ||
        q.image_url !== (original.image_url || "") ||
        q.score !== Number(original.score)
      ) {
        validGameFields = false;
      }
    }

    stageResults.push({
      stage_id: stage.stage_id,
      question_count: gameQuestions.length,
      public_question_count: publicQuestions.length
    });
  }

  // REP-06
  check(
    "REP-06",
    validStageCounts,
    "GameManager reads 10 questions per stage"
  );

  // REP-07
  check(
    "REP-07",
    validOrder,
    "Question selection matches JSON repository"
  );

  // REP-08
  check(
    "REP-08",
    safePayload,
    "Player payload excludes answers and explanations"
  );

  // REP-09
  check(
    "REP-09",
    validGameFields,
    "Game question fields preserved"
  );

  // REP-10
  const after = contentGetActivePointer_();

  check(
    "REP-10",
    JSON.stringify(pointer) === JSON.stringify(after),
    "Active content pointer unchanged"
  );

  const summary = {
    status: "PASS",
    environment: "STAGING",
    storage_mode: "JSON",
    content_version: pointer.content_version,
    total_questions: questions.length,
    total_stages: stages.length,
    passed: results.length,
    total_tests: 10,
    stage_results: stageResults,
    tests: results
  };

  console.log(JSON.stringify(summary, null, 2));
  console.log("PASS: REPOSITORY_INTEGRATION");

  return summary;
}

function testStagingSnapshotIntegration() {

  const props =
    PropertiesService.getScriptProperties();

  if (
    props.getProperty("CONTENT_TEST_ONLY") !== "YES" ||
    props.getProperty("SPREADSHEET_ID") ===
      "13v-V1Ye-ih4L6jufMLL1uajfjCzfepic2PyNNUFhxmA" ||
    !contentJsonMode_()
  ) {
    throw new Error("STAGING_JSON_REQUIRED");
  }

  const stage =
    getSheetDataAsObjects("Stages", false)
      .find(s =>
        String(s.status).toUpperCase() === "ACTIVE"
      );

  if (!stage) {
    throw new Error("ACTIVE_STAGE_NOT_FOUND");
  }

  const pointer = contentGetActivePointer_();

  const testId =
    "STAGING_TEST_" + Utilities.getUuid();

  // Create Free Play snapshot
  const attempt =
    contentPinSnapshot_("ATTEMPT", testId, stage);

  const attemptRead =
    contentReadSnapshot_("ATTEMPT", testId);

  if (
    attempt.questions.length !== 10 ||
    attempt.content_version !== pointer.content_version ||
    JSON.stringify(attempt) !== JSON.stringify(attemptRead)
  ) {
    throw new Error("SNAP-01_FAILED");
  }

  console.log("PASS: SNAP-01 - Free Play snapshot");

  // Read snapshot through GameManager
  const gameQuestions =
    gameAttemptQuestions_({
      attempt_id: testId,
      session_id: "",
      room_id: "FREE_PLAY",
      session_type: "FREE",
      stage_id: stage.stage_id
    });

  if (
    JSON.stringify(gameQuestions) !==
    JSON.stringify(attempt.questions)
  ) {
    throw new Error("SNAP-02_FAILED");
  }

  console.log("PASS: SNAP-02 - GameManager snapshot read");

  // Simulate training pin
  const training =
    contentPinSnapshot_("TRAINING", testId, stage);

  const trainingRead =
    contentReadSnapshot_("TRAINING", testId);

  if (
    training.questions.length !== 10 ||
    training.content_version !== pointer.content_version ||
    JSON.stringify(training) !== JSON.stringify(trainingRead)
  ) {
    throw new Error("SNAP-03_FAILED");
  }

  console.log("PASS: SNAP-03 - Training snapshot");

  // Repeated pin must reuse existing snapshot
  const trainingAgain =
    contentPinSnapshot_("TRAINING", testId, stage);

  if (
    JSON.stringify(training) !==
    JSON.stringify(trainingAgain)
  ) {
    throw new Error("SNAP-04_FAILED");
  }

  console.log("PASS: SNAP-04 - Training pin reuse");

  // Missing snapshot must fail closed
  let missingRejected = false;

  try {
    contentReadSnapshot_(
      "ATTEMPT",
      "MISSING_" + Utilities.getUuid()
    );
  } catch (err) {
    missingRejected =
      String(err.message).includes("SNAPSHOT_NOT_FOUND");
  }

  if (!missingRejected) {
    throw new Error("SNAP-05_FAILED");
  }

  console.log("PASS: SNAP-05 - Missing snapshot rejected");

  const result = {
    status: "PASS",
    test_id: testId,
    content_version: pointer.content_version,
    stage_id: stage.stage_id,
    attempt_questions: attempt.questions.length,
    training_questions: training.questions.length,
    passed: 5,
    total_tests: 5
  };

  console.log(JSON.stringify(result, null, 2));
  console.log("PASS: SNAPSHOT_INTEGRATION");

  return result;
}

function setupStagingAdminPassword() {

  const props =
    PropertiesService.getScriptProperties();

  if (
    props.getProperty("CONTENT_TEST_ONLY") !== "YES" ||
    !props.getProperty("SPREADSHEET_ID") ||
    props.getProperty("SPREADSHEET_ID") ===
      "13v-V1Ye-ih4L6jufMLL1uajfjCzfepic2PyNNUFhxmA"
  ) {
    throw new Error("STAGING_ONLY");
  }

  const lock = LockService.getScriptLock();

  lock.waitLock(30000);

  try {

    if (
      props.getProperty("ADMIN_SALT") ||
      props.getProperty("ADMIN_PASSCODE_HASH")
    ) {
      throw new Error("ADMIN_ALREADY_CONFIGURED");
    }

    const password =
      props.getProperty("ADMIN_NEW_PASSCODE");

    if (
      !password ||
      password.length < 12 ||
      password.length > 128 ||
      password !== password.trim()
    ) {
      throw new Error("INVALID_ADMIN_PASSWORD");
    }

    const admins =
      getSheetDataAsObjects("Admins", true);

    const activeAdmin = admins.some(a =>
      String(a.role).toUpperCase() === "SUPER_ADMIN" &&
      String(a.status).toUpperCase() === "ACTIVE"
    );

    if (!activeAdmin) {
      throw new Error("ACTIVE_SUPER_ADMIN_REQUIRED");
    }

    const salt =
      Utilities.getUuid() +
      Utilities.getUuid();

    const hash =
      hashPasscode(password, salt);

    props.setProperties({
      ADMIN_SALT: salt,
      ADMIN_PASSCODE_HASH: hash,
      ADMIN_PASSWORD_UPDATED_AT:
        new Date().toISOString()
    });

    props.deleteProperty("ADMIN_NEW_PASSCODE");

    console.log(
      "PASS: STAGING_ADMIN_PASSWORD_CONFIGURED"
    );

    return {
      status: "PASS",
      environment: "STAGING",
      password_configured: true
    };

  } finally {

    lock.releaseLock();

  }
}

function testStagingFirebaseConfiguration() {

  const props =
    PropertiesService.getScriptProperties();

  // TEST 1: Staging Environment
  const spreadsheetId =
    props.getProperty("SPREADSHEET_ID");

  if (
    props.getProperty("CONTENT_TEST_ONLY") !== "YES" ||
    !spreadsheetId ||
    spreadsheetId ===
      "13v-V1Ye-ih4L6jufMLL1uajfjCzfepic2PyNNUFhxmA"
  ) {
    throw new Error("STAGING_ONLY");
  }

  console.log("PASS: FB-01 Staging environment");

  // TEST 2: API Key
  const key =
    props.getProperty("FIREBASE_API_KEY");

  if (!key || !key.startsWith("AIza")) {
    throw new Error("FIREBASE_API_KEY_INVALID");
  }

  console.log("PASS: FB-02 API Key configured");

  // TEST 3: Firebase API connectivity
  const url =
    "https://identitytoolkit.googleapis.com" +
    "/v1/accounts:createAuthUri?key=" +
    encodeURIComponent(key);

  const response = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      providerId: "google.com",
      continueUri:
        "https://buu-library-quest-staging.firebaseapp.com"
    }),
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();

  const data = JSON.parse(
    response.getContentText()
  );

  if (status !== 200) {
    const message =
      data.error && data.error.message
        ? data.error.message
        : "UNKNOWN_ERROR";

    throw new Error(
      "FIREBASE_API_ERROR: " + message
    );
  }

  console.log("PASS: FB-03 Firebase API connection");

  // TEST 4: Google provider
  if (!data.authUri) {
    throw new Error("GOOGLE_AUTH_URI_NOT_FOUND");
  }

  console.log("PASS: FB-04 Google Auth URI");

  const result = {
    status: "PASS",
    environment: "STAGING",
    passed: 4,
    total_tests: 4
  };

  console.log(JSON.stringify(result, null, 2));

  console.log("PASS: FIREBASE_CONFIGURATION");

  return result;
}


function testStagingFirebaseProjectId() {

  const props =
    PropertiesService.getScriptProperties();

  if (
    props.getProperty("CONTENT_TEST_ONLY") !== "YES"
  ) {
    throw new Error("STAGING_ONLY");
  }

  console.log("PASS: FP-01 Staging environment");

  const projectId =
    props.getProperty("FIREBASE_PROJECT_ID");

  if (projectId !== "buu-library-quest-staging") {
    throw new Error("FIREBASE_PROJECT_ID_MISMATCH");
  }

  console.log("PASS: FP-02 Firebase Project ID");

  const apiKey =
    props.getProperty("FIREBASE_API_KEY");

  if (!apiKey || !apiKey.startsWith("AIza")) {
    throw new Error("FIREBASE_API_KEY_INVALID");
  }

  console.log("PASS: FP-03 Firebase API Key");

  console.log("PASS: FIREBASE_PROJECT_CONFIG 3/3");

  return {
    status: "PASS",
    passed: 3,
    total_tests: 3,
    project_id: projectId
  };
}

function testV10SnapshotReadOnly() {
  contentTestProperties_();
  if (!contentJsonMode_()) throw new Error('JSON_MODE_REQUIRED');
  const attempts=getSheetDataAsObjects('GameAttempts').filter(a=>String(a.room_id)==='FREE_PLAY');
  const attempt=attempts.reverse().find(a=>contentSnapshotRef_(contentSnapshotKey_('ATTEMPT',a.attempt_id)));
  if(!attempt) throw new Error('NOT_RUN: no existing Free Play snapshot');
  const t=Date.now(), first=contentReadSnapshot_('ATTEMPT',attempt.attempt_id), t2=Date.now();
  const second=contentReadSnapshot_('ATTEMPT',attempt.attempt_id);
  if(JSON.stringify(first)!==JSON.stringify(second)) throw new Error('SNAPSHOT_MISMATCH');
  console.log('PASS snapshot parity; read1 ms='+ (t2-t)+' read2 ms='+(Date.now()-t2));
  return {status:'PASS',question_count:first.questions.length};
}
