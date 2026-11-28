import { describe, expect, it } from 'vite-plus/test';
import { isUuid } from '../../domain/valueObjects/uuid.ts';

describe('isUuid（Valibot の uuid）', () => {
  it('UUID（v7 を含む任意のバージョン。大文字小文字を問わない）を受け付ける', () => {
    expect(isUuid('01890a5d-ac96-774b-bcce-b302099a8057')).toBe(true);
    expect(isUuid('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isUuid('01890A5D-AC96-774B-BCCE-B302099A8057')).toBe(true);
  });

  it('UUID でないものを拒否する（SQL の断片・ULID・短い文字列）', () => {
    for (const value of [
      "x'; drop table notes; --",
      '01ARZ3NDEKTSV4RRFFQ69G5FAV',
      '1234',
      '',
      '11111111-1111-4111-8111-11111111111',
    ]) {
      expect(isUuid(value), value).toBe(false);
    }
  });
});
