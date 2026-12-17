> Archivado: describe el backend Python y pantallas retiradas en la Beta 0.1.

# Dispositivos (Monitoreo)
Rutas `/admin/dispositivos` y `/admin/dispositivos/:deviceId`. Archivos en `src/modules/devices/`. En desarrollo local, los datos se guardan en `localStorage`; el backend/API es opcional (`VITE_USE_BACKEND=true`).

## Listado (`DevicesPage.tsx`)
- Tabla con orden y paginación: nombre y tipo (con el equipo del que depende), IP, marca/modelo, ubicación, estado y estado medido (con latencia) o motivo por el que no se monitorea.
- Búsqueda por nombre, IP, MAC, serie, marca, modelo o ubicación; filtro por tipo con contadores (`?tipo=`).
- Estados: cargando, sin dispositivos (con acción para registrar) y error de API al usar el backend.

## Ficha (`DeviceDetailPage.tsx`)
- Datos del equipo: tipo, marca, modelo, IP, MAC, serie, dependencia, fecha de registro y última edición (hora local), descripción.
- Monitoreo (`DeviceMonitoringPanel.tsx`): con backend conectado muestra estado medido, latencia, pérdida, disponibilidad 24 h / 7 d, gráfico, incidentes y eventos; en modo local explica que no hay mediciones.
- Equipos que dependen de este, con enlaces.
- Ubicación en mapa (OpenStreetMap) si tiene coordenadas.
- Editar y Eliminar (con confirmación; avisa si hay equipos dependientes).

## Formulario (`DeviceForm.tsx`)
Tipo (OLT, ONU/ONT, MikroTik, Router, Switch, Servidor, Otro), nombre, marca, modelo, IP, MAC, serie, estado (Activo, En mantenimiento, Inactivo), depende de, ubicación, latitud/longitud (a mano o en el mapa), descripción e "Incluir en el monitoreo". En modo local los formularios guardan en este navegador; el backend valida cuando está habilitado.

## Situación de monitoreo (`MonitoringCell.tsx`)
Muestra el estado medido (`/api/monitoring/states`) cuando el backend está activo. En modo local solo muestra el inventario y deja claro que no hay medición real.
