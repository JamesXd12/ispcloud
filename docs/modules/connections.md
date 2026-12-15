# Conexiones de clientes (Administración ISP)
Ruta `/admin/conexiones`. Archivo `modules/admin/connections/ConnectionsPage.tsx`. Antes era "Red y equipos" (`/admin/red`, que ahora redirige aquí).

- Tabla de conexiones con búsqueda por cliente, IP, ONU, serial, MAC o PPPoE; alta y edición con `ServiceForm`.
- Son datos administrativos de ejemplo guardados en el navegador. El selector de equipo de `ServiceForm` usa los equipos de ejemplo (`networkDevices` de `data/mock.ts`), no el inventario real.
- El inventario real de equipos está en Dispositivos (`docs/modules/devices.md`). Enlazar conexiones de clientes con dispositivos reales llegará cuando la administración de clientes pase al backend (etapa 3).
- Botón para restablecer los datos de ejemplo.
