import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  AKEY, AppStorage, AuthState, Race, clearEmailLinkSent, clearPendingAnonLeave, clearPendingRelogin,
  didLoadAuthFail, didLoadStorageFail, didSaveAuthFail, loadAuth, loadEmailLinkSent, loadPendingAnonLeave,
  loadPendingRelogin, loadStorage, saveAuth, saveAuthIfUnchanged, saveEmailLinkSent, savePendingAnonLeave,
  saveStorage, seed as seedStorage,
} from "../lib/storage";
import { Run, computeTier, gradeRank } from "../lib/tier";
import { allSeasonsWithRuns, seasonFinaleDue, type Season } from "../lib/season";
import { kstMonth, todayISO } from "../lib/date";
import {
  BoardRow, Course, DEFAULT_COURSE_SLUG, SB_ON, loadBoard as sbLoadBoard, loadCourse as sbLoadCourse,
  loadCourses as sbLoadCourses, loadMe as sbLoadMe, consumeHash, signOut as sbSignOut, registerAuthPersist,
} from "../lib/supabase";
import { trackTier } from "../lib/analytics";
import {
  checkEmailLinkConfirmed as crewCheckEmailLinkConfirmed, clearTierReportState, crewBackendMode, crewErrorCode,
  crewGet, crewLeave, crewSetTier, decideTierReport, emailLinkSentRecently, ensureCrewDemoReady,
  getCrewDemoFault, isAnonymousSession, isCrewFeatureOn, isDemoAuthState, isPendingAnonLeaveExpired,
  loadTierReportState, pendingAnonCleanupOutcome, saveTierReportState, shouldAttemptTierReport,
  shouldCleanupOldAnonCrew, shouldClearSelfConfirmedPendingLeave, tierReportPayload,
  type CrewMember, type CrewState, type TierReportAttempt, type TierReportState,
} from "../lib/crewClient";
import { isLoggedOut } from "../lib/screenStates";

/** 가짜(검수용) 익명 세션은 진짜 로그인 저장 자리(track_auth_v1)에 저장하면 안 됩니다 —
 * 저장하면 새로고침 때 loadMe/ensureToken이 그 가짜 토큰으로 운영 서버에 요청을 보내고,
 * 검수하는 사람의 진짜 로그인도 지워집니다(검수 피드백). isDemoAuthState 판단 자체는
 * crewClient.ts에 있습니다(단위 테스트 가능하게). 그래서 이런 세션은 메모리(React
 * state)에만 두고 saveAuth를 건너뜁니다 — 새로고침하면 사라지는 게 맞는 동작입니다. */
function saveAuthUnlessDemo(a: AuthState): void {
  if (!isDemoAuthState(a)) saveAuth(a);
}

export function uid(): string {
  return "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export type SheetState =
  | { type: "add"; run?: Run }
  | { type: "detail"; id: string }
  | { type: "auth" }
  | { type: "nick" }
  | { type: "profile" }
  | { type: "tierStart" }
  | { type: "race" }
  | { type: "data" }
  | { type: "picker" }
  | { type: "submit"; id: string }
  | { type: "result"; rec: BoardRow }
  | { type: "norm" }
  | { type: "cardPreview"; canvas: HTMLCanvasElement }
  | { type: "photoUnreadable" }
  | { type: "cardChoice" }
  | { type: "crewCreate" }
  | { type: "crewMenu"; crew: CrewState }
  | { type: "crewRename"; crew: CrewState }
  | { type: "crewConfirm"; crew?: CrewState; action: "delete" | "leave" | "regenInvite" | "loginAsEmail"; email?: string }
  | { type: "crewKickList"; crew: CrewState }
  | { type: "crewKickConfirm"; crew: CrewState; member: CrewMember }
  | null;

export type CrewLoad = { k: "loading" } | { k: "ok"; crew: CrewState | null; offline: boolean } | { k: "error"; offline: boolean };

// 크루 상태를 바꿀 수 있는 시트들 — 이 중 하나가 닫히면 크루 정보를 다시 받습니다(이름 변경,
// 삭제, 나가기, 내보내기, 링크 다시 만들기 모두 여기서 나옵니다). D1에서 Best.tsx가 아니라
// 여기(AppContext)에서 보는 이유: 크루 탭을 안 열어도 티어가 보고돼야 해서 크루 상태 자체를
// 여기로 올렸기 때문입니다.
const CREW_MUTATING_SHEETS = new Set(["crewCreate", "crewMenu", "crewRename", "crewConfirm", "crewKickConfirm"]);

export interface PromoteState {
  tier: NonNullable<ReturnType<typeof computeTier>>;
  isFirst: boolean;
}

interface Ctx {
  S: AppStorage;
  A: AuthState;
  CO: Course | null;
  COURSES: Course[] | null;
  BOARD: BoardRow[] | null;
  boardLoadedAt: number | null;
  boardError: boolean;
  online: boolean;
  reconnected: boolean;
  hash: string;
  crewLoad: CrewLoad;
  reloadCrew: (forUid: string | undefined) => void;
  crewTabActive: boolean;
  setCrewTabActive: (active: boolean) => void;
  sheet: SheetState;
  promote: PromoteState | null;
  seasonFinale: Season | null;
  courseSlug: () => string;
  coName: () => string;
  coKm: () => number;
  mutateS: (fn: (s: AppStorage) => void) => void;
  mutateA: (fn: (a: AuthState) => AuthState) => void;
  openSheet: (s: SheetState) => void;
  closeSheet: () => void;
  setSheetBusy: (busy: boolean) => void;
  toast: string | null;
  showToast: (msg: string) => void;
  openPromote: (tier: NonNullable<ReturnType<typeof computeTier>>, isFirst: boolean) => void;
  closePromote: () => void;
  requestSeasonFinaleCheck: () => void;
  closeSeasonFinale: () => void;
  afterRank: () => void;
  switchCourse: (slug: string) => void;
  maybeShowTierUp: (beforeTier: ReturnType<typeof computeTier>) => boolean;
  startSubmit: (id: string) => void;
  signOut: () => void;
  saveFailed: boolean;
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp must be used within AppProvider");
  return c;
}

function getHash(): string {
  const h = (location.hash || "").replace("#", "");
  return h || "home";
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  // 크루 기능 검수/시험용(?crewDemo=/?crewFault=/?crewNick=) — 가짜 서버 상태를 이 컴포넌트의
  // "첫 렌더" 때(useEffect가 아니라 lazy initializer로) 맞춰 둡니다. useEffect로 두면 자식
  // 화면의 useEffect가 부모보다 먼저 실행돼(React는 자식 effect → 부모 effect 순서), 크루
  // 화면이 마운트되자마자 crewGet을 부르면 시나리오가 준비되기 전이라 "크루 없음"이 나옵니다
  // (검수 피드백). lazy initializer는 렌더 중에, 자식이 그려지기도 전에 한 번 실행됩니다.
  useState(() => { ensureCrewDemoReady(); return null; });
  const [S, setS] = useState<AppStorage>(() => loadStorage());
  const [A, setA] = useState<AuthState>(() => loadAuth());
  const aRef = useRef(A);
  aRef.current = A;
  const sRef = useRef(S);
  sRef.current = S;
  // 부팅 때 저장소를 못 읽었는지(막힌 브라우저·깨진 JSON 등) — 못 읽은 걸 "기록 없음"으로
  // 착각해 티어를 지우는 보고를 보내면 안 되므로(D1 재검수 피드백 5번), 한 번만 고정해 둡니다.
  const storageReadFailedRef = useRef(didLoadStorageFail());
  const [CO, setCO] = useState<Course | null>(null);
  const [COURSES, setCOURSES] = useState<Course[] | null>(null);
  const [BOARD, setBOARD] = useState<BoardRow[] | null>(null);
  const [boardLoadedAt, setBoardLoadedAt] = useState<number | null>(null);
  const [boardError, setBoardError] = useState(false);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [reconnected, setReconnected] = useState(false);
  const [hash, setHash] = useState<string>(() => getHash());
  const hashRef = useRef(hash);
  hashRef.current = hash;
  const [sheet, setSheet] = useState<SheetState>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastSeqRef = useRef(0);
  // 알림 2초(SPEC 공통) — 뒤이어 다른 알림이 오면 그 알림의 타이머만 유효하게(seq로 구분).
  const showToast = useCallback((msg: string) => {
    const seq = ++toastSeqRef.current;
    setToast(msg);
    setTimeout(() => { if (toastSeqRef.current === seq) setToast(null); }, 2000);
  }, []);
  const [promote, setPromote] = useState<PromoteState | null>(null);
  const [seasonFinale, setSeasonFinale] = useState<Season | null>(null);
  const [seasonCheckPending, setSeasonCheckPending] = useState(0);

  const courseCacheRef = useRef<{ slug: string; course: Course } | null>(null);

  const courseSlug = useCallback(() => S.course || DEFAULT_COURSE_SLUG, [S.course]);
  const coName = useCallback(() => (CO && CO.name) || "고구마런", [CO]);
  const coKm = useCallback(() => ((CO && CO.official_distance_m) || 8400) / 1000, [CO]);

  const [saveFailed, setSaveFailed] = useState(false);
  const mutateS = useCallback((fn: (s: AppStorage) => void) => {
    setS((prev) => {
      const next: AppStorage = JSON.parse(JSON.stringify(prev));
      fn(next);
      setSaveFailed(!saveStorage(next));
      return next;
    });
  }, []);
  const mutateA = useCallback((fn: (a: AuthState) => AuthState) => {
    setA((prev) => {
      const next = fn(prev);
      if (isDemoAuthState(next)) return next;
      // 쓰기 직전에 저장소를 다시 읽어, 그 사이 다른 탭이 이미 새 로그인을 저장해 뒀으면
      // (우리가 들고 있던 prev.refresh와 지금 저장소의 refresh가 다르면) 이 변경을 버리고
      // 저장소의 값을 그대로 받아들입니다(D3 재검수 1번) — 안 그러면 백그라운드 갱신 결과가
      // 다른 탭의 새 로그인을 덮어씁니다.
      return saveAuthIfUnchanged(prev.refresh, next);
    });
  }, []);

  // 크루 상태(D1에서 Best.tsx로부터 여기로 올림) — 크루 탭을 안 열어도(홈/기록 탭에 있어도)
  // 기록이 바뀌면 티어가 보고돼야 하므로, 크루를 조회하는 코드 자체가 여기 있어야 합니다.
  const [crewLoad, setCrewLoad] = useState<CrewLoad>({ k: "loading" });
  // 크루 탭이 실제로(코스 탭이 아니라) 열려 있는지 — 푸터 문구를 그때만 바꾸는 데 씀.
  const [crewTabActive, setCrewTabActive] = useState(false);
  const crewReqRef = useRef(0);
  const crewUidRef = useRef(A.uid);
  // crewLoad가 "몇 번째 조회 요청"으로 만들어졌는지 — 티어 보고 직후 서버 값을 비교할 때,
  // 그 조회가 우리 보고보다 나중에 시작된 게 맞는지(=신선한지) 확인하는 데 씀(D1 재검수
  // 피드백: 옛 crewLoad와 비교해서 "성공했는데 또 보냄"이 났던 문제).
  const crewLoadGenRef = useRef(0);
  const reloadCrew = useCallback((forUid: string | undefined) => {
    if (!isCrewFeatureOn()) return;
    // 실제 서버에서는 로그인한 적 없으면(세션 없음) 조회 자체를 보내지 않고 바로 "크루
    // 없음"으로 봅니다(D1 재검수 피드백 7번) — 세션 없이 조회하면 서버가 오류로 끝내서
    // 괜히 "잠시 후 다시 시도해 주세요"가 뜹니다. 가짜(검수용) 서버는 그대로 둡니다 —
    // crewDemo 시나리오는 세션 없이 열어보는 방식이라, 여기서 막으면 그 검수가 깨집니다.
    if (crewBackendMode() === "real" && !aRef.current.token) {
      ++crewReqRef.current; // 세대를 올려서, 먼저 보낸(아직 안 끝난) 조회가 늦게 와도 이 "크루
      // 없음"을 덮어쓰지 못하게 함(D3 재재검수 2번 — 로그아웃 직후 늦게 온 조회가 이전
      // 사람의 크루를 다시 보여주던 문제).
      setCrewLoad({ k: "ok", crew: null, offline: false });
      return;
    }
    const myReq = ++crewReqRef.current;
    setCrewLoad((prev) => (prev.k === "ok" ? prev : { k: "loading" }));
    crewGet(aRef.current).then(
      (c) => {
        if (crewReqRef.current !== myReq) return;
        crewLoadGenRef.current = myReq;
        setCrewLoad({ k: "ok", crew: c, offline: false });
      },
      (e: unknown) => {
        if (crewReqRef.current !== myReq) return;
        const offline = crewErrorCode(e) === "offline";
        setCrewLoad((prev) => (prev.k === "ok" && crewUidRef.current === forUid ? { ...prev, offline } : { k: "error", offline }));
      },
    );
  }, []);
  const reloadCrewRef = useRef(reloadCrew);
  reloadCrewRef.current = reloadCrew;

  // 앱을 처음 열 때 한 번(크루 기능이 켜져 있을 때만) — 크루 탭을 열지 않아도 티어 보고가
  // 되려면 여기서 한 번 받아 둬야 합니다(D1).
  useEffect(() => {
    reloadCrew(aRef.current.uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 로그인한 사람(uid)이 바뀐 때만 다시 받습니다(토큰만 갱신돼도 uid는 그대로라 너무 자주
  // 다시 받지 않게).
  useEffect(() => {
    const prevUid = crewUidRef.current;
    crewUidRef.current = A.uid;
    if (prevUid === A.uid) return;
    setCrewLoad({ k: "loading" });
    reloadCrew(A.uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [A.uid]);

  // 익명 → 메일(이미 쓰는 메일로 재로그인) 전환(D3, 재검수로 재설계) — uid가 실제로 바뀐
  // 걸 보면, 쌓아 둔 옛(익명) 세션으로 crew_leave를 한 번 부릅니다. 크루 id를 아직 모르면
  // (전환되던 그 순간엔 안 물어봤으므로) crew_get으로 먼저 알아내고 저장해 둡니다. 인터넷
  // 끊김/429/5xx면 지우지 않고 다음 실행 때(uid가 또 바뀌거나 앱을 다시 열 때) 다시
  // 시도하되, 7일이 지나면 포기합니다. 쌓아 둔 옛 uid가 사실 "지금 나"면(같은 익명 사용자가
  // 스스로 메일을 연결해 끝낸 경우) 나갈 대상이 아니므로 지우기만 합니다.
  useEffect(() => {
    const pending = loadPendingAnonLeave();
    if (!pending) return;
    if (isPendingAnonLeaveExpired(pending.firstAttemptAt, Date.now())) { clearPendingAnonLeave(); return; }
    const anon = isAnonymousSession(A);
    if (shouldClearSelfConfirmedPendingLeave(pending.oldUid, A.uid, anon)) { clearPendingAnonLeave(); return; }
    if (!shouldCleanupOldAnonCrew(pending.oldUid, A.uid, anon)) return; // 아직 전환이 안 보임 — 다음 기회에
    const oldA: AuthState = { token: pending.oldToken, refresh: pending.oldRefresh, exp: pending.oldExp, uid: pending.oldUid };
    const resolveCrewId: Promise<string | null> = pending.crewId
      ? Promise.resolve(pending.crewId)
      : crewGet(oldA).then((c) => {
          if (c) savePendingAnonLeave({ ...pending, crewId: c.id });
          return c ? c.id : null;
        });
    resolveCrewId
      .then((crewId) => {
        if (!crewId) { clearPendingAnonLeave(); return; } // 크루가 없었음 — 나갈 것도 없음
        const leave = getCrewDemoFault() === "relink_leave_fail" ? Promise.reject(new Error("server")) : crewLeave(oldA, crewId);
        return leave.then(
          () => clearPendingAnonLeave(),
          (e: unknown) => { if (pendingAnonCleanupOutcome(crewErrorCode(e)) === "clear") clearPendingAnonLeave(); },
        );
      })
      .catch((e: unknown) => { if (pendingAnonCleanupOutcome(crewErrorCode(e)) === "clear") clearPendingAnonLeave(); });
    // isAnonymousSession(A)도 deps에 둡니다 — 자기 자신이 메일을 연결해 끝내는 경우 uid는
    // 안 바뀌고 is_anonymous만 바뀌므로, uid만 보면 이 effect가 다시 안 돕니다(재검수 6번).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [A.uid, isAnonymousSession(A)]);

  // 크루를 바꾸는 시트(이름 변경·삭제·나가기·내보내기·링크 다시 만들기·만들기)가 닫히면
  // 다시 받습니다.
  const prevCrewSheetTypeRef = useRef(sheet?.type);
  useEffect(() => {
    const wasMutatingSheet = !!prevCrewSheetTypeRef.current && CREW_MUTATING_SHEETS.has(prevCrewSheetTypeRef.current);
    prevCrewSheetTypeRef.current = sheet?.type;
    if (wasMutatingSheet && !sheet) reloadCrew(crewUidRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  // 크루가 없어지면(나가거나 내보내짐) 보고 상태를 지웁니다 — 안 지우면 같은 크루에 다시
  // 들어왔을 때 crew_id/값이 그대로라 "이미 보냈다"고 보고 다시 보고하지 않습니다
  // (D1 재검수 피드백 3번).
  const lastReportedRef = useRef<{ uid: string; state: TierReportState } | undefined>(undefined);
  const lastFailedRef = useRef<{ uid: string; attempt: TierReportAttempt } | undefined>(undefined);
  useEffect(() => {
    if (crewLoad.k === "ok" && !crewLoad.crew) {
      lastReportedRef.current = undefined;
      lastFailedRef.current = undefined;
      clearTierReportState();
    }
  }, [crewLoad]);

  // 티어 보고(D1) — crewSetTier/tierReportPayload를 이 한 곳에서만 부릅니다. 실제로 보낼지는
  // crew.ts의 decideTierReport(순수 함수) 하나로 결정합니다. 연달아 여러 번 바뀌어도(기록을
  // 여러 개 한꺼번에 지우는 등) 마지막 값 하나만 보고하도록 타이머로 모읍니다.
  // shouldAttemptTierReport()가 꺼져 있으면(기본, 가짜 서버에서 ?crewReport 없을 때) 아무것도
  // 안 함 — 검수용 가짜 시나리오의 티어 값을 덮어쓰지 않기 위해서입니다.
  const reportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reportInFlightRef = useRef(false);
  const crewLoadRef = useRef(crewLoad);
  crewLoadRef.current = crewLoad;
  // 바로 전 보고(성공/실패)를 보낸 시점의 조회 요청 번호 — crewLoadGenRef가 이보다 커야
  // (=우리 보고가 끝난 뒤에 "시작된" 조회여야) 그 조회의 내 tier_name을 믿고 비교합니다.
  // 안 그러면 "방금 성공했는데, 아직 그 응답이 안 들어온 옛 crewLoad와 비교해서 또 보냄"
  // 버그가 납니다(D1 재검수 피드백 — 핵심 원인).
  const reportSettledAtReqRef = useRef(0);
  const scheduleTierReport = useCallback(() => {
    // 값이 디바운스(600ms) 안에 원래대로 돌아와도 앞서 예약한 보고가 나가지 않도록, 판단
    // 전에 먼저 지웁니다(피드백 6번).
    if (reportTimerRef.current) {
      clearTimeout(reportTimerRef.current);
      reportTimerRef.current = null;
    }
    if (reportInFlightRef.current) return; // 끝나면(.finally) 다시 불러서 최신 값으로 판단
    if (!shouldAttemptTierReport()) return;
    const load = crewLoadRef.current;
    if (load.k !== "ok" || !load.crew) return;
    const uidNow = aRef.current.uid;
    if (!uidNow) return;
    const crewId = load.crew.id;
    const payload = tierReportPayload(sRef.current.runs, sRef.current.tierGender, sRef.current.tierBirthYear);
    const month = kstMonth();
    const prev = (lastReportedRef.current && lastReportedRef.current.uid === uidNow)
      ? lastReportedRef.current.state
      : loadTierReportState(uidNow);
    const lastFailed = (lastFailedRef.current && lastFailedRef.current.uid === uidNow)
      ? lastFailedRef.current.attempt
      : undefined;
    // 바로 전 보고가 끝난(성공/실패) 뒤에 "시작된" 조회만 서버 값으로 믿습니다 — 아니면
    // 모름(undefined)으로 둬서, decideTierReport가 prev와 lastFailed만으로 판단하게 합니다.
    const serverFresh = crewLoadGenRef.current > reportSettledAtReqRef.current;
    const serverTierName = serverFresh ? (load.crew.members.find((m) => m.is_me)?.tier_name ?? null) : undefined;
    const needsReport = decideTierReport({
      prev, lastFailed, next: payload, crewId, currentMonth: month,
      serverTierName, storageReadFailed: storageReadFailedRef.current,
    });
    if (!needsReport) return;
    reportTimerRef.current = setTimeout(() => {
      reportTimerRef.current = null;
      reportInFlightRef.current = true;
      crewSetTier(aRef.current, crewId, payload.tier_name, payload.tier_until).then(
        () => {
          reportSettledAtReqRef.current = crewReqRef.current;
          const nextState: TierReportState = { crew_id: crewId, tier_name: payload.tier_name, tier_until: payload.tier_until, reportedMonth: month };
          lastReportedRef.current = { uid: uidNow, state: nextState };
          lastFailedRef.current = undefined;
          saveTierReportState(uidNow, nextState);
          reloadCrewRef.current(uidNow); // 신선한 crew_get을 받아 둬야 다음 판단이 정확함
        },
        (e: unknown) => {
          reportSettledAtReqRef.current = crewReqRef.current;
          // 실패하면 "실패한 값"을 기억해 두고, 같은 값은 다시 보내지 않습니다(피드백 1번
          // 재검수 — 서버가 계속 아파도 모든 사용자가 계속 두드리면 안 됨). 앱을 새로
          // 열거나(메모리라 자동으로 비워짐), 인터넷이 다시 연결되거나, 값이 바뀌면만
          // 다시 시도됩니다. 단, 이미 이 크루의 멤버가 아니게 됐으면(나가거나 내보내진
          // 뒤) 남은 보고/실패 상태를 지우고 크루를 다시 받음.
          const code = crewErrorCode(e);
          if (code === "not_a_member" || code === "crew_not_found") {
            lastReportedRef.current = undefined;
            lastFailedRef.current = undefined;
            clearTierReportState();
            reloadCrewRef.current(uidNow);
          } else {
            lastFailedRef.current = {
              uid: uidNow,
              attempt: { crew_id: crewId, tier_name: payload.tier_name, tier_until: payload.tier_until, reportedMonth: month },
            };
          }
        },
      ).finally(() => {
        reportInFlightRef.current = false;
        scheduleTierReport(); // 끝나면 최신 값으로 다시 판단(보내는 동안 값이 바뀐 경우를 위해)
      });
    }, 600);
  }, []);
  const scheduleTierReportRef = useRef(scheduleTierReport);
  scheduleTierReportRef.current = scheduleTierReport;
  useEffect(() => {
    scheduleTierReportRef.current();
    return () => {
      if (reportTimerRef.current) {
        clearTimeout(reportTimerRef.current);
        reportTimerRef.current = null;
      }
    };
  }, [crewLoad, S.runs, S.tierGender, S.tierBirthYear]);

  // ensureToken이 백그라운드에서 갱신한 세션(새 access/refresh 토큰)을 바로 저장/반영 —
  // 이게 없으면 submitRecord/createProfile/crew RPC가 갱신해 받은 새 토큰이 메모리에서만
  // 쓰이고 사라져서, 다음 요청이 또 옛(이미 써버린) refresh 토큰으로 갱신을 시도하게 됩니다.
  useEffect(() => {
    return registerAuthPersist((oldRefresh, next) => {
      mutateA((cur) => {
        // 지금 저장된 세션이 이 갱신을 보낸 그 세션이 아니면(그사이 로그아웃했거나 다른
        // 계정으로 로그인했거나, 다른 계정을 갱신한 결과면) 버립니다 — 검수 피드백:
        // 안 그러면 갱신 결과가 지금 로그인을 통째로 덮어씁니다. token/refresh/exp/uid만
        // 바꾸고 nick/pending/flash 등은 지금 상태를 그대로 둡니다.
        if (cur.refresh !== oldRefresh) return cur;
        return { ...cur, token: next.token, refresh: next.refresh, exp: next.exp, uid: next.uid };
      });
    });
  }, [mutateA]);

  // 다른 탭이 로그인 저장소(track_auth_v1)를 바꾸면 이 탭의 메모리도 바로 맞춥니다(D3
  // 재검수 1번) — 안 그러면 이 탭이 들고 있는 옛 세션(예: 다른 탭에서 "이미 쓰는 메일"로
  // 로그인하기 전의 익명 세션)으로 계속 갱신을 시도하다가, 그 결과가 다른 탭의 새 로그인을
  // 덮어씁니다. 같은 탭에서의 변경은 storage 이벤트가 안 와서(브라우저 표준 동작) 영향
  // 없습니다.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key !== AKEY) return;
      let next: AuthState = {};
      if (e.newValue) {
        try { next = JSON.parse(e.newValue); } catch { return; }
      }
      setA(next);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const openSheet = useCallback((s: SheetState) => setSheet(s), []);
  // 확인 창이 요청을 보내는 동안 잠그는 플래그 — 그동안은 바깥 누르기/Escape/"취소"로도
  // 못 닫게 해야 합니다(검수 피드백: 삭제 요청 중 취소를 눌러도 삭제가 그대로 됨). ref라서
  // closeSheet 자체는 다시 만들 필요 없이 그대로 최신 값을 봅니다.
  const sheetBusyRef = useRef(false);
  const setSheetBusy = useCallback((busy: boolean) => { sheetBusyRef.current = busy; }, []);
  const closeSheet = useCallback(() => {
    if (sheetBusyRef.current) return;
    setSheet(null);
    setS((cur) => {
      if (hashRef.current === "best") {
        // afterRank는 아래에서 selectedSlug 기준으로 다시 불려짐(afterRank 참조)
        queueMicrotask(() => afterRankRef.current && afterRankRef.current());
      }
      return cur;
    });
  }, []);
  const openPromote = useCallback((tier: NonNullable<ReturnType<typeof computeTier>>, isFirst: boolean) => {
    setPromote({ tier, isFirst });
  }, []);
  const closePromote = useCallback(() => setPromote(null), []);
  const closeSeasonFinale = useCallback(() => setSeasonFinale(null), []);
  // 앱을 처음 열 때(부팅 체인에서)와, 켜 둔 채 날짜가 지나고 돌아올 때(visibilitychange)
  // "확인할 차례"만 켜 둡니다. 실제로 띄우는 건 아래 effect에서 sheet/promote가 바뀔 때마다 다시
  // 보고 — 이 함수 자체는 호출 시점의 sheet/promote를 보지 않아서, 부팅 체인처럼 setSheet 직후
  // 같은 틱에 불려도(아직 다시 그려지기 전이라 sheet가 옛 값인) 겹쳐 뜨는 일이 없습니다.
  const requestSeasonFinaleCheck = useCallback(() => setSeasonCheckPending((n) => n + 1), []);

  const loadCourseCached = useCallback(
    (slug: string): Promise<Course | null> => {
      if (courseCacheRef.current && courseCacheRef.current.slug === slug) {
        return Promise.resolve(courseCacheRef.current.course);
      }
      return sbLoadCourse(slug).then((c) => {
        if (c) courseCacheRef.current = { slug, course: c };
        return c;
      });
    },
    []
  );

  const afterRankRef = useRef<() => void>(() => {});
  const afterRank = useCallback(() => {
    if (!SB_ON) return;
    const slug = courseSlug();
    Promise.all([
      COURSES ? Promise.resolve(COURSES) : sbLoadCourses().then((rows) => { setCOURSES(rows); return rows; }),
      loadCourseCached(slug).then((c) => { setCO(c); return c; }),
    ])
      .then(() => sbLoadBoard(slug))
      .then((rows) => {
        setBOARD(rows);
        setBoardLoadedAt(Date.now());
        setBoardError(false);
      })
      // 조회 자체가 실패했을 때(오프라인 등)는 이전에 받아 둔 목록(BOARD)을 지우지 않습니다 —
      // 지우면 "아직 기록이 없는 코스"와 "못 불러온 것"이 똑같이 빈 목록으로 보여서 구분이 안 됨.
      .catch(() => setBoardError(true));
  }, [COURSES, courseSlug, loadCourseCached]);
  afterRankRef.current = afterRank;

  // 메일 연결(D3, 재검수로 재설계) — 익명 사용자가 앱으로 돌아왔을 때(visibilitychange)
  // 메일의 링크를 눌렀는지 확인합니다. 저장소를 먼저 읽어서, 다른 탭이 이미 로그인/연결을
  // 끝내 놓았으면(메모리가 아직 그 전 값일 수 있음) 그 값부터 메모리에 반영하고 이번엔
  // 더 하지 않습니다. 메일을 보낸 적이 있고(24시간 안) 아직 익명일 때만, GET으로 먼저
  // 물어서(갱신 토큰을 안 씀) 실제로 바뀌었을 때만 한 번 갱신합니다 — 안 그러면 돌아올
  // 때마다 갱신 토큰을 써서(재검수 2번) 두 탭이 동시에 쓰면 세션이 끊길 수 있습니다.
  // 저장소 읽기/쓰기가 못 미더운 브라우저이거나(재재검수 2번) 지금 세션이 가짜(데모)면,
  // 저장소와 비교하지 않고 메모리의 세션을 그대로 씁니다 — 저장소 값을 믿고 메모리를
  // 덮어쓰면, 저장이 막힌 브라우저에서 방금 한 로그인이 "저장소의 옛(또는 빈) 값"에 밀려
  // 풀립니다. 가짜 세션은 애초에 저장되지 않으니 저장소 값으로 바꾸면 안 됩니다.
  const checkEmailLinkConfirmed = useCallback(() => {
    if (!isCrewFeatureOn()) return;
    const mem = aRef.current;
    const untrustedStorage = didLoadAuthFail() || didSaveAuthFail() || isDemoAuthState(mem);
    let cur = mem;
    if (!untrustedStorage) {
      const stored = loadAuth();
      if (stored.token !== mem.token || stored.refresh !== mem.refresh || stored.uid !== mem.uid) {
        setA(stored);
        return;
      }
      cur = stored;
    }
    if (!isAnonymousSession(cur) || !cur.uid) return;
    if (!emailLinkSentRecently(loadEmailLinkSent(), cur.uid, Date.now())) return;
    crewCheckEmailLinkConfirmed(cur).then((r) => {
      if (!r.ok || !r.confirmed) return; // 오프라인/아직 안 눌렀음 — 다음 visibilitychange에 다시 봄
      mutateA((c) => (c.refresh === cur.refresh ? r.A : c)); // 그 사이 바뀌었으면 버림
      clearEmailLinkSent();
      showToast("메일을 연결했어요.");
    }).catch(() => {});
  }, [mutateA, showToast]);

  // 앱을 켜 둔 채 날짜가 지나고 돌아올 때(탭 전환, 화면 끔 등) 시즌 마무리를 다시 확인하고,
  // 메일 연결 여부도 같이 봅니다.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState !== "visible") return;
      requestSeasonFinaleCheck();
      checkEmailLinkConfirmed();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [requestSeasonFinaleCheck, checkEmailLinkConfirmed]);

  // 확인할 차례(seasonCheckPending)가 됐을 때만, 그리고 sheet/promote가 바뀔 때마다 다시 봐서
  // 승급 화면이나 다른 시트(로그인 링크 처리로 연 제출 시트 포함)가 떠 있지 않을 때 한 번 띄웁니다.
  // 부팅 체인에서 setSheet 직후 같은 틱에 확인 요청이 와도, 이 effect는 sheet 상태가 실제로
  // 반영된 다음 렌더에서 돌기 때문에 시트와 겹쳐 뜨는 일이 없습니다.
  useEffect(() => {
    if (!seasonCheckPending) return;
    if (promote || sheet) return;
    setS((cur) => {
      const seasons = allSeasonsWithRuns(cur.runs, cur.tierGender, cur.tierBirthYear, todayISO());
      const due = seasonFinaleDue(seasons, cur.seasonSeen);
      if (!due) return cur;
      setSeasonFinale(due);
      const next = { ...cur, seasonSeen: due.key };
      setSaveFailed(!saveStorage(next));
      return next;
    });
  }, [seasonCheckPending, promote, sheet]);

  // 온라인/오프라인 — 끊겼다가 돌아오면 afterRank와 크루 정보를 다시 받아서 오프라인 띠가
  // 자연히 풀리게 함(크루 쪽은 탭을 보고 있지 않아도 다시 받습니다 — 검수 피드백: 띠는
  // 탭을 안 봐도 online 자체로 뜨므로, 다시 연결됐을 때도 탭과 상관없이 갱신돼야 함).
  useEffect(() => {
    function onOnline() {
      setOnline(true);
      if (hashRef.current === "best") afterRankRef.current();
      // 재연결되면 실패 기억을 지워서, 서버가 다시 멀쩡해졌을 때 같은 값이라도 다시
      // 시도하게 합니다(D1 재검수 피드백 — "값이 바뀔 때만 재시도" 규칙의 예외).
      lastFailedRef.current = undefined;
      reloadCrewRef.current(crewUidRef.current);
    }
    function onOffline() { setOnline(false); }
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => { window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); };
  }, []);

  // 오프라인 띠(오프라인이거나 조회 실패)가 떠 있다가 사라지는 순간(원인이 뭐든) "다시 연결됐어요"를
  // 2초 보여 줍니다 — 브라우저가 오프라인이었는지, 조회만 실패했는지는 가리지 않습니다.
  const bannerWasShowingRef = useRef(false);
  useEffect(() => {
    const showing = !online || boardError;
    if (bannerWasShowingRef.current && !showing) {
      setReconnected(true);
      const t = setTimeout(() => setReconnected(false), 2000);
      bannerWasShowingRef.current = showing;
      return () => clearTimeout(t);
    }
    bannerWasShowingRef.current = showing;
  }, [online, boardError]);

  const switchCourse = useCallback(
    (slug: string) => {
      if (slug === courseSlug()) return;
      mutateS((s) => {
        s.course = slug;
        s.bestTier = "all";
      });
      setCO(null);
      setBOARD(null);
      courseCacheRef.current = null;
    },
    [courseSlug, mutateS]
  );

  const startSubmit = useCallback(
    (id: string) => {
      if (!SB_ON) { alert("랭킹은 아직 준비 중이에요."); return; }
      loadCourseCached(courseSlug()).then((c) => {
        setCO(c);
        if (!c) { alert("코스 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요."); return; }
        // setA의 업데이터 안에서 setSheet를 부르면, React가 업데이터를 아직 안 돌렸을 때
        // 다음 줄이 옛 상태를 보는 경쟁이 생길 수 있어 — aRef로 최신 A를 밖에서 먼저 읽고 판단합니다.
        const curA = aRef.current;
        // 익명(크루용 임시 계정)도 로그아웃과 똑같이 로그인 시트부터 보여줍니다 — 서버가
        // 막아서 "권한이 없어요"만 보고 끝나는 제출 시트를 먼저 열면 안 됩니다(검수 피드백).
        if (isLoggedOut(curA.token, isAnonymousSession(curA))) { const next = { ...curA, pending: id }; setA(next); saveAuthUnlessDemo(next); setSheet({ type: "auth" }); return; }
        if (!curA.nick) { const next = { ...curA, pending: id }; setA(next); saveAuthUnlessDemo(next); setSheet({ type: "nick" }); return; }
        setSheet({ type: "submit", id });
      });
    },
    [courseSlug, loadCourseCached]
  );

  const signOut = useCallback(() => {
    const next = sbSignOut();
    setA(next);
    saveAuth(next);
    setBOARD(null);
    // 로그아웃하면 쌓아 둔 재로그인/나가기 표시도 지웁니다(D3 재검수 6번) — 안 지우면
    // 나중에 이 기기에서 다른 계정으로 로그인했을 때, 그 계정이 엉뚱하게 옛 크루에서
    // 나가게 될 수 있습니다.
    clearPendingRelogin();
    clearPendingAnonLeave();
    clearEmailLinkSent();
  }, []);

  const maybeShowTierUp = useCallback(
    (beforeTier: ReturnType<typeof computeTier>): boolean => {
      let shown = false;
      setS((cur) => {
        const afterTier = computeTier(cur.runs, cur.tierGender, cur.tierBirthYear);
        if (!afterTier) return cur;
        // 휴식 중이던 티어가 새 기록으로 돌아오면, 등급이 올랐는지와 상관없이 항상 보여주고
        // 비교할 이전 티어가 없는 것으로 봐서 "승급" 대신 처음 공개하는 문구를 씁니다.
        const recoveredFromResting = !!beforeTier?.resting && !afterTier.resting;
        const improved = recoveredFromResting || !beforeTier || gradeRank(afterTier.grade.name) > gradeRank(beforeTier.grade.name);
        let next = cur;
        if (!cur.tierResultSeen) {
          next = { ...cur, tierResultSeen: true };
          setSaveFailed(!saveStorage(next));
          trackTier("result");
        } else if (improved) {
          trackTier("up");
        }
        if (improved) {
          shown = true;
          setPromote({ tier: afterTier, isFirst: !beforeTier || recoveredFromResting });
        }
        return next;
      });
      return shown;
    },
    []
  );

  // 해시 변경 감지
  useEffect(() => {
    function onHashChange() {
      setHash(getHash());
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // 랭킹 탭에 들어오면 보드를 불러옴 (코스/로그인 상태가 바뀌어도 다시)
  useEffect(() => {
    if (hash === "best") afterRank();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hash, S.course, A.token, A.nick]);

  // 탭을 옮기면(해시가 바뀌면) 스크롤을 맨 위로 — 단, 그 해시 변경이 시트를 연 것이면(#tier,
  // 홈 "기록 추가하기") Sheet의 scroll-lock/복원을 건드리지 않게 건너뜁니다.
  useEffect(() => {
    if (!sheet) window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hash]);

  // Escape로 시트/승급 화면 닫기
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (promote) closePromote();
        else if (seasonFinale) closeSeasonFinale();
        else if (sheet) closeSheet();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheet, promote, seasonFinale, closeSheet, closePromote, closeSeasonFinale]);

  // 부팅: 매직링크 토큰 소비 → 프로필/코스 로딩
  const bootedRef = useRef(false);
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    const { A: a2, shouldLoadMe } = SB_ON ? consumeHash(A) : { A, shouldLoadMe: false };
    if (a2 !== A) {
      // 메일의 링크가 "이미 쓰는 메일로 로그인" 중 다른 탭/창에서 열렸을 수 있어, 이 전환이
      // 그 재로그인 때문인지는 저장소의 표시(track_pending_relogin_v1)로만 압니다(D3
      // 재검수 5번) — 그 표시가 이 탭이 방금 읽은 옛(익명) uid와 맞을 때만, "세션이 바뀌기
      // 직전" 그 세션(=여기 A, 이 탭이 부팅 때 저장소에서 읽은 가장 신선한 값)을 그대로
      // 옮겨 담습니다. uid가 실제로 바뀌었을 때만 의미가 있고(같은 uid면 스스로 메일을
      // 연결해 끝낸 것이지 재로그인이 아님), 그 경우의 정리는 shouldClearSelfConfirmedPendingLeave가 맡습니다.
      if (a2.uid && a2.uid !== A.uid) {
        const relogin = loadPendingRelogin();
        if (relogin && relogin.oldUid === A.uid && isAnonymousSession(A) && A.token && A.refresh && A.exp) {
          savePendingAnonLeave({ oldUid: A.uid, oldToken: A.token, oldRefresh: A.refresh, oldExp: A.exp, firstAttemptAt: Date.now() });
          clearPendingRelogin();
        }
      }
      setA(a2);
      saveAuth(a2);
      // consumeHash가 history.replaceState로 #best로 바꿨지만 replaceState는
      // hashchange를 안 일으켜서 hash 상태가 옛 값(#access_token=.../#error=...)에 그대로 남음 — 직접 맞춤
      setHash(getHash());
    }
    if (!SB_ON) { requestSeasonFinaleCheck(); return; }
    // 기다릴 제출 시트가 없으면(대기 중인 pending도, 막 처리할 매직링크도 없으면) 서버 응답을
    // 기다리지 않고 바로 확인합니다 — 느린 네트워크에서 체인이 오래 걸려도 마무리는 그만큼 늦게
    // 뜨지 않게. pending/매직링크가 있을 때는 그 처리가 끝난 뒤(아래 finally)에만 확인합니다 —
    // "확인할 차례" 표시만 켜 두는 request라서, 체인이 setSheet를 부른 바로 다음 틱에 불려도
    // sheet 상태가 실제로 반영된 다음 렌더에서 effect가 보고 판단하니 시트와 겹치지 않습니다.
    const waitingOnLogin = shouldLoadMe || !!a2.pending;
    if (!waitingOnLogin) requestSeasonFinaleCheck();
    (shouldLoadMe ? sbLoadMe(a2) : Promise.resolve(a2))
      .then((a3) => {
        return loadCourseCached(courseSlug()).then((c) => {
          setCO(c);
          if (a3.token && !a3.nick) return sbLoadMe(a3);
          return a3;
        });
      })
      .then((a4) => {
        // flash는 건드리지 않고, 그 사이(코스 로딩 중) 로그아웃했거나 다시 로그인해서
        // prev.uid가 부팅 때와 달라졌으면 a4(이 체인이 불러온 값)로 덮어쓰지 않습니다 —
        // uid가 그대로일 때만 실제로 불러온 nick을 합치고, pending 제출 시트도 그때만 엽니다.
        // setA의 업데이터 안에서 openSubmit을 정하면 React가 업데이터를 아직 안 돌렸을 때
        // 바로 아래 if가 옛 값(null)을 볼 수 있어 — aRef로 최신 A를 밖에서 먼저 읽고 판단합니다.
        const prev = aRef.current;
        if (prev.uid !== a4.uid) return;
        let merged: AuthState = { ...prev, nick: a4.nick };
        let openSubmit: string | null = null;
        if (merged.pending && merged.token && merged.nick) {
          openSubmit = merged.pending;
          const { pending, ...rest } = merged;
          merged = rest;
        }
        setA(merged);
        saveAuth(merged);
        if (hashRef.current === "best") afterRank();
        if (openSubmit) setSheet({ type: "submit", id: openSubmit });
      })
      .catch(() => {})
      .finally(() => { if (waitingOnLogin) requestSeasonFinaleCheck(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      S, A, CO, COURSES, BOARD, boardLoadedAt, boardError, online, reconnected, hash, crewLoad, reloadCrew, crewTabActive, setCrewTabActive, sheet, promote, seasonFinale,
      courseSlug, coName, coKm,
      mutateS, mutateA, openSheet, closeSheet, setSheetBusy, toast, showToast, openPromote, closePromote, requestSeasonFinaleCheck, closeSeasonFinale,
      afterRank, switchCourse, maybeShowTierUp, startSubmit, signOut, saveFailed,
    }),
    [S, A, CO, COURSES, BOARD, boardLoadedAt, boardError, online, reconnected, hash, crewLoad, reloadCrew, crewTabActive, sheet, promote, seasonFinale, courseSlug, coName, coKm, mutateS, mutateA, openSheet, closeSheet, setSheetBusy, toast, showToast, openPromote, closePromote, requestSeasonFinaleCheck, closeSeasonFinale, afterRank, switchCourse, maybeShowTierUp, startSubmit, signOut, saveFailed]
  );

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export { seedStorage };
