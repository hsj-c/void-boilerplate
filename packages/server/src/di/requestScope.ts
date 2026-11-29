import type { ITransactionManager } from '../shared/domain/ITransactionManager.ts';
import { CreateSiteUseCase } from '../modules/site/application/useCases/CreateSiteUseCase.ts';
import { ListSitesUseCase } from '../modules/site/application/useCases/ListSitesUseCase.ts';
import {
  SiteDrizzleRepository,
  type SiteClient,
} from '../modules/site/infrastructure/persistence/SiteDrizzleRepository.ts';

export interface RequestScopeDeps {
  /** リポジトリが、その時点のクライアント（`begin` の中なら `tx`）を取る */
  clientManager: { getClient(): SiteClient };
  transactionManager: ITransactionManager;
}

/**
 * リクエストごとの組み立て（composition root）。**DI コンテナは使わず、手で `new` する**（依存が漏れると、型エラーになる）。
 * ミドルウェアが、リクエストごとに作った `clientManager` / `transactionManager` を渡す。**呼ぶたびに、新しく作る**（リクエスト間で共有しない）。
 * 新しいモジュールを足すときは、ここに、リポジトリとユースケースを足す。
 */
export function createRequestScope({ clientManager, transactionManager }: RequestScopeDeps) {
  const siteRepository = new SiteDrizzleRepository(clientManager);
  return {
    createSite: new CreateSiteUseCase(siteRepository, transactionManager),
    listSites: new ListSitesUseCase(siteRepository, transactionManager),
  };
}
