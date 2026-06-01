# Decoy 🛡️

**Tus datos reales, solo para ti.**

Decoy es una extensión de Chrome (Manifest V3) que protege tus datos personales en
sitios poco conocidos: entrega **señuelos** (datos genéricos) a los rastreadores,
**bloquea** rastreadores y cookies de seguimiento, y te muestra con total
**transparencia** quién intenta recolectar tu información.

## Características
- **Modo automático**: actúa sin preguntar en cada paso.
- **Identidad falsa consistente por dominio**: el mismo sitio recibe siempre el
  mismo señuelo, pero cada sitio recibe uno distinto (no pueden cruzar datos).
- **Bloqueo de red** con `declarativeNetRequest` (Google Analytics, Facebook Pixel,
  Hotjar, Mixpanel, Criteo, y ~30 rastreadores más).
- **Anti-fingerprinting**: ruido en Canvas/WebGL y normalización de `navigator`.
- **Geolocalización señuelo**.
- **Lista blanca** de sitios de confianza donde Decoy no interviene.
- **Registro de transparencia** en tiempo real con filtros.

## Instalación (Cargar extensión sin empaquetar)
1. Abre Chrome y ve a `chrome://extensions`.
2. Activa el **Modo de desarrollador** (interruptor arriba a la derecha).
3. Pulsa **Cargar extensión sin empaquetar**.
4. Selecciona la carpeta `decoy/`.
5. Ancla Decoy a la barra y abre el popup.

> El conteo en vivo de rastreadores usa `onRuleMatchedDebug`, que solo funciona en
> extensiones cargadas sin empaquetar (modo desarrollador). Es lo esperado.

## Archivos
| Archivo | Función |
|---|---|
| `manifest.json` | Configuración MV3 |
| `background.js` | Service worker: bloqueo, lista blanca, conteo y registro |
| `content.js` | Inyección + relleno de formularios con señuelos |
| `inject.js` | Anti-fingerprinting y geolocalización (mundo de la página) |
| `identity.js` | Generador determinista de identidades por dominio |
| `rules.json` | Lista de rastreadores bloqueados |
| `popup.*` | Interfaz de 4 pestañas |
| `options.*` | Configuración avanzada |
