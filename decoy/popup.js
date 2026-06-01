/* Decoy — popup.js : controla la interfaz del popup (4 pestañas). */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const TYPE_LABEL = {
    analitica: "Analítica", publicidad: "Publicidad", fingerprinting: "Fingerprint",
    geolocalizacion: "Geoloc.", cookie: "Cookie 3os", "señuelo": "Señuelo"
  };
  const slug = (t) => (t === "señuelo" ? "senuelo" : t);

  let S = {};            // ajustes en memoria
  let currentHost = "—";

  // ------------------------------------------------------------------ init
  document.addEventListener("DOMContentLoaded", init);

  function init() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      try {
        const u = new URL(tabs[0].url);
        currentHost = /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, "") : "—";
      } catch (e) { currentHost = "—"; }

      chrome.storage.local.get(null, (data) => {
        S = data;
        renderAll();
      });
    });

    setupTabs();
    setupMaster();
    setupWhitelist();
    setupTransparency();
    setupDatos();

    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local") return;
      if (ch.stats) { S.stats = ch.stats.newValue; renderStats(); }
      if (ch.log)   { S.log = ch.log.newValue; renderLog(); }
      if (ch.whitelist) { S.whitelist = ch.whitelist.newValue; renderWhitelist(); renderSiteCard(); }
      if (ch.enabled)   { S.enabled = ch.enabled.newValue; renderMaster(); renderSiteCard(); renderStats(); }
    });
  }

  function renderAll() {
    renderMaster(); renderStats(); renderSiteCard();
    renderWhitelist(); renderLog(); renderDatos(); renderPreview();
    $("#pvDomain").textContent = currentHost;
  }

  // ------------------------------------------------------------------ tabs
  function setupTabs() {
    const underline = $("#tabUnderline");
    $$(".tab").forEach((tab, i) => {
      tab.addEventListener("click", () => {
        $$(".tab").forEach((t) => t.classList.remove("is-active"));
        tab.classList.add("is-active");
        underline.style.transform = `translateX(${i * 100}%)`;
        const name = tab.dataset.tab;
        $$(".panel").forEach((p) => p.classList.toggle("is-active", p.dataset.panel === name));
      });
    });
  }

  // ----------------------------------------------------------- interruptor
  function setupMaster() {
    $("#masterSwitch").addEventListener("click", () => {
      S.enabled = !(S.enabled !== false);
      chrome.storage.local.set({ enabled: S.enabled });
      renderMaster(); renderSiteCard(); renderStats();
    });
  }
  function renderMaster() {
    const on = S.enabled !== false;
    $("#masterSwitch").classList.toggle("on", on);
    $("#masterState").textContent = on ? "ACTIVADO" : "PAUSADO";
    $("#masterState").classList.toggle("off", !on);
    $("#masterHint").textContent = on
      ? "Decoy está protegiendo tu navegación"
      : "Protección en pausa — tus datos viajan sin alteración";
    const sys = $("#sysstatus");
    sys.classList.toggle("off", !on);
    $("#statusText").textContent = on ? "PROTEGIDO" : "PAUSADO";
  }

  // --------------------------------------------------------------- stats
  function renderStats() {
    const st = S.stats || { trackersBlocked: 0, decoysServed: 0, cookiesNeutralized: 0 };
    const trackers = st.trackersBlocked || 0;
    const decoys = st.decoysServed || 0;
    const cookies = st.cookiesNeutralized || 0;

    animateNum($("#stTrackers"), trackers);
    animateNum($("#stDecoys"), decoys);
    animateNum($("#stCookies"), cookies);

    // --- Resumen de engaño ---
    animateNum($("#dcDecoys"), decoys);
    animateNum($("#dcCookies"), cookies);
    const total = trackers + decoys + cookies;
    $("#deceitTotal").textContent =
      `${total} intento(s) de recolección desviado(s) en total`;
    // barra: proporción de "engaño activo" (señuelos + cookies) sobre el total
    const tricked = decoys + cookies;
    const pct = total ? Math.round((tricked / total) * 100) : 0;
    $("#deceitFill").style.width = (total ? Math.max(6, pct) : 0) + "%";
    const flag = $("#deceitFlag");
    if (S.enabled === false) { flag.textContent = "pausado"; flag.style.color = "var(--txt-mute)"; flag.style.borderColor = "var(--line)"; }
    else { flag.textContent = total ? "activo" : "en espera"; flag.style.color = ""; flag.style.borderColor = ""; }

    const log = S.log || [];
    const last = log[0];
    if (last) {
      $("#tickerText").textContent =
        `${last.action} · ${last.target} en ${last.site}`;
    }
  }
  function animateNum(el, target) {
    const from = parseInt(el.textContent, 10) || 0;
    if (from === target) { el.textContent = target; return; }
    const step = Math.max(1, Math.ceil(Math.abs(target - from) / 12));
    let cur = from;
    const dir = target > from ? 1 : -1;
    const t = setInterval(() => {
      cur += dir * step;
      if ((dir > 0 && cur >= target) || (dir < 0 && cur <= target)) { cur = target; clearInterval(t); }
      el.textContent = cur;
    }, 24);
  }

  // ------------------------------------------------------------ site card
  function isWhitelisted(host) {
    return (S.whitelist || []).some((d) => host === d || host.endsWith("." + d));
  }
  function renderSiteCard() {
    $("#siteDomain").textContent = currentHost;
    const pill = $("#sitePill");
    if (currentHost === "—") {
      pill.textContent = "n/d"; pill.className = "pill off";
      $("#siteSub").textContent = "Página interna del navegador.";
      return;
    }
    if (S.enabled === false) {
      pill.textContent = "pausado"; pill.className = "pill off";
      $("#siteSub").textContent = "Decoy está desactivado globalmente.";
    } else if (isWhitelisted(currentHost)) {
      pill.textContent = "de confianza"; pill.className = "pill warn";
      $("#siteSub").textContent = "Sitio seguro: Decoy no interviene aquí.";
    } else {
      pill.textContent = "protegido"; pill.className = "pill";
      const n = (S.log || []).filter((e) => e.site === currentHost).length;
      $("#siteSub").textContent = n
        ? `${n} evento(s) registrados en este sitio.`
        : "Entregando señuelos y bloqueando rastreadores.";
    }
  }

  // ------------------------------------------------------------- whitelist
  function setupWhitelist() {
    $("#wlAdd").addEventListener("click", () => addWhitelist($("#wlInput").value));
    $("#wlInput").addEventListener("keydown", (e) => { if (e.key === "Enter") addWhitelist(e.target.value); });
    $("#wlAddCurrent").addEventListener("click", () => {
      if (currentHost !== "—") addWhitelist(currentHost);
    });
  }
  function normDomain(v) {
    v = (v || "").trim().toLowerCase();
    v = v.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
    return v;
  }
  function addWhitelist(v) {
    const d = normDomain(v);
    if (!d || !/\./.test(d)) return;
    const list = S.whitelist || [];
    if (!list.includes(d)) list.push(d);
    S.whitelist = list;
    chrome.storage.local.set({ whitelist: list });
    $("#wlInput").value = "";
    renderWhitelist(); renderSiteCard();
  }
  function removeWhitelist(d) {
    S.whitelist = (S.whitelist || []).filter((x) => x !== d);
    chrome.storage.local.set({ whitelist: S.whitelist });
    renderWhitelist(); renderSiteCard();
  }
  function renderWhitelist() {
    const ul = $("#wlList"); ul.innerHTML = "";
    const list = S.whitelist || [];
    $("#wlEmpty").style.display = list.length ? "none" : "block";
    list.forEach((d) => {
      const li = document.createElement("li");
      const span = document.createElement("span");
      span.textContent = d;
      const x = document.createElement("button");
      x.className = "x"; x.textContent = "✕"; x.title = "Quitar";
      x.addEventListener("click", () => removeWhitelist(d));
      li.append(span, x);
      ul.appendChild(li);
    });
  }

  // --------------------------------------------------------- transparencia
  function setupTransparency() {
    $("#fSite").addEventListener("change", renderLog);
    $("#fType").addEventListener("change", renderLog);
    $("#logClear").addEventListener("click", () => {
      chrome.runtime.sendMessage({ kind: "clearLog" }, () => { S.log = []; renderLog(); });
    });
  }
  function renderLog() {
    const log = S.log || [];
    // poblar filtro de sitios
    const fSite = $("#fSite");
    const sel = fSite.value;
    const sites = Array.from(new Set(log.map((e) => e.site))).sort();
    fSite.innerHTML = '<option value="">Todos los sitios</option>' +
      sites.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
    fSite.value = sites.includes(sel) ? sel : "";

    const fType = $("#fType").value;
    const rows = log.filter((e) =>
      (!fSite.value || e.site === fSite.value) && (!fType || e.type === fType));

    const ul = $("#logList"); ul.innerHTML = "";
    $("#logEmpty").style.display = rows.length ? "none" : "block";

    rows.forEach((e) => {
      const li = document.createElement("li");
      li.className = "t-" + slug(e.type);
      li.innerHTML = `
        <div class="lg-top">
          <span class="lg-target">${esc(e.target || "—")}</span>
          <span class="lg-time">${fmtTime(e.ts)}</span>
        </div>
        <div class="lg-bot">
          <span class="badge ${slug(e.type)}">${esc(TYPE_LABEL[e.type] || e.type)}</span>
          <span class="lg-site">${esc(e.site || "—")}</span>
          <span class="lg-act">› ${esc(e.action || "")}</span>
        </div>`;
      ul.appendChild(li);
    });
  }

  // --------------------------------------------------------------- datos
  function setupDatos() {
    $$("#modeSeg .seg").forEach((b) => b.addEventListener("click", () => {
      S.mode = b.dataset.mode;
      chrome.storage.local.set({ mode: S.mode });
      renderModeSeg(); renderPreview();
    }));
    $("#dSave").addEventListener("click", saveDatos);
    $("#dRegen").addEventListener("click", () => {
      S.salt = (S.salt || 0) + 1;
      chrome.storage.local.set({ salt: S.salt });
      renderPreview();
      flash($("#dRegen"), "✓ Regenerado");
    });
  }
  function renderDatos() {
    const d = S.defaultData || {};
    $("#dName").value = d.name || "";
    $("#dEmail").value = d.email || "";
    $("#dPhone").value = d.phone || "";
    $("#dCity").value = d.city || "";
    $("#dPostal").value = d.postal || "";
    $("#dBirth").value = d.birthdate || "";
    renderModeSeg();
  }
  function renderModeSeg() {
    const mode = S.mode || "random";
    $$("#modeSeg .seg").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  }
  function saveDatos() {
    S.defaultData = {
      name: $("#dName").value.trim(),
      email: $("#dEmail").value.trim(),
      phone: $("#dPhone").value.trim(),
      city: $("#dCity").value.trim(),
      postal: $("#dPostal").value.trim(),
      birthdate: $("#dBirth").value
    };
    chrome.storage.local.set({ defaultData: S.defaultData });
    renderPreview();
    flash($("#dSave"), "✓ Guardado");
  }
  function renderPreview() {
    const host = currentHost === "—" ? "ejemplo.com" : currentHost;
    const id = self.DecoyIdentity.generate(host, {
      mode: S.mode || "random",
      baseData: S.defaultData || {},
      salt: S.salt || 0
    });
    const grid = $("#previewGrid");
    const rows = [
      ["Nombre", id.name], ["Email", id.email], ["Teléfono", id.phone],
      ["Ciudad", id.city], ["C. Postal", id.postal], ["Nacimiento", id.birthdate]
    ];
    grid.innerHTML = rows.map((r) =>
      `<span class="k">${r[0]}</span><span class="v">${esc(r[1])}</span>`).join("");
    $("#previewNote").textContent = (S.mode || "random") === "fixed"
      ? "Modo fijo: se entrega esta misma identidad en todos los sitios."
      : "Modo aleatorio: identidad única y consistente para este dominio.";
  }

  // --------------------------------------------------------------- utils
  function setupFooter() {}
  $("#openOptions") && $("#openOptions").addEventListener("click", () => {
    if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
  });

  // Apoyo voluntario: solo abre un enlace externo, sin analítica ni datos.
  $("#supportBtn") && $("#supportBtn").addEventListener("click", () => {
    chrome.tabs.create({ url: "https://ko-fi.com/decoyprivacy" });
  });

  function fmtTime(ts) {
    const d = new Date(ts || Date.now());
    return d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function flash(btn, txt) {
    const orig = btn.textContent;
    btn.textContent = txt;
    setTimeout(() => { btn.textContent = orig; }, 1200);
  }
})();
