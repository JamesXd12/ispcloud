# Componentes
- `components/ui.tsx`: `DataTable<T>` (orden, paginación, fila clicable), `Badge`, `CustomerStatusBadge`, `PageHeader`, `Panel`, `Segmented` (filtros en píldora con contador), `SearchInput`, `EmptyState`, `Avatar`, `InfoList`.
- `components/Icon.tsx`: iconos SVG de trazo propios (sin dependencias). Agrega nuevos al objeto `paths`.
- `components/overlays.tsx`: `Modal` y `Drawer` (panel lateral) con foco atrapado y cierre con Escape.
- `components/Toast.tsx`: `notify(mensaje, tono)` y `ToastViewport` (montado en `AdminLayout`).
- `components/RecordForms.tsx`: formularios de cliente, conexión y pago.
- `components/TaskBoard.tsx`: `TaskForm` y `TaskBoard` (vista lista agrupada por día o tablero por estado).
- `components/CustomerDrawer.tsx`: vista rápida del cliente desde cualquier listado.
- `components/ConnectionCard.tsx`: datos técnicos y estado en vivo de una conexión (vía `integrations`).
- `components/CutDialog.tsx`: confirmación de suspensión/reconexión.
- `layouts/AdminLayout.tsx`: sidebar, barra superior, tema claro/oscuro.

Cada módulo en `src/modules/<m>/` compone estos componentes. Los textos y tonos de estados viven en `lib/labels.ts`.
