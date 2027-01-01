import test from 'node:test';
import assert from 'node:assert/strict';
import { uiHarness, control, input, nodes, textOf } from './uiHarness';

const book = {id:'book',spaceId:'space',title:'테스트 책',author:'저자',status:'reading',createdAt:'2026-01-01'};
const change = (value: string) => ({target:{value}});
const submit = {preventDefault(){}};
const silent = async (action: () => Promise<any>) => {
  const original = console.error;
  console.error = () => {};
  try { return await action(); } finally { console.error = original; }
};

test('logout invalidates an accepted but delayed profile write and leaves no stale user listener', {timeout:10000}, async t => {
  const h = await uiHarness('src/context/AuthContext.tsx','AuthProvider'); t.after(h.cleanup);
  h.render(h.Component); h.flushEffects(); h.f.holdProfileWrite = true;
  const pending = h.f.authChanged({uid:'old-account',displayName:'Old'});
  await Promise.resolve(); await Promise.resolve();
  assert.equal(h.f.profileWrites.length,1);
  await h.f.authChanged(null);
  h.f.profileWrites[0].resolve(); await pending;
  const tree = h.render(h.Component);
  assert.equal(tree.props.value.user,null);
  assert.equal(tree.props.value.isAuthenticated,false);
  assert.equal(tree.props.value.loading,false);
  assert.equal(h.f.listeners.filter((item:any)=>item.active && item.ref==='users/old-account').length,0);
});

test('switching accounts unsubscribes the old profile and ignores its late callbacks', {timeout:10000}, async t => {
  const h = await uiHarness('src/context/AuthContext.tsx','AuthProvider'); t.after(h.cleanup);
  h.render(h.Component); h.flushEffects();
  await h.f.authChanged({uid:'A',displayName:'A'});
  const old = h.f.listeners.find((item:any)=>item.ref==='users/A');
  await h.f.authChanged({uid:'B',displayName:'B'});
  old.callback(h.snapshot({uid:'A',nickname:'late A'}));
  assert.equal(old.active,false);
  assert.equal(h.render(h.Component).props.value.user.uid,'B');
  assert.equal(h.f.listeners.filter((item:any)=>item.active && item.ref.startsWith('users/')).length,1);
});

test('late login completion cannot replace the newer account or update it through an old nickname request', {timeout:10000}, async t => {
  const h = await uiHarness('src/context/AuthContext.tsx','AuthProvider'); t.after(h.cleanup);
  h.render(h.Component); h.flushEffects();
  h.f.holdProfileWrite=true;
  const pending=h.f.authChanged({uid:'old',displayName:'Old'});
  await Promise.resolve(); await Promise.resolve();
  h.f.holdProfileWrite=false;
  await h.f.authChanged({uid:'new',displayName:'New'});
  h.f.profileWrites[0].resolve(); await pending;
  assert.equal(h.render(h.Component).props.value.user.uid,'new');
  h.auth.currentUser={uid:'new'};
  h.f.holdProfileWrite=true;
  const nicknameSave=h.render(h.Component).props.value.setNickname('Old request');
  h.f.holdProfileWrite=false;
  await h.f.authChanged({uid:'third',displayName:'Third'});
  h.f.profileWrites[1].resolve(); await nicknameSave;
  assert.equal(h.render(h.Component).props.value.user.uid,'third');
  assert.notEqual(h.render(h.Component).props.value.user.nickname,'Old request');
});

test('empty library stays empty after last deletion and after reconnecting', {timeout:10000}, async t => {
  const h = await uiHarness('src/contexts/DataContext.tsx','DataProvider'); t.after(h.cleanup);
  h.render(h.Component); h.flushEffects();
  h.emit('spaces/space/books',[book]);
  assert.equal(h.render(h.Component).props.value.books.length,1);
  h.emit('spaces/space/books',[]);
  assert.deepEqual(h.render(h.Component).props.value.books,[]);
  h.unmount(); h.f.effects=[];
  h.render(h.Component); h.flushEffects(); h.emit('spaces/space/books',[]);
  assert.deepEqual(h.render(h.Component).props.value.books,[]);
  assert.equal(h.f.batches.length,0);
  assert.equal(h.f.writes.length,0);
});

test('starter books are seeded only by explicit new-space creation', {timeout:10000}, async t => {
  const h = await uiHarness('src/context/AuthContext.tsx','AuthProvider'); t.after(h.cleanup);
  h.render(h.Component); h.flushEffects(); await h.f.authChanged({uid:'mina',displayName:'민아'});
  const spaceId = await h.render(h.Component).props.value.createSpace();
  assert.match(spaceId,/^SAYU-/);
  assert.equal(h.f.batches.length,1);
  assert.equal(h.f.batches[0].length,14);
});

test('database rejection propagates to the add-book caller', {timeout:10000}, async t => {
  const h = await uiHarness('src/contexts/DataContext.tsx','DataProvider'); t.after(h.cleanup);
  const tree = h.render(h.Component); h.f.failWrite = true;
  await silent(()=>assert.rejects(tree.props.value.addBook({title:'책'}),/mock write rejected/));
});

test('manual add keeps input on failure, blocks duplicate submissions, and clears only after success', {timeout:10000}, async t => {
  const h = await uiHarness('src/pages/Library.tsx'); t.after(h.cleanup);
  let rejectSave: (error: Error) => void;
  h.f.dataOverrides.addBook = () => {h.f.writes.push('attempt'); return new Promise((_,reject)=>rejectSave=reject);};
  let tree = h.render(h.Component); control(tree,'button','책 추가').props.onClick();
  tree = h.render(h.Component); control(tree,'button','직접 입력').props.onClick();
  tree = h.render(h.Component); input(tree,'예: 사피엔스').props.onChange(change('내가 입력한 제목'));
  tree = h.render(h.Component);
  const form = nodes(tree).find(item=>item.type==='form');
  const saving = form.props.onSubmit(submit);
  await form.props.onSubmit(submit);
  tree = h.render(h.Component);
  assert.equal(nodes(tree).find(item=>item.type==='fieldset').props.disabled,true);
  assert.equal(h.f.writes.length,1);
  rejectSave!(Error('failed')); await saving;
  tree = h.render(h.Component);
  assert.equal(input(tree,'예: 사피엔스').props.value,'내가 입력한 제목');
  assert.match(textOf(tree),/책을 저장하지 못했습니다/);
  h.f.dataOverrides.addBook = async data=>h.f.writes.push(data);
  tree = h.render(h.Component);
  await nodes(tree).find(item=>item.type==='form').props.onSubmit(submit);
  tree = h.render(h.Component);
  assert.equal(nodes(tree).some(item=>item.type==='fieldset'),false);
  assert.equal(h.f.writes.at(-1).title,'내가 입력한 제목');
});

test('search selection failure leaves the book picker open for retry', {timeout:10000}, async t => {
  const h = await uiHarness('src/pages/Library.tsx'); t.after(h.cleanup);
  let tree = h.render(h.Component); control(tree,'button','책 추가').props.onClick();
  tree = h.render(h.Component); h.f.failWrite=true;
  await control(tree,'button','선택').props.onClick();
  tree = h.render(h.Component);
  assert.match(textOf(tree),/책을 저장하지 못했습니다/);
  assert.ok(control(tree,'button','선택'));
  h.f.failWrite=false;
  await control(tree,'button','선택').props.onClick();
  assert.equal(nodes(h.render(h.Component)).some(item=>item.type==='fieldset'),false);
});

test('status editor loads the latest book status after async loading and every reopen', {timeout:10000}, async t => {
  const h = await uiHarness('src/pages/BookDetail.tsx'); t.after(h.cleanup);
  h.render(h.Component); h.flushEffects();
  h.f.books=[book]; let tree=h.render(h.Component); h.flushEffects(); tree=h.render(h.Component);
  control(tree,'button','상태 및 기간 편집').props.onClick(); tree=h.render(h.Component);
  let select=nodes(tree).find(item=>item.type==='select'); assert.equal(select.props.value,'reading');
  select.props.onChange(change('planned'));
  tree=h.render(h.Component); control(tree,'button','').props.onClick();
  h.f.books=[{...book,status:'completed',completedAt:'2026-12-08T00:00:00Z'}]; tree=h.render(h.Component);
  control(tree,'button','상태 및 기간 편집').props.onClick(); tree=h.render(h.Component);
  select=nodes(tree).find(item=>item.type==='select'); assert.equal(select.props.value,'completed');
  assert.equal(nodes(tree).find(item=>item.type==='input' && item.props['aria-label']==='완독일').props.value,'2026-12-08');
});

test('current book uses review summaries without the obsolete transcript editor',async t=>{
  const h=await uiHarness('src/pages/CurrentBook.tsx'); t.after(h.cleanup);
  h.f.books=[book]; h.render(h.Component); h.flushEffects();
  const saved={summarySourcesByUid:{mina:{content:'예전 내 원문',updatedAt:'2026-12-09'}},sharedSummary:'예전 요약'};
  h.emit('spaces/space/discussions/book',saved);
  const tree=h.render(h.Component);
  assert.doesNotMatch(textOf(tree),/대화 원문으로 요약 만들기/);
  assert.deepEqual(nodes(tree).find(n=>n.props?.previous).props.previous,saved);
});
