import { homeSleepMinutes, homeSleepReadSinceIso } from '../homeSleepTotals';
import type { SleepEntry } from '../sleepData';

// Ein minimaler, aufzeichnender Supabase-Builder: Jede Abfrage merkt sich
// Tabelle und Kette (eq/or/is/order/limit/…), damit Tests Anzahl und Filter
// der Abfragen prüfen können.
type Op = { m: string; args: unknown[] };
type Call = { kind: 'from' | 'rpc'; name: string; ops: Op[]; params?: unknown };
type Response = { data: unknown; error: { message: string } | null };

const mockState: {
  calls: Call[];
  user: { id: string } | null;
  respond: (call: Call) => Response | Promise<Response>;
} = { calls: [], user: { id: 'me' }, respond: () => ({ data: [], error: null }) };

function mockBuilder(call: Call): any {
  const builder: any = new Proxy({}, {
    get(_target, prop: string) {
      if (prop === 'then') {
        return (resolve: (v: Response) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve().then(() => mockState.respond(call)).then(resolve, reject);
      }
      return (...args: unknown[]) => { call.ops.push({ m: prop, args }); return builder; };
    },
  });
  return builder;
}

jest.mock('../supabase', () => ({
  getCachedUser: jest.fn(async () => ({ data: { user: mockState.user } })),
  supabase: {
    from: (name: string) => {
      const call: Call = { kind: 'from', name, ops: [] };
      mockState.calls.push(call);
      return mockBuilder(call);
    },
    rpc: (name: string, params: unknown) => {
      const call: Call = { kind: 'rpc', name, ops: [], params };
      mockState.calls.push(call);
      return mockBuilder(call);
    },
  },
}));

// Nach dem Mock importieren.
import { loadAllVisibleSleepEntries } from '../sleepSharing';
import {
  checkForActiveSleepEntry,
  invalidateConnectedUsersCache,
  loadConnectedUsers,
  pickConnectedUsersResult,
  startSleepTracking,
  stopSleepTracking,
} from '../sleepData';

const ops = (call: Call, m: string) => call.ops.filter(op => op.m === m).map(op => op.args);
const sleepCalls = () => mockState.calls.filter(c => c.name === 'sleep_entries');

beforeEach(() => {
  mockState.calls = [];
  mockState.user = { id: 'me' };
  mockState.respond = () => ({ data: [], error: null });
  invalidateConnectedUsersCache();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('loadAllVisibleSleepEntries', () => {
  const rows = [
    { id: 'b', baby_id: 'baby', start_time: '2026-12-09T08:00:00.000Z', end_time: null },
    { id: 'a', baby_id: 'baby', start_time: '2026-12-08T20:00:00.000Z', end_time: '2026-12-09T05:00:00.000Z' },
  ];

  it('macht mit babyId genau eine Abfrage (keine RPC, kein Share-Join) und behält die Server-Reihenfolge', async () => {
    mockState.respond = () => ({ data: rows, error: null });
    const result = await loadAllVisibleSleepEntries('baby');

    expect(result).toEqual({ success: true, entries: rows });
    expect(mockState.calls).toHaveLength(1);
    const [call] = mockState.calls;
    expect(call).toMatchObject({ kind: 'from', name: 'sleep_entries' });
    expect(ops(call, 'select')).toEqual([['*']]);
    expect(ops(call, 'eq')).toEqual([['baby_id', 'baby']]);
    expect(ops(call, 'order')).toEqual([['start_time', { ascending: false }]]);
    expect(ops(call, 'or')).toEqual([]);
    expect(ops(call, 'is')).toEqual([]);
    expect(ops(call, 'limit')).toEqual([]);
  });

  it('schränkt ohne babyId nicht per or(user/partner/shared) ein – RLS liefert wie früher die RPC auch Baby-Mitgliedschaften und Shares', async () => {
    await loadAllVisibleSleepEntries();
    expect(mockState.calls).toHaveLength(1);
    const [call] = mockState.calls;
    expect(ops(call, 'eq')).toEqual([]);
    expect(ops(call, 'or')).toEqual([]);
  });

  it('bleibt mit der alten Signatur (babyId, signal) kompatibel und reicht das AbortSignal durch', async () => {
    const controller = new AbortController();
    const result = await loadAllVisibleSleepEntries('baby', controller.signal);
    expect(result.success).toBe(true);
    expect(ops(mockState.calls[0], 'abortSignal')).toEqual([[controller.signal]]);
  });

  it('sinceIso lädt Einträge ab dem Zeitpunkt plus alle offenen', async () => {
    await loadAllVisibleSleepEntries('baby', undefined, { sinceIso: '2026-12-07T23:00:00.000Z' });
    expect(ops(mockState.calls[0], 'or')).toEqual([['end_time.is.null,start_time.gte.2026-12-07T23:00:00.000Z']]);
  });

  it('lehnt ein ungültiges sinceIso ab, statt die ganze Historie zu laden', async () => {
    const result = await loadAllVisibleSleepEntries('baby', undefined, { sinceIso: 'kein-datum' });
    expect(result.success).toBe(false);
    expect(mockState.calls).toHaveLength(0);
  });

  it('onlyActive + limit lädt nur offene Einträge, neueste zuerst', async () => {
    await loadAllVisibleSleepEntries(undefined, undefined, { onlyActive: true, limit: 10, sinceIso: '2026-12-07T23:00:00.000Z' });
    const [call] = mockState.calls;
    expect(ops(call, 'is')).toEqual([['end_time', null]]);
    expect(ops(call, 'or')).toEqual([]);
    expect(ops(call, 'order')).toEqual([['start_time', { ascending: false }]]);
    expect(ops(call, 'limit')).toEqual([[10]]);
  });

  it('meldet Fehler und Abbruch weiterhin als success:false', async () => {
    mockState.respond = () => ({ data: null, error: { message: 'statement timeout' } });
    expect(await loadAllVisibleSleepEntries('baby')).toEqual({ success: false, error: 'statement timeout' });

    const controller = new AbortController();
    controller.abort();
    mockState.respond = () => ({ data: rows, error: null });
    expect(await loadAllVisibleSleepEntries('baby', controller.signal)).toEqual({ success: false, error: 'Read cancelled' });
  });

  it('fragt ohne Anmeldung nichts ab', async () => {
    mockState.user = null;
    expect(await loadAllVisibleSleepEntries('baby')).toEqual({ success: false, error: 'Nicht angemeldet' });
    expect(mockState.calls).toHaveLength(0);
  });
});

describe('Home-Lesefenster (Tagesbeginn − 48 h)', () => {
  const day = new Date(2026, 11, 9, 12, 0);
  const startOfDay = new Date(2026, 11, 9, 0, 0, 0, 0);
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
  const history: SleepEntry[] = [
    { id: 'alt', baby_id: 'baby', start_time: at(1, 13), end_time: at(1, 14) },
    { id: 'vorgestern', baby_id: 'baby', start_time: at(7, 20), end_time: at(8, 6) },
    { id: 'ueber-mitternacht', baby_id: 'baby', start_time: at(8, 21), end_time: at(9, 6, 30) },
    { id: 'nickerchen', baby_id: 'baby', start_time: at(9, 9), end_time: at(9, 10, 15) },
    { id: 'vergessen-offen', baby_id: 'baby', start_time: at(2, 8), end_time: null },
    { id: 'laeuft', baby_id: 'baby', start_time: at(9, 11, 30), end_time: null },
  ];
  // Dieselbe Regel, die die Abfrage per or(end_time.is.null,start_time.gte.since) anwendet.
  const serverWindow = (entries: SleepEntry[], since: string) =>
    entries.filter(e => !e.end_time || Date.parse(String(e.start_time)) >= Date.parse(since));

  it('liefert für die Tagesminuten dasselbe Ergebnis wie die komplette Historie', () => {
    const since = homeSleepReadSinceIso(startOfDay);
    expect(since).toBe(new Date(startOfDay.getTime() - 48 * 3600_000).toISOString());
    const windowed = serverWindow(history, since);
    expect(windowed.map(e => e.id)).toEqual(['vorgestern', 'ueber-mitternacht', 'nickerchen', 'vergessen-offen', 'laeuft']);
    expect(homeSleepMinutes(windowed, day, day)).toBe(homeSleepMinutes(history, day, day));
  });

  it('zählt Schlaf über Mitternacht als ganzen Block', () => {
    const since = homeSleepReadSinceIso(startOfDay);
    const night = history.filter(e => e.id === 'ueber-mitternacht');
    expect(serverWindow(night, since)).toHaveLength(1);
    expect(homeSleepMinutes(night, day, day)).toBe(9 * 60 + 30);
  });
});

describe('loadConnectedUsers', () => {
  const rpcUsers = (ids: string[]) => ({ linkedUsers: ids.map(id => ({ userId: id, firstName: id, lastName: '' })) });
  const respondLinks = (rpcIds: string[] | 'error', altIds: string[]) => (call: Call): Response => {
    if (call.kind === 'rpc' && call.name === 'get_linked_users_with_info') {
      return rpcIds === 'error' ? { data: null, error: { message: 'rpc kaputt' } } : { data: rpcUsers(rpcIds), error: null };
    }
    if (call.name === 'account_links') {
      return { data: altIds.map((id, i) => ({ id: `l${i}`, creator_id: 'me', invited_id: id, status: 'accepted', relationship_type: 'partner' })), error: null };
    }
    if (call.name === 'profiles') {
      return { data: altIds.map(id => ({ id, first_name: id, last_name: '' })), error: null };
    }
    return { data: [], error: null };
  };
  const linkCalls = () => mockState.calls.filter(c => c.name === 'get_linked_users_with_info' || c.name === 'account_links' || c.name === 'profiles');

  it('fragt RPC und Direktabfrage parallel ab (RPC und account_links starten vor der ersten Antwort)', async () => {
    const started: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    mockState.respond = async call => {
      started.push(call.name);
      await gate;
      return respondLinks(['p1'], ['p1'])(call);
    };
    const pending = loadConnectedUsers();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(started).toEqual(expect.arrayContaining(['get_linked_users_with_info', 'account_links']));
    release();
    expect((await pending).linkedUsers?.map(u => u.userId)).toEqual(['p1']);
    expect(linkCalls().map(c => c.name).sort()).toEqual(['account_links', 'get_linked_users_with_info', 'profiles']);
  });

  it('behält die bisherige Auswahl: Direktabfrage, wenn die RPC weniger Partner liefert', async () => {
    mockState.respond = respondLinks(['alt-konto'], ['alt-konto', 'neues-konto']);
    const result = await loadConnectedUsers();
    expect(result.methodUsed).toBe('alternative');
    expect(result.linkedUsers?.map(u => u.userId)).toEqual(['alt-konto', 'neues-konto']);
  });

  it('nimmt die RPC bei Gleichstand', async () => {
    mockState.respond = respondLinks(['p1'], ['p1']);
    expect((await loadConnectedUsers()).methodUsed).toBe('rpc');
  });

  it('pickConnectedUsersResult entspricht der alten Regel inkl. Fehlerfällen', () => {
    const u = (id: string) => ({ userId: id, displayName: id });
    expect(pickConnectedUsersResult({ success: true, linkedUsers: [u('a')] }, { success: true, linkedUsers: [u('a')] }).methodUsed).toBe('rpc');
    expect(pickConnectedUsersResult({ success: true, linkedUsers: [] }, { success: true, linkedUsers: [u('a')] }).methodUsed).toBe('alternative');
    expect(pickConnectedUsersResult({ success: false, error: 'x' }, { success: true, linkedUsers: [] }).methodUsed).toBe('alternative');
    expect(pickConnectedUsersResult({ success: true, linkedUsers: [] }, { success: false, error: 'y' })).toMatchObject({ methodUsed: 'rpc', success: true });
    expect(pickConnectedUsersResult({ success: false, error: 'x' }, { success: false, error: 'y' })).toMatchObject({ success: false, error: 'y', methodUsed: 'alternative' });
  });

  it('cacht 60 s pro Benutzer, teilt laufende Anfragen und lädt nach Ablauf neu', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    mockState.respond = respondLinks(['p1'], ['p1']);

    const [a, b] = await Promise.all([loadConnectedUsers(), loadConnectedUsers()]);
    expect(a.linkedUsers).toEqual(b.linkedUsers);
    expect(linkCalls()).toHaveLength(3);

    now.mockReturnValue(1_000_000 + 59_000);
    const cached = await loadConnectedUsers();
    expect(linkCalls()).toHaveLength(3);
    // Kopie: ein Aufrufer kann den Cache nicht verändern.
    cached.linkedUsers![0].displayName = 'verändert';
    expect((await loadConnectedUsers()).linkedUsers![0].displayName).toBe('p1');

    now.mockReturnValue(1_000_000 + 60_000);
    await loadConnectedUsers();
    expect(linkCalls()).toHaveLength(6);
  });

  it('trennt den Cache nach Benutzer und leert ihn bei Invalidierung', async () => {
    mockState.respond = respondLinks(['p1'], ['p1']);
    await loadConnectedUsers();
    mockState.user = { id: 'other' };
    await loadConnectedUsers();
    expect(linkCalls()).toHaveLength(6);

    invalidateConnectedUsersCache();
    await loadConnectedUsers();
    expect(linkCalls()).toHaveLength(9);
  });

  it('cacht keine Fehler und verwirft Ergebnisse, die eine Invalidierung überholt hat', async () => {
    mockState.respond = call => (call.name === 'account_links' || call.kind === 'rpc')
      ? { data: null, error: { message: 'offline' } }
      : { data: [], error: null };
    expect((await loadConnectedUsers()).success).toBe(false);
    mockState.respond = respondLinks(['p1'], ['p1']);
    expect((await loadConnectedUsers()).success).toBe(true);

    invalidateConnectedUsersCache();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    mockState.respond = async call => { await gate; return respondLinks(['alt'], ['alt'])(call); };
    const stale = loadConnectedUsers();
    await new Promise(resolve => setTimeout(resolve, 0));
    invalidateConnectedUsersCache();
    release();
    await stale;
    mockState.respond = respondLinks(['neu'], ['neu']);
    expect((await loadConnectedUsers()).linkedUsers?.map(u => u.userId)).toEqual(['neu']);
  });
});

describe('Start/Stopp/Aktiv-Prüfung', () => {
  const linked = (call: Call): Response | null => {
    if (call.kind === 'rpc') return { data: { linkedUsers: [{ userId: 'partner', firstName: 'Pat', lastName: '' }] }, error: null };
    if (call.name === 'account_links') return { data: [{ id: 'l', creator_id: 'me', invited_id: 'partner', status: 'accepted' }], error: null };
    if (call.name === 'profiles') return { data: [{ id: 'partner', first_name: 'Pat', last_name: '' }], error: null };
    return null;
  };

  it('prüft Partner-Aktiveinträge nur für verknüpfte Nutzer (keine fremden Nutzer als Partner)', async () => {
    mockState.respond = call => linked(call) ?? { data: [], error: null };
    const result = await checkForActiveSleepEntry('baby');
    expect(result).toEqual({ success: true, activeEntry: null, partnerHasActiveEntry: false });
    const [own, partner] = sleepCalls();
    expect(ops(own, 'eq')).toEqual([['user_id', 'me'], ['baby_id', 'baby']]);
    expect(ops(partner, 'in')).toEqual([['user_id', ['partner']]]);
  });

  it('startSleepTracking lädt verbundene Nutzer nur einmal und setzt partner_id wie bisher auf den ersten Partner', async () => {
    mockState.respond = call => {
      const link = linked(call);
      if (link) return link;
      if (call.ops.some(op => op.m === 'insert')) {
        const row = (call.ops.find(op => op.m === 'insert')!.args[0]) as Record<string, unknown>;
        return { data: { id: 'neu', ...row }, error: null };
      }
      return { data: [], error: null };
    };
    const result = await startSleepTracking(undefined, undefined, 'baby');
    expect(result.success).toBe(true);
    expect(mockState.calls.filter(c => c.kind === 'rpc')).toHaveLength(1);
    expect(mockState.calls.filter(c => c.name === 'account_links')).toHaveLength(1);
    const insert = sleepCalls().find(c => c.ops.some(op => op.m === 'insert'))!;
    expect(ops(insert, 'insert')[0][0]).toMatchObject({ user_id: 'me', partner_id: 'partner', baby_id: 'baby' });
  });

  it('startSleepTracking blockiert weiterhin bei laufendem Partner-Schlaf', async () => {
    mockState.respond = call => {
      const link = linked(call);
      if (link) return link;
      if (call.ops.some(op => op.m === 'in')) return { data: [{ id: 'x', user_id: 'partner', start_time: '2026-12-09T08:00:00Z' }], error: null };
      return { data: [], error: null };
    };
    const result = await startSleepTracking(undefined, undefined, 'baby');
    expect(result).toEqual({ success: false, error: 'Pat zeichnet bereits einen Schlaf auf. Bitte warte, bis diese Aufzeichnung beendet wurde.' });
    expect(sleepCalls().some(c => c.ops.some(op => op.m === 'insert'))).toBe(false);
  });

  it('stopSleepTracking startet Eintragsabfrage und Partnerliste parallel', async () => {
    const started: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    mockState.respond = async call => {
      started.push(call.name);
      const link = linked(call);
      if (link) { await gate; return link; }
      if (call.ops.some(op => op.m === 'update')) {
        return { data: { id: 'e', user_id: 'me', start_time: '2026-12-09T08:00:00Z', end_time: '2026-12-09T09:00:00Z' }, error: null };
      }
      return { data: { id: 'e', user_id: 'me', start_time: '2026-12-09T08:00:00Z', end_time: null }, error: null };
    };
    const pending = stopSleepTracking('e', 'good', undefined, undefined, 'baby');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(started).toEqual(expect.arrayContaining(['sleep_entries', 'get_linked_users_with_info']));
    release();
    const result = await pending;
    expect(result.success).toBe(true);
    expect(result.linkedUsers?.map(u => u.userId)).toEqual(['partner']);
  });
});
