import { sourceRounds, sourceVersion, validOneLine, validSummary, type SavedSummary, type SummaryText } from './reviewSummary';
import { koreaDay } from './readingCalendar';

export type ReviewNote = {
  content: string;
  updatedAt: string;
  oneLine?: {text: string; example?: boolean};
};

export type BookReview = {
  id: string;
  day: string;
  range: string;
  notes: Record<string, ReviewNote>;
};

export type ReviewDraft = {
  id: string;
  day: string;
  range: string;
  content: string;
  original?: BookReview;
};

export { orderedRounds } from './reviewSummary';

export function reviewError(draft: ReviewDraft, today: string) {
  if (!draft.day || draft.day < '1900-01-01' || koreaDay(draft.day) !== draft.day || draft.day > today)
    return '오늘까지의 날짜를 선택해 주세요.';
  if (!draft.content.trim()) return '내용을 입력해 주세요.';
  return '';
}

function saveReview(reviews: BookReview[], draft: ReviewDraft, uid: string, now: string) {
  const issue = reviewError(draft, koreaDay(now));
  if (issue) throw new Error(issue);
  const previous = reviews.find(review => review.id === draft.id);
  const original = draft.original;
  // Merge a partner's new note, but never silently overwrite a concurrent edit.
  const simultaneousFinal = draft.id === 'final' && !original && previous?.day === draft.day && !previous.notes[uid];
  if (!simultaneousFinal && (original?.id !== previous?.id || original?.day !== previous?.day ||
      original?.range !== previous?.range || original?.notes[uid]?.updatedAt !== previous?.notes[uid]?.updatedAt ||
      original?.notes[uid]?.content !== previous?.notes[uid]?.content)) {
    throw new Error('다른 곳에서 이 기록을 변경했어요. 작성한 글을 복사하고 최신 기록을 다시 열어 주세요.');
  }
  const range = draft.id === 'final' ? '' : draft.range.trim();
  const content = draft.content.trim();
  if (previous && previous.day === draft.day && previous.range === range && previous.notes[uid]?.content === content) {
    return reviews;
  }
  const prior = previous?.notes[uid];
  const review: BookReview = {
    id: draft.id, day: draft.day, range,
    notes: {...previous?.notes, [uid]: prior?.content === content ? prior : {content, updatedAt: now}},
  };
  return previous ? reviews.map(item => item.id === review.id ? review : item) : [...reviews, review];
}

export interface DiscussionMember {
  uid: string;
  nickname?: string;
  displayName?: string;
}

export interface TimelineEntry {
  id: string;
  date: string;
  title: string;
  author: string;
  authorUid?: string;
  content: string;
  question?: string;
  user1Thought?: string;
  user2Thought?: string;
  createdAt?: string;
}

export type LegacyThoughtSlot = 'user1Thought' | 'user2Thought';

export interface StoredBookDiscussion {
  ratingsByUid?: Record<string, number>;
  linesByReview?: Record<string, Record<string, {text: string; updatedAt: string}>>;
  reviews?: BookReview[];
  reviewSummaries?: Record<string, SavedSummary>;
  id?: string;
  bookId?: string;
  summarySourcesByUid?: Record<string, { content: string; updatedAt: string }>;
  thoughtsByUid?: Record<string, { content: string; updatedAt: string }>;
  user1Thought?: string;
  user2Thought?: string;
  content?: string;
  updatedBy?: string;
  legacyThoughtOwners?: Partial<Record<LegacyThoughtSlot, string>>;
  legacyOwnersResolved?: boolean;
  sharedSummary?: string;
  reflections?: TimelineEntry[];
  updatedAt?: string;
}

const slots: LegacyThoughtSlot[] = ['user1Thought', 'user2Thought'];
const placeholders = new Set(['파트너의 기록을 기다리는 중입니다.']);

function matchingMember(value: string | undefined, members: DiscussionMember[]) {
  if (!value) return undefined;
  const byUid = members.find(member => member.uid === value);
  if (byUid) return byUid.uid;
  const matches = members.filter(member => [member.nickname, member.displayName].includes(value));
  return matches.length === 1 ? matches[0].uid : undefined;
}

export function legacyThoughts(data: StoredBookDiscussion | null, members: DiscussionMember[]) {
  return slots.flatMap(slot => {
    const content = data?.[slot] || '';
    if (!content || placeholders.has(content)) return [];
    let ownerUid = data?.legacyThoughtOwners?.[slot];
    if (!ownerUid && !data?.legacyOwnersResolved) {
      // An editor name alone is not evidence for a different/stale card text.
      const evidence = new Set<string>();
      if (slot === 'user1Thought' && data?.content === content) {
        const uid = matchingMember(data.updatedBy, members);
        if (uid) evidence.add(uid);
      }
      for (const entry of data?.reflections || []) {
        if (entry.content !== content) continue;
        const uid = entry.authorUid || matchingMember(entry.author, members);
        if (uid) evidence.add(uid);
      }
      if (evidence.size === 1) ownerUid = [...evidence][0];
    }
    return [{ slot, content, ownerUid }];
  });
}

export function discussionThought(data: StoredBookDiscussion | null, uid: string | undefined, members: DiscussionMember[]) {
  if (!uid) return '';
  // An intentionally cleared personal thought must stay empty.
  if (data?.thoughtsByUid && Object.hasOwn(data.thoughtsByUid, uid)) return data.thoughtsByUid[uid].content;
  return legacyThoughts(data, members).filter(item => item.ownerUid === uid).map(item => item.content).join('\n\n');
}

export type DiscussionChange =
  | { kind: 'pageReview'; target: string; text: string; rating: number; original: {text: string; rating: number} }
  | { kind: 'oneLine'; target: string; sourceTime: string; sourceText: string; text: string; example?: boolean }
  | { kind: 'reviewSummary'; target: string; version: string; previousTime?: string; text: SummaryText; example?: boolean }
  | { kind: 'review'; draft: ReviewDraft }
  | { kind: 'thought'; content: string; summary?: string }
  | { kind: 'reflection'; entry: TimelineEntry }
  | { kind: 'assignLegacy'; slot: LegacyThoughtSlot; content: string; ownerUid: string };

// Called with the latest transaction snapshot, never the page's cached state.
export function updateDiscussion(previous: StoredBookDiscussion | null, bookId: string, writer: DiscussionMember, members: DiscussionMember[], change: DiscussionChange, now: string): StoredBookDiscussion {
  if (change.kind === 'pageReview') {
    const {target, rating, original} = change;
    if (target !== 'final' && !previous?.reviews?.some(r => r.id === target)) {
      throw new Error('해당 책평을 찾을 수 없어요.');
    }
    if (typeof rating !== 'number' || !Number.isInteger(rating * 2) || rating < 0 || rating > 5) {
      throw new Error('별점을 확인해 주세요.');
    }
    const text = change.text.trim();
    if (text && !validOneLine(text)) throw new Error('한 줄 평은 90자 이내로 적어 주세요.');
    // Compare only edited fields so a rating change on another page can coexist with a new line.
    const uid = writer.uid;
    const ratings = {...previous?.ratingsByUid};
    const lines = {...previous?.linesByReview?.[target]};
    if ((rating !== original.rating && (ratings[uid] ?? 0) !== original.rating) ||
        (text !== original.text && (lines[uid]?.text ?? '') !== original.text)) {
      throw new Error('다른 곳에서 수정했어요. 작성한 글을 복사하고 다시 열어 주세요.');
    }
    const next = {...previous, id: bookId, bookId};
    if (rating !== original.rating) {
      if (rating) ratings[uid] = rating;
      else delete ratings[uid];
      next.ratingsByUid = ratings;
    }
    if (text !== original.text) {
      if (text) lines[uid] = {text, updatedAt:now};
      else delete lines[uid];
      next.linesByReview = {...previous?.linesByReview, [target]:lines};
    }
    return next;
  }
  if (change.kind === 'oneLine') {
    const reviews = previous?.reviews ?? [];
    const review = reviews.find(item => item.id === change.target);
    const note = review?.notes[writer.uid];
    if (!note || note.updatedAt !== change.sourceTime || note.content !== change.sourceText || note.oneLine) {
      throw new Error('원문이나 한 줄 평이 바뀌었어요.');
    }
    if (!validOneLine(change.text)) throw new Error('한 줄 평을 확인해 주세요.');
    const oneLine = change.example ? {text: change.text.trim(), example: true} : {text: change.text.trim()};
    const notes = {...review.notes, [writer.uid]: {...note, oneLine}};
    return {...previous, reviews: reviews.map(item => item === review ? {...item, notes} : item)};
  }
  if (change.kind === 'reviewSummary') {
    const rounds = sourceRounds(previous?.reviews ?? [], change.target);
    const saved = previous?.reviewSummaries?.[change.target];
    if (!rounds.length || sourceVersion(rounds) !== change.version || saved?.updatedAt !== change.previousTime) {
      throw new Error('책평이나 요약이 바뀌었어요. 최신 글로 다시 요약해 주세요.');
    }
    if (!validSummary(change.text)) throw new Error('요약 결과가 올바르지 않아요.');
    const summary: SavedSummary = {...change.text, updatedAt: now};
    if (change.example) summary.example = true;
    return {...previous, id: bookId, bookId, reviewSummaries: {...previous?.reviewSummaries, [change.target]: summary}};
  }
  if (change.kind === 'review') {
    const reviews = saveReview(previous?.reviews ?? [], change.draft, writer.uid, now);
    if (previous && reviews === previous.reviews) return previous;
    const next = {...previous, id: bookId, bookId, reviews};
    // Personal final impressions aren't part of the AI's source material.
    if (change.draft.id !== 'final' && previous?.reviewSummaries) {
      const summaries = {...previous.reviewSummaries};
      for (const target of [change.draft.id, 'final']) {
        if (summaries[target]) summaries[target] = {...summaries[target], stale: true};
      }
      next.reviewSummaries = summaries;
    }
    return next;
  }
  const legacy = legacyThoughts(previous, members);
  const data: StoredBookDiscussion = {
    ...previous, id: bookId, bookId,
    legacyOwnersResolved: true,
    legacyThoughtOwners: { ...previous?.legacyThoughtOwners },
    thoughtsByUid: { ...previous?.thoughtsByUid },
    updatedAt: now, updatedBy: writer.uid,
  };
  for (const item of legacy) {
    if (item.ownerUid) data.legacyThoughtOwners[item.slot] = item.ownerUid;
  }
  if (change.kind === 'assignLegacy') {
    const item = legacy.find(item => item.slot === change.slot);
    if (!item || previous?.legacyThoughtOwners?.[change.slot] || item.content !== change.content) throw new Error('기존 글이 변경되었습니다. 새로고침 후 다시 확인해 주세요.');
    if (!members.some(member => member.uid === change.ownerUid)) throw new Error('작성자를 확인할 수 없습니다.');
    const existing = discussionThought(data, change.ownerUid, members);
    if (existing && existing !== item.content) throw new Error('이미 작성된 글이 있습니다. 기존 글을 복사해 내 글에 합친 뒤 다시 확인해 주세요.');
    data.legacyThoughtOwners[change.slot] = change.ownerUid;
    data.thoughtsByUid[change.ownerUid] = { content: item.content, updatedAt: now };
  } else if (change.kind === 'thought') {
    data.thoughtsByUid[writer.uid] = { content: change.content.trim(), updatedAt: now };
    if (change.summary !== undefined) data.sharedSummary = change.summary;
  } else {
    data.reflections = [...(previous?.reflections || []), { ...change.entry, authorUid: writer.uid }];
  }
  return data;
}
