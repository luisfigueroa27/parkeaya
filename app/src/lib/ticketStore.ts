import { create } from 'zustand';
import type { Ticket } from './types';

/** Ticket recién generado en Operación, para mostrarlo en la pantalla modal /ticket. */
export const useTicket = create<{ ticket: Ticket | null; set: (t: Ticket | null) => void }>((set) => ({
  ticket: null,
  set: (ticket) => set({ ticket }),
}));
