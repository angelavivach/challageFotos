// Servidor del reto de fotos: sirve la web y reenvía fotos, votos y ranking a Google Apps Script.
// Sin dependencias. Variables de entorno: APPS_SCRIPT_URL, APPS_SCRIPT_TOKEN, PORT (Render la pone sola).

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 10000;
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL || "";
const APPS_SCRIPT_TOKEN = process.env.APPS_SCRIPT_TOKEN || "";
const MAX_BODY = 8 * 1024 * 1024;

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

// Llama al Apps Script con una acción y devuelve su respuesta como objeto.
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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    const html = fs.readFileSync(path.join(__dirname, "index.html"));
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(html);
  }

  if (req.method === "GET" && url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    return res.end("ok");
  }

  if (req.method === "GET" && url.pathname === "/api/ranking") {
    try {
      const r = await llamarScript("listar", {});
      return enviarJson(res, r.ok ? 200 : 500, r);
    } catch (e) {
      return enviarJson(res, 500, { ok: false, error: "No se pudo leer el ranking" });
    }
  }

  if (req.method === "POST" && url.pathname === "/api/foto") {
    try {
      const datos = JSON.parse(await leerCuerpo(req));
      const dia = Number(datos.dia);
      const propuesta = String(datos.propuesta || "").slice(0, 200);
      const foto = String(datos.foto || "");
      if (!(dia >= 1 && dia <= 30) || !foto.startsWith("data:image/")) {
        return enviarJson(res, 400, { ok: false, error: "Datos no válidos" });
      }
      const r = await llamarScript("subir", { dia, propuesta, foto });
      return enviarJson(res, r.ok ? 200 : 500, r);
    } catch (e) {
      return enviarJson(res, 400, { ok: false, error: e.message || "Error" });
    }
  }

  if (req.method === "POST" && url.pathname === "/api/voto") {
    try {
      const datos = JSON.parse(await leerCuerpo(req));
      const id = String(datos.id || "");
      const nota = Number(datos.nota);
      if (!id || !(nota >= 1 && nota <= 5)) {
        return enviarJson(res, 400, { ok: false, error: "Voto no válido" });
      }
      const r = await llamarScript("votar", { id, nota });
      return enviarJson(res, r.ok ? 200 : 500, r);
    } catch (e) {
      return enviarJson(res, 400, { ok: false, error: e.message || "Error" });
    }
  }

  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("No encontrado");
});

server.listen(PORT, () => console.log("Reto de fotos en el puerto " + PORT));
