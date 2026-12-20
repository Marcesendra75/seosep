// ============================================================
// contenido.js — SEOSEP
// Muestra en el sitio las cards que el gremio carga desde el panel
// (loteos, casas, convenios y novedades).
// Si la base no responde, quedan las cards que ya están en el HTML.
// ============================================================
(function () {
  'use strict';

  var cfg = window.SEOSEP_SUPABASE;
  if (!cfg || !window.fetch) return;

  var $ = function (sel) { return document.querySelector(sel); };

  // ── Qué hay en esta página ────────────────────────────────
  var zonas = {
    loteos: $('.lotes-grid'),
    casas: $('.casas-grid'),
    convenios: $('.conv-categorias__grid'),
    novedades: $('#gridNoticias'),
    portada: $('.news__grid')
  };
  var secciones = [];
  if (zonas.loteos) secciones.push('loteos');
  if (zonas.casas) secciones.push('casas');
  if (zonas.convenios) secciones.push('convenios');
  if (zonas.novedades || zonas.portada) secciones.push('novedades');
  if (!secciones.length) return;

  // Mientras carga, las cards de ejemplo no se muestran (evita el "salto")
  Object.keys(zonas).forEach(function (k) { if (zonas[k]) zonas[k].classList.add('contenido-cargando'); });
  function destapar() {
    Object.keys(zonas).forEach(function (k) { if (zonas[k]) zonas[k].classList.remove('contenido-cargando'); });
  }
  var reserva = setTimeout(destapar, 4000);

  // ── Utilidades ────────────────────────────────────────────
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function foto(ruta) {
    if (!ruta) return '';
    if (/^https?:\/\//.test(ruta)) return ruta;
    return cfg.url + '/storage/v1/object/public/contenido/' + ruta.split('/').map(encodeURIComponent).join('/');
  }

  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function fechaLarga(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return '';
    return parseInt(m[3], 10) + ' de ' + MESES[parseInt(m[2], 10) - 1] + ', ' + m[1];
  }

  function enlaceSeguro(url) {
    url = String(url || '').trim();
    if (/^(https?:\/\/|mailto:|tel:)/i.test(url)) return url;
    if (/^[a-z0-9._\-\/#?=&]+$/i.test(url) && url.indexOf(':') === -1) return url;
    return null;
  }

  // Formato simple del panel → HTML (todo escapado)
  //   ## Subtítulo · - ítem de lista · **negrita** · [texto](enlace)
  function enLinea(texto) {
    return esc(texto)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, t, u) {
        var seguro = enlaceSeguro(u.replace(/&amp;/g, '&'));
        if (!seguro) return t;
        var externo = /^https?:/i.test(seguro);
        return '<a href="' + esc(seguro) + '"' + (externo ? ' target="_blank" rel="noopener"' : '') + '>' + t + '</a>';
      });
  }

  function cuerpoHTML(texto) {
    var lineas = String(texto || '').replace(/\r/g, '').split('\n');
    var html = '', parrafo = [], lista = [];
    function cerrarParrafo() { if (parrafo.length) { html += '<p>' + enLinea(parrafo.join(' ')) + '</p>'; parrafo = []; } }
    function cerrarLista() { if (lista.length) { html += '<ul>' + lista.map(function (i) { return '<li>' + enLinea(i) + '</li>'; }).join('') + '</ul>'; lista = []; } }
    lineas.forEach(function (l) {
      var t = l.trim();
      if (!t) { cerrarParrafo(); cerrarLista(); return; }
      if (/^##\s+/.test(t)) { cerrarParrafo(); cerrarLista(); html += '<h3>' + enLinea(t.replace(/^##\s+/, '')) + '</h3>'; return; }
      if (/^[-•]\s+/.test(t)) { cerrarParrafo(); lista.push(t.replace(/^[-•]\s+/, '')); return; }
      cerrarLista(); parrafo.push(t);
    });
    cerrarParrafo(); cerrarLista();
    return html;
  }

  function minutosLectura(texto) {
    var palabras = String(texto || '').split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(palabras / 200));
  }

  function vaciar(obj) { Object.keys(obj).forEach(function (k) { delete obj[k]; }); }

  function vacio(icono, texto) {
    return '<div class="contenido-vacio"><i class="ph ' + icono + '"></i><p>' + esc(texto) + '</p></div>';
  }

  function parametro(nombre) {
    var m = new RegExp('[?&]' + nombre + '=([^&#]+)').exec(location.search);
    return m ? decodeURIComponent(m[1]) : null;
  }

  // ── Compartir por WhatsApp ────────────────────────────────
  function enlace(param, id) {
    return location.origin + location.pathname + '?' + param + '=' + encodeURIComponent(id);
  }
  function compartir(texto, url) {
    window.open('https://wa.me/?text=' + encodeURIComponent(texto + '\n\n' + url), '_blank', 'noopener');
  }
  window.SEOSEP_enlace = enlace;

  // ── LOTEOS ────────────────────────────────────────────────
  var SERVICIOS = {
    agua:      { icono: 'ph-drop',         corto: 'Agua', largo: 'Agua corriente' },
    luz:       { icono: 'ph-lightning',    corto: 'Luz', largo: 'Energía eléctrica' },
    gas:       { icono: 'ph-fire',         corto: 'Gas', largo: 'Gas natural' },
    cloacas:   { icono: 'ph-waves',        corto: 'Cloacas', largo: 'Red cloacal' },
    pavimento: { icono: 'ph-road-horizon', corto: 'Pavimento', largo: 'Calle pavimentada' }
  };
  var ESTADOS = { disponible: 'Disponible', reservado: 'Reservado', vendido: 'Vendido' };

  function renderLoteos(items) {
    var datos = window.lotesData || (typeof lotesData !== 'undefined' ? lotesData : null);
    if (!datos) return;
    vaciar(datos);
    if (!items.length) { zonas.loteos.innerHTML = vacio('ph-map-trifold', 'Muy pronto vas a ver acá los nuevos loteos.'); return; }

    zonas.loteos.innerHTML = items.map(function (it) {
      var d = it.datos || {};
      var estado = ESTADOS[d.estado] ? d.estado : 'disponible';
      var servicios = (d.servicios || []).filter(function (s) { return SERVICIOS[s]; });
      var specs = [];
      if (d.superficie) specs.push({ icon: 'ph-ruler', label: d.superficie + ' m²' });
      servicios.forEach(function (s) { specs.push({ icon: SERVICIOS[s].icono, label: SERVICIOS[s].largo }); });

      datos[it.id] = {
        img: foto(it.fotos[0]), estado: estado, titulo: it.titulo,
        ubicacion: d.ubicacion || '', specs: specs, descripcion: d.descripcion || ''
      };

      var mini = [];
      if (d.superficie) mini.push('<span class="lote-card__spec"><i class="ph ph-ruler"></i> ' + esc(d.superficie) + ' m²</span>');
      servicios.slice(0, 2).forEach(function (s) {
        mini.push('<span class="lote-card__spec"><i class="ph ' + SERVICIOS[s].icono + '"></i> ' + SERVICIOS[s].corto + '</span>');
      });

      return '<article class="lote-card" onclick="abrirModalLote(\'' + it.id + '\')">' +
        '<div class="lote-card__img-wrap">' +
          (it.fotos[0] ? '<img src="' + esc(foto(it.fotos[0])) + '" alt="' + esc(it.titulo) + '" loading="lazy" />' : '') +
          '<span class="lote-card__badge lote-card__badge--' + estado + '">' + ESTADOS[estado] + '</span>' +
          '<div class="lote-card__zoom-icon"><i class="ph ph-magnifying-glass-plus"></i></div>' +
        '</div>' +
        '<div class="lote-card__body">' +
          '<h3 class="lote-card__title">' + esc(it.titulo) + '</h3>' +
          (d.ubicacion ? '<p class="lote-card__location"><i class="ph ph-map-pin"></i> ' + esc(d.ubicacion) + '</p>' : '') +
          '<div class="lote-card__specs">' + mini.join('') + '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  // ── CASAS ─────────────────────────────────────────────────
  function plural(n, uno, varios) { return n + ' ' + (Number(n) === 1 ? uno : varios); }

  function renderCasas(items) {
    var datos = window.casasData || (typeof casasData !== 'undefined' ? casasData : null);
    if (!datos) return;
    vaciar(datos);
    if (!items.length) { zonas.casas.innerHTML = vacio('ph-house-line', 'Muy pronto vas a ver acá los modelos de viviendas.'); return; }

    zonas.casas.innerHTML = items.map(function (it) {
      var d = it.datos || {};
      var fotos = it.fotos.map(foto);
      var ficha = [];
      if (d.sistema) ficha.push({ label: 'Sistema', value: d.sistema, icon: 'ph-wrench' });
      if (d.superficie) ficha.push({ label: 'Superficie', value: d.superficie + ' m²', icon: 'ph-ruler' });
      if (d.dormitorios) ficha.push({ label: 'Dormitorios', value: plural(d.dormitorios, 'dormitorio', 'dormitorios'), icon: 'ph-bed' });
      if (d.banos) ficha.push({ label: 'Baños', value: plural(d.banos, 'baño completo', 'baños completos'), icon: 'ph-bathtub' });
      if (d.plazo) ficha.push({ label: 'Plazo obra', value: d.plazo + ' días', icon: 'ph-clock' });
      if (d.estructura) ficha.push({ label: 'Estructura', value: d.estructura, icon: 'ph-intersect' });
      if (d.revestimiento) ficha.push({ label: 'Revestimiento', value: d.revestimiento, icon: 'ph-squares-four' });
      if (d.aislacion) ficha.push({ label: 'Aislación', value: d.aislacion, icon: 'ph-thermometer' });

      datos[it.id] = {
        tag: d.etiqueta || '', titulo: it.titulo, precio: d.precio || '',
        financiacion: d.financiacion || '', fotos: fotos.length ? fotos : [''],
        ficha: ficha, incluye: d.incluye || []
      };

      var mini = [];
      if (d.superficie) mini.push(['ph-ruler', d.superficie + ' m²']);
      if (d.dormitorios) mini.push(['ph-bed', d.dormitorios + ' dorm.']);
      if (d.banos) mini.push(['ph-bathtub', plural(d.banos, 'baño', 'baños')]);
      if (d.plazo) mini.push(['ph-clock', d.plazo + ' días']);

      var id = it.id;
      return '<article class="casa-card">' +
        '<div class="casa-card__carousel" data-casa="' + id + '">' +
          '<div class="casa-card__slides">' +
            fotos.map(function (f, i) {
              return '<div class="casa-card__slide" onclick="abrirModalCasa(\'' + id + '\', ' + i + ')">' +
                '<img src="' + esc(f) + '" alt="' + esc(it.titulo) + '" loading="lazy" /></div>';
            }).join('') +
          '</div>' +
          (fotos.length > 1
            ? '<button class="casa-card__carousel-btn casa-card__carousel-btn--prev" aria-label="Foto anterior"><i class="ph ph-caret-left"></i></button>' +
              '<button class="casa-card__carousel-btn casa-card__carousel-btn--next" aria-label="Foto siguiente"><i class="ph ph-caret-right"></i></button>' +
              '<div class="casa-card__dots">' + fotos.map(function (_, i) {
                return '<button class="casa-card__dot' + (i === 0 ? ' active' : '') + '" aria-label="Foto ' + (i + 1) + '"></button>';
              }).join('') + '</div>'
            : '') +
          '<div class="casa-card__zoom-hint"><i class="ph ph-arrows-out"></i> Ver detalle</div>' +
        '</div>' +
        '<div class="casa-card__body">' +
          '<h3 class="casa-card__title">' + esc(it.titulo) + '</h3>' +
          (d.precio ? '<p class="casa-card__price">' + esc(d.precio) + ' <span>/ financiable</span></p>' : '') +
          '<div class="casa-card__specs-mini">' + mini.map(function (m) {
            return '<span class="casa-card__spec-mini"><i class="ph ' + m[0] + '"></i> ' + esc(m[1]) + '</span>';
          }).join('') + '</div>' +
          '<button class="casa-card__btn" onclick="abrirModalCasa(\'' + id + '\', 0)"><i class="ph ph-eye"></i> Ver ficha completa</button>' +
        '</div>' +
      '</article>';
    }).join('');

    zonas.casas.querySelectorAll('.casa-card__carousel').forEach(function (carrusel) {
      var slides = carrusel.querySelector('.casa-card__slides');
      var puntos = carrusel.querySelectorAll('.casa-card__dot');
      var total = carrusel.querySelectorAll('.casa-card__slide').length;
      var actual = 0;
      function ir(n) {
        actual = (n + total) % total;
        slides.style.transform = 'translateX(-' + (actual * 100) + '%)';
        puntos.forEach(function (p, i) { p.classList.toggle('active', i === actual); });
      }
      var prev = carrusel.querySelector('.casa-card__carousel-btn--prev');
      var next = carrusel.querySelector('.casa-card__carousel-btn--next');
      if (prev) prev.addEventListener('click', function (e) { e.stopPropagation(); ir(actual - 1); });
      if (next) next.addEventListener('click', function (e) { e.stopPropagation(); ir(actual + 1); });
      puntos.forEach(function (p, i) { p.addEventListener('click', function (e) { e.stopPropagation(); ir(i); }); });
    });
  }

  // ── CONVENIOS ─────────────────────────────────────────────
  var conveniosData = {};
  window.conveniosData = conveniosData;

  function hoy() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function fechaCortaConv(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
  }

  function renderConvenios(items) {
    vaciar(conveniosData);
    var vigentes = items.filter(function (it) {
      var v = it.datos && it.datos.vigencia;
      return !v || v >= hoy();
    });
    if (!vigentes.length) { zonas.convenios.innerHTML = vacio('ph-tag', 'Muy pronto vas a ver acá los convenios vigentes.'); return; }
    zonas.convenios.innerHTML = vigentes.map(function (it) {
      var d = it.datos || {};
      conveniosData[it.id] = it;
      var icono = /^ph-[a-z-]+$/.test(d.icono || '') ? d.icono : 'ph-tag';
      var comercios = (d.comercios || []).filter(Boolean);
      return '<div class="conv-card conv-card--detalle" role="button" tabindex="0" data-convenio="' + esc(it.id) + '" aria-label="Ver el convenio ' + esc(it.titulo) + '">' +
        (d.logo
          ? '<div class="conv-card__icon conv-card__icon--logo"><img src="' + esc(foto(d.logo)) + '" alt="' + esc(it.titulo) + '" loading="lazy" /></div>'
          : '<div class="conv-card__icon"><i class="ph ' + icono + '"></i></div>') +
        '<h3 class="conv-card__title">' + esc(it.titulo) + '</h3>' +
        (d.descuento ? '<p class="conv-card__descuento">' + esc(d.descuento) + '</p>' : '') +
        (d.texto ? '<p class="conv-card__text">' + esc(d.texto) + '</p>' : '') +
        (comercios.length ? '<div class="conv-card__empresas">' + comercios.slice(0, 4).map(function (c) {
          return '<span class="conv-card__empresa">' + esc(c.split(/\s+[—-]\s+/)[0]) + '</span>';
        }).join('') + (comercios.length > 4 ? '<span class="conv-card__empresa">+' + (comercios.length - 4) + '</span>' : '') + '</div>' : '') +
        '<span class="conv-card__ver">Ver convenio <i class="ph ph-arrow-right"></i></span>' +
      '</div>';
    }).join('');
  }

  // Modal de detalle (mismo estilo que el de las casas)
  var modalConv = null, convActual = null, convFoto = 0;

  function crearModalConvenio() {
    if (modalConv) return modalConv;
    modalConv = document.createElement('div');
    modalConv.className = 'modal-casa modal-conv';
    modalConv.id = 'modalConvenio';
    modalConv.setAttribute('role', 'dialog');
    modalConv.setAttribute('aria-modal', 'true');
    modalConv.setAttribute('aria-labelledby', 'modalConvTitulo');
    modalConv.innerHTML =
      '<div class="modal-casa__box">' +
        '<div class="modal-casa__gallery" id="modalConvGaleria">' +
          '<div class="modal-casa__gallery-slides" id="modalConvSlides"></div>' +
          '<button type="button" class="modal-casa__gallery-btn modal-casa__gallery-btn--prev" id="modalConvPrev" aria-label="Foto anterior"><i class="ph ph-caret-left"></i></button>' +
          '<button type="button" class="modal-casa__gallery-btn modal-casa__gallery-btn--next" id="modalConvNext" aria-label="Foto siguiente"><i class="ph ph-caret-right"></i></button>' +
          '<div class="modal-casa__gallery-counter" id="modalConvContador"></div>' +
        '</div>' +
        '<div class="modal-casa__content" id="modalConvContenido"></div>' +
        '<button type="button" class="modal-casa__close" id="modalConvCerrar" aria-label="Cerrar"><i class="ph ph-x"></i></button>' +
      '</div>';
    document.body.appendChild(modalConv);
    modalConv.addEventListener('click', function (e) { if (e.target === modalConv) cerrarConvenio(); });
    modalConv.querySelector('#modalConvCerrar').addEventListener('click', cerrarConvenio);
    modalConv.querySelector('#modalConvPrev').addEventListener('click', function () { moverFotoConv(-1); });
    modalConv.querySelector('#modalConvNext').addEventListener('click', function () { moverFotoConv(1); });
    document.addEventListener('keydown', function (e) {
      if (!modalConv.classList.contains('open')) return;
      if (e.key === 'Escape') cerrarConvenio();
      if (e.key === 'ArrowLeft') moverFotoConv(-1);
      if (e.key === 'ArrowRight') moverFotoConv(1);
    });
    return modalConv;
  }

  function fotosDetalle(it) {
    var d = it.datos || {};
    var lista = (it.fotos || []).filter(Boolean);
    if (!lista.length && d.logo) lista = [d.logo];
    return lista.map(foto);
  }

  function moverFotoConv(paso) {
    if (!convActual) return;
    var total = fotosDetalle(convActual).length;
    if (total < 2) return;
    convFoto = (convFoto + paso + total) % total;
    modalConv.querySelector('#modalConvSlides').style.transform = 'translateX(-' + (convFoto * 100) + '%)';
    modalConv.querySelector('#modalConvContador').textContent = (convFoto + 1) + ' / ' + total;
  }

  function lista(titulo, items, icono) {
    items = (items || []).filter(Boolean);
    if (!items.length) return '';
    return '<div class="modal-casa__includes">' +
      '<p class="modal-casa__includes-title">' + titulo + '</p>' +
      '<div class="modal-conv__lista">' + items.map(function (x) {
        return '<div class="modal-casa__includes-item"><i class="ph ' + icono + '"></i>' + esc(x) + '</div>';
      }).join('') + '</div>' +
    '</div>';
  }

  function enlaceContacto(texto) {
    var t = String(texto || '').trim();
    if (!t) return '';
    var url = null;
    if (/^https?:\/\//i.test(t)) url = t;
    else if (/^(www\.|[a-z0-9-]+\.(com|com\.ar|ar|net|org)(\/|$))/i.test(t) || /^instagram\.com\//i.test(t)) url = 'https://' + t;
    if (url) return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(t) + '</a>';
    var tel = t.replace(/[^\d+]/g, '');
    if (tel.length >= 7 && tel.length <= 15 && !/[a-z]/i.test(t)) return '<a href="tel:' + esc(tel) + '">' + esc(t) + '</a>';
    return esc(t);
  }

  function abrirConvenio(id) {
    var it = conveniosData[id];
    if (!it) return;
    crearModalConvenio();
    convActual = it;
    convFoto = 0;
    var d = it.datos || {};
    var fotos = fotosDetalle(it);
    var soloLogo = !(it.fotos || []).filter(Boolean).length && !!d.logo;

    modalConv.classList.toggle('modal-conv--sin-fotos', !fotos.length);
    modalConv.classList.toggle('modal-conv--logo', soloLogo);
    modalConv.querySelector('#modalConvSlides').style.transform = 'translateX(0)';
    modalConv.querySelector('#modalConvSlides').innerHTML = fotos.map(function (f) {
      return '<div class="modal-casa__gallery-slide"><img src="' + esc(f) + '" alt="' + esc(it.titulo) + '" loading="lazy" /></div>';
    }).join('');
    modalConv.querySelector('#modalConvPrev').hidden = fotos.length < 2;
    modalConv.querySelector('#modalConvNext').hidden = fotos.length < 2;
    modalConv.querySelector('#modalConvContador').hidden = fotos.length < 2;
    modalConv.querySelector('#modalConvContador').textContent = '1 / ' + fotos.length;

    var firmado = d.mostrar_firmado === false ? [] : (d.firmado || []).filter(Boolean);
    var html =
      '<span class="modal-casa__tag">Convenio SEOSEP</span>' +
      '<h2 class="modal-casa__title" id="modalConvTitulo">' + esc(it.titulo) + '</h2>' +
      (d.descuento ? '<p class="modal-casa__price">' + esc(d.descuento) + '</p>' : '') +
      (d.vigencia ? '<p class="modal-casa__financing"><i class="ph ph-calendar-check"></i><span>Vigente hasta el ' + esc(fechaCortaConv(d.vigencia)) + '</span></p>' : '') +
      (d.texto ? '<p class="modal-conv__texto">' + esc(d.texto) + '</p>' : '') +
      lista('Beneficios', d.beneficios, 'ph-check-circle') +
      lista('Locales adheridos', d.comercios, 'ph-map-pin') +
      (d.como_usar ? '<div class="modal-casa__includes"><p class="modal-casa__includes-title">Cómo usarlo</p><p class="modal-conv__texto">' + esc(d.como_usar) + '</p></div>' : '') +
      (d.contacto ? '<div class="modal-casa__includes"><p class="modal-casa__includes-title">Contacto del comercio</p><p class="modal-conv__texto">' + enlaceContacto(d.contacto) + '</p></div>' : '') +
      (firmado.length
        ? '<div class="modal-casa__includes"><p class="modal-casa__includes-title">Convenio firmado</p><div class="modal-conv__firmado">' +
            firmado.map(function (r, i) {
              return '<a href="' + esc(foto(r)) + '" target="_blank" rel="noopener" title="Ver hoja ' + (i + 1) + ' en grande">' +
                '<img src="' + esc(foto(r)) + '" alt="Convenio firmado, hoja ' + (i + 1) + '" loading="lazy" /></a>';
            }).join('') +
          '</div></div>'
        : '') +
      '<a href="#" class="modal-casa__btn" id="modalConvConsultar"><i class="ph ph-chat-circle-text"></i> Consultar por este convenio</a>' +
      '<button type="button" class="compartir-wa" id="modalConvCompartir"><i class="ph ph-whatsapp-logo"></i> Compartir por WhatsApp</button>';
    var contenido = modalConv.querySelector('#modalConvContenido');
    contenido.innerHTML = html;
    contenido.scrollTop = 0;
    contenido.querySelector('#modalConvConsultar').addEventListener('click', function (e) {
      e.preventDefault();
      cerrarConvenio();
      if (window.abrirModalContacto) setTimeout(function () { window.abrirModalContacto('Convenio: ' + it.titulo, 'ph-tag'); }, 200);
    });
    contenido.querySelector('#modalConvCompartir').addEventListener('click', function () {
      compartir('🏷️ Convenio SEOSEP: ' + it.titulo + (d.descuento ? ' — ' + d.descuento : ''), enlace('convenio', it.id));
    });

    modalConv.classList.add('open');
    document.body.style.overflow = 'hidden';
    setTimeout(function () { modalConv.querySelector('#modalConvCerrar').focus(); }, 50);
  }

  function cerrarConvenio() {
    if (!modalConv) return;
    modalConv.classList.remove('open');
    document.body.style.overflow = '';
  }
  window.abrirConvenio = abrirConvenio;

  if (zonas.convenios) {
    zonas.convenios.addEventListener('click', function (e) {
      var card = e.target.closest('[data-convenio]');
      if (card) abrirConvenio(card.dataset.convenio);
    });
    zonas.convenios.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var card = e.target.closest('[data-convenio]');
      if (card) { e.preventDefault(); abrirConvenio(card.dataset.convenio); }
    });
  }

  // ── NOVEDADES ─────────────────────────────────────────────
  var CATEGORIAS = {
    paritarias: 'Paritarias', gremial: 'Gremial', salud: 'Salud',
    convenios: 'Convenios', capacitacion: 'Capacitación', legal: 'Legal'
  };

  function ordenarNovedades(items) {
    return items.slice().sort(function (a, b) {
      if (a.destacado !== b.destacado) return a.destacado ? -1 : 1;
      var fa = (a.datos && a.datos.fecha) || '', fb = (b.datos && b.datos.fecha) || '';
      if (fa !== fb) return fa < fb ? 1 : -1;
      return a.orden - b.orden;
    });
  }

  function renderNovedades(items) {
    var datos = window.noticias;
    if (!datos) return;
    vaciar(datos);
    var contador = document.getElementById('contadorNoticias');
    if (!items.length) {
      zonas.novedades.innerHTML = vacio('ph-newspaper', 'Todavía no hay novedades publicadas.');
      if (contador) contador.textContent = '';
      return;
    }
    zonas.novedades.innerHTML = items.map(function (it, i) {
      var d = it.datos || {};
      var cat = CATEGORIAS[d.categoria] ? d.categoria : 'gremial';
      var min = minutosLectura(d.cuerpo);
      var autor = d.autor || 'Comisión Directiva';
      datos[it.id] = {
        id: it.id, tag: CATEGORIAS[cat], tagClass: 'noticia-card__tag--' + cat,
        img: foto(it.fotos[0]), titulo: it.titulo, fecha: fechaLarga(d.fecha),
        readTime: min + ' min de lectura', autor: autor, contenido: cuerpoHTML(d.cuerpo)
      };
      var destacada = i === 0 && it.destacado;
      return '<article class="noticia-card' + (destacada ? ' noticia-card--featured' : '') + '" data-categoria="' + cat + '">' +
        '<div class="noticia-card__img-wrap">' +
          '<span class="noticia-card__tag noticia-card__tag--' + cat + '">' + CATEGORIAS[cat] + '</span>' +
          (it.fotos[0] ? '<img src="' + esc(foto(it.fotos[0])) + '" alt="' + esc(it.titulo) + '" loading="lazy" />' : '') +
        '</div>' +
        '<div class="noticia-card__body">' +
          '<div class="noticia-card__meta">' +
            '<span class="noticia-card__date"><i class="ph ph-calendar-blank"></i> ' + esc(fechaLarga(d.fecha)) + '</span>' +
            '<span class="noticia-card__read-time"><i class="ph ph-clock"></i> ' + min + ' min</span>' +
          '</div>' +
          '<h2 class="noticia-card__title">' + esc(it.titulo) + '</h2>' +
          (d.resumen ? '<p class="noticia-card__excerpt">' + esc(d.resumen) + '</p>' : '') +
          '<div class="noticia-card__footer">' +
            '<div class="noticia-card__author"><div class="noticia-card__author-avatar">S</div><span>' + esc(autor) + '</span></div>' +
            '<button class="noticia-card__link" onclick="abrirNoticia(\'' + it.id + '\')">Leer más <i class="ph ph-arrow-right"></i></button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    if (contador) contador.textContent = 'Mostrando ' + items.length + ' noticia' + (items.length !== 1 ? 's' : '');
    var activo = document.querySelector('.noticias-filtros__btn.active');
    var todas = document.querySelector('.noticias-filtros__btn');
    if (activo && todas && activo !== todas) todas.click();
  }

  function renderPortada(items) {
    var ultimas = items.slice(0, 3);
    if (!ultimas.length) { zonas.portada.innerHTML = vacio('ph-newspaper', 'Todavía no hay novedades publicadas.'); return; }
    zonas.portada.innerHTML = ultimas.map(function (it) {
      var d = it.datos || {};
      var cat = CATEGORIAS[d.categoria] ? d.categoria : 'gremial';
      var url = 'pages/noticias.html?n=' + encodeURIComponent(it.id);
      return '<article class="news-card news-card--link">' +
        '<div class="news-card__img-wrap">' +
          (it.fotos[0] ? '<img src="' + esc(foto(it.fotos[0])) + '" alt="' + esc(it.titulo) + '" loading="lazy" />' : '') +
        '</div>' +
        '<div class="news-card__body">' +
          '<span class="news-card__tag">' + CATEGORIAS[cat] + '</span>' +
          '<h3 class="news-card__title"><a href="' + url + '">' + esc(it.titulo) + '</a></h3>' +
          '<div class="news-card__date"><i class="ph ph-calendar-blank"></i> ' + esc(fechaLarga(d.fecha)) + '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  // ── Botones de compartir en los modales de Tu Casa Propia ─
  var actual = { lote: null, casa: null };
  function envolver(nombre, clave) {
    var original = window[nombre];
    if (typeof original !== 'function') return;
    window[nombre] = function (id) {
      actual[clave] = id;
      return original.apply(this, arguments);
    };
  }
  envolver('abrirModalLote', 'lote');
  envolver('abrirModalCasa', 'casa');

  window.compartirLote = function () {
    var d = window.lotesData || (typeof lotesData !== 'undefined' ? lotesData : {});
    var l = d[actual.lote];
    if (!l) return;
    compartir('🏡 ' + l.titulo + (l.ubicacion ? ' — ' + l.ubicacion : '') + '\nLoteos para afiliados de SEOSEP', enlace('lote', actual.lote));
  };
  window.compartirCasa = function () {
    var d = window.casasData || (typeof casasData !== 'undefined' ? casasData : {});
    var c = d[actual.casa];
    if (!c) return;
    compartir('🏠 ' + c.titulo + (c.precio ? ' — ' + c.precio : '') + '\nViviendas para afiliados de SEOSEP', enlace('casa', actual.casa));
  };

  // ── Abrir directo desde un enlace compartido ──────────────
  function abrirDesdeEnlace() {
    var n = parametro('n'), l = parametro('lote'), c = parametro('casa'), cv = parametro('convenio');
    if (cv && conveniosData[cv]) abrirConvenio(cv);
    if (n && window.noticias && window.noticias[n] && window.abrirNoticia) window.abrirNoticia(n);
    var lotes = window.lotesData || (typeof lotesData !== 'undefined' ? lotesData : null);
    var casas = window.casasData || (typeof casasData !== 'undefined' ? casasData : null);
    if (l && lotes && lotes[l] && window.abrirModalLote) window.abrirModalLote(l);
    if (c && casas && casas[c] && window.abrirModalCasa) window.abrirModalCasa(c, 0);
  }

  // ── Carga ─────────────────────────────────────────────────
  var url = cfg.url + '/rest/v1/contenido_items' +
    '?select=id,seccion,titulo,datos,fotos,destacado,orden' +
    '&visible=eq.true&seccion=in.(' + secciones.join(',') + ')' +
    '&order=orden.asc,creado.desc';

  fetch(url, { headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey } })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (filas) {
      var por = { loteos: [], casas: [], convenios: [], novedades: [] };
      filas.forEach(function (f) { if (por[f.seccion]) { f.fotos = f.fotos || []; por[f.seccion].push(f); } });
      var novedades = ordenarNovedades(por.novedades);
      if (zonas.loteos) renderLoteos(por.loteos);
      if (zonas.casas) renderCasas(por.casas);
      if (zonas.convenios) renderConvenios(por.convenios);
      if (zonas.novedades) renderNovedades(novedades);
      if (zonas.portada) renderPortada(novedades);
    })
    .catch(function () { /* sin conexión: quedan las cards del HTML */ })
    .then(function () {
      clearTimeout(reserva);
      destapar();
      abrirDesdeEnlace();
    });
})();
