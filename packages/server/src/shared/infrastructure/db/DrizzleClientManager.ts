import type { IDataAccessClientManager } from './IDataAccessClientManager.ts';

/**
 * 書籍の `PrismaClientManager` の Drizzle 版。`C` は、`db | tx`（Drizzle の db と、トランザクションの `tx`）。
 * 初期値は、渡した `db`（書籍では、共有の `prisma`）。リポジトリが `getClient()` で、その時点のクライアントを取る。
 */
export class DrizzleClientManager<C> implements IDataAccessClientManager<C> {
  private client: C;

  constructor(db: C) {
    this.client = db;
  }

  setClient(client: C): void {
    this.client = client;
  }

  getClient(): C {
    return this.client;
  }
}
