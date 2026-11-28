import { CalendarDate, fromDate, getDayOfWeek, parseDate, toCalendarDate } from '@internationalized/date';

/**
 * 日本（Asia/Tokyo）の日付の計算。**`@internationalized/date`**（I/O・フレームワークに依存しない、純粋なライブラリ）に任せる。
 * 日本に夏時間はなく、UTC+9 固定。返す日付は `CalendarDate`（React Aria の日付部品と、そのまま使える）。
 * 引数は、`{ year, month, day }` の形なら何でもよい（`CalendarDate` も、素のオブジェクトも）。
 */
export const TIME_ZONE = 'Asia/Tokyo';

/** 日本の日付（時刻を持たない）。`month` は 1〜12 */
export interface JstDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const toCalendar = (date: JstDate) => new CalendarDate(date.year, date.month, date.day);

/** 時刻（UTC で保存した `timestamptz`）を、日本の日付にする */
export function jstDateOf(instant: Date): CalendarDate {
  return toCalendarDate(fromDate(instant, TIME_ZONE));
}

/** 日本の日付の 0 時の時刻（その日の始まり）。日付の範囲検索の下限に使う */
export function jstStartOf(date: JstDate): Date {
  return toCalendar(date).toDate(TIME_ZONE);
}

/** 日付に、日数を足す（負も可。月・年をまたぐ） */
export function addDays(date: JstDate, days: number): CalendarDate {
  return toCalendar(date).add({ days });
}

/** 日付に、月数を足す（負も可）。存在しない日は、その月の末日に切り詰める（1/31 + 1 か月 = 2/28） */
export function addMonths(date: JstDate, months: number): CalendarDate {
  return toCalendar(date).add({ months });
}

/** 曜日（0 = 日曜 〜 6 = 土曜） */
export function dayOfWeek(date: JstDate): number {
  return getDayOfWeek(toCalendar(date), 'en-US');
}

/** `YYYY-MM-DD` */
export function formatJstDate(date: JstDate): string {
  return toCalendar(date).toString();
}

/** `YYYY-MM-DD` を、日付にする。形式違い・存在しない日付（2 月 30 日、うるう年でない年の 2 月 29 日など）は `RangeError` */
export function parseJstDate(text: string): CalendarDate {
  try {
    return parseDate(text); // ライブラリが、形式と、月ごとの日数（うるう年を含む）を検証する
  } catch {
    throw new RangeError(`日付は、存在する日付を YYYY-MM-DD で指定してください: ${text}`);
  }
}
