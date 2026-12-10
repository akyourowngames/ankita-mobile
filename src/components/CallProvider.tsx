import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Linking, Modal, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useAudioPlayer } from 'expo-audio';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Icon } from './UI';
import { useApp } from '../core/AppContext';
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
  const [muted, setMuted] = useState(false), [audioState, setAudioState] = useState<'off' | 'connecting' | 'live' | 'unavailable'>('off');
  const [shareError, setShareError] = useState('');
  const audio = useRef<{ pc: any; stream: any; timer: ReturnType<typeof setInterval>; mic: any } | null>(null);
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

  useEffect(() => {
    if (!app.ready || !paired) return;
    let alive = true;
    void refresh();
    const timer = setInterval(() => { if (alive && AppState.currentState === 'active') void refresh(); }, POLL_MS);
    const lifecycle = AppState.addEventListener('change', state => { if (state === 'active' && alive) void refresh(); });
    const link = Linking.addEventListener('url', event => { if (event.url?.startsWith(CALL_LINK)) void refresh(); });
    return () => { alive = false; clearInterval(timer); lifecycle.remove(); link.remove(); };
  }, [app.ready, paired, refresh]);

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
  const decline = () => call?.id && void act(token => callDecline(desktop, token, companionFetch, new AbortController().signal, call.id!));
  const accept = () => call?.id && void act(token => callAccept(desktop, token, companionFetch, new AbortController().signal, call.id!));
  const hangUp = () => call?.id && void act(token => callEnd(desktop, token, companionFetch, new AbortController().signal, call.id!));

  if (!call) return null;
  const remoteNote = call.audio?.startsWith('error') ? call.audio.replace(/^error:\s*/, '').slice(0, 140) : '';
  const statusLine = remoteNote ? `Computer audio: ${remoteNote}`
    : ringing ? (call.message || 'Calling you through your computer.')
      : audioState === 'live' ? 'Live audio · speak normally'
        : audioState === 'connecting' ? 'Connecting audio…'
          : audioState === 'unavailable' ? 'Audio unavailable · video only'
            : call.source === 'screen' ? 'Sharing the computer screen' : 'Sharing the camera';

  return <Modal visible transparent={false} animationType="fade" onRequestClose={ringing ? decline : hangUp}>
    {ringing ? <View style={styles.screen}>
      <SafeAreaView style={styles.ringSafe}>
        <View style={styles.ringHead}>
          <Text style={styles.eyebrow}>Incoming call</Text>
          <View style={styles.ringAvatar}><Icon name="call" color="#f4f4f5" /></View>
          <Text numberOfLines={2} style={styles.ringName}>{call.threadName || 'Ankita'}</Text>
          <Text style={styles.ringMessage}>{call.message || 'Is calling you through your paired computer.'}</Text>
        </View>
        <View style={styles.ringActions}>
          <RoundAction icon="close" label="Decline" tone="#f87171" onPress={decline} />
          <RoundAction icon="call" label={busy ? 'Answering…' : 'Accept'} tone="#4ade80" onPress={accept} pulse />
        </View>
        <Text style={styles.footnote}>Camera and microphone stay on your local network. Nothing is recorded.</Text>
      </SafeAreaView>
    </View> : <View style={styles.callScreen}>
      {video && frame
        ? <Image style={StyleSheet.absoluteFill} resizeMode="cover" source={{ uri: frame }} />
        : <View style={[StyleSheet.absoluteFill, styles.placeholderCenter]}>
          <Icon name="videocam-outline" color="#77777e" />
          <Text style={styles.placeholderText}>{video ? (call.videoReady ? 'Waiting for the first frame…' : 'Waiting for the computer’s camera…') : 'Video is off'}</Text>
        </View>}
      {share && <CameraView ref={camera} style={styles.selfview} facing="back" />}
      <SafeAreaView style={styles.callSafe} pointerEvents="box-none">
        <View style={styles.topBar}>
          <View style={styles.topCopy}>
            <Text numberOfLines={1} style={styles.callName}>{call.threadName || 'Ankita'}</Text>
            <Text numberOfLines={2} style={[styles.topStatus, Boolean(remoteNote) && styles.warn]}>{statusLine}</Text>
          </View>
          {video && <View style={styles.livePill}><View style={styles.liveDot} /><Text style={styles.liveText}>LIVE</Text></View>}
        </View>
        <View style={styles.spacer} />
        {!!shareError && <Text style={styles.error}>{shareError}</Text>}
        <View style={styles.controls}>
          <View style={styles.controlRow}>
            {audioState !== 'unavailable' && <RoundToggle icon={muted ? 'mic-off' : 'mic'} label={muted ? 'Unmute' : 'Mute'} onPress={toggleMute} active={muted} />}
            <RoundToggle icon={video ? 'videocam' : 'videocam-off'} label={video ? 'Video off' : 'Video on'} onPress={() => setVideo(value => !value)} active={!video} />
            <RoundToggle icon="swap-horizontal" label={call.source === 'screen' ? 'Camera' : 'Screen'}
              onPress={() => void act(token => callSource(desktop, token, companionFetch, new AbortController().signal, call.id!, call.source === 'screen' ? 'camera' : 'screen'))} />
            <RoundToggle icon="camera-reverse" label={share ? 'Stop share' : 'Share phone'} onPress={() => void toggleShare()} active={share} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="End call" onPress={hangUp} style={styles.endPill}>
            <Icon name="close" color="#fff" /><Text style={styles.endText}>End call</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>}
  </Modal>;
}

function RoundAction({ icon, label, tone, onPress, pulse = false }: { icon: string; label: string; tone: string; onPress: () => void; pulse?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.roundWrap}>
    <View style={[styles.round, { backgroundColor: tone }, pulse && styles.roundPulse]}><Icon name={icon as never} color="#101014" /></View>
    <Text style={styles.roundLabel}>{label}</Text>
  </Pressable>;
}

function RoundToggle({ icon, label, onPress, active = false }: { icon: string; label: string; onPress: () => void; active?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.toggleWrap}>
    <View style={[styles.toggle, active && styles.toggleActive]}><Icon name={icon as never} color="#f4f4f5" /></View>
    <Text numberOfLines={1} style={styles.toggleLabel}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0d0d10' },
  ringSafe: { flex: 1, paddingHorizontal: 24, paddingBottom: 28, justifyContent: 'space-between' },
  ringHead: { alignItems: 'center', gap: 14, marginTop: 72 },
  eyebrow: { fontSize: 12, letterSpacing: 2, textTransform: 'uppercase', color: '#9a9aa2' },
  ringAvatar: { width: 92, height: 92, borderRadius: 46, backgroundColor: '#26262c', alignItems: 'center', justifyContent: 'center' },
  ringName: { fontSize: 32, fontWeight: '600', color: '#f4f4f5', textAlign: 'center', paddingHorizontal: 8 },
  ringMessage: { fontSize: 15, color: '#b9b9c0', textAlign: 'center', maxWidth: 320 },
  ringActions: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', paddingHorizontal: 12 },
  callScreen: { flex: 1, backgroundColor: '#000' },
  placeholderCenter: { alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#111114' },
  placeholderText: { fontSize: 14, color: '#9a9aa2', textAlign: 'center', paddingHorizontal: 24 },
  selfview: { position: 'absolute', right: 14, bottom: 168, width: 92, height: 124, borderRadius: 14, overflow: 'hidden' },
  callSafe: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'space-between' },
  topBar: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10,
    paddingHorizontal: 16, paddingTop: 8, paddingBottom: 30, backgroundColor: 'rgba(8,8,10,0.55)' },
  topCopy: { flexShrink: 1 },
  callName: { fontSize: 20, fontWeight: '600', color: '#f4f4f5' },
  topStatus: { fontSize: 12, color: '#c9c9d0', marginTop: 2 },
  warn: { color: '#fca5a5' },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, marginTop: 2 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#f87171' },
  liveText: { fontSize: 10, letterSpacing: 1.5, color: '#f4f4f5' },
  spacer: { flex: 1 },
  error: { color: '#fca5a5', fontSize: 13, textAlign: 'center', paddingHorizontal: 16, marginBottom: 6 },
  controls: { paddingHorizontal: 12, paddingBottom: 10, gap: 10, backgroundColor: 'rgba(8,8,10,0.6)' },
  controlRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 18 },
  endPill: { height: 46, borderRadius: 23, backgroundColor: '#b91c1c', alignItems: 'center', justifyContent: 'center',
    flexDirection: 'row', gap: 8, marginHorizontal: 4 },
  endText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  roundWrap: { alignItems: 'center', gap: 8 },
  round: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  roundPulse: { shadowColor: '#4ade80', shadowOpacity: 0.5, shadowRadius: 12, elevation: 6 },
  roundLabel: { fontSize: 12, color: '#d9d9de' },
  toggleWrap: { alignItems: 'center', gap: 6, width: 64 },
  toggle: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  toggleActive: { backgroundColor: 'rgba(255,255,255,0.32)' },
  toggleLabel: { fontSize: 10, color: '#e4e4e8', maxWidth: 64, textAlign: 'center' },
  footnote: { marginTop: 14, fontSize: 11, color: '#77777e', textAlign: 'center', paddingHorizontal: 16 },
});
