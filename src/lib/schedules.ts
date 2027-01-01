import { koreaDay } from './readingCalendar';

export type ScheduleDraft = { day: string; title: string; time: string; bookId: string };
export type Schedule = ScheduleDraft & { id: string; authorId: string; hidden: boolean; version: number };

export function validDay(day: string) {
  return /^(19|20|21)\d\d-\d\d-\d\d$/.test(day) && koreaDay(day) === day;
}

export function validSchedule(draft: ScheduleDraft) {
  return validDay(draft.day) && !!draft.title.trim() && draft.title.length <= 100 &&
    !/[\r\n]/.test(draft.title) && draft.bookId.length <= 256 &&
    (!draft.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(draft.time));
}

export function scheduleRows(items: Schedule[], from: string, until: string) {
  return items.filter(item => !item.hidden && item.day >= from && item.day <= until && validSchedule(item))
    .sort((a,b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
}

export function scheduleChange(uid: string, draft: ScheduleDraft, original?: Schedule, hide = false) {
  if (!uid || !validSchedule(draft) || (hide && !original) ||
      (original && (original.authorId !== uid || original.hidden))) throw Error('일정을 변경할 수 없어요.');
  return {
    authorId: uid, day: draft.day, title: draft.title.trim(), time: draft.time,
    bookId: draft.bookId, hidden: hide, version: (original?.version ?? 0) + 1,
  };
}

export function dayLink(day: string) {
  return '/calendar?month=' + day.slice(0,7) + '&day=' + day;
}
