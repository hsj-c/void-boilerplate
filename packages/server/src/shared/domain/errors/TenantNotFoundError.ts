import { DomainError } from './DomainError.ts';

/** 組織 ID に対応するテナントがない。`begin` のコールバックは呼ばれない */
export class TenantNotFoundError extends DomainError {
  constructor() {
    super('tenant not found');
  }
}
