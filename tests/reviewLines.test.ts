import test from 'node:test';
import assert from 'node:assert/strict';
import { control, nodes, textOf, uiHarness } from './uiHarness';
import { updateDiscussion, type DiscussionChange, type StoredBookDiscussion } from '../src/lib/discussions';
import { pageLine, reviewPages } from '../src/lib/reviewPages';
import { parseReviewRequest, summarizeReviews } from '../server/reviewSummary';

const members = [{uid:'mina'}, {uid:'sungmo'}];
const now = '2026-12-24T00:00:00Z';
const original = {id:'final', day:'2026-01-01', range:'', notes:{
  mina:{content:'수정 전', updatedAt:now},
  sungmo:{content:'상대방 원문', updatedAt:now, oneLine:{text:'상대방 한 줄 평'}},
}};
const initial = {reviews:[original]};
const write = (previous: StoredBookDiscussion, change: DiscussionChange) =>
  updateDiscussion(previous,'book',members[0],members,change,'2026-12-25T00:00:00Z');
const line = {kind:'oneLine' as const,target:'final',sourceText:'수정 전',sourceTime:now,text:'내 한 문장'};

test('personal lines are isolated, preserve dates and reject stale or duplicate results',()=>{
  const saved = write(initial,line);
  const final = saved.reviews![0];
  assert.equal(final.notes.mina.updatedAt,now);
  assert.equal(final.notes.sungmo,original.notes.sungmo);
  assert.throws(()=>write(saved,line),/바뀌었어요/);
  assert.throws(()=>write(initial,{...line,sourceText:'상대방 원문'}),/바뀌었어요/);
  const draft = {id:'final',original:final,day:'2026-01-02',range:'',content:'수정 전'};
  const dated = write(saved,{kind:'review',draft});
  assert.equal(dated.reviews![0].notes.mina.oneLine?.text,line.text);
  const edited = write(saved,{kind:'review',draft:{...draft,content:'수정 후'}});
  assert.equal(edited.reviews![0].notes.mina.oneLine,undefined);
  assert.throws(()=>write(edited,line),/바뀌었어요/);
  assert.equal(edited.reviews![0].notes.sungmo.oneLine?.text,'상대방 한 줄 평');
});

test('home opens at final impressions, then newest round and keeps empty pages empty',()=>{
  const rounds = ['01','02'].map(id=>({id,day:'2026-02-'+id,range:'',notes:{mina:original.notes.mina}}));
  const pages = reviewPages({reviews:[...rounds,original]},members);
  assert.deepEqual(pages.map(p=>p.id),['final','02','01']);
  assert.equal(pageLine(pages[0].notes.sungmo),'상대방 한 줄 평');
  assert.equal(pageLine(pages[1].notes.sungmo),'');
  assert.equal(pageLine(pages[1].notes.mina),'');
  assert.equal(reviewPages({reviews:rounds},members)[0].id,'02');
  assert.equal(reviewPages(null,members)[0].id,'final');
  assert.equal(pageLine(reviewPages({thoughtsByUid:{mina:original.notes.mina}},members)[0].notes.mina),'');
});

test('a chapter review never fills the one-line space, even after clearing a manual line',()=>{
  const content = '《종의 기원》 1장을 읽고\n' + '긴 책평 본문. '.repeat(15);
  const round = {...original, id:'chapter1', notes:{
    mina:{content,updatedAt:now}, sungmo:{content:'짧은 책평',updatedAt:now},
  }};
  const source = {reviews:[round]};
  const [page] = reviewPages(source,members);
  assert.equal(pageLine(page.notes.mina),'');
  assert.equal(pageLine(page.notes.sungmo),'');
  const edit = {...pageEdit,target:page.id};
  const saved = write(source,edit);
  const cleared = write(saved,{...edit,text:'',original:edit});
  assert.equal(cleared.linesByReview[page.id].mina,undefined);
  assert.equal(pageLine(reviewPages(cleared,members)[0].notes.mina),'');
  assert.equal(cleared.ratingsByUid.mina,edit.rating);
  assert.deepEqual(cleared.reviews,source.reviews);
  assert.equal(pageLine({...page.notes.mina,oneLine:{text:content}}),'');
});

test('personal API accepts only one text, requests one sentence and rejects multi-line output',async t=>{
  const round = {a:'내 원문',b:'',day:original.day,range:''};
  const input = {mode:'personal',title:'책',author:'작가',rounds:[round]};
  assert.throws(()=>parseReviewRequest({...input,rounds:[{...round,b:'상대방'}]}));
  assert.throws(()=>parseReviewRequest({...input,rounds:[round,round]}));
  const old = globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  let overview = '개인의 시선이 드러나는 한 문장.';
  globalThis.fetch = async (_,options)=>{
    const body = JSON.parse(String(options.body));
    assert.equal(body.store,false);
    assert.match(body.instructions,/한 문장/);
    return Response.json({object:'response',output:[{type:'message',role:'assistant',content:[
      {type:'output_text',text:JSON.stringify({overview,common:'discard',difference:'discard'}),annotations:[]},
    ]}]});
  };
  const config={apiKey:'unit-test-placeholder'};
  assert.deepEqual(await summarizeReviews(input,config),{overview,common:'',difference:''});
  overview = '두 줄\n응답';
  await assert.rejects(summarizeReviews(input,config),/INVALID_SUMMARY/);
});

for (const target of ['round','final']) {
  test(target+' saves only my text before automatic generation and retries failed persistence without a second AI call',async t=>{
    const h=await uiHarness('src/components/BookReviews.tsx','BookReviews');
    t.after(h.cleanup);
    const old=globalThis.fetch;
    t.after(()=>{globalThis.fetch=old;});
    let previous:StoredBookDiscussion={reviews:[{...original,id:target}]};
    const calls:any[]=[];
    let fail=true;
    const render=()=>h.render(h.Component,{book:{id:'book',title:'책',author:'작가'},previous,reviews:previous.reviews,
      persist:async(change:DiscussionChange)=>{
        if(change.kind==='oneLine' && fail) throw Error('offline');
        previous=write(previous,change);
        return previous;
      }});
    globalThis.fetch=async (_,options)=>{
      assert.equal(previous.reviews![0].notes.mina.content,'바꾼 원문');
      calls.push(JSON.parse(String(options.body)));
      return Response.json({summary:{overview:'새 한 줄',common:'',difference:''}});
    };
    const click=(name:string)=>control(render(),'button',name).props.onClick();
    const submit=()=>nodes(render()).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
    const edit=target==='round'?'날짜와 내 글 수정':'총평 수정';
    click(edit);
    nodes(render()).find(n=>n.type==='textarea').props.onChange({target:{value:'바꾼 원문'}});
    await Promise.all([submit(),submit()]);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls.length,1);
    assert.equal(calls[0].mode,'personal');
    assert.deepEqual(calls[0].rounds,[{day:original.day,range:'',a:'바꾼 원문',b:''}]);
    assert.doesNotMatch(JSON.stringify(calls),/상대방|mina|sungmo/);
    assert.match(textOf(render()),/한 줄 평 다시 저장/);
    fail=false;
    await click('한 줄 평 다시 저장');
    assert.match(textOf(render()),/새 한 줄/);
    assert.equal(previous.reviews![0].notes.sungmo,original.notes.sungmo);
    click(edit);
    nodes(render()).find(n=>n.type==='input').props.onChange({target:{value:'2026-01-02'}});
    await submit();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls.length,1);
    assert.equal(previous.reviews![0].notes.mina.oneLine?.text,'새 한 줄');
  });
}

const pageEdit = {kind:'pageReview' as const,target:'final',original:{rating:0,text:''},rating:4.5,text:'내가 쓴 한 줄'};

test('direct reviews start on empty pages and editing or clearing mine preserves the other reader',()=>{
  const first = updateDiscussion(null,'book',members[0],members,pageEdit,now);
  assert.equal(first.reviews,undefined);
  assert.equal(first.linesByReview.final.mina.text,pageEdit.text);
  assert.equal(first.ratingsByUid.mina,4.5);
  const both = updateDiscussion(first,'book',members[1],members,{...pageEdit,text:'다른 시선',rating:5},now);
  const cleared = write(both,{...pageEdit,original:pageEdit,rating:0,text:''});
  assert.deepEqual(cleared.linesByReview.final,{sungmo:{text:'다른 시선',updatedAt:now}});
  assert.deepEqual(cleared.ratingsByUid,{sungmo:5});
  assert.throws(()=>write(both,{...pageEdit,text:'이전 창'}),/다른 곳/);
});

test('manual lines are separate from each round, the full text and delayed AI summaries',()=>{
  const round = {...original,id:'part'};
  const manual = write({reviews:[round]},pageEdit);
  assert.equal(reviewPages(manual,members)[0].id,'final');
  const later = write(manual,{...pageEdit,target:'part',rating:0,text:'첫 회'});
  assert.equal(later.ratingsByUid.mina,4.5);
  const generated = write(later,{...line,target:'part'});
  assert.equal(generated.linesByReview.part.mina.text,'첫 회');
  assert.equal(generated.linesByReview.final.mina.text,pageEdit.text);
  assert.equal(generated.reviews[0].notes.mina.content,original.notes.mina.content);
  assert.equal(generated.reviews[0].notes.mina.oneLine.text,line.text);
});

test('stars and lines work independently and reject invalid ratings, targets and text',()=>{
  assert.equal(write(initial,{...pageEdit,text:''}).linesByReview,undefined);
  assert.equal(write(initial,{...pageEdit,rating:0}).ratingsByUid,undefined);
  for(const rating of [NaN,Infinity,0.3,-1,5.5]) assert.throws(()=>write(initial,{...pageEdit,rating}));
  for(const text of ['두\n줄','가'.repeat(91)]) assert.throws(()=>write(initial,{...pageEdit,text}));
  assert.throws(()=>write(initial,{...pageEdit,target:'missing'}));
});
