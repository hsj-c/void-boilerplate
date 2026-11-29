import { TenantNotFoundError } from '@club/server/shared/domain/errors/TenantNotFoundError';
import type { ITransactionManager } from '@club/server/shared/domain/ITransactionManager';
import { DrizzleClientManager } from '@club/server/shared/infrastructure/db/DrizzleClientManager';
import { DrizzleTransactionManager } from '@club/server/shared/infrastructure/db/DrizzleTransactionManager';
import { setTenantByOrganization } from '@club/server/shared/infrastructure/db/tenantSession';
import { defineMiddleware } from 'void';
import type { db as voidDb } from 'void/db';
import { isTenantScopedPath } from './tenantPaths';

type Db = typeof voidDb;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** リポジトリが使うクライアント（トランザクションの外では `db`、`begin` の中では `tx`） */
type Client = Db | Tx;

declare module 'void' {
  interface CloudContextVariables {
    /** ユースケースが使う。`begin` のコールバックの中で、リポジトリを呼ぶ */
    transactionManager: ITransactionManager;
    /** リポジトリのコンストラクタに渡す。`getClient()` が、その時点のクライアント（`begin` の中なら `tx`）を返す */
    clientManager: DrizzleClientManager<Client>;
  }
}

/**
 * テナントミドルウェア: リクエストごとに、`DrizzleClientManager` と `DrizzleTransactionManager` を `new` して、コンテキストに置く。
 * - **リクエストごとに作る**（共有しない）。Workers は 1 つのアイソレートで複数のリクエストを並行して処理するので、
 *   シングルトンに「いまのトランザクション」を持たせると、別のリクエストの `tx` を使ってしまう。
 * - トランザクションは、ユースケースが `transactionManager.begin(...)` で張る（書籍の方式）。`begin` の冒頭で、組織からテナントを
 *   引いて RLS に設定する（`setup`）。見つからなければ `TenantNotFoundError`。Hono はハンドラの例外を握りつぶして 500 にするので、
 *   `next()` の後に `c.error` を見て、403 に変える。
 * - **`begin` の外のクエリは、テナントがないので、RLS で失敗する**（安全側）。読み取りも `begin` の中で行う。
 * - 組織が決まらなければ 401（認証はフェーズ 3）。対象外のパス（認証・Webhook・ヘルスチェック）は、何もしない。
 */
export function createTenantMiddleware(deps: { db: Db; getOrganizationId: () => string | null }) {
  return defineMiddleware(async (c, next) => {
    if (!isTenantScopedPath(c.req.path)) return next();

    const organizationId = deps.getOrganizationId();
    if (!organizationId) return c.json({ error: 'unauthorized' }, 401);

    const clientManager = new DrizzleClientManager<Client>(deps.db);
    const transactionManager = new DrizzleTransactionManager<Client, Tx>(clientManager, deps.db, async (tx) => {
      await setTenantByOrganization(tx, organizationId);
    });
    c.set('transactionManager', transactionManager);
    c.set('clientManager', clientManager);

    await next();

    if (c.error instanceof TenantNotFoundError) return c.json({ error: 'tenant_not_found' }, 403);
  });
}
