import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { bookcaseRows, type Volume } from '@/lib/readingShelf';
import { Spine, useSpineRatios } from './Spine';
import './ReadingShelf.css';
import './WoodenBookcase.css';

type Props = {
  volumes: Volume[];
  loading: boolean;
  add: () => void;
  select: (id: string, rect: DOMRect) => void;
};

// The shared layout scrolls inside <main>, outside browser history's scroll restoration.
// Keep only the last shelf visit and find the same book after responsive reflow.
let lastPick: { visit: string; id: string; top: number } | undefined;

// Rest the last spine against its neighbour, keeping the lower left corner on the board.
function leanStyle(index: number, count: number, height: number, free: number) {
  if (index === 0 || index !== count - 1 || free < 1.5) return {};
  const offset = Math.min(free, height * .21);
  return { marginLeft: offset + 'em', '--lean': -Math.asin(offset / height) + 'rad' };
}

export function WoodenBookcase({volumes, loading, add, select}: Props) {
  const { key: visit } = useLocation();
  const restored = useRef(false);
  const ruler = useRef<HTMLDivElement>(null);
  const [widthAvailable, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ruler.current!;
    const measure = () => {
      const {width, height} = node.getBoundingClientRect();
      if (height) setWidth(width / height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const {ratios,measure} = useSpineRatios();
  const {rows, gap} = bookcaseRows(volumes, widthAvailable || 60, ratios);
  useLayoutEffect(() => {
    if (!widthAvailable || loading || restored.current) return;
    restored.current = true;
    const main = ruler.current?.closest('main');
    if (!main) return;
    if (lastPick?.visit !== visit) {
      main.scrollTop = 0;
      return;
    }
    const spine = main.querySelector<HTMLButtonElement>('[data-shelf-pick]');
    if (spine) {
      main.scrollTop += spine.getBoundingClientRect().top - lastPick.top;
      spine.focus({preventScroll: true});
    }
  }, [widthAvailable, loading, visit]);
  return <>
    <section className="oak-case" aria-label="읽고 싶은 책장">
      <div className="oak-ruler" ref={ruler} aria-hidden="true" />
      {rows.map(({books, used}, i) => <div className="oak-bay" key={i}>
        <div className="oak-volumes" style={{gap:gap + 'em',
          justifyContent: rows.length === 1 ? 'center' : i % 2 ? 'flex-end' : 'flex-start',
        }}>
          {books.map(({book, width, binding:b}, index) =>
            <button key={book.id} className="shelf-book" type="button" title={book.title}
              aria-label={book.title + ' 꺼내기'} data-edition={index % 3}
              data-shelf-pick={lastPick?.visit === visit && lastPick.id === book.id ? '' : undefined}
              onClick={event => {
                const rect = event.currentTarget.getBoundingClientRect();
                lastPick = { visit, id: book.id, top: rect.top };
                select(book.id, rect);
              }}
              style={{
                ...leanStyle(index, books.length, b.height, widthAvailable - used),
                '--paper':b.paper, '--ink':b.ink, '--accent':b.accent, '--thickness':'100%',
                width:width + 'em', height:b.height + 'em',
              } as CSSProperties}>
              <Spine book={book} measure={measure} />
            </button>)}
        </div>
        {i === 0 && !volumes.length && <div className="oak-empty">
          {loading ? <p role="status">책장을 불러오는 중이에요.</p> :
            <button type="button" onClick={add}><Plus size={16} />첫 책 고르기</button>}
        </div>}
      </div>)}
    </section>
    {volumes.length > 0 && <p className="mt-7 text-sm text-slate-500">책을 누르면 꺼내 볼 수 있어요.</p>}
  </>;
}
