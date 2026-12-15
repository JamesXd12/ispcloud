# Cobros
Ruta `/admin/cobros`. Archivo `modules/admin/billing/CollectionsPage.tsx`. Reemplaza a las antiguas páginas de facturación y pagos.

Esta sección gestiona facturas y pagos de clientes. Finanzas se ocupa del flujo de ingresos/gastos y de los cierres diarios de caja.

- Resumen del mes: facturado, cobrado (con % del facturado), por cobrar y vencido.
- Vista **Facturas** con filtro por estado y botón Cobrar en las no pagadas.
- Vista **Pagos** con edición.
- Registrar un pago que cubre la factura la marca como pagada (`savePayment`).
- No existe emisión real de facturas ni pasarela de pago.
