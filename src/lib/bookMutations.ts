import { collection, deleteField, doc, getDocsFromServer, query, runTransaction, where } from 'firebase/firestore';
import { auth, db } from './firebase';
import type { Book } from '../types';
import type { ReadingDates } from './readingPeriod';

type CurrentSelection = { expectedCurrent: Pick<Book, 'id' | 'targetAt'> | null };

export type BookChange =
  | ({ kind: 'update'; updates: Partial<Book>; expectedPeriod?: ReadingDates } & CurrentSelection)
  | ({ kind: 'create'; book: Book } & CurrentSelection)
  | { kind: 'restore' }
  | { kind: 'remove' };

// A per-space coordination document serializes concurrent current-book changes.
// It is separate from the book list and the displayed flow/current document.
export async function saveBookChange(spaceId: string, bookId: string, change: BookChange) {
  const writerUid = auth.currentUser?.uid;
  if (!writerUid) throw new Error('로그인이 필요합니다.');
  const checkWriter = () => {
    if (auth.currentUser?.uid !== writerUid) throw new Error('로그인 계정이 변경되었습니다. 다시 시도해 주세요.');
  };
  const reading = await getDocsFromServer(query(collection(db, 'spaces', spaceId, 'books'), where('status', '==', 'reading')));
  const stateRef = doc(db, 'spaces', spaceId, 'flow', 'libraryState');
  await runTransaction(db, async transaction => {
    checkWriter();
    const state = await transaction.get(stateRef);
    const previousCurrentId = state.exists() ? state.data().currentBookId as string | null : null;
    const ids = [...new Set([bookId, ...reading.docs.map(item => item.id), ...(previousCurrentId ? [previousCurrentId] : [])])];
    const refs = ids.map(id => doc(db, 'spaces', spaceId, 'books', id));
    const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
    checkWriter();
    const books = new Map(snapshots.flatMap((snapshot, index) => snapshot.exists() ? [[ids[index], { ...snapshot.data(), id: ids[index] } as Book] as const] : []));
    const latest = books.get(bookId);
    if (change.kind === 'create' ? !!latest : !latest) throw new Error('책 정보가 변경되었습니다. 새로고침 후 다시 시도해 주세요.');
    if (change.kind === 'update' && change.expectedPeriod) {
      const expected = change.expectedPeriod;
      if (latest!.deletedAt || latest!.status !== expected.status || latest!.startedAt !== expected.startedAt
          || latest!.completedAt !== expected.completedAt || latest!.targetAt !== expected.targetAt) {
        throw new Error('독서 기간이 변경되었습니다. 다시 열어 주세요.');
      }
    }
    const updates: Record<string, any> = change.kind === 'update' ? { ...change.updates } : {};
    delete updates.id; delete updates.spaceId;
    if (change.kind === 'restore') {
      updates.deletedAt = deleteField();
      if (latest!.status === 'reading') updates.status = 'planned';
    }
    if (updates.status && updates.status !== 'completed' || Object.hasOwn(updates, 'completedAt') && updates.completedAt === undefined) updates.completedAt = deleteField();
    if (updates.status === 'reading') updates.startedAt ||= latest?.startedAt || new Date().toISOString();
    if (Object.hasOwn(updates, 'startedAt') && updates.startedAt === undefined) updates.startedAt = deleteField();
    if ((updates.status && updates.status !== 'reading') || (Object.hasOwn(updates, 'targetAt') && updates.targetAt === undefined)) {
      updates.targetAt = deleteField();
    }
    const patch = Object.fromEntries(Object.entries(updates).filter(([, value]) => value !== undefined));
    const next = change.kind === 'create' ? change.book : { ...latest!, ...patch, ...(change.kind === 'restore' ? { deletedAt: undefined } : {}) };
    const isReading = (book: Book | undefined) => book?.status === 'reading' && !book.deletedAt;
    const selecting = change.kind !== 'remove' && isReading(next);
    // Compare with the selection seen before confirmation, including on transaction retries.
    if (selecting && 'expectedCurrent' in change && change.expectedCurrent !== undefined) {
      const expected = change.expectedCurrent;
      const active = [...books.values()].filter(isReading);
      if (active.length !== (expected ? 1 : 0) || active[0]?.id !== expected?.id ||
          active[0]?.targetAt !== expected?.targetAt) {
        throw new Error('현재 책이나 목표일이 바뀌었어요. 다시 확인해 주세요.');
      }
    }
    const remaining = [...books.values()].filter(book => book.id !== bookId && isReading(book));
    const currentBookId = selecting ? bookId : remaining.find(book => book.id === previousCurrentId)?.id || remaining[0]?.id || null;
    // Read all documents above before the first write; retries re-read the shared state.
    for (const book of remaining) {
      if (book.id !== currentBookId) transaction.update(doc(db, 'spaces', spaceId, 'books', book.id), { status: 'planned', completedAt: deleteField(), targetAt: deleteField() });
    }
    const targetRef = doc(db, 'spaces', spaceId, 'books', bookId);
    if (change.kind === 'remove') transaction.delete(targetRef);
    else if (change.kind === 'create') transaction.set(targetRef, Object.fromEntries(Object.entries(change.book).filter(([, value]) => value !== undefined)));
    else transaction.update(targetRef, patch);
    transaction.set(stateRef, { currentBookId });
  });
}
