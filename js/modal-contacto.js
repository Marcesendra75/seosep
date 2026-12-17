// ============================================================
// modal-contacto.js — SEOSEP
// Modal de contacto compartido por todas las páginas de /pages:
// carga EmailJS, envía la consulta al gremio y la confirmación
// al afiliado. También maneja el menú del celular.
// ============================================================
(function () {
  'use strict';

  var EMAILJS = {
    publicKey: '1LehCq9-J-S3qStl6',
    servicio: 'seosep_gmail',
    plantillaGremio: 'seosep_consulta',
    plantillaConfirmacion: 'seosep_confirmacion'
  };
  var MAIL_GREMIO = 'seosep.gremio@gmail.com';

  // ── Carga de EmailJS ──────────────────────────────────────
  var emailjsListo = new Promise(function (resolver) {
    if (window.emailjs) {
      try { emailjs.init({ publicKey: EMAILJS.publicKey }); } catch (e) {}
      return resolver(true);
    }
    var s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js';
    s.onload = function () {
      try { emailjs.init({ publicKey: EMAILJS.publicKey }); resolver(true); } catch (e) { resolver(false); }
    };
    s.onerror = function () { resolver(false); };
    document.head.appendChild(s);
  });

  function $(id) { return document.getElementById(id); }

  // ── Abrir y cerrar ────────────────────────────────────────
  function ocultar(id) {
    var el = $(id);
    if (el) { el.classList.remove('open'); el.style.display = 'none'; }
    document.body.style.overflow = '';
  }

  window.abrirModalContacto = function (asunto, icono) {
    var modal = $('modalContacto');
    if (!modal) return;
    var campo = $('mc-asunto');
    if (campo && asunto) campo.value = asunto;
    var badge = $('mcAsuntoBadge'), texto = $('mcAsuntoBadgeTexto');
    if (badge && texto && asunto) { texto.textContent = asunto; badge.style.display = 'inline-flex'; }
    var ic = $('mcHeaderIcon');
    if (ic && icono) ic.className = 'ph ' + icono;
    mostrarMsg('');
    modal.style.removeProperty('display');
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    var primero = $('mc-nombre');
    if (primero) setTimeout(function () { primero.focus(); }, 100);
  };

  window.cerrarModalContacto = function () { ocultar('modalContacto'); };
  window.cerrarModalContactoExito = function () { ocultar('modalContactoExito'); };

  function mostrarExito() {
    ocultar('modalContacto');
    var ex = $('modalContactoExito');
    if (ex) { ex.style.removeProperty('display'); ex.classList.add('open'); document.body.style.overflow = 'hidden'; }
    var f = $('formContacto');
    if (f) f.reset();
    var b = $('mcAsuntoBadge');
    if (b) b.style.display = 'none';
  }

  // Mensaje de error dentro del formulario
  function mostrarMsg(texto) {
    var form = $('formContacto');
    if (!form) return;
    var el = $('mcError');
    if (!el) {
      if (!texto) return;
      el = document.createElement('p');
      el.id = 'mcError';
      el.className = 'modal-contacto__error';
      el.setAttribute('role', 'alert');
      var boton = $('mcBtnEnviar');
      if (boton && boton.parentNode) boton.parentNode.insertBefore(el, boton);
      else form.appendChild(el);
    }
    el.innerHTML = texto;
    el.hidden = !texto;
  }

  // ── Envío ─────────────────────────────────────────────────
  window.enviarContacto = async function (e) {
    e.preventDefault();
    var form = $('formContacto');
    if (form && typeof form.reportValidity === 'function' && !form.reportValidity()) return;

    var datos = {
      nombre: ($('mc-nombre') || {}).value || '',
      email: ($('mc-email') || {}).value || '',
      telefono: ($('mc-telefono') || {}).value || '',
      asunto: ($('mc-asunto') || {}).value || 'Consulta desde el sitio',
      mensaje: ($('mc-mensaje') || {}).value || ''
    };

    var btn = $('mcBtnEnviar');
    var htmlBoton = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="ph ph-circle-notch"></i> Enviando...'; }
    mostrarMsg('');

    try {
      var listo = await emailjsListo;
      if (!listo) throw new Error('EmailJS no cargó');
      await emailjs.send(EMAILJS.servicio, EMAILJS.plantillaGremio, {
        nombre: datos.nombre,
        email: datos.email,
        telefono: datos.telefono || '-',
        asunto: datos.asunto,
        mensaje: datos.mensaje
      });
      // Confirmación al afiliado (si falla, la consulta igual llegó)
      emailjs.send(EMAILJS.servicio, EMAILJS.plantillaConfirmacion, {
        nombre: datos.nombre,
        email: datos.email,
        mensaje: 'Recibimos tu consulta sobre: ' + datos.asunto + '\n\nTe responderemos a la brevedad.\n\nSEOSEP — 2615-981528'
      }).catch(function () {});
      mostrarExito();
    } catch (err) {
      var asunto = encodeURIComponent('SEOSEP — ' + datos.asunto + ' — ' + datos.nombre);
      var cuerpo = encodeURIComponent('Nombre: ' + datos.nombre + '\nEmail: ' + datos.email +
        '\nTeléfono: ' + (datos.telefono || '-') + '\n\n' + datos.mensaje);
      mostrarMsg('No pudimos enviar la consulta en este momento. ' +
        '<a href="mailto:' + MAIL_GREMIO + '?subject=' + asunto + '&body=' + cuerpo + '">Enviala por mail</a> ' +
        'o probá de nuevo en unos minutos.');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = htmlBoton; }
    }
  };

  // ── Al cargar la página ───────────────────────────────────
  function iniciar() {
    ['modalContacto', 'modalContactoExito'].forEach(function (id) {
      var el = $(id);
      if (el) el.style.display = 'none';
    });

    var mc = $('modalContacto');
    if (mc) mc.addEventListener('click', function (e) { if (e.target === mc) window.cerrarModalContacto(); });
    var me = $('modalContactoExito');
    if (me) me.addEventListener('click', function (e) { if (e.target === me) window.cerrarModalContactoExito(); });

    // Menú del celular (una sola vez por página)
    var toggle = $('menuToggle'), menu = $('mobileMenu');
    if (toggle && menu && !toggle.dataset.menuListo) {
      toggle.dataset.menuListo = '1';
      toggle.addEventListener('click', function () { menu.classList.toggle('open'); });
      menu.querySelectorAll('a').forEach(function (l) {
        l.addEventListener('click', function () { menu.classList.remove('open'); });
      });
    }
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { window.cerrarModalContacto(); window.cerrarModalContactoExito(); }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
