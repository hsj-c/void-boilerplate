import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { extractImports } from './imports.ts';
import { findFileNameViolationsInSource, findFileNameViolations } from './fileNames.ts';
import { findViolations } from './rules.ts';
import { findTransactionViolations } from './transactions.ts';

const repoRoot = path.resolve(import.meta.dirname, '..');

describe('このリポジトリ', () => {
  it('層の依存方向に違反がない（packages はフレームワーク非依存、client は server 専用を import しない）', () => {
    const violations = findViolations(repoRoot);

    expect(violations, violations.map((v) => `${v.file} → ${v.specifier}\n  ${v.rule}`).join('\n')).toEqual([]);
  });
});

describe('違反の検出（ルールが機能していること）', () => {
  let root: string;
  const write = (file: string, content: string) => {
    const full = path.join(root, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  };
  const specifiers = () => findViolations(root).map((v) => `${v.file}: ${v.specifier}`);

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'club-arch-'));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const S = 'packages/server/src';

  it('許可された import は違反にしない', () => {
    write(`${S}/shared/domain/errors/E.ts`, 'export class E extends Error {}\n');
    write(`${S}/shared/application/UseCase.ts`, 'export interface UseCase {}\n');
    write(`${S}/shared/infrastructure/db/x.ts`, "import { sql } from 'drizzle-orm';\nexport const x = sql;\n");
    write(`${S}/shared/presentation/e.ts`, "import { E } from '../domain/errors/E.ts';\nexport const e = E;\n");
    write(
      `${S}/modules/site/domain/a.ts`,
      "import { E } from '../../../shared/domain/errors/E.ts';\nimport type { Permission } from '@club/shared/permissions';\nexport const a = [E, {} as Permission];\n",
    );
    write(
      `${S}/modules/site/application/uc.ts`,
      "import { a } from '../domain/a.ts';\nimport type { UseCase } from '../../../shared/application/UseCase.ts';\nexport const uc = [a, {} as UseCase];\n",
    );
    write(
      `${S}/modules/site/infrastructure/repo.ts`,
      "import { sql } from 'drizzle-orm/pg-core';\nimport { a } from '../domain/a.ts';\nimport { x } from '../../../shared/infrastructure/db/x.ts';\nexport const r = [sql, a, x];\n",
    );
    write(
      `${S}/modules/site/presentation/h.ts`,
      "import * as v from 'valibot';\nimport { uc } from '../application/uc.ts';\nimport { a } from '../domain/a.ts';\nimport { e } from '../../../shared/presentation/e.ts';\nexport const h = [v, uc, a, e];\n",
    );
    write(
      `${S}/di/scope.ts`,
      "import { r } from '../modules/site/infrastructure/repo.ts';\nimport { uc } from '../modules/site/application/uc.ts';\nexport const scope = [r, uc];\n",
    );
    write('packages/shared/src/b.ts', "import * as v from 'valibot';\nexport const b = v;\n");
    write(
      `${S}/modules/site/tests/unit/t.test.ts`,
      "import { r } from '../../infrastructure/repo.ts';\nexport const t = r;\n",
    ); // テストは対象外

    expect(findViolations(root)).toEqual([]);
  });

  it('domain は、純粋なライブラリ（Valibot・@internationalized/date）と依存のない共有（@club/shared/permissions）は使える。Void / Hono / Drizzle / Node は不可', () => {
    write(
      `${S}/modules/site/domain/ok.ts`,
      "import * as v from 'valibot';\nimport { CalendarDate } from '@internationalized/date';\nimport type { Permission } from '@club/shared/permissions';\nexport const ok = [v, CalendarDate, {} as Permission];\n",
    );
    write(`${S}/modules/site/domain/a.ts`, "import { sql } from 'drizzle-orm';\nexport const a = sql;\n");
    write(`${S}/modules/site/domain/b.ts`, "import { Hono } from 'hono';\nexport const b = Hono;\n");
    write(`${S}/modules/site/domain/d.ts`, "import fs from 'node:fs';\nexport const d = fs;\n");
    write(
      `${S}/modules/site/domain/e.ts`,
      "import { PERMISSIONS } from '@club/shared';\nexport const e = PERMISSIONS;\n",
    );

    expect(specifiers().sort()).toEqual([
      `${S}/modules/site/domain/a.ts: drizzle-orm`,
      `${S}/modules/site/domain/b.ts: hono`,
      `${S}/modules/site/domain/d.ts: node:fs`,
      `${S}/modules/site/domain/e.ts: @club/shared`,
    ]);
  });

  it('application は、domain だけを知る（infrastructure・presentation・Drizzle・Hono・Valibot は不可）。HTTP を意識しない', () => {
    write(
      `${S}/modules/site/application/a.ts`,
      "import { r } from '../infrastructure/repo.ts';\nexport const a = r;\n",
    );
    write(`${S}/modules/site/application/b.ts`, "import { h } from '../presentation/h.ts';\nexport const b = h;\n");
    write(`${S}/modules/site/application/c.ts`, "import { Hono } from 'hono';\nexport const c = Hono;\n");
    write(`${S}/modules/site/application/d.ts`, "import { sql } from 'drizzle-orm';\nexport const d = sql;\n");

    expect(specifiers().sort()).toEqual([
      `${S}/modules/site/application/a.ts: ../infrastructure/repo.ts`,
      `${S}/modules/site/application/b.ts: ../presentation/h.ts`,
      `${S}/modules/site/application/c.ts: hono`,
      `${S}/modules/site/application/d.ts: drizzle-orm`,
    ]);
  });

  it('infrastructure は、domain（Port を実装する）だけを知る（application・presentation・Hono は不可）', () => {
    write(
      `${S}/modules/site/infrastructure/a.ts`,
      "import { uc } from '../application/uc.ts';\nexport const a = uc;\n",
    );
    write(`${S}/modules/site/infrastructure/b.ts`, "import { h } from '../presentation/h.ts';\nexport const b = h;\n");
    write(`${S}/modules/site/infrastructure/c.ts`, "import { Hono } from 'hono';\nexport const c = Hono;\n");

    expect(specifiers().sort()).toEqual([
      `${S}/modules/site/infrastructure/a.ts: ../application/uc.ts`,
      `${S}/modules/site/infrastructure/b.ts: ../presentation/h.ts`,
      `${S}/modules/site/infrastructure/c.ts: hono`,
    ]);
  });

  it('presentation は、application と domain を知る。infrastructure と Drizzle を直接使わない', () => {
    write(
      `${S}/modules/site/presentation/a.ts`,
      "import { r } from '../infrastructure/repo.ts';\nexport const a = r;\n",
    );
    write(`${S}/modules/site/presentation/b.ts`, "import { sql } from 'drizzle-orm';\nexport const b = sql;\n");

    expect(specifiers().sort()).toEqual([
      `${S}/modules/site/presentation/a.ts: ../infrastructure/repo.ts`,
      `${S}/modules/site/presentation/b.ts: drizzle-orm`,
    ]);
  });

  it('モジュール同士は、直接 import しない。shared は、モジュールを知らない', () => {
    write(`${S}/modules/staff/domain/a.ts`, "import { x } from '../../site/domain/Site.ts';\nexport const a = x;\n");
    write(`${S}/shared/domain/b.ts`, "import { x } from '../../modules/site/domain/Site.ts';\nexport const b = x;\n");

    expect(specifiers().sort()).toEqual([
      `${S}/modules/staff/domain/a.ts: ../../site/domain/Site.ts`,
      `${S}/shared/domain/b.ts: ../../modules/site/domain/Site.ts`,
    ]);
  });

  it('server が Void に依存したら検出する（フレームワーク非依存。Void は apps だけ）', () => {
    write(`${S}/di/a.ts`, "import { defineHandler } from 'void';\nexport const a = defineHandler;\n");

    expect(specifiers()).toEqual([`${S}/di/a.ts: void`]);
  });

  it('バリデーションは Valibot に統一する: zod を直接 import したら、どこでも検出する', () => {
    write('packages/shared/src/a.ts', "import { z } from 'zod';\nexport const a = z;\n");
    write('apps/admin/routes/api/b.ts', "import { z } from 'zod/v4';\nexport const b = z;\n");
    write('deploy/scripts/c.mts', "import { z } from 'zod';\nexport const c = z;\n");

    expect(specifiers().sort()).toEqual([
      'apps/admin/routes/api/b.ts: zod/v4',
      'deploy/scripts/c.mts: zod',
      'packages/shared/src/a.ts: zod',
    ]);
  });

  it('他パッケージを相対パスで import したら検出する', () => {
    write(`${S}/di/a.ts`, "export * from '../../../shared/src/index';\n");

    expect(specifiers()).toEqual([`${S}/di/a.ts: ../../../shared/src/index`]);
  });

  it('依存のない共有（@club/shared の permissions.ts）は、何も import しない', () => {
    write('packages/shared/src/permissions.ts', "import * as v from 'valibot';\nexport const p = v;\n");

    expect(specifiers()).toEqual(['packages/shared/src/permissions.ts: valibot']);
  });

  it('複数行の import / 動的 import も検出する', () => {
    write(`${S}/modules/site/domain/a.ts`, "import {\n  x,\n  y,\n} from 'void/db';\nexport const a = [x, y];\n");
    write(`${S}/modules/site/domain/b.ts`, "export const b = () => import('hono');\n");

    expect(specifiers()).toEqual(
      expect.arrayContaining([`${S}/modules/site/domain/a.ts: void/db`, `${S}/modules/site/domain/b.ts: hono`]),
    );
  });

  it('コメント内の import 文は無視する', () => {
    write(
      `${S}/modules/site/domain/a.ts`,
      "// import { db } from 'void/db';\n/* import x from 'hono'; */\nexport const a = 1;\n",
    );

    expect(findViolations(root)).toEqual([]);
  });

  it('pages / components（ブラウザに配信される）がサーバー専用を import したら検出する。.server.ts と routes は許可', () => {
    write('apps/admin/pages/x.tsx', "import { db } from 'void/db';\nexport default db;\n");
    write('apps/admin/components/y.tsx', "import { x } from '@club/server/di/requestScope';\nexport default x;\n");
    write('apps/admin/pages/x.server.ts', "import { db } from 'void/db';\nexport const loader = db;\n");
    write('apps/admin/routes/api/z.ts', "import { db } from 'void/db';\nexport const GET = db;\n");

    expect(specifiers().sort()).toEqual([
      'apps/admin/components/y.tsx: @club/server/di/requestScope',
      'apps/admin/pages/x.tsx: void/db',
    ]);
  });

  it('pages / routes などの中に置かれたテストファイルを検出する（ルートとして扱われるため）。tests/ は許可', () => {
    write('apps/admin/pages/x.test.tsx', 'export {};\n');
    write('apps/admin/routes/api/y.test.ts', 'export {};\n');
    write('apps/admin/tests/pages/x.test.tsx', 'export {};\n');

    expect(specifiers().sort()).toEqual([
      'apps/admin/pages/x.test.tsx: (ファイル)',
      'apps/admin/routes/api/y.test.ts: (ファイル)',
    ]);
  });

  it('React Aria は components/ui のラッパーの中でだけ import できる（pages や他の components は、ラッパーを使う）', () => {
    write('apps/admin/pages/x.tsx', "import { Button } from 'react-aria-components';\nexport default Button;\n");
    write(
      'apps/admin/components/card.tsx',
      "import { useButton } from 'react-aria';\nexport const Card = useButton;\n",
    );
    write(
      'apps/admin/components/ui/button.tsx',
      "import { Button } from 'react-aria-components';\nexport { Button };\n",
    );
    write(
      'apps/admin/tests/pages/x.test.tsx',
      "import { Button } from 'react-aria-components';\nexport default Button;\n",
    );

    expect(specifiers().sort()).toEqual([
      'apps/admin/components/card.tsx: react-aria',
      'apps/admin/pages/x.tsx: react-aria-components',
    ]);
  });

  it('アプリ同士の依存、packages から apps への依存を検出する', () => {
    write('apps/admin/routes/a.ts', "import { x } from '@club/liff';\nexport const a = x;\n");
    write('packages/server/src/di/b.ts', "import { x } from '../../../apps/admin/routes/a';\nexport const b = x;\n");

    expect(specifiers()).toEqual(
      expect.arrayContaining([
        'apps/admin/routes/a.ts: @club/liff',
        'packages/server/src/di/b.ts: ../../../apps/admin/routes/a',
      ]),
    );
  });
});

describe('extractImports', () => {
  it('静的・型・再エクスポート・動的・require を取り出す', () => {
    const source = [
      "import a from 'a';",
      "import type { B } from 'b';",
      "export { c } from 'c';",
      "export * from 'd';",
      "const e = await import('e');",
      "const f = require('f');",
      "import './g.css';",
    ].join('\n');

    expect(extractImports(source).sort()).toEqual(['./g.css', 'a', 'b', 'c', 'd', 'e', 'f']);
  });
});

describe('begin の使い方（入れ子・並行の禁止。実行時は TransactionAlreadyActiveError が止める）', () => {
  it('このリポジトリに、begin の入れ子・並行がない', () => {
    const violations = findTransactionViolations(repoRoot);

    expect(violations, violations.map((v) => `${v.file}:${v.line}\n  ${v.rule}`).join('\n')).toEqual([]);
  });

  describe('違反の検出（検査が機能していること）', () => {
    let root: string;
    const write = (file: string, content: string) => {
      const full = path.join(root, file);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
    };
    const found = () => findTransactionViolations(root).map((v) => `${v.file}:${v.line}`);

    beforeEach(() => {
      root = fs.mkdtempSync(path.join(os.tmpdir(), 'club-begin-'));
    });
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

    it('順番に begin を呼ぶ・begin の中でリポジトリを Promise.all で並べるのは、違反にしない', () => {
      write(
        'packages/server/src/modules/site/application/ok.ts',
        `export async function ok(tm: T, repo: R) {
  await tm.begin(async () => {
    await Promise.all([repo.a(), repo.b()]);
  });
  await tm.begin(async () => repo.c());
}
`,
      );

      expect(found()).toEqual([]);
    });

    it('begin のコールバックの中の begin（直接の入れ子）を検出する', () => {
      write(
        'packages/server/src/modules/site/application/nested.ts',
        `export async function nested(tm: T) {
  await tm.begin(async () => {
    await tm.begin(async () => 1);
  });
}
`,
      );

      expect(found()).toEqual(['packages/server/src/modules/site/application/nested.ts:3']);
    });

    it('コールバックの中の、さらに別の関数の中の begin も検出する（字面の入れ子）', () => {
      write(
        'apps/admin/routes/api/x.ts',
        `export const POST = async (c: C) => {
  await c.get('transactionManager').begin(async () => {
    const later = async () => c.get('transactionManager').begin(async () => 1);
    await later();
  });
};
`,
      );

      expect(found()).toEqual(['apps/admin/routes/api/x.ts:3']);
    });

    it('Promise.all（allSettled / race / any）の中の begin（並行）を検出する', () => {
      write(
        'packages/server/src/modules/site/application/parallel.ts',
        `export async function parallel(tm: T, items: number[]) {
  await Promise.all([tm.begin(async () => 1), tm.begin(async () => 2)]);
  await Promise.allSettled(items.map((i) => tm.begin(async () => i)));
}
`,
      );

      expect(found()).toEqual([
        'packages/server/src/modules/site/application/parallel.ts:2',
        'packages/server/src/modules/site/application/parallel.ts:2',
        'packages/server/src/modules/site/application/parallel.ts:3',
      ]);
    });

    it('テスト（test / tests）は、検査の対象外（わざと入れ子にして、ガードを確かめるため）', () => {
      write(
        'packages/server/src/modules/site/tests/guard.test.ts',
        'export const t = (tm: T) => tm.begin(() => tm.begin(async () => 1));\n',
      );
      write('apps/admin/tests/guard.test.ts', 'export const t = (tm: T) => tm.begin(() => tm.begin(async () => 1));\n');

      expect(found()).toEqual([]);
    });

    it('begin という名前でも、呼び出しでないもの（定義・プロパティ）は、違反にしない', () => {
      write(
        'packages/server/src/modules/site/infrastructure/impl.ts',
        `export class M {
  async begin<T>(cb: () => Promise<T>) {
    return cb();
  }
}
export const x = { begin: 1 };
`,
      );

      expect(found()).toEqual([]);
    });
  });
});

describe('ファイル名の規則（クラス = パスカルケース、関数 = キャメルケース、インターフェース = 名前そのまま）', () => {
  it('このリポジトリのファイル名が、規則に従っている', () => {
    const violations = findFileNameViolations(repoRoot);

    expect(violations, violations.map((v) => `${v.file}\n  ${v.rule}`).join('\n')).toEqual([]);
  });

  describe('違反の検出（検査が機能していること）', () => {
    const check = (file: string, source: string) =>
      findFileNameViolationsInSource(file, source).map((v) => v.rule.split('：')[0]);

    it('クラスは PascalCase のファイル名で、クラス名と一致していること', () => {
      expect(
        check(
          'packages/server/src/shared/infrastructure/db/DrizzleClientManager.ts',
          'export class DrizzleClientManager {}',
        ),
      ).toEqual([]);
      expect(
        check(
          'packages/server/src/shared/infrastructure/db/drizzle-client-manager.ts',
          'export class DrizzleClientManager {}',
        ),
      ).toEqual(['ケバブ・スネークケース']);
      expect(
        check('packages/server/src/shared/infrastructure/db/Foo.ts', 'export class DrizzleClientManager {}'),
      ).toEqual(['PascalCase のファイルは、同名のクラス・インターフェースを export する']);
    });

    it('関数のファイルは camelCase で、クラスを export しない（クラスは、別の PascalCase のファイルに出す）', () => {
      expect(
        check('packages/server/src/shared/infrastructure/db/tenantSession.ts', 'export async function setTenant() {}'),
      ).toEqual([]);
      expect(
        check(
          'packages/server/src/shared/infrastructure/db/tenantSession.ts',
          'export class TenantNotFoundError extends Error {}',
        ),
      ).toEqual(['camelCase のファイルは、クラスを export しない']);
    });

    it('インターフェースのファイルは、インターフェース名そのまま（PascalCase）', () => {
      expect(
        check('packages/server/src/shared/domain/ITransactionManager.ts', 'export interface ITransactionManager {}'),
      ).toEqual([]);
      expect(
        check('packages/server/src/shared/domain/transactionManager.ts', 'export interface ITransactionManager {}'),
      ).toEqual([]); // camelCase のファイルが、インターフェースだけを export するのは、許す（関数のモジュールの補助の型）
    });

    it('テストは <対象>.test.ts。名前の単語は、ケバブケースにしない', () => {
      expect(
        check(
          'packages/server/src/shared/tests/integration/DrizzleTransactionManager.integration.test.ts',
          'export {}',
        ),
      ).toEqual([]);
      expect(
        check('packages/server/src/shared/tests/integration/tenant-transaction.integration.test.ts', 'export {}'),
      ).toEqual(['ケバブ・スネークケース']);
    });

    it('道具・フレームワークが名前を決めるファイルは、対象外', () => {
      for (const file of [
        'packages/server/src/shared/infrastructure/db/index.ts',
        'apps/admin/vite.config.ts',
        'apps/admin/pages/class-groups.tsx',
        'apps/admin/routes/api/[id].ts',
      ]) {
        expect(check(file, 'export {}'), file).toEqual([]);
      }
    });
  });
});
