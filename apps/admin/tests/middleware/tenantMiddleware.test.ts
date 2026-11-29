import { TenantNotFoundError } from '@club/server/shared/domain/errors/TenantNotFoundError';
import { DrizzleClientManager } from '@club/server/shared/infrastructure/db/DrizzleClientManager';
import { DrizzleTransactionManager } from '@club/server/shared/infrastructure/db/DrizzleTransactionManager';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createTenantMiddleware } from '../../src/tenantMiddleware';

// トランザクション自体（begin・RLS）の検証は、packages/server の結合テスト（実 Postgres）。ここは、ミドルウェアの組み立てだけ
type Fake = {
  req: { path: string };
  error?: Error;
  vars: Record<string, unknown>;
  set: (key: string, value: unknown) => void;
  json: (body: unknown, status: number) => { body: unknown; status: number };
};
const fakeContext = (path: string): Fake => {
  const vars: Record<string, unknown> = {};
  return {
    req: { path },
    vars,
    set: (key, value) => {
      vars[key] = value;
    },
    json: (body, status) => ({ body, status }),
  };
};

const fakeDb = { transaction: () => Promise.reject(new Error('begin は呼ばれないはず')) };
const middleware = (organizationId: string | null) =>
  createTenantMiddleware({ db: fakeDb as never, getOrganizationId: () => organizationId }) as unknown as (
    c: Fake,
    next: () => Promise<unknown>,
  ) => Promise<unknown>;

describe('テナントミドルウェア', () => {
  it('対象外のパス（ヘルスチェックなど）は、何もせず、次へ進む', async () => {
    const next = vi.fn(async () => 'next の結果');
    const c = fakeContext('/api/health');

    const result = await middleware('org_a')(c, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(result).toBe('next の結果');
    expect(c.vars).toEqual({});
  });

  it('対象のパスで、組織（セッション）が決まらなければ、次へ進まず 401 を返す', async () => {
    const next = vi.fn(async () => undefined);

    const result = await middleware(null)(fakeContext('/api/members'), next);

    expect(next).not.toHaveBeenCalled();
    expect(result).toEqual({ body: { error: 'unauthorized' }, status: 401 });
  });

  it('対象のパスで、組織が決まれば、transactionManager と clientManager をコンテキストに置いて、次へ進む', async () => {
    const next = vi.fn(async () => undefined);
    const c = fakeContext('/api/members');

    const result = await middleware('org_a')(c, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(result).toBeUndefined();
    expect(c.vars.transactionManager).toBeInstanceOf(DrizzleTransactionManager);
    expect(c.vars.clientManager).toBeInstanceOf(DrizzleClientManager);
  });

  it('マネージャは、リクエストごとに作る（共有しない）', async () => {
    const a = fakeContext('/api/members');
    const b = fakeContext('/api/members');

    await middleware('org_a')(a, async () => undefined);
    await middleware('org_b')(b, async () => undefined);

    expect(a.vars.clientManager).not.toBe(b.vars.clientManager);
    expect(a.vars.transactionManager).not.toBe(b.vars.transactionManager);
  });

  it('ハンドラの中の begin が、テナントが見つからず失敗したら（Hono がエラーを握りつぶす）、403 に変える', async () => {
    const c = fakeContext('/api/members');

    const result = await middleware('org_unknown')(c, async () => {
      c.error = new TenantNotFoundError();
    });

    expect(result).toEqual({ body: { error: 'tenant_not_found' }, status: 403 });
  });

  it('それ以外のエラーは、変えない（Hono の 500 のまま）', async () => {
    const c = fakeContext('/api/members');

    const result = await middleware('org_a')(c, async () => {
      c.error = new Error('boom');
    });

    expect(result).toBeUndefined();
  });
});
