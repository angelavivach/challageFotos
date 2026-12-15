// Google Apps Script del reto de fotos.
// Guarda las fotos en la carpeta de Drive, lleva los votos en un archivo "_votos.json" dentro de la misma carpeta
// y devuelve el ranking. Se despliega como aplicación web: Ejecutar como "Yo", acceso "Cualquiera".

const TOKEN = "CAMBIAR_POR_UNA_CONTRASEÑA_LARGA";
const CARPETA_ID = "1ALbPr_sq771n-X-jt4UU8Z9P0sorXye4";
const ARCHIVO_VOTOS = "_votos.json";

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.token !== TOKEN) return responder({ ok: false, error: "Token no válido" });
    if (d.accion === "subir") return subir(d);
    if (d.accion === "votar") return votar(d);
    if (d.accion === "listar") return listar();
    return responder({ ok: false, error: "Acción desconocida" });
  } catch (err) {
    return responder({ ok: false, error: String(err) });
  }
}

function subir(d) {
  const bytes = Utilities.base64Decode(d.foto.split(",")[1]);
  const fecha = Utilities.formatDate(new Date(), "Europe/Madrid", "yyyy-MM-dd_HHmmss");
  const blob = Utilities.newBlob(bytes, "image/jpeg", "Dia " + d.dia + " - " + fecha + ".jpg");
  const archivo = DriveApp.getFolderById(CARPETA_ID).createFile(blob);
  archivo.setDescription(JSON.stringify({ dia: d.dia, propuesta: d.propuesta }));
  archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return responder({ ok: true, id: archivo.getId() });
}

function archivoVotos() {
  const it = DriveApp.getFolderById(CARPETA_ID).getFilesByName(ARCHIVO_VOTOS);
  return it.hasNext() ? it.next() : null;
}

function leerVotos() {
  const f = archivoVotos();
  return f ? JSON.parse(f.getBlob().getDataAsString()) : {};
}

function guardarVotos(votos) {
  const f = archivoVotos();
  if (f) {
    f.setContent(JSON.stringify(votos));
  } else {
    DriveApp.getFolderById(CARPETA_ID).createFile(ARCHIVO_VOTOS, JSON.stringify(votos), "application/json");
  }
}

function votar(d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const votos = leerVotos();
    const lista = votos[d.id] || [];
    lista.push(Math.min(5, Math.max(1, Number(d.nota))));
    votos[d.id] = lista;
    guardarVotos(votos);
    return responder({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function listar() {
  const votos = leerVotos();
  const fotos = [];
  const it = DriveApp.getFolderById(CARPETA_ID).getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (f.getMimeType() !== "image/jpeg") continue;
    let info = {};
    try {
      info = JSON.parse(f.getDescription() || "{}");
    } catch (e) {}
    const lista = votos[f.getId()] || [];
    const suma = lista.reduce((a, b) => a + b, 0);
    fotos.push({
      id: f.getId(),
      dia: info.dia || 0,
      propuesta: info.propuesta || "",
      fecha: f.getDateCreated().getTime(),
      media: lista.length ? Math.round((suma / lista.length) * 100) / 100 : 0,
      votos: lista.length,
    });
  }
  fotos.sort((a, b) => b.media - a.media || b.votos - a.votos || b.fecha - a.fecha);
  return responder({ ok: true, fotos: fotos });
}
