import { useEffect, useRef, useState } from "react";
import {
  codePointLength,
  crewErrorCode,
  crewGet,
  crewJoin,
  crewNickOf,
  crewNicknameError,
  crewPreview,
  ensureCrewAuth,
  isCrewFeatureOn,
  type CrewErrorCode,
  type CrewPreview as CrewPreviewT,
} from "../lib/crewClient";
import type { AuthState } from "../lib/storage";
import { isCrewInviteToken } from "../lib/crewLink";
import { isInAppBrowser, isIOSSafariNotStandalone } from "../lib/crewUA";
import { crewErrorMessage } from "../lib/crewMessages";
import { withEunNeun } from "../lib/josa";
import { tierImg } from "../lib/tier";
import { Wordmark } from "../components/Logo";
import { CheckGlyph, LinkGlyph, XGlyph } from "../components/crewIcons";
import CrewExceptionScreen from "../components/CrewExceptionScreen";
import { useApp } from "../state/AppContext";

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="72" height="72" fill="none" stroke="var(--muted)" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M9.5 14.5l5-5M8 9l-1.5 1.5a3.5 3.5 0 0 0 5 5L13 14M16 15l1.5-1.5a3.5 3.5 0 0 0-5-5L11 10" />
      <path d="M3 21l18-18" opacity=".55" />
    </svg>
  );
}
function PeopleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="72" height="72" fill="none" stroke="var(--muted)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3.4" /><path d="M3 20c0-3.6 2.7-5.6 6-5.6s6 2 6 5.6" />
      <circle cx="17.5" cy="9" r="2.6" /><path d="M15.5 14.6c2.6.3 4.5 2 4.5 5.4" />
    </svg>
  );
}
function WifiOffIcon() {
  return (
    <svg viewBox="0 0 24 24" width="72" height="72" fill="none" stroke="var(--muted)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 2l20 20M8.5 9.3a9.5 9.5 0 0 1 10 0M5 6a13.5 13.5 0 0 1 4.8-2.6M12 17.3a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM5.5 12.6a9.5 9.5 0 0 1 2.6-1.9" />
    </svg>
  );
}
/** 그 밖의(오프라인이 아닌) 연결 실패 — "잠시 후 다시 시도해 주세요" 화면에서 씁니다. */
function AlertIcon() {
  return (
    <svg viewBox="0 0 24 24" width="72" height="72" fill="none" stroke="var(--muted)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" /><path d="M12 7.5v6" /><circle cx="12" cy="17" r="1.3" fill="var(--muted)" stroke="none" />
    </svg>
  );
}

type Phase =
  | { k: "loading" }
  | { k: "inapp" }
  | { k: "off" }
  | { k: "preview"; data: CrewPreviewT }
  | { k: "invalid" }
  | { k: "offlineNoData" }
  | { k: "loadError" }
  | { k: "full"; name: string }
  | { k: "already"; mine: string };

/** SPEC v1.4 §4/§5/§8 — 초대받은 사람 화면. 전체 화면, 아래 메뉴 없음(Shell이 라우팅만 하고
 * 헤더·탭바는 그리지 않습니다 — App.tsx 참고). */
export default function CrewInvite({ token }: { token: string }) {
  const { A, mutateA, online, reloadCrew } = useApp();
  const [phase, setPhase] = useState<Phase>({ k: "loading" });
  const [nick, setNick] = useState("");
  const [composing, setComposing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [joinErr, setJoinErr] = useState<CrewErrorCode | null>(null);
  const submittingRef = useRef(false);

  const existingNick = crewNickOf(A);
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const standalone =
    typeof navigator !== "undefined" &&
    ((navigator as unknown as { standalone?: boolean }).standalone === true ||
      (typeof matchMedia !== "undefined" && matchMedia("(display-mode: standalone)").matches));
  const showPwaHint = isIOSSafariNotStandalone(ua, standalone);

  function load() {
    if (!isCrewFeatureOn()) { setPhase({ k: "off" }); return; }
    if (isInAppBrowser(ua)) { setPhase({ k: "inapp" }); return; }
    // 실제 서버의 p_invite_token은 uuid 컬럼이라, 모양부터 틀린 토큰은 물어볼 것도 없이 바로
    // "쓸 수 없는 링크"로 보냅니다(검수 피드백 — 400으로 돌아올 수 있는 요청을 아예 안 보냄).
    if (!isCrewInviteToken(token)) { setPhase({ k: "invalid" }); return; }
    setPhase({ k: "loading" });
    crewPreview(token).then(
      (data) => setPhase(data ? { k: "preview", data } : { k: "invalid" }),
      (e: unknown) => setPhase(crewErrorCode(e) === "offline" ? { k: "offlineNoData" } : { k: "loadError" }),
    );
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [token]);

  function doJoin(previewName: string) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setJoinErr(null);
    let authedA: AuthState = A;
    ensureCrewAuth(A)
      .then((r) => {
        if (!r.ok) return Promise.reject(new Error(r.reason));
        authedA = r.A;
        if (r.A !== A) mutateA(() => r.A);
        return crewJoin(r.A, token, existingNick || nick);
      })
      .then(() => {
        // mutateA는 함수형으로 — crewJoin 안에서 토큰이 갱신됐을 수 있어서(ensureToken의
        // registerAuthPersist가 AppContext의 A를 이미 최신으로 바꿔 둠), 여기서 잡아 둔 옛
        // A(또는 r.A)를 그대로 덮어쓰면 그 갱신을 되돌려서 이미 써버린 refresh 토큰이 저장되고
        // 다음에 앱을 열 때 세션이 끊깁니다(검수 피드백 — 만들기 시트와 같은 이유).
        if (!existingNick) mutateA((cur) => ({ ...cur, nick: nick.trim() }));
        // 크루 상태(D1에서 AppContext로 올림)는 가입 시트가 아니라 이 화면이 닫히는 거라
        // CREW_MUTATING_SHEETS로 자동으로 다시 안 받아져서, 여기서 직접 다시 받습니다.
        reloadCrew(authedA.uid);
        location.hash = "best";
      })
      .catch((e: unknown) => {
        const code = crewErrorCode(e);
        if (code === "crew_full") {
          setPhase({ k: "full", name: previewName });
        } else if (code === "already_in_crew") {
          // 지금(인증된) 세션으로 다시 물어보고, 그마저 실패하면 이름 없이 보여줍니다(검수
          // 피드백 — 전에는 처음 A를 썼고 실패 처리가 아예 없었음).
          crewGet(authedA).then(
            (mine) => setPhase({ k: "already", mine: mine?.name || "" }),
            () => setPhase({ k: "already", mine: "" }),
          );
        } else if (code === "invite_invalid") {
          setPhase({ k: "invalid" });
        } else {
          setJoinErr(code);
        }
      })
      .finally(() => {
        submittingRef.current = false;
        setSubmitting(false);
      });
  }

  function copyLink() {
    navigator.clipboard?.writeText(location.href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  if (phase.k === "off") {
    return (
      <CrewExceptionScreen
        icon={<PeopleIcon />}
        title={<>크루 기능은 아직<br />준비 중이에요</>}
        body="조금만 기다려 주세요."
        actions={<button className="btn" type="button" onClick={() => (location.hash = "home")}>TRACK 열기</button>}
      />
    );
  }
  if (phase.k === "inapp") {
    return (
      <div className="crewfull">
        <Wordmark />
        <div className="crewinapp">
          <h1>사파리나 크롬으로<br />열어 주세요</h1>
          <p>카카오톡이나 인스타 안에서 열린 화면에서는 크루에 들어갈 수 없어요.</p>
          <ol className="steps">
            <li><span className="n">1</span>오른쪽 위나 아래의 메뉴 버튼을 눌러요</li>
            <li><span className="n">2</span>&apos;다른 브라우저로 열기&apos;를 골라요</li>
            <li><span className="n">3</span>사파리나 크롬에서 참여하기를 눌러요</li>
          </ol>
          <button className="btn ghost" type="button" onClick={copyLink}><LinkGlyph />{copied ? "복사했어요" : "링크 복사"}</button>
          <p className="fine">메뉴가 안 보이면 링크를 복사해 브라우저 주소창에{"\u00A0"}붙여 넣어 주세요.</p>
        </div>
      </div>
    );
  }
  if (phase.k === "invalid") {
    return (
      <CrewExceptionScreen
        icon={<LinkIcon />}
        title={<>더 이상 쓸 수 없는<br />링크예요</>}
        body="크루장이 링크를 새로 만들었을 수 있어요. 크루장에게 새 링크를 받아 주세요."
        actions={<button className="btn" type="button" onClick={() => (location.hash = "home")}>TRACK 열기</button>}
      />
    );
  }
  if (phase.k === "offlineNoData") {
    return (
      <CrewExceptionScreen
        icon={<WifiOffIcon />}
        title="인터넷에 연결해 주세요"
        body="크루 정보를 받으려면 인터넷이 필요해요."
        actions={<button className="btn" type="button" onClick={load}>다시 시도</button>}
      />
    );
  }
  if (phase.k === "loadError") {
    return (
      <CrewExceptionScreen
        icon={<AlertIcon />}
        title="잠시 후 다시 시도해 주세요."
        actions={<button className="btn" type="button" onClick={load}>다시 시도</button>}
      />
    );
  }
  if (phase.k === "full") {
    return (
      <CrewExceptionScreen
        icon={<PeopleIcon />}
        title={<>{withEunNeun(phase.name)}<br />50명이 꽉 찼어요</>}
        body="크루는 50명까지예요. 자리가 나면 같은 링크로 들어올 수 있어요."
        actions={<button className="btn" type="button" onClick={() => (location.hash = "home")}>TRACK 열기</button>}
      />
    );
  }
  if (phase.k === "already") {
    const shown = phase.mine.endsWith("크루") ? phase.mine.slice(0, -2) : phase.mine;
    return (
      <CrewExceptionScreen
        icon={<PeopleIcon />}
        title={phase.mine ? <>이미 {shown}<br />크루에 있어요</> : <>이미 다른<br />크루에 있어요</>}
        body="크루는 하나만 들 수 있어요. 옮기려면 지금 크루에서 나간 뒤 이 링크를 다시 열어 주세요."
        actions={<>
          <button className="btn ghost" type="button" onClick={() => (location.hash = "best")}>지금 크루 보기</button>
          <button className="btn" type="button" onClick={() => (location.hash = "home")}>닫기</button>
        </>}
      />
    );
  }
  if (phase.k === "loading") {
    return (
      <div className="crewfull">
        <Wordmark />
        <div className="crewexcept"><p>불러오는 중…</p></div>
      </div>
    );
  }

  const { data } = phase;
  const nickClientErr = !composing && nick.length > 0 ? crewNicknameError(nick) : null;
  const nickServerErr = joinErr === "nickname_invalid" || joinErr === "nickname_taken" ? joinErr : null;
  const nickShownErr = nickClientErr || nickServerErr;
  const nickValid = !!existingNick || crewNicknameError(nick) === null;
  const canJoin = !submitting && online && nickValid && !nickServerErr;

  return (
    <div className="crewfull">
      <Wordmark />
      <div className="crewinvite">
        <div className="medalpodium sm">
          <img src={tierImg("실버", 1, "s")} alt="" width={68} height={68} />
          <img src={tierImg("골드", 1, "s")} alt="" width={68} height={68} />
          <img src={tierImg("플래티넘", 1, "s")} alt="" width={68} height={68} />
        </div>
        <p className="tag">크루 초대</p>
        <h1>{data.name}</h1>
        <p className="cnt">{data.member_count}명</p>

        <div className="info">
          <p className="t">크루원에게 보이는 것</p>
          <p className="i yes"><CheckGlyph />닉네임과 티어, 이번 달 승급이 보여요</p>
          <p className="i no"><XGlyph />점수, 기록, 나이, 성별은 보이지 않아요</p>
        </div>

        {existingNick ? (
          <>
            <div className="nickfixed" aria-readonly="true">{existingNick}</div>
            <p className="hint">지금 쓰는 닉네임으로 참여해요.</p>
          </>
        ) : (
          <div className="field crew">
            <label htmlFor="iNick">닉네임 <span className="cnt">{codePointLength(nick)}/12</span></label>
            <input
              id="iNick"
              className={nickShownErr ? "bad" : ""}
              value={nick}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(e) => { setComposing(false); setNick([...(e.target as HTMLInputElement).value].slice(0, 12).join("")); }}
              onChange={(e) => {
                const v = e.target.value;
                setNick(composing ? v : [...v].slice(0, 12).join(""));
                setJoinErr(null);
              }}
              placeholder="예: 여의도불꽃"
            />
            {nickShownErr && <p className="msg">{crewErrorMessage(nickShownErr)}</p>}
          </div>
        )}

        <button className="join" type="button" aria-disabled={!canJoin} disabled={!canJoin} onClick={() => doJoin(data.name)}>
          {submitting ? "참여하는 중…" : "참여하기"}
        </button>
        <p className="hint" style={{ textAlign: "center" }}>티어가 아직 없어도 들어갈 수 있어요.</p>
        {!online && <p className="crewerr" style={{ textAlign: "center" }}>인터넷에 연결한 뒤 다시 해 주세요.</p>}
        {online && joinErr && !nickServerErr && <p className="crewerr" style={{ textAlign: "center" }}>{crewErrorMessage(joinErr)}</p>}

        {showPwaHint && (
          <div className="pwaline">
            <p>홈 화면에 추가한 TRACK을 쓰고 있나요? 링크를 복사해 앱의 랭킹 탭에{"\u00A0"}붙여 넣어 주세요.</p>
            <button type="button" onClick={copyLink}><LinkGlyph />{copied ? "복사했어요" : "링크 복사"}</button>
          </div>
        )}
      </div>
      <div className="spacer" />
    </div>
  );
}
