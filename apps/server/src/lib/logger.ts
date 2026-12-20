import pino from 'pino';

// One shared logger. server.ts sets its level from the checked environment.
export const logger = pino({ level: 'info' });
