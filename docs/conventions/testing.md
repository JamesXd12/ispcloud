# Pruebas
```powershell
npm test         # Vitest: API y lógica del panel
npm run build    # tipos y compilación del panel, tipos del Worker
```

## API (`apps/api/test/`)
Ejecutan el Worker sobre SQLite en memoria con las **migraciones reales** (`sqliteD1.ts`, Node 22.13 o posterior).
- `resources.test.ts`: planes, clientes, facturas, pagos, tareas y resumen; separación entre empresas, roles y peticiones simultáneas.
- `migration.test.ts`: paso del JSON a las tablas con dos empresas y datos irregulares.
- `users.test.ts`, `password.test.ts`, `health.test.ts`: acceso, usuarios, empresas y contraseñas.

## Panel (`apps/web/src/**/*.test.ts`)
Solo lógica: cliente HTTP, formatos, CSV y destino tras iniciar sesión. Las pantallas se revisan a mano con `npm run dev`, en computadora y celular.

## Convenciones
- Una prueba por cada regla nueva o error corregido. Toda ruta con datos se prueba con dos empresas.
- Datos inventados y evidentes; nunca de clientes reales. Sin llamadas a servicios externos.
- El backend archivado conserva sus pruebas (`pytest` en `backend/`).
