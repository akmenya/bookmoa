import test from 'node:test';
import assert from 'node:assert/strict';
import { periodChanges, periodDraft, periodError } from '../src/lib/readingPeriod';
import { calendarEntries, currentEntries, koreaDay } from '../src/lib/readingCalendar';
import { control, nodes, textOf, uiHarness } from './uiHarness';
import type { Book } from '../src/types';

const book: Book = { id:'book', spaceId:'space', title:'책', author:'저자', status:'completed',
  createdAt:'2025-12-30', startedAt:'2025-12-31T15:05:00Z', completedAt:'2026-01-02T16:07:00Z' };
const field = (tree: any, name: string) => nodes(tree).find(item=>item.props?.['aria-label'] === name);
const change = (value: string) => ({target:{value}});

test('Korean date boundaries, unchanged timestamps and actual calendar range', () => {
  const dates = periodDraft(book);
  assert.equal(dates.start,'2026-01-01');
  assert.equal(dates.finish,'2026-01-03');
  const edited = {...book, ...periodChanges(book,{...dates,start:'2025-12-29'})};
  assert.equal(edited.completedAt,book.completedAt);
  assert.deepEqual(calendarEntries([edited]),[{book:edited,start:'2025-12-29',end:'2026-01-03'}]);
  const reading = {...edited, status:'reading' as const, targetAt:'2026-02-10',completedAt:undefined};
  assert.deepEqual(calendarEntries([reading]),[]);
  assert.deepEqual(currentEntries([reading], '2026-01-02'),[{book:reading,start:'2025-12-29',end:'2026-01-02'}]);
});

test('same-day and missing historical dates work, reversed and future actual dates fail', () => {
  const dates = periodDraft(book);
  const check = (changes: Partial<typeof dates>) => periodError({...dates,...changes},'2026-01-03');
  assert.equal(check({start:dates.finish}),'');
  assert.equal(check({start:'',finish:''}),'');
  assert.ok(check({finish:'2025-12-31'}));
  assert.ok(check({finish:'2026-01-04'}));
  assert.ok(check({status:'reading',target:'2025-12-01'}));
  assert.equal(check({status:'reading',target:'2026-05-01'}),'');
});

test('current book allows editing start and target while preserving saved reviews', async t => {
  const h = await uiHarness('src/pages/CurrentBook.tsx'); t.after(h.cleanup);
  h.f.books = [{...book,status:'reading',completedAt:undefined}];
  h.f.dataOverrides.updateBook = async (id: string, updates: Partial<Book>) => h.f.writes.push({id,updates});
  const render = () => h.render(h.Component);
  render(); h.flushEffects();
  const saved = {reviews:[{id:'one',day:'2026-01-01',range:'1장',notes:{mina:{content:'토론 기록',updatedAt:'2026-01-01'}}}]};
  h.emit('spaces/space/discussions/'+book.id,saved);
  const tree = render();
  control(tree,'button','기간 편집').props.onClick();
  field(render(),'시작일').props.onChange(change('2026-02-01'));
  field(render(),'완독 목표일').props.onChange(change('2026-01-01'));
  assert.ok(control(render(),'button','저장').props.disabled);
  field(render(),'완독 목표일').props.onChange(change('2026-02-04'));
  assert.match(textOf(render()), /총 4일/);
  await control(render(),'button','저장').props.onClick();
  assert.equal(h.f.writes.length,1);
  assert.equal(koreaDay(h.f.writes[0].updates.startedAt),'2026-02-01');
  assert.equal(koreaDay(h.f.writes[0].updates.targetAt),'2026-02-04');
  assert.deepEqual(nodes(render()).find(item=>item.props?.reviews).props.reviews,saved.reviews);
});

test('detail editor changes both dates and blocks an invalid range before writing', async t => {
  const h = await uiHarness('src/pages/BookDetail.tsx'); t.after(h.cleanup);
  h.f.books = [book];
  h.f.dataOverrides.updateBook = async (_: string, updates: Partial<Book>) => h.f.writes.push(updates);
  const render = () => h.render(h.Component);
  render(); h.flushEffects();
  control(render(),'button','상태 및 기간 편집').props.onClick();
  field(render(),'시작일').props.onChange(change('2026-01-08'));
  await control(render(),'button','저장').props.onClick();
  assert.equal(h.f.writes.length,0);
  field(render(),'완독일').props.onChange(change('2026-01-10'));
  await control(render(),'button','저장').props.onClick();
  assert.equal(koreaDay(h.f.writes[0].startedAt),'2026-01-08');
  assert.equal(koreaDay(h.f.writes[0].completedAt),'2026-01-10');
});
