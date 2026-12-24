import { diffWord, fmtPace, fmtTime } from "../lib/pace";
import { parseD } from "../lib/date";
import { paceSec } from "../lib/pace";
import { TIERS, eligibleRuns, normalized, paceTier, cHi, cLo, SB_ON, loadCourse as sbLoadCourse, loadBoard as sbLoadBoard } from "../lib/supabase";
import { decideRankBanner } from "../lib/screenStates";
import { useApp } from "../state/AppContext";
import SeedBanner from "../components/SeedBanner";
import { useEffect, useState } from "react";

function MineBody() {
  const { S, mutateS } = useApp();
  const courses: Record<string, typeof S.runs> = {};
  S.runs.forEach((r) => {
    const c = r.course || "기타";
    (courses[c] = courses[c] || []).push(r);
  });
  const names = Object.keys(courses).sort((a, b) => courses[b].length - courses[a].length);
  if (!names.length) {
    return <div className="empty"><b>비교할 기록이 없어요</b>같은 코스를 두 번 이상 달리면 기록이 줄었는지 보여드려요.</div>;
  }
  const cur = S.bestTab && courses[S.bestTab] ? S.bestTab : names[0];
  const list = courses[cur].slice().sort((a, b) => paceSec(a) - paceSec(b));
  const best = list[0];
  const worst = list[list.length - 1];
  return (
    <>
      <div className="seg">
        {names.map((n) => (
          <button key={n} type="button" aria-pressed={n === cur} onClick={() => mutateS((s) => { s.bestTab = n; })}>{n}</button>
        ))}
      </div>
      <ul className="rank">
        {list.map((r, i) => {
          const d = parseD(r.date);
          return (
            <li key={r.id} className={i === 0 ? "best" : undefined}>
              <b className="n">{i + 1}</b>
              <span className="nm">{r.km.toFixed(2)}km<span className="dt">{d.getMonth() + 1}.{d.getDate()}</span></span>
              <span className="tm">{fmtPace(paceSec(r))}/km</span>
            </li>
          );
        })}
      </ul>
      {list.length > 1 && (
        <div className="tip">가장 빠른 날과 가장 느린 날의 페이스 차이는 <b className="num">{diffWord(paceSec(worst) - paceSec(best))}</b>예요.</div>
      )}
    </>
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
      <p className="hint"><a href="courses.html" target="_blank" rel="noopener">코스별 거리·출발점 안내 보기</a></p>
    </div>
  );
}

function CalcCard() {
  const { CO, BOARD, courseSlug, coName, coKm } = useApp();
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
  if (!A.token) {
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
  const mine = A.nick ? rows.find((r) => r.nickname === A.nick) : null;
  const myIdx = mine ? rows.indexOf(mine) : -1;

  const tierSeg = all.length ? (
    <div className="seg">
      {TIERS.map(([k, label]) => (
        <button key={k} type="button" aria-pressed={tier === k} onClick={() => mutateS((s) => { s.bestTier = k; })}>{label}</button>
      ))}
    </div>
  ) : null;

  const head = mine ? (
    <div className="pct">
      <b>상위 {Math.max(1, Math.round(((myIdx + 1) / rows.length) * 100))}%</b>
      <span>{tier === "all" ? "전체" : TIERS.find((t) => t[0] === tier)![1].split(" ·")[0]} {rows.length}명 중 {myIdx + 1}위 · 환산 {fmtTime(mine.normalized_s)}</span>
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
      <ul className="rank">
        {rows.slice(0, 50).map((r, i) => {
          const d = parseD(r.ran_at);
          const cls = [i === 0 ? "best" : "", mine && r.id === mine.id ? "me" : ""].filter(Boolean).join(" ");
          return (
            <li key={r.id} className={cls || undefined}>
              <b className="n">{i + 1}</b>
              <span className="nm">{r.nickname}<span className="dt">{d.getMonth() + 1}.{d.getDate()} · 실측 {(r.distance_m / 1000).toFixed(2)}km {fmtTime(r.duration_s)}</span></span>
              <span className="tm">{fmtTime(r.normalized_s)}</span>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div id="boardBox">
      <CtaBlock />
      {tierSeg}
      {head}
      {body}
      <div className="tip flat">
        실제로 뛴 거리가 조금씩 달라서, {coKm().toFixed(1)}km 기준으로 환산한 기록으로 줄을 세워요.{" "}
        <button type="button" style={{ color: "var(--brand)", fontWeight: 700 }} onClick={() => openSheet({ type: "norm" })}>왜 환산하나요?</button>
      </div>
      <div className="tip flat">기록은 자기 신고 기반이에요. 아직 자동으로 검증하진 않아요.</div>
      {A.token && A.nick && (
        <p className="foot">
          <button type="button" style={{ color: "var(--faint)", textDecoration: "underline" }} onClick={() => signOut()}>로그아웃</button>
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
  const { A, BOARD, boardError, online, mutateA } = useApp();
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
  return (
    <>
      {flash && <><div className="tip bad">{flash}</div><div style={{ height: 12 }} /></>}
      <OfflineBanner />
      <CourseSel />
      <div style={{ height: 12 }} />
      <CalcCard />
      {BOARD ? <Board /> : (stillLoading ? <div className="empty">불러오는 중이에요…</div> : null)}
    </>
  );
}

export default function Best() {
  const { S, mutateS } = useApp();
  const mode = S.bestMode === "rank" ? "rank" : "mine";
  return (
    <>
      <SeedBanner />
      <h1 className="view">베스트</h1>
      <p className="sub">{mode === "mine" ? "코스별 내 최고 기록 · 페이스 빠른 순" : "코스를 골라 환산 기록 순위를 봐요"}</p>
      <div className="seg">
        <button type="button" aria-pressed={mode === "mine"} onClick={() => mutateS((s) => { s.bestMode = "mine"; })}>내 기록</button>
        <button type="button" aria-pressed={mode === "rank"} onClick={() => mutateS((s) => { s.bestMode = "rank"; })}>코스 랭킹</button>
      </div>
      {mode === "mine" ? <MineBody /> : <RankBody />}
    </>
  );
}
