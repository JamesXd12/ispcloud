# Clientes
Rutas `/admin/clientes` y `/admin/clientes/:customerId`. Tabla `customers`. API: `/api/customers`.

Un cliente tiene **un plan asignado directamente**; no hay servicios ni conexiones aparte.

## Datos
Nombre y teléfono obligatorios. Plan (sin plan no se factura), día de corte de 1 a 31, dirección, referencia, coordenadas, estado `activo` o `cortado` y notas. El código `CL-0001` lo asigna el servidor.

## Listado
Búsqueda por nombre, código, teléfono, dirección, plan o notas, sin distinguir tildes. Filtros en `?ver=`: `activo`, `cortado`, `deuda`.

## Ficha
Una página sin pestañas: contacto (WhatsApp, llamar, cómo llegar), saldo, plan, notas, facturas, pagos y tareas. Las notas son un solo texto libre por cliente.

- **Marcar corte / Reactivar** solo cambia el estado en ISP Cloud: no hay conexión con routers ni OLT, y el formulario lo avisa. Un cliente cortado conserva su deuda y deja de facturarse.
- **Eliminar** solo está disponible sin facturas, para corregir altas equivocadas.

## Importar y exportar (CSV)
Columnas: Nombre, Teléfono, Plan, Día de corte, Estado, Dirección, Referencia, Notas (`lib/customerCsv.ts`). Acepta archivos de versiones anteriores. Muestra qué filas tienen problemas antes de guardar, omite a los que ya existen y guarda todo o nada. Máximo 1000 clientes por archivo.
