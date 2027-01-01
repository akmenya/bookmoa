import type { Book } from '../types';
import { orderedRounds, type StoredBookDiscussion } from './discussions';
import type { GuestEntry } from './guestbook';
import type { Comment } from './recommendationComments';
import { alertAnchor } from './alertAnchor';

type Kind = 'added' | 'completed' | 'post' | 'reply' | 'like' | 'recommendation' | 'comment' | 'review' | 'thought';
export type LibraryAlert = {
  id: string;
  kind: Kind;
  title: string;
  preview: string;
  href: string;
  time: number | null;
};

export function recommendationThreads(books: Book[], uid: string, partner: string) {
  return books.flatMap(book => book.deletedAt ? [] : [uid, partner].flatMap(owner => {
    const note = book.wishlistNotes?.[owner];
    if (!note?.recommendation) return [];
    const thread = note.threadId ?? owner;
    return [{ bookId: book.id, owner, thread, key: JSON.stringify([book.id, owner, thread]) }];
  }));
}

type Sources = {
  uid: string;
  partner: string;
  name: string;
  books: Book[];
  guests: GuestEntry[];
  discussions: Map<string, StoredBookDiscussion>;
  comments: Map<string, Comment[] | null>;
};

export function libraryAlerts({uid, partner, name, books, guests, discussions, comments}: Sources) {
  const alerts: LibraryAlert[] = [];
  function add(kind: Kind, href: string, date: string | undefined, title: string, preview: string) {
    const time = date ? Date.parse(date) : null;
    if (time !== null && !Number.isFinite(time)) return;
    alerts.push({kind, href, time, title, preview, id: JSON.stringify([kind, href, time])});
  }
  const active = books.filter(book => !book.deletedAt);
  const library = (id: string) => '/library/' + encodeURIComponent(id);
  const wishlist = (id: string) => '/wishlist/' + encodeURIComponent(id);
  for (const book of active) {
    const completed = book.status === 'completed' && book.completedAt;
    add(completed ? 'completed' : 'added', library(book.id), completed || book.createdAt,
      book.title, completed ? '완독' : '서재에 추가');
  }
  // Keep the existing five most recent book updates, independently of partner activity.
  alerts.sort((a,b) => b.time - a.time).splice(5);
  if (!uid || !partner || uid === partner) return alerts;

  for (const post of guests) {
    if (post.hidden) continue;
    const href = '/guestbook#' + alertAnchor('guest', post.id);
    const preview = post.text.trim() || '사진';
    if (post.authorId === partner) {
      add(post.replyTo ? 'reply' : 'post', href, post.createdAt,
        name + (post.replyTo ? '님의 방명록 답글' : '님의 방명록 글'), preview);
    } else if (post.authorId === uid && post.hearts[partner]) {
      const liked = post.hearts[partner];
      add('like', href, typeof liked === 'string' ? liked : undefined,
        name + '님이 내 ' + (post.replyTo ? '답글' : '글') + '에 좋아요를 눌렀어요', preview);
    }
  }

  for (const book of active) {
    const note = book.wishlistNotes?.[partner];
    if (note?.recommendation) {
      add('recommendation', wishlist(book.id) + '#' + alertAnchor('recommendation', note.threadId ?? partner),
        note.recommendedAt, name + '님의 추천 · ' + book.title, note.recommendation);
    }
    const data = discussions.get(book.id);
    if (!data) continue;
    const path = library(book.id) + '#';
    const rounds = orderedRounds(data.reviews ?? []);
    const final = data.reviews?.find(review => review.id === 'final');
    for (const [index, review] of [...rounds, final].entries()) {
      const entry = review?.notes[partner];
      if (!entry?.content.trim()) continue;
      const label = review.id === 'final' ? '총평' : (index + 1) + '회 책평';
      add('review', path + alertAnchor('review', review.id), entry.updatedAt,
        name + '님의 ' + label + ' · ' + book.title, entry.content);
    }
    const memos = (data.reflections ?? []).filter(item => item.authorUid === partner);
    const title = name + '님의 생각 · ' + book.title;
    for (const memo of memos) {
      if (memo.id && memo.content.trim()) add('thought', path + alertAnchor('memo', memo.id), memo.createdAt, title, memo.content);
    }
    const prior = data.thoughtsByUid?.[partner];
    const content = prior?.content.trim();
    if (content && content !== final?.notes[partner]?.content.trim() && !memos.some(item => item.content.trim() === content)) {
      add('thought', path + alertAnchor('thought', partner), prior.updatedAt, title, content);
    }
  }
  const titles = new Map(active.map(book => [book.id, book.title]));
  for (const {bookId, thread, key} of recommendationThreads(active, uid, partner)) {
    for (const comment of comments.get(key) ?? []) {
      if (comment.authorId !== partner) continue;
      add('comment', wishlist(bookId) + '#' + alertAnchor('comment', thread, comment.id),
        comment.createdAt, name + '님의 추천 글 댓글 · ' + titles.get(bookId), comment.text);
    }
  }
  return alerts.sort((a,b) => (b.time ?? 0) - (a.time ?? 0) || a.id.localeCompare(b.id));
}

export function isUnread(entry: LibraryAlert, seen: Set<string>, lastBookTime: number) {
  if (entry.time === null || seen.has(entry.id)) return false;
  return (entry.kind !== 'completed' && entry.kind !== 'added') || entry.time > lastBookTime;
}
