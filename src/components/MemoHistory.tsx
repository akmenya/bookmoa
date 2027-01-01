import { alertAnchor } from '@/lib/alertAnchor';
import { koreaDay } from '@/lib/readingCalendar';
import type { DiscussionMember, TimelineEntry } from '@/lib/discussions';

export function MemoHistory({entries, members}: {entries: TimelineEntry[]; members: DiscussionMember[]}) {
  return <>{entries.map((item, index) => {
    const author = members.find(member => member.uid === item.authorUid);
    const day = koreaDay(item.createdAt);
    return <article key={item.id || index} id={item.id ? alertAnchor('memo', item.id) : undefined} className="space-y-2 rounded-xl bg-gray-50 p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-bold text-slate-600">{author?.nickname || author?.displayName || item.author}</h3>
        <time className="journal-meta" dateTime={day || undefined}>{day.replaceAll('-', '.') || item.date}</time>
      </div>
      {item.question && <p className="journal-text text-slate-500">{item.question}</p>}
      <p className="journal-text">{item.content}</p>
    </article>;
  })}</>;
}
