"""Función de Vercel: /api/cuentas?a=entrar | guardar

Entrar con usuario y PIN, y manejar las cuentas (eso solo quien administra). Es lo único que necesita un servidor: el resto lo hace la base.

El PIN no se guarda ni se anota en ningún lado. A Supabase Auth va una contraseña larga que sale del PIN y de un secreto del servidor (_clave):
si fuera el PIN a secas, cualquiera podría probar el millón de PIN directo contra Supabase, sin pasar por el freno de entrar().
Supabase Auth pide un mail por cuenta y la gente entra con un usuario, así que se arma uno que no existe: nico@usuarios.invalid."""
import hashlib
import hmac
import json
import math
import os
import re
import secrets
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler

URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
PUBLICA = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "")
SECRETA = os.environ.get("SUPABASE_SECRET_KEY", "")
DOMINIO = "usuarios.invalid"
PERMISOS = ("catalogo", "conteo", "escaneo", "pedidos", "ventas")  # los mismos que en db/schema.sql y js/usuarios.js
SIEMPRE = "876000h"  # cien años: así se bloquea una cuenta en Supabase Auth
UUID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")

CORTO, TOPE_CORTO = timedelta(minutes=15), 5   # 5 errores seguidos: 15 minutos sin poder probar
LARGO, TOPE_LARGO = timedelta(hours=24), 20    # y nunca más de 20 por día: probar el millón de PIN llevaría más de cien años
TOPE_IP = 40                                   # por conexión y por día, entre todos los usuarios


# =========================================================================== hablar con Supabase
def pedir(metodo, ruta, cuerpo=None, clave=None, quien=None, prefer=None):
    """Devuelve (código, respuesta). Con la clave secreta, salvo que se pida con otra; `quien`: la sesión de una persona."""
    clave = clave or SECRETA
    h = {"apikey": clave, "Content-Type": "application/json", "User-Agent": "stock-qr-server/1.0"}
    if quien or not clave.startswith("sb_"):  # las claves nuevas de Supabase van solo en apikey
        h["Authorization"] = "Bearer " + (quien or clave)
    if prefer:
        h["Prefer"] = prefer
    r = urllib.request.Request(URL + ruta, method=metodo, headers=h, data=None if cuerpo is None else json.dumps(cuerpo).encode())
    try:
        with urllib.request.urlopen(r, timeout=15) as x:
            return x.status, json.loads(x.read() or b"null")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"null")
        except ValueError:
            return e.code, None


def tabla(metodo, nombre, filtros=None, cuerpo=None):
    st, r = pedir(metodo, "/rest/v1/%s?%s" % (nombre, urllib.parse.urlencode(filtros or {})), cuerpo, prefer="return=representation")
    if st >= 300:
        raise RuntimeError("%s %s" % (nombre, st))
    return r or []


def uno(nombre, **iguales):
    r = tabla("GET", nombre, {**{k: "eq.%s" % v for k, v in iguales.items()}, "limit": 1})
    return r[0] if r else None


def ahora():
    return datetime.now(timezone.utc)


def _cuentas(metodo, ruta, cuerpo=None):
    st, r = pedir(metodo, "/auth/v1/admin/users" + ruta, cuerpo)
    if st < 300:
        return r or {}
    if str((r or {}).get("error_code") or "") in ("email_exists", "user_already_exists"):
        raise ValueError("Ya hay alguien con ese usuario. Probá con otro.")
    raise RuntimeError("cuentas %s" % st)


def _secreto():
    s = uno("servidor", clave="secreto")
    if not s:
        tabla("POST", "servidor", cuerpo={"clave": "secreto", "valor": secrets.token_hex(32)})
        s = uno("servidor", clave="secreto")
    return s["valor"]


def _clave(id_, pin):
    return "Aa1!" + hmac.new(_secreto().encode(), ("%s|%s" % (id_, pin)).encode(), hashlib.sha256).hexdigest()


# =========================================================================== lo que se acepta
def usuario_ok(v):
    u = re.sub(r"\s", "", unicodedata.normalize("NFD", str(v or "")).lower())
    u = "".join(c for c in u if not unicodedata.combining(c))
    if not re.fullmatch(r"[a-z0-9]{3,30}", u):
        raise ValueError("El usuario son de 3 a 30 letras o números, sin espacios.")
    return u


def pin_ok(v):
    p = str(v or "")
    if not re.fullmatch(r"[0-9]{6}", p):
        raise ValueError("El PIN son 6 números.")
    if len(set(p)) == 1 or p in "01234567890" or p in "09876543210" or p[:3] == p[3:] or p[:2] * 3 == p:
        raise ValueError("Ese PIN es muy fácil de adivinar. Elegí otro.")
    return p


def _ip(ip):
    """Un resumen de la conexión, no la dirección. En IPv6 cuenta la red: cada casa tiene millones de direcciones."""
    red = ":".join(ip.split(":")[:4]) if ":" in ip else ip
    return hashlib.sha256(("%s|%s" % (_secreto(), red)).encode()).hexdigest()[:24]


# =========================================================================== entrar
def _espera(usuario, ip, mio):
    """Cuánto falta para poder probar de nuevo (0 = ya). Cuenta los errores anteriores a este intento, así cien juntos no dan cien oportunidades."""
    base = {"ok": "eq.false", "created_at": "gte." + (ahora() - LARGO).isoformat(), "id": "lt.%s" % mio, "order": "id", "select": "created_at"}
    fechas = lambda col, v: [datetime.fromisoformat(x["created_at"].replace("Z", "+00:00")) for x in tabla("GET", "panel_intentos", {**base, col: "eq." + v})]
    suyos, de_ip = fechas("usuario", usuario), fechas("ip", ip)
    hasta = [f[-tope] + dura for f, tope, dura in ((suyos, TOPE_CORTO, CORTO), (suyos, TOPE_LARGO, LARGO), (de_ip, TOPE_IP, LARGO)) if len(f) >= tope]
    return max([0, *((h - ahora()).total_seconds() for h in hasta)])


def entrar(b, ip):
    """Usuario y PIN -> una sesión de Supabase, que queda guardada en el dispositivo."""
    mal = 401, {"error": "Usuario o PIN incorrectos."}
    try:
        usuario = usuario_ok(b.get("usuario"))
    except ValueError:
        return mal
    pin, ip = str(b.get("pin") or "")[:20], _ip(ip)
    # se anota como error ANTES de probar; si después entra, se borra
    mio = tabla("POST", "panel_intentos", cuerpo={"usuario": usuario, "ip": ip, "ok": False})[0]["id"]
    borrar = lambda: tabla("DELETE", "panel_intentos", {"id": "eq.%s" % mio})
    falta = _espera(usuario, ip, mio)
    if falta:
        borrar()  # insistir mientras está bloqueado no alarga el bloqueo
        m = math.ceil(falta / 60)
        return 429, {"error": "Demasiados intentos. Probá de nuevo en %s." % ("%d minuto%s" % (m, "" if m == 1 else "s") if m < 90 else "%d horas" % math.ceil(m / 60))}
    fila = uno("panel_usuarios", usuario=usuario)
    # aunque el usuario no exista se le pregunta igual a Supabase: que tarde lo mismo y no se pueda averiguar quién trabaja acá
    st, s = pedir("POST", "/auth/v1/token?grant_type=password", {"email": "%s@%s" % (usuario, DOMINIO), "password": _clave(fila["id"] if fila else "nadie", pin)}, clave=PUBLICA)
    if st == 429 or st >= 500:
        borrar()
        return 503, {"error": "No se pudo entrar. Probá de nuevo en un minuto."}
    if st != 200 or not fila:
        return mal
    if not fila["activo"]:
        return 403, {"error": "Tu usuario está desactivado. Hablá con quien administra."}
    tabla("DELETE", "panel_intentos", {"usuario": "eq." + usuario})
    return 200, {"access_token": s["access_token"], "refresh_token": s["refresh_token"]}


# =========================================================================== manejar cuentas
def yo(token):
    """Quién es, preguntándoselo a la base con su propia sesión."""
    if not token or len(token) > 5000:
        return None
    st, u = pedir("POST", "/rest/v1/rpc/panel_yo", {}, clave=PUBLICA, quien=token)
    return u if st == 200 and isinstance(u, dict) and u.get("activo") is True else None


def _anotar(jefe, accion, fila, detalle=""):
    tabla("POST", "panel_historial", cuerpo={"quien": jefe["id"], "quien_nombre": jefe.get("nombre") or "", "accion": accion, "cosa": "panel_usuarios", "cosa_id": fila["id"], "nombre": fila["nombre"], "detalle": detalle})


def _detalle(cambios, pin):
    """Qué se cambió, con el valor nuevo cuando importa: "permisos:conteo+escaneo,activo:no,pin". Lo traduce js/usuarios.js."""
    como = lambda k, v: k + ":" + ("si" if v else "no") if isinstance(v, bool) else k + ":" + "+".join(v) if isinstance(v, list) else k
    return ",".join([*(como(k, v) for k, v in cambios.items()), *(["pin"] if pin else [])])


def _publico(f):
    return {"id": f["id"], "usuario": f["usuario"], "nombre": f["nombre"], "es_admin": bool(f["es_admin"]), "permisos": f["permisos"] or [], "activo": bool(f["activo"])}


def guardar(b, jefe):
    """Crea una cuenta (sin id) o cambia una que ya está. `jefe` es quien lo pide: ya se sabe que administra."""
    nombre = " ".join(re.sub(r"[\x00-\x1f\x7f<>]", " ", str(b.get("nombre") or "")).split())[:60]
    if not nombre:
        raise ValueError("Falta el nombre y apellido.")
    pedidos = b.get("permisos") if isinstance(b.get("permisos"), list) else []
    datos = {"usuario": usuario_ok(b.get("usuario")), "nombre": nombre, "es_admin": b.get("es_admin") is True, "permisos": [p for p in PERMISOS if p in pedidos], "activo": b.get("activo") is not False}
    pin = pin_ok(b["pin"]) if b.get("pin") else None
    otro = uno("panel_usuarios", usuario=datos["usuario"])
    if otro and otro["id"] != b.get("id"):
        raise ValueError("Ya hay alguien con ese usuario. Probá con otro.")
    return _cambiar(str(b["id"]), datos, pin, jefe) if b.get("id") else _crear(datos, pin, jefe)


def _crear(datos, pin, jefe):
    if not pin:
        raise ValueError("Falta el PIN.")
    id_ = _cuentas("POST", "", {"email": "%s@%s" % (datos["usuario"], DOMINIO), "password": secrets.token_urlsafe(32), "email_confirm": True})["id"]
    try:
        _cuentas("PUT", "/" + id_, {"password": _clave(id_, pin)})  # recién ahora se sabe el id, que va adentro de la clave
        fila = tabla("POST", "panel_usuarios", cuerpo=dict(datos, id=id_, activo=True))[0]
    except Exception:
        _cuentas("DELETE", "/" + id_)  # que no quede una cuenta sin dueño ocupando el usuario
        raise
    _anotar(jefe, "creó", fila, "es_admin:si" if datos["es_admin"] else "permisos:" + "+".join(datos["permisos"]))
    return _publico(fila)


def _cambiar(id_, datos, pin, jefe):
    antes = uno("panel_usuarios", id=id_) if UUID.fullmatch(id_) else None
    if not antes:
        raise ValueError("Esa persona ya no está.")
    if id_ == jefe["id"] and not (datos["es_admin"] and datos["activo"]):
        raise ValueError("No podés desactivarte ni dejar de administrar vos mismo: te quedarías afuera.")
    cambios, cuenta, donde = {k: v for k, v in datos.items() if antes[k] != v}, {}, {"id": "eq." + id_}
    if "usuario" in cambios:
        cuenta.update(email="%s@%s" % (datos["usuario"], DOMINIO), email_confirm=True)
    if pin:
        cuenta["password"] = _clave(id_, pin)
    if "activo" in cambios:
        cuenta["ban_duration"] = "none" if datos["activo"] else SIEMPRE
    fila = antes
    if cambios.get("activo") is False:  # primero se corta el acceso a los datos, que vale en el acto, y después la cuenta
        fila = tabla("PATCH", "panel_usuarios", donde, {"activo": False})[0]
    if cuenta:
        _cuentas("PUT", "/" + id_, cuenta)
    if cambios:
        fila = tabla("PATCH", "panel_usuarios", donde, cambios)[0]
    if pin:
        tabla("DELETE", "panel_intentos", {"usuario": "eq." + antes["usuario"]})  # con un PIN nuevo se levanta el freno
    if cambios or pin:
        _anotar(jefe, "cambió", fila, _detalle(cambios, pin))
    return _publico(fila)


# =========================================================================== entrada
def atender(accion, cuerpo, headers, ip):
    if not (URL and PUBLICA and SECRETA):
        return 503, {"error": "Faltan las claves de Supabase en Vercel (ver README)."}
    try:
        if accion == "entrar":
            return entrar(cuerpo, ip)
        if accion == "guardar":
            jefe = yo(headers.get("x-sesion", ""))
            if not jefe or jefe.get("admin") is not True:
                return 403, {"error": "Solo quien administra puede manejar usuarios."}
            return 200, guardar(cuerpo, jefe)
        return 404, {"error": "No existe."}
    except ValueError as e:
        return 400, {"error": str(e)}
    except Exception as e:  # el detalle queda en los registros de Vercel; afuera no se cuenta
        print("cuentas/%s: %r" % (accion, e))
        return 500, {"error": "Algo falló de nuestro lado. Probá de nuevo en un rato."}


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        n = int(self.headers.get("content-length") or 0) if str(self.headers.get("content-length") or 0).isdigit() else -1
        if not 0 <= n <= 20000:
            return self._responder(413, {"error": "Es demasiado grande."})
        try:
            cuerpo = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            cuerpo = {}
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        ip = (self.headers.get("x-forwarded-for") or "").split(",")[0].strip() or self.client_address[0]
        self._responder(*atender((q.get("a") or [""])[0], cuerpo if isinstance(cuerpo, dict) else {}, {k.lower(): v for k, v in self.headers.items()}, ip))

    def _responder(self, status, r):
        out = json.dumps(r, ensure_ascii=False).encode()
        self.send_response(status)
        for k, v in (("Content-Type", "application/json; charset=utf-8"), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"), ("Content-Length", str(len(out)))):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(out)

    def log_message(self, *a):
        pass
