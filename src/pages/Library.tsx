import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { BookCover } from '@/components/common/BookCover';
import { useAddBook } from '@/components/useAddBook';

export default function Library() {
  const { getActiveBooks } = useData();
  const picker = useAddBook();
  const allBooks = getActiveBooks();

  const [searchQuery, setSearchQuery] = useState('');
  const [params, setParams] = useSearchParams();
  const status = params.get('status');
  const filter = status === 'reading' || status === 'completed' || status === 'planned' ? status : 'all';
  const [sort, setSort] = useState<'recent_read' | 'recent_added' | 'title' | 'author'>('recent_added');
  
  // Filter and Sort Books in Library
  const filteredBooks = allBooks.filter(book => {
    if (filter !== 'all' && book.status !== filter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return book.title.toLowerCase().includes(q) || book.author.toLowerCase().includes(q);
    }
    return true;
  }).sort((a, b) => {
    if (sort === 'recent_added') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (sort === 'recent_read') return new Date(b.completedAt || b.startedAt || b.createdAt).getTime() - new Date(a.completedAt || a.startedAt || a.createdAt).getTime();
    if (sort === 'title') return a.title.localeCompare(b.title);
    if (sort === 'author') return a.author.localeCompare(b.author);
    return 0;
  });

  return (
    <div className="max-w-5xl mx-auto px-4 py-5 pb-16 md:px-8 md:py-8 md:pb-24">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-4 pb-4 border-b border-gray-100 md:mb-8 md:pb-6">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <h1 className="text-xl font-medium text-gray-900">라이브러리</h1>
          <span className="shrink-0 text-xs text-gray-400 sm:text-sm">총 {filteredBooks.length}권</span>
        </div>
        <button 
          onClick={picker.open}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 px-3 py-2 bg-gray-900 text-white text-xs rounded-md hover:bg-gray-800 transition-colors shadow-sm sm:gap-2 sm:px-4 sm:text-sm"
        >
          <Plus className="w-4 h-4" />
          책 추가
        </button>
      </div>

      {/* Tools */}
      <div className="flex flex-col gap-2 mb-6 sm:flex-row sm:gap-4 md:mb-12">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input 
            type="text" 
            placeholder="제목, 저자로 검색..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 text-sm border border-gray-200 rounded-md focus:outline-none focus:border-gray-900 transition-colors"
          />
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <select 
            value={filter} 
            onChange={e => setParams(e.target.value === 'all' ? {} : {status: e.target.value}, {replace: true})}
            className="min-w-0 w-full px-3 py-2 text-sm border border-gray-200 rounded-md focus:outline-none focus:border-gray-900 appearance-none bg-white sm:min-w-[100px]"
          >
            <option value="all">전체</option>
            <option value="reading">읽는 중</option>
            <option value="completed">완독</option>
            <option value="planned">읽기 예정</option>
          </select>
          <select 
            value={sort} 
            onChange={(e) => setSort(e.target.value as any)}
            className="min-w-0 w-full px-3 py-2 text-sm border border-gray-200 rounded-md focus:outline-none focus:border-gray-900 appearance-none bg-white sm:min-w-[120px]"
          >
            <option value="recent_added">최근 추가한 순</option>
            <option value="recent_read">최근 읽은 순</option>
            <option value="title">제목순</option>
            <option value="author">저자순</option>
          </select>
        </div>
      </div>

      {/* Grid */}
      {filteredBooks.length === 0 ? (
        <div className="py-24 text-center space-y-4">
          <p className="text-gray-400 text-sm">{allBooks.length ? '검색 조건에 맞는 책이 없습니다. 검색어나 필터를 바꿔 보세요.' : '라이브러리에 등록된 책이 없습니다.'}</p>
          <button
            onClick={picker.open}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-gray-700 bg-gray-50 border border-gray-200 rounded-md hover:bg-gray-100 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            {allBooks.length ? '새 책 추가하기' : '첫 번째 책 추가하기'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4 md:gap-x-6 md:gap-y-10 lg:grid-cols-5">
          {filteredBooks.map((book) => (
            <Link key={book.id} to={`/library/${book.id}`} className="group flex min-w-0 flex-col gap-2 md:gap-3">
              <BookCover
                title={book.title}
                author={book.author}
                coverImage={book.coverImage}
                isbn={book.isbn}
                size="md"
                className="transform group-hover:-translate-y-1 transition-transform"
              />
              <div className="min-w-0 space-y-0.5 px-1 text-center">
                <h3 className="line-clamp-2 break-keep text-[13px] font-medium leading-snug text-gray-900 transition-colors group-hover:text-gray-600 sm:text-sm">
                  {book.title}
                </h3>
                <p className="text-xs text-gray-400 truncate">{book.author}</p>
              </div>
            </Link>
          ))}
        </div>
      )}

      {picker.modal}
    </div>
  );
}
