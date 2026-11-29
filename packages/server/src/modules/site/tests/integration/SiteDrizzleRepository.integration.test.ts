import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { DrizzleClientManager } from '../../../../shared/infrastructure/db/DrizzleClientManager.ts';
import { DrizzleTransactionManager } from '../../../../shared/infrastructure/db/DrizzleTransactionManager.ts';
import { setTenantByOrganization } from '../../../../shared/infrastructure/db/tenantSession.ts';
import { createTestDatabase, type TestDatabase } from '../../../../shared/tests/helpers/testDatabase.ts';
import { SiteNameConflictError } from '../../domain/SiteNameConflictError.ts';
import { SiteDrizzleRepository } from '../../infrastructure/persistence/SiteDrizzleRepository.ts';

const ORG_A = 'org_site_a';
const ORG_B = 'org_site_b';

let database: TestDatabase;
let pool: pg.Pool;
let db: NodePgDatabase;
let tenantA: string;

type Tx = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];
type Client = NodePgDatabase | Tx;

/** 1 リクエスト分の組み立て（ミドルウェアが、リクエストごとに行う） */
const request = (organizationId: string) => {
  const clientManager = new DrizzleClientManager<Client>(db);
  const transactionManager = new DrizzleTransactionManager<Client, Tx>(clientManager, db, async (tx) => {
    await setTenantByOrganization(tx, organizationId);
  });
  return { transactionManager, sites: new SiteDrizzleRepository(clientManager) };
};

beforeAll(async () => {
  database = await createTestDatabase('site');
  tenantA = await database.insertTenant('クラブ A', ORG_A);
  await database.insertTenant('クラブ B', ORG_B);
  pool = new pg.Pool({ connectionString: database.appUrl, max: 1 });
  db = drizzle(pool);
});

afterAll(async () => {
  await pool?.end();
  await database?.close();
});

describe('SiteDrizzleRepository（実 Postgres・アプリ用ロール・RLS）', () => {
  it('save は、id（DB が採番する UUID v7）と名前を返す。tenant_id は、トランザクションのテナントが入る（domain は、テナントを知らない）', async () => {
    const { transactionManager, sites } = request(ORG_A);

    const saved = await transactionManager.begin(() => sites.save({ name: '中央競技場' }));

    expect(saved).toEqual({ id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/), name: '中央競技場' });
    const row = await database.admin.query('select tenant_id from site where id = $1', [saved?.id]);
    expect(row.rows[0]?.tenant_id).toBe(tenantA);
  });

  it('findAll は、自分のテナントの拠点だけを、名前の順に返す（他のテナントは見えない）', async () => {
    const b = request(ORG_B); // リクエストごとに 1 組（transactionManager と、そのリポジトリは、同じ ClientManager を共有する）
    await b.transactionManager.begin(() => b.sites.save({ name: 'B の拠点' }));
    const a = request(ORG_A);
    await a.transactionManager.begin(() => a.sites.save({ name: '市民体育館' }));

    const found = await a.transactionManager.begin(() => a.sites.findAll());

    expect(found?.map((s) => s.name)).toEqual(['中央競技場', '市民体育館'].sort());
  });

  it('同じテナントで、同じ名前は、SiteNameConflictError（DB の一意制約を、ドメインのエラーにする）', async () => {
    const { transactionManager, sites } = request(ORG_A);

    await expect(transactionManager.begin(() => sites.save({ name: '中央競技場' }))).rejects.toThrow(
      SiteNameConflictError,
    );
  });

  it('別のテナントなら、同じ名前を使える', async () => {
    const { transactionManager, sites } = request(ORG_B);

    const saved = await transactionManager.begin(() => sites.save({ name: '中央競技場' }));

    expect(saved?.name).toBe('中央競技場');
  });

  it('begin の外では、テナントがないので、何も読めない（安全側）', async () => {
    const { sites } = request(ORG_A);

    await expect(sites.findAll()).rejects.toThrow();
  });
});
