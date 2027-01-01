import { calendarEntries, currentEntries, koreaDay, type ReadingEntry } from './readingCalendar';
import type { Book } from '../types';

const dayMs = 86400000;

// Month columns have equal width. Use the actual number of days within each month.
function monthPosition(date: string, inclusiveEnd: boolean) {
  const [year, month, day] = date.split('-').map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return month - 1 + (day - (inclusiveEnd ? 0 : 1)) / days;
}

export function readingStats(books: Book[], today: string, requestedYear?: string) {
  const completed = calendarEntries(books);
  const periods = [...completed, ...currentEntries(books, today)];
  const current = today.slice(0, 4);
  const options = new Set([current]);
  for (const {start, end} of periods) {
    for (let y = Number(start.slice(0, 4)); y <= Number(end.slice(0, 4)); y++) options.add(String(y));
  }
  const years = [...options].sort().reverse();
  const year = requestedYear && options.has(requestedYear)
    ? requestedYear : completed.at(-1)?.end.slice(0, 4) ?? current;
  const finished = completed.filter(e => e.end.startsWith(year)).reverse();
  const months = Array.from({length: 12}, (_, i) => ({
    id: year + '-' + String(i + 1).padStart(2, '0'), days: 0, titles: [] as string[],
  }));
  for (const {end, book} of finished) months[Number(end.slice(5, 7)) - 1].titles.push(book.title);

  const days = new Set<number>();
  const timeline = periods.flatMap((entry: ReadingEntry) => {
    const start = entry.start < year + '-01-01' ? year + '-01-01' : entry.start;
    const end = entry.end > year + '-12-31' ? year + '-12-31' : entry.end;
    if (end < start) return [];
    // A completion alone belongs in the bar chart, but isn't a known reading period.
    const recordedStart = koreaDay(entry.book.startedAt);
    if (!recordedStart || recordedStart > entry.end) return [];
    const last = Date.parse(end);
    for (let date = Date.parse(start); date <= last; date += dayMs) days.add(date);
    return [{...entry, from: monthPosition(start, false), to: monthPosition(end, true)}];
  }).sort((a,b) => a.from - b.from || a.to - b.to);
  for (const date of days) months[new Date(date).getUTCMonth()].days++;
  return {year, years, months, finished, timeline, dayCount: days.size};
}
