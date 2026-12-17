# ISP Cloud — Beta 0.1

Administración para proveedores de internet pequeños: clientes, cobranza y tareas, desde la computadora o el celular. Varias empresas pueden usar la misma instalación con sus datos separados.

## Uso local
Requiere Node 22.13 o posterior.

```bash
npm install
npm run dev
```

Abre http://localhost:5173/admin. El comando crea la base local, inicia la API y el panel, y muestra en la consola la cuenta de prueba. Todo queda en `apps/api/.wrangler/`; no usa la cuenta de Cloudflare ni toca los datos publicados. Para empezar de cero, detén el programa y borra esa carpeta.

## Comprobar cambios
```bash
npm test
npm run build
```

## Publicación
Workers Builds está conectado a `main`: cada `push` compila, aplica las migraciones a la base de producción y despliega el Worker `ispcloud`. La primera cuenta se crea con un código de configuración de un solo uso.

## Qué no hace
- No se conecta a routers ni OLT: «cortado» es un estado en ISP Cloud y el corte se hace en el equipo.
- No envía mensajes: WhatsApp abre la aplicación de quien lo usa.
- No emite comprobantes del SRI ni guarda archivos.

## Documentación
`ARCHITECTURE.md`, `CONTRIBUTING.md`, `CHANGELOG.md` y `docs/`. El backend Python de la primera versión está archivado en `backend/`.
