import test from 'node:test';
import assert from 'node:assert/strict';
import { control, nodes, textOf, uiHarness } from './uiHarness';

const book = {id:'book', title:'첫 책', author:'작가', status:'reading'};
const second = {...book, id:'second', title:'다음 책'};
const discussion = {reviews:[{id:'round'}], reflections:[{content:'이전 메모'}]};
const textarea = (tree:any) => nodes(tree).find(n => n.type === 'textarea');
function remount(h:any) {
  h.unmount();
  h.f.state = [];
  h.f.effects = [];
}

for (const page of ['CurrentBook', 'BookDetail']) {
  test(page + ' hides previous reviews and notes on the very first render after a switch', async t => {
    const h = await uiHarness('src/pages/' + page + '.tsx');
    t.after(h.cleanup);
    h.f.books = [book];
    const render = () => h.render(h.Component);
    const journal = (tree:any) => nodes(tree).find(n => n.props?.persist && 'reviews' in n.props);
    const expectLoading = () => {
      const tree = render();
      assert.match(textOf(tree), /책평을 불러오는 중/);
      assert.equal(journal(tree), undefined);
      assert.ok(!nodes(tree).some(n => n.props?.entries?.length || n.props?.data?.reviews));
      assert.equal(textarea(tree), undefined);
    };
    render();
    h.flushEffects();
    h.emit('spaces/space/discussions/book', discussion);
    assert.deepEqual(journal(render()).props.reviews, discussion.reviews);
    const first = h.f.listeners.at(-1);
    if (page === 'BookDetail') {
      control(render(),'button','메모 추가').props.onClick();
      textarea(render()).props.onChange({target:{value:'이전 초안'}});
    }
    h.f.routeBookId = second.id;
    h.f.books = [second];
    expectLoading();
    h.flushEffects();
    const latest = {reviews:[{id:'new'}]};
    h.emit('spaces/space/discussions/second', latest);
    first.callback(h.snapshot(discussion));
    assert.deepEqual(journal(render()).props.reviews, latest.reviews);
    h.f.authState.user = {uid:'another'};
    expectLoading();
    h.flushEffects();
    h.emit('spaces/space/discussions/second', latest);
    h.f.authState.spaceId = 'other-space';
    expectLoading();
  });
}

test('round and final drafts stay private and recover on return until saved or cancelled', async t => {
  const h = await uiHarness('src/components/BookReviews.tsx', 'BookReviews');
  t.after(h.cleanup);
  const changes:any[] = [];
  const render = (item = book) => h.render(h.Component, {book:item, persist:async (change:any) => changes.push(change)});
  control(render(), 'button', '책평 추가').props.onClick();
  nodes(render()).find(n => n.props?.type === 'date').props.onChange({target:{value:'2025-01-01'}});
  nodes(render()).find(n => n.props?.placeholder?.includes('1~3장')).props.onChange({target:{value:'2장'}});
  textarea(render()).props.onChange({target:{value:'나의 초안'}});
  remount(h);
  assert.equal(textarea(render(second)), undefined);
  h.f.authState.user.uid = 'other';
  assert.equal(textarea(render()), undefined);
  h.f.authState.user.uid = 'mina';
  h.f.authState.spaceId = 'elsewhere';
  assert.equal(textarea(render()), undefined);
  h.f.authState.spaceId = 'space';
  remount(h);
  assert.equal(textarea(render()).props.value, '나의 초안');
  assert.equal(changes.length, 0);
  await nodes(render()).find(n => n.type === 'form').props.onSubmit({preventDefault(){}});
  assert.equal(changes[0].draft.day,'2025-01-01');
  assert.equal(changes[0].draft.range,'2장');
  remount(h);
  assert.equal(textarea(render()), undefined);
  control(render(),'button','총평 남기기').props.onClick();
  textarea(render()).props.onChange({target:{value:'총평 초안'}});
  remount(h);
  assert.equal(textarea(render()).props.value, '총평 초안');
  control(render(),'button','취소').props.onClick();
  remount(h);
  assert.equal(textarea(render()), undefined);
});

test('an answer remains paired with its question through navigation and a pending save', async t => {
  const h = await uiHarness('src/components/BookQuestion.tsx', 'BookQuestion');
  t.after(h.cleanup);
  const old = globalThis.fetch;
  t.after(() => {globalThis.fetch = old;});
  globalThis.fetch = async () => Response.json({question:'첫 번째 질문'});
  let finish!: () => void;
  const gate = new Promise<void>(resolve => {finish = resolve;});
  const writes:any[] = [];
  const render = (item = book) => h.render(h.Component,{book:item, persist:async (change:any) => {
    writes.push(change);
    await gate;
  }});
  await control(render(),'button','AI 질문 받기').props.onClick();
  control(render(),'button','답변 남기기').props.onClick();
  textarea(render()).props.onChange({target:{value:'작성 중'}});
  remount(h);
  assert.equal(textarea(render(second)), undefined);
  remount(h);
  const edited = {...book,title:'수정한 제목'};
  assert.match(textOf(render(edited)), /첫 번째 질문/);
  assert.equal(textarea(render(edited)).props.value, '작성 중');
  const saving = control(render(edited),'button','답변 저장').props.onClick();
  remount(h);
  assert.equal(textarea(render()).props.disabled, true);
  finish();
  await saving;
  remount(h);
  assert.equal(textarea(render()), undefined);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].entry.question, '첫 번째 질문');
  assert.equal(writes[0].entry.content, '작성 중');
});

test('switching through the period editor asks about the latest book before removing its goal', async t => {
  const h = await uiHarness('src/pages/BookDetail.tsx');
  t.after(h.cleanup);
  const originalWindow = globalThis.window;
  t.after(() => { globalThis.window = originalWindow; });
  let prompt = '';
  globalThis.window = {confirm:(message:string) => { prompt = message; return false; }} as any;
  h.f.books = [{...book,status:'planned'}];
  h.f.dataOverrides.updateBook = async () => { h.f.writes.push('update'); };
  const render = () => h.render(h.Component);
  control(render(),'button','상태 및 기간 편집').props.onClick();
  nodes(render()).find(n => n.type === 'select').props.onChange({target:{value:'reading'}});
  h.f.books.push({...second,targetAt:'2027-02-01'});
  await control(render(),'button','저장').props.onClick();
  assert.match(prompt, /다음 책.*목표일/);
  assert.equal(h.f.writes.length,0);
  assert.ok(nodes(render()).some(n => n.type === 'dialog'));
});
