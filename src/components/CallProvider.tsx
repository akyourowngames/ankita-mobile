import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Linking, Modal, StyleSheet, Text, Vibration, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useAudioPlayer } from 'expo-audio';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Button, Icon } from './UI';
import { useApp } from '../core/AppContext';
import { useTheme } from '../theme/Theme';
import { companionFetch } from '../api/transport';
import { getKey } from '../storage/persistence';
import { ASSISTANT_SECRET_IDS } from '../assistant/config';
import { callAccept, callCurrent, callDecline, callEnd, callFrame, callSee, callSignal, callSignals, callSource, type DesktopCall } from '../assistant/calls';

const RINGTONE = require('../../assets/sounds/ringtone.mp3');
const POLL_MS = 2000;
const FRAME_MS = 600;
const SHARE_MS = 2500;
const CALL_LINK = 'chiefcall://call/';
const VIBRATION = [0, 600, 400, 600];

type CallModule = {
  showIncomingCall(callId: string, caller: string, message: string): string;
  cancelIncomingCall(callId: string): boolean;
  startCallService?: (caller: string) => boolean;
  stopCallService?: () => boolean;
};
const nativeCall = requireOptionalNativeModule<CallModule>('AnkitaCall');

/** Rings for a desktop call and hosts the live call screen above every tab. */
export function CallProvider() {
  const app = useApp(), t = useTheme();
  const [call, setCall] = useState<DesktopCall | null>(null);
  const [frame, setFrame] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [video, setVideo] = useState(true), [share, setShare] = useState(false);
  const [muted, setMuted] = useState(false), [audioState, setAudioState] = useState<'off' | 'connecting' | 'live' | 'unavailable'>('off');
  const audio = useRef<{ pc: any; stream: any; timer: ReturnType<typeof setInterval>; mic: any } | null>(null);
  const [shareError, setShareError] = useState('');
  const ringtone = useAudioPlayer(RINGTONE);
  const camera = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const desktop = app.state.assistant.desktop;
  const paired = Boolean(desktop?.baseUrl && desktop?.fingerprint);
  const ringing = call?.phase === 'ringing';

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

  // Foreground polling only: the phone never rings itself in the background here.
  useEffect(() => {
    if (!app.ready || !paired) return;
    let alive = true;
    void refresh();
    const timer = setInterval(() => { if (alive && AppState.currentState === 'active') void refresh(); }, POLL_MS);
    const lifecycle = AppState.addEventListener('change', state => { if (state === 'active' && alive) void refresh(); });
    const link = Linking.addEventListener('url', event => { if (event.url?.startsWith(CALL_LINK)) void refresh(); });
    return () => { alive = false; clearInterval(timer); lifecycle.remove(); link.remove(); };
  }, [app.ready, paired, refresh]);

  // Ringtone, vibration and the system call notification follow the call phase.
  useEffect(() => {
    try {
      ringtone.loop = true;
      if (ringing) { ringtone.play(); Vibration.vibrate(VIBRATION, true); } else { ringtone.pause(); Vibration.cancel(); }
    } catch { /* Audio can fail on a silent device; the screen still rings. */ }
    if (!ringing) { return () => { try { ringtone.pause(); Vibration.cancel(); } catch {} }; }
    const id = call?.id;
    if (nativeCall && id) {
      const shown = nativeCall.showIncomingCall(id, call.threadName || 'Ankita', call.message || '');
      if (shown === 'permission-required') {
        void import('expo-notifications').then(os => os.requestPermissionsAsync()).then(() => {
          if (id) nativeCall.showIncomingCall(id, call.threadName || 'Ankita', call.message || '');
        }).catch(() => {});
      }
    }
    return () => {
      try { ringtone.pause(); Vibration.cancel(); } catch {}
      if (nativeCall && id) nativeCall.cancelIncomingCall(id);
    };
  }, [ringing, call?.id, call?.threadName, call?.message, ringtone]);

  // Live laptop frames while the call is active.
  useEffect(() => {
    if (call?.phase !== 'active' || !video) { setFrame(null); return; }
    let alive = true;
    const controller = new AbortController();
    const tick = async () => {
      try {
        const token = await key();
        if (!alive || !token) return;
        const next = await callFrame(desktop, token, companionFetch, controller.signal);
        if (alive && next) setFrame(next.jpeg);
      } catch { /* Keep the last frame; the next tick retries. */ }
    };
    void tick();
    const timer = setInterval(() => { if (AppState.currentState === 'active') void tick(); }, FRAME_MS);
    return () => { alive = false; controller.abort(); clearInterval(timer); };
  }, [call?.phase, call?.id, video, desktop, key]);

  // Optional phone camera feed into the desktop overlay.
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
        setShareError(error instanceof Error && /large/i.test(error.message) ? 'Snapshot too large to send. Showing the desktop is still on.' : 'Could not send a phone snapshot.');
      }
    };
    void tick();
    const timer = setInterval(() => { if (AppState.currentState === 'active') void tick(); }, SHARE_MS);
    return () => { alive = false; controller.abort(); clearInterval(timer); };
  }, [share, call?.phase, call?.id, desktop, key]);

  const stopAudio = useCallback(() => {
    const current = audio.current;
    if (!current) return;
    clearInterval(current.timer);
    try { current.stream?.getTracks?.().forEach((track: any) => track.stop?.()); } catch {}
    try { current.pc?.close?.(); } catch {}
    audio.current = null;
    try { nativeCall?.stopCallService?.(); } catch {}
    setMuted(false);
    setAudioState('off');
  }, []);

  // Duplex audio: the phone offers, the desktop answers over the same bridge.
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
  }, [call?.phase, call?.id, desktop, key, stopAudio]);

  const toggleMute = () => {
    const mic = audio.current?.mic;
    if (!mic) return;
    mic.enabled = muted;
    setMuted(value => !value);
  };

  const act = async (work: (token: string) => Promise<unknown>) => {
    if (busy || !call?.id) return;
    setBusy(true);
    try { const token = await key(); if (token) await work(token); await refresh(); }
    catch { /* The refreshed state is the truth. */ }
    finally { setBusy(false); }
  };
  const toggleShare = async () => {
    if (share) { setShare(false); setShareError(''); return; }
    if (!permission?.granted) {
      const next = await requestPermission().catch(() => null);
      if (!next?.granted) { setShareError('Allow camera access to show this phone to the computer.'); return; }
    }
    setShareError(''); setShare(true);
  };

  if (!call) return null;
  return <Modal visible transparent={false} animationType="fade" onRequestClose={() => { if (ringing) void act(token => callDecline(desktop, token, companionFetch, new AbortController().signal, call.id!)); }}>
    <View style={[styles.screen, { backgroundColor: t.background }]}>
      <View style={styles.head}>
        <Text style={styles.eyebrow}>{ringing ? 'Incoming call' : 'On a call'}</Text>
        <Text style={styles.name}>{call.threadName || 'Ankita'}</Text>
        <Text style={styles.message}>{ringing ? (call.message || 'Is calling you through the paired computer.') : (call.message || 'Connected over your local network.')}</Text>
      </View>
      {!ringing && <View style={styles.stage}>
        {video && frame ? <Image style={styles.frame} resizeMode="cover" source={{ uri: frame }} />
          : <View style={[styles.placeholder, { backgroundColor: t.elevated }]}>
            <Icon name="videocam-outline" color={t.muted} />
            <Text style={styles.placeholderText}>{video ? (call.videoReady ? 'Waiting for the first frame…' : 'Waiting for the camera on your computer…') : 'Video is off'}</Text>
          </View>}
        {share && <CameraView ref={camera} style={styles.selfview} facing="back" />}
        {video && <View style={styles.livePill}><View style={styles.liveDot} /><Text style={styles.liveText}>LIVE</Text></View>}
      </View>}
      {!!shareError && <Text style={styles.error}>{shareError}</Text>}
      <View style={styles.controls}>
        {ringing ? <>
          <Button title={busy ? 'Answering…' : 'Accept'} loading={busy} onPress={() => void act(token => callAccept(desktop, token, companionFetch, new AbortController().signal, call.id!))} />
          <Button title="Decline" secondary onPress={() => void act(token => callDecline(desktop, token, companionFetch, new AbortController().signal, call.id!))} />
        </> : <>
          <View style={styles.row}>
            {audioState !== 'unavailable' && audioState !== 'off' && <Button title={muted ? 'Unmute' : 'Mute'} secondary onPress={toggleMute} />}
            <Button title={video ? 'Video off' : 'Video on'} secondary onPress={() => setVideo(value => !value)} />
            <Button title={call.source === 'screen' ? 'Show camera' : 'Show screen'} secondary
              onPress={() => void act(token => callSource(desktop, token, companionFetch, new AbortController().signal, call.id!, call.source === 'screen' ? 'camera' : 'screen'))} />
          </View>
          <Button title={share ? 'Stop phone camera' : 'Share phone camera'} secondary onPress={() => void toggleShare()} />
          <Button title="End call" onPress={() => void act(token => callEnd(desktop, token, companionFetch, new AbortController().signal, call.id!))} />
        </>}
      </View>
      <Text style={styles.footnote}>{ringing ? 'Camera and microphone stay on your local network and are never saved.' : (audioState === 'live' ? 'Live audio · camera and microphone stay on your local network.' : audioState === 'connecting' ? 'Connecting audio…' : audioState === 'unavailable' ? 'Audio is unavailable — you can still watch the camera.' : 'Camera frames stay on your local network and are never saved.')}</Text>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 22, paddingTop: 72, paddingBottom: 36, justifyContent: 'space-between' },
  head: { alignItems: 'center', gap: 6 },
  eyebrow: { fontSize: 12, letterSpacing: 2, textTransform: 'uppercase', color: '#9a9aa2' },
  name: { fontSize: 34, fontWeight: '600', color: '#f4f4f5', textAlign: 'center' },
  message: { fontSize: 15, color: '#b9b9c0', textAlign: 'center', maxWidth: 320 },
  stage: { flex: 1, marginVertical: 22, borderRadius: 24, overflow: 'hidden', justifyContent: 'center' },
  frame: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  placeholderText: { fontSize: 14, color: '#9a9aa2', textAlign: 'center', paddingHorizontal: 20 },
  selfview: { position: 'absolute', right: 12, bottom: 12, width: 96, height: 128, borderRadius: 14, overflow: 'hidden' },
  livePill: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#f87171' },
  liveText: { fontSize: 10, letterSpacing: 1.5, color: '#f4f4f5' },
  controls: { gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  error: { color: '#fca5a5', fontSize: 13, textAlign: 'center', marginBottom: 8 },
  footnote: { marginTop: 14, fontSize: 11, color: '#77777e', textAlign: 'center' },
});
