import { useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties, type PointerEvent } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { bindingFor, nextQuote, snapBook, wrap, type Volume } from '@/lib/readingShelf';
import { BookCover } from '@/components/common/BookCover';
import './ReadingShelf.css';

const coverHeight = 21;
const gap = 0.18;

// Pack each book by its projected width, keeping both moving covers clear of their neighbours.
function arrange(volumes: Volume[], position: number) {
  const count = volumes.length;
  const pivot = Math.floor(position);
  const left = Math.min(6, Math.floor((count - 1) / 2));
  const slots = Math.min(13, count);
  let edge = 0;
  const row = Array.from({length: slots}, (_, i) => {
    const index = pivot - left + i;
    const volume = volumes[wrap(index, count)];
    const binding = bindingFor(volume.book);
    const distance = index - position;
    const openness = Math.max(0, 1 - Math.abs(distance));
    const angle = (1 - openness) * Math.PI / 2;
    const coverWidth = coverHeight * binding.aspect;
    const width = coverWidth * Math.cos(angle) + binding.thickness * Math.sin(angle);
    const height = binding.height + (coverHeight - binding.height) * openness;
    const tilt = Math.sign(distance) * Math.max(0, 1 - Math.abs(Math.abs(distance) - 1)) * 3.5;
    const margin = 1.4 * openness;
    const center = edge + width / 2 + margin;
    edge += width + gap + 2 * margin + 1.15 * Math.abs(tilt) / 3.5;
    return { volume, binding, index, distance, center, height, width, coverWidth, tilt, angle, openness };
  });
  const center = row[left].center + ((row[left + 1]?.center ?? row[left].center) - row[left].center) * (position - pivot);
  return row.map(item => ({...item, x: item.center - center}));
}

function Jacket({ book, binding }: {book: Volume['book']; binding: ReturnType<typeof bindingFor>}) {
  const [failed, setFailed] = useState(false);
  if (!failed && binding.front) {
    return <img src={binding.front} alt="" draggable={false} referrerPolicy="no-referrer"
      onError={() => setFailed(true)} onLoad={e => {
        if (e.currentTarget.naturalHeight < 800) setFailed(true);
      }} />;
  }
  return <BookCover title={book.title} author={book.author} coverImage={book.coverImage}
    isbn={book.isbn} showShadow={false} className="size-full rounded-none border-0" />;
}

function Spine({ book: b }: { book: Volume['book'] }) {
  const binding = bindingFor(b);
  return (
    <span className="shelf-spine" data-isbn={b.isbn}>
      <strong className={b.title.length > 10 ? 'long-title' : ''}>{b.title}</strong>
      <small>{b.publisher || b.author}</small>
      {binding.spine && <img src={binding.spine} alt="" draggable={false}
        referrerPolicy="no-referrer" onError={e => { e.currentTarget.hidden = true; }}
        onLoad={e => {
          const img = e.currentTarget;
          img.hidden = img.naturalWidth / img.naturalHeight > 0.35;
        }} />}
    </span>
  );
}

export function SpineRow({volumes, select}: {volumes: Volume[]; select: (index: number) => void}) {
  return <div className="spine-row">
    {volumes.map(({book}, index) => {
      const b = bindingFor(book);
      const style = {
        '--paper': b.paper, '--ink': b.ink, '--accent': b.accent, '--thickness': b.thickness + 'em',
        height: b.height + 'em',
      } as CSSProperties;
      return <button key={book.id} type="button" style={style} className="shelf-book"
        aria-label={book.title + ' 꺼내기'} data-edition={index % 3} onClick={() => select(index)}>
        <Spine book={book} />
      </button>;
    })}
  </div>;
}

type ShelfProps = {
  volumes: Volume[];
  initialIndex?: number;
  actions?: (book: Volume['book'], moving: boolean) => ReactNode;
  onCover?: (book: Volume['book']) => void;
};

export function ReadingShelf({ volumes, initialIndex, actions, onCover }: ShelfProps) {
  const count = volumes.length;
  const initial = initialIndex ?? Math.max(0, volumes.findIndex(v => v.quotes.length));
  const [position, setPosition] = useState(initial);
  const current = useRef(initial);
  const goal = useRef(initial);
  const [moving, setMoving] = useState(false);
  const [quote, setQuote] = useState<string>();
  const quoteTimer = useRef<number | undefined>(undefined);
  const last = useRef(new Map<string, string>());
  const track = useRef<HTMLDivElement>(null);
  const wheelTimer = useRef<number | undefined>(undefined);
  const tween = useRef<ReturnType<typeof animate> | null>(null);
  const drag = useRef<{id: number; x: number; start: number; moved: boolean} | null>(null);
  const reduced = useReducedMotion();
  const selected = wrap(Math.round(position), count);
  const { book, quotes } = volumes[selected];
  const row = useMemo(() => arrange(volumes, position), [position, volumes]);

  const show = (value: number) => {
    current.current = value;
    setPosition(value);
  };

  function cancelWheel() {
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = undefined;
  }

  function moveTo(index: number) {
    cancelWheel();
    if (count < 2) return;
    tween.current?.stop();
    goal.current = index;
    if (current.current !== index) setQuote(undefined);
    const finish = () => { show(index); setMoving(false); };
    const distance = Math.abs(current.current - index);
    if (reduced || distance < 0.001) return finish();
    setMoving(true);
    tween.current = animate(current.current, index, {
      duration: Math.min(0.82, 0.16 + Math.min(1, distance) * 0.22 + distance * 0.085),
      ease: [0.22, 0.68, 0.22, 1], onUpdate: show, onComplete: finish,
    });
  }

  useEffect(() => () => tween.current?.stop(), []);
  useEffect(() => {
    if (moving || actions) return;
    setQuote(undefined);
    quoteTimer.current = window.setTimeout(() => {
      const text = nextQuote(quotes, last.current.get(book.id));
      if (text) last.current.set(book.id, text);
      setQuote(text);
    }, reduced ? 0 : 400);
    return () => window.clearTimeout(quoteTimer.current);
  }, [moving, book.id, quotes, reduced, actions]);

  function shuffle() {
    if (moving || quotes.length < 2) return;
    const text = nextQuote(quotes, last.current.get(book.id));
    last.current.set(book.id, text);
    setQuote(text);
    window.clearTimeout(quoteTimer.current);
  }

  useEffect(() => {
    const el = track.current!.closest('main') ?? track.current!;
    let start = 0;
    let travel = 0;
    function wheel(e: WheelEvent) {
      if (count < 2 || e.ctrlKey || drag.current) return;
      const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      const onBooks = track.current?.contains(e.target as Node);
      // Preserve native vertical scrolling on pages with more content below the fold.
      if (!horizontal && !e.shiftKey && !(onBooks && el.scrollHeight <= el.clientHeight)) return;
      const delta = horizontal ? e.deltaX : e.deltaY;
      if (!delta) return;
      e.preventDefault();
      if (wheelTimer.current === undefined) {
        start = current.current;
        travel = 0;
        tween.current?.stop();
        setMoving(true);
        setQuote(undefined);
      }
      const step = Math.min(230, el.clientWidth * 0.45);
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? step : 1;
      travel += delta * unit / step;
      const position = start + travel;
      goal.current = Math.round(position);
      show(reduced ? goal.current : position);
      window.clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(() => moveTo(snapBook(start, position)), 115);
    }
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      cancelWheel();
      el.removeEventListener('wheel', wheel);
    };
  }, [count, reduced]);

  function onDrag(e: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== e.pointerId) return;
    const dx = start.x - e.clientX;
    if (!start.moved && Math.abs(dx) < 6) return;
    if (!start.moved) {
      cancelWheel();
      e.currentTarget.setPointerCapture(e.pointerId);
      tween.current?.stop();
      setMoving(true);
      setQuote(undefined);
      start.moved = true;
    }
    show(start.start + dx / Math.min(216, e.currentTarget.clientWidth * 0.4));
  }

  function release(e: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== e.pointerId) return;
    drag.current = null;
    if (!start.moved) return;
    const target = snapBook(start.start, current.current);
    moveTo(e.type === 'pointercancel' ? Math.round(start.start) : target);
  }

  return (
    <section className="reading-shelf" aria-label="서재 책장" aria-roledescription="회전 목록"
      onKeyDown={e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        moveTo(goal.current + (e.key === 'ArrowLeft' ? -1 : 1));
      }}>
      <div className="shelf-track" ref={track}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0 || count < 2) return;
          drag.current = {id: e.pointerId, x: e.clientX, start: current.current, moved: false};
        }}
        onPointerMove={onDrag} onPointerUp={release} onPointerCancel={release}
        onPointerLeave={e => { if (!drag.current?.moved) drag.current = null; }}
        onDragStart={e => e.preventDefault()}>
        {row.map(({volume, binding, index, distance, x, width, height, coverWidth, tilt, angle, openness}) => {
          const b = volume.book;
          const active = selected === wrap(index, count);
          const lean = tilt < 0 ? -tilt * 1.15 / 3.5 : 0;
          const opacity = count > 10 ? Math.min(1, Math.max(0, 6 - Math.abs(distance))) : 1;
          const style = {
            '--paper': binding.paper, '--ink': binding.ink, '--accent': binding.accent,
            '--thickness': binding.thickness + 'em', '--turn': angle + 'rad',
            '--cover': coverWidth + 'em', '--tilt': tilt + 'deg',
            width: width + 'em', height: height + 'em',
            transform: 'translateX(calc(-50% + ' + (x + lean) + 'em))',
            opacity, visibility: opacity ? 'visible' : 'hidden',
          } as CSSProperties;
          return (
            <button type="button" className="shelf-book" data-edition={wrap(index, count) % 3} key={b.id} style={style}
              aria-label={b.title + (active && onCover ? ' 상세 보기' : active && quotes.length > 1 ? ' 다른 명문장 보기' : '')}
              aria-current={active ? 'true' : undefined} tabIndex={active ? 0 : -1}
              aria-disabled={active && !onCover && quotes.length < 2}
              onClick={() => { if (!active) moveTo(index); else if (onCover && !moving) onCover(book); else shuffle(); }}>
              <span className="shelf-object" aria-hidden="true">
                <Spine book={b} />
                <span className="shelf-face" key={b.coverImage || b.isbn} style={{visibility: openness ? 'visible' : 'hidden'}}>
                  <Jacket book={b} binding={binding} />
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="shelf-caption">
        <div className="shelf-credit">
          {count > 1 && <button type="button" aria-label="이전 책" onClick={() => moveTo(goal.current - 1)}><ChevronLeft /></button>}
          <div aria-live="polite"><b>{book.title}</b><span>{book.author}</span></div>
          {count > 1 && <button type="button" aria-label="다음 책" onClick={() => moveTo(goal.current + 1)}><ChevronRight /></button>}
        </div>
        {actions ? actions(book, moving) : <div className="shelf-quote" aria-live="polite" aria-atomic="true">
          {!moving && quote && <p key={quote}><span>“</span>&#8288;{quote}&#8288;<span>”</span></p>}
        </div>}
      </div>
    </section>
  );
}
