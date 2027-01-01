import { NavLink, Outlet } from 'react-router-dom';

const tabs = [
  { to: '/', label: '책장' },
  { to: '/calendar', label: '달력' },
  { to: '/stats', label: '대시보드' },
];

export function HomeDashboard() {
  return (
    <section aria-label="독서 대시보드" className="home-dashboard mx-auto max-w-[1120px] px-3 pt-3 pb-10 sm:px-6 sm:pt-6">
      <div className="rounded-2xl border border-gray-200 bg-white">
        <nav aria-label="대시보드" className="flex gap-6 border-b border-gray-100 px-5 sm:gap-8 sm:px-8">
          {tabs.map(({ to, label }) => (
            <NavLink key={to} end to={to}
              className="flex h-12 items-center border-b-2 border-transparent px-1 text-[13px] text-slate-500 hover:text-slate-900 aria-[current=page]:border-slate-900 aria-[current=page]:font-bold aria-[current=page]:text-slate-900">
              {label}
            </NavLink>
          ))}
        </nav>
        <Outlet />
      </div>
    </section>
  );
}
