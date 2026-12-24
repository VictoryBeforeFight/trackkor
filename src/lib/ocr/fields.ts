/** AddForm의 캡처-값 소유권 규칙 — 캡처가 한 번이라도 채운 칸(date/dist/hr)은 사용자가
 * 나중에 고쳐도 계속 "캡처 소유"로 남아서 다음 캡처가 새로 채웁니다. 캡처가 아직 한 번도
 * 안 건드린 채 사용자가 먼저 직접 쓴 칸만 앞으로도 캡처가 건드리지 않습니다. 재검수에서
 * "사용자가 고치면 무조건 잠김"으로 한 번 잘못 구현했던 부분이라, 순수 함수로 빼서
 * 테스트합니다. */
export type FieldKey = "date" | "dist" | "hr";
export const ALL_FIELD_KEYS: readonly FieldKey[] = ["date", "dist", "hr"];
export const FIELD_LABEL: Record<FieldKey, string> = { date: "날짜", dist: "거리·시간", hr: "심박수" };

export interface CaptureStartDecision {
  /** 캡처 소유(=캡처가 아직 안 건드렸거나, 건드린 적 있어서 다시 채울) 칸 — 원래 값으로 되돌립니다. */
  resetKeys: FieldKey[];
  /** 캡처가 건드리기 전에 사용자가 먼저 쓴 칸 — 그대로 둡니다. */
  preservedKeys: FieldKey[];
}

/** 새 캡처를 시작할 때, 잠긴(locked) 칸만 그대로 두고 나머지는 전부 되돌립니다. */
export function decideCaptureStart(locked: ReadonlySet<FieldKey>): CaptureStartDecision {
  const resetKeys: FieldKey[] = [];
  const preservedKeys: FieldKey[] = [];
  for (const k of ALL_FIELD_KEYS) (locked.has(k) ? preservedKeys : resetKeys).push(k);
  return { resetKeys, preservedKeys };
}

/** 사용자가 지금 이 칸을 고쳤을 때, 앞으로 캡처가 다시 건드리지 못하게 잠글지 결정합니다.
 * 캡처가 이 칸을 한 번이라도 채운 적 있으면(everCaptured) 잠그지 않습니다 — 그래야 다음
 * 사진에서 다시 새로 채워집니다. */
export function shouldLockOnEdit(key: FieldKey, everCaptured: ReadonlySet<FieldKey>): boolean {
  return !everCaptured.has(key);
}
