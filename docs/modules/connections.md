# Conexiones de clientes (Administración ISP)
Ruta `/admin/conexiones`. Archivo `modules/admin/connections/ConnectionsPage.tsx`. Antes era "Red y equipos" (`/admin/red`, que ahora redirige aquí).

- Tabla de conexiones con búsqueda por cliente, IP, ONU, serial, MAC o PPPoE; alta y edición con `ServiceForm`.
- **Equipos de red** (`EquipmentPanel`): alta, edición y eliminación de routers y OLT; son los que ofrece el selector de `ServiceForm`. Un equipo con conexiones asignadas no se puede eliminar. Es un registro: el panel no se conecta a ellos ni muestra su estado.
- El inventario monitoreado está en Dispositivos (`docs/modules/devices.md`). Enlazar conexiones de clientes con dispositivos reales llegará cuando la administración de clientes pase al backend (etapa 3).
- En modo local hay un botón para restablecer los datos de ejemplo. En la versión publicada no existe, porque reemplazaría los datos de la empresa.
