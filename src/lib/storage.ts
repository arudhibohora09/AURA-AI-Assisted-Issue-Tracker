import { createReadStream, createWriteStream } from 'fs';
import { mkdir, stat, unlink } from 'fs/promises';
import path from 'path';
import { pipeline } from 'stream/promises';
import type { Readable } from 'stream';
import type { IncomingMessage } from 'http';
import type formidable from 'formidable';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { UPLOADS_DIR } from '@/lib/chat';

// Uploads are written to the local uploads/ folder first (a working copy). When S3_BUCKET is set
// (Cloudflare R2, AWS S3, Supabase Storage, ...) every file is also stored there, and read back from
// there if the local copy is gone — which is what happens on hosts with a temporary disk.
// Without S3_BUCKET nothing changes: files stay on local disk only.

const bucket = process.env.S3_BUCKET;
export const remoteStorageEnabled = Boolean(bucket);

let client: S3Client | null = null;
function s3(): S3Client {
  if (!client) {
    client = new S3Client({
      region: process.env.S3_REGION || 'auto',
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: Boolean(process.env.S3_ENDPOINT),
      credentials: process.env.S3_ACCESS_KEY_ID
        ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '' }
        : undefined,
    });
  }
  return client;
}

/** The storage key for a file inside uploads/, e.g. "<projectId>/tasks/<taskId>/<file>". */
function keyFor(absPath: string): string | null {
  const rel = path.relative(UPLOADS_DIR, absPath).split(path.sep).join('/');
  return rel && !rel.startsWith('..') ? rel : null;
}

/** Stores one file (already on disk under uploads/) in remote storage. No-op without S3_BUCKET. */
export async function mirrorFile(absPath: string): Promise<void> {
  if (!bucket) return;
  const key = keyFor(absPath);
  if (!key) return;
  const { size } = await stat(absPath);
  await s3().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: createReadStream(absPath), ContentLength: size }));
}

/** Makes sure a file exists locally, fetching it from remote storage if needed. Returns false when it exists nowhere. */
export async function ensureLocal(absPath: string): Promise<boolean> {
  try {
    await stat(absPath);
    return true;
  } catch {
    // not on this disk
  }
  if (!bucket) return false;
  const key = keyFor(absPath);
  if (!key) return false;
  try {
    const out = await s3().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    await mkdir(path.dirname(absPath), { recursive: true });
    await pipeline(out.Body as Readable, createWriteStream(absPath));
    return true;
  } catch {
    await unlink(absPath).catch(() => undefined);
    return false;
  }
}

/** Deletes a file locally and from remote storage. Never throws. */
export async function removeFile(absPath: string): Promise<void> {
  await unlink(absPath).catch(() => undefined);
  if (!bucket) return;
  const key = keyFor(absPath);
  if (key) await s3().send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => undefined);
}

/** formidable's form.parse, followed by storing every received file remotely. */
export async function parseAndMirror(form: ReturnType<typeof formidable>, req: IncomingMessage): Promise<[formidable.Fields, formidable.Files]> {
  const [fields, files] = await form.parse(req);
  if (bucket) {
    const all = Object.values(files).flatMap((f) => f ?? []);
    await Promise.all(all.map((f) => mirrorFile(f.filepath)));
  }
  return [fields, files];
}
