import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Hub } from './hub.js';
import { makeApi } from './api.js';

const PORT = +process.env.PORT || 3000;
const app = express();
app.set('trust proxy', 1);
const hub = new Hub();
app.use('/api', makeApi(hub));

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h' }));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('/', (req, res) => res.type('text').send('WARSHIP COMMAND server running. Build the client (npm run build) or run `npm run dev:client` for the dev server.'));
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 });
wss.on('connection', (ws, req) => hub.onConnect(ws, req.socket.remoteAddress));
server.listen(PORT, () => console.log(`WARSHIP COMMAND listening on :${PORT}`));
process.on('uncaughtException', (e) => console.error('uncaught', e));
export { app, server, hub };
