# Clientes
Rutas `/admin/clientes` y `/admin/clientes/:customerId`.

## Listado (`CustomersPage`)
- Búsqueda por nombre, código (CL-0001), cédula/RUC, teléfono, dirección, IP, ONU, serial o usuario PPPoE (sin distinguir tildes).
- Filtros frecuentes: todos, activos, suspendidos y con deuda. En “Más filtros” están pendientes de instalación, por cortar y con facturas vencidas, además de los criterios técnicos. Se reflejan en `?estado=`.
- Filtros avanzados combinables y compartibles por URL: IP parcial, router/OLT de red, modelo del router del cliente, tipo de conexión, ciudad/zona, plan, ONU/serial/MAC/PPPoE/puerto, etiqueta y conexión sin equipo asignado.
- El contador y la tabla se actualizan con todos los filtros combinados; al filtrar conexiones, la fila muestra la conexión coincidente.
- Tabla con orden por columna: cliente, contacto, plan y precio, conexión, estado y saldo.
- Al hacer clic en una fila se abre el panel lateral (`CustomerDrawer`, `?ver=<id>`): acciones rápidas (llamar, WhatsApp, cobrar, editar), aviso de saldo, plan, contacto, conexiones, últimos cortes y botón de suspender/reconectar.

### Importar y exportar (CSV)
- **Importar** (`ImportCustomers`, reglas en `lib/customerCsv.ts`): columnas Nombre, Celular y Ciudad obligatorias; Cédula o RUC, Correo, Dirección, Sector, Plan, Estado, Fecha límite y Etiquetas opcionales. Hay una plantilla descargable.
- Acepta `;`, `,` o tabulador, UTF-8 o la codificación de Windows, y repone el cero inicial que Excel borra en celulares y cédulas.
- Muestra cuántos clientes se van a crear y qué filas tienen problemas; solo guarda al confirmar. Omite los que ya existen (misma cédula/RUC, o mismo nombre y celular). No actualiza clientes existentes ni importa conexiones.
- **Exportar** descarga el listado filtrado con las mismas columnas.

## Ficha y expediente digital (`CustomerDetailPage`)
La pestaña activa vive en la URL (`?seccion=informacion|fotos|documentos|ubicacion|cobros|tareas|historial`), así recargar o volver atrás no pierde el contexto. Las secciones del expediente están en `modules/admin/customers/profile/`.

| Pestaña | Qué tiene |
|---|---|
| Resumen | Cuenta, contacto (con sector y coordenadas), tarjetas del expediente (notas, fotos, documentos, ubicación) con la última nota, y conexiones. |
| Información adicional (`NotesSection`) | Notas con tipo (descripción general, administrativa, técnica, instalación, comentario interno), fecha y autor; crear, editar, eliminar (con confirmación) y filtrar por tipo. Ctrl+Enter guarda. |
| Fotografías (`PhotosSection`) | Arrastrar y soltar o elegir JPG/JPEG/PNG/WEBP (máx. 10 MB c/u), galería con descripción y fecha, visor a pantalla completa con flechas del teclado, descarga y eliminación con confirmación. |
| Documentos (`DocumentsSection`) | PDF, Word, Excel, PowerPoint, OpenDocument, TXT, CSV, RTF, XML, KML/KMZ, ZIP, RAR, 7Z e imágenes (máx. 25 MB c/u); lista con icono por formato, extensión, tamaño, fecha y descripción; descargar y eliminar. Se rechazan ejecutables y otros formatos con un aviso por archivo. |
| Ubicación (`LocationSection`) | Dirección, sector, referencia, latitud y longitud. Mapa (`components/MapPicker`, mosaicos de OpenStreetMap) para ver el marcador y, al modificar, marcar con clic; también se pueden escribir o pegar "lat, lng" de Google Maps, o usar la ubicación actual del dispositivo. Botones para abrir en Google Maps, cómo llegar y copiar; lista de clientes a menos de 2 km. |
| Facturas y pagos, Tareas | Igual que antes. |
| Historial (`HistorySection`) | Línea de tiempo por día con cambios del expediente (perfil, notas, archivos, ubicación), cortes y reconexiones, pagos y tareas completadas; filtro por tipo. |

### Almacenamiento del expediente
- Metadatos (`CustomerNote`, `CustomerAttachment`, `CustomerActivity`) en el repositorio, siempre con `customerId`.
- Contenido de los archivos en IndexedDB (`lib/fileStorage.ts`, base `isp-cloud-files`), con clave `<customerId>/<attachmentId>`. No se convierten a imágenes ni a base64.
- Reglas de formato y tamaño en `lib/attachments.ts`. Para un servidor real se reemplaza `fileStorage` (subida/descarga) sin tocar las pantallas.
- Utilidades de coordenadas y distancia en `lib/geo.ts`, base para la futura planificación de rutas.
- El mapa necesita internet para los mosaicos; sin conexión se ve una cuadrícula y el marcador sigue funcionando.

## Estados
`activo`, `suspendido`, `pendiente` (contratado, sin instalar). "Por cortar" no es un estado guardado: se deriva en `lib/insights.ts`.
