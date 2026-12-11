'use client';
import { useEffect } from 'react';
export function EventViewTracker({ id }: { id: number }) {
  useEffect(() => {
    if (document.visibilityState === 'visible') void fetch(`/api/events/${id}/view`, { method: 'POST', credentials: 'same-origin' });
  }, [id]);
  return null;
}
