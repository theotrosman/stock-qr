/* ===== LOS DIBUJOS DE LOS STICKERS =====
   El QR es parte del dibujo: la caja lo lleva de etiqueta, el delantal en la tela. Cada uno es una imagen cuadrada en tinta, con fondo
   transparente (assets/dibujos): sale bien en una impresora térmica, que solo hace negro.
   Cada renglón: [nombre, dónde va el código]. El lugar es [x, y, lado], sobre 100. Para sumar uno: el PNG en assets/dibujos y su renglón acá. */
const Escenas = (() => {
  const DIBUJOS = {
    caja: ['Caja', [15.76, 28.89, 63.33]],
    pote: ['Pote', [19.83, 43.21, 53.88]],
    cinta: ['Rollo de cinta', [21.42, 43.45, 52.21]],
    tijera: ['Tijera', [17.18, 39.27, 56.23]],
    martillo: ['Martillo', [26.36, 43.45, 52.21]],
    pinza: ['Pinza', [18.41, 39.27, 56.23]],
    amoladora: ['Amoladora', [16.36, 39.27, 56.23]],
    lijadora: ['Lijadora', [22.87, 48.18, 47.67]],
    manguera: ['Manguera', [29.52, 24.6, 40.96]],
    pintar: ['Pistola de pintar', [22.25, 44.3, 51.4]],
    filtro: ['Filtro', [23.49, 46.7, 49.1]],
    delantal: ['Delantal', [28.55, 49.46, 41.67]],
  };
  const src = k => `assets/dibujos/${k}.png`;
  /** El dibujo de un producto. Si no eligió ninguno, una caja. */
  function de(p) { const k = DIBUJOS[p.dibujo] ? p.dibujo : 'caja'; return { src: src(k), qr: DIBUJOS[k][1] }; }
  return { de, src, lista: Object.entries(DIBUJOS).map(([k, [n]]) => [k, n]) };
})();
