/** Postgres のエラーコード: 一意制約の違反 */
const UNIQUE_VIOLATION = '23505';

/** 一意制約の違反か。Drizzle は、DB のエラーを `Failed query` でくるむので、`cause` も見る */
export function isUniqueViolation(error: unknown): boolean {
  const codeOf = (value: unknown) =>
    typeof value === 'object' && value !== null ? (value as { code?: unknown }).code : undefined;
  const cause = typeof error === 'object' && error !== null ? (error as { cause?: unknown }).cause : undefined;
  return codeOf(error) === UNIQUE_VIOLATION || codeOf(cause) === UNIQUE_VIOLATION;
}
