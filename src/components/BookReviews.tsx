import { alertAnchor } from '@/lib/alertAnchor';
import { useLocation } from 'react-router-dom';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, PenLine, Plus, Sparkles } from 'lucide-react';
import { useReviewLine } from '@/hooks/useReviewLine';
import { createBookDraft } from '@/hooks/useBookDraft';
import { useAuth } from '@/contexts/AuthContext';
import { koreaDay } from '@/lib/readingCalendar';
import { discussionThought, type StoredBookDiscussion, orderedRounds, reviewError, type BookReview, type DiscussionChange, type ReviewDraft } from '@/lib/discussions';

import { sourceRounds, sourceVersion, summaryInput } from '@/lib/reviewSummary';
import { SummaryRequestError } from '@/lib/summaryErrors';
import { previewSummary, requestReviewSummary } from '@/lib/requestReviewSummary';

type SummaryWrite = Extract<DiscussionChange, {kind:'reviewSummary'}>;
type SummaryIssue = {message: string; retry?: SummaryWrite};

type Props = {
  book: {id: string; title: string; author: string};
  reviews?: BookReview[];
  previous?: StoredBookDiscussion | null;
  persist: (change: DiscussionChange) => Promise<StoredBookDiscussion>;
};

const inputStyle = 'mt-2 block w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm font-normal text-gray-900 outline-none focus:border-slate-600';
const primary = 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2.5 text-sm text-white hover:bg-gray-700 disabled:opacity-40';

const useReviewDraft = createBookDraft<ReviewDraft>();

export function BookReviews({ book, reviews = [], previous = null, persist }: Props) {
  const { user, partner, spaceId } = useAuth();
  const {draft, saving, edit: setDraft, commit} = useReviewDraft(spaceId, user?.uid, book?.id);
  const lines = useReviewLine(book, user?.uid, persist);
  const [expanded, setExpanded] = useState<string | null>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [summarizing, setSummarizing] = useState('');
  const summaryPending = useRef(false);
  const [summaryIssues, setSummaryIssues] = useState<Record<string, SummaryIssue | undefined>>({});
  const today = koreaDay(new Date().toISOString());
  const rounds = orderedRounds(reviews);
  const final = reviews.find(review => review.id === 'final');
  const {key, hash, search} = useLocation();
  const target = rounds.find(round => hash === '#' + alertAnchor('review', round.id))?.id;
  useEffect(() => {
    if (target) setExpanded(target);
  }, [key, target]);
  const active = expanded === undefined ? rounds.at(-1)?.id : expanded;
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!user || opened.current === key) return;
    opened.current = key;
    if (draft) return;
    const intent = new URLSearchParams(search).get('write');
    if (intent === 'new') start();
    if (intent === 'reply' && partner) {
      const review = reviews.find(item => hash === '#' + alertAnchor('review', item.id));
      if (review?.notes[partner.uid]?.content.trim() && !review.notes[user.uid]?.content.trim()) {
        start(review, review.id === 'final');
      }
    }
  }, [key, hash, search, user, partner, reviews, draft]);
  if (!user) return null;

  const members = [user, partner].filter(member => !!member);
  // Older versions copied the first memo into the author's thought card.
  const earlier = members.flatMap(member => {
    const content = discussionThought(previous, member.uid, members).trim();
    if (!content || content === final?.notes[member.uid]?.content.trim() ||
        previous?.reflections?.some(entry => entry.authorUid === member.uid && entry.content.trim() === content)) return [];
    return [{member, content}];
  });
  const priorText = (uid: string) => earlier.find(item => item.member.uid === uid)?.content;

  function start(original?: BookReview, overall = false) {
    setMessage('');
    setError('');
    setDraft({
      id: original?.id ?? (overall ? 'final' : crypto.randomUUID()),
      day: original?.day ?? today, range: original?.range ?? '',
      content: original?.notes[user.uid]?.content ?? (overall ? priorText(user.uid) ?? '' : ''), original,
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving || reviewError(draft, today)) return;
    setError('');
    try {
      let saved: StoredBookDiscussion | undefined;
      if (!await commit(async () => { saved = await persist({kind: 'review', draft}); })) return;
      const review = saved?.reviews?.find(item => item.id === draft.id);
      if (review && draft.content.trim() !== draft.original?.notes[user.uid]?.content) {
        void lines.generate(review);
      }
      if (draft.id !== 'final') setExpanded(draft.id);
      setMessage(draft.id === 'final' ? '총평을 저장했어요.' : '책평을 저장했어요.');
    } catch (reason) {
      setError(reason instanceof Error && reason.message.startsWith('다른 곳에서') ? reason.message :
        '저장하지 못했어요. 작성한 글은 그대로 있으니 다시 시도해 주세요.');
    }
  }

  function summaryIssue(target: string) {
    const issue = summaryIssues[target];
    const retry = issue?.retry;
    if (retry && (retry.previousTime !== previous?.reviewSummaries?.[target]?.updatedAt ||
        retry.version !== sourceVersion(sourceRounds(reviews, target)))) {
      return {message:'책평이나 요약이 바뀌었어요. 최신 글로 다시 요약해 주세요.'};
    }
    return issue;
  }

  async function summarize(target: string) {
    if (summaryPending.current) return;
    const source = sourceRounds(reviews, target);
    if (!source.length) return;
    summaryPending.current = true;
    setSummarizing(target);
    const report = (issue?: SummaryIssue) => setSummaryIssues(current => ({...current, [target]:issue}));
    let change = summaryIssue(target)?.retry;
    try {
      if (!change) {
        const input = {
          title: book.title, author: book.author || '', rounds: summaryInput(source),
          mode: target === 'final' ? 'book' as const : 'round' as const,
        };
        if (JSON.stringify(input).length > 60000) {
          report({message:'책평이 너무 길어 요약하지 못했어요. 기존 기록은 그대로예요.'});
          return;
        }
        const text = await requestReviewSummary(user.uid, input);
        change = {
          kind:'reviewSummary', target, text, version:sourceVersion(source),
          previousTime:previous?.reviewSummaries?.[target]?.updatedAt, example:previewSummary,
        };
      }
      await persist(change);
      report();
    } catch (reason) {
      if (reason instanceof Error && reason.message.startsWith('책평이나 요약이')) {
        report({message:reason.message});
      } else if (change) {
        report({retry:change, message:'요약은 완성됐지만 저장하지 못했어요. 이 화면에서 다시 저장하면 AI를 다시 호출하지 않아요.'});
      } else {
        const detail = reason instanceof SummaryRequestError ? reason.message : '잠시 후 다시 시도해 주세요.';
        report({message:'요약을 만들지 못했어요. ' + detail + ' 기존 기록은 그대로예요.'});
      }
    } finally {
      setSummarizing('');
      summaryPending.current = false;
    }
  }

  function summaryPanel(target: string) {
    const all = target === 'final';
    const saved = previous?.reviewSummaries?.[target];
    const busy = summarizing === target;
    const issue = summaryIssue(target);
    const label = all ? '전체 토론 요약' : '이번 회차 요약';
    const oneReader = new Set(sourceRounds(reviews, target).flatMap(item => Object.keys(item.notes))).size === 1;
    return <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="journal-action disabled:opacity-50" disabled={!!summarizing}
          onClick={() => summarize(target)}>
          <Sparkles size={15} className="text-amber-700" />
          {issue?.retry ? (busy ? '저장하는 중…' : '요약 다시 저장') : busy ? '요약하는 중…' : saved ? (all ? '전체 다시 요약' : '이번 회차 다시 요약') : label}
          {previewSummary && !saved && <span className="journal-meta">예시</span>}
        </button>
        <span className="journal-meta">{all ? '총 ' + rounds.length + '회 · ' : ''}{oneReader ? '한 사람의 글만 요약해요' : '두 사람의 공통점과 차이'}</span>
      </div>
      {!busy && issue && <p role="alert" className="text-sm text-amber-800">{issue.message}</p>}
      {saved && <div aria-live="polite" className="space-y-3 rounded-xl border border-amber-200/60 bg-[#fffbf2] p-4 sm:p-5">
        <h3 className="flex flex-wrap items-center gap-2 text-sm font-bold">
          {saved.example ? '요약 미리보기 · 예시' : 'AI ' + label}
          {saved.stale && <span className="journal-meta text-amber-800">책평 수정 전 요약</span>}
        </h3>
        <p className="journal-text">{saved.overview}</p>
        {saved.common && <p className="journal-text"><strong className="mr-2">공통점</strong>{saved.common}</p>}
        {saved.difference && <p className="journal-text"><strong className="mr-2">다르게 본 점</strong>{saved.difference}</p>}
      </div>}
    </div>;
  }

  function notes(review?: BookReview, isOverall = false) {
    const mine = review?.notes[user.uid];
    return <div className={isOverall ? '' : 'space-y-3 pb-4'}>
      <div className="grid gap-3 sm:grid-cols-2">
        {[user, partner].map((member, i) => {
          const note = member && review?.notes[member.uid];
          const manual = member && previous?.linesByReview?.[review?.id ?? 'final']?.[member.uid];
          const rating = isOverall && member && previous?.ratingsByUid?.[member.uid];
          const task = !i && note ? lines.status(review) : undefined;
          const prior = member && isOverall && priorText(member.uid);
          return <div key={member?.uid ?? 'partner'} id={i === 1 && note ? alertAnchor('review', review.id) : undefined}
            className="min-w-0 rounded-xl bg-gray-50 p-4 sm:p-5">
            <h4 className="mb-2 text-sm font-bold text-gray-900">{member?.nickname || member?.displayName || (i ? '파트너' : '나')}
              {!!rating && <span className="ml-2 text-xs text-amber-700">★ {rating}</span>}
            </h4>
            {note || prior ? <p id={prior && !note ? alertAnchor('thought', member.uid) : undefined} className="journal-text">{note?.content || prior}</p>
              : !manual && <p className="journal-text text-gray-500">{i ? '아직 남긴 글이 없어요.' : isOverall ? '책을 읽고 남은 생각을 적어 보세요.' : '내 생각도 남겨 보세요.'}</p>}
            {manual && <div className={note || prior ? 'mt-4 border-t border-slate-200 pt-3' : ''}>
              <p className="mb-1 text-xs font-bold text-slate-500">한 줄 평</p>
              <p className="journal-text">{manual.text}</p>
            </div>}
            {note?.oneLine ? <div className="mt-4 border-t border-slate-200 pt-3">
              <p className="mb-1 text-xs font-bold text-slate-500">{note.oneLine.example ? '한 줄 평 · 예시' : 'AI 한 줄 평'}</p>
              <p className="journal-text">{note.oneLine.text}</p>
            </div> : !i && note && <div aria-live="polite" className="mt-3 text-xs text-slate-600">
              {task?.error && <p className="mb-2 text-amber-800">{task.error}</p>}
              <button type="button" disabled={task?.busy} onClick={() => lines.generate(review)}
                className="inline-flex items-center gap-1 py-1 hover:text-black">
                <Sparkles size={13}/>{task?.busy ? '한 줄 평 정리 중…' : task?.retry ? '한 줄 평 다시 저장' : task?.error ? '한 줄 평 다시 만들기' : '한 줄 평 만들기'}
              </button>
            </div>}
            {prior && (note ? <details className="mt-3 border-t border-gray-200 pt-3">
              <summary className="journal-meta cursor-pointer">이전 감상 보기</summary>
              <p id={alertAnchor('thought', member.uid)} className="journal-text mt-2">{prior}</p>
            </details> : <p className="journal-meta mt-2">이전 감상</p>)}
          </div>;
        })}
      </div>
      {!isOverall && <div className="flex justify-end">
        <button onClick={() => start(review)} className="inline-flex items-center gap-1.5 py-1 text-sm text-slate-600 hover:text-black">
          <PenLine size={15} />{mine ? '날짜와 내 글 수정' : '내 글 남기기'}
        </button>
      </div>}
    </div>;
  }

  const overall = draft?.id === 'final';
  const issue = draft && reviewError(draft, today);
  return <section id="alert-reviews" aria-label="책평" className="space-y-5 text-gray-900">
    <div className="flex items-center justify-between gap-3">
      <h2 className="journal-heading">책평 <span className="journal-meta">{rounds.length}회</span></h2>
      <button className="journal-action" onClick={() => start()}><Plus size={16} />책평 추가</button>
    </div>
    {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
    {rounds.length === 0 ? <p className="journal-text text-gray-500">한 장씩, 또는 한 권씩 나눈 대화를 기록해 보세요.</p>
      : <div className="divide-y divide-gray-100 border-t border-gray-100">
      {rounds.map((review, i) => {
        const open = active === review.id;
        return <article key={review.id}>
          <button aria-expanded={open} onClick={() => setExpanded(open ? null : review.id)}
            className="flex w-full items-center gap-3 py-5 text-left text-sm sm:gap-5">
            <span className="shrink-0 rounded-md bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700">{i+1}회</span>
            <span className="min-w-0 flex-1 truncate font-bold">{review.range || '독서 토론'}</span>
            <time dateTime={review.day} className="journal-meta shrink-0">{review.day.replaceAll('-', '.')}</time>
            <ChevronDown size={16} className={open ? 'rotate-180' : ''} />
          </button>
          {open && <div className="pb-5">
            {notes(review)}
            {summaryPanel(review.id)}
          </div>}
        </article>;
      })}
    </div>}
    <section className="space-y-4 border-t border-gray-100 pt-7">
      <div className="flex items-center justify-between gap-3">
        <h2 className="journal-heading">책 전체 총평
          {final && <time className="journal-meta" dateTime={final.day}>{final.day.replaceAll('-', '.')}</time>}
        </h2>
        <button onClick={() => start(final, true)} className="journal-action">
          <PenLine size={15} />{final?.notes[user.uid] ? '총평 수정' : '총평 남기기'}
        </button>
      </div>
      {notes(final, true)}
      {rounds.length > 0 && summaryPanel('final')}
      {(previous?.sharedSummary || previous?.summarySourcesByUid?.[user.uid]?.content) && <details className="text-sm text-slate-600">
        <summary className="cursor-pointer">이전 대화 기록 보기</summary>
        {previous.sharedSummary && <p className="journal-text mt-3"><strong>이전 요약</strong>{'\n'}{previous.sharedSummary}</p>}
        {previous.summarySourcesByUid?.[user.uid]?.content && <p className="journal-text mt-3">
          <strong>내가 저장한 원문</strong>{'\n'}{previous.summarySourcesByUid[user.uid].content}
        </p>}
      </details>}
    </section>
    {draft && <dialog aria-labelledby="review-heading" ref={node => { if (node && !node.open) node.showModal(); }}
      onCancel={event => {event.preventDefault(); if (!saving) setDraft(null);}}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl bg-white p-5 text-gray-900 shadow-xl backdrop:bg-black/25 backdrop:backdrop-blur-sm sm:p-7">
      <h3 id="review-heading" className="mb-5 text-lg font-bold">{overall ? '책 전체 총평' : draft.original ? '책평 기록' : '새 책평'}</h3>
      <form onSubmit={save}>
        <fieldset disabled={saving} className="min-w-0 space-y-5 text-sm font-medium">
          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <label className="min-w-0">{overall ? '총평 날짜' : '토론 날짜'}
              <input className={inputStyle} type="date" required min="1900-01-01" max={today} value={draft.day}
                onChange={e => setDraft({...draft,day:e.target.value})} />
            </label>
            {!overall && <label className="min-w-0">읽은 범위 또는 주제 <span className="text-xs text-gray-500">(선택)</span>
              <input className={inputStyle} value={draft.range} placeholder="예) 1~3장, 1권 전체"
                onChange={e => setDraft({...draft, range:e.target.value})} />
            </label>}
          </div>
          {!overall && <p className="-mt-2 text-xs font-normal leading-5 text-slate-500">두 사람이 함께 쓰는 날짜와 범위예요. 토론 날짜순으로 회차가 정해져요.</p>}
          <label className="block">{overall ? '나의 총평' : '나의 책평'}
            <textarea required rows={7} className={inputStyle + ' resize-y leading-7'} value={draft.content}
              placeholder={overall ? '책을 다 읽고 나서도 남은 생각은 무엇인가요?' : '기억에 남는 대화나 서로 다르게 읽은 부분을 적어 보세요.'}
              onChange={e => setDraft({...draft,content:e.target.value})} />
          </label>
          <p className="text-xs font-normal text-slate-500">{previewSummary ? '저장하면 한 줄 평 예시가 표시돼요.' : '저장하면 AI가 내 글만 한 문장으로 정리해요.'}</p>
          {(error || (issue && draft.content.trim())) && <p role="alert" className="text-sm text-amber-800">{error || issue}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setDraft(null)} className="rounded-lg px-4 py-2 text-gray-600 hover:bg-gray-100">취소</button>
            <button type="submit" disabled={!!issue} className={primary}>{saving ? '저장 중…' : overall ? '총평 저장' : '책평 저장'}</button>
          </div>
        </fieldset>
      </form>
    </dialog>}
  </section>;
}
