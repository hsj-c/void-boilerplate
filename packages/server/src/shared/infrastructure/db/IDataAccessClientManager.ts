/** データアクセスのクライアントを保持する。`begin` の中では、トランザクション用のクライアントに差し替わる */
export interface IDataAccessClientManager<T> {
  setClient(client: T): void;
  getClient(): T;
}
