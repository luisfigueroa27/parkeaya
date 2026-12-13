// Carga esperada: sube a 50 conductores en 1 min, se mantiene 4 min y baja (CA-13.4).
// ≈ 15 000 solicitudes: muy por debajo del límite diario del plan gratuito de Workers.
import { recorridoConductor, UMBRALES, visitaWeb } from '../lib/comun.js';

export const options = {
  scenarios: {
    conductores: {
      executor: 'ramping-vus',
      exec: 'conductores',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 50 },
        { duration: '4m', target: 50 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
    web: { executor: 'constant-vus', vus: 5, duration: '5m30s', exec: 'web' },
  },
  thresholds: UMBRALES,
};
export const conductores = recorridoConductor;
export const web = visitaWeb;
