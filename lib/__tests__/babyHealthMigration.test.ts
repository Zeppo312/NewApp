import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHECKUP_KEYS } from '../checkups';
import { DOSE_UNITS, EPISODE_CATEGORIES, HEALTH_SYMPTOMS, MEASUREMENT_SITES, MEDICATION_KINDS } from '../babyHealth';

const root = join(__dirname, '..', '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const schema = read('supabase/migrations/20270911000000_create_baby_health_tracking.sql');
const consent = read('supabase/migrations/20270911000001_register_baby_health_consent.sql');
const consentRollback = read('supabase/rollback/20270911000001_register_baby_health_consent.rollback.sql');
const schemaRollback = read('supabase/rollback/20270911000000_create_baby_health_tracking.rollback.sql');
const grants = read('supabase/migrations/20270911000002_tighten_baby_health_grants.sql');
const TABLES = ['baby_illness_episodes', 'baby_health_entries', 'baby_checkups'];

const quoted = (values: readonly string[]) => values.map((value) => `'${value}'`);

describe('baby health schema migration', () => {
  it('is additive and does not touch existing tables', () => {
    expect(schema).not.toMatch(/ALTER\s+TABLE\s+public\.(?!baby_illness_episodes|baby_health_entries|baby_checkups|%I)/i);
    expect(schema).not.toMatch(/DROP\s+(TABLE|COLUMN|POLICY)/i);
    expect(schema).not.toMatch(/(UPDATE|DELETE\s+FROM)\s+public\./i);
    expect(schema).toContain('unerwartete Teilinstallation');
  });

  it('runs in one transaction with a lock timeout', () => {
    expect(schema.trim().startsWith('--')).toBe(true);
    expect(schema).toMatch(/^BEGIN;/m);
    expect(schema).toMatch(/COMMIT;\s*$/);
    expect(schema).toContain("SET LOCAL lock_timeout");
  });

  it('protects every table with member-based RLS for own and linked family accounts', () => {
    for (const table of TABLES) {
      expect(schema).toContain(`CREATE TABLE public.${table}`);
      expect(schema).toMatch(new RegExp(`${table}[\\s\\S]*baby_id UUID NOT NULL REFERENCES public\\.baby_info\\(id\\) ON DELETE CASCADE`));
    }
    expect(schema).toContain("ARRAY['baby_illness_episodes', 'baby_health_entries', 'baby_checkups']");
    expect(schema).toContain('ENABLE ROW LEVEL SECURITY');
    expect(schema).toContain('USING ((SELECT public.is_baby_member(baby_id)))');
    expect(schema).toContain('WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.is_baby_member(baby_id)))');
    // UPDATE braucht WITH CHECK, sonst lassen sich Zeilen in fremde Babys verschieben.
    expect(schema).toMatch(/FOR UPDATE TO authenticated\s+USING \(\(SELECT public\.is_baby_member\(baby_id\)\)\)\s+WITH CHECK \(\(SELECT public\.is_baby_member\(baby_id\)\)\)/);
    expect(schema).toContain("REVOKE ALL ON public.%I FROM anon");
    expect(schema).toContain("NOT IN ('id', 'baby_id', 'user_id', 'created_at', 'updated_at')");
  });

  it('keeps one active illness episode per child', () => {
    expect(schema).toMatch(/CREATE UNIQUE INDEX baby_illness_episodes_one_active_idx\s+ON public\.baby_illness_episodes \(baby_id\) WHERE ended_at IS NULL/);
  });

  it('mirrors the client enums in CHECK constraints', () => {
    for (const value of [
      ...quoted(EPISODE_CATEGORIES), ...quoted(HEALTH_SYMPTOMS), ...quoted(MEDICATION_KINDS),
      ...quoted(DOSE_UNITS), ...quoted(MEASUREMENT_SITES), ...quoted(CHECKUP_KEYS),
    ]) {
      expect(schema).toContain(value);
    }
    expect(schema).toContain('BETWEEN 34.0 AND 43.5');
  });

  it('registers deletion rules only when the deletion manifest exists', () => {
    expect(schema).toContain("to_regclass('deletion_private.rules') IS NOT NULL");
    for (const table of TABLES) expect(schema).toContain(`('public', '${table}', 'user_id', 'delete')`);
  });

  it('has a rollback that refuses to run while consent protection is registered', () => {
    expect(schemaRollback).toContain('Erst supabase/rollback/20270911000001');
    for (const table of TABLES) expect(schemaRollback).toContain(`DROP TABLE IF EXISTS public.${table}`);
  });
});

describe('baby health consent migration', () => {
  it('is a no-op without the consent schema and requires the tables', () => {
    expect(consent).toContain("to_regclass('consent_private.protected_tables') IS NULL");
    expect(consent).toContain('erst 20270911000000 einspielen');
  });

  it('adds the same restrictive policies and write trigger as the existing 44 tables', () => {
    expect(consent).toContain('INSERT INTO consent_private.protected_tables');
    expect(consent).toContain('CREATE POLICY data_consent_health ON public.%1$I AS RESTRICTIVE FOR ALL TO authenticated');
    expect(consent).toContain('CREATE POLICY data_consent_no_guest ON public.%1$I AS RESTRICTIVE FOR ALL TO anon');
    expect(consent).toContain('consent_private.row_allowed(to_jsonb(%1$I.*))');
    expect(consent).toContain('EXECUTE FUNCTION consent_private.guard_health_write()');
    // Unabhängig vom fast_*-Rückweg (20270903000000).
    expect(consent).not.toContain('fast_subjects');
  });

  it('replaces the fixed 44-table self-service check with a consistent count', () => {
    const guard = consent.slice(consent.indexOf('CREATE OR REPLACE FUNCTION consent_private.guard_self_service'));
    expect(guard).toContain('tables_count < 44');
    expect(guard).toContain("polname='data_consent_health' AND NOT polpermissive) <> tables_count");
    expect(guard).toContain("tgname='data_consent_health_write' AND tgenabled='O') <> tables_count");
    expect(guard).not.toMatch(/<>\s*44/);
    expect(consentRollback).toContain('(SELECT count(*) FROM consent_private.protected_tables)<>44');
  });
});

describe('baby health grants migration', () => {
  it('replaces Supabase default ALL grants with the minimal client rights', () => {
    expect(grants).toContain('REVOKE ALL ON public.%I FROM anon, authenticated');
    expect(grants).toContain('GRANT SELECT, INSERT, DELETE ON public.%I TO authenticated');
    expect(grants).toContain("NOT IN ('id', 'baby_id', 'user_id', 'created_at', 'updated_at')");
    expect(grants).not.toMatch(/GRANT[^;]*(TRUNCATE|ALL)[^;]*TO authenticated/);
    expect(grants).toMatch(/^BEGIN;/m);
    expect(grants).toMatch(/COMMIT;\s*$/);
  });
});
