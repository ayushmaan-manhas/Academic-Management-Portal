import { useCallback, useState } from 'react';

export type GeolocationProblem = 'denied' | 'unavailable' | 'timeout' | 'unsupported';

export type GeolocationState =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'ready'; point: { lat: number; lng: number } }
  | { status: 'error'; problem: GeolocationProblem };

// Asks the browser where the visitor is. This is free and needs no key: the browser
// shows its own permission prompt, and the position never leaves the page except as
// the two numbers sent with the "near me" search.
export function useGeolocation(): { state: GeolocationState; locate: () => void } {
  const [state, setState] = useState<GeolocationState>({ status: 'idle' });

  const locate = useCallback((): void => {
    if (!('geolocation' in navigator)) {
      setState({ status: 'error', problem: 'unsupported' });
      return;
    }
    setState({ status: 'locating' });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        // The browser gives latitude and longitude as separate, named fields.
        setState({
          status: 'ready',
          point: { lat: position.coords.latitude, lng: position.coords.longitude },
        });
      },
      (error) => {
        const problem: GeolocationProblem =
          error.code === error.PERMISSION_DENIED
            ? 'denied'
            : error.code === error.TIMEOUT
              ? 'timeout'
              : 'unavailable';
        setState({ status: 'error', problem });
      },
      // A rough position is enough to find a branch, and it is faster and kinder to the battery.
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 5 * 60_000 },
    );
  }, []);

  return { state, locate };
}

export const GEOLOCATION_MESSAGES: Record<GeolocationProblem, { title: string; message: string }> =
  {
    denied: {
      title: 'Location is turned off for this site',
      message:
        'Allow location for this site in your browser settings and try again, or search by area, PIN code or city instead.',
    },
    unavailable: {
      title: 'We could not find your position',
      message:
        'Your device could not work out where it is. Search by area, PIN code or city instead.',
    },
    timeout: {
      title: 'Finding your position took too long',
      message: 'Try again, or search by area, PIN code or city instead.',
    },
    unsupported: {
      title: 'This browser cannot share a position',
      message: 'Search by area, PIN code or city instead.',
    },
  };
