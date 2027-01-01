import { alertAnchor } from '@/lib/alertAnchor';
import { useLocation } from 'react-router-dom';
import { useRef, useState, type FormEvent } from 'react';
import { BookOpen, ChevronDown, ImagePlus, Smile, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { GuestPost, GuestStatus } from '@/components/guestbook/GuestEntries';
import { useGuestbook, type GuestbookData } from '@/components/guestbook/useGuestbook';
import { guestThreads, maxText, preparePhoto } from '@/lib/guestbook';

const emoji = ['😊', '😂', '🥹', '🤍', '🙌', '👏', '📚', '☕', '🌙', '💭'];

export default function Guestbook() {
  const {user, spaceId} = useAuth();
  return <GuestFeed key={JSON.stringify([spaceId, user?.uid])} />;
}

function GuestFeed() {
  const data = useGuestbook();
  const [limit, setLimit] = useState(20);
  const [replyId, setReplyId] = useState('');
  const threads = guestThreads(data.entries);
  const {hash} = useLocation();
  const targeted = (entry: {id: string}) => hash === '#' + alertAnchor('guest', entry.id);
  const index = hash ? threads.findIndex(({root, replies}) => targeted(root) || replies.some(targeted)) : -1;
  const visible = Math.max(limit, index + 1);
  return (
    <section className="guest-page">
      <h1>방명록</h1>
      <Composer data={data} />
      <GuestStatus data={data} />
      {!data.loading && !data.failed && !data.entries.length && <p className="guest-loading">아직 남긴 글이 없어요.</p>}
      {threads.slice(0, visible).map(({root, replies}) => (
        <section className="guest-thread" key={root.id}>
          <article id={alertAnchor('guest', root.id)} className="guest-post">
            <GuestPost entry={root} store={data.store!} interactive
              onReply={() => setReplyId(id => id === root.id ? '' : root.id)} />
          </article>
          {replies.map(reply => <article id={alertAnchor('guest', reply.id)} className="guest-post guest-response" key={reply.id}>
            <GuestPost entry={reply} store={data.store!} interactive />
          </article>)}
          {replyId === root.id && <Composer data={data} replyTo={root.id} close={() => setReplyId('')} />}
        </section>
      ))}
      {visible < threads.length && <button className="guest-all" onClick={() => setLimit(visible + 20)}>더 보기</button>}
    </section>
  );
}

function Composer({data, replyTo, close}: {data: GuestbookData; replyTo?: string; close?: () => void}) {
  const {books} = useData();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string>();
  const [bookId, setBookId] = useState('');
  const [picker, setPicker] = useState<'emoji' | 'book'>();
  const [busy, setBusy] = useState<'photo' | 'saving'>();
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const canSubmit = !!(text.trim() || photo) && !busy && !!data.store && !data.failed && !data.loading;
  const book = books.find(b => !b.deletedAt && b.id === bookId);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy('saving');
    setError('');
    try {
      await data.store!.add({text, photo, bookId: book?.id, replyTo});
      setText('');
      setPhoto(undefined);
      setBookId('');
      close?.();
      setPicker(undefined);
      if (input.current) input.current.style.height = '';
    } catch { setError('저장하지 못했어요. 내용을 확인하고 다시 시도해 주세요.'); }
    finally { setBusy(undefined); }
  }
  async function attach(selected?: File) {
    if (!selected) return;
    setBusy('photo');
    setError('');
    setPicker(undefined);
    try { setPhoto(await preparePhoto(selected)); }
    catch (err) { setError(err instanceof Error && !(err instanceof DOMException) ? err.message : '사진을 읽지 못했어요. 다른 사진을 선택해 주세요.'); }
    finally { setBusy(undefined); }
  }
  function resize(el: HTMLTextAreaElement) {
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }
  return (
    <form className="guest-compose" onSubmit={send} onKeyDown={e => { if (e.key === 'Escape') setPicker(undefined); }}>
        <fieldset disabled={!!busy}>
          <textarea ref={input} autoFocus={!!replyTo} aria-label={replyTo ? '답글 내용' : '방명록 내용'} rows={1} maxLength={maxText}
            placeholder={replyTo ? '답글 남기기…' : '한마디 남기기…'} value={text}
            onFocus={() => setPicker(undefined)}
            onChange={e => { setText(e.target.value); resize(e.target); }}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || e.keyCode === 229 || e.shiftKey) return;
              if (e.key !== 'Enter') return;
              if (window.matchMedia('(pointer: coarse)').matches && !e.metaKey && !e.ctrlKey) return;
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }} />
          {photo && <div className="guest-thumbnail">
            <img src={photo} alt="첨부할 사진" />
            <button type="button" className="guest-icon" aria-label="사진 빼기" onClick={() => setPhoto(undefined)}><X /></button>
          </div>}
          {book && picker !== 'book' && <button type="button" className="guest-book" aria-label={book.title + ' 태그 빼기'} onClick={() => setBookId('')}><BookOpen size={15} />{book.title}<X size={14} /></button>}
          {picker === 'emoji' && <div className="guest-emojis">{emoji.map(symbol =>
            <button key={symbol} type="button" onClick={() => {
              const el = input.current!;
              const next = text.slice(0, el.selectionStart) + symbol + text.slice(el.selectionEnd);
              if (next.length > maxText) return;
              const end = el.selectionStart + symbol.length;
              setText(next);
              el.focus();
              requestAnimationFrame(() => { el.setSelectionRange(end, end); resize(el); });
            }}>{symbol}</button>)}</div>}
          {picker === 'book' && <div className="guest-selector">
            <select autoFocus aria-label="서재에서 책 선택" value={bookId}
              onChange={e => { setBookId(e.target.value); setPicker(undefined); input.current?.focus(); }}>
              <option value="">서재에서 책 선택</option>
              {books.filter(b => !b.deletedAt).map(b => <option value={b.id} key={b.id}>{b.title}</option>)}
            </select>
            <ChevronDown size={16} />
          </div>}
          <div className="guest-tools">
            <input hidden type="file" ref={file} accept="image/jpeg,image/png,image/webp" onChange={e => {
              attach(e.target.files?.[0]);
              e.target.value = '';
            }} />
            <button className="guest-icon" type="button" aria-label="사진 첨부" title="사진 첨부" onClick={() => file.current?.click()}><ImagePlus /></button>
            <button className="guest-icon" type="button" aria-label="이모지" title="이모지" aria-expanded={picker === 'emoji'} onClick={() => setPicker(picker === 'emoji' ? undefined : 'emoji')}><Smile /></button>
            <button className="guest-icon" type="button" aria-label="책 선택" title="책 선택" aria-expanded={picker === 'book'}
              onClick={() => setPicker(picker === 'book' ? undefined : 'book')}><BookOpen /></button>
            {text.length >= maxText - 100 && <small>{text.length}/{maxText}</small>}
            {close && <button type="button" className="guest-cancel" onClick={close}>취소</button>}
            <button className="guest-submit" disabled={!canSubmit}>{busy === 'photo' ? '준비 중…' : busy ? '저장 중…' : replyTo ? '답글 남기기' : '남기기'}</button>
          </div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
    </form>
  );
}
