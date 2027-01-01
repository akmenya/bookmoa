import { useState, useRef, useEffect } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Home, BookOpen, BookHeart, Library, CalendarDays, MessageCircle, Route, Menu, Quote, Trash2, LogOut, UserPlus, Copy, Check, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { LibraryAlerts } from './LibraryAlerts';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ProfileAvatar } from '@/components/common/ProfileAvatar';

export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, partner, logout } = useAuth();
  const [panel, setPanel] = useState<'profile' | 'alerts' | null>(null);
  const isDropdownOpen = panel === 'profile';
  const alertsOpen = panel === 'alerts';
  const alertsButtonRef = useRef<HTMLButtonElement>(null);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => localStorage.getItem('bookmoa-sidebar-collapsed') === 'true');
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(width < 48rem)').matches);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const navigationRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const menuExpanded = isMobile ? isDrawerOpen : !isSidebarCollapsed;
  const dropdownRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);

  const inviteCode = user?.spaceId || 'SAYU-INIT';

  useEffect(() => {
    if (location.pathname === '/calendar' || location.pathname === '/guestbook') mainRef.current?.scrollTo({top: 0});
    setPanel(null);
    setIsDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const main = mainRef.current;
    if (!main || !location.hash.startsWith('#alert-')) return;
    const id = location.hash.slice(1);
    // Snapshot listeners and folded reviews may render the target after routing.
    const observer = new MutationObserver(findTarget);
    function findTarget() {
      const target = document.getElementById(id);
      if (!target || !main.contains(target)) return;
      observer.disconnect();
      const details = target.closest('details');
      if (details) details.open = true;
      target.tabIndex = -1;
      target.focus({preventScroll: true});
      target.scrollIntoView({block: target.offsetHeight > main.clientHeight ? 'start' : 'center'});
      target.animate?.([{backgroundColor: '#fef3c7'}, {backgroundColor: 'transparent'}], {duration: 2000});
    }
    observer.observe(main, {childList: true, subtree: true, attributes: true, attributeFilter: ['id']});
    findTarget();
    return () => observer.disconnect();
  }, [location.key, location.hash]);

  useEffect(() => {
    const media = window.matchMedia('(width < 48rem)');
    const resize = () => {
      setIsMobile(media.matches);
      setIsDrawerOpen(false);
    };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  useEffect(() => {
    if (!isDrawerOpen) return;
    const nav = navigationRef.current;
    nav?.querySelector<HTMLElement>('a[aria-current="page"], a')?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsDrawerOpen(false);
      menuButtonRef.current?.focus();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [isDrawerOpen]);

  useEffect(() => {
    if (!panel && !isInviteModalOpen) return;
    const dismissOutside = (event: Event) => {
      if (!dropdownRef.current?.contains(event.target as Node)) setPanel(null);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setPanel(null);
      setIsInviteModalOpen(false);
      (panel === 'alerts' ? alertsButtonRef : profileButtonRef).current?.focus();
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [panel, isInviteModalOpen]);

  useEffect(() => {
    localStorage.setItem('bookmoa-sidebar-collapsed', String(isSidebarCollapsed));
  }, [isSidebarCollapsed]);

  const closeInvite = () => {
    setIsInviteModalOpen(false);
    profileButtonRef.current?.focus();
  };

  const navItems = [
    { name: '홈', path: '/', icon: Home },
    { name: '읽고 있는 책', path: '/current', icon: BookOpen },
    { name: '읽고 싶은 책', path: '/wishlist', icon: BookHeart },
    { name: '라이브러리', path: '/library', icon: Library },
    { name: '달력', path: '/calendar', icon: CalendarDays },
    { name: '방명록', path: '/guestbook', icon: MessageCircle },
    { name: '생각의 흐름', path: '/flow', icon: Route },
  ];

  const isNavActive = (path: string) => {
    if (path === '/') return location.pathname === '/' || location.pathname === '/home';
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/login');
    } catch {
      setLogoutError(true);
    }
  };

  const handleCopyCode = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(inviteCode);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  return (
    <div className="flex h-screen h-dvh w-full min-w-0 flex-col overflow-hidden bg-white font-sans text-gray-900">
      <header className="relative z-30 flex h-14 shrink-0 items-center justify-between bg-white px-2 md:pl-3.5 md:pr-6">
        <div className="flex items-center gap-2 md:gap-3">
          <button
            ref={menuButtonRef}
            type="button"
            aria-label={menuExpanded ? '주 메뉴 접기' : '주 메뉴 펼치기'}
            aria-expanded={menuExpanded}
            aria-controls="reading-navigation"
            onClick={() => {
              setPanel(null);
              if (isMobile) setIsDrawerOpen(open => !open);
              else setIsSidebarCollapsed(collapsed => !collapsed);
            }}
            className="flex size-11 items-center justify-center rounded-full text-black transition-colors hover:bg-neutral-100 focus-visible:bg-neutral-100 active:bg-neutral-200"
          >
            {isDrawerOpen ? <X size={25} /> : <Menu size={26} strokeWidth={1.9} />}
          </button>
          <Link to="/" aria-label="BOOKMOA 홈" onClick={() => setIsDrawerOpen(false)} className="flex h-11 items-center">
            <BrandLogo header />
          </Link>
        </div>
        <div className="relative flex items-center gap-1 md:gap-3" ref={dropdownRef}>
          <LibraryAlerts
            key={JSON.stringify([user?.uid, user?.spaceId, partner?.uid])}
            keyId={JSON.stringify([user?.uid, user?.spaceId])}
            open={alertsOpen}
            buttonRef={alertsButtonRef}
            onToggle={() => {
              setIsDrawerOpen(false);
              setPanel(alertsOpen ? null : 'alerts');
            }}
            onClose={() => setPanel(null)}
          />
          <button
            ref={profileButtonRef}
            type="button"
            aria-label={isDropdownOpen ? '계정 메뉴 닫기' : '계정 메뉴 열기'}
            aria-expanded={isDropdownOpen}
            aria-controls={isDropdownOpen ? 'account-actions' : undefined}
            onClick={() => {
              setIsDrawerOpen(false);
              setLogoutError(false);
              setPanel(isDropdownOpen ? null : 'profile');
            }}
            className={cn(
              'flex size-11 items-center justify-center rounded-full text-neutral-900 transition-colors hover:bg-neutral-100',
              isDropdownOpen && 'bg-neutral-50'
            )}
          >
            <ProfileAvatar photoURL={user?.photoURL} nickname={user?.nickname} />
          </button>
          {isDropdownOpen && (
            <nav
              id="account-actions"
              aria-label="계정 메뉴"
              className="absolute right-0 top-full mt-2 max-h-[calc(100dvh-9rem)] w-60 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-neutral-200/80 bg-white p-1.5 text-sm text-neutral-800 shadow-[0_8px_32px_rgba(0,0,0,0.09)]"
            >
              <div className="mx-3 mb-1 border-b border-neutral-100 py-3">
                <p className="truncate font-bold">{user?.nickname || '사용자'}</p>
                {user?.email && <p className="mt-1 truncate text-xs text-neutral-500">{user.email}</p>}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPanel(null);
                  setIsInviteModalOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-neutral-50"
              >
                <UserPlus className="size-4 text-neutral-500" />
                <span>파트너 초대</span>
              </button>
              <Link
                to="/quotes"
                onClick={() => setPanel(null)}
                className={cn('flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-neutral-50', isNavActive('/quotes') && 'bg-neutral-100')}
              >
                <Quote className="size-4 text-neutral-500" />
                명문장 관리
              </Link>
              <Link
                to="/trash"
                onClick={() => setPanel(null)}
                className={cn('flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-neutral-50', isNavActive('/trash') && 'bg-neutral-100')}
              >
                <Trash2 className="size-4 text-neutral-500" />
                휴지통
              </Link>
              <div className="mx-2 my-1 border-t border-neutral-100" />
              <button type="button" onClick={handleLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900">
                <LogOut className="size-4" />
                로그아웃
              </button>
              {logoutError && <p className="px-3 pb-2 text-xs text-red-700" role="alert">로그아웃하지 못했어요. 다시 시도해 주세요.</p>}
            </nav>
          )}
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {isDrawerOpen && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="주 메뉴 닫기"
            className="absolute inset-0 z-10 bg-black/15"
            onClick={() => {
              setIsDrawerOpen(false);
              menuButtonRef.current?.focus();
            }}
          />
        )}
        <nav
          ref={navigationRef}
          id="reading-navigation"
          aria-label="주 메뉴"
          className={cn(
            'flex shrink-0 flex-col gap-1 overflow-x-hidden overflow-y-auto bg-white py-3 pl-2 pr-3 md:pl-3.5 text-neutral-950 motion-safe:transition-[width] motion-safe:duration-200',
            isMobile
              ? 'absolute inset-y-0 left-0 z-20 w-[min(264px,85vw)]'
              : menuExpanded ? 'w-[232px]' : 'w-[70px]',
            isMobile && !isDrawerOpen && 'hidden'
          )}
        >
          {navItems.map(({ name, path, icon: Icon }) => {
            const active = isNavActive(path);
            return (
              <Link
                key={path}
                to={path}
                aria-label={name}
                aria-current={active ? 'page' : undefined}
                title={menuExpanded ? undefined : name}
                onClick={() => setIsDrawerOpen(false)}
                className={cn(
                  'flex h-12 shrink-0 items-center gap-5 whitespace-nowrap px-2.5 text-[13px] transition-colors hover:bg-neutral-100',
                  menuExpanded ? 'rounded-xl' : 'h-11 rounded-full',
                  active && 'bg-neutral-100 font-bold'
                )}
              >
                <Icon aria-hidden="true" size={24} strokeWidth={active ? 2.15 : 1.9} className="shrink-0" />
                {menuExpanded && <span>{name}</span>}
              </Link>
            );
          })}
        </nav>
        <main ref={mainRef} inert={isDrawerOpen || undefined} className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          <Outlet />
        </main>
      </div>

      {/* Partner Invite Modal */}
      {isInviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl overflow-hidden p-5 sm:p-6 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-gray-900">파트너 초대</h2>
              <button
                type="button"
                aria-label="초대 창 닫기"
                autoFocus
                onClick={closeInvite}
                className="text-gray-400 hover:text-gray-900 rounded-md p-1 hover:bg-gray-50 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-gray-500 leading-relaxed break-keep">
              파트너에게 아래 초대 코드를 공유해 주세요. 파트너가 로그인 후 '초대 코드로 참여'에 입력하면 하나의 서재를 함께 이용할 수 있습니다.
            </p>

            {/* Invite Code Box */}
            <div className="p-4 bg-gray-50 rounded-xl border border-gray-100 flex flex-col gap-3 min-[380px]:flex-row min-[380px]:items-center min-[380px]:justify-between">
              <div className="min-w-0">
                <span className="text-xs text-gray-400 block mb-0.5">내 서재 초대 코드</span>
                <span className="block truncate text-base sm:text-lg font-mono font-medium text-gray-900 tracking-wider">
                  {inviteCode}
                </span>
              </div>
              <button
                onClick={handleCopyCode}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-all",
                  isCopied
                    ? "bg-gray-900 text-white"
                    : "bg-white text-gray-700 border border-gray-200 hover:border-gray-900"
                )}
              >
                {isCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>복사됨!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>코드 복사</span>
                  </>
                )}
              </button>
            </div>

            {/* Members status */}
            <div className="space-y-2 pt-2 border-t border-gray-100">
              <span className="text-xs font-medium text-gray-400 block mb-2">서재 구성원</span>
              <div className="flex items-center justify-between text-sm py-1.5">
                <span className="text-gray-900 flex items-center gap-2 text-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  {user?.nickname || '사용자 1'} (나)
                </span>
                <span className="text-[11px] text-gray-400 font-medium">참여 중</span>
              </div>
              <div className="flex items-center justify-between text-sm py-1.5">
                {partner ? (
                  <>
                    <span className="text-gray-900 flex items-center gap-2 text-xs font-medium">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                      {partner.nickname || partner.displayName || '파트너'} (파트너)
                    </span>
                    <span className="text-[11px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded font-medium">
                      연결됨
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-gray-400 flex items-center gap-2 text-xs">
                      <span className="w-2 h-2 rounded-full bg-gray-300 inline-block animate-pulse" />
                      파트너 초대 대기 중...
                    </span>
                    <span className="text-[11px] text-gray-400">대기 중</span>
                  </>
                )}
              </div>
            </div>

            <button
              onClick={closeInvite}
              className="w-full py-2.5 bg-gray-900 text-white rounded-lg text-sm font-medium hover:bg-gray-800 transition-colors"
            >
              확인
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
