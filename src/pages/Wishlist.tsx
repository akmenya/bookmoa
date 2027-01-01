import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useAddBook } from '@/components/useAddBook';
import { WoodenBookcase } from '@/components/shelf/WoodenBookcase';
import { wishlistShelf } from '@/lib/readingShelf';

export default function Wishlist() {
  const {books, isLoading} = useData();
  const picker = useAddBook(books);
  const navigate = useNavigate();
  const volumes = useMemo(() => wishlistShelf(books), [books]);

  return <div className="mx-auto w-full max-w-[1180px] px-4 py-5 text-gray-900 md:px-8 md:py-8">
    <header className="flex items-center justify-between gap-2 pb-5 md:pb-7">
      <div className="flex items-baseline gap-2 sm:gap-3">
        <h1 className="text-base font-bold sm:text-xl">읽고 싶은 책</h1>
        <span className="text-xs text-gray-500">{volumes.length}권</span>
      </div>
      <button onClick={picker.open}
        className="inline-flex items-center gap-1 rounded-lg bg-gray-900 px-2.5 py-2 text-xs sm:px-3 sm:text-sm text-white hover:bg-gray-700">
        <Plus size={16} />책 추가
      </button>
    </header>
    <div className="wishlist text-center">
      <WoodenBookcase volumes={volumes} loading={isLoading}
        add={picker.open} select={(id, rect) => navigate('/wishlist/' + encodeURIComponent(id), {
          state: { origin: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, height: rect.height } },
        })} />
    </div>
    {picker.modal}
  </div>;
}
