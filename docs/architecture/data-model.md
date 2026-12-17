# Datos en D1
Esquema en `packages/database/src/schema.ts`; migraciones SQL en `packages/database/migrations/`.

| Tabla | Contenido | Reglas en la base |
|---|---|---|
| `plans` | Nombre, Mbps, precio | |
| `customers` | Datos, plan, día de corte, estado, notas | Plan de la misma empresa |
| `invoices` | Mes, concepto, monto, pagado, vencimiento | Una mensualidad por cliente y mes; lo pagado no supera el monto |
| `payments` | Monto, forma, fecha, quién lo registró, recibo | Factura y cliente de la misma empresa |
| `tasks` | Tipo, estado, fecha, cliente, responsable | |

Claves primarias y foráneas compuestas con `tenant_id`. Montos en centavos, fechas `AAAA-MM-DD`.

## Migración desde el JSON (`0006_core_isp`)
Copia lo que había en `tenant_app_data` a las tablas nuevas. **No borra esa tabla**: queda como archivo y nada la lee ni la escribe. Si un registro no cumple las reglas, falla la migración completa y la base queda como estaba.

| Antes | Ahora |
|---|---|
| Cliente `suspendido` | `cortado` |
| Cliente `pendiente` | `cortado`, con «Pendiente de instalación» en sus notas |
| Fecha límite | Día de corte (5 si no tenía) |
| Cédula, correo, etiquetas, conexiones y notas | Texto en las notas del cliente |
| Mensualidad repetida del mismo mes | Cobro con el concepto «Mensualidad repetida» |

Gastos, cierres de caja, adjuntos, equipos de red e historial automático no se copian; siguen en el archivo. Se eliminan `agents`, `devices` y `network_sites`, que estaban vacías en producción.
