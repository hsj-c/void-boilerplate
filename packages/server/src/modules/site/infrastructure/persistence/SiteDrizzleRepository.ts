import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { isUniqueViolation } from '../../../../shared/infrastructure/db/pgErrors.ts';
import { site } from '../../../../shared/infrastructure/db/schema/tenant';
import type { ISiteRepository } from '../../domain/ISiteRepository.ts';
import type { NewSite, Site } from '../../domain/Site.ts';
import { SiteNameConflictError } from '../../domain/SiteNameConflictError.ts';

/** リポジトリが使うクライアント（`db` でも `tx` でも満たす） */
export type SiteClient = Pick<PgDatabase<PgQueryResultHKT>, 'select' | 'insert'>;

/**
 * 拠点のリポジトリ（Drizzle 実装）。`ClientManager` をコンストラクタで受け取り、各メソッドの冒頭で、その時点のクライアントを取る
 * （`begin` の中なら、トランザクション用の `tx`）。
 * `tenant_id` は、トランザクションに設定されたテナント（`app.tenant_id`）を入れる（domain は、テナントを知らない。RLS が、一致を強制する）。
 */
export class SiteDrizzleRepository implements ISiteRepository {
  constructor(private clientManager: { getClient(): SiteClient }) {}

  async findAll(): Promise<Site[]> {
    const client = this.clientManager.getClient();
    const rows = await client.select({ id: site.id, name: site.name }).from(site).orderBy(site.name);
    return rows;
  }

  async save(newSite: NewSite): Promise<Site> {
    const client = this.clientManager.getClient();
    try {
      const [row] = await client
        .insert(site)
        .values({ tenantId: sql`current_setting('app.tenant_id')::uuid`, name: newSite.name })
        .returning({ id: site.id, name: site.name });
      if (!row) throw new Error('拠点を保存できませんでした');
      return row;
    } catch (error) {
      if (isUniqueViolation(error)) throw new SiteNameConflictError(newSite.name);
      throw error;
    }
  }
}
