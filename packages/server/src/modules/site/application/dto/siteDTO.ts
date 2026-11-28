// 入出力の DTO（plain な TypeScript の型。Valibot・HTTP に依存しない）
export interface CreateSiteInput {
  name: string;
}

export interface SiteOutput {
  id: string;
  name: string;
}
