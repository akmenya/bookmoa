import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarEntries, koreaDay, monthShift, monthWeeks, weekLines } from '../src/lib/readingCalendar';
import { sampleAccent } from '../src/lib/coverAccent';
import { bindingFor } from '../src/lib/readingShelf';
import type { Book } from '../src/types';

const book: Book = {id: 'id', title: '책', author: '저자', spaceId: 'test', status: 'completed',
  startedAt: '2026-06-14', completedAt: '2026-07-03', createdAt: '2026-05-01'};

test('weeks begin on Monday, including leap days, six-week months and year changes', () => {
  assert.equal(monthWeeks('2026-07')[0][0], '2026-06-29');
  assert.equal(monthWeeks('2026-07').at(-1)?.at(-1), '2026-08-02');
  assert.ok(monthWeeks('2024-02').flat().includes('2024-02-29'));
  assert.equal(monthWeeks('2026-03').length, 6);
  assert.equal(monthShift('2026-01', -1), '2025-12');
  assert.equal(monthShift('2026-12', 1), '2027-01');
});

test('only actual completion dates in Korea are included, even across midnight', () => {
  assert.equal(koreaDay('2026-12-31T15:00:00Z'), '2027-01-01');
  assert.deepEqual(calendarEntries([{...book, deletedAt: '2026-08-01'}, {...book, status: 'reading'},
    {...book,completedAt: undefined}, {...book, completedAt: 'invalid'}]), []);
  const entries = calendarEntries([book, {...book, id:'other', startedAt:undefined}]);
  assert.equal(entries.length, 2);
  assert.equal(entries[1].start, entries[1].end);
  assert.deepEqual(weekLines(monthWeeks('2026-07')[0], entries).map(({from,to})=> [from,to]), [[0,4.5]]);
});

test('a second overlapping book uses a different line', () => {
  const entries = calendarEntries([book, {...book, id:'other', startedAt:'2026-07-01'}]);
  assert.deepEqual(weekLines(monthWeeks('2026-07')[0], entries).map(l=>l.lane), [0,1]);
});

test('marker picks out the printed accent without sampling paper, shadows or transparent pixels', () => {
  const neutral = [255, 255, 255, 255, 18, 20, 20, 255, 0, 255, 0, 0];
  assert.equal(sampleAccent(new Uint8ClampedArray(neutral)), undefined);
  const pixels = new Uint8ClampedArray([...neutral, 224, 40, 43, 255, 180, 74, 70, 255, 70, 80, 172, 255]);
  assert.equal(sampleAccent(pixels), 'hsl(0 75% 55%)');
});

test('jacket accents follow the edition and distinguish consecutive reads', () => {
  const apple = bindingFor({...book, isbn:'9788936439743'});
  assert.equal(apple.hasCoverAccent, true);
  assert.equal(apple.accent, bindingFor({...book, isbn:'978-89-3643-974-3', title:'혼모노'}).accent);
  assert.notEqual(apple.accent, bindingFor({...book, isbn:'9788934939603'}).accent);
  assert.equal(bindingFor(book).hasCoverAccent, false);
});
