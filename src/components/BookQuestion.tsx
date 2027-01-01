import { useRef, useState } from 'react';
import { PenLine, RefreshCw, Sparkles } from 'lucide-react';
import { createBookDraft } from '@/hooks/useBookDraft';
import { useAuth } from '@/contexts/AuthContext';
import { initialQuestion, requestQuestion, sampleMode } from '@/lib/requestQuestion';
import type { DiscussionChange } from '@/lib/discussions';
import type { Book } from '@/types';

type Props = {
  book: Book;
  persist: (change: DiscussionChange) => Promise<unknown>;
};

const useAnswerDraft = createBookDraft<{question: string; generated: boolean; answer: string}>();
const recent = new Map<string, string>();

export function BookQuestion({book, persist}: Props) {
  const {user, spaceId} = useAuth();
  const key = JSON.stringify([user?.uid, spaceId, book.id, book.title, book.author]);
  const {draft, saving, edit, commit} = useAnswerDraft(spaceId, user?.uid, book.id);
  const [question, setQuestion] = useState(() => draft?.question ?? recent.get(key) ?? initialQuestion(book.title, book.author));
  const [generated, setGenerated] = useState(() => draft?.generated ?? recent.has(key));
  const [asking, setAsking] = useState(false);
  const busy = asking ? 'question' : saving ? 'answer' : null;
  const answer = draft?.answer ?? '';
  const [open, setOpen] = useState(!!draft);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const pending = useRef(false);
  if (!user) return null;

  async function nextQuestion() {
    if (pending.current || saving || answer.trim()) return;
    pending.current = true;
    if (draft) edit(null);
    setAsking(true);
    setError('');
    setSaved(false);
    try {
      const next = await requestQuestion(user.uid, book.title, book.author, question);
      recent.set(key, next);
      setQuestion(next);
      setGenerated(true);
    } catch {
      setError('AI 질문을 불러오지 못했어요. 지금 질문에 답하거나 잠시 후 다시 시도해 주세요.');
    } finally {
      setAsking(false);
      pending.current = false;
    }
  }

  async function save() {
    if (pending.current || !answer.trim()) return;
    pending.current = true;
    setError('');
    const now = new Date();
    try {
      const savedAnswer = await commit(() => persist({kind:'reflection', entry:{
        id:'ref_' + crypto.randomUUID(), title:'질문에 남긴 답변', question, content:answer.trim(),
        author:user.nickname || user.displayName || '나', authorUid:user.uid,
        date:now.toLocaleDateString('ko-KR'), createdAt:now.toISOString(),
      }}));
      if (!savedAnswer) return;
      setOpen(false);
      setSaved(true);
    } catch {
      setError('답변을 저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      pending.current = false;
    }
  }

  return <section aria-label="이 책의 질문" className="space-y-4 rounded-2xl border border-amber-200/60 bg-[#fffbf2] p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="journal-heading items-center">
        <Sparkles size={18} className="text-amber-700" aria-hidden="true" />
        <span className="sr-only">{sampleMode ? 'AI가 건네는 질문 예시' : generated ? 'AI가 건네는 질문' : '오늘의 질문'}</span>
      </h2>
      <button onClick={nextQuestion} disabled={!!busy || !!answer.trim()}
        className="inline-flex items-center gap-1.5 py-1 text-sm text-amber-900 hover:underline disabled:opacity-50">
        <RefreshCw size={15} className={busy === 'question' ? 'animate-spin' : ''} />
        {busy === 'question' ? '질문 만드는 중…' : sampleMode || generated ? '다른 질문 추천' : 'AI 질문 받기'}
      </button>
    </div>
    <p aria-live="polite" className="journal-text break-keep">{question}</p>
    {error && <p role="alert" className="text-sm text-amber-900">{error}</p>}
    {saved && <p role="status" className="text-sm text-emerald-800">질문과 답변을 독서 메모에 저장했어요.</p>}
    {open ? <div className="space-y-3">
      <textarea autoFocus rows={3} aria-label="질문에 대한 답변" value={answer} disabled={!!busy}
        onChange={e => edit(e.target.value ? {answer:e.target.value, question, generated} : null)} placeholder="이 질문을 읽고 떠오른 생각을 적어 보세요."
        className="journal-text block w-full resize-y rounded-lg border border-gray-200 bg-white p-3 outline-none focus:border-slate-600" />
      <div className="flex justify-end gap-2">
        <button disabled={!!busy} onClick={() => setOpen(false)} className="px-3 text-sm text-slate-600">접기</button>
        <button disabled={!!busy || !answer.trim()} onClick={save}
          className="rounded-lg bg-gray-900 px-4 py-2 text-sm text-white disabled:opacity-40">
          {busy === 'answer' ? '저장 중…' : '답변 저장'}
        </button>
      </div>
    </div> : <button disabled={!!busy} onClick={() => {setSaved(false); setOpen(true);}} className="journal-action">
      <PenLine size={15} />{answer ? '이어서 쓰기' : '답변 남기기'}
    </button>}
  </section>;
}
