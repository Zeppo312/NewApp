import { readFileSync } from 'fs';
import { join } from 'path';
import { REALTIME_PUBLISHED_TABLES, postgresChangesStatus } from '@/lib/realtimePublication';

// Realtime drops every binding of a channel if one names an unpublished table,
// while the client still reports SUBSCRIBED. Guard the sleep channels.
const SLEEP_CHANNEL_SOURCES = ['hooks/useSleepEntriesSync.ts', 'contexts/SleepOfflineContext.tsx'];

it.each(SLEEP_CHANNEL_SOURCES)('%s binds only tables in supabase_realtime', (file) => {
  const source = readFileSync(join(__dirname, '..', '..', file), 'utf8');
  const tables = [
    ...source.matchAll(/table\s*:\s*['"]([a-z_]+)['"]/g),
    // [table, column] tuples such as ['baby_members','user_id'].
    ...source.matchAll(/\[\s*['"]([a-z_]+)(?<!_id)['"]\s*,\s*['"][a-z_]+_id['"]\s*\]/g),
  ].map(match => match[1]);
  expect(tables).toContain('sleep_entries');
  expect(tables.filter(table => !REALTIME_PUBLISHED_TABLES.has(table))).toEqual([]);
});

it('reads only the postgres_changes confirmation from system messages', () => {
  expect(postgresChangesStatus({ extension: 'postgres_changes', status: 'ok' })).toBe('ok');
  expect(postgresChangesStatus({ extension: 'postgres_changes', status: 'error', message: 'Unable to subscribe' })).toBe('error');
  expect(postgresChangesStatus({ extension: 'broadcast', status: 'ok' })).toBeNull();
  expect(postgresChangesStatus({} as never)).toBeNull();
});
