import { describe, expect, it } from 'vite-plus/test';
import type { ITransactionManager } from '../../domain/ITransactionManager.ts';

describe('ITransactionManager（ユースケースが依存する形）', () => {
  it('ユースケースは、begin のコールバックの中でリポジトリを呼ぶだけで、Drizzle も tx も知らない', async () => {
    const log: string[] = [];
    const transactionManager: ITransactionManager = {
      async begin(callback) {
        log.push('begin');
        const value = await callback();
        log.push('commit');
        return value;
      },
    };
    const repository = { findAll: async () => ['中央競技場'] };
    const listAll = (tm: ITransactionManager) => tm.begin(() => repository.findAll());

    const result = await listAll(transactionManager);

    expect(result).toEqual(['中央競技場']);
    expect(log).toEqual(['begin', 'commit']);
  });
});
