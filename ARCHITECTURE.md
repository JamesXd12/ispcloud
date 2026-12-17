# Arquitectura

Un Worker de Cloudflare sirve el panel y la API en el mismo dominio, con una base D1.

```
navegador → Worker (apps/api, Hono) → D1
              └ archivos del panel (apps/web, React)
```

- **`apps/web`:** panel React. Solo presenta datos y llama a la API. Ver `docs/architecture/frontend-architecture.md`.
- **`apps/api`:** sesión, permisos y reglas de negocio. `src/index.ts` tiene acceso, usuarios y empresas; `src/resources/`, un archivo por recurso; `src/http.ts`, validación y errores.
- **`packages/database`:** esquema y migraciones. Ver `docs/architecture/data-model.md`.
- **`packages/shared-types`:** contratos entre panel y API.
- **`backend/`:** backend Python archivado, sin conexión con el panel.

La empresa siempre sale de la sesión, nunca del navegador. Ver `docs/modules/companies.md`. Rutas en `docs/architecture/routing.md`.
