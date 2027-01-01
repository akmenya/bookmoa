import test from 'node:test';
import assert from 'node:assert/strict';
import { readingStats } from '../src/lib/readingStats';
import { dashboardBooks, pendingReviews, writingComparison } from '../src/lib/dashboard';
import type { Book } from '../src/types';
import { uiHarness, nodes, textOf } from './uiHarness';

test('dashboard links use the original calendar route and the logo landing page', async t => {
  const h = await uiHarness('src/pages/HomeDashboard.tsx', 'HomeDashboard');
  t.after(h.cleanup);
  const links = nodes(h.render(h.Component)).filter(n => n.type === 'a');
  assert.deepEqual(links.map(n => [textOf(n), n.props.to]), [['책장','/'], ['달력','/calendar'], ['대시보드','/stats']]);
});

const book: Book = {id:'a', title:'책', author:'저자', createdAt:'2025-12-01', spaceId:'test',
  status:'completed', startedAt:'2025-12-28', completedAt:'2025-12-31T15:00:00Z'};

test('stats use Korean dates, count overlaps once and separate missing periods from completions', () => {
  const books = [book, {...book, id:'b', startedAt:'2026-01-01', completedAt:'2026-01-03'},
    {...book, id:'c', startedAt:undefined, completedAt:'2026-04-02'}, {...book, deletedAt:'2026-01-02'}];
  const stats = readingStats(books, '2027-01-02');
  assert.deepEqual(stats.years,['2027','2026','2025']);
  assert.equal(stats.months[0].titles.length,2);
  assert.equal(stats.months[3].titles.length,1);
  assert.equal(stats.dayCount,3);
  assert.equal(stats.timeline.length,2);
  assert.equal(stats.timeline[0].from,0);
  const prev = readingStats(books, '2027-01-02','2025');
  assert.equal(prev.dayCount,4);
  assert.equal(prev.timeline[0].to,12);
  assert.equal(prev.finished.length,0);
});

test('ongoing periods include leap days but never count as completions', () => {
  const stats = readingStats([{...book,status:'reading',startedAt:'2024-02-28',completedAt:undefined}], '2024-03-01');
  assert.equal(stats.months[1].days,2);
  assert.equal(stats.dayCount,3);
  assert.equal(stats.finished.length,0);
  assert.equal(readingStats([], '2024-03-01').dayCount,0);
});

test('stats update by year and the monthly charts link to the calendar', async t => {
  const h = await uiHarness('src/pages/ReadingStats.tsx', 'ReadingStats');
  t.after(h.cleanup);
  h.f.books = [book];
  const tree = h.render(h.Component);
  const chart = nodes(tree).find(n => n.type?.name === 'MonthlyChart' && !n.props.days);
  const links = nodes(chart.type(chart.props)).filter(n => n.type === 'a');
  assert.equal(links.length,12);
  assert.equal(links[0].props.to, '/calendar?month=2026-01');
  assert.equal(links[0].props['aria-label'], '2026년 1월 완독 1권');
  nodes(tree).find(n => n.type === 'select').props.onChange({target:{value:'2025'}});
  assert.match(textOf(h.render(h.Component)),/월별 완독 0권/);
});

test('completed count opens the filtered library', async t => {
  const h = await uiHarness('src/pages/Library.tsx');
  t.after(h.cleanup);
  h.f.location = {search: '?status=completed'};
  h.f.books = [{id:'a', status:'completed', title:'완독한 도서'}, {id:'b', status:'reading', title:'읽는 도서'}];
  const tree = h.render(h.Component);
  assert.match(textOf(tree), /완독한 도서/);
  assert.doesNotMatch(textOf(tree), /읽는 도서/);
});

test('dashboard shows current and upcoming books together, falling back to the latest completion', () => {
  const next = {...book,status:'planned' as const,completedAt:undefined};
  const recommended = {...next,id:'b',wishlistNotes:{other:{recommendation:'같이 읽자',motivation:''}}};
  const reading = {...next,id:'c',status:'reading' as const};
  const latest = {...book,id:'later',completedAt:'2026-02-01'};
  const books = [book,next,recommended,reading,latest];
  assert.deepEqual(dashboardBooks(books,'other'),{first:reading,next:recommended});
  assert.deepEqual(dashboardBooks(books),{first:reading,next});
  assert.deepEqual(dashboardBooks([latest,book,next,recommended,{...reading,deletedAt:'today'}],'other'),
    {first:latest,next:recommended});
  assert.deepEqual(dashboardBooks([book,{...recommended,completedAt:'yesterday'}],'other'),{first:book,next:undefined});
  assert.deepEqual(dashboardBooks([]),{first:undefined,next:undefined});
});

test('reading pair links each cover without extra details or action buttons', async t => {
  const h = await uiHarness('src/components/ReadingPair.tsx','ReadingPair');
  t.after(h.cleanup);
  const current = {...book,status:'reading',completedAt:undefined};
  const next = {...current,id:'next',title:'다음 도서',status:'planned'};
  const tree = h.render(h.Component,{books:[current,next],className:''});
  assert.match(textOf(tree),/읽고 있는 책.*다음에 읽을 책/);
  const links = nodes(tree).filter(n => n.type==='a').map(n => n.props.to);
  assert.deepEqual(links,['/library/a','/wishlist/next']);
  assert.doesNotMatch(textOf(tree),/책평 쓰기|질문 보기|추천 글 보기|다른 책 고르기/);
  const previous = h.render(h.Component,{books:[book,next],className:''});
  assert.match(textOf(previous),/최근에 읽은 책.*다음에 읽을 책/);
  assert.doesNotMatch(textOf(previous),/2025[.]12/);
});

test('dashboard opens the precise missing round or final, preserving chronological numbering', () => {
  const note = {content:'내 생각',updatedAt:'2026-12-25'};
  const reviews = [
    {id:'second',day:'2026-12-26',range:'2장',notes:{other:note}},
    {id:'first',day:'2026-12-25',range:'1장',notes:{other:note,me:note}},
    {id:'final',day:'2026-12-27',range:'',notes:{other:note}},
  ];
  const data = new Map([['a',{reviews}],['b',{reviews}]]);
  const rows = pendingReviews([book,{...book,id:'b',deletedAt:'today'}],data,'me','other');
  assert.deepEqual(rows.map(r=>r.label),['총평','2회 책평']);
  assert.equal(rows[1].href,'/library/a?write=reply#alert-review-second');
  assert.deepEqual(pendingReviews([book],data,'other','me'),[]);
});

test('dashboard reply opens the matching editor once and leaves existing drafts alone',async t=>{
  const h = await uiHarness('src/components/BookReviews.tsx','BookReviews');
  t.after(h.cleanup);
  const reviews = [{id:'r1',day:'2026-01-01',range:'3장',notes:{sungmo:{content:'책평',updatedAt:'2026-01-01'}}}];
  const render = () => {const tree=h.render(h.Component,{book,reviews});h.flushEffects();return tree;};
  h.f.location = {key:'write',search:'?write=reply',hash:'#alert-review-r1'};
  render();
  const editor = render();
  assert.ok(nodes(editor).some(n=>n.type==='input' && n.props.value==='3장'));
  h.f.location = {key:'next',search:'?write=new',hash:'#alert-reviews'};
  render();
  assert.ok(nodes(render()).some(n=>n.type==='input' && n.props.value==='3장'));
  nodes(render()).find(n=>n.type==='dialog').props.onCancel({preventDefault(){}});
  assert.ok(!nodes(render()).some(n=>n.type==='dialog'));
});

test('a partner note adds a task until my note is saved in the same round', () => {
  const note = {content:'읽고 남긴 글',updatedAt:'2027-01-01'};
  const round = {id:'one',day:'2027-01-01',range:'1장',notes:{partner:note}};
  const data = new Map<string, import('../src/lib/discussions').StoredBookDiscussion>();
  const pending = () => pendingReviews([book],data,'me','partner');
  assert.equal(pending().length,0);
  data.set(book.id,{reviews:[round]});
  assert.equal(pending().length,1);
  const separate = {...round,id:'two',notes:{me:note}};
  data.set(book.id,{reviews:[round,separate]});
  assert.equal(pending().length,1);
  data.set(book.id,{reviews:[{...round,notes:{...round.notes,me:note}},separate]});
  assert.equal(pending().length,0);
});

test('comparison uses the discussion date and Korean 30-day window, and counts only attributable originals', () => {
  const note = {content:'기록',updatedAt:'2027-01-01'};
  const discussion = {
    reviews:[
      {id:'one',day:'2026-12-02',range:'',notes:{me:note}},
      {id:'final',day:'2026-12-03',range:'',notes:{me:note,you:note}},
    ],
    reflections:[{id:'m',date:'',author:'친구',authorUid:'you',title:'메모',content:'기록',createdAt:'2026-12-02T15:00:00Z'}],
  };
  const post = {id:'post',authorId:'me',text:'단상',bookId:null,replyTo:null,hearts:{},hasPhoto:false,hidden:false,
    createdAt:'2026-12-02T14:59:59Z'};
  const active = {...book,wishlistNotes:{you:{recommendation:'추천',motivation:''}}};
  const compare = (recent:boolean) => writingComparison({
    books:[active,{...active,id:'trash',deletedAt:'2026-12-31'}],
    readers:['me','you'],today:'2027-01-01',recent,
    discussions:new Map([[book.id,discussion],['trash',discussion]]),
    guests:[post,{...post,replyTo:'x'},{...post,hidden:true},{...post,authorId:'unknown'}],
  });
  assert.deepEqual(compare(false).totals,[3,3]);
  assert.equal(compare(false).max,2);
  assert.deepEqual(compare(true).rows.map(row=>row.values),[[1,1],[0,0],[0,1],[0,0]]);
  assert.deepEqual(compare(true).totals,[1,2]);
});
