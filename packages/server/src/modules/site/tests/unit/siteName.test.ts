import { describe, expect, it } from 'vite-plus/test';
import { ValidationError } from '../../../../shared/domain/errors/ValidationError.ts';
import * as v from 'valibot';
import { normalizeSiteName, siteNameSchema } from '../../domain/siteName.ts';

describe('normalizeSiteName（拠点名の業務ルール）', () => {
  it('前後の空白（全角を含む）を取り除く', () => {
    expect(normalizeSiteName('  中央競技場　')).toBe('中央競技場');
  });

  it('空・空白だけは、ValidationError', () => {
    expect(() => normalizeSiteName('')).toThrow(ValidationError);
    expect(() => normalizeSiteName(' 　 ')).toThrow(ValidationError);
  });

  it('100 文字まで。超えたら ValidationError', () => {
    expect(normalizeSiteName('あ'.repeat(100))).toHaveLength(100);
    expect(() => normalizeSiteName('あ'.repeat(101))).toThrow(ValidationError);
  });
});

describe('siteNameSchema（Valibot。domain の業務ルールの正本。外部ライブラリは、Valibot だけ）', () => {
  it('整えた名前を返し、ルール違反は、日本語のメッセージで報告する', () => {
    expect(v.parse(siteNameSchema, ' 中央競技場 ')).toBe('中央競技場');
    expect(v.safeParse(siteNameSchema, '').issues?.[0]?.message).toBe('拠点名は必須です');
    expect(v.safeParse(siteNameSchema, 'あ'.repeat(101)).issues?.[0]?.message).toBe(
      '拠点名は100文字以内にしてください',
    );
    expect(v.safeParse(siteNameSchema, 123).issues?.[0]?.message).toBe('拠点名は文字列で指定してください');
  });

  it('normalizeSiteName は、スキーマと同じ結果を、ValidationError で返す（メッセージも同じ）', () => {
    expect(() => normalizeSiteName('')).toThrow('拠点名は必須です');
  });
});
