# Resumen
Ruta `/admin` (`modules/admin/overview/OverviewPage.tsx`). API: `GET /api/dashboard`.

- **Indicadores:** clientes activos y cortados, cobrado hoy y este mes, facturas vencidas (cantidad y saldo) y tareas sin completar. Cada uno abre su lista.
- **Deben hace más tiempo:** los primeros morosos, con «Cobrar». **Próximas tareas:** se inician y completan ahí mismo.
- **Primeros pasos:** plan → cliente → facturas. Desaparece al generar la primera factura.

Los números se calculan en la base en cada consulta. «Hoy» y «este mes» usan la hora de Ecuador (`America/Guayaquil`).
