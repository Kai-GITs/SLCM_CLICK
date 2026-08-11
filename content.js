(() => {
  "use strict";

  if (globalThis.__slcmfinQuickInstalled) return;
  globalThis.__slcmfinQuickInstalled = true;

  const OFFICIAL_SUBMIT_LABELS = new Set([
    "kirim pengajuan irs",
    "simpan irs",
    "submit study plan"
  ]);
  const FAILURE_MARKERS = [
    "gagal menyimpan",
    "gagal mengirim",
    "save course plan failed",
    "pengajuan irs gagal"
  ];
  let running = false;
  let primarySubmitClicked = false;
  let confirmationClicked = false;
  let submissionObserver = null;

  const normalize = (value) => String(value || "").replace(/\s+/g, " ").trim();
  const lower = (value) => normalize(value).toLowerCase();
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const settleReactiveState = async () => {
    // Vue/Vuetify mengantrekan state dan render lewat microtask. Dua yield ini
    // memberi kesempatan flush bertingkat tanpa timer, sleep, atau network wait.
    await Promise.resolve();
    await Promise.resolve();
  };

  function ensureHud() {
    let hud = document.getElementById("slcmfin-quick-hud");
    if (hud || !document.body) return hud;
    hud = document.createElement("div");
    hud.id = "slcmfin-quick-hud";
    hud.setAttribute("role", "status");
    hud.setAttribute("aria-live", "polite");
    Object.assign(hud.style, {
      position: "fixed",
      right: "18px",
      top: "78px",
      zIndex: "2147483647",
      width: "min(430px, calc(100vw - 36px))",
      overflow: "hidden",
      border: "1px solid #aab6c0",
      borderLeft: "5px solid #ffd600",
      borderRadius: "2px",
      color: "white",
      background: "#073b66",
      boxShadow: "0 4px 12px rgba(0,31,63,.22)",
      font: "14px Arial,sans-serif"
    });
    hud.innerHTML = `
      <div style="padding:11px 13px">
        <div data-role="title" style="font-size:11px;font-weight:700;letter-spacing:.04em;margin-bottom:4px">SLCM_CLICK</div>
        <div data-role="message" style="font-size:12px;line-height:1.4;color:rgba(255,255,255,.92)"></div>
      </div>
    `;
    document.body.appendChild(hud);
    return hud;
  }

  function status(message, color = "#073b66", title = "SLCM_CLICK") {
    const hud = ensureHud();
    if (!hud) return;
    const messageNode = hud.querySelector('[data-role="message"]');
    const titleNode = hud.querySelector('[data-role="title"]');
    if (messageNode?.textContent !== message) messageNode.textContent = message;
    if (titleNode?.textContent !== title) titleNode.textContent = title;
    if (hud.dataset.color !== color) {
      hud.dataset.color = color;
      hud.style.background = color;
    }
  }

  function isVisible(element) {
    const style = getComputedStyle(element);
    return style.display !== "none"
      && style.visibility !== "hidden"
      && Number(style.opacity || 1) !== 0
      && element.getClientRects().length > 0;
  }

  function challengeVisible() {
    const text = lower(`${document.title}\n${document.body?.innerText || ""}`);
    const markers = [
      "checking your browser",
      "just a moment",
      "verify you are human",
      "enable javascript and cookies",
      "verifikasi keamanan",
      "verifikasi bahwa anda adalah manusia"
    ];
    if (markers.some((marker) => text.includes(marker))) return true;
    return Array.from(document.querySelectorAll(
      'iframe[src*="challenges.cloudflare.com"], input[name="cf-turnstile-response"]'
    )).some(isVisible);
  }

  function parseTarget(raw) {
    const value = normalize(raw);
    const match = value.match(/^(.*)-(\d+(?:[.,]\d+)?)$/);
    if (!match || !match[1]) {
      throw new Error(`Format target harus KODE_KELAS-SKS: ${value || "(kosong)"}`);
    }
    return {
      raw: value,
      code: match[1],
      credits: match[2].replace(",", ".")
    };
  }

  function parseCredits(text) {
    const match = normalize(text).match(/(\d+(?:[.,]\d+)?)\s*SKS/i);
    return match ? match[1].replace(",", ".") : "";
  }

  function parseCourseCode(row, text) {
    const explicit = normalize(row.querySelector("strong")?.textContent);
    if (/^[A-Z]{2,}\d{2,}$/i.test(explicit)) return explicit;
    return normalize(text).match(/(^|\s)([A-Z]{2,}\d{2,})(?=\s|$)/i)?.[2] || "";
  }

  function equalCredits(left, right) {
    const a = Number(String(left).replace(",", "."));
    const b = Number(String(right).replace(",", "."));
    return Number.isFinite(a) && Number.isFinite(b) && a === b;
  }

  function candidateRows() {
    const candidates = [];
    for (const tbody of document.querySelectorAll("main tbody")) {
      let group = { text: "", courseCode: "", credits: "", key: "" };
      for (const row of tbody.rows) {
        const rowText = normalize(row.innerText);
        const checkbox = row.querySelector('input[type="checkbox"]');
        if (!checkbox) {
          const isGroupHeader = row.matches(".group-header-row")
            || Boolean(row.querySelector("td[colspan], th[colspan]"));
          if (isGroupHeader && rowText) {
            const courseCode = parseCourseCode(row, rowText);
            group = {
              text: rowText,
              courseCode,
              credits: parseCredits(rowText),
              key: courseCode ? `course:${lower(courseCode)}` : `group:${lower(rowText)}`
            };
          }
          continue;
        }
        const classCodes = Array.from(new Set(
          Array.from(row.querySelectorAll('a[href*="/class/"]'))
            .map((link) => {
              const href = link.getAttribute("href") || "";
              const match = href.match(/\/class\/([^/?#]+)/i);
              if (!match) return "";
              try { return decodeURIComponent(match[1]); } catch (_error) { return match[1]; }
            })
            .filter(Boolean)
        ));
        candidates.push({
          row,
          checkbox,
          classCodes,
          courseCode: group.courseCode,
          groupKey: group.key,
          credits: group.credits || parseCredits(rowText),
          text: [group.text, rowText, ...classCodes].filter(Boolean).join(" ")
        });
      }
    }
    return candidates;
  }

  function resolveTargets(rawTargets) {
    if (!rawTargets.length) throw new Error("Daftar target kosong; tidak ada IRS yang dikirim.");
    const targets = rawTargets.map(parseTarget);
    const duplicateTargets = targets.filter(
      (target, index) => targets.findIndex((item) => lower(item.raw) === lower(target.raw)) !== index
    );
    if (duplicateTargets.length) {
      throw new Error(`Target duplikat: ${duplicateTargets[0].raw}`);
    }

    const candidates = candidateRows();
    if (!candidates.length) throw new Error("Daftar checkbox kelas belum tersedia.");
    const malformed = candidates.find((candidate) => candidate.classCodes.length !== 1);
    if (malformed) {
      throw new Error("Struktur baris kelas berubah; setiap checkbox harus memiliki satu class_code.");
    }

    const resolved = targets.map((target) => {
      const exact = candidates.filter((candidate) => candidate.classCodes
        .some((code) => lower(code) === lower(target.code)));
      let candidate;
      if (exact.length > 1) {
        throw new Error(`Class code ambigu (${exact.length} checkbox): ${target.raw}`);
      }
      if (!exact.length) throw new Error(`Class code tidak ditemukan: ${target.raw}`);
      candidate = exact[0];
      if (candidate.credits && !equalCredits(candidate.credits, target.credits)) {
        throw new Error(
          `SKS target ${target.raw} tidak cocok; SLCM menampilkan ${candidate.credits} SKS.`
        );
      }
      if (candidate.checkbox.disabled) {
        throw new Error(`Checkbox target disabled: ${target.raw}`);
      }
      return { target, ...candidate };
    });

    const duplicateCheckbox = resolved.find(
      (item, index) => resolved.findIndex((other) => other.checkbox === item.checkbox) !== index
    );
    if (duplicateCheckbox) {
      throw new Error(`Dua target mengarah ke checkbox yang sama: ${duplicateCheckbox.target.raw}`);
    }
    const duplicateCourse = resolved.find(
      (item, index) => item.groupKey
        && resolved.findIndex((other) => other.groupKey === item.groupKey) !== index
    );
    if (duplicateCourse) {
      throw new Error(
        `Dua target berasal dari mata kuliah yang sama (${duplicateCourse.courseCode || "group sama"}); `
        + "SLCM hanya menyimpan satu kelas per course_code."
      );
    }
    return { resolved, candidates };
  }

  async function setCheckboxState(checkbox, desired, label) {
    if (!checkbox.isConnected) throw new Error(`DOM checkbox berubah sebelum diproses: ${label}`);
    if (checkbox.disabled) throw new Error(`Checkbox disabled: ${label}`);
    if (checkbox.checked === desired) return false;
    checkbox.click();
    await settleReactiveState();
    if (!checkbox.isConnected) throw new Error(`DOM checkbox berubah saat diproses: ${label}`);
    if (checkbox.checked !== desired) {
      throw new Error(`State checkbox ditolak oleh SLCM: ${label}`);
    }
    return true;
  }

  function officialSubmitButton() {
    const matches = Array.from(document.querySelectorAll("main button"))
      .filter((button) => isVisible(button))
      .filter((button) => OFFICIAL_SUBMIT_LABELS.has(lower(button.innerText)));
    if (!matches.length) {
      const hasDraft = Array.from(document.querySelectorAll("main button"))
        .some((button) => lower(button.innerText) === "simpan draf");
      throw new Error(hasDraft
        ? "Hanya tombol Simpan Draf tersedia; pengajuan final belum tersedia."
        : "Tombol pengajuan IRS resmi tidak ditemukan.");
    }
    if (matches.length !== 1) throw new Error(`Tombol pengajuan ambigu (${matches.length}).`);
    if (matches[0].disabled || matches[0].getAttribute("aria-disabled") === "true") {
      throw new Error("Tombol pengajuan IRS masih disabled.");
    }
    return matches[0];
  }

  function confirmationControl() {
    const dialogs = Array.from(document.querySelectorAll(
      '[role="dialog"], .v-overlay--active .v-card'
    )).filter(isVisible);
    const dialog = dialogs.find((candidate) => {
      const text = lower(candidate.innerText);
      return text.includes("konfirmasi pengajuan irs")
        && text.includes("apakah anda yakin ingin mengajukan irs ini")
        && text.includes("data tidak dapat diubah setelah diajukan");
    });
    if (!dialog) return null;
    const buttons = Array.from(dialog.querySelectorAll("button"))
      .filter(isVisible)
      .filter((button) => lower(button.innerText) === "simpan");
    if (buttons.length !== 1) {
      throw new Error(`Tombol Simpan pada dialog konfirmasi ambigu (${buttons.length}).`);
    }
    if (buttons[0].disabled || buttons[0].getAttribute("aria-disabled") === "true") {
      throw new Error("Tombol Simpan pada dialog konfirmasi masih disabled.");
    }
    return buttons[0];
  }

  function waitForConfirmation(timeoutMs = 3000) {
    return new Promise((resolve, reject) => {
      let observer = null;
      let timer = null;
      const finish = (value, error = null) => {
        observer?.disconnect();
        if (timer) clearTimeout(timer);
        if (error) reject(error);
        else resolve(value);
      };
      const inspect = () => {
        try {
          const control = confirmationControl();
          if (control) finish(control);
        } catch (error) {
          finish(null, error);
        }
      };
      observer = new MutationObserver(inspect);
      observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
      timer = setTimeout(
        () => finish(null, new Error("Dialog Konfirmasi Pengajuan IRS tidak muncul.")),
        timeoutMs
      );
      inspect();
    });
  }

  function assertReadyPage() {
    if (location.hostname !== "slcm.ui.ac.id"
        || !location.pathname.includes("/akademik/pengisian-irs")) {
      throw new Error("Tab aktif bukan halaman Isi/Ubah IRS production.");
    }
    const mainText = lower(document.querySelector("main")?.innerText || "");
    if (mainText.includes("anda tidak diizinkan mengisi irs")) {
      throw new Error("Periode IRS belum terbuka; tidak ada checkbox yang disentuh.");
    }
    if (challengeVisible()) {
      throw new Error("Verifikasi Cloudflare masih aktif; selesaikan manual lalu klik extension lagi.");
    }
  }

  function monitorSubmission() {
    const inspect = () => {
      if (location.pathname.includes("/akademik/course-plan-done")) {
        status("SLCM membuka halaman hasil dan Tracking ID pengajuan.", "#137333", "Pengajuan berhasil");
        submissionObserver?.disconnect();
        return;
      }
      const pageText = lower(document.querySelector("main")?.innerText || "");
      if (FAILURE_MARKERS.some((marker) => pageText.includes(marker))) {
        status("SLCM menolak atau gagal menyimpan pengajuan.", "#b3261e", "Pengajuan gagal");
        submissionObserver?.disconnect();
        return;
      }
      if (challengeVisible()) {
        status("Selesaikan Turnstile secara manual. Extension tidak akan mengklik submit ulang.", "#8a5a00", "Verifikasi keamanan");
        return;
      }
      status("Tombol pengajuan dan konfirmasi sudah diklik sekali. Menunggu hasil resmi SLCM…", "#8a5a00", "Menunggu SLCM");
    };

    submissionObserver?.disconnect();
    submissionObserver = new MutationObserver(inspect);
    submissionObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true
    });
    window.addEventListener("popstate", inspect, { once: true });
    nextFrame().then(inspect);
  }

  async function run(rawTargets) {
    if (running || primarySubmitClicked || confirmationClicked) {
      throw new Error("Run sudah aktif pada halaman ini; reload jika ingin mengulang.");
    }
    running = true;
    try {
      ensureHud();
      status("Memvalidasi halaman, target, dan tombol production…", "#073b66", "Pemeriksaan awal");
      assertReadyPage();
      officialSubmitButton();
      const { resolved, candidates } = resolveTargets(rawTargets);
      const targetCheckboxes = new Set(resolved.map((item) => item.checkbox));
      const extras = candidates.filter(
        ({ checkbox }) => checkbox.checked && !targetCheckboxes.has(checkbox)
      );
      const disabledExtra = extras.find(({ checkbox }) => checkbox.disabled);
      if (disabledExtra) {
        throw new Error("Ada kelas non-target tercentang tetapi disabled; seleksi eksak tidak dapat dijamin.");
      }
      const started = performance.now();

      // Bersihkan pilihan lama agar payload final sama persis dengan daftar target.
      // Setiap klik menunggu flush microtask Vue, tanpa timer/sleep dan tanpa scroll.
      let cleared = 0;
      for (const { checkbox, classCodes } of extras) {
        if (await setCheckboxState(checkbox, false, classCodes[0] || "kelas non-target")) cleared += 1;
      }
      let changed = 0;
      for (const { checkbox, target } of resolved) {
        if (await setCheckboxState(checkbox, true, target.raw)) changed += 1;
      }
      await nextFrame();

      const fresh = resolveTargets(rawTargets);
      const freshTargetCheckboxes = new Set(fresh.resolved.map((item) => item.checkbox));
      const lost = fresh.resolved.filter(({ checkbox }) => !checkbox.checked);
      if (lost.length) {
        throw new Error(`Verifikasi gagal: ${lost.length} target tidak tetap tercentang.`);
      }
      const remainingExtras = fresh.candidates.filter(
        ({ checkbox }) => checkbox.checked && !freshTargetCheckboxes.has(checkbox)
      );
      if (remainingExtras.length) {
        throw new Error(`Verifikasi gagal: ${remainingExtras.length} kelas non-target masih tercentang.`);
      }
      if (challengeVisible()) {
        throw new Error("Verifikasi Cloudflare muncul sebelum submit; selesaikan manual lalu jalankan ulang.");
      }
      const submitButton = officialSubmitButton();
      const elapsedMs = Math.round(performance.now() - started);
      status(
        `${resolved.length} target siap dalam ${elapsedMs} ms `
        + `(${changed} dicentang, ${cleared} pilihan lama dibersihkan). Membuka konfirmasi final…`,
        "#0b6b4b",
        "Target siap"
      );

      primarySubmitClicked = true;
      submitButton.click();
      const confirmationButton = await waitForConfirmation();
      confirmationClicked = true;
      confirmationButton.click();
      monitorSubmission();
      return {
        ok: true,
        selected: resolved.length,
        changed,
        cleared,
        elapsedMs,
        submitted: true,
        confirmed: true
      };
    } catch (error) {
      status(error.message, "#b3261e", "Dihentikan dengan aman");
      throw error;
    } finally {
      running = false;
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "slcmfin-quick-run") return false;
    const targets = Array.isArray(message.targets) ? message.targets : [];
    run(targets)
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, reason: error.message }));
    return true;
  });
})();
