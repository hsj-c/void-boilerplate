import type { ITransactionManager } from '../../domain/ITransactionManager.ts';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { TenantNotFoundError } from '../../domain/errors/TenantNotFoundError.ts';
import { SiteDrizzleRepository } from '../../../modules/site/infrastructure/persistence/SiteDrizzleRepository.ts';
import { DrizzleClientManager } from '../../infrastructure/db/DrizzleClientManager.ts';
import { DrizzleTransactionManager } from '../../infrastructure/db/DrizzleTransactionManager.ts';
import type { IDataAccessClientManager } from '../../infrastructure/db/IDataAccessClientManager.ts';
import { setTenantByOrganization } from '../../infrastructure/db/tenantSession.ts';
import { TransactionAlreadyActiveError } from '../../infrastructure/db/TransactionAlreadyActiveError.ts';

// 実際のマイグレーションを適用した一時データベースに、アプリ用ロール（RLS を強制）で接続して検証する。
const MIGRATIONS = path.resolve(import.meta.dirname, '../../../../../../apps/admin/db/migrations');
const BASE = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:54329/club';
const dbName = `t_txn_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const urlFor = (user: string) => {
  const u = new URL(BASE);
  u.username = user;
  u.password = user;
  u.pathname = `/${dbName}`;
  return u.toString();
};

const ORG_A = 'org_aaaaaaaa';
const ORG_B = 'org_bbbbbbbb';

let superClient: pg.Client;
let admin: pg.Client;
let pool: pg.Pool; // 1 接続だけ（Void の `db` と同じ条件）
let wide: pg.Pool; // 同時に複数のリクエストを処理する条件（Workers は 1 つのアイソレートで並行して処理する）
let db: NodePgDatabase;
let wideDb: NodePgDatabase;
let tenantA: string;
let tenantB: string;

type Tx = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];
type Client = NodePgDatabase | Tx;

/** 1 リクエスト分の組み立て（ミドルウェアが、リクエストごとに行う）。クラスは本のとおり、`new` する場所だけがリクエストごと */
const request = (database: NodePgDatabase, organizationId: string) => {
  const clientManager = new DrizzleClientManager<Client>(database);
  const transactionManager = new DrizzleTransactionManager<Client, Tx>(clientManager, database, (tx) =>
    setTenantByOrganization(tx, organizationId).then(() => undefined),
  );
  const sites = new SiteDrizzleRepository(clientManager);
  return { clientManager, transactionManager, sites };
};

const count = async (name: string) => (await admin.query('select 1 from site where name = $1', [name])).rowCount;

beforeAll(async () => {
  superClient = new pg.Client({ connectionString: BASE });
  await superClient.connect();
  await superClient.query(`create database ${dbName} owner app_admin`);
  admin = new pg.Client({ connectionString: urlFor('app_admin') });
  await admin.connect();
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    for (const stmt of readFileSync(path.join(MIGRATIONS, file), 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) await admin.query(stmt);
    }
  }
  const insert = (name: string, org: string) =>
    admin
      .query<{ id: string }>('insert into tenant (name, organization_id) values ($1, $2) returning id', [name, org])
      .then((r) => r.rows[0]!.id);
  tenantA = await insert('クラブ A', ORG_A);
  tenantB = await insert('クラブ B', ORG_B);
  await admin.query('insert into site (tenant_id, name) values ($1, $2), ($1, $3), ($4, $5)', [
    tenantA,
    'A 競技場',
    'A 体育館',
    tenantB,
    'B 競技場',
  ]);

  pool = new pg.Pool({ connectionString: urlFor('app_user'), max: 1 });
  db = drizzle(pool);
  wide = new pg.Pool({ connectionString: urlFor('app_user'), max: 4 });
  wideDb = drizzle(wide);
});

afterAll(async () => {
  await pool?.end();
  await wide?.end();
  await admin?.end();
  await superClient?.query(`drop database if exists ${dbName} with (force)`);
  await superClient?.end();
});

describe('DrizzleClientManager（書籍の PrismaClientManager の Drizzle 版）', () => {
  it('初期値は、渡したデータベースのクライアント。setClient で差し替え、getClient で取れる', () => {
    const clientManager = new DrizzleClientManager<Client>(db);
    const other = wideDb;

    expect(clientManager.getClient()).toBe(db);
    clientManager.setClient(other);
    expect(clientManager.getClient()).toBe(other);
  });

  it('IDataAccessClientManager を満たす', () => {
    const clientManager: IDataAccessClientManager<Client> = new DrizzleClientManager<Client>(db);

    expect(typeof clientManager.setClient).toBe('function');
    expect(typeof clientManager.getClient).toBe('function');
  });
});

describe('DrizzleTransactionManager（書籍の PrismaTransactionManager の Drizzle 版）', () => {
  it('begin の中では、getClient がトランザクション用のクライアント。終わると、元のクライアントに戻る', async () => {
    const { clientManager, transactionManager } = request(db, ORG_A);

    const inside = await transactionManager.begin(async () => clientManager.getClient());

    expect(inside).not.toBe(db);
    expect(clientManager.getClient()).toBe(db);
  });

  it('コールバックの戻り値を返す', async () => {
    const { transactionManager } = request(db, ORG_A);

    expect(await transactionManager.begin(async () => 42)).toBe(42);
  });

  it('リポジトリは、begin の中で、clientManager から取ったクライアントで、そのテナントの行だけを読める', async () => {
    const { transactionManager, sites } = request(db, ORG_A);

    const found = await transactionManager.begin(() => sites.findAll());

    expect(found?.map((s) => s.name)).toEqual(['A 体育館', 'A 競技場']);
  });

  it('リポジトリで書いて、正常に終われば commit される', async () => {
    const { transactionManager, sites } = request(db, ORG_A);

    const saved = await transactionManager.begin(() => sites.save({ name: 'commit される拠点' }));

    expect(saved?.name).toBe('commit される拠点');
    expect(saved?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/); // DB が採番する UUID v7
    expect(await count('commit される拠点')).toBe(1);
    await admin.query("delete from site where name = 'commit される拠点'");
  });

  it('例外なら、書き込みを取り消し、例外を再送出する。クライアントも元に戻る', async () => {
    const { clientManager, transactionManager, sites } = request(db, ORG_A);

    await expect(
      transactionManager.begin(async () => {
        await sites.save({ name: '例外の拠点' });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await count('例外の拠点')).toBe(0);
    expect(clientManager.getClient()).toBe(db);
  });

  it('他のテナントの tenant_id での書き込みは、RLS が拒否する（リポジトリは、トランザクションのテナントしか入れられない）', async () => {
    const { clientManager, transactionManager } = request(db, ORG_A);

    // Drizzle は、DB のエラーを `Failed query` でくるむ。RLS のメッセージは `cause` にある
    await expect(
      transactionManager.begin(() =>
        clientManager.getClient().execute(sql`insert into site (tenant_id, name) values (${tenantB}, '偽装')`),
      ),
    ).rejects.toMatchObject({ cause: { message: expect.stringMatching(/row-level security/) } });
  });

  it('見つからない組織では、コールバックを呼ばず、TenantNotFoundError を投げる（呼び出し側が 403 にする）', async () => {
    const { transactionManager } = request(db, 'org_unknown');
    let called = false;

    await expect(
      transactionManager.begin(async () => {
        called = true;
      }),
    ).rejects.toThrow(TenantNotFoundError);

    expect(called).toBe(false);
  });

  it('begin の外で、リポジトリを使っても、テナントがないので、何も読めない（安全側）', async () => {
    const { sites } = request(db, ORG_A);

    await expect(sites.findAll()).rejects.toThrow();
  });

  it('setup を渡さなければ、テナントを設定しない（本のとおりの動き）', async () => {
    const clientManager = new DrizzleClientManager<Client>(db);
    const transactionManager = new DrizzleTransactionManager<Client, Tx>(clientManager, db);
    const sites = new SiteDrizzleRepository(clientManager);

    await expect(transactionManager.begin(() => sites.findAll())).rejects.toThrow();
  });

  it('ITransactionManager として使える', () => {
    const { transactionManager } = request(db, ORG_A);
    const asPort: ITransactionManager = transactionManager;

    expect(typeof asPort.begin).toBe('function');
  });
});

describe('begin の入れ子・並行は禁止（詰まらずに、その場でエラーにする）', () => {
  it('begin の中で begin を呼ぶと、max: 1 のプールでも詰まらず、TransactionAlreadyActiveError になる。外側も取り消される', async () => {
    const { transactionManager, sites } = request(db, ORG_A);

    await expect(
      transactionManager.begin(async () => {
        await sites.save({ name: '入れ子の外側の拠点' });
        await transactionManager.begin(async () => undefined);
      }),
    ).rejects.toThrow(TransactionAlreadyActiveError);

    expect(await count('入れ子の外側の拠点')).toBe(0);
  });

  it('同じインスタンスで、begin を並行に呼ぶと、2 つ目が TransactionAlreadyActiveError になり、1 つ目は影響を受けない', async () => {
    const { transactionManager, sites } = request(wideDb, ORG_A);

    const [first, second] = await Promise.allSettled([
      transactionManager.begin(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return sites.findAll();
      }),
      transactionManager.begin(async () => []),
    ]);

    expect(first.status).toBe('fulfilled');
    expect(second).toMatchObject({ status: 'rejected', reason: expect.any(TransactionAlreadyActiveError) });
  });

  it('エラーのあとも、順番になら、また begin を呼べる（フラグが残らない）', async () => {
    const { transactionManager } = request(db, ORG_A);
    await expect(transactionManager.begin(() => transactionManager.begin(async () => undefined))).rejects.toThrow(
      TransactionAlreadyActiveError,
    );
    await expect(
      transactionManager.begin(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await transactionManager.begin(async () => 'ok')).toBe('ok');
  });

  it('エラーのメッセージは、禁止の理由と、直し方を示す', () => {
    expect(new TransactionAlreadyActiveError().message).toMatch(/入れ子|並行/);
  });
});

describe('リクエストごとにインスタンスを作る（並行しても、混ざらない）', () => {
  it('2 つのテナントのリクエストを、交互に待ちながら並行して処理しても、それぞれ自分のテナントの行だけが見える', async () => {
    const run = async (org: string) => {
      const { transactionManager, sites } = request(wideDb, org);
      return transactionManager.begin(async () => {
        const first = (await sites.findAll()).map((s) => s.name);
        await new Promise((resolve) => setTimeout(resolve, 30)); // 相手のリクエストに、実行を譲る
        const second = (await sites.findAll()).map((s) => s.name);
        return { first, second };
      });
    };

    const [a, b] = await Promise.all([run(ORG_A), run(ORG_B)]);

    expect(a).toEqual({ first: ['A 体育館', 'A 競技場'], second: ['A 体育館', 'A 競技場'] });
    expect(b).toEqual({ first: ['B 競技場'], second: ['B 競技場'] });
  });
});
