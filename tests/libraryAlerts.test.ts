import test from 'node:test';
import assert from 'node:assert/strict';
import { libraryAlerts, isUnread, recommendationThreads } from '../src/lib/libraryAlerts';
import { alertAnchor } from '../src/lib/alertAnchor';
import { guestFields } from '../src/lib/guestbook';
import { uiHarness, nodes, textOf } from './uiHarness';
import type { Book } from '../src/types';

const createdAt = '2026-10-02T00:00:00Z';
const now = '2027-01-01T00:00:00Z';
const myPost = { ...guestFields('mina',{text:'내 글'}), id:'mine', createdAt };
const book: Book = {id:'first book', title:'소설', author:'작가', status:'reading', spaceId:'space', createdAt};
const base = {uid:'mina', partner:'sungmo', name:'성모', guests:[], books:[], discussions:new Map(), comments:new Map()};
const note = {content:'기억에 남는 부분',updatedAt:now};
const review = {id:'round1',day:'2026-01-01',range:'첫 장',notes:{sungmo:note}};

test('opening the bell clears all pages, persists across reload and counts only new alerts after closing', async t => {
  const h = await uiHarness('src/components/layout/LibraryAlerts.tsx','LibraryAlerts');
  const storage = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem: (key:string) => storage.get(key) ?? null,
    setItem: (key:string,value:string) => storage.set(key,value),
  }});
  t.after(async () => {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else Reflect.deleteProperty(globalThis,'localStorage');
    h.unmount();
    await h.cleanup();
  });
  const render = (open:boolean, keyId='mina') => {
    const tree = h.render(h.Component,{keyId,open});
    h.flushEffects();
    return tree;
  };
  const badge = (tree:any) => textOf(nodes(tree).find(n=>n.type==='button'));
  const rows = (tree:any) => nodes(tree).filter(n=>n.type==='a');
  const highlighted = (tree:any) => rows(tree).filter(row=>textOf(row).includes('새 알림'));
  const posts = (count:number) => {
    const guest = h.f.listeners.find(l=>l.active && l.ref==='spaces/space/guestbook');
    guest.callback({docs:Array.from({length:count},(_,i)=>({
      id:'post'+i, data:()=>({...myPost,authorId:'sungmo',createdAt:{toDate:()=>new Date(now)}}),
    }))});
  };
  render(false);
  posts(25);
  assert.equal(badge(render(false)),'25');
  const opened = render(true);
  assert.equal(badge(opened),'');
  assert.equal(highlighted(opened).length,20);
  assert.equal(highlighted(render(true)).length,20);
  posts(26);
  assert.equal(badge(render(true)),'');
  nodes(render(true)).find(n=>n.props?.onScroll).props.onScroll({
    currentTarget:{scrollHeight:1000,scrollTop:800,clientHeight:200},
  });
  assert.equal(highlighted(render(true)).length,26);
  assert.equal(badge(render(false)),'');
  assert.equal(highlighted(render(true)).length,0);
  render(false);
  const remount = (key:string) => {
    h.unmount();
    h.f.state=[]; h.f.effects=[];
    render(false,key);
    posts(26);
    return badge(render(false,key));
  };
  assert.equal(remount('mina'),'');
  posts(27);
  assert.equal(badge(render(false)),'1');
  assert.equal(badge(render(true)),'');
  const mixed = render(true);
  assert.equal(highlighted(mixed).length,1);
  assert.match(highlighted(mixed)[0].props.className,/bg-blue-50\b/);
  assert.equal(rows(mixed).filter(row=>row.props.className.includes('bg-white')).length,19);
  assert.equal(badge(render(false)),'');
  assert.equal(highlighted(render(true)).length,0);
  assert.equal(remount('other'),'26');
});

test('guest posts, nested replies and likes target their specific entries, without self or hidden activity', () => {
  const post = {...myPost, authorId:'sungmo', id:'other', text:'사진과 글'};
  const reply = {...post, id:'reply', replyTo:myPost.id};
  const events = libraryAlerts({...base, guests:[
    {...myPost, hearts:{sungmo:now}}, {...post,hearts:{mina:now}}, reply,
    {...post,id:'removed',hidden:true}, {...post,id:'stranger',authorId:'other'},
  ]});
  assert.equal(events.length,3);
  assert.equal(events[0].kind,'like');
  assert.equal(events[0].href,'/guestbook#alert-guest-mine');
  assert.equal(events.find(e=>e.kind==='reply')?.href,'/guestbook#alert-guest-reply');
  assert.equal(events.find(e=>e.kind==='post')?.href,'/guestbook#alert-guest-other');
  assert.equal(events.find(e=>e.kind==='post')?.title,'성모님의 단상');
  assert.equal(events.find(e=>e.kind==='reply')?.title,'성모님의 단상 답글');
  assert.deepEqual(libraryAlerts({...base, guests:[myPost]}),[]);
  const [old] = libraryAlerts({...base, guests:[{...myPost,hearts:{sungmo:true}}]});
  assert.equal(old.time,null);
  assert.equal(isUnread(old,new Set(),0),false);
  const [relike] = libraryAlerts({...base, guests:[{...myPost,hearts:{sungmo:'2027-01-02'}}]});
  assert.ok(isUnread(relike,new Set(events.map(e=>e.id)),Date.parse(now)));
});

test('recommendations and comments use active thread ids, ignore hidden books, removed threads and my comments', () => {
  const rec = {recommendation:'읽어봐',motivation:'',recommendedAt:now};
  const books = [{...book,wishlistNotes:{mina:{...rec,threadId:'new'},sungmo:rec}}];
  const keys = recommendationThreads(books,'mina','sungmo');
  assert.deepEqual(keys.map(item=>item.thread),['new','sungmo']);
  const comment = {id:'reply',authorId:'sungmo',text:'같이 읽자',createdAt:now};
  const comments = new Map(keys.map(item=>[item.key,[comment,{...comment,authorId:'mina'}]]));
  const events = libraryAlerts({...base,books,comments});
  assert.deepEqual(events.filter(e=>e.kind==='comment').map(e=>e.href).sort(),[
    '/wishlist/first%20book#alert-comment-new:reply','/wishlist/first%20book#alert-comment-sungmo:reply',
  ]);
  assert.equal(events.find(e=>e.kind==='recommendation')?.href,'/wishlist/first%20book#alert-recommendation-sungmo');
  assert.deepEqual(libraryAlerts({...base,books:[{...books[0],deletedAt:now}],comments}),[]);
  assert.deepEqual(libraryAlerts({...base,books:[book],comments}).map(e=>e.kind),['added']);
});

test('rounds sort by publication time, not backdated meeting day, with individual links and no duplicate thoughts', () => {
  const memo = {id:'note',date:createdAt,title:book.title,author:'성모',authorUid:'sungmo',content:note.content,createdAt};
  const data = {reviews:[review,{...review,id:'final'},{...review,id:'self',notes:{mina:note}}],
    reflections:[memo,{...memo,id:'mine',authorUid:'mina'}], thoughtsByUid:{sungmo:note}};
  const source = {...base,books:[book],discussions:new Map([[book.id,data]])};
  const events = libraryAlerts(source);
  assert.equal(events.length,4);
  assert.equal(events[0].time,Date.parse(now));
  assert.deepEqual(events.filter(e=>e.kind==='review').map(e=>e.href).sort(),[
    '/library/first%20book#alert-review-final','/library/first%20book#alert-review-round1',
  ]);
  assert.equal(events.find(e=>e.kind==='thought')?.href,'/library/first%20book#alert-memo-note');
  data.thoughtsByUid.sungmo = {...note,content:'예전 생각'};
  assert.ok(libraryAlerts(source).some(e=>e.href.endsWith('#alert-thought-sungmo')));
  assert.deepEqual(libraryAlerts({...source,books:[]}),[]);
});

test('book limit and previous read time never suppress partner activity or late arrivals', () => {
  const books = Array.from({length:12},(_,i)=>({...book,id:String(i)}));
  const guests = Array.from({length:13},(_,i)=>({...myPost,authorId:'sungmo',id:String(i)}));
  const events = libraryAlerts({...base,books,guests});
  assert.equal(events.length,18);
  const seen = new Set(events.filter(e=>e.kind==='post').slice(0,10).map(e=>e.id));
  assert.equal(events.filter(e=>isUnread(e,seen,Date.parse(now))).length,3);
  assert.equal(libraryAlerts({...base,guests,partner:'mina'}).length,0);
});

test('an alert opens an older review, can be collapsed and opened by the same link again', async t => {
  const h = await uiHarness('src/components/BookReviews.tsx','BookReviews');
  t.after(h.cleanup);
  const reviews = [review,{...review,id:'round2',day:'2026-01-02'}];
  const render = () => h.render(h.Component,{book,reviews});
  const id = alertAnchor('review',review.id);
  const target = () => nodes(render()).find(n=>n.props?.id===id);
  render(); h.flushEffects();
  assert.ok(!target());
  h.f.location = {hash:'#'+id,key:'click1'};
  render(); h.flushEffects();
  assert.ok(textOf(target()).includes(note.content));
  nodes(render()).find(n=>n.props?.['aria-expanded']===true).props.onClick();
  assert.ok(!target());
  h.f.location.key = 'click2';
  render(); h.flushEffects();
  assert.ok(target());
});

test('live updates remove withdrawn likes and hidden comments, and stop listening to removed recommendations', async t => {
  const h = await uiHarness('src/components/layout/useLibraryAlerts.ts','useLibraryAlerts');
  t.after(h.cleanup);
  const rec = {recommendation:'같이 읽자',motivation:'',threadId:'thread'};
  h.f.books = [{...book,wishlistNotes:{mina:rec}}];
  const render = () => {
    const result = h.render(h.Component);
    h.flushEffects();
    return result.entries.map(entry=>entry.kind);
  };
  render();
  const guest = h.f.listeners.find(l=>l.ref==='spaces/space/guestbook');
  const discussion = h.f.listeners.find(l=>l.ref==='spaces/space/discussions');
  const comment = h.f.listeners.find(l=>l.ref.path?.endsWith('/threads/thread/comments'));
  const stamp = {toDate:()=>new Date(now)};
  const doc = (id:string, data:object) => ({id,data:()=>data});
  const row = {id:'first',authorId:'sungmo',text:'좋아',createdAt:stamp};
  guest.callback({docs:[doc('mine',{...myPost,createdAt:stamp,hearts:{sungmo:stamp}})]});
  discussion.callback({docs:[doc(book.id,{reviews:[review]})]});
  comment.callback(h.snapshot([row]));
  assert.deepEqual(render().sort(),['added','comment','like','review']);
  guest.callback({docs:[doc('mine',{...myPost,createdAt:stamp,hearts:{}})]});
  comment.callback(h.snapshot([{...row,hidden:true}]));
  assert.deepEqual(render().sort(),['added','review']);
  h.f.books = [...h.f.books,{...book,id:'second',wishlistNotes:{mina:rec}}];
  render();
  assert.equal(comment.active,true);
  h.f.books = [book];
  render();
  assert.equal(comment.active,false);
  h.unmount();
  assert.ok(h.f.listeners.every(l=>!l.active));
});
