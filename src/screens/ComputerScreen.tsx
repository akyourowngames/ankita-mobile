import React from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Button, Header, Icon, useUI } from '../components/UI';
import { Banner, EmptyState, SkeletonRows, StatusPill, TeammateAvatar, relativeTime } from '../components/DesignSystem';
import { useApp } from '../core/AppContext';
import { computerMessage, useComputer } from '../core/ComputerContext';
import { useTheme } from '../theme/Theme';
import { BREAKPOINTS, METRICS, RADIUS, SPACING } from '../theme/tokens';
import type { DesktopSessionSummary } from '../assistant/desktopSessions';
import { ComputerSessionScreen } from './ComputerSessionScreen';

const local = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: METRICS.touch + SPACING.md },
  active: { backgroundColor: 'transparent' },
  copy: { flex: 1, minWidth: 0, gap: SPACING.xxs },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.xs },
  chip: { borderRadius: RADIUS.pill, paddingHorizontal: SPACING.sm, paddingVertical: 1, backgroundColor: 'transparent' },
  badge: { minWidth: METRICS.touch - SPACING.md, height: METRICS.touch - SPACING.md, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.xs },
  badgeText: { fontWeight: '600', fontSize: METRICS.timestampFont },
});

function SessionRow({ item, selected, wide, onPress }: { item: DesktopSessionSummary; selected: boolean; wide: boolean; onPress: () => void }) {
  const s = useUI(), t = useTheme();
  const label = `Open ${item.name}${item.running ? ', running' : ''}${item.pendingApprovals ? `, ${item.pendingApprovals} waiting approvals` : ''}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} onPress={onPress}
    style={({ pressed }) => [local.row, selected && { backgroundColor: t.surface }, { opacity: pressed ? METRICS.opacityPressed : 1 }]}>
    <TeammateAvatar identity={item.id} working={item.running} />
    <View style={local.copy}>
      <View style={s.hstack}>
        <Text numberOfLines={1} style={[s.label, s.flex]}>{item.name}</Text>
        <Text style={s.caption}>{relativeTime(item.lastMessageAt)}</Text>
      </View>
      <Text numberOfLines={1} style={s.caption}>{item.lastMessage || (item.running ? 'Working on the computer' : 'No messages yet')}</Text>
      <View style={local.meta}>
        {item.running && <Text style={[s.caption, { color: t.success }]}>Running</Text>}
        {!!item.projectName && <Text numberOfLines={1} style={[s.caption, local.chip]}>{item.projectName}</Text>}
        {!wide && !item.running && item.pendingApprovals > 0 && <Text style={[s.caption, { color: t.danger }]}>{item.pendingApprovals} waiting</Text>}
      </View>
    </View>
    {item.pendingApprovals > 0
      ? <View style={[local.badge, { backgroundColor: t.danger }]}><Text style={[local.badgeText, { color: t.inverse }]}>{item.pendingApprovals}</Text></View>
      : <Icon name="chevron-forward" small color={t.muted} />}
  </Pressable>;
}

export function ComputerScreen() {
  const app = useApp(), computer = useComputer(), s = useUI(), t = useTheme();
  const { width } = useWindowDimensions();
  const wide = width >= BREAKPOINTS.wideMin;
  const state = computer.state, sessions = computer.sessions;
  const message = computerMessage(state);
  const blocked = state === 'disabled' || state === 'repair' || state === 'revoked';
  const split = wide && !blocked;

  const stateView = blocked ? <EmptyState
    identity="computer"
    title={state === 'repair' ? 'Pair this computer again' : state === 'revoked' ? 'Phone disconnected' : 'Pair a computer'}
    body={state === 'repair' ? 'This phone has no saved fingerprint for the computer. Pair it again with a new code.' : state === 'revoked' ? 'The computer removed this phone’s access. Pair again to see its agents.' : 'Connect this phone to Ankita on your computer to see its agents.'}
    action={<Button title="Desktop connection" onPress={() => app.navigate('desktop')} />} /> : null;

  const list = state === 'loading' && !sessions.length
    ? <SkeletonRows rows={5} label="Loading computer agents" />
    : <FlatList
      data={sessions}
      keyExtractor={item => item.id}
      style={s.flex}
      contentContainerStyle={s.scroll}
      refreshControl={<RefreshControl refreshing={state === 'loading' && sessions.length > 0} onRefresh={computer.refresh} tintColor={t.accent} />}
      ItemSeparatorComponent={() => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border, marginLeft: METRICS.touch + SPACING.md + SPACING.md }} />}
      ListHeaderComponent={message || !sessions.length ? <View style={{ gap: SPACING.sm }}>
        {!!message && <Banner tone={state === 'incompatible' ? 'info' : 'warn'} icon={state === 'incompatible' ? 'information-circle-outline' : 'alert-circle-outline'}>{message}</Banner>}
        {!message && state === 'online' && !sessions.length && <Text style={s.secondary}>No agents on this computer yet. Create one in the desktop app.</Text>}
        {(state === 'offline' || state === 'incompatible') && <Button title="Try again" secondary onPress={computer.refresh} />}
      </View> : null}
      renderItem={({ item }) => <SessionRow item={item} wide={wide} selected={wide && app.computerSessionId === item.id} onPress={() => { if (wide) app.selectComputerSession(item.id); else app.openComputerSession(item.id); }} />}
    />;

  const content = stateView ?? (split
    ? <View style={s.twoPane}>
      <View style={s.twoPaneList}>{list}</View>
      <View style={s.twoPaneDetail}>{app.computerSessionId ? <ComputerSessionScreen embedded /> : <EmptyState identity="computer" title="Choose an agent" body="Pick an agent on the left to read its conversation, chat or approve actions." />}</View>
    </View>
    : list);

  return <View style={s.flex}>
    <Header title="Computer" back={() => app.navigate('settings')} right={state === 'online' && sessions.some(item => item.running) ? <ActivityIndicator size="small" color={t.accent} /> : undefined} />
    {content}
  </View>;
}
