// Servidor del reto de fotos: sirve la web y reenvía cuentas, fotos, votos y comentarios a Google Apps Script.
// Sin dependencias. Variables de entorno: APPS_SCRIPT_URL, APPS_SCRIPT_TOKEN, INICIO_RETO (opcional, AAAA-MM-DD), PORT.

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 10000;
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL || "";
const APPS_SCRIPT_TOKEN = process.env.APPS_SCRIPT_TOKEN || "";
const INICIO_RETO = process.env.INICIO_RETO || "2026-12-15";
const DIAS_RETO = 30;
const MAX_BODY = 8 * 1024 * 1024;

// ---- Propuestas (sin repetidas) ----
const PROPUESTAS = [...new Set([
  "Amanecer", "Ventana", "Lugar abandonado", "Cultura", "Rutina", "Un desconocido", "Autorretrato", "Nubes",
  "Agua", "Obsesión", "Recuerdo de la infancia", "Puesta de sol", "No puedes vivir sin el", "Un buen hábito",
  "Tecnología", "Zapatos", "Algo que quieras", "Close-up", "Una cita", "Amistad", "Puente", "Líneas",
  "Instrumento", "Lámpara", "Carretera", "Algo viejo", "Retrato", "Al revés", "Reflejo", "Tiempo", "Suelo",
  "Rayo de sol", "Panorámica", "Estrellas", "Espejo", "Doble exposición", "Arquitectura", "Lugar de trabajo",
  "Flotando", "Lugar desconocido", "Fotos impresas", "Silueta", "Algo redondo", "Algo nuevo", "Tu debilidad",
  "Cambios por venir", "Comida", "Calle", "Flores", "Señalización", "Algo divertido", "Abrazo", "Una idea",
  "Sueños", "Vintage", "Libros", "Autobús", "Una kombi", "Alguien dormido", "Manos", "Despedida",
  "Un secreto inconfesable", "Fotoperiodismo", "Naturaleza", "Bosque", "Lluvia", "Una playa", "Lightpainting",
  "Danza o baile", "Bokeh", "Un animal", "Surrealista", "Ciudad", "Un globo", "Algo creativo", "Nieve", "Macro",
  "Larga exposición", "Efecto seda", "Fantasía", "Soledad", "Café", "Risas", "Miradas", "Ojos", "Un beso",
  "Niños", "Hogar", "Deporte", "Color rojo", "Algo amarillo", "Algo verde", "Algo azul", "Algo blanco",
  "Algo negro", "Algo naranja", "Algo morado", "Algo rosado", "Algo dorado", "Algo que te haga reír",
  "Blanco y negro", "Sonrisa", "Una señal", "Un animal o su huella", "Primer plano", "Amor", "Un poema",
  "Una señal de tráfico", "Un banco o asiento", "Un caminito", "Algo que huela bien", "Algo con textura",
  "Un par de cosas iguales", "Algo que flote", "Algo que haga ruido", "Una escalera", "La vista desde tu ventana",
  "Tu mano sujetando algo", "Algo pequeño en un sitio grande", "Un objeto azul", "Una sombra tuya", "Sombras",
  "Algo que estés comiendo o bebiendo", "Algo tirado en el suelo", "Algo que te guste de tu casa", "Un espejo",
  "Algo que hayas hecho con las manos", "Una nube", "El cielo desde abajo", "Algo que se pueda leer", "Un reflejo en el agua",
])];

// Orden aleatorio pero fijo (mismo para todos): semilla fija con generador determinista.
function generadorSemilla(semilla) {
  let s = semilla >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ORDEN = [...PROPUESTAS];
(function barajar() {
  const azar = generadorSemilla(20261215);
  for (let i = ORDEN.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [ORDEN[i], ORDEN[j]] = [ORDEN[j], ORDEN[i]];
  }
})();

function diaActual() {
  // Inicio a medianoche de España (UTC+1 en diciembre; el reto es corto, con esto basta).
  const inicio = Date.parse(INICIO_RETO + "T00:00:00+01:00");
  return Math.floor((Date.now() - inicio) / 86400000) + 1;
}

function reto() {
  const dia = diaActual();
  if (dia < 1) return { ok: true, antes: true, inicio: INICIO_RETO, total: DIAS_RETO };
  if (dia > DIAS_RETO) return { ok: true, terminado: true, total: DIAS_RETO, dia: DIAS_RETO };
  return { ok: true, dia: dia, total: DIAS_RETO, propuesta: ORDEN[dia - 1] };
}

// ---- Utilidades HTTP ----
function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const trozos = [];
    req.on("data", (c) => {
      total += c.length;
      if (total > MAX_BODY) {
        reject(new Error("Demasiado grande"));
        req.destroy();
        return;
      }
      trozos.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(trozos).toString("utf8")));
    req.on("error", reject);
  });
}

function enviarJson(res, codigo, obj) {
  res.writeHead(codigo, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

async function llamarScript(accion, datos) {
  if (!APPS_SCRIPT_URL || !APPS_SCRIPT_TOKEN) {
    return { ok: false, error: "Falta configurar APPS_SCRIPT_URL o APPS_SCRIPT_TOKEN" };
  }
  const r = await fetch(APPS_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ ...datos, accion, token: APPS_SCRIPT_TOKEN }),
  });
  const texto = await r.text();
  try {
    return JSON.parse(texto);
  } catch (e) {
    return { ok: false, error: "Respuesta no válida del script" };
  }
}

const USUARIO_VALIDO = /^[A-Za-z0-9_ÁÉÍÓÚáéíóúÑñ]{2,20}$/;

async function manejarPost(req, res, url) {
  const datos = JSON.parse((await leerCuerpo(req)) || "{}");

  if (url.pathname === "/api/registrar" || url.pathname === "/api/entrar") {
    const usuario = String(datos.usuario || "").trim();
    const clave = String(datos.clave || "");
    if (!USUARIO_VALIDO.test(usuario)) {
      return enviarJson(res, 400, { ok: false, error: "El usuario debe tener de 2 a 20 letras o números" });
    }
    if (clave.length < 4 || clave.length > 100) {
      return enviarJson(res, 400, { ok: false, error: "La contraseña debe tener al menos 4 caracteres" });
    }
    const accion = url.pathname === "/api/registrar" ? "registrar" : "entrar";
    const r = await llamarScript(accion, { usuario, clave });
    return enviarJson(res, r.ok ? 200 : 400, r);
  }

  if (url.pathname === "/api/foto") {
    const r0 = reto();
    if (!r0.dia || r0.antes || r0.terminado) {
      return enviarJson(res, 400, { ok: false, error: "Hoy no hay reto activo" });
    }
    const foto = String(datos.foto || "");
    if (!foto.startsWith("data:image/")) {
      return enviarJson(res, 400, { ok: false, error: "La foto no es válida" });
    }
    const r = await llamarScript("subir", {
      sesion: datos.token, dia: r0.dia, propuesta: r0.propuesta, foto: foto,
    });
    return enviarJson(res, r.ok ? 200 : 400, r);
  }

  if (url.pathname === "/api/voto") {
    const nota = Number(datos.nota);
    const id = String(datos.id || "");
    if (!id || !(nota >= 1 && nota <= 5)) {
      return enviarJson(res, 400, { ok: false, error: "Voto no válido" });
    }
    const r = await llamarScript("votar", { sesion: datos.token, id, nota });
    return enviarJson(res, r.ok ? 200 : 400, r);
  }

  if (url.pathname === "/api/comentario") {
    const id = String(datos.id || "");
    const texto = String(datos.texto || "").trim().slice(0, 300);
    if (!id || !texto) {
      return enviarJson(res, 400, { ok: false, error: "Escribe un comentario" });
    }
    const r = await llamarScript("comentar", { sesion: datos.token, id, texto });
    return enviarJson(res, r.ok ? 200 : 400, r);
  }

  return enviarJson(res, 404, { ok: false, error: "No encontrado" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  try {
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      const html = fs.readFileSync(path.join(__dirname, "index.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    if (req.method === "GET" && url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      return res.end("ok");
    }
    if (req.method === "GET" && url.pathname === "/api/reto") {
      return enviarJson(res, 200, reto());
    }
    if (req.method === "GET" && url.pathname === "/api/ranking") {
      const r = await llamarScript("listar", {});
      return enviarJson(res, r.ok ? 200 : 500, r);
    }
    if (req.method === "POST" && url.pathname.startsWith("/api/")) {
      return await manejarPost(req, res, url);
    }
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("No encontrado");
  } catch (e) {
    enviarJson(res, 400, { ok: false, error: e.message || "Error" });
  }
});

server.listen(PORT, () => console.log("Reto de fotos en el puerto " + PORT));
