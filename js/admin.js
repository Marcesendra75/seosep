// ============================================================
// admin.js — SEOSEP
// Panel del gremio: login, padrón, importación de Excel, contenido del sitio y usuarios.
// Toda la seguridad la pone Supabase (roles y reglas de la base):
// este archivo solo muestra lo que la base permite.
// ============================================================
(function () {
  'use strict';

  var cfg = window.SEOSEP_SUPABASE;

  // La sesión del panel vive solo mientras esta página está abierta:
  // si salís (atrás, otro link, cerrar la pestaña o recargar), hay que volver a ingresar.
  var sesionEnMemoria = {};
  var almacenMemoria = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(sesionEnMemoria, k) ? sesionEnMemoria[k] : null; },
    setItem: function (k, v) { sesionEnMemoria[k] = v; },
    removeItem: function (k) { delete sesionEnMemoria[k]; }
  };
  // Borra sesiones guardadas por versiones anteriores del panel
  try {
    Object.keys(localStorage).forEach(function (k) { if (/^sb-.*-auth-token/.test(k)) localStorage.removeItem(k); });
  } catch (e) {}

  var sb = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { storage: almacenMemoria, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });

  var MINUTOS_INACTIVIDAD = 30;

  var POR_PAGINA = 50;
  var XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';

  var estado = {
    rol: null,
    permisos: new Set(),
    email: null,
    afiliados: [],
    pagina: 1,
    filasImport: [],
    editandoId: null
  };

  var $ = function (id) { return document.getElementById(id); };

  // ── Utilidades ────────────────────────────────────────────
  function esc(valor) {
    return String(valor == null ? '' : valor).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function formatoNro(n) {
    return n == null ? '—' : String(n).padStart(5, '0');
  }

  function formatoDni(dni) {
    return String(dni || '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function normalizar(texto) {
    return String(texto || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().trim();
  }

  function soloDigitos(valor) {
    return String(valor == null ? '' : valor).replace(/\D/g, '');
  }

  var toastTimer = null;
  function toast(mensaje, tipo) {
    var el = $('toast');
    el.textContent = mensaje;
    el.className = 'admin-toast' + (tipo ? ' admin-toast--' + tipo : '');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3500);
  }

  function mostrarMsg(el, texto, tipo) {
    el.textContent = texto;
    el.className = 'admin-msg' + (tipo ? ' admin-msg--' + tipo : '');
    el.hidden = !texto;
  }

  function cargando(boton, activo, texto) {
    if (activo) {
      boton.dataset.html = boton.innerHTML;
      boton.disabled = true;
      boton.innerHTML = '<i class="ph ph-circle-notch admin-spin"></i> ' + (texto || 'Un momento...');
    } else {
      boton.disabled = false;
      if (boton.dataset.html) boton.innerHTML = boton.dataset.html;
    }
  }

  function mostrarVista(id) {
    ['vistaCargando', 'vistaLogin', 'vistaPanel'].forEach(function (v) {
      $(v).hidden = v !== id;
    });
  }

  // ── Modales ───────────────────────────────────────────────
  function abrirModal(id) { $(id).hidden = false; document.body.style.overflow = 'hidden'; }
  function cerrarModal(id) {
    $(id).hidden = true;
    var quedaAbierto = document.querySelector('.admin-modal:not([hidden])');
    document.body.style.overflow = quedaAbierto ? 'hidden' : '';
  }

  document.querySelectorAll('.admin-modal').forEach(function (modal) {
    modal.addEventListener('click', function (e) {
      if (e.target === modal || e.target.closest('[data-cerrar]')) cerrarModal(modal.id);
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var abiertos = document.querySelectorAll('.admin-modal:not([hidden])');
    if (!abiertos.length) return;
    var arriba = abiertos[abiertos.length - 1];
    var boton = arriba.querySelector('[data-cerrar]');
    if (boton) boton.click(); else cerrarModal(arriba.id);
  });

  function confirmar(titulo, texto, textoBoton, peligro) {
    return new Promise(function (resolver) {
      $('confirmarTitulo').textContent = titulo;
      $('confirmarTexto').textContent = texto;
      var si = $('confirmarSi');
      si.textContent = textoBoton;
      si.className = 'admin-btn ' + (peligro ? 'admin-btn--danger' : 'admin-btn--primary');
      var modal = $('modalConfirmar');
      function terminar(valor) {
        si.removeEventListener('click', alSi);
        modal.removeEventListener('click', alCerrar);
        cerrarModal('modalConfirmar');
        resolver(valor);
      }
      function alSi() { terminar(true); }
      function alCerrar(e) { if (e.target === modal || e.target.closest('[data-cerrar]')) terminar(false); }
      si.addEventListener('click', alSi);
      modal.addEventListener('click', alCerrar);
      abrirModal('modalConfirmar');
    });
  }

  // ── Sesión ────────────────────────────────────────────────
  async function iniciar() {
    var res = await sb.auth.getSession();
    if (res.data && res.data.session) {
      await entrar(res.data.session);
    } else {
      mostrarVista('vistaLogin');
    }
  }

  async function entrar(session) {
    var res = await sb.rpc('mi_rol');
    if (res.error || !res.data) {
      await sb.auth.signOut();
      mostrarVista('vistaLogin');
      mostrarMsg($('loginError'), 'Tu usuario no tiene acceso al panel. Pedile acceso al administrador.', 'error');
      return;
    }
    estado.rol = res.data;
    estado.email = session.user.email;

    var permisos = await sb.rpc('mis_permisos');
    estado.permisos = new Set((permisos.data || []));

    $('usuarioEmail').textContent = estado.email;
    $('usuarioRol').textContent = estado.rol === 'superadmin' ? 'Superadmin' : 'Admin';
    $('usuarioRol').className = 'admin-badge' + (estado.rol === 'superadmin' ? ' admin-badge--super' : '');

    aplicarPermisos();
    mostrarVista('vistaPanel');
    reiniciarInactividad();
    if (puede('estadisticas_ver')) cargarEstadisticas();
    if (puede('padron_ver')) cargarAfiliados();
  }

  // ── Permisos: qué ve y qué puede hacer cada usuario ───────
  function esSuper() { return estado.rol === 'superadmin'; }
  function puede(permiso) { return esSuper() || estado.permisos.has(permiso); }

  function aplicarPermisos() {
    $('seccionStats').hidden = !puede('estadisticas_ver');
    $('tabPadron').hidden = !puede('padron_ver');
    $('tabImportar').hidden = !puede('padron_importar');
    $('tabContenido').hidden = !(puede('contenido_novedades') || puede('contenido_inmuebles') || puede('contenido_convenios'));
    $('tabUsuarios').hidden = !esSuper();
    $('tabPermisos').hidden = !esSuper();
    $('btnNuevo').hidden = !puede('padron_editar');

    var visibles = Array.prototype.filter.call(document.querySelectorAll('.admin-tab'), function (t) { return !t.hidden; });
    $('sinPermisos').hidden = visibles.length > 0;
    document.querySelector('.admin-tabs').hidden = visibles.length === 0;
    if (visibles.length) abrirPestana(visibles[0].dataset.tab);
    else ['padron', 'importar', 'contenido', 'usuarios', 'permisos'].forEach(function (n) { $('tab-' + n).hidden = true; });
  }

  $('formLogin').addEventListener('submit', async function (e) {
    e.preventDefault();
    var email = $('loginEmail').value.trim();
    var pass = $('loginPass').value;
    mostrarMsg($('loginError'), '');
    if (!email || !pass) {
      mostrarMsg($('loginError'), 'Completá el mail y la contraseña.', 'error');
      return;
    }
    var boton = $('btnLogin');
    cargando(boton, true, 'Ingresando...');
    var res = await sb.auth.signInWithPassword({ email: email, password: pass });
    cargando(boton, false);
    if (res.error) {
      mostrarMsg($('loginError'), 'Mail o contraseña incorrectos.', 'error');
      return;
    }
    $('loginPass').value = '';
    $('loginPass').type = 'password';
    $('btnVerPass').setAttribute('aria-pressed', 'false');
    $('btnVerPass').querySelector('i').className = 'ph ph-eye';
    await entrar(res.data.session);
  });

  function limpiarPanel() {
    estado.rol = null;
    estado.permisos = new Set();
    estado.afiliados = [];
    ['tablaAfiliados', 'importTabla', 'listaContenido', 'listaUsuarios', 'listaPermisos', 'galeriaGrilla'].forEach(function (id) {
      var el = $(id);
      if (el) el.innerHTML = '';
    });
    document.querySelectorAll('.admin-modal').forEach(function (m) { m.hidden = true; });
    document.body.style.overflow = '';
  }

  async function cerrarSesion(motivo) {
    limpiarPanel();
    mostrarVista('vistaLogin');
    if (motivo) mostrarMsg($('loginError'), motivo, 'error');
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
  }

  $('btnSalir').addEventListener('click', function () { cerrarSesion(); });

  // Al salir de la página (atrás, otro link, cerrar pestaña) se cierra la sesión
  window.addEventListener('pagehide', function () {
    if (!estado.rol) return;
    limpiarPanel();
    mostrarVista('vistaCargando');
    try { sb.auth.signOut({ scope: 'local' }); } catch (e) {}
  });

  // Si el navegador muestra la página guardada al volver con "adelante", se recarga de cero
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) location.reload();
  });

  // Cierre por inactividad
  var temporizadorInactividad = null;
  function reiniciarInactividad() {
    if (!estado.rol) return;
    clearTimeout(temporizadorInactividad);
    temporizadorInactividad = setTimeout(function () {
      cerrarSesion('Se cerró la sesión por ' + MINUTOS_INACTIVIDAD + ' minutos sin actividad. Volvé a ingresar.');
    }, MINUTOS_INACTIVIDAD * 60 * 1000);
  }
  ['click', 'keydown', 'mousemove', 'touchstart', 'scroll'].forEach(function (ev) {
    document.addEventListener(ev, reiniciarInactividad, { passive: true });
  });

  // Ver / ocultar la contraseña
  $('btnVerPass').addEventListener('click', function () {
    var campo = $('loginPass');
    var mostrar = campo.type === 'password';
    campo.type = mostrar ? 'text' : 'password';
    this.setAttribute('aria-pressed', mostrar ? 'true' : 'false');
    this.setAttribute('aria-label', mostrar ? 'Ocultar contraseña' : 'Mostrar contraseña');
    this.title = mostrar ? 'Ocultar contraseña' : 'Mostrar contraseña';
    this.querySelector('i').className = 'ph ' + (mostrar ? 'ph-eye-slash' : 'ph-eye');
    campo.focus();
  });

  // ── Pestañas ──────────────────────────────────────────────
  function abrirPestana(destino) {
    document.querySelectorAll('.admin-tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.tab === destino);
    });
    ['padron', 'importar', 'contenido', 'usuarios', 'permisos'].forEach(function (nombre) {
      $('tab-' + nombre).hidden = nombre !== destino;
    });
    if (destino === 'contenido') cargarContenido();
    if (destino === 'usuarios') cargarUsuarios();
    if (destino === 'permisos') cargarPermisos();
  }

  document.querySelectorAll('.admin-tab').forEach(function (tab) {
    tab.addEventListener('click', function () { abrirPestana(tab.dataset.tab); });
  });

  // ── Estadísticas ──────────────────────────────────────────
  async function cargarEstadisticas() {
    var res = await sb.rpc('estadisticas');
    if (res.error || !res.data || !res.data.ok) return;
    var d = res.data;
    $('statActivos').textContent = d.activos;
    $('statInactivos').textContent = d.inactivos;
    $('statHoy').textContent = d.credenciales_hoy;
    $('stat7d').textContent = d.credenciales_7d;
  }

  // ── Padrón ────────────────────────────────────────────────
  async function cargarAfiliados() {
    var todos = [];
    var desde = 0;
    var paso = 1000;
    while (true) {
      var res = await sb.from('afiliados')
        .select('id, nro_socio, apellido, nombre, dni, activo')
        .order('nro_socio', { ascending: true })
        .range(desde, desde + paso - 1);
      if (res.error) {
        toast('No se pudo cargar el padrón. Revisá tu conexión.', 'error');
        return;
      }
      todos = todos.concat(res.data);
      if (res.data.length < paso) break;
      desde += paso;
    }
    estado.afiliados = todos;
    renderPadron();
  }

  function afiliadosFiltrados() {
    var texto = normalizar($('buscar').value);
    var digitos = soloDigitos($('buscar').value);
    var filtro = $('filtroEstado').value;
    return estado.afiliados.filter(function (a) {
      if (filtro === 'activos' && !a.activo) return false;
      if (filtro === 'inactivos' && a.activo) return false;
      if (!texto) return true;
      var nombre = normalizar(a.apellido + ' ' + a.nombre + ' ' + a.nombre + ' ' + a.apellido);
      if (nombre.indexOf(texto) !== -1) return true;
      if (digitos && (a.dni.indexOf(digitos) !== -1 || String(a.nro_socio) === String(parseInt(digitos, 10)))) return true;
      return false;
    });
  }

  function renderPadron() {
    var lista = afiliadosFiltrados();
    var totalPaginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
    if (estado.pagina > totalPaginas) estado.pagina = totalPaginas;
    var inicio = (estado.pagina - 1) * POR_PAGINA;
    var pagina = lista.slice(inicio, inicio + POR_PAGINA);
    var pAltaBaja = puede('padron_alta_baja');
    var pEditar = puede('padron_editar');
    var pBorrar = puede('padron_borrar');

    $('tablaAfiliados').innerHTML = pagina.map(function (a) {
      return '<tr class="' + (a.activo ? '' : 'admin-table__row--baja') + '">' +
        '<td class="admin-table__nro">' + formatoNro(a.nro_socio) + '</td>' +
        '<td>' + esc(a.apellido) + '</td>' +
        '<td>' + esc(a.nombre) + '</td>' +
        '<td>' + formatoDni(a.dni) + '</td>' +
        '<td>' + (a.activo
          ? '<span class="admin-estado admin-estado--activo">Activo</span>'
          : '<span class="admin-estado admin-estado--baja">De baja</span>') + '</td>' +
        '<td class="admin-table__acciones">' +
          (!pAltaBaja ? '' : a.activo
            ? '<button type="button" class="admin-icon-btn" data-accion="baja" data-id="' + a.id + '" title="Dar de baja"><i class="ph ph-user-minus"></i></button>'
            : '<button type="button" class="admin-icon-btn admin-icon-btn--ok" data-accion="alta" data-id="' + a.id + '" title="Dar de alta"><i class="ph ph-user-check"></i></button>') +
          (pEditar ? '<button type="button" class="admin-icon-btn" data-accion="editar" data-id="' + a.id + '" title="Editar"><i class="ph ph-pencil-simple"></i></button>' : '') +
          (pBorrar
            ? '<button type="button" class="admin-icon-btn admin-icon-btn--danger" data-accion="borrar" data-id="' + a.id + '" title="Borrar definitivamente"><i class="ph ph-trash"></i></button>'
            : '') +
        '</td>' +
      '</tr>';
    }).join('');

    var hayAlgo = estado.afiliados.length > 0;
    $('padronVacio').hidden = pagina.length > 0;
    $('padronVacioTexto').textContent = hayAlgo
      ? 'No hay afiliados que coincidan con la búsqueda.'
      : 'Todavía no hay afiliados cargados. Empezá importando el Excel del padrón.';

    $('contador').textContent = lista.length === estado.afiliados.length
      ? estado.afiliados.length + ' afiliados en el padrón'
      : lista.length + ' de ' + estado.afiliados.length + ' afiliados';

    $('paginador').hidden = totalPaginas <= 1;
    $('pagInfo').textContent = 'Página ' + estado.pagina + ' de ' + totalPaginas;
    $('pagAnterior').disabled = estado.pagina <= 1;
    $('pagSiguiente').disabled = estado.pagina >= totalPaginas;
  }

  $('buscar').addEventListener('input', function () { estado.pagina = 1; renderPadron(); });
  $('filtroEstado').addEventListener('change', function () { estado.pagina = 1; renderPadron(); });
  $('pagAnterior').addEventListener('click', function () { estado.pagina--; renderPadron(); });
  $('pagSiguiente').addEventListener('click', function () { estado.pagina++; renderPadron(); });

  function buscarAfiliado(id) {
    return estado.afiliados.find(function (a) { return a.id === id; });
  }

  $('tablaAfiliados').addEventListener('click', async function (e) {
    var boton = e.target.closest('[data-accion]');
    if (!boton) return;
    var af = buscarAfiliado(boton.dataset.id);
    if (!af) return;
    var accion = boton.dataset.accion;
    var nombre = af.apellido + ', ' + af.nombre;

    if (accion === 'editar') return abrirFormAfiliado(af);

    if (accion === 'baja') {
      var ok = await confirmar('Dar de baja a ' + nombre,
        'Va a dejar de poder generar su credencial y las credenciales que ya tenga dejan de valer. Se puede volver a dar de alta cuando quieras.',
        'Dar de baja', true);
      if (ok) cambiarEstado(af, false);
    }
    if (accion === 'alta') cambiarEstado(af, true);

    if (accion === 'borrar') {
      var borrar = await confirmar('Borrar a ' + nombre,
        'Se borra definitivamente del padrón junto con sus credenciales. No se puede deshacer. Si solo dejó de ser afiliado, usá "Dar de baja".',
        'Borrar definitivamente', true);
      if (borrar) borrarAfiliado(af);
    }
  });

  async function cambiarEstado(af, activo) {
    var res = await sb.from('afiliados').update({ activo: activo }).eq('id', af.id).select('id');
    if (res.error || !res.data || !res.data.length) {
      toast(res.error && /sin_permiso/.test(res.error.message)
        ? 'No tenés permiso para dar de alta o de baja.'
        : 'No se pudo actualizar. Probá de nuevo.', 'error');
      return;
    }
    af.activo = activo;
    renderPadron();
    cargarEstadisticas();
    toast(af.apellido + (activo ? ' quedó activo.' : ' quedó dado de baja.'), 'ok');
  }

  async function borrarAfiliado(af) {
    var res = await sb.from('afiliados').delete().eq('id', af.id).select('id');
    if (res.error || !res.data || !res.data.length) {
      toast('No se pudo borrar. Revisá que tengas permiso para borrar afiliados.', 'error');
      return;
    }
    estado.afiliados = estado.afiliados.filter(function (a) { return a.id !== af.id; });
    renderPadron();
    cargarEstadisticas();
    toast(af.apellido + ' fue borrado del padrón.', 'ok');
  }

  // ── Alta / edición de un afiliado ────────────────────────
  function abrirFormAfiliado(af) {
    estado.editandoId = af ? af.id : null;
    $('modalAfiliadoTitulo').textContent = af ? 'Editar afiliado' : 'Agregar afiliado';
    $('afApellido').value = af ? af.apellido : '';
    $('afNombre').value = af ? af.nombre : '';
    $('afDni').value = af ? af.dni : '';
    $('afNro').value = af ? af.nro_socio : '';
    $('afNro').placeholder = af ? '' : 'Automático';
    mostrarMsg($('afError'), '');
    abrirModal('modalAfiliado');
    setTimeout(function () { $('afApellido').focus(); }, 50);
  }

  $('btnNuevo').addEventListener('click', function () { abrirFormAfiliado(null); });

  $('formAfiliado').addEventListener('submit', async function (e) {
    e.preventDefault();
    var datos = {
      apellido: $('afApellido').value.trim().replace(/\s+/g, ' '),
      nombre: $('afNombre').value.trim().replace(/\s+/g, ' '),
      dni: soloDigitos($('afDni').value)
    };
    var nro = soloDigitos($('afNro').value);

    if (!datos.apellido || !datos.nombre) return mostrarMsg($('afError'), 'Completá el apellido y el nombre.', 'error');
    if (!/^\d{7,9}$/.test(datos.dni)) return mostrarMsg($('afError'), 'El DNI tiene que tener entre 7 y 9 números.', 'error');
    if (nro) datos.nro_socio = parseInt(nro, 10);
    else if (estado.editandoId) return mostrarMsg($('afError'), 'El N° de socio no puede quedar vacío.', 'error');

    var boton = $('btnGuardarAf');
    cargando(boton, true, 'Guardando...');
    var res = estado.editandoId
      ? await sb.from('afiliados').update(datos).eq('id', estado.editandoId).select('id')
      : await sb.from('afiliados').insert(datos).select('id');
    cargando(boton, false);

    if (res.error) {
      var msg = 'No se pudo guardar. Probá de nuevo.';
      if (/sin_permiso/.test(res.error.message) || res.error.code === '42501') {
        msg = 'No tenés permiso para cargar o editar afiliados.';
      } else if (res.error.code === '23505') {
        msg = /nro_socio/.test(res.error.message)
          ? 'Ese N° de socio ya lo tiene otro afiliado.'
          : 'Ya hay un afiliado cargado con ese DNI.';
      }
      return mostrarMsg($('afError'), msg, 'error');
    }
    cerrarModal('modalAfiliado');
    toast(estado.editandoId ? 'Cambios guardados.' : 'Afiliado agregado al padrón.', 'ok');
    cargarAfiliados();
    cargarEstadisticas();
  });

  // ── Importar Excel ────────────────────────────────────────
  var promesaXLSX = null;
  function cargarXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!promesaXLSX) {
      promesaXLSX = new Promise(function (resolver, rechazar) {
        var s = document.createElement('script');
        s.src = XLSX_URL;
        s.onload = function () { resolver(window.XLSX); };
        s.onerror = function () { promesaXLSX = null; rechazar(new Error('xlsx')); };
        document.head.appendChild(s);
      });
    }
    return promesaXLSX;
  }

  function limpiarTitulo(texto) {
    return normalizar(texto).replace(/[°º.:#]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // Detecta la fila de títulos y qué columna es cada dato
  function detectarColumnas(filas) {
    for (var i = 0; i < Math.min(filas.length, 20); i++) {
      var titulos = filas[i].map(limpiarTitulo);
      var col = { dni: -1, apellido: -1, nombre: -1, completo: -1, nro: -1 };
      titulos.forEach(function (t, j) {
        if (!t) return;
        if (col.dni < 0 && /\b(dni|documento|doc)\b/.test(t)) col.dni = j;
        else if (col.completo < 0 && /apellido/.test(t) && /nombre/.test(t)) col.completo = j;
        else if (col.apellido < 0 && /apellido/.test(t)) col.apellido = j;
        else if (col.nombre < 0 && /^nombres?\b/.test(t)) col.nombre = j;
        else if (col.nro < 0 && (/socio|afiliado/.test(t) || /^(n|nro|num|numero)$/.test(t))) col.nro = j;
      });
      if (col.dni >= 0 && (col.completo >= 0 || (col.apellido >= 0 && col.nombre >= 0))) {
        col.fila = i;
        return col;
      }
    }
    return null;
  }

  function leerCelda(fila, j) {
    if (j < 0) return '';
    var v = fila[j];
    if (v == null) return '';
    if (typeof v === 'number') return String(Math.round(v));
    return String(v).trim();
  }

  function procesarFilas(filas) {
    var col = detectarColumnas(filas);
    if (!col) {
      return { error: 'No encontré las columnas DNI, Apellido y Nombre. Revisá que el archivo tenga una fila de títulos con esos nombres.' };
    }
    var validas = [];
    var problemas = [];
    var vistos = {};

    for (var i = col.fila + 1; i < filas.length; i++) {
      var fila = filas[i] || [];
      var nroFila = i + 1; // número de fila como se ve en Excel
      if (!fila.some(function (c) { return String(c == null ? '' : c).trim() !== ''; })) continue;

      var dni = soloDigitos(leerCelda(fila, col.dni));
      var apellido, nombre;
      if (col.completo >= 0 && col.apellido < 0) {
        var completo = leerCelda(fila, col.completo);
        var coma = completo.indexOf(',');
        apellido = coma >= 0 ? completo.slice(0, coma) : '';
        nombre = coma >= 0 ? completo.slice(coma + 1) : '';
      } else {
        apellido = leerCelda(fila, col.apellido);
        nombre = leerCelda(fila, col.nombre);
      }
      apellido = apellido.replace(/\s+/g, ' ').trim();
      nombre = nombre.replace(/\s+/g, ' ').trim();
      var nro = soloDigitos(leerCelda(fila, col.nro));

      var motivo = null;
      if (!/^\d{7,9}$/.test(dni)) motivo = 'DNI inválido';
      else if (!apellido || !nombre) motivo = col.completo >= 0 && col.apellido < 0
        ? 'Apellido y nombre tienen que estar separados por coma'
        : 'Falta el apellido o el nombre';
      else if (vistos[dni]) motivo = 'DNI repetido (ya está en la fila ' + vistos[dni] + ')';

      if (motivo) {
        problemas.push({ fila: nroFila, motivo: motivo, dni: dni });
        continue;
      }
      vistos[dni] = nroFila;
      validas.push({ fila: nroFila, dni: dni, apellido: apellido, nombre: nombre, nro_socio: nro || null });
    }
    return { columnas: col, validas: validas, problemas: problemas };
  }

  async function leerArchivo(archivo) {
    mostrarMsg($('importError'), '');
    $('importPreview').hidden = true;
    $('importResultado').hidden = true;
    if (!archivo) return;
    $('zonaTexto').textContent = 'Leyendo ' + archivo.name + '...';

    try {
      var XLSX = await cargarXLSX();
      var datos = await archivo.arrayBuffer();
      var libro = XLSX.read(datos, { type: 'array' });
      var hoja = libro.Sheets[libro.SheetNames[0]];
      var filas = XLSX.utils.sheet_to_json(hoja, { header: 1, raw: true, defval: '' });
      var resultado = procesarFilas(filas);
      $('zonaTexto').textContent = archivo.name;
      if (resultado.error) return mostrarMsg($('importError'), resultado.error, 'error');
      mostrarVistaPrevia(resultado);
    } catch (err) {
      $('zonaTexto').textContent = 'Tocá para elegir el archivo, o arrastralo acá';
      mostrarMsg($('importError'), 'No se pudo leer el archivo. Verificá que sea un Excel (.xls o .xlsx) o un .csv.', 'error');
    }
  }

  function chip(texto, tipo) {
    return '<span class="admin-chip' + (tipo ? ' admin-chip--' + tipo : '') + '">' + texto + '</span>';
  }

  function mostrarVistaPrevia(r) {
    estado.filasImport = r.validas;
    var conNro = r.validas.filter(function (f) { return f.nro_socio; }).length;

    $('importResumen').innerHTML =
      chip(r.validas.length + ' afiliados para importar', 'ok') +
      (r.problemas.length ? chip(r.problemas.length + ' filas con problemas', 'warn') : '');

    var cols = ['DNI', r.columnas.completo >= 0 && r.columnas.apellido < 0 ? 'Apellido y nombre' : 'Apellido, Nombre'];
    $('importColumnas').textContent = 'Columnas detectadas: ' + cols.join(', ') + '. ' +
      (r.columnas.nro >= 0
        ? 'N° de socio: viene en el archivo (' + conNro + ' con número; los que no tengan se generan automáticamente).'
        : 'N° de socio: no viene en el archivo, se generan automáticamente.');

    $('importProblemas').hidden = !r.problemas.length;
    $('importProblemasLista').innerHTML = r.problemas.slice(0, 30).map(function (p) {
      return '<li>Fila ' + p.fila + ': ' + esc(p.motivo) + (p.dni ? ' (DNI ' + esc(p.dni) + ')' : '') + '</li>';
    }).join('') + (r.problemas.length > 30 ? '<li>…y ' + (r.problemas.length - 30) + ' más</li>' : '');

    $('importTabla').innerHTML = r.validas.slice(0, 8).map(function (f) {
      return '<tr><td>' + f.fila + '</td><td>' + (f.nro_socio ? formatoNro(f.nro_socio) : '<em>auto</em>') +
        '</td><td>' + esc(f.apellido) + '</td><td>' + esc(f.nombre) + '</td><td>' + formatoDni(f.dni) + '</td></tr>';
    }).join('');
    $('importMas').textContent = r.validas.length > 8 ? '…y ' + (r.validas.length - 8) + ' más.' : '';

    $('padronCompleto').checked = false;
    $('btnImportarTexto').textContent = 'Importar ' + r.validas.length + ' afiliados';
    $('btnImportar').disabled = r.validas.length === 0;
    $('importPreview').hidden = false;
  }

  $('inputExcel').addEventListener('change', function (e) {
    leerArchivo(e.target.files[0]);
    e.target.value = '';
  });

  var zona = $('zonaArchivo');
  ['dragenter', 'dragover'].forEach(function (ev) {
    zona.addEventListener(ev, function (e) { e.preventDefault(); zona.classList.add('admin-drop--over'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    zona.addEventListener(ev, function (e) { e.preventDefault(); zona.classList.remove('admin-drop--over'); });
  });
  zona.addEventListener('drop', function (e) {
    if (e.dataTransfer.files.length) leerArchivo(e.dataTransfer.files[0]);
  });

  $('btnCancelarImport').addEventListener('click', function () {
    $('importPreview').hidden = true;
    estado.filasImport = [];
    $('zonaTexto').textContent = 'Tocá para elegir el archivo, o arrastralo acá';
  });

  $('btnImportar').addEventListener('click', async function () {
    if (!estado.filasImport.length) return;
    var completo = $('padronCompleto').checked;
    if (completo) {
      var ok = await confirmar('¿Es el padrón completo?',
        'Los afiliados cargados que no figuren en este archivo se van a dar de baja y sus credenciales dejan de valer.',
        'Sí, importar padrón completo', true);
      if (!ok) return;
    }
    var boton = $('btnImportar');
    cargando(boton, true, 'Importando...');
    var res = await sb.rpc('importar_afiliados', { p_filas: estado.filasImport, p_padron_completo: completo });
    cargando(boton, false);

    if (res.error || !res.data || !res.data.ok) {
      toast(res.data && res.data.error === 'sin_permiso'
        ? 'No tenés permiso para importar el padrón.'
        : 'No se pudo importar. Probá de nuevo.', 'error');
      return;
    }
    var d = res.data;
    $('importPreview').hidden = true;
    $('importResultadoChips').innerHTML =
      chip(d.nuevos + ' nuevos', 'ok') +
      chip(d.actualizados + ' actualizados') +
      chip(d.sin_cambios + ' sin cambios') +
      (completo ? chip(d.bajas + ' dados de baja', d.bajas ? 'warn' : '') : '');
    var errores = d.errores || [];
    var textos = { datos_incompletos: 'datos incompletos', nro_socio_repetido: 'ese N° de socio ya lo tiene otro afiliado' };
    $('importResultadoErrores').hidden = !errores.length;
    $('importResultadoErroresLista').innerHTML = errores.map(function (er) {
      return '<li>Fila ' + er.fila + ' (DNI ' + esc(er.dni) + '): ' + (textos[er.error] || er.error) + '</li>';
    }).join('');
    $('importResultado').hidden = false;
    $('zonaTexto').textContent = 'Tocá para elegir otro archivo, o arrastralo acá';
    estado.filasImport = [];
    cargarAfiliados();
    cargarEstadisticas();
  });

  // ── Usuarios del panel (superadmin) ───────────────────────
  async function cargarUsuarios() {
    var lista = $('listaUsuarios');
    var res = await sb.rpc('listar_admins');
    if (res.error) {
      lista.innerHTML = '<li class="admin-users__vacio">No se pudo cargar la lista.</li>';
      return;
    }
    lista.innerHTML = res.data.map(function (u) {
      return '<li class="admin-users__item">' +
        '<span class="admin-users__email">' + esc(u.email) + (u.es_vos ? ' <em>(vos)</em>' : '') + '</span>' +
        '<span class="admin-badge' + (u.rol === 'superadmin' ? ' admin-badge--super' : '') + '">' +
          (u.rol === 'superadmin' ? 'Superadmin' : 'Admin') + '</span>' +
        (u.es_vos ? '' : '<button type="button" class="admin-icon-btn admin-icon-btn--danger" data-quitar="' + esc(u.email) + '" title="Quitar acceso"><i class="ph ph-user-minus"></i></button>') +
      '</li>';
    }).join('');
  }

  var ERRORES_USUARIO = {
    usuario_no_existe: 'Ese mail no tiene usuario. Primero crealo en Supabase → Authentication → Users (con Auto Confirm User) y después dale acceso acá.',
    no_podes_cambiarte: 'No podés cambiar tu propio rol.',
    no_podes_quitarte: 'No podés quitarte el acceso a vos mismo.',
    solo_superadmin: 'Solo el superadmin puede gestionar usuarios.',
    rol_invalido: 'Elegí un rol válido.'
  };

  $('formUsuario').addEventListener('submit', async function (e) {
    e.preventDefault();
    var email = $('usuarioNuevoEmail').value.trim();
    if (!email) return mostrarMsg($('usuarioMsg'), 'Escribí el mail del usuario.', 'error');
    var res = await sb.rpc('agregar_admin', { p_email: email, p_rol: $('usuarioNuevoRol').value });
    if (res.error || !res.data.ok) {
      var codigo = res.data && res.data.error;
      return mostrarMsg($('usuarioMsg'), ERRORES_USUARIO[codigo] || 'No se pudo dar acceso.', 'error');
    }
    mostrarMsg($('usuarioMsg'), email + ' ya tiene acceso al panel.', 'ok');
    $('usuarioNuevoEmail').value = '';
    cargarUsuarios();
  });

  $('listaUsuarios').addEventListener('click', async function (e) {
    var boton = e.target.closest('[data-quitar]');
    if (!boton) return;
    var email = boton.dataset.quitar;
    var ok = await confirmar('Quitar acceso a ' + email,
      'Ya no va a poder entrar al panel. Su usuario sigue existiendo en Supabase y se le puede volver a dar acceso.',
      'Quitar acceso', true);
    if (!ok) return;
    var res = await sb.rpc('quitar_admin', { p_email: email });
    if (res.error || !res.data.ok) {
      toast(ERRORES_USUARIO[res.data && res.data.error] || 'No se pudo quitar el acceso.', 'error');
      return;
    }
    toast('Se quitó el acceso a ' + email + '.', 'ok');
    cargarUsuarios();
  });

  // ── Permisos del rol admin (superadmin) ───────────────────
  var GRUPOS_PERMISOS = [
    ['Padrón de afiliados', [
      ['padron_ver', 'Ver el padrón'],
      ['padron_editar', 'Cargar y editar afiliados'],
      ['padron_alta_baja', 'Dar de alta y de baja'],
      ['padron_importar', 'Importar Excel'],
      ['padron_borrar', 'Borrar afiliados definitivamente']]],
    ['Contenido del sitio', [
      ['contenido_novedades', 'Cargar y editar novedades'],
      ['contenido_inmuebles', 'Cargar y editar loteos y casas'],
      ['contenido_convenios', 'Cargar y editar convenios']]],
    ['Diseño del sitio', [
      ['diseno_secciones', 'Mostrar, ocultar y ordenar secciones'],
      ['diseno_proximamente', 'Cambiar cards a Próximamente']]],
    ['Administración', [
      ['estadisticas_ver', 'Ver estadísticas de credenciales']]]
  ];

  async function cargarPermisos() {
    var lista = $('listaPermisos');
    $('permisosEstado').textContent = '';
    var res = await sb.rpc('listar_permisos');
    if (res.error || !res.data || !res.data.ok) {
      lista.innerHTML = '<p class="admin-card__text">No se pudieron cargar los permisos.</p>';
      return;
    }
    var actuales = res.data.admin || {};
    lista.innerHTML = GRUPOS_PERMISOS.map(function (g) {
      return '<div class="admin-permisos__grupo"><p class="admin-permisos__titulo">' + g[0] + '</p>' +
        g[1].map(function (p) {
          return '<label class="admin-permisos__item">' +
            '<input type="checkbox" data-permiso="' + p[0] + '"' + (actuales[p[0]] ? ' checked' : '') + ' />' +
            '<span>' + p[1] + '</span></label>';
        }).join('') + '</div>';
    }).join('') +
    '<div class="admin-permisos__grupo"><p class="admin-permisos__titulo">Solo superadmin</p>' +
      '<label class="admin-permisos__item admin-permisos__item--fijo"><i class="ph ph-lock-simple"></i>' +
      '<span>Gestionar usuarios y permisos</span></label></div>';
  }

  $('listaPermisos').addEventListener('change', function () {
    $('permisosEstado').textContent = 'Cambios sin guardar';
    $('permisosEstado').className = 'admin-permisos__estado admin-permisos__estado--pendiente';
  });

  $('btnGuardarPermisos').addEventListener('click', async function () {
    var datos = {};
    document.querySelectorAll('#listaPermisos [data-permiso]').forEach(function (c) {
      datos[c.dataset.permiso] = c.checked;
    });
    var boton = this;
    cargando(boton, true, 'Guardando...');
    var res = await sb.rpc('guardar_permisos', { p_permisos: datos });
    cargando(boton, false);
    if (res.error || !res.data || !res.data.ok) {
      toast('No se pudieron guardar los permisos.', 'error');
      return;
    }
    $('permisosEstado').textContent = 'Permisos guardados';
    $('permisosEstado').className = 'admin-permisos__estado admin-permisos__estado--ok';
    toast('Permisos del rol Admin guardados.', 'ok');
  });

  // ── Contenido del sitio (cards) ───────────────────────────
  var SECCIONES = {
    loteos:    { nombre: 'Loteos',    icono: 'ph-map-trifold', permiso: 'contenido_inmuebles', fotos: 1, pagina: 'pages/tu-casa-propia.html', param: 'lote' },
    casas:     { nombre: 'Casas',     icono: 'ph-house-line',  permiso: 'contenido_inmuebles', fotos: 8, pagina: 'pages/tu-casa-propia.html', param: 'casa' },
    convenios: { nombre: 'Convenios', icono: 'ph-tag',         permiso: 'contenido_convenios', fotos: 1, pagina: 'pages/convenios.html', param: 'convenio' },
    novedades: { nombre: 'Novedades', icono: 'ph-newspaper',   permiso: 'contenido_novedades', fotos: 1, pagina: 'pages/noticias.html', param: 'n' }
  };

  var SERVICIOS_LOTE = [['agua', 'Agua'], ['luz', 'Luz'], ['gas', 'Gas'], ['cloacas', 'Cloacas'], ['pavimento', 'Pavimento']];
  var ESTADOS_LOTE = [['disponible', 'Disponible'], ['reservado', 'Reservado'], ['vendido', 'Vendido']];
  var CATEGORIAS_NOV = [['gremial', 'Gremial'], ['paritarias', 'Paritarias'], ['salud', 'Salud'],
    ['convenios', 'Convenios'], ['capacitacion', 'Capacitación'], ['legal', 'Legal']];
  var ICONOS_CONV = [['ph-tag', 'Etiqueta'], ['ph-pill', 'Farmacia'], ['ph-eyeglasses', 'Óptica'],
    ['ph-book-open', 'Educación'], ['ph-car', 'Automotor'], ['ph-shield-check', 'Seguros'],
    ['ph-t-shirt', 'Indumentaria'], ['ph-fork-knife', 'Gastronomía'], ['ph-film-strip', 'Entretenimiento'],
    ['ph-barbell', 'Gimnasio'], ['ph-tooth', 'Odontología'], ['ph-heartbeat', 'Salud'],
    ['ph-airplane-tilt', 'Turismo'], ['ph-shopping-cart', 'Supermercado'], ['ph-house', 'Hogar'],
    ['ph-wrench', 'Servicios'], ['ph-graduation-cap', 'Capacitación'], ['ph-baby', 'Infancia']];

  // Campos de cada sección: [clave, etiqueta, tipo, opciones]
  var CAMPOS = {
    loteos: [
      ['titulo', 'Título *', 'texto', { ph: 'Ej: Lote 350 m² — Solares de Gabrielli', req: true }],
      ['ubicacion', 'Ubicación', 'texto', { ph: 'Ej: Luján de Cuyo, Mendoza' }],
      ['superficie', 'Superficie (m²)', 'numero', { ph: '350' }],
      ['estado', 'Estado', 'opciones', { lista: ESTADOS_LOTE }],
      ['servicios', 'Servicios', 'checks', { lista: SERVICIOS_LOTE }],
      ['descripcion', 'Descripción', 'area', { filas: 5, ph: 'Medidas, accesos, distancias, para qué es ideal...' }]
    ],
    casas: [
      ['titulo', 'Título *', 'texto', { ph: 'Ej: Modelo A — 2 ambientes', req: true }],
      ['etiqueta', 'Etiqueta', 'texto', { ph: 'Ej: Modelo A — Starter' }],
      ['precio', 'Precio', 'texto', { ph: 'Ej: Desde u$s 32.000' }],
      ['financiacion', 'Financiación', 'texto', { ph: 'Ej: Cuotas indexadas al salario del afiliado' }],
      ['superficie', 'Superficie (m²)', 'numero', { ph: '60' }],
      ['dormitorios', 'Dormitorios', 'numero', { ph: '1' }],
      ['banos', 'Baños', 'numero', { ph: '1' }],
      ['plazo', 'Plazo de obra (días)', 'numero', { ph: '90' }],
      ['sistema', 'Sistema constructivo', 'texto', { ph: 'Steel Frame' }],
      ['estructura', 'Estructura', 'texto', { ph: 'Acero galvanizado' }],
      ['revestimiento', 'Revestimiento', 'texto', { ph: 'Placa de yeso' }],
      ['aislacion', 'Aislación', 'texto', { ph: 'Lana de vidrio' }],
      ['incluye', 'Qué incluye (uno por renglón)', 'lista', { filas: 5, ph: 'Aberturas de aluminio\nPisos cerámicos\n...' }]
    ],
    convenios: [
      ['titulo', 'Rubro o comercio *', 'texto', { ph: 'Ej: Farmacias', req: true }],
      ['icono', 'Ícono', 'iconos', { lista: ICONOS_CONV }],
      ['descuento', 'Descuento destacado', 'texto', { ph: 'Ej: 25% de descuento' }],
      ['texto', 'Descripción breve (se ve en la card)', 'area', { filas: 3, ph: 'En qué consiste el convenio, en dos o tres renglones' }],
      ['beneficios', 'Beneficios (uno por renglón)', 'lista', { filas: 4, ph: '25% en armazones y cristales\n15% en lentes de contacto\nHasta 6 cuotas sin interés' }],
      ['comercios', 'Locales adheridos (uno por renglón)', 'lista', { filas: 4, ph: 'Óptica Centro — Av. San Martín 1234, Ciudad\nÓptica Express — Godoy Cruz' }],
      ['como_usar', 'Cómo se usa el beneficio', 'area', { filas: 2, ph: 'Presentá tu credencial digital SEOSEP y el DNI en el local.' }],
      ['vigencia', 'Vigente hasta (opcional)', 'fecha', { opcional: true, ayuda: 'Pasada esa fecha, el convenio deja de verse en el sitio.' }],
      ['contacto', 'Teléfono, web o Instagram del comercio (opcional)', 'texto', { ph: 'Ej: 261 555-1234 · instagram.com/opticacentro' }],
      ['mostrar_firmado', 'Mostrar el convenio firmado en el sitio', 'check', { def: true, ayuda: 'Si lo destildás, las fotos del convenio firmado quedan guardadas solo en el panel.' }]
    ],
    novedades: [
      ['titulo', 'Título *', 'texto', { ph: 'Título de la nota', req: true }],
      ['categoria', 'Categoría', 'opciones', { lista: CATEGORIAS_NOV }],
      ['fecha', 'Fecha', 'fecha', {}],
      ['autor', 'Autor', 'texto', { ph: 'Comisión Directiva' }],
      ['resumen', 'Resumen (lo que se ve en la card)', 'area', { filas: 3, ph: 'Dos o tres renglones que inviten a leer la nota' }],
      ['cuerpo', 'Nota completa', 'area', { filas: 10, ayuda: 'Dejá un renglón en blanco entre párrafos. ## al principio = subtítulo · - al principio = ítem de lista · **texto** = negrita · [texto](enlace) = link' }]
    ]
  };

  // Zonas de fotos de cada sección (convenios tiene logo, fotos y convenio firmado)
  var ZONAS_FOTOS = {
    loteos: [{ clave: 'fotos', etiqueta: 'Foto', max: 1,
      ayuda: 'Podés subirla desde la compu o elegirla de la galería (las que ya están en el Storage).' }],
    casas: [{ clave: 'fotos', etiqueta: 'Fotos (hasta 8)', max: 8,
      ayuda: 'La primera es la portada. Podés subirlas desde la compu o elegirlas de la galería.' }],
    novedades: [{ clave: 'fotos', etiqueta: 'Foto', max: 1,
      ayuda: 'Podés subirla desde la compu o elegirla de la galería (las que ya están en el Storage).' }],
    convenios: [
      { clave: 'logo', etiqueta: 'Logo del comercio (opcional)', max: 1,
        ayuda: 'Se ve en la card. Si no cargás logo, se muestra el ícono.' },
      { clave: 'fotos', etiqueta: 'Fotos del convenio (hasta 10)', max: 10,
        ayuda: 'Locales, productos, promociones. Se ven en el detalle; la primera es la portada.' },
      { clave: 'firmado', etiqueta: 'Convenio firmado (hasta 6 fotos)', max: 6,
        ayuda: 'Fotos o escaneo de cada hoja del convenio firmado.' }
    ]
  };

  function zonasDe(seccion) { return ZONAS_FOTOS[seccion] || []; }
  function zonaInfo(clave) { return zonasDe(cont.seccion).filter(function (z) { return z.clave === clave; })[0]; }
  function fotosVacias(seccion) {
    var z = {};
    zonasDe(seccion).forEach(function (x) { z[x.clave] = []; });
    return z;
  }
  function todasLasFotos() {
    var lista = [];
    Object.keys(cont.zonas || {}).forEach(function (k) { lista = lista.concat(cont.zonas[k]); });
    return lista;
  }

  var cont = {
    items: [],
    filtro: 'todas',
    editando: null,
    seccion: null,
    zonas: {},         // por zona: [{ ruta } ya subida, o { archivo, vista } nueva]
    zonaActiva: 'fotos'
  };

  function seccionesPermitidas() {
    return Object.keys(SECCIONES).filter(function (s) { return puede(SECCIONES[s].permiso); });
  }

  function urlFoto(ruta) {
    if (!ruta) return '';
    if (/^https?:\/\//.test(ruta)) return ruta;
    return sb.storage.from('contenido').getPublicUrl(ruta).data.publicUrl;
  }

  function enlaceSitio(it) {
    var s = SECCIONES[it.seccion];
    var url = new URL(s.pagina, location.href);
    if (s.param) url.searchParams.set(s.param, it.id);
    return url.href;
  }

  function hoyISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function fechaCorta(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
  }

  async function cargarContenido() {
    var permitidas = seccionesPermitidas();
    var res = await sb.from('contenido_items').select('*').in('seccion', permitidas)
      .order('orden', { ascending: true }).order('creado', { ascending: false });
    if (res.error) {
      $('listaContenido').innerHTML = '<div class="admin-empty"><i class="ph ph-warning"></i><p>No se pudo cargar el contenido. ' +
        (res.error.code === '42P01' || res.error.code === 'PGRST205' ? 'Falta correr <strong>05_contenido.sql</strong> en Supabase.' : 'Revisá tu conexión.') + '</p></div>';
      return;
    }
    cont.items = res.data || [];
    renderFiltroSecciones();
    renderContenido();
  }

  function renderFiltroSecciones() {
    var permitidas = seccionesPermitidas();
    if (permitidas.indexOf(cont.filtro) === -1) cont.filtro = 'todas';
    var botones = [['todas', 'Todas', 'ph-squares-four']].concat(permitidas.map(function (s) {
      return [s, SECCIONES[s].nombre, SECCIONES[s].icono];
    }));
    $('filtroSeccion').innerHTML = botones.map(function (b) {
      var n = b[0] === 'todas' ? cont.items.length : cont.items.filter(function (i) { return i.seccion === b[0]; }).length;
      return '<button type="button" class="admin-segmento__btn' + (cont.filtro === b[0] ? ' active' : '') + '" data-filtro="' + b[0] + '">' +
        '<i class="ph ' + b[2] + '"></i> ' + b[1] + ' <span>' + n + '</span></button>';
    }).join('');
  }

  function itemsDeSeccion(seccion) {
    var lista = cont.items.filter(function (i) { return i.seccion === seccion; });
    if (seccion === 'novedades') {
      lista.sort(function (a, b) {
        var fa = (a.datos && a.datos.fecha) || '', fb = (b.datos && b.datos.fecha) || '';
        return fa < fb ? 1 : fa > fb ? -1 : 0;
      });
    } else {
      lista.sort(function (a, b) { return a.orden - b.orden; });
    }
    return lista;
  }

  function resumenItem(it) {
    var d = it.datos || {};
    switch (it.seccion) {
      case 'loteos': return [d.ubicacion, d.superficie ? d.superficie + ' m²' : '', (ESTADOS_LOTE.filter(function (e) { return e[0] === d.estado; })[0] || [])[1]].filter(Boolean).join(' · ');
      case 'casas': return [d.precio, d.superficie ? d.superficie + ' m²' : '', it.fotos.length + ' foto' + (it.fotos.length === 1 ? '' : 's')].filter(Boolean).join(' · ');
      case 'convenios': return [
        d.vigencia && d.vigencia < hoyISO() ? 'VENCIDO (no se ve en el sitio)' : d.vigencia ? 'Hasta ' + fechaCorta(d.vigencia) : '',
        d.descuento,
        (d.comercios || []).length ? (d.comercios.length + ' local' + (d.comercios.length === 1 ? '' : 'es')) : '',
        it.fotos.length ? it.fotos.length + ' foto' + (it.fotos.length === 1 ? '' : 's') : '',
        (d.firmado || []).length ? 'convenio firmado ✓' : ''
      ].filter(Boolean).join(' · ');
      case 'novedades': return [fechaCorta(d.fecha), (CATEGORIAS_NOV.filter(function (c) { return c[0] === d.categoria; })[0] || [])[1]].filter(Boolean).join(' · ');
    }
    return '';
  }

  function renderContenido() {
    var secciones = cont.filtro === 'todas' ? seccionesPermitidas() : [cont.filtro];
    var total = 0, ocultas = 0;
    var html = secciones.map(function (s) {
      var lista = itemsDeSeccion(s);
      total += lista.length;
      ocultas += lista.filter(function (i) { return !i.visible; }).length;
      var ordenable = s !== 'novedades';
      return '<div class="admin-contenido__grupo">' +
        '<h3 class="admin-contenido__titulo"><i class="ph ' + SECCIONES[s].icono + '"></i> ' + SECCIONES[s].nombre +
          ' <span>' + lista.length + '</span>' +
          (s === 'novedades' ? '<small>Se ordenan por fecha</small>' : '') + '</h3>' +
        (lista.length ? '<ul class="admin-items">' + lista.map(function (it, i) {
          var portada = it.seccion === 'convenios' ? (it.datos && it.datos.logo) || it.fotos[0] : it.fotos[0];
          var miniatura = it.seccion === 'convenios' && !portada
            ? '<span class="admin-item__icono"><i class="ph ' + esc((it.datos && it.datos.icono) || 'ph-tag') + '"></i></span>'
            : (portada ? '<img class="admin-item__foto" src="' + esc(urlFoto(portada)) + '" alt="" loading="lazy" />'
                           : '<span class="admin-item__icono"><i class="ph ph-image"></i></span>');
          return '<li class="admin-item' + (it.visible ? '' : ' admin-item--oculta') + '">' +
            miniatura +
            '<div class="admin-item__info">' +
              '<p class="admin-item__titulo">' + esc(it.titulo) +
                (it.destacado ? ' <span class="admin-item__tag admin-item__tag--destacada"><i class="ph-fill ph-star"></i> Destacada</span>' : '') +
                (it.visible ? '' : ' <span class="admin-item__tag">Oculta</span>') + '</p>' +
              '<p class="admin-item__sub">' + esc(resumenItem(it)) + '</p>' +
            '</div>' +
            '<div class="admin-item__acciones">' +
              (ordenable
                ? '<button type="button" class="admin-icon-btn" data-card="subir" data-id="' + it.id + '" title="Subir"' + (i === 0 ? ' disabled' : '') + '><i class="ph ph-arrow-up"></i></button>' +
                  '<button type="button" class="admin-icon-btn" data-card="bajar" data-id="' + it.id + '" title="Bajar"' + (i === lista.length - 1 ? ' disabled' : '') + '><i class="ph ph-arrow-down"></i></button>'
                : '') +
              '<button type="button" class="admin-icon-btn" data-card="visible" data-id="' + it.id + '" title="' + (it.visible ? 'Ocultar del sitio' : 'Mostrar en el sitio') + '">' +
                '<i class="ph ' + (it.visible ? 'ph-eye' : 'ph-eye-slash') + '"></i></button>' +
              (it.visible && SECCIONES[s].param
                ? '<button type="button" class="admin-icon-btn admin-icon-btn--wa" data-card="compartir" data-id="' + it.id + '" title="Compartir por WhatsApp"><i class="ph ph-whatsapp-logo"></i></button>'
                : '') +
              '<button type="button" class="admin-icon-btn" data-card="editar" data-id="' + it.id + '" title="Editar"><i class="ph ph-pencil-simple"></i></button>' +
              '<button type="button" class="admin-icon-btn admin-icon-btn--danger" data-card="borrar" data-id="' + it.id + '" title="Borrar"><i class="ph ph-trash"></i></button>' +
            '</div>' +
          '</li>';
        }).join('') + '</ul>'
        : '<p class="admin-contenido__vacio">Todavía no hay cards en esta sección.</p>') +
      '</div>';
    }).join('');

    $('listaContenido').innerHTML = html || '<div class="admin-empty"><i class="ph ph-lock-simple"></i><p>No tenés secciones habilitadas.</p></div>';
    $('contenidoContador').textContent = total + ' card' + (total === 1 ? '' : 's') + (ocultas ? ' · ' + ocultas + ' oculta' + (ocultas === 1 ? '' : 's') : '');
    $('btnNuevaCard').hidden = !seccionesPermitidas().length;
  }

  $('filtroSeccion').addEventListener('click', function (e) {
    var b = e.target.closest('[data-filtro]');
    if (!b) return;
    cont.filtro = b.dataset.filtro;
    renderFiltroSecciones();
    renderContenido();
  });

  function itemPorId(id) { return cont.items.filter(function (i) { return i.id === id; })[0]; }

  function errorContenido(error) {
    if (error && /row-level security|permission/i.test(error.message || '')) return 'No tenés permiso para cambiar esta sección.';
    return 'No se pudo guardar. Revisá tu conexión e intentá de nuevo.';
  }

  async function moverCard(it, paso) {
    var lista = itemsDeSeccion(it.seccion);
    var i = lista.indexOf(it), j = i + paso;
    if (j < 0 || j >= lista.length) return;
    lista.splice(i, 1);
    lista.splice(j, 0, it);
    var cambios = [];
    lista.forEach(function (x, n) { if (x.orden !== n + 1) { x.orden = n + 1; cambios.push(x); } });
    renderContenido();
    var resultados = await Promise.all(cambios.map(function (x) {
      return sb.from('contenido_items').update({ orden: x.orden }).eq('id', x.id);
    }));
    var fallo = resultados.filter(function (r) { return r.error; })[0];
    if (fallo) { toast(errorContenido(fallo.error), 'error'); cargarContenido(); }
  }

  $('listaContenido').addEventListener('click', async function (e) {
    var b = e.target.closest('[data-card]');
    if (!b) return;
    var it = itemPorId(b.dataset.id);
    if (!it) return;
    var accion = b.dataset.card;

    if (accion === 'subir') return moverCard(it, -1);
    if (accion === 'bajar') return moverCard(it, 1);
    if (accion === 'editar') return abrirFormCard(it);

    if (accion === 'compartir') {
      var texto = { novedades: '📰 ', casas: '🏠 ', loteos: '🏡 ', convenios: '🏷️ ' }[it.seccion] || '';
      window.open('https://wa.me/?text=' + encodeURIComponent(texto + it.titulo + ' — SEOSEP\n\n' + enlaceSitio(it)), '_blank', 'noopener');
      return;
    }

    if (accion === 'visible') {
      var res = await sb.from('contenido_items').update({ visible: !it.visible }).eq('id', it.id).select();
      if (res.error || !res.data.length) { toast(errorContenido(res.error), 'error'); return; }
      it.visible = !it.visible;
      toast(it.visible ? 'La card ya se ve en el sitio.' : 'La card quedó oculta.', 'ok');
      renderContenido();
      return;
    }

    if (accion === 'borrar') {
      var ok = await confirmar('¿Borrar esta card?', '"' + it.titulo + '" se borra del sitio y del panel (sus fotos quedan en la galería). Si solo querés sacarla un tiempo, usá el ojito para ocultarla.', 'Borrar', true);
      if (!ok) return;
      var r = await sb.from('contenido_items').delete().eq('id', it.id).select();
      if (r.error || !r.data.length) { toast(errorContenido(r.error), 'error'); return; }
      cont.items = cont.items.filter(function (x) { return x.id !== it.id; });
      toast('Card borrada.', 'ok');
      renderFiltroSecciones();
      renderContenido();
    }
  });

  function borrarArchivos(rutas) {
    var propias = (rutas || []).filter(function (r) { return r && !/^https?:\/\//.test(r); });
    if (propias.length) sb.storage.from('contenido').remove(propias);
  }

  // ── Formulario de card ────────────────────────────────────
  function campoHTML(c, valor) {
    var clave = c[0], etiqueta = c[1], tipo = c[2], op = c[3] || {};
    var id = 'cc_' + clave;
    var ph = op.ph ? ' placeholder="' + esc(op.ph) + '"' : '';
    var req = op.req ? ' required' : '';
    var control;
    if (tipo === 'texto') control = '<input type="text" id="' + id + '" value="' + esc(valor) + '"' + ph + req + ' maxlength="200" />';
    else if (tipo === 'numero') control = '<input type="number" id="' + id + '" min="0" step="1" value="' + esc(valor) + '"' + ph + ' />';
    else if (tipo === 'fecha') control = '<input type="date" id="' + id + '" value="' + esc(valor || (op.opcional ? '' : hoyISO())) + '" />';
    else if (tipo === 'check') {
      var marcado = valor === undefined || valor === null ? !!op.def : !!valor;
      control = '<label class="admin-check admin-check--simple"><input type="checkbox" id="' + id + '"' + (marcado ? ' checked' : '') +
        ' /><span>' + esc(etiqueta) + '</span></label>';
    }
    else if (tipo === 'area' || tipo === 'lista') {
      var texto = tipo === 'lista' && Array.isArray(valor) ? valor.join('\n') : (valor || '');
      control = '<textarea id="' + id + '" rows="' + (op.filas || 4) + '"' + ph + '>' + esc(texto) + '</textarea>';
    }
    else if (tipo === 'opciones') control = '<select id="' + id + '" class="admin-select">' + op.lista.map(function (o) {
      return '<option value="' + o[0] + '"' + (valor === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('') + '</select>';
    else if (tipo === 'checks') control = '<div class="admin-chequeos" id="' + id + '">' + op.lista.map(function (o) {
      return '<label class="admin-chequeo"><input type="checkbox" value="' + o[0] + '"' +
        ((valor || []).indexOf(o[0]) !== -1 ? ' checked' : '') + ' /> ' + o[1] + '</label>';
    }).join('') + '</div>';
    else if (tipo === 'iconos') control = '<div class="admin-iconos" id="' + id + '" role="radiogroup">' + op.lista.map(function (o, n) {
      var activo = valor ? valor === o[0] : n === 0;
      return '<label class="admin-iconos__op" title="' + o[1] + '"><input type="radio" name="' + id + '" value="' + o[0] + '"' + (activo ? ' checked' : '') + ' />' +
        '<i class="ph ' + o[0] + '"></i></label>';
    }).join('') + '</div>';

    var ancho = (tipo === 'area' || tipo === 'lista' || tipo === 'checks' || tipo === 'iconos' || tipo === 'check' || clave === 'titulo') ? ' admin-field--ancho' : '';
    return '<div class="admin-field' + ancho + '">' + (tipo === 'check' ? '' : '<label for="' + id + '">' + etiqueta + '</label>') + control +
      (op.ayuda ? '<p class="admin-field__ayuda">' + esc(op.ayuda) + '</p>' : '') + '</div>';
  }

  function leerCampos(seccion) {
    var datos = {}, titulo = '';
    CAMPOS[seccion].forEach(function (c) {
      var clave = c[0], tipo = c[2], el = $('cc_' + clave), valor;
      if (tipo === 'checks') valor = Array.prototype.map.call(el.querySelectorAll('input:checked'), function (i) { return i.value; });
      else if (tipo === 'iconos') { var sel = el.querySelector('input:checked'); valor = sel ? sel.value : 'ph-tag'; }
      else if (tipo === 'lista') valor = el.value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      else if (tipo === 'numero') valor = el.value === '' ? null : Math.max(0, parseInt(el.value, 10) || 0);
      else if (tipo === 'check') valor = el.checked;
      else valor = el.value.trim();
      if (clave === 'titulo') titulo = valor; else datos[clave] = valor;
    });
    return { titulo: titulo, datos: datos };
  }

  function elegirSeccion(seccion) {
    cont.seccion = seccion;
    var valores = cont.editando ? Object.assign({ titulo: cont.editando.titulo }, cont.editando.datos) : {};
    if (!cont.editando && seccion === 'novedades') valores.autor = 'Comisión Directiva';
    document.querySelectorAll('#cardSecciones [data-seccion]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.seccion === seccion);
    });
    $('cardCampos').innerHTML = '<div class="admin-form__grid">' + CAMPOS[seccion].map(function (c) {
      return campoHTML(c, valores[c[0]]);
    }).join('') + '</div>';

    if (!cont.editando || cont.editando.seccion !== seccion) cont.zonas = fotosVacias(seccion);
    renderFotos();
    $('cardDestacadoCampo').hidden = seccion !== 'novedades';
    mostrarMsg($('cardError'), '');
  }

  function abrirFormCard(it) {
    var permitidas = seccionesPermitidas();
    if (!permitidas.length) return;
    cont.editando = it || null;
    cont.zonas = {};
    if (it) {
      var d = it.datos || {};
      var aEntradas = function (lista) { return (lista || []).filter(Boolean).map(function (r) { return { ruta: r }; }); };
      cont.zonas.fotos = aEntradas(it.fotos);
      if (it.seccion === 'convenios') {
        cont.zonas.logo = aEntradas(d.logo ? [d.logo] : []);
        cont.zonas.firmado = aEntradas(d.firmado);
      }
    }
    $('modalCardTitulo').textContent = it ? 'Editar card' : 'Nueva card';
    $('cardSecciones').innerHTML = permitidas.map(function (s) {
      var bloqueado = it && it.seccion !== s;
      return '<button type="button" class="admin-secciones__btn" data-seccion="' + s + '"' + (bloqueado ? ' disabled' : '') + '>' +
        '<i class="ph ' + SECCIONES[s].icono + '"></i><span>' + SECCIONES[s].nombre + '</span></button>';
    }).join('');
    $('cardVisible').checked = it ? it.visible : true;
    $('cardDestacado').checked = it ? it.destacado : false;
    var inicial = it ? it.seccion : (cont.filtro !== 'todas' ? cont.filtro : permitidas[0]);
    elegirSeccion(inicial);
    abrirModal('modalCard');
    setTimeout(function () { var t = $('cc_titulo'); if (t) t.focus(); }, 50);
  }

  $('btnNuevaCard').addEventListener('click', function () { abrirFormCard(null); });

  $('formCard').addEventListener('input', function () { $('cardError').hidden = true; });

  $('cardSecciones').addEventListener('click', function (e) {
    var b = e.target.closest('[data-seccion]');
    if (!b || b.disabled || b.dataset.seccion === cont.seccion) return;
    elegirSeccion(b.dataset.seccion);
  });

  // ── Fotos ─────────────────────────────────────────────────
  function renderFotos() {
    $('cardFotosZonas').innerHTML = zonasDe(cont.seccion).map(function (z) {
      var lista = cont.zonas[z.clave] || (cont.zonas[z.clave] = []);
      return '<div class="admin-field admin-fotos-zona" data-zona="' + z.clave + '">' +
        '<label>' + esc(z.etiqueta) + '</label>' +
        '<div class="admin-fotos">' +
          lista.map(function (f, i) {
            var src = f.vista || urlFoto(f.ruta);
            return '<div class="admin-fotos__item">' +
              '<img src="' + esc(src) + '" alt="" />' +
              (i === 0 && z.max > 1 && z.clave === 'fotos' ? '<span class="admin-fotos__portada">Portada</span>' : '') +
              '<div class="admin-fotos__acciones">' +
                (i > 0 ? '<button type="button" data-foto="izq" data-i="' + i + '" title="Mover antes"><i class="ph ph-caret-left"></i></button>' : '') +
                '<button type="button" data-foto="quitar" data-i="' + i + '" title="Quitar"><i class="ph ph-x"></i></button>' +
              '</div>' +
            '</div>';
          }).join('') +
          (lista.length < z.max
            ? '<button type="button" class="admin-fotos__agregar" data-foto="subir"><i class="ph ph-upload-simple"></i><span>Subir desde la compu</span></button>' +
              '<button type="button" class="admin-fotos__agregar admin-fotos__agregar--galeria" data-foto="galeria"><i class="ph ph-images"></i><span>Elegir de la galería</span></button>'
            : '') +
        '</div>' +
        '<p class="admin-field__ayuda">' + esc(z.ayuda) + '</p>' +
      '</div>';
    }).join('');
  }

  $('cardFotosZonas').addEventListener('click', function (e) {
    var b = e.target.closest('[data-foto]');
    var zona = e.target.closest('[data-zona]');
    if (!b || !zona) return;
    cont.zonaActiva = zona.dataset.zona;
    var lista = cont.zonas[cont.zonaActiva];
    if (b.dataset.foto === 'subir') {
      $('cardFotosInput').multiple = zonaInfo(cont.zonaActiva).max > 1;
      $('cardFotosInput').click();
      return;
    }
    if (b.dataset.foto === 'galeria') { abrirGaleria(); return; }
    var i = parseInt(b.dataset.i, 10);
    if (b.dataset.foto === 'quitar') lista.splice(i, 1);
    if (b.dataset.foto === 'izq') lista.splice(i - 1, 0, lista.splice(i, 1)[0]);
    renderFotos();
  });

  $('cardFotosInput').addEventListener('change', async function (e) {
    var z = zonaInfo(cont.zonaActiva);
    var lista = cont.zonas[cont.zonaActiva];
    var archivos = Array.prototype.slice.call(e.target.files || []);
    e.target.value = '';
    var aceptadas = 0;
    for (var k = 0; k < archivos.length && lista.length < z.max; k++) {
      var a = archivos[k];
      if (!/^image\/(jpeg|png|webp)$/.test(a.type)) { toast('"' + a.name + '" no es una foto JPG, PNG o WEBP.', 'error'); continue; }
      try {
        var blob = await achicarFoto(a);
        lista.push({ archivo: blob, vista: URL.createObjectURL(blob) });
        aceptadas++;
      } catch (err) {
        toast('No se pudo leer "' + a.name + '".', 'error');
      }
    }
    if (archivos.length > aceptadas && lista.length >= z.max && z.max > 1) toast('Máximo ' + z.max + ' fotos en "' + z.etiqueta + '".', 'error');
    renderFotos();
  });

  // ── Galería: fotos que ya están en el Storage ─────────────
  var CARPETAS = {
    galeria:   { nombre: 'Galería',   icono: 'ph-images' },
    loteos:    { nombre: 'Loteos',    icono: 'ph-map-trifold' },
    casas:     { nombre: 'Casas',     icono: 'ph-house-line' },
    convenios: { nombre: 'Convenios', icono: 'ph-tag' },
    novedades: { nombre: 'Novedades', icono: 'ph-newspaper' },
    '':        { nombre: 'Sin carpeta', icono: 'ph-folder-simple' }
  };
  var gal = { fotos: [], enUso: [], carpeta: 'todas', elegidas: [] };

  function carpetasPermitidas() {
    var lista = ['galeria'].concat(seccionesPermitidas());
    lista.push('');
    return lista;
  }

  function esImagen(nombre) { return /\.(jpe?g|png|webp|gif|avif)$/i.test(nombre); }

  function lugaresLibres() {
    var z = zonaInfo(cont.zonaActiva);
    return z ? z.max - (cont.zonas[z.clave] || []).length : 0;
  }

  async function cargarGaleria() {
    $('galeriaGrilla').innerHTML = '<div class="admin-empty"><i class="ph ph-circle-notch admin-spin"></i><p>Cargando fotos...</p></div>';
    var carpetas = carpetasPermitidas();
    var respuestas = await Promise.all(carpetas.map(function (c) {
      return sb.storage.from('contenido').list(c, { limit: 1000, sortBy: { column: 'created_at', order: 'desc' } });
    }));
    var fotos = [];
    var fallo = false;
    respuestas.forEach(function (r, i) {
      if (r.error) { fallo = true; return; }
      (r.data || []).forEach(function (o) {
        if (!o.id || !esImagen(o.name)) return;            // carpetas y archivos que no son fotos
        var c = carpetas[i];
        fotos.push({ ruta: c ? c + '/' + o.name : o.name, carpeta: c, fecha: o.created_at || '' });
      });
    });
    fotos.sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });
    gal.fotos = fotos;
    gal.enUso = [];
    if (fotos.length) {
      var uso = await sb.rpc('fotos_en_uso', { p_rutas: fotos.map(function (f) { return f.ruta; }) });
      if (!uso.error && Array.isArray(uso.data)) gal.enUso = uso.data;
    }
    if (fallo && !fotos.length) {
      $('galeriaGrilla').innerHTML = '<div class="admin-empty"><i class="ph ph-warning"></i><p>No se pudo abrir la galería. ' +
        'Si es la primera vez, falta correr <strong>06_galeria.sql</strong> en Supabase.</p></div>';
      $('galeriaCarpetas').innerHTML = '';
      return;
    }
    renderGaleria();
  }

  function renderGaleria() {
    var carpetas = carpetasPermitidas().filter(function (c) {
      return c !== '' || gal.fotos.some(function (f) { return f.carpeta === ''; });
    });
    if (gal.carpeta !== 'todas' && carpetas.indexOf(gal.carpeta) === -1) gal.carpeta = 'todas';
    $('galeriaCarpetas').innerHTML = [['todas', 'Todas', 'ph-squares-four']].concat(carpetas.map(function (c) {
      return [c, CARPETAS[c].nombre, CARPETAS[c].icono];
    })).map(function (b) {
      var n = b[0] === 'todas' ? gal.fotos.length : gal.fotos.filter(function (f) { return f.carpeta === b[0]; }).length;
      return '<button type="button" class="admin-segmento__btn' + (gal.carpeta === b[0] ? ' active' : '') + '" data-carpeta="' + esc(b[0]) + '">' +
        '<i class="ph ' + b[2] + '"></i> ' + b[1] + ' <span>' + n + '</span></button>';
    }).join('');

    var enCard = todasLasFotos().map(function (f) { return f.ruta; }).filter(Boolean);
    var visibles = gal.fotos.filter(function (f) { return gal.carpeta === 'todas' || f.carpeta === gal.carpeta; });
    $('galeriaGrilla').innerHTML = visibles.length ? visibles.map(function (f) {
      var nro = gal.elegidas.indexOf(f.ruta);
      var yaEsta = enCard.indexOf(f.ruta) !== -1;
      var usada = gal.enUso.indexOf(f.ruta) !== -1;
      return '<div class="admin-galeria__item' + (nro !== -1 ? ' elegida' : '') + (yaEsta ? ' ya-esta' : '') + '">' +
        '<button type="button" class="admin-galeria__foto" data-galeria="elegir" data-ruta="' + esc(f.ruta) + '"' + (yaEsta ? ' disabled' : '') +
          ' title="' + esc(f.ruta) + '">' +
          '<img src="' + esc(urlFoto(f.ruta)) + '" alt="" loading="lazy" />' +
          (nro !== -1 ? '<span class="admin-galeria__nro">' + (nro + 1) + '</span>' : '') +
          (yaEsta ? '<span class="admin-galeria__etiqueta">Ya está en la card</span>'
                  : usada ? '<span class="admin-galeria__etiqueta admin-galeria__etiqueta--uso">En uso</span>' : '') +
        '</button>' +
        (!usada && !yaEsta ? '<button type="button" class="admin-galeria__borrar" data-galeria="borrar" data-ruta="' + esc(f.ruta) + '" title="Borrar del Storage"><i class="ph ph-trash"></i></button>' : '') +
      '</div>';
    }).join('') : '<div class="admin-empty"><i class="ph ph-images"></i><p>No hay fotos en esta carpeta. Subí una con "Subir a la galería".</p></div>';

    var libres = lugaresLibres();
    $('galeriaInfo').textContent = gal.elegidas.length
      ? gal.elegidas.length + ' elegida' + (gal.elegidas.length === 1 ? '' : 's') + ' de ' + libres + ' posible' + (libres === 1 ? '' : 's')
      : 'Tocá las fotos para elegirlas' + (libres > 1 ? ' (hasta ' + libres + ')' : '');
    $('btnUsarGaleria').disabled = !gal.elegidas.length;
  }

  function abrirGaleria() {
    if (lugaresLibres() <= 0) return;
    gal.elegidas = [];
    gal.carpeta = cont.seccion && carpetasPermitidas().indexOf(cont.seccion) !== -1 ? 'todas' : 'galeria';
    abrirModal('modalGaleria');
    cargarGaleria();
  }

  $('galeriaCarpetas').addEventListener('click', function (e) {
    var b = e.target.closest('[data-carpeta]');
    if (!b) return;
    gal.carpeta = b.dataset.carpeta;
    renderGaleria();
  });

  $('galeriaGrilla').addEventListener('click', async function (e) {
    var b = e.target.closest('[data-galeria]');
    if (!b || b.disabled) return;
    var ruta = b.dataset.ruta;

    if (b.dataset.galeria === 'elegir') {
      var i = gal.elegidas.indexOf(ruta);
      var libres = lugaresLibres();
      if (i !== -1) gal.elegidas.splice(i, 1);
      else if (libres === 1) gal.elegidas = [ruta];        // una sola foto: reemplaza la elección
      else if (gal.elegidas.length < libres) gal.elegidas.push(ruta);
      else toast('Ya elegiste el máximo de fotos para esta card.', 'error');
      renderGaleria();
      return;
    }

    if (b.dataset.galeria === 'borrar') {
      var ok = await confirmar('¿Borrar esta foto del Storage?', 'Se borra para siempre. No la usa ninguna card, así que el sitio no cambia.', 'Borrar foto', true);
      if (!ok) return;
      var r = await sb.storage.from('contenido').remove([ruta]);
      if (r.error || !r.data || !r.data.length) {
        toast('No se pudo borrar. Puede que la esté usando una card o que no tengas permiso en esa carpeta.', 'error');
        return;
      }
      gal.fotos = gal.fotos.filter(function (f) { return f.ruta !== ruta; });
      gal.elegidas = gal.elegidas.filter(function (x) { return x !== ruta; });
      toast('Foto borrada.', 'ok');
      renderGaleria();
    }
  });

  $('btnUsarGaleria').addEventListener('click', function () {
    var libres = lugaresLibres();
    gal.elegidas.slice(0, libres).forEach(function (ruta) { cont.zonas[cont.zonaActiva].push({ ruta: ruta }); });
    gal.elegidas = [];
    cerrarModal('modalGaleria');
    renderFotos();
  });

  $('btnSubirGaleria').addEventListener('click', function () { $('galeriaInput').click(); });

  $('galeriaInput').addEventListener('change', async function (e) {
    var archivos = Array.prototype.slice.call(e.target.files || []);
    e.target.value = '';
    if (!archivos.length) return;
    var boton = $('btnSubirGaleria');
    cargando(boton, true, 'Subiendo...');
    var nuevas = [];
    for (var k = 0; k < archivos.length; k++) {
      var a = archivos[k];
      if (!/^image\/(jpeg|png|webp)$/.test(a.type)) { toast('"' + a.name + '" no es una foto JPG, PNG o WEBP.', 'error'); continue; }
      try {
        var blob = await achicarFoto(a);
        var ruta = 'galeria/' + idUnico() + '.jpg';
        var res = await sb.storage.from('contenido').upload(ruta, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
        if (res.error) throw res.error;
        nuevas.push(ruta);
      } catch (err) {
        toast(/security|permission|Unauthorized/i.test((err && err.message) || '')
          ? 'No tenés permiso para subir fotos a la galería.'
          : 'No se pudo subir "' + a.name + '".', 'error');
      }
    }
    cargando(boton, false);
    if (!nuevas.length) return;
    toast(nuevas.length === 1 ? 'Foto subida a la galería.' : nuevas.length + ' fotos subidas a la galería.', 'ok');
    await cargarGaleria();
    var libres = lugaresLibres();
    nuevas.forEach(function (r) { if (gal.elegidas.length < libres && gal.elegidas.indexOf(r) === -1) gal.elegidas.push(r); });
    renderGaleria();
  });

  // Achica la foto a 1600 px como máximo y la pasa a JPG
  function achicarFoto(archivo) {
    return new Promise(function (resolver, rechazar) {
      var img = new Image();
      var url = URL.createObjectURL(archivo);
      img.onload = function () {
        var LADO = 1600;
        var escala = Math.min(1, LADO / Math.max(img.naturalWidth, img.naturalHeight));
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * escala);
        canvas.height = Math.round(img.naturalHeight * escala);
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (b) { b ? resolver(b) : rechazar(new Error('sin imagen')); }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rechazar(new Error('no es imagen')); };
      img.src = url;
    });
  }

  function idUnico() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  async function subirFotosNuevas(seccion) {
    var porZona = {}, subidas = [];
    var zonas = zonasDe(seccion);
    for (var z = 0; z < zonas.length; z++) {
      var clave = zonas[z].clave;
      var lista = cont.zonas[clave] || [];
      porZona[clave] = [];
      for (var i = 0; i < lista.length; i++) {
        var f = lista[i];
        if (f.ruta) { porZona[clave].push(f.ruta); continue; }
        var ruta = seccion + '/' + idUnico() + '.jpg';
        var res = await sb.storage.from('contenido').upload(ruta, f.archivo, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
        if (res.error) { borrarArchivos(subidas); throw res.error; }
        subidas.push(ruta);
        porZona[clave].push(ruta);
      }
    }
    return { porZona: porZona, subidas: subidas };
  }

  $('formCard').addEventListener('submit', async function (e) {
    e.preventDefault();
    var seccion = cont.seccion;
    var leido = leerCampos(seccion);
    if (!leido.titulo) { mostrarMsg($('cardError'), 'Falta el título.', 'error'); $('cc_titulo').focus(); return; }
    if (seccion === 'novedades' && !leido.datos.fecha) leido.datos.fecha = hoyISO();

    var boton = $('btnGuardarCard');
    cargando(boton, true, 'Guardando...');
    mostrarMsg($('cardError'), '');

    var fotos;
    try {
      fotos = await subirFotosNuevas(seccion);
    } catch (err) {
      cargando(boton, false);
      mostrarMsg($('cardError'), /security|permission|Unauthorized/i.test(err.message || '')
        ? 'No tenés permiso para subir fotos en esta sección.'
        : 'No se pudieron subir las fotos. Revisá tu conexión.', 'error');
      return;
    }

    if (seccion === 'convenios') {
      leido.datos.logo = (fotos.porZona.logo || [])[0] || null;
      leido.datos.firmado = fotos.porZona.firmado || [];
    }

    var fila = {
      seccion: seccion,
      titulo: leido.titulo,
      datos: leido.datos,
      fotos: fotos.porZona.fotos || [],
      visible: $('cardVisible').checked,
      destacado: seccion === 'novedades' && $('cardDestacado').checked
    };

    var res;
    if (cont.editando) {
      res = await sb.from('contenido_items').update(fila).eq('id', cont.editando.id).select();
    } else {
      var ordenes = cont.items.filter(function (i) { return i.seccion === seccion; }).map(function (i) { return i.orden; });
      fila.orden = (ordenes.length ? Math.max.apply(null, ordenes) : 0) + 1;
      res = await sb.from('contenido_items').insert(fila).select();
    }
    cargando(boton, false);

    if (res.error || !res.data || !res.data.length) {
      borrarArchivos(fotos.subidas);
      mostrarMsg($('cardError'), errorContenido(res.error), 'error');
      return;
    }


    // Una sola novedad destacada a la vez
    if (fila.destacado) {
      await sb.from('contenido_items').update({ destacado: false })
        .eq('seccion', 'novedades').eq('destacado', true).neq('id', res.data[0].id);
    }

    todasLasFotos().forEach(function (f) { if (f.vista) URL.revokeObjectURL(f.vista); });
    cerrarModal('modalCard');
    toast(cont.editando ? 'Card actualizada.' : 'Card publicada' + (fila.visible ? ' en el sitio.' : ' (oculta).'), 'ok');
    cont.editando = null;
    cargarContenido();
  });

  // ── Arranque ──────────────────────────────────────────────
  sb.auth.onAuthStateChange(function (evento) {
    if (evento === 'SIGNED_OUT') { clearTimeout(temporizadorInactividad); mostrarVista('vistaLogin'); }
  });

  iniciar();
})();
