import test from 'node:test';
import assert from 'node:assert/strict';
import { control, nodes, textOf, uiHarness } from './uiHarness';
import { generateBookQuestion, questionResponse } from '../server/bookQuestion';

test('question requests require login and validate inputs before contacting the model', async () => {
  assert.equal((await questionResponse(undefined,{title:'책'},{})).status,401);
  for (const payload of [null, {title:' '}, {title:'책',author:1}, {title:'책',previous:'a'.repeat(1001)}])
    await assert.rejects(generateBookQuestion(payload),/INVALID_BOOK/);
});

test('question is visible without a click, only explicit generation sends metadata, replies keep their question', async t => {
  const h=await uiHarness('src/components/BookQuestion.tsx','BookQuestion');
  t.after(h.cleanup);
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  const requests:any[]=[];
  const changes:any[]=[];
  let fail=true;
  const question='영혜의 선택을 어떤 시선으로 읽었나요?';
  globalThis.fetch=async(url,options)=>{
    requests.push([url,JSON.parse(String(options?.body))]);
    return Response.json({question});
  };
  const book={id:'id',title:'채식주의자',author:'한강',notes:'비공개 기록'};
  const render=()=>h.render(h.Component,{book,persist:async(change:unknown)=>{
    if(fail) throw Error('offline');
    changes.push(change);
  }});
  const click=(name:string)=>control(render(),'button',name).props.onClick();
  const initial=nodes(render()).find(n=>n.type==='p').props.children;
  assert.ok(initial);
  assert.equal(requests.length,0);
  await click('AI 질문 받기');
  assert.deepEqual(requests,[['/api/question',{title:book.title,author:book.author,previous:initial}]]);
  assert.match(textOf(render()),/영혜의 선택/);
  await click('답변 남기기');
  const input=()=>nodes(render()).find(n=>n.type==='textarea');
  input().props.onChange({target:{value:'내 답변'}});
  assert.ok(control(render(),'button','다른 질문 추천').props.disabled);
  await click('답변 저장');
  assert.equal(input().props.value,'내 답변');
  fail=false;
  await click('답변 저장');
  assert.equal(changes[0].kind,'reflection');
  assert.equal(changes[0].entry.question,question);
  assert.equal(changes[0].entry.content,'내 답변');
  assert.equal(requests.length,1);
  globalThis.fetch=async()=>Response.json({error:'offline'},{status:503});
  await click('다른 질문 추천');
  assert.match(textOf(render()),/영혜의 선택/);
  assert.match(textOf(render()),/불러오지 못했어요/);
});

test('logout or account change during token retrieval never sends a question', async t => {
  const h = await uiHarness('src/lib/requestQuestion.ts', 'requestQuestion');
  t.after(h.cleanup);
  const old = globalThis.fetch;
  t.after(() => { globalThis.fetch = old; });
  let requests = 0;
  globalThis.fetch = async () => { requests++; return Response.json({question:'테스트'}); };
  for (const next of [null, {uid:'partner'}]) {
    h.auth.currentUser = {uid:'mina', getIdToken:async () => {
      h.auth.currentUser = next;
      return 'test-token';
    }};
    await assert.rejects(h.Component('mina','책','저자',''), /계정이 변경/);
  }
  assert.equal(requests, 0);
});
