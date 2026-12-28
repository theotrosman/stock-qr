# Stock QR

Stock, ventas y stickers con QR para un negocio chico. Cada caja lleva un código: se escanea con el celular cuando entra, cuando sale y cuando se cuenta. Así se sabe cuánto hay, y quién movió cada cosa.

**[Probar la demo](https://theotrosman.github.io/stock-qr/)** · no hay que instalar nada ni crear una cuenta · **[Ver el video](https://theotrosman.github.io/stock-qr/docs/video.mp4)** (1:20)

| Sale una venta | Se cuenta el estante | El cliente pide más |
| :---: | :---: | :---: |
| ![Un empleado escanea la caja, pone la cantidad y elige la venta](docs/venta.gif) | ![Cuenta sin saber cuánto esperaba el sistema, y quien administra ve lo que falta](docs/conteo.gif) | ![El cliente escanea el mismo código y pide](docs/cliente.gif) |

Sale de un sistema que armé para una empresa real de Argentina. Esta es la versión genérica: sin sus datos, sin su marca, y lista para que la uses en tu negocio.

## Qué hace

- **Stock.** Sumar, restar y contar desde el celular, escaneando el código o buscando el producto. Si se corta internet y tocás dos veces, se anota una sola.
- **Ventas.** Anotar una venta no baja el stock: queda por despachar. Baja cuando la caja sale de verdad, la escanean y eligen de qué venta es.
- **Conteo a ciegas.** A quien cuenta no se le dice cuánto tendría que haber, solo si coincide. La diferencia la ve quien administra, con quién movió ese producto desde el conteo anterior.
- **Roturas con foto.** Sin foto y sin explicación, no se puede restar.
- **Resumen por día.** Se arma solo y queda en rojo si algo no cuadra: un conteo que no dio, mucho que salió sin venta, movimientos fuera de hora, la misma foto usada dos veces.
- **Conteo sorpresa.** Cada tantos días elige unos pocos productos (los que más se movieron, los que salieron sin venta) y propone que los cuente quien menos los tocó.
- **Buscador de movimientos.** Entiende `esmalte roble ayer`, `rotura 12/01` o `nico #212`. Se combina con filtros y se baja en una planilla.
- **Stickers.** Uno por producto, pensados para impresora térmica en blanco y negro, en la medida de tu rollo. El mismo código le sirve al cliente para pedir más.
- **Usuarios.** Una cuenta por persona, con usuario y PIN de 6 números. Cada uno ve solo lo que le toca.

![Los movimientos, con el buscador](docs/movimientos.png)

![Stickers de varios productos y tamaños](docs/stickers.png)

## Ponerlo en tu negocio

Hace falta una cuenta en [Supabase](https://supabase.com) (la base de datos) y una en [Vercel](https://vercel.com) (donde queda publicado). Para un negocio chico suele alcanzar con los planes gratis; fijate los límites de cada uno.

1. **Copiá el repo.** Arriba a la derecha: *Use this template* → *Create a new repository*.
2. **Armá la base.** En Supabase creá un proyecto. En *SQL Editor* → *New query* pegá todo [`db/schema.sql`](db/schema.sql) y tocá *Run*.
3. **Cerrá el registro.** En *Authentication* → *Sign In / Providers*, apagá *Allow new users to sign up*. Las cuentas se crean desde la aplicación.
4. **Creá tu llave.** En *Authentication* → *Users* → *Add user*, poné tu mail y una contraseña larga, y marcá *Auto Confirm User*. Después, en el SQL Editor:
   ```sql
   insert into admins (email) values ('tu-mail@ejemplo.com');
   ```
5. **Publicalo.** En Vercel, *Add New* → *Project*, elegí tu copia del repo y cargá estas variables (están en Supabase, en *Project Settings* → *API Keys*):

   | Variable | Qué es |
   | --- | --- |
   | `SUPABASE_URL` | La dirección del proyecto |
   | `SUPABASE_PUBLISHABLE_KEY` | La clave publicable, `sb_publishable_…` |
   | `SUPABASE_SECRET_KEY` | La secreta, `sb_secret_…`. Solo va acá, nunca en un archivo |
6. **Poné tus datos** en [`js/config.js`](js/config.js): el nombre del negocio, el color, tu WhatsApp, la dirección y la clave **publicable** de Supabase. Con eso deja de ser la demo.
7. **Entrá con tu mail y tu contraseña**, andá a *Usuarios* y creá a cada persona, vos incluido. Desde ahí todos entran con usuario y PIN. El mail queda como llave de repuesto.
8. **Cargá los productos, imprimí los stickers y contá.** El primer conteo de cada producto es el punto de partida.

Los códigos llevan la dirección de tu sitio. Si vas a usar un dominio propio, ponelo antes de imprimir.

## Cómo está hecho

HTML, CSS y JavaScript sin frameworks ni compilación, una función en Python y Postgres.

```mermaid
flowchart LR
  E["Empleado con el celular"] --> A["La aplicación<br>index.html + js/"]
  C["Cliente que escanea"] --> P["p.html"]
  A -- "usuario y PIN" --> F["api/cuentas.py<br>(Vercel)"]
  F -- "sesión" --> A
  A -- "stock_mover, venta_crear…" --> B[("Postgres<br>(Supabase)")]
  P -- "pedido_crear" --> B
```

El navegador nunca escribe el stock. Llama a funciones de la base, y son ellas las que miran el permiso, hacen la cuenta y anotan el movimiento.

| Archivo | Qué tiene |
| --- | --- |
| [`db/schema.sql`](db/schema.sql) | Todo lo importante: tablas, funciones, permisos y controles |
| [`api/cuentas.py`](api/cuentas.py) | Entrar con PIN y crear cuentas. Lo único que usa la clave secreta |
| [`js/stock.js`](js/stock.js) | Escanear, sumar, restar, contar, movimientos y buscador |
| [`js/ventas.js`](js/ventas.js), [`js/pedidos.js`](js/pedidos.js) | Ventas y pedidos de clientes |
| [`js/control.js`](js/control.js) | Resúmenes y conteo sorpresa |
| [`js/etiquetas.js`](js/etiquetas.js), [`js/qr.js`](js/qr.js), [`js/escenas.js`](js/escenas.js) | Los stickers, el generador de QR y dónde va el código en cada dibujo |
| [`js/demo.js`](js/demo.js) | La demo: las mismas reglas en chico, guardadas en el navegador |

## Qué lo protege

- **Los movimientos no se editan ni se borran.** La base lo rechaza: un error se corrige con otro movimiento. Van numerados sin saltos, con la hora del servidor, y cada uno lleva una huella hecha con sus datos y la huella del anterior. Si alguien con acceso a Supabase fuerza un cambio, *Revisar faltantes* recorre la cadena y dice cuál falta o fue tocado.
- **El PIN no se guarda.** A Supabase va una contraseña larga que sale del PIN y de un secreto del servidor, así que no se puede probar de a uno contra la base.
- **Cinco errores frenan la entrada** 15 minutos, y hay topes por día y por conexión.
- **Desactivar a alguien vale en el acto**, aunque tenga la sesión abierta: el permiso se mira en cada pedido.
- **Quien no tiene cuenta** solo ve los productos que se ofrecen y puede mandar un pedido, con tope por hora.

No reemplaza una cámara ni un conteo. Si alguien saca una caja y no la escanea, el sistema se entera en el próximo conteo, no antes.

## Cambiarlo

- **Zona horaria:** la función `zona()`, al principio de `db/schema.sql`.
- **Dibujos de los stickers:** sumá un PNG en `assets/dibujos` y su renglón en `js/escenas.js`, con el lugar del código.
- **Medidas de etiqueta:** `TAMANOS`, en `js/etiquetas.js`. También hay *Otra medida…* en la pantalla.
- **Motivos para sumar o restar:** `MOTIVOS`, en `js/stock.js`, y `stock_mover`, en `db/schema.sql`.

Si cambiás `db/schema.sql`, corrélo de nuevo entero: no borra datos.

## Probar los cambios

```bash
python3 -m http.server 8000
```

Eso abre la demo en `http://localhost:8000`. Las pruebas corren solas en cada push ([`.github/workflows/pruebas.yml`](.github/workflows/pruebas.yml)); a mano:

```bash
python3 -m unittest tests.test_cuentas
```
```bash
pip install playwright && playwright install chromium && python3 -m unittest tests.test_demo
```
```bash
createdb pruebas && BASE_PRUEBAS=pruebas python3 -m unittest tests.test_base
```

Entre otras cosas prueban que dos personas no despachen la misma venta, que nadie lea lo que no le toca, que la revisión encuentre los movimientos alterados y que los stickers se lean de lejos y fuera de foco.

## In English

Stock QR is a small-business inventory and sales app. Every box carries a QR sticker; staff scan it with their phone when it comes in, goes out or gets counted. Counts are blind, movements are append-only and hash-chained, and a daily summary flags what doesn't add up. Vanilla JS, one Python function and Postgres (Supabase). The interface is in Spanish. [Try the demo](https://theotrosman.github.io/stock-qr/).

## Licencia

[MIT](LICENSE). Usalo, cambialo y vendelo si querés. Si lo ponés en tu negocio, me gustaría saberlo.
