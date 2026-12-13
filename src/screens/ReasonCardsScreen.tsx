import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { Button, Header, useUI } from '../components/UI';
import { EmptyState, SkeletonRows } from '../components/DesignSystem';
import { ReasonCardsView } from '../components/reason/ReasonCardsView';
import { useComposerDraft } from '../components/ComposerDrafts';
import { useApp } from '../core/AppContext';
import { useTheme } from '../theme/Theme';
import { companionFetch } from '../api/transport';
import { getKey } from '../storage/persistence';
import { ASSISTANT_SECRET_IDS } from '../assistant/config';
import { desktopHealth } from '../assistant/desktopLink';
import { actReasonCard, loadReasonCards } from '../assistant/reasonCards';
import {
  reasonDraftText, type DesktopCallReason, type DesktopReasonAction, type DesktopReasonList, type DesktopReasonProposal,
} from '../assistant/calls';

type Draft = { threadId: string; text: string };

/** Quiet reasons and suggested call rules from the paired computer. */
export function ReasonCardsScreen() {
  const app = useApp(), s = useUI(), t = useTheme();
  const desktop = app.state.assistant.desktop;
  const health = desktopHealth(desktop);
  const [list, setList] = useState<DesktopReasonList | null>(null);
  const [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false), [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [pendingDraft, setPendingDraft] = useState<Draft | null>(null);
  const [, setDraft] = useComposerDraft('computer', pendingDraft?.threadId ?? null);
  const ticket = useRef(0), abort = useRef<AbortController | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (health !== 'ready') { setLoading(false); return; }
    const current = ++ticket.current;
    abort.current?.abort();
    const controller = abort.current = new AbortController();
    if (refresh) setRefreshing(true);
    try {
      const key = await getKey(ASSISTANT_SECRET_IDS.desktop);
      if (!key) { if (current === ticket.current) { setNotice('Pair your computer to see its call reasons.'); setLoading(false); } return; }
      const result = await loadReasonCards(desktop, key, companionFetch, controller.signal);
      if (current !== ticket.current) return;
      if (result.ok) { setList(result.list); setNotice(''); } else setNotice(result.message);
    } finally {
      if (current === ticket.current) { setLoading(false); setRefreshing(false); }
    }
  }, [desktop, health]);

  useEffect(() => { void load(); return () => abort.current?.abort(); }, [load]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void load(true); });
    return () => subscription.remove();
  }, [load]);
  useEffect(() => {
    if (!pendingDraft) return;
    setDraft(pendingDraft.text);
    setPendingDraft(null);
  }, [pendingDraft, setDraft]);

  const run = async (targetId: string, action: DesktopReasonAction, reason?: DesktopCallReason) => {
    if (busy) return;
    setBusy(true);
    try {
      const key = await getKey(ASSISTANT_SECRET_IDS.desktop);
      if (!key) { setNotice('Pair your computer first.'); return; }
      const result = await actReasonCard(desktop, key, companionFetch, new AbortController().signal, targetId, action);
      if (!result.ok) setNotice(result.message);
      if (result.ok && action === 'text' && reason?.threadId) setPendingDraft({ threadId: reason.threadId, text: reasonDraftText(reason) });
      await load(true);
      if (result.ok && action === 'text' && reason?.threadId) app.openComputerSession(reason.threadId);
    } finally { setBusy(false); }
  };

  const header = <Header title="Call reasons" back={() => app.navigate('assistant')} />;
  if (health !== 'ready') return <View style={s.flex}>{header}
    <EmptyState identity="computer"
      title={health === 'repair' ? 'Pair this computer again' : 'Pair a computer'}
      body={health === 'repair' ? 'This phone has no saved fingerprint for the computer. Pair it again with a new code.' : 'Connect this phone to Ankita on your computer to see the reasons it calls about.'}
      action={<Button title="Desktop connection" onPress={() => app.navigate('desktop')} />} />
  </View>;

  return <View style={s.flex}>{header}
    {loading && !list
      ? <SkeletonRows rows={6} label="Loading call reasons" />
      : <ReasonCardsView
        reasons={list?.reasons || []}
        proposals={list?.proposals || []}
        state={list?.state || null}
        busy={busy} notice={notice} refreshing={refreshing}
        onRefresh={() => void load(true)}
        onAct={(reason, action) => void run(reason.id, action, reason)}
        onProposal={(proposal: DesktopReasonProposal, action) => void run(proposal.id, action)}
      />}
  </View>;
}

