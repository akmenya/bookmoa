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
  id?: string;
  bookId?: string;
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
  | { kind: 'thought'; content: string; summary?: string }
  | { kind: 'reflection'; entry: TimelineEntry }
  | { kind: 'assignLegacy'; slot: LegacyThoughtSlot; content: string; ownerUid: string };

// Called with the latest transaction snapshot, never the page's cached state.
export function updateDiscussion(previous: StoredBookDiscussion | null, bookId: string, writer: DiscussionMember, members: DiscussionMember[], change: DiscussionChange, now: string): StoredBookDiscussion {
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
    if (!discussionThought(data, writer.uid, members)) {
      data.thoughtsByUid[writer.uid] = { content: change.entry.content, updatedAt: now };
    }
  }
  return data;
}
