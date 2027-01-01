import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteBookKey } from '../src/lib/bookQuotes';
import { bindingFor, bookcaseRows, nextQuote, readingShelf, snapBook, wrap } from '../src/lib/readingShelf';
import { control, nodes, uiHarness } from './uiHarness';
import type { Book } from '../src/types';

function volume(id: string, year: string): Book {
  const book: Book = { id, title: id, author: '작가', createdAt: year, status: 'completed', spaceId: 'test' };
  book.quoteLookup = { key: quoteBookKey(book), status: 'ready', checkedAt: year, quotes: [
    { text: id, sourceUrl: '', sourceTitle: '' },
    { text: '숨김', sourceUrl: '', sourceTitle: '', hidden: true },
  ] };
  return book;
}

test('the home shelf includes every active book, even before reading or saving a quote', () => {
  const planned: Book = {...volume('C', '2026'), status: 'planned', quoteLookup: null};
  const reading: Book = {...volume('B', '2025'), status: 'reading'};
  const books: Book[] = [planned, reading, volume('A', '2024'),
    {...volume('D', '2027'), author: '편집한 작가'}];
  const shelf = readingShelf(books);
  assert.deepEqual(shelf.map(item => [item.book.id, item.quotes]), [['A', ['A']], ['B', ['B']], ['C', []], ['D', []]]);
  assert.equal(books[0], planned);
  assert.deepEqual(readingShelf([]), []);
});

test('a new book appears immediately, stays through status changes and follows trash and restore', () => {
  for (const status of ['planned', 'reading', 'completed'] as const) {
    const book = {...volume('종의 기원', '2026'), status, quoteLookup: undefined};
    assert.deepEqual(readingShelf([book]), [{book, quotes: []}]);
    const trashed = {...book, deletedAt: '2026-12-26'};
    assert.deepEqual(readingShelf([trashed]), []);
    assert.equal(readingShelf([{...trashed, deletedAt: undefined}])[0].book.id, book.id);
  }
});

test('revisiting a book avoids the previous line when possible and never borrows from another book', () => {
  assert.equal(nextQuote([], '다른 책'), undefined);
  assert.equal(nextQuote(['A'], 'A'), 'A');
  assert.equal(nextQuote(['A', 'B'], 'A'), 'B');
  assert.equal(nextQuote(['A', 'B'], 'B'), 'A');
  assert.equal(wrap(-1, 12), 11);
  assert.equal(wrap(12, 12), 0);
});

test('short swipes settle in either direction and longer scrolls can skip multiple books', () => {
  assert.equal(snapBook(0, 0.12), 0);
  assert.equal(snapBook(0, -0.5), -1);
  assert.equal(snapBook(3, 3.35), 4);
  assert.equal(snapBook(3, 6.9), 7);
  assert.equal(snapBook(7, 3.1), 3);
});

test('the front and spine use the same edition and preserve their different proportions', () => {
  const book = volume('A', '2026');
  const binding = bindingFor({...book, isbn: '978-89-3746-077-7'});
  assert.equal(binding.front, 'https://image.yes24.com/goods/372300/XL');
  assert.equal(binding.spine, 'https://image.yes24.com/goods/372300/SIDE/XL');
  assert.equal(binding.aspect, 700 / 1200);
  assert.equal(binding.thickness, binding.height * 110 / 1200);
  for (const [isbn,source,width] of [['9788934939603','9788937834790',101],['9791159031076','9791164453115',64]] as const) {
    const alternate = bindingFor({...book,isbn});
    assert.equal(alternate.front,undefined);
    assert.equal(alternate.isbn,isbn);
    assert.equal(alternate.spine,'/assets/spines/' + source + '.jpg');
    assert.equal(alternate.thickness,alternate.height * width / 1000);
  }
  assert.equal(bindingFor(book).front, undefined);
});

test('Franklin uses the matching Aladin spine even on older manual records', () => {
  const book = {...volume('벤저민 프랭클린 자서전','2026'), author:'벤자민 프랭클린', publisher:'현대지성'};
  const binding = bindingFor({...book,isbn:'979-11-397-0669-7'});
  assert.equal(binding.front, 'https://image.yes24.com/goods/111123903/XL');
  assert.equal(binding.spine, '/assets/spines/9791139706697.jpg');
  assert.equal(binding.thickness,binding.height * 73 / 1000);
  assert.equal(binding.aspect,776 / 1200);
  assert.deepEqual(bindingFor(book),binding);
  assert.equal(bindingFor({...book,publisher:'다른 출판사'}).spine,undefined);
  assert.equal(bindingFor({...book,isbn:'9780000000002'}).spine,undefined);
});

test('Darwin and the homonymous novel keep distinct jackets', () => {
  const book = {...volume('종의 기원','2026'),author:'찰스 다윈',publisher:'사이언스북스'};
  assert.equal(bindingFor(book).spine,'https://image.yes24.com/goods/76185005/SIDE/XL');
  assert.equal(bindingFor({...book,author:'정유정'}).spine,undefined);
  assert.equal(bindingFor({...book,publisher:'은행나무'}).spine,undefined);
  assert.equal(bindingFor({...volume('직접 등록','2026'),coverImage:'https://contents.kyobobook.co.kr/sih/fit-in/458x0/pdt/9791189198862.jpg'}).spine,bindingFor(book).spine);
});

test('quote manager saves, edits, hides and restores quotes on unfinished shelf books', async t => {
  const h = await uiHarness('src/components/BookQuoteEditor.tsx');
  t.after(h.cleanup);
  for (const status of ['planned', 'reading'] as const) {
    const path = 'spaces/space/books/' + status;
    h.f.docReads.set(path, {...volume(status, '2026'), spaceId:'space', status, quoteLookup: null});
    const render = () => h.render(h.Component, {book: h.f.docReads.get(path), management: true});
    const enter = (value: string) => nodes(render()).find(item => item.type === 'textarea').props.onChange({target:{value}});
    const click = async (label: string) => {
      control(render(), 'button', label).props.onClick();
      await new Promise<void>(resolve => setImmediate(resolve));
    };
    const quotes = () => readingShelf([h.f.docReads.get(path)])[0].quotes;
    enter('첫 문장');
    await click('문장 저장');
    assert.deepEqual(quotes(), ['첫 문장']);
    await click('수정');
    enter('고친 문장');
    await click('수정 저장');
    assert.deepEqual(quotes(), ['고친 문장']);
    await click('삭제');
    assert.deepEqual(quotes(), []);
    await click('복구');
    assert.deepEqual(quotes(), ['고친 문장']);
  }
});

test('wishlist shows only active planned books, newest first, without changing the home shelf', async () => {
  const {wishlistShelf} = await import('../src/lib/readingShelf');
  const next: Book = {...volume('A', '2026'), status:'planned'};
  const books: Book[] = [next, {...volume('B', '2027'), status:'planned'}, {...volume('C','2026'),status:'reading'},
    volume('D','2025'), {...next, id:'E', deletedAt:'2026-12-25'}];
  assert.deepEqual(wishlistShelf(books).map(v=>v.book.id), ['B','A']);
  next.status='reading';
  assert.deepEqual(wishlistShelf(books).map(v=>v.book.id), ['B']);
  assert.equal(readingShelf(books).length,4);
});

test('the featured editions have matching front and spine scans', () => {
  for (const [isbn,id,front,side] of [
    ['9791191824001', 103026125, 816, 117],
    ['9788925588735', 101375755, 837, 204],
    ['9788998441012', 8759796, 796, 103],
    ['9788934972464', 23030284, 850, 166],
    ['9791198243430', 119458052, 825, 152],
    ['9791189198862', 76185005, 836, 241],
  ] as const) {
    const book = bindingFor({...volume('title','2025'), isbn});
    assert.equal(book.front, 'https://image.yes24.com/goods/' + id + '/XL');
    assert.equal(book.spine, 'https://image.yes24.com/goods/' + id + '/SIDE/XL');
    assert.equal(book.aspect, front / 1200);
    assert.equal(book.thickness, book.height * side / 1200);
  }
});

test('wooden shelves wrap spines without hiding books or changing order', () => {
  assert.equal(bookcaseRows([], 30).rows.length, 1);
  const volumes = readingShelf(Array.from({length:54}, (_,i) => volume(String(i), '2026')));
  for (const width of [30, 44, 68]) {
    const {rows} = bookcaseRows(volumes, width);
    assert.ok(rows.every(row => row.used <= width));
    assert.deepEqual(rows.flatMap(row => row.books.map(b => b.book.id)), volumes.map(v => v.book.id));
  }
});

test('missing quotes never put a finished book on the wishlist', async () => {
  const { wishlistShelf } = await import('../src/lib/readingShelf');
  const book = {...volume('book','2025'), quoteLookup:null};
  assert.deepEqual(wishlistShelf([book, {...book, status:'planned', completedAt:'2025-01-01'}]), []);
  assert.equal(wishlistShelf([{...book, status:'planned'}]).length, 1);
});

test('search preserves the catalog cover even if no ISBN is returned', async t => {
  const {searchBooks} = await import('../src/lib/googleBooks');
  const old = globalThis.fetch;
  t.after(() => { globalThis.fetch = old; });
  globalThis.fetch = async () => Response.json({docs:[
    {key:'/works/example', title:'Sample A', cover_i:240727},
    {key:'/works/next', title:'Sample B', isbn:['9788934972464']},
  ]});
  const results = await searchBooks('Sample');
  assert.equal(results[0].coverImage, 'https://covers.openlibrary.org/b/id/240727-L.jpg?default=false');
  assert.match(results[1].coverImage, /9788934972464\.jpg$/);
});
