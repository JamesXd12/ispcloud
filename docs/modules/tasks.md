# Tareas
Ruta `/admin/tareas`. Archivos `modules/admin/tasks/TasksPage.tsx` y `components/TaskBoard.tsx`.

- Tipos: instalación, mantenimiento, soporte técnico, corte, reconexión y otra.
- Las acciones de suspensión y reconexión se gestionan en Cortes; aquí se coordinan las tareas de campo asociadas.
- Estados: pendiente, en proceso, completada. Prioridad alta/media/baja. Fecha, hora, responsable y cliente opcional.
- Resumen en línea: para hoy, en proceso, atrasadas y completadas hoy.
- Vista **Lista** (por defecto): agrupada en atrasadas, hoy, mañana y próximos días; check para completar y píldora de estado que avanza pendiente → en proceso → completada.
- Vista **Tablero**: columnas por estado con botones Iniciar / Completar / Reabrir.
- Búsqueda, filtro por tipo (con contadores) y por estado (solo en lista). La vista elegida se recuerda.
- Crear, editar y eliminar (con confirmación). La ficha del cliente reutiliza el componente filtrado por cliente.
