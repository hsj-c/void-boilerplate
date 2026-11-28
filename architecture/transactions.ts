import fs from 'node:fs';
import path from 'node:path';
import { parseAst } from 'vite-plus';
import { listSourceFiles } from './imports.ts';

/**
 * `begin`（`ITransactionManager`）の使い方の検査。次の 2 つは禁止（実行時は `TransactionAlreadyActiveError` が止める）:
 * 1. `begin` のコールバックの中の `begin`（入れ子。関数をまたいでも、字面で入っていれば検出する）
 * 2. `Promise.all` / `allSettled` / `race` / `any` の中の `begin`（並行）
 * 検出できるのは、字面の入れ子だけ。別の関数・別のファイルをまたぐ入れ子（ユースケース A が B を呼ぶ）は、実行時のガードが止める。
 * テスト（`test` / `tests`）は、わざと入れ子にしてガードを確かめるので、対象外。
 */
export interface TransactionViolation {
  file: string;
  line: number;
  rule: string;
}

type Node = { type: string; start: number; [key: string]: unknown };
const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';

const PROMISE_COMBINATORS = new Set(['all', 'allSettled', 'race', 'any']);

function memberCall(node: Node): { object: Node; name: string } | undefined {
  if (node.type !== 'CallExpression') return undefined;
  const callee = node.callee;
  if (!isNode(callee) || callee.type !== 'MemberExpression' || callee.computed) return undefined;
  const { object, property } = callee as unknown as { object: Node; property: Node & { name?: string } };
  return property.type === 'Identifier' && typeof property.name === 'string'
    ? { object, name: property.name }
    : undefined;
}

const isBeginCall = (node: Node) => memberCall(node)?.name === 'begin';

function isPromiseCombinator(node: Node): boolean {
  const call = memberCall(node);
  return (
    !!call &&
    call.object.type === 'Identifier' &&
    (call.object as Node & { name?: string }).name === 'Promise' &&
    PROMISE_COMBINATORS.has(call.name)
  );
}

const RULES = {
  nested:
    'begin のコールバックの中で begin を呼んでいる（入れ子は禁止。1 ユースケース = 1 回の begin にし、共通の処理は begin を含まない関数に出す）',
  parallel:
    'Promise.all などの中で begin を呼んでいる（並行は禁止。処理ごとに ClientManager と TransactionManager を new する）',
};

export function findBeginViolationsInSource(source: string, file: string): TransactionViolation[] {
  if (!source.includes('begin')) return [];
  const lang = file.endsWith('x') ? 'tsx' : 'ts';
  const ast = parseAst(source, { lang }) as unknown as Node;
  const violations: TransactionViolation[] = [];
  const lineOf = (offset: number) => source.slice(0, offset).split('\n').length;

  const walk = (node: Node, insideBegin: boolean, insideCombinator: boolean) => {
    const begin = isBeginCall(node);
    if (begin && insideBegin) violations.push({ file, line: lineOf(node.start), rule: RULES.nested });
    if (begin && insideCombinator) violations.push({ file, line: lineOf(node.start), rule: RULES.parallel });
    const nextBegin = insideBegin || begin;
    const nextCombinator = insideCombinator || isPromiseCombinator(node);
    for (const value of Object.values(node)) {
      const children = Array.isArray(value) ? value : [value];
      for (const child of children) if (isNode(child)) walk(child, nextBegin, nextCombinator);
    }
  };
  walk(ast, false, false);
  return violations;
}

const TEST_DIR = /(^|\/)(test|tests)\//;

export function findTransactionViolations(root: string): TransactionViolation[] {
  const files = ['packages', 'apps'].flatMap((dir) => listSourceFiles(path.join(root, dir)));
  return files
    .map((full) => path.relative(root, full).split(path.sep).join('/'))
    .filter((file) => !TEST_DIR.test(file) && !/\.test\.[a-z]+$/.test(file))
    .flatMap((file) => findBeginViolationsInSource(fs.readFileSync(path.join(root, file), 'utf8'), file));
}
