import test from 'node:test';
import assert from 'node:assert/strict';
import { guestDate, guestFields, guestThreads, guestTimeline, maxPhoto, maxText, type GuestEntry } from '../src/lib/guestbook';

function entry(id: string, createdAt: string): GuestEntry {
  return {id, createdAt, ...guestFields('preview', {text: '안녕'})};
}

test('a guestbook comment needs no title or date, preserves line breaks and accepts photo-only posts', () => {
  const fields = guestFields('me', {text:' 안녕\n좋은 밤! ', replyTo:'original', bookId:'book'});
  assert.equal(fields.text, '안녕\n좋은 밤!');
  assert.equal(fields.authorId, 'me');
  assert.equal(fields.bookId,'book');
  assert.equal(fields.replyTo,'original');
  assert.equal(guestFields('me', {text:'',photo:'data:image/jpeg;base64,/9j/2Q=='}).hasPhoto, true);
  assert.throws(() => guestFields('me', {text:'  \n ',bookId:'book'}));
  assert.throws(() => guestFields('', {text:'안녕'}));
  assert.throws(() => guestFields('me', {text:'a'.repeat(maxText+1)}));
  assert.throws(() => guestFields('me', {text:'',photo:'https://example.org/file.png'}));
  assert.throws(() => guestFields('me', {text:'',photo:'data:image/jpeg;base64,' + 'a'.repeat(maxPhoto)}));
});

test('newest first and only the selected Korean day, including replies written after midnight', () => {
  const prior = entry('previous','2026-12-24T14:59:59.999Z');
  const first = {...entry('reply','2026-12-24T15:00:00Z'), replyTo:prior.id};
  const latest = entry('second','2026-12-25T14:59:59Z');
  const data = guestTimeline([first, prior, latest, {...entry('hidden','2026-12-25T15:00:00Z'), hidden:true},entry('bad','invalid')]);
  assert.deepEqual(data.entries.map(e=>e.id), ['second','reply','previous']);
  assert.deepEqual([...data.days.keys()], ['2026-12-25','2026-12-24']);
  assert.deepEqual(data.days.get('2026-12-25'), [latest,first]);
  assert.deepEqual(data.days.get('2026-12-24'), [prior]);
  assert.equal(data.days.has('2026-12-26'), false);
  assert.equal(guestDate('2026-12-25'), '12월 25일 금요일');
});

test('hiding the only entry removes the calendar marker', () => {
  const post = entry('one', '2026-12-25T01:00:00Z');
  assert.equal(guestTimeline([post]).days.size,1);
  assert.equal(guestTimeline([{...post,hidden:true}]).days.size,0);
});

test('replies stay below their original in writing order without moving it above newer originals', () => {
  const first = entry('first', '2026-12-23T11:00:00Z');
  const next = entry('next', '2026-12-23T12:00:00Z');
  const a = {...entry('a','2026-12-23T13:00:00Z'), replyTo:first.id};
  const b = {...entry('b','2026-12-23T15:00:00Z'), replyTo:first.id};
  const {entries, days} = guestTimeline([first, next, a, b]);
  assert.deepEqual(guestThreads(entries), [{root:next,replies:[]},{root:first,replies:[a,b]}]);
  assert.deepEqual(guestThreads(days.get('2026-12-24')!), [{root:b,replies:[]}]);
  assert.deepEqual(guestThreads(days.get('2026-12-23')!), [{root:next,replies:[]},{root:first,replies:[a]}]);
});
