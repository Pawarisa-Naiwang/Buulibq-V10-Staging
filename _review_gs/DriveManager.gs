
// ============================================================
// BUU LIBRARY QUEST
// DriveManager.gs
// Version 1.1.0
// Google Drive Asset Manager
// Admin Authentication / Secure Image Upload
// ============================================================


// ============================================================
// 1. CONFIGURATION
// ============================================================

const DRIVE_ROOT_NAME = "BUU_Library_Quest";

const DRIVE_SUBFOLDERS = [
  "Characters",
  "Stages",
  "Questions",
  "Backups",
  "Reports"
];

const DRIVE_PUBLIC_ASSET_FOLDERS = [
  "Characters",
  "Stages",
  "Questions"
];

const ALLOWED_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp"
];

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

const DRIVE_MIME_EXTENSIONS = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp"
};


// ============================================================
// 2. TEXT HELPER
// ============================================================

function driveText_(value) {

  return String(
    value === null || value === undefined
      ? ""
      : value
  ).trim();

}


// ============================================================
// 3. READ CACHED FOLDER IDS
// ============================================================

function driveReadFolderMap_() {

  const props =
    PropertiesService.getScriptProperties();

  const raw = props.getProperty(
    "DRIVE_FOLDER_IDS"
  );

  if (!raw) {
    return {};
  }

  try {

    const parsed = JSON.parse(raw);

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      return {};
    }

    return parsed;

  } catch (err) {

    console.warn(
      "DRIVE_FOLDER_IDS contains invalid JSON"
    );

    return {};

  }

}


// ============================================================
// 4. VERIFY FOLDER
// ============================================================

function driveGetValidFolder_(
  folderId,
  expectedName,
  parentId
) {

  const id = driveText_(folderId);

  if (!id) {
    return null;
  }

  try {

    const folder =
      DriveApp.getFolderById(id);

    if (folder.isTrashed()) {
      return null;
    }

    if (
      expectedName &&
      folder.getName() !== expectedName
    ) {
      return null;
    }

    if (parentId) {

      const parents = folder.getParents();

      let matched = false;

      while (parents.hasNext()) {

        const parent = parents.next();

        if (parent.getId() === parentId) {

          matched = true;
          break;

        }

      }

      if (!matched) {
        return null;
      }

    }

    return folder;

  } catch (err) {

    return null;

  }

}


// ============================================================
// 5. FIND EXISTING FOLDER
// ============================================================

function driveFindFolder_(
  iterator,
  folderName
) {

  const matches = [];

  while (iterator.hasNext()) {

    const folder = iterator.next();

    if (!folder.isTrashed()) {
      matches.push(folder);
    }

  }

  if (matches.length > 1) {

    throw new Error(
      "พบโฟลเดอร์ชื่อซ้ำ: " +
      folderName +
      " กรุณาตรวจสอบ Folder ID"
    );

  }

  return matches.length === 1
    ? matches[0]
    : null;

}


// ============================================================
// 6. ENSURE GOOGLE DRIVE FOLDER STRUCTURE
// ============================================================

// รักษาชื่อฟังก์ชันเดิม
// เพื่อรองรับ BackupManager.gs และไฟล์อื่น

function ensureDriveFolderStructure() {

  const props =
    PropertiesService.getScriptProperties();

  const cachedMap = driveReadFolderMap_();

  const folderMap = {};


  // ----------------------------------------------------------
  // 6.1 Root folder
  // ----------------------------------------------------------

  let rootFolder = driveGetValidFolder_(

    cachedMap.ROOT,

    DRIVE_ROOT_NAME,

    ""

  );

  if (!rootFolder) {

    rootFolder = driveFindFolder_(

      DriveApp.getFoldersByName(
        DRIVE_ROOT_NAME
      ),

      DRIVE_ROOT_NAME

    );

  }

  if (!rootFolder) {

    rootFolder = DriveApp.createFolder(
      DRIVE_ROOT_NAME
    );

  }

  const rootId = rootFolder.getId();

  folderMap.ROOT = rootId;


  // ----------------------------------------------------------
  // 6.2 Subfolders
  // ----------------------------------------------------------

  DRIVE_SUBFOLDERS.forEach(subName => {

    let subFolder = driveGetValidFolder_(

      cachedMap[subName],

      subName,

      rootId

    );

    if (!subFolder) {

      subFolder = driveFindFolder_(

        rootFolder.getFoldersByName(
          subName
        ),

        subName

      );

    }

    if (!subFolder) {

      subFolder = rootFolder.createFolder(
        subName
      );

    }

    folderMap[subName] = subFolder.getId();

  });


  // ----------------------------------------------------------
  // 6.3 Save folder IDs
  // ----------------------------------------------------------

  props.setProperty(

    "DRIVE_FOLDER_IDS",

    JSON.stringify(folderMap)

  );

  return folderMap;

}


// ============================================================
// 7. VALIDATE PUBLIC ASSET CATEGORY
// ============================================================

function driveValidateAssetCategory_(category) {

  const name =
    driveText_(category) || "Questions";

  if (!DRIVE_PUBLIC_ASSET_FOLDERS.includes(name)) {

    throw new Error(

      "หมวดหมู่อัปโหลดรูปภาพไม่ถูกต้อง " +

      "รองรับเฉพาะ Characters, Stages และ Questions"

    );

  }

  return name;

}


// ============================================================
// 8. VALIDATE MIME TYPE
// ============================================================

function driveValidateMimeType_(mimeType) {

  const mime =
    driveText_(mimeType).toLowerCase();

  if (!ALLOWED_MIME_TYPES.includes(mime)) {

    throw new Error(

      "รองรับเฉพาะไฟล์ PNG, JPEG และ WEBP"

    );

  }

  return mime;

}


// ============================================================
// 9. DECODE AND VALIDATE BASE64
// ============================================================

function driveDecodeBase64_(
  base64Data,
  mimeType
) {

  let raw = driveText_(base64Data);

  if (!raw) {

    throw new Error(
      "ไม่พบข้อมูลไฟล์รูปภาพ"
    );

  }


  // ----------------------------------------------------------
  // 9.1 Limit encoded input size
  // ----------------------------------------------------------

  const maxEncodedLength =

    Math.ceil(MAX_UPLOAD_BYTES / 3) * 4;

  if (raw.length > maxEncodedLength + 256) {

    throw new Error(
      "ขนาดไฟล์รูปภาพต้องไม่เกิน 2MB"
    );

  }


  // ----------------------------------------------------------
  // 9.2 Handle Data URI
  // ----------------------------------------------------------

  if (/^data:/i.test(raw)) {

    const match = raw.match(

      /^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/i

    );

    if (!match) {

      throw new Error(
        "รูปแบบ Data URI ไม่ถูกต้อง"
      );

    }

    const declaredMime =
      match[1].toLowerCase();

    if (declaredMime !== mimeType) {

      throw new Error(
        "ประเภทไฟล์ใน Data URI ไม่ตรงกับ MIME Type"
      );

    }

    raw = match[2];

  }


  // ----------------------------------------------------------
  // 9.3 Remove whitespace
  // ----------------------------------------------------------

  raw = raw.replace(/\s/g, "");


  // ----------------------------------------------------------
  // 9.4 Validate Base64 format
  // ----------------------------------------------------------

  if (
    !raw ||
    raw.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)
  ) {

    throw new Error(
      "ข้อมูล Base64 ไม่ถูกต้อง"
    );

  }

  if (raw.length > maxEncodedLength) {

    throw new Error(
      "ขนาดไฟล์รูปภาพต้องไม่เกิน 2MB"
    );

  }


  // ----------------------------------------------------------
  // 9.5 Decode Base64
  // ----------------------------------------------------------

  let bytes;

  try {

    bytes = Utilities.base64Decode(raw);

  } catch (err) {

    throw new Error(
      "ไม่สามารถถอดรหัสไฟล์รูปภาพได้"
    );

  }

  if (!bytes || bytes.length === 0) {

    throw new Error(
      "ไฟล์รูปภาพไม่มีข้อมูล"
    );

  }

  if (bytes.length > MAX_UPLOAD_BYTES) {

    throw new Error(
      "ขนาดไฟล์รูปภาพต้องไม่เกิน 2MB"
    );

  }

  return bytes;

}


// ============================================================
// 10. VERIFY IMAGE SIGNATURE
// ============================================================

// Apps Script byte arrays may contain signed bytes.
// Convert to unsigned bytes before checking signatures.

function driveDetectImageMime_(bytes) {

  if (!bytes || bytes.length < 12) {
    return "";
  }

  const b = bytes.map(
    value => value & 255
  );


  // ----------------------------------------------------------
  // PNG
  // ----------------------------------------------------------

  if (

    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4E &&
    b[3] === 0x47 &&
    b[4] === 0x0D &&
    b[5] === 0x0A &&
    b[6] === 0x1A &&
    b[7] === 0x0A

  ) {

    return "image/png";

  }


  // ----------------------------------------------------------
  // JPEG
  // ----------------------------------------------------------

  if (

    b[0] === 0xFF &&
    b[1] === 0xD8 &&
    b[2] === 0xFF

  ) {

    return "image/jpeg";

  }


  // ----------------------------------------------------------
  // WEBP: RIFF + WEBP
  // ----------------------------------------------------------

  if (

    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&

    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50

  ) {

    return "image/webp";

  }

  return "";

}


// ============================================================
// 11. VALIDATE IMAGE CONTENT
// ============================================================

function driveValidateImageContent_(
  bytes,
  mimeType
) {

  const detectedMime =
    driveDetectImageMime_(bytes);

  if (!detectedMime) {

    throw new Error(
      "ไม่พบลายเซ็นไฟล์รูปภาพที่รองรับ"
    );

  }

  if (detectedMime !== mimeType) {

    throw new Error(
      "ประเภทข้อมูลไฟล์จริงไม่ตรงกับ MIME Type"
    );

  }

  return true;

}


// ============================================================
// 12. GENERATE SAFE FILE NAME
// ============================================================

function driveBuildSafeFileName_(
  rawFileName,
  mimeType
) {

  let name =
    driveText_(rawFileName) || "asset";

  name = name.normalize("NFKC");

  // Remove original extension

  name = name.replace(/\.[^.]+$/, "");

  // Remove unsupported characters

  name = name.replace(
    /[^a-zA-Z0-9_-]/g,
    "_"
  );

  name = name.replace(/_+/g, "_");

  name = name.replace(/^_+|_+$/g, "");

  name = name.slice(0, 80);

  if (!name) {
    name = "asset";
  }

  const uniqueId = Utilities.getUuid()

    .replace(/-/g, "")

    .slice(0, 12);

  const extension =
    DRIVE_MIME_EXTENSIONS[mimeType];

  if (!extension) {

    throw new Error(
      "ไม่สามารถกำหนดนามสกุลไฟล์ได้"
    );

  }

  return (

    Date.now() +

    "_" +

    uniqueId +

    "_" +

    name +

    extension

  );

}


// ============================================================
// 13. BUILD IMAGE URL
// ============================================================

function driveBuildImageUrl_(
  fileId,
  resourceKey
) {

  const id = driveText_(fileId);

  if (!id) {

    throw new Error(
      "ไม่พบ Google Drive File ID"
    );

  }

  let url =

    "https://drive.google.com/thumbnail?id=" +

    encodeURIComponent(id) +

    "&sz=w1200";

  if (resourceKey) {

    url +=

      "&resourcekey=" +

      encodeURIComponent(resourceKey);

  }

  return url;

}


// ============================================================
// 14. ADMIN UPLOAD ASSET
// ============================================================

// Public player Google Login cannot upload assets.
// Only authenticated ADMIN or SUPER_ADMIN can upload.

function uploadAsset(token, payload) {


  // ----------------------------------------------------------
  // 14.1 Verify admin permission
  // ----------------------------------------------------------

  const session = checkAdminPermission(

    token,

    "ADMIN"

  );

  const p = payload || {};


  // ----------------------------------------------------------
  // 14.2 Validate request
  // ----------------------------------------------------------

  const mimeType = driveValidateMimeType_(

    p.mimeType

  );

  const category = driveValidateAssetCategory_(

    p.category

  );

  const rawFileName =

    driveText_(p.fileName) || "asset";


  // ----------------------------------------------------------
  // 14.3 Decode image
  // ----------------------------------------------------------

  const decodedBytes = driveDecodeBase64_(

    p.base64Data,

    mimeType

  );


  // ----------------------------------------------------------
  // 14.4 Validate actual file signature
  // ----------------------------------------------------------

  driveValidateImageContent_(

    decodedBytes,

    mimeType

  );


  // ----------------------------------------------------------
  // 14.5 Create safe filename
  // ----------------------------------------------------------

  const safeName = driveBuildSafeFileName_(

    rawFileName,

    mimeType

  );


  // ----------------------------------------------------------
  // 14.6 Resolve target folder
  // ----------------------------------------------------------

  const folderMap = withScriptLock(() => {

    return ensureDriveFolderStructure();

  });

  const targetFolder = driveGetValidFolder_(

    folderMap[category],

    category,

    folderMap.ROOT

  );

  if (!targetFolder) {

    throw new Error(
      "ไม่พบโฟลเดอร์สำหรับจัดเก็บรูปภาพ"
    );

  }


  // ----------------------------------------------------------
  // 14.7 Upload file
  // ----------------------------------------------------------

  let file = null;

  let result = null;

  try {

    const blob = Utilities.newBlob(

      decodedBytes,

      mimeType,

      safeName

    );

    file = targetFolder.createFile(blob);


    // --------------------------------------------------------
    // 14.8 Enable public view for game images only
    // --------------------------------------------------------

    file.setSharing(

      DriveApp.Access.ANYONE_WITH_LINK,

      DriveApp.Permission.VIEW

    );

    const fileId = file.getId();

    const resourceKey =
      file.getResourceKey() || "";

    const directUrl = driveBuildImageUrl_(

      fileId,

      resourceKey

    );


    // --------------------------------------------------------
    // 14.9 Preserve original response structure
    // --------------------------------------------------------

    result = {

      fileId: fileId,

      fileName: safeName,

      category: category,

      url: directUrl,

      webViewLink: file.getUrl(),

      mimeType: mimeType,

      sizeBytes: decodedBytes.length,

      uploadedAt: new Date().toISOString()

    };

  } catch (err) {


    // --------------------------------------------------------
    // 14.10 Roll back failed upload
    // --------------------------------------------------------

    if (file) {

      try {

        file.setTrashed(true);

      } catch (cleanupError) {

        console.error(

          "Failed to clean up uploaded asset: " +

          String(cleanupError.message || cleanupError)

        );

      }

    }

    console.error(

      "UPLOAD_ASSET failed: " +

      String(err.message || err)

    );

    throw new Error(

      "อัปโหลดหรือกำหนดสิทธิ์รูปภาพไม่สำเร็จ " +

      "กรุณาตรวจสอบสิทธิ์ Google Drive"

    );

  }


  // ----------------------------------------------------------
  // 14.11 Activity log
  // ----------------------------------------------------------

  try {

    logActivity(

      session.admin_id,

      "",

      "UPLOAD_ASSET",

      "Uploaded " +

      safeName +

      " (" +

      result.fileId +

      ") to " +

      category

    );

  } catch (logError) {

    console.warn(

      "UPLOAD_ASSET log failed: " +

      String(logError.message || logError)

    );

  }

  return result;

}


// ============================================================
// 15. TEST DRIVE MANAGER
// ============================================================

// Read-only test.
// Does not create folders or upload files.

function testDriveManager() {

  const checks = {

    ensureDriveFolderStructure:

      typeof ensureDriveFolderStructure === "function",

    uploadAsset:

      typeof uploadAsset === "function",

    driveReadFolderMap:

      typeof driveReadFolderMap_ === "function",

    driveGetValidFolder:

      typeof driveGetValidFolder_ === "function",

    driveFindFolder:

      typeof driveFindFolder_ === "function",

    driveValidateAssetCategory:

      typeof driveValidateAssetCategory_ === "function",

    driveValidateMimeType:

      typeof driveValidateMimeType_ === "function",

    driveDecodeBase64:

      typeof driveDecodeBase64_ === "function",

    driveDetectImageMime:

      typeof driveDetectImageMime_ === "function",

    driveValidateImageContent:

      typeof driveValidateImageContent_ === "function",

    driveBuildSafeFileName:

      typeof driveBuildSafeFileName_ === "function",

    driveBuildImageUrl:

      typeof driveBuildImageUrl_ === "function",

    checkAdminPermission:

      typeof checkAdminPermission === "function",

    withScriptLock:

      typeof withScriptLock === "function",

    logActivity:

      typeof logActivity === "function",

    DriveApp:

      typeof DriveApp !== "undefined",

    PropertiesService:

      typeof PropertiesService !== "undefined",

    Utilities:

      typeof Utilities !== "undefined"

  };

  let passed = 0;

  let missing = 0;

  console.log("==========================");

  console.log("DRIVE MANAGER TEST");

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
// 16. TEST DRIVE SECURITY
// ============================================================

// Tests validation rules only.
// Does not create, modify or delete Drive files.

function testDriveSecurity() {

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

  function expectError(callback) {

    try {

      callback();

      return false;

    } catch (err) {

      return true;

    }

  }

  console.log("==========================");

  console.log("DRIVE SECURITY TEST");

  console.log("==========================");


  // Test 1: PNG signature

  runTest("PNG signature", () => {

    return driveDetectImageMime_([

      0x89, 0x50, 0x4E, 0x47,

      0x0D, 0x0A, 0x1A, 0x0A,

      0, 0, 0, 0

    ]) === "image/png";

  });


  // Test 2: JPEG signature

  runTest("JPEG signature", () => {

    return driveDetectImageMime_([

      0xFF, 0xD8, 0xFF, 0xE0,

      0, 0, 0, 0,

      0, 0, 0, 0

    ]) === "image/jpeg";

  });


  // Test 3: WEBP signature

  runTest("WEBP signature", () => {

    return driveDetectImageMime_([

      0x52, 0x49, 0x46, 0x46,

      0, 0, 0, 0,

      0x57, 0x45, 0x42, 0x50

    ]) === "image/webp";

  });


  // Test 4: Reject unknown file signature

  runTest("Reject invalid image", () => {

    return driveDetectImageMime_(

      new Array(12).fill(0)

    ) === "";

  });


  // Test 5: Reject invalid MIME type

  runTest("Reject invalid MIME", () => {

    return expectError(() => {

      driveValidateMimeType_(
        "application/javascript"
      );

    });

  });


  // Test 6: Reject invalid Base64

  runTest("Reject invalid Base64", () => {

    return expectError(() => {

      driveDecodeBase64_(

        "INVALID@@@",

        "image/png"

      );

    });

  });


  // Test 7: Reject mismatched image type

  runTest("Reject MIME mismatch", () => {

    return expectError(() => {

      driveValidateImageContent_(

        [

          0x89, 0x50, 0x4E, 0x47,

          0x0D, 0x0A, 0x1A, 0x0A,

          0, 0, 0, 0

        ],

        "image/jpeg"

      );

    });

  });


  // Test 8: Allow Characters folder

  runTest("Allow Characters", () => {

    return driveValidateAssetCategory_(

      "Characters"

    ) === "Characters";

  });


  // Test 9: Allow Stages folder

  runTest("Allow Stages", () => {

    return driveValidateAssetCategory_(

      "Stages"

    ) === "Stages";

  });


  // Test 10: Allow Questions folder

  runTest("Allow Questions", () => {

    return driveValidateAssetCategory_(

      "Questions"

    ) === "Questions";

  });


  // Test 11: Block public backup upload

  runTest("Protect Backups folder", () => {

    return expectError(() => {

      driveValidateAssetCategory_(
        "Backups"
      );

    });

  });


  // Test 12: Block public report upload

  runTest("Protect Reports folder", () => {

    return expectError(() => {

      driveValidateAssetCategory_(
        "Reports"
      );

    });

  });


  // Test 13: Safe filename

  runTest("Safe filename", () => {

    const name = driveBuildSafeFileName_(

      "../../test<script>.exe",

      "image/png"

    );

    return (

      /^[a-zA-Z0-9_-]+\.png$/.test(name)

    );

  });


  // Test 14: Upload size limit

  runTest("2MB upload limit", () => {

    return MAX_UPLOAD_BYTES === 2097152;

  });


  // Test 15: Reject oversized input

  runTest("Reject oversized upload", () => {

    return expectError(() => {

      const oversized = "A".repeat(

        Math.ceil(MAX_UPLOAD_BYTES / 3) * 4 + 1024

      );

      driveDecodeBase64_(

        oversized,

        "image/png"

      );

    });

  });


  // Test 16: Image URL

  runTest("Image URL format", () => {

    return driveBuildImageUrl_(

      "TEST_FILE_ID",

      ""

    ) ===

      "https://drive.google.com/thumbnail?id=TEST_FILE_ID&sz=w1200";

  });


  // Test 17: Image URL resource key

  runTest("Image URL resource key", () => {

    return driveBuildImageUrl_(

      "TEST_FILE_ID",

      "TEST_RESOURCE_KEY"

    ).includes(

      "&resourcekey=TEST_RESOURCE_KEY"

    );

  });


  // Test 18: Folder configuration

  runTest("Folder configuration", () => {

    return (

      DRIVE_SUBFOLDERS.length === 5 &&

      DRIVE_PUBLIC_ASSET_FOLDERS.length === 3 &&

      DRIVE_SUBFOLDERS.includes("Backups") &&

      DRIVE_SUBFOLDERS.includes("Reports")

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
// END OF DriveManager.gs
// BUU LIBRARY QUEST
// ============================================================

