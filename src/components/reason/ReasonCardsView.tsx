import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { DesktopCallReason, DesktopReasonProposal, DesktopReasonsState } from '../../assistant/calls';
import { useTheme } from '../../theme/Theme';
import { relativeTime } from '../../theme/time';
import { METRICS, RADIUS, SPACING } from '../../theme/tokens';

export type ReasonViewAction = 'approve' | 'decline' | 'snooze' | 'text' | 'mute-rule';
export type ReasonCardsViewProps = {
  reasons: DesktopCallReason[];
  proposals: DesktopReasonProposal[];
  state: DesktopReasonsState | null;
  busy: boolean;
  notice: string;
  refreshing: boolean;
  onRefresh: () => void;
  onAct: (reason: DesktopCallReason, action: ReasonViewAction) => void;
  onProposal: (proposal: DesktopReasonProposal, action: 'accept-rule' | 'skip-rule') => void;
};

const URGENCY_TONE = { silent: 'muted', normal: 'muted', urgent: 'danger' } as const;
const URGENCY_LABEL = { silent: 'Quiet', normal: 'Normal', urgent: 'Urgent' } as const;
const TRIGGER_LABEL: Record<string, string> = {
  'job-failed': 'a job fails', 'job-end': 'a job finishes', 'job-approval': 'a job needs approval',
  'task-end': 'a task finishes', 'task-error': 'a task fails', 'approval': 'an action needs approval',
  'watch-change': 'a watched page changes', schedule: 'a time you chose',
};

function Pill({ label, color }: { label: string; color: string }) {
  return <View style={[styles.pill, { borderColor: color }]}><Text style={[styles.pillText, { color }]}>{label}</Text></View>;
}

function Action({ label, onPress, primary = false, disabled }: { label: string; onPress: () => void; primary?: boolean; disabled: boolean }) {
  const t = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.action, primary ? { backgroundColor: t.text } : { borderColor: t.border, borderWidth: StyleSheet.hairlineWidth }, { opacity: disabled ? METRICS.disabledOpacity : pressed ? METRICS.opacityPressed : 1 }]}>
    <Text style={[styles.actionText, { color: primary ? t.background : t.text }]}>{label}</Text>
  </Pressable>;
}

/** Pure phone view of the computer's open reasons and proposed call rules. */
export function ReasonCardsView({ reasons, proposals, state, busy, notice, refreshing, onRefresh, onAct, onProposal }: ReasonCardsViewProps) {
  const t = useTheme();
  const empty = !reasons.length && !proposals.length;
  const snoozeUntil = (reason: DesktopCallReason) => {
    const at = reason.rearmAt ? Date.parse(reason.rearmAt) : NaN;
    return Number.isFinite(at) ? `Snoozed until ${new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';
  };
  return <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.accent} />}>
    {!!notice && <View style={[styles.notice, { borderColor: t.danger }]} accessibilityLiveRegion="polite"><Text style={[styles.caption, { color: t.danger }]}>{notice}</Text></View>}

    {state && <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
      <Text style={[styles.cardTitle, { color: t.text }]}>Rings today</Text>
      <View style={styles.stats}>
        <View style={styles.stat}><Text style={[styles.statNumber, { color: t.text }]}>{state.spent.normal}/{state.caps.normal}</Text><Text style={[styles.caption, { color: t.muted }]}>Normal</Text></View>
        <View style={styles.stat}><Text style={[styles.statNumber, { color: t.text }]}>{state.spent.urgent}/{state.caps.urgent}</Text><Text style={[styles.caption, { color: t.muted }]}>Urgent</Text></View>
        <View style={styles.stat}><Text style={[styles.statNumber, { color: t.text }]}>{state.held}</Text><Text style={[styles.caption, { color: t.muted }]}>Held</Text></View>
      </View>
      <Text style={[styles.caption, { color: t.muted }]}>{state.presence === 'away' ? 'You are away' : 'You are at the laptop'} · Quiet hours {state.quietHours || 'off'} · {state.rulesEnabled} {state.rulesEnabled === 1 ? 'rule' : 'rules'} on</Text>
    </View>}

    {!!proposals.length && <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: t.text }]}>Suggested calls</Text>
      <Text style={[styles.caption, { color: t.muted }]}>Nothing rings until you allow a rule.</Text>
      {proposals.map(proposal => <View key={proposal.id} style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={styles.cardHead}><Text style={[styles.cardTitle, { color: t.text }]} numberOfLines={2}>{proposal.name}</Text><Pill label={URGENCY_LABEL[proposal.urgency]} color={URGENCY_TONE[proposal.urgency] === 'danger' ? t.danger : t.muted} /></View>
        <Text style={[styles.caption, { color: t.muted }]}>When {TRIGGER_LABEL[proposal.trigger] || 'it happens'}{proposal.reasonTemplate ? ` · “${proposal.reasonTemplate.replace(/\{(\w+)\}/g, '$1')}”` : ''}</Text>
        <View style={styles.actions}>
          <Action label="Allow this call" primary disabled={busy} onPress={() => onProposal(proposal, 'accept-rule')} />
          <Action label="Not now" disabled={busy} onPress={() => onProposal(proposal, 'skip-rule')} />
        </View>
      </View>)}
    </View>}

    {!!reasons.length && <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: t.text }]}>Needs you</Text>
      {reasons.map(reason => {
        const snoozed = snoozeUntil(reason);
        return <View key={reason.id} style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <View style={styles.cardHead}>
            <View style={styles.pills}>
              <Pill label={URGENCY_LABEL[reason.urgency]} color={URGENCY_TONE[reason.urgency] === 'danger' ? t.danger : t.muted} />
              {reason.delivery === 'ring' && <Pill label="Ringing" color={t.success} />}
            </View>
            <Text style={[styles.caption, { color: t.muted }]}>{relativeTime(reason.at)}</Text>
          </View>
          <Text style={[styles.reasonLine, { color: t.text }]}>{reason.reason}</Text>
          {!!reason.detail && <Text style={[styles.body, { color: t.muted }]} numberOfLines={3}>{reason.detail}</Text>}
          {!!reason.chips.length && <View style={styles.chips}>{reason.chips.map((chip, index) => <Text key={`${chip.kind}-${index}`} style={[styles.chip, { color: t.muted, borderColor: t.border }]}>{chip.text}</Text>)}</View>}
          {!!snoozed && <Text style={[styles.caption, { color: t.muted }]}>{snoozed}</Text>}
          <View style={styles.actions}>
            {reason.actions.includes('approve') && <Action label="Approve" primary disabled={busy} onPress={() => onAct(reason, 'approve')} />}
            {reason.actions.includes('snooze') && <Action label="Snooze 15m" disabled={busy} onPress={() => onAct(reason, 'snooze')} />}
            {reason.actions.includes('decline') && <Action label="Decline" disabled={busy} onPress={() => onAct(reason, 'decline')} />}
            {reason.actions.includes('text') && reason.threadId && <Action label="Text me" disabled={busy} onPress={() => onAct(reason, 'text')} />}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Never call for this rule" disabled={busy} onPress={() => onAct(reason, 'mute-rule')} style={({ pressed }) => ({ opacity: busy ? METRICS.disabledOpacity : pressed ? METRICS.opacityPressed : 1 })}>
            <Text style={[styles.mute, { color: t.danger }]}>Never call for this rule</Text>
          </Pressable>
        </View>;
      })}
    </View>}

    {empty && <View style={styles.empty}>
      <Text style={[styles.cardTitle, { color: t.text }]}>Nothing needs you</Text>
      <Text style={[styles.caption, { color: t.muted, textAlign: 'center' }]}>When a rule or an approval needs you, its reason waits here — even if you ignore the notification.</Text>
    </View>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.lg * 2 },
  notice: { borderWidth: StyleSheet.hairlineWidth, borderRadius: METRICS.smallRadius, padding: SPACING.sm },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: METRICS.smallRadius, padding: SPACING.md, gap: SPACING.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm, flexWrap: 'wrap' },
  cardTitle: { fontSize: METRICS.bodyFont, fontWeight: '600' },
  section: { gap: SPACING.sm },
  sectionTitle: { fontSize: METRICS.bodyFont, fontWeight: '600', marginTop: SPACING.sm },
  stats: { flexDirection: 'row', gap: SPACING.lg },
  stat: { gap: 2 },
  statNumber: { fontSize: METRICS.bodyFont, fontWeight: '600' },
  pills: { flexDirection: 'row', gap: SPACING.xs, flexWrap: 'wrap' },
  pill: { borderWidth: StyleSheet.hairlineWidth, borderRadius: RADIUS.pill, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  pillText: { fontSize: METRICS.tinyFont, fontWeight: '600' },
  reasonLine: { fontSize: METRICS.bodyFont, fontWeight: '600', lineHeight: METRICS.lineHeight },
  body: { fontSize: METRICS.smallFont, lineHeight: METRICS.lineHeight },
  caption: { fontSize: METRICS.captionFont },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: RADIUS.pill, paddingHorizontal: SPACING.sm, paddingVertical: 2, fontSize: METRICS.tinyFont },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  action: { minHeight: METRICS.touch, minWidth: 84, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.pill, paddingHorizontal: SPACING.md },
  actionText: { fontSize: METRICS.smallFont, fontWeight: '600' },
  mute: { fontSize: METRICS.captionFont, minHeight: METRICS.touch, textAlignVertical: 'center' },
  empty: { alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.lg * 2, paddingHorizontal: SPACING.lg },
});
