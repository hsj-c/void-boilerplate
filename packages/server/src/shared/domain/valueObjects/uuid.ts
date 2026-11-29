import * as v from 'valibot';

/** UUID（v7 を含む任意のバージョン）。`tenant_id` などの検証に使う。採番は DB（`uuidv7()`）が行う */
export const uuidSchema = v.pipe(v.string(), v.uuid('UUID 形式ではありません'));

export function isUuid(value: string): boolean {
  return v.is(uuidSchema, value);
}
