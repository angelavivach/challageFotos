// Google Apps Script del reto de fotos (proyecto separado del de la búsqueda del tesoro).
// Guarda las fotos en la carpeta de Drive, las cuentas, los votos y los comentarios en "_datos.json" dentro de la misma carpeta.
// Se despliega como aplicación web: Ejecutar como "Yo", acceso "Cualquiera".

const TOKEN = "CAMBIAR_POR_UNA_CONTRASEÑA_LARGA";
const CARPETA_ID = "1ALbPr_sq771n-X-jt4UU8Z9P0sorXye4";
const ARCHIVO_DATOS = "_datos.json";

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.token !== TOKEN) return responder({ ok: false, error: "Acceso no válido" });
    if (d.accion === "registrar") return conBloqueo(() => registrar(d));
    if (d.accion === "entrar") return conBloqueo(() => entrar(d));
    if (d.accion === "subir") return conBloqueo(() => subir(d));
    if (d.accion === "votar") return conBloqueo(() => votar(d));
    if (d.accion === "comentar") return conBloqueo(() => comentar(d));
    if (d.accion === "listar") return listar();
    return responder({ ok: false, error: "Acción desconocida" });
  } catch (err) {
    return responder({ ok: false, error: String(err) });
  }
}

function conBloqueo(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// ---- Datos ----
function archivoDatos() {
  const it = DriveApp.getFolderById(CARPETA_ID).getFilesByName(ARCHIVO_DATOS);
  return it.hasNext() ? it.next() : null;
}

function leerDatos() {
  const f = archivoDatos();
  const vacio = { usuarios: {}, sesiones: {}, votos: {}, comentarios: {} };
  if (!f) return vacio;
  const d = JSON.parse(f.getBlob().getDataAsString());
  return Object.assign(vacio, d);
}

function guardarDatos(datos) {
  const f = archivoDatos();
  if (f) {
    f.setContent(JSON.stringify(datos));
  } else {
    DriveApp.getFolderById(CARPETA_ID).createFile(ARCHIVO_DATOS, JSON.stringify(datos), "application/json");
  }
}

function hashClave(salt, clave) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ":" + clave);
  return Utilities.base64Encode(bytes);
}

function usuarioDeToken(datos, token) {
  return token && datos.sesiones[token] ? datos.sesiones[token] : null;
}

// Nombre sin mayúsculas ni tildes: "Ana", "ana" y "Ána" son el mismo usuario.
function normalizar(nombre) {
  return String(nombre).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

// Devuelve la clave de la cuenta que tiene ese nombre (o null si no existe).
function buscarClave(datos, nombre) {
  const n = normalizar(nombre);
  for (const k of Object.keys(datos.usuarios)) {
    const cuenta = datos.usuarios[k];
    if (normalizar(cuenta.nombre || k) === n) return k;
  }
  return null;
}

// ---- Cuentas ----
function registrar(d) {
  const datos = leerDatos();
  if (buscarClave(datos, d.usuario)) {
    return responder({ ok: false, error: "Ese nombre de usuario ya está cogido" });
  }
  const clave = normalizar(d.usuario);
  const salt = Utilities.getUuid();
  datos.usuarios[clave] = { nombre: d.usuario, salt: salt, hash: hashClave(salt, d.clave), fotos: {} };
  const token = Utilities.getUuid();
  datos.sesiones[token] = clave;
  guardarDatos(datos);
  return responder({ ok: true, usuario: d.usuario, token: token });
}

function entrar(d) {
  const datos = leerDatos();
  const clave = buscarClave(datos, d.usuario);
  const cuenta = clave ? datos.usuarios[clave] : null;
  if (!cuenta || hashClave(cuenta.salt, d.clave) !== cuenta.hash) {
    return responder({ ok: false, error: "Usuario o contraseña incorrectos" });
  }
  const token = Utilities.getUuid();
  datos.sesiones[token] = clave;
  guardarDatos(datos);
  return responder({ ok: true, usuario: cuenta.nombre || d.usuario, token: token });
}

// ---- Fotos, votos y comentarios ----
function subir(d) {
  const datos = leerDatos();
  const clave = usuarioDeToken(datos, d.sesion);
  if (!clave || !datos.usuarios[clave]) return responder({ ok: false, error: "Tu sesión ha caducado. Vuelve a entrar." });
  const cuenta = datos.usuarios[clave];
  const usuario = cuenta.nombre || clave;
  if (cuenta.fotos[d.dia]) return responder({ ok: false, error: "Ya has enviado la foto de hoy" });

  const fecha = Utilities.formatDate(new Date(), "Europe/Madrid", "yyyy-MM-dd_HHmmss");
  const bytes = Utilities.base64Decode(d.foto.split(",")[1]);
  const blob = Utilities.newBlob(bytes, "image/jpeg", "Dia " + d.dia + " - " + usuario + " - " + fecha + ".jpg");
  const archivo = DriveApp.getFolderById(CARPETA_ID).createFile(blob);
  archivo.setDescription(JSON.stringify({ usuario: usuario, dia: d.dia, propuesta: d.propuesta }));
  try {
    archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    // Si la carpeta ya está compartida con el enlace, las fotos heredan el permiso.
  }
  cuenta.fotos[d.dia] = archivo.getId();
  guardarDatos(datos);
  return responder({ ok: true, id: archivo.getId() });
}

function votar(d) {
  const datos = leerDatos();
  const clave = usuarioDeToken(datos, d.sesion);
  if (!clave || !datos.usuarios[clave]) return responder({ ok: false, error: "Tu sesión ha caducado. Vuelve a entrar." });
  datos.votos[d.id] = datos.votos[d.id] || {};
  datos.votos[d.id][clave] = Math.min(5, Math.max(1, Number(d.nota)));
  guardarDatos(datos);
  return responder({ ok: true });
}

function comentar(d) {
  const datos = leerDatos();
  const clave = usuarioDeToken(datos, d.sesion);
  if (!clave || !datos.usuarios[clave]) return responder({ ok: false, error: "Tu sesión ha caducado. Vuelve a entrar." });
  datos.comentarios[d.id] = datos.comentarios[d.id] || [];
  datos.comentarios[d.id].push({
    usuario: datos.usuarios[clave].nombre || clave,
    texto: String(d.texto).slice(0, 300),
    fecha: new Date().getTime(),
  });
  guardarDatos(datos);
  return responder({ ok: true });
}

function listar() {
  const datos = leerDatos();
  const fotos = [];
  const it = DriveApp.getFolderById(CARPETA_ID).getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (f.getMimeType() !== "image/jpeg") continue;
    let info = {};
    try {
      info = JSON.parse(f.getDescription() || "{}");
    } catch (e) {}
    const votos = datos.votos[f.getId()] || {};
    const notas = Object.keys(votos).map(u => votos[u]);
    const suma = notas.reduce((a, b) => a + b, 0);
    fotos.push({
      id: f.getId(),
      usuario: info.usuario || "anónimo",
      dia: info.dia || 0,
      propuesta: info.propuesta || "",
      fecha: f.getDateCreated().getTime(),
      media: notas.length ? Math.round((suma / notas.length) * 100) / 100 : 0,
      votos: notas.length,
      comentarios: datos.comentarios[f.getId()] || [],
    });
  }
  fotos.sort((a, b) => b.media - a.media || b.votos - a.votos || b.fecha - a.fecha);
  return responder({ ok: true, fotos: fotos });
}
