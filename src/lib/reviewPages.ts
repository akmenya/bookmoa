import { discussionThought, orderedRounds, type DiscussionMember, type StoredBookDiscussion, type ReviewNote } from './discussions';

export function reviewPages(data: StoredBookDiscussion | null, members: DiscussionMember[]) {
  const reviews = data?.reviews ?? [];
  const final = reviews.find(item => item.id === 'final');
  const overall: Record<string, ReviewNote> = {...final?.notes};
  for (const member of members) {
    if (overall[member.uid]) continue;
    const prior = discussionThought(data, member.uid, members).trim();
    if (prior && !data?.reflections?.some(m => m.authorUid === member.uid && m.content.trim() === prior)) {
      overall[member.uid] = {content:prior, updatedAt:''};
    }
  }
  const pages = orderedRounds(reviews).map((review, i) => ({
    id:review.id, label:(i + 1) + '회 책평', day:review.day, notes:review.notes,
  })).reverse();
  if (Object.keys(overall).length || members.some(m => data?.linesByReview?.final?.[m.uid]) || !pages.length) {
    pages.unshift({id:'final', label:'책 전체 총평', day:final?.day || '', notes:overall});
  }
  return pages;
}

export function pageLine(note?: ReviewNote) {
  if (!note) return '';
  if (note.oneLine) return note.oneLine.text;
  const text = Array.from(note.content.trim().replace(/\s+/g, ' '));
  return text.length <= 60 ? text.join('') : text.slice(0, 59).join('') + '…';
}
