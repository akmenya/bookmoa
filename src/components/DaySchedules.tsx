import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { validSchedule, type Schedule, type ScheduleDraft } from '@/lib/schedules';
import type { ScheduleData } from '@/hooks/useSchedules';

const input = 'mt-1 block w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-slate-600';

export function DaySchedules({day, data, select}: {key?:string; day:string; data:ScheduleData; select:(day:string)=>void}) {
  const {user,partner} = useAuth();
  const {getActiveBooks} = useData();
  const books = getActiveBooks();
  const events = data.rows.filter(row => row.day === day);
  const blank = {day,title:'',time:'',bookId:''};
  const [draft,setDraft] = useState<ScheduleDraft>(blank);
  const [original,setOriginal] = useState<Schedule>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const pending = useRef(false);
  const title = useRef<HTMLInputElement>(null);
  function edit(row?: Schedule) {
    setDraft(row ?? blank);
    setOriginal(row);
    setError('');
    if (row) title.current?.focus();
  }
  async function submit(event:FormEvent, remove?: Schedule) {
    event.preventDefault();
    if (pending.current || (!remove && !validSchedule(draft))) return;
    if (remove && !window.confirm('‘' + remove.title + '’ 일정을 삭제할까요?')) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await data.save(remove ?? draft,remove ?? original,!!remove);
      if (!remove || original?.id === remove.id) edit();
      if (!remove && draft.day !== day) select(draft.day);
    } catch {
      setError('저장하지 못했어요. 일정이 변경됐는지 확인하고 다시 시도해 주세요.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return <section className="py-5 text-sm" aria-label="이날의 일정">
    <h3 className="mb-3 font-bold">일정 {events.length > 0 && <span className="text-slate-500">{events.length}</span>}</h3>
    {events.map(row => {
      const own = row.authorId === user?.uid;
      const book = books.find(item=>item.id===row.bookId);
      return <article key={row.id} className="mb-3 rounded-xl bg-slate-100 p-4">
        <div className="mb-1 flex items-center gap-2 text-xs text-slate-600">
          <span>{row.time || '종일'} · {own ? '나' : partner?.nickname || partner?.displayName || '파트너'}</span>
          {own && <>
            <button className="ml-auto p-1" disabled={busy} onClick={()=>edit(row)}>수정</button>
            <button className="p-1" disabled={busy} onClick={event=>void submit(event,row)}>삭제</button>
          </>}
        </div>
        <strong className="block [overflow-wrap:anywhere]">{row.title}</strong>
        {book && <Link className="mt-2 block text-xs text-slate-600 underline underline-offset-4" to={'/library/'+encodeURIComponent(book.id)}>{book.title}</Link>}
      </article>;
    })}
    {data.failed && <p role="alert">일정을 불러오지 못했어요. <button onClick={data.retry} className="underline">다시 시도</button></p>}
    <form onSubmit={event=>void submit(event)}>
      <fieldset disabled={data.loading || data.failed || busy} className="min-w-0 space-y-3">
        <input ref={title} className={input} aria-label="일정 제목" required maxLength={100} placeholder="일정 제목" value={draft.title}
          onChange={event=>setDraft({...draft,title:event.target.value})} />
        <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
          <label className="min-w-0">날짜<input type="date" required min="1900-01-01" max="2199-12-31" className={input}
            value={draft.day} onChange={event=>setDraft({...draft,day:event.target.value})}/></label>
          <label className="min-w-0">시간 (선택)<input type="time" className={input} value={draft.time}
            onChange={event=>setDraft({...draft,time:event.target.value})}/></label>
        </div>
        <select className={input} aria-label="관련 책" value={draft.bookId} onChange={event=>setDraft({...draft,bookId:event.target.value})}>
          <option value="">관련 책 (선택)</option>
          {draft.bookId && !books.some(b=>b.id===draft.bookId) && <option value={draft.bookId}>서재에 없는 책</option>}
          {books.map(book=><option key={book.id} value={book.id}>{book.title}</option>)}
        </select>
        <div className="flex items-center justify-end gap-3">
          {original && <button type="button" onClick={()=>edit()}>취소</button>}
          <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50" disabled={!validSchedule(draft)}>
            {busy ? '저장 중…' : original ? '수정 저장' : '일정 등록'}
          </button>
        </div>
      </fieldset>
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
    </form>
  </section>;
}
