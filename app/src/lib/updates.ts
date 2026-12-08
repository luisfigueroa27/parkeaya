import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import * as Updates from 'expo-updates';
import { confirmDialog } from '../components/Dialog';

/**
 * Actualizaciones por internet (EAS Update) sin reinstalar el APK.
 * Al abrir la app y cada vez que vuelve al frente, busca una versión nueva del código JavaScript
 * y de las imágenes del canal de su build (preview o production). Si la encuentra, la descarga en
 * segundo plano y ofrece reiniciar. Si el usuario elige "Más tarde", se aplica al volver a abrirla.
 * Los cambios nativos (permisos, íconos, nuevas librerías nativas) siguen necesitando un APK nuevo.
 */
export function useOtaUpdates() {
  const busy = useRef(false);
  const offered = useRef<string | null>(null);

  useEffect(() => {
    if (__DEV__ || Platform.OS === 'web' || !Updates.isEnabled) return;

    const check = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const found = await Updates.checkForUpdateAsync();
        if (!found.isAvailable) return;
        const fetched = await Updates.fetchUpdateAsync();
        if (!fetched.isNew) return;
        const id = (fetched.manifest as { id?: string } | undefined)?.id ?? 'nueva';
        if (offered.current === id) return;
        offered.current = id;
        const restart = await confirmDialog({
          title: 'Hay una versión nueva de ParkeaYa',
          message: 'Ya se descargó. Reinicia la app para usarla o se aplicará la próxima vez que la abras.',
          confirmText: 'Reiniciar ahora',
          cancelText: 'Más tarde',
        });
        if (restart) await Updates.reloadAsync();
      } catch {
        // Sin conexión o servidor de actualizaciones no disponible: se intenta en la próxima apertura
      } finally {
        busy.current = false;
      }
    };

    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, []);
}
