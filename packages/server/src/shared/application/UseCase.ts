/** ユースケース。HTTP・DB を知らない（`Input` / `Output` は、plain な TypeScript の型） */
export interface UseCase<Input, Output> {
  execute(input: Input): Promise<Output>;
}
