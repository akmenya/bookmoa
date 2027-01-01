import test from 'node:test';
import assert from 'node:assert/strict';
import { uiHarness, nodes, control, textOf, input } from './uiHarness';
const book={id:'book',spaceId:'space',title:'테스트 도서',author:'저자',status:'reading',createdAt:'2026-01-01'};
const change=(value:string)=>({target:{value}});
function deferred() { let resolve!:()=>void;let reject!:(error:Error)=>void;const promise=new Promise<void>((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject}; }

test('typing during a reflection save preserves the new draft while saving only the submitted text', {timeout:10000}, async t => {
  const h=await uiHarness('src/pages/BookDetail.tsx');t.after(h.cleanup);h.f.books=[book];
  h.render(h.Component);h.flushEffects();let tree=h.render(h.Component);
  assert.doesNotMatch(textOf(tree),/이 책에 대한 생각/);
  assert.ok(!nodes(tree).some(item=>item.type==='textarea'));
  control(tree,'button','메모 추가').props.onClick();tree=h.render(h.Component);
  const pending=deferred();h.f.transactionGate=pending.promise;
  nodes(tree).find(item=>item.type==='textarea').props.onChange(change('첫 번째 글'));
  tree=h.render(h.Component);const saving=control(tree,'button','메모 저장').props.onClick();
  tree=h.render(h.Component);nodes(tree).find(item=>item.type==='textarea').props.onChange(change('저장 중 새로 쓴 글'));
  pending.resolve();await saving;tree=h.render(h.Component);
  assert.equal(nodes(tree).find(item=>item.type==='textarea').props.value,'저장 중 새로 쓴 글');
  assert.equal(h.f.discussion.reflections[0].content,'첫 번째 글');
  assert.equal(h.f.discussion.reflections.length,1);
});

test('failed reflection save keeps the submitted text retryable', {timeout:10000}, async t => {
  const h=await uiHarness('src/pages/BookDetail.tsx');t.after(h.cleanup);h.f.books=[book];
  h.render(h.Component);h.flushEffects();let tree=h.render(h.Component);
  assert.doesNotMatch(textOf(tree),/이 책에 대한 생각/);
  assert.ok(!nodes(tree).some(item=>item.type==='textarea'));
  control(tree,'button','메모 추가').props.onClick();tree=h.render(h.Component);
  nodes(tree).find(item=>item.type==='textarea').props.onChange(change('실패해도 남을 글'));tree=h.render(h.Component);
  h.f.failTransactions=true;await control(tree,'button','메모 저장').props.onClick();tree=h.render(h.Component);
  assert.equal(nodes(tree).find(item=>item.type==='textarea').props.value,'실패해도 남을 글');
  assert.match(textOf(tree),/저장하지 못했습니다/);
});

test('a late reflection save cannot clear a draft on another book', {timeout:10000}, async t => {
  const h=await uiHarness('src/pages/BookDetail.tsx');t.after(h.cleanup);h.f.books=[book,{...book,id:'second'}];
  h.render(h.Component);h.flushEffects();let tree=h.render(h.Component);
  assert.doesNotMatch(textOf(tree),/이 책에 대한 생각/);
  assert.ok(!nodes(tree).some(item=>item.type==='textarea'));
  control(tree,'button','메모 추가').props.onClick();tree=h.render(h.Component);
  const pending=deferred();h.f.transactionGate=pending.promise;
  nodes(tree).find(item=>item.type==='textarea').props.onChange(change('첫 책 글'));tree=h.render(h.Component);
  const saving=control(tree,'button','메모 저장').props.onClick();
  h.f.routeBookId='second';h.render(h.Component);h.flushEffects();tree=h.render(h.Component);
  control(tree,'button','메모 추가').props.onClick();tree=h.render(h.Component);
  nodes(tree).find(item=>item.type==='textarea').props.onChange(change('두 번째 책 글'));
  pending.resolve();await saving;tree=h.render(h.Component);
  assert.equal(nodes(tree).find(item=>item.type==='textarea').props.value,'두 번째 책 글');
});

test('book status failures keep the modal, selected status and date open for retry', {timeout:10000}, async t => {
  const h=await uiHarness('src/pages/BookDetail.tsx');t.after(h.cleanup);h.f.books=[book];
  h.f.dataOverrides.updateBook=async()=>{throw Error('failed');};
  let tree=h.render(h.Component);h.flushEffects();tree=h.render(h.Component);
  control(tree,'button','상태 및 기간 편집').props.onClick();tree=h.render(h.Component);
  nodes(tree).find(item=>item.type==='select').props.onChange(change('completed'));tree=h.render(h.Component);
  nodes(tree).find(item=>item.type==='input'&&item.props['aria-label']==='완독일').props.onChange(change('2026-12-09'));tree=h.render(h.Component);
  await control(tree,'button','저장').props.onClick();tree=h.render(h.Component);
  assert.equal(nodes(tree).find(item=>item.type==='select').props.value,'completed');
  assert.equal(nodes(tree).find(item=>item.type==='input'&&item.props['aria-label']==='완독일').props.value,'2026-12-09');
  assert.match(textOf(tree),/책 정보를 변경하지 못했습니다/);
  h.f.dataOverrides.updateBook=async()=>{};tree=h.render(h.Component);await control(tree,'button','저장').props.onClick();
  assert.equal(nodes(h.render(h.Component)).some(item=>item.type==='select'),false);
});

test('failed book deletion shows an error and does not navigate away', {timeout:10000}, async t => {
  const h=await uiHarness('src/pages/BookDetail.tsx');t.after(h.cleanup);h.f.books=[book];
  const originalWindow=globalThis.window;globalThis.window={confirm:()=>true} as any;t.after(()=>globalThis.window=originalWindow);
  h.f.dataOverrides.deleteBook=async()=>{throw Error('failed');};let tree=h.render(h.Component);h.flushEffects();tree=h.render(h.Component);
  await control(tree,'button','삭제').props.onClick();tree=h.render(h.Component);
  assert.equal(h.f.navCalls.length,0);assert.match(textOf(tree),/책 정보를 변경하지 못했습니다/);
  h.f.dataOverrides.deleteBook=async()=>{};tree=h.render(h.Component);await control(tree,'button','삭제').props.onClick();
  assert.deepEqual(h.f.navCalls,['/library']);
});

test('trash restore and permanent-delete errors remain visible and retryable', {timeout:10000}, async t => {
  const h=await uiHarness('src/pages/Trash.tsx');t.after(h.cleanup);h.f.books=[{...book,deletedAt:'2026-12-01'}];
  const originalWindow=globalThis.window;globalThis.window={confirm:()=>true} as any;t.after(()=>globalThis.window=originalWindow);
  h.f.dataOverrides.restoreBook=async()=>{throw Error('failed');};h.f.dataOverrides.permanentlyDeleteBook=async()=>{throw Error('failed');};
  let tree=h.render(h.Component);await nodes(tree).find(item=>item.props?.title==='복원').props.onClick();tree=h.render(h.Component);
  assert.match(textOf(tree),/처리하지 못했습니다/);assert.match(textOf(tree),/테스트 도서/);
  await nodes(tree).find(item=>item.props?.title==='영구 삭제').props.onClick();tree=h.render(h.Component);
  assert.match(textOf(tree),/처리하지 못했습니다/);assert.equal(nodes(tree).find(item=>item.props?.title==='복원').props.disabled,false);
});

test('library distinguishes a truly empty library from empty search and filter results', async t => {
  const h=await uiHarness('src/pages/Library.tsx');t.after(h.cleanup);h.f.books=[book];let tree=h.render(h.Component);
  input(tree,'제목, 저자로 검색...').props.onChange(change('없는도서'));tree=h.render(h.Component);
  assert.match(textOf(tree),/검색 조건에 맞는 책이 없습니다/);assert.doesNotMatch(textOf(tree),/첫 번째 책/);
  input(tree,'제목, 저자로 검색...').props.onChange(change(''));tree=h.render(h.Component);
  nodes(tree).find(item=>item.type==='select').props.onChange(change('completed'));tree=h.render(h.Component);
  assert.match(textOf(tree),/검색 조건에 맞는 책이 없습니다/);
  h.f.books=[];tree=h.render(h.Component);assert.match(textOf(tree),/첫 번째 책 추가하기/);
});

test('the actual monthly AI request includes stored original materials and author attribution', {timeout:10000}, async t => {
  const h=await uiHarness('src/components/flow/FlowImport.tsx');t.after(h.cleanup);
  const props={history:[],onSaved:()=>{}};
  h.f.flowHistory=[{id:'period_2026-05',kind:'import',eventDate:'2026-05',summary:'이전 요약',thoughts:[{name:'성모',thought:'이전 생각'}],sourceExcerpt:'이전 자료의 상세 근거',dateEvidence:'2026년 5월',sourceNames:['first.txt'],materials:[{id:'first',authorNames:'성모',sourceExcerpt:'자료 원문 전체',sourceNames:['first.txt'],dateEvidence:'5월',createdAt:'2026-05-01'}],createdAt:'2026-05-01'}];
  let tree=h.render(h.Component,props);h.flushEffects();control(tree,'button','자료 추가').props.onClick();tree=h.render(h.Component,props);
  nodes(tree).find(item=>item.type==='input'&&item.props.type==='month').props.onChange(change('2026-05'));
  control(tree,'button','성모').props.onClick();nodes(tree).find(item=>item.type==='textarea').props.onChange(change('이번에 추가하는 내용'));
  tree=h.render(h.Component,props);
  const reached=deferred();let request:any;
  const originalFetch=globalThis.fetch;globalThis.fetch=async(_url,options)=>{request=JSON.parse(options!.body as string);reached.resolve();return {ok:false,json:async()=>({error:'테스트 중단'})} as Response;};t.after(()=>globalThis.fetch=originalFetch);
  control(tree,'button','AI로 요약해 반영').props.onClick();await reached.promise;
  assert.equal(request.existingEntries[0].sourceExcerpt,'이전 자료의 상세 근거');
  assert.equal(request.existingEntries[0].materials[0].sourceExcerpt,'자료 원문 전체');
  assert.equal(request.existingEntries[0].materials[0].authorNames,'성모');
  assert.deepEqual(request.existingEntries[0].materials[0].sourceNames,['first.txt']);
  assert.match(request.text,/이번에 추가하는 내용/);
});
