const { createServer } = require('http');
const { createHmac, timingSafeEqual } = require('crypto');
const { Server } = require('socket.io');

const PORT = process.env.PORT || process.env.SOCKET_PORT || 4001;
const APP_URL = process.env.APP_URL || 'http://localhost:3000';
const SESSION_SECRET = process.env.SESSION_SECRET;
const INTERNAL_RELAY_SECRET = process.env.INTERNAL_RELAY_SECRET;

if (!SESSION_SECRET) throw new Error('SESSION_SECRET is not set.');
if (!INTERNAL_RELAY_SECRET) throw new Error('INTERNAL_RELAY_SECRET is not set.');

/** Mirrors src/lib/chat.ts#signSocketToken — kept in sync manually since this file runs outside the TS build. */
function verifySocketToken(token) {
  if (typeof token !== 'string') return null;
  const lastDot = token.lastIndexOf('.');
  if (lastDot === -1) return null;
  const payload = token.slice(0, lastDot);
  const signature = token.slice(lastDot + 1);
  const expected = createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null;

  const [projectId, userId, expStr] = payload.split('.');
  const exp = Number(expStr);
  if (!projectId || !userId || !exp || Date.now() > exp) return null;
  return { projectId, userId };
}

const httpServer = createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/internal/broadcast') {
    if (req.headers['x-internal-secret'] !== INTERNAL_RELAY_SECRET) {
      res.writeHead(403).end();
      return;
    }
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        const { projectId, event, payload } = JSON.parse(raw);
        io.to(`project:${projectId}`).emit(event, payload);
        res.writeHead(200).end();
      } catch {
        res.writeHead(400).end();
      }
    });
    return;
  }
  res.writeHead(404).end();
});

const io = new Server(httpServer, { cors: { origin: APP_URL } });

io.on('connection', (socket) => {
  socket.on('join', (token) => {
    const verified = verifySocketToken(token);
    if (!verified) {
      socket.emit('join-error', 'Invalid or expired token');
      return;
    }
    socket.join(`project:${verified.projectId}`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`Chat socket server listening on port ${PORT}`);
});
