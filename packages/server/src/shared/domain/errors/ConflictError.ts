import { DomainError } from './DomainError.ts';

/** 現在の状態と衝突している（一意制約・二重登録・状態遷移の不正など） */
export class ConflictError extends DomainError {}
