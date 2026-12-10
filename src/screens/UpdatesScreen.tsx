import React, { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { Brand, Button, Group, Header, Icon, IconButton, Row, Section, useUI, type IconName } from '../components/UI';
import { useApp } from '../core/AppContext';
import { APP_NAME, APP_VERSION } from '../constants/appConfig';
import { useTheme } from '../theme/Theme';
import { useUpdates } from '../updates/UpdateContext';
import { RELEASE_SOURCE, UPDATE_MESSAGES } from '../updates/config';
import { compareVersions } from '../updates/releases';
import { changesSince, RELEASE_HISTORY } from '../updates/history';

export function UpdatesScreen() {
  const app = useApp(), updates = useUpdates(), s = useUI(), t = useTheme();
  const [openError, setOpenError] = useState(''), [details, setDetails] = useState(false);
  const checking = updates.status === 'checking';
  const available = !!updates.release && compareVersions(updates.release.version, APP_VERSION) === 1;
  const ahead = !!updates.release && compareVersions(APP_VERSION, updates.release.version) === 1;
  const title = checking ? 'Checking for updates' : available ? 'A fresh version is here' : updates.status === 'current' ? 'You’re up to date' : updates.status === 'error' ? 'Couldn’t check this time' : 'Good things, kept current';
  const description = checking ? 'Looking for the latest published release.' : available ? `Version ${updates.release!.version} is available. Update whenever you’re ready.` : ahead ? 'This build is ahead of the latest published release.' : updates.status === 'current' ? 'You have the latest published version of Ankita.' : 'Check for improvements without leaving your workspace.';
  const icon: IconName = checking ? 'sync-outline' : available ? 'download-outline' : updates.status === 'current' ? 'checkmark-circle-outline' : 'refresh-outline';
  const installer = updates.install;
  const percent = installer.total > 0 ? Math.min(100, Math.round((installer.received / installer.total) * 100)) : 0;
  const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1_048_576))} MB`;
  const transferBusy = installer.status === 'downloading' || installer.status === 'verifying' || installer.status === 'cancelling';
  const installButton = () => {
    if (installer.status === 'installing') return <Button title="Opening Android installer" loading onPress={() => {}} />;
    if (transferBusy) return <Button title={installer.status === 'verifying' ? 'Verifying update' : installer.status === 'cancelling' ? 'Cancelling download' : 'Downloading update'} loading onPress={() => {}} />;
    if (installer.status === 'ready') return <Button title={`Install update ${installer.version || updates.release!.version}`} onPress={updates.installUpdate} />;
    if (installer.status === 'permission-required') return <>
      <Button title="Allow installs in Android settings" onPress={updates.openInstallSettings} />
      <Button title="Try installing again" secondary onPress={updates.installUpdate} />
    </>;
    if (installer.status === 'installation-requested') return <Button title="Open install settings" secondary onPress={updates.openInstallSettings} />;
    return <Button title={installer.status === 'error' ? 'Try downloading again' : `Download update ${updates.release!.version}`} onPress={updates.downloadUpdate} />;
  };
  const installerNotice = installer.status === 'installation-requested'
    ? 'Finish the update in Android’s installer. Your conversations and settings stay on this device.'
    : installer.status === 'verifying'
      ? 'Checking the downloaded file against the published SHA-256 before Android may use it.'
      : installer.status === 'permission-required'
        ? 'Android needs permission to install this verified file. Allow installs for Ankita, then return and tap install again.'
        : installer.status === 'ready'
          ? `The verified ${megabytes(installer.total)} update is ready. Android will ask you to confirm.`
          : installer.error;
  const openRelease = async () => {
    setOpenError('');
    try { await Linking.openURL(updates.release?.url || `${RELEASE_SOURCE.web}/releases`); }
    catch { setOpenError(UPDATE_MESSAGES.openFailed); }
  };
  return <View style={s.flex}>
    <Header title="App updates" back={() => app.navigate('settings')} />
    <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
      <View style={s.releaseHero}>
        <View style={s.releaseTopline}><View style={s.releaseSymbol}><Icon name={icon} color={t.accent} /></View><Text style={s.versionTag}>Installed · {APP_VERSION}</Text></View>
        <View style={s.smallGap}><Text accessibilityRole="header" style={s.hero}>{title}</Text><Text accessibilityLiveRegion="polite" style={s.secondary}>{description}</Text></View>
        <Button title={checking ? 'Checking for updates' : 'Check for updates'} loading={checking} onPress={() => void updates.check()} />
        {checking && <Button title="Cancel update check" secondary onPress={updates.cancel} />}
        {!checking && available && updates.installSupported && <>
          {transferBusy && <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} style={{ height: 6, borderRadius: 3, backgroundColor: t.elevated, overflow: 'hidden' }}>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: t.accent, width: `${percent}%` }} />
          </View>}
          {transferBusy && <Text accessibilityLiveRegion="polite" style={s.caption}>{installer.status === 'verifying' ? 'Verifying update…' : `Downloading · ${percent}% · ${megabytes(installer.received)} of ${megabytes(installer.total)}`}</Text>}
          {installButton()}
          {(installer.status === 'downloading' || installer.status === 'verifying') && <Button title="Cancel download" secondary onPress={updates.cancelDownload} />}
          {!!installerNotice && <Text accessibilityRole="alert" style={[s.caption, installer.error && s.error]}>{installerNotice}</Text>}
          <Button title="View release details on GitHub" secondary onPress={() => void openRelease()} />
        </>}
        {!checking && available && !updates.installSupported && <Button title={Platform.OS === 'android' ? 'View Android release' : 'View release'} secondary onPress={() => void openRelease()} />}
      </View>
      {!!(updates.error || updates.preferenceError || openError) && <View style={s.errorNotice}><Icon name="alert-circle-outline" small color={t.danger} /><Text accessibilityRole="alert" style={[s.error, s.flex]}>{openError || updates.preferenceError || updates.error}</Text></View>}
      <Section title="On your terms">
        <Group><Row title="Automatic update checks" subtitle="At launch, and occasionally when you return" icon="refresh-outline" right={<Switch accessibilityLabel="Automatic update checks" disabled={updates.saving} value={app.state.updates.automaticChecks} onValueChange={enabled => void updates.setAutomaticChecks(enabled)} trackColor={{ true: t.accent, false: t.elevated }} thumbColor={t.text} />} /></Group>
        {updates.installSupported && <Group><Row title="Download updates automatically" subtitle="Fetch the verified file in the background when an update appears" icon="download-outline" right={<Switch accessibilityLabel="Download updates automatically" disabled={updates.saving || !app.state.updates.automaticChecks} value={app.state.updates.automaticDownloads && app.state.updates.automaticChecks} onValueChange={enabled => void updates.setAutomaticDownloads(enabled)} trackColor={{ true: t.accent, false: t.elevated }} thumbColor={t.text} />} /></Group>}
        <Text style={s.caption}>Checks contact the public Ankita release page on GitHub. Your chats, files and provider keys are not sent.</Text>
        {updates.installSupported && <Text style={s.caption}>Automatic downloads use mobile data. Android always asks you to confirm the install, and the file is checked against the published SHA-256 first.</Text>}
        {app.state.updates.lastCheckedAt !== null && <Text style={s.caption}>Last check · {new Date(app.state.updates.lastCheckedAt).toLocaleString()}</Text>}
      </Section>
      <Group><Row title="What’s new" subtitle="The improvements since your last visit" icon="sparkles-outline" onPress={() => app.navigate('whatsNew')} /></Group>
      {updates.release && <Section title={`Latest published · ${updates.release.version}`}>
        <View style={s.releaseCard}><Text style={s.title}>{updates.release.title}</Text><Text style={s.caption}>{new Date(updates.release.publishedAt).toLocaleDateString()}</Text>
          <Button title={details ? 'Hide release details' : 'Show release details'} secondary onPress={() => setDetails(value => !value)} />
          {details && <Text selectable style={s.caption}>{updates.release.notes || 'No extra release notes were published.'}</Text>}
        </View>
      </Section>}
      <Text style={s.caption}>{Platform.OS === 'android' ? 'Android asks you to confirm installation. Keep this app installed to preserve your conversations and settings.' : Platform.OS === 'web' ? 'This browser preview checks Android releases. Updating the installed phone app is a separate step.' : 'This feed describes Android releases. Use your iOS distribution service to update the iPhone app.'}</Text>
    </ScrollView>
  </View>;
}

const HIGHLIGHT_ICONS: IconName[] = ['sparkles-outline', 'layers-outline', 'shield-checkmark-outline'];
export function WhatsNewScreen() {
  const app = useApp(), updates = useUpdates(), s = useUI(), t = useTheme();
  const [lastSeen] = useState(app.state.updates.lastSeenVersion);
  const unseen = changesSince(lastSeen), [showHistory, setShowHistory] = useState(!unseen.length);
  const history = RELEASE_HISTORY.filter(release => { const relation = compareVersions(release.version, APP_VERSION); return relation !== null && relation <= 0; });
  const releases = showHistory ? history : unseen;
  return <View style={s.flex}>
    <Header title="What’s new" back={() => app.navigate('settings')} />
    <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
      <View style={s.releaseIntro}><View style={s.releaseTopline}><Brand /><Text style={s.versionTag}>{APP_NAME} {APP_VERSION}</Text></View><Text accessibilityRole="header" style={s.hero}>A little better, every time.</Text><Text style={s.secondary}>{lastSeen && unseen.length ? `Here’s what changed since ${lastSeen}.` : 'A quick look at what’s new in your workspace.'}</Text></View>
      {releases.map(release => <View key={release.version} style={s.releaseCard}>
        <View style={s.smallGap}><Text style={s.releaseEyebrow}>VERSION {release.version}</Text><Text accessibilityRole="header" style={s.title}>{release.title}</Text></View>
        {release.highlights.map((highlight, index) => <View key={highlight.title} style={s.releaseHighlight}><View style={s.releaseFeatureIcon}><Icon name={HIGHLIGHT_ICONS[index % HIGHLIGHT_ICONS.length]} small color={t.accent} /></View><View style={s.rowCopy}><Text style={s.label}>{highlight.title}</Text><Text style={s.caption}>{highlight.detail}</Text>{highlight.destination && highlight.destination !== 'updates' && <Pressable accessibilityRole="button" accessibilityLabel={`Explore ${highlight.title}`} style={s.releaseExplore} onPress={() => app.navigate(highlight.destination!)}><Text style={s.link}>Take a look</Text><Icon name="arrow-forward" small color={t.accent} /></Pressable>}</View></View>)}
      </View>)}
      {!showHistory && history.length > unseen.length && <Button title="See earlier improvements" secondary onPress={() => setShowHistory(true)} />}
      {!!updates.preferenceError && <Text accessibilityRole="alert" style={s.error}>{updates.preferenceError}</Text>}
      <Button title="Got it, let’s go" loading={updates.saving} onPress={() => void updates.acknowledge().then(saved => { if (saved) app.navigate('chat'); })} />
      <Text style={s.caption}>You can find these notes again in Settings.</Text>
    </ScrollView>
  </View>;
}

export function ReleaseNotice() {
  const app = useApp(), updates = useUpdates(), s = useUI(), t = useTheme();
  if (!updates.introduction || app.busy) return null;
  return <View style={s.releaseNotice}>
    <Pressable accessibilityRole="button" accessibilityLabel="See what’s new" onPress={() => app.navigate('whatsNew')} style={s.releaseNoticeAction}><Icon name="sparkles-outline" small color={t.accent} /><Text numberOfLines={1} style={[s.caption, s.flex]}>A little better. See what’s new.</Text><Icon name="arrow-forward" small color={t.muted} /></Pressable>
    <IconButton name="close" label="Dismiss what’s new for now" onPress={updates.dismissIntroduction} />
  </View>;
}
