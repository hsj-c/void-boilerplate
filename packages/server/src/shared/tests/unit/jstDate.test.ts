import fc from 'fast-check';
import { describe, expect, it } from 'vite-plus/test';
import {
  addDays,
  addMonths,
  dayOfWeek,
  formatJstDate,
  jstDateOf,
  jstStartOf,
  parseJstDate,
} from '../../domain/valueObjects/jstDate.ts';

const date = (year: number, month: number, day: number) => ({ year, month, day });

describe('jstDateOf（UTC の時刻 → 日本の日付）', () => {
  it('UTC 15:00 を境に、日本では翌日になる', () => {
    expect(formatJstDate(jstDateOf(new Date('2026-03-31T14:59:59.999Z')))).toBe('2026-03-31');
    expect(formatJstDate(jstDateOf(new Date('2026-03-31T15:00:00.000Z')))).toBe('2026-04-01');
  });

  it('年またぎ・うるう日も日本の暦で数える', () => {
    expect(formatJstDate(jstDateOf(new Date('2025-12-31T15:00:00Z')))).toBe('2026-01-01');
    expect(formatJstDate(jstDateOf(new Date('2028-02-28T15:00:00Z')))).toBe('2028-02-29');
  });
});

describe('jstStartOf（日本の日付 → その日の 0 時の時刻）', () => {
  it('日本の 0 時は、前日の UTC 15:00', () => {
    expect(jstStartOf(date(2026, 4, 1)).toISOString()).toBe('2026-03-31T15:00:00.000Z');
  });
});

describe('addDays', () => {
  it('月・年をまたいで足し引きできる（うるう年を含む）', () => {
    expect(formatJstDate(addDays(date(2026, 1, 31), 1))).toBe('2026-02-01');
    expect(formatJstDate(addDays(date(2028, 2, 28), 1))).toBe('2028-02-29');
    expect(formatJstDate(addDays(date(2027, 2, 28), 1))).toBe('2027-03-01');
    expect(formatJstDate(addDays(date(2026, 12, 31), 1))).toBe('2027-01-01');
    expect(formatJstDate(addDays(date(2026, 1, 1), -1))).toBe('2025-12-31');
  });
});

describe('addMonths（月の加算。月末は、その月の末日に切り詰める）', () => {
  it('月・年をまたいで加算できる。存在しない日は、その月の末日になる', () => {
    expect(formatJstDate(addMonths(date(2026, 1, 15), 1))).toBe('2026-02-15');
    expect(formatJstDate(addMonths(date(2026, 1, 31), 1))).toBe('2026-02-28');
    expect(formatJstDate(addMonths(date(2028, 1, 31), 1))).toBe('2028-02-29');
    expect(formatJstDate(addMonths(date(2026, 11, 30), 3))).toBe('2027-02-28');
    expect(formatJstDate(addMonths(date(2026, 3, 31), -1))).toBe('2026-02-28');
  });
});

describe('dayOfWeek（曜日。0 = 日曜 〜 6 = 土曜）', () => {
  it('日本の暦での曜日を返す', () => {
    expect(dayOfWeek(date(2026, 11, 28))).toBe(6); // 土曜
    expect(dayOfWeek(date(2026, 11, 29))).toBe(0); // 日曜
    expect(dayOfWeek(date(2026, 11, 30))).toBe(1); // 月曜
  });
});

describe('formatJstDate / parseJstDate', () => {
  it('YYYY-MM-DD で、往復できる', () => {
    expect(formatJstDate(date(2026, 4, 1))).toBe('2026-04-01');
    expect(formatJstDate(parseJstDate('2026-04-01'))).toBe('2026-04-01');
  });

  it('存在しない日付・形式違いを拒否する', () => {
    for (const text of ['2026-02-30', '2027-02-29', '2026-13-01', '2026-00-10', '2026-4-1', '20260401', 'x']) {
      expect(() => parseJstDate(text), text).toThrow(RangeError);
    }
  });

  it('うるう年の 2 月 29 日は、受け付ける', () => {
    expect(formatJstDate(parseJstDate('2028-02-29'))).toBe('2028-02-29');
  });
});

describe('日付境界の性質', () => {
  it('どの時刻も、その日の 0 時以上で、翌日の 0 時より前になる', () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date('2100-01-01T00:00:00Z'), noInvalidDate: true }),
        (instant) => {
          const day = jstDateOf(instant);

          expect(jstStartOf(day).getTime()).toBeLessThanOrEqual(instant.getTime());
          expect(instant.getTime()).toBeLessThan(jstStartOf(addDays(day, 1)).getTime());
        },
      ),
    );
  });

  it('日付 → 0 時 → 日付 で、元に戻る', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 36500 }), (offset) => {
        const day = addDays(date(2000, 1, 1), offset);

        expect(formatJstDate(jstDateOf(jstStartOf(day)))).toBe(formatJstDate(day));
        expect(formatJstDate(parseJstDate(formatJstDate(day)))).toBe(formatJstDate(day));
      }),
    );
  });
});
