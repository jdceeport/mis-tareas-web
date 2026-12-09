# Mis Tareas · web (Nivel 2)

Página de **Mis Tareas** que habla directamente con Supabase (sin pasar por Apps Script).

- Se entra con Google y **solo** puede entrar `mundojd@gmail.com`: lo garantiza la base de datos (reglas RLS), no la página.
- La clave que lleva la página es la **pública** de Supabase, pensada para ir en una web. Aquí no hay datos ni claves secretas.
- Calendar y Drive los hace el «Ayudante» (un Apps Script aparte). El resumen por correo, el archivo nocturno y lo de ClickUp los sigue haciendo la app de Apps Script.
- El código de Apps Script y el SQL están en el repositorio privado `mis-tareas`.

Publicada con GitHub Pages: https://jdceeport.github.io/mis-tareas-web/
