/**
 * `begin` の入れ子・並行（同じインスタンスで、`begin` の実行中に、もう一度 `begin` を呼ぶこと）。禁止している。
 * 許すと、新しいトランザクションが 2 本目の接続を待ち、`max: 1` のプールでは、エラーにならずに詰まる（応答が返らない）。
 * ユースケースの中から別のユースケースを呼ぶときは、共通の処理を、`begin` を含まない関数に出す（1 ユースケース = 1 回の `begin`）。
 * 並行して処理したいとき（Queue のメッセージなど）は、処理ごとに、`ClientManager` と `TransactionManager` を `new` する。
 */
export class TransactionAlreadyActiveError extends Error {
  override readonly name = 'TransactionAlreadyActiveError';

  constructor() {
    super(
      'begin の入れ子・並行は禁止です（max: 1 のプールで詰まるため）。1 ユースケース = 1 回の begin にし、共通の処理は begin を含まない関数に出してください。並行して処理するときは、処理ごとに ClientManager と TransactionManager を new してください',
    );
  }
}
