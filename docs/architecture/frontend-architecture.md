# Arquitectura frontend
React 18 + TypeScript estricto + Vite. Capas:

1. **Tipos** (`src/types`): modelo de dominio (clientes, conexiones, facturas, pagos, tareas, eventos de corte, equipos de red).
2. **Datos** (`src/data/mock.ts`): datos ficticios con fechas relativas al día actual.
3. **Repositorio** (`src/lib/repository.ts`): única puerta de escritura; hoy guarda en `localStorage` (`isp-cloud-demo-v2`). `useAppData` suscribe las vistas.
4. **Reglas derivadas** (`src/lib/insights.ts`): saldo, facturas vencidas, días de atraso y la regla de *pendiente de corte* (activo + deuda + factura vencida o fecha límite cumplida).
5. **Integraciones** (`src/integrations`): fachada `network` para estado de conexión y suspensión/reconexión. Ver `integrations.md`.
6. **Presentación** (`src/components`, `src/modules`).

Para conectar una API se reemplazan las funciones del repositorio y el gateway de red sin tocar las páginas.
