"use strict";
// BUU Library Quest — utils

  function formatSeconds(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `String(m).padStart(2,"0"):{String(s).padStart(2, "0")}`;
  }

  /* =========================================================================
     15. CUSTOM CONFIRMATION DIALOG HELPER
     ========================================================================= */
  function showCustomConfirm({ title, message, icon = "⚠️", onConfirm }) {
    const modal = document.getElementById("customConfirmModal");
    document.getElementById("confirmModalIcon").textContent = icon;
    document.getElementById("confirmModalTitle").textContent = title;
    document.getElementById("confirmModalMessage").textContent = message;
    modal.classList.remove("hidden");

    const btnCancel = document.getElementById("btnConfirmCancel");
    const btnProceed = document.getElementById("btnConfirmProceed");

    const cleanup = () => {
      modal.classList.add("hidden");
      btnCancel.onclick = null;
      btnProceed.onclick = null;
    };

    btnCancel.onclick = cleanup;
    btnProceed.onclick = () => {
      cleanup();
      if (onConfirm) onConfirm();
    };
  }

