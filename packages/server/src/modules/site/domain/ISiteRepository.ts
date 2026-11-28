import type { NewSite, Site } from './Site.ts';

/** 拠点のリポジトリ（Port）。実装は infrastructure/persistence。`ITransactionManager.begin` の中で呼ぶ */
export interface ISiteRepository {
  findAll(): Promise<Site[]>;
  /** 同じ名前が、すでにあれば、`SiteNameConflictError` */
  save(site: NewSite): Promise<Site>;
}
