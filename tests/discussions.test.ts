import test from 'node:test';
import assert from 'node:assert/strict';
import { discussionThought, legacyThoughts, updateDiscussion } from '../src/lib/discussions';
import type { StoredBookDiscussion, TimelineEntry } from '../src/lib/discussions';

const mina = { uid: 'mina-uid', nickname: '민아' };
const sungmo = { uid: 'sungmo-uid', nickname: '성모' };
const members = [mina, sungmo];
const now = '2026-12-09T12:00:00Z';
const reflection = (id: string, content: string, author = '성모'): TimelineEntry => ({ id, content, author, title: '사유', date: now, createdAt: now });

test('partner text stays with the same account when viewers switch or nicknames change', () => {
  const data = updateDiscussion(null, 'book', sungmo, members, { kind: 'thought', content: '성모의 글' }, now);
  assert.equal(discussionThought(data, mina.uid, members), '');
  assert.equal(discussionThought(data, sungmo.uid, [...members].reverse()), '성모의 글');
  assert.equal(discussionThought(data, sungmo.uid, [mina, { ...sungmo, nickname: '새 이름' }]), '성모의 글');
});

test('alternating writes preserve the partner, reflections, summary and unknown document fields', () => {
  const original = { reflections: [reflection('old', '기존 연대표')], sharedSummary: '함께 나눈 생각', content: '이전 원문', otherMetadata: 'preserve' };
  const first = updateDiscussion(original, 'book', sungmo, members, { kind: 'thought', content: '성모의 글' }, now);
  const second = updateDiscussion(first, 'book', mina, members, { kind: 'thought', content: '민아의 글', summary: '새 요약' }, now);
  const edited = updateDiscussion(second, 'book', sungmo, members, { kind: 'thought', content: '성모 수정' }, now);
  assert.equal(discussionThought(edited, mina.uid, members), '민아의 글');
  assert.equal(discussionThought(edited, sungmo.uid, members), '성모 수정');
  assert.deepEqual(edited.reflections, original.reflections);
  assert.equal(edited.sharedSummary, '새 요약');
  assert.equal((edited as typeof edited & { otherMetadata: string }).otherMetadata, 'preserve');
  assert.equal(edited.content, original.content);
  assert.equal(first.updatedBy, sungmo.uid);
  assert.equal(original.sharedSummary, '함께 나눈 생각');
});

test('legacy CurrentBook text is attributed by the recorded writer, independently of the viewer', () => {
  const legacy = { user1Thought: '성모의 글', content: '성모의 글', updatedBy: '성모', user2Thought: '파트너의 기록을 기다리는 중입니다.' };
  assert.equal(discussionThought(legacy, mina.uid, members), '');
  assert.equal(discussionThought(legacy, sungmo.uid, members), '성모의 글');
  const next = updateDiscussion(legacy, 'book', mina, members, { kind: 'thought', content: '민아 새 글' }, now);
  assert.equal(discussionThought(next, sungmo.uid, members), '성모의 글');
  assert.equal(next.legacyThoughtOwners?.user1Thought, sungmo.uid);
  assert.equal(legacyThoughts(next, members).length, 1);
});

test('legacy reflection evidence recovers the author without assuming a member order', () => {
  const legacy = { user1Thought: '첫 사유', reflections: [reflection('first', '첫 사유')] };
  assert.equal(discussionThought(legacy, sungmo.uid, members), '첫 사유');
  assert.equal(discussionThought(legacy, mina.uid, members), '');
});

test('unknown legacy text remains unassigned and is preserved when either member writes', () => {
  const legacy = { user1Thought: '작성자를 알 수 없는 글', updatedBy: '민아', content: '다른 글' };
  for (const member of members) assert.equal(discussionThought(legacy, member.uid, members), '');
  const next = updateDiscussion(legacy, 'book', mina, members, { kind: 'thought', content: '새 글' }, now);
  assert.equal(next.user1Thought, legacy.user1Thought);
  assert.equal(legacyThoughts(next, members)[0].ownerUid, undefined);
});

test('conflicting evidence and duplicate nicknames do not guess ownership', () => {
  const legacy = { user1Thought: '같은 글', content: '같은 글', updatedBy: '민아', reflections: [reflection('other', '같은 글')] };
  assert.equal(legacyThoughts(legacy, members)[0].ownerUid, undefined);
  assert.equal(legacyThoughts({ user1Thought: '글', content: '글', updatedBy: '민아' }, [mina, { ...sungmo, nickname: '민아' }])[0].ownerUid, undefined);
});

test('explicit legacy assignment works once and rejects stale, conflicting or non-member assignments', () => {
  const legacy = { user1Thought: '예전 글', user2Thought: '두 번째 글' };
  const assignment = { kind: 'assignLegacy' as const, slot: 'user1Thought' as const, content: '예전 글', ownerUid: sungmo.uid };
  const next = updateDiscussion(legacy, 'book', mina, members, assignment, now);
  assert.equal(discussionThought(next, sungmo.uid, members), '예전 글');
  assert.equal(discussionThought(next, mina.uid, members), '');
  assert.equal(next.user2Thought, '두 번째 글');
  assert.throws(() => updateDiscussion(next, 'book', mina, members, assignment, now), /변경/);
  assert.throws(() => updateDiscussion({ user1Thought: '변경된 글' }, 'book', mina, members, assignment, now), /변경/);
  assert.throws(() => updateDiscussion(legacy, 'book', mina, members, { ...assignment, ownerUid: 'outsider' }, now), /작성자/);
  const occupied = updateDiscussion(legacy, 'book', sungmo, members, { kind: 'thought', content: '다른 새 글' }, now);
  assert.throws(() => updateDiscussion(occupied, 'book', mina, members, assignment, now), /이미 작성된 글/);
});

test('an intentionally cleared thought does not fall back to stale legacy text', () => {
  const legacy = { user1Thought: '예전 글', content: '예전 글', updatedBy: '성모' };
  const next = updateDiscussion(legacy, 'book', sungmo, members, { kind: 'thought', content: '' }, now);
  assert.equal(discussionThought(next, sungmo.uid, members), '');
  assert.equal(next.user1Thought, '예전 글');
});

test('explicit author confirmation overrides a legacy editor-name inference without duplicating the text', () => {
  const legacy = { user1Thought: '성모가 쓴 원문', content: '성모가 쓴 원문', updatedBy: '민아' };
  const next = updateDiscussion(legacy, 'book', mina, members, { kind: 'assignLegacy', slot: 'user1Thought', content: legacy.user1Thought, ownerUid: sungmo.uid }, now);
  assert.equal(discussionThought(next, mina.uid, members), '');
  assert.equal(discussionThought(next, sungmo.uid, members), legacy.user1Thought);
  assert.equal(next.thoughtsByUid?.[sungmo.uid].content, legacy.user1Thought);
  assert.equal(next.user1Thought, legacy.user1Thought);
});

test('memos never populate a personal thought or replace existing thoughts and preserve author UID', () => {
  let data: StoredBookDiscussion | null = updateDiscussion(null, 'book', mina, members, { kind: 'thought', content: '기존 글' }, now);
  data = updateDiscussion(data, 'book', sungmo, members, { kind: 'reflection', entry: reflection('one', '성모 첫 글') }, now);
  data = updateDiscussion(data, 'book', mina, members, { kind: 'reflection', entry: reflection('two', '민아 첫 글', '민아') }, now);
  data = updateDiscussion(data, 'book', sungmo, members, { kind: 'reflection', entry: reflection('three', '추가 글') }, now);
  assert.equal(discussionThought(data, sungmo.uid, members), '');
  assert.equal(discussionThought(data, mina.uid, members), '기존 글');
  assert.deepEqual(data.reflections?.map(item => [item.id, item.authorUid]), [['one', sungmo.uid], ['two', mina.uid], ['three', sungmo.uid]]);
});
