import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { scheduleChange, scheduleRows, type Schedule, type ScheduleDraft } from '@/lib/schedules';

type Result = {scope: string; rows?: Schedule[]};

export function useSchedules(from: string, until = '2199-12-31') {
  const {user, spaceId} = useAuth();
  const uid = user?.uid;
  const [attempt, setAttempt] = useState(0);
  const scope = JSON.stringify([uid,spaceId,from,until,attempt]);
  const [result, setResult] = useState<Result>();
  const preview = import.meta.env.DEV && !db;
  const localKey = 'bookmoa:preview:schedules:' + JSON.stringify([spaceId || 'local-preview']);
  const current = result?.scope === scope ? result : undefined;

  useEffect(() => {
    const fail = () => setResult({scope});
    const receive = (items: Schedule[]) => setResult({scope,rows:scheduleRows(items,from,until)});
    if (!uid) return fail();
    if (preview) {
      const refresh = () => {
        try { receive(JSON.parse(localStorage.getItem(localKey) || '[]')); }
        catch { fail(); }
      };
      refresh();
      window.addEventListener(localKey,refresh);
      window.addEventListener('storage',refresh);
      return () => {
        window.removeEventListener(localKey,refresh);
        window.removeEventListener('storage',refresh);
      };
    }
    if (!spaceId) return fail();
    const range = query(collection(db,'spaces',spaceId,'schedules'), where('day','>=',from), where('day','<=',until));
    return onSnapshot(range, snapshot => {
      receive(snapshot.docs.map(item => ({...item.data(),id:item.id} as Schedule)));
    }, fail);
  }, [scope, uid, spaceId, from, until, preview, localKey]);

  async function save(draft: ScheduleDraft, original?: Schedule, hide = false) {
    if (!uid || !current?.rows) throw Error('일정을 불러오지 못했어요.');
    const fields = scheduleChange(uid,draft,original,hide);
    if (preview) {
      const rows: Schedule[] = JSON.parse(localStorage.getItem(localKey) || '[]');
      const prior = rows.find(row => row.id === original?.id);
      if (original && (!prior || prior.version !== original.version || prior.authorId !== uid || prior.hidden)) {
        throw Error('일정이 변경됐어요.');
      }
      const id = original?.id ?? crypto.randomUUID();
      localStorage.setItem(localKey, JSON.stringify([...rows.filter(row => row.id !== id),{...fields,id}]));
      window.dispatchEvent(new Event(localKey));
      return;
    }
    if (!spaceId) throw Error('서재를 찾지 못했어요.');
    const events = collection(db,'spaces',spaceId,'schedules');
    if (original) await updateDoc(doc(events,original.id),fields);
    else await setDoc(doc(events),fields);
  }
  return {rows:current?.rows ?? [], loading:!current, failed:!!current && !current.rows,
    retry:()=>setAttempt(n=>n+1),save};
}
export type ScheduleData = ReturnType<typeof useSchedules>;
