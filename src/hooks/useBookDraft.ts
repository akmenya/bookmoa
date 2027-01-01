import { useSyncExternalStore } from 'react';

// Share drafts between CurrentBook and BookDetail in this tab only.
// Keep pending saves attached to the draft even when the editor unmounts.
export function createBookDraft<T>() {
  type Entry = {value: T; saving: boolean};
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  return function useBookDraft(spaceId: string | null, uid: string | undefined, bookId: string) {
    const key = JSON.stringify([spaceId, uid, bookId]);
    const entry = useSyncExternalStore(subscribe, () => entries.get(key));

    function publish(next: Entry | null) {
      if (next) entries.set(key, next);
      else entries.delete(key);
      listeners.forEach(listener => listener());
    }

    function edit(value: T | null) {
      if (entries.get(key)?.saving) return;
      publish(value === null ? null : {value, saving: false});
    }

    async function commit(write: () => Promise<unknown>) {
      if (!entry || entry.saving || entries.get(key) !== entry) return false;
      publish({...entry, saving: true});
      try {
        await write();
        publish(null);
        return true;
      } catch (error) {
        publish(entry);
        throw error;
      }
    }

    return {draft: entry?.value ?? null, saving: !!entry?.saving, edit, commit};
  };
}
