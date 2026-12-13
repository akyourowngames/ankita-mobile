import React from 'react';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import { ReasonCardsView } from '../../src/components/reason/ReasonCardsView';

const now = Date.now();
const fixtures = {
  state: { presence: 'away' as const, quietHours: '22:00-07:00', day: '2026-12-13', spent: { normal: 1, urgent: 1 }, caps: { normal: 3, urgent: 3 }, held: 2, rulesEnabled: 2, mode: 'auto' },
  proposals: [{ id: 'rule-9', name: 'Nightly build watch', urgency: 'normal' as const, trigger: 'job-failed', reasonTemplate: 'The {name} run failed', proposedAt: new Date(now - 3600_000).toISOString() }],
  reasons: [
    { id: 'reason-1', reason: 'Build failed on main', detail: 'test/core/startup-profile.test.mjs — 2 failures', urgency: 'urgent' as const,
      chips: [{ kind: 'job', text: 'Nightly build' }, { kind: 'wait', text: 'waiting 12 min' }], actions: ['approve', 'decline', 'snooze', 'text'],
      delivery: 'ring', threadId: 'chief', at: new Date(now - 12 * 60_000).toISOString(), expiresAt: new Date(now + 86_400_000).toISOString(), rearmAt: null },
    { id: 'reason-2', reason: 'Toni replied to your email', detail: 'Re: launch plan — “Can we move this to Thursday?”', urgency: 'normal' as const,
      chips: [{ kind: 'project', text: 'A.N.K.I.T.A' }], actions: ['decline', 'snooze', 'text'],
      delivery: 'card', threadId: 'chief', at: new Date(now - 2 * 3600_000).toISOString(), expiresAt: new Date(now + 86_400_000).toISOString(), rearmAt: new Date(now + 15 * 60_000).toISOString() },
  ],
};
const empty = new URLSearchParams(location.search).get('state') === 'empty';
createRoot(document.getElementById('root')!).render(
  <View style={{ flex: 1, backgroundColor: '#181A1E' }}>
    <ReasonCardsView
      reasons={empty ? [] : fixtures.reasons as never}
      proposals={empty ? [] : fixtures.proposals as never}
      state={empty ? null : fixtures.state as never}
      busy={false} notice="" refreshing={false}
      onRefresh={() => {}} onAct={() => {}} onProposal={() => {}} />
  </View>,
);
