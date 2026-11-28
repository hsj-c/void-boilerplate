/**
 * ドメインのエラーの基底。業務ルールの違反・見つからない・衝突など、**意味だけ**を持つ（HTTP のステータスを知らない）。
 * HTTP への変換は、presentation（`shared/presentation/errorHandler.ts`）だけが行う。
 */
export class DomainError extends Error {
  override get name(): string {
    return this.constructor.name;
  }
}
