import * as v from 'valibot';
import { describe, expect, it } from 'vite-plus/test';
import { ValidationError } from '../../domain/errors/ValidationError.ts';
import { addYen, assertYen, yenSchema } from '../../domain/valueObjects/money.ts';

describe('money（Valibot。金額は、円の整数）', () => {
  it('整数の円だけ受け付ける（負の金額は、返金などのために許す）', () => {
    expect(assertYen(12000)).toBe(12000);
    expect(assertYen(-500)).toBe(-500);
    expect(() => assertYen(0.1)).toThrow(ValidationError);
    expect(() => assertYen(Number.NaN)).toThrow(ValidationError);
    expect(() => assertYen(Number.MAX_SAFE_INTEGER + 2)).toThrow(ValidationError);
  });

  it('エラーのメッセージは、日本語で、値を示す', () => {
    expect(() => assertYen(0.1)).toThrow('金額は整数（円）で指定してください: 0.1');
  });

  it('合計も整数（浮動小数点誤差が出ない）。途中の値が不正なら、ValidationError', () => {
    expect(addYen(8000, 3000, 500)).toBe(11500);
    expect(() => addYen(1, 0.5)).toThrow(ValidationError);
  });

  it('yenSchema は、そのまま Valibot のスキーマとして使える（他のスキーマに組み込める）', () => {
    expect(v.is(yenSchema, 100)).toBe(true);
    expect(v.is(yenSchema, 1.5)).toBe(false);
    expect(v.is(yenSchema, '100')).toBe(false);
  });
});
