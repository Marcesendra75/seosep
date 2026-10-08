// ============================================================
// modal-contacto.js — SEOSEP
// Lógica del modal de contacto compartida para todas las páginas hijas
// ============================================================

document.addEventListener('DOMContentLoaded', function () {
  ['modalContacto','modalContactoExito'].forEach(function(id){
    var el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });

  var toggle = document.getElementById('menuToggle');
  var menu   = document.getElementById('mobileMenu');
  if (toggle && menu) {
    toggle.addEventListener('click', function(){ menu.classList.toggle('open'); });
    menu.querySelectorAll('a').forEach(function(l){
      l.addEventListener('click', function(){ menu.classList.remove('open'); });
    });
  }

  var mc = document.getElementById('modalContacto');
  if (mc) mc.addEventListener('click', function(e){ if(e.target===this) cerrarModalContacto(); });
});

document.addEventListener('keydown', function(e){
  if(e.key==='Escape'){ cerrarModalContacto(); cerrarModalContactoExito(); }
});

function abrirModalContacto(asunto, icono) {
  var modal = document.getElementById('modalContacto');
  if (!modal) return;
  var ai = document.getElementById('mc-asunto');
  if (ai && asunto) ai.value = asunto;
  var badge = document.getElementById('mcAsuntoBadge');
  var bt    = document.getElementById('mcAsuntoBadgeTexto');
  if (badge && bt && asunto) { bt.textContent = asunto; badge.style.display = 'inline-flex'; }
  var hi = document.getElementById('mcHeaderIcon');
  if (hi && icono) hi.className = 'ph ' + icono;
  modal.style.removeProperty('display');
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
  var f = modal.querySelector('input[name="mc_nombre"]');
  if (f) setTimeout(function(){ f.focus(); }, 100);
}

function cerrarModalContacto() {
  var el = document.getElementById('modalContacto');
  if (el) { el.classList.remove('open'); el.style.display = 'none'; }
  document.body.style.overflow = '';
}

function cerrarModalContactoExito() {
  var el = document.getElementById('modalContactoExito');
  if (el) { el.classList.remove('open'); el.style.display = 'none'; }
  document.body.style.overflow = '';
}

function enviarContacto(e) {
  e.preventDefault();
  var btn = document.getElementById('mcBtnEnviar');
  btn.disabled = true;
  btn.innerHTML = '<i class="ph ph-circle-notch"></i> Enviando...';
  var nombre   = document.getElementById('mc-nombre').value;
  var email    = document.getElementById('mc-email').value;
  var telefono = document.getElementById('mc-telefono').value;
  var asunto   = document.getElementById('mc-asunto').value;
  var mensaje  = document.getElementById('mc-mensaje').value;
  var ejsOk = typeof emailjs !== 'undefined';
  if (ejsOk) {
    emailjs.send('seosep_gmail','seosep_consulta',{
      nombre:nombre, email:email, telefono:telefono, asunto:asunto, mensaje:mensaje
    }).then(function(){
      // Confirmación automática al usuario
      emailjs.send('seosep_gmail','seosep_confirmacion',{
        nombre:nombre, email:email,
        mensaje:'Recibimos tu consulta sobre: '+asunto+'\n\nTe responderemos a la brevedad.\n\nSEOSEP — 2615-981528'
      });
      mostrarExitoContacto();
    }).catch(function(){ fallbackMailto(nombre,email,asunto,mensaje); });
  } else { fallbackMailto(nombre,email,asunto,mensaje); }
  btn.disabled = false;
  btn.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Enviar consulta';
}

function fallbackMailto(nombre,email,asunto,mensaje){
  var s=encodeURIComponent('SEOSEP — '+asunto+' — '+nombre);
  var b=encodeURIComponent('Nombre: '+nombre+'\nEmail: '+email+'\n\n'+mensaje);
  window.open('mailto:seosep.gremio@gmail.com?subject='+s+'&body='+b);
  mostrarExitoContacto();
}

function mostrarExitoContacto(){
  cerrarModalContacto();
  var ex=document.getElementById('modalContactoExito');
  if(ex){ ex.style.removeProperty('display'); ex.classList.add('open'); document.body.style.overflow='hidden'; }
  var f=document.getElementById('formContacto'); if(f) f.reset();
  var b=document.getElementById('mcAsuntoBadge'); if(b) b.style.display='none';
}
