import { doc, runTransaction } from 'firebase/firestore';
import { auth, db } from './firebase';
import { updateDiscussion } from './discussions';
import type { DiscussionChange, DiscussionMember, StoredBookDiscussion } from './discussions';

export async function saveDiscussion(spaceId: string, bookId: string, writer: DiscussionMember, members: DiscussionMember[], change: DiscussionChange) {
  const checkWriter = () => {
    if (auth.currentUser?.uid !== writer.uid) throw new Error('로그인 계정이 변경되었습니다. 다시 로그인해 주세요.');
  };
  checkWriter();
  const ref = doc(db, 'spaces', spaceId, 'discussions', bookId);
  const now = new Date().toISOString();
  return runTransaction(db, async transaction => {
    checkWriter();
    const snapshot = await transaction.get(ref);
    checkWriter();
    const latest = snapshot.exists() ? snapshot.data() as StoredBookDiscussion : null;
    const next = updateDiscussion(latest, bookId, writer, members, change, now);
    transaction.set(ref, next);
    return next;
  });
}
