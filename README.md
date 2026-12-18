# Panel CCS

Panel de administración de CCS · Criminología y Seguridad Privada SC.

- `index.html` — panel (login, Inscritos, Constancias, Cursos, Artículos y revista).
- `validar.html` — página pública para validar constancias por folio (`validar.html?folio=CCS-EVS-2026-001`).
- Base de datos y login: Supabase (proyecto `panel-ccs`). La clave que aparece en `config.js` es la *publishable* (pública por diseño); la seguridad la dan las reglas RLS.

No subir nunca la `secret key` ni la `service_role` a este repositorio.
