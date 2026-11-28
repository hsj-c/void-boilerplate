import { describe, expect, it, vi } from 'vite-plus/test';
import { createRequestScope } from '../../../di/requestScope.ts';
import type { ITransactionManager } from '../../domain/ITransactionManager.ts';

describe('createRequestScope（リクエストごとの組み立て。DI コンテナは使わず、手で new する）', () => {
  const deps = () => {
    const begin = vi.fn(async <T>(callback: () => Promise<T>) => callback());
    return {
      transactionManager: { begin } as ITransactionManager,
      begin,
      // リポジトリが、begin の中のクライアントを取る口。ここでは、呼ばれた分だけ記録する
      clientManager: { getClient: vi.fn(() => ({}) as never) },
    };
  };

  it('ユースケースを、同じ TransactionManager で組み立てる（begin は、ユースケースが呼ぶ）', async () => {
    const d = deps();
    const scope = createRequestScope({ clientManager: d.clientManager, transactionManager: d.transactionManager });

    await expect(scope.listSites.execute()).rejects.toThrow(); // クライアントが空なので、DB の呼び出しで失敗する（begin までは届く）

    expect(d.begin).toHaveBeenCalledTimes(1);
    expect(d.clientManager.getClient).toHaveBeenCalled();
  });

  it('呼ぶたびに、新しいユースケースを作る（リクエスト間で、共有しない）', () => {
    const d = deps();
    const a = createRequestScope({ clientManager: d.clientManager, transactionManager: d.transactionManager });
    const b = createRequestScope({ clientManager: d.clientManager, transactionManager: d.transactionManager });

    expect(a.createSite).not.toBe(b.createSite);
    expect(a.listSites).not.toBe(b.listSites);
  });
});
