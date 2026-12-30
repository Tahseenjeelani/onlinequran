import {
  TEACHING_WINDOW_LABEL,
  getPakistanTimeParts,
  isWithinTeachingWindow,
} from './teachingSchedule';

// Pakistan is UTC+5 all year (no DST), so these UTC stamps are unambiguous.
const pkt = (isoUtc) => new Date(isoUtc);

describe('teaching schedule (Mon-Fri 11:00-18:00 PKT)', () => {
  test('labels the window', () => {
    expect(TEACHING_WINDOW_LABEL).toBe('Mon-Fri, 11:00-18:00 PKT');
  });

  test('converts any instant to Pakistan wall-clock time', () => {
    expect(getPakistanTimeParts(pkt('2026-12-28T06:30:00Z'))).toMatchObject({ weekday: 1, hour: 11, minute: 30 });
    expect(getPakistanTimeParts(pkt('2026-12-28T19:00:00Z'))).toMatchObject({ weekday: 2, hour: 0 }); // 00:00 Tue PKT
  });

  test('is open on weekdays between 11:00 and 18:00 PKT', () => {
    expect(isWithinTeachingWindow(pkt('2026-12-28T06:00:00Z'))).toBe(true); // Mon 11:00
    expect(isWithinTeachingWindow(pkt('2026-12-28T12:59:00Z'))).toBe(true); // Mon 17:59
    expect(isWithinTeachingWindow(pkt('2027-01-01T07:30:00Z'))).toBe(true); // Fri 12:30
  });

  test('is closed before 11:00, from 18:00 and at weekends', () => {
    expect(isWithinTeachingWindow(pkt('2026-12-28T05:59:00Z'))).toBe(false); // Mon 10:59
    expect(isWithinTeachingWindow(pkt('2026-12-28T13:00:00Z'))).toBe(false); // Mon 18:00
    expect(isWithinTeachingWindow(pkt('2026-12-27T02:00:00Z'))).toBe(false); // Sun 07:00
    expect(isWithinTeachingWindow(pkt('2026-12-26T08:00:00Z'))).toBe(false); // Sat 13:00
  });
});
