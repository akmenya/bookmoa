import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { guestTimeline, type GuestEntry } from '@/lib/guestbook';
import { guestbookStore, type GuestStore } from '@/lib/guestbookStore';

export type GuestbookData = ReturnType<typeof guestTimeline> & {
  store: GuestStore | null;
  loading: boolean;
  failed: boolean;
  retry: () => void;
};

export function useGuestbook(): GuestbookData {
  const {user, spaceId} = useAuth();
  const uid = user?.uid || '';
  const store = useMemo(() => guestbookStore(spaceId, uid), [spaceId, uid]);
  const [result, setResult] = useState<{store: GuestStore; rows?: GuestEntry[]}>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!store) return;
    setResult(undefined);
    return store.subscribe(rows => setResult({store, rows}), () => setResult({store}));
  }, [store, attempt]);
  const current = result?.store === store ? result : undefined;
  const timeline = useMemo(() => guestTimeline(current?.rows ?? []), [current]);
  return { ...timeline, store, loading: !!store && !current,
    failed: !store || (!!current && !current.rows), retry: () => setAttempt(n => n + 1) };
}
