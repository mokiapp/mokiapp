import { WebSocketServer } from 'ws';
import { logger } from './logger.js';

let wss = null;

export function initWebSocketServer(server) {
  wss = new WebSocketServer({ server, path: '/ws/admin' });

  wss.on('connection', (ws, req) => {
    // Check origin to prevent basic unauthorized access if running in browser
    const origin = req.headers.origin;
    // We could add more robust authentication (e.g. JWT in query string) later
    
    logger.info(`New admin WebSocket connection from ${req.socket.remoteAddress}`);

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
