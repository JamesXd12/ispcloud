/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL base de la API (sin barra final). Vacía: mismo origen, con el proxy de Vite en desarrollo. */
  readonly VITE_API_URL?: string;
}
