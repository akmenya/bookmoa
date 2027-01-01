import test from 'node:test';
import assert from 'node:assert/strict';
import { orderedRounds, updateDiscussion, type ReviewDraft, type StoredBookDiscussion } from '../src/lib/discussions';
import { control, nodes, textOf, uiHarness } from './uiHarness';

const members = [{uid:'mina'}, {uid:'partner'}];
function store(previous: StoredBookDiscussion | null, draft: ReviewDraft, index = 0) {
  return updateDiscussion(previous, 'book', members[index], members, {kind:'review', draft}, '2026-12-25T16:00:00Z');
}
const first = {id:'a',day:'2026-12-17',range:'1권',content:'첫 만남'};

test('late entries and date changes reorder sessions while preserving same-day entries and the final review', () => {
  const old = {content:'원문', user1Thought:'원문', updatedBy:'partner', sharedSummary:'정리', reflections:[]};
  let state = store(old, first);
  state = store(state, {...first,id:'b',day:'2026-12-15'});
  state = store(state, {...first,id:'c'});
  state = store(state, {...first,id:'final',content:'총평'});
  assert.deepEqual(orderedRounds(state.reviews!).map(r=>r.id), ['b','a','c']);
  state = store(state, {...first,day:'2026-12-14',original:state.reviews![0]});
  assert.deepEqual(orderedRounds(state.reviews!).map(r=>r.id), ['a','b','c']);
  assert.equal(state.reviews!.at(-1)!.notes.mina.content, '총평');
  assert.deepEqual(state, {...old,id:'book',bookId:'book',reviews:state.reviews});
  const later = updateDiscussion(state, 'book', members[0], members, {kind:'thought',content:'개인 글'}, '2026-12-26T01:00:00Z');
  assert.deepEqual(later.reviews,state.reviews);
});

test('a concurrent partner note is merged, stale changes to dates or the same note are rejected', () => {
  const state = store(null, first);
  const draft = {...first,original:state.reviews![0]};
  const partner = store(state, {...draft,content:'다른 관점'}, 1);
  const edited = store(partner,{...draft,content:'고친 내용'});
  assert.equal(edited.reviews![0].notes.partner.content,'다른 관점');
  assert.equal(edited.reviews![0].notes.mina.content,'고친 내용');
  assert.throws(()=>store(edited, draft), /다른 곳/);
  const changed = store(edited,{...draft,original:edited.reviews![0],day:'2026-12-24'});
  assert.throws(()=>store(changed,{...draft,original:edited.reviews![0]},1), /다른 곳/);
  const final = {...first,id:'final'};
  const both = store(store(edited, final), {...final,content:'파트너 총평'},1);
  assert.equal(both.reviews!.length,2);
  assert.equal(both.reviews![1].notes.partner.content,'파트너 총평');
  assert.equal(both.reviews![1].notes.mina.content,final.content);
});

test('reviews require text and a valid discussion date through today in Korea', () => {
  for(const day of ['', '2026-02-29','2026-12-27']) assert.throws(()=>store(null,{...first,day}));
  assert.throws(()=>store(null,{...first,content:'   '}));
  assert.equal(store(null,{...first,day:'2026-12-26'}).reviews![0].day,'2026-12-26');
});

test('review editor keeps failed drafts, suppresses duplicate submits and can edit after saving',async t=>{
  const h=await uiHarness('src/components/BookReviews.tsx','BookReviews');
  t.after(h.cleanup);
  let saved: StoredBookDiscussion | null=null;
  let fail=true, writes=0;
  const render=()=>h.render(h.Component,{reviews:saved?.reviews,persist:async ({draft}:{draft:ReviewDraft})=>{
    writes++;
    if(fail) throw Error('rejected');
    saved=store(saved,draft);
  }});
  const edit=(type:string,value:string)=>nodes(render()).find(n=>n.type===type).props.onChange({target:{value}});
  const submit=()=>nodes(render()).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
  control(render(),'button','책평 추가').props.onClick();
  edit('input','2026-01-04');edit('textarea','대화 내용');
  await submit();
  assert.match(textOf(render()),/저장하지 못했어요/);
  assert.equal(nodes(render()).find(n=>n.type==='textarea').props.value,'대화 내용');
  fail=false;
  await Promise.all([submit(),submit()]);
  assert.equal(writes,2);
  assert.match(textOf(render()),/대화 내용/);
  control(render(),'button','날짜와 내 글 수정').props.onClick();
  edit('input','2026-01-02');await submit();
  assert.match(textOf(render()),/2026.01.02/);
  control(render(),'button','총평 남기기').props.onClick();
  edit('input','2026-01-12');edit('textarea','전체 감상');await submit();
  assert.match(textOf(render()),/전체 감상/);
  assert.match(textOf(render()),/책평 1회/);
});

test('current and detail views use the same document, merge concurrent rounds and reject an account switch',async t=>{
  for(const page of ['CurrentBook','BookDetail']) {
    const h=await uiHarness('src/pages/'+page+'.tsx');
    t.after(h.cleanup);
    h.f.books=[{id:'book',status:page==='CurrentBook'?'reading':'completed',title:'예시',author:'작가'}];
    const ref='spaces/space/discussions/book';
    const original={sharedSummary:'원래 요약',thoughtsByUid:{partner:{content:'파트너',updatedAt:'2026-01-01'}}};
    h.f.discussion=original;
    h.render(h.Component);h.flushEffects();h.emit(ref,original);
    const journal=()=>nodes(h.render(h.Component)).find(item=>item.props?.persist && 'reviews' in item.props).props;
    const write=(id:string)=>journal().persist({kind:'review',draft:{...first,day:'2025-01-01',id}});
    await Promise.all([write('a'),write('b')]);
    assert.equal(journal().reviews.length,2);
    assert.equal(h.f.discussion.sharedSummary,original.sharedSummary);
    assert.deepEqual(h.f.discussion.thoughtsByUid,original.thoughtsByUid);
    assert.ok(h.f.writes.every((w:any)=>w.ref===ref));
    h.auth.currentUser={uid:'other'};
    await assert.rejects(write('c'),/계정이 변경/);
    assert.equal(journal().reviews.length,2);
  }
});

test('overall review reuses prior thoughts, keeps distinct history and excludes automatic memo copies', async t => {
  const h=await uiHarness('src/components/BookReviews.tsx','BookReviews');
  t.after(h.cleanup);
  const previous={
    thoughtsByUid:{mina:{content:'이전 감상 원문'},sungmo:{content:'복사된 메모'}},
    reflections:[{authorUid:'sungmo',content:'복사된 메모'}],
    sharedSummary:'예전 대화 요약',
  };
  const render=(reviews:unknown[]=[])=>h.render(h.Component,{reviews,previous});
  assert.match(textOf(render()),/이전 감상 원문/);
  assert.doesNotMatch(textOf(render()),/복사된 메모/);
  assert.match(textOf(render()),/예전 대화 요약/);
  const final=store(null,{...first,id:'final',content:'새 총평'});
  const tree=render(final.reviews);
  assert.match(textOf(tree),/새 총평/);
  assert.match(textOf(tree),/이전 감상 보기/);
  assert.match(textOf(tree),/이전 감상 원문/);
  const same=store(null,{...first,id:'final',content:'이전 감상 원문'});
  assert.equal(textOf(render(same.reviews)).split('이전 감상 원문').length,2);
  control(render(),'button','총평 남기기').props.onClick();
  assert.equal(nodes(render()).find(n=>n.type==='textarea').props.value,'이전 감상 원문');
});

test('both member cards stay visible before either writes and after a partner writes',async t=>{
  const h=await uiHarness('src/components/BookReviews.tsx','BookReviews');
  t.after(h.cleanup);
  const render=(reviews:unknown[])=>h.render(h.Component,{reviews});
  const empty=render([]);
  assert.deepEqual(nodes(empty).filter(n=>n.type==='h4').map(textOf),['민아','성모']);
  const one=render([{id:'final',day:'2026-12-01',notes:{sungmo:{content:'파트너가 쓴 총평'}}}]);
  assert.match(textOf(one),/파트너가 쓴 총평/);
  control(one,'button','총평 남기기').props.onClick();
  assert.equal(nodes(render([])).find(n=>n.type==='textarea').props.value,'');
});
