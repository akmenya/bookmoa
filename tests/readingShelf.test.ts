import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteBookKey } from '../src/lib/bookQuotes';
import { bindingFor, nextQuote, readingShelf, snapBook, wrap } from '../src/lib/readingShelf';
import type { Book } from '../src/types';

function volume(id: string, year: string): Book {
  const book: Book = { id, title: id, author: '작가', createdAt: year, status: 'completed', spaceId: 'test' };
  book.quoteLookup = { key: quoteBookKey(book), status: 'ready', checkedAt: year, quotes: [
    { text: id, sourceUrl: '', sourceTitle: '' },
    { text: '숨김', sourceUrl: '', sourceTitle: '', hidden: true },
  ] };
  return book;
}

test('only finished, non-deleted books appear, including those without quotes', () => {
  const a = volume('A', '2024');
  const b = volume('B', '2025');
  const books: Book[] = [b, a, {...a, status: 'reading'}, {...a, status: 'planned'}, {...b, deletedAt: '2026'},
    {...volume('C','2026'), quoteLookup: null}, {...volume('D','2027'), author: '편집한 작가'}];
  const shelf = readingShelf(books);
  assert.deepEqual(shelf.map(item => [item.book.id, item.quotes]), [['A', ['A']], ['B', ['B']], ['C', []], ['D', []]]);
  assert.equal(books[0], b);
  assert.deepEqual(readingShelf([]), []);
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
  assert.equal(bindingFor({...book, isbn: '9788934939603'}).spine, undefined);
  assert.equal(bindingFor(book).front, undefined);
});
