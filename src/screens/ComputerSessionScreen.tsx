import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState as Lifecycle, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Header, Icon, SheetModal, useUI } from '../components/UI';
import { MessageBody } from '../components/MessageBody';
import { ToolActivity } from '../components/AssistantActivity';
import { useApp } from '../core/AppContext';
import { useComputer } from '../core/ComputerContext';
import { useComposerDraft } from '../components/ComposerDrafts';
import { SectionCard } from '../components/DesignSystem';
import { followTranscript } from '../core/transcriptScroll';
import { useTheme } from '../theme/Theme';
import { METRICS, PHONE, RADIUS, SPACING } from '../theme/tokens';
import type { ToolReceipt } from '../assistant/types';
import { ASSISTANT_LIMITS } from '../assistant/config';
import { ToolFault } from '../assistant/schema';
import { desktopSessionApproval, desktopSessionEvents, desktopSessionRead, desktopSessionSend, desktopSessionStop, desktopSessionUnwatch, type DesktopPendingApproval, type DesktopSessionMessage } from '../assistant/desktopSessions';
import { companionFetch } from '../api/transport';
import { unverifiedPreview } from '../api/companionTransport';
import config from '../constants/companion.json' with { type: 'json' };

const local = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  card: { gap: SPACING.sm },
  actions: { flexDirection: 'column', gap: SPACING.sm },
  empty: { paddingVertical: SPACING.xl, alignItems: 'center' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderTopWidth: StyleSheet.hairlineWidth },
  send: { width: METRICS.touch, height: METRICS.touch, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
});

function toolLabel(name: string) {
  return name.replace(/[_-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}
function receiptFor(name: string, event: { sequence: number; detail: string }, status: ToolReceipt['status'], result = ''): ToolReceipt {
  return { id: `event-${event.sequence}`, name, title: toolLabel(name), status, arguments: event.detail, result, startedAt: 0, ...(status === 'running' ? {} : { finishedAt: Date.now() }) };
}

export function ComputerSessionScreen({ embedded = false }: { embedded?: boolean }) {
  const app = useApp(), computer = useComputer(), s = useUI(), t = useTheme();
  const id = app.computerSessionId ?? '';
  const desktop = app.state.assistant.desktop;
  const [messages, setMessages] = useState<DesktopSessionMessage[]>([]);
  const [live, setLive] = useState('');
  const [queued, setQueued] = useState('');
  const [receipts, setReceipts] = useState<ToolReceipt[]>([]);
  const [pending, setPending] = useState<DesktopPendingApproval[]>([]);
  const [title, setTitle] = useState('Computer session');
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState('');
  const [fatal, setFatal] = useState('');
  const [paused, setPaused] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useComposerDraft('computer', id || null);
  const [sending, setSending] = useState(false);
  const [answering, setAnswering] = useState('');
  const [review, setReview] = useState<DesktopPendingApproval | null>(null);
  const [away, setAway] = useState(false);
  const action = useRef<AbortController | null>(null);
  const scroll = useRef<FlatList<DesktopSessionMessage>>(null), following = useRef(true), scrollOffset = useRef(0);
  const jumpToLatest = () => { following.current = true; setAway(false); scroll.current?.scrollToEnd({ animated: true }); };

  const token = computer.token;
  const ready = Boolean(id && desktop.baseUrl && token);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const controller = new AbortController();
    action.current = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cursor = 0, failures = 0, initialised = false;
    let localMessages: DesktopSessionMessage[] = [];
    let localReceipts: ToolReceipt[] = [];
    let localLive = '';
    const publish = () => { setMessages(localMessages); setReceipts(localReceipts); setLive(localLive); };
    const read = async () => {
      const result = await desktopSessionRead(desktop, token, id, companionFetch, controller.signal);
      localMessages = result.messages;
      localReceipts = result.tools.map(item => ({ id: item.id, name: item.name, title: toolLabel(item.name), status: item.status, arguments: item.detail, result: item.result, startedAt: 0, finishedAt: 0 }));
      localLive = '';
      setTitle(result.session.name); setPending(result.pending); setRunning(result.session.running); setFatal(''); setQueued('');
      publish();
    };
    const loop = async () => {
      if (!alive || controller.signal.aborted) return;
      if (Lifecycle.currentState !== 'active') { timer = setTimeout(loop, config.sessionPollMs); return; }
      try {
        if (!initialised) {
          await read();
          if (!alive) return;
          // Start from the current watcher position: the transcript already covers
          // earlier events, and replaying them would duplicate live text after Retry.
          const baseline = await desktopSessionEvents(desktop, token, id, 0, companionFetch, controller.signal);
          if (!alive) return;
          cursor = baseline.sequence; setPending(baseline.pending); setRunning(baseline.running);
          initialised = true;
          timer = setTimeout(loop, config.sessionPollMs);
          return;
        }
        const update = await desktopSessionEvents(desktop, token, id, cursor, companionFetch, controller.signal);
        if (!alive) return;
        failures = 0; setPaused(false); setPending(update.pending); setRunning(update.running);
        if (update.reset) { cursor = update.sequence; await read(); }
        else {
          cursor = update.sequence;
          let finished = false;
          for (const event of update.events) {
            if (event.type === 'message') localLive += event.detail;
            else if (event.type === 'tool') {
              const name = event.name || 'tool';
              localReceipts = [...localReceipts.filter(item => item.name !== name), receiptFor(name, event, 'running')].slice(-ASSISTANT_LIMITS.toolReceipts);
            } else if (event.type === 'tool-result') {
              const name = event.name || 'tool';
              const index = localReceipts.findIndex(item => item.name === name && item.status === 'running');
              const receipt = receiptFor(name, event, event.failed ? 'failed' : 'succeeded', event.detail);
              localReceipts = index >= 0 ? localReceipts.map((item, position) => position === index ? { ...receipt, arguments: item.arguments } : item) : [...localReceipts, receipt].slice(-ASSISTANT_LIMITS.toolReceipts);
            } else if (event.type === 'done') finished = true;
          }
          publish();
          if (finished) await read();
        }
      } catch (error) {
        if (!alive || controller.signal.aborted) return;
        if (error instanceof ToolFault && error.code === 'desktop_revoked') { setFatal('The computer disconnected this phone. Pair again to reconnect.'); return; }
        if (error instanceof ToolFault && /HTTP 404/.test(error.message)) { setFatal('This agent was removed on the computer.'); return; }
        failures += 1;
        if (failures >= config.sessionFailuresBeforePause) { setPaused(true); return; }
      }
      if (alive) timer = setTimeout(loop, config.sessionPollMs);
    };
    void loop();
    return () => { alive = false; controller.abort(); if (timer) clearTimeout(timer); if (action.current === controller) action.current = null; void desktopSessionUnwatch(desktop, token, id, companionFetch, new AbortController().signal); };
  }, [ready, id, desktop.baseUrl, token, attempt]);

  const signal = () => action.current?.signal ?? new AbortController().signal;
  const send = async () => {
    const message = draft.trim();
    if (!message || sending || running || !ready) return;
    setSending(true); setNotice('');
    try {
      await desktopSessionSend(desktop, token, id, message, companionFetch, signal());
      setDraft(''); setQueued(message); setRunning(true);
    } catch (error) { setNotice(error instanceof ToolFault ? error.message : 'Could not send to the computer.'); }
    finally { setSending(false); }
  };
  const stop = async () => {
    if (!ready) return;
    try { await desktopSessionStop(desktop, token, id, companionFetch, signal()); setRunning(false); setNotice('Stop requested on the computer.'); }
    catch (error) { setNotice(error instanceof ToolFault ? error.message : 'Could not stop the computer session.'); }
  };
  const decide = async (item: DesktopPendingApproval, allow: boolean) => {
    if (unverifiedPreview()) { setNotice('Approvals are disabled in this unverified preview.'); return; }
    if (answering) return;
    setAnswering(item.requestId); setNotice('');
    try {
      await desktopSessionApproval(desktop, token, id, item.requestId, allow, companionFetch, signal());
      setPending(current => current.filter(entry => entry.requestId !== item.requestId));
      setReview(null);
      setNotice(allow ? 'Allowed on the computer.' : 'Declined on the computer.');
    } catch (error) {
      if (error instanceof ToolFault && error.code === 'desktop_pending') setPending(current => current.filter(entry => entry.requestId !== item.requestId));
      setNotice(error instanceof ToolFault ? error.message : 'Could not answer this approval.');
    } finally { setAnswering(''); }
  };

  const data: DesktopSessionMessage[] = queued ? [...messages, { id: 'queued-message', role: 'user', content: queued }] : messages;
  const status = fatal ? '' : running ? 'Running on computer' : computer.state === 'offline' ? 'Computer not reachable' : 'Idle on computer';

  return <View style={s.flex}>
    {!embedded && <Header title={title} back={() => app.navigate('computer')} />}
    {fatal ? <View style={s.empty}><Icon name="alert-circle-outline" color={t.danger} /><Text style={s.title}>{fatal}</Text><Button title="Back to computer" onPress={() => app.navigate('computer')} /></View>
      : !ready ? <View style={s.empty}><ActivityIndicator color={t.accent} /><Text style={s.caption}>{computer.state === 'disabled' ? 'Pair this computer again to see its agents.' : 'Connecting to the computer…'}</Text><Button title="Desktop connection" secondary onPress={() => app.navigate('desktop')} /></View>
      : <>
        <View style={local.status}>
          {running && <ActivityIndicator size="small" color={t.accent} />}
          <Text accessibilityLiveRegion="polite" style={[s.caption, s.flex]}>{status}</Text>
          {paused && <Button title="Retry" secondary onPress={() => { setPaused(false); setAttempt(value => value + 1); }} />}
        </View>
        {unverifiedPreview() && <View style={[s.notice, { borderWidth: StyleSheet.hairlineWidth, borderColor: t.danger }]}><Text style={s.caption}>Unverified preview. The computer’s certificate is not being pinned, so approvals are disabled.</Text></View>}
        {!!notice && <Pressable accessibilityRole="button" accessibilityLabel="Dismiss notice" style={s.notice} onPress={() => setNotice('')}><Text style={[s.caption, s.flex]}>{notice}</Text><Icon name="close" small color={t.muted} /></Pressable>}
        <FlatList
          ref={scroll}
          data={data}
          keyExtractor={message => message.id}
          style={s.flex}
          contentContainerStyle={s.chatContent}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={PHONE.listInitial}
          maxToRenderPerBatch={PHONE.listBatch}
          windowSize={PHONE.listWindow}
          updateCellsBatchingPeriod={PHONE.listBatchMs}
          scrollEventThrottle={PHONE.scrollThrottleMs}
          onContentSizeChange={() => { if (following.current && data.length) scroll.current?.scrollToEnd({ animated: false }); }}
          onScroll={event => {
            const native = event.nativeEvent;
            const next = followTranscript(following.current, scrollOffset.current, { offset: native.contentOffset.y, viewport: native.layoutMeasurement.height, content: native.contentSize.height }, PHONE.followSlop);
            following.current = next;
            setAway(current => current === !next ? current : !next);
            scrollOffset.current = native.contentOffset.y;
          }}
          ItemSeparatorComponent={() => <View style={s.messageSeparator} />}
          renderItem={({ item }) => item.role === 'user'
            ? <View style={s.userBubble}><Text selectable style={s.body}>{item.content}</Text></View>
            : <View style={s.assistantMessage}><MessageBody content={item.content} /></View>}
          ListEmptyComponent={!live ? <View style={local.empty}><Text style={s.caption}>No messages yet. Send one below, or start a turn on the computer.</Text></View> : null}
          ListFooterComponent={<View style={{ gap: SPACING.md, paddingTop: data.length ? SPACING.md : 0 }}>
            {!!live && <View style={s.assistantMessage}><Text style={s.body}>{live}</Text></View>}
            {!!receipts.length && <ToolActivity receipts={receipts} />}
            {pending.map(item => <SectionCard key={item.requestId} title="Approval needed" action={<Icon name="shield-checkmark-outline" small color={t.accent} />}>
              <Text style={s.label}>{toolLabel(item.name)}</Text>
              <View style={s.code}><Text selectable numberOfLines={6} style={s.codeText}>{item.detail}</Text></View>
              <View style={local.actions}>
                <Button title="Allow once" loading={answering === item.requestId} onPress={() => void decide(item, true)} />
                <Button title="Decline" secondary disabled={!!answering} onPress={() => void decide(item, false)} />
                <Button title="Review" secondary disabled={!!answering} onPress={() => setReview(item)} />
              </View>
            </SectionCard>)}
          </View>}
        />
        {away && <View style={s.jumpWrap}><Pressable accessibilityRole="button" accessibilityLabel="Jump to latest message" onPress={jumpToLatest} style={({ pressed }) => [s.jumpButton, { opacity: pressed ? METRICS.opacityPressed : 1 }]}><Icon name="arrow-down" small color={t.text} /><Text style={s.caption}>{running ? 'New reply' : 'Latest'}</Text></Pressable></View>}
        <View style={[local.composer, { borderTopColor: t.border, backgroundColor: t.background }]}>
          <TextInput
            accessibilityLabel="Message this computer session"
            placeholder={running ? 'The computer is replying…' : 'Message this agent on the computer…'}
            placeholderTextColor={t.muted}
            value={draft}
            onChangeText={setDraft}
            editable={!running}
            multiline
            style={[s.composerInput, s.flex]}
          />
          {running
            ? <Pressable accessibilityRole="button" accessibilityLabel="Stop the computer turn" onPress={() => void stop()} style={[local.send, { backgroundColor: t.danger }]}><Icon name="stop" color={t.inverse} /></Pressable>
            : <Pressable accessibilityRole="button" accessibilityLabel="Send to the computer" accessibilityState={{ disabled: !draft.trim() || sending }} disabled={!draft.trim() || sending} onPress={() => void send()} style={[local.send, { backgroundColor: draft.trim() ? t.accent : t.elevated }]}>{sending ? <ActivityIndicator size="small" color={t.inverse} /> : <Icon name="arrow-up" color={draft.trim() ? t.inverse : t.muted} />}</Pressable>}
        </View>
      </>}
    <SheetModal visible={!!review} close={() => setReview(null)}>
      <Pressable accessibilityLabel="Dismiss approval review" style={s.flex} onPress={() => setReview(null)} />
      <View style={s.sheet}><View style={s.sheetHandle} /><Header title="Review action" right={<Pressable accessibilityRole="button" accessibilityLabel="Close review" onPress={() => setReview(null)}><Icon name="close" small color={t.muted} /></Pressable>} /><ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <Text style={s.title}>{review ? toolLabel(review.name) : ''}</Text>
        <Text style={s.caption}>This action runs on your computer. Review the details, then allow or decline.</Text>
        <View style={s.code}><Text selectable style={s.codeText}>{review?.detail}</Text></View>
        <Button title="Allow once" loading={!!answering} onPress={() => { if (review) void decide(review, true); }} />
        <Button title="Decline action" secondary onPress={() => { if (review) void decide(review, false); }} />
      </ScrollView></View>
    </SheetModal>
  </View>;
}
