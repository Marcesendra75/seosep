// ============================================================
// pages.js — SEOSEP
// JS compartido para las páginas hijas (pages/).
// El modal de contacto, EmailJS y el menú del celular
// están en modal-contacto.js.
// ============================================================

document.addEventListener('DOMContentLoaded', function () {

  // ── Smooth scroll para enlaces internos (#seccion) ──
  document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener('click', function (e) {
      var destino = this.getAttribute('href');
      if (destino.length < 2) return;
      var target = document.querySelector(destino);
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth' });
      }
    });
  });

});
