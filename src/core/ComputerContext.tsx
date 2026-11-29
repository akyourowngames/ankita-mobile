import React, { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState as Lifecycle } from 'react-native';
import { companionFetch } from '../api/transport';
import { getKey } from '../storage/persistence';
import { ASSISTANT_SECRET_IDS } from '../assistant/config';
import { discoverDesktop, type DesktopCapabilities } from '../assistant/desktop';
import { desktopHealth } from '../assistant/desktopLink';
import { desktopSessionList, type DesktopSessionSummary } from '../assistant/desktopSessions';
import { ToolFault } from '../assistant/schema';
import config from '../constants/companion.json' with { type: 'json' };
import { useApp } from './AppContext';

export type ComputerState = 'disabled' | 'loading' | 'online' | 'offline' | 'incompatible' | 'repair' | 'revoked';
type Computer = {
  state: ComputerState; sessions: DesktopSessionSummary[]; capabilities: DesktopCapabilities | null;
  token: string; revision: number; refresh: () => void;
};
const Context = createContext<Computer | null>(null);
export const useComputer = () => { const value = useContext(Context); if (!value) throw new Error('Computer context missing'); return value; };

const OFFLINE_COPY = 'Computer not reachable. Check Wi-Fi and that Ankita is open on the computer.';

export function ComputerProvider({ children }: { children: ReactNode }) {
  const app = useApp();
  const desktop = app.state.assistant.desktop;
  const [state, setState] = useState<ComputerState>('loading');
  const [sessions, setSessions] = useState<DesktopSessionSummary[]>([]);
  const [capabilities, setCapabilities] = useState<DesktopCapabilities | null>(null);
  const [token, setToken] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const health = desktopHealth(desktop);

  useEffect(() => {
    if (health === 'none') { setState('disabled'); setToken(''); return; }
    if (health === 'repair') { setState('repair'); return; }
    let alive = true;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const loop = async () => {
      if (!alive || controller.signal.aborted) return;
      if (Lifecycle.currentState !== 'active') { timer = setTimeout(loop, config.sessionListPollMs); return; }
      let delay = config.sessionListPollMs;
      try {
        const key = await getKey(ASSISTANT_SECRET_IDS.desktop);
        if (!alive) return;
        setToken(key);
        if (!key) { setState('disabled'); timer = setTimeout(loop, config.sessionListPollMs); return; }
        const found = await discoverDesktop(desktop, key, companionFetch, controller.signal);
        if (!alive) return;
        setCapabilities(found);
        if (found.sessions !== true) { setState('incompatible'); timer = setTimeout(loop, config.sessionListPollMs); return; }
        const listed = await desktopSessionList(desktop, key, companionFetch, controller.signal);
        if (!alive) return;
        failures = 0;
        setSessions(listed.sessions); setState('online');
      } catch (error) {
        if (!alive || controller.signal.aborted) return;
        if (error instanceof ToolFault && error.code === 'desktop_revoked') { setState('revoked'); return; }
        failures += 1;
        delay = Math.min(config.sessionListPollMs * 2 ** Math.min(failures, 5), config.sessionListBackoffMs);
        setState(current => current === 'online' || current === 'loading' ? 'offline' : current);
      }
      if (alive) timer = setTimeout(loop, delay);
    };
    setState(current => current === 'offline' ? 'loading' : current);
    void loop();
    return () => { alive = false; controller.abort(); if (timer) clearTimeout(timer); };
  }, [health, desktop.baseUrl, desktop.fingerprint, desktop.enabled, revision]);

  useEffect(() => {
    const subscription = Lifecycle.addEventListener('change', next => { if (next === 'active' && health === 'ready') refresh(); });
    return () => subscription.remove();
  }, [health, refresh]);

  return <Context.Provider value={{ state, sessions, capabilities, token, revision, refresh }}>{children}</Context.Provider>;
}

export function computerMessage(state: ComputerState) {
  if (state === 'repair') return 'This phone has no saved fingerprint for the computer. Pair it again with a new code.';
  if (state === 'revoked') return 'The computer disconnected this phone. Pair it again to reconnect.';
  if (state === 'incompatible') return 'Update the desktop app to see computer sessions.';
  return state === 'offline' || state === 'loading' ? OFFLINE_COPY : '';
}
