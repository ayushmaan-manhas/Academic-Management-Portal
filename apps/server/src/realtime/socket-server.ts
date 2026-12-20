import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { ServerToClientEvents } from '@study-shack/shared';
import { getEnv } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { identifyToken, type TokenHolder } from '../middleware/auth.js';
import { ADMINS_ROOM, setRealtimeTransport, userRoom } from './hub.js';

// The live connection. A browser that is signed in keeps one WebSocket open to the API,
// and the server pushes news down it: a new notification, a changed count.
//
// Socket.io "rooms" are named groups of connections. Each connection joins the room of
// its own person (`user:<id>`), and an admin's also joins `admins`. Sending to a room
// reaches every tab and device of that person, however many are open.

// Clients send nothing: the connection only carries news from the server.
type NoEvents = Record<string, never>;
interface SocketData {
  user: TokenHolder;
}

export interface Realtime {
  close(): Promise<void>;
}

export function attachRealtime(httpServer: HttpServer): Realtime {
  const io = new Server<NoEvents, ServerToClientEvents, NoEvents, SocketData>(httpServer, {
    // Only our own website may connect, as with the API itself.
    cors: { origin: getEnv().WEB_ORIGIN, credentials: true },
    serveClient: false,
  });

  // Runs once for each connection, before it is let in. The client sends its access
  // token in the handshake; the same check as for an API request decides.
  io.use((socket, next) => {
    const token: unknown = (socket.handshake.auth as Record<string, unknown>).token;
    identifyToken(typeof token === 'string' ? token : '')
      .then((user) => {
        socket.data.user = user;
        next();
      })
      .catch(() => {
        // The same answer whatever was wrong with the token.
        next(new Error('UNAUTHENTICATED'));
      });
  });

  io.on('connection', (socket) => {
    const { user } = socket.data;
    void socket.join(userRoom(user.id));
    if (user.role === 'admin') void socket.join(ADMINS_ROOM);

    // A connection lives only as long as the token that opened it (15 minutes at most).
    // The browser then connects again with a fresh token, and is checked again: a
    // student who was disabled meanwhile is not let back in.
    const msLeft = user.expiresAt * 1000 - Date.now();
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(msLeft, 0));
    socket.on('disconnect', () => clearTimeout(expiry));
  });

  setRealtimeTransport({
    toUser: (userId, event, payload) => {
      // Typed loosely on purpose: `emit`'s own typing cannot follow a generic event name.
      (io.to(userRoom(userId)).emit as (event: string, payload: unknown) => boolean)(
        event,
        payload,
      );
    },
    toAdmins: (event, payload) => {
      (io.to(ADMINS_ROOM).emit as (event: string, payload: unknown) => boolean)(event, payload);
    },
    disconnectUser: (userId) => {
      io.in(userRoom(userId)).disconnectSockets(true);
    },
  });
  logger.debug('Live updates are on');

  return {
    async close() {
      setRealtimeTransport(null);
      await io.close();
    },
  };
}
