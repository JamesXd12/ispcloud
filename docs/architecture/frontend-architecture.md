# Arquitectura del frontend
`main.tsx` → `AuthProvider` → `App.tsx` (rutas) → `RequireAuth` → `AdminLayout` → página.

- `api/client.ts`: `apiRequest` y `ApiError`. `api/resources.ts`: una función por operación de la API. `api/useApi.ts`: carga y refresco.
- `packages/shared-types`: contratos que comparten el panel y el Worker. `types/index.ts` los reexporta.
- `lib/`: formatos, etiquetas y tonos de estado, CSV, coordenadas y sesión.
- Las reglas de negocio (saldos, vencimientos, duplicados, permisos) están en la API, no en el panel.
