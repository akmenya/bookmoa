import type { Book } from '../types';
import { orderedRounds, type StoredBookDiscussion } from './discussions';
import { alertAnchor } from './alertAnchor';
import { wishlistShelf } from './readingShelf';
import { calendarEntries, koreaDay } from './readingCalendar';
import type { GuestEntry } from './guestbook';

type ActivitySource = {
  books: Book[];
  discussions: Map<string, StoredBookDiscussion>;
  guests: GuestEntry[];
  readers: [string, string];
  today: string;
  recent: boolean;
};

export function writingComparison({books, discussions, guests, readers, today, recent}: ActivitySource) {
  const counts = { '책평': [0,0], '단상': [0,0], '독서 메모': [0,0], '추천 글': [0,0] };
  const totals = [0,0];
  const from = new Date(Date.parse(today) - 29 * 86400000).toISOString().slice(0,10);
  function count(category: keyof typeof counts, author?: string, date?: string) {
    if (!author) return;
    const side = readers.indexOf(author);
    if (side < 0) return;
    if (recent) {
      const day = koreaDay(date);
      if (!day || day < from || day > today) return;
    }
    counts[category][side]++;
    totals[side]++;
  }
  for (const entry of guests) {
    if (!entry.hidden && !entry.replyTo) count('단상', entry.authorId, entry.createdAt);
  }
  for (const book of books) {
    if (book.deletedAt) continue;
    const discussion = discussions.get(book.id);
    for (const review of discussion?.reviews ?? []) {
      for (const id of readers) {
        if (review.notes[id]?.content.trim()) count('책평', id, review.day);
      }
    }
    for (const memo of discussion?.reflections ?? []) {
      if (memo.content.trim()) count('독서 메모', memo.authorUid, memo.createdAt);
    }
    for (const id of readers) {
      const note = book.wishlistNotes?.[id];
      if (note?.recommendation?.trim()) count('추천 글', id, note.recommendedAt);
    }
  }
  const rows = Object.entries(counts).map(([label,values]) => ({label, values}));
  return {rows, totals, max: Math.max(1, ...rows.flatMap(row => row.values))};
}

export function dashboardBooks(books: Book[], partner?: string) {
  const current = books.find(book => !book.deletedAt && book.status === 'reading');
  const first = current ?? calendarEntries(books).at(-1)?.book;
  const planned = wishlistShelf(books).map(item => item.book);
  if (!partner) return {first, next: planned[0]};
  const recommendations = planned.filter(book => book.wishlistNotes?.[partner]?.recommendation?.trim())
    .sort((a,b) => (b.wishlistNotes?.[partner]?.recommendedAt || '').localeCompare(a.wishlistNotes?.[partner]?.recommendedAt || ''));
  return {first, next: recommendations[0] ?? planned[0]};
}

export function pendingReviews(books: Book[], discussions: Map<string,StoredBookDiscussion> | undefined,
  uid?: string, partner?: string) {
  if (!uid || !partner || !discussions) return [];
  return books.flatMap(book => {
    if (book.deletedAt) return [];
    const reviews = discussions.get(book.id)?.reviews ?? [];
    const rounds = orderedRounds(reviews);
    const final = reviews.find(review => review.id === 'final');
    return [...rounds, final].flatMap((review,index) => {
      if (!review?.notes[partner]?.content.trim() || review.notes[uid]?.content.trim()) return [];
      return [{
        book, day: review.day, range: review.range,
        label: review.id === 'final' ? '총평' : (index+1) + '회 책평',
        href: '/library/' + encodeURIComponent(book.id) + '?write=reply#' + alertAnchor('review',review.id),
      }];
    });
  }).sort((a,b) => b.day.localeCompare(a.day));
}
