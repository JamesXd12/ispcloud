# Componentes
- `ui.tsx`: `PageHeader`, `Panel`, `Segmented`, `SearchInput`, `EmptyState`, `Badge`, `LimitedList`, `DataTable` (usuarios y empresas).
- `FormDialog.tsx`: todo formulario en ventana. Muestra los errores por campo que devuelve la API y evita envíos dobles.
- `CustomerForm.tsx`, `BillingForms.tsx` (pago, corte, cobro, facturas del mes) y `TaskList.tsx` (lista y formulario de tareas).
- `CustomerRow.tsx` y `BillingRows.tsx`: filas de las listas. En el celular se vuelven tarjetas.
- `LoadState.tsx` y `ApiErrorState.tsx`: carga y errores con «Reintentar».
- `overlays.tsx`: `Modal` y `ConfirmDialog`. No se abre una ventana desde otra.
