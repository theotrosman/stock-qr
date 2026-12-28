/* ===== LA APLICACIÓN =====
   Entrar, el menú, los productos y lo que comparten todas las pantallas. Cada pantalla está en su archivo: stock.js, ventas.js, etiquetas.js… */
const DEMO = !CONFIG.SUPABASE_URL;
let sb = null, yo = null;
const state = { products: [] };

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugify = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const mini = url => url;  // si las fotos pasan por un servicio que las achica, se arma acá la dirección

/** "hace 3 min", "ayer", "12 abr": para mostrar al lado de cada renglón. */
function relativeTime(iso) {
  const d = new Date(iso), min = Math.floor((Date.now() - d) / 60000);
  if (!iso || isNaN(d)) return '';
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  if (min < 1440) return `hace ${Math.floor(min / 60)} h`;
  if (min < 2880) return 'ayer';
  if (min < 10080) return `hace ${Math.floor(min / 1440)} días`;
  return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
}
const fullTimestamp = iso => iso ? new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

let _toast = 0;
function toast(msg, mal = false) {
  const t = $('toast'); t.textContent = msg; t.className = 'toast show' + (mal ? ' err' : '');
  clearTimeout(_toast); _toast = setTimeout(() => { t.className = 'toast'; }, 2800);
}

/* ---------- EL LINK DE CADA QR ----------
   El mismo código sirve para los dos: al cliente le abre p.html; adentro de Stock, el escáner saca de ahí qué producto es.
   La dirección es corta a propósito: con menos letras el código tiene menos cuadraditos, salen más grandes y se lee de más lejos. */
const Enlace = {
  link: id => new URL('p.html?' + id, location.href.split(/[?#]/)[0]).href,
  /** El número de producto, o 0 si el código no es de acá. */
  leer(t) { const antes = Enlace.link(''), n = String(t).startsWith(antes) ? String(t).slice(antes.length) : ''; return /^\d{1,12}$/.test(n) ? Number(n) : 0; },
};

/* ---------- ENTRAR ----------
   Con usuario y PIN de 6 números, por /api/cuentas. La sesión queda en el dispositivo hasta que la persona toca Salir. */
const cargar = src => new Promise((ok, mal) => document.head.append(Object.assign(document.createElement('script'), { src, onload: ok, onerror: mal })));
async function initAuth() {
  if (DEMO) { await cargar('js/demo.js'); sb = Demo.cliente; return entrar(); }
  await cargar('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js');
  sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && yo) location.reload(); });  // salió, lo desactivaron o le cambiaron el PIN
  await retomar();
}
const avisoEntrada = t => { $('login-error').textContent = t; };
async function retomar() {
  const guardada = Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k));
  $('login-form').classList.toggle('esperando', guardada);  // para que no parpadee el formulario mientras se fija
  const { data, error } = await sb.auth.getSession();
  if (data.session) return entrar();
  if (guardada && error?.name === 'AuthRetryableFetchError') return sinInternet();
  $('login-form').classList.remove('esperando');
}
function sinInternet() {
  $('login-form').classList.add('esperando');
  avisoEntrada('No se pudo conectar. Tu sesión sigue abierta: apenas vuelva internet, entra sola.');
  setTimeout(retomar, 4000);
}
const usuarioPlano = s => String(s).normalize('NFD').replace(/[\u0300-\u036f\s]/g, '').toLowerCase();
const esRepuesto = u => u.includes('@');  // la llave de repuesto: un mail anotado en `admins`, que entra con contraseña
/* Los casilleros son un dibujo encima del campo de verdad, que sigue ahí para el teclado de la computadora y el lector de pantalla. */
function pintarCasas(input, seVe = () => true) {
  const v = input.value;
  input.parentElement.querySelectorAll('.pin-casas i').forEach((x, k) => { x.dataset.n = v[k] ? (seVe(k) ? v[k] : '•') : ''; x.classList.toggle('toca', k === v.length); });
}
const soloNumeros = i => { const v = i.value.replace(/\D/g, '').slice(0, 6); if (i.value !== v) i.value = v; };
let _verPin = false, _recien = -1, _tapar = 0;
const entradaConPin = () => $('login-form').classList.contains('con-pin');
function pintarEntrada() {
  const pin = !esRepuesto($('login-user').value.trim()), i = $('login-pass');
  $('login-form').classList.toggle('con-pin', pin);
  $('login-pass-t').textContent = pin ? 'PIN de 6 números' : 'Contraseña';
  i.inputMode = pin ? 'none' : 'text';
  if (pin) { soloNumeros(i); $('login-cuenta').textContent = `${i.value.length} de 6`; pintarCasas(i, k => _verPin || k === _recien); }
}
/** Cambió el PIN: muestra un momento el último número, como los celulares, y con el sexto entra solo. */
function pinCambio(antes) {
  const i = $('login-pass'); soloNumeros(i); avisoEntrada('');
  _recien = i.value.length > antes ? i.value.length - 1 : -1; pintarEntrada();
  clearTimeout(_tapar); _tapar = setTimeout(() => { _recien = -1; if (entradaConPin()) pintarEntrada(); }, 700);
  if (i.value.length === 6 && antes < 6) $('login-form').requestSubmit();
}
function verClave(si) {
  _verPin = si; $('login-pass').type = si ? 'text' : 'password';
  document.querySelectorAll('#login-ver,[data-k=ver]').forEach(b => { b.textContent = si ? 'Ocultar' : 'Ver'; });
  pintarEntrada();
}
function initEntrada() {
  const i = $('login-pass'); let largo = 0;
  $('login-user').value = localStorage.getItem('us_usuario') || '';
  $('login-user').addEventListener('input', pintarEntrada);
  i.addEventListener('input', () => { if (entradaConPin()) pinCambio(largo); largo = i.value.length; });
  $('login-ver').addEventListener('click', () => verClave(!_verPin));
  $('teclado').addEventListener('click', e => {
    const k = e.target.closest('[data-k]')?.dataset.k; if (!k || $('login-btn').disabled) return;
    if (k === 'ver') return verClave(!_verPin);
    const antes = i.value.length;
    if (k === 'borrar') i.value = i.value.slice(0, -1); else if (antes < 6) i.value += k;
    pinCambio(antes); largo = i.value.length;
  });
  pintarEntrada();
}
async function conPin(usuario, pin) {
  let r, j;
  try {
    r = await fetch('/api/cuentas?a=entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario, pin }) });
    j = await r.json();
  } catch (_) { return r ? 'No se pudo entrar. Probá de nuevo en un minuto.' : 'No hay internet. Probá de nuevo.'; }
  if (!r.ok) return j.error || 'No se pudo entrar. Probá de nuevo en un minuto.';
  const { error } = await sb.auth.setSession({ access_token: j.access_token, refresh_token: j.refresh_token });
  return error ? 'No se pudo entrar. Probá de nuevo en un minuto.' : '';
}
async function conClave(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  return !error ? '' : error.name === 'AuthRetryableFetchError' ? 'No hay internet. Probá de nuevo.' : error.status === 429 ? 'Demasiados intentos. Esperá unos minutos y probá de nuevo.' : 'Usuario o contraseña incorrectos.';
}
async function doLogin(e) {
  e.preventDefault();
  const usuario = $('login-user').value.trim(), clave = $('login-pass').value, f = $('login-form'), pin = entradaConPin();
  const falta = !usuario ? 'Escribí tu usuario.' : pin && clave.length < 6 ? 'El PIN son 6 números.' : !clave ? 'Escribí tu contraseña.' : '';
  avisoEntrada(falta);
  if (falta) { if (!usuario) $('login-user').focus(); return; }
  if ($('login-btn').disabled) return;
  $('login-btn').disabled = true; f.classList.add('entrando');
  const mal = await (pin ? conPin(usuario, clave) : conClave(usuario, clave));
  $('login-btn').disabled = false; f.classList.remove('entrando');
  if (mal) { avisoEntrada(mal); if (pin) { $('login-pass').value = ''; pintarEntrada(); f.classList.remove('mal'); void f.offsetWidth; f.classList.add('mal'); } return; }
  localStorage.setItem('us_usuario', usuario);
  $('login-pass').value = ''; verClave(false);
  await entrar();
}

/* ---------- QUIÉN ENTRÓ Y QUÉ PUEDE ----------
   Acá se decide qué se muestra. Lo que de verdad frena son las reglas de la base (db/schema.sql). */
const PERMISO_DE = { stock: ['escaneo', 'conteo'], etiquetas: ['escaneo', 'catalogo'], productos: 'catalogo', pedidos: 'pedidos', ventas: 'ventas' };  // la que no figura es solo para quien administra
const puede = tab => yo.admin || [].concat(PERMISO_DE[tab] || []).some(p => yo.permisos.includes(p));
async function entrar() {
  const { data, error } = await sb.rpc('panel_yo');
  if (error && !/^PGRST30/.test(error.code || '')) return sinInternet();
  if (error || !data?.activo) {
    await sb.auth.signOut({ scope: 'local' });
    $('login-form').classList.remove('esperando');
    return avisoEntrada(error ? 'Tu sesión se cerró. Volvé a entrar.' : 'Tu usuario está desactivado. Hablá con quien administra.');
  }
  yo = data; await cargarProductos();
  // lo que no puede usar se saca de la página; al salir se recarga, así que no hace falta volver a ponerlo
  document.querySelectorAll('.admin-tabs .tab').forEach(t => { if (!puede(t.dataset.tab)) t.remove(); });
  document.querySelectorAll('#barra [data-ir]').forEach(b => { if (!puede(b.dataset.ir) || yo.admin && b.dataset.ir === 'productos') b.remove(); });
  document.querySelectorAll('.tab-g').forEach(g => { if (!g.querySelector('.tab')) g.remove(); });
  $('login-view').style.display = 'none'; $('admin-view').style.display = 'block';
  $('admin-user').textContent = yo.nombre;
  const primera = document.querySelector('.admin-tabs .tab'); $('sin-permisos').hidden = !!primera;
  if (!primera) return marcarBarra('');
  Pedidos.vigilar(); Control.vigilar();
  (pestana(location.hash.slice(1)) || primera).click();  // al recargar, sigue donde estaba
}

/* ---------- PRODUCTOS ---------- */
async function cargarProductos() { const { data } = await sb.from('products').select('*').order('name'); state.products = data || []; }
const Productos = (() => {
  let busca = '';
  const plano = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function pintar() {
    const q = plano(busca).split(/\s+/).filter(Boolean);
    $('pr-lista').innerHTML = state.products.filter(p => q.every(x => plano(p.name + ' ' + p.sku).includes(x))).map(p => `<button type="button" class="st-item${p.active ? '' : ' apagado'}" data-p="${p.id}"><span class="st-foto">${p.img ? `<img src="${esc(p.img)}" alt="" loading="lazy">` : ''}</span><b>${esc(p.name)}</b>${p.sku ? `<small class="pr-sku">${esc(p.sku)}</small>` : ''}${p.active ? '' : '<span class="tag">No se ofrece</span>'}</button>`).join('')
      || `<div class="caja us-vacio"><p>${busca ? 'No encontré ningún producto con eso.' : 'Todavía no hay productos. Cargá el primero.'}</p></div>`;
  }
  function editar(p) {
    const v = p || { name: '', sku: '', img: '', dibujo: 'caja', active: true };
    openModal(p ? p.name : 'Nuevo producto', `<label class="field"><span>Nombre</span><input name="name" maxlength="120" required value="${esc(v.name)}"></label>
      <label class="field"><span>Código propio (si tiene)</span><input name="sku" maxlength="40" value="${esc(v.sku)}"></label>
      <div class="field"><span>Foto</span><div class="pr-foto"><span class="st-foto" id="pr-ver">${v.img ? `<img src="${esc(v.img)}" alt="">` : ''}</span><label class="btn-ghost">Elegir foto<input type="file" id="pr-archivo" accept="image/*" hidden></label></div><input type="hidden" name="img" value="${esc(v.img || '')}"></div>
      <div class="field"><span>Dibujo del sticker</span><div class="pr-dibujos" role="group">${Escenas.lista.map(([k, n]) => `<label title="${esc(n)}"><input type="radio" name="dibujo" value="${k}"${k === v.dibujo ? ' checked' : ''}><img src="${Escenas.src(k)}" alt="${esc(n)}"></label>`).join('')}</div></div>
      <label class="check-row"><input type="checkbox" name="active"${v.active ? ' checked' : ''}><strong>Se le ofrece al cliente<small>Si está apagado, no se puede pedir desde el QR</small></strong></label>`, () => guardar(p));
    $('pr-archivo').addEventListener('change', e => subir(e.target.files[0]));
  }
  /** Achica la foto y la sube. El nombre lo pone la aplicación, no el archivo. */
  async function subir(archivo) {
    if (!archivo) return;
    try {
      const im = await createImageBitmap(archivo), k = Math.min(1, 900 / Math.max(im.width, im.height)), c = Object.assign(document.createElement('canvas'), { width: im.width * k, height: im.height * k }), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85)), nombre = crypto.randomUUID() + '.jpg', b = sb.storage.from('productos');
      const { error } = await b.upload(nombre, blob, { contentType: 'image/jpeg' }); if (error) throw error;
      const url = b.getPublicUrl(nombre).data.publicUrl;
      $('modal-form').elements.img.value = url; $('pr-ver').innerHTML = `<img src="${esc(url)}" alt="">`;
    } catch (_) { $('modal-msg').textContent = 'No se pudo subir la foto. Probá con otra.'; }
  }
  async function guardar(p) {
    const f = $('modal-form').elements, datos = { name: f.name.value.trim().replace(/\s+/g, ' '), sku: f.sku.value.trim(), img: f.img.value || null, dibujo: f.dibujo.value, active: f.active.checked };
    if (!datos.name) { $('modal-msg').textContent = 'Falta el nombre.'; return; }
    const { error } = await (p ? sb.from('products').update(datos).eq('id', p.id) : sb.from('products').insert(datos));
    if (error) { $('modal-msg').textContent = error.code ? error.message : 'No hay internet. Probá de nuevo.'; return; }
    closeModal(); toast('Listo, guardado'); await cargarProductos(); pintar();
  }
  document.addEventListener('DOMContentLoaded', () => {
    $('pr-nuevo').addEventListener('click', () => editar());
    $('pr-buscar').addEventListener('input', e => { busca = e.target.value; pintar(); });
    $('pr-lista').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) editar(state.products.find(p => p.id === Number(b.dataset.p))); });
  });
  return { abrir: pintar };
})();

/* ---------- LA VENTANA DE EDITAR ---------- */
let saveHandler = null, _antes = '';
const enModal = () => JSON.stringify([...$('modal-form').elements].map(x => x.type === 'checkbox' || x.type === 'radio' ? x.checked : x.value));
function openModal(titulo, html, guardar) {
  $('modal-title').textContent = titulo; $('modal-form').innerHTML = html; $('modal-msg').textContent = '';
  saveHandler = guardar; $('modal-save').hidden = !guardar; $('modal-cancel').textContent = guardar ? 'Cancelar' : 'Cerrar';
  $('modal').style.display = 'flex'; $('modal-form').scrollTop = 0; queueMicrotask(() => { _antes = enModal(); });
}
function closeModal() { $('modal').style.display = 'none'; saveHandler = null; }
function cerrarModal() { if (!saveHandler || enModal() === _antes || confirm('Tenés cambios sin guardar. ¿Salir igual?')) closeModal(); }
const formVal = name => $('modal-form').elements[name]?.value ?? '';
const checkedVals = name => [...$('modal-form').querySelectorAll(`input[name="${name}"]:checked`)].map(i => i.value);

/* ---------- EL MENÚ ---------- */
const pestana = k => /^[a-z]+$/.test(k || '') && document.querySelector(`.admin-tabs .tab[data-tab="${k}"]`);
const tabActiva = () => document.querySelector('.admin-tabs .tab.active')?.dataset.tab;
const ABRIR = { stock: () => Stock.abrir(), etiquetas: () => Etiquetas.abrir(), productos: () => Productos.abrir(), ventas: () => Ventas.abrir(), pedidos: () => Pedidos.abrir(), resumenes: () => Control.abrirResumenes(), sorpresa: () => Control.abrirSorpresa(), usuarios: () => Usuarios.abrir() };
function marcarBarra(tab) {
  let hay = false;
  document.querySelectorAll('#barra [data-ir]').forEach(b => { const si = b.dataset.ir === tab; hay = hay || si; b.classList.toggle('on', si); b.toggleAttribute('aria-current', si); });
  $('barra-mas').classList.toggle('on', !hay);
}
function abrirMenu(si) {
  $('menu').classList.toggle('abierta', si); $('velo').hidden = !si;
  $('barra-mas').setAttribute('aria-expanded', String(si)); document.body.classList.toggle('con-menu', si);
}
document.addEventListener('DOMContentLoaded', () => {
  document.title = CONFIG.NEGOCIO; document.documentElement.style.setProperty('--acento', CONFIG.COLOR);
  document.querySelectorAll('[data-negocio]').forEach(x => { x.textContent = CONFIG.NEGOCIO; });
  document.querySelector('.admin-tabs').addEventListener('click', e => {
    const t = e.target.closest('.tab'); if (!t) return;
    document.querySelectorAll('.tab,.tab-panel').forEach(x => x.classList.remove('active'));
    t.classList.add('active'); $('tab-' + t.dataset.tab).classList.add('active');
    window.scrollTo(0, 0); abrirMenu(false); marcarBarra(t.dataset.tab);
    if (location.hash !== '#' + t.dataset.tab) history.pushState(null, '', '#' + t.dataset.tab);
    ABRIR[t.dataset.tab]();
  });
  document.querySelectorAll('#barra [data-ir]').forEach(b => b.addEventListener('click', () => pestana(b.dataset.ir).click()));
  $('barra-mas').addEventListener('click', () => abrirMenu(!$('menu').classList.contains('abierta')));
  $('velo').addEventListener('click', () => abrirMenu(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { abrirMenu(false); if ($('modal').style.display === 'flex') cerrarModal(); } });
  // Atrás: primero cierra lo que esté abierto; si no hay nada, vuelve a la pantalla anterior
  window.addEventListener('popstate', () => {
    if (!yo) return;
    const cerrar = $('modal').style.display === 'flex' ? cerrarModal : $('escaner').open ? Escaner.cerrar : $('ve-hoja').open ? Ventas.cerrarHoja : $('st-hoja').open ? Stock.cerrarHoja : $('menu').classList.contains('abierta') ? () => abrirMenu(false) : null;
    if (cerrar) { cerrar(); history.pushState(null, '', '#' + tabActiva()); return; }
    const t = pestana(location.hash.slice(1)); if (t && !t.classList.contains('active')) t.click();
  });
  $('modal-save').addEventListener('click', () => saveHandler?.());
  $('modal-cancel').addEventListener('click', cerrarModal); $('modal-x').addEventListener('click', cerrarModal);
  $('modal-form').addEventListener('submit', e => { e.preventDefault(); saveHandler?.(); });
  $('logout-btn').addEventListener('click', async () => { await sb.auth.signOut({ scope: 'local' }); location.reload(); });
  $('login-form').addEventListener('submit', doLogin);
  initEntrada();
  initAuth();
});
