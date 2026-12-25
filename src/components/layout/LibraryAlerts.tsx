import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BookCheck, BookPlus } from 'lucide-react';
import { useData } from '@/contexts/DataContext';

type Props = {
  keyId: string;
  open: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onClose: () => void;
};

export function LibraryAlerts({ keyId, open, buttonRef, onToggle, onClose }: Props) {
  const { books, isLoading } = useData();
  const storageKey = 'bookmoa:alerts:' + keyId;
  const [seen, setSeen] = useState(() => {
    try { return Number(localStorage.getItem(storageKey)) || 0; }
    catch { return 0; }
  });
  const entries = useMemo(() => books.filter(book => !book.deletedAt).map(book => {
    const completed = book.status === 'completed' && !!book.completedAt;
    return { book, completed, time: Date.parse(completed ? book.completedAt! : book.createdAt) };
  }).filter(entry => Number.isFinite(entry.time)).sort((a, b) => b.time - a.time).slice(0, 5), [books]);

  const latest = entries[0]?.time ?? 0;
  const unread = entries.filter(entry => entry.time > seen).length;
  useEffect(() => {
    if (!open || isLoading || latest <= seen) return;
    setSeen(latest);
    try { localStorage.setItem(storageKey, String(latest)); } catch { /* Session only. */ }
  }, [latest, open, isLoading, seen, storageKey]);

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
        {!isLoading && unread > 0 && (
          <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full border-2 border-white bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <section id="library-alerts" aria-label="서재 알림" className="absolute right-0 top-full mt-2 max-h-[calc(100dvh-5rem)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-neutral-200/80 bg-white p-2 shadow-[0_8px_32px_rgba(0,0,0,0.09)]">
          <h2 className="px-3 py-3 text-base font-bold">알림</h2>
          {isLoading || !entries.length ? (
            <p className="px-3 py-8 text-center text-sm text-neutral-500">{isLoading ? '불러오는 중…' : '아직 알림이 없어요.'}</p>
          ) : entries.map(({ book, completed, time }) => {
            const Icon = completed ? BookCheck : BookPlus;
            return (
              <Link key={book.id} to={'/library/' + encodeURIComponent(book.id)} onClick={onClose}
                className="flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-neutral-50">
                <Icon className="size-5 shrink-0 text-[#293249]" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{book.title}</p>
                  <p className="mt-1 text-xs text-neutral-500">{completed ? '완독' : '서재에 추가'} · {new Date(time).toLocaleDateString('ko-KR')}</p>
                </div>
              </Link>
            );
          })}
        </section>
      )}
    </>
  );
}
