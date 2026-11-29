import { describe, expect, it } from 'vite-plus/test';
import type { UseCase } from '../../application/UseCase.ts';

describe('UseCase<Input, Output>', () => {
  it('execute(input) だけを持つ。HTTP・DB を知らない', async () => {
    const double: UseCase<number, number> = { execute: async (input) => input * 2 };

    expect(await double.execute(21)).toBe(42);
  });
});
