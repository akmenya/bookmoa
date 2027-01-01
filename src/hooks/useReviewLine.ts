import { useRef, useState } from 'react';
import { SummaryRequestError } from '@/lib/summaryErrors';
import { previewSummary, requestReviewSummary } from '@/lib/requestReviewSummary';
import type { BookReview, DiscussionChange } from '@/lib/discussions';
import type { SummaryRequest } from '@/lib/reviewSummary';
import type { Book } from '@/types';

type LineWrite = Extract<DiscussionChange, {kind: 'oneLine'}>;
type Task = { busy?: boolean; retry?: LineWrite; error?: string };

export function useReviewLine(book: Pick<Book, 'title' | 'author'>, uid: string,
  persist: (change: DiscussionChange) => Promise<unknown>) {
  const pending = useRef(new Set<string>());
  const [tasks, setTasks] = useState<Record<string, Task>>({});
  const key = (review: BookReview) => JSON.stringify([review.id, uid, review.notes[uid]?.updatedAt]);

  async function generate(review: BookReview) {
    const note = review.notes[uid];
    const id = key(review);
    if (!note || note.oneLine || pending.current.has(id)) return;
    const report = (task: Task) => setTasks(prev => ({...prev, [id]:task}));
    pending.current.add(id);
    let change = tasks[id]?.retry;
    report({busy:true});
    try {
      if (!change) {
        const input: SummaryRequest = {
          mode:'personal', title:book.title, author:book.author || '',
          rounds:[{day:review.day, range:'', a:note.content, b:''}],
        };
        if (JSON.stringify(input).length > 60000) {
          report({error:'글이 길어 한 줄 평을 만들지 못했어요.'});
          return;
        }
        const result = await requestReviewSummary(uid, input);
        change = {kind:'oneLine', target:review.id, sourceTime:note.updatedAt, sourceText:note.content,
          text:result.overview, example:previewSummary};
      }
      await persist(change);
      report({});
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('원문이나 한 줄 평')) report({});
      else if (change) report({retry:change, error:'한 줄 평을 저장하지 못했어요.'});
      else {
        const detail = error instanceof SummaryRequestError ? error.message : '다시 시도해 주세요.';
        report({error:'한 줄 평을 만들지 못했어요. ' + detail + ' 원문은 저장됐어요.'});
      }
    } finally {
      pending.current.delete(id);
    }
  }
  return {generate, status: (review: BookReview) => tasks[key(review)]};
}
