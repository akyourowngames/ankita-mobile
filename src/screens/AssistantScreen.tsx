import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState as Lifecycle, Image, Pressable, ScrollView, Switch, Text, useWindowDimensions, View } from 'react-native';
import { Button, Field, Group, Header, Icon, IconButton, Row, Section, SheetModal, useUI } from '../components/UI';
import { useApp } from '../core/AppContext';
import { useTheme } from '../theme/Theme';
import { METRICS, SPACING } from '../theme/tokens';
import { makeId } from '../core/state';
import { forgetMemory, rememberMemory, updateMemory, searchMemory, saveTask, deleteTask, saveLibraryItem, deleteLibraryItem } from '../assistant/records';
import { ASSISTANT_LIMITS as L, TOOL_NAMES as N, TOOL_POLICIES } from '../assistant/config';
import { FileImport } from '../components/FileImport';
import { ResearchSettings } from '../components/ResearchSettings';
import { useComposerFiles } from '../components/ComposerDrafts';
import { phoneReminders } from '../assistant/phonePlatform';
import { shareLibraryAsset } from '../assistant/libraryFile';
import { ToolFault } from '../assistant/schema';
import { MemorySuggestions } from '../components/MemorySuggestions';
import { DuePicker } from '../components/DuePicker';
import type { AssistantState, Memory, Task, LibraryItem, ToolPolicy } from '../assistant/types';
import { OUTPUT_TOOL_DEFINITION } from '../assistant/outputs';
import { groupTasks, summarizeTasks, WORKSPACE_LIMITS, type RecordScreen } from '../core/workspace';
import { FindButton } from '../components/WorkspaceSearch';

const clock = { id: makeId, now: Date.now };
const LOCAL_TOOLS = [N.capabilities, N.time, N.calculate, N.memorySearch, N.memorySave, N.memoryUpdate, N.memoryForget, N.taskList, N.taskSave, N.taskComplete, N.taskDelete, N.noteList, N.noteRead, N.noteSave, N.noteDelete, N.fileList, N.fileRead, N.webRead, OUTPUT_TOOL_DEFINITION.function.name];
const READ_ONLY = new Set<string>([N.capabilities, N.time, N.calculate, N.memorySearch, N.taskList, N.noteList, N.noteRead, N.fileList, N.fileRead]);
function useChange() {
  const app = useApp(), [error, setError] = useState(''), [working, setWorking] = useState(false);
  const run = async (work: () => Promise<void>, done?: () => void) => {
    setError(''); setWorking(true);
    try { await work(); done?.(); }
    catch (error) { setError(error instanceof ToolFault || (error instanceof Error && /^(Memory|That memory|Task|Invalid task|Note|Document|Library)/.test(error.message)) ? error.message : 'Could not save this change. Check device storage and try again.'); }
    finally { setWorking(false); }
  };
  const change = (update: (state: AssistantState) => AssistantState, done?: () => void) => run(() => app.commitAssistant(update), done);
  return { change, run, error, working, setError };
}
function Editor({ visible, title, close, children }: { visible: boolean; title: string; close: () => void; children: ReactNode }) {
  const s = useUI();
  return <SheetModal visible={visible} close={close}><Pressable accessibilityLabel="Dismiss editor" style={s.flex} onPress={close} /><View style={s.sheet}><View style={s.sheetHandle} /><Header title={title} right={<IconButton name="close" label="Close editor" onPress={close} />} /><ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView></View></SheetModal>;
}
function useRecordEntry(screen: RecordScreen, open: (id: string) => void) {
  const app = useApp(), current = useRef(open); current.current = open;
  useEffect(() => {
    if (app.recordTarget?.screen !== screen) return;
    current.current(app.recordTarget.id);
    app.clearRecordTarget();
  }, [app.recordTarget, screen]);
}
function useTaskClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => setNow(Date.now()), timer = setInterval(update, WORKSPACE_LIMITS.clockMs);
    const subscription = Lifecycle.addEventListener('change', state => { if (state === 'active') update(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);
  return now;
}
export function AssistantScreen() {
  const app = useApp(), s = useUI(), t = useTheme(), op = useChange(), now = useTaskClock(), { width } = useWindowDimensions();
  const data = app.state.assistant, summary = summarizeTasks(data.tasks, now);
  const wide = width - (width >= METRICS.navigationBreakpoint ? METRICS.navigationWidth : 0) >= METRICS.wideBreakpoint;
  return <View style={s.flex}>
    <Header title="Assistant" back={() => app.navigate('chat')} right={<FindButton />} />
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[s.scroll, width < METRICS.panelWidth && s.workspaceCompact]}>
      <View style={s.workspaceHero}><Text style={s.releaseEyebrow}>{new Date(now).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text><Text style={s.hero}>Your workspace</Text><Text style={s.secondary}>A little less to keep in your head.</Text></View>
      <View style={s.workspaceActions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Add a task" style={s.workspaceAction} onPress={() => app.openRecord({ screen: 'tasks', id: 'new' })}><Icon name="add" small /><Text style={s.workspaceActionLabel}>Add task</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Write a note" style={s.workspaceAction} onPress={() => app.openRecord({ screen: 'library', id: 'new' })}><Icon name="create-outline" small /><Text style={s.workspaceActionLabel}>New note</Text></Pressable>
      </View>
      <View style={wide ? s.workspaceColumns : s.gap}>
        <View style={wide ? s.workspaceColumn : s.gap}>
          <View style={s.workspaceCard}>
            <View style={s.spread}><Text style={s.title}>Up next</Text><Icon name="checkmark-circle-outline" color={t.muted} /></View>
            <View style={s.hstack}><View style={s.workspaceStat}><Text style={s.workspaceCount}>{summary.open}</Text><Text style={s.caption}>to do</Text></View><View style={s.workspaceStat}><Text style={[s.workspaceCount, summary.overdue > 0 && { color: t.danger }]}>{summary.overdue + summary.today}</Text><Text style={s.caption}>due or overdue</Text></View></View>
            {summary.next.map(task => <View key={task.id} style={s.workspaceTask}><IconButton name="ellipse-outline" label={`Complete ${task.title}`} disabled={op.working} onPress={() => void op.run(() => app.completePhoneTask(task.id))} /><Pressable accessibilityRole="button" accessibilityLabel={`Edit ${task.title}`} style={s.workspaceTaskOpen} onPress={() => app.openRecord({ screen: 'tasks', id: task.id })}><Text numberOfLines={METRICS.lineLimit} style={s.body}>{task.title}</Text><Text style={[s.caption, task.dueAt !== null && task.dueAt < now && { color: t.danger }]}>{task.dueAt === null ? 'Whenever you’re ready' : `${task.dueAt < now ? 'Overdue · ' : ''}${new Date(task.dueAt).toLocaleDateString()}`}</Text></Pressable></View>)}
            {!summary.open && <View style={s.smallGap}><Text style={s.body}>{summary.completed ? 'All caught up.' : 'Start with one small thing.'}</Text><Text style={s.caption}>{summary.completed ? 'Your completed tasks are saved in your list.' : 'Add a task above, or ask Ankita to help you plan.'}</Text></View>}
            {!!op.error && <Text accessibilityRole="alert" style={s.error}>{op.error}</Text>}
            <Row title="Tasks" subtitle={summary.open ? 'See your full list' : 'Review your tasks'} onPress={() => app.navigate('tasks')} />
          </View>
          <Group><Row title="Work & recovery" subtitle="Check work running on your worker" icon="time-outline" divider onPress={() => app.navigate('work')} /><Row title="Finished outputs" subtitle={`${data.artifacts.length} ready to preview, edit or share`} icon="folder-open-outline" divider onPress={() => app.navigate('outputs')} />{data.desktop.baseUrl ? <Row title="Call reasons" subtitle="Quiet reasons and suggested rules from your computer" icon="notifications-outline" onPress={() => app.openReasonCards()} /> : null}</Group>
        </View>
        <View style={wide ? s.workspaceColumn : s.gap}>
          <Section title="Kept close"><Group><Row title="Memory" subtitle={`${data.memories.length} ${data.memories.length === 1 ? 'memory' : 'memories'} · ${data.memories.filter(item => item.pinned).length} pinned`} icon="sparkles-outline" divider onPress={() => app.navigate('memory')} /><Row title="Library" subtitle={`${data.library.length} saved ${data.library.length === 1 ? 'item' : 'items'}`} icon="documents-outline" onPress={() => app.navigate('library')} /></Group></Section>
          <Section title="Make it yours"><Group><Row title="Tools & permissions" subtitle={data.preferences.toolsEnabled ? 'Review what tools may do' : 'Tools are switched off'} icon="options-outline" divider onPress={() => app.navigate('tools')} /><Row title="Connected apps" subtitle="Optional services through Composio" icon="extension-puzzle-outline" onPress={() => app.navigate('plugins')} /></Group></Section>
          <Text style={s.caption}>Saved on this device.</Text>
        </View>
      </View>
    </ScrollView>
  </View>;
}
export function MemoryScreen() {
  const app = useApp(), t = useTheme(), s = useUI(), op = useChange();
  const [query, setQuery] = useState(''), [editing, setEditing] = useState<Memory | 'new' | null>(null), [text, setText] = useState(''), [pinned, setPinned] = useState(false), [forget, setForget] = useState(false);
  const open = (item: Memory | 'new') => { setEditing(item); setText(item === 'new' ? '' : item.text); setPinned(item === 'new' ? false : item.pinned); setForget(false); op.setError(''); };
  const close = () => { if (!op.working) setEditing(null); };
  const save = () => void op.change(state => editing && editing !== 'new' ? updateMemory(state, editing.id, { text, pinned, ...(text !== editing.text ? { source: { kind: "manual" as const, conversationId: "", messageId: "", quote: text } } : {}) }, clock).state : rememberMemory(state, { text, pinned, category: 'fact', source: { kind: 'manual', conversationId: '', messageId: '', quote: text } }, clock).state, close);
  useRecordEntry('memory', id => { const item = id === 'new' ? 'new' : app.state.assistant.memories.find(memory => memory.id === id); if (item) open(item); });
  const memories = searchMemory(app.state.assistant, query);
  return <View style={s.flex}><Header title="Memory" back={() => app.navigate('assistant')} right={<IconButton name="add" label="Add memory" onPress={() => open('new')} />} /><ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}><MemorySuggestions /><Field label="Search memories" value={query} onChangeText={setQuery} maxLength={L.queryChars} placeholder="A preference, place or person" /><Text style={s.caption}>Pinned facts are included in every chat.</Text>{!memories.length && <View style={s.pageIntro}><Text style={s.title}>{query ? 'No matching memories' : 'Start with one useful detail'}</Text><Button title="Create first memory" secondary onPress={() => open('new')} /></View>}{memories.map(memory => <Pressable key={memory.id} accessibilityRole="button" accessibilityLabel={`Edit ${memory.text}`} onPress={() => open(memory)} style={s.suggestion}><Icon name={memory.pinned ? 'pin' : 'sparkles-outline'} color={t.muted} small /><View style={s.rowCopy}><Text style={s.body}>{memory.text}</Text><Text style={s.tiny}>{memory.pinned ? 'Pinned · ' : ''}{memory.category} · {memory.source.kind === 'manual' ? 'Added by you' : 'From your message'}</Text></View><Icon name="chevron-forward" small color={t.muted} /></Pressable>)}</ScrollView><Editor visible={!!editing} title={editing === 'new' ? 'Add memory' : 'Edit memory'} close={close}><Field label="Memory text" value={text} onChangeText={setText} multiline maxLength={L.memoryChars} style={{ minHeight: METRICS.previewHeight }} /><Row title="Pin in every conversation" subtitle={`Up to ${L.promptPins} facts`} right={<Switch accessibilityLabel="Pin in every conversation" value={pinned} onValueChange={setPinned} trackColor={{ true: t.accent, false: t.elevated }} thumbColor={t.text} />} />{editing && editing !== 'new' && <Text selectable style={s.caption}>Source: {editing.source.quote}</Text>}{!!op.error && <Text accessibilityRole="alert" style={s.error}>{op.error}</Text>}<Button title="Save memory" loading={op.working} disabled={!text.trim()} onPress={save} />{editing && editing !== 'new' && <>{forget ? <><Text style={s.caption}>Forget this fact permanently?</Text><Button title="Confirm forget" loading={op.working} onPress={() => void op.change(state => forgetMemory(state, editing.id), close)} /></> : <Button title="Forget memory" secondary onPress={() => setForget(true)} />}</>}<Button title="Cancel" secondary onPress={close} /></Editor></View>;
}
export function TasksScreen() {
  const app = useApp(), s = useUI(), t = useTheme(), op = useChange(), now = useTaskClock();
  const [editing, setEditing] = useState<Task | 'new' | null>(null), [title, setTitle] = useState(''), [notes, setNotes] = useState(''), [due, setDue] = useState<number | null>(null), [query, setQuery] = useState(''), [filter, setFilter] = useState<'open' | 'done'>('open');
  const open = (item: Task | 'new') => { setEditing(item); setTitle(item === 'new' ? '' : item.title); setNotes(item === 'new' ? '' : item.notes); setDue(item === 'new' ? null : item.dueAt); op.setError(''); };
  const close = () => { if (!op.working) setEditing(null); }, saved = () => setEditing(null);
  useRecordEntry('tasks', id => { const item = id === 'new' ? 'new' : app.state.assistant.tasks.find(task => task.id === id); if (item) open(item); });
  const sections = groupTasks(app.state.assistant.tasks, query, filter, now);
  return <View style={s.flex}>
    <Header title="Tasks" back={() => app.navigate('assistant')} right={<IconButton name="add" label="Add task" onPress={() => open('new')} />} />
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
      <Field label="Search tasks" value={query} onChangeText={setQuery} maxLength={L.queryChars} placeholder="Find something to do" />
      <View style={s.hstack}>{(['open', 'done'] as const).map(value => <Pressable key={value} accessibilityRole="button" accessibilityLabel={value === 'open' ? 'To do' : 'Completed'} accessibilityState={{ selected: filter === value }} style={[s.taskFilter, filter === value && s.taskFilterActive]} onPress={() => setFilter(value)}><Text style={[s.caption, filter === value && { color: t.text }]}>{value === 'open' ? 'To do' : 'Completed'} · {app.state.assistant.tasks.filter(task => task.status === value).length}</Text></Pressable>)}</View>
      {!!op.error && !editing && <Text accessibilityRole="alert" style={s.error}>{op.error}</Text>}
      {!sections.length && <View style={s.pageIntro}><Text style={s.title}>{query.trim() ? 'No matching tasks' : filter === 'open' ? 'A little room to think' : 'Nothing completed yet'}</Text><Text style={s.caption}>{query.trim() ? 'Try another word from the title or notes.' : 'Add a task yourself, or ask Ankita to help organise what comes next.'}</Text>{!query.trim() && <Button title="Create first task" secondary onPress={() => open('new')} />}</View>}
      {sections.map(section => <View key={section.title} style={s.smallGap}><View style={s.taskSectionHeading}><Text style={[s.sectionTitle, section.title === 'Overdue' && { color: t.danger }]}>{section.title}</Text><Text style={s.tiny}>{section.items.length}</Text></View>{section.items.map(task => <View key={task.id} style={s.suggestion}>
        <IconButton name={task.status === 'done' ? 'checkmark-circle' : 'ellipse-outline'} label={`${task.status === 'done' ? 'Reopen' : 'Complete'} ${task.title}`} disabled={op.working} onPress={() => void op.run(() => task.status === 'done' ? app.savePhoneTask({ ...task, status: 'open' }) : app.completePhoneTask(task.id))} />
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${task.title}`} onPress={() => open(task)} style={s.workspaceTaskOpen}><Text style={s.body}>{task.title}</Text>{!!task.notes && <Text numberOfLines={METRICS.lineLimit} style={s.caption}>{task.notes}</Text>}{task.dueAt !== null && <Text style={s.tiny}>{new Date(task.dueAt).toLocaleString()}{task.notificationId ? ' · Reminder set' : ''}</Text>}</Pressable>
      </View>)}</View>)}
    </ScrollView>
    <Editor visible={!!editing} title={editing === 'new' ? 'Add task' : 'Edit task'} close={close}>
      <Field label="Task title" value={title} onChangeText={setTitle} maxLength={L.titleChars} editable={!op.working} />
      <DuePicker value={due} onChange={value => { if (!op.working) setDue(value); }} />
      <Text style={s.caption}>Dates are saved on the task. Set a reminder separately in the native phone app.</Text>
      <Field label="Task notes" value={notes} onChangeText={setNotes} multiline maxLength={L.taskNotesChars} editable={!op.working} style={{ minHeight: METRICS.previewHeight }} />
      {!!op.error && <Text accessibilityRole="alert" style={s.error}>{op.error}</Text>}
      <Button title="Save task" loading={op.working} disabled={!title.trim()} onPress={() => void op.run(() => app.savePhoneTask({ ...(editing && editing !== 'new' ? editing : { status: 'open' as const }), dueAt: due, title, notes }), saved)} />
      {editing && editing !== 'new' && <View style={s.gap}>{phoneReminders.supported && editing.dueAt !== null && editing.status === 'open' && <Button title={editing.notificationId ? 'Cancel reminder' : 'Set phone reminder'} secondary loading={op.working} onPress={() => void op.run(() => editing.notificationId ? app.cancelReminder(editing.id) : app.scheduleReminder(editing.id), saved)} />}<Button title="Delete task" secondary loading={op.working} onPress={() => void op.run(() => app.removePhoneTask(editing.id), saved)} /></View>}
      <Button title="Cancel" secondary disabled={op.working} onPress={close} />
    </Editor>
  </View>;
}
export function LibraryScreen() {
  const app = useApp(), s = useUI(), t = useTheme(), op = useChange();
  const [opening, setOpening] = useState(false), [fileError, setFileError] = useState('');
  const [editing, setEditing] = useState<LibraryItem | 'new' | null>(null), [title, setTitle] = useState(''), [content, setContent] = useState(''), [query, setQuery] = useState('');
  const open = (item: LibraryItem | 'new') => { setEditing(item); setTitle(item === 'new' ? '' : item.title); setContent(item === 'new' ? '' : item.content); setFileError(''); op.setError(''); };
  useRecordEntry('library', id => { const item = id === 'new' ? 'new' : app.state.assistant.library.find(note => note.id === id); if (item) open(item); });
  const [fileIds, setFiles] = useComposerFiles(app.state.activeTeammateId, app.chatId);
  const close = () => setEditing(null), items = app.state.assistant.library.filter(item => `${item.title} ${item.content}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  return <View style={s.flex}><Header title="Library" back={() => app.navigate('assistant')} right={<IconButton name="add" label="New note" onPress={() => open('new')} />} /><ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}><FileImport onImported={item => open(item)} /><Field label="Search library" value={query} onChangeText={setQuery} maxLength={L.queryChars} placeholder="Notes and document text" />{!items.length && <View style={s.pageIntro}><Text style={s.title}>{query ? 'No matches' : 'Make a place for your ideas'}</Text><Button title="Create first note" secondary onPress={() => open('new')} /></View>}<Group>{items.map((item, index) => <Row key={item.id} title={item.title} subtitle={`${item.kind} · ${new Date(item.updatedAt).toLocaleDateString()}`} icon="document-text-outline" divider={index !== items.length - 1} onPress={() => open(item)} />)}</Group></ScrollView><Editor visible={!!editing} title={editing === 'new' ? 'New note' : editing?.title || 'Document'} close={close}><Field label="Note title" value={title} onChangeText={setTitle} maxLength={L.titleChars} editable={editing === 'new' || editing?.kind === 'note'} />{editing && editing !== "new" && editing.asset ? <View style={s.gap}>{editing.asset.mimeType.startsWith("image/") ? <Image accessibilityLabel={editing.title} source={{ uri: `data:${editing.asset.mimeType};base64,${editing.asset.data}` }} style={{ width: "100%", height: METRICS.previewHeight }} resizeMode="contain" /> : <View style={[s.surfaceCard, { gap: SPACING.sm }]}><View style={s.hstack}><Icon name="document-text-outline" color={t.accent} /><Text numberOfLines={1} style={[s.label, s.flex]}>{editing.title}</Text></View><Text style={s.caption}>{editing.asset.mimeType} · {(editing.asset.bytes / 1024).toFixed(0)} KB</Text><Button title="Open document" secondary loading={opening} onPress={() => { setOpening(true); setFileError(""); void shareLibraryAsset(editing).catch(error => setFileError(error instanceof Error ? error.message : "Could not open this document.")).finally(() => setOpening(false)); }} />{!!fileError && <Text accessibilityRole="alert" style={s.error}>{fileError}</Text>}</View>}</View> : <Field label="Note text" value={content} onChangeText={setContent} multiline maxLength={L.documentChars} editable={editing === 'new' || editing?.kind === 'note'} style={{ minHeight: METRICS.previewHeight }} />}{!!op.error && <Text style={s.error}>{op.error}</Text>}{(editing === 'new' || editing?.kind === 'note') && <Button title="Save note" loading={op.working} disabled={!title.trim()} onPress={() => void op.change(state => saveLibraryItem(state, { id: editing && editing !== 'new' ? editing.id : undefined, title, content, kind: 'note' }, clock).state, close)} />}{editing && editing !== 'new' && <View style={s.gap}><Button title="Use in conversation" secondary disabled={fileIds.length >= L.messageFiles} onPress={() => { setFiles([...fileIds, editing.id]); close(); app.navigate("chat"); }} /><Button title="Delete document" secondary loading={op.working} onPress={() => void op.change(state => deleteLibraryItem(state, editing.id), close)} /></View>}<Button title="Cancel" secondary onPress={close} /></Editor></View>;
}
export function ToolsScreen() {
  const app = useApp(), s = useUI(), t = useTheme(), op = useChange(), data = app.state.assistant;
  const [selected, setSelected] = useState<string | null>(null);
  const toolNames = [...LOCAL_TOOLS, ...(data.desktop.enabled ? [N.desktopRun] : []), ...(data.webSearch.kind !== 'none' ? [N.webSearch] : []), ...(phoneReminders.supported ? [N.reminderSchedule, N.reminderCancel] : [])];
  return <View style={s.flex}><Header title="Tools & permissions" back={() => app.navigate('assistant')} /><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}><Group><Row title="Phone tools" subtitle="Let Ankita work with your saved data" right={<Switch accessibilityLabel="Enable phone tools" value={data.preferences.toolsEnabled} onValueChange={toolsEnabled => void op.change(state => ({ ...state, preferences: { ...state.preferences, toolsEnabled } }))} trackColor={{ true: t.accent, false: t.elevated }} thumbColor={t.text} />} /></Group><Text style={s.caption}>Ask first unless you allow or disable a tool.</Text>{!!op.error && <Text style={s.error}>{op.error}</Text>}<ResearchSettings /><Section title="On this phone"><Group>{toolNames.map((name, index) => <Row key={name} title={name.replaceAll('_', ' ')} subtitle={data.toolPolicies[name] || (READ_ONLY.has(name) ? 'allow' : 'ask')} divider={index !== toolNames.length - 1} onPress={() => setSelected(name)} />)}</Group></Section><Group><Row title="Connected apps" subtitle="Optional Composio account and toolkits" icon="extension-puzzle-outline" onPress={() => app.navigate('plugins')} /></Group></ScrollView><Editor visible={!!selected} title={selected?.replaceAll('_', ' ') || 'Permission'} close={() => setSelected(null)}>{TOOL_POLICIES.map(policy => <Button key={policy} title={policy === 'ask' ? 'Ask every time' : policy === 'allow' ? 'Always allow' : 'Disable this tool'} secondary={policy !== (selected && data.toolPolicies[selected])} loading={op.working} onPress={() => void op.change(state => ({ ...state, toolPolicies: { ...state.toolPolicies, [selected!]: policy as ToolPolicy } }), () => setSelected(null))} />)}{!!op.error && <Text style={s.error}>{op.error}</Text>}</Editor></View>;
}
