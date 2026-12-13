// ============================================================
// acceso-panel.js — SEOSEP
// Acceso oculto al panel del gremio: 9 clicks seguidos sobre el
// texto "© 2026 SEOSEP — Todos los derechos reservados" del footer.
// (La protección real es el login del panel, no este acceso.)
// ============================================================
(function () {
  var copy = document.querySelector('.footer__copy');
  if (!copy) return;

  var CLICKS_NECESARIOS = 9;
  var clicks = 0;
  var reinicio = null;

  copy.style.userSelect = 'none';

  copy.addEventListener('click', function () {
    clicks++;
    clearTimeout(reinicio);
    reinicio = setTimeout(function () { clicks = 0; }, 1500);

    if (clicks >= CLICKS_NECESARIOS) {
      clicks = 0;
      var desdePages = /\/pages\//.test(window.location.pathname);
      window.location.href = (desdePages ? '../' : '') + 'admin.html';
    }
  });
})();
