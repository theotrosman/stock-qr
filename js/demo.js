/* ===== MODO DEMO =====
   Anda sin servidor: datos inventados que quedan solo en este navegador (localStorage). Se carga únicamente si js/config.js no tiene SUPABASE_URL.
   `Demo.cliente` contesta lo mismo que Supabase, con las reglas principales de db/schema.sql copiadas acá en chico. Las de verdad, con los permisos
   y las huellas encadenadas, son las de la base: esto es solo para probar cómo se usa. */
const Demo = window.Demo = (() => {
  const CLAVE = 'stockqr_demo_1', DIA = 864e5, clon = x => JSON.parse(JSON.stringify(x));
  const plano = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const dia = d => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const mal = (message, code = 'P0001') => { throw { message, code }; };
  const cosas = (n, u) => `${n} ${u === 'caja' ? (n === 1 ? 'caja' : 'cajas') : n === 1 ? 'unidad' : 'unidades'}`;
  const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const GENTE = [[1, 'ana', 'Ana Ríos', true, []], [2, 'nico', 'Nico Paz', false, ['escaneo', 'conteo']], [3, 'lucia', 'Lucía Vega', false, ['ventas', 'pedidos', 'catalogo', 'escaneo']], [4, 'bruno', 'Bruno Sosa', false, ['escaneo', 'conteo']]];
  const COMO = [[1, 'Ana, administra'], [2, 'Nico, depósito'], [3, 'Lucía, ventas']];
  const CATALOGO = [['Martillo carpintero 500 g', 'MAR-500', 'martillo', 'unidad', 40, 8], ['Pinza universal 8"', 'PIN-8', 'pinza', 'unidad', 36, 8], ['Tijera de podar', 'TIJ-01', 'tijera', 'unidad', 24, 5], ['Cinta de embalar 48 mm', 'CIN-48', 'cinta', 'caja', 60, 15],
    ['Amoladora angular 115 mm', 'AMO-115', 'amoladora', 'unidad', 12, 3], ['Lijadora orbital', 'LIJ-20', 'lijadora', 'unidad', 9, 3], ['Manguera reforzada 15 m', 'MAN-15', 'manguera', 'unidad', 18, 4], ['Pistola de pintar HVLP', 'PIS-14', 'pintar', 'unidad', 10, 3],
    ['Esmalte sintético blanco 1 L', 'ESM-B1', 'pote', 'caja', 30, 6], ['Tornillos para madera', 'TOR-650', 'caja', 'caja', 80, 20], ['Filtro de aire 1/2"', 'FIL-12', 'filtro', 'unidad', 14, 4], ['Delantal de trabajo', 'DEL-01', 'delantal', 'unidad', 22, 5]];
  let S, ahora = () => new Date();

  // ---------- quién soy ----------
  const yoSoy = () => S.usuarios.find(u => u.id === S.yo);
  const jefe = () => yoSoy().es_admin, puede_ = p => jefe() || yoSoy().permisos.includes(p);
  const pedir = (p, t) => puede_(p) || mal(t, '42501'), soloJefe = () => jefe() || mal('Solo quien administra', '42501');
  const prod = id => S.productos.find(p => p.id === Number(id)) || mal('Ese producto ya no está');
  const existencia = id => S.stock[id] ||= { cantidad: null, unidad: 'unidad', minimo: null, contado_at: null, desde: 0 };
  const historial = (accion, cosa, cosa_id, nombre, detalle = '') => S.historial.push({ id: S.historial.length + 1, created_at: ahora().toISOString(), quien: S.yo, quien_nombre: yoSoy().nombre, accion, cosa, cosa_id: String(cosa_id), nombre, detalle });

  // ---------- movimientos ----------
  const situacion = m => { const u = S.movs.filter(x => x.corrige === (m.corrige || m.id)).at(-1); return m.corrige ? (u.id === m.id ? 'activo' : 'viejo') : u?.tipo === 'correccion' ? 'deshecho' : u?.tipo === 'borro' ? 'borrado' : 'activo'; };
  /** Cuánto tendría que haber según los movimientos. `cambia`: como si ese pasara de activo a borrado, o al revés. */
  function daria(p, unidad, desde, hasta, cambia) {
    const v = S.movs.filter(x => x.product_id === p && x.unidad === unidad && x.id > desde && (!hasta || x.id < hasta) && ['entro', 'salio', 'conteo'].includes(x.tipo) && (situacion(x) === 'activo') !== (x.id === cambia)), c = v.filter(x => x.tipo === 'conteo').at(-1);
    return c ? v.filter(x => x.id > c.id).reduce((t, x) => t + x.cantidad, c.despues) : null;
  }
  const deMas = m => m.tipo !== 'conteo' || m.motivo === 'primero' ? 0 : m.despues - (daria(m.product_id, m.unidad, 0, m.id) ?? m.despues);
  function mover(datos) {
    const m = { id: S.movs.length + 1, created_at: ahora().toISOString(), corrige: null, venta_id: null, foto: null, nota: '', quien: S.yo, quien_nombre: yoSoy().nombre, ...datos };
    S.movs.push(m); return m;
  }
  function anotar(p, tipo, motivo, cambio, contado, nota, pedido, venta, foto) {
    const x = prod(p), s = existencia(p), ya = S.movs.find(m => m.pedido === pedido); if (ya) return ya;
    let queda = contado;
    if (tipo === 'conteo') { cambio = contado - (s.cantidad ?? contado); motivo = s.cantidad === null ? 'primero' : !cambio ? 'coincide' : cambio < 0 ? 'falta' : 'sobra'; }
    else { if (s.cantidad === null) mal('Primero hay que contar este producto'); queda = s.cantidad + cambio; if (queda < 0) mal(`No alcanza: según el sistema quedan ${s.cantidad}`); }
    const m = mover({ product_id: x.id, producto: x.name, tipo, motivo, cantidad: cambio, antes: s.cantidad, despues: queda, unidad: s.unidad, nota: String(nota || '').trim().slice(0, 200), venta_id: venta || null, foto: foto || null, pedido });
    s.cantidad = queda; if (tipo === 'conteo') { s.contado_at = m.created_at; marcarSorpresa(m); }
    return m;
  }
  const respuesta = m => ({ numero: m.id, hora: m.created_at, cantidad: m.cantidad, antes: m.antes, despues: m.despues, unidad: m.unidad });
  const items = v => S.items.filter(i => i.venta_id === v);
  const cerrarVenta = v => { if (v.estado === 'pendiente' && items(v.id).every(i => i.despachado === i.cantidad)) { v.estado = 'despachada'; v.despachada_at = ahora().toISOString(); } };
  function corregir(id, tipo, pedido) {
    const o = S.movs.find(m => m.id === id) || mal('Ese movimiento no está'), s = existencia(o.product_id), ya = S.movs.find(m => m.pedido === pedido); if (ya) return respuesta(ya);
    const esta = situacion(o);
    if (tipo === 'repuso' && esta === 'activo') mal('Ese movimiento no está borrado'); if (tipo !== 'repuso' && esta !== 'activo') mal(`Ya estaba ${esta}`);
    const queda = daria(o.product_id, s.unidad, s.desde, null, o.id); if (queda < 0) mal(`No se puede: el stock quedaría en ${queda}. Primero contá el producto`);
    if (o.venta_id && o.tipo !== 'conteo') {
      const v = S.ventas.find(x => x.id === o.venta_id), i = items(v.id).find(x => x.product_id === o.product_id), signo = tipo === 'repuso' ? 1 : -1;
      if (v.estado === 'cancelada') mal(`La venta N.º ${v.id} está cancelada: sus movimientos ya no se cambian`);
      if (o.tipo === 'salio') { i.despachado -= signo * o.cantidad; if (signo < 0) { v.estado = 'pendiente'; v.despachada_at = null; } else cerrarVenta(v); } else i.devuelto += signo * o.cantidad;
    }
    const m = mover({ product_id: o.product_id, producto: o.producto, tipo, motivo: o.motivo, cantidad: (queda ?? s.cantidad) - s.cantidad, antes: s.cantidad, despues: queda, unidad: s.unidad, nota: o.venta_id ? `Venta N.º ${o.venta_id}` : '', corrige: o.id, venta_id: o.venta_id, pedido });
    s.cantidad = queda; return respuesta(m);
  }

  // ---------- control ----------
  function noCuadra(d) {
    const l = [], hoy = S.movs.filter(m => dia(m.created_at) === d), c = S.control, act = hoy.filter(m => situacion(m) === 'activo');
    for (const p of new Set(act.filter(m => m.tipo === 'conteo').map(m => m.product_id))) {
      const cs = act.filter(m => m.tipo === 'conteo' && m.product_id === p), dif = cs.reduce((t, m) => t + deMas(m), 0); if (!dif) continue;
      const m = cs.at(-1), uno = cs.find(x => deMas(x)), antes = S.movs.filter(x => x.product_id === p && x.tipo === 'conteo' && x.id < uno.id).at(-1)?.id || 0, quienes = {};
      S.movs.filter(x => x.product_id === p && ['entro', 'salio'].includes(x.tipo) && x.id > antes && x.id < uno.id).forEach(x => { quienes[x.quien_nombre] = (quienes[x.quien_nombre] || 0) + 1; });
      const t = Object.entries(quienes).sort((a, b) => b[1] - a[1]).map(([n, k]) => `${n} (${k} ${k === 1 ? 'vez' : 'veces'})`).join(', ');
      l.push({ nivel: 'rojo', tipo: 'conteo', producto: p, que: `${dif < 0 ? 'Faltan' : 'Sobran'} ${cosas(Math.abs(dif), m.unidad)} de ${m.producto}`, detalle: `Contó ${m.quien_nombre}. ${t ? `Desde el conteo anterior lo movió: ${t}.` : 'Nadie anotó movimientos desde el conteo anterior: salió o entró sin registrarse.'}` });
    }
    const gente = f => { const g = {}; act.filter(f).forEach(m => (g[m.quien_nombre] ||= []).push(m)); return Object.entries(g); };
    for (const [n, ms] of gente(m => ['rotura', 'muestra', 'interno'].includes(m.motivo) && m.tipo === 'salio')) if (ms.length >= 3 || ms.some(m => -m.cantidad >= 5)) l.push({ nivel: 'rojo', tipo: 'sinventa', que: `${n} sacó mucho sin venta`, detalle: ms.map(m => `${cosas(-m.cantidad, m.unidad)} de ${m.producto} («${m.nota}»)`).join('; ') + '.' });
    const hora = m => new Date(m.created_at).toTimeString().slice(0, 5), tarde = m => hora(m) < c.abre || hora(m) >= c.cierra || new Date(m.created_at).getDay() === 0 && !c.domingos;
    for (const [n, ms] of gente(m => tarde(m) && !S.usuarios.find(u => u.id === m.quien)?.es_admin)) l.push({ nivel: 'rojo', tipo: 'hora', que: `${n} movió stock fuera de hora`, detalle: ms.map(m => `${hora(m)} ${cosas(Math.abs(m.cantidad), m.unidad)} de ${m.producto}`).join('; ') + '.' });
    return l;
  }
  function resumen(d) {
    const act = S.movs.filter(m => dia(m.created_at) === d && ['entro', 'salio', 'conteo'].includes(m.tipo) && situacion(m) === 'activo'), raro = noCuadra(d);
    const suma = t => { const g = {}; act.filter(m => m.tipo === t).forEach(m => { const k = [m.motivo, m.producto, m.unidad].join('|'); (g[k] ||= { producto: m.producto, cantidad: 0, unidad: m.unidad, motivo: m.motivo }).cantidad += Math.abs(m.cantidad); }); return Object.values(g).sort((a, b) => b.cantidad - a.cantidad); };
    const personas = {}; act.forEach(m => { const p = personas[m.quien] ||= { id: m.quien, nombre: m.quien_nombre, movio: 0, conto: 0 }; p[m.tipo === 'conteo' ? 'conto' : 'movio']++; });
    return { dia: d, raro, datos: { entro: suma('entro'), salio: suma('salio'), conteos: { hechos: new Set(act.filter(m => m.tipo === 'conteo').map(m => m.product_id)).size, mal: raro.filter(x => x.tipo === 'conteo').length }, personas: Object.values(personas).sort((a, b) => b.movio + b.conto - a.movio - a.conto),
      ventas: { anotadas: S.ventas.filter(v => dia(v.created_at) === d && v.estado !== 'cancelada').length, salieron: S.ventas.filter(v => v.despachada_at && dia(v.despachada_at) === d).length }, pedidos: S.pedidos.filter(p => dia(p.created_at) === d).length,
      poco: S.productos.filter(p => S.stock[p.id]?.minimo && S.stock[p.id].cantidad <= S.stock[p.id].minimo).map(p => ({ producto: p.name, cantidad: S.stock[p.id].cantidad, unidad: S.stock[p.id].unidad })) } };
  }
  const dias = () => { const hoy = dia(ahora()), l = [...new Set(S.movs.map(m => dia(m.created_at)))].filter(d => d < hoy).sort().reverse(); return l.map(d => ({ ...resumen(d), visto_at: S.vistos.includes(d) ? ahora().toISOString() : null })); };
  const rondaAbierta = () => S.rondas.find(r => !r.cerrado);
  function marcarSorpresa(m) {
    const r = rondaAbierta(); if (!r || r.persona_id !== m.quien) return;
    const i = r.items.find(x => x.id === m.product_id); if (i) i.movimiento = m.id; if (r.items.every(x => x.movimiento)) r.cerrado = m.created_at;
  }
  const toca = () => { const u = S.rondas.map(r => r.creado).at(-1) || S.movs.find(m => m.tipo === 'conteo')?.created_at; return u ? dia(new Date(u).getTime() + S.control.cada * DIA) : null; };

  // ---------- lo que la aplicación le pide a la base ----------
  const RPC = {
    panel_yo: () => { const u = yoSoy(); return { id: u.id, usuario: u.usuario, nombre: u.nombre, admin: u.es_admin, permisos: u.permisos, activo: u.activo }; },
    stock_lista: () => Object.entries(S.stock).map(([id, s]) => { const v = puede_('escaneo'); return { product_id: Number(id), cantidad: v ? s.cantidad : null, unidad: s.unidad, minimo: v ? s.minimo : null, contado: s.cantidad !== null, contado_at: s.contado_at,
      vendido: v ? S.items.filter(i => i.product_id === Number(id) && S.ventas.find(x => x.id === i.venta_id).estado === 'pendiente').reduce((t, i) => t + i.cantidad - i.despachado, 0) : null }; }),
    stock_contar({ producto, contado, nota, pedido }) {
      pedir('conteo', 'Tu usuario no puede contar stock'); if (!(contado >= 0 && contado <= 1e6)) mal('Poné cuántos contaste');
      const m = anotar(producto, 'conteo', '', null, contado, nota, pedido); return { numero: m.id, hora: m.created_at, contado: m.despues, unidad: m.unidad, coincide: ['primero', 'coincide'].includes(m.motivo), primero: m.motivo === 'primero', ...(jefe() ? { cantidad: m.cantidad, antes: m.antes } : {}) };
    },
    stock_mover({ producto, cantidad, motivo, nota, pedido, venta, foto }) {
      pedir('escaneo', 'Tu usuario no puede mover stock'); if (!(cantidad >= 1 && cantidad <= 1e6)) mal('Poné la cantidad');
      if (['rotura', 'muestra', 'interno'].includes(motivo) && String(nota || '').trim().length < 3) mal('Contá qué pasó: para quién es o cómo se rompió');
      if (motivo === 'rotura' && !foto) mal('Falta la foto de lo que se rompió'); if (motivo === 'venta' && !venta) mal('Elegí de qué venta es');
      const ya = S.movs.some(m => m.pedido === pedido), v = venta && (S.ventas.find(x => x.id === venta) || mal('Esa venta ya no está')), i = v && (items(v.id).find(x => x.product_id === producto) || mal('Esa venta no lleva este producto'));
      if (v && !ya) { if (motivo === 'venta' && v.estado !== 'pendiente') mal(`Esa venta ya está ${v.estado}`); if (motivo === 'venta' && cantidad > i.cantidad - i.despachado) mal(`A esa venta le faltan ${i.cantidad - i.despachado}, no ${cantidad}`); if (motivo === 'devolucion' && cantidad > i.despachado - i.devuelto) mal(`De esa venta salieron ${i.despachado - i.devuelto}`); }
      if (v) nota = [`Venta N.º ${v.id}`, v.cliente, String(nota || '').trim()].filter(Boolean).join(' · ');
      const entra = ['compra', 'devolucion'].includes(motivo), m = anotar(producto, entra ? 'entro' : 'salio', motivo, entra ? cantidad : -cantidad, null, nota, pedido, venta, motivo === 'rotura' ? foto : null);
      if (v && !ya) { if (motivo === 'venta') i.despachado += cantidad; else i.devuelto += cantidad; cerrarVenta(v); }
      return respuesta(m);
    },
    ventas_para: ({ producto, vuelve }) => S.ventas.map(v => ({ v, i: items(v.id).find(i => i.product_id === producto) })).filter(({ v, i }) => i && (vuelve ? v.estado !== 'cancelada' && i.despachado > i.devuelto : v.estado === 'pendiente' && i.cantidad > i.despachado))
      .map(({ v, i }) => ({ id: v.id, created_at: v.created_at, canal: v.canal, cliente: v.cliente, referencia: v.referencia, falta: vuelve ? i.despachado - i.devuelto : i.cantidad - i.despachado })),
    stock_deshacer({ movimiento, pedido }) {
      const o = S.movs.find(m => m.id === movimiento); if (!o || !['entro', 'salio'].includes(o.tipo)) mal('Ese movimiento no se puede deshacer');
      if (S.movs.some(x => x.product_id === o.product_id && x.id > o.id && x.tipo === 'conteo' && situacion(x) === 'activo')) mal('Después de eso se contó el producto. Si está mal, hay que contarlo de nuevo');
      return corregir(movimiento, 'correccion', pedido);
    },
    stock_borrar({ movimiento, reponer, pedido }) { soloJefe(); return corregir(movimiento, reponer ? 'repuso' : 'borro', pedido); },
    stock_ajustar({ producto, unidad, minimo }) { soloJefe(); const s = existencia(producto); if (s.unidad !== unidad) Object.assign(s, { unidad, cantidad: null, desde: S.movs.length }); s.minimo = minimo; historial('cambió', 'stock', producto, prod(producto).name, `unidad:${unidad},minimo:${minimo ?? 'no'}`); },
    stock_revisar: () => ({ ok: true, total: S.movs.length, huella: 'demo' + S.movs.length }), historial_revisar: () => ({ ok: true, total: S.historial.length, huella: 'demo' + S.historial.length }),
    movimientos_buscar({ f, cuantos }) {
      const QUE = { entro: 'sumo entro entrada', salio: 'resto saco salio salida', conteo: 'conto conteo', correccion: 'deshizo deshecho', borro: 'borro borrado', repuso: 'restablecio' }, POR = { compra: 'llego mercaderia compra', devolucion: 'devolucion devolvio', venta: 'venta vendio vendido', rotura: 'rotura rompio roto', muestra: 'muestra', interno: 'uso interno' }, DONDE = { online: 'tienda online web', directo: 'particular directa', qr: 'pedido qr' };
      const ps = plano(f.texto).split(/[\s,;]+/).map(w => w.replace(/^#+/, '')).filter(w => w && !['a', 'de', 'del', 'el', 'la', 'los', 'las', 'en', 'por', 'con', 'y', 'n', 'n.º', 'nro'].includes(w)), en = (k, v) => !f[k]?.length || f[k].includes(v), solo = f.solo || [], c = S.control;
      const z = S.movs.filter(m => {
        if (!jefe() && (m.quien !== S.yo || m.tipo === 'conteo')) return false;
        const v = S.ventas.find(x => x.id === m.venta_id), d = dia(m.created_at), h = new Date(m.created_at), de = S.movs[m.corrige - 1];
        if (!(f.borrados ? ['borro', 'repuso'] : ['entro', 'salio', 'conteo', 'correccion']).includes(m.tipo) || !f.borrados && situacion(m) === 'borrado') return false;
        if (f.desde && d < f.desde || f.hasta && d > f.hasta || f.producto && m.product_id !== f.producto || f.venta && m.venta_id !== f.venta || !en('quienes', m.quien) || !en('acciones', m.tipo) || !en('motivos', m.motivo) || !en('canales', v?.canal)) return false;
        if (f.min !== undefined && Math.abs(m.cantidad) < f.min || f.max !== undefined && Math.abs(m.cantidad) > f.max) return false;
        if (solo.includes('sinventa') && !(m.tipo === 'salio' && !m.venta_id) || solo.includes('foto') && !m.foto || solo.includes('nodio') && !(m.tipo === 'conteo' && deMas(m)) || solo.includes('hora') && !(h.toTimeString().slice(0, 5) < c.abre || h.toTimeString().slice(0, 5) >= c.cierra)) return false;
        const todo = ' ' + plano([m.producto, m.quien_nombre, m.nota, m.unidad, v?.cliente, v?.contacto, v?.referencia, de?.producto, de?.quien_nombre, m.id, v?.id, m.corrige, Math.abs(m.cantidad), QUE[m.tipo], POR[m.motivo], DONDE[v?.canal]].filter(Boolean).join(' ')) + ' ';
        return ps.every(p => todo.includes(/^\d{1,4}$/.test(p) ? ` ${p} ` : p));
      }).reverse();
      if (f.orden === 'viejo') z.reverse(); if (f.orden === 'cantidad') z.sort((a, b) => Math.abs(b.cantidad) - Math.abs(a.cantidad));
      const gente = {}; z.forEach(m => { (gente[m.quien] ||= { id: m.quien, nombre: m.quien_nombre, n: 0 }).n++; });
      const suma = t => Math.abs(z.filter(m => m.tipo === t).reduce((x, m) => x + m.cantidad, 0));
      return { total: z.length, entro: suma('entro'), salio: suma('salio'), conteos: z.filter(m => m.tipo === 'conteo').length, personas: Object.values(gente).sort((a, b) => b.n - a.n), productos: new Set(z.map(m => m.product_id)).size,
        filas: z.slice(0, cuantos).map(m => { const v = S.ventas.find(x => x.id === m.venta_id); return { ...m, situacion: situacion(m), diferencia: jefe() && m.tipo === 'conteo' ? deMas(m) : null, venta: v ? { id: v.id, cliente: v.cliente, canal: v.canal, referencia: v.referencia } : null, de: m.corrige ? S.movs[m.corrige - 1] : null }; }) };
    },
    venta_crear(d) {
      pedir('ventas', 'Tu usuario no puede anotar ventas'); const ya = S.ventas.find(v => v.clave === d.clave); if (ya) return ya.id;
      if (String(d.cliente || '').trim().length < 2) mal('Falta el nombre del cliente'); if (!d.items?.length) mal('Elegí qué se vendió');
      const v = { id: S.ventas.length + 1, created_at: ahora().toISOString(), canal: d.canal, cliente: d.cliente.trim(), contacto: d.contacto || '', direccion: d.direccion || '', referencia: d.referencia || '', nota: d.nota || '', estado: 'pendiente', despachada_at: null, pedido_id: d.pedido_qr, quien: S.yo, quien_nombre: yoSoy().nombre, clave: d.clave };
      S.ventas.push(v); d.items.forEach(i => S.items.push({ id: S.items.length + 1, venta_id: v.id, product_id: i.id, producto: prod(i.id).name, cantidad: i.cantidad, despachado: 0, devuelto: 0 }));
      const p = d.pedido_qr && S.pedidos.find(x => x.id === d.pedido_qr); if (p) Object.assign(p, { estado: 'cerrado', atendio: yoSoy().nombre, atendido_at: ahora().toISOString() });
      historial('creó', 'ventas', v.id, `N.º ${v.id} de ${v.cliente}`); return v.id;
    },
    venta_cambiar({ numero, nuevo }) { pedir('ventas', 'Tu usuario no puede cambiar ventas'); const v = S.ventas.find(x => x.id === numero); if (nuevo === 'cancelada' && items(numero).some(i => i.despachado > i.devuelto)) mal('Ya salieron productos de esta venta. Primero anotá la devolución en Stock'); v.estado = nuevo; historial('cambió', 'ventas', numero, `N.º ${numero} de ${v.cliente}`, 'estado:' + nuevo); },
    pedido_atender({ numero, nuevo }) { const p = S.pedidos.find(x => x.id === numero); Object.assign(p, { estado: nuevo, atendio: nuevo === 'nuevo' ? '' : yoSoy().nombre, atendido_at: nuevo === 'nuevo' ? null : ahora().toISOString() }); },
    pedido_crear({ codigo, items: l, nombre, contacto, direccion }) { if (String(nombre || '').trim().length < 2) mal('Falta tu nombre'); if (String(contacto || '').replace(/\D/g, '').length < 6 && !/^\S+@\S+\.\S+$/.test(contacto)) mal('Falta un teléfono o mail para responderte'); S.pedidos.push({ id: S.pedidos.length + 1, created_at: ahora().toISOString(), codigo, items: l.map(i => ({ id: i.id, nombre: prod(i.id).name, cantidad: i.cantidad })), nombre: nombre.trim(), contacto: contacto.trim(), direccion: direccion || '', estado: 'nuevo', atendio: '', atendido_at: null }); return S.pedidos.length; },
    resumenes_ver({ cuantos }) { soloJefe(); const l = dias(); return { hoy: resumen(dia(ahora())), dias: l.slice(0, cuantos), hay: l.length, control: S.control }; },
    resumenes_vistos: () => { S.vistos = dias().map(r => r.dia); }, control_guardar(d) { soloJefe(); S.control = { abre: d.abre_, cierra: d.cierra_, domingos: d.domingos_, cada: d.cada_ }; },
    control_avisos() { soloJefe(); const r = dias().filter(x => !x.visto_at && x.raro.some(y => y.nivel === 'rojo')), t = toca(); return { rojos: r.length, que: r[0]?.raro[0].que || null, toca: !!t && t <= dia(ahora()) && !rondaAbierta(), terminado: S.rondas.filter(x => x.cerrado && !x.visto).at(-1)?.persona || null }; },
    sorpresa_mia: () => { const r = rondaAbierta(); return r?.persona_id === S.yo ? r.items.map(i => ({ id: i.id, listo: !!i.movimiento })) : null; },
    sorpresa_ver() { soloJefe(); return { toca: toca(), hoy: dia(ahora()), cada: S.control.cada, rondas: S.rondas.map(r => ({ ...r, items: r.items.map(i => { const m = S.movs[i.movimiento - 1]; return { id: i.id, producto: prod(i.id).name, listo: !!m, unidad: m?.unidad, habia: m?.despues, dif: m ? deMas(m) : null }; }) })).reverse() }; },
    sorpresa_vista: () => { S.rondas.forEach(r => { if (r.cerrado) r.visto = true; }); }, sorpresa_cancelar: () => { S.rondas = S.rondas.filter(r => r.cerrado); },
    sorpresa_proponer({ semilla }) {
      soloJefe();
      const l = S.productos.filter(p => S.stock[p.id]?.cantidad != null).map(p => {
        const u = S.movs.filter(m => m.product_id === p.id && m.tipo === 'conteo').at(-1), ms = S.movs.filter(m => m.product_id === p.id && m.id > u.id && ['entro', 'salio'].includes(m.tipo)), q = {}; ms.forEach(m => { q[m.quien_nombre] = (q[m.quien_nombre] || 0) + 1; });
        const sin = ms.filter(m => m.tipo === 'salio' && !m.venta_id).length, hace = Math.round((ahora() - new Date(u.created_at)) / DIA); return { id: p.id, producto: p.name, movs: ms.length, sin_venta: sin, dias: hace, mas: Object.entries(q).sort((a, b) => b[1] - a[1])[0]?.[0] || null, puntos: 3 * ms.length + 6 * sin + hace / 4 + (p.id * 37 + semilla * 53) % 100 / 8 };
      }).sort((a, b) => b.puntos - a.puntos).slice(0, 5);
      return { productos: l, personas: S.usuarios.filter(u => u.activo && !u.es_admin && u.permisos.includes('conteo')).map(u => ({ id: u.id, nombre: u.nombre, movio: S.movs.filter(m => m.quien === u.id && l.some(p => p.id === m.product_id) && ['entro', 'salio'].includes(m.tipo)).length })).sort((a, b) => a.movio - b.movio) };
    },
    sorpresa_mandar({ productos, persona }) { soloJefe(); const u = S.usuarios.find(x => x.id === persona); S.rondas.push({ id: S.rondas.length + 1, creado: ahora().toISOString(), cerrado: null, persona: u.nombre, persona_id: u.id, items: productos.map(id => ({ id, movimiento: null })) }); },
  };

  // ---------- leer tablas, como sb.from(…) ----------
  const TABLAS = {
    products: () => S.productos, panel_usuarios: () => jefe() ? S.usuarios : [yoSoy()], panel_historial: () => jefe() ? S.historial : [], pedidos: () => S.pedidos,
    ventas: () => S.ventas.map(v => ({ ...v, venta_items: items(v.id) })), stock_movimientos: () => S.movs.map(m => ({ ...m, situacion: situacion(m), diferencia: m.tipo === 'conteo' ? deMas(m) : null })),
  };
  function from(tabla) {
    const f = [], orden = []; let tope = Infinity, cuenta = false, escribe = null;
    const campo = (x, k) => { const v = x[k]; return typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? Date.parse(v) : v; }, val = v => typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? Date.parse(v) : v;
    const q = {
      select: (_, o) => { cuenta = !!o?.head; return q; }, eq: (k, v) => { f.push(x => x[k] === v); return q; }, neq: (k, v) => { f.push(x => x[k] !== v); return q; }, in: (k, l) => { f.push(x => l.includes(x[k])); return q; },
      gte: (k, v) => { f.push(x => campo(x, k) >= val(v)); return q; }, lt: (k, v) => { f.push(x => campo(x, k) < val(v)); return q; }, lte: (k, v) => { f.push(x => campo(x, k) <= val(v)); return q; }, gt: (k, v) => { f.push(x => campo(x, k) > val(v)); return q; },
      order: (k, o) => { orden.push([k, o?.ascending === false ? -1 : 1]); return q; }, limit: n => { tope = n; return q; },
      insert: d => { escribe = () => { pedir('catalogo', 'Tu usuario no puede cambiar productos'); const p = { id: Math.max(0, ...S.productos.map(x => x.id)) + 1, ...d }; S.productos.push(p); historial('creó', 'products', p.id, p.name); }; return q; },
      update: d => { escribe = () => { pedir('catalogo', 'Tu usuario no puede cambiar productos'); S.productos.filter(x => f.every(g => g(x))).forEach(p => { const c = Object.keys(d).filter(k => p[k] !== d[k]); if (!c.length) return; Object.assign(p, d); historial('cambió', 'products', p.id, p.name, c.join(',')); }); }; return q; },
      then: (ok, no) => correr(() => {
        if (escribe) return void escribe();
        const l = TABLAS[tabla]().filter(x => f.every(g => g(x))); if (cuenta) return { count: l.length };
        return l.map((x, i) => [x, i]).sort((a, b) => { for (const [k, s] of orden) { const p = a[0][k] ?? '', z = b[0][k] ?? '', r = typeof p === 'string' ? p.localeCompare(z, 'es') : p - z; if (r) return r * s; } return a[1] - b[1]; }).map(x => x[0]).slice(0, tope);
      }).then(r => ok(r.data && 'count' in r.data ? { count: r.data.count, error: null } : r), no),
    };
    return q;
  }
  async function correr(f) {
    await new Promise(r => setTimeout(r, 60));  // un instante, como si fuera internet
    try { const data = f(); guardar(); return { data: data === undefined ? null : clon(data), error: null }; } catch (e) { if (!e.code) console.error(e); return { data: null, error: { message: e.message, code: e.code || 'P0001' } }; }
  }
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(S)); } catch (_) { /* navegación privada: dura lo que dura la página */ } };
  const fotos = new Map(), aTexto = b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
  const balde = () => ({ upload: async (n, b) => { fotos.set(n, await aTexto(b)); return { data: { path: n }, error: null }; }, getPublicUrl: n => ({ data: { publicUrl: fotos.get(n) } }), createSignedUrl: async n => ({ data: { signedUrl: fotos.get(n) || 'assets/dibujos/caja.png' }, error: null }) });
  const cliente = { rpc: (n, d = {}) => correr(() => RPC[n](d)), from, storage: { from: balde }, auth: { signOut: async () => ({}), getSession: async () => ({ data: { session: { access_token: 'demo' } } }), onAuthStateChange() {} } };

  // ---------- los datos inventados: los últimos doce días de una ferretería ----------
  function empezar() {
    const uso = new Date(), hoy0 = new Date(uso).setHours(0, 0, 0, 0); let reloj = 0, n = 0; const p = () => 'demo-' + (++n), a = (d, hh, mm) => { reloj = hoy0 - d * DIA + (hh * 60 + mm) * 6e4; }, soy = k => { S.yo = uuid(k); };
    ahora = () => new Date(reloj);
    S = { yo: uuid(1), usuarios: GENTE.map(([k, usuario, nombre, es_admin, permisos]) => ({ id: uuid(k), usuario, nombre, es_admin, permisos, activo: true, visto_at: new Date(uso - k * 36e5).toISOString(), created_at: new Date(hoy0 - (40 - k) * DIA).toISOString() })),
      productos: CATALOGO.map(([name, sku, dibujo], i) => ({ id: i + 1, name, sku, dibujo, img: `assets/dibujos/${dibujo}.png`, active: true })), stock: {}, movs: [], ventas: [], items: [], pedidos: [], historial: [], rondas: [], vistos: [], control: { abre: '00:00', cierra: '23:59', domingos: true, cada: 15 } };
    CATALOGO.forEach((c, i) => { S.stock[i + 1] = { cantidad: null, unidad: c[3], minimo: c[5], contado_at: null, desde: 0 }; });
    // un domingo no se trabaja: se corre al sábado
    const habil = d => new Date(hoy0 - d * DIA).getDay() === 0 ? d + 1 : d;
    const contar = (id, c) => anotar(id, 'conteo', '', null, c, '', p()), entra = (id, c, nota) => anotar(id, 'entro', 'compra', c, null, nota, p()), sale = (id, c, venta) => RPC.stock_mover({ producto: id, cantidad: c, motivo: 'venta', nota: '', pedido: p(), venta });
    const vende = (cliente, canal, l, referencia = '', contacto = '') => RPC.venta_crear({ cliente, canal, items: l.map(([id, cantidad]) => ({ id, cantidad })), referencia, contacto, clave: p() });
    a(habil(12), 9, 0); soy(2); CATALOGO.forEach((c, i) => { reloj += 4 * 6e4; contar(i + 1, c[4]); });
    a(habil(10), 10, 5); soy(3); let v = vende('Construcciones Del Sur', 'directo', [[10, 12], [1, 4]], '', '11 5555-0142'); a(habil(10), 11, 20); soy(2); sale(10, 12, v); reloj += 2 * 6e4; sale(1, 4, v);
    a(habil(9), 15, 30); soy(3); v = vende('Marta Quiroga', 'online', [[7, 1]], '#10482'); a(habil(9), 16, 45); soy(4); sale(7, 1, v);
    a(habil(8), 9, 40); soy(4); entra(4, 40, 'Remito 2214'); reloj += 6e4; entra(9, 12, 'Remito 2214');
    a(habil(7), 11, 0); soy(3); v = vende('Pinturería El Roble', 'directo', [[9, 10], [8, 2]]); a(habil(7), 12, 10); soy(2); sale(9, 10, v); reloj += 6e4; sale(8, 2, v);
    a(habil(6), 10, 15); soy(2); anotar(3, 'salio', 'rotura', -1, null, 'se cayó del estante', p(), null, 'demo.jpg');
    a(habil(5), 14, 0); soy(3); v = vende('Taller Hnos. Ibarra', 'online', [[5, 2], [11, 3]], '#10533'); a(habil(5), 15, 25); soy(4); sale(5, 2, v); reloj += 6e4; sale(11, 3, v);
    a(habil(4), 9, 30); soy(3); v = vende('Vivero Las Acacias', 'directo', [[3, 6], [7, 3]]); a(habil(4), 10, 50); soy(2); sale(3, 6, v); reloj += 6e4; sale(7, 3, v);
    a(habil(3), 16, 20); soy(4); anotar(12, 'salio', 'interno', -2, null, 'para el taller', p());
    a(habil(2), 11, 10); soy(3); v = vende('Construcciones Del Sur', 'directo', [[4, 25], [10, 8]]); a(habil(2), 12, 30); soy(2); sale(4, 25, v); reloj += 6e4; sale(10, 8, v);
    a(habil(1), 17, 40); soy(4); contar(4, existencia(4).cantidad - 3); reloj += 5 * 6e4; contar(10, existencia(10).cantidad);
    S.vistos = [...new Set(S.movs.map(m => dia(m.created_at)))].filter(d => d < dia(hoy0 - habil(1) * DIA));
    reloj = Math.max(hoy0, uso - 50 * 6e4); soy(3); vende('Marta Quiroga', 'online', [[6, 1]], '#10597'); reloj = Math.max(hoy0, uso - 35 * 6e4); vende('Pinturería El Roble', 'directo', [[8, 1], [9, 4]], '', '11 5555-0177'); vende('Obra calle Mitre', 'directo', [[1, 3], [10, 6]]);
    reloj = Math.max(hoy0, uso - 12 * 6e4); RPC.pedido_crear({ codigo: '9', items: [{ id: 9, cantidad: 2 }, { id: 8, cantidad: 1 }], nombre: 'Raúl Benítez', contacto: '11 5555-0163', direccion: 'Lavalle 1450' });
    soy(1); ahora = () => new Date(); guardar();
  }
  try { S = JSON.parse(localStorage.getItem(CLAVE)); } catch (_) { S = null; }
  if (!S?.movs) empezar();

  // ---------- la franja de arriba ----------
  function franja() {
    const d = document.createElement('div'); d.className = 'demo'; d.innerHTML = `<b>Demo</b><span>Datos inventados, solo en tu navegador</span><label>Ver como <select>${COMO.map(([k, t]) => `<option value="${uuid(k)}"${uuid(k) === S.yo ? ' selected' : ''}>${t}</option>`).join('')}</select></label><button type="button">Empezar de cero</button>`;
    d.querySelector('select').addEventListener('change', e => { S.yo = e.target.value; guardar(); location.hash = ''; location.reload(); });
    d.querySelector('button').addEventListener('click', () => { localStorage.removeItem(CLAVE); location.hash = ''; location.reload(); });
    document.body.prepend(d); document.body.classList.add('con-demo');
  }
  if (document.getElementById('admin-view')) franja();
  return {
    cliente, vaciar: () => localStorage.removeItem(CLAVE),
    async guardarUsuario(d) {
      const r = await correr(() => { soloJefe(); if (!d.nombre?.trim()) mal('Falta el nombre y apellido.'); if (!/^[a-z0-9]{3,30}$/.test(d.usuario)) mal('El usuario lleva de 3 a 30 letras o números, sin espacios ni símbolos.'); if (!d.id && !/^\d{6}$/.test(d.pin)) mal('Falta el PIN.');
        if (S.usuarios.some(u => u.usuario === d.usuario && u.id !== d.id)) mal('Ya hay alguien con ese usuario. Probá con otro.');
        const { pin, ...datos } = d; let u = S.usuarios.find(x => x.id === d.id); if (u) Object.assign(u, datos); else S.usuarios.push(u = { ...datos, id: uuid(100 + S.usuarios.length), visto_at: null, created_at: ahora().toISOString() });
        historial(d.id ? 'cambió' : 'creó', 'panel_usuarios', u.id, u.nombre); return u; });
      if (r.error) throw new Error(r.error.message); return r.data;
    },
  };
})();
