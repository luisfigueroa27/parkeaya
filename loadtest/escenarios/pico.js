// Pico: de 0 a 200 conductores en 10 s (por ejemplo, al terminar un evento en el estadio).
import { recorridoConductor } from '../lib/comun.js';

export const options = {
  scenarios: {
    conductores: {
      executor: 'ramping-vus',
      exec: 'conductores',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 200 },
        { duration: '30s', target: 200 },
        { duration: '10s', target: 0 },
      ],
    },
  },
  thresholds: { http_req_failed: ['rate<0.02'], http_req_duration: ['p(95)<1500'] },
};
export const conductores = recorridoConductor;
