"""Entrar con PIN y manejar cuentas (api/cuentas.py), con un Supabase de mentira que guarda todo en memoria."""
import json
import sys
import unittest
from datetime import timedelta
from pathlib import Path
from unittest import mock
from urllib.parse import parse_qsl, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "api"))
import cuentas  # noqa: E402

PIN = "482" + "913"


class Cuentas(unittest.TestCase):
    JEFA = {"id": "00000000-0000-4000-8000-000000000001", "nombre": "Ana", "admin": True, "activo": True}

    def setUp(self):
        self.t, self.mails, self.claves, self.pedidos, self.yo = {"panel_usuarios": [], "panel_historial": [], "panel_intentos": [], "servidor": []}, {}, {}, [], dict(self.JEFA)
        for nombre, valor in (("pedir", self.supabase), ("URL", "https://x.supabase.co"), ("PUBLICA", "sb_publishable_x"), ("SECRETA", "sb_secret_x")):
            p = mock.patch.object(cuentas, nombre, valor)
            p.start()
            self.addCleanup(p.stop)

    def supabase(self, metodo, ruta, cuerpo=None, clave=None, quien=None, prefer=None):
        u = urlparse(ruta)
        if u.path.endswith("/rpc/panel_yo"):
            self.assertEqual(clave, "sb_publishable_x", "en nombre de una persona nunca va la clave secreta")
            return 200, self.yo if quien == "sesion" else None
        if u.path == "/auth/v1/token":
            bien = self.claves.get(cuerpo["email"]) == cuerpo["password"]
            return (200, {"access_token": "a", "refresh_token": "r"}) if bien else (400, {"error_code": "invalid_credentials"})
        if u.path.startswith("/auth/v1/admin/users"):
            self.pedidos.append(json.dumps(cuerpo))
            id_ = u.path.rsplit("/", 1)[1] if metodo != "POST" else "00000000-0000-4000-8000-%012d" % (100 + len(self.mails))
            if metodo == "POST":
                self.mails[id_] = cuerpo["email"]
            elif metodo == "DELETE":
                self.mails.pop(id_)
                return 200, {}
            if cuerpo.get("password"):
                self.claves[self.mails[id_]] = cuerpo["password"]
            return 200, {"id": id_}
        return self.tabla(metodo, u.path.rsplit("/", 1)[1], dict(parse_qsl(u.query)), cuerpo)

    def tabla(self, metodo, nombre, q, cuerpo):
        filas = self.t[nombre]
        if metodo == "POST":
            f = {"id": len(filas) + 1, "created_at": cuentas.ahora().isoformat(), **cuerpo}
            filas.append(f)
            return 201, [f]
        def va(f):
            for k, v in q.items():
                if k in ("limit", "order", "select"):
                    continue
                op, x = v.split(".", 1)
                a = str(f[k]).lower() if isinstance(f[k], bool) else str(f[k])
                if op == "eq" and a != x or op == "gte" and a < x or op == "lt" and not int(a) < int(x):
                    return False
            return True
        esas = [f for f in filas if va(f)]
        if metodo == "DELETE":
            self.t[nombre] = [f for f in filas if f not in esas]
        if metodo == "PATCH":
            [f.update(cuerpo) for f in esas]
        return 200, esas

    def guardar(self, sesion="sesion", **b):
        return cuentas.atender("guardar", {"nombre": "Nicolás Paz", "usuario": "nico", "pin": PIN, "permisos": ["escaneo"], **b}, {"x-sesion": sesion}, "8.8.8.8")

    def entrar(self, usuario="nico", pin=PIN, ip="9.9.9.9"):
        return cuentas.atender("entrar", {"usuario": usuario, "pin": pin}, {}, ip)

    def test_solo_quien_administra(self):
        self.assertEqual([self.guardar(sesion=s)[0] for s in ("", "inventada")], [403, 403])
        for otro in ({"admin": False}, {"activo": False}, {"admin": "true"}):
            self.yo = {**self.JEFA, **otro}
            self.assertEqual(self.guardar()[0], 403, otro)
        self.assertEqual((self.pedidos, self.t["panel_usuarios"]), ([], []))

    def test_crear_y_entrar(self):
        st, r = self.guardar(usuario=" NICO ", permisos=["escaneo", "todo"])
        self.assertEqual((st, r["usuario"], r["permisos"], r["es_admin"]), (200, "nico", ["escaneo"], False))
        self.assertEqual(self.entrar(), (200, {"access_token": "a", "refresh_token": "r"}))
        self.assertEqual((self.entrar(pin="111222")[0], self.entrar(usuario="nadie")[0]), (401, 401))
        self.assertNotIn(PIN, json.dumps(self.t) + "".join(self.pedidos), "el PIN no queda en ningún lado ni le llega a Supabase")
        self.assertIn("Ya hay alguien", self.guardar()[1]["error"])

    def test_no_se_puede_probar_de_a_uno(self):
        self.guardar()
        self.assertEqual([self.entrar(pin="%06d" % (700100 + i * 37))[0] for i in range(6)], [401] * 5 + [429])
        self.assertEqual(self.entrar()[0], 429, "bloqueado, ni con el PIN bueno")
        for f in self.t["panel_intentos"]:
            f["created_at"] = (cuentas.ahora() - timedelta(minutes=16)).isoformat()
        self.assertEqual(self.entrar()[0], 200)
        self.assertEqual(self.t["panel_intentos"], [])

    def test_muchos_usuarios_desde_la_misma_conexion(self):
        for i in range(40):
            self.assertEqual(self.entrar(usuario="persona%d" % i, ip="5.5.5.5")[0], 401)
        self.assertEqual((self.entrar(usuario="otra", ip="5.5.5.5")[0], self.entrar(usuario="otra", ip="6.6.6.6")[0]), (429, 401))

    def test_datos_malos(self):
        for b in ({"nombre": " "}, {"usuario": "a b!"}, {"usuario": "ab"}, {"pin": ""}, {"pin": "12345"}, {"pin": "111111"}, {"pin": "123456"}, {"pin": "121212"}, {"id": "../x"}):
            self.assertEqual(self.guardar(**b)[0], 400, b)

    def test_si_falla_no_queda_una_cuenta_suelta(self):
        bien = self.tabla
        self.tabla = lambda m, n, q, c: (500, None) if (m, n) == ("POST", "panel_usuarios") else bien(m, n, q, c)
        self.assertEqual(self.guardar(), (500, {"error": "Algo falló de nuestro lado. Probá de nuevo en un rato."}))
        self.assertEqual(self.mails, {})

    def test_desactivar(self):
        id_ = self.guardar()[1]["id"]
        self.assertEqual(self.guardar(id=id_, pin="", activo=False)[1]["activo"], False)
        self.assertIn("ban_duration", self.pedidos[-1])
        self.assertEqual(self.entrar()[0], 403)
        self.yo["id"] = id_
        self.assertIn("te quedarías afuera", self.guardar(id=id_, pin="", activo=False)[1]["error"])
        self.assertEqual([x["detalle"] for x in self.t["panel_historial"]], ["permisos:escaneo", "activo:no"])


if __name__ == "__main__":
    unittest.main()
