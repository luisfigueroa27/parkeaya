// Estrés: escalones de 50, 100 y 150 conductores para ver dónde empieza a degradarse.
// Los umbrales se relajan: aquí se busca el límite, no aprobar.
import { recorridoConductor } from '../lib/comun.js';

export const options = {
  scenarios: {
    conductores: {
      executor: 'ramping-vus',
      exec: 'conductores',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 50 },
        { duration: '45s', target: 50 },
        { duration: '30s', target: 100 },
        { duration: '45s', target: 100 },
        { duration: '30s', target: 150 },
        { duration: '45s', target: 150 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: { http_req_failed: ['rate<0.05'], http_req_duration: ['p(95)<2000'] },
};
export const conductores = recorridoConductor;
