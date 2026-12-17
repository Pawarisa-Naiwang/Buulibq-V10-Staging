"use strict";

// ============================================================
// BUU Library Quest
// File: js/game-renderer.js
// BackendStore Compatibility Update
// PART 1/3
// ============================================================

/* =========================================================================
   1. RENDERER DATA CACHE
   ========================================================================= */

let rendererStages = [];
let rendererStagesPending = false;
let rendererStagesNextLoad = 0;

function getRendererStage() {
  const selectedId =
    document.getElementById("stageSelect")?.value || "";

  if (
    selectedId &&
    !rendererStagesPending &&
    Date.now() >= rendererStagesNextLoad &&
    typeof window.BackendStore?.getStages === "function"
  ) {
    rendererStagesPending = true;
    rendererStagesNextLoad = Date.now() + 60000;

    Promise.resolve()
      .then(() => window.BackendStore.getStages())
      .then((stages) => {
        if (Array.isArray(stages)) {
          rendererStages = stages;
        }
      })
      .catch((error) => {
        console.warn(
          "[Renderer] Stage preview unavailable",
          error
        );
      })
      .finally(() => {
        rendererStagesPending = false;
      });
  }

  return (
    rendererStages.find(
      (stage) =>
        String(stage.id || stage.stage_id) === selectedId
    ) || null
  );
}

/* =========================================================================
   2. CUSTOM PNG CHARACTER IMAGE CACHE
   ========================================================================= */

let customMeedeeImg = null;
let customMeedeeSrc = "";

function getCustomCharacterImage() {
  const stage =
    (typeof Game !== "undefined" ? Game.stage : null) ||
    getRendererStage();

  const src = String(
    stage?.characterImage ||
    stage?.character_image ||
    ""
  );

  if (!src) {
    customMeedeeImg = null;
    customMeedeeSrc = "";
    return null;
  }

  if (src !== customMeedeeSrc) {
    customMeedeeSrc = src;

    const img = new Image();

    img.src = src;

    customMeedeeImg = img;
  }

  return customMeedeeImg &&
    customMeedeeImg.complete &&
    customMeedeeImg.naturalWidth > 0
    ? customMeedeeImg
    : null;
}

/* =========================================================================
   3. 3D-STYLED MEEDEE CANVAS RENDERER
   ========================================================================= */

function drawMeedee(ctx, opts) {
  const {
    x,
    y,
    width,
    height,
    facing = 1,
    anim = "idle",
    emotion = "normal",
    time = 0,
    hasMagnifier = false,
    invulnFlash = false,
  } = opts;

  ctx.save();

  if (invulnFlash && Math.floor(time * 18) % 2 === 0) {
    ctx.globalAlpha = 0.45;
  }

  let bobY = 0;
  let squashX = 1;
  let squashY = 1;
  let tiltAngle = 0;

  let leftFootOffset = {
    x: 0,
    y: 0,
  };

  let rightFootOffset = {
    x: 0,
    y: 0,
  };

  let bookBobY = 0;
  let armRaise = 0;

  // ==========================================================
  // 3.1 Character Animation
  // ==========================================================

  if (anim === "idle") {
    bobY = Math.sin(time * 4.2) * 2.5;

    squashY =
      1 + Math.sin(time * 4.2) * 0.025;

    squashX =
      1 - Math.sin(time * 4.2) * 0.02;

    bookBobY =
      Math.sin(time * 4.2 - 0.6) * 2;

  } else if (anim === "walk") {
    const cycle = time * 10;

    bobY =
      -Math.abs(Math.sin(cycle)) * 3.5;

    tiltAngle = facing * 0.05;

    leftFootOffset.x =
      Math.sin(cycle) * 6;

    leftFootOffset.y =
      Math.min(0, Math.cos(cycle) * 4);

    rightFootOffset.x =
      -Math.sin(cycle) * 6;

    rightFootOffset.y =
      Math.min(0, -Math.cos(cycle) * 4);

    bookBobY =
      Math.sin(cycle * 2) * 1.8;

  } else if (anim === "run") {
    const cycle = time * 16;

    bobY =
      -Math.abs(Math.sin(cycle)) * 5;

    tiltAngle = facing * 0.13;

    squashX = 1.04;
    squashY = 0.96;

    leftFootOffset.x =
      Math.sin(cycle) * 9;

    leftFootOffset.y =
      Math.min(0, Math.cos(cycle) * 6);

    rightFootOffset.x =
      -Math.sin(cycle) * 9;

    rightFootOffset.y =
      Math.min(0, -Math.cos(cycle) * 6);

    bookBobY =
      Math.sin(cycle * 2) * 2.5;

  } else if (anim === "jump") {
    squashX = 0.91;
    squashY = 1.1;

    leftFootOffset.y = 3;
    rightFootOffset.y = -2;

    armRaise = -4;
    bookBobY = -3;

  } else if (anim === "fall") {
    squashX = 0.95;
    squashY = 1.06;

    leftFootOffset.y = -3;
    rightFootOffset.y = 2;

    armRaise = -6;
    bookBobY = -4;

  } else if (anim === "happy") {
    bobY =
      -Math.abs(Math.sin(time * 12)) * 8;

    squashY =
      1 + Math.sin(time * 12) * 0.06;

    armRaise = -5;

  } else if (anim === "hurt") {
    tiltAngle = -facing * 0.18;

    bobY =
      Math.sin(time * 28) * 2;
  }

  const cx = x + width / 2;
  const bottomY = y + height;

  // ==========================================================
  // 3.2 Ground Shadow
  // ==========================================================

  ctx.fillStyle = "rgba(28, 12, 54, 0.28)";

  ctx.beginPath();

  ctx.ellipse(
    cx,
    bottomY - 1,
    width * 0.36,
    5.5,
    0,
    0,
    Math.PI * 2
  );

  ctx.fill();

  ctx.translate(cx, bottomY + bobY);
  ctx.rotate(tiltAngle);
  ctx.scale(facing * squashX, squashY);

  // ==========================================================
  // 3.3 Custom Character Image
  // ==========================================================

  const customImg = getCustomCharacterImage();

  if (customImg) {
    ctx.drawImage(
      customImg,
      -width / 2,
      -height,
      width,
      height
    );

    ctx.restore();

    return;
  }

  // ==========================================================
  // 3.4 Default Character Scale
  // ==========================================================

  const s = height / 88;

  ctx.scale(s, s);

  const draw3DPill = (
    px,
    py,
    pw,
    ph,
    r,
    cLight,
    cMid,
    cDark
  ) => {
    const grad = ctx.createLinearGradient(
      px,
      py,
      px + pw,
      py + ph
    );

    grad.addColorStop(0, cLight);
    grad.addColorStop(0.55, cMid);
    grad.addColorStop(1, cDark);

    ctx.fillStyle = grad;

    ctx.beginPath();

    ctx.roundRect(
      px,
      py,
      pw,
      ph,
      r
    );

    ctx.fill();
  };

  // ==========================================================
  // 3.5 Feet & Yellow Ankle Cuffs
  // ==========================================================

  ctx.save();

  ctx.translate(
    -9 + leftFootOffset.x,
    -9 + leftFootOffset.y
  );

  draw3DPill(
    -8, -7, 16, 10, 5,
    "#FACC15",
    "#EAB308",
    "#CA8A04"
  );

  draw3DPill(
    -9, -3, 19, 12, 6,
    "#FFFFFF",
    "#F1F5F9",
    "#CBD5E1"
  );

  ctx.restore();

  ctx.save();

  ctx.translate(
    10 + rightFootOffset.x,
    -8 + rightFootOffset.y
  );

  draw3DPill(
    -8, -7, 16, 10, 5,
    "#FACC15",
    "#EAB308",
    "#CA8A04"
  );

  draw3DPill(
    -8, -3, 20, 12, 6,
    "#FFFFFF",
    "#F8FAFC",
    "#CBD5E1"
  );

  ctx.restore();

  // ==========================================================
  // 3.6 Purple 3D Torso & Backpack Straps
  // ==========================================================

  draw3DPill(
    -18, -39, 36, 27, 13,
    "#A855F7",
    "#7E22CE",
    "#581C87"
  );

  ctx.fillStyle = "rgba(255,255,255,0.22)";

  ctx.beginPath();

  ctx.ellipse(
    -6, -30, 6, 9,
    -0.3, 0, Math.PI * 2
  );

  ctx.fill();

  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";

  ctx.beginPath();

  ctx.moveTo(-13, -39);

  ctx.quadraticCurveTo(
    -17, -30, -12, -23
  );

  ctx.stroke();

  ctx.beginPath();

  ctx.moveTo(11, -39);

  ctx.quadraticCurveTo(
    15, -30, 10, -23
  );

  ctx.stroke();

  // Yellow Neck Collar

  draw3DPill(
    -16, -42, 32, 6.5, 3.2,
    "#FEF08A",
    "#FACC15",
    "#CA8A04"
  );

  // ==========================================================
  // 3.7 Round 3D Helmet Head
  // ==========================================================

  const headCenterY = -62;
  const headRx = 26;
  const headRy = 22.5;

  ctx.save();

  ctx.translate(
    22,
    headCenterY - 8
  );

  ctx.rotate(0.16);

  draw3DPill(
    -4, -15, 8, 17, 4,
    "#FEF08A",
    "#FACC15",
    "#CA8A04"
  );

  ctx.restore();

  draw3DPill(
    18,
    headCenterY - 6,
    9,
    15,
    4.5,
    "#9333EA",
    "#6B21A8",
    "#4C1D95"
  );

  draw3DPill(
    22,
    headCenterY - 3,
    5.5,
    9,
    2.8,
    "#FEF08A",
    "#FACC15",
    "#EAB308"
  );

  const helmetGrad = ctx.createRadialGradient(
    -7,
    headCenterY - 10,
    4,
    0,
    headCenterY,
    28
  );

  helmetGrad.addColorStop(0, "#C084FC");
  helmetGrad.addColorStop(0.5, "#7E22CE");
  helmetGrad.addColorStop(1, "#4C1D95");

  ctx.fillStyle = helmetGrad;

  ctx.beginPath();

  ctx.ellipse(
    0,
    headCenterY,
    headRx,
    headRy,
    0,
    0,
    Math.PI * 2
  );

  ctx.fill();

  // ==========================================================
  // 3.8 Dark Charcoal Top Center Stripe
  // ==========================================================

  ctx.save();

  ctx.beginPath();

  ctx.ellipse(
    0,
    headCenterY,
    headRx,
    headRy,
    0,
    0,
    Math.PI * 2
  );

  ctx.clip();

  const stripeGrad = ctx.createLinearGradient(
    0,
    headCenterY - 23,
    0,
    headCenterY - 8
  );

  stripeGrad.addColorStop(0, "#475569");
  stripeGrad.addColorStop(1, "#1E293B");

  ctx.fillStyle = stripeGrad;

  ctx.beginPath();

  ctx.moveTo(-5, headCenterY - 24);
  ctx.lineTo(7, headCenterY - 24);
  ctx.lineTo(5, headCenterY - 10);
  ctx.lineTo(-3, headCenterY - 10);

  ctx.closePath();

  ctx.fill();

  ctx.restore();

  // ==========================================================
  // 3.9 Visor Frame
  // ==========================================================

  const visorGrad = ctx.createLinearGradient(
    -18,
    headCenterY - 10,
    18,
    headCenterY + 16
  );

  visorGrad.addColorStop(0, "#F1F5F9");
  visorGrad.addColorStop(0.5, "#CBD5E1");
  visorGrad.addColorStop(1, "#94A3B8");

  ctx.fillStyle = visorGrad;

  ctx.beginPath();

  ctx.roundRect(
    -17.5,
    headCenterY - 9,
    37,
    25,
    12.5
  );

  ctx.fill();

  // ==========================================================
  // 3.10 Face Screen
  // ==========================================================

  const faceGrad = ctx.createRadialGradient(
    2,
    headCenterY + 2,
    2,
    2,
    headCenterY + 3,
    18
  );

  faceGrad.addColorStop(0, "#C084FC");
  faceGrad.addColorStop(1, "#9333EA");

  ctx.fillStyle = faceGrad;

  ctx.beginPath();

  ctx.roundRect(
    -14.5,
    headCenterY - 6.5,
    31,
    20,
    10
  );

  ctx.fill();

  // ==========================================================
  // 3.11 Expressive Eyes & Mouth
  // ==========================================================

  const eyeY = headCenterY + 1.5;

  if (emotion === "happy") {
    ctx.strokeStyle = "#1E1B4B";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";

    ctx.beginPath();

    ctx.arc(
      -5.5,
      eyeY + 1,
      4.2,
      Math.PI * 1.1,
      Math.PI * 1.9
    );

    ctx.stroke();

    ctx.beginPath();

    ctx.arc(
      8.5,
      eyeY + 1,
      4.2,
      Math.PI * 1.1,
      Math.PI * 1.9
    );

    ctx.stroke();

    ctx.fillStyle = "rgba(244, 114, 182, 0.55)";

    ctx.beginPath();

    ctx.ellipse(
      -9, eyeY + 4.5,
      3, 1.8,
      0, 0, Math.PI * 2
    );

    ctx.ellipse(
      12, eyeY + 4.5,
      3, 1.8,
      0, 0, Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle = "#4C0519";

    ctx.beginPath();

    ctx.arc(
      1.5,
      eyeY + 5.5,
      4.8,
      0,
      Math.PI
    );

    ctx.fill();

    ctx.fillStyle = "#FB7185";

    ctx.beginPath();

    ctx.arc(
      1.5,
      eyeY + 8,
      2.8,
      Math.PI,
      0
    );

    ctx.fill();

  } else if (emotion === "sad") {
    ctx.fillStyle = "#FFFFFF";

    ctx.beginPath();

    ctx.ellipse(
      -5, eyeY,
      4.4, 5,
      0, 0, Math.PI * 2
    );

    ctx.ellipse(
      8.5, eyeY,
      4.4, 5,
      0, 0, Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle = "#1E1B4B";

    ctx.beginPath();

    ctx.arc(
      -4.5,
      eyeY + 1,
      2.8,
      0,
      Math.PI * 2
    );

    ctx.arc(
      9,
      eyeY + 1,
      2.8,
      0,
      Math.PI * 2
    );

    ctx.fill();

    ctx.strokeStyle = "#3B0764";
    ctx.lineWidth = 2;

    ctx.beginPath();

    ctx.moveTo(-9, eyeY - 4);
    ctx.lineTo(-2, eyeY - 6);

    ctx.moveTo(5, eyeY - 6);
    ctx.lineTo(12, eyeY - 4);

    ctx.stroke();

    ctx.strokeStyle = "#4C0519";
    ctx.lineWidth = 2.2;

    ctx.beginPath();

    ctx.arc(
      1.8,
      eyeY + 10.5,
      3.8,
      Math.PI * 1.15,
      Math.PI * 1.85
    );

    ctx.stroke();

    const tearDrop = (time * 18) % 10;

    ctx.fillStyle = "#38BDF8";

    ctx.beginPath();

    ctx.arc(
      -7.5,
      eyeY + 4 + tearDrop * 0.6,
      2.2,
      0,
      Math.PI * 2
    );

    ctx.arc(
      11,
      eyeY + 4 + ((tearDrop + 5) % 10) * 0.6,
      2.2,
      0,
      Math.PI * 2
    );

    ctx.fill();

  } else {
    ctx.fillStyle = "#FFFFFF";

    ctx.beginPath();

    ctx.ellipse(
      -4.8, eyeY,
      4.6, 5.4,
      0, 0, Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle = "#1E1B4B";

    ctx.beginPath();

    ctx.ellipse(
      -4.2, eyeY + 0.5,
      3.1, 3.8,
      0, 0, Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle = "#FFFFFF";

    ctx.beginPath();

    ctx.arc(
      -5.3,
      eyeY - 1.2,
      1.3,
      0,
      Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle = "#FFFFFF";

    ctx.beginPath();

    ctx.ellipse(
      8.2, eyeY,
      4.6, 5.4,
      0, 0, Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle = "#1E1B4B";

    ctx.beginPath();

    ctx.ellipse(
      8.8, eyeY + 0.5,
      3.1, 3.8,
      0, 0, Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle = "#FFFFFF";

    ctx.beginPath();

    ctx.arc(
      7.7,
      eyeY - 1.2,
      1.3,
      0,
      Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle = "#4C0519";

    ctx.beginPath();

    ctx.arc(
      1.8,
      eyeY + 6.2,
      3.8,
      0,
      Math.PI
    );

    ctx.fill();

    ctx.fillStyle = "#F472B6";

    ctx.beginPath();

    ctx.arc(
      1.8,
      eyeY + 8.3,
      2.1,
      Math.PI,
      0
    );

    ctx.fill();
  }

  // ==========================================================
  // 3.12 Left Headphone & Tall Yellow Ear-Horn
  // ==========================================================

  ctx.save();

  ctx.translate(
    -22,
    headCenterY - 2
  );

  ctx.save();

  ctx.translate(0, -6);
  ctx.rotate(-0.14);

  draw3DPill(
    -4.5, -18, 9, 20, 4.5,
    "#FEF08A",
    "#FACC15",
    "#CA8A04"
  );

  ctx.restore();

  draw3DPill(
    -7, -8, 14, 17, 7,
    "#475569",
    "#1E293B",
    "#0F172A"
  );

  draw3DPill(
    -6, -7, 12, 15, 6,
    "#A855F7",
    "#7E22CE",
    "#581C87"
  );

  draw3DPill(
    -4.5, -4, 7, 9, 3.5,
    "#FEF08A",
    "#FACC15",
    "#EAB308"
  );

  ctx.restore();

  // ==========================================================
  // 3.13 Arms, Yellow Cuffs & Open Purple Book
  // ==========================================================

  ctx.save();

  ctx.translate(
    0,
    bookBobY + armRaise
  );

  draw3DPill(
    12, -31, 9, 7, 3.5,
    "#FEF08A",
    "#FACC15",
    "#CA8A04"
  );

  draw3DPill(
    17, -32, 9, 9, 4.5,
    "#FFFFFF",
    "#F1F5F9",
    "#CBD5E1"
  );

  ctx.save();

  ctx.translate(11, -27);

  ctx.fillStyle = "#FEFCE8";

  ctx.beginPath();

  ctx.moveTo(-10, -7);

  ctx.quadraticCurveTo(
    0, -11, 12, -8
  );

  ctx.lineTo(12, 5);

  ctx.quadraticCurveTo(
    0, 2, -10, 6
  );

  ctx.closePath();

  ctx.fill();

  const bookGrad = ctx.createLinearGradient(
    -11, -5, 13, 8
  );

  bookGrad.addColorStop(0, "#7E22CE");
  bookGrad.addColorStop(1, "#4C1D95");

  ctx.fillStyle = bookGrad;

  ctx.beginPath();

  ctx.moveTo(-11, -5);
  ctx.lineTo(1, -2);
  ctx.lineTo(13, -6);
  ctx.lineTo(13, 7);
  ctx.lineTo(1, 11);
  ctx.lineTo(-11, 7);

  ctx.closePath();

  ctx.fill();

  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 1.2;

  ctx.strokeRect(4, -1, 5, 4);

  ctx.restore();

  draw3DPill(
    -17, -34, 15, 10, 5,
    "#9333EA",
    "#7E22CE",
    "#581C87"
  );

  draw3DPill(
    -5, -34, 7, 10, 3.5,
    "#FEF08A",
    "#FACC15",
    "#CA8A04"
  );

  draw3DPill(
    0, -34, 10, 10, 5,
    "#FFFFFF",
    "#F8FAFC",
    "#CBD5E1"
  );

  // ==========================================================
  // 3.14 Magnifying Glass
  // ==========================================================

  if (hasMagnifier) {
    ctx.save();

    ctx.translate(21, -37);

    ctx.rotate(
      -0.35 + Math.sin(time * 5) * 0.08
    );

    draw3DPill(
      -2, 4, 4, 11, 2,
      "#92400E",
      "#78350F",
      "#451A03"
    );

    ctx.strokeStyle = "#FACC15";
    ctx.lineWidth = 3;

    ctx.fillStyle = "rgba(186, 230, 253, 0.65)";

    ctx.beginPath();

    ctx.arc(
      0, -2, 7.5,
      0, Math.PI * 2
    );

    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 1.4;

    ctx.beginPath();

    ctx.arc(
      -2,
      -4,
      3.5,
      Math.PI * 1.1,
      Math.PI * 1.6
    );

    ctx.stroke();

    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   4. START SCREEN ANIMATED PREVIEW LOOP
   ========================================================================= */

const previewCanvas =
  document.getElementById("previewMeedeeCanvas");

const previewCtx =
  previewCanvas?.getContext("2d") || null;

let previewTime = 0;

function renderStartPreview(dt) {
  const startScreen =
    document.getElementById("startScreen");

  if (
    !startScreen ||
    !previewCanvas ||
    !previewCtx
  ) {
    return;
  }

  if (startScreen.classList.contains("hidden")) {
    return;
  }

  previewTime += dt;

  previewCtx.clearRect(
    0,
    0,
    previewCanvas.width,
    previewCanvas.height
  );

  // ==========================================================
  // 4.1 Animated Sparkles
  // ==========================================================

  const sparkles = [
    {
      x: 42,
      y: 50,
      r: 5,
      phase: 0,
    },
    {
      x: 198,
      y: 60,
      r: 6,
      phase: 1.5,
    },
    {
      x: 38,
      y: 170,
      r: 4,
      phase: 3.1,
    },
    {
      x: 202,
      y: 160,
      r: 5,
      phase: 4.2,
    },
  ];

  sparkles.forEach((sp) => {
    const sc =
      0.6 +
      0.4 * Math.sin(
        previewTime * 4 + sp.phase
      );

    previewCtx.save();

    previewCtx.translate(
      sp.x,
      sp.y
    );

    previewCtx.scale(sc, sc);

    previewCtx.fillStyle = "#FACC15";

    previewCtx.beginPath();

    previewCtx.moveTo(
      0,
      -sp.r * 1.8
    );

    previewCtx.lineTo(
      sp.r * 0.5,
      -sp.r * 0.5
    );

    previewCtx.lineTo(
      sp.r * 1.8,
      0
    );

    previewCtx.lineTo(
      sp.r * 0.5,
      sp.r * 0.5
    );

    previewCtx.lineTo(
      0,
      sp.r * 1.8
    );

    previewCtx.lineTo(
      -sp.r * 0.5,
      sp.r * 0.5
    );

    previewCtx.lineTo(
      -sp.r * 1.8,
      0
    );

    previewCtx.lineTo(
      -sp.r * 0.5,
      -sp.r * 0.5
    );

    previewCtx.closePath();

    previewCtx.fill();

    previewCtx.restore();
  });

  // ==========================================================
  // 4.2 BackendStore Stage Preview
  // ==========================================================

  const st = getRendererStage();

  // ==========================================================
  // 4.3 Draw MEEDEE Preview
  // ==========================================================

  drawMeedee(previewCtx, {
    x: 52,
    y: 30,
    width: 136,
    height: 176,
    facing: 1,
    anim: "idle",
    emotion: "normal",
    time: previewTime,
    hasMagnifier: st?.theme === "opac",
  });
}

// ============================================================
// END OF PART 1/3
// ============================================================
// ============================================================
// BUU Library Quest
// File: js/game-renderer.js
// PART 2/3
// ============================================================

/* =========================================================================
   5. 3D-STYLED PARALLAX BACKGROUNDS (4 UNIQUE THEMES)
   ========================================================================= */

function drawChristmasBackground(ctx, w, h, camX, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#10233F");
  sky.addColorStop(0.55, "#1E3A5F");
  sky.addColorStop(1, "#F8E7C9");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const floorY = h - 70;
  for (let pane = 0; pane < 3; pane++) {
    const x = ((pane * 460) - camX * 0.15) % (w + 460);
    const drawX = x < -200 ? x + w + 460 : x;
    ctx.fillStyle = "#16324F";
    ctx.fillRect(drawX + 40, 70, 150, 110);
    ctx.strokeStyle = "#F8E7C9";
    ctx.lineWidth = 8;
    ctx.strokeRect(drawX + 40, 70, 150, 110);
    ctx.beginPath();
    ctx.moveTo(drawX + 115, 70);
    ctx.lineTo(drawX + 115, 180);
    ctx.moveTo(drawX + 40, 125);
    ctx.lineTo(drawX + 190, 125);
    ctx.stroke();
    ctx.fillStyle = "rgba(248,250,252,0.35)";
    for (let flake = 0; flake < 8; flake++) {
      const sy = 80 + ((time * 30 + flake * 18) % 90);
      ctx.beginPath();
      ctx.arc(drawX + 55 + flake * 16, sy, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#B91C1C";
    ctx.beginPath();
    ctx.arc(drawX + 115, 78, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#166534";
    ctx.fillRect(drawX + 108, 92, 14, 10);
    ctx.fillStyle = "#DC2626";
    ctx.fillRect(drawX + 58, 168, 16, 28);
    ctx.fillRect(drawX + 150, 168, 16, 28);
    ctx.fillStyle = "#F8FAFC";
    ctx.fillRect(drawX + 60, 172, 12, 4);
    ctx.fillRect(drawX + 152, 172, 12, 4);
  }

  ctx.fillStyle = "#7F1D1D";
  ctx.fillRect(0, floorY, w, h - floorY);
  ctx.fillStyle = "#FEE2E2";
  ctx.fillRect(0, floorY, w, 8);

  for (let group = 0; group < 2; group++) {
    const gx = ((group * 760) - camX * 0.35) % (w + 760);
    const x = gx < -180 ? gx + w + 760 : gx;
    ctx.fillStyle = "#14532D";
    ctx.beginPath();
    ctx.moveTo(x + 70, floorY - 20);
    ctx.lineTo(x + 150, floorY - 210);
    ctx.lineTo(x + 230, floorY - 20);
    ctx.fill();
    ctx.fillStyle = "#166534";
    ctx.beginPath();
    ctx.moveTo(x + 90, floorY - 70);
    ctx.lineTo(x + 150, floorY - 180);
    ctx.lineTo(x + 210, floorY - 70);
    ctx.fill();
    ctx.fillStyle = "#FDE68A";
    ctx.beginPath();
    ctx.moveTo(x + 150, floorY - 230);
    ctx.lineTo(x + 162, floorY - 205);
    ctx.lineTo(x + 138, floorY - 205);
    ctx.fill();
    ["#DC2626", "#FACC15", "#38BDF8", "#F472B6"].forEach((color, index) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + 110 + (index % 2) * 55, floorY - 60 - Math.floor(index / 2) * 48, 8, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = "#78350F";
    for (let shelf = 0; shelf < 4; shelf++) {
      ctx.fillRect(x + 280, floorY - 150 + shelf * 36, 170, 8);
    }
    ctx.fillRect(x + 270, floorY - 160, 10, 160);
    ctx.fillRect(x + 450, floorY - 160, 10, 160);
    const bookColors = ["#DC2626", "#166534", "#1D4ED8", "#CA8A04"];
    for (let book = 0; book < 8; book++) {
      ctx.fillStyle = bookColors[book % bookColors.length];
      ctx.fillRect(x + 292 + (book % 4) * 36, floorY - 142 + Math.floor(book / 4) * 36, 18, 28);
    }
    ctx.strokeStyle = "#FDE68A";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let light = 0; light < 8; light++) {
      const ly = floorY - 156 + Math.sin(time * 3 + light) * 3;
      ctx.lineTo(x + 286 + light * 20, ly);
    }
    ctx.stroke();

    ["#DC2626", "#166534", "#EAB308", "#2563EB"].forEach((color, index) => {
      ctx.fillStyle = color;
      ctx.fillRect(x + 500 + index * 28, floorY - 28 - (index % 2) * 10, 26, 28);
      ctx.fillStyle = "#FDE68A";
      ctx.fillRect(x + 508 + index * 28, floorY - 34 - (index % 2) * 10, 10, 8);
    });

    ctx.fillStyle = "#F8FAFC";
    ctx.beginPath();
    ctx.arc(x + 650, floorY - 58, 18, 0, Math.PI * 2);
    ctx.arc(x + 650, floorY - 28, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111827";
    ctx.fillRect(x + 642, floorY - 64, 4, 4);
    ctx.fillRect(x + 654, floorY - 64, 4, 4);
    ctx.fillStyle = "#F97316";
    ctx.beginPath();
    ctx.moveTo(x + 650, floorY - 60);
    ctx.lineTo(x + 662, floorY - 56);
    ctx.lineTo(x + 650, floorY - 52);
    ctx.fill();

    ctx.fillStyle = "#7F1D1D";
    ctx.fillRect(x + 40, floorY - 42, 90, 28);
    ctx.fillStyle = "#92400E";
    ctx.fillRect(x + 150, floorY - 36, 70, 22);
    ctx.fillStyle = "#F8FAFC";
    ctx.fillRect(x + 168, floorY - 48, 22, 8);
    ctx.strokeStyle = "#DC2626";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + 700, floorY - 70);
    ctx.lineTo(x + 712, floorY - 20);
    ctx.lineTo(x + 724, floorY - 70);
    ctx.stroke();
  }

  for (let flake = 0; flake < 40; flake++) {
    const sx = (flake * 47 - camX * 0.05 + time * 18) % (w + 20);
    const sy = (flake * 29 + time * 40) % (h - 40);
    ctx.fillStyle = flake % 5 === 0 ? "#FDE68A" : "rgba(255,255,255,0.85)";
    ctx.fillRect(sx, sy, flake % 4 === 0 ? 4 : 2, flake % 4 === 0 ? 4 : 2);
  }
}

function drawThemeBackground(ctx, w, h, camX, theme, time) {

  if (theme === "christmas") {
    drawChristmasBackground(ctx, w, h, camX, time);
    return;
  }

  if (theme !== "opac" && theme !== "explorer" && theme !== "haunted") {
    theme = "explorer";
  }

  // ==========================================================
  // 5.1 OPAC THEME
  // ==========================================================

  if (theme === "opac") {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);

    bgGrad.addColorStop(0, "#141129");
    bgGrad.addColorStop(0.55, "#261D4A");
    bgGrad.addColorStop(1, "#36265E");

    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const winSpacing = 540;
    const p1 = -(camX * 0.18) % winSpacing;

    for (
      let wx = p1 - winSpacing;
      wx < w + winSpacing;
      wx += winSpacing
    ) {
      const beamGrad = ctx.createLinearGradient(
        wx + 90,
        60,
        wx + 220,
        h
      );

      beamGrad.addColorStop(
        0,
        "rgba(186, 230, 253, 0.16)"
      );

      beamGrad.addColorStop(
        1,
        "rgba(186, 230, 253, 0.0)"
      );

      ctx.fillStyle = beamGrad;

      ctx.beginPath();

      ctx.moveTo(wx + 30, 70);
      ctx.lineTo(wx + 180, 70);
      ctx.lineTo(wx + 320, h);
      ctx.lineTo(wx - 40, h);

      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#0F172A";
      ctx.fillRect(wx + 24, 64, 162, 212);

      ctx.fillStyle = "#38BDF8";
      ctx.globalAlpha = 0.25;

      ctx.fillRect(wx + 30, 70, 150, 200);

      ctx.globalAlpha = 1;

      ctx.fillStyle = "#FEF9C3";

      ctx.beginPath();

      ctx.arc(
        wx + 135,
        115,
        22,
        0,
        Math.PI * 2
      );

      ctx.fill();

      ctx.fillStyle = "#1E293B";

      for (
        let sy = 76;
        sy < 265;
        sy += 16
      ) {
        ctx.fillRect(
          wx + 30,
          sy,
          150,
          6
        );
      }
    }

    // Investigation Boards

    const boardSpacing = 620;
    const p2 = -(camX * 0.35) % boardSpacing;

    for (
      let bx = p2 - boardSpacing + 240;
      bx < w + boardSpacing;
      bx += boardSpacing
    ) {
      const by = Math.max(95, h * 0.2);

      ctx.fillStyle = "#451A03";

      ctx.beginPath();

      ctx.roundRect(
        bx - 6,
        by - 6,
        212,
        142,
        10
      );

      ctx.fill();

      ctx.fillStyle = "#B45309";

      ctx.beginPath();

      ctx.roundRect(
        bx,
        by,
        200,
        130,
        6
      );

      ctx.fill();

      const cards = [
        {
          x: bx + 18,
          y: by + 18,
          w: 46,
          h: 38,
          c: "#FEFCE8",
        },
        {
          x: bx + 125,
          y: by + 22,
          w: 52,
          h: 42,
          c: "#FDE68A",
        },
        {
          x: bx + 65,
          y: by + 72,
          w: 58,
          h: 40,
          c: "#E0F2FE",
        },
      ];

      cards.forEach((cd) => {
        ctx.fillStyle = cd.c;

        ctx.fillRect(
          cd.x,
          cd.y,
          cd.w,
          cd.h
        );

        ctx.fillStyle = "#94A3B8";

        ctx.fillRect(
          cd.x + 6,
          cd.y + 8,
          cd.w - 12,
          4
        );

        ctx.fillRect(
          cd.x + 6,
          cd.y + 16,
          cd.w - 18,
          4
        );
      });

      // Red Investigation Strings

      ctx.strokeStyle = "#EF4444";
      ctx.lineWidth = 2.2;

      ctx.beginPath();

      ctx.moveTo(
        bx + 40,
        by + 24
      );

      ctx.lineTo(
        bx + 150,
        by + 28
      );

      ctx.lineTo(
        bx + 92,
        by + 78
      );

      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = "#DC2626";

      [
        [bx + 40, by + 24],
        [bx + 150, by + 28],
        [bx + 92, by + 78],
      ].forEach(([px, py]) => {
        ctx.beginPath();

        ctx.arc(
          px,
          py,
          4,
          0,
          Math.PI * 2
        );

        ctx.fill();
      });
    }

  // ==========================================================
  // 5.2 EXPLORER THEME
  // ==========================================================

  } else if (theme === "explorer") {
    const bgGrad = ctx.createLinearGradient(
      0,
      0,
      0,
      h
    );

    bgGrad.addColorStop(0, "#FEFCE8");
    bgGrad.addColorStop(0.5, "#F3E8FF");
    bgGrad.addColorStop(1, "#FCE7F3");

    ctx.fillStyle = bgGrad;

    ctx.fillRect(0, 0, w, h);

    const unitW = 680;
    const p1 = -(camX * 0.22) % unitW;

    for (
      let ux = p1 - unitW;
      ux < w + unitW;
      ux += unitW
    ) {

      // Library Windows

      ctx.fillStyle = "#7DD3FC";

      ctx.beginPath();

      ctx.arc(
        ux + 110,
        145,
        65,
        Math.PI,
        0
      );

      ctx.lineTo(ux + 175, 290);
      ctx.lineTo(ux + 45, 290);

      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#F59E0B";
      ctx.lineWidth = 6;

      ctx.stroke();

      // Window Light

      ctx.fillStyle = "rgba(254, 240, 138, 0.28)";

      ctx.beginPath();

      ctx.moveTo(ux + 50, 145);
      ctx.lineTo(ux + 170, 145);
      ctx.lineTo(ux + 250, h);
      ctx.lineTo(ux + 10, h);

      ctx.closePath();
      ctx.fill();

      // Bookshelves

      const sx = ux + 230;

      ctx.fillStyle = "#D97706";

      ctx.beginPath();

      ctx.roundRect(
        sx,
        85,
        210,
        260,
        10
      );

      ctx.fill();

      ctx.fillStyle = "#92400E";

      ctx.fillRect(
        sx + 10,
        95,
        190,
        240
      );

      const bookColors = [
        "#A855F7",
        "#F472B6",
        "#38BDF8",
        "#FACC15",
        "#34D399",
        "#FB7185",
      ];

      for (
        let row = 0;
        row < 4;
        row++
      ) {
        const ry = 145 + row * 56;

        ctx.fillStyle = "#D97706";

        ctx.fillRect(
          sx + 8,
          ry,
          194,
          7
        );

        for (
          let b = 0;
          b < 11;
          b++
        ) {
          ctx.fillStyle =
            bookColors[
              (row * 3 + b) %
              bookColors.length
            ];

          const bh =
            32 + ((b * 7) % 12);

          ctx.beginPath();

          ctx.roundRect(
            sx + 16 + b * 16,
            ry - bh,
            13,
            bh,
            2
          );

          ctx.fill();
        }
      }

      // Hanging Light

      ctx.strokeStyle = "#78350F";
      ctx.lineWidth = 3;

      ctx.beginPath();

      ctx.moveTo(ux + 540, 0);
      ctx.lineTo(ux + 540, 95);

      ctx.stroke();

      ctx.fillStyle = "#FACC15";

      ctx.beginPath();

      ctx.arc(
        ux + 540,
        110,
        22,
        Math.PI,
        0
      );

      ctx.fill();

      // Library Direction Sign

      ctx.fillStyle = "#7C3AED";

      ctx.beginPath();

      ctx.roundRect(
        ux + 475,
        175,
        130,
        32,
        8
      );

      ctx.fill();

      drawFittedText(
        ctx,
        "หมวดความรู้ทั่วไป →",
        ux + 540,
        191,
        114,
        {
          color: "#FFFFFF",
          maxSize: 12,
          clipX: ux + 479,
          clipY: 179,
          clipW: 122,
          clipH: 24
        }
      );
    }

    // Foreground Furniture

    const furnW = 580;
    const p2 = -(camX * 0.45) % furnW;

    const floorRef = h - 75;

    for (
      let fx = p2 - furnW;
      fx < w + furnW;
      fx += furnW
    ) {

      // Pink Sofa

      ctx.fillStyle = "#F472B6";

      ctx.beginPath();

      ctx.roundRect(
        fx + 60,
        floorRef - 62,
        135,
        48,
        16
      );

      ctx.fill();

      ctx.fillStyle = "#F9A8D4";

      ctx.beginPath();

      ctx.roundRect(
        fx + 52,
        floorRef - 38,
        150,
        30,
        12
      );

      ctx.fill();

      // Reading Table

      ctx.fillStyle = "#B45309";

      ctx.fillRect(
        fx + 260,
        floorRef - 42,
        120,
        10
      );

      ctx.fillRect(
        fx + 275,
        floorRef - 32,
        10,
        32
      );

      ctx.fillRect(
        fx + 355,
        floorRef - 32,
        10,
        32
      );

      // Table Lamp

      ctx.fillStyle = "#FACC15";

      ctx.beginPath();

      ctx.arc(
        fx + 320,
        floorRef - 62,
        14,
        Math.PI,
        0
      );

      ctx.fill();

      ctx.fillRect(
        fx + 318,
        floorRef - 62,
        4,
        20
      );
    }

  // ==========================================================
  // 5.3 HAUNTED THEME
  // ==========================================================

  } else if (theme === "haunted") {
    const bgGrad = ctx.createLinearGradient(
      0,
      0,
      0,
      h
    );

    bgGrad.addColorStop(0, "#0F0722");
    bgGrad.addColorStop(0.5, "#241247");
    bgGrad.addColorStop(1, "#3B1E6D");

    ctx.fillStyle = bgGrad;

    ctx.fillRect(0, 0, w, h);

    // Moon

    ctx.fillStyle = "#FEF9C3";

    ctx.beginPath();

    ctx.arc(
      w * 0.78,
      95,
      42,
      0,
      Math.PI * 2
    );

    ctx.fill();

    // Moon Glow

    ctx.fillStyle =
      "rgba(254, 249, 195, 0.14)";

    ctx.beginPath();

    ctx.arc(
      w * 0.78,
      95,
      68,
      0,
      Math.PI * 2
    );

    ctx.fill();

    const unitW = 600;
    const p1 = -(camX * 0.25) % unitW;

    for (
      let ux = p1 - unitW;
      ux < w + unitW;
      ux += unitW
    ) {

      // Haunted Library Windows

      ctx.fillStyle = "#1E1B4B";

      ctx.beginPath();

      ctx.arc(
        ux + 120,
        150,
        58,
        Math.PI,
        0
      );

      ctx.lineTo(
        ux + 178,
        300
      );

      ctx.lineTo(
        ux + 62,
        300
      );

      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#7C3AED";
      ctx.lineWidth = 4;

      ctx.stroke();

      // Haunted Bookshelves

      ctx.fillStyle = "#1E1035";

      ctx.beginPath();

      ctx.roundRect(
        ux + 250,
        90,
        200,
        260,
        8
      );

      ctx.fill();

      ctx.strokeStyle = "#581C87";
      ctx.lineWidth = 3;

      ctx.stroke();

      // Candle

      ctx.fillStyle = "#FEFCE8";

      ctx.fillRect(
        ux + 340,
        72,
        10,
        18
      );

      ctx.fillStyle = "#FACC15";

      ctx.beginPath();

      ctx.arc(
        ux + 345,
        66 + Math.sin(time * 8) * 1.5,
        5,
        0,
        Math.PI * 2
      );

      ctx.fill();
    }

    // Floating Animated Ghosts

    for (
      let i = 0;
      i < 5;
      i++
    ) {
      const baseGx =
        (
          i * 340 +
          time * 26 -
          camX * 0.3
        ) % (w + 300);

      const gx =
        baseGx < -150
          ? baseGx + w + 300
          : baseGx;

      const gy =
        75 +
        (i % 3) * 48 +
        Math.sin(
          time * 2.1 + i * 1.7
        ) * 14;

      ctx.save();

      ctx.translate(gx, gy);

      ctx.globalAlpha = 0.72;

      // Ghost Glow

      ctx.fillStyle =
        "rgba(224, 242, 254, 0.25)";

      ctx.beginPath();

      ctx.arc(
        0,
        0,
        32,
        0,
        Math.PI * 2
      );

      ctx.fill();

      // Ghost Body

      ctx.fillStyle = "#FFFFFF";

      ctx.beginPath();

      ctx.arc(
        0,
        -6,
        20,
        Math.PI,
        0
      );

      ctx.lineTo(20, 16);
      ctx.lineTo(13, 10);
      ctx.lineTo(6, 17);
      ctx.lineTo(0, 10);
      ctx.lineTo(-6, 17);
      ctx.lineTo(-13, 10);
      ctx.lineTo(-20, 16);

      ctx.closePath();

      ctx.fill();

      // Ghost Eyes

      ctx.fillStyle = "#1E1B4B";

      ctx.beginPath();

      ctx.arc(
        -6,
        -6,
        2.6,
        0,
        Math.PI * 2
      );

      ctx.arc(
        6,
        -6,
        2.6,
        0,
        Math.PI * 2
      );

      ctx.fill();

      // Ghost Mouth

      ctx.fillStyle = "#F472B6";

      ctx.beginPath();

      ctx.ellipse(
        0,
        0,
        3.2,
        2.2,
        0,
        0,
        Math.PI * 2
      );

      ctx.fill();

      ctx.restore();
    }

  // ==========================================================
  // 5.4 MASTER THEME
  // ==========================================================

  } else {
    const bgGrad = ctx.createLinearGradient(
      0,
      0,
      0,
      h
    );

    bgGrad.addColorStop(0, "#3B0764");
    bgGrad.addColorStop(0.45, "#7E22CE");
    bgGrad.addColorStop(0.8, "#F5D0FE");
    bgGrad.addColorStop(1, "#FEF9C3");

    ctx.fillStyle = bgGrad;

    ctx.fillRect(0, 0, w, h);

    // Golden Light Rays

    ctx.save();

    ctx.translate(
      w * 0.5,
      40
    );

    for (
      let r = 0;
      r < 10;
      r++
    ) {
      ctx.rotate(Math.PI / 10);

      ctx.fillStyle =
        "rgba(250, 204, 21, 0.08)";

      ctx.fillRect(
        -18,
        0,
        36,
        h
      );
    }

    ctx.restore();

    const grandW = 760;
    const p1 = -(camX * 0.25) % grandW;

    for (
      let gx = p1 - grandW;
      gx < w + grandW;
      gx += grandW
    ) {

      // Golden Pillars

      const pillarGrad = ctx.createLinearGradient(
        gx,
        0,
        gx + 42,
        0
      );

      pillarGrad.addColorStop(
        0,
        "#FACC15"
      );

      pillarGrad.addColorStop(
        0.5,
        "#FEF08A"
      );

      pillarGrad.addColorStop(
        1,
        "#CA8A04"
      );

      ctx.fillStyle = pillarGrad;

      ctx.fillRect(
        gx + 15,
        20,
        34,
        h - 80
      );

      // Grand Library Bookshelves

      ctx.fillStyle = "#581C87";

      ctx.beginPath();

      ctx.roundRect(
        gx + 75,
        25,
        250,
        h - 95,
        10
      );

      ctx.fill();

      ctx.strokeStyle = "#FACC15";
      ctx.lineWidth = 4;

      ctx.stroke();

      const colors = [
        "#FACC15",
        "#F472B6",
        "#38BDF8",
        "#C084FC",
        "#FEFCE8",
      ];

      for (
        let row = 0;
        row < 6;
        row++
      ) {
        const ry =
          75 + row * 52;

        ctx.fillStyle = "#FACC15";

        ctx.fillRect(
          gx + 82,
          ry,
          236,
          5
        );

        for (
          let b = 0;
          b < 13;
          b++
        ) {
          ctx.fillStyle =
            colors[
              (row + b) %
              colors.length
            ];

          ctx.fillRect(
            gx + 90 + b * 17,
            ry - 32,
            13,
            32
          );
        }
      }

      // Knowledge Portal Sign

      ctx.fillStyle = "#FACC15";

      ctx.beginPath();

      ctx.roundRect(
        gx + 375,
        110,
        175,
        36,
        12
      );

      ctx.fill();

      drawFittedText(
        ctx,
        "KNOWLEDGE PORTAL",
        gx + 462,
        128,
        155,
        {
          color: "#3B0764",
          maxSize: 13,
          clipX: gx + 381,
          clipY: 116,
          clipW: 163,
          clipH: 24
        }
      );

      // Knowledge Portal Desk

      const floorY = h - 75;

      ctx.fillStyle = "#FEFCE8";

      ctx.fillRect(
        gx + 365,
        floorY - 44,
        190,
        44
      );

      ctx.strokeStyle = "#FACC15";
      ctx.lineWidth = 3;

      ctx.strokeRect(
        gx + 365,
        floorY - 44,
        190,
        44
      );

      // Computer Monitor

      ctx.fillStyle = "#1E1B4B";

      ctx.fillRect(
        gx + 395,
        floorY - 82,
        46,
        32
      );

      ctx.fillStyle = "#38BDF8";

      ctx.fillRect(
        gx + 399,
        floorY - 78,
        38,
        24
      );

      // Knowledge Orb

      ctx.fillStyle = "#38BDF8";

      ctx.beginPath();

      ctx.arc(
        gx + 505,
        floorY - 66,
        18,
        0,
        Math.PI * 2
      );

      ctx.fill();

      ctx.strokeStyle = "#FACC15";
      ctx.lineWidth = 3;

      ctx.stroke();
    }

    // Floating Magical Books

    for (
      let m = 0;
      m < 7;
      m++
    ) {
      const mx =
        (
          m * 280 -
          camX * 0.4
        ) % (w + 200);

      const drawX =
        mx < -100
          ? mx + w + 200
          : mx;

      const my =
        120 +
        (m % 3) * 65 +
        Math.sin(
          time * 2.6 + m
        ) * 14;

      ctx.save();

      ctx.translate(
        drawX,
        my
      );

      ctx.rotate(
        Math.sin(
          time * 2 + m
        ) * 0.15
      );

      // Magical Book Glow

      ctx.fillStyle =
        "rgba(250, 204, 21, 0.32)";

      ctx.beginPath();

      ctx.arc(
        0,
        0,
        22,
        0,
        Math.PI * 2
      );

      ctx.fill();

      // Magical Book Cover

      ctx.fillStyle = "#7E22CE";

      ctx.fillRect(
        -12,
        -8,
        24,
        16
      );

      // Magical Book Pages

      ctx.fillStyle = "#FEFCE8";

      ctx.fillRect(
        -10,
        -6,
        20,
        12
      );

      ctx.restore();
    }
  }
}

// ============================================================
// END OF PART 2/3
// ============================================================
// ============================================================
// BUU Library Quest
// File: js/game-renderer.js
// PART 3/3
// ============================================================

/* =========================================================================
   6. GAME WORLD RENDERER
   ========================================================================= */

function drawFittedText(ctx, text, x, y, maxWidth, options) {
  const opts = options || {};
  const align = opts.align || "center";
  const maxSize = opts.maxSize || 14;
  const minSize = opts.minSize || 8;
  ctx.save();
  if (opts.clipW > 0 && opts.clipH > 0) {
    ctx.beginPath();
    ctx.rect(opts.clipX, opts.clipY, opts.clipW, opts.clipH);
    ctx.clip();
  }
  ctx.fillStyle = opts.color || "#4C1D95";
  ctx.textAlign = align;
  ctx.textBaseline = opts.baseline || "middle";
  let size = maxSize;
  const fontFor = function (px) {
    return 'bold ' + px + 'px "Chakra Petch", Thonburi, sans-serif';
  };
  ctx.font = fontFor(size);
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 0.5;
    ctx.font = fontFor(size);
  }
  const measured = Math.max(ctx.measureText(text).width, 1);
  if (measured > maxWidth) {
    ctx.translate(x, y);
    ctx.scale(maxWidth / measured, 1);
    ctx.fillText(text, 0, 0);
  } else {
    ctx.fillText(text, x, y);
  }
  ctx.restore();
}

function renderGameWorld(time) {
  const w = window.innerWidth;
  const h = window.innerHeight;

  ctx.clearRect(0, 0, w, h);

  const activeTheme =
    Game.stage?.theme ||
    getRendererStage()?.theme ||
    "explorer";

  drawThemeBackground(
    ctx,
    w,
    h,
    Game.camera.x,
    activeTheme,
    time
  );

  if (!Game.level) return;

  const lvl = Game.level;

  const desiredScreenGroundY =
    h - Math.max(105, h * 0.17);

  const offsetY =
    desiredScreenGroundY - lvl.groundY;

  ctx.save();

  if (Game.screenShake > 0) {
    const mag = Game.screenShake * 18;

    ctx.translate(
      (Math.random() - 0.5) * mag,
      (Math.random() - 0.5) * mag
    );
  }

  ctx.translate(-Game.camera.x, offsetY);

  // ==========================================================
  // 6.1 Render 2.5D/3D Beveled Platforms
  // ==========================================================

  const themePalette = {
    opac: {
      top: "#7C3AED",
      front: "#312E81",
      trim: "#FACC15",
    },

    explorer: {
      top: "#F472B6",
      front: "#7E22CE",
      trim: "#FEF08A",
    },

    haunted: {
      top: "#6D28D9",
      front: "#1E1B4B",
      trim: "#38BDF8",
    },

    christmas: {
      top: "#166534",
      front: "#7F1D1D",
      trim: "#FDE68A",
    },

    master: {
      top: "#FACC15",
      front: "#6B21A8",
      trim: "#FEFCE8",
    },
  }[activeTheme] || {
    top: "#7C3AED",
    front: "#4C1D95",
    trim: "#FACC15",
  };

  for (const plat of lvl.platforms) {
    if (
      plat.x + plat.w < Game.camera.x - 80 ||
      plat.x > Game.camera.x + w + 80
    ) {
      continue;
    }

    ctx.fillStyle =
      plat.type === "moving"
        ? "#38BDF8"
        : themePalette.trim;

    ctx.beginPath();

    ctx.roundRect(
      plat.x,
      plat.y - 6,
      plat.w,
      12,
      6
    );

    ctx.fill();

    const pGrad = ctx.createLinearGradient(
      plat.x,
      plat.y,
      plat.x,
      plat.y + plat.h
    );

    pGrad.addColorStop(
      0,
      plat.type === "moving"
        ? "#0284C7"
        : themePalette.top
    );

    pGrad.addColorStop(
      0.25,
      themePalette.front
    );

    pGrad.addColorStop(1, "#1E1035");

    ctx.fillStyle = pGrad;

    ctx.beginPath();

    ctx.roundRect(
      plat.x,
      plat.y,
      plat.w,
      plat.h,
      plat.type === "ground" ||
      plat.type === "goal"
        ? [6, 6, 0, 0]
        : 8
    );

    ctx.fill();

    ctx.fillStyle =
      "rgba(255,255,255,0.25)";

    ctx.fillRect(
      plat.x + 6,
      plat.y + 4,
      plat.w - 12,
      3.5
    );
  }

  // ==========================================================
  // 6.2 Render Checkpoints
  // ==========================================================

  for (const cp of lvl.checkpoints) {
    ctx.fillStyle = "#CBD5E1";

    ctx.fillRect(
      cp.x + 14,
      cp.y,
      6,
      cp.h
    );

    ctx.fillStyle = "#FACC15";

    ctx.beginPath();

    ctx.arc(
      cp.x + 17,
      cp.y,
      7,
      0,
      Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle =
      cp.activated
        ? "#10B981"
        : "#A855F7";

    ctx.beginPath();

    ctx.moveTo(
      cp.x + 20,
      cp.y + 6
    );

    ctx.lineTo(
      cp.x + 54,
      cp.y + 18 + Math.sin(time * 5) * 2
    );

    ctx.lineTo(
      cp.x + 20,
      cp.y + 32
    );

    ctx.closePath();
    ctx.fill();

    if (cp.activated) {
      ctx.fillStyle = "#FFFFFF";

      ctx.font =
        'bold 11px "Chakra Petch", sans-serif';

      ctx.fillText(
        "✓",
        cp.x + 26,
        cp.y + 22
      );
    }
  }

  // ==========================================================
  // 6.3 Render Floating Glowing Question Books
  // ==========================================================

  for (const book of lvl.questionBooks) {
    if (book.collected) continue;

    const by =
      book.y + Math.sin(book.bobPhase) * 6;

    const cx =
      book.x + book.w / 2;

    const cy =
      by + book.h / 2;

    const glow = ctx.createRadialGradient(
      cx,
      cy,
      4,
      cx,
      cy,
      30
    );

    glow.addColorStop(
      0,
      "rgba(250, 204, 21, 0.78)"
    );

    glow.addColorStop(
      1,
      "rgba(250, 204, 21, 0)"
    );

    ctx.fillStyle = glow;

    ctx.beginPath();

    ctx.arc(
      cx,
      cy,
      30,
      0,
      Math.PI * 2
    );

    ctx.fill();

    ctx.save();

    ctx.translate(cx, cy);

    ctx.rotate(
      Math.sin(book.bobPhase * 0.7) * 0.08
    );

    ctx.fillStyle = "#7E22CE";

    ctx.beginPath();

    ctx.roundRect(
      -16,
      -13,
      32,
      26,
      5
    );

    ctx.fill();

    ctx.strokeStyle = "#FACC15";
    ctx.lineWidth = 2.5;

    ctx.stroke();

    ctx.fillStyle = "#FEFCE8";

    ctx.fillRect(
      -12,
      -10,
      24,
      20
    );

    ctx.fillStyle = "#7E22CE";

    ctx.fillRect(
      -1,
      -10,
      2,
      20
    );

    ctx.fillStyle = "#D97706";

    ctx.font =
      'bold 14px "Chakra Petch", sans-serif';

    ctx.textAlign = "center";

    ctx.fillText("?", 0, 5);

    ctx.restore();
  }

  // ==========================================================
  // 6.4 Render Inchworms
  // ==========================================================

  for (const w of lvl.worms) {
    const inch =
      Math.sin(w.phase) * 3;

    const dir =
      w.vx >= 0 ? 1 : -1;

    ctx.save();

    ctx.translate(
      w.x + w.w / 2,
      w.y + w.h
    );

    ctx.scale(dir, 1);

    const segColors = [
      "#84CC16",
      "#A3E635",
      "#65A30D",
      "#BEF264",
    ];

    for (let s = 0; s < 4; s++) {
      const sx =
        -12 + s * 8;

      const sy =
        -7 -
        (
          s === 1 || s === 2
            ? Math.abs(inch)
            : 0
        );

      ctx.fillStyle = segColors[s];

      ctx.beginPath();

      ctx.arc(
        sx,
        sy,
        s === 3 ? 8.5 : 7,
        0,
        Math.PI * 2
      );

      ctx.fill();

      ctx.strokeStyle = "#365314";
      ctx.lineWidth = 1.5;

      ctx.stroke();
    }

    ctx.fillStyle = "#FFFFFF";

    ctx.beginPath();

    ctx.arc(
      14,
      -9,
      3,
      0,
      Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle = "#0F172A";

    ctx.beginPath();

    ctx.arc(
      15,
      -9,
      1.6,
      0,
      Math.PI * 2
    );

    ctx.fill();

    ctx.restore();
  }

  // ==========================================================
  // 6.5 Render Goal Circulation Desk & Owl Librarian
  // ==========================================================

  const gd = lvl.goalDesk;

  const isAngry =
    gd.owlAngryTimer > 0;

  const isHappy =
    gd.owlHappy;

  ctx.save();

  ctx.translate(
    gd.x + gd.w / 2,

    gd.y +
      8 +
      (
        isAngry
          ? Math.sin(time * 25) * 3
          : isHappy
            ? -Math.abs(Math.sin(time * 10)) * 7
            : Math.sin(time * 3) * 2
      )
  );

  // Owl Body

  ctx.fillStyle =
    isAngry
      ? "#DC2626"
      : isHappy
        ? "#9333EA"
        : "#78350F";

  ctx.beginPath();

  ctx.ellipse(
    0,
    0,
    26,
    30,
    0,
    0,
    Math.PI * 2
  );

  ctx.fill();

  // Owl Belly

  ctx.fillStyle = "#FEF3C7";

  ctx.beginPath();

  ctx.ellipse(
    0,
    6,
    17,
    19,
    0,
    0,
    Math.PI * 2
  );

  ctx.fill();

  // Owl Eyes

  if (isHappy) {
    ctx.strokeStyle = "#1E1B4B";
    ctx.lineWidth = 3;

    ctx.beginPath();

    ctx.arc(
      -9,
      -7,
      6,
      Math.PI * 1.1,
      Math.PI * 1.9
    );

    ctx.stroke();

    ctx.beginPath();

    ctx.arc(
      9,
      -7,
      6,
      Math.PI * 1.1,
      Math.PI * 1.9
    );

    ctx.stroke();

  } else {
    ctx.fillStyle = "#FFFFFF";

    ctx.beginPath();

    ctx.arc(
      -9,
      -8,
      8,
      0,
      Math.PI * 2
    );

    ctx.arc(
      9,
      -8,
      8,
      0,
      Math.PI * 2
    );

    ctx.fill();

    ctx.fillStyle = "#0F172A";

    ctx.beginPath();

    ctx.arc(
      -9,
      -8,
      4,
      0,
      Math.PI * 2
    );

    ctx.arc(
      9,
      -8,
      4,
      0,
      Math.PI * 2
    );

    ctx.fill();
  }

  // Angry Eyebrows

  if (isAngry) {
    ctx.strokeStyle = "#FEF08A";
    ctx.lineWidth = 3.5;

    ctx.beginPath();

    ctx.moveTo(-16, -16);
    ctx.lineTo(-3, -11);

    ctx.moveTo(16, -16);
    ctx.lineTo(3, -11);

    ctx.stroke();
  }

  // Owl Beak

  ctx.fillStyle = "#FACC15";

  ctx.beginPath();

  ctx.moveTo(-4, -3);
  ctx.lineTo(4, -3);
  ctx.lineTo(0, 4);

  ctx.closePath();
  ctx.fill();

  // Owl Glasses

  ctx.strokeStyle = "#FACC15";
  ctx.lineWidth = 2;

  ctx.strokeRect(
    -17,
    -15,
    16,
    14
  );

  ctx.strokeRect(
    1,
    -15,
    16,
    14
  );

  ctx.restore();

  // Circulation Desk

  const deskGrad = ctx.createLinearGradient(
    gd.x,
    gd.y + 20,
    gd.x,
    gd.y + gd.h
  );

  deskGrad.addColorStop(
    0,
    "#FACC15"
  );

  deskGrad.addColorStop(
    0.18,
    "#7E22CE"
  );

  deskGrad.addColorStop(
    1,
    "#4C1D95"
  );

  ctx.fillStyle = deskGrad;

  ctx.beginPath();

  ctx.roundRect(
    gd.x,
    gd.y + 20,
    gd.w,
    gd.h - 20,
    12
  );

  ctx.fill();

  ctx.strokeStyle = "#FEF08A";
  ctx.lineWidth = 3;

  ctx.stroke();

  // Circulation Desk Sign

  const signX = gd.x + 8;
  const signY = gd.y + 38;
  const signW = gd.w - 16;
  const signH = 40;

  ctx.fillStyle = "#FEFCE8";

  ctx.beginPath();

  ctx.roundRect(
    signX,
    signY,
    signW,
    signH,
    8
  );

  ctx.fill();

  drawFittedText(
    ctx,
    "เคาน์เตอร์ยืม-คืน",
    signX + signW / 2,
    signY + signH / 2 + 1,
    signW - 12,
    {
      color: "#4C1D95",
      maxSize: 15,
      minSize: 9,
      clipX: signX + 4,
      clipY: signY + 2,
      clipW: signW - 8,
      clipH: signH - 4
    }
  );

  // ==========================================================
  // 6.6 Render Main Character: MEEDEE
  // ==========================================================

  drawMeedee(ctx, {
    x: Game.player.x,
    y: Game.player.y,
    width: Game.player.w,
    height: Game.player.h,
    facing: Game.player.facing,
    anim: Game.player.anim,
    emotion: Game.player.emotion,
    time,
    hasMagnifier: activeTheme === "opac",
    invulnFlash: Game.player.invulnTimer > 0,
  });

  // ==========================================================
  // 6.7 Directional Arrow
  // Pointing to Nearest Uncollected Question Book
  // ==========================================================

  if (Game.showMissingBookArrow) {
    const uncollected =
      lvl.questionBooks.filter(
        (b) => !b.collected
      );

    if (uncollected.length > 0) {
      uncollected.sort(
        (a, b) =>
          Math.abs(a.x - Game.player.x) -
          Math.abs(b.x - Game.player.x)
      );

      const targetBook =
        uncollected[0];

      const dirToBook =
        targetBook.x < Game.player.x
          ? -1
          : 1;

      const arrowX =
        Game.player.x +
        Game.player.w / 2 +
        dirToBook * 55 +
        Math.sin(time * 8) * 6;

      const arrowY =
        Game.player.y + 15;

      ctx.save();

      ctx.translate(
        arrowX,
        arrowY
      );

      ctx.scale(dirToBook, 1);

      ctx.fillStyle = "#FACC15";
      ctx.strokeStyle = "#7E22CE";
      ctx.lineWidth = 3;

      ctx.beginPath();

      ctx.moveTo(18, 0);
      ctx.lineTo(-4, -14);
      ctx.lineTo(-4, -6);
      ctx.lineTo(-18, -6);
      ctx.lineTo(-18, 6);
      ctx.lineTo(-4, 6);
      ctx.lineTo(-4, 14);

      ctx.closePath();

      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  // ==========================================================
  // 6.8 Render Fireworks & Dust Particles
  // ==========================================================

  for (const pt of Game.particles) {
    ctx.save();

    ctx.globalAlpha =
      Math.max(
        0,
        pt.life / pt.maxLife
      );

    ctx.fillStyle = pt.color;

    ctx.beginPath();

    ctx.arc(
      pt.x,
      pt.y,
      pt.size,
      0,
      Math.PI * 2
    );

    ctx.fill();

    ctx.restore();
  }

  ctx.restore();
}

// ============================================================
// END OF PART 3/3
// END OF FILE: js/game-renderer.js
// ============================================================