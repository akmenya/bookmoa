import test from 'node:test';
import assert from 'node:assert/strict';
import { input, nodes, textOf, uiHarness } from './uiHarness';

async function fixture(t: import('node:test').TestContext, ownerId: string) {
  const h = await uiHarness('src/components/RecommendationComments.tsx');
  t.after(h.cleanup);
  const render = () => h.render(h.Component, { book:{id:'novel'}, ownerId, threadId:'thread' });
  const field = () => input(render(), '댓글 남기기…').props;
  const change = (value: string) => field().onChange({target:{value}});
  const send = () => nodes(render()).find(n => n.type === 'form').props.onSubmit({preventDefault(){}});
  render();
  h.flushEffects();
  const listener = h.f.listeners[0];
  assert.equal(listener.ref.path, 'spaces/space/books/novel/recommendations/' + ownerId + '/threads/thread/comments');
  assert.deepEqual(listener.ref.filters, [{field:'createdAt',direction:'asc'}]);
  listener.callback(h.snapshot([]));
  return {h, render, field, change, send, listener};
}

test('both people can join a partner recommendation, with independent author and thread IDs', async t => {
  const {h, render, field, change, send, listener} = await fixture(t, 'sungmo');
  change('  ');
  send();
  assert.equal(h.f.writes.length, 0);
  change('  나도 좋아  ');
  send();
  send();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(field().value, '');
  assert.deepEqual(h.f.writes, [{kind:'set',ref:listener.ref.path+'/generated-id',
    data:{authorId:'mina',text:'나도 좋아',createdAt:{serverTime:true}}}]);
  listener.callback(h.snapshot(['mina','sungmo'].map((authorId, i) => ({
    id:String(i), authorId, text:['나도 좋아','같이 읽자'][i], createdAt:{toDate:()=>new Date()},
  }))));
  assert.match(textOf(render()), /민아.*나도 좋아.*성모.*같이 읽자/);
  h.unmount();
  assert.equal(listener.active, false);
});

test('failed writes keep the comment draft and a switched account cannot post it', async t => {
  const {h, render, field, change, send} = await fixture(t, 'mina');
  h.f.failWrite = true;
  change('기대돼');
  send();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(textOf(render()), /등록하지 못했어요/);
  assert.equal(field().value, '기대돼');
  h.f.failWrite = false;
  h.auth.currentUser.uid = 'sungmo';
  send();
  assert.equal(h.f.writes.length, 0);
  assert.equal(field().value, '기대돼');
});
