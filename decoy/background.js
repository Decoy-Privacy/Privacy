/*
 * Decoy — background.js (service worker, Manifest V3)
 * - Activa/desactiva el bloqueo de rastreadores (declarativeNetRequest).
 * - Gestiona la lista blanca con reglas dinámicas "allow".
 * - Cuenta en vivo cada rastreador bloqueado y lo registra para Transparencia.
 * - Recibe avisos de los content scripts (señuelos entregados, fingerprinting, etc.).
 */
"use strict";

const RULESET_ID = "decoy_trackers";
const WL_RULE_BASE = 90000; // ids altos para reglas dinámicas de lista blanca
const MAX_LOG = 250;

// Mapa ruleId(estático) -> info del rastreador. Debe coincidir con rules.json.
const TRACKERS = {
  1:  { d: "google-analytics.com",   t: "analitica",      n: "Google Analytics" },
  2:  { d: "googletagmanager.com",   t: "analitica",      n: "Google Tag Manager" },
  3:  { d: "analytics.google.com",   t: "analitica",      n: "Google Analytics 4" },
  4:  { d: "stats.g.doubleclick.net",t: "publicidad",     n: "DoubleClick" },
  5:  { d: "doubleclick.net",        t: "publicidad",     n: "DoubleClick" },
  6:  { d: "googlesyndication.com",  t: "publicidad",     n: "Google Ads" },
  7:  { d: "googleadservices.com",   t: "publicidad",     n: "Google Ads" },
  8:  { d: "connect.facebook.net",   t: "publicidad",     n: "Facebook Pixel" },
  9:  { d: "facebook.com/tr",        t: "publicidad",     n: "Facebook Pixel" },
  10: { d: "hotjar.com",             t: "analitica",      n: "Hotjar" },
  11: { d: "hotjar.io",              t: "analitica",      n: "Hotjar" },
  12: { d: "cdn.mxpnl.com",          t: "analitica",      n: "Mixpanel" },
  13: { d: "api.mixpanel.com",       t: "analitica",      n: "Mixpanel" },
  14: { d: "criteo.net",             t: "publicidad",     n: "Criteo" },
  15: { d: "criteo.com",             t: "publicidad",     n: "Criteo" },
  16: { d: "cdn.segment.com",        t: "analitica",      n: "Segment" },
  17: { d: "api.segment.io",         t: "analitica",      n: "Segment" },
  18: { d: "amplitude.com",          t: "analitica",      n: "Amplitude" },
  19: { d: "fullstory.com",          t: "fingerprinting", n: "FullStory" },
  20: { d: "bat.bing.com",           t: "publicidad",     n: "Bing Ads" },
  21: { d: "analytics.tiktok.com",   t: "publicidad",     n: "TikTok Pixel" },
  22: { d: "sc-static.net",          t: "publicidad",     n: "Snap Pixel" },
  23: { d: "taboola.com",            t: "publicidad",     n: "Taboola" },
  24: { d: "ads.linkedin.com",       t: "publicidad",     n: "LinkedIn Ads" },
  25: { d: "px.ads.linkedin.com",    t: "cookie",         n: "LinkedIn (sync)" },
  26: { d: "clarity.ms",             t: "analitica",      n: "Microsoft Clarity" },
  27: { d: "scorecardresearch.com",  t: "cookie",         n: "Comscore" },
  28: { d: "adsrvr.org",             t: "cookie",         n: "The Trade Desk" },
  29: { d: "rlcdn.com",              t: "cookie",         n: "LiveRamp" },
  30: { d: "fpjs.io",                t: "fingerprinting", n: "FingerprintJS" },
  31: { d: "fpnpmcdn.net",           t: "fingerprinting", n: "FingerprintJS" },
  32: { d: "cdn.optimizely.com",     t: "analitica",      n: "Optimizely" }
};

const DEFAULTS = {
  enabled: true,
  whitelist: [],
  mode: "random",
  defaultData: { name: "", email: "", phone: "", city: "", postal: "", birthdate: "" },
  stats: { trackersBlocked: 0, decoysServed: 0, cookiesNeutralized: 0 },
  log: []
};

// ---------------------------------------------------------------------------
// Estado en memoria + persistencia con escritura diferida (throttle)
// ---------------------------------------------------------------------------
let mem = null;          // { stats, log }
let loadPromise = null;
let writeTimer = null;
let dirty = false;

function load() {
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve) => {
    chrome.storage.local.get(["stats", "log"], (res) => {
      mem = {
        stats: res.stats || { trackersBlocked: 0, decoysServed: 0, cookiesNeutralized: 0 },
        log: res.log || []
      };
      resolve(mem);
    });
  });
  return loadPromise;
}

function scheduleWrite() {
  dirty = true;
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    if (!dirty || !mem) return;
    dirty = false;
    chrome.storage.local.set({ stats: mem.stats, log: mem.log });
  }, 1200);
}

function pushLog(entry) {
  mem.log.unshift(entry);
  if (mem.log.length > MAX_LOG) mem.log.length = MAX_LOG;
}

function domainFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (e) {
    return "—";
  }
}

// ---------------------------------------------------------------------------
// Inicialización de ajustes
// ---------------------------------------------------------------------------
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(null, (cur) => {
    const patch = {};
    for (const k of Object.keys(DEFAULTS)) {
      if (cur[k] === undefined) patch[k] = DEFAULTS[k];
    }
    if (Object.keys(patch).length) chrome.storage.local.set(patch);
    chrome.storage.local.get(["enabled", "whitelist"], (s) => {
      applyEnabled(s.enabled !== false);
      syncWhitelist(s.whitelist || []);
    });
  });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get(["enabled", "whitelist"], (s) => {
    applyEnabled(s.enabled !== false);
    syncWhitelist(s.whitelist || []);
  });
});

// ---------------------------------------------------------------------------
// Aplicar interruptor maestro y lista blanca al motor de reglas
// ---------------------------------------------------------------------------
function applyEnabled(enabled) {
  chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds: enabled ? [RULESET_ID] : [],
    disableRulesetIds: enabled ? [] : [RULESET_ID]
  }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ color: enabled ? "#0e7490" : "#444" });
  chrome.action.setTitle({
    title: enabled ? "Decoy — protección activa" : "Decoy — protección pausada"
  });
}

async function syncWhitelist(whitelist) {
  // Una regla "allow" de mayor prioridad por cada dominio de confianza:
  // si la página que origina la petición está en la lista blanca, no se bloquea.
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing
    .filter((r) => r.id >= WL_RULE_BASE)
    .map((r) => r.id);

  const addRules = [];
  if (whitelist && whitelist.length) {
    addRules.push({
      id: WL_RULE_BASE,
      priority: 100,
      action: { type: "allow" },
      condition: {
        initiatorDomains: whitelist,
        resourceTypes: [
          "script", "xmlhttprequest", "image", "ping",
          "sub_frame", "main_frame", "other", "stylesheet",
          "media", "font", "websocket"
        ]
      }
    });
  }

  chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules }).catch(() => {});
}

// Reacciona a cambios de ajustes hechos desde el popup / opciones.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.enabled) applyEnabled(changes.enabled.newValue !== false);
  if (changes.whitelist) syncWhitelist(changes.whitelist.newValue || []);
});

// ---------------------------------------------------------------------------
// Conteo en vivo de rastreadores bloqueados
// ---------------------------------------------------------------------------
if (chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(async (info) => {
    const ruleId = info.rule.ruleId;
    const tracker = TRACKERS[ruleId];
    if (!tracker) return; // ignora reglas allow / desconocidas

    await load();
    const site = domainFromUrl(info.request.initiator || info.request.url);

    mem.stats.trackersBlocked++;
    if (tracker.t === "cookie") mem.stats.cookiesNeutralized++;

    pushLog({
      ts: Date.now(),
      site: site,
      target: tracker.n,
      domain: tracker.d,
      type: tracker.t,
      action: "bloqueado"
    });
    scheduleWrite();
  });
}

// ---------------------------------------------------------------------------
// Mensajes desde content scripts / popup
// ---------------------------------------------------------------------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.kind) return;

  if (msg.kind === "served") {
    load().then(() => {
      mem.stats.decoysServed++;
      pushLog({
        ts: Date.now(),
        site: msg.site || domainFromUrl(sender.url || ""),
        target: "Formulario del sitio",
        domain: msg.site || "—",
        type: "señuelo",
        action: "señuelo entregado",
        detail: msg.detail || ""
      });
      scheduleWrite();
    });
    return false;
  }

  if (msg.kind === "event") {
    // fingerprinting / geolocalización detectados en la página
    load().then(() => {
      pushLog({
        ts: Date.now(),
        site: msg.site || domainFromUrl(sender.url || ""),
        target: msg.target || "Script de la página",
        domain: msg.site || "—",
        type: msg.type || "fingerprinting",
        action: msg.action || "neutralizado",
        detail: msg.detail || ""
      });
      scheduleWrite();
    });
    return false;
  }

  if (msg.kind === "clearLog") {
    load().then(() => {
      mem.log = [];
      chrome.storage.local.set({ log: [] });
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.kind === "resetStats") {
    load().then(() => {
      mem.stats = { trackersBlocked: 0, decoysServed: 0, cookiesNeutralized: 0 };
      chrome.storage.local.set({ stats: mem.stats });
      sendResponse({ ok: true });
    });
    return true;
  }
});
