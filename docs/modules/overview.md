# Resumen operativo (Administración ISP)
Ruta `/admin/operacion`. Archivo `modules/admin/overview/AdminOverviewPage.tsx`. Antes era el inicio del panel (`/admin`); desde la reorientación a monitoreo el inicio es Estado de la red (`docs/modules/monitoring.md`).

- **Primeros pasos** (`FirstSteps`): guía para una empresa nueva (planes, clientes, conexiones, facturas). Cada paso se marca con los datos guardados y el panel desaparece al completarlos.
- Aviso "Para hoy": pendientes de corte, clientes que llegan hoy a su fecha límite, tareas atrasadas y por hacer.
- Franja de indicadores: clientes totales, activos y suspendidos, con barra de distribución por estado. Deuda y cortes se consultan en sus pantallas operativas.
- Agenda de hoy: tareas del día y atrasadas, con progreso y check para completar.
- Pendientes de corte: los 5 más atrasados con acción Suspender.
- Actividad reciente: últimas suspensiones, reconexiones y pagos.
- Accesos rápidos: nuevo cliente y nueva tarea.
