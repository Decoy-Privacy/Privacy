/*
 * Decoy — inject.js (mundo MAIN, document_start)
 * Guardián de huella digital dentro del contexto de la página:
 *  - Añade ruido determinista al Canvas (consistente por dominio).
 *  - Normaliza propiedades de navigator que delatan al usuario.
 *  - Entrega coordenadas señuelo si el sitio pide geolocalización.
 * Avisa al content script (vía postMessage) de cada intento, para Transparencia.
 */
(function () {
  "use strict";

  let cfg = { seed: 12345, city: "Madrid" };
  try {
    if (document.currentScript && document.currentScript.dataset.decoy) {
      cfg = JSON.parse(document.currentScript.dataset.decoy);
    }
  } catch (e) {}

  const notified = {};
  function notify(type, target, detail, action) {
    if (notified[type]) return; // un aviso por tipo y página, evita spam
    notified[type] = true;
    try {
      window.postMessage(
        {
          __decoy: true,
          type: type,
          target: target || "Script de la página",
          detail: detail || "",
          action: action || "neutralizado"
        },
        "*"
      );
    } catch (e) {}
  }

  // PRNG determinista a partir del seed del dominio.
  let s = cfg.seed >>> 0 || 1;
  function rnd() {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // --- 1) Ruido en Canvas --------------------------------------------------
  function noiseImageData(imageData) {
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      // Perturbación mínima (+/-1) en los canales RGB: invisible al ojo,
      // pero rompe el hash de fingerprinting.
      const delta = Math.floor(rnd() * 3) - 1;
      data[i] = Math.max(0, Math.min(255, data[i] + delta));
      data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + delta));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + delta));
    }
    return imageData;
  }

  try {
    const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function () {
      notify("fingerprinting", "Canvas fingerprint", "Lectura de Canvas alterada con ruido", "señuelo entregado");
      try {
        const ctx = this.getContext("2d");
        if (ctx && this.width && this.height) {
          const img = ctx.getImageData(0, 0, this.width, this.height);
          ctx.putImageData(noiseImageData(img), 0, 0);
        }
      } catch (e) {}
      return origToDataURL.apply(this, arguments);
    };

    const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function () {
      notify("fingerprinting", "Canvas fingerprint", "getImageData alterado con ruido", "señuelo entregado");
      const img = origGetImageData.apply(this, arguments);
      return noiseImageData(img);
    };
  } catch (e) {}

  // --- 2) Normalizar navigator --------------------------------------------
  function defineSafe(obj, prop, value) {
    try {
      Object.defineProperty(obj, prop, { get: () => value, configurable: true });
    } catch (e) {}
  }
  defineSafe(navigator, "hardwareConcurrency", 4);
  defineSafe(navigator, "deviceMemory", 8);
  defineSafe(navigator, "languages", ["es-ES", "es"]);
  defineSafe(navigator, "platform", "Win32");
  try {
    defineSafe(navigator, "plugins", Object.freeze([]));
    defineSafe(navigator, "mimeTypes", Object.freeze([]));
  } catch (e) {}

  // --- 3) WebGL: vendor/renderer genéricos --------------------------------
  try {
    const patchGL = (proto) => {
      if (!proto) return;
      const orig = proto.getParameter;
      proto.getParameter = function (p) {
        // UNMASKED_VENDOR_WEBGL = 37445, UNMASKED_RENDERER_WEBGL = 37446
        if (p === 37445) { notify("fingerprinting", "WebGL fingerprint", "Fabricante GPU enmascarado", "señuelo entregado"); return "Generic Vendor"; }
        if (p === 37446) { return "Generic Renderer"; }
        return orig.apply(this, arguments);
      };
    };
    if (window.WebGLRenderingContext) patchGL(WebGLRenderingContext.prototype);
    if (window.WebGL2RenderingContext) patchGL(WebGL2RenderingContext.prototype);
  } catch (e) {}

  // --- 4) Geolocalización señuelo -----------------------------------------
  // Coordenadas aproximadas por ciudad (señuelo); si no, centro genérico.
  const CIUDAD_COORDS = {
    "Madrid": [40.4168, -3.7038], "Barcelona": [41.3874, 2.1686],
    "Valencia": [39.4699, -0.3763], "Sevilla": [37.3891, -5.9845],
    "Bilbao": [43.263, -2.935], "Bogotá": [4.711, -74.072],
    "Lima": [-12.046, -77.043], "Santiago": [-33.448, -70.669],
    "Ciudad de México": [19.4326, -99.1332]
  };
  try {
    if (navigator.geolocation) {
      const base = CIUDAD_COORDS[cfg.city] || [40.4168, -3.7038];
      const jitter = (rnd() - 0.5) * 0.05;
      const fakePos = {
        coords: {
          latitude: base[0] + jitter,
          longitude: base[1] + jitter,
          accuracy: 1500,
          altitude: null, altitudeAccuracy: null, heading: null, speed: null
        },
        timestamp: Date.now()
      };
      const origGet = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
      navigator.geolocation.getCurrentPosition = function (success) {
        notify("geolocalizacion", "navigator.geolocation", "Ubicación señuelo: " + cfg.city, "señuelo entregado");
        if (typeof success === "function") setTimeout(() => success(fakePos), 60);
      };
      navigator.geolocation.watchPosition = function (success) {
        notify("geolocalizacion", "navigator.geolocation", "Ubicación señuelo: " + cfg.city, "señuelo entregado");
        if (typeof success === "function") setTimeout(() => success(fakePos), 60);
        return Math.floor(rnd() * 100000);
      };
      // Mantener referencia para no romper integraciones que lo esperen.
      void origGet;
    }
  } catch (e) {}
})();
