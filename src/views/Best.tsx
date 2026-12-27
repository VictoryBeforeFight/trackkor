import { fmtTime } from "../lib/pace";
import { TIERS, eligibleRuns, normalized, paceTier, cHi, cLo, SB_ON, loadCourse as sbLoadCourse, loadBoard as sbLoadBoard } from "../lib/supabase";
import { decideRankBanner, isLoggedOut } from "../lib/screenStates";
import { computeTier, TIER_ART } from "../lib/tier";
import { crewErrorCode, crewGet, isAnonymousSession, isCrewFeatureOn, type CrewState } from "../lib/crewClient";
import CrewEmpty from "./CrewEmpty";
import CrewScreen from "./CrewScreen";
import type { AuthState } from "../lib/storage";

function loggedOutForRanking(A: AuthState): boolean {
  return isLoggedOut(A.token, isAnonymousSession(A));
}
import { useApp } from "../state/AppContext";
import SeedBanner from "../components/SeedBanner";
import { useEffect, useRef, useState } from "react";

function CourseChips() {
  const { COURSES, courseSlug, switchCourse } = useApp();
  const list = COURSES || [];
  if (!list.length) return null;
  const cur = courseSlug();
  return (
    <div className="seg" style={{ marginBottom: 12 }}>
      {list.map((c) => (
        <button key={c.slug} type="button" aria-pressed={c.slug === cur} onClick={() => switchCourse(c.slug)}>{c.name}</button>
      ))}
    </div>
  );
}

function CourseSel() {
  const { COURSES, courseSlug, switchCourse } = useApp();
  const list = COURSES || [];
  if (!list.length) return null;
  return (
    <div className="field">
      <label htmlFor="courseSelect">코스</label>
      <select id="courseSelect" defaultValue={courseSlug()} onChange={(e) => switchCourse(e.target.value)}>
        {list.map((c) => (
          <option value={c.slug} key={c.slug}>{c.name} · {(c.official_distance_m / 1000).toFixed(1)}km</option>
        ))}
      </select>
    </div>
  );
}

function CourseLink() {
  const { COURSES } = useApp();
  if (!(COURSES || []).length) return null;
  return (
    <p className="courselink"><a href="courses.html" target="_blank" rel="noopener">코스별 거리·출발점 안내 보기</a></p>
  );
}

function CalcCard() {
  const { CO, BOARD, courseSlug, coName, coKm } = useApp();
  const [open, setOpen] = useState(false);
  const [km, setKm] = useState("");
  const [m, setM] = useState("");
  const [s, setS] = useState("");
  const [out, setOut] = useState<React.ReactNode>(null);

  function runCalc() {
    const kmv = parseFloat(km);
    const sec = (+m || 0) * 60 + (+s || 0);
    if (!(kmv > 0) || !(sec > 0)) { setOut(<p className="err">거리랑 예상 시간을 넣어 주세요.</p>); return; }
    setOut(<div className="empty">계산 중…</div>);
    const boardPromise: Promise<NonNullable<typeof BOARD>> = BOARD
      ? Promise.resolve(BOARD)
      : sbLoadCourse(courseSlug()).then(() => sbLoadBoard(courseSlug()));
    boardPromise
      .then((rows) => {
        rows = rows || [];
        const dm = Math.round(kmv * 1000);
        const n = normalized(dm, sec, CO?.official_distance_m);
        const faster = rows.filter((r) => r.normalized_s < n).length;
        const rank = faster + 1;
        const total = rows.length + 1;
        const pct = Math.max(1, Math.round((rank / total) * 100));
        const warn = dm < cLo(CO) || dm > cHi(CO) ? (
          <p className="hint">※ {coName()} 인정 범위({(cLo(CO) / 1000).toFixed(1)}~{(cHi(CO) / 1000).toFixed(1)}km) 밖이라 실제로는 못 올려요. 참고용 계산이에요.</p>
        ) : null;
        setOut(<><div className="pct"><b>상위 {pct}%</b><span>지금 기록이면 {total}명 중 {rank}위 · 환산 {fmtTime(n)}</span></div>{warn}</>);
      })
      .catch(() => setOut(<p className="err">랭킹 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>));
  }

  if (!open) {
    return <button className="calctoggle" type="button" onClick={() => setOpen(true)}>예상 순위 계산해 보기</button>;
  }

  return (
    <div className="card">
      <h3>예상 랭킹 계산기</h3>
      <p className="sub" style={{ margin: "0 0 14px" }}>이 기록이면 {coName()}에서 몇 등쯤일지 미리 확인해요</p>
      <div className="field">
        <label htmlFor="cKm">거리 (km)</label>
        <input id="cKm" type="number" step="0.01" inputMode="decimal" placeholder={coKm().toFixed(2)} value={km} onChange={(e) => setKm(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="cM">예상 완주 시간</label>
        <div className="trio">
          <input id="cM" type="number" min={0} max={179} inputMode="numeric" placeholder="42" aria-label="분" value={m} onChange={(e) => setM(e.target.value)} /><em>분</em>
          <input id="cS" type="number" min={0} max={59} inputMode="numeric" placeholder="00" aria-label="초" value={s} onChange={(e) => setS(e.target.value)} /><em>초</em>
        </div>
      </div>
      <button className="btn sm" type="button" onClick={runCalc}>예상 순위 확인하기</button>
      <div id="calcOut" style={{ marginTop: 10 }}>{out}</div>
    </div>
  );
}

function CtaBlock() {
  const { A, S, CO, online, boardError, courseSlug, openSheet } = useApp();
  if (loggedOutForRanking(A)) {
    return <div className="cta"><button className="btn" type="button" onClick={() => openSheet({ type: "auth" })}>로그인하고 내 기록 올리기</button><p className="note">메일로 링크만 받으면 돼요. 비밀번호는 없어요.</p></div>;
  }
  if (!A.nick) {
    return <div className="cta"><button className="btn" type="button" onClick={() => openSheet({ type: "nick" })}>닉네임 정하고 시작하기</button><p className="note">랭킹 보드에 보일 이름이에요.</p></div>;
  }
  const canSubmit = online && !boardError;
  const n = eligibleRuns(S.runs, CO, courseSlug(), S.submitted).length;
  const note = canSubmit ? (n ? `${A.nick}(으)로 참여 중 · 올릴 수 있는 기록 ${n}개` : `${A.nick}(으)로 참여 중`) : "연결되면 올릴 수 있어요";
  return <div className="cta"><button className="btn" type="button" disabled={!canSubmit} onClick={() => openSheet({ type: "picker" })}>내 기록 올리기</button><p className="note">{note}</p></div>;
}

function Board() {
  const { S, A, BOARD, coKm, coName, mutateS, openSheet, signOut } = useApp();
  const all = BOARD || [];
  const tier = S.bestTier || "all";
  const rows = tier === "all" ? all : all.filter((r) => paceTier(r.normalized_s, coKm()) === tier);
  const mine = A.nick && !loggedOutForRanking(A) ? rows.find((r) => r.nickname === A.nick) : null;
  const myIdx = mine ? rows.indexOf(mine) : -1;

  const tierSeg = all.length ? (
    <div className="seg">
      {TIERS.map(([k, label]) => (
        <button key={k} type="button" aria-pressed={tier === k} onClick={() => mutateS((s) => { s.bestTier = k; })}>{label}</button>
      ))}
    </div>
  ) : null;

  const myTier = computeTier(S.runs, S.tierGender, S.tierBirthYear);
  const art = myTier ? TIER_ART[myTier.grade.family] : null;

  const head = mine ? (
    <div className="myrank">
      <span className="mr-sub">{coKm().toFixed(1)}km, {rows.length}명 중</span>
      <b className="mr-num">{myIdx + 1}위</b>
    </div>
  ) : null;

  let body: React.ReactNode;
  if (!rows.length) {
    body = tier === "all" ? (
      <div className="empty first"><b>이 코스는 아직 비어 있어요</b>첫 기록을 올리면 1위부터 시작해요.</div>
    ) : (
      <div className="empty"><b>이 등급엔 아직 기록이 없어요</b>다른 등급을 확인해 보세요.</div>
    );
  } else {
    body = (
      <ul className="boardrank">
        {rows.slice(0, 50).map((r, i) => {
          const isMe = !!(mine && r.id === mine.id);
          const style = isMe && art ? { background: `linear-gradient(100deg, ${art.a}, ${art.b})`, color: art.on } : undefined;
          return (
            <li key={r.id} className={isMe ? "me" : undefined} style={style}>
              <b className="bn">{i + 1}</b>
              <span className="bnm">{r.nickname}</span>
              <span className="btm">{fmtTime(r.normalized_s)}</span>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div id="boardBox">
      {head}
      {tierSeg}
      {!mine && <CtaBlock />}
      {body}
      {mine && <CtaBlock />}
      <CalcCard />
      <div className="tip flat">
        실제로 뛴 거리가 조금씩 달라서, {coKm().toFixed(1)}km 기준으로 환산한 기록으로 줄을 세워요.{" "}
        <button className="linklike" type="button" style={{ textDecoration: "underline", fontWeight: 700 }} onClick={() => openSheet({ type: "norm" })}>왜 환산하나요?</button>
      </div>
      <div className="tip flat">기록은 자기 신고 기반이에요. 아직 자동으로 검증하진 않아요.</div>
      {!loggedOutForRanking(A) && A.nick && (
        <p className="foot">
          <button className="linklike" type="button" style={{ color: "var(--faint)", textDecoration: "underline" }} onClick={() => signOut()}>로그아웃</button>
        </p>
      )}
    </div>
  );
}

function OfflineBanner() {
  const { BOARD, boardLoadedAt, boardError, online, reconnected } = useApp();
  const state = decideRankBanner(online, boardError, !!BOARD);
  if (reconnected) return <div className="tip good" style={{ marginBottom: 12 }}>다시 연결됐어요</div>;
  if (state === "none") return null;
  return (
    <div className="tip bad" style={{ marginBottom: 12 }}>
      인터넷에 연결되지 않았어요. 직접 입력은 그대로 되고, 랭킹은 연결되면 새로 불러와요.
      {state === "offline-with-cache" && boardLoadedAt && (
        <><br /><span style={{ color: "var(--muted)" }}>{new Date(boardLoadedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} 기준으로 받은 순위예요.</span></>
      )}
    </div>
  );
}

function RankBody() {
  const { A, COURSES, BOARD, boardError, online, mutateA } = useApp();
  // 저장소에는 바로 지우되, 화면에는 이 화면을 떠날 때까지(컴포넌트가 다시 마운트될 때까지) 남겨 둡니다.
  const [flash] = useState(() => A.flash);
  useEffect(() => {
    if (A.flash) mutateA((a) => { const { flash: _f, ...rest } = a; return rest; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!SB_ON) {
    return <div className="empty"><b>랭킹은 준비 중이에요</b>곧 열어요. 그때까지는 내 기록끼리만 비교해요.</div>;
  }
  const stillLoading = !BOARD && !boardError && online;
  // 코스가 적으면 칩, 많으면 선택 상자만 — 둘 다 보여주면 같은 일을 두 번 하게 됩니다.
  const many = (COURSES || []).length > 6;
  return (
    <>
      {flash && <><div className="tip bad">{flash}</div><div style={{ height: 12 }} /></>}
      <OfflineBanner />
      {many ? <CourseSel /> : <CourseChips />}
      <CourseLink />
      <div style={{ height: 12 }} />
      {BOARD ? <Board /> : (stillLoading ? <div className="empty">불러오는 중이에요…</div> : null)}
    </>
  );
}

/** crewGet 실패(연결 문제)와 "크루 없음"(null)을 구분해서 보여줍니다 — 검수 피드백: 전에는
 * 실패해도 그냥 "아직 크루가 없어요"가 떠서, 크루가 있는 사람도 없는 것처럼 보였습니다. */
function CrewLoadError({ offline, onRetry }: { offline: boolean; onRetry: () => void }) {
  return (
    <div className="empty">
      {offline ? (
        <>
          <b>인터넷에 연결해 주세요</b>
          크루 정보를 받으려면 인터넷이 필요해요.
        </>
      ) : (
        <b>잠시 후 다시 시도해 주세요.</b>
      )}
      <div style={{ marginTop: 14 }}>
        <button className="btn crewsm" type="button" onClick={onRetry}>다시 시도</button>
      </div>
    </div>
  );
}

type CrewLoad = { k: "loading" } | { k: "ok"; crew: CrewState | null; offline: boolean } | { k: "error"; offline: boolean };

// 크루 상태를 바꿀 수 있는 시트들 — 이 중 하나가 닫히면 크루 정보를 다시 받습니다(이름 변경,
// 삭제, 나가기, 내보내기, 링크 다시 만들기 모두 여기서 나옵니다).
const CREW_MUTATING_SHEETS = new Set(["crewCreate", "crewMenu", "crewRename", "crewConfirm", "crewKickConfirm"]);

function CrewOrCourse() {
  const { A, sheet, online } = useApp();
  const [tab, setTab] = useState<"crew" | "course">("course");
  const [autoApplied, setAutoApplied] = useState(false);
  const [load, setLoad] = useState<CrewLoad>({ k: "loading" });
  // 요청 번호 — 늦게 돌아온 옛 응답이 그 뒤에 보낸 새 요청의 결과를 덮지 않게 막습니다
  // (검수 피드백: alive 플래그가 빠져 있었음).
  const reqRef = useRef(0);
  const uidRef = useRef(A.uid);
  const prevSheetTypeRef = useRef(sheet?.type);

  function reload(forUid: string | undefined) {
    const myReq = ++reqRef.current;
    // 다시 받는 동안과 실패했을 때도 앞서 받아 둔 정보는 지우지 않습니다(검수 피드백) —
    // "불러오는 중"으로 바뀌는 건 아직 한 번도 성공한 적이 없을 때뿐입니다.
    setLoad((prev) => (prev.k === "ok" ? prev : { k: "loading" }));
    crewGet(A).then(
      (c) => {
        if (reqRef.current !== myReq) return;
        setLoad({ k: "ok", crew: c, offline: false });
        if (!autoApplied) { setTab(c ? "crew" : "course"); setAutoApplied(true); }
      },
      (e: unknown) => {
        if (reqRef.current !== myReq) return;
        const offline = crewErrorCode(e) === "offline";
        // 이미 받아 둔 정보가 있으면(같은 사람 기준) 지우지 않고, 오프라인 실패일 때만 "오래된
        // 정보" 띠를 켭니다(SPEC v1.4 §6 오프라인 띠) — 서버 오류 등 다른 실패는 조용히 둡니다.
        setLoad((prev) => (prev.k === "ok" && uidRef.current === forUid ? { ...prev, offline } : { k: "error", offline }));
        if (!autoApplied) setAutoApplied(true);
      },
    );
  }

  // 처음 열렸을 때 한 번 받습니다.
  useEffect(() => {
    reload(A.uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 로그인한 사람(uid)이 바뀐 때만 다시 받습니다 — 토큰만 갱신돼도 A 객체 자체는 바뀌지만
  // uid는 그대로라, A 전체를 의존성으로 두면 너무 자주 다시 받습니다(검수 피드백).
  useEffect(() => {
    const prevUid = uidRef.current;
    uidRef.current = A.uid;
    if (prevUid === A.uid) return;
    // 사람이 바뀌면 앞 사람의 크루 정보를 바로 지웁니다(검수 피드백).
    setLoad({ k: "loading" });
    reload(A.uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [A.uid]);

  // 크루 만들기 시트가 닫힐 때만 다시 받습니다(그 전에는 열려 있었다는 것으로 판단) — 다른
  // 시트를 여닫을 때마다 다시 받던 버그를 좁힌 것입니다(검수 피드백).
  useEffect(() => {
    const wasMutatingSheet = !!prevSheetTypeRef.current && CREW_MUTATING_SHEETS.has(prevSheetTypeRef.current);
    prevSheetTypeRef.current = sheet?.type;
    if (wasMutatingSheet && !sheet) reload(uidRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  // 인터넷이 끊겼다가 돌아오면 크루 정보를 한 번 다시 받습니다(검수 피드백: 전에는 다시
  // 받기에 실패한 뒤에만 오프라인 띠가 떴음 — 브라우저가 오프라인인 동안은 아예 다시
  // 받지도 않았으니 띠도 뜨지 않았음). 꺼졌을 때는 따로 할 일이 없습니다 — 아래 render에서
  // online을 직접 봐서 바로 띠를 켭니다.
  const onlineRef = useRef(online);
  useEffect(() => {
    const was = onlineRef.current;
    onlineRef.current = online;
    if (!was && online) reload(uidRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  // 오프라인 띠: 지난 조회가 실패해서 오래된 정보를 보여 주는 중이거나, 지금 당장 브라우저가
  // 오프라인인 경우 — 조회를 아직 한 번도 다시 안 걸어 봤어도 바로 떠야 합니다(검수 피드백).
  const crewOffline = (load.k === "ok" && load.offline) || !online;

  return (
    <>
      {tab === "course" && <p className="sub">코스를 골라 환산 기록 순위를 봐요</p>}
      <div className="crewtoggle" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "crew"} onClick={() => setTab("crew")}>크루</button>
        <button type="button" role="tab" aria-selected={tab === "course"} onClick={() => setTab("course")}>코스</button>
      </div>
      {tab === "crew" ? (
        load.k === "loading" ? <div className="empty">불러오는 중이에요…</div>
        : load.k === "error" ? <CrewLoadError offline={load.offline} onRetry={() => reload(uidRef.current)} />
        : load.crew ? <CrewScreen crew={load.crew} offline={crewOffline} /> : <CrewEmpty />
      ) : (
        <RankBody />
      )}
    </>
  );
}

export default function Best() {
  return (
    <>
      <SeedBanner />
      <h1 className="view">랭킹</h1>
      {isCrewFeatureOn() ? <CrewOrCourse /> : (
        <>
          <p className="sub">코스를 골라 환산 기록 순위를 봐요</p>
          <RankBody />
        </>
      )}
    </>
  );
}
