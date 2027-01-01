import {auth} from './firebase';
import {validSummary, type SummaryRequest} from './reviewSummary';

export const previewSummary = false;
export async function requestReviewSummary(uid: string, input: SummaryRequest) {
  const account = auth.currentUser;
  if (account?.uid !== uid) throw new Error('로그인이 필요해요.');
  const token = await account.getIdToken();
  if (auth.currentUser?.uid !== uid) throw new Error('로그인 계정이 변경됐어요.');
  const response = await fetch('/api/summarize', {
    method: 'POST',
    headers: {'Content-Type':'application/json', Authorization:'Bearer ' + token},
    body: JSON.stringify(input),
  });
  const data = await response.json();
  if (auth.currentUser?.uid !== uid) throw new Error('로그인 계정이 변경됐어요.');
  if (!response.ok || !validSummary(data.summary)) throw new Error('요약을 만들지 못했어요.');
  return data.summary;
}
