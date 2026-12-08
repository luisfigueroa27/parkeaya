import { create } from 'zustand';
import { storage } from './storage';
import type { Session, User } from './types';

const KEY = 'parkeaya.session';

interface AuthState {
  session: Session | null;
  ready: boolean;
  hydrate: () => Promise<void>;
  setSession: (s: Session | null) => Promise<void>;
  updateUser: (u: User) => Promise<void>;
}

export const useAuth = create<AuthState>((set, get) => ({
  session: null,
  ready: false,
  async hydrate() {
    const raw = await storage.get(KEY);
    let session: Session | null = null;
    try {
      session = raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      session = null;
    }
    set({ session, ready: true });
  },
  async setSession(s) {
    if (s) await storage.set(KEY, JSON.stringify(s));
    else await storage.remove(KEY);
    set({ session: s });
  },
  async updateUser(u) {
    const s = get().session;
    if (!s) return;
    await get().setSession({ ...s, user: u });
  },
}));

export const useUser = () => useAuth((s) => s.session?.user ?? null);
