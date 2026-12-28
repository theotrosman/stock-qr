/* ===== ETIQUETAS =====
   Se elige un producto, qué dice el sticker y el tamaño, y se imprime.
   La etiqueta es un dibujo en milímetros, con el código adentro de un dibujo del producto (js/escenas.js). Lo normal es en negro, para la impresora
   de etiquetas térmica, que no hace otro color; también puede ir con fondo de color, para la imprenta. */
const Etiquetas = (() => {
  const TAMANOS = ['50x25', '50x30', '60x40', '60x60', '80x50', '80x80', '100x50', '100x100', '100x150'], AMARILLO = '#ffd34d', ACENTO = CONFIG.COLOR || '#0f7a55', TINTA_COLOR = '#16181c';
  let TINTA = TINTA_COLOR;  // en la térmica, negro puro
  const TIPOS = { pedir: ['¿Se está terminando?', 'Para que pidan más', 'Va en la caja o en el producto'], estante: ['Depósito', 'Para el estante', 'Solo lo escanean ustedes'] };
  let elegido = null, tipo = 'pedir', estilo = 'negro', fotos = new Map(), w = 50, h = 25, copias = 1, busca = '';
  const lienzo = document.createElement('canvas').getContext('2d');
  const ancho = (t, fs, peso) => { lienzo.font = `${peso} 100px Inter, system-ui, sans-serif`; return lienzo.measureText(t).width / 100 * fs * 1.03; };
  const plano = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  /** Los mismos renglones, pero parejos: que no quede una palabra sola abajo. */
  function parejo(texto, fs, peso, ren) {
    if (ren.length < 2) return ren; let bien = ren, tope = Math.max(...ren.map(x => ancho(x, fs, peso)));
    for (;;) { tope -= fs * .15; const l = []; let r = ''; for (const p of texto.split(/\s+/)) { if (r && ancho(r + ' ' + p, fs, peso) > tope) { l.push(r); r = p; } else r = r ? r + ' ' + p : p; } l.push(r); if (l.length > ren.length || l.some(x => ancho(x, fs, peso) > tope)) return bien; bien = l; }
  }
  /** La letra más grande con la que el texto entra en ese lugar, y cómo queda partido. */
  function entra(texto, an, al, peso, max, min = 1.6, corta = true) {
    for (let fs = max; ; fs -= .2) {
      const ren = []; let r = '';
      for (const p of texto.split(/\s+/)) { if (r && ancho(r + ' ' + p, fs, peso) > an) { ren.push(r); r = p; } else r = r ? r + ' ' + p : p; }
      ren.push(r);
      const cabe = ren.length * fs * 1.14 <= al && ren.every(x => ancho(x, fs, peso) <= an);
      if (cabe) return { fs, ren: parejo(texto, fs, peso, ren) };
      if (fs <= min) {  // ni en lo más chico que se lee: se corta con puntos suspensivos
        const n = Math.floor(al / (fs * 1.14)); if (n < 1 || !corta) return { fs, ren: [] };
        if (ren.length > n) { let u = ren[n - 1]; while (u && ancho(u + '…', fs, peso) > an) u = u.slice(0, -1); return { fs, ren: [...ren.slice(0, n - 1), u.trim() + '…'] }; }
        return { fs, ren };
      }
    }
  }
  let textos = [];
  const letras = (t, x, y, peso, color, ancla = 'start') => { t.ren.forEach((r, i) => textos.push({ r, x, y: y + t.fs * (.86 + i * 1.14), fs: t.fs, peso, color, ancla })); return ''; };
  const enSvg = l => l.map(a => `<text x="${a.x.toFixed(2)}" y="${a.y.toFixed(2)}" font-size="${a.fs.toFixed(2)}" font-weight="${a.peso}" fill="${a.color}" text-anchor="${a.ancla}">${esc(a.r)}</text>`).join('');
  const alto = t => t.ren.length * t.fs * 1.14;

  /** El nombre sin los detalles del final: "Cortadora de Fiambre Eléctrica 300 mm con Afilador" → "Cortadora de Fiambre Eléctrica 300 mm". */
  function enCorto(n) { let r = n; for (const c of [/,.*$/, / con .*$/i, / x [\d.]+ u$/i, / para .*$/i]) if (r.length > (c.source.startsWith(' para') ? 48 : 34)) r = r.replace(c, ''); return r; }
  function datos() {
    const p = elegido.p;
    return { nombre: enCorto(p.name), sku: p.sku || '', escena: Escenas.de(p), url: Enlace.link(p.id), titulo: TIPOS[tipo][0], pie: tipo === 'pedir' ? 'Escaneá y pedí más' : 'Escaneá al sacar o guardar' };
  }
  /** El nombre del negocio, donde iría el logo. `x` es el borde derecho si `der`. */
  const marca = (x, y, an, al, color, der) => { const t = entra(CONFIG.NEGOCIO, an, al, 900, al * .8); return { s: letras(t, x, y + (al - alto(t)) / 2, 900, color, der ? 'end' : 'start'), t }; };
  /** El dibujo como dato, para que también salga al imprimir y al descargar. */
  async function cargarEscena(e) {
    const x = Escenas.de(e.p), k = x?.src; if (!x || fotos.has(k)) return;
    try { const b = await (await fetch(x.src)).blob(); fotos.set(k, await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); })); } catch (_) { /* sin el dibujo, va el código solo */ }
  }
  const redondo = (x, y, an, al, r, color) => `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${an.toFixed(2)}" height="${al.toFixed(2)}" rx="${r.toFixed(2)}" fill="${color}"/>`;
  /** El código, sin fondo: va arriba de algo blanco. A color, con puntas redondeadas. En negro, cuadraditos justos de a
      puntos de la impresora térmica (8 por milímetro) y sin hueco, que se lee mejor. Si con menos corrección entra en menos cuadraditos, conviene: salen más grandes. */
  function codigo(url, x, y, lado) {
    if (estilo === 'negro') { const q = QR.matriz(url), c = QR.matriz(url, 'M'), m = c.length < q.length ? c : q, u = Math.max(.125, Math.floor(lado / m.length * 8) / 8), d = (lado - u * m.length) / 2, a8 = v => Math.round(v * 8) / 8; return { u, s: `<path shape-rendering="crispEdges" transform="translate(${a8(x + d)} ${a8(y + d)}) scale(${u})" d="${QR.trazo(m)}"/>` }; }
    const m = QR.matriz(url, 'Q'), u = lado / m.length, q = QR.lindo(m);
    return { u, s: `<g transform="translate(${x.toFixed(3)} ${y.toFixed(3)}) scale(${u.toFixed(5)})" fill="${TINTA}"><path d="${q.puntos}"/><path fill-rule="evenodd" d="${q.marcos}"/><path fill="${ACENTO}" d="${q.centros}"/></g>` };
  }
  const placa = (d, x, y, lado) => { const b = lado * (estilo === 'negro' ? .03 : .07), q = codigo(d.url, x + b, y + b, lado - b * 2); return { u: q.u, s: redondo(x, y, lado, lado, lado * .075, '#fff') + q.s }; };
  /** El producto con su código puesto. Si en esa medida el código queda muy chico para leerlo, o no hay escena, va el código solo y grande. */
  function escena(d, x, y, lado) {
    const e = d.escena, img = e && fotos.get(e.src), l = e && e.qr[2] / 100 * lado, b = l * (estilo === 'negro' ? .035 : .065);
    const q = img && codigo(d.url, x + e.qr[0] / 100 * lado + b, y + e.qr[1] / 100 * lado + b, l - b * 2);
    if (!q || q.u < .4) { const m = lado * .06; return placa(d, x + m, y + m, lado - m * 2); }
    return { u: q.u, s: `<image x="${x.toFixed(3)}" y="${y.toFixed(3)}" width="${lado.toFixed(3)}" height="${lado.toFixed(3)}" href="${img}"/>` + q.s };
  }
  function componer(d) {
    const negro = estilo === 'negro', fondo = negro ? '#fff' : AMARILLO;
    if (w < h * 1.25) {  // cuadrada o parada: la pregunta, el producto y qué hacer
      const m = Math.min(w, h) * .055, B = Math.min(h * .125, w * .15), T = Math.min(h * .15, w * .17), lado = Math.min(w - m, h - B - T - m), libre = h - B - T - m - lado, nom = libre > h * .07 ? entra(d.nombre, w - m * 2, Math.min(libre * .8, h * .09), 700, h * .042) : null, an = nom ? alto(nom) : 0, y = m + (libre - an) / 2;
      const t = entra(tipo === 'estante' ? d.nombre : d.titulo, w - m * 2, T, 900, T * .76), e = escena(d, (w - lado) / 2, y + T + an, lado), con = w >= 55, p = entra(d.pie, (w - m * 3) * (con ? .56 : 1), B * .8, 800, B * .4, 1.2, false);
      return { u: e.u, s: redondo(0, 0, w, h, 0, fondo) + letras(t, w / 2, y + (T - alto(t)) / 2, 900, TINTA, 'middle') + (nom ? letras(tipo === 'estante' ? { ...nom, ren: d.sku ? [d.sku] : [] } : nom, w / 2, y + T, 700, TINTA, 'middle') : '') + e.s + redondo(0, h - B, w, B + .1, 0, TINTA)
        + letras(p, con ? m : w / 2, h - B + (B - alto(p)) / 2, 800, '#fff', con ? 'start' : 'middle') + (con ? marca(w - m, h - B * .76, (w - m * 3) * .42, B * .52, '#fff', true).s : '') };
    }
    // apaisada: a la izquierda qué es; a la derecha, el producto con su código
    const pw = Math.min(h, w * .56), an = w - pw, m = Math.min(h * .08, an * .07), util = an - m * 2, la = h * .15, B = h * .2, e = escena(d, an + pw * .01, (h - pw * .98) / 2, pw * .98), p = entra(d.pie, util, B * .84, 800, B * .42, 1.2, false);
    const y1 = m + la + h * .05, y2 = h - B - h * .045, al = y2 - y1, chico = tipo === 'estante' ? d.sku : d.nombre, nom = chico && al > 9 ? entra(chico, util, al * .4, 600, h * .07, 1.5) : null, an_ = nom ? alto(nom) : 0, t = entra(tipo === 'estante' ? d.nombre : d.titulo, util, al - an_ - (nom ? h * .02 : 0), 900, h * .19), y0 = y1 + (al - an_ - alto(t) - (nom ? h * .02 : 0)) / 2;
    return { u: e.u, s: redondo(0, 0, w, h, 0, '#fff') + redondo(an, 0, pw, h, 0, fondo) + e.s + marca(m, m, util, la, TINTA).s + redondo(0, h - B, an, B + .1, 0, TINTA) + letras(p, m, h - B + (B - alto(p)) / 2, 800, '#fff') + letras(t, m, y0, 900, TINTA) + (nom ? letras(nom, m, y0 + alto(t) + h * .02, 600, '#444') : '') };
  }
  function dibujar() {
    textos = []; TINTA = estilo === 'negro' ? '#000' : TINTA_COLOR;
    const d0 = datos(), atributos = `xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"`;
    const r = componer(d0);
    return { modulo: r.u, formas: `<svg ${atributos}>${r.s}</svg>`, textos, svg: `<svg ${atributos} font-family="Inter, system-ui, sans-serif" style="font-variation-settings:'opsz' 32" text-rendering="geometricPrecision">${r.s}${enSvg(textos)}</svg>` };
  }
  // ---------- pantalla ----------
  const llave = () => estilo === 'color' ? 'et_tamano_color' : 'et_tamano';
  const guardar = () => localStorage.setItem(llave(), `${w}x${h}`);
  /** Cada estilo recuerda su medida: la de la impresora de etiquetas no es la del sticker a color. */
  function medida() { const g = localStorage.getItem(llave()) || ''; [w, h] = (/^\d+x\d+$/.test(g) ? g : '60x60').split('x').map(Number); }
  function pintarBusqueda() {
    const q = plano(busca).split(/\s+/).filter(Boolean), l = state.products.filter(p => q.every(x => plano(p.name).includes(x))).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    $('et-res').innerHTML = l.map(p => `<button type="button" class="st-item" data-p="${p.id}"><span class="st-foto">${p.img ? `<img src="${esc(mini(p.img, 160))}" alt="" loading="lazy">` : ''}</span><b>${esc(p.name)}</b></button>`).join('') || '<p class="empty">No encontré ningún producto con eso.</p>';
  }
  /** El sticker de ejemplo de arriba: uno de verdad, para que se entienda qué sale. */
  async function pintarMuestra() {
    const p = state.products[0]; if (!p || $('et-muestra').firstChild) return;
    await Promise.all([document.fonts?.load('900 20px Inter').catch(() => {}), cargarEscena({ p })]);
    const era = [elegido, tipo, estilo, w, h]; [elegido, tipo, estilo, w, h] = [{ p }, 'pedir', 'negro', 60, 60];
    const svg = dibujar().svg; [elegido, tipo, estilo, w, h] = era;
    $('et-muestra').innerHTML = svg.replace(/width="[^"]+" height="[^"]+"/, 'width="132"');
  }
  function pintar() {
    const hay = !!elegido;
    $('et-elegir').hidden = hay; $('et-armar').hidden = $('et-otro').hidden = !hay;
    if (!hay) { pintarMuestra(); return pintarBusqueda(); }
    medida();
    const d = datos(), e = dibujar();
    $('et-color').checked = estilo === 'color';
    $('et-nombre').textContent = d.nombre;
    $('et-tipos').innerHTML = Object.keys(TIPOS).map(k => `<button type="button" data-t="${k}" aria-pressed="${k === tipo}"><b>${TIPOS[k][1]}</b><small>${TIPOS[k][2]}</small></button>`).join('');
    const actual = `${w}x${h}`;
    $('et-tam').innerHTML = [...TAMANOS, ...(TAMANOS.includes(actual) ? [] : [actual])].map(t => `<option value="${t}"${t === actual ? ' selected' : ''}>${t.replace('x', ' × ')} mm</option>`).join('') + '<option value="otra">Otra medida…</option>';
    $('et-copias').value = copias; pintarBoton();
    $('et-ver').innerHTML = e.svg.replace(/width="[^"]+" height="[^"]+"/, `width="${Math.round(Math.min(420, w / h * 340))}"`);
    $('et-chico').hidden = e.modulo >= .375;
    $('et-cliente').href = d.url;
    $('et-que').textContent = tipo === 'pedir' ? 'El cliente lo escanea y pide más. Ustedes, desde Stock, mueven este producto.' : 'Ustedes lo escanean desde Stock y mueven este producto.';
  }
  const pintarBoton = () => { $('et-imprimir').textContent = copias === 1 ? 'Imprimir 1 sticker' : `Imprimir ${copias} stickers`; };
  function imprimir() {
    const n = Math.min(500, Math.max(1, copias)), e = dibujar(), caja = document.createElement('div'), est = document.createElement('style');
    caja.id = 'impresion'; caja.innerHTML = Array(n).fill(e.svg).join('');
    est.textContent = `@page{size:${w}mm ${h}mm;margin:0}@media print{html,body{background:#fff!important;margin:0!important;padding:0!important}body>*:not(#impresion){display:none!important}#impresion svg{display:block;width:${w}mm;height:${h}mm;break-after:page;break-inside:avoid}#impresion svg:last-child{break-after:auto}}@media screen{#impresion{display:none}}`;
    document.head.append(est); document.body.append(caja);
    const fin = () => { est.remove(); caja.remove(); };
    window.addEventListener('afterprint', fin, { once: true });
    window.print();
  }
  /** Imagen lista para la imprenta: 600 puntos por pulgada. Las letras se dibujan aparte porque un SVG suelto no trae la tipografía. */
  async function imagen() {
    const e = dibujar(), k = 600 / 25.4, cv = document.createElement('canvas'), x = cv.getContext('2d'), im = new Image();
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(e.formas); await im.decode();
    x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(im, 0, 0, cv.width, cv.height);
    e.textos.forEach(a => { x.font = `${a.peso} ${a.fs * k}px Inter, system-ui, sans-serif`; x.fillStyle = a.color; x.textAlign = a.ancla === 'middle' ? 'center' : a.ancla === 'end' ? 'right' : 'left'; x.fillText(a.r, a.x * k, a.y * k); });
    return cv;
  }
  async function bajar() {
    const blob = await new Promise(async ok => (await imagen()).toBlob(ok, 'image/png')), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `sticker-${slugify(datos().nombre).slice(0, 50)}-${w}x${h}mm.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function elegir(e) {
    elegido = e; copias = 1; pintar(); window.scrollTo(0, 0);
    await Promise.all([document.fonts?.load('900 20px Inter').catch(() => {}), cargarEscena(e)]);
    if (elegido === e) pintar();
  }
  function abrir(id) {
    estilo = localStorage.getItem('et_estilo') === 'color' ? 'color' : 'negro';
    const p = typeof id === 'number' && state.products.find(x => x.id === id);
    if (p) return elegir({ p });
    pintar();
  }
  document.addEventListener('DOMContentLoaded', () => {
    $('et-buscar').addEventListener('input', e => { busca = e.target.value; pintarBusqueda(); });
    $('et-elegir').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) elegir({ p: state.products.find(p => p.id === Number(b.dataset.p)) }); });
    $('et-otro').addEventListener('click', () => { elegido = null; pintar(); window.scrollTo(0, 0); });
    $('et-tipos').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { tipo = b.dataset.t; pintar(); } });
    $('et-color').addEventListener('change', e => { estilo = e.target.checked ? 'color' : 'negro'; localStorage.setItem('et_estilo', estilo); pintar(); });
    $('et-tam').addEventListener('change', e => {
      if (e.target.value !== 'otra') [w, h] = e.target.value.split('x').map(Number);
      else { const m = /(\d+)\D+(\d+)/.exec(prompt('Ancho y alto en milímetros. Por ejemplo: 57 x 32') || ''); if (m && [m[1], m[2]].every(n => n >= 15 && n <= 300)) [w, h] = [Number(m[1]), Number(m[2])]; else if (m) toast('Entre 15 y 300 milímetros', true); }
      guardar(); pintar();
    });
    $('et-copias').addEventListener('input', e => { copias = Number(e.target.value.replace(/\D/g, '')) || 1; pintarBoton(); });
    $('et-menos').addEventListener('click', () => { copias = Math.max(1, copias - 1); $('et-copias').value = copias; pintarBoton(); });
    $('et-mas').addEventListener('click', () => { copias = Math.min(500, copias + 1); $('et-copias').value = copias; pintarBoton(); });
    $('et-imprimir').addEventListener('click', imprimir);
    $('et-bajar').addEventListener('click', bajar);
  });
  return { abrir, imagen, _probar: async (e, t, s, an, al) => { elegido = e; tipo = t; estilo = s; w = an; h = al; await cargarEscena(e); return { ...dibujar(), datos: datos() }; } };
})();
