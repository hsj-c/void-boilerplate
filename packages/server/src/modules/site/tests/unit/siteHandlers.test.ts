import { describe, expect, it } from 'vite-plus/test';
import type { UseCase } from '../../../../shared/application/UseCase.ts';
import { ConflictError } from '../../../../shared/domain/errors/ConflictError.ts';
import { ValidationError } from '../../../../shared/domain/errors/ValidationError.ts';
import type { CreateSiteInput, SiteOutput } from '../../application/dto/siteDTO.ts';
import { createSiteHandler, listSitesHandler } from '../../presentation/siteHandlers.ts';

const site: SiteOutput = { id: 's1', name: '中央競技場' };
const createdBy = (execute: UseCase<CreateSiteInput, SiteOutput>['execute']): UseCase<CreateSiteInput, SiteOutput> => ({
  execute,
});

describe('createSiteHandler（HTTP の入出力。ここだけが HTTP を知る）', () => {
  it('正しい入力なら、ユースケースを呼び、201 と作った拠点を返す', async () => {
    const result = await createSiteHandler(
      createdBy(async (input) => ({ id: 's1', name: input.name })),
      { name: '中央競技場' },
    );

    expect(result).toEqual({ status: 201, body: site });
  });

  it('入力の形式が違えば（name が無い・文字列でない）、ユースケースを呼ばず、400 を返す', async () => {
    let called = false;
    const useCase = createdBy(async () => {
      called = true;
      return site;
    });

    const missing = await createSiteHandler(useCase, {});
    const wrongType = await createSiteHandler(useCase, { name: 123 });
    const notObject = await createSiteHandler(useCase, 'x');

    expect(called).toBe(false);
    expect([missing.status, wrongType.status, notObject.status]).toEqual([400, 400, 400]);
  });

  it('内容の検証は domain の仕事: ValidationError が投げられたら、400 と、その日本語のメッセージを返す', async () => {
    const result = await createSiteHandler(
      createdBy(async () => Promise.reject(new ValidationError('拠点名は必須です'))),
      { name: '' },
    );

    expect(result).toEqual({ status: 400, body: { error: 'ValidationError', message: '拠点名は必須です' } });
  });

  it('ドメインのエラーは、意味に応じたステータスにする（重複は 409）。想定外は 500 で、内部のメッセージを出さない', async () => {
    const conflict = await createSiteHandler(
      createdBy(async () => Promise.reject(new ConflictError('拠点名が重複しています'))),
      { name: 'x' },
    );
    const unexpected = await createSiteHandler(
      createdBy(async () => Promise.reject(new Error('db-internal failed'))),
      { name: 'x' },
    );

    expect(conflict.status).toBe(409);
    expect(unexpected.status).toBe(500);
    expect(JSON.stringify(unexpected.body)).not.toContain('db-internal');
  });
});

describe('listSitesHandler', () => {
  it('ユースケースの結果を、200 で返す', async () => {
    const result = await listSitesHandler({ execute: async () => [site] });

    expect(result).toEqual({ status: 200, body: [site] });
  });
});
