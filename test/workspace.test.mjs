import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../src/core/state.ts';
import { findWorkspace, groupTasks, summarizeTasks, WORKSPACE_LIMITS } from '../src/core/workspace.ts';

const now = new Date(2026, 10, 5, 12).getTime();
const task = (id, dueAt, status = 'open') => ({ id, title: id, notes: '', dueAt, status, notificationId: null, createdAt: now, updatedAt: now });

test('task sections use local day boundaries and keep completed tasks separate', () => {
  const today = new Date(now); today.setHours(23, 59, 59, 999);
  const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(0, 0, 0, 0);
  const tasks = [task('undated', null), task('later', tomorrow.getTime()), task('today', today.getTime()), task('overdue', now - 1), task('done', now - 1, 'done')];
  assert.deepEqual(groupTasks(tasks, '', 'open', now).map(section => [section.title, section.items.map(item => item.id)]), [['Overdue', ['overdue']], ['Today', ['today']], ['Upcoming', ['later']], ['No date', ['undated']]]);
  assert.deepEqual(groupTasks(tasks, '', 'done', now).flatMap(section => section.items.map(item => item.id)), ['done']);
  assert.deepEqual(groupTasks(tasks, 'no match', 'open', now), []);
  assert.deepEqual(tasks.map(item => item.id), ['undated', 'later', 'today', 'overdue', 'done']);
});

test('task overview counts real records and previews earliest unfinished work', () => {
  const tasks = [task('later', now + 86_400_000), task('no date', null), task('next', now + 1), task('late', now - 1), task('done', null, 'done')];
  const result = summarizeTasks(tasks, now);
  assert.equal(result.open, 4);
  assert.equal(result.completed, 1);
  assert.equal(result.overdue, 1);
  assert.equal(result.today, 1);
  assert.deepEqual(result.next.map(item => item.id), ['late', 'next', 'later']);
  assert.deepEqual(summarizeTasks([], now), { open: 0, completed: 0, overdue: 0, today: 0, next: [] });
});

test('empty search shows a small set of useful actions, without exposing saved content', () => {
  const state = initialState();
  state.assistant.memories = [{ text: 'Private fact', id: 'memory', updatedAt: now }];
  const groups = findWorkspace(state, '');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].title, 'Quick actions');
  assert.equal(groups[0].items.length, WORKSPACE_LIMITS.shortcuts);
  assert.ok(groups[0].items.every(item => item.target.kind === 'screen' || item.target.kind === 'record' || item.target.kind === 'new-chat'));
  assert.ok(!JSON.stringify(groups).includes('Private fact'));
});

test('local search finds saved content, tolerates accents, and opens exact records', () => {
  const state = initialState();
  state.conversations = [{ id: 'chat', title: 'Trip', updatedAt: now, messages: [{ content: 'Meet at the café tomorrow' }] }];
  state.assistant.tasks = [{ ...task('task', null), title: 'Book café table' }];
  state.assistant.library = [{ id: 'note', title: 'Lunch ideas', content: 'A quiet cafe', kind: 'note', updatedAt: now }];
  state.assistant.memories = [{ id: 'memory', text: 'I like café lunches', updatedAt: now }];
  const groups = findWorkspace(state, '  cafe  ');
  assert.deepEqual(groups.map(group => group.title), ['Conversations', 'Tasks', 'Library', 'Memory']);
  assert.deepEqual(groups.flatMap(group => group.items.map(item => item.target)), [{ kind: 'conversation', id: 'chat' }, { kind: 'record', screen: 'tasks', id: 'task' }, { kind: 'record', screen: 'library', id: 'note' }, { kind: 'record', screen: 'memory', id: 'memory' }]);
  assert.equal(findWorkspace(state, 'quiet cafe')[0].items[0].id, 'library:note');
});

test('search ranks title matches and recent records, caps results and previews', () => {
  const state = initialState();
  state.assistant.library = Array.from({ length: WORKSPACE_LIMITS.resultsPerGroup + 2 }, (_, index) => ({ id: String(index), title: index ? 'Needle note' : 'Different title', content: 'needle ' + 'x'.repeat(1000), kind: 'note', updatedAt: now + index }));
  const group = findWorkspace(state, 'needle')[0];
  assert.equal(group.total, state.assistant.library.length);
  assert.equal(group.items.length, WORKSPACE_LIMITS.resultsPerGroup);
  assert.equal(group.items[0].id, `library:${state.assistant.library.length - 1}`);
  assert.ok(group.items.every(item => item.detail.length <= WORKSPACE_LIMITS.previewChars + 1));
  assert.equal(findWorkspace(state, 'absolutely absent').length, 0);
});

test('search never indexes provider secrets, tool arguments, or binary assets', () => {
  const state = initialState();
  state.providers = [{ id: 'private', name: 'PrivateEndpointNeedle', baseUrl: 'https://SecretEndpointNeedle.invalid' }];
  state.conversations = [{ id: 'chat', title: 'Ordinary chat', updatedAt: now, messages: [{ content: 'Hello', tools: [{ arguments: 'PrivateToolNeedle' }] }] }];
  state.assistant.library = [{ id: 'file', title: 'Photo', content: '', kind: 'file', updatedAt: now, asset: { data: 'PrivateBinaryNeedle' } }];
  for (const query of ['PrivateEndpointNeedle', 'SecretEndpointNeedle', 'PrivateToolNeedle', 'PrivateBinaryNeedle']) assert.deepEqual(findWorkspace(state, query), []);
});
