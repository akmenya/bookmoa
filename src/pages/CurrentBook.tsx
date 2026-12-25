import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { BookCover } from '@/components/common/BookCover';
import { BookOpen, ArrowRight, Check } from 'lucide-react';
import { db } from '@/lib/firebase';
import { auth } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { discussionThought, updateDiscussion } from '@/lib/discussions';
import type { DiscussionChange, LegacyThoughtSlot, StoredBookDiscussion } from '@/lib/discussions';
import { saveDiscussion } from '@/lib/saveDiscussion';
import { useReadingPeriod } from '@/components/useReadingPeriod';
import { periodLabel } from '@/lib/readingPeriod';
import { LegacyThoughts } from '@/components/LegacyThoughts';

export default function CurrentBook() {
  const { user, partner, spaceId } = useAuth();
  const { getActiveBooks, updateBook } = useData();
  
  const [status, setStatus] = useState<'empty' | 'dirty' | 'saving' | 'saved'>('empty');
  const [content, setContent] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [discussionData, setDiscussionData] = useState<StoredBookDiscussion | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const finishing = useRef(false);
  const editorDirty = useRef(false);
  const editorScope = useRef('');
  const members = [user, partner].filter(member => !!member);

  const currentBook = getActiveBooks().find(b => b.status === 'reading');
  
  const period = useReadingPeriod(currentBook, JSON.stringify([spaceId, user?.uid]), false);
  const me = user?.nickname || user?.displayName || '사용자 1';
  const partnerName = partner?.nickname || partner?.displayName || '파트너';

  // Listen to discussions for current book in Firestore
  useEffect(() => {
    const scope = JSON.stringify([spaceId, currentBook?.id, user?.uid]);
    if (editorScope.current !== scope) {
      editorScope.current = scope;
      setDiscussionData(null);
      setContent('');
      setStatus('empty');
      setSaveError(null);
      editorDirty.current = false;
    }
    if (!spaceId || !currentBook) {
      setDiscussionData(null);
      return;
    }

    const discRef = doc(db, 'spaces', spaceId, 'discussions', currentBook.id);
    const unsubscribe = onSnapshot(discRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data() as StoredBookDiscussion;
        setDiscussionData(data);
        if (!editorDirty.current) {
          setContent(discussionThought(data, user?.uid, [user, partner].filter(member => !!member)));
        }
        setStatus(previous => editorDirty.current || previous === 'saving' ? previous : 'saved');
      } else {
        setDiscussionData(null);
        if (!editorDirty.current) {
          setContent('');
          setStatus(previous => previous === 'saving' ? previous : 'empty');
        }
      }
    });

    return () => unsubscribe();
  }, [spaceId, currentBook?.id, user?.uid, user?.nickname, user?.displayName, partner?.uid, partner?.nickname, partner?.displayName]);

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
    if (spaceId) {
      return saveDiscussion(spaceId, currentBook.id, user, members, change);
    }
    const next = updateDiscussion(discussionData, currentBook.id, user, members, change, new Date().toISOString());
    setDiscussionData(next);
    return next;
  };

  const handleAssignLegacy = async (slot: LegacyThoughtSlot, content: string, ownerUid: string) => {
    setIsAssigning(true);
    setSaveError(null);
    try { await persistDiscussion({ kind: 'assignLegacy', slot, content, ownerUid }); }
    catch (error) { setSaveError(error instanceof Error ? error.message : '작성자 지정에 실패했습니다.'); }
    finally { setIsAssigning(false); }
  };

  const handleSave = async () => {
    if (!content.trim() || !user?.uid) return;
    const submittedContent = content.trim();
    const saveScope = editorScope.current;
    setStatus('saving');
    setSaveError(null);

    let summaryText = `기록 정리: "${content.slice(0, 80)}${content.length > 80 ? '...' : ''}"`;
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('로그인이 필요합니다.');
      const response = await fetch('/api/summarize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          content: submittedContent,
          title: currentBook.title,
          author: currentBook.author,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '요약 생성에 실패했습니다.');
      summaryText = data.summary;
    } catch (error) {
      if (editorScope.current !== saveScope) return;
      console.error('OpenAI summary error:', error);
      setSaveError('AI 요약을 생성하지 못해 기본 요약으로 저장합니다.');
    }
    if (editorScope.current !== saveScope) return;
    try {
      await persistDiscussion({ kind: 'thought', content: submittedContent, summary: summaryText });
      if (editorScope.current !== saveScope) return;
      editorDirty.current = false;
      setStatus('saved');
    } catch (error) {
      if (editorScope.current !== saveScope) return;
      console.error('Error saving discussion:', error);
      setSaveError('저장하지 못했습니다. 입력한 글을 확인하고 다시 시도해 주세요.');
      setStatus('dirty');
    }
  };

  const handleFinishBook = async () => {
    if (finishing.current || !window.confirm('이 책을 완독 처리하시겠습니까? 완독된 책의 사유는 라이브러리와 홈 화면에 기록됩니다.')) return;
    finishing.current = true;
    setIsFinishing(true);
    setSaveError(null);
    try {
      await updateBook(currentBook.id, { status: 'completed', completedAt: new Date().toISOString() });
    } catch (error) {
      setSaveError('완독 상태를 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally { finishing.current = false; setIsFinishing(false); }
  };

  const ownSavedAt = user?.uid ? discussionData?.thoughtsByUid?.[user.uid]?.updatedAt : undefined;

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 md:px-8 space-y-12 pb-24">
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
      <LegacyThoughts data={discussionData} members={members} disabled={isAssigning || !user?.uid} onAssign={handleAssignLegacy} />

      {/* Results Area */}
      <div className="space-y-20">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* User 1 Card */}
          <div className="bg-[#FAFAFA] rounded-2xl p-5 sm:p-8 flex min-w-0 flex-col space-y-4">
            <h3 className="text-sm font-medium text-gray-400">{me}</h3>
            <p className="text-gray-800 leading-relaxed text-[15px]">
              {discussionThought(discussionData, user?.uid, members) || '토론 기록을 작성하여 저장하면 이곳에 사유가 정리됩니다.'}
            </p>
          </div>
          {/* User 2 Card */}
          <div className="bg-[#FAFAFA] rounded-2xl p-5 sm:p-8 flex min-w-0 flex-col space-y-4">
            <h3 className="text-sm font-medium text-gray-700">{partnerName}</h3>
            <p className="text-gray-800 leading-relaxed text-[15px]">
              {discussionThought(discussionData, partner?.uid, members) || '파트너의 사유가 이곳에 함께 기록됩니다.'}
            </p>
          </div>
        </div>

        {/* Shared Summary */}
        <div className="max-w-3xl mx-auto space-y-4 text-center pb-8">
          <h3 className="text-sm font-medium text-gray-400">생각 정리</h3>
          <p className="text-gray-800 leading-relaxed text-[15px]">
            {discussionData?.sharedSummary || '두 사람의 생각이 담긴 토론 기록을 남겨 보세요.'}
          </p>
        </div>
      </div>

      {/* Editor Area */}
      <div className="pt-24 border-t border-gray-100/60 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-gray-400">토론 및 감상 기록</h3>
          {status === 'saving' && (
            <span className="text-xs text-gray-400">클라우드에 안전하게 저장 중...</span>
          )}
          {status === 'dirty' && <span role="status" className="text-xs text-amber-700">저장하지 않은 변경 사항이 있습니다.</span>}
          {status === 'saved' && ownSavedAt && (
            <span className="text-xs text-emerald-600 flex items-center gap-1">
              <Check className="w-3 h-3" />
              <span>저장 완료 ({new Date(ownSavedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })})</span>
            </span>
          )}
        </div>
        
        <textarea
          value={content}
          onChange={(e) => { editorDirty.current = true; setContent(e.target.value); setStatus('dirty'); setSaveError(null); }}
          disabled={status === 'saving'}
          placeholder="통화나 대화에서 기억나는 말, 다르게 본 지점, 생각이 바뀐 계기를 자유롭게 적어보세요."
          className="w-full h-72 p-4 sm:p-8 bg-[#FAFAFA] rounded-2xl focus:bg-white focus:border-gray-300 border border-transparent outline-none resize-none transition-all text-gray-800 leading-relaxed text-[15px]"
        />

        <div className="flex justify-end pt-2">
          <button 
            onClick={handleSave} 
            disabled={status === 'saving' || content.trim() === '' || !user?.uid}
            className="px-6 py-2.5 text-sm font-medium text-white bg-gray-900 hover:bg-gray-800 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed rounded-lg transition-colors w-full sm:w-auto"
          >
            {status === 'saving' ? '클라우드 저장 중...' : '기록 완료'}
          </button>
        </div>
      </div>
    </div>
  );
}
