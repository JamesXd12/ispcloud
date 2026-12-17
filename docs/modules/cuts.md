# Cortes y reconexiones
Ruta `/admin/cortes`. Archivo `modules/admin/cuts/CutsPage.tsx`.

- Las pestañas muestran el número de registros por vista; no se repite una franja de resumen encima de la misma lista.
- Vistas (`?vista=`):
  - **Por cortar**: clientes activos con facturas vencidas o fecha límite cumplida; atraso en días con tono por severidad; acciones Cobrar y Suspender.
  - **Pago pendiente**: al día pero con factura del mes por pagar; recordatorio por WhatsApp y Cobrar.
  - **Suspendidos**: fecha y motivo de la suspensión; Cobrar y Reconectar.
  - **Historial**: todas las suspensiones y reconexiones con motivo, nota, usuario que la hizo y origen.
- `CutDialog` pide motivo y nota, y puede crear una tarea de corte/reconexión en campo para hoy. Cortes registra la acción sobre el servicio; Tareas sirve para asignar y seguir el trabajo en campo.
- La acción pasa por `lib/cutActions.ts` → `integrations` (sin conectar: el corte debe aplicarse en el equipo) → `recordCutEvent` en el repositorio.
