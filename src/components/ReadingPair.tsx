import { ArrowRight, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BookCover } from './common/BookCover';
import { dashboardBooks } from '@/lib/dashboard';
import type { Book } from '@/types';

export function ReadingPair({books, partnerId, className}: {books: Book[]; partnerId?: string; className: string}) {
  const {first, next} = dashboardBooks(books, partnerId);

  function column(book: Book | undefined, planned: boolean) {
    const heading = planned ? '다음에 읽을 책' : book?.status === 'completed' ? '최근에 읽은 책' : '읽고 있는 책';
    const path = book && (planned ? '/wishlist/' : '/library/') + encodeURIComponent(book.id);
    return <div className="flex min-w-0 flex-col items-center text-center">
      <h2 className="mb-4 text-sm font-bold sm:text-base">{heading}</h2>
      {book ? (
        <Link key={book.id} to={path} className="group block w-full" aria-label={book.title + ' 상세 보기'}>
          <BookCover title={book.title} coverImage={book.coverImage} isbn={book.isbn}
            className="mx-auto w-16 rounded-sm shadow-md motion-safe:transition-transform group-hover:-translate-y-1 sm:w-[72px]"/>
          <h3 title={book.title} className="mt-3 truncate text-sm font-bold">{book.title}</h3>
          <p className="mt-0.5 truncate text-xs text-slate-600">{book.author}</p>
        </Link>
      ) : <Link className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-slate-600 hover:underline"
        to={planned ? '/wishlist' : '/library'}>
          <Plus size={18} aria-hidden/>{planned ? '읽고 싶은 책 추가' : '라이브러리에서 고르기'}
        </Link>}
    </div>;
  }

  return <section aria-label="읽는 순서" className={className + ' relative grid grid-cols-2 gap-6 bg-slate-50'}>
    {column(first,false)}
    {first && next && <ArrowRight aria-hidden size={20} className="absolute top-[101px] left-1/2 -translate-x-1/2 -translate-y-1/2 text-slate-400 sm:top-[115px]"/>}
    {column(next,true)}
  </section>;
}
