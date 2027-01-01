import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '@/contexts/DataContext';
import { readingShelf } from '@/lib/readingShelf';
import { ReviewBook } from '@/components/shelf/ReviewBook';
import { ReadingShelf } from '@/components/shelf/ReadingShelf';

export default function Home() {
  const { books, isLoading } = useData();
  const volumes = useMemo(() => readingShelf(books), [books]);
  const [open, setOpen] = useState<{id: string; origin: DOMRect}>();
  const selected = open && volumes.find(v => v.book.id === open.id);
  return (
    <div className="min-h-full w-full bg-white text-center [container-type:inline-size]">
      {volumes.length ? (
        <div key={JSON.stringify(volumes.map(v => v.book.id))}>
          <ReadingShelf volumes={volumes} onCover={(book, origin) => setOpen({id: book.id, origin})}/>
          {selected && <ReviewBook book={selected.book} origin={open.origin} close={() => setOpen(undefined)}/>}
        </div>
      ) : (
        <div className="space-y-4 px-5 pt-[35svh]" role="status">
          <p className="text-lg">{isLoading ? '서재를 불러오는 중이에요.' : '라이브러리에 책을 추가하면 여기에 꽂혀요.'}</p>
          {!isLoading && <Link className="inline-block text-sm text-neutral-500 underline underline-offset-4" to="/library">라이브러리로 가기</Link>}
        </div>
      )}
    </div>
  );
}
