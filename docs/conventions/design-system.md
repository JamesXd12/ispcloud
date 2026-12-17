# Sistema de diseño
Variables en `:root` de `src/styles.css`, con variante `:root[data-theme='dark']`:

- Superficies: `--bg`, `--surface`, `--surface-2`, `--surface-hover`, `--border`, `--border-strong`.
- Texto: `--text`, `--text-2` (secundario), `--text-3` (atenuado).
- Acción: `--accent` (teal), `--accent-soft`, `--accent-ring`.
- Estados: `--ok`, `--warn`, `--bad`, `--info`, `--neutral`, cada uno con su `-soft` para fondos.
- Sidebar: `--sidebar-*`. Radios `--r-sm/--r/--r-lg`, sombras `--shadow-sm/--shadow/--shadow-lg`.

Reglas:
- Estados siempre con texto (`Badge`), nunca solo color. Tonos centralizados en `lib/labels.ts`.
- Botones: `.btn` + `btn-primary` (una acción principal por vista), `btn-secondary`, `btn-ghost`, `btn-danger-soft`; tamaños `btn-sm`, `btn-icon`.
- Listas con `.record-list` / `.record`: fila en escritorio, tarjeta en el celular. Los indicadores (`.stat`) solo van en Resumen.
- En el celular la navegación es una barra inferior, los formularios suben desde abajo y los campos miden al menos 44 px.
- Animaciones cortas (≤ 300 ms) y desactivadas con `prefers-reduced-motion`.
- Iconos solo desde `components/Icon.tsx`. Foco visible con `:focus-visible`.
