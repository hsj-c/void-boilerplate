import { createRequestScope } from '@club/server/di/requestScope';
import { createSiteHandler, listSitesHandler } from '@club/server/modules/site/presentation/siteHandlers';
import { defineHandler } from 'void';

// ルートは薄い接着だけ（Void の規約の置き場）。検証・ユースケースの呼び出し・エラーの変換は、モジュールの presentation。
// `clientManager` / `transactionManager` は、テナントミドルウェアが、リクエストごとに用意する（未ログインなら、その前に 401）。
const scope = (c: Parameters<Parameters<typeof defineHandler>[0]>[0]) =>
  createRequestScope({ clientManager: c.get('clientManager'), transactionManager: c.get('transactionManager') });

export const GET = defineHandler(async (c) => {
  const { status, body } = await listSitesHandler(scope(c).listSites);
  return c.json(body, status as 200);
});

export const POST = defineHandler(async (c) => {
  const { status, body } = await createSiteHandler(scope(c).createSite, await c.req.json().catch(() => undefined));
  return c.json(body, status as 201);
});
