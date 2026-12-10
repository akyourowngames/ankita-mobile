import React, { type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../UI';
import type { DesktopCall } from '../../assistant/calls';

type RingProps = { call: DesktopCall; busy: boolean; onAccept: () => void; onDecline: () => void };
type LiveProps = {
  call: DesktopCall; frame: string | null; video: boolean; muted: boolean; share: boolean; shareError: string;
  audioState: 'off' | 'connecting' | 'live' | 'unavailable'; statusLine: string; remoteError: boolean; selfView: ReactNode;
  onEnd: () => void; onMute: () => void; onToggleVideo: () => void; onSource: () => void; onToggleShare: () => void;
};

/** The incoming-call surface. Pure props so it can be rendered and screenshot-verified. */
export function CallRingScreen({ call, busy, onAccept, onDecline }: RingProps) {
  return <View style={styles.screen}>
    <SafeAreaView style={styles.ringSafe}>
      <View style={styles.ringHead}>
        <Text style={styles.eyebrow}>Incoming call</Text>
        <View style={styles.ringAvatar}><Icon name="call" color="#f4f4f5" /></View>
        <Text numberOfLines={2} style={styles.ringName}>{call.threadName || 'Ankita'}</Text>
        <Text style={styles.ringMessage}>{call.message || 'Is calling you through your paired computer.'}</Text>
      </View>
      <View style={styles.ringActions}>
        <RoundAction icon="close" label="Decline" tone="#f87171" onPress={onDecline} />
        <RoundAction icon="call" label={busy ? 'Answering…' : 'Accept'} tone="#4ade80" onPress={onAccept} pulse />
      </View>
      <Text style={styles.footnote}>Camera and microphone stay on your local network. Nothing is recorded.</Text>
    </SafeAreaView>
  </View>;
}

/** The active-call surface: video edge to edge, safe-area overlays, wrapping controls. */
export function CallLiveScreen({ call, frame, video, muted, share, shareError, audioState, statusLine, remoteError, selfView,
  onEnd, onMute, onToggleVideo, onSource, onToggleShare }: LiveProps) {
  return <View style={styles.callScreen}>
    {video && frame
      ? <Image style={StyleSheet.absoluteFill} resizeMode="cover" source={{ uri: frame }} />
      : <View style={[StyleSheet.absoluteFill, styles.placeholderCenter]}>
        <Icon name="videocam-outline" color="#77777e" />
        <Text style={styles.placeholderText}>{video ? (call.videoReady ? 'Waiting for the first frame…' : 'Waiting for the computer’s camera…') : 'Video is off'}</Text>
      </View>}
    {selfView}
    <SafeAreaView style={styles.callSafe} pointerEvents="box-none">
      <View style={styles.topBar}>
        <View style={styles.topCopy}>
          <Text numberOfLines={1} style={styles.callName}>{call.threadName || 'Ankita'}</Text>
          <Text numberOfLines={2} style={[styles.topStatus, remoteError && styles.warn]}>{statusLine}</Text>
        </View>
        {video && <View style={styles.livePill}><View style={styles.liveDot} /><Text style={styles.liveText}>LIVE</Text></View>}
      </View>
      <View style={styles.spacer} />
      {!!shareError && <Text style={styles.error}>{shareError}</Text>}
      <View style={styles.controls}>
        <View style={styles.controlRow}>
          {audioState !== 'unavailable' && <RoundToggle icon={muted ? 'mic-off' : 'mic'} label={muted ? 'Unmute' : 'Mute'} onPress={onMute} active={muted} />}
          <RoundToggle icon={video ? 'videocam' : 'videocam-off'} label={video ? 'Video off' : 'Video on'} onPress={onToggleVideo} active={!video} />
          <RoundToggle icon="swap-horizontal" label={call.source === 'screen' ? 'Camera' : 'Screen'} onPress={onSource} />
          <RoundToggle icon="camera-reverse" label={share ? 'Stop share' : 'Share phone'} onPress={onToggleShare} active={share} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="End call" onPress={onEnd} style={styles.endPill}>
          <Icon name="close" color="#fff" /><Text style={styles.endText}>End call</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  </View>;
}

export const callSelfViewStyle = { position: 'absolute', right: 14, bottom: 168, width: 92, height: 124, borderRadius: 14, overflow: 'hidden' } as const;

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
