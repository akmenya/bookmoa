import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteApp, initializeApp } from 'firebase/app';
import { collection, connectFirestoreEmulator, deleteDoc, doc, getDocFromServer, getDocsFromServer,
  getFirestore, query, setDoc, setLogLevel, updateDoc, where } from 'firebase/firestore';
import { scheduleChange, scheduleRows, type Schedule } from '../src/lib/schedules';

// Explicitly local. Never use the app config or real credentials for these checks.
test('shared schedules enforce space membership, authorship, versions and soft deletion', {timeout:20000}, async t => {
  setLogLevel('silent');
  function client(uid?:string) {
    const app = initializeApp({projectId:'demo-bookmoa'},crypto.randomUUID());
    t.after(()=>deleteApp(app));
    const db = getFirestore(app);
    connectFirestoreEmulator(db,'127.0.0.1',18788,uid ? {mockUserToken:{sub:uid}} : {});
    return db;
  }
  const owner = client('a'), partner = client('b'), outside = client('c'), guest = client();
  const id = crypto.randomUUID();
  const space = 'spaces/'+id;
  const path = space+'/schedules/first';
  const first = doc(owner,path), second = doc(partner,path);
  const denied = (action:Promise<unknown>) => assert.rejects(action,{code:'permission-denied'});
  await setDoc(doc(owner,space),{id,users:['a']});
  await updateDoc(doc(partner,space),{users:['a','b']});
  const fields = scheduleChange('a',{title:'1장 토론',day:'2028-02-29',time:'20:30',bookId:'book'});
  await setDoc(first,fields);
  assert.deepEqual((await getDocFromServer(second)).data(),fields);
  await denied(getDocFromServer(doc(outside,path)));
  await denied(getDocFromServer(doc(guest,path)));
  await denied(setDoc(doc(outside,path+'2'),{...fields,authorId:'c'}));
  await denied(setDoc(doc(partner,path+'2'),fields));
  await denied(setDoc(doc(owner,path+'2'),{...fields,day:'2027-02-29'}));
  await denied(setDoc(doc(owner,path+'2'),{...fields,title:'   '}));
  await denied(setDoc(doc(owner,path+'2'),{...fields,time:'24:00'}));
  await setDoc(doc(partner,path+'2'),{...fields,authorId:'b',time:'',bookId:''});
  await denied(updateDoc(second,{title:'다른 글',authorId:'b',version:2}));
  await denied(updateDoc(second,{hidden:true,version:2}));
  await denied(updateDoc(first,{title:'이전 버전'}));
  await updateDoc(first,{title:'2장 토론',version:2});
  await denied(updateDoc(first,{title:'동시 수정',version:2}));
  assert.equal((await getDocFromServer(second)).data()?.title,'2장 토론');
  await denied(deleteDoc(first));
  await updateDoc(first,{hidden:true,version:3});
  await denied(updateDoc(first,{hidden:false,version:4}));
  const from = '2028-02-01', until = '2028-02-29';
  const snapshot = await getDocsFromServer(query(collection(partner,space,'schedules'),
    where('day','>=',from),where('day','<=',until)));
  const rows = snapshot.docs.map(item=>({...item.data(),id:item.id} as Schedule));
  assert.deepEqual(scheduleRows(rows,from,until).map(item=>item.authorId),['b']);
});
