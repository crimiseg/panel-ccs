(function () {
  'use strict';

  var CFG = window.CCS_CONFIG;
  var sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY);
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  if (window.CCS_ICON) $('#fav').href = window.CCS_ICON;

  /* ---------- utilidades ---------- */
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  var MONEY = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
  function fmtDate(v) {
    if (!v) return '';
    var m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : String(v);
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function badge(t, c) { return '<span class="badge ' + c + '">' + esc(t) + '</span>'; }

  var toastTimer;
  function toast(msg, bad) {
    var t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (bad ? ' bad' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3800);
  }

  function friendlyError(e) {
    var m = (e && e.message) || String(e);
    if (/duplicate key/i.test(m)) return 'Ya existe un registro con ese valor único (por ejemplo, un folio repetido).';
    if (/row-level security|permission denied/i.test(m)) return 'No tienes permiso para hacer esto. Vuelve a iniciar sesión.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Sin conexión con el servidor. Revisa tu internet.';
    return m;
  }

  /* ---------- modal ---------- */
  function openModal(html, small) {
    var w = $('#modal');
    w.innerHTML = '<div class="modal' + (small ? ' sm' : '') + '" role="dialog" aria-modal="true">' + html + '</div>';
    w.hidden = false;
    document.body.style.overflow = 'hidden';
    w.onclick = function (e) { if (e.target === w) closeModal(); };
    $$('[data-close]', w).forEach(function (b) { b.onclick = closeModal; });
    var first = $('input:not([type=checkbox]),select,textarea', w);
    if (first) first.focus();
    return w;
  }
  function closeModal() {
    var w = $('#modal');
    w.hidden = true;
    w.innerHTML = '';
    document.body.style.overflow = '';
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

  function confirmBox(title, text, okLabel) {
    return new Promise(function (resolve) {
      var w = openModal(
        '<header><h3>' + esc(title) + '</h3><button class="x" data-close aria-label="Cerrar">&times;</button></header>' +
        '<div class="body"><p style="margin:0">' + esc(text) + '</p></div>' +
        '<footer><button class="btn ghost" data-close>Cancelar</button><button class="btn danger" id="cf-ok">' + esc(okLabel) + '</button></footer>', true);
      var done = false;
      $('#cf-ok', w).onclick = function () { done = true; closeModal(); resolve(true); };
      var obs = new MutationObserver(function () { if (w.hidden && !done) { obs.disconnect(); resolve(false); } });
      obs.observe(w, { attributes: true, attributeFilter: ['hidden'] });
    });
  }

  /* ---------- definición de módulos ---------- */
  var PAGO = { pendiente: ['Pendiente', 'warn'], parcial: ['Parcial', 'info'], pagado: ['Pagado', 'ok'] };
  var ESTADO_CURSO = { activo: ['Activo', 'ok'], cerrado: ['Cerrado', 'mut'] };
  var ESTADO_CONST = { valida: ['Válida', 'ok'], revocada: ['Revocada', 'bad'] };
  var ESTADO_SOL = { nueva: ['Nueva', 'warn'], atendida: ['Atendida', 'ok'] };
  var TIPO_ART = { articulo: 'Artículo', revista: 'Revista' };

  function mapBadge(map, key) {
    return { v: function (r) { return (map[r[key]] || [r[key]])[0]; }, h: function (r) { var m = map[r[key]] || [r[key], 'mut']; return badge(m[0], m[1]); } };
  }

  var ENT = {
    inscritos: {
      title: 'Inscritos', sub: 'Personas inscritas a tus cursos y su estado de pago.', table: 'inscritos', singular: 'inscrito',
      select: '*, cursos(nombre)', order: ['created_at', false],
      cols: [
        { l: 'Nombre', v: function (r) { return r.nombre; } },
        { l: 'Correo', v: function (r) { return r.correo; } },
        { l: 'Teléfono', v: function (r) { return r.telefono; } },
        { l: 'Procedencia', v: function (r) { return r.procedencia; } },
        { l: 'Persona', v: function (r) { return r.tipo_persona; } },
        { l: 'CURP', v: function (r) { return r.curp; } },
        { l: 'Corporación', v: function (r) { return r.corporacion; } },
        { l: 'Curso', v: function (r) { return r.cursos && r.cursos.nombre; } },
        { l: 'Comprobante', v: function (r) { return r.comprobante_path ? 'Sí' : 'No'; } },
        Object.assign({ l: 'Pago' }, mapBadge(PAGO, 'estado_pago')),
        { l: 'Monto', v: function (r) { return MONEY.format(r.monto || 0); }, c: function (r) { return r.monto; } }
      ],
      extra: function (r) { return r.comprobante_path ? '<button class="btn ghost sm" data-act="comp" data-id="' + esc(r.id) + '" title="Abrir el comprobante de pago">Ver comprobante</button>' : ''; },
      fields: [
        { k: 'nombre', l: 'Nombre completo', req: true },
        { k: 'correo', l: 'Correo', type: 'email', half: true },
        { k: 'telefono', l: 'Teléfono', half: true },
        { k: 'procedencia', l: 'Procedencia' },
        { k: 'tipo_persona', l: 'Tipo de persona', type: 'select', half: true, opts: [['', '—'], ['Física', 'Física'], ['Moral', 'Moral']] },
        { k: 'curp', l: 'CURP', half: true },
        { k: 'corporacion', l: 'Corporación', type: 'select', opts: [['', '—'], ['Policía Municipal', 'Policía Municipal'], ['Policía Estatal', 'Policía Estatal'], ['Guardia Nacional', 'Guardia Nacional'], ['Protección Federal', 'Protección Federal'], ['Policía Ministerial', 'Policía Ministerial'], ['Policía de Investigación', 'Policía de Investigación'], ['Otra', 'Otra']] },
        { k: 'curso_id', l: 'Curso', type: 'select', src: 'cursos' },
        { k: 'estado_pago', l: 'Estado de pago', type: 'select', half: true, def: 'pendiente', opts: [['pendiente', 'Pendiente'], ['parcial', 'Parcial'], ['pagado', 'Pagado']] },
        { k: 'monto', l: 'Monto pagado (MXN)', type: 'number', half: true, def: 0 },
        { k: 'notas', l: 'Notas', type: 'textarea' }
      ]
    },
    solicitudes: {
      title: 'Solicitudes de información', sub: 'Personas que pidieron informes desde la página pública. Respóndeles por WhatsApp o correo.', table: 'solicitudes', singular: 'solicitud',
      select: '*, cursos(nombre)', order: ['created_at', false],
      cols: [
        { l: 'Fecha', v: function (r) { return fmtDate(r.created_at); }, c: function (r) { return r.created_at; } },
        { l: 'Nombre', v: function (r) { return r.nombre; } },
        { l: 'WhatsApp / teléfono', v: function (r) { return r.telefono; } },
        { l: 'Correo', v: function (r) { return r.correo; } },
        { l: 'Curso', v: function (r) { return r.cursos && r.cursos.nombre; } },
        { l: 'Mensaje', v: function (r) { var m = r.mensaje || ''; return m.length > 60 ? m.slice(0, 60) + '…' : m; } },
        Object.assign({ l: 'Estado' }, mapBadge(ESTADO_SOL, 'estado'))
      ],
      fields: [
        { k: 'nombre', l: 'Nombre', req: true },
        { k: 'telefono', l: 'WhatsApp / teléfono', half: true },
        { k: 'correo', l: 'Correo', type: 'email', half: true },
        { k: 'curso_id', l: 'Curso', type: 'select', src: 'cursos' },
        { k: 'mensaje', l: 'Mensaje', type: 'textarea' },
        { k: 'estado', l: 'Estado', type: 'select', def: 'nueva', opts: [['nueva', 'Nueva'], ['atendida', 'Atendida']] },
        { k: 'notas', l: 'Notas internas', type: 'textarea' }
      ]
    },
    constancias: {
      title: 'Constancias', sub: 'Folios emitidos. Cualquiera puede validarlos con su folio en la página pública.', table: 'constancias', singular: 'constancia',
      select: '*', order: ['created_at', false],
      groupBy: function (r) { return r.curso; },
      cols: [
        { l: 'Núm.', v: function (r) { return r.numero; } }, { l: 'Folio', v: function (r) { return r.folio; }, h: function (r) { return '<span class="mono">' + esc(r.folio) + '</span>'; } },
        { l: 'Nombre', v: function (r) { return r.nombre; } },
        { l: 'Curso', v: function (r) { return r.curso; } },
        { l: 'Horas', v: function (r) { return r.horas; } }, { l: 'Emisión', v: function (r) { return fmtDate(r.fecha_emision); } },
        Object.assign({ l: 'Estado' }, mapBadge(ESTADO_CONST, 'estado'))
      ],
      fields: [
        { k: 'numero', l: 'Número de constancia', type: 'number', half: true }, { k: 'horas', l: 'Horas', type: 'number', half: true }, { k: 'folio', l: 'Folio', req: true, suggest: true },
        { k: 'inscrito_id', l: 'Inscrito (opcional, rellena nombre y curso)', type: 'select', src: 'inscritos' },
        { k: 'nombre', l: 'Nombre en la constancia', req: true },
        { k: 'curso', l: 'Curso', req: true },
        { k: 'fecha_emision', l: 'Fecha de emisión', type: 'date', half: true, def: 'today' },
        { k: 'estado', l: 'Estado', type: 'select', half: true, def: 'valida', opts: [['valida', 'Válida'], ['revocada', 'Revocada']] }
      ],
      extra: function (r) { return '<button class="btn ghost sm" data-act="link" data-id="' + esc(r.id) + '" title="Copiar enlace de validación">Enlace</button>' +
        '<button class="btn ghost sm" data-act="pdfver" data-id="' + esc(r.id) + '">Ver PDF</button><button class="btn ghost sm" data-act="pdfup" data-id="' + esc(r.id) + '">Subir PDF</button>'; }
    },
    cursos: {
      title: 'Cursos', sub: 'Catálogo de cursos, fechas y precios.', table: 'cursos', singular: 'curso',
      select: '*', order: ['created_at', false],
      cols: [
        { l: 'Curso', v: function (r) { return r.nombre; } },
        { l: 'Área', v: function (r) { return r.area; } },
        { l: 'Horas', v: function (r) { return r.horas; } },
        { l: 'Precio', v: function (r) { return r.precio == null ? '' : MONEY.format(r.precio); }, c: function (r) { return r.precio; } },
        { l: 'Inicio', v: function (r) { return fmtDate(r.fecha_inicio); } },
        { l: 'Modalidad', v: function (r) { return r.modalidad; } },
        Object.assign({ l: 'Estado' }, mapBadge(ESTADO_CURSO, 'estado'))
      ],
      extra: function (r) {
        return '<button class="btn ghost sm" data-act="linkins" data-id="' + esc(r.id) + '" title="Copiar enlace de inscripción">Inscripción</button>' +
          '<button class="btn ghost sm" data-act="linkinf" data-id="' + esc(r.id) + '" title="Copiar enlace para pedir informes">Informes</button>' +
          '<button class="btn ghost sm" data-act="wa" data-id="' + esc(r.id) + '" title="Ver y copiar el mensaje de WhatsApp">WhatsApp</button>';
      },
      fields: [
        { k: 'nombre', l: 'Nombre del curso', req: true },
        { k: 'area', l: 'Área', half: true },
        { k: 'modalidad', l: 'Modalidad', half: true },
        { k: 'horas', l: 'Horas', type: 'number', half: true },
        { k: 'precio', l: 'Precio (MXN)', type: 'number', half: true },
        { k: 'fecha_inicio', l: 'Fecha de inicio', type: 'date', half: true },
        { k: 'estado', l: 'Estado', type: 'select', half: true, def: 'activo', opts: [['activo', 'Activo'], ['cerrado', 'Cerrado']] }
      ]
    },
    articulos: {
      title: 'Artículos y revista', sub: 'Contenido publicado en el sitio. Solo lo marcado como publicado es visible al público.', table: 'articulos', singular: 'artículo',
      select: '*', order: ['created_at', false],
      cols: [
        { l: 'Título', v: function (r) { return r.titulo; } },
        { l: 'Tipo', v: function (r) { return TIPO_ART[r.tipo] || r.tipo; } },
        { l: 'Publicado', v: function (r) { return r.publicado ? 'Publicado' : 'Borrador'; }, h: function (r) { return r.publicado ? badge('Publicado', 'ok') : badge('Borrador', 'mut'); } },
        { l: 'Creado', v: function (r) { return fmtDate(r.created_at); } }
      ],
      fields: [
        { k: 'titulo', l: 'Título', req: true },
        { k: 'tipo', l: 'Tipo', type: 'select', half: true, def: 'articulo', opts: [['articulo', 'Artículo'], ['revista', 'Revista']] },
        { k: 'archivo_url', l: 'Enlace al archivo (PDF)', type: 'url', half: true },
        { k: 'contenido', l: 'Contenido', type: 'textarea' },
        { k: 'publicado', l: 'Publicado en el sitio', type: 'checkbox' }
      ]
    }
  };

  var NAV = [
    ['inicio', 'Inicio', '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'],
    ['inscritos', 'Inscritos', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>'],
    ['solicitudes', 'Solicitudes', '<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12h5"/>'],
    ['constancias', 'Constancias', '<path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4"/><path d="M10 13h6M10 17h6"/>'],
    ['cursos', 'Cursos', '<path d="M3 6l9-3 9 3-9 3z"/><path d="M7 8.5V14c0 1.5 2.2 3 5 3s5-1.5 5-3V8.5"/>'],
    ['articulos', 'Artículos y revista', '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M9 9h6M9 13h6"/>']
  ];

  /* ---------- sesión ---------- */
  var currentUser = null;

  function renderLogin(msg) {
    document.body.classList.remove('nav-open');
    $('#app').innerHTML =
      '<div class="login"><form class="login-card" id="lf" novalidate>' +
      '<img class="logo" alt="CCS Criminología y Seguridad Privada SC" src="' + window.CCS_LOGO + '">' +
      '<h1>Panel de administración</h1><p class="sub">Acceso exclusivo para personal autorizado</p>' +
      (msg ? '<div class="err">' + esc(msg) + '</div>' : '') +
      '<label class="f"><span>Correo electrónico</span><input class="in" type="email" name="email" autocomplete="username" required></label>' +
      '<label class="f"><span>Contraseña</span><input class="in" type="password" name="password" autocomplete="current-password" required></label>' +
      '<button class="btn block" type="submit">Entrar</button>' +
      '<div class="login-foot">CCS · Criminología y Seguridad Privada SC</div></form></div>';
    $('#lf').onsubmit = async function (e) {
      e.preventDefault();
      var f = e.target, btn = $('button', f);
      var email = f.email.value.trim(), pass = f.password.value;
      if (!email || !pass) return renderLogin('Escribe tu correo y tu contraseña.');
      btn.disabled = true; btn.textContent = 'Entrando…';
      var res = await sb.auth.signInWithPassword({ email: email, password: pass });
      if (res.error) {
        var bad = /invalid login/i.test(res.error.message);
        return renderLogin(bad ? 'Correo o contraseña incorrectos.' : friendlyError(res.error));
      }
      boot();
    };
  }

  async function boot() {
    var s = await sb.auth.getSession();
    var session = s.data && s.data.session;
    if (!session) return renderLogin();
    var adm = await sb.from('admins').select('user_id').eq('user_id', session.user.id).maybeSingle();
    if (adm.error || !adm.data) {
      await sb.auth.signOut();
      return renderLogin('Esta cuenta no tiene permisos de administrador.');
    }
    currentUser = session.user;
    renderShell();
    route();
  }

  function renderShell() {
    var nav = NAV.map(function (n) {
      return '<a href="#/' + n[0] + '" data-r="' + n[0] + '"><svg viewBox="0 0 24 24">' + n[2] + '</svg><span>' + esc(n[1]) + '</span></a>';
    }).join('');
    $('#app').innerHTML =
      '<div class="shell"><aside class="side"><div class="brand"><img alt="CCS" src="' + window.CCS_LOGO + '"></div>' +
      '<nav class="nav">' + nav + '</nav>' +
      '<div class="who"><b>' + esc(currentUser.email) + '</b><button class="btn ghost sm" id="logout">Cerrar sesión</button></div></aside>' +
      '<div class="scrim" id="scrim"></div>' +
      '<div class="main"><div class="top"><button class="burger" id="burger" aria-label="Menú">&#9776;</button><img alt="CCS" src="' + window.CCS_LOGO + '"></div>' +
      '<main class="content" id="view"></main></div></div>';
    $('#logout').onclick = async function () { await sb.auth.signOut(); currentUser = null; renderLogin(); };
    $('#burger').onclick = function () { document.body.classList.toggle('nav-open'); };
    $('#scrim').onclick = function () { document.body.classList.remove('nav-open'); };
  }

  /* ---------- router ---------- */
  function route() {
    if (!currentUser) return;
    var r = (location.hash.replace(/^#\//, '') || 'inicio');
    if (r !== 'inicio' && !ENT[r]) r = 'inicio';
    $$('.nav a').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-r') === r); });
    document.body.classList.remove('nav-open');
    if (r === 'inicio') renderHome(); else renderList(r);
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  /* ---------- inicio ---------- */
  async function renderHome() {
    var v = $('#view');
    v.innerHTML = '<div class="ph"><div><h1>Inicio</h1><p>Resumen general de CCS.</p></div></div><div class="empty">Cargando…</div>';
    function cnt(q) { return q.then(function (r) { return r.count || 0; }); }
    try {
      var res = await Promise.all([
        cnt(sb.from('cursos').select('*', { count: 'exact', head: true }).eq('estado', 'activo')),
        cnt(sb.from('inscritos').select('*', { count: 'exact', head: true })),
        cnt(sb.from('inscritos').select('*', { count: 'exact', head: true }).neq('estado_pago', 'pagado')),
        cnt(sb.from('constancias').select('*', { count: 'exact', head: true }).eq('estado', 'valida')),
        sb.from('inscritos').select('nombre,estado_pago,created_at,cursos(nombre)').order('created_at', { ascending: false }).limit(10),
        sb.from('constancias').select('folio,nombre,curso').order('created_at', { ascending: false }).limit(10)
      ]);
      var ins = res[4].data || [], con = res[5].data || [];
      function stat(n, l) { return '<div class="stat"><div class="n">' + n + '</div><div class="l">' + esc(l) + '</div></div>'; }
      var li1 = ins.length ? ins.map(function (r) {
        var m = PAGO[r.estado_pago] || [r.estado_pago, 'mut'];
        return '<li><span>' + esc(r.nombre) + '<br><small>' + esc((r.cursos && r.cursos.nombre) || 'Sin curso') + '</small></span>' + badge(m[0], m[1]) + '</li>';
      }).join('') : '<li class="empty" style="display:block">Aún no hay inscritos.</li>';
      var li2 = con.length ? con.map(function (r) {
        return '<li><span>' + esc(r.nombre) + '<br><small>' + esc(r.curso) + '</small></span><span class="mono">' + esc(r.folio) + '</span></li>';
      }).join('') : '<li class="empty" style="display:block">Aún no hay constancias.</li>';
      v.innerHTML =
        '<div class="ph"><div><h1>Inicio</h1><p>Resumen general de CCS.</p></div><div class="acts">' +
        '<a class="btn" href="#/inscritos">+ Nuevo inscrito</a><a class="btn ghost" href="#/constancias">+ Nueva constancia</a></div></div>' +
        '<div class="stats">' + stat(res[0], 'Cursos activos') + stat(res[1], 'Inscritos') + stat(res[2], 'Pagos pendientes o parciales') + stat(res[3], 'Constancias válidas') + '</div>' +
        '<div class="grid2"><div class="card"><h2>Últimos inscritos</h2><ul class="mini">' + li1 + '</ul></div>' +
        '<div class="card"><h2>Últimas constancias</h2><ul class="mini">' + li2 + '</ul></div></div>';
    } catch (e) {
      v.innerHTML = '<div class="err">' + esc(friendlyError(e)) + '</div>';
    }
  }

  /* ---------- listados ---------- */
  var state = { rows: [], ent: null, key: null };

  async function renderList(key) {
    var ent = ENT[key];
    state.ent = ent; state.key = key; state.open = {};
    var v = $('#view');
    v.innerHTML =
      '<div class="ph"><div><h1>' + esc(ent.title) + '</h1><p>' + esc(ent.sub) + '</p></div><div class="acts">' +
      '<button class="btn ghost" id="exp">Exportar CSV</button><button class="btn" id="new">+ Nuevo</button></div></div>' +
      '<div class="tools"><input class="in" id="q" type="search" placeholder="Buscar…" aria-label="Buscar"><span class="cnt" id="cnt"></span></div>' +
      '<div class="tw"><table><thead><tr>' + ent.cols.map(function (c) { return '<th>' + esc(c.l) + '</th>'; }).join('') + '<th></th></tr></thead><tbody id="tb"><tr><td colspan="' + (ent.cols.length + 1) + '" class="empty">Cargando…</td></tr></tbody></table></div>';
    $('#new').onclick = function () { openForm(null); };
    $('#exp').onclick = exportCsv;
    $('#q').oninput = drawRows;
    $('#tb').onclick = onRowAction;
    $('#tb').onkeydown = function (e) {
      var g = e.target.closest && e.target.closest('tr.grp');
      if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleGroup(g); }
    };
    await load();
  }

  async function load() {
    var ent = state.ent;
    var res = await sb.from(ent.table).select(ent.select).order(ent.order[0], { ascending: ent.order[1] }).limit(1000);
    if (res.error) {
      $('#tb').innerHTML = '<tr><td colspan="' + (ent.cols.length + 1) + '"><div class="err" style="margin:8px">' + esc(friendlyError(res.error)) + '</div></td></tr>';
      return;
    }
    state.rows = res.data || [];
    drawRows();
  }

  function rowText(r) { return state.ent.cols.map(function (c) { return String(c.v(r) == null ? '' : c.v(r)); }).join(' ').toLowerCase(); }

  function drawRows() {
    var ent = state.ent, q = ($('#q') ? $('#q').value : '').trim().toLowerCase();
    var rows = q ? state.rows.filter(function (r) { return rowText(r).indexOf(q) !== -1; }) : state.rows;
    $('#cnt').textContent = rows.length + (rows.length === 1 ? ' registro' : ' registros');
    if (!rows.length) {
      $('#tb').innerHTML = '<tr><td colspan="' + (ent.cols.length + 1) + '" class="empty">' + (state.rows.length ? 'Sin resultados para esa búsqueda.' : 'Todavía no hay registros. Pulsa “+ Nuevo” para agregar el primero.') + '</td></tr>';
      return;
    }
    if (ent.groupBy) return drawGrouped(rows, q);
    $('#tb').innerHTML = rows.map(function (r) {
      var tds = ent.cols.map(function (c) { return '<td>' + (c.h ? c.h(r) : esc(c.v(r))) + '</td>'; }).join('');
      var extra = ent.extra ? ent.extra(r) : '';
      return '<tr>' + tds + '<td class="act">' + extra +
        '<button class="btn ghost sm" data-act="edit" data-id="' + esc(r.id) + '">Editar</button>' +
        '<button class="btn ghost sm" data-act="del" data-id="' + esc(r.id) + '" style="color:var(--bad)">Eliminar</button></td></tr>';
    }).join('');
  }

  /* ---------- carpetas por grupo (p. ej. constancias por curso) ---------- */
  function normKey(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  var FOLDER = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';

  function drawGrouped(rows, q) {
    var ent = state.ent, groups = [], idx = {};
    state.open = state.open || {};
    rows.forEach(function (r) {
      var raw = String(ent.groupBy(r) || '').replace(/\s+/g, ' ').trim();
      var k = normKey(raw) || '(sin curso)';
      if (!idx[k]) { idx[k] = { key: k, label: raw || 'Sin curso', rows: [] }; groups.push(idx[k]); }
      idx[k].rows.push(r);
    });
    $('#cnt').textContent = rows.length + (rows.length === 1 ? ' registro' : ' registros') + ' en ' + groups.length + (groups.length === 1 ? ' carpeta' : ' carpetas');
    var span = ent.cols.length + 1;
    $('#tb').innerHTML = groups.map(function (g) {
      var open = !!q || !!state.open[g.key];
      var head = '<tr class="grp' + (open ? ' open' : '') + '" data-grp="' + esc(g.key) + '" tabindex="0" role="button" aria-expanded="' + open + '">' +
        '<td colspan="' + span + '"><span class="grp-ico">' + FOLDER + '</span><span class="grp-name">' + esc(g.label) + '</span>' +
        '<span class="grp-n">' + g.rows.length + (g.rows.length === 1 ? ' constancia' : ' constancias') + '</span><span class="grp-caret" aria-hidden="true">›</span></td></tr>';
      if (!open) return head;
      return head + g.rows.map(function (r) {
        var tds = ent.cols.map(function (c) { return '<td>' + (c.h ? c.h(r) : esc(c.v(r))) + '</td>'; }).join('');
        var extra = ent.extra ? ent.extra(r) : '';
        return '<tr class="grp-r">' + tds + '<td class="act">' + extra +
          '<button class="btn ghost sm" data-act="edit" data-id="' + esc(r.id) + '">Editar</button>' +
          '<button class="btn ghost sm" data-act="del" data-id="' + esc(r.id) + '" style="color:var(--bad)">Eliminar</button></td></tr>';
      }).join('');
    }).join('');
  }

  function toggleGroup(tr) {
    var k = tr.getAttribute('data-grp');
    state.open = state.open || {};
    state.open[k] = !state.open[k];
    drawRows();
  }

  function pdfPath(row) { return String(row.folio).replace(/[^A-Za-z0-9._-]/g, '_') + '.pdf'; }

  function openMensajeWa(row) {
    var msg = (window.MENSAJES_WA || {})[row.id];
    var w = openModal(
      '<header><h3>Mensaje de WhatsApp</h3><button class="x" data-close aria-label="Cerrar">&times;</button></header>' +
      '<div class="body"><p style="margin:0 0 10px"><b>' + esc(row.nombre) + '</b></p>' +
      (msg ? '<textarea id="wa-txt" readonly rows="16" style="width:100%">' + esc(msg) + '</textarea>'
           : '<p style="margin:0">Pendiente de temario: este curso todavía no tiene mensaje.</p>') +
      '</div><footer><button class="btn ghost" data-close>Cerrar</button>' +
      (msg ? '<button class="btn" id="wa-copy">Copiar mensaje</button>' : '') + '</footer>');
    if (!msg) return;
    $('#wa-copy', w).onclick = async function () {
      try { await navigator.clipboard.writeText(msg); toast('Mensaje copiado'); }
      catch (_) { $('#wa-txt', w).select(); toast('Selecciona y copia el texto', true); }
    };
  }

  function findRow(id) { return state.rows.filter(function (r) { return String(r.id) === String(id); })[0]; }

  async function onRowAction(e) {
    var b = e.target.closest('button[data-act]');
    if (!b) {
      var g = e.target.closest('tr.grp');
      if (g && state.ent && state.ent.groupBy) toggleGroup(g);
      return;
    }
    var row = findRow(b.getAttribute('data-id'));
    if (!row) return;
    var act = b.getAttribute('data-act');
    if (act === 'edit') return openForm(row);
    if (act === 'link') {
      var url = new URL('validar.html?folio=' + encodeURIComponent(row.folio), location.href).href;
      try { await navigator.clipboard.writeText(url); toast('Enlace de validación copiado'); }
      catch (_) { window.prompt('Copia este enlace de validación:', url); }
      return;
    }
    if (act === 'linkins' || act === 'linkinf') {
      var pg = act === 'linkins' ? 'inscripcion.html' : 'informes.html';
      var u2 = new URL(pg + '?curso=' + encodeURIComponent(row.id), 'https://crimiseg.github.io/panel-ccs/').href;
      try { await navigator.clipboard.writeText(u2); toast(act === 'linkins' ? 'Enlace de inscripción copiado' : 'Enlace de informes copiado'); }
      catch (_) { window.prompt('Copia este enlace:', u2); }
      return;
    }
    if (act === 'wa') return openMensajeWa(row);
    if (act === 'pdfver') {
      var pv = await sb.storage.from('constancias').createSignedUrl(pdfPath(row), 300);
      if (pv.error || !pv.data) return toast('Este folio todavía no tiene PDF', true);
      window.open(pv.data.signedUrl, '_blank', 'noopener');
      return;
    }
    if (act === 'pdfup') {
      var inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'application/pdf';
      inp.onchange = async function () {
        var f = inp.files[0];
        if (!f) return;
        if (f.type !== 'application/pdf' || f.size > 5242880) return toast('Elige un PDF de 5 MB como máximo', true);
        var up = await sb.storage.from('constancias').upload(pdfPath(row), f, { contentType: 'application/pdf', upsert: true });
        if (up.error) return toast('No se pudo subir el PDF', true);
        toast('PDF guardado en ' + row.folio);
      };
      inp.click();
      return;
    }
    if (act === 'comp') {
      var sg = await sb.storage.from('comprobantes').createSignedUrl(row.comprobante_path, 300);
      if (sg.error || !sg.data) return toast('No se pudo abrir el comprobante', true);
      window.open(sg.data.signedUrl, '_blank', 'noopener');
      return;
    }
    if (act === 'del') {
      var ok = await confirmBox('Eliminar ' + state.ent.singular, 'Esta acción no se puede deshacer. ¿Eliminar este registro?', 'Eliminar');
      if (!ok) return;
      var res = await sb.from(state.ent.table).delete().eq('id', row.id);
      if (res.error) return toast(friendlyError(res.error), true);
      if (state.ent.table === 'constancias') await sb.storage.from('constancias').remove([pdfPath(row)]);
      toast('Registro eliminado');
      load();
    }
  }

  /* ---------- CSV ---------- */
  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita fórmulas en Excel
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function exportCsv() {
    var ent = state.ent;
    var head = ent.cols.map(function (c) { return csvCell(c.l); }).join(',');
    var lines = state.rows.map(function (r) {
      return ent.cols.map(function (c) { return csvCell(c.c ? c.c(r) : c.v(r)); }).join(',');
    });
    var blob = new Blob(['\ufeff' + head + '\r\n' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ccs-' + state.key + '-' + today() + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  /* ---------- formulario ---------- */
  async function loadOptions(src) {
    if (src === 'cursos') {
      var c = await sb.from('cursos').select('id,nombre').order('nombre');
      return (c.data || []).map(function (r) { return { v: r.id, l: r.nombre }; });
    }
    if (src === 'inscritos') {
      var i = await sb.from('inscritos').select('id,nombre,cursos(nombre)').order('nombre');
      return (i.data || []).map(function (r) { return { v: r.id, l: r.nombre, nombre: r.nombre, curso: r.cursos && r.cursos.nombre }; });
    }
    return [];
  }

  async function openForm(row) {
    var ent = state.ent, key = state.key;
    var srcs = {};
    for (var i = 0; i < ent.fields.length; i++) {
      var f = ent.fields[i];
      if (f.src && !srcs[f.src]) srcs[f.src] = await loadOptions(f.src);
    }
    function val(f) {
      if (row) return row[f.k];
      if (f.def === 'today') return today();
      return f.def;
    }
    function input(f) {
      var v = val(f), name = ' name="' + esc(f.k) + '"';
      if (f.type === 'checkbox') return '<label class="chk"><input type="checkbox"' + name + (v ? ' checked' : '') + '><span>' + esc(f.l) + '</span></label>';
      var req = f.req ? ' required' : '';
      var ctl;
      if (f.type === 'textarea') ctl = '<textarea class="in"' + name + req + '>' + esc(v) + '</textarea>';
      else if (f.type === 'select') {
        var opts = f.src ? [['', '— Sin asignar —']].concat(srcs[f.src].map(function (o) { return [o.v, o.l]; })) : f.opts;
        ctl = '<select class="in"' + name + req + '>' + opts.map(function (o) {
          return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v == null ? '' : v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
        }).join('') + '</select>';
      } else {
        var t = f.type || 'text', step = t === 'number' ? ' step="any" min="0"' : '';
        ctl = '<input class="in" type="' + t + '"' + name + step + req + ' value="' + esc(v) + '">';
        if (f.suggest) ctl = '<div class="inline">' + ctl + '<button type="button" class="btn ghost sm" id="sug">Sugerir</button></div>';
      }
      return '<label class="f"><span>' + esc(f.l) + (f.req ? ' <i>*</i>' : '') + '</span>' + ctl + '</label>';
    }
    if (key === 'constancias' && !row) { var ult = await sb.from('constancias').select('numero').not('numero', 'is', null).order('numero', { ascending: false }).limit(1); var sig = ult.data && ult.data[0] ? ult.data[0].numero + 1 : ''; ent = Object.assign({}, ent, { fields: ent.fields.map(function (f) { return f.k === 'numero' ? Object.assign({}, f, { def: sig }) : f; }) }); } var body = '', pend = [];
    ent.fields.forEach(function (f) {
      if (f.half) { pend.push(input(f)); if (pend.length === 2) { body += '<div class="row2">' + pend.join('') + '</div>'; pend = []; } }
      else { if (pend.length) { body += '<div class="row2">' + pend.join('') + '</div>'; pend = []; } body += input(f); }
    });
    if (pend.length) body += '<div class="row2">' + pend.join('') + '</div>';

    var w = openModal(
      '<form id="ef" novalidate><header><h3>' + (row ? 'Editar ' : 'Nuevo ') + esc(ent.singular) + '</h3><button type="button" class="x" data-close aria-label="Cerrar">&times;</button></header>' +
      '<div class="body"><div id="ferr"></div>' + body + '</div>' +
      '<footer><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn" type="submit">Guardar</button></footer></form>');

    if (key === 'constancias') {
      var sel = $('select[name=inscrito_id]', w);
      sel.onchange = function () {
        var o = srcs.inscritos.filter(function (x) { return x.v === sel.value; })[0];
        if (!o) return;
        var n = $('input[name=nombre]', w), c = $('input[name=curso]', w);
        if (!n.value) n.value = o.nombre || '';
        if (!c.value && o.curso) c.value = o.curso;
      };
      $('#sug', w).onclick = async function () {
        var last = await sb.from('constancias').select('folio').order('created_at', { ascending: false }).limit(1);
        var f = last.data && last.data[0] && last.data[0].folio, out = 'CCS-XXX-' + new Date().getFullYear() + '-001';
        var m = f && f.match(/^(.*?)(\d+)$/);
        if (m) out = m[1] + String(parseInt(m[2], 10) + 1).padStart(m[2].length, '0');
        $('input[name=folio]', w).value = out;
        toast('Folio sugerido: revísalo antes de guardar');
      };
    }

    $('#ef', w).onsubmit = async function (e) {
      e.preventDefault();
      var form = e.target, payload = {}, errBox = $('#ferr', w), btn = $('button[type=submit]', form);
      errBox.innerHTML = '';
      for (var j = 0; j < ent.fields.length; j++) {
        var f = ent.fields[j], el = form.elements[f.k], v;
        if (f.type === 'checkbox') v = el.checked;
        else {
          v = el.value.trim();
          if (f.req && !v) { errBox.innerHTML = '<div class="err">Falta llenar: ' + esc(f.l) + '.</div>'; el.focus(); return; }
          if (v === '') v = null;
          else if (f.type === 'number') { v = Number(v); if (!isFinite(v) || v < 0) { errBox.innerHTML = '<div class="err">' + esc(f.l) + ' debe ser un número válido.</div>'; return; } }
          else if (f.type === 'url' && !/^https?:\/\//i.test(v)) { errBox.innerHTML = '<div class="err">El enlace debe empezar con http:// o https://</div>'; return; }
        }
        payload[f.k] = v;
      }
      if (key === 'constancias') { if ([payload.numero, payload.horas].some(function (n) { return n != null && !Number.isInteger(n); })) { errBox.innerHTML = '<div class="err">Número y horas deben ser enteros.</div>'; return; } if (payload.numero != null) { var dq = sb.from('constancias').select('folio').eq('numero', payload.numero); if (row) dq = dq.neq('id', row.id); var dup = await dq.limit(1); if (dup.data && dup.data.length) { errBox.innerHTML = '<div class="err">Ese número ya lo tiene el folio ' + esc(dup.data[0].folio) + '.</div>'; return; } } } if (key === 'constancias' && payload.folio) payload.folio = payload.folio.toUpperCase();
      if (key === 'inscritos' && payload.monto == null) payload.monto = 0;
      btn.disabled = true; btn.textContent = 'Guardando…';
      var res = row ? await sb.from(ent.table).update(payload).eq('id', row.id) : await sb.from(ent.table).insert(payload);
      if (res.error) {
        btn.disabled = false; btn.textContent = 'Guardar';
        errBox.innerHTML = '<div class="err">' + esc(friendlyError(res.error)) + '</div>';
        return;
      }
      closeModal();
      toast(row ? 'Cambios guardados' : 'Registro creado');
      load();
    };
  }

  /* ---------- arranque ---------- */
  sb.auth.onAuthStateChange(function (ev) {
    if (ev === 'SIGNED_OUT' && currentUser) { currentUser = null; renderLogin('Tu sesión terminó. Vuelve a entrar.'); }
  });
  boot();
})();
