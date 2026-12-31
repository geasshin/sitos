import { useCallback, useEffect, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { relaunch } from '@tauri-apps/plugin-process';
import { isNative } from './storage';

export interface AvailableUpdate {
  version: string;
  notes?: string | null;
}

export type UpdatePhase = 'idle' | 'checking' | 'available' | 'up-to-date' | 'installing' | 'error';

export function useAppUpdater(autoCheck = true) {
  const [currentVersion, setCurrentVersion] = useState<string>('2.0.0');
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [available, setAvailable] = useState<AvailableUpdate | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isNative) return;
    getVersion()
      .then((v) => setCurrentVersion(v))
      .catch(() => {});
  }, []);

  const check = useCallback(async (silent = false) => {
    if (!isNative) {
      if (!silent) setPhase('up-to-date');
      return;
    }
    if (!silent) {
      setPhase('checking');
      setErrorMessage(null);
    }
    try {
      const found = await invoke<AvailableUpdate | null>('check_for_app_update');
      if (found) {
        setAvailable(found);
        setPhase('available');
      } else if (!silent) {
        setPhase('up-to-date');
      }
    } catch {
      if (!silent) {
        setPhase('error');
        setErrorMessage('Impossible de vérifier les mises à jour (vérifie ta connexion).');
      }
    }
  }, []);

  const install = useCallback(async () => {
    if (!isNative || !available) return;
    setPhase('installing');
    setErrorMessage(null);
    try {
      await invoke('install_app_update', { version: available.version });
      await relaunch();
    } catch {
      setPhase('error');
      setErrorMessage('L’installation de la mise à jour a échoué. Réessaye dans un instant.');
    }
  }, [available]);

  useEffect(() => {
    if (!isNative || !autoCheck) return;
    const initial = window.setTimeout(() => {
      void check(true);
    }, 2500);
    const interval = window.setInterval(() => {
      void check(true);
    }, 6 * 60 * 60 * 1000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [autoCheck, check]);

  return {
    isNative,
    currentVersion,
    phase,
    available,
    errorMessage,
    check,
    install,
  };
}
