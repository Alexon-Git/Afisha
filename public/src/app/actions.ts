'use server';

import { getPublishedEvents } from '../api/server';
import { catalogQuery } from '../domain/catalog';
import type { Event } from '../api/types';

const HOME_LIMIT = 6;

/** Events for the homepage filter block. Reuses the catalog filter validation and API call. */
export async function fetchHomeEvents(input: { months: string[]; categories: string[]; free: boolean }): Promise<{ events: Event[] } | { error: true }> {
  const { filters, error } = catalogQuery({
    months: input.months,
    categories: input.categories,
    cost: input.free ? 'free' : undefined,
  });
  if (error) return { error: true };
  try {
    const result = await getPublishedEvents(1, HOME_LIMIT, { ...filters, sort: 'asc' });
    return { events: result.items };
  } catch {
    return { error: true };
  }
}
