# Reto de fotos: 30 días

Una propuesta aleatoria al día, una foto por día, votos con estrellas y ranking.

## Archivos

- `index.html`: la web del reto (móvil y ordenador).
- `server.js`: sirve la web y reenvía fotos, votos y ranking a Google Apps Script. No tiene dependencias.
- `apps-script-Code.gs`: guarda las fotos en la carpeta de Drive y lleva los votos.
- `package.json`: para Render (`npm start`).

## Puesta en marcha

1. **Google Apps Script:** en script.google.com crea un proyecto nuevo, pega `apps-script-Code.gs` y cambia `TOKEN` por una contraseña larga. Luego: Implementar → Nueva implementación → Aplicación web, con «Ejecutar como: Yo» y «Quién tiene acceso: Cualquiera». Copia la URL que te da.
2. **Render:** crea un Web Service desde el repositorio `challageFotos`, con build `npm install` y start `npm start`. En Environment añade:
   - `APPS_SCRIPT_URL`: la URL del paso 1.
   - `APPS_SCRIPT_TOKEN`: la misma contraseña que pusiste en `TOKEN`.
3. Abre la URL de Render en el móvil y pruébalo.

## Notas

- Las fotos se comparten con «cualquiera que tenga el enlace» para poder mostrarlas en el ranking.
- El día del reto se cuenta desde la primera vez que abres la web en ese dispositivo. Cada móvil tiene su propio progreso.
- Un voto por foto y por dispositivo se controla en el navegador; no es un control estricto.
