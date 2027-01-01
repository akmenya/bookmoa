import test from 'node:test';
import assert from 'node:assert/strict';
import { uiHarness } from './uiHarness';

const path = 'spaces/space/books/novel';
const empty = { recommendation: '', motivation: '' };
const mine = { recommendation: '같이 읽자', motivation: '제목이 궁금해서' };
const other = { ...empty, motivation: '표지가 좋아서' };
async function fixture(t: import('node:test').TestContext) {
  const h = await uiHarness('src/lib/wishlistNotes.ts', 'saveWishlistNote');
  t.after(h.cleanup);
  h.f.docReads.set(path, {status:'planned', wishlistNotes: {sungmo:other}});
  return h;
}

test('wishlist reasons are independent per reader and keep the reading status intact', async t => {
  const h = await fixture(t);
  const save = (base: object, value: object) => h.Component('space','novel','mina',base,value);
  await save(empty,mine);
  const { threadId, recommendedAt } = h.f.docReads.get(path).wishlistNotes.mina;
  assert.ok(threadId);
  assert.ok(Number.isFinite(Date.parse(recommendedAt)));
  assert.deepEqual(h.f.docReads.get(path), {status:'planned', wishlistNotes:{mina:{...mine,threadId,recommendedAt},sungmo:other}});
  await assert.rejects(save(empty,other), /다른 창/);
  await save(mine, { ...mine, motivation: '' });
  await save({ ...mine, motivation: '' }, empty);
  assert.deepEqual(h.f.docReads.get(path), {status:'planned', wishlistNotes:{sungmo:other}});
  assert.equal(h.f.writes.length,3);
});

test('editing keeps the conversation, clearing and replacing a recommendation starts a new one', async t => {
  const h = await fixture(t);
  const saved = () => h.f.docReads.get(path).wishlistNotes.mina;
  const save = (value: object) => h.Component('space','novel','mina',saved() ?? empty,value);
  await save(mine);
  const original = saved().threadId;
  await save({ ...mine, recommendation:'이 장면을 같이 읽자' });
  assert.equal(saved().threadId, original);
  await save(other);
  assert.equal(saved().threadId, undefined);
  await save(mine);
  assert.ok(saved().threadId);
  assert.notEqual(saved().threadId, original);
});

test('wishlist rejects stale identities, failed saves and hidden or missing books', async t => {
  const h = await fixture(t);
  const save = (uid='mina') => h.Component('space','novel',uid,empty,mine);
  await assert.rejects(save('sungmo'), /계정/);
  h.f.failWrite = true;
  await assert.rejects(save(), /rejected/);
  h.f.failWrite = false;
  h.f.docReads.set(path, { deletedAt:'2027-01-01' });
  await assert.rejects(save());
  h.f.docReads.delete(path);
  await assert.rejects(save());
  assert.equal(h.f.writes.length,0);
});
