/* ===== VENTAS =====
   Se anota qué se vendió y a quién. Eso no resta stock: la venta queda por despachar hasta que alguien escanea lo que sale
   y elige de qué venta es (js/stock.js). Todo pasa por funciones de la base (db/schema.sql, VENTAS). Si vienen de una tienda online, se anotan igual, con su número. */
const Ventas = (() => {
  const CANALES = { directo: 'Directa', online: 'Tienda online', qr: 'Pedido por QR' };
  const ESTADOS = [['pendiente', 'Por despachar'], ['despachada', 'Despachadas'], ['cancelada', 'Canceladas']];
  let estado = 'pendiente', busca = '', lista = [], f = null;  // f: la venta que se está anotando
  const plano = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const canal = c => `<span class="ve-canal ${c}">${CANALES[c] || c}</span>`;
  const fallo = e => /42883|42P01|PGRST20[025]/.test(e.code || '') ? 'Falta actualizar la base: hay que correr db/schema.sql en Supabase.' : e.code ? e.message : 'No hay internet. Probá de nuevo.';

  // ---------- lista ----------
  function pintar() {
    $('ve-estados').innerHTML = ESTADOS.map(([k, t]) => `<button type="button" class="pill${k === estado ? ' on' : ''}" data-e="${k}">${t}</button>`).join('');
    const q = plano(busca).split(/\s+/).filter(Boolean), l = lista.filter(v => { const t = plano(`${v.id} ${v.cliente} ${v.referencia} ${v.venta_items.map(i => i.producto).join(' ')}`); return q.every(x => t.includes(x)); });
    $('ve-lista').innerHTML = l.map(v => {
      const afuera = v.venta_items.reduce((t, i) => t + i.despachado - i.devuelto, 0), salio = v.venta_items.reduce((t, i) => t + i.despachado, 0);
      return `<article class="pe-item ve-item"><header><b>${esc(v.cliente)}</b><span>N.º ${esc(v.id)}</span></header><div>${canal(v.canal)}${v.referencia ? `<small>${esc(v.referencia)}</small>` : ''}</div>
        <ul>${v.venta_items.map(i => { const falta = i.cantidad - i.despachado; return `<li class="${falta ? '' : 'ya'}"><span><strong>${esc(i.cantidad)}</strong> ${esc(i.producto)}</span><i style="--va:${Math.round(i.despachado / i.cantidad * 100)}%"></i><small>${!i.despachado ? 'Falta que salga' : falta ? `Salieron ${esc(i.despachado)}, faltan ${esc(falta)}` : 'Salió todo'}${i.devuelto ? ` · volvieron ${esc(i.devuelto)}` : ''}</small></li>`; }).join('')}</ul>
        <p>${[v.contacto, v.direccion, v.nota].filter(Boolean).map(esc).join('<br>')}${v.contacto || v.direccion || v.nota ? '<br>' : ''}<small>La anotó ${esc(v.quien_nombre)}, ${esc(fullTimestamp(v.created_at))}</small></p>
        ${v.estado === 'pendiente' ? `<div>${!salio ? `<button type="button" class="btn-ghost" data-corregir="${esc(v.id)}">Corregir</button>` : afuera ? `<button type="button" class="btn-ghost" data-id="${esc(v.id)}" data-a="despachada">Terminar así</button>` : ''}${afuera ? '' : `<button type="button" class="enlace" data-id="${esc(v.id)}" data-a="cancelada">Cancelar venta</button>`}</div>` : ''}</article>`;
    }).join('') || `<div class="caja us-vacio"><p>${busca ? 'No encontré ninguna venta con eso.' : estado === 'pendiente' ? 'No hay ventas por despachar. Tocá Anotar venta y, cuando salga la mercadería, escaneala en Stock.' : 'No hay ninguna.'}</p></div>`;
  }
  async function cargar() {
    const { data, error } = await sb.from('ventas').select('*,venta_items(*)').eq('estado', estado).order('id', { ascending: false }).limit(200);
    if (error) { lista = []; pintar(); $('ve-lista').innerHTML = `<div class="caja us-vacio"><p>${esc(fallo(error))}</p></div>`; return; }
    lista = data; pintar();
  }
  async function cambiar(id, nuevo) {
    const { error } = await sb.rpc('venta_cambiar', { numero: id, nuevo });
    if (error) { toast(fallo(error), true); return false; }
    return true;
  }

  // ---------- anotar ----------
  /** `d` trae lo que ya se sabe: de un pedido, de una venta a corregir o del producto que se está escaneando. `listo(id)` se llama al guardar. */
  function anotar(d = {}, listo) {
    f = { canal: 'directo', cliente: '', contacto: '', direccion: '', referencia: '', nota: '', items: [], ...d, clave: crypto.randomUUID(), listo };
    pintarForm();
    if (!$('ve-hoja').open) $('ve-hoja').showModal();
    $('ve-cliente').focus();
  }
  function pintarForm() {
    const campo = (k, t, mas = '') => `<label class="field"><span>${t}</span><input id="ve-${k}" data-c="${k}" value="${esc(f[k])}" autocomplete="off" ${mas}></label>`;
    $('ve-hoja').innerHTML = `<div class="ve-tit"><h3 id="ve-hoja-t">${f.corrige ? `Corregir la venta N.º ${esc(f.corrige)}` : 'Anotar venta'}</h3><button type="button" class="modal-x" data-h="cerrar" aria-label="Cerrar">×</button></div>
      ${f.canal === 'qr' ? `<p>${canal('qr')}</p>` : `<div class="st-modos" role="group" aria-label="De dónde es">${['directo', 'online'].map(c => `<button type="button" data-canal="${c}" aria-pressed="${f.canal === c}">${CANALES[c]}</button>`).join('')}</div>`}
      ${campo('cliente', 'Cliente', 'maxlength="80" placeholder="Nombre o empresa"')}
      <div class="field"><label for="ve-buscar">Qué se vendió</label><div id="ve-items"></div><input id="ve-buscar" type="search" autocomplete="off" placeholder="${f.items.length ? 'Agregar otro producto' : 'Buscar un producto'}"><div class="et-res" id="ve-res"></div></div>
      ${campo('referencia', f.canal === 'online' ? 'Número de la venta online' : 'Número o referencia (si querés)', 'maxlength="60"')}
      <details class="ve-mas"${f.contacto || f.direccion || f.nota ? ' open' : ''}><summary>Contacto, dirección y notas</summary>${campo('contacto', 'WhatsApp o teléfono', 'maxlength="80" type="tel"')}${campo('direccion', 'Dirección', 'maxlength="160"')}${campo('nota', 'Nota', 'maxlength="300"')}</details>
      <p class="st-error" id="ve-error" role="alert"></p><button type="button" class="btn-primary has-changes" data-h="guardar">Guardar venta</button><p class="check-hint">Todavía no resta stock: eso pasa cuando la escanean al salir.</p>`;
    pintarItems();
  }
  function pintarItems() {
    $('ve-items').innerHTML = f.items.map((i, n) => `<div class="ve-linea"><span class="st-foto">${i.img ? `<img src="${esc(mini(i.img, 120))}" alt="">` : ''}</span><b>${esc(i.nombre)}</b><div><button type="button" class="icon-btn" data-menos="${n}" aria-label="Una menos">−</button><input data-n="${n}" inputmode="numeric" maxlength="6" value="${i.cantidad || ''}" aria-label="Cantidad de ${esc(i.nombre)}"><button type="button" class="icon-btn" data-mas="${n}" aria-label="Una más">+</button></div></div>`).join('');
  }
  function buscar() {
    const q = plano($('ve-buscar').value).split(/\s+/).filter(Boolean);
    $('ve-res').innerHTML = !q.length ? '' : state.products.filter(p => q.every(x => plano(p.name).includes(x))).slice(0, 6).map(p => `<button type="button" data-p="${p.id}"><span class="st-foto">${p.img ? `<img src="${esc(mini(p.img, 120))}" alt="">` : ''}</span><b>${esc(p.name)}</b></button>`).join('') || '<p class="check-hint">No encontré ningún producto con eso.</p>';
  }
  function sumar(id, cantidad = 1) {
    const p = state.products.find(x => x.id === id), ya = f.items.find(i => i.id === id); if (!p) return;
    if (ya) ya.cantidad += cantidad; else f.items.push({ id, nombre: p.name, img: p.img, cantidad });
  }
  async function guardar(b) {
    const items = f.items.filter(i => i.cantidad > 0), falta = f.cliente.trim().length < 2 ? ['Falta el nombre del cliente.', 've-cliente'] : !items.length ? ['Agregá qué se vendió.', 've-buscar'] : null;
    $('ve-error').textContent = falta ? falta[0] : '';
    if (falta) { $(falta[1]).focus(); return; }
    b.disabled = true;
    if (f.corrige && !await cambiar(f.corrige, 'cancelada')) { b.disabled = false; return; }  // se cancela la vieja y se anota de nuevo: quedan las dos en el historial
    const corregida = f.corrige; f.corrige = null;
    const { data, error } = await sb.rpc('venta_crear', { canal: f.canal, cliente: f.cliente, contacto: f.contacto, direccion: f.direccion, referencia: f.referencia, nota: f.nota, items: items.map(i => ({ id: i.id, cantidad: i.cantidad })), pedido_qr: f.pedido || null, clave: f.clave });
    b.disabled = false;
    if (error) { $('ve-error').textContent = error.code ? fallo(error) : 'Se cortó internet y no se sabe si se guardó. Tocá de nuevo: no se anota dos veces.'; return; }
    const listo = f.listo; $('ve-hoja').close();
    if (listo) return listo(data);
    toast(corregida ? `Corregida: ahora es la N.º ${data}` : `Venta N.º ${data} anotada. Falta que salga`);
    if ($('tab-ventas').classList.contains('active')) { estado = 'pendiente'; cargar(); }
  }
  function corregir(id) {
    const v = lista.find(x => x.id === id); if (!v) return;
    anotar({ canal: v.canal, cliente: v.cliente, contacto: v.contacto, direccion: v.direccion, referencia: v.referencia, nota: v.nota, corrige: id, items: v.venta_items.map(i => ({ id: i.product_id, nombre: i.producto, img: state.products.find(p => p.id === i.product_id)?.img, cantidad: i.cantidad })) });
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('ve-nueva').addEventListener('click', () => anotar());
    $('ve-buscador').addEventListener('input', e => { busca = e.target.value; pintar(); });
    $('ve-estados').addEventListener('click', e => { const b = e.target.closest('[data-e]'); if (b) { estado = b.dataset.e; cargar(); } });
    $('ve-lista').addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.corregir) return corregir(Number(b.dataset.corregir));
      const cancelar = b.dataset.a === 'cancelada';
      if (!confirm(cancelar ? '¿Cancelar esta venta? Queda anotada como cancelada.' : '¿Darla por terminada? Lo que falta no va a salir.')) return;
      b.disabled = true;
      if (await cambiar(Number(b.dataset.id), b.dataset.a)) { toast(cancelar ? 'Venta cancelada' : 'Venta terminada'); cargar(); } else b.disabled = false;
    });
    const d = $('ve-hoja');
    d.addEventListener('input', e => {
      const x = e.target;
      if (x.id === 've-buscar') return buscar();
      if (x.dataset.c) f[x.dataset.c] = x.value;
      if (x.dataset.n) { x.value = x.value.replace(/\D/g, ''); f.items[x.dataset.n].cantidad = Number(x.value) || 0; }
      $('ve-error').textContent = '';
    });
    d.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
      if (x.h === 'cerrar') return d.close();
      if (x.canal) { f.canal = x.canal; return pintarForm(); }
      if (x.h === 'guardar') guardar(b);
      if (x.p) { sumar(Number(x.p)); $('ve-buscar').value = ''; $('ve-buscar').placeholder = 'Agregar otro producto'; buscar(); pintarItems(); const i = [...$('ve-items').querySelectorAll('input')].pop(); i.focus(); i.select(); }
      if (x.mas) { f.items[x.mas].cantidad++; pintarItems(); }
      if (x.menos) { if (--f.items[x.menos].cantidad < 1) f.items.splice(x.menos, 1); pintarItems(); }
    });
  });
  return { abrir: cargar, anotar, canal, cerrarHoja: () => $('ve-hoja').close() };
})();
