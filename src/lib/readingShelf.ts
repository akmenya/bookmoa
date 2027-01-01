import { scans } from './bookScans';
import type { Book } from '../types';
import { getSavedQuotes } from './bookQuotes';

export function readingShelf(books: Book[]) {
  return books.filter(book => !book.deletedAt)
    .sort((a, b) => (a.completedAt || a.createdAt).localeCompare(b.completedAt || b.createdAt))
    .map(book => ({
      book,
      quotes: [...new Set(getSavedQuotes([book]).map(q => q.text.trim()).filter(Boolean))],
    }));
}

export type Volume = ReturnType<typeof readingShelf>[number];

export function nextQuote(quotes: string[], previous?: string) {
  const pool = quotes.length > 1 ? quotes.filter(text => text !== previous) : quotes;
  return pool[Math.floor(Math.random() * pool.length)];
}

export const wrap = (index: number, count: number) => ((index % count) + count) % count;

export function snapBook(start: number, position: number) {
  const travel = position - start;
  return Math.abs(travel) > 0.22 && Math.abs(travel) <= 0.5
    ? Math.round(start) + Math.sign(travel)
    : Math.round(position);
}

// Heights and thicknesses are relative to the responsive type size of the shelf.
type Binding = [paper: string, ink: string, accent: string, height: number, thickness: number];
// Use a distinctive jacket detail for each accent, including on mostly monochrome covers.
const bindings: Record<string, Binding> = {
  '9791191824001': ['#254e54', '#faffed', '#c1e7c9', 19.8, 2.45],
  '9788925588735': ['#192335', '#ffffff', '#f47842', 21.1, 3.6],
  '9788998441012': ['#faf7eb', '#292019', '#db5435', 18.6, 2.3],
  '9788934972464': ['#faf7ed', '#232020', '#cc4021', 20.5, 3.3],
  '9791198243430': ['#faf7eb', '#213b59', '#d7a455', 19.9, 2.7],
  '9788936439743': ['#efece5', '#282723', '#98c827', 18.9, 2.45],
  '9788934939603': ['#a5391e', '#fff2d6', '#ff842f', 20, 3.15],
  '9788937460944': ['#fffef8', '#252525', '#f7c914', 20.5, 2.3],
  '9788960519831': ['#141637', '#f6f1e6', '#7065cd', 20.2, 3.3],
  '9788937460777': ['#fffeff', '#131e29', '#f55749', 20.5, 2.6],
  '9788925573670': ['#eae4d7', '#453e50', '#b173dd', 19.6, 2.5],
  '9791164710027': ['#f9f7ef', '#1a396e', '#368ee2', 19.1, 2.8],
  '9791159031076': ['#b8af93', '#2a2419', '#b39551', 17.7, 2.2],
  '9791198754080': ['#2e2d30', '#f1efe9', '#627588', 18.4, 2.3],
  '9788983711892': ['#15161a', '#f5f1ea', '#d47a9c', 21.1, 3.65],
  '9788934981213': ['#f9e358', '#161710', '#f3d116', 20.3, 3.25],
  '9791189327156': ['#6196b9', '#071f40', '#20aecc', 18.9, 2.6],
};
const palette: Binding[] = [
  ['#192f45', '#fffaf0', '#cead7a', 19.8, 2.9], ['#f4eee0', '#262723', '#b34231', 18.9, 2.5],
  ['#953531', '#fffcf5', '#d4ad66', 19.1, 2.8], ['#34594c', '#f8f3e3', '#e9c998', 20.5, 3],
  ['#f9f9f6', '#142738', '#375f9a', 20, 2.7],
];
export function bindingFor(book: Book) {
  const hash = Array.from(book.title).reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const isbn = book.isbn?.replace(/\D/g, '') ?? '';
  const [paper, ink, accent, height, fallbackWidth] = bindings[isbn] ?? palette[hash % palette.length];
  const scan = scans[isbn];
  const url = scan && 'https://image.yes24.com/goods/' + scan[0];
  return {
    paper, ink, accent, height, hasCoverAccent: Boolean(bindings[isbn]),
    thickness: scan ? height * scan[2] / 1200 : fallbackWidth,
    shelfWidth: scan ? Math.max(1.7, height * scan[2] / 1200) : fallbackWidth,
    aspect: scan ? scan[1] / 1200 : 2 / 3,
    spine: url && url + '/SIDE/XL',
    front: url && url + '/XL',
  };
}

export function wishlistShelf(books: Book[]): Volume[] {
  return books.filter(book => !book.deletedAt && !book.completedAt && book.status === 'planned')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(book => ({book, quotes: []}));
}

// All measurements here and in WoodenBookcase are in shelf ems.
export function bookcaseRows(volumes: Volume[], width: number) {
  const gap = 0.15;
  const newRow = () => ({used: 0, books: [] as {book: Book; width: number; binding: ReturnType<typeof bindingFor>}[]});
  const rows = [newRow()];
  for (const {book} of volumes) {
    const binding = bindingFor(book);
    const size = binding.shelfWidth;
    let row = rows[rows.length - 1];
    if (row.books.length && row.used + gap + size > width) {
      row = newRow();
      rows.push(row);
    }
    row.used += (row.books.length ? gap : 0) + size;
    row.books.push({book, width: size, binding});
  }
  return {rows, gap};
}
