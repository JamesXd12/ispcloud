# Cobranza
Ruta `/admin/cobranza`, con `?ver=facturas` y `?ver=pagos`. Tablas `invoices` y `payments`. API: `/api/invoices` y `/api/payments`.

## Facturas
- **Generar facturas** crea una mensualidad por cada cliente activo con plan, con el precio actual del plan. Muestra antes cuántas y por cuánto. Admite el mes siguiente y los anteriores.
- **Sin duplicados:** lo garantiza el índice único `invoices_monthly_unique` (empresa, cliente, mes), aunque dos personas generen a la vez.
- **Vencimiento:** el día de corte del cliente, o el último del mes si no existe. Si ese día ya pasó en el mes actual, vence hoy.
- **Agregar cobro** (en la ficha): instalación, equipo u otro concepto aparte de la mensualidad.
- El estado (`pendiente`, `vencida`, `pagada`) no se guarda: sale del saldo y de la fecha.
- Solo se anulan facturas sin pagos.

## Pagos
- Efectivo o transferencia, total o parcial. El monto propone lo que debe el cliente y no admite más.
- Se aplica primero a las facturas más antiguas. Un pago que cubre varias queda como varias filas con el mismo `receipt_id`.
- Cada intento lleva un identificador: si la red falla y se reintenta, el pago no se registra dos veces.
- Solo un administrador anula pagos; la factura recupera el saldo.

## Morosos
Clientes con facturas vencidas, primero los de más atraso, con acciones de WhatsApp, cortar o reactivar y cobrar. WhatsApp abre la aplicación de quien lo usa; ISP Cloud no envía mensajes.

Los montos se guardan en centavos. No son comprobantes del SRI.
