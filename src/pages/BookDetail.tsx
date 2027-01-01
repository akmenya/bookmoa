import { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ChevronLeft, Trash2, Edit2, PlayCircle, Clock, Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/contexts/DataContext';
import { BookCover } from '@/components/common/BookCover';
import { BookQuestion } from '@/components/BookQuestion';
import { MemoHistory } from '@/components/MemoHistory';
import type { DiscussionChange, LegacyThoughtSlot, TimelineEntry } from '@/lib/discussions';
import { useBookDiscussion } from '@/hooks/useBookDiscussion';
import { saveDiscussion } from '@/lib/saveDiscussion';
import { useReadingPeriod } from '@/components/useReadingPeriod';
import { periodLabel, readingSwitchPrompt } from '@/lib/readingPeriod';
import { BookReviews } from '@/components/BookReviews';
import { LegacyThoughts } from '@/components/LegacyThoughts';

export default function BookDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, partner, spaceId } = useAuth();
  const { books, deleteBook, setCurrentBook } = useData();
  
  const book = books.find(b => b.id === id);

  const period = useReadingPeriod(book, JSON.stringify([spaceId, user?.uid]), true);

  // Persistent Firestore thought & discussion data
  const {status: reviewLoad, data: storedData, scope} = useBookDiscussion(spaceId, book?.id, user?.uid);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [bookAction, setBookAction] = useState<'delete' | 'current' | null>(null);
  const bookActionRunning = useRef(false);
  const discussionVersion = useRef(0);
  const [isAssigning, setIsAssigning] = useState(false);
  const members = [user, partner].filter(member => !!member);

  // Reflection input state
  const [reflectionInput, setReflectionInput] = useState('');
  const [isSavingReflection, setIsSavingReflection] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);

  const [openMemoScope, setOpenMemoScope] = useState<string | null>(null);
  const memoOpen = openMemoScope === scope;
  const memoVersion = useRef(0);

  useEffect(() => {
    discussionVersion.current++;
    setOpenMemoScope(null);
    setSaveSuccessMessage(null);
    setIsSavingReflection(false);
    setReflectionInput('');
    setSaveError(null);
    return () => { discussionVersion.current++; };
  }, [scope]);

  if (!book || book.deletedAt) {
    return <div className="p-8 text-center text-gray-500">책을 찾을 수 없습니다.</div>;
  }

  const runBookAction = async (kind: 'delete' | 'current', action: () => Promise<void>, onSuccess?: () => void) => {
    if (bookActionRunning.current) return;
    bookActionRunning.current = true;
    const version = discussionVersion.current;
    setBookAction(kind);
    setSaveError(null);
    try {
      await action();
      if (discussionVersion.current === version) onSuccess?.();
    } catch (error) {
      if (discussionVersion.current === version) setSaveError('책 정보를 변경하지 못했습니다. 입력 내용은 그대로 남아 있어요. 다시 시도해 주세요.');
    } finally {
      bookActionRunning.current = false;
      setBookAction(null);
    }
  };

  const handleDelete = async () => {
    if (window.confirm('이 책을 서재에서 삭제하여 휴지통으로 이동하시겠습니까?')) {
      await runBookAction('delete', () => deleteBook(book.id), () => navigate('/library'));
    }
  };

  const handleSetCurrent = async () => {
    const current = books.find(item => !item.deletedAt && item.status === 'reading');
    const prompt = current
      ? readingSwitchPrompt(current, book)
      : '이 책을 읽고 있는 책으로 설정하시겠습니까?';
    if (window.confirm(prompt)) {
      await runBookAction('current', () => setCurrentBook(book.id));
    }
  };

  const persistDiscussion = async (change: DiscussionChange) => {
    if (!user?.uid) throw new Error('로그인이 필요합니다.');
    return saveDiscussion(spaceId, book.id, user, members, change);
  };

  const handleAssignLegacy = async (slot: LegacyThoughtSlot, content: string, ownerUid: string) => {
    setIsAssigning(true);
    setSaveError(null);
    try { await persistDiscussion({ kind: 'assignLegacy', slot, content, ownerUid }); }
    catch (error) { setSaveError(error instanceof Error ? error.message : '작성자 지정에 실패했습니다.'); }
    finally { setIsAssigning(false); }
  };

  const handleAddReflection = async () => {
    if (!reflectionInput.trim() || !user?.uid) return;
    const version = discussionVersion.current;
    const submittedText = reflectionInput;
    const submittedVersion = memoVersion.current;
    setIsSavingReflection(true);
    setSaveError(null);
    const newEntry: TimelineEntry = {
      id: 'ref_' + crypto.randomUUID(),
      date: new Date().toLocaleDateString('ko-KR'),
      title: '독서 메모',
      author: user.nickname || user.displayName || '나',
      authorUid: user.uid,
      content: submittedText.trim(),
      createdAt: new Date().toISOString()
    };
    try {
      await persistDiscussion({ kind: 'reflection', entry: newEntry });
      if (discussionVersion.current !== version) return;
      if (submittedVersion === memoVersion.current) {
        setReflectionInput('');
        setOpenMemoScope(null);
      }
      setSaveSuccessMessage('메모를 저장했어요.');
      setTimeout(() => {
        if (discussionVersion.current === version) setSaveSuccessMessage(null);
      }, 3000);
    } catch (error) {
      if (discussionVersion.current === version) setSaveError('저장하지 못했습니다. 입력한 글을 확인하고 다시 시도해 주세요.');
    } finally { if (discussionVersion.current === version) setIsSavingReflection(false); }
  };

  // Timeline list (only real records)
  const timelineEntries = [...(storedData?.reflections ?? [])].reverse();

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 md:px-8 space-y-8 pb-28">
      {/* 1. Header & Navigation */}
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Link to="/library" className="inline-flex items-center text-sm text-gray-400 hover:text-gray-900 transition-colors">
            <ChevronLeft className="w-4 h-4 mr-1" />
            라이브러리
          </Link>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {book.status !== 'reading' && (
              <button 
                onClick={handleSetCurrent}
                disabled={!!bookAction}
                className="inline-flex items-center text-sm text-gray-500 hover:text-gray-900 transition-colors"
              >
                <PlayCircle className="w-4 h-4 mr-1" />
                읽고 있는 책으로 설정
              </button>
            )}
            <button 
              onClick={period.open}
              disabled={!!bookAction}
              className="inline-flex items-center text-sm text-gray-500 hover:text-gray-900 transition-colors"
            >
              <Edit2 className="w-4 h-4 mr-1" />
              상태 및 기간 편집
            </button>
            <button 
              onClick={handleDelete}
                disabled={!!bookAction}
              className="inline-flex items-center text-sm text-red-400 hover:text-red-600 transition-colors"
            >
              <Trash2 className="w-4 h-4 mr-1" />
              삭제
            </button>
          </div>
        </div>
        
        {/* Book Info */}
        <div className="flex flex-col md:flex-row md:items-end justify-between pb-10 border-b border-gray-100/70 gap-6">
          <div className="flex min-w-0 flex-col gap-5 min-[420px]:flex-row min-[420px]:items-end sm:gap-6">
            <BookCover
              title={book.title}
              author={book.author}
              coverImage={book.coverImage}
              isbn={book.isbn}
              size="lg"
              className="w-24 h-36 shrink-0 shadow-sm"
            />
            <div className="min-w-0 space-y-2.5 pb-1">
              <h1 className="text-2xl md:text-3xl font-medium text-gray-900 tracking-tight break-words">
                {book.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-sm text-gray-400 font-light">
                <span className="text-gray-600">{book.author}</span>
                <span>·</span>
                <span>
                  {book.status === 'reading' && '읽는 중'}
                  {book.status === 'planned' && '읽기 예정'}
                  {book.status === 'completed' && '완독'}
                </span>
                {book.publisher && (
                  <>
                    <span>·</span>
                    <span>{book.publisher}</span>
                  </>
                )}
              </div>
              {(book.status === 'planned' || Object.keys(book.wishlistNotes ?? {}).length > 0) &&
                <div><Link to={'/wishlist/' + encodeURIComponent(book.id)} className="text-sm text-slate-600 hover:underline">
                  추천 글과 댓글 보기
                </Link></div>}
              {book.status !== 'planned' && <button onClick={period.open} disabled={!!bookAction}
                className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-950">
                <Clock size={15} />{periodLabel(book) || '독서 기간 설정'}<Edit2 size={13} />
              </button>}
            </div>
          </div>
        </div>
      </div>

      <div id="alert-question" key={JSON.stringify([spaceId, book.id, book.title, book.author, user?.uid])}>
        <BookQuestion book={book} persist={persistDiscussion} />
      </div>

      <div key={scope}>
        {reviewLoad === 'ready' ? <BookReviews book={book} reviews={storedData?.reviews} previous={storedData} persist={persistDiscussion} /> :
          <p role="status" className="text-sm text-slate-500">{reviewLoad === 'loading' ? '책평을 불러오는 중이에요.' : '책평을 불러오지 못했어요. 새로고침해 주세요.'}</p>}
      </div>

      <LegacyThoughts data={storedData} members={members} disabled={isAssigning || !user?.uid} onAssign={handleAssignLegacy} />
      {saveError && <p role="alert" className="text-sm text-amber-700">{saveError}</p>}

      <section aria-label="독서 메모" className="space-y-4 border-t border-gray-100 pt-7">
        <div className="flex items-center justify-between gap-3">
          <h2 className="journal-heading">독서 메모 <span className="journal-meta">{timelineEntries.length}개</span></h2>
          <button className="journal-action" aria-expanded={memoOpen} onClick={() => setOpenMemoScope(memoOpen ? null : scope)}>
            {!memoOpen && <Plus size={16} />}{memoOpen ? '접기' : reflectionInput ? '이어서 쓰기' : '메모 추가'}
          </button>
        </div>
        {memoOpen && <div className="space-y-3 rounded-xl bg-gray-50 p-4 sm:p-5">
          <textarea autoFocus rows={4} aria-label="독서 메모 내용" value={reflectionInput}
            onChange={e => { memoVersion.current++; setReflectionInput(e.target.value); }}
            placeholder="기억하고 싶은 문장이나 떠오른 생각을 적어 보세요."
            className="journal-text block w-full resize-y rounded-lg border border-gray-200 bg-white p-3 outline-none focus:border-slate-600" />
          <div className="flex justify-end">
            <button onClick={handleAddReflection} disabled={isSavingReflection || !reflectionInput.trim() || !user?.uid}
              className="rounded-lg bg-gray-900 px-4 py-2.5 text-sm text-white hover:bg-gray-700 disabled:opacity-40">
              {isSavingReflection ? '저장 중…' : '메모 저장'}
            </button>
          </div>
        </div>}
        {saveSuccessMessage && <p role="status" className="text-sm text-emerald-700">{saveSuccessMessage}</p>}
        {!memoOpen && !timelineEntries.length && reviewLoad === 'ready' &&
          <p className="journal-text text-gray-500">읽다가 떠오른 생각을 날짜별로 남겨 보세요.</p>}
        <MemoHistory entries={timelineEntries} members={members} />
      </section>

      {period.modal}
    </div>
  );
}
