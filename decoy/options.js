/* Decoy — options.js : configuración avanzada. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const TRACKER_COUNT = 32; // nº de rastreadores definidos en rules.json
  let S = {};

  document.addEventListener("DOMContentLoaded", () => {
    chrome.storage.local.get(null, (d) => { S = d; renderAll(); });

    $("#masterSwitch").addEventListener("click", () => {
      S.enabled = !(S.enabled !== false);
      chrome.storage.local.set({ enabled: S.enabled });
      renderMaster();
    });
    $("#resetStats").addEventListener("click", () => {
      chrome.runtime.sendMessage({ kind: "resetStats" }, () => {
        S.stats = { trackersBlocked: 0, decoysServed: 0, cookiesNeutralized: 0 };
        renderMetrics(); flash($("#resetStats"), "✓ Reiniciado");
      });
    });
    $("#clearLog").addEventListener("click", () => {
      chrome.runtime.sendMessage({ kind: "clearLog" }, () => flash($("#clearLog"), "✓ Limpio"));
    });

    $$("#modeSeg .seg").forEach((b) => b.addEventListener("click", () => {
      S.mode = b.dataset.mode;
      chrome.storage.local.set({ mode: S.mode });
      renderMode(); renderPreview();
    }));
    $("#dSave").addEventListener("click", save);
    $("#dRegen").addEventListener("click", () => {
      S.salt = (S.salt || 0) + 1;
      chrome.storage.local.set({ salt: S.salt });
      renderPreview(); flash($("#dRegen"), "✓ Regenerado");
    });
    $("#testBtn").addEventListener("click", renderPreview);
    $("#testDomain").addEventListener("keydown", (e) => { if (e.key === "Enter") renderPreview(); });

    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local") return;
      if (ch.stats) { S.stats = ch.stats.newValue; renderMetrics(); }
    });
  });

  function renderAll() { renderMaster(); renderMetrics(); renderFields(); renderMode(); renderPreview(); }

  function renderMaster() {
    const on = S.enabled !== false;
    $("#masterSwitch").classList.toggle("on", on);
    $("#masterState").textContent = on ? "Protección activada" : "Protección pausada";
    $("#sysstatus").classList.toggle("off", !on);
    $("#statusText").textContent = on ? "PROTEGIDO" : "PAUSADO";
  }
  function renderMetrics() {
    const st = S.stats || {};
    $("#mTrackers").textContent = st.trackersBlocked || 0;
    $("#mDecoys").textContent = st.decoysServed || 0;
    $("#mCookies").textContent = st.cookiesNeutralized || 0;
    $("#mTrackerDefs").textContent = TRACKER_COUNT;
  }
  function renderFields() {
    const d = S.defaultData || {};
    $("#dName").value = d.name || ""; $("#dEmail").value = d.email || "";
    $("#dPhone").value = d.phone || ""; $("#dCity").value = d.city || "";
    $("#dPostal").value = d.postal || ""; $("#dBirth").value = d.birthdate || "";
  }
  function renderMode() {
    const mode = S.mode || "random";
    $$("#modeSeg .seg").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  }
  function save() {
    S.defaultData = {
      name: $("#dName").value.trim(), email: $("#dEmail").value.trim(),
      phone: $("#dPhone").value.trim(), city: $("#dCity").value.trim(),
      postal: $("#dPostal").value.trim(), birthdate: $("#dBirth").value
    };
    chrome.storage.local.set({ defaultData: S.defaultData });
    renderPreview(); flash($("#dSave"), "✓ Guardado");
  }
  function renderPreview() {
    const host = ($("#testDomain").value || "ejemplo.com").trim()
      .replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
    const id = self.DecoyIdentity.generate(host, {
      mode: S.mode || "random", baseData: S.defaultData || {}, salt: S.salt || 0
    });
    const rows = [
      ["Nombre", id.name], ["Email", id.email], ["Teléfono", id.phone],
      ["Ciudad", id.city], ["C. Postal", id.postal], ["Nacimiento", id.birthdate]
    ];
    $("#previewGrid").innerHTML = rows.map((r) =>
      `<span class="k">${r[0]}</span><span class="v">${esc(r[1])}</span>`).join("");
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function flash(btn, t) { const o = btn.textContent; btn.textContent = t; setTimeout(() => btn.textContent = o, 1200); }
})();
