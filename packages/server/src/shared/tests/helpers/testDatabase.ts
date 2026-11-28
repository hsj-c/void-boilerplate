import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

// 実際のマイグレーション（apps/admin/db/migrations）を、空の一時データベースに適用する（参考の testDb。ここは実 Postgres）
const MIGRATIONS = path.resolve(import.meta.dirname, '../../../../../../apps/admin/db/migrations');
const BASE = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:54329/club';

export interface TestDatabase {
  /** RLS をバイパスする管理用ロール（準備・検証用） */
  admin: pg.Client;
  /** アプリ用ロール（RLS を強制される）の接続文字列 */
  appUrl: string;
  /** テナントを作り、`tenant_id` を返す */
  insertTenant(name: string, organizationId: string): Promise<string>;
  close(): Promise<void>;
}

export async function createTestDatabase(prefix: string): Promise<TestDatabase> {
  const dbName = `t_${prefix}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const urlFor = (user: string) => {
    const url = new URL(BASE);
    url.username = user;
    url.password = user;
    url.pathname = `/${dbName}`;
    return url.toString();
  };

  const superClient = new pg.Client({ connectionString: BASE });
  await superClient.connect();
  await superClient.query(`create database ${dbName} owner app_admin`);
  const admin = new pg.Client({ connectionString: urlFor('app_admin') });
  await admin.connect();
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    for (const statement of readFileSync(path.join(MIGRATIONS, file), 'utf8').split('--> statement-breakpoint')) {
      if (statement.trim()) await admin.query(statement);
    }
  }

  return {
    admin,
    appUrl: urlFor('app_user'),
    insertTenant: async (name, organizationId) =>
      (
        await admin.query<{ id: string }>('insert into tenant (name, organization_id) values ($1, $2) returning id', [
          name,
          organizationId,
        ])
      ).rows[0]!.id,
    close: async () => {
      await admin.end();
      await superClient.query(`drop database if exists ${dbName} with (force)`);
      await superClient.end();
    },
  };
}
