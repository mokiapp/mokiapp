import { WebSocketServer } from 'ws';
import { logger } from './logger.js';
import { authenticateRequest } from '../api/auth.js';
import { isConfiguredAdmin } from '../config/env.js';
import { db } from '../db/connection.js';

let wss = null;

export function initWebSocketServer(server) {
  wss = new WebSocketServer({ server, path: '/ws/admin' });

  wss.on('connection', async (ws, req) => {
    try {
      const url = new URL(req.url || '/ws/admin', 'http://localhost');
      const initData = url.searchParams.get('initData') || '';
      const authReq = {
        headers: req.headers || {},
        query: { initData },
        header: (name) => req.headers?.[name.toLowerCase()]
      };

      const auth = await authenticateRequest(authReq);
      if (!auth?.user) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      const tgId = String(auth.user.telegram_id);
      const dbAdmin = await db('admins').where({ telegram_id: tgId }).first();
      if (!isConfiguredAdmin(tgId) && !dbAdmin) {
        ws.close(4003, 'Forbidden');
        return;
      }

      logger.info(`New admin WebSocket connection from ${req.socket.remoteAddress} (${tgId})`);
    } catch (error) {
      logger.error('Admin WebSocket auth error:', error);
      ws.close(4001, 'Unauthorized');
      return;
    }

    ws.on('error', (error) => {
      logger.error('WebSocket error:', error);
    });

    ws.on('close', () => {
      logger.info('Admin WebSocket disconnected');
    });
  });

  logger.info('Admin WebSocket server initialized on /ws/admin');
}

export function broadcastAdminEvent(event, data) {
  if (!wss) return;

  const message = JSON.stringify({ event, data });
  wss.clients.forEach((client) => {
    if (client.readyState === 1) { // OPEN
      client.send(message);
    }
  });
}
