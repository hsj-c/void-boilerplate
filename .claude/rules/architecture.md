---
description: アーキテクチャのルール（Void の規約を最外周にした、モジュール単位のレイヤード・オニオン）
globs: ["packages/**", "apps/*/routes/**", "apps/*/middleware/**", "apps/*/queues/**", "apps/*/crons/**", "apps/*/pages/**/*.server.ts", "apps/*/src/**", "architecture/**"]
---

# アーキテクチャ

**Void の規約を最外周に置き、その内側に、モジュール単位のレイヤード（オニオン）アーキテクチャを収める。** 迷ったら Void の推奨に合わせ、層の規則は、その内側で適用する。

- **最外周（Void の規約）**: `apps/<app>/routes/`、`pages/**/*.server.ts`（loader / action）、`middleware/`、`queues/`、`crons/`。**薄い接着だけ。**
  Void の型パイプライン（Drizzle のスキーマ → ハンドラ・loader の戻り値 → 型付き `fetch` / `InferProps`）を使う。
- **その内側（`packages/server`）**: 業務の本体。**内側は外側を知らない。** Void・React に依存させない。
- **`packages/shared`**: ブラウザにも配信される Valibot スキーマ・型・定数。`permissions.ts` は、依存のない純粋な定数（domain が import できる）。

## フォルダ構成（`packages/server/src`）

```
shared/                    全モジュール共通
  domain/                  errors/（DomainError・NotFoundError・ConflictError・ValidationError・TenantNotFoundError）
                           valueObjects/（money = Valibot、jstDate = @internationalized/date、uuid = Valibot）、ITransactionManager（Port）
  application/             UseCase<Input, Output>（インターフェース）
  infrastructure/db/       Drizzle のクライアント・トランザクション管理・RLS の SQL・テナントの設定、schema/（テーブルの正本）
  presentation/            errorHandler（DomainError → HTTP のステータス）
  tests/                   helpers/（testDatabase）・unit/・integration/（全モジュール共通のテスト）
modules/<名前>/            ← 新しいモジュールは、この形を複製する（手本: site）
  domain/                  エンティティ・Port（I〇〇Repository）・ドメインエラー・業務ルール（純粋）
  application/             dto/（Input・Output。plain な TypeScript の型）と useCases/（クラス。UseCase を実装）
  infrastructure/          persistence/（〇〇DrizzleRepository・〇〇InMemoryRepository）、外部サービスのクライアント
  presentation/            schemas.ts（Valibot）と〇〇Handlers.ts（HTTP の入出力。ステータスを決めるのはここだけ）
  tests/                   unit/・integration/
di/                        requestScope.ts（リクエストごとの組み立て。手で new する）
```

## 層と依存

依存は、必ず**外 → 内**。内側の層は、外側を import しない。

```
Presentation ─┐
              ├──▶ Application ──▶ Domain
Infrastructure┘                      ▲
              └──────────────────────┘  (Port を実装)
```

| 層 | 責務 | 依存してよいもの | 禁止 |
|---|---|---|---|
| **Domain** | エンティティ・値・Port・業務ルール（純粋。検証は Valibot のスキーマが正本）。時刻は引数で受け取る | 標準ライブラリ・純粋なライブラリ（`valibot` = 検証、`@internationalized/date` = 日付）・依存のない共有（`@club/shared/permissions`）だけ。I/O・フレームワークに依存しない純粋なライブラリは、`architecture/rules.ts` の許可リストに明示して足せる。標準の機能で手書きするより、ライブラリで足りるなら、ライブラリを使う | Hono / Drizzle / Void / Node など一切 |
| **Application** | ユースケース（クラス。`UseCase<Input, Output>`）。Port 経由で読み・書き、domain で判断する。**1 ユースケース = 1 回の `begin`** | Domain のみ | Hono / Drizzle / Valibot |
| **Infrastructure** | Port の実装（Drizzle のリポジトリ、InMemory、外部サービス）、トランザクション管理、RLS | Domain（Port を実装）+ Drizzle | Hono / Application / Presentation |
| **Presentation** | HTTP の入出力: 入力の**形式**の検証（Valibot。内容の業務ルールは domain が正本）→ ユースケースの呼び出し → 応答（ステータス・本文）の決定 | Application + Domain（型のみ）+ Valibot / Hono | Drizzle（直接アクセス）/ Infrastructure |
| **di** | リクエストごとの組み立て（composition root） | すべての層 | |
| `apps/<app>/routes` など | Void の規約どおりの受け口。**`createRequestScope` で組み立て → presentation の handler を呼ぶ → `c.json(body, status)`** | 上のすべて（Void・Hono を使ってよい） | |
| `apps/<app>/pages`, `components` | 画面（React、SSR なし）。`.server.ts` は loader / action | `@club/shared`、`void/client`、`components/ui/` のラッパー | **サーバー専用（`void/db`、`@club/server`、`pg` など）は import しない。React Aria は `components/ui/` の中でだけ import する**（ページや他の部品は、ラッパーを使う） |

- **Domain・Application 層では、HTTP を一切意識しない。**ドメインのエラー（`DomainError` のサブクラス）は、意味だけを持つ。HTTP のステータスへの変換は、`shared/presentation/errorHandler.ts`（Presentation）だけが行う。
- **モジュール同士は、直接 import しない**（独立）。`shared` は、モジュールを知らない。モジュールをまたぐ連携は、`di/` か、最外周で組み立てる。
- ファイル名の規則（クラス = PascalCase、関数 = camelCase、インターフェース = 名前そのまま）は `CLAUDE.md`「データ・コーディング規約」。

**内側は外側を一切知らない。** `architecture/architecture.test.ts`（`rules.ts`・`fileNames.ts`・`transactions.ts`）で機械的に強制されており、破るとテストが落ちる（`vp run test:unit`）。
層・モジュールを追加・変更したら `architecture/rules.ts` も更新すること。テストを緩めず、設計を直す。

## 設計の方針

1. **DI コンテナは使わない**: 依存は、コンストラクタ・引数で手で渡す（`di/requestScope.ts`）。ports の実装（リポジトリ・`TransactionManager`・`ClientManager`）とユースケースは、書籍「DDD ハンズオン」の方式のクラス。Domain は純粋関数・値。
2. **読み取りも書き込みも、ユースケースを通す**: RLS は、テナントを設定したトランザクションの中でだけ読ませるため、読み取りも `begin` の中で行う。
3. **トランザクションは `ITransactionManager` で管理する**（書籍の方式。Prisma を Drizzle に置き換えたもの）: Port は `shared/domain/ITransactionManager`（`begin(callback)`）、実装は `shared/infrastructure/db/DrizzleTransactionManager`。`begin` が `db.transaction` を張り、`DrizzleClientManager` に `tx` をセットしてからコールバックを実行し、終わると `db` に戻す。
   リポジトリ（`SiteDrizzleRepository` が手本）は、`ClientManager` をコンストラクタで受け取り、各メソッドの冒頭で `getClient()` を呼ぶ。ユースケースは、`begin` のコールバックの中でリポジトリを呼ぶだけで、`tx` を知らない。
   書籍からの変更は 3 つだけ: ①`begin` の第 3 引数 `setup`（開始直後に RLS のテナントを設定）②リセットを `finally` にした ③入れ子・並行の `begin` を `TransactionAlreadyActiveError` で禁止。
   **`new` は、リクエストごとに、ミドルウェアで行う**（シングルトンにしない。Workers は並行して複数のリクエストを処理するので、別のリクエストの `tx` を使ってしまう）。**`begin` の入れ子・並行は禁止**（`max: 1` のプールで詰まる）。共通の処理は、`begin` を含まない関数に出す。実行時のガード・`architecture/transactions.ts`（AST）・Oxlint の `no-restricted-imports`（`void/db`）で止める。`begin` の外のクエリは、テナントがないので RLS で失敗する（安全側）。ハンドラ・リポジトリは `void/db` の `db` を直接使わない。
4. **テナントは、domain に出さない**: `tenant_id` は、インフラ（リポジトリが `current_setting('app.tenant_id')` を入れる。RLS が一致を強制する）の事情。エンティティは、テナントを持たない。
5. **Void の型パイプラインを壊さない**: Drizzle のスキーマ（`shared/infrastructure/db/schema`）が正本。`apps/*/db/schema.ts` が `@club/server/schema` を再 export する。ハンドラ・loader の戻り値の型は、そのままクライアントへ届く（`Date` などシリアライズで変わる型に注意）。
6. **Void のリソース推論のため、`void/queues` `void/db` `void/storage` などの import は最外周（`apps/*`）に置く**。Void は `apps/*` の `routes/` `pages/` `queues/` `crons/` `middleware/` `src/` だけを走査してバインディングを推論する（`packages/` は走査されない。`packages/` が Void に依存しないルールとも一致する）。

## テナントとトランザクション

- **`void db generate` は、スキーマの差分しか作れない**（`--custom` がない）。関数などの手書きのマイグレーションは、SQL・ジャーナル（`meta/_journal.json`）・スナップショット（前のものの複製。`id` / `prevId` を連鎖）を、`drizzle-kit --custom` と同じ形で手で足す（手本: `*_tenant_lookup`）。**`void db reset` は関数を消さない**ので、関数は `CREATE OR REPLACE` にする。
- テナントに属するテーブルは、マイグレーションの末尾に `tenantTableRlsSql('<table>')`（`shared/infrastructure/db/rls.ts`）を追記する。適用漏れは結合テストが検知する。
- Queue consumer・Cron は管理用ロール（RLS をバイパス）で動く。テナントの条件は SQL で明示し、他テナントに触れないことをテストで確認する。
- 認証系の API（`getAuth(c).api.*`）は、テナントのトランザクション中に呼ばない（詰まる）。対象外のルートで行う。

## 割引ルール（新しい料金ルールは追加で拡張する）

新しい割引は、ルールを 1 つ足す（`domain/`）。既存を書き換えない。

```ts
// 例（フェーズ 8 で型を確定する）
interface DiscountRule {
  code: string;
  isApplicable(ctx: BillingContext): boolean;
  amount(ctx: BillingContext): Yen;
  exclusionGroup: string | null;
  effectivePeriod: Period;
}
```

マスタ（DB）が持つのは **金額・適用期間・排他グループ**だけ。**要件の判定ロジックをマスタの JSON や DSL で表現しない**（自作言語になる）。

## テスト

詳細は `.claude/rules/testing.md`。

- `domain/` は単体テスト（DB・Void を起動しない）。ユースケースは、InMemory のリポジトリと、`begin` をそのまま呼ぶ最小の `TransactionManager` で単体テストし、リポジトリ・トランザクションは、**実 Postgres** の結合テストで検証する。
- 金額を変える PR には、必ず回帰テストを追加する。正解データは実データを手計算したもの。
- 取消・返金・遅延請求・二重入金を後回しにしない。正常系だけの請求は現場で使えない。
