import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BookCheck, BookPlus, Heart, MessageCircle, Reply, BookOpen, PenLine, BookHeart } from 'lucide-react';
import { isUnread } from '@/lib/libraryAlerts';
import { useLibraryAlerts } from './useLibraryAlerts';

const icons = {added: BookPlus, completed: BookCheck, post: MessageCircle, reply: Reply,
  like: Heart, recommendation: BookHeart, comment: MessageCircle, review: BookOpen, thought: PenLine};
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const pageSize = 20;

type Props = {
  key?: string;
  keyId: string;
  open: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onClose: () => void;
};

export function LibraryAlerts({ keyId, open, buttonRef, onToggle, onClose }: Props) {
  const { entries, loading, failed, retry } = useLibraryAlerts();
  const storageKey = 'bookmoa:alerts:' + keyId;
  const list = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(pageSize);
  const [lastBookTime] = useState(() => {
    try { return Number(localStorage.getItem(storageKey)) || 0; }
    catch { return 0; }
  });
  const readKey = storageKey + ':read';
  const [seen, setSeen] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(readKey) || '[]')); }
    catch { return new Set(); }
  });
  const unread = entries.filter(entry => isUnread(entry, seen, lastBookTime)).length;
  function markRead(ids: string[]) {
    setSeen(previous => {
      if (ids.every(id => previous.has(id))) return previous;
      return new Set([...previous, ...ids]);
    });
  }
  useEffect(() => {
    try { localStorage.setItem(readKey, JSON.stringify([...seen])); } catch { /* Session only. */ }
  }, [seen, readKey]);

  useEffect(() => {
    const root = list.current;
    if (!open || !root) {
      setLimit(pageSize);
      return;
    }
    const observer = new IntersectionObserver(changes => {
      const visible = changes.filter(item => item.intersectionRatio >= 0.6);
      if (visible.length) markRead(visible.map(item => (item.target as HTMLElement).dataset.alertId!));
    }, {root, threshold: 0.6});
    root.querySelectorAll('[data-alert-id]').forEach(row => observer.observe(row));
    return () => observer.disconnect();
  }, [entries, limit, open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={open ? '알림 닫기' : '알림 열기'}
        aria-expanded={open}
        aria-controls={open ? 'library-alerts' : undefined}
        onClick={onToggle}
        className="relative flex size-11 items-center justify-center rounded-full text-neutral-950 transition-colors hover:bg-neutral-100 aria-expanded:bg-neutral-100"
      >
        <Bell size={23} strokeWidth={1.9} />
        {unread > 0 && (
          <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full border-2 border-white bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <section id="library-alerts" aria-label="서재 알림" className="absolute right-0 top-full mt-2 flex max-h-[min(20rem,calc(100dvh-6rem))] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-neutral-200/80 bg-white p-2 shadow-[0_8px_32px_rgba(0,0,0,0.09)]">
          <h2 className="shrink-0 px-3 py-2 text-base font-bold">알림</h2>
          <div ref={list} className="min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin]"
            onScroll={({currentTarget: el}) => {
              if (limit < entries.length && el.scrollHeight - el.scrollTop - el.clientHeight < 100) {
                setLimit(limit + pageSize);
              }
            }}>
            {failed && <button type="button" onClick={retry} className="px-3 py-2 text-left text-xs text-slate-600">
              일부 알림을 불러오지 못했어요. <span className="underline">다시 시도</span>
            </button>}
            {!entries.length && !failed && (
              <p className="px-3 py-8 text-center text-sm text-neutral-500">{loading ? '불러오는 중…' : '아직 알림이 없어요.'}</p>
            )}
            {entries.slice(0, limit).map(({ id, href, kind, time, title, preview }) => {
              const Icon = icons[kind];
              const book = kind === 'added' || kind === 'completed';
              return (
                <Link key={id} data-alert-id={id} to={href} onClick={() => { markRead([id]); onClose(); }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-neutral-50">
                  <Icon className="size-5 shrink-0 text-[#293249]" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{title}</p>
                    {!book && <p className="mt-0.5 truncate text-sm text-neutral-600">{preview}</p>}
                    <p className="mt-1 text-xs text-neutral-500">
                      {book && preview + ' · '}
                      {time === null ? '이전 활동' : book ? new Date(time).toLocaleDateString('ko-KR', {timeZone:'Asia/Seoul'}) : dateFormat.format(time)}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
