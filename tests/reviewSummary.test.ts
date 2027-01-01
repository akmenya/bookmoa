import test from 'node:test';
import assert from 'node:assert/strict';
import {control, nodes, textOf, uiHarness} from './uiHarness';
import {updateDiscussion, type StoredBookDiscussion, type DiscussionChange} from '../src/lib/discussions';
import {sourceRounds, sourceVersion, summaryInput} from '../src/lib/reviewSummary';
import {parseReviewRequest, summarizeReviews} from '../server/reviewSummary';
import handler from '../api/summarize';

const members = [{uid:'mina'}, {uid:'sungmo'}];
const entry = (id:string,day:string) => ({id,day,range:id+'장',notes:{
  mina:{content:'민아 글 '+id,updatedAt:day}, sungmo:{content:'성모 글 '+id,updatedAt:day},
}});
const initial = {
  reviews:[entry('2','2026-02-02'),entry('1','2026-01-01'),entry('final','2026-02-03')],
  sharedSummary:'기존 대화',summarySourcesByUid:{mina:{content:'내가 쓴 원문',updatedAt:'2025-01-01'},sungmo:{content:'상대의 원문',updatedAt:'2025-01-01'}},
  reflections:[{content:'독서 메모 원문',date:'2026-01-01',id:'a',author:'민아',title:'독서 메모'}],
};
const text={overview:'두 관점',common:'일치하는 부분',difference:'다른 해석'};
const write=(data:StoredBookDiscussion,change:DiscussionChange)=>updateDiscussion(data,'book',members[0],members,change,'2026-12-25T00:00:00Z');
const action=(target:string):DiscussionChange=>({kind:'reviewSummary',target,text,version:sourceVersion(sourceRounds(initial.reviews,target))});

test('round and book summaries are independent, obsolete generations cannot overwrite concurrent work',()=>{
  const result=write(write(write(initial,action('1')),action('2')),action('final'));
  assert.equal(Object.keys(result.reviewSummaries!).length,3);
  assert.deepEqual(result.reviews,initial.reviews);
  assert.deepEqual(result.summarySourcesByUid,initial.summarySourcesByUid);
  assert.equal(result.sharedSummary,initial.sharedSummary);
  assert.throws(()=>write(result,action('1')),/바뀌었어요/);
  const original=initial.reviews[1];
  const edit:DiscussionChange={kind:'review',draft:{...original,original,content:'고침'}};
  const changed=write(result,edit);
  assert.equal(changed.reviewSummaries!['1'].stale,true);
  assert.equal(changed.reviewSummaries!['2'].stale,undefined);
  assert.equal(changed.reviewSummaries!.final.stale,true);
  assert.throws(()=>write(write(initial,edit),action('final')),/바뀌었어요/);
  const final=initial.reviews[2];
  const own=write(result,{kind:'review',draft:{...final,original:final,content:'총평 수정'}});
  assert.deepEqual(own.reviewSummaries,result.reviewSummaries);
});

test('book requests reject missing, oversized or invalid sources, and require login',async()=>{
  const rounds=summaryInput(sourceRounds(initial.reviews,'final'));
  const request={mode:'book',title:'책',author:'작가',rounds};
  assert.deepEqual(parseReviewRequest(request),request);
  for (const day of ['2026-02-31','2026-02-29','2026-13-01']) {
    assert.throws(()=>parseReviewRequest({...request,rounds:[{...rounds[0],day}]}),/날짜/);
  }
  assert.doesNotThrow(()=>parseReviewRequest({...request,rounds:[{...rounds[0],day:'2024-02-29'}]}));
  assert.throws(()=>parseReviewRequest({...request,mode:'round'}));
  assert.throws(()=>parseReviewRequest({...request,rounds:[]}));
  assert.throws(()=>parseReviewRequest({...request,rounds:[{...rounds[0],a:'',b:' '}]}));
  assert.throws(()=>parseReviewRequest({...request,rounds:[{...rounds[0],a:'x'.repeat(60001)}]}));
  const res={code:0,status(code:number){this.code=code;return this;},json(){}};
  await handler({method:'POST',headers:{},body:request} as any,res as any);
  assert.equal(res.code,401);
});

test('only requested notes are submitted, no automatic sends, retry and account switch are safe',async t=>{
  const h=await uiHarness('src/components/BookReviews.tsx','BookReviews');
  t.after(h.cleanup);
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  const requests:any[]=[];
  let fail=false, switchUser=false, saves=0;
  globalThis.fetch=async (url,opts)=>{
    assert.equal(url,'/api/summarize');
    requests.push(JSON.parse(String(opts?.body)));
    if(switchUser) h.auth.currentUser={uid:'other'};
    return fail?Response.json({error:'offline'},{status:503}):Response.json({summary:text});
  };
  let previous:StoredBookDiscussion=initial;
  const render=()=>h.render(h.Component,{book:{title:'책',author:'작가'},previous,reviews:previous.reviews,
    persist:async(change:DiscussionChange)=>{saves++;previous=write(previous,change);}});
  const click=(name:string)=>control(render(),'button',name).props.onClick();
  assert.match(textOf(render()),/내가 쓴 원문/);
  assert.doesNotMatch(textOf(render()),/상대의 원문/);
  assert.equal(requests.length,0);
  const trigger=control(render(),'button','이번 회차 요약').props.onClick;
  await Promise.all([trigger(),trigger()]);
  assert.equal(requests.length,1);
  assert.equal(requests[0].rounds.length,1);
  assert.equal(requests[0].rounds[0].range,'2장');
  assert.match(textOf(render()),/다른 해석/);
  await click('전체 토론 요약');
  assert.deepEqual(requests[1].rounds.map((r:any)=>r.range),['1장','2장']);
  assert.doesNotMatch(JSON.stringify(requests),/mina|sungmo|원문|final|기존 대화/);
  assert.equal(saves,2);
  fail=true;
  await click('전체 다시 요약');
  assert.match(textOf(render()),/요약을 만들지 못했어요/);
  assert.equal(previous.reviewSummaries!.final.overview,text.overview);
  fail=false; switchUser=true;
  await click('전체 다시 요약');
  assert.equal(saves,2);
});

test('review drafts survive live partner updates and saving merges both notes',async t=>{
  const h=await uiHarness('src/components/BookReviews.tsx','BookReviews');
  t.after(h.cleanup);
  let previous:StoredBookDiscussion=initial;
  const render=()=>h.render(h.Component,{previous,reviews:previous.reviews,persist:async(change:DiscussionChange)=>{previous=write(previous,change);}});
  control(render(),'button','날짜와 내 글 수정').props.onClick();
  nodes(render()).find(n=>n.type==='textarea').props.onChange({target:{value:'작성 중'}});
  const original=initial.reviews[0];
  previous=updateDiscussion(previous,'book',members[1],members,{kind:'review',draft:{...original,original,content:'파트너 수정'}},'2026-12-24T00:00:00Z');
  assert.equal(nodes(render()).find(n=>n.type==='textarea').props.value,'작성 중');
  await nodes(render()).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
  assert.match(textOf(render()),/파트너 수정/);
  assert.match(textOf(render()),/작성 중/);
});

test('model boundary uses all rounds, retains comparison only with two writers and does not store inputs',async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  const calls:any[]=[];
  globalThis.fetch=async(_url,options)=>{
    calls.push(JSON.parse(String(options?.body)));
    return Response.json({object:'response',output:[
      {type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(text),annotations:[]}]},
    ]});
  };
  const rounds=summaryInput(sourceRounds(initial.reviews,'final'));
  const request={mode:'book',title:'책',author:'작가',rounds};
  const config={apiKey:'unit-test-placeholder'};
  assert.deepEqual(await summarizeReviews(request,config),text);
  assert.equal(calls[0].store,false);
  assert.deepEqual(JSON.parse(calls[0].input),request);
  const solo=await summarizeReviews({...request,mode:'round',rounds:[{...rounds[0],b:''}]},config);
  assert.deepEqual(solo,{overview:text.overview,common:'',difference:''});
});

test('saving an unchanged draft keeps summary freshness and prior revision timestamps',()=>{
  const result=write(write(initial,action('1')),action('final'));
  const original=initial.reviews[1];
  const unchanged=write(result,{kind:'review',draft:{
    ...original,original,range:' '+original.range,content:original.notes.mina.content+'  ',
  }});
  assert.equal(unchanged,result);
  assert.equal(unchanged.reviewSummaries!.final.stale,undefined);
  assert.equal(unchanged.reviewSummaries!['1'].stale,undefined);
  const moved=write(result,{kind:'review',draft:{...original,original,day:'2026-01-04',content:original.notes.mina.content}});
  assert.equal(moved.reviewSummaries!.final.stale,true);
  assert.equal(moved.reviewSummaries!['1'].stale,true);
});

test('retrying a failed summary write reuses the generated result until its source changes',async t=>{
  const h=await uiHarness('src/components/BookReviews.tsx','BookReviews');
  t.after(h.cleanup);
  const originalFetch=globalThis.fetch;
  t.after(()=>{globalThis.fetch=originalFetch;});
  let generations=0, attempts=0, offline=true;
  globalThis.fetch=async()=>{generations++;return Response.json({summary:text});};
  let previous:StoredBookDiscussion=initial;
  const render=()=>h.render(h.Component,{book:{title:'책',author:'작가'},previous,reviews:previous.reviews,
    persist:async(change:DiscussionChange)=>{
      attempts++;
      if(offline) throw Error('offline');
      previous=write(previous,change);
    }});
  const click=(name:string)=>control(render(),'button',name).props.onClick();
  await click('이번 회차 요약');
  assert.match(textOf(render()),/요약은 완성됐지만 저장하지 못했어요/);
  offline=false;
  await click('요약 다시 저장');
  assert.equal(generations,1);
  assert.equal(attempts,2);
  assert.equal(previous.reviewSummaries!['2'].overview,text.overview);
  assert.doesNotMatch(textOf(render()),/저장하지 못했어요/);
  offline=true;
  await click('전체 토론 요약');
  assert.match(textOf(render()),/요약 다시 저장/);
  const original=initial.reviews[1];
  previous=write(previous,{kind:'review',draft:{...original,original,content:'다른 글'}});
  assert.doesNotMatch(textOf(render()),/요약 다시 저장/);
  assert.match(textOf(render()),/최신 글로 다시 요약/);
  offline=false;
  await click('전체 토론 요약');
  assert.equal(generations,3);
  assert.equal(attempts,4);
});

test('provider failures have safe distinct codes and never send a second paid request',async t=>{
  const original = globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  const {toPublicOpenAIError}=await import('../server/openai');
  const request={mode:'round',title:'책',author:'작가',rounds:summaryInput([initial.reviews[0]])};
  const cases = [
    [401,'invalid_api_key',503,'CONFIG'],
    [404,'model_not_found',503,'MODEL'],
    [429,'insufficient_quota',503,'QUOTA'],
    [429,'rate_limit_exceeded',429,'RATE_LIMIT'],
    [400,'context_length_exceeded',413,'TOO_LONG'],
    [504,'server_error',504,'TIMEOUT'],
    [500,'server_error',502,'UNAVAILABLE'],
  ] as const;
  for(const [status,code,expected,reason] of cases){
    let count=0;
    globalThis.fetch=async()=>{
      count++;
      return Response.json({error:{code,message:'PRIVATE upstream OPENAI_API_KEY and input'}},{status});
    };
    await assert.rejects(summarizeReviews(request,{apiKey:'test-placeholder'}),error=>{
      const failure=toPublicOpenAIError(error);
      assert.equal(failure.status,expected);
      assert.equal(failure.code,reason);
      assert.doesNotMatch(JSON.stringify(failure),/PRIVATE|OPENAI_API_KEY/);
      return true;
    });
    assert.equal(count,1);
  }
});

test('truncated, refused or malformed AI responses cannot replace a summary',async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  const {toPublicOpenAIError}=await import('../server/openai');
  const request={mode:'round',title:'책',author:'작가',rounds:summaryInput([initial.reviews[0]])};
  const config={apiKey:' "test-placeholder" ',model:' "gpt-5-mini"\n'};
  for(const [status,part,expected] of [
    ['incomplete',{type:'output_text',text:JSON.stringify(text)},'INCOMPLETE'],
    ['completed',{type:'refusal',refusal:'PRIVATE'},'REFUSED'],
    ['completed',{type:'output_text',text:'{broken'},'INVALID_RESULT'],
  ] as const){
    globalThis.fetch=async(_,opts)=>{
      const body=JSON.parse(String(opts?.body));
      assert.equal(new Headers(opts?.headers).get('Authorization'),'Bearer test-placeholder');
      assert.equal(body.model,'gpt-5.4-nano');
      assert.deepEqual(body.reasoning,{effort:'low'});
      return Response.json({object:'response',status,output:[{type:'message',role:'assistant',content:[part]}]});
    };
    await assert.rejects(summarizeReviews(request,config),error=>toPublicOpenAIError(error).code===expected);
  }
});

test('only Firebase expiry refreshes once, and a stale account stops the retry',async t=>{
  const h=await uiHarness('src/components/BookReviews.tsx','BookReviews');
  t.after(h.cleanup);
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  let previous:StoredBookDiscussion=initial;
  const refreshes:boolean[]=[];
  const tokens:string[]=[];
  let switched=false;
  h.auth.currentUser.getIdToken=async(refresh:boolean)=>{
    refreshes.push(refresh);
    if(switched && refresh) h.auth.currentUser={uid:'other'};
    return refresh?'fresh':'old';
  };
  globalThis.fetch=async(_,opts)=>{
    const token=new Headers(opts?.headers).get('Authorization')!;
    tokens.push(token);
    return token==='Bearer old'?new Response('',{status:401}):Response.json({summary:text});
  };
  const render=()=>h.render(h.Component,{book:{id:'book',title:'책',author:'작가'},previous,reviews:previous.reviews,
    persist:async(change:DiscussionChange)=>{previous=write(previous,change);}});
  await control(render(),'button','이번 회차 요약').props.onClick();
  assert.deepEqual(tokens,['Bearer old','Bearer fresh']);
  assert.deepEqual(refreshes,[false,true]);
  assert.equal(previous.reviewSummaries!['2'].overview,text.overview);
  switched=true;
  await control(render(),'button','전체 토론 요약').props.onClick();
  assert.match(textOf(render()),/계정이 바뀌었어요/);
  assert.equal(tokens.length,3);
  assert.equal(previous.reviewSummaries!.final,undefined);
});

test('round, book and personal failures keep notes intact and never display untrusted error bodies',async t=>{
  const h=await uiHarness('src/components/BookReviews.tsx','BookReviews');
  t.after(h.cleanup);
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  const previous=write(initial,action('2'));
  let saves=0;
  const render=()=>h.render(h.Component,{book:{id:'book',title:'책',author:'작가'},previous,reviews:previous.reviews,persist:async()=>{saves++;}});
  globalThis.fetch=async()=>Response.json({code:'QUOTA',error:'PRIVATE'},{status:503});
  await control(render(),'button','이번 회차 다시 요약').props.onClick();
  assert.match(textOf(render()),/사용 한도/);
  assert.match(textOf(render()),/두 관점/);
  await control(render(),'button','한 줄 평 만들기').props.onClick();
  assert.match(textOf(render()),/한 줄 평을 만들지 못했어요. AI 사용 한도/);
  globalThis.fetch=async()=>new Response('PRIVATE gateway',{status:504});
  await control(render(),'button','전체 토론 요약').props.onClick();
  assert.match(textOf(render()),/응답 시간이/);
  globalThis.fetch=async()=>Response.json({summary:{overview:'잘못된 응답'}});
  await control(render(),'button','전체 토론 요약').props.onClick();
  assert.match(textOf(render()),/응답 형식/);
  assert.doesNotMatch(textOf(render()),/PRIVATE/);
  assert.equal(saves,0);
});

test('unavailable model aliases are resolved before any request, with other configured models preserved',async t=>{
  const {readingModel}=await import('../server/aiModel');
  const {generateBookQuestion}=await import('../server/bookQuestion');
  const {createDiscussionSummary}=await import('../server/openai');
  assert.equal(readingModel(),'gpt-5.4-nano');
  assert.equal(readingModel(' ', 'gpt-5-mini-2025-08-07'),'gpt-5.4-nano');
  assert.equal(readingModel('gpt-4.1-mini','gpt-5-mini'),'gpt-4.1-mini');
  assert.equal(readingModel(undefined,undefined,'gpt-5.6-terra'),'gpt-5.6-terra');
  const original=globalThis.fetch;
  const prior=process.env.OPENAI_MODEL;
  t.after(()=>{
    globalThis.fetch=original;
    if(prior===undefined) delete process.env.OPENAI_MODEL;
    else process.env.OPENAI_MODEL=prior;
  });
  process.env.OPENAI_MODEL='gpt-5-mini';
  const models:string[]=[];
  globalThis.fetch=async(_,opts)=>{
    const body=JSON.parse(String(opts?.body));
    models.push(body.model);
    if(body.model==='gpt-5-mini') return Response.json({error:{code:'model_not_found'}},{status:404});
    const output=body.text?.format ? JSON.stringify(text) : '어떤 선택을 했을까요?';
    return Response.json({object:'response',status:'completed',output:[
      {type:'message',role:'assistant',content:[{type:'output_text',text:output,annotations:[]}]},
    ]});
  };
  const config={apiKey:'test-placeholder'};
  const input={title:'책',author:'작가',rounds:summaryInput([initial.reviews[0]])};
  for(const mode of ['round','book']){
    assert.deepEqual(await createDiscussionSummary({...input,mode},config),text);
  }
  assert.deepEqual(await createDiscussionSummary({...input,mode:'personal',rounds:[{...input.rounds[0],b:''}]},config),
    {...text,common:'',difference:''});
  await generateBookQuestion({title:'책'},config);
  await createDiscussionSummary({content:'독서 토론'},config);
  assert.deepEqual(models,Array(5).fill('gpt-5.4-nano'));
});
