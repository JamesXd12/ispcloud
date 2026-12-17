# Pruebas

## Cómo ejecutarlas
```powershell
# Frontend (desde la raíz)
npm test            # Vitest: lógica de src/
npm run build       # verifica tipos (tsc) y compila

# Backend (desde backend/)
.venv\Scripts\python -m pytest -q
.venv\Scripts\python -m pytest -q --cov=app --cov-report=term-missing   # con cobertura
.venv\Scripts\python -m alembic check                                    # modelo y migraciones coinciden
```
Antes de entregar un cambio deben pasar las cinco.

## Backend (pytest, 63 pruebas, ~95 % de cobertura)
Cada prueba crea una base SQLite nueva aplicando las **migraciones reales** (`tests/conftest.py`), así que también prueban Alembic. El fixture `client` entra como administrador; `anon_client` no tiene sesión y `client_as(Role.x)` abre otra sesión con un usuario del rol pedido. Nada sale a la red:
- **Ping:** `FakeProber` responde según una tabla IP → alcanzable; el análisis de la salida de `ping` se prueba con textos reales de Windows (en español) y Linux (`test_prober.py`).
- **Meta:** `FakeMeta` reemplaza la Graph API con `httpx.MockTransport` (`test_notifications.py`), incluidos errores 190, 131030, 5xx y firmas del webhook.
- **Procesos:** `test_workers.py` ejecuta `monitor` y `notifier` en modo `--once`.

| Archivo | Cubre |
|---|---|
| `test_devices.py` | CRUD, validación por campo, IP única, dependencias sin ciclos |
| `test_prober.py` | Lectura de la salida de `ping` |
| `test_engine.py` | Máquina de estados: caída, recuperación, degradación, cambio de IP, incidentes |
| `test_monitoring_api.py` | Latido del motor, resumen, estados y ficha con métricas |
| `test_events_api.py` | Filtros y paginación de eventos; los eventos sobreviven a la baja del equipo |
| `test_notifications.py` | Cifrado y enmascarado, conexión con Meta, destinatarios, plantillas, envío con variables, antirrepetición, tiempo de espera, reintentos, credenciales ilegibles, webhook |
| `test_workers.py` | Procesos `--once`, error del motor registrado una sola vez |
| `test_auth.py` | Acceso sin sesión, inicio y cierre de sesión, bloqueo por intentos, vencimiento de sesión, origen ajeno, permisos por rol, usuarios, contraseñas, registro de actividad sin secretos, comandos de consola |

## API de Cloudflare (Vitest, 17 pruebas)
En `apps/api/test/`. `users.test.ts` ejecuta el Worker sobre SQLite en memoria (`sqliteD1.ts`, usa `node:sqlite`, Node 22.13 o posterior) con las migraciones reales. Incluye la separación entre empresas: datos, usuarios, pestañas con otra sesión, suspensión y permisos.

## Frontend (Vitest, 39 pruebas)
Solo lógica pura, en Node, junto al archivo que prueban (`*.test.ts`):
- `lib/validation.test.ts`: celular, cédula y RUC ecuatorianos (números sintéticos con dígito verificador válido), IP.
- `lib/format.test.ts`: dinero, teléfonos, duraciones, "hace x", métricas sin dato ("—", nunca 0).
- `lib/insights.test.ts`: saldo y regla "pendiente de corte".
- `lib/billing.test.ts`: mensualidades sin duplicados, vencimiento y saldos.
- `lib/customerCsv.test.ts`: lectura de CSV, importación y exportación de clientes.
- `lib/finance.test.ts`: libro de movimientos y totales.
- `api/client.test.ts`: errores por campo y detección de "servidor no disponible".
- `lib/mergeChanges.test.ts`: combinación de cambios simultáneos de dos personas.
- `lib/auth.test.ts`: destino seguro tras iniciar sesión y orden de los roles.

## Qué no tiene pruebas automáticas
- Componentes y pantallas de React (se verifican a mano en el navegador, en modo claro, oscuro y móvil).
- Ping real contra equipos y envío real por WhatsApp: dependen de la red del ISP y de una cuenta de Meta; se prueban con `python -m app.workers.monitor --once` y el botón "Mensaje de prueba".
- PostgreSQL: las pruebas usan SQLite; antes de producción conviene correr `alembic upgrade head` contra una base PostgreSQL vacía.

## Convenciones
- Una prueba nueva por cada regla de negocio nueva o error corregido.
- Datos de prueba inventados y evidentes (`Técnico de turno`, `10.0.0.1`, cédula `1700000001`, correos `@prueba.test`); nunca datos de clientes reales.
- Sin llamadas a servicios externos: usa los dobles existentes (`FakeProber`, `FakeMeta`, `vi.stubGlobal('fetch')`).
