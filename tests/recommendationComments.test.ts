import test from 'node:test';
import assert from 'node:assert/strict';
import { control, input, nodes, textOf, uiHarness } from './uiHarness';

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

test('only my comment can be hidden after confirmation, preserving the partner comment and draft', async t => {
  const {h, render, field, change, listener} = await fixture(t, 'sungmo');
  const createdAt = {toDate: () => new Date()};
  const mine = {id:'a', authorId:'mina', text:'첫 댓글', createdAt};
  const other = {id:'b', authorId:'sungmo', text:'두 번째 댓글', createdAt};
  listener.callback(h.snapshot([mine, other]));
  change('작성 중');
  const click = (name:string) => control(render(), 'button', name).props.onClick();
  const deleteButtons = () => nodes(render()).filter(n => n.type === 'button' && textOf(n) === '삭제');
  assert.equal(deleteButtons().length, 1);
  click('삭제');
  click('취소');
  assert.equal(h.f.writes.length, 0);
  click('삭제');
  const confirm = control(render(), 'button', '삭제 확인').props.onClick;
  await Promise.all([confirm(), confirm()]);
  assert.deepEqual(h.f.writes, [{kind:'update', ref:listener.ref.path+'/a', data:{hidden:true}}]);
  listener.callback(h.snapshot([{...mine,hidden:true}, other]));
  assert.equal(deleteButtons().length, 0);
  assert.doesNotMatch(textOf(render()), /첫 댓글/);
  assert.match(textOf(render()), /두 번째 댓글/);
  assert.equal(textOf(nodes(render()).find(n => n.type === 'h2')), '댓글1');
  assert.equal(field().value, '작성 중');
});

test('failed comment removal can be retried but a different account cannot confirm it', async t => {
  const {h, render, listener} = await fixture(t, 'mina');
  listener.callback(h.snapshot([{id:'a', authorId:'mina', text:'보존할 댓글', createdAt:{toDate:()=>new Date()}}]));
  const click = (name:string) => control(render(), 'button', name).props.onClick();
  click('삭제');
  h.f.failWrite = true;
  await click('삭제 확인');
  assert.match(textOf(render()), /보존할 댓글.*삭제하지 못했어요/);
  h.f.failWrite = false;
  h.auth.currentUser.uid = 'sungmo';
  await click('삭제 확인');
  assert.equal(h.f.writes.length, 0);
  h.auth.currentUser.uid = 'mina';
  await click('삭제 확인');
  assert.equal(h.f.writes.length, 1);
});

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
