import { doc, runTransaction } from 'firebase/firestore';
import { db } from './firebase';
import { updateDiscussion } from './discussions';
import type { DiscussionChange, DiscussionMember, StoredBookDiscussion } from './discussions';

export async function saveDiscussion(spaceId: string, bookId: string, writer: DiscussionMember, members: DiscussionMember[], change: DiscussionChange) {
  const ref = doc(db, 'spaces', spaceId, 'discussions', bookId);
  const now = new Date().toISOString();
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    const latest = snapshot.exists() ? snapshot.data() as StoredBookDiscussion : null;
    const next = updateDiscussion(latest, bookId, writer, members, change, now);
    transaction.set(ref, next);
    return next;
  });
}
