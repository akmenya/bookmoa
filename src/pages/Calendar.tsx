import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react';
import { BookCover } from '@/components/common/BookCover';
import { useData } from '@/contexts/DataContext';
import { calendarEntries, currentEntries, koreaDay, monthShift, monthWeeks, weekLines, type ReadingEntry } from '@/lib/readingCalendar';
import { sampleAccent } from '@/lib/coverAccent';
import { bindingFor } from '@/lib/readingShelf';
import { useGuestbook } from '@/components/guestbook/useGuestbook';
import { GuestDrawer, GuestStatus } from '@/components/guestbook/GuestEntries';
import './Calendar.css';
import { useSchedules } from '@/hooks/useSchedules';
import { validDay } from '@/lib/schedules';

const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

function useMarkerColors(entries: ReadingEntry[]) {
  const [colors, setColors] = useState<Record<string, string>>({});
  useEffect(() => {
    const pending: HTMLImageElement[] = [];
    for (const {book} of entries) {
      if (bindingFor(book).hasCoverAccent || !book.coverImage) continue;
      const url = book.coverImage;
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.referrerPolicy = 'no-referrer';
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 32;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(image, 0, 0, 32, 32);
        const accent = sampleAccent(ctx.getImageData(0, 0, 32, 32).data);
        if (accent) setColors(previous => ({...previous, [url]: accent}));
      };
      // If the bookstore disallows pixel access, keep the shelf accent.
      image.src = url;
      pending.push(image);
    }
    return () => { for (const image of pending) image.onload = null; };
  }, [entries]);
  return colors;
}

export default function Calendar() {
  const { books, isLoading } = useData();
  const [params, setParams] = useSearchParams();
  const today = koreaDay(new Date().toISOString());
  const entries = useMemo(() => calendarEntries(books), [books]);
  const ongoing = useMemo(() => currentEntries(books, today), [books, today]);
  const guest = useGuestbook();
  const requestedDay = params.get('day') || '';
  const day = validDay(requestedDay) ? requestedDay : '';
  const requested = day.slice(0, 7) || params.get('month') || '';
  const month = /^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/.test(requested)
    ? requested : today.slice(0, 7);
  const year = month.slice(0, 4);
  const monthNumber = Number(month.slice(-2));
  const weeks = monthWeeks(month);
  const yearly = entries.filter(e => e.end.startsWith(year));
  const finished = yearly.filter(e => e.end.startsWith(month));
  const first = weeks[0][0];
  const last = weeks.at(-1)![6];
  const schedules = useSchedules(first, last);
  const byDay = useMemo(() => {
    const groups = new Map<string, typeof schedules.rows>();
    for (const item of schedules.rows) {
      if (!groups.has(item.day)) groups.set(item.day, []);
      groups.get(item.day)!.push(item);
    }
    return groups;
  }, [schedules.rows]);
  const active = useMemo(() => [...entries, ...ongoing].filter(e => e.start <= last && e.end >= first), [entries, ongoing, first, last]);
  const colors = useMarkerColors(active);
  const change = (date: string) => setParams({month: date}, {replace: true});
  function selectDay(date?: string) {
    setParams(date ? {month: date.slice(0, 7), day: date} : {month}, {replace: true});
  }
  const go = (offset: number) => change(monthShift(month, offset));

  if (isLoading) return <p role="status" className="p-12 text-center text-sm text-neutral-500">달력을 불러오는 중이에요.</p>;
  return (
    <div className="reading-calendar">
      <header className="calendar-top">
        <div className="calendar-title" aria-live="polite">
          <h1 aria-label={year + '년 ' + monthNumber + '월'}>{months[monthNumber - 1]} {year}</h1>
          <span>완독 {finished.length}권</span>
        </div>
        <div className="calendar-nav">
          <button type="button" aria-label="이전 달" disabled={month === '1900-01'} onClick={() => go(-1)}><ChevronLeft /></button>
          <button type="button" onClick={() => change(today.slice(0, 7))}>오늘</button>
          <button type="button" aria-label="다음 달" disabled={month === '2199-12'} onClick={() => go(1)}><ChevronRight /></button>
        </div>
      </header>
      {guest.failed && <GuestStatus data={guest} />}
      {schedules.failed && !day && <p role="alert" className="mt-3 text-sm text-red-700">일정을 불러오지 못했어요. <button className="underline" onClick={schedules.retry}>다시 시도</button></p>}
      {day && <GuestDrawer day={day} data={guest} select={selectDay} schedules={schedules} />}
      <section aria-label="월별 독서 기록" key={month} className="calendar-grid">
        <div className="calendar-weekdays">{weekdays.map(day => <span key={day}>{day}</span>)}</div>
        {weeks.map(days => {
          const lines = weekLines(days, active);
          const depth = Math.max(0, ...lines.map(line => line.lane));
          return (
            <div key={days[0]} className="calendar-week">
              {lines.map(({entry, from, to, lane}) => (
                <div className="reading-period" key={entry.book.id} aria-hidden="true"
                  style={{left: from * 100 / 7 + '%', width: (to - from) * 100 / 7 + '%',
                    backgroundColor: colors[entry.book.coverImage || ''] ?? bindingFor(entry.book).accent,
                    marginTop: 'calc(' + lane + ' * var(--lane-height))'}} />
              ))}
              {days.map(date => {
                const items = byDay.get(date) ?? [];
                const count = guest.days.get(date)?.length ?? 0;
                const titles = items.map(item => item.title).join(' · ');
                return (
                <div key={date} className="calendar-day" data-muted={!date.startsWith(month)} style={{paddingBottom: 'calc(' + depth + ' * var(--lane-height))'}}>
                  <button className="calendar-guest" disabled={!validDay(date)} title={titles || undefined}
                    aria-label={date + ' 일정 ' + items.length + '개 단상 ' + count + '개'}
                    aria-haspopup="dialog" aria-expanded={day === date} onClick={() => selectDay(date)}>
                    <time dateTime={date} aria-current={date === today ? 'date' : undefined}>{date.slice(-2)}</time>
                    {!!count && <MessageCircle size={13} />}
                  </button>
                  {active.filter(e => e.end === date).map(({book, start, end}) => (
                    <Link key={book.id} to={'/library/' + book.id} className="calendar-cover"
                      title={book.title + ' · ' + (start === end ? end : start + ' – ' + end)}
                      aria-label={end + (book.status === 'reading' ? ' 읽는 중 ' : ' 완독 ') + book.title}>
                      <BookCover title={book.title} coverImage={book.coverImage} isbn={book.isbn}
                        showShadow={false} className="w-full rounded-[1px] border-0" />
                      {book.status === 'reading' && <span className="absolute inset-x-0 bottom-0 bg-gray-900/90 py-0.5 text-center text-[10px] whitespace-nowrap text-white">읽는 중</span>}
                    </Link>
                  ))}
                  {items.length > 0 && <span className="calendar-schedule">
                    <span>{items[0].title}</span>{items.length > 1 && <b>+{items.length-1}</b>}
                  </span>}
                </div>
                );
              })}
            </div>
          );
        })}
      </section>
      <section aria-label="연간 완독 기록" className="calendar-year">
        <header className="calendar-top">
          <div className="calendar-title">
            <h2>{year}</h2><span>총 {yearly.length}권</span>
          </div>
          <div className="calendar-nav">
            <button type="button" aria-label="이전 해" disabled={year === '1900'} onClick={() => go(-12)}><ChevronLeft /></button>
            <button type="button" aria-label="다음 해" disabled={year === '2199'} onClick={() => go(12)}><ChevronRight /></button>
          </div>
        </header>
        <div className="calendar-months">
          {months.map((label, i) => {
            const id = year + '-' + String(i + 1).padStart(2, '0');
            const group = yearly.filter(e => e.end.startsWith(id));
            return (
              <button type="button" key={label} aria-pressed={id === month} aria-label={i + 1 + '월 완독 ' + group.length + '권'}
                onClick={event => {
                  change(id);
                  event.currentTarget.closest('main')?.scrollTo({top: 0});
                }}>
                <span className="month-stack">
                  {group.map(({book}) => {
                    const binding = bindingFor(book);
                    return <span key={book.id} style={{aspectRatio: binding.height / binding.thickness, background: binding.paper, color: binding.ink}}>
                      {binding.spine ? <img src={binding.spine} style={{width: 100 * binding.thickness / binding.height + '%'}} alt="" loading="lazy" onError={e => { e.currentTarget.hidden = true; }} /> : book.title}
                    </span>;
                  })}
                </span>
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
