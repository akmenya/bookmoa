import test from 'node:test';
import assert from 'node:assert/strict';
import { uiHarness } from './uiHarness';

const base = {spaceId:'space',title:'책',author:'저자',status:'planned',createdAt:'2026-01-01'};
const path = (id: string) => `spaces/space/books/${id}`;
const statePath = 'spaces/space/flow/libraryState';
async function fixture(t: any) {
  const h = await uiHarness('src/lib/bookMutations.ts', 'saveBookChange');
  t.after(h.cleanup);
  for (const id of ['A','B','C']) h.f.docReads.set(path(id),{...base,id,status:id==='A'?'reading':'planned'});
  h.f.docReads.set(statePath,{currentBookId:'A'});
  return h;
}
const active = (h: any) => [...h.f.docReads.entries()].filter(([key,book]: any)=>key.startsWith('spaces/space/books/') && book.status==='reading' && !book.deletedAt).map(([key]: any)=>key);

test('two concurrent current-book selections retry and leave one current book', async t => {
  const h = await fixture(t);
  await Promise.all([h.Component('space','B',{kind:'update',updates:{status:'reading'}}),h.Component('space','C',{kind:'update',updates:{status:'reading'}})]);
  assert.ok(h.f.transactionAttempts>2);
  assert.equal(active(h).length,1);
  assert.equal(active(h)[0],path(h.f.docReads.get(statePath).currentBookId));
  assert.equal(h.f.docReads.get(path('A')).status,'planned');
});

test('selecting a book repairs legacy duplicate current books and preserves their content', async t => {
  const h = await fixture(t);
  h.f.docReads.set(path('B'),{...base,id:'B',status:'reading',description:'残す本文'});
  await h.Component('space','C',{kind:'update',updates:{status:'reading'}});
  assert.deepEqual(active(h),[path('C')]);
  assert.equal(h.f.docReads.get(path('B')).description,'残す本文');
});

test('clearing a completion date removes it from storage; returning to reading also starts reading', async t => {
  const h = await fixture(t);
  h.f.docReads.set(path('B'),{...base,id:'B',status:'completed',completedAt:'2026-05-01T00:00:00Z'});
  await h.Component('space','B',{kind:'update',updates:{status:'completed',completedAt:undefined}});
  assert.equal(Object.hasOwn(h.f.docReads.get(path('B')),'completedAt'),false);
  h.f.docReads.set(path('B'),{...h.f.docReads.get(path('B')),completedAt:'2026-05-01T00:00:00Z'});
  await h.Component('space','B',{kind:'update',updates:{status:'reading'}});
  assert.equal(Object.hasOwn(h.f.docReads.get(path('B')),'completedAt'),false);
  assert.ok(h.f.docReads.get(path('B')).startedAt);
  assert.deepEqual(active(h),[path('B')]);
});

test('restoring a formerly reading book preserves the current book and its own completion history', async t => {
  const h = await fixture(t);
  h.f.docReads.set(path('B'),{...base,id:'B',status:'reading',deletedAt:'2026-12-01'});
  await h.Component('space','B',{kind:'restore'});
  assert.equal(h.f.docReads.get(path('B')).status,'planned');
  assert.equal(Object.hasOwn(h.f.docReads.get(path('B')),'deletedAt'),false);
  assert.deepEqual(active(h),[path('A')]);
  h.f.docReads.set(path('C'),{...base,id:'C',status:'completed',completedAt:'2026-05-01',deletedAt:'2026-12-01'});
  await h.Component('space','C',{kind:'restore'});
  assert.equal(h.f.docReads.get(path('C')).completedAt,'2026-05-01');
});

test('completing or deleting the current book clears the selection; creating a reading book uses the same rule', async t => {
  const h = await fixture(t);
  await h.Component('space','A',{kind:'update',updates:{status:'completed',completedAt:'2026-12-10'}});
  assert.equal(h.f.docReads.get(statePath).currentBookId,null);
  await h.Component('space','new',{kind:'create',book:{...base,id:'new',status:'reading'}});
  assert.deepEqual(active(h),[path('new')]);
  await h.Component('space','new',{kind:'remove'});
  assert.equal(h.f.docReads.has(path('new')),false);
  assert.equal(h.f.docReads.get(statePath).currentBookId,null);
});

test('rejected mutations leave data unchanged and propagate errors to every caller', async t => {
  const h = await fixture(t); h.f.failWrite=true;
  for (const change of [{kind:'update',updates:{status:'completed'}},{kind:'restore'},{kind:'remove'}]) {
    await assert.rejects(h.Component('space','A',change),/mock write rejected/);
  }
  assert.deepEqual(active(h),[path('A')]);
  assert.equal(h.f.docReads.get(statePath).currentBookId,'A');
});

test('manual reading dates survive selection, allow clearing and reject stale period edits', async t => {
  const h = await fixture(t);
  const save = (updates: object, expectedPeriod?: object) =>
    h.Component('space', 'B', {kind:'update', updates, expectedPeriod});
  await save({status:'reading', startedAt:'2026-03-01', targetAt:'2026-04-01'});
  const original = h.f.docReads.get(path('B'));
  assert.equal(original.startedAt,'2026-03-01');
  await save({startedAt:'2026-03-02', targetAt:undefined}, original);
  assert.equal(Object.hasOwn(h.f.docReads.get(path('B')), 'targetAt'), false);
  await assert.rejects(save({startedAt:'2026-03-03'}, original), /독서 기간/);
  assert.equal(h.f.docReads.get(path('B')).startedAt,'2026-03-02');
  await save({targetAt:'2026-04-01'});
  await save({status:'completed', completedAt:'2026-03-12'});
  assert.equal(Object.hasOwn(h.f.docReads.get(path('B')), 'targetAt'), false);
  await save({startedAt:undefined});
  assert.equal(Object.hasOwn(h.f.docReads.get(path('B')), 'startedAt'), false);
  assert.equal(h.f.docReads.get(path('B')).completedAt, '2026-03-12');
});
