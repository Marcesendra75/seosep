// ============================================================
// credencial.js — SEOSEP
// El afiliado genera su credencial digital (vale 1 hora) con un QR
// que el comercio escanea para validarla en el momento.
// ============================================================
(function () {
  'use strict';

  var cfg = window.SEOSEP_SUPABASE;
  var sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false } });
  var ZONA = 'America/Argentina/Mendoza';
  var CLAVE_RECORDAR = 'seosep_credencial_datos';

  var $ = function (id) { return document.getElementById(id); };
  var credencial = null;
  var reloj = null;

  // ── Utilidades ────────────────────────────────────────────
  function formatoDni(dni) {
    return String(dni || '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function fechaHora(iso) {
    return new Intl.DateTimeFormat('es-AR', {
      timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).format(new Date(iso));
  }

  function hora(iso) {
    return new Intl.DateTimeFormat('es-AR', {
      timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false
    }).format(new Date(iso)) + ' hs';
  }

  function mostrarError(texto) {
    var el = $('credError');
    el.textContent = texto;
    el.hidden = !texto;
  }

  function urlValidacion(id) {
    return new URL('validar.html?c=' + encodeURIComponent(id), window.location.href).href;
  }

  // ── Recordar datos en este celular (opcional) ─────────────
  function leerRecordados() {
    try {
      var guardado = JSON.parse(localStorage.getItem(CLAVE_RECORDAR) || 'null');
      if (guardado && guardado.dni) {
        $('credDni').value = guardado.dni;
        $('credApellido').value = guardado.apellido || '';
        $('credNombre').value = guardado.nombre || '';
        $('credRecordar').checked = true;
      }
    } catch (e) { /* sin almacenamiento: no pasa nada */ }
  }

  function guardarRecordados(datos) {
    try {
      if ($('credRecordar').checked) localStorage.setItem(CLAVE_RECORDAR, JSON.stringify(datos));
      else localStorage.removeItem(CLAVE_RECORDAR);
    } catch (e) { /* sin almacenamiento: no pasa nada */ }
  }

  // ── Generar ───────────────────────────────────────────────
  var MENSAJES = {
    datos_incompletos: 'Completá tu DNI, tu apellido y tu nombre.',
    no_coincide: 'Los datos no coinciden con ningún afiliado. Revisá el DNI, el apellido y el nombre tal como figuran en tu documento.',
    inactivo: 'Tu afiliación no está activa. Comunicate con el gremio para regularizarla.',
    demasiados_intentos: 'Hiciste varios intentos seguidos. Por seguridad, esperá 15 minutos y probá de nuevo.'
  };

  $('formCredencial').addEventListener('submit', async function (e) {
    e.preventDefault();
    mostrarError('');
    var datos = {
      dni: $('credDni').value.replace(/\D/g, ''),
      apellido: $('credApellido').value.trim(),
      nombre: $('credNombre').value.trim()
    };
    if (!datos.dni || !datos.apellido || !datos.nombre) return mostrarError(MENSAJES.datos_incompletos);
    if (!/^\d{7,9}$/.test(datos.dni)) return mostrarError('El DNI tiene que tener entre 7 y 9 números.');

    var boton = $('btnGenerar');
    var html = boton.innerHTML;
    boton.disabled = true;
    boton.innerHTML = '<i class="ph ph-circle-notch cred-spin"></i> Generando...';

    try {
      var res = await sb.rpc('generar_credencial', {
        p_dni: datos.dni, p_apellido: datos.apellido, p_nombre: datos.nombre
      });
      if (res.error) throw res.error;
      if (!res.data.ok) return mostrarError(MENSAJES[res.data.error] || 'No se pudo generar la credencial. Probá de nuevo.');
      guardarRecordados(datos);
      mostrarCredencial(res.data);
    } catch (err) {
      mostrarError('No hay conexión con el servidor. Revisá tu internet y probá de nuevo.');
    } finally {
      boton.disabled = false;
      boton.innerHTML = html;
    }
  });

  // ── Mostrar la credencial ─────────────────────────────────
  function dibujarQr(contenedor, texto) {
    var qr = window.qrcode(0, 'M');
    qr.addData(texto);
    qr.make();
    contenedor.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    return qr;
  }

  function mostrarCredencial(c) {
    credencial = c;
    credencial.url = urlValidacion(c.credencial);

    $('tApellido').textContent = c.apellido;
    $('tNombre').textContent = c.nombre;
    $('tDni').textContent = formatoDni(c.dni);
    $('tNro').textContent = c.nro_socio;
    $('tEmitida').textContent = fechaHora(c.emitida);
    $('tVence').textContent = hora(c.vence);
    credencial.qr = dibujarQr($('tQr'), credencial.url);

    $('tarjeta').classList.remove('cred-tarjeta--vencida');
    $('tVencida').hidden = true;
    $('btnGuardar').disabled = false;
    $('vistaForm').hidden = true;
    $('vistaCredencial').hidden = false;
    window.scrollTo(0, 0);

    clearInterval(reloj);
    actualizarReloj();
    reloj = setInterval(actualizarReloj, 1000);
  }

  function actualizarReloj() {
    if (!credencial) return;
    var restante = Math.max(0, new Date(credencial.vence).getTime() - Date.now());
    var min = Math.floor(restante / 60000);
    var seg = Math.floor((restante % 60000) / 1000);
    $('countdownTiempo').textContent = String(min).padStart(2, '0') + ':' + String(seg).padStart(2, '0');
    $('countdown').classList.toggle('cred-countdown--poco', restante > 0 && restante < 5 * 60000);

    if (restante === 0) {
      clearInterval(reloj);
      $('tarjeta').classList.add('cred-tarjeta--vencida');
      $('tVencida').hidden = false;
      $('countdown').innerHTML = '<i class="ph ph-clock-countdown"></i> La credencial venció';
      $('countdown').classList.add('cred-countdown--vencida');
      $('btnGuardar').disabled = true;
    }
  }

  $('btnOtra').addEventListener('click', function () {
    clearInterval(reloj);
    credencial = null;
    $('countdown').className = 'cred-countdown';
    $('countdown').innerHTML = '<i class="ph ph-timer"></i> Vence en <strong id="countdownTiempo">60:00</strong>';
    $('vistaCredencial').hidden = true;
    $('vistaForm').hidden = false;
  });

  // ── Guardar como imagen ───────────────────────────────────
  function cargarImagen(src) {
    return new Promise(function (resolver) {
      var img = new Image();
      img.onload = function () { resolver(img); };
      img.onerror = function () { resolver(null); };
      img.src = src;
    });
  }

  function redondeado(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function textoAjustado(ctx, texto, x, y, anchoMax, tamano, peso) {
    var t = tamano;
    do {
      ctx.font = peso + ' ' + t + 'px Inter, "Segoe UI", sans-serif';
      t -= 2;
    } while (ctx.measureText(texto).width > anchoMax && t > 20);
    ctx.fillText(texto, x, y);
  }

  async function generarImagen() {
    var W = 1080, H = 1640, M = 72;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    if (document.fonts && document.fonts.ready) await document.fonts.ready;

    // Fondo
    var grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#3B2082');
    grad.addColorStop(1, '#5B35B0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Cabecera blanca con logo
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, 200);
    var logo = await cargarImagen('imagenes/logoindex.png');
    if (logo) {
      var lh = 92, lw = logo.width * (lh / logo.height);
      ctx.drawImage(logo, M, 54, lw, lh);
    }
    ctx.fillStyle = '#3B2082';
    ctx.textAlign = 'right';
    ctx.font = '700 30px Inter, sans-serif';
    ctx.fillText('CREDENCIAL DIGITAL', W - M, 92);
    ctx.font = '500 26px Inter, sans-serif';
    ctx.fillStyle = '#6B6B8A';
    ctx.fillText('de afiliado', W - M, 132);

    // Estado
    ctx.textAlign = 'left';
    redondeado(ctx, M, 250, 360, 64, 32);
    ctx.fillStyle = '#E8F6EE';
    ctx.fill();
    ctx.fillStyle = '#1E8449';
    ctx.font = '700 30px Inter, sans-serif';
    ctx.fillText('●  AFILIADO ACTIVO', M + 28, 293);

    // Nombre
    ctx.fillStyle = '#FFFFFF';
    textoAjustado(ctx, credencial.apellido.toUpperCase(), M, 410, W - 2 * M, 64, '800');
    ctx.fillStyle = '#C8B0E8';
    textoAjustado(ctx, credencial.nombre, M, 470, W - 2 * M, 44, '500');

    // DNI y N° de socio
    ctx.fillStyle = '#C8B0E8';
    ctx.font = '600 26px Inter, sans-serif';
    ctx.fillText('DNI', M, 560);
    ctx.fillText('N° DE SOCIO', W / 2 + 20, 560);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 48px Inter, sans-serif';
    ctx.fillText(formatoDni(credencial.dni), M, 616);
    ctx.fillText(credencial.nro_socio, W / 2 + 20, 616);

    // QR sobre fondo blanco
    var lado = 560, qx = (W - lado) / 2, qy = 680;
    redondeado(ctx, qx - 30, qy - 30, lado + 60, lado + 60, 28);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    var n = credencial.qr.getModuleCount();
    var celda = lado / n;
    ctx.fillStyle = '#1A1A2E';
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (credencial.qr.isDark(r, c)) {
          ctx.fillRect(Math.floor(qx + c * celda), Math.floor(qy + r * celda), Math.ceil(celda), Math.ceil(celda));
        }
      }
    }

    // Emisión y vencimiento
    ctx.fillStyle = '#C8B0E8';
    ctx.font = '600 26px Inter, sans-serif';
    ctx.fillText('EMITIDA', M, 1380);
    ctx.fillText('VÁLIDA HASTA', W / 2 + 20, 1380);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 40px Inter, sans-serif';
    ctx.fillText(fechaHora(credencial.emitida), M, 1432);
    ctx.fillText(hora(credencial.vence), W / 2 + 20, 1432);

    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '500 26px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('El comercio escanea el QR para validarla. Vale 1 hora.', W / 2, 1540);
    ctx.fillText('SEOSEP — Sindicato de Empleados de OSEP Mendoza', W / 2, 1584);

    return new Promise(function (resolver) { canvas.toBlob(resolver, 'image/png'); });
  }

  $('btnGuardar').addEventListener('click', async function () {
    if (!credencial) return;
    var boton = this;
    boton.disabled = true;
    try {
      var blob = await generarImagen();
      var nombreArchivo = 'credencial-seosep-' + credencial.nro_socio + '.png';
      var archivo = new File([blob], nombreArchivo, { type: 'image/png' });

      if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
        try {
          await navigator.share({ files: [archivo], title: 'Credencial SEOSEP' });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivo;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    } finally {
      boton.disabled = !credencial || Date.now() >= new Date(credencial.vence).getTime();
    }
  });

  leerRecordados();
})();
