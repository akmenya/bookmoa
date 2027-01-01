import type { VercelRequest, VercelResponse } from '@vercel/node';
import { questionResponse } from '../server/bookQuestion.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({error: 'Method not allowed'});
  }
  const result = await questionResponse(req.headers.authorization, req.body, {projectId: process.env.FIREBASE_PROJECT_ID});
  return res.status(result.status).json(result.body);
}
