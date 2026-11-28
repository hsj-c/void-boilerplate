import { sql, type SQL } from 'drizzle-orm';
import { TenantNotFoundError } from '../../domain/errors/TenantNotFoundError.ts';

/** Drizzle のトランザクション（`tx`）から必要な部分だけ */
export interface TenantExecutor {
  execute(query: SQL): PromiseLike<{ rows: readonly unknown[] }>;
}

/**
 * 組織 ID（Better Auth）からテナントを引き、トランザクションに設定する（RLS）。`DrizzleTransactionManager` の `setup` に渡す。
 * 引き当てと `set_config('app.tenant_id', …, true)` は 1 つの文（`tenant_id_for_organization`: SECURITY DEFINER）。
 * トランザクション終了で、設定は消える（`SET LOCAL` 相当）。見つからなければ `TenantNotFoundError`。引いた `tenant_id` を返す。
 */
export async function setTenantByOrganization(tx: TenantExecutor, organizationId: string): Promise<string> {
  const res = await tx.execute(
    sql`select set_config('app.tenant_id', coalesce(tenant_id_for_organization(${organizationId})::text, ''), true) as tenant_id`,
  );
  const tenantId = (res.rows[0] as { tenant_id?: string } | undefined)?.tenant_id;
  if (!tenantId) throw new TenantNotFoundError();
  return tenantId;
}
