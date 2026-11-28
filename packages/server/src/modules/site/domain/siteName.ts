import * as v from 'valibot';
import { ValidationError } from '../../../shared/domain/errors/ValidationError.ts';

const MAX_LENGTH = 100;

/**
 * 拠点名の業務ルール（**ルールの正本**。Valibot）: 前後の空白（全角を含む）を取り除き、空でなく、100 文字以内。
 * HTTP を通らない経路（Queue・Cron・別のユースケース）でも守るため、domain に置く。presentation は、形式（文字列であること）だけを検証する。
 */
export const siteNameSchema = v.pipe(
  v.string('拠点名は文字列で指定してください'),
  v.trim(),
  v.minLength(1, '拠点名は必須です'),
  v.check((name) => Array.from(name).length <= MAX_LENGTH, `拠点名は${MAX_LENGTH}文字以内にしてください`),
);

/** 拠点名を整える。ルール違反は `ValidationError`（HTTP を知らない。presentation が 400 に変換する） */
export function normalizeSiteName(raw: string): string {
  const result = v.safeParse(siteNameSchema, raw);
  if (!result.success) throw new ValidationError(result.issues[0]?.message ?? '拠点名が正しくありません');
  return result.output;
}
