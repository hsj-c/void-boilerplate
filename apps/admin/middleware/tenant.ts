import { db } from 'void/db';
import { getOrganizationId } from '../src/organization';
import { createTenantMiddleware } from '../src/tenantMiddleware';

// 組み立ては src/tenantMiddleware.ts（依存を渡せる形。テストしやすい）。ここは、Void の規約どおりの置き場
export default createTenantMiddleware({ db, getOrganizationId });
