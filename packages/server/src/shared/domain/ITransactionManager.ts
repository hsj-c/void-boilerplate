/**
 * トランザクション管理（アプリケーション層が依存する抽象）。実装は `shared/infrastructure/db`（Drizzle）。
 * 書籍「DDD ハンズオン」のトランザクション管理の方式。
 * ユースケースは、`begin` のコールバックの中で、リポジトリを呼ぶだけ。`tx`・Drizzle・RLS のテナント設定を知らない。
 * リポジトリは、その時点のクライアントを、クライアントのマネージャ（`shared/infrastructure/db`）から取る。
 */
export interface ITransactionManager {
  begin<T>(callback: () => Promise<T>): Promise<T | undefined>;
}
