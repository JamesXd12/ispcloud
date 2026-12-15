# Estado
No se usa librería de estado. `src/lib/repository.ts` mantiene los datos demo y los persiste en `localStorage` (clave `isp-cloud-demo-v3`, con migración compatible desde v2 para conservar datos existentes). `useAppData` expone una suscripción con `useSyncExternalStore`; `useAccounts` (en `lib/insights.ts`) deriva saldos y estados de corte.

Estado de interfaz (pestañas, filtros, diálogos) permanece local con `useState`. Filtros que conviene enlazar viven en la URL (`?estado=`, `?ver=`, `?vista=`). Preferencias: tema (`isp-cloud-theme`) y vista de tareas (`isp-cloud-task-view`) en `localStorage`.

Los archivos del expediente del cliente (fotos y documentos) no van a `localStorage`: su contenido se guarda en IndexedDB mediante `lib/fileStorage.ts` y el repositorio solo guarda sus metadatos. "Restablecer datos de ejemplo" borra ambos.

La persistencia es solo del navegador actual y no sustituye una API/base de datos.
