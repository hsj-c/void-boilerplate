import * as v from 'valibot';
import { PERMISSIONS } from './permissions.ts';

/** カスタムロールが選べる権限は、カタログにあるものだけ（カタログは `permissions.ts`。依存のない純粋な定数） */
export const permissionSchema = v.picklist(PERMISSIONS);
