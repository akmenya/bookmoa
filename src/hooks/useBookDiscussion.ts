import { useEffect, useState } from 'react';
import type { StoredBookDiscussion } from '@/lib/discussions';
import { subscribeDiscussion } from '@/lib/saveDiscussion';

type Snapshot = {
  scope: string;
  status: 'ready' | 'failed';
  data: StoredBookDiscussion | null;
};

export function useBookDiscussion(spaceId: string | null, bookId?: string, uid?: string) {
  const scope = JSON.stringify([spaceId, bookId, uid]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  useEffect(() => {
    setSnapshot(null);
    if (!bookId || !uid) return;
    let active = true;
    const unsubscribe = subscribeDiscussion(spaceId, bookId, data => {
      if (active) setSnapshot({scope, status: 'ready', data});
    }, () => {
      if (active) setSnapshot({scope, status: 'failed', data: null});
    });
    return () => { active = false; unsubscribe(); };
  }, [spaceId, bookId, uid, scope]);

  // Effects run after the first render with a new book or account.
  return snapshot?.scope === scope ? snapshot : {scope, status: 'loading' as const, data: null};
}
