/**
 * Background location task. This module must be imported from the app entry
 * point (index.ts) so the task is defined when Android wakes the JS runtime
 * headlessly for a location update.
 */
import * as TaskManager from 'expo-task-manager';
import type { LocationObject } from 'expo-location';
import { BACKGROUND_TASK, reportLocations } from './location';
import { checkForNewAlerts } from './notifications';
import { getSupabase } from './supabase';

let lastAlertCheck = 0;

TaskManager.defineTask<{ locations: LocationObject[] }>(BACKGROUND_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('[bg-location]', error.message);
    return;
  }
  const locations = data?.locations ?? [];
  try {
    if (locations.length) {
      // Report the newest fix (and a sample of older ones when batched).
      const sorted = [...locations].sort((a, b) => a.timestamp - b.timestamp);
      const sample = sorted.length > 5 ? [...sorted.filter((_, i) => i % 3 === 0), sorted[sorted.length - 1]] : sorted;
      await reportLocations(sample);
    }
    // Poll for SOS alerts at most once every 45 s.
    if (Date.now() - lastAlertCheck > 45_000) {
      lastAlertCheck = Date.now();
      const client = await getSupabase();
      const session = client ? (await client.auth.getSession()).data.session : null;
      if (client && session) await checkForNewAlerts(client, session.user.id);
    }
  } catch (e) {
    console.warn('[bg-location] failed', e);
  }
});
