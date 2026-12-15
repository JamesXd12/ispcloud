export interface HealthResponse {
  status: 'ok';
  service: 'isp-cloud-api';
  database: 'connected';
}

export interface ApiErrorResponse {
  error: { code: string; message: string };
}
