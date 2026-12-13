import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, Vibration } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useAudioPlayer } from 'expo-audio';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { useApp } from '../core/AppContext';
import { companionFetch } from '../api/transport';
import { startPinnedStream } from '../api/pinnedFetch';
import { getKey } from '../storage/persistence';
import { ASSISTANT_SECRET_IDS } from '../assistant/config';
import { callAccept, callAct, callCurrent, callDecline, callEnd, callFrame, callSee, callSignal, callSignals, callSource, callStreamUrl, declineTarget, parseCallLink, pendingCallAction, readCallFrameMessage, reasonDraftText, ringOptions, type DesktopCall } from '../assistant/calls';
import { useComposerDraft } from './ComposerDrafts';
import { CallLiveScreen, CallRingScreen, callSelfViewStyle } from './call/CallViews';

const RINGTONE = require('../../assets/sounds/ringtone.mp3');
const POLL_MS = 2000;
const FRAME_MS = 600; // Milliseconds between fallback frame polls when the live stream is unavailable.
const SHARE_MS = 2500;
const CALL_LINK_PENDING_MS = 30_000; // Milliseconds a notification answer may wait for the ringing state to load (under the 45 s ring).
const VIBRATION = [0, 600, 400, 600];

type CallModule = {
  showIncomingCall(callId: string, caller: string, message: string, options?: string): string;
  cancelIncomingCall(callId: string): boolean;
  startCallService?: (caller: string) => boolean;
  stopCallService?: () => boolean;
};
const nativeCall = requireOptionalNativeModule<CallModule>('AnkitaCall');

async function callAudioSession(start: boolean) {
  try {
    const manager = (await import('react-native-incall-manager')).default;
    if (start) {
      manager.start({ media: 'audio', auto: true });
      manager.setForceSpeakerphoneOn(true);
      manager.setKeepScreenOn(true);
    } else {
      manager.setForceSpeakerphoneOn(false);
      manager.stop();
    }
  } catch { /* Speaker routing falls back to the platform default. */ }
}

/** Rings for a desktop call and hosts a full-screen live call above every tab. */
export function CallProvider() {
  const app = useApp();
  const [call, setCall] = useState<DesktopCall | null>(null);
  const [frame, setFrame] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [video, setVideo] = useState(true), [share, setShare] = useState(false);
  const [actBusy, setActBusy] = useState(false);
  const [muted, setMuted] = useState(false), [audioState, setAudioState] = useState<'off' | 'connecting' | 'live' | 'unavailable'>('off');
  const [mic, setMic] = useState<{ level: number; gate: number; stage: string }>({ level: 0, gate: 0, stage: '' });
  const [shareError, setShareError] = useState('');
  const audio = useRef<{ pc: any; stream: any; timer: ReturnType<typeof setInterval>; mic: any } | null>(null);
  const pendingLink = useRef<{ id: string; action: 'answer' | 'decline'; at: number } | null>(null);
  const ringtone = useAudioPlayer(RINGTONE);
  const camera = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const desktop = app.state.assistant.desktop;
  const paired = Boolean(desktop?.baseUrl && desktop?.fingerprint);
  const ringing = call?.phase === 'ringing';
  const [, setDraft] = useComposerDraft('computer', call?.threadId ?? null);

  const key = useCallback(() => getKey(ASSISTANT_SECRET_IDS.desktop), []);
  const refresh = useCallback(async () => {
    if (!paired) return;
    const controller = new AbortController();
    try {
      const token = await key();
      if (!token) return;
      const state = await callCurrent(desktop, token, companionFetch, controller.signal);
      setCall(state.call.phase === 'idle' ? null : state.call);
    } catch { /* The next poll retries; a lost call is not an error banner. */ }
  }, [paired, desktop, key]);

  const takeLink = useCallback((url: string | null) => {
    const link = parseCallLink(url);
    if (!link) return;
    if (link.action) pendingLink.current = { id: link.id, action: link.action, at: Date.now() };
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!app.ready || !paired) return;
    let alive = true;
    void refresh();
    void Linking.getInitialURL().then(url => { if (alive) takeLink(url); }).catch(() => {});
    const timer = setInterval(() => { if (alive && AppState.currentState === 'active') void refresh(); }, POLL_MS);
    const lifecycle = AppState.addEventListener('change', state => { if (state === 'active' && alive) void refresh(); });
    const link = Linking.addEventListener('url', event => { takeLink(event.url); });
    return () => { alive = false; clearInterval(timer); lifecycle.remove(); link.remove(); };
  }, [app.ready, paired, refresh, takeLink]);

  useEffect(() => {
    try {
      ringtone.loop = true;
      if (ringing) { ringtone.play(); Vibration.vibrate(VIBRATION, true); } else { ringtone.pause(); Vibration.cancel(); }
    } catch { /* Audio can fail on a silent device; the screen still rings. */ }
    if (!ringing) { return () => { try { ringtone.pause(); Vibration.cancel(); } catch {} }; }
    const id = call?.id;
    if (nativeCall && id) {
      const ring = JSON.stringify(ringOptions(call.reason, AppState.currentState === 'active'));
      const shown = nativeCall.showIncomingCall(id, call.threadName || 'Ankita', call.message || '', ring);
      if (shown === 'permission-required') {
        void import('expo-notifications').then(os => os.requestPermissionsAsync()).then(() => {
          if (id) nativeCall.showIncomingCall(id, call.threadName || 'Ankita', call.message || '', ring);
        }).catch(() => {});
      }
    }
    return () => {
      try { ringtone.pause(); Vibration.cancel(); } catch {}
      if (nativeCall && id) nativeCall.cancelIncomingCall(id);
    };
  }, [ringing, call?.id, call?.threadName, call?.message, ringtone]);

  useEffect(() => {
    if (call?.phase !== 'active' || !video || !call.id) { setFrame(null); return; }
    const id = call.id;
    let alive = true;
    let stopStream: (() => void) | null = null;
    let polling: ReturnType<typeof setInterval> | null = null;
    const controller = new AbortController();
    const poll = () => {
      if (polling) return;
      const tick = async () => {
        try {
          const token = await key();
          if (!alive || !token) return;
          const next = await callFrame(desktop, token, companionFetch, controller.signal);
          if (alive && next) setFrame(next.jpeg);
        } catch { /* Keep the last frame; the next tick retries. */ }
      };
      void tick();
      polling = setInterval(tick, FRAME_MS);
    };
    (async () => {
      const token = await key();
      if (!alive || !token) return;
      try {
        // Native pinning cannot trust a WebSocket; the desktop pushes NDJSON lines instead.
        stopStream = startPinnedStream(callStreamUrl(desktop, id), token, line => {
          const jpeg = readCallFrameMessage(line);
          if (alive && jpeg) setFrame(`data:image/jpeg;base64,${jpeg}`);
        }, () => { if (alive) poll(); });
      } catch { /* Fall through to polling. */ }
      if (!stopStream) poll();
    })();
    return () => {
      alive = false; controller.abort();
      if (polling) clearInterval(polling);
      stopStream?.();
    };
  }, [call?.phase, call?.id, video, desktop, key]);

  const stopAudio = useCallback(() => {
    const current = audio.current;
    if (!current) return;
    clearInterval(current.timer);
    try { current.stream?.getTracks?.().forEach((track: any) => track.stop?.()); } catch {}
    try { current.pc?.close?.(); } catch {}
    audio.current = null;
    void callAudioSession(false);
    try { nativeCall?.stopCallService?.(); } catch {}
    setMuted(false);
    setAudioState('off');
    setMic({ level: 0, gate: 0, stage: '' });
  }, []);

  useEffect(() => {
    if (call?.phase !== 'active' || !call.id) { stopAudio(); return; }
    let cancelled = false;
    const controller = new AbortController();
    const id = call.id;
    (async () => {
      try {
        const webrtc = await import('react-native-webrtc');
        const stream = await webrtc.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } as any, video: false });
        if (cancelled) { stream.getTracks().forEach((track: any) => track.stop?.()); return; }
        setAudioState('connecting');
        void callAudioSession(true);
        const pc = new webrtc.RTCPeerConnection({ iceServers: [] });
        const mic = stream.getAudioTracks()[0];
        pc.addTrack(mic, stream);
        pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'connected' && !cancelled) setAudioState('live'); });
        const send = (kind: 'offer' | 'ice', payload: unknown) => key().then(token => {
          if (!token || controller.signal.aborted) return;
          return callSignal(desktop, token, companionFetch, controller.signal, id, kind, payload);
        }).catch(() => {});
        pc.addEventListener('icecandidate', event => { if (event.candidate) void send('ice', { candidate: event.candidate }); });
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await send('offer', { sdp: offer.sdp });
        let cursor = 0;
        const timer = setInterval(async () => {
          if (cancelled) return;
          try {
            const token = await key(); if (!token) return;
            const data = await callSignals(desktop, token, companionFetch, controller.signal, cursor);
            cursor = data.cursor;
            if (data.audio) {
              const { level, gate, state } = data.audio;
              setMic(current => current.level === level && current.gate === gate && current.stage === state ? current : { level, gate, stage: state });
            }
            for (const item of data.signals) {
              if (item.kind === 'answer' && item.payload.sdp) await pc.setRemoteDescription({ type: 'answer', sdp: item.payload.sdp });
              else if (item.kind === 'ice' && item.payload.candidate) await pc.addIceCandidate(item.payload.candidate).catch(() => {});
            }
          } catch { /* retry on the next tick */ }
        }, 400);
        audio.current = { pc, stream, timer, mic };
        try { nativeCall?.startCallService?.(call.threadName || 'Ankita'); } catch {}
      } catch { if (!cancelled) setAudioState('unavailable'); }
    })();
    return () => { cancelled = true; controller.abort(); stopAudio(); };
  }, [call?.phase, call?.id, desktop, key, stopAudio, call?.threadName]);

  useEffect(() => {
    if (!share || call?.phase !== 'active') return;
    let alive = true;
    const controller = new AbortController();
    const tick = async () => {
      try {
        const photo = await camera.current?.takePictureAsync({ base64: true, quality: 0.3, skipProcessing: true });
        const token = await key();
        if (!alive || !photo?.base64 || !token || !call?.id) return;
        await callSee(desktop, token, companionFetch, controller.signal, call.id, `data:image/jpeg;base64,${photo.base64}`);
        if (alive) setShareError('');
      } catch (error) {
        if (!alive) return;
        setShareError(error instanceof Error && /large/i.test(error.message) ? 'Snapshot too large to send.' : 'Could not send a phone snapshot.');
      }
    };
    void tick();
    const timer = setInterval(() => { if (AppState.currentState === 'active') void tick(); }, SHARE_MS);
    return () => { alive = false; controller.abort(); clearInterval(timer); };
  }, [share, call?.phase, call?.id, desktop, key]);

  const act = async (work: (token: string) => Promise<unknown>) => {
    if (busy || !call?.id) return;
    setBusy(true);
    try { const token = await key(); if (token) await work(token); await refresh(); }
    catch { /* The refreshed state is the truth. */ }
    finally { setBusy(false); }
  };
  const toggleMute = () => {
    const mic = audio.current?.mic;
    if (!mic) return;
    mic.enabled = muted;
    setMuted(value => !value);
  };
  const toggleShare = async () => {
    if (share) { setShare(false); setShareError(''); return; }
    if (!permission?.granted) {
      const next = await requestPermission().catch(() => null);
      if (!next?.granted) { setShareError('Allow camera access to show this phone to the computer.'); return; }
    }
    setShareError(''); setShare(true);
  };
  const actReason = async (action: string) => {
    if (!call?.id || !call.reason || actBusy) return;
    setActBusy(true);
    try {
      const token = await key();
      if (token) await callAct(desktop, token, companionFetch, new AbortController().signal, call.reason.id, action as 'approve' | 'decline' | 'snooze' | 'text');
      if (action === 'text' && call.threadId) {
        setDraft(reasonDraftText(call.reason));
        app.openComputerSession(call.threadId);
      }
      await refresh();
    } catch { await refresh(); }
    finally { setActBusy(false); }
  };
  const decline = () => {
    if (!call?.id) return;
    if (call.reason) { void actReason('decline'); return; }
    void act(token => callDecline(desktop, token, companionFetch, new AbortController().signal, call.id!));
  };
  const accept = () => call?.id && void act(token => callAccept(desktop, token, companionFetch, new AbortController().signal, call.id!));
  const hangUp = () => call?.id && void act(token => callEnd(desktop, token, companionFetch, new AbortController().signal, call.id!));

  // A CallStyle Answer/Decline hint waits briefly for the ringing state, then
  // applies exactly once to the call it named. A mismatched id is never cleared
  // here, so a poll race cannot drop a valid answer.
  useEffect(() => {
    const pending = pendingLink.current;
    if (!pending) return;
    if (call?.id === pending.id && call.phase !== 'ringing') { pendingLink.current = null; return; }
    const action = pendingCallAction(pending, call, Date.now(), CALL_LINK_PENDING_MS);
    if (!action) {
      if (Date.now() - pending.at > CALL_LINK_PENDING_MS) pendingLink.current = null;
      return;
    }
    if (busy || actBusy) return;
    pendingLink.current = null;
    if (action === 'answer') { accept(); return; }
    const target = declineTarget(call);
    if (target && 'reasonId' in target) void actReason('decline'); else decline();
  }, [call?.id, call?.phase, busy, actBusy]);
  const swapSource = () => call?.id && void act(token => callSource(desktop, token, companionFetch, new AbortController().signal, call.id!, call.source === 'screen' ? 'camera' : 'screen'));

  if (!call) return null;
  const remoteNote = call.audio?.startsWith('error') ? call.audio.replace(/^error:\s*/, '').slice(0, 140) : '';
  const liveStage = mic.stage === 'thinking' ? 'Heard you — thinking…'
    : mic.stage === 'speaking' ? 'Ankita is speaking…' : 'Live audio · speak normally';
  const statusLine = remoteNote ? `Computer audio: ${remoteNote}`
    : ringing ? (call.message || 'Calling you through your computer.')
      : audioState === 'live' ? liveStage
        : audioState === 'connecting' ? 'Connecting audio…'
          : audioState === 'unavailable' ? 'Audio unavailable · video only'
            : call.source === 'screen' ? 'Sharing the computer screen' : 'Sharing the computer camera';

  return <Modal visible transparent={false} animationType="fade" onRequestClose={ringing ? decline : hangUp}>
    {ringing
      ? <CallRingScreen call={call} busy={busy} onAccept={accept} onDecline={decline} onAct={action => void actReason(action)} actBusy={actBusy} />
      : <CallLiveScreen
        call={call} frame={frame} video={video} muted={muted} share={share} shareError={shareError}
        audioState={audioState} statusLine={statusLine} remoteError={Boolean(remoteNote)}
        level={mic.level} gate={mic.gate}
        selfView={share ? <CameraView ref={camera} style={callSelfViewStyle} facing="back" /> : null}
        onEnd={hangUp} onMute={toggleMute} onToggleVideo={() => setVideo(value => !value)}
        onSource={swapSource} onToggleShare={() => void toggleShare()} />}
  </Modal>;
}
