import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { io, type Socket } from 'socket.io-client';
import type { InboxItem, ServerToClientEvents } from '@study-shack/shared';
import { toast } from '../../components/ui/index.ts';
import { apiPost } from '../../lib/api-client.ts';
import { getAccessToken, refreshSession } from '../auth/auth-store.ts';
import { dashboardKeys } from '../dashboard/dashboard-queries.ts';
import { feeKeys } from '../fees/fee-queries.ts';
import { ruleKeys } from '../rules/rule-queries.ts';
import { inboxKeys } from './notification-queries.ts';
import { playChime } from './sound.ts';

// The live connection to the API (Socket.io). While a portal is open, the server
// pushes news down it: a new notification, a changed count, a changed appointment,
// a payment that was submitted, verified or rejected.
// Each piece of news is written into TanStack Query's cache, so every screen that
// shows that data updates by itself, with no page refresh and no polling.
//
// This file is part of the portals' code only. Visitors to the public site never
// download the Socket.io client.

// How often to try again after the server refuses the token, before giving up.
const MAX_REFUSALS = 4;

// A link to a page of this site, as automatic notifications carry ("/admin/messages").
export const isInternalLink = (link: string | null): link is string =>
  link !== null && link.startsWith('/') && !link.startsWith('//');

// The first line of a message, short enough for a toast.
function firstLine(body: string): string {
  const line = body.split('\n').find((part) => part.trim() !== '') ?? '';
  return line.length > 120 ? `${line.slice(0, 117)}…` : line;
}

// The dashboards gather figures from every other screen, so any news may change them.
// Each portal holds only its own dashboard; the other key matches nothing.
function refreshDashboards(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: dashboardKeys.admin });
  void client.invalidateQueries({ queryKey: dashboardKeys.mine });
}

function refreshEverything(client: QueryClient): void {
  refreshDashboards(client);
  void client.invalidateQueries({ queryKey: inboxKeys.all });
  void client.invalidateQueries({ queryKey: ['admin', 'registrations'] });
  void client.invalidateQueries({ queryKey: ['admin', 'contact-messages'] });
  void client.invalidateQueries({ queryKey: ['admin', 'appointments'] });
  void client.invalidateQueries({ queryKey: ['appointments'] });
  void client.invalidateQueries({ queryKey: feeKeys.admin });
  void client.invalidateQueries({ queryKey: feeKeys.mine });
  void client.invalidateQueries({ queryKey: ruleKeys.mine });
}

// Opens the live connection for as long as the calling component is on screen.
// Call it once, in the portal shell.
export function useLiveUpdates(): void {
  const client = useQueryClient();
  const navigate = useNavigate();
  // The newest navigate function, without reconnecting each time it changes.
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    const socket: Socket<ServerToClientEvents> = io({
      // Asked for again at every connection attempt, so each one carries the newest token.
      auth: (send) => send({ token: getAccessToken() ?? '' }),
      // A WebSocket if the network allows one, plain requests otherwise.
      transports: ['websocket', 'polling'],
    });

    let stopped = false;
    let refusals = 0;
    let connectedBefore = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // The server turned the token away, or closed the connection because the token
    // ran out (it lasts 15 minutes). Socket.io does not retry in either case, because
    // the same token would fail again. Get a new one the way an API call would, then
    // connect again. `refreshSession` is shared, so this never races another refresh.
    const renew = (): void => {
      refusals += 1;
      if (stopped || refusals > MAX_REFUSALS) return;
      const wait = refusals === 1 ? 0 : 1_000 * 2 ** (refusals - 1);
      timer = setTimeout(() => {
        void refreshSession().then((token) => {
          if (!stopped && token) socket.connect();
        });
      }, wait);
    };

    socket.on('connect', () => {
      refusals = 0;
      // News sent while the connection was down is gone, so fetch what may have changed.
      if (connectedBefore) refreshEverything(client);
      connectedBefore = true;
    });
    socket.on('connect_error', (error) => {
      if (error.message === 'UNAUTHENTICATED') renew();
    });
    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') renew();
    });

    socket.on('notification:new', (item: InboxItem) => {
      client.setQueryData<number>(inboxKeys.unread, (count) =>
        count === undefined ? count : count + 1,
      );
      void client.invalidateQueries({ queryKey: inboxKeys.lists });
      refreshDashboards(client);
      // "The rules have changed": an open rules page shows the new list.
      if (item.link === '/student/rules') {
        void client.invalidateQueries({ queryKey: ruleKeys.mine });
      }
      playChime();

      const link = item.link;
      const description = firstLine(item.body);
      toast(item.title, {
        ...(description === '' ? {} : { description }),
        ...(isInternalLink(link)
          ? {
              action: {
                label: 'Open',
                onClick: () => {
                  // Opening it from the toast counts as reading it. The server then
                  // sends the new unread count to every open tab.
                  void apiPost(`/me/notifications/${item.id}/read`).catch(() => undefined);
                  void navigateRef.current(link);
                },
              },
            }
          : {}),
      });
    });

    socket.on('counts:update', (counts) => {
      refreshDashboards(client);
      if (counts.unread !== undefined) {
        client.setQueryData<number>(inboxKeys.unread, counts.unread);
        // Something was read on another tab or device: show it as read here too.
        void client.invalidateQueries({ queryKey: inboxKeys.lists });
      }
      if (counts.queues) {
        // The numbers beside the admin's menu entries, and the lists behind them.
        client.setQueryData(['admin', 'registrations', 'count'], {
          pending: counts.queues.registrations,
        });
        client.setQueryData(['admin', 'appointments', 'pending-count'], counts.queues.appointments);
        client.setQueryData(['admin', 'contact-messages', 'new-count'], counts.queues.messages);
        client.setQueryData(feeKeys.paymentCount, counts.queues.payments);
        void client.invalidateQueries({ queryKey: ['admin', 'registrations', 'list'] });
        void client.invalidateQueries({ queryKey: ['admin', 'contact-messages', 'list'] });
      }
    });

    socket.on('appointment:updated', () => {
      void client.invalidateQueries({ queryKey: ['admin', 'appointments', 'list'] });
      void client.invalidateQueries({ queryKey: ['admin', 'appointments', 'calendar'] });
      void client.invalidateQueries({ queryKey: ['appointments', 'mine'] });
      void client.invalidateQueries({ queryKey: ['appointments', 'slots'] });
      refreshDashboards(client);
    });

    // A fee changed: a payment came in, or the teacher verified or rejected one. The
    // student's pay screen and the teacher's lists fetch the new state, so the status
    // moves in front of whoever is looking. Each side holds only its own keys.
    socket.on('payment:updated', () => {
      void client.invalidateQueries({ queryKey: feeKeys.admin });
      void client.invalidateQueries({ queryKey: feeKeys.mine });
      refreshDashboards(client);
    });

    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.disconnect();
    };
  }, [client]);
}
