import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChartNoAxesColumn, ChevronRight, Plus } from 'lucide-react';
import { useActivity } from '@/components/layout/ActivityContext';
import { BookCover } from '@/components/common/BookCover';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useSchedules } from '@/hooks/useSchedules';
import { dayLink } from '@/lib/schedules';
import { guestDate } from '@/lib/guestbook';
import { koreaDay } from '@/lib/readingCalendar';
import { ReadingPair } from '@/components/ReadingPair';
import { pendingReviews } from '@/lib/dashboard';
import { ReadingStats } from './ReadingStats';
import { WritingComparison } from '@/components/WritingComparison';

const panel = 'min-w-0 rounded-2xl border border-slate-200 p-4 sm:p-5';
const action = 'inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-950 hover:underline';
const row = 'flex items-center gap-3 py-3 text-sm hover:text-blue-700';
const empty = 'py-5 text-sm text-slate-500';
export function Dashboard() {
  const [params] = useSearchParams();
  if (params.get('view') === 'charts' || params.has('year')) return <>
    <Link to="/stats" className={action + ' ml-5 mt-5 sm:ml-8'}><ArrowLeft size={14}/> 대시보드</Link>
    <ReadingStats/>
  </>;
  return <Today/>;
}

function Today() {
  const {user,partner} = useAuth();
  const {getActiveBooks,isLoading} = useData();
  const books = getActiveBooks();
  const today = koreaDay(new Date().toISOString());
  const schedules = useSchedules(today);
  const activity = useActivity();
  const pending = pendingReviews(books,activity.discussions,user?.uid,partner?.uid);
  if (isLoading) return <p role="status" className="p-10 text-center text-sm">서재를 불러오는 중이에요.</p>;

  return <div className="p-4 text-slate-900 sm:p-8">
    <header className="mb-5 flex items-center justify-between gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">오늘의 서재</h1>
        <time dateTime={today} className="text-xs text-slate-500 sm:text-sm">{guestDate(today)}</time>
      </div>
      <Link className={action + ' shrink-0 rounded-lg border border-slate-200 px-3 py-2'} to="/stats?view=charts"><ChartNoAxesColumn size={15}/> 독서 통계</Link>
    </header>
    {activity.failed && <p role="alert" className="mb-4 text-sm text-red-700">일부 기록을 불러오지 못했어요. <button className="underline" onClick={activity.retry}>다시 시도</button></p>}
    <div className="grid gap-4 md:grid-cols-2">
      <ReadingPair className={panel} books={books} partnerId={partner?.uid} />
      <section className={panel}>
        <header className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">오늘과 다음 일정</h2>
          <Link className={action} to={dayLink(today)}><Plus size={14}/> 일정 등록</Link>
        </header>
        {schedules.failed ? <p role="alert" className={empty}>일정을 불러오지 못했어요. <button onClick={schedules.retry} className="underline">다시 시도</button></p>
          : schedules.loading ? <p className={empty}>불러오는 중…</p>
          : !schedules.rows.length && <div className="py-6 text-center">
            <p className="mb-3 text-sm text-slate-600">예정된 일정이 없어요.</p>
            <Link className={action} to="/calendar">달력에서 날짜 고르기 <ChevronRight size={14}/></Link>
          </div>}
        <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto">
          {schedules.rows.map(item => <Link key={item.id} className={row} to={dayLink(item.day)}>
            <span className="w-14 shrink-0 rounded-md bg-blue-50 py-1.5 text-center text-xs font-bold text-blue-800">{item.day === today ? '오늘' : item.day.slice(5).replace('-','.')}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{item.title}</p>
              <p className="truncate text-xs text-slate-500">{[item.time || '종일', books.find(b=>b.id===item.bookId)?.title].filter(Boolean).join(' · ')}</p>
            </div>
            <ChevronRight size={15} className="text-slate-400"/>
          </Link>)}
        </div>
      </section>
      <section className={panel}>
        <h2 className="mb-2 font-bold">내가 쓸 책평 <span className="text-sm text-slate-500">{pending.length || ''}</span></h2>
        {!pending.length && !activity.failed && <p className={empty}>{activity.loading ? '불러오는 중…' : '답할 책평이 없어요.'}</p>}
        <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
          {pending.map(item => <Link key={item.href} className={row} to={item.href}>
            <BookCover title={item.book.title} coverImage={item.book.coverImage} isbn={item.book.isbn} className="w-8 shrink-0 rounded-sm"/>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{item.book.title}</p>
              <p className="mt-1 truncate text-xs text-slate-500">{[item.label,item.range,item.day.replaceAll('-','.')].filter(Boolean).join(' · ')}</p>
            </div>
            <span className="text-xs">쓰기</span><ChevronRight size={14}/>
          </Link>)}
        </div>
      </section>
      <WritingComparison className={panel} today={today} books={books} />
    </div>
  </div>;
}
