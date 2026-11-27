import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLottiWeek } from '@/hooks/useLottiWeek';
import { useLottiLevel } from '@/hooks/useLottiLevel';

const mockFocus = React.createContext(true);
jest.mock('@/lib/navigation/useFocusEffect', () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    const { useContext, useEffect } = jest.requireActual('react');
    const focused = useContext(mockFocus);
    useEffect(() => focused ? callback() : undefined, [callback, focused]);
  },
}));
jest.mock('@/contexts/ActiveBabyContext', () => ({ useActiveBaby: () => mockBaby }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('@/lib/localHealthStorage', () => ({ localHealthGeneration: () => mockGeneration }));
jest.mock('@/lib/supabase', () => ({
  supabase: { from: (table: string) => mockQuery(table) },
  supabaseUrl: 'https://fixture.supabase.co',
  getCachedUser: async () => ({ data: { user: mockUser }, error: null }),
}));

type Response = { data: Record<string, unknown>[] | null; error: Error | null };
type Request = { table: string; filters: Record<string, unknown>; limit?: number; signal?: AbortSignal };
const empty: Response = { data: [], error: null };
const feeding: Response = { data: [{ feeding_type: 'BOTTLE', start_time: '2026-10-23T10:00:00Z' }], error: null };
let mockBaby = { activeBabyId: 'baby-a', isReady: true };
let mockUser: { id: string } | null = { id: 'user-a' };
let mockGeneration = 0;
let mockRespond: (request: Request) => Promise<Response>;
let requests: Request[];
let tree: ReactTestRenderer;
const weeks: ReturnType<typeof useLottiWeek>[] = [];
const levels: ReturnType<typeof useLottiLevel>[] = [];

function mockQuery(table: string) {
  const request: Request = { table, filters: {} };
  const query: Record<string, any> = {};
  for (const method of ['select', 'gte', 'lte', 'or']) query[method] = () => query;
  query.limit = (limit: number) => { request.limit = limit; return query; };
  query.abortSignal = (signal: AbortSignal) => { request.signal = signal; return query; };
  query.eq = (key: string, value: unknown) => { request.filters[key] = value; return query; };
  query.then = (resolve: (value: Response) => unknown, reject: (reason: unknown) => unknown) => {
    requests.push(request);
    return mockRespond(request).then(resolve, reject);
  };
  return query;
}

function Week({ index }: { index: number }) { weeks[index] = useLottiWeek(); return null; }
function Level({ index }: { index: number }) { levels[index] = useLottiLevel(); return null; }
function Screen({ focused = true }: { focused?: boolean }) {
  return <mockFocus.Provider value={focused}><Week index={0} /><Week index={1} /><Level index={0} /></mockFocus.Provider>;
}
async function flush() { await act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); }); }
async function mount() { await act(async () => { tree = create(<Screen />); }); }
function deferred() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>(done => { resolve = done; });
  return { promise, resolve };
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date('2026-10-23T12:00:00Z') });
  mockBaby = { activeBabyId: 'baby-a', isReady: true };
  mockUser = { id: 'user-a' };
  mockGeneration = 0;
  mockRespond = async () => empty;
  requests = [];
  weeks.length = 0;
  levels.length = 0;
  await AsyncStorage.clear();
});
afterEach(async () => {
  act(() => tree?.unmount());
  await flush();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('coalesces mount/focus and simultaneous ring/card requests: four queries rather than twelve', async () => {
  await mount();
  expect(requests).toHaveLength(4);
  expect(requests.filter(request => request.limit === undefined)).toHaveLength(2);
  expect(weeks.every(week => !week.isLoading)).toBe(true);
  expect(levels[0].isLoading).toBe(false);
});

it('reads fresh data on returning to Home; completed data is not cached', async () => {
  await mount();
  await act(async () => { tree.update(<Screen focused={false} />); });
  mockRespond = async ({ table }) => table === 'baby_care_entries' ? feeding : empty;
  await act(async () => { tree.update(<Screen />); });
  expect(requests).toHaveLength(8);
  expect(weeks.every(week => week.weekPoints === 10)).toBe(true);
  expect(levels[0].totalPoints).toBe(10);
});

it('ignores delayed responses for the previous baby, including an isReady=false selection phase', async () => {
  const old = deferred();
  mockRespond = async ({ table, filters }) => table === 'baby_care_entries' && filters.baby_id === 'baby-a' ? old.promise : empty;
  await mount();
  mockBaby = { activeBabyId: 'baby-b', isReady: false };
  await act(async () => { tree.update(<Screen />); });
  expect(weeks[0].isLoading).toBe(true);
  mockBaby = { activeBabyId: 'baby-b', isReady: true };
  await act(async () => { tree.update(<Screen />); });
  old.resolve(feeding);
  await flush();
  expect(weeks.every(week => week.weekPoints === 0 && !week.isLoading)).toBe(true);
  expect(levels[0].totalPoints).toBe(0);
});

it.each(['week', 'level'] as const)('an explicit %s refresh supersedes a still-pending read', async kind => {
  const old = deferred();
  mockRespond = async ({ table }) => table === 'baby_care_entries' ? old.promise : empty;
  await mount();
  mockRespond = async ({ table }) => table === 'baby_care_entries' ? feeding : empty;
  await act(async () => { await (kind === 'week' ? weeks[0].refresh() : levels[0].refresh()); });
  old.resolve(empty);
  await flush();
  expect(kind === 'week' ? weeks[0].weekPoints : levels[0].totalPoints).toBe(10);
});

it('changes identity even if the active baby id stays the same, and never reuses another account request', async () => {
  const old = deferred();
  mockRespond = async ({ table }) => table === 'baby_care_entries' ? old.promise : empty;
  await mount();
  mockUser = { id: 'user-b' };
  mockRespond = async () => empty;
  await act(async () => { tree.update(<Screen />); });
  expect(requests).toHaveLength(8);
  old.resolve(feeding);
  await flush();
  expect(weeks[0].weekPoints).toBe(0);
  expect(levels[0].totalPoints).toBe(0);
});

it('preserves confirmed progress when a refresh fails and releases the failed flight for retry', async () => {
  mockRespond = async ({ table }) => table === 'baby_care_entries' ? feeding : empty;
  await mount();
  mockRespond = async () => ({ data: null, error: new Error('offline') });
  await act(async () => { await Promise.all([weeks[0].refresh(), levels[0].refresh()]); });
  expect(weeks[0].weekPoints).toBe(10);
  expect(levels[0].totalPoints).toBe(10);
  expect(weeks[0].error).toBe('offline');
  expect(levels[0].error).toBe('offline');
  mockRespond = async () => empty;
  await act(async () => { await Promise.all([weeks[0].refresh(), levels[0].refresh()]); });
  expect(weeks[0].weekPoints).toBe(0);
  expect(levels[0].totalPoints).toBe(0);
  expect(weeks[0].error).toBeNull();
});

it('drops the previous week when a refresh fails after the week has changed', async () => {
  mockRespond = async ({ table }) => table === 'baby_care_entries' ? feeding : empty;
  await mount();
  expect(weeks[0].weekPoints).toBe(10);
  jest.setSystemTime(new Date('2026-10-26T12:00:00Z'));
  mockRespond = async () => ({ data: null, error: new Error('offline') });
  await act(async () => { await weeks[0].refresh(); });
  expect(weeks[0].error).toBe('offline');
  expect(weeks[0].weekPoints).toBe(0);
  expect(weeks[0].weekStart.getTime()).toBeGreaterThan(new Date('2026-10-25T00:00:00Z').getTime());
});

it('does not query while signed out or before baby selection is ready', async () => {
  mockBaby.isReady = false;
  await mount();
  expect(requests).toHaveLength(0);
  mockBaby = { ...mockBaby, isReady: true };
  mockUser = null;
  await act(async () => { tree.update(<Screen />); });
  expect(requests).toHaveLength(0);
  expect(weeks[0].isLoading).toBe(false);
  expect(levels[0].isLoading).toBe(false);
});

it('ignores responses invalidated by local health-data cleanup', async () => {
  const old = deferred();
  mockRespond = async ({ table }) => table === 'baby_care_entries' ? old.promise : empty;
  await mount();
  mockGeneration += 1;
  old.resolve(feeding);
  await flush();
  expect(weeks[0].weekPoints).toBe(0);
  expect(levels[0].totalPoints).toBe(0);
});

it('bounds stalled reads, aborts their HTTP requests, and allows a fresh retry without accepting a late result', async () => {
  const stalled = deferred();
  mockRespond = async () => stalled.promise;
  await mount();
  await act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
  expect(requests.every(request => request.signal?.aborted)).toBe(true);
  expect(weeks.every(week => !week.isLoading && week.error === 'Progress request timed out')).toBe(true);
  expect(levels[0].isLoading).toBe(false);
  mockRespond = async ({ table }) => table === 'baby_care_entries' ? feeding : empty;
  await act(async () => { await Promise.all([weeks[0].refresh(), levels[0].refresh()]); });
  stalled.resolve(empty);
  await flush();
  expect(weeks[0].weekPoints).toBe(10);
  expect(levels[0].totalPoints).toBe(10);
});

it('does not raise a late level-up after changing the selected baby', async () => {
  let resolve!: (value: string | null) => void;
  const getItem = jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  mockRespond = async ({ table, filters }) => table === 'baby_care_entries' && filters.baby_id === 'baby-a'
    ? { data: Array.from({ length: 30 }, (_, i) => ({ feeding_type: 'BOTTLE', start_time: new Date(2026, 9, i + 1, 10).toISOString() })), error: null }
    : empty;
  await mount();
  mockBaby = { activeBabyId: 'baby-b', isReady: true };
  await act(async () => { tree.update(<Screen />); });
  resolve('1');
  await flush();
  expect(levels[0].levelJustIncreased).toBe(false);
  expect(levels[0].totalPoints).toBe(0);
  getItem.mockRestore();
});
