import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { processGithubEvent, signatureIsValid } from '@/lib/github';

// GitHub signs the exact bytes it sends, so the body must not be parsed before it is checked.
export const config = { api: { bodyParser: false } };

async function readRawBody(req: NextApiRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 5 * 1024 * 1024) throw new Error('Payload too large');
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

/**
 * The one endpoint every connected repository's GitHub webhook points at. The repository named in the
 * payload picks the project, and that project's own secret must have signed the request.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let raw: Buffer;
  try {
    raw = await readRawBody(req);
  } catch {
    return res.status(413).json({ error: 'Payload too large' });
  }

  let payload: any;
  try {
    payload = JSON.parse(raw.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Body is not JSON' });
  }

  const repo: unknown = payload?.repository?.full_name;
  if (typeof repo !== 'string') return res.status(400).json({ error: 'No repository in payload' });

  const project = await prisma.project.findFirst({
    where: { githubRepo: repo.toLowerCase() },
    include: { environments: true },
  });
  // The same answer for "unknown repository" and "bad signature" keeps connected repositories private.
  if (!project?.githubSecret || !signatureIsValid(raw, project.githubSecret, req.headers['x-hub-signature-256'] as string | undefined)) {
    return res.status(401).json({ error: 'Signature check failed' });
  }

  const event = String(req.headers['x-github-event'] ?? '');
  const deliveryId = String(req.headers['x-github-delivery'] ?? '');
  if (deliveryId && (await prisma.githubDelivery.findUnique({ where: { id: deliveryId } }))) {
    return res.status(200).json({ ok: true, duplicate: true });
  }

  let summary: string;
  try {
    summary = await processGithubEvent(project, event, payload);
  } catch (err) {
    console.error('GitHub webhook failed', err);
    summary = `Error: ${err instanceof Error ? err.message : 'unknown'}`.slice(0, 300);
    if (deliveryId) await prisma.githubDelivery.create({ data: { id: `${deliveryId}:error:${Date.now()}`, projectId: project.id, event, summary } }).catch(() => {});
    return res.status(500).json({ error: 'Could not process event' });
  }

  if (deliveryId) await prisma.githubDelivery.create({ data: { id: deliveryId, projectId: project.id, event, summary: summary.slice(0, 300) } }).catch(() => {});
  return res.status(200).json({ ok: true, summary });
}
