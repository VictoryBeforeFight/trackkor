import { DOW, addD, iso, inRange, parseD, todayISO, weekStart, weeksSince } from "../lib/date";
import { avgPace, diffWord, fmtPace, fmtTime, sumKm } from "../lib/pace";
import { sorted } from "../lib/runs";
import { TIER_ART, computeTier, hasTierProfile, tierImg, tierStep } from "../lib/tier";
import { trackTier } from "../lib/analytics";
import { useEffect, type ReactNode } from "react";
import { useApp } from "../state/AppContext";
import RunRow from "../components/RunRow";
import SeedBanner from "../components/SeedBanner";

function MonthCard({ runs }: { runs: ReturnType<typeof sorted> }) {
  const now = new Date();
  const mS = new Date(now.getFullYear(), now.getMonth(), 1);
  const mE = now;
  const pS = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const pE = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate(), 23, 59, 59);
  const cur = runs.filter((r) => inRange(r.date, mS, mE));
  const prev = runs.filter((r) => inRange(r.date, pS, pE));
  if (!cur.length) return null;
  const cp = avgPace(cur);
  const pp = avgPace(prev);
  let tip: ReactNode;
  if (pp && cp) {
    const d = pp - cp;
    tip = Math.abs(d) < 3
      ? "지난달과 페이스가 비슷해요. 꾸준히 유지하고 있어요."
      : d > 0
      ? <>지난달보다 평균 페이스가 <b className="num">{diffWord(d)}</b> 빨라졌어요.</>
      : <>지난달보다 평균 페이스가 <b className="num">{diffWord(d)}</b> 느려요. 회복 주간일 수도 있어요.</>;
  } else {
    tip = `이번 달 ${cur.length}번 달렸어요. 다음 달이 되면 지난달과 비교해 드릴게요.`;
  }
  return (
    <div className="card">
      <h3>{now.getMonth() + 1}월 요약</h3>
      <div className="stats">
        <div className="stat"><b>{sumKm(cur).toFixed(1)}</b><span>총 거리 km</span></div>
        <div className="stat"><b>{cur.length}</b><span>러닝 횟수</span></div>
        <div className="stat"><b>{fmtPace(cp)}</b><span>평균 페이스</span></div>
        <div className="stat"><b>{fmtTime(cur.reduce((a, r) => a + r.sec, 0))}</b><span>총 시간</span></div>
      </div>
      <div className={"tip" + (pp ? "" : " flat")}>{tip}</div>
    </div>
  );
}

function TierCard() {
  const { S, mutateS, openSheet } = useApp();
  const hasProfile = hasTierProfile(S.tierGender, S.tierBirthYear);
  const t = hasProfile ? computeTier(S.runs, S.tierGender, S.tierBirthYear) : null;

  // 티어 카드에 실제 점수가 처음 보이는 순간의 노출 이벤트 — maybeShowTierUp과 같은 플래그를 씀
  // (아직 첫 티어가 없으면 t===null이라 노출 이벤트는 쏘지 않음)
  useEffect(() => {
    if (t && !S.tierResultSeen) {
      mutateS((s) => { s.tierResultSeen = true; });
      trackTier("result");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!t, S.tierResultSeen]);

  if (!hasProfile) {
    const usable = S.runs.filter((r) => r.km >= 4.9).length;
    const desc = usable ? `5km 기록 ${usable}개가 있어요. 티어 계산에만 써요.` : "티어 계산에만 써요.";
    return (
      <button className="card tiercard" type="button" onClick={() => { openSheet({ type: "tierStart" }); trackTier("start"); }}>
        <div className="tc-top">
          <span className="tc-cta">나이와 성별을 넣으면 티어가 나와요</span>
          <span className="tc-chev">&rsaquo;</span>
        </div>
        <span className="tc-sub">{desc}</span>
        <span className="tc-sub" style={{ color: "var(--fg)", fontWeight: 700, display: "block", marginTop: 4 }}>티어 정보 넣기</span>
      </button>
    );
  }
  if (!t) {
    return (
      <button className="card tiercard" type="button" onClick={() => openSheet({ type: "add" })}>
        <div className="tc-top">
          <span className="tc-cta">5km 이상 기록을 넣으면 티어가 나와요</span>
          <span className="tc-chev">&rsaquo;</span>
        </div>
      </button>
    );
  }
  const art = TIER_ART[t.grade.family];
  const color = art.ui;
  const pct = t.grade.next ? Math.max(0, Math.min(1, (t.score - t.grade.min) / (t.grade.next[0] - t.grade.min))) : 1;
  return (
    <button className="card tiercard" type="button" onClick={() => { location.hash = "tier"; }}>
      <div className="tc-top">
        <img className="tc-medal" src={tierImg(t.grade.family, tierStep(t.grade.name), "s")} alt="" loading="lazy" width={112} height={112} />
        <div className="tc-main">
          <span className="tc-label">예상 티어{t.resting && <span className="rest-badge">쉬는 중</span>}</span>
          <span className="tc-name" style={{ color }}>{t.grade.name}</span>
          <span className="tc-score num">{t.score}점</span>
        </div>
        <span className="tc-chev">&rsaquo;</span>
      </div>
      {!t.resting && <div className="tc-bar"><i style={{ width: Math.round(pct * 100) + "%", background: color }} /></div>}
      <span className="tc-sub">
        {t.resting
          ? `마지막 기록이 ${weeksSince(t.run.date)}주 전이에요. 5km 한 번이면 티어가 돌아와요.`
          : t.grade.next ? <>{t.grade.next[1]}까지 {t.grade.next[0] - t.score}점</> : "가장 높은 티어예요"}
      </span>
    </button>
  );
}

export default function Home() {
  const { S, mutateS, openSheet } = useApp();
  const now = new Date();
  const ws = weekStart(now);
  const we = addD(ws, 6);
  const wk = S.runs.filter((r) => inRange(r.date, ws, we));
  const km = sumKm(wk);
  const goal = S.goal || 25;
  const pct = Math.min(1, goal ? km / goal : 0);
  const C = 2 * Math.PI * 76;
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = addD(ws, i);
    const k = sumKm(S.runs.filter((r) => r.date === iso(d)));
    return { label: DOW[d.getDay()], km: k, today: iso(d) === todayISO() };
  });
  const maxd = Math.max(...days.map((d) => d.km), 1);
  const hour = now.getHours();
  const hello = hour < 11 ? "좋은 아침이에요" : hour < 18 ? "오늘도 달려볼까요" : "좋은 저녁이에요";
  const left = goal - km;
  const list = sorted(S.runs).slice(0, 4);

  return (
    <>
      <SeedBanner />
      <h1 className="view">{hello}, {S.name || "러너"}님</h1>
      <p className="sub">
        {left > 0
          ? <>이번 주 목표까지 <b className="num">{left.toFixed(1)}km</b> 남았어요</>
          : <>이번 주 목표를 <b className="num">{Math.abs(left).toFixed(1)}km</b> 넘겼어요</>}
      </p>

      <TierCard />

      <div className="card">
        <h3>이번 주 러닝</h3>
        <div className="week">
          <div className="ring">
            <svg viewBox="0 0 176 176" aria-hidden="true">
              <circle cx="88" cy="88" r="76" fill="none" stroke="rgba(198,255,0,.16)" strokeWidth={14} />
              {pct > 0 && (
                <circle cx="88" cy="88" r="76" fill="none" stroke="var(--brand)" strokeWidth={14} strokeLinecap="round"
                  strokeDasharray={`${(C * pct).toFixed(1)} ${C.toFixed(1)}`} />
              )}
            </svg>
            <div className="inner"><div><b>{km.toFixed(1)}</b><span>/ {goal}km</span></div></div>
          </div>
          <div className="bars">
            {days.map((d, i) => (
              <div key={i} className={"bar" + (d.km > 0 ? " on" : "") + (d.today ? " today" : "")}>
                <i style={{ height: (d.km > 0 ? Math.max(6, (d.km / maxd) * 100) : 3) + "%" }} />
                <span>{d.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="goalrow">
          <label htmlFor="goalInput">주간 목표</label>
          <span>
            <input
              id="goalInput" type="number" min={1} max={300} step={1} defaultValue={goal}
              onChange={(e) => {
                const v = +e.target.value;
                if (v > 0 && v <= 300) mutateS((s) => { s.goal = v; s.goalSet = true; });
              }}
            /> km
          </span>
        </div>
      </div>

      {/* 옛 코드와 동일하게 href="#runs"의 기본 이동을 막지 않아, 클릭하면
          시트가 바로 열리면서 뒤쪽 화면도 #runs로 넘어갑니다. */}
      <a className="btn" href="#runs" onClick={() => openSheet({ type: "add" })}>기록 추가하기</a>
      <div style={{ height: 16 }} />

      <MonthCard runs={S.runs} />
      <h3 style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 10px" }}>최근 기록</h3>
      {list.length ? (
        <div className="runs">{list.map((r) => <RunRow key={r.id} r={r} />)}</div>
      ) : (
        <div className="empty"><b>아직 기록이 없어요</b>달린 거리와 시간을 넣으면 페이스를 계산해 드려요.</div>
      )}
    </>
  );
}
