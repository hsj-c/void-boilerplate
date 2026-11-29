import type { ISiteRepository } from '../../domain/ISiteRepository.ts';
import type { NewSite, Site } from '../../domain/Site.ts';
import { SiteNameConflictError } from '../../domain/SiteNameConflictError.ts';

/** インメモリ実装（ユースケースの単体テスト用。DB・トランザクションなし） */
export class SiteInMemoryRepository implements ISiteRepository {
  private sites: Site[] = [];

  async findAll(): Promise<Site[]> {
    return [...this.sites].sort((a, b) => a.name.localeCompare(b.name));
  }

  async save(newSite: NewSite): Promise<Site> {
    if (this.sites.some((site) => site.name === newSite.name)) throw new SiteNameConflictError(newSite.name);
    const site = { id: crypto.randomUUID(), name: newSite.name };
    this.sites.push(site);
    return site;
  }
}
