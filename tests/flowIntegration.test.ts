import test from 'node:test';
import assert from 'node:assert/strict';
import { FlowConflictError, retryFlowIntegration, manualFlowDraft, flowImportContext } from '../src/lib/flowIntegration';

test('same person and month re-integrates concurrent material against latest stored thoughts', async () => {
  let stored = { person: '성모', month: '2025-03', materials: ['first'], thought: '첫 생각' };
  let calls = 0;
  const result = await retryFlowIntegration(async () => {
    calls++;
    const context = stored;
    const combined = { ...context, materials: [...context.materials, 'new'], thought: context.thought + ' + 새 생각' };
    if (calls === 1) stored = { ...stored, materials: [...stored.materials, 'concurrent'], thought: '첫 생각 + 동시에 추가한 생각' };
    if (stored !== context) throw new FlowConflictError();
    stored = combined;
    return stored;
  });
  assert.equal(calls, 2);
  assert.deepEqual(result.materials, ['first', 'concurrent', 'new']);
  assert.equal(result.thought, '첫 생각 + 동시에 추가한 생각 + 새 생각');
  assert.equal(result.month, '2025-03');
});

test('persistent conflicts stop after three attempts', async () => {
  let calls = 0;
  await assert.rejects(retryFlowIntegration(async () => { calls++; throw new FlowConflictError(); }), FlowConflictError);
  assert.equal(calls, 3);
});

test('authentication and AI errors do not cause repeated requests', async () => {
  let calls = 0;
  await assert.rejects(retryFlowIntegration(async () => { calls++; throw new Error('로그인이 필요합니다.'); }), /로그인/);
  assert.equal(calls, 1);
});


test('manual save preserves other people and periods without mutating source history', () => {
  const march = { id: 'period_2025-03', kind: 'import' as const, title: '기존 제목', summary: '기존', eventDate: '2025-03', startAt: '2025-03-01', endAt: '2025-03-01', createdAt: '2025-03-01', thoughts: [{ name:'성모', thought:'이전 생각' }, { name:'민아', thought:'민아 생각' }] };
  const april = { ...march, id:'period_2025-04', eventDate:'2025-04', thoughts:[{ name:'성모', thought:'4월 생각' }] };
  const draft = manualFlowDraft([march, april], '2025-03', '성모', '새로운 생각', '새 제목');
  assert.equal(draft.title, '새 제목');
  assert.deepEqual(draft.thoughts, [{name:'성모',thought:'이전 생각\n\n새로운 생각'}, {name:'민아',thought:'민아 생각'}]);
  assert.equal(march.thoughts[0].thought, '이전 생각');
  assert.ok(!draft.summary.includes('4월 생각'));
  assert.equal(draft.eventDate, '2025-03');
});

test('monthly integration includes stored originals, authors, evidence and source names without mutating history', () => {
  const entry = { id:'period_2026-05',summary:'짧은 요약',eventDate:'2026-05',startAt:'2026-05-01',endAt:'2026-05-01',createdAt:'2026-05-01',sourceExcerpt:'요약에 빠진 원문 근거',dateEvidence:'2026년 5월',sourceNames:['old.txt'],thoughts:[{name:'성모',thought:'기존 생각'}],materials:[{id:'old',authorNames:'성모',sourceExcerpt:'상세 원문 전체',dateEvidence:'5월',sourceNames:['original.txt'],createdAt:'2026-05-01'}] };
  const context = flowImportContext([entry]);
  assert.equal(context[0].sourceExcerpt,entry.sourceExcerpt);
  assert.deepEqual(context[0].materials,entry.materials);
  assert.deepEqual(context[0].thoughts,entry.thoughts);
  assert.equal(context[0].materials[0].authorNames,'성모');
  context[0].materials[0].sourceNames.push('new');
  assert.deepEqual(entry.materials[0].sourceNames,['original.txt']);
});

test('oversized originals are rejected instead of silently being truncated to a summary', () => {
  const entry = { id:'large',summary:'요약',startAt:'2026-05-01',endAt:'2026-05-01',createdAt:'2026-05-01',sourceExcerpt:'가'.repeat(400_001) };
  assert.throws(()=>flowImportContext([entry]),/기존 원자료가 너무 많아/);
  assert.equal(entry.sourceExcerpt.length,400_001);
});
