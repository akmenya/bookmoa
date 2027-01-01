import type { VercelRequest, VercelResponse } from '@vercel/node';
import { serveSpine } from '../server/bookSpine.js';

export default function handler(req: VercelRequest, res: VercelResponse) {
  return serveSpine(req, res, process.env.FIREBASE_PROJECT_ID);
}
