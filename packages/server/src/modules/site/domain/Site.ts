/** 拠点（会場・教室）。テナントの配下。**テナントは、domain に出さない**（分離は、インフラの RLS の仕事） */
export interface Site {
  id: string;
  name: string;
}

/** 新しい拠点（`id` は、保存するときに、DB が採番する） */
export interface NewSite {
  name: string;
}
