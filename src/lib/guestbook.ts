import { koreaDay } from './readingCalendar';

export type GuestDraft = {
  text: string;
  photo?: string;
  bookId?: string;
  replyTo?: string;
};

export type GuestEntry = {
  id: string;
  authorId: string;
  createdAt: string;
  text: string;
  bookId: string | null;
  replyTo: string | null;
  hasPhoto: boolean;
  hearts: Record<string, boolean | string>;
  hidden: boolean;
};

export const maxText = 2000;
export const maxPhoto = 850000;

export function guestFields(authorId: string, draft: GuestDraft) {
  const text = draft.text.trim();
  if (!authorId || text.length > maxText || (!text && !draft.photo)) throw new Error('내용을 확인해 주세요.');
  if (draft.photo && (draft.photo.length > maxPhoto || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(draft.photo))) {
    throw new Error('사진을 확인해 주세요.');
  }
  return {
    authorId, text, hasPhoto: !!draft.photo, bookId: draft.bookId || null,
    replyTo: draft.replyTo || null, hearts: {}, hidden: false,
  };
}

export function guestTimeline(records: GuestEntry[]) {
  const entries = records.filter(item => !item.hidden && koreaDay(item.createdAt))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
  const days = new Map<string, GuestEntry[]>();
  for (const item of entries) {
    const day = koreaDay(item.createdAt);
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(item);
  }
  return { entries, days };
}

export function guestDate(day: string) {
  return new Date(day + 'T00:00:00+09:00').toLocaleDateString('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long',
  });
}

export async function preparePhoto(file: File) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024) {
    throw new Error('15MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('사진을 변환할 수 없어요.');
    for (const edge of [1440, 1080, 800, 540]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const photo = canvas.toDataURL('image/jpeg', .83);
      if (photo.startsWith('data:image/jpeg;base64,') && photo.length <= maxPhoto) return photo;
    }
    throw new Error('더 작은 사진을 선택해 주세요.');
  } finally {
    bitmap.close();
  }
}

// Group only the supplied entries. The calendar never brings in another day's
// content just to show a reply's parent. Keep orphaned replies visible.
export function guestThreads(entries: GuestEntry[]) {
  const ids = new Set(entries.map(entry => entry.id));
  const children = new Map<string, GuestEntry[]>();
  const roots: GuestEntry[] = [];
  for (const entry of entries) {
    if (entry.replyTo && ids.has(entry.replyTo)) {
      if (!children.has(entry.replyTo)) children.set(entry.replyTo, []);
      children.get(entry.replyTo)!.push(entry);
    } else roots.push(entry);
  }
  return roots.map(root => ({root, replies: (children.get(root.id) || []).reverse()}));
}
