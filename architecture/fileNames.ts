import fs from 'node:fs';
import path from 'node:path';
import { parseAst } from 'vite-plus';
import { listSourceFiles } from './imports.ts';

/**
 * ファイル名の規則（設計は CLAUDE.md「データ・コーディング規約」）:
 * - クラスのファイル: PascalCase で、クラス名と同じ（`DrizzleClientManager.ts`）
 * - 関数のファイル: camelCase（`tenantSession.ts`）。クラスを export しない（クラスは、別の PascalCase のファイルに出す）
 * - インターフェースのファイル: インターフェース名そのまま（PascalCase。`ITransactionManager.ts`）
 * - テストは `<対象>.test.ts`（`.integration.test.ts`）。対象の名前に合わせる
 * - ケバブケース・スネークケースは使わない
 * 対象外（道具・フレームワークが名前を決める）: `index.ts`、`*.config.ts`、`*.d.ts`、`pages/`・`routes/`（ファイル名が URL になる）、`migrations/`。
 */
export interface FileNameViolation {
  file: string;
  rule: string;
}

type Node = { type: string; [key: string]: unknown };
const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';

const EXEMPT = [
  /^apps\/[^/]+\/(pages|routes)\//,
  /(^|\/)migrations\//,
  /\.config\.[a-z]+$/,
  /\.d\.ts$/,
  /(^|\/)index\.[a-z]+$/,
];
const TEST = /\.test\.[a-z]+$/;
const WORD = /^[A-Za-z][A-Za-z0-9]*$/;

function exportedDeclarations(source: string, file: string): { classes: string[]; named: string[] } {
  const ast = parseAst(source, { lang: file.endsWith('x') ? 'tsx' : 'ts' }) as unknown as { body: Node[] };
  const classes: string[] = [];
  const named: string[] = [];
  for (const statement of ast.body) {
    if (statement.type !== 'ExportNamedDeclaration' && statement.type !== 'ExportDefaultDeclaration') continue;
    const declaration = statement.declaration;
    if (!isNode(declaration)) continue;
    const id = declaration.id;
    const name = isNode(id) && typeof id.name === 'string' ? id.name : undefined;
    if (!name) continue;
    if (declaration.type === 'ClassDeclaration') {
      classes.push(name);
      named.push(name);
    } else if (declaration.type === 'TSInterfaceDeclaration' || declaration.type === 'TSTypeAliasDeclaration') {
      named.push(name);
    }
  }
  return { classes, named };
}

export function findFileNameViolationsInSource(file: string, source: string): FileNameViolation[] {
  if (EXEMPT.some((pattern) => pattern.test(file))) return [];
  const stem = path.posix.basename(file).split('.')[0] ?? '';
  if (!WORD.test(stem)) {
    return [
      {
        file,
        rule: `ケバブ・スネークケース：ファイル名は camelCase（関数）か PascalCase（クラス・インターフェース）にする（${stem}）`,
      },
    ];
  }
  if (TEST.test(file)) return [];

  let declarations: ReturnType<typeof exportedDeclarations>;
  try {
    declarations = exportedDeclarations(source, file);
  } catch {
    return [];
  }
  if (/^[A-Z]/.test(stem)) {
    return declarations.named.includes(stem)
      ? []
      : [
          {
            file,
            rule: `PascalCase のファイルは、同名のクラス・インターフェースを export する：${stem} が見つからない（関数のファイルなら camelCase にする）`,
          },
        ];
  }
  return declarations.classes.length === 0
    ? []
    : [
        {
          file,
          rule: `camelCase のファイルは、クラスを export しない：${declarations.classes.join(', ')} を、PascalCase の別のファイルに出す`,
        },
      ];
}

export function findFileNameViolations(root: string): FileNameViolation[] {
  return ['packages', 'apps', 'architecture', 'deploy']
    .flatMap((dir) => listSourceFiles(path.join(root, dir)))
    .map((full) => path.relative(root, full).split(path.sep).join('/'))
    .flatMap((file) => findFileNameViolationsInSource(file, fs.readFileSync(path.join(root, file), 'utf8')));
}
