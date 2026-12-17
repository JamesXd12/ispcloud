# Finanzas
Ruta `/admin/finanzas`. Componente `src/modules/admin/finance/FinancePage.tsx`. Lógica en `src/lib/finance.ts`.

Objetivo: revisar ingresos cobrados, gastos registrados y caja. Las facturas y pagos de clientes se consultan y registran en `/admin/cobros`.

## Secciones
- **Resumen** (por mes): ingresos cobrados y otros ingresos, gastos registrados y flujo neto, con variación contra el mes anterior; barras de los últimos 6 meses; totales por forma de pago; gastos por categoría.
- **Movimientos**: una sola lista con pagos de internet (vienen de Cobros, no se editan aquí), otros ingresos y gastos. Filtros por tipo, forma de pago y texto; totales del filtro; exportar a CSV (para el contador); editar, eliminar o "repetir hoy" un movimiento manual (útil para gastos fijos mensuales).
- **Caja del día**: debería haber (fondo + entradas − salidas en efectivo), contaste y diferencia; lista de movimientos en efectivo del día; cierre con un solo dato (efectivo contado) y fondo inicial heredado del cierre anterior; historial de cierres.

`?vista=ingresos` y `?vista=egresos` siguen funcionando y abren Movimientos filtrado.

## Datos
- `FinancialExpense` guarda movimientos manuales; `kind` es `ingreso` o `egreso` (sin `kind` = egreso, compatible con datos guardados). Categorías y su tipo en `lib/labels.ts` (`expenseCategory`).
- `CashClosure` guarda fondo inicial, efectivo contado y nota por fecha.
- `buildMovements` une pagos y movimientos manuales en un solo libro.

## Límites
En modo local los datos viven en este navegador; en la versión publicada, en los datos de la empresa. No hay contabilidad de doble partida, conciliación bancaria, facturación electrónica/SRI, cajas por cajero ni gastos recurrentes automáticos.
