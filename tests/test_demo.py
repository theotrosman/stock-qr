"""La aplicación en el navegador, en modo demo: lo mismo que hace una persona, con el celular.

    pip install playwright && playwright install chromium && python3 -m unittest tests.test_demo"""
import functools
import http.server
import json
import re
import threading
import unittest
from pathlib import Path

from playwright.sync_api import Error, expect, sync_playwright

RAIZ = Path(__file__).resolve().parent.parent


REGLAS = next(h["value"] for h in json.loads((RAIZ / "vercel.json").read_text(encoding="utf-8"))["headers"][0]["headers"] if h["key"] == "Content-Security-Policy")


class Silencioso(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):  # con las mismas reglas que en Vercel: si algo no se puede cargar allá, se nota acá
        self.send_header("Content-Security-Policy", REGLAS)
        super().end_headers()

    def log_message(self, *a):
        pass


class Demo(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Silencioso, directory=str(RAIZ)))
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.web = "http://127.0.0.1:%d/" % cls.srv.server_port
        cls.pw = sync_playwright().start()
        cls.nav = cls.pw.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.nav.close()
        cls.pw.stop()
        cls.srv.shutdown()

    def abrir(self, quien="ana", ancho=390):
        c = self.nav.new_context(viewport={"width": ancho, "height": 844}, locale="es-AR", timezone_id="America/Argentina/Buenos_Aires")
        self.addCleanup(c.close)
        p, self.fallas = c.new_page(), []
        p.on("pageerror", lambda e: self.fallas.append(str(e)))
        p.on("console", lambda m: m.type == "error" and self.fallas.append(m.text))
        p.goto(self.web + "index.html")
        self.ver_como(p, quien)
        return p

    def ver_como(self, p, quien):
        n = {"ana": 1, "nico": 2, "lucia": 3}[quien]
        expect(p.locator("#admin-user")).not_to_be_empty()
        if n > 1 or p.locator(".demo select").input_value()[-1] != "1":
            with p.expect_navigation():
                p.select_option(".demo select", "00000000-0000-4000-8000-%012d" % n)
        expect(p.locator("#admin-user")).to_contain_text({"ana": "Ana", "nico": "Nico", "lucia": "Lucía"}[quien])

    def ir(self, p, k):
        p.evaluate("k => pestana(k).click()", k)

    def cuantas(self, p, id_):
        return int(p.locator(f"#st-lista [data-p='{id_}'] strong").inner_text())

    def tocar(self, p, numero):
        for k in str(numero):
            p.click(f"#st-hoja [data-k='{k}']")

    def test_todas_las_pantallas(self):
        for ancho in (390, 1280):
            p = self.abrir(ancho=ancho)
            for k in ("stock", "etiquetas", "productos", "ventas", "pedidos", "resumenes", "sorpresa", "usuarios"):
                self.ir(p, k)
                expect(p.locator("#tab-" + k)).to_be_visible()
                self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth"), ancho, (k, "se sale de la pantalla"))
            self.assertEqual(self.fallas, [])

    def test_de_la_venta_a_la_salida(self):
        """Lucía anota la venta: el stock no baja. Nico escanea lo que sale y elige esa venta: ahí sí."""
        p = self.abrir("lucia")
        self.ir(p, "ventas")
        p.click("#ve-nueva")
        p.fill("#ve-cliente", "Panadería Central")
        p.fill("#ve-buscar", "pinza")
        p.click("#ve-res button")
        p.fill("#ve-items input", "2")
        p.click("[data-h=guardar]")
        expect(p.locator("#toast")).to_contain_text("anotada")
        self.ver_como(p, "nico")
        self.ir(p, "stock")
        antes = self.cuantas(p, 2)
        self.assertEqual(p.evaluate("Stock.escaneado(Enlace.link(2))"), "", "el QR del sticker abre ese producto")
        self.tocar(p, 2)
        p.click("#st-dale")
        p.click(".st-ventas button:has-text('Panadería Central')")
        expect(p.locator("#st-hoja-t")).to_have_text("Restaste 2 unidades")
        p.click("[data-h=cerrar]")
        expect(p.locator("#st-lista [data-p='2'] strong")).to_have_text(str(antes - 2))
        p.click("[data-v=movimientos]")
        p.fill("#mo-texto", "panaderia hoy")
        expect(p.locator("#st-movs li")).to_have_count(1)
        expect(p.locator("#mo-cuenta")).to_contain_text("1 movimiento")
        self.ver_como(p, "lucia")
        self.ir(p, "ventas")
        p.click("[data-e=despachada]")
        expect(p.locator("#ve-lista")).to_contain_text("Panadería Central")
        self.assertEqual(self.fallas, [])

    def test_contar_a_ciegas_y_lo_ve_quien_administra(self):
        p = self.abrir("nico")
        self.ir(p, "stock")
        antes = self.cuantas(p, 1)
        p.click("#st-lista [data-p='1']")
        p.click("[data-modo=conteo]")
        self.tocar(p, antes - 4)
        p.click("#st-dale")
        expect(p.locator("#st-hoja-t")).to_have_text("No coincide con el sistema")
        self.assertNotIn(str(antes), " ".join(p.locator("#st-hoja .st-listo p").all_inner_texts()), "no se le dice cuánto esperaba el sistema")
        p.click("[data-h=cerrar]")
        self.ver_como(p, "ana")
        self.ir(p, "resumenes")
        expect(p.locator(".re-dia").first).to_contain_text("Faltan 4 unidades de Martillo")
        self.assertEqual(self.fallas, [])

    def test_cada_uno_ve_lo_suyo(self):
        p = self.abrir("nico")
        self.assertEqual(p.evaluate("[...document.querySelectorAll('.admin-tabs .tab')].map(t => t.dataset.tab)"), ["stock", "etiquetas"])
        self.ver_como(p, "lucia")
        self.assertNotIn("usuarios", p.evaluate("[...document.querySelectorAll('.admin-tabs .tab')].map(t => t.dataset.tab)"))

    def test_el_cliente_pide(self):
        p = self.abrir()
        p.goto(self.web + "p.html?9")
        p.click("[data-s='1']")
        p.fill("[name=nombre]", "Raúl <b>")
        p.fill("[name=contacto]", "+11111")
        p.click("form button")
        expect(p.locator("#mal")).to_contain_text("está incompleto")
        p.fill("[name=contacto]", "11 5555 0100")
        p.click("form button")
        expect(p.locator("h1")).to_have_text("Recibimos tu pedido")
        p.goto(self.web + "index.html#pedidos")
        expect(p.locator(".pe-item").first).to_contain_text("Raúl <b>")
        expect(p.locator(".pe-item").first).to_contain_text("2 Esmalte")
        self.assertEqual(self.fallas, [])

    def test_los_stickers_se_leen(self):
        """El sticker como sale impreso, leído con jsQR (el lector que usa la aplicación en iPhone), también de lejos y algo fuera de foco."""
        p = self.abrir(ancho=1280)
        for intento in range(4):
            try:
                p.add_script_tag(url="https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js")
                break
            except Error:
                if intento == 3:
                    raise
                p.wait_for_timeout(2000)
        leer = """async ([id, tipo, estilo, w, h]) => {
            await Etiquetas._probar({ p: state.products.find(p => p.id === id) }, tipo, estilo, w, h);
            const im = await Etiquetas.imagen(), out = [];
            for (const [lado, foco] of [[900, 0], [Math.max(330, Math.max(w, h) * 4.2), 0], [800, 1.5]]) { const c = document.createElement('canvas'), x = c.getContext('2d'), k = lado / Math.max(im.width, im.height); c.width = c.height = 960; x.fillStyle = '#ddd'; x.fillRect(0, 0, 960, 960); if (foco) x.filter = `blur(${foco}px)`;
              x.drawImage(im, 480 - im.width * k / 2, 480 - im.height * k / 2, im.width * k, im.height * k); out.push(jsQR(x.getImageData(0, 0, 960, 960).data, 960, 960)?.data || ''); }
            return out; }"""
        for id_ in range(1, 13):
            for caso in (("pedir", "negro", 60, 60), ("estante", "negro", 100, 50), ("pedir", "color", 60, 80), ("estante", "negro", 50, 25)):
                with self.subTest((id_, *caso)):
                    self.assertEqual(p.evaluate(leer, [id_, *caso]), [self.web + "p.html?%d" % id_] * 3)

    def test_nada_privado_en_los_archivos(self):
        for f in RAIZ.rglob("*"):
            if f.suffix in (".js", ".html", ".py", ".sql", ".md", ".yml", ".json") and ".git/" not in str(f):
                self.assertNotRegex(f.read_text(encoding="utf-8"), r"sb_secret_[A-Za-z0-9]{8}|eyJhbGciOi[A-Za-z0-9_-]{20}|sb_publishable_[A-Za-z0-9]{8}", f.name)
        self.assertRegex((RAIZ / "js/config.js").read_text(encoding="utf-8"), re.compile(r"SUPABASE_URL: ''"))


if __name__ == "__main__":
    unittest.main()
