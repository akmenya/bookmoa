import { type Timestamp, collection, deleteField, doc, FieldPath, getDoc, onSnapshot, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { openDB } from 'idb';
import { db } from './firebase';
import { guestFields, type GuestDraft, type GuestEntry } from './guestbook';

type Receive = (entries: GuestEntry[]) => void;
type Change = { kind: 'heart'; liked: boolean } | { kind: 'hide' };

export function guestbookStore(spaceId: string | null, uid: string) {
  if (!uid) return null;
  // Only the isolated Vite preview substitutes null for Firebase. Never
  // silently save on this device when a signed-in shared write fails.
  if (import.meta.env.DEV && !db) return previewStore(uid);
  if (!spaceId) return null;
  const posts = collection(db, 'spaces', spaceId, 'guestbook');
  const photos = collection(db, 'spaces', spaceId, 'guestbookPhotos');
  return {
    subscribe(receive: Receive, fail: () => void) {
      return onSnapshot(posts, snapshot => {
        const entries = snapshot.docs.map(item => {
          const data = item.data({serverTimestamps: 'estimate'});
          // Old clients stored a boolean without the time of the reaction.
          const hearts = Object.fromEntries(Object.entries(data.hearts ?? {}).map(([id, value]) =>
            [id, typeof value === 'boolean' ? value : (value as Timestamp).toDate().toISOString()]));
          return {...data, hearts, id: item.id, createdAt: data.createdAt.toDate().toISOString()} as GuestEntry;
        });
        receive(entries);
      }, fail);
    },
    async add(draft: GuestDraft) {
      const post = doc(posts);
      const batch = writeBatch(db);
      batch.set(post, {...guestFields(uid, draft), createdAt: serverTimestamp()});
      if (draft.photo) batch.set(doc(photos, post.id), {photo: draft.photo});
      await batch.commit();
    },
    async photo(id: string): Promise<string> {
      const snap = await getDoc(doc(photos, id));
      if (!snap.exists()) throw new Error('사진 없음');
      return snap.data().photo;
    },
    async change(id: string, action: Change) {
      const post = doc(posts, id);
      if (action.kind === 'hide') await updateDoc(post, {hidden: true});
      else await updateDoc(post, new FieldPath('hearts', uid), action.liked ? serverTimestamp() : deleteField());
    },
  };
}

const previewDatabases = new Map<string, ReturnType<typeof openDB>>();

function previewStore(uid: string) {
  const key = 'bookmoa-preview-guestbook:' + uid;
  function storage() {
    if (!previewDatabases.has(key)) previewDatabases.set(key, openDB(key, 1, {upgrade(database) {
      database.createObjectStore('posts', {keyPath: 'id'});
      database.createObjectStore('photos');
    }}).catch(error => { previewDatabases.delete(key); throw error; }));
    return previewDatabases.get(key)!;
  }
  function notify() {
    window.dispatchEvent(new Event(key));
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(key);
      channel.postMessage('reload');
      channel.close();
    }
  }
  return {
    subscribe(receive: Receive, fail: () => void) {
      let active = true;
      const refresh = async () => {
        try {
          const entries = await (await storage()).getAll('posts');
          if (active) receive(entries);
        } catch { if (active) fail(); }
      };
      const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(key) : null;
      if (channel) channel.onmessage = refresh;
      window.addEventListener(key, refresh);
      refresh();
      return () => {
        active = false;
        channel?.close();
        window.removeEventListener(key, refresh);
      };
    },
    async add(draft: GuestDraft) {
      const id = crypto.randomUUID();
      const entry = {...guestFields(uid, draft), id, createdAt: new Date().toISOString()};
      const tx = (await storage()).transaction(['posts', 'photos'], 'readwrite');
      await Promise.all([tx.objectStore('posts').add(entry),
        draft.photo && tx.objectStore('photos').add(draft.photo, id), tx.done]);
      notify();
    },
    async photo(id: string): Promise<string> {
      return (await storage()).get('photos', id);
    },
    async change(id: string, action: Change) {
      const tx = (await storage()).transaction('posts', 'readwrite');
      const entry: GuestEntry = await tx.store.get(id);
      if (!entry || entry.hidden) throw new Error('글이 없어요.');
      if (action.kind === 'hide') {
        if (entry.authorId !== uid) throw new Error('내 글만 숨길 수 있어요.');
        entry.hidden = true;
      } else if (action.liked) entry.hearts[uid] = new Date().toISOString();
      else delete entry.hearts[uid];
      await Promise.all([tx.store.put(entry), tx.done]);
      notify();
    },
  };
}

export type GuestStore = NonNullable<ReturnType<typeof guestbookStore>>;
