import { ConflictError } from '../domain/errors/ConflictError.ts';
import { DomainError } from '../domain/errors/DomainError.ts';
import { NotFoundError } from '../domain/errors/NotFoundError.ts';
import { TenantNotFoundError } from '../domain/errors/TenantNotFoundError.ts';
import { ValidationError } from '../domain/errors/ValidationError.ts';

export interface ErrorResponse {
  status: number;
  body: { error: string; message: string };
}

/**
 * エラー → HTTP の応答（ステータスと本文）。**HTTP を知るのは presentation だけ**（domain・application は、HTTP を一切意識しない）。
 * 想定外のエラー（DomainError でない）は、内部のメッセージを出さずに 500。
 */
export function toErrorResponse(error: unknown): ErrorResponse {
  if (error instanceof DomainError) {
    return { status: statusOf(error), body: { error: error.name, message: error.message } };
  }
  return { status: 500, body: { error: 'InternalError', message: 'サーバーでエラーが発生しました' } };
}

function statusOf(error: DomainError): number {
  if (error instanceof NotFoundError) return 404;
  if (error instanceof ConflictError) return 409;
  if (error instanceof ValidationError) return 400;
  if (error instanceof TenantNotFoundError) return 403;
  return 400;
}
