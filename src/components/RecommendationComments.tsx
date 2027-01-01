import { useEffect, useRef, useState } from 'react';
import { addDoc, collection, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { ProfileAvatar } from '@/components/common/ProfileAvatar';
import { Send } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/contexts/DataContext';
import { auth, db } from '@/lib/firebase';
import type { Book } from '@/types';

type Comment = { id: string; authorId: string; text: string; createdAt: string };
type PreviewBook = Book & { previewComments?: Record<string, Comment[]> };
type Props = { book: Book; ownerId: string; threadId: string; disabled?: boolean };

function commentsRef(spaceId: string, bookId: string, ownerId: string, threadId: string) {
  return collection(db, 'spaces', spaceId, 'books', bookId, 'recommendations', ownerId, 'threads', threadId, 'comments');
}

const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul',
});

export default function RecommendationComments({ book, ownerId, threadId, disabled }: Props) {
  const { user, partner, spaceId } = useAuth();
  const { updateBook } = useData();
  const [comments, setComments] = useState<Comment[]>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const preview = !db && !spaceId && book.spaceId === 'local-preview';
  const local = (book as PreviewBook).previewComments;
  const entries = preview ? local?.[threadId] ?? [] : comments;
  const text = draft.trim();

  useEffect(() => {
    if (!spaceId || !db) return;
    const ref = commentsRef(spaceId, book.id, ownerId, threadId);
    return onSnapshot(query(ref, orderBy('createdAt', 'asc')), snapshot => {
      const rows: Comment[] = [];
      snapshot.forEach(item => {
        const data = item.data({ serverTimestamps: 'estimate' });
        rows.push({ id: item.id, authorId: data.authorId, text: data.text, createdAt: data.createdAt.toDate().toISOString() });
      });
      setComments(rows);
    }, () => {
      setComments(undefined);
      setLoadFailed(true);
    });
  }, [spaceId, book.id, ownerId, threadId, retry]);

  async function send() {
    if (!user || !text || text.length > 1000 || pending.current || disabled || !entries) return;
    pending.current = true;
    setSaving(true);
    setFailed(false);
    try {
      const authorId = user.uid;
      if (preview) {
        const comment = { id: crypto.randomUUID(), authorId, text, createdAt: new Date().toISOString() };
        const changes: Partial<PreviewBook> = { previewComments: { ...local, [threadId]: [...entries, comment] } };
        await updateBook(book.id, changes);
      } else {
        if (!spaceId || auth.currentUser?.uid !== authorId) throw new Error('계정이 바뀌었어요.');
        await addDoc(commentsRef(spaceId, book.id, ownerId, threadId), { authorId, text, createdAt: serverTimestamp() });
      }
      setDraft('');
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <section aria-label={ownerId === user?.uid ? '내 추천 글 댓글' : '파트너 추천 글 댓글'}
    className="mt-7 space-y-5 border-t border-stone-200 pt-5">
    <h2 className="text-base font-semibold">댓글{entries?.length ? <span className="ml-1.5 text-sm font-medium text-slate-500">{entries.length}</span> : null}</h2>
    {loadFailed ? <p role="alert" className="text-sm text-amber-800">댓글을 불러오지 못했어요.{' '}
      <button type="button" className="underline" onClick={() => { setLoadFailed(false); setRetry(n => n + 1); }}>다시 시도</button>
    </p> : !entries ? <p role="status" className="text-xs text-slate-500">댓글을 불러오고 있어요.</p>
      : entries.length > 0 && <ol aria-live="polite" className="space-y-5">
        {entries.map(comment => {
          const author = [user, partner].find(person => person?.uid === comment.authorId);
          return <li key={comment.id} className="flex items-start gap-3 text-sm">
            <div className="shrink-0"><ProfileAvatar photoURL={author?.photoURL} nickname={author?.nickname || author?.displayName}/></div>
            <div className="min-w-0">
              <span className="font-semibold">{author?.nickname || author?.displayName || '서재 멤버'}</span>
              <time dateTime={comment.createdAt} className="ml-2 text-xs text-slate-500">{dateFormat.format(new Date(comment.createdAt))}</time>
              <p className="mt-0.5 whitespace-pre-wrap leading-6">{comment.text}</p>
            </div>
          </li>;
        })}
      </ol>}
    <div className="flex items-center gap-3">
      <ProfileAvatar photoURL={user?.photoURL} nickname={user?.nickname || user?.displayName}/>
      <form className="flex min-w-0 flex-1 items-center rounded-full border border-stone-200 bg-white pl-4 pr-1 focus-within:border-slate-500"
        onSubmit={event => { event.preventDefault(); void send(); }}>
        <input aria-label="댓글 남기기" placeholder="댓글 남기기…" maxLength={1000} value={draft}
          disabled={saving || !entries || disabled} onChange={event => { setDraft(event.target.value); setFailed(false); }}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-base outline-none placeholder:text-stone-400 sm:text-sm"/>
        <button aria-label="댓글 등록" type="submit" disabled={!text || saving || !entries || disabled}
          className="grid size-9 shrink-0 place-items-center rounded-full text-slate-800 hover:bg-stone-100 disabled:text-stone-300">
          <Send size={17} aria-hidden="true"/>
        </button>
      </form>
    </div>
    {failed && <p role="alert" className="text-sm text-amber-800">댓글을 등록하지 못했어요. 다시 시도해 주세요.</p>}
  </section>;
}
