import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useActivity } from './layout/ActivityContext';
import { writingComparison } from '@/lib/dashboard';
import type { Book } from '@/types';

const colors = ['bg-indigo-500', 'bg-teal-500'];

function bar(count: number, max: number, side: number) {
  return <td className="py-2">
    <div className={'flex items-center gap-2 ' + (side ? 'flex-row-reverse' : '')}>
      <span className="min-w-4 text-center text-sm font-semibold">{count}</span>
      <div aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={'h-full rounded-full motion-safe:transition-[width] ' + colors[side] + (side ? '' : ' ml-auto')}
          style={{width: count * 100 / max + '%'}}/>
      </div>
    </div>
  </td>;
}

export function WritingComparison({books,today,className}: {books:Book[]; today:string; className:string}) {
  const {user, partner} = useAuth();
  const {guests, discussions, recordsLoading, recordsFailed} = useActivity();
  const [recent, setRecent] = useState(false);
  const data = user && partner && discussions && !recordsLoading && !recordsFailed
    ? writingComparison({books, guests, discussions, readers:[user.uid,partner.uid], today, recent})
    : null;
  const names = [user?.nickname || user?.displayName || '나', partner?.nickname || partner?.displayName || '파트너'];
  function reader(i: number) {
    return <th scope="col" className="pb-3">
      <div className={'flex items-center gap-1.5 text-sm ' + (i ? 'justify-end' : '')}>
        <span aria-hidden className={'size-2 shrink-0 rounded-full ' + colors[i]}/>
        <span className="truncate">{names[i]}</span>
        <span className="shrink-0 font-medium text-slate-500">{data.totals[i]}개</span>
      </div>
    </th>;
  }

  return <section aria-labelledby="writing-title" className={className}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="writing-title" className="font-bold">우리가 남긴 기록</h2>
      <div role="group" aria-label="기록 기간" className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
        {['전체','최근 30일'].map((label,i) =>
          <button key={label} type="button" aria-pressed={recent === (i === 1)} onClick={()=>setRecent(i === 1)}
            className="rounded-md px-2.5 py-1.5 text-slate-600 aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-slate-900 aria-pressed:shadow-sm">
            {label}
          </button>)}
      </div>
    </header>
    {!data ? <p role="status" className="py-6 text-sm text-slate-500">
      {!partner ? '파트너가 연결되면 두 사람의 기록을 볼 수 있어요.' :
        recordsFailed ? '기록을 불러오지 못했어요.' : '기록을 불러오는 중…'}
    </p> :
      <table className="mt-4 w-full table-fixed tabular-nums">
        <caption className="sr-only">{recent ? '최근 30일' : '전체 기간'} 두 사람의 기록 수</caption>
        <thead>
          <tr>
            {reader(0)}
            <th scope="col" className="w-16 sm:w-20"><span className="sr-only">기록 종류</span></th>
            {reader(1)}
          </tr>
        </thead>
        <tbody>
          {data.rows.map(({label,values}) => <tr key={label}>
            {bar(values[0],data.max,0)}
            <th scope="row" className="text-center text-xs font-medium text-slate-600">{label}</th>
            {bar(values[1],data.max,1)}
          </tr>)}
        </tbody>
      </table>}
  </section>;
}
