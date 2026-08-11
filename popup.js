(() => {
  "use strict";

  const targetInput = document.getElementById("targets");
  const runButton = document.getElementById("run");
  const saveButton = document.getElementById("save-targets");
  const restoreButton = document.getElementById("restore");
  const openIrsButton = document.getElementById("open-irs");
  const statusBox = document.getElementById("status");
  const targetCount = document.getElementById("target-count");
  const formatState = document.getElementById("format-state");
  const persistState = document.getElementById("persist-state");
  const tabState = document.getElementById("tab-state");
  const DEFAULT_TARGETS = globalThis.SLCMFIN_DEFAULT_TARGETS || [];
  const IRS_URL = "https://slcm.ui.ac.id/akademik/pengisian-irs?optimized=true";
  let busy = false;
  let activeTabReady = false;

  function show(message, kind = "") {
    statusBox.className = `status-box ${kind}`.trim();
    statusBox.querySelector("span:last-child").textContent = message;
  }

  function parseTargets() {
    return targetInput.value
      .split(/\r?\n/)
      .map((value) => value.trim())
      .filter((value) => value && !value.startsWith("#"));
  }

  function validateTargets() {
    const targets = parseTargets();
    const malformed = targets.find((value) => !/^.+-\d+(?:[.,]\d+)?$/.test(value));
    const duplicate = targets.find(
      (value, index) => targets.findIndex((other) => other.toLowerCase() === value.toLowerCase()) !== index
    );
    targetCount.textContent = `${targets.length} target`;

    let message = "Format valid";
    let valid = true;
    if (!targets.length) {
      message = "Minimal satu target";
      valid = false;
    } else if (malformed) {
      message = `Format salah: ${malformed}`;
      valid = false;
    } else if (duplicate) {
      message = `Duplikat: ${duplicate}`;
      valid = false;
    }
    formatState.textContent = message;
    formatState.className = valid ? "valid" : "invalid";
    targetInput.classList.toggle("invalid", !valid);
    runButton.disabled = busy || !valid || !activeTabReady;
    return { targets, valid };
  }

  async function persistTargets(announce = false) {
    const text = targetInput.value;
    const targets = parseTargets();
    persistState.textContent = "Menyimpan…";
    try {
      await chrome.storage.local.set({
        quickTargetsText: text,
        quickTargets: targets
      });
      persistState.textContent = "Tersimpan di Chrome";
      if (announce) show(`${targets.length} target tersimpan.`, "ok");
    } catch (error) {
      persistState.textContent = "Gagal disimpan";
      if (announce) show(error.message || "Target gagal disimpan.", "error");
      throw error;
    }
  }

  async function inspectActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const validHost = tab?.url?.startsWith("https://slcm.ui.ac.id/akademik/");
    const validPath = validHost && new URL(tab.url).pathname.includes("/akademik/pengisian-irs");
    activeTabReady = Boolean(tab?.id && validPath);
    tabState.className = `tab-state ${activeTabReady ? "ready" : "error"}`;
    tabState.querySelector("strong").textContent = activeTabReady
      ? "Halaman IRS production terdeteksi"
      : "Halaman pengisian IRS belum aktif";
    tabState.querySelector("small").textContent = activeTabReady
      ? "Siap memvalidasi checkbox, class_code, dan tombol final."
      : "Aktifkan tab slcm.ui.ac.id/akademik/pengisian-irs.";
    validateTargets();
    return tab;
  }

  async function sendRun(tabId, targets) {
    const message = { type: "slcmfin-quick-run", targets };
    try {
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (_error) {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content.js"]
      });
      return await chrome.tabs.sendMessage(tabId, message);
    }
  }

  function setBusy(value) {
    busy = value;
    runButton.classList.toggle("busy", value);
    runButton.querySelector(".run-copy strong").textContent = value
      ? "MEMPROSES IRS…"
      : "CENTANG + KIRIM IRS";
    validateTargets();
  }

  async function run() {
    const validation = validateTargets();
    if (!validation.valid) {
      show("Perbaiki daftar target sebelum menjalankan extension.", "error");
      return;
    }

    setBusy(true);
    show("Memeriksa struktur production dan mencocokkan semua class_code…");
    try {
      const tab = await inspectActiveTab();
      if (!activeTabReady || !tab?.id) {
        throw new Error("Buka halaman Isi/Ubah IRS production terlebih dahulu.");
      }

      await chrome.storage.local.set({
        quickTargetsText: targetInput.value,
        quickTargets: validation.targets
      });
      const result = await sendRun(tab.id, validation.targets);
      if (!result?.ok) throw new Error(result?.reason || "Extension gagal dijalankan.");
      show(
        `${result.selected} target siap dalam ${result.elapsedMs} ms: ${result.changed} dicentang, ${result.cleared} pilihan lama dibersihkan. Pengajuan dan konfirmasi masing-masing diklik tepat sekali.`,
        "ok"
      );
    } catch (error) {
      show(error.message || String(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function restoreDefaults() {
    targetInput.value = DEFAULT_TARGETS.join("\n");
    await chrome.storage.local.set({
      quickTargetsText: targetInput.value,
      quickTargets: DEFAULT_TARGETS
    });
    validateTargets();
    persistState.textContent = "Tersimpan di Chrome";
    show("Daftar target dikosongkan.");
  }

  async function openIrs() {
    await chrome.tabs.create({ url: IRS_URL });
    window.close();
  }

  targetInput.addEventListener("input", () => {
    validateTargets();
    void persistTargets().catch(() => {});
  });
  saveButton.addEventListener("click", () => void persistTargets(true).catch(() => {}));
  restoreButton.addEventListener("click", restoreDefaults);
  openIrsButton.addEventListener("click", openIrs);
  runButton.addEventListener("click", run);

  Promise.all([
    chrome.storage.local.get(["quickTargetsText", "quickTargets"]),
    inspectActiveTab()
  ]).then(([{ quickTargetsText, quickTargets }]) => {
    if (typeof quickTargetsText === "string") {
      targetInput.value = quickTargetsText;
    } else {
      const targets = Array.isArray(quickTargets) && quickTargets.length
        ? quickTargets
        : DEFAULT_TARGETS;
      targetInput.value = targets.join("\n");
    }
    validateTargets();
  });
})();
