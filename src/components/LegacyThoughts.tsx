import { legacyThoughts } from '../lib/discussions';
import type { DiscussionMember, LegacyThoughtSlot, StoredBookDiscussion } from '../lib/discussions';

export function LegacyThoughts({ data, members, disabled, onAssign }: {
  data: StoredBookDiscussion | null;
  members: DiscussionMember[];
  disabled: boolean;
  onAssign: (slot: LegacyThoughtSlot, content: string, ownerUid: string) => void;
}) {
  const unresolved = legacyThoughts(data, members).filter(item => !data?.legacyThoughtOwners?.[item.slot]);
  if (!unresolved.length) return null;
  return <div className="space-y-4 rounded-xl border border-amber-100 bg-amber-50/40 p-5">
    <p className="text-sm text-gray-700">이전 글의 작성자를 확인해 주세요.</p>
    <p className="text-xs text-gray-500">이전 방식으로 저장된 글입니다. 작성자를 확인하면 해당 사람의 사유로 저장됩니다.</p>
    {unresolved.map(item => <div key={item.slot} className="space-y-3">
      <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800">{item.content}</p>
      <div className="flex flex-wrap gap-2">{members.map(member => <button key={member.uid} type="button" disabled={disabled} onClick={() => onAssign(item.slot, item.content, member.uid)} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-700 disabled:opacity-50">{member.nickname || member.displayName || '사용자'}의 글</button>)}</div>
    </div>)}
  </div>;
}
