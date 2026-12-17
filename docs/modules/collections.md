# Cobros
Ruta `/admin/cobros`. Archivo `modules/admin/billing/CollectionsPage.tsx`. Reemplaza a las antiguas páginas de facturación y pagos.

Esta sección gestiona facturas y pagos de clientes. Finanzas se ocupa del flujo de ingresos/gastos y de los cierres diarios de caja.

- Resumen del mes: facturado, cobrado (con % del facturado), por cobrar y vencido. Por cobrar y vencido suman saldos: descuentan los abonos.
- **Generar facturas del mes** (`MonthlyInvoicesForm`): una por cliente activo con plan de precio mayor a cero. Muestra cuántas y por cuánto antes de guardar, avisa de los clientes sin plan y mueve su fecha límite de pago. Se puede repetir sin duplicar: el número sale del periodo y el código del cliente (`F-2026-12-CL0001`). La genera una persona; no hay facturación programada.
- **Factura** suelta con concepto (instalación, equipo…), también desde la ficha del cliente.
- **Anular**: elimina una factura sin pagos, con confirmación. Con pagos no se puede.
- Una factura pendiente pasa a vencida sola cuando pasa su fecha límite, y a pagada cuando los abonos la cubren (`settleInvoices`).
- Las reglas están en `src/lib/billing.ts`.
- Vista **Facturas** con filtro por estado y botón Cobrar en las no pagadas.
- Vista **Pagos** con edición y quién registró cada uno. No se pueden eliminar.
- El pago propone el saldo de la factura, admite abonos parciales y rechaza montos mayores al saldo.
- No existe emisión real de facturas ni pasarela de pago.
