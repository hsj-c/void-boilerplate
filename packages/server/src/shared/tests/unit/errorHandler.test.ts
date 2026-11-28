import { describe, expect, it } from 'vite-plus/test';
import { ConflictError } from '../../domain/errors/ConflictError.ts';
import { DomainError } from '../../domain/errors/DomainError.ts';
import { NotFoundError } from '../../domain/errors/NotFoundError.ts';
import { TenantNotFoundError } from '../../domain/errors/TenantNotFoundError.ts';
import { ValidationError } from '../../domain/errors/ValidationError.ts';
import { toErrorResponse } from '../../presentation/errorHandler.ts';

describe('toErrorResponse（DomainError → HTTP のステータス。presentation だけが HTTP を知る）', () => {
  it('意味ごとに、ステータスを決める', () => {
    expect(toErrorResponse(new NotFoundError('拠点'))).toEqual({
      status: 404,
      body: { error: 'NotFoundError', message: '拠点が見つかりません' },
    });
    expect(toErrorResponse(new ConflictError('拠点名が重複しています')).status).toBe(409);
    expect(toErrorResponse(new ValidationError('名前は必須です')).status).toBe(400);
    expect(toErrorResponse(new TenantNotFoundError()).status).toBe(403);
  });

  it('それ以外のドメインエラーは、400（業務ルール違反）', () => {
    class Custom extends DomainError {}

    expect(toErrorResponse(new Custom('ルール違反')).status).toBe(400);
  });

  it('想定外のエラー（DomainError でない）は、500。内部のメッセージを、応答に出さない', () => {
    const response = toErrorResponse(new Error('connection to db-internal.example failed'));

    expect(response).toEqual({
      status: 500,
      body: { error: 'InternalError', message: 'サーバーでエラーが発生しました' },
    });
    expect(JSON.stringify(response)).not.toContain('db-internal');
    expect(toErrorResponse('文字列を投げた').status).toBe(500);
  });
});
