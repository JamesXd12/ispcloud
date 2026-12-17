/** El panel funciona sin servicios externos durante el desarrollo local. */
export const LOCAL_DEMO_MODE = import.meta.env.MODE === 'development' && import.meta.env.VITE_USE_BACKEND !== 'true';


/** La versión publicada usa la API de Cloudflare, que exige contraseñas más largas que el backend opcional. */
export const PASSWORD_MIN = import.meta.env.PROD ? 12 : 10;

/** Límite de registros por empresa que aplica la API de Cloudflare (PUT /api/app-data). */
export const STORAGE_LIMIT_BYTES = 800_000;
