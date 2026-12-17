# Contribuir

- Antes de entregar cambios ejecuta `npm test` y `npm run build` (ver `docs/conventions/testing.md`).
- Componentes: `PascalCase.tsx`. Funciones y variables: `camelCase`. Archivos de utilidades: `kebab-case.ts` o `camelCase.ts` en `lib/`.
- Contratos de la API en `packages/shared-types`.
- Una responsabilidad por componente; si supera ~150 líneas, divídelo.
- Cambios en un módulo requieren actualizar su doc y `CHANGELOG.md`.
- Textos de interfaz en español, en minúscula tras la primera letra, verbos claros ("Entrar al panel").
