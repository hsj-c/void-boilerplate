import type { UseCase } from '../../../../shared/application/UseCase.ts';
import type { ITransactionManager } from '../../../../shared/domain/ITransactionManager.ts';
import type { ISiteRepository } from '../../domain/ISiteRepository.ts';
import { normalizeSiteName } from '../../domain/siteName.ts';
import type { CreateSiteInput, SiteOutput } from '../dto/siteDTO.ts';

/** 拠点を作る。1 ユースケース = 1 回の `begin`（入れ子にしない） */
export class CreateSiteUseCase implements UseCase<CreateSiteInput, SiteOutput> {
  constructor(
    private siteRepository: ISiteRepository,
    private transactionManager: ITransactionManager,
  ) {}

  async execute(input: CreateSiteInput): Promise<SiteOutput> {
    const name = normalizeSiteName(input.name); // 業務ルール（トランザクションの外で、先に検証する）
    const saved = await this.transactionManager.begin(() => this.siteRepository.save({ name }));
    if (!saved) throw new Error('トランザクションが結果を返しませんでした');
    return { id: saved.id, name: saved.name };
  }
}
