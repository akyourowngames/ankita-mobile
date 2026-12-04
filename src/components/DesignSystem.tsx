import React, { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon, useUI, type IconName } from './UI';
import { Mascot } from './Mascot';
import { useTheme } from '../theme/Theme';
import { METRICS, RADIUS, SPACING } from '../theme/tokens';

export type Tone = 'live' | 'warn' | 'muted' | 'ok';

const local = StyleSheet.create({
  pill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xxs, borderRadius: RADIUS.pill, borderWidth: StyleSheet.hairlineWidth },
  pillText: { fontSize: METRICS.tinyFont, fontWeight: '600' },
  avatar: { alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS.pill, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  banner: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, padding: SPACING.md, borderRadius: METRICS.smallRadius, borderWidth: StyleSheet.hairlineWidth },
  skeleton: { height: METRICS.touch, borderRadius: METRICS.smallRadius, opacity: 0.35 },
});

export function StatusPill({ label, tone = 'muted' }: { label: string; tone?: Tone }) {
  const t = useTheme();
  const color = tone === 'warn' ? t.danger : tone === 'live' || tone === 'ok' ? t.success : t.muted;
  return <View role="status" style={[local.pill, { borderColor: color }]}><Text style={[local.pillText, { color }]}>{label}</Text></View>;
}

export function TeammateAvatar({ identity, size = METRICS.touch, working = false }: { identity: string; size?: number; working?: boolean }) {
  const t = useTheme();
  return <View style={[local.avatar, { width: size, height: size, backgroundColor: t.surface, borderColor: t.border }]}><Mascot identity={identity} size={Math.round(size * METRICS.avatarMascotRatio)} working={working} /></View>;
}

export function Banner({ children, tone = 'info', icon }: { children: ReactNode; tone?: 'info' | 'warn' | 'danger'; icon?: IconName }) {
  const s = useUI(), t = useTheme();
  const color = tone === 'danger' ? t.danger : tone === 'warn' ? t.text : t.muted;
  return <View accessibilityLiveRegion="polite" style={[local.banner, { borderColor: tone === 'info' ? t.border : color, backgroundColor: t.surface }]}>
    {icon && <Icon name={icon} small color={color} />}
    <View style={s.flex}>{typeof children === 'string' ? <Text style={[s.secondary, { color }]}>{children}</Text> : children}</View>
  </View>;
}

export function EmptyState({ title, body, action, identity = 'computer' }: { title: string; body: string; action?: ReactNode; identity?: string }) {
  const s = useUI(), t = useTheme();
  return <View style={s.empty}>
    <Mascot identity={identity} size={METRICS.largeAvatar} />
    <Text style={s.title}>{title}</Text>
    <Text style={[s.caption, { textAlign: 'center' }]}>{body}</Text>
    {action}
  </View>;
}

export function SkeletonRows({ rows = 4, label = 'Loading' }: { rows?: number; label?: string }) {
  const t = useTheme();
  return <View accessibilityLabel={label} style={{ gap: SPACING.sm, padding: SPACING.lg }}>
    {Array.from({ length: rows }, (_, index) => <View key={index} style={[local.skeleton, { backgroundColor: t.elevated }]} />)}
  </View>;
}

export function SectionCard({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  const s = useUI();
  return <View style={s.surfaceCard}>
    {(!!title || !!action) && <View style={s.spread}>{!!title && <Text style={[s.sectionTitle, { marginBottom: 0, marginLeft: 0 }]}>{title}</Text>}{action}</View>}
    {children}
  </View>;
}

const MINUTE = 60000, HOUR = 3600000, DAY = 86400000;
export function relativeTime(value: string | null | undefined, now = Date.now()): string {
  const time = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(time)) return '';
  const elapsed = Math.max(0, now - time);
  if (elapsed < MINUTE) return 'Just now';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return new Date(time).toLocaleDateString();
}
