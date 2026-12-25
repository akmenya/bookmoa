import type { Book } from '../types';

const dayFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function koreaDay(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dayFormat.format(date);
}

export function monthShift(month: string, offset: number) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
}

export function monthWeeks(month: string) {
  const first = Date.parse(month + '-01T00:00:00Z');
  const firstMonday = first - ((new Date(first).getUTCDay() + 6) % 7) * 86400000;
  const end = Date.parse(monthShift(month, 1) + '-01T00:00:00Z');
  return Array.from({length: Math.ceil((end - firstMonday) / 604800000)}, (_, week) =>
    Array.from({length: 7}, (_, day) => new Date(firstMonday + (week * 7 + day) * 86400000).toISOString().slice(0, 10))
  );
}

export function calendarEntries(books: Book[]) {
  return books.flatMap(book => {
    const end = koreaDay(book.completedAt);
    if (book.deletedAt || book.status !== 'completed' || !end) return [];
    const start = koreaDay(book.startedAt);
    return [{book, start: start && start < end ? start : end, end}];
  }).sort((a, b) => a.end.localeCompare(b.end) || a.book.id.localeCompare(b.book.id));
}

export type ReadingEntry = ReturnType<typeof calendarEntries>[number];

// Current reads appear on the monthly grid only. A target is never a completion.
export function currentEntries(books: Book[], today: string): ReadingEntry[] {
  return books.flatMap(book => {
    const start = koreaDay(book.startedAt);
    if (book.deletedAt || book.status !== 'reading' || !start || start > today) return [];
    return [{book, start, end: today}];
  });
}

// Lines that overlap on the same day occupy separate rows.
export function weekLines(days: string[], entries: ReadingEntry[]) {
  const lanes: number[] = [];
  return entries.flatMap(entry => {
    if (entry.start === entry.end || entry.end < days[0] || entry.start > days[6]) return [];
    const from = entry.start < days[0] ? 0 : days.indexOf(entry.start) + 0.5;
    const to = entry.end > days[6] ? 7 : days.indexOf(entry.end) + 0.5;
    const free = lanes.findIndex(last => last < from);
    const lane = free < 0 ? lanes.length : free;
    lanes[lane] = to;
    return [{entry, from, to, lane}];
  });
}
