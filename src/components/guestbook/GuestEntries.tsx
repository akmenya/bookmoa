import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Heart, MessageCircle, MoreHorizontal, Reply, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { guestDate, guestThreads, type GuestEntry } from '@/lib/guestbook';
import { koreaDay } from '@/lib/readingCalendar';
import type { GuestStore } from '@/lib/guestbookStore';
import type { GuestbookData } from './useGuestbook';
import './Guestbook.css';
import { DaySchedules } from '@/components/DaySchedules';
import type { ScheduleData } from '@/hooks/useSchedules';

const clock = new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit'});

function Photo({store, id}: {store: GuestStore; id: string}) {
  const zoom = useRef<HTMLDialogElement>(null);
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setSrc('');
    store.photo(id).then(url => {
      if (!url?.startsWith('data:image/jpeg;base64,')) throw new Error();
      if (active) setSrc(url);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [store, id, attempt]);
  if (failed) return <button className="guest-retry" onClick={() => setAttempt(n => n+1)}>사진 다시 불러오기</button>;
  return src ? <>
    <button type="button" className="guest-photo" aria-label="첨부 사진 크게 보기" onClick={() => zoom.current?.showModal()}>
      <img src={src} alt="단상 첨부 사진" onError={() => setFailed(true)} />
    </button>
    <dialog className="guest-zoom" ref={zoom} aria-label="첨부 사진" onClick={() => zoom.current?.close()}>
      <button aria-label="사진 닫기" className="guest-icon"><X /></button>
      <img src={src} alt="확대한 첨부 사진" />
    </dialog>
  </>
    : <span className="guest-loading">사진 불러오는 중…</span>;
}

export function GuestStatus({data}: {data: GuestbookData}) {
  if (data.loading) return <p className="guest-loading" role="status">단상을 불러오는 중이에요.</p>;
  if (data.failed) return <p className="guest-loading" role="alert">단상을 불러오지 못했어요. <button className="guest-retry" onClick={data.retry}>다시 시도</button></p>;
  return null;
}

type Props = {entry: GuestEntry; store: GuestStore; interactive?: boolean; onReply?: () => void};

export function GuestPost({entry, store, interactive, onReply}: Props) {
  const {user, partner} = useAuth();
  const {books} = useData();
  const mine = user?.uid === entry.authorId;
  const person = mine ? user : partner?.uid === entry.authorId ? partner : undefined;
  const name = person?.nickname || person?.displayName || '서재 멤버';
  const day = koreaDay(entry.createdAt);
  const liked = !!entry.hearts[user?.uid || ''];
  const count = Object.keys(entry.hearts).length;
  const book = entry.bookId && books.find(b => !b.deletedAt && b.id === entry.bookId);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hide, setHide] = useState(false);
  const [noPhoto, setNoPhoto] = useState(false);
  const time = clock.format(new Date(entry.createdAt));
  async function change(kind: 'hide' | 'heart') {
    setBusy(true);
    setFailed(false);
    try {
      await store.change(entry.id, kind === 'hide' ? {kind} : {kind, liked: !liked});
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return (
    <>
      {person?.photoURL && !noPhoto
        ? <img className="guest-avatar" src={person.photoURL} referrerPolicy="no-referrer" alt="" onError={() => setNoPhoto(true)} />
        : <span className="guest-avatar" aria-hidden="true">{name[0]}</span>}
      <div className="guest-copy">
        <header>
          <strong>{name}</strong>
          {interactive ? <Link className="guest-date" to={'/calendar?month=' + day.slice(0,7) + '&day=' + day}
            title="달력에서 보기"><time dateTime={entry.createdAt}>{day.replaceAll('-', '.')} · {time}</time></Link>
            : <time className="guest-date" dateTime={entry.createdAt}>{time}</time>}
          {mine && interactive && <button className="guest-icon" aria-label="내 글 관리" aria-expanded={hide} onClick={() => setHide(!hide)}><MoreHorizontal /></button>}
        </header>
        {hide && <div className="guest-actions">단상과 달력에서 이 글을 숨길까요?
          <button onClick={() => setHide(false)}>취소</button>
          <button disabled={busy} onClick={() => change('hide')}>숨기기</button>
        </div>}
        {entry.replyTo && onReply && <div className="guest-parent"><Reply size={14} />답글</div>}
        {entry.text && <p>{entry.text}</p>}
        {(book || entry.hasPhoto) && <div className="guest-attachments">
          {entry.hasPhoto && <Photo store={store} id={entry.id} />}
          {book && <Link className="guest-book" to={'/library/' + encodeURIComponent(book.id)}><BookOpen size={15} />{book.title}</Link>}
        </div>}
        {interactive && <footer>
          <button type="button" disabled={busy} aria-label={liked ? '하트 취소' : '하트'} aria-pressed={liked}
            onClick={() => change('heart')}><Heart size={16} fill={liked ? 'currentColor' : 'none'} />{count || ''}</button>
          {onReply && <button type="button" onClick={onReply}><MessageCircle size={15} />답글</button>}
        </footer>}
        {failed && <p role="alert">변경하지 못했어요. 다시 시도해 주세요.</p>}
      </div>
    </>
  );
}

export function GuestDrawer({day, data, select, schedules}: {day: string; data: GuestbookData; select: (day?: string) => void; schedules: ScheduleData}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const days = [...new Set([day, ...data.days.keys(), ...schedules.rows.map(s=>s.day)])].sort().reverse();
  const index = days.indexOf(day);
  const entries = data.days.get(day) || [];
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => { dialog.current?.scrollTo(0, 0); }, [day]);
  return (
    <dialog className="guest-drawer" aria-label="날짜별 일정과 단상" ref={dialog}
      onCancel={e => { e.preventDefault(); select(); }}
      onClick={e => { if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) select(); }}>
      <header>
        <div><h2>일정과 단상</h2><button className="guest-icon" aria-label="닫기" onClick={() => select()}><X /></button></div>
        <div>
          <button className="guest-icon" disabled={!days[index + 1]} aria-label="이전 기록일" onClick={() => select(days[index + 1])}><ChevronLeft /></button>
          <strong aria-live="polite">{day.slice(0,4)}년 {guestDate(day)}</strong>
          <button className="guest-icon" disabled={!days[index - 1]} aria-label="다음 기록일" onClick={() => select(days[index - 1])}><ChevronRight /></button>
        </div>
      </header>
      <DaySchedules key={day} day={day} data={schedules} select={select} />
      <h3 className="border-t border-gray-200 pt-5 text-sm font-bold">단상</h3>
      <GuestStatus data={data} />
      {!entries.length && !data.failed && !data.loading && <p className="mt-3 text-sm text-slate-500">이날 남긴 단상이 없어요.</p>}
      {guestThreads(entries).map(({root, replies}) => <section key={root.id} className="guest-thread">
        <article className="guest-post"><GuestPost entry={root} store={data.store!} /></article>
        {replies.map(reply => <article className="guest-post guest-response" key={reply.id}>
          <GuestPost entry={reply} store={data.store!} />
        </article>)}
      </section>)}
      <Link className="guest-all" to="/guestbook">단상 전체 보기 <ChevronRight size={15} /></Link>
    </dialog>
  );
}
