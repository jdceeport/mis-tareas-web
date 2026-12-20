# 📔 Mi Diario

Web en https://jdceeport.github.io/mis-tareas-web/diario/ (instalable en el móvil y el PC).

- Datos: Supabase personal «mis-tareas», tablas `diario_diarios`, `diario_entradas`, `diario_fotos`, `diario_config` (SQL en el repo privado mis-tareas, `supabase/08_diario.sql`). Solo entra mundojd@gmail.com (`mt_soy_yo()`).
- Miniaturas de las fotos: Storage, bucket privado `diario` (AAAA/entrada/foto.jpg).
- Fotos originales: Google Drive › Mi Diario › Fotos › AAAA, a través del Ayudante de Mis Tareas (`ayudante/Diario.gs` en mis-tareas). Mientras no se han subido esperan en el aparato (IndexedDB) y se reintentan solas.
- Sin build: se edita directamente `index.html`, `app.js` y `estilos.css`.
