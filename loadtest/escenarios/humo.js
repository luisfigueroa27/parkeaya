// Humo: 2 usuarios durante 30 s. Verifica que todo responde antes de cargar más (≈ 60 solicitudes).
import { recorridoConductor, UMBRALES, visitaWeb } from '../lib/comun.js';

export const options = {
  scenarios: {
    conductores: { executor: 'constant-vus', vus: 2, duration: '30s', exec: 'conductores' },
    web: { executor: 'constant-vus', vus: 1, duration: '30s', exec: 'web' },
  },
  thresholds: UMBRALES,
};
export const conductores = recorridoConductor;
export const web = visitaWeb;
