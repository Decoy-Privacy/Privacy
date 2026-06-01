/*
 * Decoy — identity.js
 * Genera identidades "señuelo" deterministas a partir del dominio.
 * El mismo dominio siempre produce los mismos datos falsos (consistencia),
 * pero dominios distintos producen datos distintos (los rastreadores no
 * pueden cruzar información entre sitios).
 *
 * Se expone como objeto global `DecoyIdentity` para poder usarse tanto en
 * content scripts como en el popup y la página de opciones.
 */
(function (root) {
  "use strict";

  // --- Bancos de datos genéricos (en español) -----------------------------
  const NOMBRES = [
    "Alex", "Sam", "Cris", "Robin", "Dani", "Noa", "Lía", "Marian",
    "Pau", "Ariel", "Iván", "Lucía", "Mateo", "Sofía", "Hugo", "Valeria",
    "Diego", "Carla", "Bruno", "Elena", "Tomás", "Nadia", "Óscar", "Irene"
  ];
  const APELLIDOS = [
    "García", "Martín", "López", "Sánchez", "Romero", "Torres", "Ríos",
    "Vega", "Navarro", "Cano", "Mora", "Pardo", "Solís", "Reyes", "Bravo",
    "Cruz", "Ibáñez", "Lozano", "Gil", "Serra", "Pinto", "Duarte"
  ];
  const CIUDADES = [
    "Madrid", "Barcelona", "Valencia", "Sevilla", "Bilbao", "Zaragoza",
    "Málaga", "Granada", "Vigo", "Murcia", "Córdoba", "Alicante",
    "Bogotá", "Medellín", "Lima", "Quito", "Santiago", "Montevideo",
    "Guadalajara", "Monterrey", "Rosario", "Puebla"
  ];
  const DOMINIOS_CORREO = [
    "correo.com", "mail.net", "buzon.org", "inbox.io", "privado.email"
  ];

  // --- Hash determinista del dominio (FNV-1a 32 bits) ----------------------
  function hashString(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  // --- PRNG sembrado (mulberry32): mismo seed => misma secuencia -----------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }

  function pad(n, len) {
    return String(n).padStart(len, "0");
  }

  /**
   * Normaliza un host a su dominio registrable aproximado (eTLD+1 simple).
   * No usa la Public Suffix List completa, pero es suficiente para sembrar.
   */
  function baseDomain(hostname) {
    if (!hostname) return "desconocido";
    const parts = hostname.replace(/^www\./, "").split(".");
    if (parts.length <= 2) return parts.join(".");
    // Maneja casos comunes como .co.uk, .com.ar, .com.mx
    const dobles = ["co", "com", "net", "org", "gob", "edu"];
    if (parts.length >= 3 && dobles.includes(parts[parts.length - 2])) {
      return parts.slice(-3).join(".");
    }
    return parts.slice(-2).join(".");
  }

  /**
   * Genera la identidad señuelo para un dominio.
   * @param {string} domain  dominio base (p. ej. "ejemplo.com")
   * @param {object} opts
   *   - mode: "random" (aleatorio por sitio) | "fixed" (usa baseData igual en todos)
   *   - baseData: datos por defecto del usuario { name,email,phone,city,postal,birthdate }
   */
  function generate(domain, opts) {
    opts = opts || {};
    const mode = opts.mode || "random";
    const base = opts.baseData || {};

    if (mode === "fixed") {
      // En modo fijo se entrega siempre el mismo señuelo configurado.
      return {
        domain: domain,
        name: base.name || "Usuario Anónimo",
        email: base.email || "usuario@correo.com",
        phone: base.phone || "600000000",
        city: base.city || "Madrid",
        postal: base.postal || "28001",
        birthdate: base.birthdate || "1990-01-01",
        seed: hashString(domain)
      };
    }

    const salt = opts.salt != null ? String(opts.salt) : "0";
    const seed = hashString(baseDomain(domain) + "|" + salt);
    const rng = mulberry32(seed);

    const nombre = pick(rng, NOMBRES);
    const apellido = pick(rng, APELLIDOS);
    const apellido2 = pick(rng, APELLIDOS);
    const ciudad = pick(rng, CIUDADES);
    const dominioCorreo = pick(rng, DOMINIOS_CORREO);

    const num = Math.floor(rng() * 900) + 100;
    const correo =
      (nombre + "." + apellido + num).toLowerCase().replace(/[^a-z0-9.]/g, "") +
      "@" +
      dominioCorreo;

    const tel =
      "6" +
      pad(Math.floor(rng() * 10), 1) +
      pad(Math.floor(rng() * 10000000), 7);

    const cp = pad(Math.floor(rng() * 52000) + 1000, 5);

    const anio = 1965 + Math.floor(rng() * 40); // 1965-2004
    const mes = Math.floor(rng() * 12) + 1;
    const dia = Math.floor(rng() * 28) + 1;
    const nacimiento = anio + "-" + pad(mes, 2) + "-" + pad(dia, 2);

    return {
      domain: domain,
      name: nombre + " " + apellido + " " + apellido2,
      email: correo,
      phone: tel,
      city: ciudad,
      postal: cp,
      birthdate: nacimiento,
      seed: seed
    };
  }

  root.DecoyIdentity = {
    hashString: hashString,
    mulberry32: mulberry32,
    baseDomain: baseDomain,
    generate: generate
  };
})(typeof self !== "undefined" ? self : this);
