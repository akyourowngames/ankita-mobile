import React, { createContext, useContext, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useApp } from '../core/AppContext';
import { findWorkspace, type WorkspaceHit } from '../core/workspace';
import { ASSISTANT_LIMITS } from '../assistant/config';
import { METRICS } from '../theme/tokens';
import { useTheme } from '../theme/Theme';
import { Header, Icon, IconButton, SheetModal, useUI, type IconName } from './UI';
import { useOutputPreview } from './OutputPreviewHost';

const SearchContext = createContext<((trigger?: View | null) => void) | null>(null);
export function useWorkspaceSearch() { const open = useContext(SearchContext); if (!open) throw new Error('Workspace search host missing'); return open; }
export function FindButton() { const open = useWorkspaceSearch(), trigger = useRef<View>(null), s = useUI(); return <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel="Find anything" style={s.iconButton} onPress={() => open(trigger.current)}><Icon name="search-outline" /></Pressable>; }
const icons: Record<string, IconName> = { Conversations: 'chatbubble-outline', Tasks: 'checkmark-circle-outline', Library: 'document-text-outline', Memory: 'sparkles-outline', 'Finished outputs': 'folder-open-outline', 'Quick actions': 'arrow-forward-outline' };
function resultLabel(hit: WorkspaceHit) {
  const target = hit.target;
  if (target.kind === 'conversation') return `Open conversation: ${hit.title}`;
  if (target.kind === 'output') return `Open output: ${hit.title}`;
  if (target.kind === 'record' && target.id !== 'new') return `Open ${target.screen === 'tasks' ? 'task' : target.screen === 'library' ? 'library item' : 'memory'}: ${hit.title}`;
  return hit.title;
}
function SearchPanel({ close, choose }: { close: () => void; choose: (hit: WorkspaceHit) => void }) {
  const app = useApp(), s = useUI(), t = useTheme(), { width } = useWindowDimensions();
  const [query, setQuery] = useState(''), [selected, setSelected] = useState(0), input = useRef<TextInput>(null);
  const deferred = useDeferredValue(query), groups = useMemo(() => findWorkspace(app.state, deferred), [app.state, deferred]);
  const results = groups.flatMap(group => group.items), pending = query !== deferred;
  const rows = useRef(new Map<string, View>());
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => { setSelected(0); }, [deferred]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.target !== (input.current as unknown as EventTarget) || !results.length || pending) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const index = (selected + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
        setSelected(index);
        (rows.current.get(results[index].id) as unknown as HTMLElement)?.scrollIntoView({ block: 'nearest' });
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [results, selected, pending, choose, close]);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Dismiss search" style={s.flex} onPress={close} />
    <View style={[s.sheet, s.findSheet, width >= METRICS.wideBreakpoint && s.findSheetWide]}>
      <View style={s.sheetHandle} />
      <Header title="Find anything" right={<IconButton name="close" label="Close search" onPress={close} />} />
      <View style={s.findSearch}><Icon name="search-outline" small color={t.muted} /><TextInput ref={input} accessibilityLabel="Search your workspace" placeholder="Search or jump to…" placeholderTextColor={t.muted} value={query} onChangeText={setQuery} maxLength={ASSISTANT_LIMITS.queryChars} autoFocus autoCorrect={false} autoCapitalize="none" style={s.pickerSearch} returnKeyType="search" blurOnSubmit={false} onSubmitEditing={() => { const current = pending ? findWorkspace(app.state, query).flatMap(group => group.items)[0] : results[selected]; if (current) choose(current); }} />{!!query && <IconButton name="close-circle" label="Clear workspace search" onPress={() => { setQuery(''); input.current?.focus(); }} />}</View>
      <ScrollView style={s.flex} contentContainerStyle={s.pickerScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {groups.map(group => <View key={group.title} style={s.smallGap}><View style={s.taskSectionHeading}><Text style={s.sectionTitle}>{group.title}</Text>{group.total > group.items.length && <Text style={s.tiny}>{group.items.length} of {group.total} · refine to find more</Text>}</View>{group.items.map(hit => <Pressable key={hit.id} ref={node => { if (node) rows.current.set(hit.id, node); else rows.current.delete(hit.id); }} accessibilityRole="button" accessibilityLabel={resultLabel(hit)} accessibilityState={{ selected: results[selected]?.id === hit.id, disabled: pending }} disabled={pending} onPress={() => choose(hit)} style={({ pressed }) => [s.findResult, (pressed || results[selected]?.id === hit.id) && s.findResultActive]}><Icon name={icons[group.title]} color={t.muted} /><View style={s.rowCopy}><Text numberOfLines={METRICS.lineLimit} style={s.label}>{hit.title}</Text><Text numberOfLines={METRICS.lineLimit} style={s.caption}>{hit.detail}</Text></View><Icon name="chevron-forward" small color={t.muted} /></Pressable>)}</View>)}
        {!groups.length && <View style={s.historyEmpty}><Icon name="search-outline" color={t.muted} /><Text style={s.title}>No matches yet</Text><Text style={s.caption}>Try a shorter word from a chat, task, note or memory.</Text></View>}
      </ScrollView>
      <View style={s.findFooter}><Text style={s.tiny}>Search stays on this device. Nothing is sent to AI.</Text>{Platform.OS === 'web' && <Text style={s.tiny}>Ctrl / ⌘ K to find · ↑ ↓ to choose · Enter to open</Text>}</View>
    </View>
  </>;
}
export function WorkspaceSearchProvider({ children }: { children: ReactNode }) {
  const app = useApp(), openOutput = useOutputPreview(), [visible, setVisible] = useState(false), returnFocus = useRef<HTMLElement | null>(null);
  const open = (trigger?: View | null) => {
    if (!app.ready || !app.state.onboardingDone || app.approvals.length) return;
    if (Platform.OS === 'web') returnFocus.current = trigger ? trigger as unknown as HTMLElement : document.activeElement instanceof HTMLElement ? document.activeElement : null;
    Keyboard.dismiss(); setVisible(true);
  };
  const dismiss = (restoreFocus: boolean) => {
    setVisible(false);
    if (restoreFocus && Platform.OS === 'web') requestAnimationFrame(() => { if (returnFocus.current?.isConnected) returnFocus.current.focus(); });
  };
  const close = () => dismiss(true);
  const choose = (hit: WorkspaceHit) => {
    dismiss(false);
    const target = hit.target;
    if (target.kind === 'screen') app.navigate(target.screen);
    else if (target.kind === 'new-chat') app.newChat();
    else if (target.kind === 'conversation') app.openChat(target.id);
    else if (target.kind === 'record') app.openRecord({ screen: target.screen, id: target.id });
    else openOutput(target.id);
  };
  useEffect(() => { setVisible(false); }, [app.assistantDataEpoch, app.state.onboardingDone]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k' || event.isComposing) return;
      if (!visible && [...document.querySelectorAll('[role="dialog"]')].some(element => element.getBoundingClientRect().width > 0)) return;
      event.preventDefault(); if (visible) close(); else open();
    };
    // React Native text inputs stop bubbling keyboard events on web.
    window.addEventListener('keydown', shortcut, true);
    return () => window.removeEventListener('keydown', shortcut, true);
  });
  return <SearchContext.Provider value={open}>{children}{visible && <SheetModal visible close={close}><SearchPanel close={close} choose={choose} /></SheetModal>}</SearchContext.Provider>;
}
