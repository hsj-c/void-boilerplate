import { DomainError } from './DomainError.ts';

/** 値が、業務上の条件を満たさない（入力の形式の検証ではなく、domain のルール） */
export class ValidationError extends DomainError {}
