import { alertAnchor } from '@/lib/alertAnchor';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, PenLine, Trash2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/contexts/DataContext';
import { Jacket } from '@/components/shelf/ReadingShelf';
import { Spine, useSpineRatios } from '@/components/shelf/Spine';
import RecommendationComments from '@/components/RecommendationComments';
import { bindingFor } from '@/lib/readingShelf';
import { readingSwitchPrompt } from '@/lib/readingPeriod';
import { changeNote, emptyNote, sameNote, saveWishlistNote } from '@/lib/wishlistNotes';
import type { Book, WishlistNote } from '@/types';
import './WishlistDetail.css';

function FloatingBook({ book }: { book: Book }) {
  const {ratios,measure} = useSpineRatios();
  const binding = bindingFor(book, ratios[book.id]);
  const volume = useRef<HTMLDivElement>(null);
  const { state } = useLocation();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    const el = volume.current!;
    el.closest('main')?.scrollTo({top: 0});
    if (navigation !== 'PUSH' || !state?.origin || !el.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = state.origin;
    const rect = el.getBoundingClientRect();
    const x = from.x - rect.left - rect.width / 2;
    const y = from.y - rect.top - rect.height / 2;
    const scale = from.height / rect.height;
    const pose = (dx: number, dy: number, size: number, turn: number) =>
      'translate(' + dx + 'px,' + dy + 'px) scale(' + size + ') rotateY(' + turn + 'deg)';
    const flight = el.animate([
      { transform: pose(x, y, scale, 90) },
      { transform: pose(x * .9, y * .9 - 28, scale * 1.06, 75), offset: .24 },
      { transform: pose(x * .15, -15, 1.1, 21), offset: .7 },
      { transform: pose(0, 0, 1, 0) },
    ], {duration: 630, easing: 'cubic-bezier(.25,.55,.28,1)'});
    return () => flight.cancel();
  }, [navigation, state]);
  return <div className="wish-volume" ref={volume} aria-hidden="true" style={{
    '--paper': binding.paper, '--ink': binding.ink, '--accent': binding.accent,
    '--cover': binding.aspect + 'em', '--thickness': binding.shelfWidth / binding.height + 'em',
  } as CSSProperties}>
    <span className="shelf-face"><Jacket book={book} binding={binding} /></span>
    <Spine book={book} measure={measure} />
  </div>;
}

function Reasons({book, uid}: {book: Book; uid: string}) {
  const { spaceId, partner } = useAuth();
  const { books, updateBook, deleteBook } = useData();
  const navigate = useNavigate();
  const { state } = useLocation();
  const mine = book.wishlistNotes?.[uid] ?? emptyNote;
  const theirs = partner && book.wishlistNotes?.[partner.uid];
  const [draft, setDraft] = useState<{base: WishlistNote; value: WishlistNote}>();
  const [busy, setBusy] = useState<'save' | 'start' | 'trash'>();
  const [confirmTrash, setConfirmTrash] = useState(false);
  const editing = !!draft || (!mine.recommendation && !theirs?.recommendation);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const value = draft?.value ?? mine;
  const clean = { recommendation: value.recommendation.trim(), motivation: mine.motivation };
  const dirty = !sameNote(mine, clean);
  const conflict = draft && !sameNote(mine, draft.base) && dirty;
  const current = books.find(b => !b.deletedAt && b.status === 'reading');
  const canTrash = book.status === 'planned' && !book.completedAt;

  async function moveToTrash() {
    if (pending.current || !canTrash || !confirmTrash) return;
    pending.current = true;
    setBusy('trash');
    setError('');
    try {
      await deleteBook(book.id, book);
      navigate('/wishlist', { replace: true });
    } catch {
      setError('휴지통으로 옮기지 못했어요. 책의 상태를 확인하고 다시 시도해 주세요.');
    } finally {
      setConfirmTrash(false);
      setBusy(undefined);
      pending.current = false;
    }
  }

  async function submit(start: boolean) {
    if (pending.current || conflict || (dirty && !clean.recommendation)) return;
    if (start && current && !window.confirm(readingSwitchPrompt(current, book))) return;
    pending.current = true;
    setBusy(start ? 'start' : 'save');
    setError('');
    let savingNotes = dirty;
    try {
      if (dirty) {
        if (spaceId) await saveWishlistNote(spaceId, book.id, uid, mine, clean);
        else await updateBook(book.id, { wishlistNotes: changeNote(book, uid, mine, clean) });
        setDraft(undefined);
        savingNotes = false;
      }
      if (start) {
        await updateBook(book.id, {status:'reading', startedAt:book.startedAt || new Date().toISOString()}, book);
        navigate('/current');
      }
    } catch {
      setError(savingNotes ? '저장하지 못했어요. 입력한 내용은 그대로 남아 있어요.' : '읽기 상태를 변경하지 못했어요. 읽고 있는 책을 확인해 주세요.');
    } finally {
      setBusy(undefined);
      pending.current = false;
    }
  }

  return <>
    <div className="flex items-center justify-between text-sm text-slate-600">
      <Link to="/wishlist" className="inline-flex items-center gap-2 py-2 hover:text-black"
        onClick={e => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          if (dirty && !confirm('저장하지 않은 내용을 두고 책장으로 돌아갈까요?')) {
            e.preventDefault();
            return;
          }
          if (state?.origin) {
            e.preventDefault();
            navigate(-1);
          }
        }}>
        <ArrowLeft size={17}/>읽고 싶은 책
      </Link>
      {book.status === 'planned' && <div className="flex items-center gap-1 sm:gap-2">
        {canTrash && <button type="button" disabled={!!busy} aria-label="책 삭제" title="휴지통으로 이동"
          aria-expanded={confirmTrash} onClick={() => setConfirmTrash(!confirmTrash)}
          className="grid size-10 place-items-center rounded-full hover:bg-stone-100 hover:text-red-700">
          <Trash2 size={17}/>
        </button>}
        <button disabled={!!busy || confirmTrash || !!conflict || (dirty && !clean.recommendation)} onClick={() => submit(true)}
          className="inline-flex items-center gap-2 rounded-full bg-stone-100 px-3 py-2 text-gray-900 hover:bg-stone-200 disabled:opacity-50 sm:px-4">
          <BookOpen className="hidden sm:block" size={16}/>{busy === 'start' ? '여는 중…' : dirty ? '저장하고 읽기 시작' : '읽기 시작'}
        </button>
      </div>}
    </div>
    {canTrash && confirmTrash && <div className="mt-3 rounded-xl bg-stone-50 px-4 py-3 text-sm leading-6">
      <p className="font-semibold">이 책을 휴지통으로 옮길까요?</p>
      <p className="text-slate-600">두 사람의 책장, 홈, 라이브러리에서 사라져요. 휴지통에서 복원하면 추천 글과 댓글도 다시 보여요.</p>
      {dirty && <p className="text-amber-800">저장하지 않은 추천 글은 사라져요.</p>}
      <div className="mt-2 flex justify-end gap-4">
        <button type="button" disabled={!!busy} onClick={() => setConfirmTrash(false)} className="py-1">취소</button>
        <button type="button" disabled={!!busy} onClick={moveToTrash} className="py-1 font-semibold text-red-700">휴지통으로 이동</button>
      </div>
    </div>}
    <FloatingBook book={book} />
    <div className="wish-content">
      <div className="text-center">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
          <Link to={'/library/' + encodeURIComponent(book.id)} title="책 정보 보기" className="hover:underline">{book.title}</Link>
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">{[book.author, book.publisher].filter(Boolean).join(' · ')}</p>
      </div>
      {theirs?.recommendation && <section className="mt-8" key={theirs.threadId ?? partner.uid}>
        <div id={alertAnchor('recommendation', theirs.threadId ?? partner.uid)}>
          <p className="text-center text-sm font-medium text-slate-500">{partner.nickname || partner.displayName}님의 추천</p>
          <p className="mt-2 whitespace-pre-wrap text-center text-base leading-7">{theirs.recommendation}</p>
        </div>
        <RecommendationComments book={book} ownerId={partner.uid} threadId={theirs.threadId ?? partner.uid} disabled={!!busy}/>
      </section>}
      <section className="mt-8">
        {editing ? <form onSubmit={event => { event.preventDefault(); void submit(false); }}>
          <textarea aria-label="추천하는 이유" disabled={!!busy}
            className="block w-full resize-y rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-3 text-base leading-6 placeholder:text-stone-400 focus:border-slate-500 focus:bg-white focus:outline-none sm:text-sm"
            rows={2} maxLength={3000} placeholder="추천하는 이유를 적어 주세요." value={value.recommendation}
            onChange={event => {
              setDraft({base:draft?.base ?? mine, value:{...value, recommendation:event.target.value}});
              setError('');
            }}/>
          {conflict && <p role="alert" className="mt-2 text-sm text-amber-800">다른 창에서 글이 바뀌었어요. <button type="button" className="underline"
            onClick={() => setDraft(undefined)}>최신 글 불러오기</button></p>}
          <div className="mt-3 flex items-center justify-end gap-4">
            {(mine.recommendation || theirs?.recommendation) && <button type="button" disabled={!!busy}
              onClick={() => { setDraft(undefined); setError(''); }} className="text-sm text-slate-500">취소</button>}
            <button className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-40"
              disabled={!clean.recommendation || !dirty || !!conflict || !!busy}>{busy === 'save' ? '저장 중…' : '저장'}</button>
          </div>
        </form> : <div className="text-center">
          {mine.recommendation && <p className="whitespace-pre-wrap text-base leading-7">{mine.recommendation}</p>}
          <button type="button" disabled={!!busy} className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
            onClick={() => setDraft({base:mine, value:mine})}>
            <PenLine size={13}/>{mine.recommendation ? '수정' : '나도 추천 글 쓰기'}
          </button>
        </div>}
        {error && <p role="alert" className="mt-2 text-sm text-amber-800">{error}</p>}
        {mine.recommendation && <div key={mine.threadId ?? uid}>
          <RecommendationComments book={book} ownerId={uid} threadId={mine.threadId ?? uid} disabled={!!busy || dirty}/>
        </div>}
      </section>
    </div>
  </>;
}

export default function WishlistDetail() {
  const { id } = useParams();
  const { books, isLoading } = useData();
  const { user, spaceId } = useAuth();
  const book = books.find(b => b.id === id && !b.deletedAt);
  return <article key={JSON.stringify([spaceId, user?.uid, id])} className="mx-auto max-w-[660px] px-5 pt-4 pb-14 text-slate-900 [overflow-wrap:anywhere] sm:px-8 sm:pt-7">
    {isLoading ? <p role="status">책을 불러오고 있어요.</p> : book && user
      ? <Reasons book={book} uid={user.uid}/>
      : <><p>이 책을 찾을 수 없어요.</p><Link className="underline" to="/wishlist">책장으로 돌아가기</Link></>}
  </article>;
}
