import { isbn13 } from './isbn.js';

export type SpineSearch = { title: string; author: string; publisher?: string };

// Use the same limits for the shelf and the authenticated endpoint.
export function spineSearch(title?: string, author?: string, publisher?: string): SpineSearch | null {
  const clean = (value?: string) => value?.normalize('NFKC').trim().replace(/\s+/g, ' ') ?? '';
  title = clean(title);
  author = clean(author).replace(/\s+\(?(?:지은이|지음|저자|저)\)?$/, '');
  publisher = clean(publisher);
  if (!title || !author || /^(저자\s*미상|작자\s*미상|미상|unknown)$/i.test(author)) return null;
  if (title.length > 200 || author.length > 120 || publisher.length > 100 ||
      /[\u0000-\u001f\u007f]/.test(title + author + publisher)) return null;
  return { title, author, ...(publisher && { publisher }) };
}

export function spineQuery(isbn: string, book: SpineSearch) {
  const code = isbn13(isbn);
  if (code) return 'isbn=' + code;
  const query = spineSearch(book.title, book.author, book.publisher);
  return query ? new URLSearchParams(query).toString() : '';
}
