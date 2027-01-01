import test from 'node:test';
import assert from 'node:assert/strict';
import { dayLink, scheduleChange, scheduleRows, validSchedule } from '../src/lib/schedules';
import { uiHarness, nodes, textOf } from './uiHarness';

const draft = {day:'2027-01-01',title:' 첫 토론 ',time:'',bookId:''};
const event = {...scheduleChange('mina',draft),id:'event'};

test('schedules need a title, real date and optional 24-hour time', () => {
  assert.equal(event.title,'첫 토론');
  assert.equal(validSchedule({...draft,day:'2028-02-29',time:'00:00'}),true);
  for (const invalid of [{day:'2027-02-29'},{day:'2027-04-31'},{day:'2027-01-1'},{time:'24:00'},
    {time:'19:60'}, {title:'   '},{title:'가'.repeat(101)}]) {
    assert.throws(()=>scheduleChange('mina',{...draft,...invalid}));
  }
  assert.equal(dayLink(event.day),'/calendar?month=2027-01&day=2027-01-01');
});

test('two members see the same date, only the creator edits or hides, titles are retained', () => {
  const later = {...draft,time:'21:30',bookId:'book'};
  const other = {...scheduleChange('sungmo',later),id:'other'};
  const changed = {...scheduleChange('mina',{...draft,day:'2027-02-01'},event),id:event.id};
  assert.equal(changed.version,2);
  assert.throws(()=>scheduleChange('sungmo',later,event));
  assert.throws(()=>scheduleChange('sungmo',event,event,true));
  const removed = {...scheduleChange('mina',changed,changed,true),id:event.id};
  assert.equal(removed.title,changed.title);
  assert.throws(()=>scheduleChange('mina',draft,removed));
  assert.deepEqual(scheduleRows([other,event,changed],'2027-01-01','2027-01-31'),[event,other]);
  assert.deepEqual(scheduleRows([other,removed],'2027-01-01','2027-02-01'),[other]);
});

test('schedule list only offers author controls on the selected date', async t => {
  const h = await uiHarness('src/components/DaySchedules.tsx','DaySchedules');
  t.after(h.cleanup);
  const props = {day:event.day,data:{rows:[event,{...event,id:'b',day:'2027-01-02',title:'내일 일정'}]}};
  const tree = () => h.render(h.Component,props);
  assert.match(textOf(tree()),/첫 토론/);
  assert.doesNotMatch(textOf(tree()),/내일 일정/);
  assert.deepEqual(nodes(tree()).filter(n=>n.type==='button').map(textOf),['수정','삭제','일정 등록']);
  h.f.authState.user = {uid:'sungmo'};
  assert.match(textOf(tree()),/첫 토론/);
  assert.deepEqual(nodes(tree()).filter(n=>n.type==='button').map(textOf),['일정 등록']);
});

test('schedule subscription scopes the query and writes to this space, retry never exposes old data', async t => {
  const h = await uiHarness('src/hooks/useSchedules.ts','useSchedules');
  t.after(()=>{h.unmount();return h.cleanup();});
  const read = () => h.render(()=>h.Component('2027-01-01','2027-01-31'));
  assert.equal(read().loading,true);
  h.flushEffects();
  const listener = h.f.listeners.at(-1);
  assert.equal(listener.ref.path,'spaces/space/schedules');
  assert.deepEqual(listener.ref.filters.map(f=>f.value),['2027-01-01','2027-01-31']);
  listener.callback({docs:[{id:'event',data:()=>event}]});
  assert.deepEqual(read().rows,[event]);
  await read().save({...draft,time:'10:15'},event);
  assert.equal(h.f.writes[0].ref,'spaces/space/schedules/event');
  assert.equal(h.f.writes[0].data.version,2);
  await read().save(event,event,true);
  assert.equal(h.f.writes[1].data.hidden,true);
  listener.error();
  assert.equal(read().failed,true);
  read().retry();
  assert.equal(read().loading,true);
  assert.deepEqual(read().rows,[]);
  h.flushEffects();
  assert.equal(listener.active,false);
  h.f.authState.spaceId='another';
  assert.equal(read().loading,true);
  h.flushEffects();
  assert.equal(h.f.listeners.at(-1).ref.path,'spaces/another/schedules');
});
