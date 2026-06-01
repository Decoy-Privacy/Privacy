/*
 * Decoy — content.js (mundo aislado, document_start)
 * - Decide si Decoy debe actuar en este sitio (interruptor + lista blanca).
 * - Inyecta inject.js en el mundo MAIN para anti-fingerprinting y geolocalización.
 * - Rellena formularios con la identidad señuelo del dominio.
 * - Reenvía al background los eventos detectados en la página.
 */
(function () {
  "use strict";

  const host = location.hostname.replace(/^www\./, "");

  // Evita actuar en páginas internas / esquemas no http.
  if (!/^https?:$/.test(location.protocol)) return;

  chrome.storage.local.get(
    ["enabled", "whitelist", "mode", "defaultData", "salt"],
    (cfg) => {
      const enabled = cfg.enabled !== false;
      const whitelist = cfg.whitelist || [];
      const isWhitelisted = whitelist.some(
        (d) => host === d || host.endsWith("." + d)
      );

      if (!enabled || isWhitelisted) return; // Decoy no interviene aquí.

      const identity = self.DecoyIdentity.generate(host, {
        mode: cfg.mode || "random",
        baseData: cfg.defaultData || {},
        salt: cfg.salt || 0
      });

      injectMainWorld(identity);
      relayPageEvents();
      armFormProtection(identity);
    }
  );

  // -- Inyección del guardián en el contexto de la página -------------------
  function injectMainWorld(identity) {
    try {
      const s = document.createElement("script");
      s.src = chrome.runtime.getURL("inject.js");
      s.dataset.decoy = JSON.stringify({
        seed: identity.seed,
        city: identity.city
      });
      s.onload = () => s.remove();
      (document.head || document.documentElement).appendChild(s);
    } catch (e) {
      /* sin permisos para inyectar: continuamos solo con relleno de formularios */
    }
  }

  // -- Relevo de eventos desde el mundo MAIN al background ------------------
  function relayPageEvents() {
    window.addEventListener("message", (ev) => {
      if (ev.source !== window) return;
      const d = ev.data;
      if (!d || d.__decoy !== true) return;
      try {
        chrome.runtime.sendMessage({
          kind: "event",
          site: host,
          target: d.target,
          type: d.type,
          action: d.action,
          detail: d.detail
        });
      } catch (e) {}
    });
  }

  // -- Relleno de formularios con datos señuelo -----------------------------
  let served = false;

  function valueFor(field, identity) {
    const hay = (
      (field.name || "") + " " +
      (field.id || "") + " " +
      (field.getAttribute("autocomplete") || "") + " " +
      (field.placeholder || "") + " " +
      (field.getAttribute("aria-label") || "")
    ).toLowerCase();

    const type = (field.type || "text").toLowerCase();

    if (type === "email" || /e-?mail|correo/.test(hay)) return identity.email;
    if (type === "tel" || /phone|tel[eé]fono|m[oó]vil|celular/.test(hay)) return identity.phone;
    if (type === "date" && /nac|birth|nacim/.test(hay)) return identity.birthdate;
    if (/birth|nacim|cumple/.test(hay)) return identity.birthdate;
    if (/zip|postal|c\.?p\b|codigo postal|código postal/.test(hay)) return identity.postal;
    if (/city|ciudad|localidad|poblaci/.test(hay)) return identity.city;
    if (/(full[\s_-]?name|nombre completo)/.test(hay)) return identity.name;
    if (/(first[\s_-]?name|nombre|fname|given)/.test(hay)) return identity.name.split(" ")[0];
    if (/(last[\s_-]?name|apellido|lname|surname|family)/.test(hay)) {
      return identity.name.split(" ").slice(1).join(" ");
    }
    if (/\bname\b|\bnombre\b/.test(hay)) return identity.name;
    return null;
  }

  function fillField(field, identity) {
    // No tocar campos sensibles ni formularios de acceso con contraseña.
    if (field.value) return false;
    const form = field.form;
    if (form && form.querySelector('input[type="password"]')) return false;

    const v = valueFor(field, identity);
    if (!v) return false;

    field.value = v;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    field.setAttribute("data-decoy-filled", "1");

    if (!served) {
      served = true;
      try {
        chrome.runtime.sendMessage({
          kind: "served",
          site: host,
          detail: "Identidad señuelo entregada al formulario"
        });
      } catch (e) {}
    }
    return true;
  }

  function armFormProtection(identity) {
    // Rellena al enfocar un campo de datos personales (modo automático, sin romper logins).
    document.addEventListener(
      "focusin",
      (ev) => {
        const el = ev.target;
        if (
          el &&
          (el.tagName === "INPUT" || el.tagName === "TEXTAREA") &&
          !el.getAttribute("data-decoy-filled")
        ) {
          fillField(el, identity);
        }
      },
      true
    );
  }
})();
