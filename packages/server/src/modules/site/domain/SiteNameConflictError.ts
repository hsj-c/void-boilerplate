import { ConflictError } from '../../../shared/domain/errors/ConflictError.ts';

/** 同じテナントに、同じ名前の拠点がすでにある */
export class SiteNameConflictError extends ConflictError {
  constructor(name: string) {
    super(`拠点名「${name}」は、すでに使われています`);
  }
}
