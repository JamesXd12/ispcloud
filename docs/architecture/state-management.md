# Estado y datos
- Los datos viven en D1. El panel los pide con `useApi` al abrir cada pantalla, cada minuto y al volver a la pestaña; no guarda copias en el navegador.
- Cada acción guarda solo su registro y recarga la vista. Dos personas pueden trabajar a la vez sin conflictos; si editan el mismo campo del mismo cliente, queda la última edición.
- La sesión está en `lib/auth.tsx`. `localStorage` solo guarda el tema claro u oscuro.
