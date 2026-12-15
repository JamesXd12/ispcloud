# Integraciones de red

Estado actual: **sin conectar**. Ninguna llamada sale del navegador y la interfaz no inventa estados de red.

## Estructura
- `integrations/types.ts`: contratos. `NetworkGateway` es lo único que usa la interfaz (`getConnectionStatus`, `suspendCustomer`, `reconnectCustomer`). `ActionResult.applied` indica si la acción se ejecutó realmente en un equipo. `RouterAdapter`, `OltAdapter` y `ExternalSystemAdapter` describen lo que debe ofrecer cada fabricante o sistema externo (se implementarán en el backend).
- `integrations/disconnectedGateway.ts`: implementación usada mientras no hay backend. Estado siempre `desconocido` con origen `sin_integracion`; suspender/reconectar responden `ok: true, applied: false` con un mensaje que pide aplicar el cambio en el equipo.
- `integrations/adapters.ts`: plantillas sin implementar para MikroTik y OLT (rechazan con un error explícito).
- `integrations/index.ts`: exporta `network`, `isNetworkConnected()` y el hook `useConnectionStatus`.
- `lib/cutActions.ts`: flujo de corte — primero pide la acción a `network` y solo si responde `ok` registra el `CutEvent` y cambia el estado del cliente.

## Comportamiento en la interfaz sin conexión
- `ConnectionCard` muestra "Estado en vivo no disponible" y oculta el botón de consultar.
- `CutDialog` avisa que el cambio solo se registra en ISP Cloud y debe aplicarse en el MikroTik/OLT.
- El indicador "Monitoreo" de la sidebar ya no depende de esta fachada: refleja el latido del motor de monitoreo ICMP del backend (`docs/modules/monitoring.md`).

## Datos preparados
- `Service`: `pppoeUser`, `deviceId` (equipo de red), `port` (puerto PON / sector), `routerModel`, `onu`, `serial`, `mac`.
- `NetworkDevice`: router u OLT de ejemplo usado solo por las conexiones de clientes (demo). El inventario real es `Device`, en el backend (`/api/devices`), con IP, MAC, serie, coordenadas, dependencia y `monitoringEnabled` para el futuro motor de monitoreo.
- `CutEvent.source`: `manual` o `automatico` (para futuros cortes programados).

## Cómo conectar equipos reales
1. Backend propio que hable con RouterOS, SNMP y las OLT; las credenciales nunca llegan al navegador. El monitoreo corre como servicio independiente dentro de la red del ISP (ver `roadmap.md`).
2. Crear un `apiGateway` con `mode: 'api'` que implemente `NetworkGateway` llamando a ese backend.
3. Cambiar `export const network` en `integrations/index.ts` para usarlo (por ejemplo según una variable de entorno). Con `mode: 'api'` la interfaz vuelve a mostrar estados en vivo.
