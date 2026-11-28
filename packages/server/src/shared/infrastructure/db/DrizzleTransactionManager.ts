import type { ITransactionManager } from '../../domain/ITransactionManager.ts';
import type { IDataAccessClientManager } from './IDataAccessClientManager.ts';
import { TransactionAlreadyActiveError } from './TransactionAlreadyActiveError.ts';

/** Drizzle の `db.transaction`（`void/db` の `db` でも、`drizzle-orm/node-postgres` でも満たす） */
export interface TransactionalDb<Tx> {
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}

/**
 * 書籍の `PrismaTransactionManager` の Drizzle 版。
 * `begin` が、`db.transaction` を張り、クライアントのマネージャに、トランザクション用のクライアントをセットしてから、
 * コールバックを実行する。リポジトリは `clientManager.getClient()` で、その `tx` を使う。終わると、元の `db` に戻す。
 *
 * 書籍からの変更は 3 つだけ:
 * - `setup`（任意）: トランザクションの開始直後に呼ぶ。RLS のテナントの設定（`setTenantByOrganization`）に使う。
 * - リセットを `finally` にした: コールバックが例外を投げても、クライアントを元に戻す。
 * - 入れ子・並行の `begin` は、`TransactionAlreadyActiveError` で禁止する（詰まる代わりに、その場で失敗させる）。
 *
 * **インスタンスは、リクエストごとに `new` する**（クラスの中身は、書籍のまま）。Workers は 1 つのアイソレートで複数のリクエストを
 * 並行して処理するので、共有（シングルトン）にすると、別のリクエストの `tx` を使ってしまう。
 */
export class DrizzleTransactionManager<C, Tx extends C> implements ITransactionManager {
  private active = false;

  constructor(
    private clientManager: IDataAccessClientManager<C>,
    private db: C & TransactionalDb<Tx>,
    private setup?: (tx: Tx) => Promise<void>,
  ) {}

  async begin<T>(callback: () => Promise<T>): Promise<T | undefined> {
    if (this.active) throw new TransactionAlreadyActiveError();
    this.active = true;
    try {
      return await this.db.transaction(async (transaction) => {
        this.clientManager.setClient(transaction);
        try {
          await this.setup?.(transaction);
          return await callback();
        } finally {
          // リセット
          this.clientManager.setClient(this.db);
        }
      });
    } finally {
      this.active = false;
    }
  }
}
