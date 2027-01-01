import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookHeart, Plus } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useAddBook } from '@/components/useAddBook';
import { ReadingShelf, SpineRow } from '@/components/shelf/ReadingShelf';
import { readingSwitchPrompt } from '@/lib/readingPeriod';
import { wishlistShelf } from '@/lib/readingShelf';
import type { Book } from '@/types';

export default function Wishlist() {
  const {books, isLoading, updateBook} = useData();
  const picker = useAddBook();
  const navigate = useNavigate();
  const volumes = useMemo(() => wishlistShelf(books), [books]);
  const [selection, setSelection] = useState<string>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const index = volumes.findIndex(v => v.book.id === selection);
  const current = books.find(b => !b.deletedAt && b.status === 'reading');

  async function start(book: Book) {
    if (pending.current) return;
    if (current && !window.confirm(readingSwitchPrompt(current, book))) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      await updateBook(book.id, {status:'reading', startedAt:book.startedAt || new Date().toISOString()}, book);
      navigate('/current');
    } catch {
      setError('읽기 상태를 변경하지 못했어요. 책의 현재 상태를 확인한 뒤 다시 시도해 주세요.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <div className="mx-auto max-w-5xl px-4 py-5 text-gray-900 md:px-8 md:py-8">
    <header className="flex items-center justify-between gap-2 border-b border-gray-100 pb-4 md:pb-6">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-medium">읽고 싶은 책</h1>
        <span className="text-xs text-gray-500">{volumes.length}권</span>
      </div>
      <button onClick={() => {setSelection(undefined); picker.open();}} disabled={saving}
        className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-2 text-sm text-white hover:bg-gray-700">
        <Plus size={16} />책 추가
      </button>
    </header>
    <div className="wishlist text-center [container-type:inline-size]">
      {!volumes.length ? <div className="flex flex-col items-center gap-4 py-[18svh]">
        <BookHeart size={36} strokeWidth={1.4} className="text-slate-400" />
        <p role="status" className="text-sm text-slate-600">{isLoading ? '책장을 불러오는 중이에요.' : '다음에 함께 읽고 싶은 책을 꽂아 보세요.'}</p>
        {!isLoading && <button onClick={picker.open} className="text-sm font-bold underline underline-offset-4">첫 책 고르기</button>}
      </div> : index < 0 ? <div className="reading-shelf">
        <SpineRow volumes={volumes} select={i => setSelection(volumes[i].book.id)} />
        <p className="mt-7 text-sm text-slate-500">책등을 누르면 표지와 책 정보를 볼 수 있어요.</p>
      </div> : <div key={JSON.stringify(volumes.map(v => v.book.id))}><ReadingShelf volumes={volumes}
        initialIndex={index} onCover={book => navigate('/library/' + book.id)}
        actions={(book, moving) => <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm">
          <button disabled={saving} onClick={() => setSelection(undefined)} className="p-2 text-gray-500 hover:text-black">다시 꽂기</button>
          <Link to={'/library/' + book.id} className="rounded-lg border border-gray-200 px-4 py-2 hover:bg-gray-50">책 정보</Link>
          <button disabled={saving || moving} onClick={() => start(book)}
            className="rounded-lg bg-gray-900 px-4 py-2 text-white hover:bg-gray-700 disabled:opacity-50">
            {saving ? '저장 중…' : '읽기 시작'}
          </button>
        </div>} /></div>}
      {error && <p role="alert" className="text-sm text-amber-800">{error}</p>}
    </div>
    {picker.modal}
  </div>;
}
