import * as v from 'valibot';
import type { UseCase } from '../../../shared/application/UseCase.ts';
import { toErrorResponse } from '../../../shared/presentation/errorHandler.ts';
import type { CreateSiteInput, SiteOutput } from '../application/dto/siteDTO.ts';
import { createSiteBodySchema } from './schemas.ts';

/** HTTP の応答（ステータスと本文）。アプリの routes が、`c.json(body, status)` で返す */
export interface HttpResult {
  status: number;
  body: unknown;
}

/** 入力（JSON）を検証 → ユースケースを呼ぶ → 応答にする。**HTTP を知るのは、ここ（presentation）だけ** */
export async function createSiteHandler(
  useCase: UseCase<CreateSiteInput, SiteOutput>,
  body: unknown,
): Promise<HttpResult> {
  const parsed = v.safeParse(createSiteBodySchema, body);
  if (!parsed.success) {
    const issues = parsed.issues.map((issue) => issue.message);
    return { status: 400, body: { error: 'ValidationError', message: issues[0], issues } };
  }
  try {
    return { status: 201, body: await useCase.execute(parsed.output) };
  } catch (error) {
    const { status, body: errorBody } = toErrorResponse(error);
    return { status, body: errorBody };
  }
}

export async function listSitesHandler(useCase: UseCase<void, SiteOutput[]>): Promise<HttpResult> {
  try {
    return { status: 200, body: await useCase.execute() };
  } catch (error) {
    const { status, body: errorBody } = toErrorResponse(error);
    return { status, body: errorBody };
  }
}
