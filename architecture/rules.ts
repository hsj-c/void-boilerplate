import fs from 'node:fs';
import path from 'node:path';
import { extractImports, listSourceFiles } from './imports.ts';

export interface Violation {
  file: string;
  specifier: string;
  rule: string;
}

const isTestFile = (file: string) =>
  /\.test\.(ts|tsx)$/.test(file) ||
  file.includes(`${path.sep}test${path.sep}`) ||
  file.includes(`${path.sep}tests${path.sep}`);
const matches = (specifier: string, pattern: string) =>
  pattern.endsWith('/*') ? specifier.startsWith(pattern.slice(0, -1)) : specifier === pattern;
const anyMatch = (specifier: string, patterns: readonly string[]) => patterns.some((p) => matches(specifier, p));

interface PackageRule {
  /** リポジトリのルートからの相対ディレクトリ（src 配下だけを検査する。テストは対象外） */
  dir: string;
  /** import してよい外部パッケージ・ワークスペースパッケージ（相対パスは自パッケージ内のみ許可） */
  allow: readonly string[];
  why: string;
}

/**
 * packages/* は Void・React に依存させない（フレームワーク非依存。CLAUDE.md「Void の使い方」）。
 * 依存の向き: apps → server → shared（内側は外側を知らない）。
 * server の中は、層ごとの規則（下の `SERVER_LAYERS`）で、依存の向きを守る。
 */
export const PACKAGE_RULES: readonly PackageRule[] = [
  { dir: 'packages/shared/src', allow: ['valibot'], why: 'shared は最も内側（valibot のみ）' },
];

/** 依存のない純粋な共有。domain が import してよい（外部ライブラリを import しない） */
const PURE_SHARED_FILES = ['packages/shared/src/permissions.ts'];

type Layer = 'domain' | 'application' | 'infrastructure' | 'presentation' | 'di';

interface LayerRule {
  /** 外部パッケージ・ワークスペースパッケージ（相対パスは、下の `relative` で検査する） */
  externals: readonly string[];
  /** 相対パスで import してよい層（同じモジュール、または shared の中） */
  relative: readonly Layer[];
  why: string;
}

/**
 * server の層（参考: Presentation / Infrastructure → Application → Domain。外 → 内）。
 * - Domain: 標準ライブラリ・純粋なライブラリ（Valibot・@internationalized/date）・依存のない共有（`@club/shared/permissions`）だけ。HTTP・DB・フレームワークを一切知らない
 * - Application: Domain だけ。HTTP を意識しない
 * - Infrastructure: Domain（Port を実装する）+ Drizzle。Application・Presentation・Hono は不可
 * - Presentation: Application + Domain + Valibot / Hono。Drizzle・Infrastructure を直接使わない
 * - di: 組み立て（composition root）。すべての層を import してよい
 */
const SERVER_LAYERS: Record<Layer, LayerRule> = {
  domain: {
    // I/O・フレームワークに依存しない、純粋なライブラリだけ（Valibot = 検証、@internationalized/date = 日付）。足すときは、ここに明示する
    externals: ['valibot', '@internationalized/date', '@club/shared/permissions'],
    relative: ['domain'],
    why: 'domain は標準ライブラリ・純粋なライブラリ（Valibot・@internationalized/date）・依存のない共有（@club/shared/permissions）だけ。HTTP・DB・フレームワークを知らない',
  },
  application: { externals: [], relative: ['domain', 'application'], why: 'application は domain だけを知る' },
  infrastructure: {
    externals: ['drizzle-orm', 'drizzle-orm/*'],
    relative: ['domain', 'infrastructure'],
    why: 'infrastructure は domain（Port の実装）と Drizzle だけ。application / presentation / Hono を知らない',
  },
  presentation: {
    externals: ['valibot', 'hono', 'hono/*'],
    relative: ['domain', 'application', 'presentation'],
    why: 'presentation は application と domain を知る。infrastructure / Drizzle を直接使わない',
  },
  di: {
    externals: [],
    relative: ['domain', 'application', 'infrastructure', 'presentation', 'di'],
    why: 'di は組み立てだけ',
  },
};

const LAYERS = Object.keys(SERVER_LAYERS) as Layer[];

interface Place {
  /** `shared` / `modules/<名前>` / `di` */
  scope: string;
  layer: Layer;
}

/** packages/server/src の中のファイル（または、その import 先）の、置き場所（スコープと層）。テスト・層に属さないものは undefined */
function placeOf(srcRoot: string, file: string): Place | undefined {
  const parts = path.relative(srcRoot, file).split(path.sep);
  if (parts[0] === 'di') return { scope: 'di', layer: 'di' };
  const scopeLength = parts[0] === 'modules' ? 2 : parts[0] === 'shared' ? 1 : 0;
  if (scopeLength === 0) return undefined;
  const layer = parts[scopeLength] as Layer;
  return LAYERS.includes(layer) ? { scope: parts.slice(0, scopeLength).join('/'), layer } : undefined;
}

/** ブラウザに配信されるコード（pages / components）が import してはいけないサーバー専用のもの */
export const CLIENT_FORBIDDEN: readonly string[] = [
  'void/db',
  'void/auth',
  'void/env',
  'void/queues',
  'void/storage',
  'void/kv',
  'hono',
  'hono/*',
  'pg',
  'drizzle-orm',
  'drizzle-orm/*',
  'stripe',
  '@club/server',
  '@club/server/*',
];

const WORKSPACE_APPS = ['admin', 'liff'];

/** React Aria は、アプリの components/ui/（自分たちの薄いラッパー）の中でだけ import する */
const isReactAria = (specifier: string) =>
  specifier === 'react-aria' || specifier.startsWith('react-aria-') || specifier.startsWith('react-aria/');

function relativeEscapes(file: string, specifier: string, rootDir: string): boolean {
  if (!specifier.startsWith('.')) return false;
  const target = path.resolve(path.dirname(file), specifier);
  const relative = path.relative(rootDir, target);
  return relative.startsWith('..') || path.isAbsolute(relative);
}

const isZod = (specifier: string) => specifier === 'zod' || specifier.startsWith('zod/');

export function findViolations(root: string): Violation[] {
  const violations: Violation[] = [];
  const add = (file: string, specifier: string, rule: string) =>
    violations.push({ file: path.relative(root, file), specifier, rule });
  const imports = (file: string) => extractImports(fs.readFileSync(file, 'utf8'));

  for (const rule of PACKAGE_RULES) {
    const dir = path.join(root, rule.dir);
    const packageRoot = path.dirname(dir);
    for (const file of listSourceFiles(dir)) {
      for (const specifier of imports(file)) {
        if (specifier.startsWith('.')) {
          if (relativeEscapes(file, specifier, packageRoot))
            add(file, specifier, `${rule.dir}: 他パッケージを相対パスで import しない`);
          continue;
        }
        if (isZod(specifier)) continue; // zod は下の全体のルールで 1 回だけ報告する
        if (!anyMatch(specifier, rule.allow)) add(file, specifier, `${rule.dir}: ${rule.why}`);
      }
    }
  }

  // server: 層ごとの規則（domain / application / infrastructure / presentation / di）と、モジュール間・shared → modules の禁止
  const serverRoot = path.join(root, 'packages/server');
  const serverSrc = path.join(serverRoot, 'src');
  for (const file of listSourceFiles(serverSrc)) {
    if (isTestFile(file)) continue;
    const from = placeOf(serverSrc, file);
    for (const specifier of imports(file)) {
      if (isZod(specifier)) continue;
      if (specifier.startsWith('.')) {
        if (relativeEscapes(file, specifier, serverRoot)) {
          add(file, specifier, 'packages/server: 他パッケージを相対パスで import しない');
          continue;
        }
        const to = from && placeOf(serverSrc, path.resolve(path.dirname(file), specifier));
        if (!from || !to) continue;
        const rule = SERVER_LAYERS[from.layer];
        const sameOrShared = to.scope === from.scope || to.scope === 'shared';
        if (from.scope !== 'di' && !sameOrShared) {
          add(
            file,
            specifier,
            `packages/server: ${from.scope} は ${to.scope} を直接 import しない（モジュール同士は独立。shared は、モジュールを知らない）`,
          );
        } else if (!rule.relative.includes(to.layer)) {
          add(file, specifier, `packages/server/${from.layer}: ${rule.why}（${to.layer} は import できない）`);
        }
        continue;
      }
      const externals = from
        ? SERVER_LAYERS[from.layer].externals
        : ['valibot', 'drizzle-orm', 'drizzle-orm/*', '@club/shared', '@club/shared/*'];
      if (!anyMatch(specifier, externals)) {
        add(
          file,
          specifier,
          `packages/server${from ? `/${from.layer}` : ''}: ${from ? SERVER_LAYERS[from.layer].why : '層に属さないファイルは、valibot / drizzle-orm / @club/shared だけ'}`,
        );
      }
    }
  }

  // 依存のない純粋な共有（domain が import してよい）は、何も import しない
  for (const relativeFile of PURE_SHARED_FILES) {
    const file = path.join(root, relativeFile);
    if (!fs.existsSync(file)) continue;
    for (const specifier of imports(file))
      add(file, specifier, `${relativeFile}: 依存のない純粋な共有は、何も import しない（domain が import するため）`);
  }

  for (const app of WORKSPACE_APPS) {
    const appRoot = path.join(root, 'apps', app);
    const otherApps = WORKSPACE_APPS.filter((a) => a !== app);
    for (const file of listSourceFiles(appRoot)) {
      const clientSide =
        /^(pages|components)[\\/]/.test(path.relative(appRoot, file)) &&
        !/\.server\.(ts|tsx)$/.test(file) &&
        !isTestFile(file);
      if (/^(pages|routes|middleware|queues|crons)[\\/]/.test(path.relative(appRoot, file)) && isTestFile(file)) {
        add(
          file,
          '(ファイル)',
          `apps/${app}: テストを pages / routes / middleware / queues / crons に置かない（ルートとして扱われる）。tests/ に置く`,
        );
      }
      for (const specifier of imports(file)) {
        if (otherApps.some((other) => specifier === `@club/${other}` || specifier.startsWith(`@club/${other}/`))) {
          add(file, specifier, `apps/${app}: 別のアプリを import しない（共有するものは packages/ へ）`);
        }
        if (specifier.startsWith('.') && relativeEscapes(file, specifier, appRoot)) {
          add(
            file,
            specifier,
            `apps/${app}: アプリの外を相対パスで import しない（packages/* はパッケージ名で import する）`,
          );
        }
        const relativeToApp = path.relative(appRoot, file);
        if (isReactAria(specifier) && !isTestFile(file) && !/^components[\\/]ui[\\/]/.test(relativeToApp)) {
          add(
            file,
            specifier,
            `apps/${app}: React Aria は components/ui/ のラッパーの中でだけ import する。ページや他の部品は、ラッパーを使う`,
          );
        }
        if (clientSide && anyMatch(specifier, CLIENT_FORBIDDEN)) {
          add(
            file,
            specifier,
            `apps/${app}: pages / components（ブラウザに配信される）からサーバー専用のものを import しない。.server.ts か routes/ に置く`,
          );
        }
      }
    }
  }

  for (const file of listSourceFiles(path.join(root, 'packages')).concat(listSourceFiles(path.join(root, 'deploy')))) {
    for (const specifier of imports(file)) {
      if (
        WORKSPACE_APPS.some(
          (app) =>
            specifier === `@club/${app}` || specifier.startsWith(`@club/${app}/`) || /(^|\/)apps\//.test(specifier),
        )
      ) {
        add(file, specifier, 'packages / deploy は apps に依存しない');
      }
    }
  }
  for (const dir of ['apps', 'packages', 'deploy']) {
    for (const file of listSourceFiles(path.join(root, dir))) {
      for (const specifier of imports(file)) {
        if (isZod(specifier)) add(file, specifier, 'バリデーションは Valibot に統一する（zod を直接 import しない）');
      }
    }
  }
  return violations;
}
