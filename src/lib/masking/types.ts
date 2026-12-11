type RequiredMaskType =
  | "주민번호"
  | "외국인등록번호"
  | "여권번호"
  | "운전면허번호"
  | "계정비밀번호"
  | "인증키"
  | "상세주소";
type RecommendedMaskType = "휴대전화번호" | "카드번호";
type ManualMaskType = "가린정보";
export type MaskType = RequiredMaskType | RecommendedMaskType | ManualMaskType;

export const MASK_OFFICIAL_NAMES: Record<
  Exclude<MaskType, ManualMaskType>,
  string
> = {
  주민번호: "주민등록번호",
  외국인등록번호: "외국인등록번호",
  여권번호: "여권번호",
  운전면허번호: "운전면허번호",
  계정비밀번호: "계정 비밀번호",
  인증키: "인증키(API 키·토큰)",
  상세주소: "상세 주소",
  휴대전화번호: "휴대전화번호",
  카드번호: "카드번호",
};

type MaskKind = "required" | "recommended" | "manual";

export type MaskItem = Readonly<{
  placeholder: string;
  type: MaskType;
  required: boolean;
  kind: MaskKind;
  officialName: string;
}>;

export type Segment =
  | { kind: "text"; text: string }
  | { kind: "placeholder"; text: string }
  | { kind: "mask"; item: MaskItem; original: readonly Segment[] };

export type MaskDraft = Readonly<{
  segments: readonly Segment[];
  reserved: ReadonlySet<string>;
}>;

export type TextSelection = Readonly<{ start: number; end: number }>;

export type DetectedMatch = Readonly<{
  start: number;
  end: number;
  value: string;
  type: Exclude<MaskType, ManualMaskType>;
  required: boolean;
}>;

type RestoreState = "restored" | "partial" | "masked";

export type RestoreResult = Readonly<{
  text: string;
  state: RestoreState;
  reason?: "unissued" | "altered" | "missing_map" | "ok";
}>;

export type MappingTable = ReadonlyMap<string, string>;
