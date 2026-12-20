import type { ServerToClientEvents } from '@study-shack/shared';

// The one place the rest of the server sends live updates through.
//
// Services call `realtime.toUser(...)` and never touch Socket.io themselves. Until the
// socket server is attached (in tests of the HTTP API, in scripts) the calls do nothing,
// so no service has to ask "is anyone listening?".

type EventName = keyof ServerToClientEvents;
type Payload<E extends EventName> = Parameters<ServerToClientEvents[E]>[0];

export interface RealtimeTransport {
  toUser<E extends EventName>(userId: string, event: E, payload: Payload<E>): void;
  toAdmins<E extends EventName>(event: E, payload: Payload<E>): void;
  // Closes every live connection of one person: after they are disabled, or their
  // password changes.
  disconnectUser(userId: string): void;
}

const silent: RealtimeTransport = {
  toUser: () => undefined,
  toAdmins: () => undefined,
  disconnectUser: () => undefined,
};

let transport: RealtimeTransport = silent;

// Called once by the socket server when it starts; `null` puts the silent one back.
export function setRealtimeTransport(next: RealtimeTransport | null): void {
  transport = next ?? silent;
}

export const realtime: RealtimeTransport = {
  toUser: (userId, event, payload) => transport.toUser(userId, event, payload),
  toAdmins: (event, payload) => transport.toAdmins(event, payload),
  disconnectUser: (userId) => transport.disconnectUser(userId),
};

// The names of the rooms. Every person has one of their own; the admins share one more.
export const userRoom = (userId: string): string => `user:${userId}`;
export const ADMINS_ROOM = 'admins';
