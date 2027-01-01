import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Book } from '@/types';

export type Comment = { id: string; authorId: string; text: string; createdAt: string };
export type PreviewBook = Book & { previewComments?: Record<string, Comment[]> };

export function commentsRef(spaceId: string, bookId: string, ownerId: string, threadId: string) {
  return collection(db, 'spaces', spaceId, 'books', bookId, 'recommendations', ownerId, 'threads', threadId, 'comments');
}

export function subscribeComments(spaceId: string, bookId: string, ownerId: string, threadId: string,
  receive: (comments: Comment[]) => void, fail: () => void) {
  const ref = commentsRef(spaceId, bookId, ownerId, threadId);
  return onSnapshot(query(ref, orderBy('createdAt', 'asc')), snapshot => {
    const rows: Comment[] = [];
    snapshot.forEach(item => {
      const data = item.data({ serverTimestamps: 'estimate' });
      if (data.hidden) return;
      rows.push({ id: item.id, authorId: data.authorId, text: data.text, createdAt: data.createdAt.toDate().toISOString() });
    });
    receive(rows);
  }, fail);
}
