import { describe, expect, it } from 'vite-plus/test';
import { ConflictError } from '../../domain/errors/ConflictError.ts';
import { DomainError } from '../../domain/errors/DomainError.ts';
import { NotFoundError } from '../../domain/errors/NotFoundError.ts';
import { TenantNotFoundError } from '../../domain/errors/TenantNotFoundError.ts';
import { ValidationError } from '../../domain/errors/ValidationError.ts';

describe('ドメインエラー（HTTP を知らない。意味だけを持つ）', () => {
  it('すべて DomainError を継承し、名前とメッセージを持つ', () => {
    const errors = [
      new NotFoundError('拠点'),
      new ConflictError('拠点名が重複しています'),
      new ValidationError('名前は必須です'),
      new TenantNotFoundError(),
    ];

    for (const error of errors) {
      expect(error).toBeInstanceOf(DomainError);
      expect(error).toBeInstanceOf(Error);
      expect(error.message.length).toBeGreaterThan(0);
    }
    expect(errors.map((e) => e.name)).toEqual([
      'NotFoundError',
      'ConflictError',
      'ValidationError',
      'TenantNotFoundError',
    ]);
  });

  it('NotFoundError は、何が見つからないかをメッセージにする', () => {
    expect(new NotFoundError('拠点').message).toBe('拠点が見つかりません');
  });
});
