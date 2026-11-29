import React, { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { fetch as expoFetch } from 'expo/fetch';
import { useApp } from '../core/AppContext';
import { APP_VERSION } from '../constants/appConfig';
import { checkForUpdate, shouldCheckForUpdate, UpdateError, type AppRelease, type UpdatePreferences } from './releases';
import { UPDATE_MESSAGES } from './config';
import { changesSince } from './history';

const releaseFetch: typeof fetch = (input, options) => Platform.OS === 'web' ? fetch(input, options) : expoFetch(String(input), options) as unknown as Promise<Response>;
type UpdateState = { status: 'idle' | 'checking' | 'available' | 'current' | 'error'; release: AppRelease | null; error: string };
const INITIAL_UPDATE: UpdateState = { status: 'idle', release: null, error: '' };
type Updates = UpdateState & {
  preferenceError: string; saving: boolean; introduction: boolean;
  check: () => Promise<void>; cancel: () => void; setAutomaticChecks: (enabled: boolean) => Promise<void>;
  acknowledge: () => Promise<boolean>; dismissIntroduction: () => void;
};
const Context = createContext<Updates | null>(null);
export function useUpdates() { const value = useContext(Context); if (!value) throw new Error('Update context missing'); return value; }

export function UpdateProvider({ children }: { children: ReactNode }) {
  const app = useApp(), latest = useRef(app);
  latest.current = app;
  const [update, setUpdate] = useState(INITIAL_UPDATE), snapshot = useRef(update);
  const [preferenceError, setPreferenceError] = useState(''), [saving, setSaving] = useState(false), [dismissed, setDismissed] = useState(false);
  const active = useRef<AbortController | null>(null), savingRef = useRef(false), started = useRef(false), alive = useRef(true);
  const publish = useCallback((value: UpdateState) => { snapshot.current = value; setUpdate(value); }, []);
  const cancel = useCallback(() => { active.current?.abort(); }, []);
  const check = useCallback(async () => {
    if (!latest.current.ready || active.current) return;
    const controller = new AbortController(), previous = snapshot.current;
    active.current = controller;
    publish({ ...previous, status: 'checking', error: '' });
    let next = previous;
    try {
      const result = await checkForUpdate(releaseFetch, controller.signal);
      next = { ...result, error: '' };
    } catch (cause) {
      if (!controller.signal.aborted) next = { ...previous, status: 'error', error: cause instanceof UpdateError ? cause.message : UPDATE_MESSAGES.unavailable };
    }
    if (alive.current && !controller.signal.aborted) {
      try { await latest.current.commitState(state => ({ ...state, updates: { ...state.updates, lastCheckedAt: Date.now() } }), controller.signal); }
      catch { if (alive.current && !controller.signal.aborted) setPreferenceError('Update details could not be saved on this device.'); }
    }
    if (active.current !== controller) return;
    active.current = null;
    if (alive.current) publish(controller.signal.aborted ? previous : next);
  }, [publish]);
  const savePreferences = useCallback(async (patch: Partial<UpdatePreferences>): Promise<boolean> => {
    if (savingRef.current) return false;
    savingRef.current = true; setSaving(true); setPreferenceError('');
    try { await latest.current.commitState(state => ({ ...state, updates: { ...state.updates, ...patch } })); return true; }
    catch { if (alive.current) setPreferenceError('Could not save your update preference. Check device storage and try again.'); return false; }
    finally { savingRef.current = false; if (alive.current) setSaving(false); }
  }, []);
  const setAutomaticChecks = useCallback(async (automaticChecks: boolean) => {
    if (!automaticChecks) cancel();
    const saved = await savePreferences({ automaticChecks });
    if (saved && automaticChecks) void check();
  }, [cancel, check, savePreferences]);
  const acknowledge = useCallback(async () => {
    const saved = await savePreferences({ lastSeenVersion: APP_VERSION });
    if (saved && alive.current) setDismissed(true);
    return saved;
  }, [savePreferences]);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; active.current?.abort(); active.current = null; };
  }, []);
  useEffect(() => {
    if (!app.ready || !app.state.onboardingDone) { started.current = false; cancel(); active.current = null; setDismissed(false); publish(INITIAL_UPDATE); setPreferenceError(''); return; }
    if (!started.current) { started.current = true; if (app.state.updates.automaticChecks) void check(); }
  }, [app.ready, app.state.onboardingDone, app.state.updates.automaticChecks, cancel, check, publish]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next !== 'active') { cancel(); return; }
      const current = latest.current;
      if (current.ready && current.state.onboardingDone && shouldCheckForUpdate(current.state.updates, Date.now())) void check();
    });
    return () => subscription.remove();
  }, [cancel, check]);

  return <Context.Provider value={{ ...update, preferenceError, saving, check, cancel, setAutomaticChecks, acknowledge, dismissIntroduction: () => setDismissed(true), introduction: app.ready && app.state.onboardingDone && !dismissed && changesSince(app.state.updates.lastSeenVersion).length > 0 }}>{children}</Context.Provider>;
}
