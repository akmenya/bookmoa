import type { BookReview } from './discussions';

// Keep storage order stable for multiple meetings on the same day.
export function orderedRounds(reviews: BookReview[]) {
  return reviews.filter(review => review.id !== 'final').sort((a, b) => a.day.localeCompare(b.day));
}

export type SummaryText = { overview: string; common: string; difference: string };
export type SavedSummary = SummaryText & { updatedAt: string; stale?: boolean; example?: boolean };
export type RoundInput = { day: string; range: string; a: string; b: string };
export type SummaryRequest = {
  mode: 'round' | 'book' | 'personal';
  title: string;
  author: string;
  rounds: RoundInput[];
};

export function sourceRounds(reviews: BookReview[], target: string) {
  return orderedRounds(reviews).filter(review => target === 'final' || review.id === target);
}

// Stable across both readers. Only the anonymous text fields leave the app.
export function summaryInput(rounds: BookReview[]) {
  const ids = [...new Set(rounds.flatMap(round => Object.keys(round.notes)))].sort();
  if (!ids.length || ids.length > 2) throw new Error('책평 작성자를 확인해 주세요.');
  return rounds.map(({day, range, notes}) => ({
    day, range, a: notes[ids[0]]?.content.trim() || '', b: ids[1] ? notes[ids[1]]?.content.trim() || '' : '',
  }));
}

// Used only inside the transaction. Never send account IDs to the summarizer.
export function sourceVersion(rounds: BookReview[]) {
  return JSON.stringify(rounds.map(({id, day, range, notes}) => [
    id, day, range, Object.keys(notes).sort().map(uid => [uid, notes[uid].updatedAt, notes[uid].content]),
  ]));
}

export function validOneLine(text: unknown): text is string {
  return typeof text === 'string' && !!text.trim() && !/[\r\n]/.test(text) && Array.from(text).length <= 90;
}

export function validSummary(value: unknown): value is SummaryText {
  const text = value as SummaryText;
  return !!text && typeof text.overview === 'string' && !!text.overview.trim() &&
    typeof text.common === 'string' && typeof text.difference === 'string';
}
