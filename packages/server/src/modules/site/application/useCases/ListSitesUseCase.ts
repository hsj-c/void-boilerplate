import type { UseCase } from '../../../../shared/application/UseCase.ts';
import type { ITransactionManager } from '../../../../shared/domain/ITransactionManager.ts';
import type { ISiteRepository } from '../../domain/ISiteRepository.ts';
import type { SiteOutput } from '../dto/siteDTO.ts';

/** 拠点の一覧。読み取りも、`begin` の中で行う（テナントを設定したトランザクションの中でだけ、RLS が読ませる） */
export class ListSitesUseCase implements UseCase<void, SiteOutput[]> {
  constructor(
    private siteRepository: ISiteRepository,
    private transactionManager: ITransactionManager,
  ) {}

  async execute(): Promise<SiteOutput[]> {
    const sites = await this.transactionManager.begin(() => this.siteRepository.findAll());
    return (sites ?? []).map(({ id, name }) => ({ id, name }));
  }
}
