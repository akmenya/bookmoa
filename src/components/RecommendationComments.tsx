import { useEffect, useRef, useState } from 'react';
import { addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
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
  const [failure, setFailure] = useState('');
  const [confirmId, setConfirmId] = useState<string>();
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
        if (data.hidden) return;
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
    setFailure('');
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
      setFailure('댓글을 등록하지 못했어요. 다시 시도해 주세요.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  async function remove(comment: Comment) {
    if (pending.current || disabled || !entries || !user || comment.authorId !== user.uid || confirmId !== comment.id) return;
    pending.current = true;
    setSaving(true);
    setFailure('');
    try {
      if (preview) {
        const remaining = entries.filter(item => item.id !== comment.id);
        const changes: Partial<PreviewBook> = { previewComments: { ...local, [threadId]: remaining } };
        await updateBook(book.id, changes);
      } else {
        if (!spaceId || auth.currentUser?.uid !== comment.authorId) throw new Error('계정이 바뀌었어요.');
        const ref = commentsRef(spaceId, book.id, ownerId, threadId);
        await updateDoc(doc(ref, comment.id), { hidden: true });
      }
      setConfirmId(undefined);
    } catch {
      setFailure('댓글을 삭제하지 못했어요. 다시 시도해 주세요.');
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
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2">
                <span className="font-semibold">{author?.nickname || author?.displayName || '서재 멤버'}</span>
                <time dateTime={comment.createdAt} className="text-xs text-slate-500">{dateFormat.format(new Date(comment.createdAt))}</time>
                {user?.uid === comment.authorId && confirmId !== comment.id &&
                  <button type="button" disabled={saving || disabled} className="ml-auto -my-1.5 py-1.5 text-xs text-slate-500 hover:text-red-700"
                    onClick={() => setConfirmId(comment.id)}>삭제</button>}
              </div>
              <p className="mt-0.5 whitespace-pre-wrap leading-6">{comment.text}</p>
              {user?.uid === comment.authorId && confirmId === comment.id &&
                <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-slate-600">
                  <span>댓글을 삭제할까요?</span>
                  <button type="button" disabled={saving || disabled} className="py-2 font-semibold text-red-700"
                    onClick={() => remove(comment)}>삭제 확인</button>
                  <button type="button" disabled={saving} className="py-2" onClick={() => setConfirmId(undefined)}>취소</button>
                </div>}
            </div>
          </li>;
        })}
      </ol>}
    <div className="flex items-center gap-3">
      <ProfileAvatar photoURL={user?.photoURL} nickname={user?.nickname || user?.displayName}/>
      <form className="flex min-w-0 flex-1 items-center rounded-full border border-stone-200 bg-white pl-4 pr-1 focus-within:border-slate-500"
        onSubmit={event => { event.preventDefault(); void send(); }}>
        <input aria-label="댓글 남기기" placeholder="댓글 남기기…" maxLength={1000} value={draft}
          disabled={saving || !entries || disabled} onChange={event => { setDraft(event.target.value); setFailure(''); }}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-base outline-none placeholder:text-stone-400 sm:text-sm"/>
        <button aria-label="댓글 등록" type="submit" disabled={!text || saving || !entries || disabled}
          className="grid size-9 shrink-0 place-items-center rounded-full text-slate-800 hover:bg-stone-100 disabled:text-stone-300">
          <Send size={17} aria-hidden="true"/>
        </button>
      </form>
    </div>
    {failure && <p role="alert" className="text-sm text-amber-800">{failure}</p>}
  </section>;
}
