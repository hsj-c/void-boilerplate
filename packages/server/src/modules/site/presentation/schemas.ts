import * as v from 'valibot';

// HTTP の入出力のスキーマ（Valibot）。**形式（型）だけ**を検証する。内容の業務ルール（空・長さなど）は、domain（`siteNameSchema`）が正本。
// フォームと共有する必要が出たら、ブラウザにも配信される `@club/shared` に移す
export const createSiteBodySchema = v.object({
  name: v.string('拠点名は文字列で指定してください'),
});

export const siteResponseSchema = v.object({ id: v.string(), name: v.string() });
