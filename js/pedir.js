/* ===== LO QUE VE EL CLIENTE =====
   Escanea el QR y pide más de ese producto. El pedido se guarda antes de abrir WhatsApp: si no llega a mandar el mensaje, no se pierde. */
(async () => {
  const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cargar = src => new Promise((ok, mal) => document.head.append(Object.assign(document.createElement('script'), { src, onload: ok, onerror: mal })));
  document.title = 'Pedir en ' + CONFIG.NEGOCIO; $('negocio').textContent = CONFIG.NEGOCIO; document.documentElement.style.setProperty('--acento', CONFIG.COLOR);
  const mostrar = (t, p) => { $('pagina').innerHTML = `<h1>${esc(t)}</h1><p>${esc(p)}</p>`; };
  let sb, productos;
  try {
    if (CONFIG.SUPABASE_URL) { await cargar('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js'); sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, { auth: { persistSession: false } }); }
    else { await cargar('js/demo.js'); sb = Demo.cliente; }
    const { data, error } = await sb.from('products').select('id,name,img,active').eq('active', true).order('name'); if (error) throw error; productos = data;
  } catch (_) { return mostrar('No hay internet', 'Fijate la conexión y volvé a escanear el código.'); }
  const id = Number(location.search.slice(1)), este = productos.find(p => p.id === id);
  if (!este) return mostrar('Ese producto ya no está', 'Escribinos y vemos con cuál lo reemplazamos.');

  const clave = crypto.randomUUID(), van = new Map([[id, 1]]), foto = p => `<span class="foto">${p.img ? `<img src="${esc(p.img)}" alt="">` : ''}</span>`;
  $('pagina').innerHTML = `<h1>¿Necesitás más?</h1><div id="van"></div><details id="otros"><summary>Sumar otra cosa</summary><input type="search" id="buscar" placeholder="Buscar un producto" aria-label="Buscar un producto" autocomplete="off"><div id="res"></div></details>
    <form id="datos"><label>Tu nombre<input name="nombre" maxlength="80" required autocomplete="name"></label><label>WhatsApp o mail<input name="contacto" maxlength="80" required autocomplete="tel"></label><label>Dirección (si querés que te lo llevemos)<input name="direccion" maxlength="160" autocomplete="street-address"></label>
    <p id="mal" role="alert"></p><button>Pedir</button></form>`;
  const pintar = () => { $('van').innerHTML = [...van].map(([k, n]) => { const p = productos.find(x => x.id === k); return `<div class="va">${foto(p)}<b>${esc(p.name)}</b><div class="num"><button type="button" data-p="${k}" data-s="-1" aria-label="Uno menos">−</button><span>${n}</span><button type="button" data-p="${k}" data-s="1" aria-label="Uno más">+</button></div></div>`; }).join(''); };
  const plano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const buscar = () => { const q = plano($('buscar').value).split(/\s+/).filter(Boolean); $('res').innerHTML = productos.filter(p => !van.has(p.id) && q.every(x => plano(p.name).includes(x))).slice(0, 6).map(p => `<button type="button" data-suma="${p.id}">${foto(p)}<b>${esc(p.name)}</b></button>`).join(''); };
  pintar(); buscar();
  $('van').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const k = Number(b.dataset.p), n = van.get(k) + Number(b.dataset.s); if (n < 1) { if (van.size > 1) van.delete(k); } else van.set(k, Math.min(999, n)); pintar(); buscar(); });
  $('res').addEventListener('click', e => { const b = e.target.closest('[data-suma]'); if (b) { van.set(Number(b.dataset.suma), 1); $('buscar').value = ''; pintar(); buscar(); } });
  $('buscar').addEventListener('input', buscar);
  $('datos').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target.elements, b = e.target.querySelector('button'), d = { nombre: f.nombre.value.trim(), contacto: f.contacto.value.trim(), direccion: f.direccion.value.trim() };
    const n = d.contacto.replace(/\D/g, ''), mail = /^\S+@\S+\.\S+$/.test(d.contacto);
    if (!mail && (n.length < 8 || n.length > 15 || /^(\d)\1+$/.test(n))) { $('mal').textContent = n && n.length < 8 ? 'Ese número está incompleto. Ponelo con el código de área.' : 'Revisá ese número: no parece un teléfono.'; f.contacto.focus(); return; }
    b.disabled = true; $('mal').textContent = '';
    const { error } = await sb.rpc('pedido_crear', { codigo: String(id), items: [...van].map(([k, cantidad]) => ({ id: k, cantidad })), ...d, pedido: clave });
    b.disabled = false; if (error) { $('mal').textContent = error.code ? error.message : 'Se cortó internet. Tocá de nuevo: no se pide dos veces.'; return; }
    const msj = `Hola, soy ${d.nombre}. Quiero pedir:\n${[...van].map(([k, n]) => `• ${n} × ${productos.find(p => p.id === k).name}`).join('\n')}${d.direccion ? `\nDirección: ${d.direccion}` : ''}`;
    $('pagina').innerHTML = `<div class="listo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg><h1>Recibimos tu pedido</h1><p>Te respondemos a ${esc(d.contacto)}.</p>${CONFIG.WHATSAPP ? `<a class="boton" href="https://wa.me/${esc(CONFIG.WHATSAPP)}?text=${encodeURIComponent(msj)}">Mandarlo también por WhatsApp</a>` : ''}</div>`;
    window.scrollTo(0, 0);
  });
})();
