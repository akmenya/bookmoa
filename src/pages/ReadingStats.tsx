import { Link, useSearchParams } from 'react-router-dom';
import { BookCover } from '@/components/common/BookCover';
import { useData } from '@/contexts/DataContext';
import { koreaDay } from '@/lib/readingCalendar';
import { bindingFor } from '@/lib/readingShelf';
import { readingStats } from '@/lib/readingStats';
import type { Book } from '@/types';
import './ReadingStats.css';

type Stats = ReturnType<typeof readingStats>;

function MonthlyChart({ months, days = false }: { months: Stats['months']; days?: boolean }) {
  const values = months.map(month => days ? month.days : month.titles.length);
  const max = days ? 32 : Math.max(2, ...values);
  const step = days ? 8 : Math.ceil(max / 4);
  const ceiling = Math.ceil(max / step) * step;
  const points = values.map((n, i) => [(i + .5) * 10, 100 - n * 100 / ceiling].join(',')).join(' ');
  return (
    <div className="stats-plot">
      {Array.from({length: ceiling / step + 1}, (_, i) => (
        <div key={i} className="stats-gridline" aria-hidden style={{bottom: i * step * 100 / ceiling + '%'}}>
          <span>{i * step}</span>
        </div>
      ))}
      {days && <svg viewBox="0 0 120 100" preserveAspectRatio="none" aria-hidden>
        <polyline points={points} stroke="#3989ef" fill="none" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>}
      {months.map(({id, titles}, i) => {
        const label = id.slice(0,4) + '년 ' + (i + 1) + '월 ' + (days ? '독서 ' + values[i] + '일' : '완독 ' + values[i] + '권');
        return (
          <Link key={id} to={'/calendar?month=' + id} aria-label={label}
            title={days || !titles.length ? label : label + ' · ' + titles.join(', ')}>
            {days ? <i className="stats-point" style={{bottom: values[i] * 100 / ceiling + '%'}} />
              : <i className="stats-bar" style={{height: values[i] * 100 / ceiling + '%'}} />}
            <span className="stats-month">{i + 1}</span>
            <span className="stats-value" aria-hidden>{i + 1}월 · {values[i]}{days ? '일' : '권'}</span>
          </Link>
        );
      })}
    </div>
  );
}

function LibraryRing({ books }: {books: Book[]}) {
  const groups = [
    { label: '완독', to: '/library?status=completed', count: books.filter(b => b.status === 'completed').length, color: '#49ac82' },
    { label: '읽는 중', to: '/current', count: books.filter(b => b.status === 'reading').length, color: '#3989ef' },
    { label: '읽고 싶은 책', to: '/wishlist', count: books.filter(b => b.status === 'planned').length, color: '#dce0e6' },
  ];
  const total = books.length || 1;
  const completed = groups[0].count * 100 / total;
  const active = (groups[0].count + groups[1].count) * 100 / total;
  return (
    <div className="stats-ring-card">
      <Link to="/library" className="stats-ring" style={{background: 'conic-gradient(' +
        groups[0].color + ' 0 ' + completed + '%, ' + groups[1].color + ' ' + completed + '% ' + active + '%, ' + groups[2].color + ' ' + active + '%)'}}>
        <span><strong>{books.length}</strong>전체 도서</span>
      </Link>
      <div className="stats-key">
        {groups.map(({to, label, color, count}) => (
          <Link key={to} to={to}><i style={{background:color}} />{label} <b>{count}</b></Link>
        ))}
      </div>
    </div>
  );
}

function Timeline({ timeline, months }: Pick<Stats,'timeline' | 'months'>) {
  if (!timeline.length) return <p className="stats-empty">이 해에 기록한 독서 기간이 없어요.</p>;
  return (
    <div className="stats-timeline">
      <div className="stats-row">
        <span>도서명</span>
        <div className="grid grid-cols-12 text-center">{months.map(({id}, i) => (
          <Link key={id} to={'/calendar?month=' + id} aria-label={i + 1 + '월 달력'}>{i + 1}</Link>
        ))}</div>
      </div>
      {timeline.map(({book, from, to, start, end}) => (
        <Link className="stats-row" key={book.id} to={'/library/' + book.id}
          title={book.title + ' · ' + start + ' ~ ' + end}>
          <span className="truncate pr-2">{book.title}</span>
          <div className="stats-track">
            <span className="sr-only">{start} ~ {end}</span>
            <i style={{left: from / 12 * 100 + '%', width: (to - from) / 12 * 100 + '%', background: bindingFor(book).accent}} />
          </div>
        </Link>
      ))}
    </div>
  );
}

export function ReadingStats() {
  const { getActiveBooks, isLoading } = useData();
  const [params, setParams] = useSearchParams();
  if (isLoading) return <p role="status" className="p-12 text-center text-sm">독서 기록을 불러오는 중이에요.</p>;
  const books = getActiveBooks();
  const { year, years, months, timeline, finished, dayCount } =
    readingStats(books, koreaDay(new Date().toISOString()), params.get('year'));
  return (
    <div className="reading-stats">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold tracking-tight">독서 현황</h1>
        <select aria-label="통계 연도" className="cursor-pointer rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
          value={year} onChange={event => setParams({year:event.target.value}, {replace:true})}>
          {years.map(value => <option key={value} value={value}>{value}년</option>)}
        </select>
      </header>
      <div className="stats-charts">
        <section>
          <h2 title="책별 독서 기간이 겹치는 날은 한 번만 계산해요">월별 독서 일수 <b>{dayCount}일</b></h2>
          <div className="stats-card"><MonthlyChart months={months} days /></div>
        </section>
        <section>
          <h2>서재 구성 <span>전체 기간</span></h2>
          <div className="stats-card"><LibraryRing books={books} /></div>
        </section>
        <section>
          <h2>월별 완독 <b>{finished.length}권</b></h2>
          <div className="stats-card"><MonthlyChart months={months} /></div>
        </section>
      </div>
      <div className="stats-details">
        <section>
          <h2>독서 타임라인 <span>{year}년</span></h2>
          <div className="stats-card"><Timeline timeline={timeline} months={months} /></div>
        </section>
        <section>
          <h2>최근 완독 <span>{year}년</span></h2>
          <div className="stats-card stats-recent">
            {finished.slice(0,5).map(({book, end}) => (
              <Link key={book.id} to={'/library/' + book.id}>
                <span aria-hidden><BookCover title={book.title} isbn={book.isbn} coverImage={book.coverImage}
                  showShadow={false} className="w-6 rounded-sm" /></span>
                <span className="min-w-0">
                  <b className="block truncate">{book.title}</b>
                  <span className="block truncate text-[11px] text-gray-500">{book.author}</span>
                </span>
                <time dateTime={end}>{end.slice(5).replace('-', '.')}</time>
              </Link>
            ))}
            {!finished.length && <p className="stats-empty">이 해에 완독한 책이 없어요.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
