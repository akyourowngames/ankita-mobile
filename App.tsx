import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold } from '@expo-google-fonts/manrope';
import { Sora_600SemiBold } from '@expo-google-fonts/sora';
import { COLOR } from './src/theme/tokens';
import { MotionProvider, Scene } from './src/components/Motion';
import { ComposerDraftProvider } from './src/components/ComposerDrafts';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Linking, Platform, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppProvider, useApp, type Screen } from './src/core/AppContext';
import { ThemeProvider, useTheme } from './src/theme/Theme';
import { Button, useUI } from './src/components/UI';
import { ChatScreen } from './src/screens/ChatScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { ProvidersScreen } from './src/screens/ProvidersScreen';
import { TeammatesScreen } from './src/screens/TeammatesScreen';
import { PluginsScreen } from './src/screens/PluginsScreen';
import { AssistantScreen, MemoryScreen, TasksScreen, LibraryScreen, ToolsScreen } from './src/screens/AssistantScreen';
import { ApprovalSheet } from './src/components/AssistantActivity';
import { WorkspaceNavigation } from './src/components/WorkspaceNavigation';
import { ShareInbox } from './src/components/ShareInbox';
import { OutputLibrary } from './src/components/OutputLibrary';
import { OutputPreviewProvider } from './src/components/OutputPreviewHost';
import { WorkProvider } from './src/work/WorkContext';
import { WorkScreen } from './src/screens/WorkScreen';
import { AboutScreen, AppearanceScreen, BehaviorScreen, PrivacyScreen, ProfileScreen, SettingsScreen } from './src/screens/SettingsScreen';
import { DesktopPairingScreen } from './src/screens/DesktopPairingScreen';
import { ComputerScreen } from './src/screens/ComputerScreen';
import { ComputerSessionScreen } from './src/screens/ComputerSessionScreen';
import { ReasonCardsScreen } from './src/screens/ReasonCardsScreen';
import { ComputerProvider } from './src/core/ComputerContext';
import { parsePairingLink } from './src/assistant/pairingProtocol';
import { CallProvider } from './src/components/CallProvider';
import { attachDesktopPushTaps } from './src/assistant/pushNotifications';
import { UpdateProvider } from './src/updates/UpdateContext';
import { UpdatesScreen, WhatsNewScreen } from './src/screens/UpdatesScreen';
import { WorkspaceSearchProvider } from './src/components/WorkspaceSearch';

// Android hardware back target for each nested screen. Chat remains the root.
const SCREEN_PARENT: Partial<Record<Screen, Screen>> = { settings: 'chat', history: 'chat', assistant: 'settings', memory: 'assistant', tasks: 'assistant', library: 'assistant', tools: 'assistant', work: 'settings', outputs: 'settings', desktop: 'settings', computer: 'settings', computerSession: 'computer', reasonCards: 'assistant', updates: 'settings', whatsNew: 'settings' };

export default function App() {
  const [fontsReady] = useFonts({ Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Sora_600SemiBold });
  if (!fontsReady) return <View style={{ flex: 1, backgroundColor: COLOR.background }} />;
  return <SafeAreaProvider><AppProvider><MotionProvider><ComposerDraftProvider><ThemedApp /></ComposerDraftProvider></MotionProvider></AppProvider></SafeAreaProvider>;
}
function ThemedApp() { const app = useApp(); return <ThemeProvider settings={app.state.settings}><UpdateProvider><WorkProvider><ComputerProvider><OutputPreviewProvider><WorkspaceSearchProvider><Shell /></WorkspaceSearchProvider></OutputPreviewProvider></ComputerProvider></WorkProvider></UpdateProvider></ThemeProvider>; }
function Shell() {
  const app = useApp(), t = useTheme(), s = useUI();
  useEffect(() => { const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (app.screen === 'chat') return false; app.navigate(SCREEN_PARENT[app.screen] || 'settings'); return true; }); return () => sub.remove(); }, [app.screen]);
  useEffect(() => {
    const accept = (url: string | null) => { if (url && parsePairingLink(url)) { app.setPairingLink(url); app.navigate('desktop'); } };
    void Linking.getInitialURL().then(accept).catch(() => {});
    const subscription = Linking.addEventListener('url', event => accept(event.url));
    return () => subscription.remove();
  }, [app.setPairingLink, app.navigate]);
  useEffect(() => {
    let alive = true, dispose: (() => void) | undefined;
    attachDesktopPushTaps(tap => { if (tap.kind === 'card') app.openReasonCards(); else if (tap.kind !== 'call') app.openComputerSession(tap.sessionId); }).then(stop => { if (alive) dispose = stop; else stop(); }).catch(() => {});
    return () => { alive = false; dispose?.(); };
  }, [app.openComputerSession, app.openReasonCards]);
  const screens: Record<Screen, React.ReactNode> = { chat: <ChatScreen />, history: <HistoryScreen />, settings: <SettingsScreen />, providers: <ProvidersScreen />, appearance: <AppearanceScreen />, profile: <ProfileScreen />, behavior: <BehaviorScreen />, privacy: <PrivacyScreen />, about: <AboutScreen />, teammates: <TeammatesScreen />, plugins: <PluginsScreen />, assistant: <AssistantScreen />, memory: <MemoryScreen />, tasks: <TasksScreen />, library: <LibraryScreen />, tools: <ToolsScreen />, work: <WorkScreen />, outputs: <OutputLibrary />, desktop: <DesktopPairingScreen />, computer: <ComputerScreen />, computerSession: <ComputerSessionScreen />, reasonCards: <ReasonCardsScreen />, updates: <UpdatesScreen />, whatsNew: <WhatsNewScreen /> };
  return <SafeAreaView style={s.root}><StatusBar style={t.dark ? 'light' : 'dark'} /><View style={s.frame}>{!app.ready ? <View style={s.empty}>{app.loadError ? <><Text style={s.title}>Let’s get you back in.</Text><Text style={s.error}>{app.loadError}</Text><Button title="Try again" onPress={app.retryLoad} /><Button title="Reset local data" secondary onPress={() => void app.reset()} /></> : <ActivityIndicator color={t.accent} />}</View> : !app.state.onboardingDone && app.screen === 'chat' ? <OnboardingScreen /> : <WorkspaceNavigation><KeyboardAvoidingView style={s.flex} behavior={app.screen === 'chat' ? undefined : Platform.OS === 'ios' ? 'padding' : 'height'}><Scene scene={app.screen}><View style={[s.flex, app.screen !== 'chat' && s.pageFrame]}>{screens[app.screen]}</View></Scene></KeyboardAvoidingView></WorkspaceNavigation>}{!!app.storageError && <View style={s.notice}><Text style={s.error}>{app.storageError}</Text></View>}<ApprovalSheet /><ShareInbox /><CallProvider /></View></SafeAreaView>;
}
