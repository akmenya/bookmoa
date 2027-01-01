import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, PenLine, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useBookDiscussion } from '@/hooks/useBookDiscussion';
import { bindingFor } from '@/lib/readingShelf';
import { pageLine, reviewPages } from '@/lib/reviewPages';
import type { Book } from '@/types';
import { saveDiscussion } from '@/lib/saveDiscussion';
import { ReviewStars } from './ReviewStars';
import { Jacket } from './ReadingShelf';
import './ReviewBook.css';

type PageDraft = {
  target: string;
  original: {text: string; rating: number};
  text: string;
  rating: number;
  writing: boolean;
};

type ReviewBookProps = {book: Book; origin: DOMRect; close: () => void};

export function ReviewBook(props: ReviewBookProps) {
  const {user, spaceId} = useAuth();
  return <Fragment key={JSON.stringify([spaceId, props.book.id, user?.uid])}>
    <ReviewSpread {...props}/>
  </Fragment>;
}

function ReviewSpread({book, origin, close}: ReviewBookProps) {
  const {user, partner, spaceId} = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const spread = useRef<HTMLDivElement>(null);
  const {status, data} = useBookDiscussion(spaceId, book.id, user?.uid);
  const [selected, setSelected] = useState<string>();
  const members = [user, partner];
  const pages = reviewPages(data, members.filter(Boolean));
  const [draft, setDraft] = useState<PageDraft>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const index = Math.max(0, pages.findIndex(item => item.id === (draft?.target ?? selected)));
  const page = pages[index];

  const saved = {
    text: data?.linesByReview?.[page.id]?.[user?.uid]?.text ?? '',
    rating: data?.ratingsByUid?.[user?.uid] ?? 0,
  };
  const current: PageDraft = draft ?? {target:page.id, original:saved, ...saved, writing:false};
  const dirty = current.rating !== current.original.rating || current.text.trim() !== current.original.text;
  const length = Array.from(current.text).length;

  function cancel() {
    setError('');
    setDraft(undefined);
  }

  function canLeave() {
    return !saving && (!dirty || window.confirm('저장하지 않은 변경사항을 버릴까요?'));
  }

  async function save() {
    if (!user || status !== 'ready' || !dirty || saving || length > 90) return;
    setSaving(true);
    setError('');
    try {
      const {target, rating, text, original} = current;
      await saveDiscussion(spaceId, book.id, user, members.filter(Boolean),
        {kind:'pageReview', target, rating, text, original});
      setSelected(target);
      cancel();
    } catch (cause) {
      setError(cause instanceof Error && cause.message.startsWith('다른 곳에서') ? cause.message : '저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  }

  useLayoutEffect(() => {
    if (draft?.writing) input.current?.focus();
  }, [draft?.writing]);

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const sheet = spread.current!;
    const box = sheet.getBoundingClientRect();
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // The closed book occupies the right half of the spread as the cover turns.
      const x = origin.left + origin.width / 2 - box.left - box.width * .75;
      const y = origin.top + origin.height / 2 - box.top - box.height / 2;
      sheet.animate([
        {transform:'translate(' + x + 'px,' + y + 'px) scale(' + 2*origin.width/box.width + ',' + origin.height/box.height + ')'},
        {transform:'translateX(-22%) scale(.94)', offset:.32},
        {transform:'none'},
      ], {duration:800, easing:'cubic-bezier(.22,.65,.34,1)'});
    }
    return () => el.close();
  }, [origin]);

  const step = (offset: number) => {
    const next = pages[index + offset];
    if (next && canLeave()) {cancel(); setSelected(next.id);}
  };
  return <dialog className="review-book" aria-label={book.title + ' 한 줄 평'} ref={dialog}
    onCancel={event => {event.preventDefault(); if (canLeave()) close();}}
    onClick={event => {if (event.target === dialog.current && canLeave()) close();}}
    onKeyDown={event => {
      if (event.target instanceof HTMLTextAreaElement) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        step(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }}>
    <div className="review-book-inner">
      <div className="review-book-title">
        <h2>{book.title}</h2>
        <button type="button" aria-label="책 닫기" onClick={() => {if (canLeave()) close();}}><X size={20}/></button>
      </div>
      <div className="review-spread" ref={spread}>
        <div className="review-cover" aria-hidden="true"><Jacket book={book} binding={bindingFor(book)}/></div>
        {members.map((member,i) => {
          const note = member && page.notes[member.uid];
          const mine = i === 0 && !!user && status === 'ready';
          const manual = member && data?.linesByReview?.[page.id]?.[member.uid]?.text;
          const line = manual || pageLine(note);
          const writing = mine && (!line || current.writing);
          const label = member?.nickname || member?.displayName || (i ? '파트너' : '나');
          return <section className="review-leaf" key={i} aria-label={label + '의 한 줄 평'}>
            <h3>{label}</h3>
            <ReviewStars rating={mine ? current.rating : data?.ratingsByUid?.[member?.uid] ?? 0}
              disabled={saving} onChange={mine ? rating => setDraft({...current, rating}) : undefined}/>
            <div key={page.id} className="review-leaf-text">
              {writing ? <textarea ref={input} rows={2} aria-label="내 한 줄 평" placeholder="한 줄 평을 남겨 보세요"
                disabled={saving} value={current.text}
                onChange={e => setDraft({...current, writing:true, text:e.target.value.replace(/[\r\n]+/g,' ')})}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {e.preventDefault(); save();}
                }}/>
                : status === 'ready' && line ? <>
                  <p>{line}</p>
                  {!manual && note?.oneLine?.example && <small>예시</small>}
                </> : <p className="review-leaf-empty">{status === 'loading' ? '…' : status === 'failed' ? '불러오지 못했어요' : '아직 남긴 글이 없어요'}</p>}
            </div>
            {mine && <div className="review-actions">
              {error && <p role="alert">{error}</p>}
              {dirty || current.writing ? <>
                {writing && <small aria-live="polite" className={length > 90 ? 'over-limit' : ''}>{length}/90</small>}
                <button type="button" disabled={saving} onClick={cancel}>취소</button>
                <button type="button" className="review-save" disabled={!dirty || saving || length > 90} onClick={save}>{saving ? '저장 중' : '저장'}</button>
              </> : line && <button type="button" onClick={() => setDraft({...current, writing:true})}>
                <PenLine size={14}/>{manual ? '수정' : '한 줄 평 쓰기'}
              </button>}
            </div>}
          </section>;
        })}
      </div>
      <div className="review-book-nav">
        {pages.length > 1 && <button aria-label="이전 책평" disabled={!index} onClick={() => step(-1)}><ChevronLeft size={19}/></button>}
        <div aria-live="polite">{page.label}{page.day && <time dateTime={page.day}>{page.day.replaceAll('-', '.')}</time>}</div>
        {pages.length > 1 && <button aria-label="다음 책평" disabled={index === pages.length - 1} onClick={() => step(1)}><ChevronRight size={19}/></button>}
      </div>
      <Link to={'/library/' + encodeURIComponent(book.id)} className="review-book-link" onClick={event => {if (!canLeave()) event.preventDefault();}}>{page.notes[user?.uid] ? '책평 전체 보기' : '책평 보러 가기'}</Link>
    </div>
  </dialog>;
}
