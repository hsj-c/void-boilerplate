import { DomainError } from './DomainError.ts';

/** 対象が見つからない（範囲外のリソースを含む。存在を漏らさない） */
export class NotFoundError extends DomainError {
  constructor(target: string) {
    super(`${target}が見つかりません`);
  }
}
