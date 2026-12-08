import type { Schedule } from './types';

export interface HostTipo {
  vehicleTypeId: string;
  name: string;
  accepted: boolean;
  capacityGeneral: number;
  priceHourCents: number;
  priceDayCents: number;
  lateFeeHourCents: number;
}

export interface HostSede {
  id: string;
  name: string;
  description: string;
  address: string;
  district: string;
  lat: number;
  lng: number;
  status: 'pendiente' | 'aprobada' | 'rechazada';
  rejectionReason: string | null;
  published: boolean;
  schedule: Schedule;
  scheduleSummary: { day: string; hours: string }[];
  allowsOvernight: boolean;
  modes: 'hora' | 'dia' | 'ambas';
  onsiteMethods: string[];
  features: string[];
  coverUrl: string | null;
  photos: { id: string; url: string }[];
  receipts: { id: string; url: string }[];
  tipos: HostTipo[];
  spacesCount: number;
  createdAt: number;
}

export const SEDE_STATUS: Record<HostSede['status'], { label: string; tone: 'warn' | 'ok' | 'bad' }> = {
  pendiente: { label: 'En revisión', tone: 'warn' },
  aprobada: { label: 'Aprobada', tone: 'ok' },
  rechazada: { label: 'Requiere cambios', tone: 'bad' },
};

export const LEDGER_LABELS: Record<string, string> = {
  reserva: 'Reserva pagada',
  ampliacion: 'Ampliación',
  reverso_reserva: 'Reserva cancelada',
  retiro: 'Liquidación solicitada',
  retiro_revertido: 'Liquidación rechazada (devuelto)',
};

export const WITHDRAWAL_STATUS: Record<string, { label: string; tone: 'warn' | 'ok' | 'bad' | 'neutral' }> = {
  solicitada: { label: 'Solicitada', tone: 'warn' },
  aprobada: { label: 'Aprobada', tone: 'neutral' },
  rechazada: { label: 'Rechazada', tone: 'bad' },
  pagada: { label: 'Pagada', tone: 'ok' },
};
