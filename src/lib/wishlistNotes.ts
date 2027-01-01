import { doc, runTransaction } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { Book, WishlistNote } from '../types';

export const emptyNote: WishlistNote = { recommendation: '', motivation: '' };
export function sameNote(a: WishlistNote = emptyNote, b: WishlistNote = emptyNote) {
  return a.recommendation === b.recommendation && a.motivation === b.motivation;
}

export function changeNote(book: Book, uid: string, expected: WishlistNote, value: WishlistNote) {
  const notes = { ...book.wishlistNotes };
  if (!sameNote(notes[uid], expected)) throw new Error('다른 창에서 글이 바뀌었어요. 최신 글을 확인해 주세요.');
  if (!value.recommendation && !value.motivation) delete notes[uid];
  else {
    const previous = notes[uid];
    const next: WishlistNote = { recommendation: value.recommendation, motivation: value.motivation };
    // Older recommendations use the author's ID until the recommendation is removed.
    if (next.recommendation) {
      if (previous?.recommendation !== next.recommendation) next.recommendedAt = new Date().toISOString();
      else if (previous.recommendedAt) next.recommendedAt = previous.recommendedAt;
      next.threadId = previous?.recommendation ? previous.threadId ?? uid : crypto.randomUUID();
    }
    notes[uid] = next;
  }
  return notes;
}

// Preserve concurrent partner edits and never change the active reading selection.
export async function saveWishlistNote(space: string, id: string, uid: string, expected: WishlistNote, value: WishlistNote) {
  const ref = doc(db, 'spaces', space, 'books', id);
  await runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('계정이 바뀌었어요.');
    const snapshot = await transaction.get(ref);
    const book = snapshot.data() as Book | undefined;
    if (!book || book.deletedAt || auth.currentUser?.uid !== uid) throw new Error('책 또는 계정이 변경되었어요.');
    transaction.update(ref, { wishlistNotes: changeNote(book, uid, expected, value) });
  });
}
