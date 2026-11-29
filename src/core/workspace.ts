import type { AppState } from './state.ts';
import type { Screen } from './AppContext';
import type { Task } from '../assistant/types.ts';

export const WORKSPACE_LIMITS = { shortcuts: 6, resultsPerGroup: 5, previewChars: 110, nextTasks: 3, clockMs: 60_000 } as const; // Counts, characters and milliseconds: keep phone previews small and due labels current.
export type RecordScreen = 'tasks' | 'library' | 'memory';
export type RecordTarget = { screen: RecordScreen; id: string };
export type WorkspaceTarget = { kind: 'new-chat' } | { kind: 'screen'; screen: Screen } | { kind: 'conversation'; id: string } | ({ kind: 'record' } & RecordTarget) | { kind: 'output'; id: string };
export type WorkspaceHit = { id: string; title: string; detail: string; target: WorkspaceTarget };
export type WorkspaceGroup = { title: string; items: WorkspaceHit[]; total: number };
const ACTIONS: (WorkspaceHit & { keywords: string })[] = [
  { id: 'new-chat', title: 'New conversation', detail: 'Start with a fresh page', keywords: 'chat message', target: { kind: 'new-chat' } },
  { id: 'assistant', title: 'Your workspace', detail: 'Tasks, memory and things you saved', keywords: 'assistant day overview', target: { kind: 'screen', screen: 'assistant' } },
  { id: 'new-task', title: 'Add a task', detail: 'Capture something to do', keywords: 'todo reminder create', target: { kind: 'record', screen: 'tasks', id: 'new' } },
  { id: 'new-note', title: 'Write a note', detail: 'Keep an idea for later', keywords: 'library document create', target: { kind: 'record', screen: 'library', id: 'new' } },
  { id: 'outputs', title: 'Finished outputs', detail: 'Preview, edit and share your files', keywords: 'artifacts saved download', target: { kind: 'screen', screen: 'outputs' } },
  { id: 'updates', title: 'App updates', detail: 'See if a newer version is available', keywords: 'version upgrade check', target: { kind: 'screen', screen: 'updates' } },
  { id: 'memory', title: 'Remember a detail', detail: 'Add a fact you want Ankita to remember', keywords: 'memory preference create', target: { kind: 'record', screen: 'memory', id: 'new' } },
  { id: 'tasks', title: 'Tasks', detail: 'Review everything on your list', keywords: 'todo completed due', target: { kind: 'screen', screen: 'tasks' } },
  { id: 'library', title: 'Library', detail: 'Your saved notes and documents', keywords: 'files import', target: { kind: 'screen', screen: 'library' } },
  { id: 'providers', title: 'AI providers', detail: 'Connect or change your AI provider', keywords: 'model connection', target: { kind: 'screen', screen: 'providers' } },
  { id: 'work', title: 'Work & recovery', detail: 'Review work on your paired worker', keywords: 'background jobs status', target: { kind: 'screen', screen: 'work' } },
  { id: 'teammates', title: 'Teammates', detail: 'Choose who you work with', keywords: 'roles instructions', target: { kind: 'screen', screen: 'teammates' } },
  { id: 'appearance', title: 'Appearance', detail: 'Theme, accent and larger text', keywords: 'dark light display', target: { kind: 'screen', screen: 'appearance' } },
  { id: 'settings', title: 'Settings', detail: 'Make Ankita your own', keywords: 'preferences privacy', target: { kind: 'screen', screen: 'settings' } },
  { id: 'whatsNew', title: 'What’s new', detail: 'Explore the latest improvements', keywords: 'release changes history', target: { kind: 'screen', screen: 'whatsNew' } },
];
const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const preview = (text: string) => { const value = text.replace(/\s+/g, ' ').trim(); return value.length > WORKSPACE_LIMITS.previewChars ? value.slice(0, WORKSPACE_LIMITS.previewChars) + '…' : value; };

export function findWorkspace(state: AppState, query: string): WorkspaceGroup[] {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [{ title: 'Quick actions', items: ACTIONS.slice(0, WORKSPACE_LIMITS.shortcuts), total: WORKSPACE_LIMITS.shortcuts }];
  const groups: WorkspaceGroup[] = [];
  const add = (title: string, candidates: (WorkspaceHit & { text: string; updatedAt: number })[]) => {
    const matches = candidates.map(item => ({ item, title: normalize(item.title), text: normalize(item.title + ' ' + item.text) })).filter(item => words.every(word => item.text.includes(word)));
    matches.sort((a, b) => Number(words.every(word => b.title.includes(word))) - Number(words.every(word => a.title.includes(word))) || b.item.updatedAt - a.item.updatedAt);
    if (matches.length) groups.push({ title, total: matches.length, items: matches.slice(0, WORKSPACE_LIMITS.resultsPerGroup).map(({ item }) => ({ id: item.id, title: item.title, detail: preview(item.detail), target: item.target })) });
  };
  add('Quick actions', ACTIONS.map(item => ({ ...item, text: item.detail + ' ' + item.keywords, updatedAt: 0 })));
  add('Conversations', state.conversations.map(chat => ({ id: `chat:${chat.id}`, title: chat.title, text: chat.messages.map(message => message.content).join(' '), detail: chat.messages.find(message => words.some(word => normalize(message.content).includes(word)))?.content || chat.messages.at(-1)?.content || 'Conversation', updatedAt: chat.updatedAt, target: { kind: 'conversation', id: chat.id } })));
  add('Tasks', state.assistant.tasks.map(task => ({ id: `task:${task.id}`, title: task.title, text: task.notes, detail: `${task.status === 'done' ? 'Completed' : 'To do'}${task.notes ? ' · ' + task.notes : ''}`, updatedAt: task.updatedAt, target: { kind: 'record', screen: 'tasks', id: task.id } })));
  add('Library', state.assistant.library.map(item => ({ id: `library:${item.id}`, title: item.title, text: item.content, detail: item.content || (item.kind === 'note' ? 'Note' : 'Saved document'), updatedAt: item.updatedAt, target: { kind: 'record', screen: 'library', id: item.id } })));
  add('Memory', state.assistant.memories.map(item => ({ id: `memory:${item.id}`, title: item.text, text: '', detail: item.pinned ? 'Pinned memory' : 'Saved memory', updatedAt: item.updatedAt, target: { kind: 'record', screen: 'memory', id: item.id } })));
  add('Finished outputs', state.assistant.artifacts.map(item => ({ id: `output:${item.id}`, title: item.title, text: item.content, detail: item.kind, updatedAt: item.updatedAt, target: { kind: 'output', id: item.id } })));
  return groups;
}

const dueOrder = (a: Task, b: Task) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity) || b.updatedAt - a.updatedAt;
export function groupTasks(tasks: Task[], query: string, status: Task['status'], now: number) {
  const end = new Date(now); end.setHours(24, 0, 0, 0);
  const filtered = tasks.filter(task => task.status === status && normalize(task.title + ' ' + task.notes).includes(normalize(query.trim())));
  if (status === 'done') return filtered.length ? [{ title: 'Completed', items: filtered.sort((a, b) => b.updatedAt - a.updatedAt) }] : [];
  const sections = [
    { title: 'Overdue', items: filtered.filter(task => task.dueAt !== null && task.dueAt < now) },
    { title: 'Today', items: filtered.filter(task => task.dueAt !== null && task.dueAt >= now && task.dueAt < end.getTime()) },
    { title: 'Upcoming', items: filtered.filter(task => task.dueAt !== null && task.dueAt >= end.getTime()) },
    { title: 'No date', items: filtered.filter(task => task.dueAt === null) },
  ];
  return sections.filter(section => section.items.length).map(section => ({ ...section, items: section.items.sort(dueOrder) }));
}
export function summarizeTasks(tasks: Task[], now: number) {
  const groups = groupTasks(tasks, '', 'open', now), open = tasks.filter(task => task.status === 'open');
  return { open: open.length, completed: tasks.length - open.length, overdue: groups.find(group => group.title === 'Overdue')?.items.length || 0, today: groups.find(group => group.title === 'Today')?.items.length || 0, next: open.sort(dueOrder).slice(0, WORKSPACE_LIMITS.nextTasks) };
}
