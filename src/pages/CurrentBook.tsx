import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { BookCover } from '@/components/common/BookCover';
import { BookOpen, ArrowRight } from 'lucide-react';
import type { DiscussionChange, LegacyThoughtSlot } from '@/lib/discussions';
import { useBookDiscussion } from '@/hooks/useBookDiscussion';
import { saveDiscussion } from '@/lib/saveDiscussion';
import { useReadingPeriod } from '@/components/useReadingPeriod';
import { periodLabel } from '@/lib/readingPeriod';
import { BookQuestion } from '@/components/BookQuestion';
import { MemoHistory } from '@/components/MemoHistory';
import { BookReviews } from '@/components/BookReviews';
import { LegacyThoughts } from '@/components/LegacyThoughts';

export default function CurrentBook() {
  const navigate = useNavigate();
  const { user, partner, spaceId } = useAuth();
  const { getActiveBooks, updateBook } = useData();
  
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const finishing = useRef(false);
  const members = [user, partner].filter(member => !!member);

  const currentBook = getActiveBooks().find(b => b.status === 'reading');
  
  const period = useReadingPeriod(currentBook, JSON.stringify([spaceId, user?.uid]), false);
  const {status: reviewLoad, data: discussionData, scope} = useBookDiscussion(spaceId, currentBook?.id, user?.uid);
  useEffect(() => { setSaveError(null); }, [scope]);

  if (!currentBook) {
    return (
      <div className="max-w-xl mx-auto py-32 px-4 text-center space-y-6">
        <div className="w-16 h-16 bg-gray-50 rounded-2xl flex items-center justify-center mx-auto border border-gray-100 text-gray-400">
          <BookOpen className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-lg font-medium text-gray-900">현재 읽고 있는 책이 없습니다</h2>
          <p className="text-sm text-gray-400 max-w-sm mx-auto break-keep">
            라이브러리에서 원하는 책을 선택하여 '현재 책으로 설정'하면 이곳에서 대화를 기록할 수 있습니다.
          </p>
        </div>
        <Link
          to="/library"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-lg hover:bg-gray-800 transition-colors"
        >
          <span>라이브러리로 이동</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  const persistDiscussion = async (change: DiscussionChange) => {
    if (!user?.uid) throw new Error('로그인이 필요합니다.');
    return saveDiscussion(spaceId, currentBook.id, user, members, change);
  };

  const handleAssignLegacy = async (slot: LegacyThoughtSlot, content: string, ownerUid: string) => {
    setIsAssigning(true);
    setSaveError(null);
    try { await persistDiscussion({ kind: 'assignLegacy', slot, content, ownerUid }); }
    catch (error) { setSaveError(error instanceof Error ? error.message : '작성자 지정에 실패했습니다.'); }
    finally { setIsAssigning(false); }
  };

  const handleFinishBook = async () => {
    if (finishing.current) return;
    const prompt =
      '완독하고 책 상세로 이동할까요? 토론 기록을 보거나 총평을 남길 수 있어요.';
    if (!window.confirm(prompt)) return;
    finishing.current = true;
    setIsFinishing(true);
    setSaveError(null);
    try {
      await updateBook(currentBook.id, { status: 'completed', completedAt: new Date().toISOString() }, currentBook);
      navigate('/library/' + currentBook.id);
    } catch (error) {
      setSaveError('완독 상태를 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally { finishing.current = false; setIsFinishing(false); }
  };

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 md:px-8 space-y-8 pb-24">
      {period.modal}
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between pb-12 border-b border-gray-100/60 gap-6">
        <div className="flex min-w-0 flex-col gap-5 min-[420px]:flex-row min-[420px]:items-end sm:gap-6">
          <BookCover
            title={currentBook.title}
            author={currentBook.author}
            coverImage={currentBook.coverImage}
            isbn={currentBook.isbn}
            size="lg"
            className="w-24 h-36 shrink-0"
          />
          <div className="min-w-0 space-y-3 pb-1">
            <h1 className="text-2xl md:text-3xl font-medium text-gray-900 tracking-tight break-words">
              {currentBook.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-[15px] text-gray-400 font-light">
              <span>{currentBook.author}</span>
              <span>·</span>
              <span>읽는 중</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
              {periodLabel(currentBook) && <span>{periodLabel(currentBook)}</span>}
              <button type="button" disabled={isFinishing} onClick={period.open}
                className="py-1 text-xs font-medium text-gray-700 underline decoration-gray-300 underline-offset-4 hover:text-black">기간 편집</button>
            </div>
          </div>
        </div>
        <button 
          disabled={isFinishing}
          onClick={handleFinishBook}
          className="px-4 py-2 text-sm text-gray-500 hover:text-gray-900 hover:bg-gray-50 rounded-lg transition-colors shrink-0 border border-gray-200 hover:border-gray-400"
        >
          {isFinishing ? '저장 중...' : '이 책 완독하기'}
        </button>
      </div>

      {saveError && <p role="alert" className="text-sm text-amber-700">{saveError}</p>}
      <div key={JSON.stringify([spaceId, currentBook.id, currentBook.title, currentBook.author, user?.uid])}>
        <BookQuestion book={currentBook} persist={persistDiscussion} />
      </div>
      <div key={scope}>
        {reviewLoad === 'ready' ? <BookReviews book={currentBook} reviews={discussionData?.reviews} previous={discussionData} persist={persistDiscussion} /> :
          <p role="status" className="text-sm text-slate-500">{reviewLoad === 'loading' ? '책평을 불러오는 중이에요.' : '책평을 불러오지 못했어요. 새로고침해 주세요.'}</p>}
      </div>

      <LegacyThoughts data={discussionData} members={members} disabled={isAssigning || !user?.uid} onAssign={handleAssignLegacy} />

      {!!discussionData?.reflections?.length && <section className="space-y-4 border-t border-gray-100 pt-7">
        <h2 className="journal-heading">독서 메모 <span className="journal-meta">{discussionData.reflections.length}개</span></h2>
        <MemoHistory entries={[...discussionData.reflections].reverse()} members={members} />
      </section>}

    </div>
  );
}
