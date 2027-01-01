import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { koreaDay } from '@/lib/readingCalendar';
import { periodChanges, periodDraft, periodError, readingSwitchPrompt, type PeriodDraft } from '@/lib/readingPeriod';
import type { Book, BookStatus } from '@/types';

const fieldStyle = 'block mt-2 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm font-normal text-gray-900 focus:border-gray-800 focus:outline-none';

export function useReadingPeriod(book: Book | undefined, scope: string, allowStatus: boolean) {
  const { books, updateBook } = useData();
  const [editor, setEditor] = useState<{ original: Book; scope: string; draft: PeriodDraft } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const today = koreaDay(new Date().toISOString());

  function open() {
    if (!book || pending.current) return;
    const draft = periodDraft(book);
    if (draft.status === 'reading' && !draft.start) draft.start = koreaDay(book.createdAt) || today;
    setEditor({original: book, scope, draft});
    setError('');
  }

  if (!book || !editor || editor.original.id !== book.id || scope !== editor.scope) return {open, modal: null};
  const { draft, original } = editor;
  const reading = draft.status === 'reading';
  const issue = periodError(draft, today);
  function change(patch: Partial<PeriodDraft>) {
    setEditor(previous => previous && {...previous, draft: {...previous.draft, ...patch}});
    setError('');
  }
  function switchStatus(status: BookStatus) {
    const patch: Partial<PeriodDraft> = {status};
    if (status === 'reading' && !draft.start) patch.start = today;
    if (status === 'completed' && original.status !== 'completed' && !draft.finish) patch.finish = today;
    change(patch);
  }
  async function save() {
    if (pending.current || issue) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      const changes = periodChanges(original, draft);
      if (changes.status === 'reading') {
        const current = books.find(item => !item.deletedAt && item.status === 'reading' && item.id !== original.id);
        if (current && !window.confirm(readingSwitchPrompt(current, original))) return;
      }
      if (Object.keys(changes).length) await updateBook(original.id, changes, original);
      setEditor(current => current === editor ? null : current);
    } catch {
      setError('책 정보를 변경하지 못했습니다. 다른 사람이 수정했다면 창을 다시 열어 주세요. 입력한 날짜는 그대로 남아 있어요.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  const end = reading ? draft.target : draft.finish;
  const days = draft.start && end && !issue ? (Date.parse(end) - Date.parse(draft.start)) / 86400000 + 1 : 0;
  const modal = (
    <dialog aria-labelledby="period-title" ref={node => { if (node && !node.open) node.showModal(); }}
      onCancel={event => { event.preventDefault(); if (!pending.current) setEditor(null); }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/25 backdrop:backdrop-blur-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 id="period-title" className="text-lg font-semibold">{allowStatus ? '상태 및 독서 기간' : '독서 기간 편집'}</h2>
        <button aria-label="닫기" disabled={saving} onClick={() => setEditor(null)} className="rounded-full p-1.5 hover:bg-gray-100"><X size={18} /></button>
      </div>
      <p className="mt-1 truncate text-sm text-gray-500">{book.title}</p>
      <fieldset disabled={saving} className="mt-6 min-w-0 space-y-4 text-sm font-medium">
        {allowStatus && <label className="block">상태
          <select aria-label="상태" className={fieldStyle} value={draft.status} onChange={e => switchStatus(e.target.value as BookStatus)}>
            <option value="reading">읽는 중</option>
            <option value="completed">완독</option>
            <option value="planned">읽기 예정</option>
          </select>
        </label>}
        {draft.status !== 'planned' && <>
          <label className="block">시작일
            <input aria-label="시작일" className={fieldStyle} type="date" min="1900-01-01" max={today}
              value={draft.start} onChange={e => change({start:e.target.value})} />
          </label>
          <label className="block">{reading ? '완독 목표일 (선택)' : '완독일'}
            <input aria-label={reading ? '완독 목표일' : '완독일'} className={fieldStyle} type="date"
              min={draft.start || '1900-01-01'} max={reading ? '2199-12-31' : today} value={end}
              onChange={e => change(reading ? {target:e.target.value} : {finish:e.target.value})} />
          </label>
          {days > 0 && <p className="text-xs font-normal text-gray-500">{reading ? '목표 기간' : '독서 기간'} · 총 {days}일</p>}
        </>}
      </fieldset>
      {(issue || error) && <p role="alert" className="mt-4 text-sm text-amber-800">{issue || error}</p>}
      <button disabled={saving || !!issue} onClick={save}
        className="mt-6 w-full rounded-lg bg-gray-900 py-3 text-sm font-medium text-white disabled:opacity-40">
        {saving ? '저장 중...' : '저장'}
      </button>
    </dialog>
  );
  return {open, modal};
}
