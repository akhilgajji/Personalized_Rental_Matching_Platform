const CHANNEL_NAME = 'rentmatch-booking-sync';

export function emitBookingSync(reason = 'updated') {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ type: 'booking-sync', reason, at: Date.now() });
    channel.close();
  } catch {
    // Ignore environments blocking BroadcastChannel
  }
}

export function subscribeBookingSync(onSync: () => void): () => void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return () => {};
  }
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    const handler = () => onSync();
    channel.addEventListener('message', handler);
    return () => {
      channel.removeEventListener('message', handler);
      channel.close();
    };
  } catch {
    return () => {};
  }
}
