import React from 'react';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import { CallLiveScreen } from '../../src/components/call/CallViews';

const mode = (window as { __meterMode?: string }).__meterMode || new URLSearchParams(location.search).get('meter') || 'live';
const call = {
  id: 'call-1', phase: 'active', threadId: 'chief', threadName: 'Ankita', message: '', source: 'camera',
  camera: '', startedAt: Date.now(), phoneFrameAt: 0, videoReady: false, audio: 'listening', reason: null, target: '',
} as never;
createRoot(document.getElementById('root')!).render(
  <View style={{ flex: 1 }}>
    <CallLiveScreen
      call={call} frame={null} video={false} muted={false} share={false} shareError=""
      audioState="live" statusLine={mode === 'speaking' ? 'Ankita is speaking…' : 'Live audio · speak normally'} remoteError={false}
      selfView={null} level={mode === 'live' ? 420 : mode === 'quiet' ? 90 : 0} gate={mode === 'legacy' ? 0 : 300}
      onEnd={() => {}} onMute={() => {}} onToggleVideo={() => {}} onSource={() => {}} onToggleShare={() => {}} />
  </View>,
);
