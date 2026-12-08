import { useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { useQuery } from '@tanstack/react-query';
import { api, API_URL } from './api';
import type { AppConfig } from './types';

export const HUAMANGA = { lat: -13.1631, lng: -74.2236 };

export function useConfig() {
  return useQuery({ queryKey: ['config'], queryFn: () => api<AppConfig>('/config'), staleTime: 60 * 60_000 });
}

export function useVehicleTypes() {
  return useQuery({
    queryKey: ['vehicle-types'],
    queryFn: () => api<{ vehicleTypes: { id: string; code: string; name: string; icon: string }[] }>('/vehicle-types'),
    staleTime: 60 * 60_000,
  });
}

type LocState = { coords: { lat: number; lng: number } | null; status: 'cargando' | 'ok' | 'denegado' | 'error' };

/** Ubicación aproximada del conductor (solo mientras usa la app). Si la niega, se usa el centro de Huamanga. */
export function useUserLocation() {
  const [state, setState] = useState<LocState>({ coords: null, status: 'cargando' });
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') {
          if (alive) setState({ coords: null, status: 'denegado' });
          return;
        }
        const last = await Location.getLastKnownPositionAsync().catch(() => null);
        if (last && alive) setState({ coords: { lat: last.coords.latitude, lng: last.coords.longitude }, status: 'ok' });
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (alive) setState({ coords: { lat: pos.coords.latitude, lng: pos.coords.longitude }, status: 'ok' });
      } catch {
        if (alive) setState((s) => ({ coords: s.coords, status: s.coords ? 'ok' : 'error' }));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

export function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Disponibilidad en vivo: WebSocket al Durable Object de la sede. Llama a onChange cuando cambia. */
export function useLiveAvailability(sedeId: string | undefined, onChange: () => void) {
  const cb = useRef(onChange);
  cb.current = onChange;
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!sedeId) return;
    let ws: WebSocket | null = null;
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      try {
        ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/sedes/${sedeId}/live`);
      } catch {
        return;
      }
      ws.onopen = () => setLive(true);
      ws.onmessage = (e) => {
        try {
          const m = JSON.parse(String(e.data));
          if (m.type === 'availability') cb.current();
        } catch {
          /* mensaje no JSON */
        }
      };
      ws.onclose = () => {
        setLive(false);
        if (!closed) retry = setTimeout(connect, 5000);
      };
      ws.onerror = () => ws?.close();
    };
    connect();
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      ws?.close();
    };
  }, [sedeId]);
  return live;
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
