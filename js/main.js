// ============================================================
// main.js — SEOSEP
// ============================================================

// ── Carga EmailJS de forma segura ──
(function () {
  var s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js';
  s.onload = function () {
    try {
      // Reemplazá con tu Public Key de EmailJS
      emailjs.init('1LehCq9-J-S3qStl6');
    } catch (e) {}
  };
  s.onerror = function () {
    console.warn('EmailJS no pudo cargar. Se usará fallback mailto.');
  };
  document.head.appendChild(s);
})();

// ── Al cargar el DOM ──
document.addEventListener('DOMContentLoaded', function () {

  // Asegurar que todos los modales arranquen cerrados
  ['modalOnline', 'modalMail', 'modalExito'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.classList.remove('open');
  });
  document.body.style.overflow = '';

  // Navbar mobile toggle
  var toggle = document.getElementById('menuToggle');
  var menu = document.getElementById('mobileMenu');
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

  // Smooth scroll para links internos
  document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener('click', function (e) {
      var target = document.querySelector(this.getAttribute('href'));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth' });
      }
    });
  });

  // Cerrar modales con ESC
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      cerrarModalOnline();
      cerrarModalMail();
      cerrarModalExito();
    }
  });

  // Cerrar modales con click fuera
  ['modalOnline', 'modalMail'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) {
      el.addEventListener('click', function (e) {
        if (e.target === this) {
          this.classList.remove('open');
          document.body.style.overflow = '';
        }
      });
    }
  });

  // Iniciar firma digital
  iniciarFirma();
});

// ============================================================
// MODALES — AFILIACIÓN ONLINE
// ============================================================
function abrirModalOnline() {
  var el = document.getElementById('modalOnline');
  el.style.removeProperty('display');
  el.classList.add('open');
  document.body.style.overflow = 'hidden';
  redimensionarCanvas();
}

function cerrarModalOnline() {
  var el = document.getElementById('modalOnline');
  if (el) { el.classList.remove('open'); el.style.display = 'none'; }
  document.body.style.overflow = '';
}

// ============================================================
// MODALES — AFILIACIÓN POR MAIL
// ============================================================
function abrirModalMail() {
  var el = document.getElementById('modalMail');
  el.style.removeProperty('display');
  el.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function cerrarModalMail() {
  var el = document.getElementById('modalMail');
  if (el) { el.classList.remove('open'); el.style.display = 'none'; }
  document.body.style.overflow = '';
}

// ============================================================
// MODAL ÉXITO
// ============================================================
function cerrarModalExito() {
  var el = document.getElementById('modalExito');
  if (el) { el.classList.remove('open'); el.style.display = 'none'; }
  document.body.style.overflow = '';
}

// ============================================================
// SEDES — selector tipo chip
// ============================================================
function seleccionarSede(el) {
  document.querySelectorAll('.afil-form__sede-opt').forEach(function (o) {
    o.classList.remove('selected');
  });
  el.classList.add('selected');
}

// ============================================================
// ARCHIVOS ADJUNTOS
// ============================================================
var archivosAdjuntos = [];

function mostrarArchivos(input) {
  archivosAdjuntos = Array.from(input.files);
  var lista = document.getElementById('listaArchivos');
  lista.innerHTML = archivosAdjuntos.map(function (f, i) {
    return '<div class="afil-form__upload-file">' +
      '<i class="ph ph-file"></i>' + f.name.replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }) +
      '<button type="button" onclick="quitarArchivo(' + i + ')"><i class="ph ph-x"></i></button>' +
      '</div>';
  }).join('');
}

function quitarArchivo(i) {
  archivosAdjuntos.splice(i, 1);
  var dt = new DataTransfer();
  archivosAdjuntos.forEach(function (f) { dt.items.add(f); });
  var input = document.getElementById('inputArchivos');
  if (input) input.files = dt.files;
  mostrarArchivos(input);
}

// ============================================================
// FIRMA DIGITAL
// ============================================================
var canvas, ctx, firmando = false, firmaVacia = true;

function iniciarFirma() {
  canvas = document.getElementById('firmaCanvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d');
  redimensionarCanvas();

  function getPos(e) {
    var r = canvas.getBoundingClientRect();
    var src = e.touches ? e.touches[0] : e;
    return { x: src.clientX - r.left, y: src.clientY - r.top };
  }

  function comenzar(e) {
    firmando = true;
    ctx.beginPath();
    var p = getPos(e);
    ctx.moveTo(p.x, p.y);
  }

  function dibujar(e) {
    if (!firmando) return;
    var p = getPos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    firmaVacia = false;
    var hint = document.getElementById('firmaHint');
    if (hint) hint.classList.add('hidden');
  }

  function terminar() { firmando = false; }

  canvas.addEventListener('mousedown',  comenzar);
  canvas.addEventListener('mousemove',  dibujar);
  canvas.addEventListener('mouseup',    terminar);
  canvas.addEventListener('mouseleave', terminar);
  canvas.addEventListener('touchstart', function (e) { e.preventDefault(); comenzar(e); }, { passive: false });
  canvas.addEventListener('touchmove',  function (e) { e.preventDefault(); dibujar(e);  }, { passive: false });
  canvas.addEventListener('touchend',   terminar);
}

function redimensionarCanvas() {
  if (!canvas) return;
  var data = ctx ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null;
  canvas.width  = canvas.offsetWidth || 600;
  canvas.height = 140;
  if (ctx) {
    ctx.strokeStyle = '#1a3a5c';
    ctx.lineWidth   = 2.5;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    if (data) ctx.putImageData(data, 0, 0);
  }
}

function limpiarFirma() {
  if (ctx && canvas) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    firmaVacia = true;
  }
  var hint = document.getElementById('firmaHint');
  if (hint) hint.classList.remove('hidden');
}

// ============================================================
// ENVÍO DEL FORMULARIO
// ============================================================
async function enviarAfiliacion(e) {
  e.preventDefault();

  var btn = document.getElementById('btnEnviar');
  btn.disabled = true;
  btn.innerHTML = '<i class="ph ph-circle-notch"></i> Enviando...';

  var form   = document.getElementById('formAfiliacion');
  var datos  = Object.fromEntries(new FormData(form));

  // Construir cuerpo del mensaje
  var mensaje = [
    'SOLICITUD DE AFILIACIÓN — SEOSEP',
    '='.repeat(40),
    '',
    '── DATOS PERSONALES ──',
    'Apellido y Nombre : ' + (datos.nombre          || '-'),
    'DNI               : ' + (datos.dni             || '-'),
    'Fecha Nac.        : ' + (datos.fecha_nac       || '-'),
    'Estado Civil      : ' + (datos.estado_civil    || '-'),
    'Sexo              : ' + (datos.sexo            || '-'),
    'N° Legajo         : ' + (datos.legajo          || '-'),
    'Nacionalidad      : ' + (datos.nacionalidad    || '-'),
    '',
    '── DOMICILIO ──',
    'Calle y Número    : ' + (datos.calle           || '-'),
    'Piso / Dpto.      : ' + (datos.piso_dpto       || '-'),
    'Monoblock         : ' + (datos.monoblock       || '-'),
    'C.P.              : ' + (datos.cp              || '-'),
    'Teléfono          : ' + (datos.telefono        || '-'),
    'Email             : ' + (datos.email           || '-'),
    'Observaciones     : ' + (datos.observaciones   || '-'),
    '',
    '── DATOS LABORALES ──',
    'Situación Laboral : ' + (datos.situacion_laboral || '-'),
    'Sector            : ' + (datos.sector          || '-'),
    'Actividad         : ' + (datos.actividad       || '-'),
    'Dom. Laboral      : ' + (datos.domicilio_laboral || '-'),
    'Sede              : ' + (datos.sede            || '-'),
    'Delegación        : ' + (datos.delegacion      || '-'),
    'Subdelegación     : ' + (datos.subdelegacion   || '-'),
    '',
    '── GRUPO FAMILIAR ──',
    'Cónyuge   : ' + (datos.conyuge_nombre || '-') + ' | DNI: ' + (datos.conyuge_dni || '-'),
    'Hijo/a 1  : ' + (datos.hijo1_nombre  || '-') + ' | DNI: ' + (datos.hijo1_dni  || '-'),
    'Hijo/a 2  : ' + (datos.hijo2_nombre  || '-') + ' | DNI: ' + (datos.hijo2_dni  || '-'),
    'Hijo/a 3  : ' + (datos.hijo3_nombre  || '-') + ' | DNI: ' + (datos.hijo3_dni  || '-'),
    'Hijo/a 4  : ' + (datos.hijo4_nombre  || '-') + ' | DNI: ' + (datos.hijo4_dni  || '-'),
    '',
    '── ARCHIVOS ADJUNTOS ──',
    archivosAdjuntos.length > 0
      ? archivosAdjuntos.map(function (f) { return '• ' + f.name; }).join('\n')
      : 'Sin archivos adjuntos',
    '',
    '── FIRMA ──',
    firmaVacia ? 'Sin firma digital' : 'Firma digital incluida',
  ].join('\n');

  // Mensaje de confirmación para el afiliado
  var mensajeConfirmacion = [
    'Estimado/a ' + (datos.nombre || 'afiliado/a') + ',',
    '',
    'Su solicitud de afiliación al Sindicato de Empleados de OSEP (SEOSEP) ha sido recibida correctamente.',
    '',
    'En breve nos comunicaremos con usted para confirmar su afiliación.',
    '',
    'Si tiene alguna consulta, puede contactarnos en:',
    '📧 seosep.gremio@gmail.com',
    '📞 2615-981528',
    '',
    'Muchas gracias,',
    'Comisión Directiva — SEOSEP',
  ].join('\n');

  var emailJSDisponible = typeof emailjs !== 'undefined';

  try {
    if (emailJSDisponible) {
      // 1. Mail a SEOSEP con todos los datos
      await emailjs.send('seosep_gmail', 'seosep_consulta', {
        nombre   : datos.nombre  || 'Nuevo afiliado',
        email    : datos.email   || '-',
        telefono : datos.telefono || '-',
        asunto   : 'Solicitud de Afiliación SEOSEP',
        mensaje  : mensaje,
      });

      // 2. Mail de confirmación al afiliado
      if (datos.email) {
        await emailjs.send('seosep_gmail', 'seosep_confirmacion', {
          nombre  : datos.nombre || 'afiliado/a',
          email   : datos.email,
          mensaje : mensajeConfirmacion,
        });
      }
    } else {
      // Fallback: abrir cliente de correo con datos pre-cargados
      var asunto = encodeURIComponent('Solicitud de Afiliación SEOSEP — ' + (datos.nombre || ''));
      var cuerpo = encodeURIComponent(mensaje);
      window.location.href = 'mailto:seosep.gremio@gmail.com?subject=' + asunto + '&body=' + cuerpo;
    }

    // Mostrar modal de éxito
    cerrarModalOnline();
    var elExito = document.getElementById('modalExito'); elExito.style.removeProperty('display'); elExito.classList.add('open');

    // Reset formulario
    form.reset();
    limpiarFirma();
    archivosAdjuntos = [];
    document.getElementById('listaArchivos').innerHTML = '';
    document.querySelectorAll('.afil-form__sede-opt').forEach(function (o) {
      o.classList.remove('selected');
    });

  } catch (err) {
    alert('Hubo un error al enviar la solicitud. Por favor escribinos directamente a seosep.gremio@gmail.com');
    console.error('Error envío:', err);
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Enviar solicitud de afiliación';
  }
}
