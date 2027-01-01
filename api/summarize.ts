import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createDiscussionSummary, toPublicOpenAIError } from '../server/openai.js';
import { verifyFirebaseToken } from '../server/auth.js';

export const config = { maxDuration: 60 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    await verifyFirebaseToken(req.headers.authorization, process.env.FIREBASE_PROJECT_ID);
    res.setHeader('Cache-Control', 'no-store');
    const summary = await createDiscussionSummary(req.body || {});
    return res.status(200).json({ summary });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return res.status(401).json({ error: '로그인이 필요합니다.' });
    }
    const publicError = toPublicOpenAIError(error);
    // No raw SDK errors, credentials, payloads or model output in logs.
    console.warn('summary request failed', publicError.code, publicError.status);
    return res.status(publicError.status).json({ code: publicError.code, error: publicError.message });
  }
}
