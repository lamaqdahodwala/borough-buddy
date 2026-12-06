import {
  addDaysToDateKey,
  formatMeetupDay,
  formatMeetupRange,
  formatMeetupTime,
  nextWeekdayDateKey,
  pilotDateKey,
  pilotLocalToUtcIso,
  weekdayOfDateKey,
} from '@/utils/dates';
import { hashId, sanitizeLogFields } from '@/utils/logger';

describe('dates (America/New_York)', () => {
  it('uses the New York calendar day, not UTC', () => {
    // 02:00 UTC on Dec 6 is still Dec 5 in New York.
    expect(pilotDateKey(new Date('2026-12-06T02:00:00Z'))).toBe('2026-12-05');
  });

  it('converts New York wall-clock time to UTC across DST', () => {
    expect(pilotLocalToUtcIso('2026-12-13', '10:00')).toBe('2026-12-13T15:00:00.000Z');
    expect(pilotLocalToUtcIso('2026-07-12', '10:00')).toBe('2026-07-12T14:00:00.000Z');
  });

  it('adds calendar days across month boundaries', () => {
    expect(addDaysToDateKey('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDaysToDateKey('2026-12-05', -8)).toBe('2026-11-27');
  });

  it('finds the next given weekday on or after a minimum lead time', () => {
    // 2026-12-05 is a Saturday.
    expect(weekdayOfDateKey('2026-12-05')).toBe(6);
    expect(nextWeekdayDateKey('2026-12-05', 6)).toBe('2026-12-05');
    expect(nextWeekdayDateKey('2026-12-05', 6, 1)).toBe('2026-12-12');
    expect(nextWeekdayDateKey('2026-12-05', 0, 2)).toBe('2026-12-13');
    expect(nextWeekdayDateKey('2026-12-30', 0)).toBe('2027-01-03');
  });

  it('formats meetup times in New York time', () => {
    expect(formatMeetupDay('2026-12-13T15:00:00Z')).toBe('Sun, Dec 13');
    expect(formatMeetupTime('2026-12-13T23:30:00Z')).toBe('6:30 PM');
    expect(formatMeetupRange('2026-12-13T15:00:00Z', '2026-12-13T16:30:00Z')).toBe(
      'Sun, Dec 13 · 10:00 – 11:30 AM',
    );
    expect(formatMeetupRange('2026-12-13T16:30:00Z', '2026-12-13T18:00:00Z')).toBe(
      'Sun, Dec 13 · 11:30 AM – 1:00 PM',
    );
  });
});

describe('logger', () => {
  it('redacts PII, location, schedule and auth fields', () => {
    const out = sanitizeLogFields({
      email: 'maya@example.com',
      firstName: 'Maya',
      area: 'alphabet_city',
      availability: [{ day: 'sat' }],
      accessToken: 'secret',
      homeLat: 40.72,
      feedbackComment: 'great',
      ageBand: '22-35',
    });
    expect(Object.values(out).every((v) => v === '[redacted]')).toBe(true);
  });

  it('keeps safe fields, hashes user ids and hides nested objects', () => {
    const out = sanitizeLogFields({
      meetupId: 'mtg_1',
      message: 'ok',
      page: 2,
      userId: 'usr_maya',
      payload: { firstName: 'Maya' },
    });
    expect(out).toEqual({
      meetupId: 'mtg_1',
      message: 'ok',
      page: 2,
      userId: hashId('usr_maya'),
      payload: '[object]',
    });
    expect(out.userId).not.toContain('maya');
  });
});
