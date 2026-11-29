import * as v from 'valibot';
import { ValidationError } from '../errors/ValidationError.ts';

/** 金額は円の整数。浮動小数点は使わない（CLAUDE.md のデータ規約）。負の金額（返金・取消）は許す */
export const yenSchema = v.pipe(v.number(), v.safeInteger(), v.brand('Yen'));
export type Yen = v.InferOutput<typeof yenSchema>;

export function assertYen(value: number): Yen {
  const result = v.safeParse(yenSchema, value);
  if (!result.success) throw new ValidationError(`金額は整数（円）で指定してください: ${value}`);
  return result.output;
}

export function addYen(...values: number[]): Yen {
  return assertYen(values.reduce((sum, value) => sum + assertYen(value), 0));
}
