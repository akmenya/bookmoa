import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useGuestbook } from '@/components/guestbook/useGuestbook';
import { db } from '@/lib/firebase';
import { subscribeDiscussion } from '@/lib/saveDiscussion';
import type { StoredBookDiscussion } from '@/lib/discussions';
import { subscribeComments, type Comment, type PreviewBook } from '@/lib/recommendationComments';
import { libraryAlerts, recommendationThreads } from '@/lib/libraryAlerts';

// ActivityProvider is keyed by account, space and partner. No previous reader's
// activity is carried over while the new subscriptions are starting.
export function useLibraryAlerts() {
  const {user, partner, spaceId} = useAuth();
  const {books, isLoading} = useData();
  const guestbook = useGuestbook();
  const [attempt, setAttempt] = useState(0);
  const uid = user?.uid || '';
  const other = partner?.uid || '';
  const name = partner?.nickname || partner?.displayName || '파트너';
  const [discussions, setDiscussions] = useState<Map<string, StoredBookDiscussion>>();
  const [discussionError, setDiscussionError] = useState(false);
  const previewIds = !db ? JSON.stringify(books.map(book => book.id).sort()) : '';

  useEffect(() => {
    if (!other) return;
    setDiscussionError(false);
    const fail = () => {
      setDiscussions(new Map());
      setDiscussionError(true);
    };
    if (spaceId && db) {
      return onSnapshot(collection(db, 'spaces', spaceId, 'discussions'), snapshot => {
        setDiscussions(new Map(snapshot.docs.map(doc => [doc.id, doc.data() as StoredBookDiscussion])));
      }, fail);
    }
    if (previewIds) {
      const values = new Map<string, StoredBookDiscussion>();
      setDiscussions(new Map());
      const stop = (JSON.parse(previewIds) as string[]).map(id => subscribeDiscussion(null, id, data => {
        if (data) values.set(id, data);
        else values.delete(id);
        setDiscussions(new Map(values));
      }, fail));
      return () => stop.forEach(unsubscribe => unsubscribe());
    }
  }, [spaceId, other, previewIds, attempt]);

  // Only active recommendation threads are readable. Ignore unrelated changes
  // to book ordering, reading dates or covers when selecting subscriptions.
  const threads = useMemo(() => other ? recommendationThreads(books, uid, other) : [], [books, uid, other]);
  const subscriptions = useRef(new Map<string, () => void>());
  const [comments, setComments] = useState(new Map<string, Comment[] | null>());
  useEffect(() => {
    const current = subscriptions.current;
    return () => {
      current.forEach(unsubscribe => unsubscribe());
      current.clear();
    };
  }, [spaceId, attempt]);

  useEffect(() => {
    if (!spaceId || !db) return;
    const current = subscriptions.current;
    const active = new Set(threads.map(item => item.key));
    for (const [key, stop] of current) {
      if (active.has(key)) continue;
      stop();
      current.delete(key);
      setComments(previous => {
        const next = new Map(previous);
        next.delete(key);
        return next;
      });
    }
    for (const {bookId, owner, thread, key} of threads) {
      if (current.has(key)) continue;
      const receive = (rows: Comment[] | null) => setComments(previous => new Map(previous).set(key, rows));
      current.set(key, subscribeComments(spaceId, bookId, owner, thread, receive, () => receive(null)));
    }
  }, [spaceId, threads, attempt]);

  const entries = useMemo(() => {
    const rows = db ? comments : new Map(threads.map(({bookId, thread, key}) => {
      const book = books.find(item => item.id === bookId) as PreviewBook;
      return [key, book.previewComments?.[thread] ?? []];
    }));
    return libraryAlerts({uid, partner: other, name, books, guests: guestbook.entries,
      discussions: discussions ?? new Map(), comments: rows});
  }, [uid, other, name, books, guestbook.entries, discussions, comments, threads]);

  return {
    entries,
    discussions,
    guests: guestbook.entries,
    recordsLoading: isLoading || guestbook.loading || !discussions,
    recordsFailed: guestbook.failed || discussionError,
    loading: isLoading || (!!other && (guestbook.loading || !discussions || (!!db && threads.some(t => !comments.has(t.key))))),
    failed: !!other && (guestbook.failed || discussionError || threads.some(t => comments.get(t.key) === null)),
    retry: () => {
      if (guestbook.failed) guestbook.retry();
      setAttempt(n => n + 1);
    },
  };
}
