import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  setPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

// ==================================================
// BUU LIBRARY QUEST
// Google Authentication Only
// Version 2.0.0
// ==================================================

// ==================================================
// 1. FIREBASE CONFIGURATION
// ==================================================

const firebaseConfig = {
  apiKey: "AIzaSyAnHyQzGIBS-58Ji9N8O1jIaflqKwSm1pE",
  authDomain: "buu-library-quest-staging.firebaseapp.com",
  projectId: "buu-library-quest-staging",
  storageBucket: "buu-library-quest-staging.firebasestorage.app",
  messagingSenderId: "273272998548",
  appId: "1:273272998548:web:1f88e6a97fc1ec7ee80281",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
export { app, auth };

const GOOGLE_PROVIDER = "google.com";

const provider = new GoogleAuthProvider();

provider.setCustomParameters({
  prompt: "select_account",
});

// ==================================================
// 2. AUTHENTICATION STATE
// ==================================================

window.playerAuthReady = false;

let loginPromise = null;
let savedNickname = "";
let nicknameOwnerUid = "";

// จำเฉพาะในแท็บนี้ เพื่อให้รีเฟรชแล้วยังอยู่หน้าเดิม
// ปิดแท็บแล้วต้องเข้าสู่ระบบใหม่

const authReady = setPersistence(auth, browserSessionPersistence).then(() =>
  auth.authStateReady(),
);

// ==================================================
// 3. CUSTOM ERROR
// ==================================================

function createAuthError(code, message) {
  const error = new Error(message);

  error.code = code;

  return error;
}

// ==================================================
// 4. VALIDATE GOOGLE ACCOUNT
// ==================================================

async function requireGoogleUser(forceRefresh = false) {
  await authReady;

  const user = auth.currentUser;

  if (!user) {
    throw createAuthError(
      "player/login-required",
      "กรุณาเข้าสู่ระบบด้วย Google",
    );
  }

  const isGoogleAccount = user.providerData.some(
    (item) => item.providerId === GOOGLE_PROVIDER,
  );

  if (!isGoogleAccount) {
    throw createAuthError(
      "player/google-required",
      "ระบบรองรับเฉพาะบัญชี Google",
    );
  }

  const tokenResult = await user.getIdTokenResult(forceRefresh === true);

  // ตรวจสอบวิธีเข้าสู่ระบบจริง
  // ให้สอดคล้องกับ API.gs

  if (tokenResult.signInProvider !== GOOGLE_PROVIDER) {
    throw createAuthError(
      "player/google-required",
      "กรุณาเข้าสู่ระบบใหม่ด้วย Google",
    );
  }

  if (tokenResult.claims.sub !== user.uid) {
    throw createAuthError("player/invalid-token", "ข้อมูลบัญชีไม่ถูกต้อง");
  }

  // ป้องกันการเปลี่ยนบัญชีระหว่างรอ Token

  if (auth.currentUser?.uid !== user.uid) {
    throw createAuthError(
      "player/account-changed",
      "บัญชีมีการเปลี่ยนแปลง กรุณาลองใหม่",
    );
  }

  return {
    user,
    tokenResult,
  };
}

// ==================================================
// 5. ACCOUNT INFORMATION
// ==================================================

async function getUserInformation() {
  const { user, tokenResult } = await requireGoogleUser();

  return {
    uid: user.uid,

    firebase_uid: user.uid,

    email: user.email || "",

    username: user.email || "",

    displayName: user.displayName || "",

    photoURL: user.photoURL || "",

    provider: GOOGLE_PROVIDER,

    nickname: nicknameOwnerUid === user.uid ? savedNickname : "",

    idToken: tokenResult.token,
  };
}

// ==================================================
// 6. GOOGLE LOGIN
// ==================================================

window.loginWithGoogle = async function () {
  await authReady;

  // ป้องกันการเปิด Popup ซ้ำ

  if (loginPromise) {
    return loginPromise;
  }

  loginPromise = (async () => {
    await signInWithPopup(auth, provider);

    const player = await getUserInformation();

    if (nicknameOwnerUid !== player.uid) {
      savedNickname = "";
      nicknameOwnerUid = player.uid;
    }

    if (typeof postGameAPI === "function") {
      try { await postGameAPI("recordPlayerLogin", {}); } catch (e) { console.warn("Login log unavailable", e.message); }
    }
    return player;
  })();

  try {
    return await loginPromise;
  } finally {
    loginPromise = null;
  }
};

// ==================================================
// 7. CURRENT PLAYER
// ==================================================

window.getCurrentPlayer = async function () {
  await authReady;

  if (!auth.currentUser) {
    return null;
  }

  try {
    return await getUserInformation();
  } catch (error) {
    if (error.code === "player/google-required") {
      await signOut(auth);

      return null;
    }

    throw error;
  }
};

// ==================================================
// 8. FIREBASE ID TOKEN
// ==================================================

window.getPlayerToken = async function (forceRefresh = false) {
  const { tokenResult } = await requireGoogleUser(forceRefresh === true);

  return tokenResult.token;
};

// ==================================================
// 9. NORMALIZE PLAYER NICKNAME
// ==================================================

function normalizePlayerNickname(value) {
  const nickname = String(value || "")
    .normalize("NFKC")
    .trim();

  if (nickname.length < 2 || nickname.length > 40) {
    throw createAuthError(
      "player/invalid-nickname",
      "ชื่อเล่นต้องมี 2–40 ตัวอักษร",
    );
  }

  // ป้องกัน Control Characters

  if (/[\u0000-\u001F\u007F-\u009F]/.test(nickname)) {
    throw createAuthError(
      "player/invalid-nickname",
      "ชื่อเล่นมีอักขระที่ไม่อนุญาต",
    );
  }

  // ป้องกัน HTML Injection

  if (/[<>]/.test(nickname)) {
    throw createAuthError(
      "player/invalid-nickname",
      "ชื่อเล่นมีอักขระที่ไม่อนุญาต",
    );
  }

  // ป้องกัน Spreadsheet Formula Injection

  if (/^[=+\-@]/.test(nickname)) {
    throw createAuthError(
      "player/invalid-nickname",
      "ชื่อเล่นขึ้นต้นด้วยอักขระที่ไม่อนุญาต",
    );
  }

  return nickname;
}

window.normalizePlayerNickname = normalizePlayerNickname;

// ==================================================
// 10. SAVE PLAYER NICKNAME
// ==================================================

// ฟังก์ชันนี้เก็บชื่อเล่นในหน่วยความจำเท่านั้น
//
// ต้องเรียกหลังจาก Apps Script ยืนยันว่า
// playerAccount บันทึกชื่อเล่นสำเร็จแล้ว
//
// ห้ามใช้แทนการบันทึกลง PlayerAccounts
// และไม่แก้ไข Google Display Name

window.savePlayerNickname = async function (nickname) {
  const { user } = await requireGoogleUser();

  const cleanName = normalizePlayerNickname(nickname);

  savedNickname = cleanName;

  nicknameOwnerUid = user.uid;

  try {
    sessionStorage.setItem("buu-nickname:" + user.uid, cleanName);
  } catch (_) {}

  return cleanName;
};

// ==================================================
// 11. GET PLAYER NICKNAME
// ==================================================

window.getPlayerNickname = function () {
  if (!auth.currentUser || nicknameOwnerUid !== auth.currentUser.uid) {
    return "";
  }

  return savedNickname;
};

// ==================================================
// 12. GOOGLE LOGIN STATUS
// ==================================================

window.isPlayerLoggedIn = async function () {
  try {
    await requireGoogleUser();

    return true;
  } catch (error) {
    return false;
  }
};

// ==================================================
// 13. LOGOUT
// ==================================================

window.logoutPlayer = async function () {
  await authReady;

  if (loginPromise) {
    throw createAuthError(
      "player/login-in-progress",
      "กรุณารอให้การเข้าสู่ระบบเสร็จสิ้น",
    );
  }

  const uid = auth.currentUser?.uid || "";

  await signOut(auth);

  savedNickname = "";
  nicknameOwnerUid = "";

  try {
    if (uid) sessionStorage.removeItem("buu-nickname:" + uid);
    sessionStorage.removeItem("buu-place");
    sessionStorage.removeItem("buu-checkpoint");
  } catch (_) {}
};

// ==================================================
// 14. DISABLED LEGACY AUTHENTICATION
// ==================================================

// คงชื่อฟังก์ชันเดิมไว้ชั่วคราว
// ป้องกัน ReferenceError จาก main.js รุ่นเก่า
// แต่ไม่อนุญาตให้ Login ด้วย Password

async function legacyAuthDisabled() {
  throw createAuthError(
    "player/google-required",
    "ระบบรองรับการเข้าสู่ระบบด้วย Google เท่านั้น",
  );
}

window.registerPlayer = legacyAuthDisabled;

window.loginWithPassword = legacyAuthDisabled;

window.resetPlayerPassword = legacyAuthDisabled;

// ==================================================
// 15. ERROR MESSAGES
// ==================================================

window.getAuthErrorMessage = function (error) {
  const messages = {
    "player/login-required": "กรุณาเข้าสู่ระบบด้วย Google",

    "player/google-required": "ระบบรองรับการเข้าสู่ระบบด้วย Google เท่านั้น",

    "player/invalid-token":
      "ข้อมูลการเข้าสู่ระบบไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่",

    "player/account-changed": "บัญชีมีการเปลี่ยนแปลง กรุณาลองใหม่",

    "player/login-in-progress": "กรุณารอให้การเข้าสู่ระบบเสร็จสิ้น",

    "auth/popup-closed-by-user": "ยกเลิกการเข้าสู่ระบบด้วย Google",

    "auth/cancelled-popup-request": "ยกเลิกหน้าต่างเข้าสู่ระบบเดิม",

    "auth/popup-blocked": "กรุณาอนุญาตให้เว็บไซต์เปิดหน้าต่าง Popup",

    "auth/network-request-failed": "ไม่สามารถเชื่อมต่ออินเทอร์เน็ตได้",

    "auth/too-many-requests": "มีการร้องขอมากเกินไป กรุณารอสักครู่",

    "auth/user-disabled": "บัญชีนี้ถูกระงับการใช้งาน",

    "auth/user-token-expired": "การเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่",

    "auth/invalid-user-token": "ข้อมูลการเข้าสู่ระบบไม่ถูกต้อง",

    "auth/user-not-found": "ไม่พบบัญชีผู้เล่น",

    "auth/invalid-credential": "ไม่สามารถยืนยันบัญชี Google ได้",

    "auth/operation-not-allowed":
      "ยังไม่ได้เปิดใช้งาน Google Login ใน Firebase",

    "auth/unauthorized-domain": "เว็บไซต์ยังไม่ได้รับอนุญาตใน Firebase",

    "auth/account-exists-with-different-credential":
      "อีเมลนี้มีบัญชีจากวิธีเข้าสู่ระบบอื่น กรุณาติดต่อผู้ดูแลระบบ",

    "auth/internal-error": "ระบบเข้าสู่ระบบเกิดข้อผิดพลาด กรุณาลองใหม่",
  };

  return (
    messages[error?.code] || error?.message || "เกิดข้อผิดพลาด กรุณาลองใหม่"
  );
};

// ==================================================
// 16. AUTHENTICATION STATE LISTENER
// ==================================================

function initializeAuthListener() {
  onAuthStateChanged(
    auth,

    (user) => {
      const uid = user?.uid || "";

      if (nicknameOwnerUid !== uid) {
        savedNickname = "";
        nicknameOwnerUid = uid;
      }

      window.dispatchEvent(
        new CustomEvent("player-auth-changed", {
          detail: {
            loggedIn: Boolean(user),

            uid,

            email: user?.email || "",

            displayName: user?.displayName || "",
          },
        }),
      );
    },

    (error) => {
      window.dispatchEvent(
        new CustomEvent("player-auth-error", {
          detail: error,
        }),
      );
    },
  );
}

// ==================================================
// 17. AUTHENTICATION READY
// ==================================================

authReady
  .then(async () => {
    // ตรวจสอบบัญชีเดิมก่อนประกาศ Ready

    if (auth.currentUser) {
      try {
        try {
          const stored = sessionStorage.getItem(
            "buu-nickname:" + auth.currentUser.uid,
          );
          if (stored && !savedNickname) {
            savedNickname = stored;
            nicknameOwnerUid = auth.currentUser.uid;
          }
        } catch (_) {}
        await requireGoogleUser();
      } catch (error) {
        if (error.code === "player/google-required") {
          await signOut(auth);
        } else {
          throw error;
        }
      }
    }

    initializeAuthListener();

    window.playerAuthReady = true;

    window.dispatchEvent(new Event("player-auth-ready"));
  })
  .catch((error) => {
    window.playerAuthReady = false;

    console.error(
      "[BUU Library Quest] Authentication error:",
      error?.code || "unknown",
    );

    window.dispatchEvent(
      new CustomEvent("player-auth-error", {
        detail: error,
      }),
    );
  });

// ==================================================
// END OF AUTH.JS
// ==================================================
