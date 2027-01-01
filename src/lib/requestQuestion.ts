import { auth } from './firebase';

export async function requestQuestion(uid: string, title: string, author: string, previous: string) {
  const account = auth.currentUser;
  if (!account || account.uid !== uid) throw new Error('로그인이 필요해요.');
  const token = await account.getIdToken();
  if (auth.currentUser?.uid !== uid) throw new Error('로그인 계정이 변경됐어요.');
  const response = await fetch('/api/question', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token},
    body: JSON.stringify({title, author, previous}),
  });
  const data = await response.json();
  if (!response.ok || typeof data.question !== 'string' || !data.question.trim() || auth.currentUser?.uid !== uid)
    throw new Error('질문을 불러오지 못했어요.');
  return data.question as string;
}

export { getRandomBookQuestion as initialQuestion } from './questions';
export const sampleMode = false;
