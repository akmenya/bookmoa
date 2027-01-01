import type { Book, BookStatus } from '../types';
import { koreaDay } from './readingCalendar';

export type ReadingDates = Pick<Book, 'status' | 'startedAt' | 'completedAt' | 'targetAt'>;
export type PeriodDraft = { status: BookStatus; start: string; finish: string; target: string };

export function readingSwitchPrompt(current: Book, next: Book) {
  return '『' + current.title + '』은 읽기 예정으로 돌아가고 기존 목표일이 지워져요. 『' + next.title + '』을 읽기 시작할까요?';
}

export function periodDraft(book: ReadingDates): PeriodDraft {
  return {
    status: book.status,
    start: koreaDay(book.startedAt),
    finish: koreaDay(book.completedAt),
    target: koreaDay(book.targetAt),
  };
}

export function periodError({status, start, finish, target}: PeriodDraft, today: string) {
  if (status === 'planned') return '';
  const end = status === 'reading' ? target : finish;
  if ([start, end].some(day => day && (day < '1900-01-01' || day > '2199-12-31' || koreaDay(day) !== day))) {
    return '날짜를 확인해 주세요.';
  }
  if (status === 'reading' && !start) return '읽기 시작한 날을 선택해 주세요.';
  if (start > today) return '시작일은 오늘까지 선택할 수 있어요.';
  if (status === 'completed' && finish > today) return '완독일은 오늘까지 선택할 수 있어요.';
  if (start && end && end < start) return (status === 'reading' ? '목표일' : '완독일') + '은 시작일보다 빠를 수 없어요.';
  return '';
}

function dateValue(day: string, previous?: string) {
  if (!day) return undefined;
  // Preserve the original timestamp when the reader only changes the other date.
  return koreaDay(previous) === day ? previous : new Date(day + 'T00:00:00+09:00').toISOString();
}

export function periodChanges(book: ReadingDates, draft: PeriodDraft): Partial<Book> {
  const changes: Partial<Book> = {};
  if (draft.status !== book.status) changes.status = draft.status;
  if (draft.status !== 'planned' && draft.start !== koreaDay(book.startedAt)) {
    changes.startedAt = dateValue(draft.start, book.startedAt);
  }
  if (draft.status === 'completed') changes.completedAt = dateValue(draft.finish, book.completedAt);
  if (draft.status === 'reading' || book.targetAt) {
    changes.targetAt = draft.status === 'reading' ? dateValue(draft.target, book.targetAt) : undefined;
  }
  return changes;
}

export function periodLabel(book: ReadingDates) {
  const {status, start, finish, target} = periodDraft(book);
  const format = (day: string) => day.replaceAll('-', '.');
  if (status === 'planned') return '';
  if (status === 'reading') {
    return [start && format(start) + ' 시작', target && format(target) + ' 목표'].filter(Boolean).join(' · ');
  }
  if (start && finish) return format(start) + ' – ' + format(finish);
  return start ? format(start) + ' 시작' : finish ? format(finish) + ' 완독' : '';
}
