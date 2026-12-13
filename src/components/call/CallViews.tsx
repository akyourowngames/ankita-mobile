import React, { type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../UI';
import type { DesktopCall } from '../../assistant/calls';

type RingProps = {
  call: DesktopCall; busy: boolean; onAccept: () => void; onDecline: () => void;
  onAct?: (action: string) => void; actBusy?: boolean;
};
const URGENCY_TONE = { silent: '#9a9aa2', normal: '#f5a524', urgent: '#f87171' } as const;
const URGENCY_TAG = { silent: 'WHEN YOU CAN', normal: 'NEEDS YOU', urgent: 'URGENT' } as const;
type LiveProps = {
  call: DesktopCall; frame: string | null; video: boolean; muted: boolean; share: boolean; shareError: string;
  audioState: 'off' | 'connecting' | 'live' | 'unavailable'; statusLine: string; remoteError: boolean; selfView: ReactNode;
  level: number; gate: number;
  onEnd: () => void; onMute: () => void; onToggleVideo: () => void; onSource: () => void; onToggleShare: () => void;
};
/** How full the mic meter shows: 100% means the voice already clears the desktop's gate. */
const meterPercent = (level: number, gate: number, muted: boolean) => muted || !(gate > 0) ? 0 : Math.min(100, Math.round((level / gate) * 100));

/** The incoming-call surface. Pure props so it can be rendered and screenshot-verified. */
export function CallRingScreen({ call, busy, onAccept, onDecline, onAct, actBusy = false }: RingProps) {
  const reason = call.reason || null;
  return <View style={styles.screen}>
    <SafeAreaView style={styles.ringSafe}>
      <View style={styles.ringHead}>
        <Text style={styles.eyebrow}>{reason?.urgency === 'urgent' ? 'Incoming call · Urgent' : 'Incoming call'}</Text>
        {!reason && <View style={styles.ringAvatar}><Icon name="call" color="#f4f4f5" /></View>}
        <Text numberOfLines={2} style={styles.ringName}>{call.threadName || 'Ankita'}</Text>
        <Text style={styles.ringMessage}>{call.message || 'Is calling you through your paired computer.'}</Text>
        {!!reason && <View style={styles.reasonCard}>
          <View style={styles.reasonTop}>
            <View style={[styles.reasonDot, { backgroundColor: URGENCY_TONE[reason.urgency] || URGENCY_TONE.silent }]} />
            <Text style={[styles.reasonTag, reason.urgency === 'urgent' && styles.reasonTagUrgent]}>{URGENCY_TAG[reason.urgency] || URGENCY_TAG.silent}</Text>
          </View>
          <Text numberOfLines={3} style={styles.reasonLine}>{reason.reason}</Text>
          {!!reason.detail && <Text numberOfLines={2} style={styles.reasonDetail}>{reason.detail}</Text>}
          {!!reason.chips.length && <View style={styles.reasonChips}>
            {reason.chips.map((chip, index) => <Text key={`${chip.kind}-${index}`} style={styles.reasonChip}>{chip.text}</Text>)}
          </View>}
          {!!onAct && reason.actions.length > 0 && <View style={styles.reasonActions}>
            {reason.actions.includes('approve') && <Pressable disabled={actBusy} onPress={() => onAct('approve')} accessibilityRole="button" accessibilityLabel="Approve" style={styles.reasonBtnPrimary}><Text style={styles.reasonBtnPrimaryText}>Approve</Text></Pressable>}
            {reason.actions.includes('snooze') && <Pressable disabled={actBusy} onPress={() => onAct('snooze')} accessibilityRole="button" accessibilityLabel="Snooze fifteen minutes" style={styles.reasonBtn}><Text style={styles.reasonBtnText}>Snooze 15m</Text></Pressable>}
            {reason.actions.includes('text') && <Pressable disabled={actBusy} onPress={() => onAct('text')} accessibilityRole="button" accessibilityLabel="Text me instead" style={styles.reasonBtn}><Text style={styles.reasonBtnText}>Text me</Text></Pressable>}
          </View>}
        </View>}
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
export function CallLiveScreen({ call, frame, video, muted, share, shareError, audioState, statusLine, remoteError, selfView, level, gate,
  onEnd, onMute, onToggleVideo, onSource, onToggleShare }: LiveProps) {
  const meter = meterPercent(level, gate, muted);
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
          {audioState === 'live' && gate > 0 && <View style={styles.meter} accessibilityRole="progressbar" accessibilityLabel="Microphone level"
            accessibilityValue={{ min: 0, max: 100, now: meter }}>
            <View style={[styles.meterFill, { width: `${meter}%` }, meter >= 100 && styles.meterFull]} />
          </View>}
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
  ringHead: { alignItems: 'center', gap: 12, marginTop: 36 },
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
  meter: { width: 118, height: 4, borderRadius: 2, marginTop: 7, backgroundColor: 'rgba(255,255,255,0.16)', overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 2, backgroundColor: '#c3aee6' },
  meterFull: { backgroundColor: '#ddd0f2' },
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
  reasonCard: { alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', borderRadius: 16, padding: 14, gap: 8, marginTop: 2 },
  reasonTop: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  reasonDot: { width: 8, height: 8, borderRadius: 4 },
  reasonTag: { fontSize: 10, letterSpacing: 1.2, color: '#b9b9c0' },
  reasonTagUrgent: { color: '#fca5a5' },
  reasonLine: { fontSize: 15, fontWeight: '600', color: '#f4f4f5', lineHeight: 20 },
  reasonDetail: { fontSize: 12, color: '#b9b9c0', lineHeight: 17 },
  reasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reasonChip: { fontSize: 10, color: '#c9c9d0', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  reasonActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  reasonBtn: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 },
  reasonBtnText: { fontSize: 12, color: '#f4f4f5', fontWeight: '500' },
  reasonBtnPrimary: { backgroundColor: '#f4f4f5', borderRadius: 999, paddingHorizontal: 15, paddingVertical: 8 },
  reasonBtnPrimaryText: { fontSize: 12, color: '#101014', fontWeight: '600' },
});
