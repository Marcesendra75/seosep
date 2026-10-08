// ============================================================
// pages.js — SEOSEP
// JS compartido para todas las páginas hijas (pages/)
// ============================================================

// ── Carga EmailJS de forma segura ──
(function () {
  var s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js';
  s.onload = function () {
    try { emailjs.init('YOUR_PUBLIC_KEY'); } catch (e) {}
  };
  document.head.appendChild(s);
})();

document.addEventListener('DOMContentLoaded', function () {

  // ── Navbar mobile toggle ──
  var toggle = document.getElementById('menuToggle');
  var menu   = document.getElementById('mobileMenu');
  if (toggle && menu) {
    toggle.addEventListener('click', function () {
      menu.classList.toggle('open');
    });
    menu.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        menu.classList.remove('open');
      });
    });
  }

  // ── Smooth scroll ──
  document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener('click', function (e) {
      var target = document.querySelector(this.getAttribute('href'));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth' });
      }
    });
  });

  // ── Cerrar modales con ESC ──
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      cerrarModalContacto();
      cerrarModalContactoExito();
    }
  });

  // ── Cerrar modal con click fuera ──
  var mc = document.getElementById('modalContacto');
  if (mc) {
    mc.addEventListener('click', function (e) {
      if (e.target === this) cerrarModalContacto();
    });
  }

});

// ============================================================
// MODAL DE CONTACTO — abrir/cerrar
// ============================================================

// Abre el modal precargando asunto e ícono según la página
function abrirModalContacto(asunto, icono) {
  var modal = document.getElementById('modalContacto');
  if (!modal) return;

  // Pre-cargar asunto
  var asuntoInput = document.getElementById('mc-asunto');
  if (asuntoInput && asunto) asuntoInput.value = asunto;

  // Badge de asunto visible
  var badge = document.getElementById('mcAsuntoBadge');
  var badgeTexto = document.getElementById('mcAsuntoBadgeTexto');
  if (badge && badgeTexto && asunto) {
    badgeTexto.textContent = asunto;
    badge.style.display = 'inline-flex';
  }

  // Ícono del header
  var headerIcon = document.getElementById('mcHeaderIcon');
  if (headerIcon && icono) {
    headerIcon.className = 'ph ' + icono;
  }

  modal.style.removeProperty('display');
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';

  // Focus en el primer campo
  var primerCampo = modal.querySelector('input[name="mc_nombre"]');
  if (primerCampo) setTimeout(function() { primerCampo.focus(); }, 100);
}

function cerrarModalContacto() {
  var modal = document.getElementById('modalContacto');
  if (modal) {
    modal.classList.remove('open');
    modal.style.display = 'none';
  }
  document.body.style.overflow = '';
}

function cerrarModalContactoExito() {
  var modal = document.getElementById('modalContactoExito');
  if (modal) {
    modal.classList.remove('open');
    modal.style.display = 'none';
  }
  document.body.style.overflow = '';
}

// ============================================================
// ENVÍO DEL FORMULARIO DE CONTACTO
// ============================================================
function enviarContacto(e) {
  e.preventDefault();

  var btn = document.getElementById('mcBtnEnviar');
  btn.disabled = true;
  btn.innerHTML = '<i class="ph ph-circle-notch"></i> Enviando...';

  var nombre  = document.getElementById('mc-nombre').value;
  var email   = document.getElementById('mc-email').value;
  var telefono = document.getElementById('mc-telefono').value;
  var asunto  = document.getElementById('mc-asunto').value;
  var mensaje = document.getElementById('mc-mensaje').value;

  var cuerpoMail = [
    'CONSULTA RECIBIDA — SEOSEP',
    '='.repeat(40),
    '',
    'Nombre    : ' + nombre,
    'Email     : ' + email,
    'Teléfono  : ' + (telefono || '-'),
    'Asunto    : ' + asunto,
    '',
    'Mensaje:',
    mensaje,
  ].join('\n');

  var emailJSDisponible = typeof emailjs !== 'undefined';

  if (emailJSDisponible) {
    emailjs.send('YOUR_SERVICE_ID', 'YOUR_TEMPLATE_ADMIN', {
      to_email   : 'seosep.gremio@gmail.com',
      from_name  : nombre,
      from_email : email,
      mensaje    : cuerpoMail,
    })
    .then(function () {
      mostrarExitoContacto();
    })
    .catch(function (err) {
      console.error('EmailJS error:', err);
      usarFallbackMailto(nombre, email, asunto, mensaje);
    });
  } else {
    usarFallbackMailto(nombre, email, asunto, mensaje);
  }

  btn.disabled = false;
  btn.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Enviar consulta';
}

function usarFallbackMailto(nombre, email, asunto, mensaje) {
  var subject = encodeURIComponent('SEOSEP — ' + asunto + ' — ' + nombre);
  var body    = encodeURIComponent(
    'Nombre: ' + nombre + '\nEmail: ' + email + '\n\n' + mensaje
  );
  window.location.href = 'mailto:seosep.gremio@gmail.com?subject=' + subject + '&body=' + body;
  mostrarExitoContacto();
}

function mostrarExitoContacto() {
  cerrarModalContacto();
  var exito = document.getElementById('modalContactoExito');
  if (exito) {
    exito.style.removeProperty('display');
    exito.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  // Reset form
  var form = document.getElementById('formContacto');
  if (form) form.reset();
  var badge = document.getElementById('mcAsuntoBadge');
  if (badge) badge.style.display = 'none';
}
