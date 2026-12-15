/** El panel funciona sin servicios externos durante el desarrollo local. */
export const LOCAL_DEMO_MODE = import.meta.env.MODE === 'development' && import.meta.env.VITE_USE_BACKEND !== 'true';

