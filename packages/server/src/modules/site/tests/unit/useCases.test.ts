import { describe, expect, it, vi } from 'vite-plus/test';
import type { ITransactionManager } from '../../../../shared/domain/ITransactionManager.ts';
import { ValidationError } from '../../../../shared/domain/errors/ValidationError.ts';
import { CreateSiteUseCase } from '../../application/useCases/CreateSiteUseCase.ts';
import { ListSitesUseCase } from '../../application/useCases/ListSitesUseCase.ts';
import { SiteNameConflictError } from '../../domain/SiteNameConflictError.ts';
import { SiteInMemoryRepository } from '../../infrastructure/persistence/SiteInMemoryRepository.ts';

/** begin に渡されたコールバックを、そのまま実行する。呼ばれた回数を数える（実 DB のトランザクションは、結合テストで検証する） */
const fakeTransactionManager = () => {
  const begin = vi.fn(async <T>(callback: () => Promise<T>) => callback());
  return { transactionManager: { begin } as ITransactionManager, begin };
};

describe('CreateSiteUseCase', () => {
  it('拠点名を整えて保存し、id と名前を返す。begin は 1 回だけ', async () => {
    const repository = new SiteInMemoryRepository();
    const { transactionManager, begin } = fakeTransactionManager();
    const useCase = new CreateSiteUseCase(repository, transactionManager);

    const output = await useCase.execute({ name: '  中央競技場 ' });

    expect(output).toEqual({ id: expect.any(String), name: '中央競技場' });
    expect(await repository.findAll()).toEqual([{ id: output.id, name: '中央競技場' }]);
    expect(begin).toHaveBeenCalledTimes(1);
  });

  it('名前が空なら、ValidationError。何も保存しない', async () => {
    const repository = new SiteInMemoryRepository();
    const useCase = new CreateSiteUseCase(repository, fakeTransactionManager().transactionManager);

    await expect(useCase.execute({ name: '   ' })).rejects.toThrow(ValidationError);

    expect(await repository.findAll()).toEqual([]);
  });

  it('同じ名前は、SiteNameConflictError（ドメインのエラー。HTTP を知らない）', async () => {
    const repository = new SiteInMemoryRepository();
    const useCase = new CreateSiteUseCase(repository, fakeTransactionManager().transactionManager);
    await useCase.execute({ name: '中央競技場' });

    await expect(useCase.execute({ name: '中央競技場' })).rejects.toThrow(SiteNameConflictError);
  });
});

describe('ListSitesUseCase', () => {
  it('名前の順に、id と名前を返す。begin は 1 回だけ', async () => {
    const repository = new SiteInMemoryRepository();
    await repository.save({ name: '市民体育館' });
    await repository.save({ name: '中央競技場' });
    const { transactionManager, begin } = fakeTransactionManager();

    const output = await new ListSitesUseCase(repository, transactionManager).execute();

    expect(output.map((s) => s.name)).toEqual(['中央競技場', '市民体育館'].sort());
    expect(Object.keys(output[0] ?? {}).sort()).toEqual(['id', 'name']);
    expect(begin).toHaveBeenCalledTimes(1);
  });
});
