/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL base del backend (sin barra final). Vacía: mismo origen, con el proxy de Vite en desarrollo. */
  readonly VITE_API_URL?: string;
  /** Activa la API FastAPI local cuando se quiera probar el backend. */
  readonly VITE_USE_BACKEND?: string;
  /** Permite apuntar al Worker local o al backend FastAPI heredado. */
  readonly VITE_API_TARGET?: string;
}
