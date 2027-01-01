import {auth} from './firebase';
import {validOneLine, validSummary, type SummaryRequest} from './reviewSummary';
import {responseError, SummaryRequestError} from './summaryErrors';

export const previewSummary = false;
export async function requestReviewSummary(uid: string, input: SummaryRequest) {
  const account = auth.currentUser;
  if (account?.uid !== uid) throw new SummaryRequestError('LOGIN');
  const checkAccount = () => {
    if (auth.currentUser?.uid !== uid) throw new SummaryRequestError('ACCOUNT');
  };

  async function send(refresh: boolean) {
    const token = await account.getIdToken(refresh).catch((error: unknown) => {
      const offline = (error as {code?:string})?.code === 'auth/network-request-failed';
      throw new SummaryRequestError(offline ? 'NETWORK' : 'LOGIN');
    });
    checkAccount();
    const signal = AbortSignal.timeout?.(60_000);
    try {
      return await fetch('/api/summarize', {
        method: 'POST', signal,
        headers: {'Content-Type':'application/json', Authorization:'Bearer ' + token},
        body: JSON.stringify(input),
      });
    } catch {
      throw new SummaryRequestError(signal?.aborted ? 'TIMEOUT' : 'NETWORK');
    }
  }

  let response = await send(false);
  checkAccount();
  // Only our Firebase guard can return 401, before any model request.
  if (response.status === 401) response = await send(true);
  const data = await response.json().catch(() => null);
  checkAccount();
  if (!response.ok) throw responseError(response.status, data?.code);
  if (!validSummary(data?.summary) || (input.mode === 'personal' && !validOneLine(data.summary.overview))) {
    throw new SummaryRequestError('INVALID_RESULT');
  }
  return data.summary;
}
