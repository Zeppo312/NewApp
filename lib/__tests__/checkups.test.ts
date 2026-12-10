import {
  addOffset,
  CHECKUP_DEFINITIONS,
  computeCheckupSchedule,
  getCheckupStatus,
  getNextCheckup,
  mapCheckupRow,
  parseDateOnly,
  suggestCheckupAppointment,
  toDateOnly,
  type CheckupRecord,
} from '../checkups';

const at = (iso: string) => new Date(`${iso}T09:00:00`);
const byKey = (schedule: ReturnType<typeof computeCheckupSchedule>, key: string) =>
  schedule.find((item) => item.definition.key === key)!;

describe('addOffset', () => {
  it('adds calendar months and clamps to the end of the month', () => {
    expect(toDateOnly(addOffset(parseDateOnly('2026-01-31')!, { months: 1 }))).toBe('2026-02-28');
    expect(toDateOnly(addOffset(parseDateOnly('2028-01-31')!, { months: 1 }))).toBe('2028-02-29');
    expect(toDateOnly(addOffset(parseDateOnly('2026-11-15')!, { months: 3 }))).toBe('2027-02-15');
    expect(toDateOnly(addOffset(parseDateOnly('2026-03-01')!, { months: 4, days: 15 }))).toBe('2026-07-16');
  });

  it('adds days across month boundaries', () => {
    expect(toDateOnly(addOffset(parseDateOnly('2026-12-25')!, { days: 10 }))).toBe('2027-01-04');
  });
});

describe('computeCheckupSchedule', () => {
  it('returns nothing without a valid birth date', () => {
    expect(computeCheckupSchedule(null, [])).toEqual([]);
    expect(computeCheckupSchedule('kaputt', [])).toEqual([]);
  });

  it('computes the U1–U9 windows (incl. U7a) from the birth date', () => {
    const schedule = computeCheckupSchedule('2026-01-15', [], at('2026-01-15'));
    expect(schedule.map((item) => item.definition.label)).toEqual(['U1', 'U2', 'U3', 'U4', 'U5', 'U6', 'U7', 'U7a', 'U8', 'U9']);
    expect(byKey(schedule, 'u2')).toMatchObject({ windowStart: '2026-01-18', windowEnd: '2026-01-25', toleranceEnd: '2026-01-29' });
    expect(byKey(schedule, 'u3')).toMatchObject({ windowStart: '2026-02-12', windowEnd: '2026-02-19' });
    expect(byKey(schedule, 'u4')).toMatchObject({ windowStart: '2026-04-15', windowEnd: '2026-05-15', toleranceEnd: '2026-05-30' });
    expect(byKey(schedule, 'u6')).toMatchObject({ windowStart: '2026-11-15', windowEnd: '2027-01-15' });
    expect(byKey(schedule, 'u9')).toMatchObject({ windowStart: '2031-01-15', windowEnd: '2031-05-15', toleranceEnd: '2031-07-15' });
  });

  it('includes the optional J1 only on request', () => {
    expect(computeCheckupSchedule('2026-01-15', []).some((item) => item.definition.key === 'j1')).toBe(false);
    const withJ1 = computeCheckupSchedule('2026-01-15', [], at('2026-01-15'), { includeOptional: true });
    expect(byKey(withJ1, 'j1')).toMatchObject({ windowStart: '2038-01-15', windowEnd: '2040-01-15' });
  });

  it('derives statuses: done, due, upcoming, overdue, missed', () => {
    const records: CheckupRecord[] = [{ id: 'r1', babyId: 'b', key: 'u1', completedOn: '2026-01-15', notes: null }];
    const schedule = computeCheckupSchedule('2026-01-15', records, at('2026-05-20'));
    expect(byKey(schedule, 'u1').status).toBe('done');
    expect(byKey(schedule, 'u2').status).toBe('missed');
    expect(byKey(schedule, 'u4').status).toBe('overdue');
    expect(byKey(schedule, 'u5').status).toBe('upcoming');
    // Verpasste U2 wird übersprungen, die überfällige U4 kommt zuerst.
    expect(getNextCheckup(schedule)?.definition.key).toBe('u4');

    const due = computeCheckupSchedule('2026-01-15', [], at('2026-04-20'));
    expect(byKey(due, 'u4').status).toBe('due');
    expect(getNextCheckup(due)?.definition.key).toBe('u4');
  });

  it('treats the window and tolerance boundaries as inclusive', () => {
    const item = { windowStart: '2026-04-15', windowEnd: '2026-05-15', toleranceEnd: '2026-05-30' };
    expect(getCheckupStatus(item, null, '2026-04-14')).toBe('upcoming');
    expect(getCheckupStatus(item, null, '2026-04-15')).toBe('due');
    expect(getCheckupStatus(item, null, '2026-05-15')).toBe('due');
    expect(getCheckupStatus(item, null, '2026-05-30')).toBe('overdue');
    expect(getCheckupStatus(item, null, '2026-05-31')).toBe('missed');
    expect(getCheckupStatus(item, { id: 'x', babyId: 'b', key: 'u4', completedOn: null, notes: 'Notiz' }, '2026-04-20')).toBe('due');
  });

  it('keeps every definition ordered with windows inside their tolerance', () => {
    const schedule = computeCheckupSchedule('2025-08-31', [], at('2025-08-31'), { includeOptional: true });
    expect(schedule).toHaveLength(CHECKUP_DEFINITIONS.length);
    for (const item of schedule) {
      expect(item.toleranceStart <= item.windowStart).toBe(true);
      expect(item.windowStart <= item.windowEnd).toBe(true);
      expect(item.windowEnd <= item.toleranceEnd).toBe(true);
    }
  });
});

describe('mapCheckupRow', () => {
  it('maps valid rows and rejects unknown keys', () => {
    expect(mapCheckupRow({ id: 1, baby_id: 'b', checkup_key: 'u7a', completed_on: '2029-11-20', notes: 'ok' }))
      .toMatchObject({ id: '1', key: 'u7a', completedOn: '2029-11-20', notes: 'ok' });
    expect(mapCheckupRow({ id: 1, baby_id: 'b', checkup_key: 'u10' })).toBeNull();
  });
});

describe('suggestCheckupAppointment', () => {
  const schedule = computeCheckupSchedule('2026-01-15', [], at('2026-01-15'));

  it('uses the window start at 10:00, moved off weekends', () => {
    // 15.04.2026 ist ein Mittwoch.
    const u4 = suggestCheckupAppointment(byKey(schedule, 'u4'), at('2026-02-01'));
    expect(toDateOnly(u4)).toBe('2026-04-15');
    expect(u4.getHours()).toBe(10);
    // 15.11.2026 ist ein Sonntag -> Montag.
    expect(toDateOnly(suggestCheckupAppointment(byKey(schedule, 'u6'), at('2026-02-01')))).toBe('2026-11-16');
  });

  it('suggests the next weekday when the window is already open', () => {
    // Freitag, 24.04.2026 -> Montag, 27.04.2026.
    expect(toDateOnly(suggestCheckupAppointment(byKey(schedule, 'u4'), at('2026-04-24')))).toBe('2026-04-27');
  });
});
