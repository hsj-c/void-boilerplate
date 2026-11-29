import { describe, expect, it, vi } from 'vite-plus/test';

// ルートは薄い接着だけ。検証・エラーの変換（presentation）とユースケースは、packages/server のテストで検証済み。
// ここは、コンテキストの clientManager / transactionManager から、ユースケースを組み立てて、応答にすることだけを確かめる
const { GET, POST } = await import('../../routes/api/sites/index');

type FakeContext = {
  get: (key: string) => unknown;
  req: { json: () => Promise<unknown> };
  json: (body: unknown, status: number) => { body: unknown; status: number };
};
const context = (body: unknown = {}): FakeContext => {
  const begin = vi.fn(async (callback: () => Promise<unknown>) => callback());
  const vars: Record<string, unknown> = {
    transactionManager: { begin },
    // リポジトリが、begin の中のクライアントとして取る。select / insert を持つ最小のもの
    clientManager: {
      getClient: () => ({
        select: () => ({ from: () => ({ orderBy: async () => [{ id: 's1', name: '中央競技場' }] }) }),
        insert: () => ({ values: () => ({ returning: async () => [{ id: 's2', name: '新しい拠点' }] }) }),
      }),
    },
  };
  return { get: (key) => vars[key], req: { json: async () => body }, json: (b, status) => ({ body: b, status }) };
};
const call = (handler: unknown, c: FakeContext) => (handler as (c: FakeContext) => Promise<unknown>)(c);

describe('/api/sites（アプリの routes。薄い接着）', () => {
  it('GET: 拠点の一覧を、200 で返す', async () => {
    expect(await call(GET, context())).toEqual({ body: [{ id: 's1', name: '中央競技場' }], status: 200 });
  });

  it('POST: 入力を検証して、201 と作った拠点を返す', async () => {
    expect(await call(POST, context({ name: '新しい拠点' }))).toEqual({
      body: { id: 's2', name: '新しい拠点' },
      status: 201,
    });
  });

  it('POST: 入力が不正なら、400', async () => {
    const result = (await call(POST, context({ name: '' }))) as { status: number };

    expect(result.status).toBe(400);
  });
});
