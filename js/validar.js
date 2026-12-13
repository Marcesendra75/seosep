// ============================================================
// validar.js — SEOSEP
// Página que abre el comercio al escanear el QR de la credencial.
// Consulta en el momento si la credencial está vigente y si el
// afiliado sigue activo.
// ============================================================
(function () {
  'use strict';

  var cfg = window.SEOSEP_SUPABASE;
  var sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false } });
  var ZONA = 'America/Argentina/Mendoza';
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  var $ = function (id) { return document.getElementById(id); };
  var id = new URLSearchParams(window.location.search).get('c') || '';

  function fechaHora(iso, conSegundos) {
    return new Intl.DateTimeFormat('es-AR', {
      timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: conSegundos ? '2-digit' : undefined, hour12: false
    }).format(new Date(iso)) + ' hs';
  }

  function hora(iso) {
    return new Intl.DateTimeFormat('es-AR', {
      timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false
    }).format(new Date(iso)) + ' hs';
  }

  function mostrarEstado(tipo, icono, titulo, texto) {
    $('estado').className = 'val-estado val-estado--' + tipo;
    $('estadoIcono').innerHTML = '<i class="' + icono + '"></i>';
    $('estadoTitulo').textContent = titulo;
    $('estadoTexto').textContent = texto;
  }

  async function verificar() {
    $('datos').hidden = true;
    $('aviso').hidden = true;
    $('consulta').hidden = true;
    $('btnReverificar').hidden = true;
    mostrarEstado('cargando', 'ph ph-circle-notch cred-spin', 'Verificando...', 'Consultando el padrón de SEOSEP.');

    if (!UUID.test(id)) {
      mostrarEstado('error', 'ph-fill ph-x-circle', 'Credencial inválida',
        'Este código no corresponde a una credencial de SEOSEP.');
      return;
    }

    try {
      var res = await sb.rpc('validar_credencial', { p_id: id });
      if (res.error) throw res.error;
      var d = res.data;

      if (!d || !d.ok) {
        mostrarEstado('error', 'ph-fill ph-x-circle', 'Credencial inválida',
          'Este código no corresponde a una credencial de SEOSEP.');
      } else {
        $('vApellido').textContent = d.apellido;
        $('vNombre').textContent = d.nombre;
        $('vNro').textContent = d.nro_socio;
        $('vDni').textContent = d.dni;
        $('vEmitida').textContent = fechaHora(d.emitida);
        $('vVence').textContent = hora(d.vence);
        $('datos').hidden = false;
        $('consulta').textContent = 'Consultado el ' + fechaHora(d.consultado, true);
        $('consulta').hidden = false;

        if (!d.activo) {
          mostrarEstado('error', 'ph-fill ph-user-minus', 'Afiliado dado de baja',
            'Esta persona ya no figura como afiliada activa. No corresponde el beneficio.');
        } else if (!d.vigente) {
          mostrarEstado('error', 'ph-fill ph-clock-countdown', 'Credencial vencida',
            'Las credenciales valen 1 hora. Pedile que genere una nueva desde el sitio de SEOSEP.');
        } else {
          mostrarEstado('ok', 'ph-fill ph-check-circle', 'Credencial válida',
            'Afiliado activo de SEOSEP. Corresponde el beneficio.');
          $('aviso').hidden = false;
        }
      }
    } catch (err) {
      mostrarEstado('error', 'ph-fill ph-wifi-slash', 'No se pudo verificar',
        'No hay conexión con el servidor. Revisá tu internet y volvé a intentar.');
    }
    $('btnReverificar').hidden = false;
  }

  $('btnReverificar').addEventListener('click', verificar);
  verificar();
})();
