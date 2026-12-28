import { DOW, addD, iso, inRange, parseD, todayISO, weekStart, weeksSince } from "../lib/date";
import { sumKm } from "../lib/pace";
import { sorted } from "../lib/runs";
import { TIER_ART, computeTier, hasTierProfile, tierImg, tierStep } from "../lib/tier";
import { trackTier } from "../lib/analytics";
import { useEffect, useState } from "react";
import { useApp } from "../state/AppContext";
import HeroHead from "../components/HeroHead";
import RunRow from "../components/RunRow";
import SeedBanner from "../components/SeedBanner";

function TierHero() {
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
    return (
      <div className="herobleed plain">
        <HeroHead color="var(--fg)" />
        <img className="hero-outline" src={tierImg("브론즈", 1, "s")} alt="" loading="lazy" />
        <p className="hero-note">나이와 성별을 넣으면 티어가 나와요</p>
        {usable > 0 && <p className="hero-sub2">티어를 계산할 기록이 {usable}개 있어요</p>}
        <button className="btn" type="button" onClick={() => { openSheet({ type: "tierStart" }); trackTier("start"); }}>티어 정보 넣기</button>
      </div>
    );
  }
  if (!t) {
    return (
      <div className="herobleed plain">
        <HeroHead color="var(--fg)" />
        <img className="hero-outline" src={tierImg("브론즈", 1, "s")} alt="" loading="lazy" />
        <p className="hero-note">5km 이상 기록을 넣으면 티어가 나와요</p>
        <button className="btn" type="button" onClick={() => openSheet({ type: "add" })}>기록 넣기</button>
      </div>
    );
  }
  const art = TIER_ART[t.grade.family];
  const pct = t.grade.next ? Math.max(0, Math.min(1, (t.score - t.grade.min) / (t.grade.next[0] - t.grade.min))) : 1;
  const barTrack = art.on === "#FFFFFF" ? "rgba(255,255,255,.22)" : "rgba(20,22,26,.22)";
  return (
    <div className="herobleed" style={{ background: `linear-gradient(160deg, ${art.a}, ${art.b})`, color: art.on }}>
      <HeroHead color={art.on} />
      <img className="hero-medal-big" src={tierImg(t.grade.family, tierStep(t.grade.name))} alt="" loading="lazy" />
      <a className="hero-body" href="#tier">
        <span className="hero-tiername">{t.grade.name}{t.resting && <span className="hero-badge" style={{ background: barTrack }}>쉬는 중</span>}</span>
        {!t.resting && <div className="hero-pbar" style={{ background: barTrack }}><i style={{ width: Math.round(pct * 100) + "%", background: art.on }} /></div>}
        {t.resting ? (
          <span className="hero-foot" style={{ marginTop: 8 }}>마지막 기록이 {weeksSince(t.lastDate)}주 전이에요. 5km 한 번이면 돌아와요.</span>
        ) : (
          <span className="hero-foot">
            <span>예상 {t.score}점</span>
            <span>{t.grade.next ? <>{t.grade.next[1]}까지 {t.grade.next[0] - t.score}점</> : "가장 높은 티어예요"}</span>
          </span>
        )}
      </a>
    </div>
  );
}

function NextRaceCard({ races }: { races: { id: string; name: string; date: string; dist: string; place: string }[] }) {
  const today = todayISO();
  const next = races.filter((r) => r.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  if (!next) return null;
  const dd = Math.round((parseD(next.date).getTime() - parseD(today).getTime()) / 86400000);
  return (
    <a className="race" href="#race">
      <span className="i"><b>{next.name}</b><span>{next.place ? next.place + " · " : ""}{next.dist || ""} · {next.date}</span></span>
      <span className="dday-num">{dd > 0 ? "D-" + dd : dd === 0 ? "D-DAY" : "종료"}</span>
    </a>
  );
}

function WeekGoalEditor({ goal, onSave }: { goal: number; onSave: (v: number) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <input
        type="number" min={1} max={300} step={1} defaultValue={goal} autoFocus className="numinput"
        onBlur={(e) => {
          const v = +e.target.value;
          if (v > 0 && v <= 300) onSave(v);
          setEditing(false);
        }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      />
    );
  }
  return <button type="button" className="wk-goal" onClick={() => setEditing(true)}>목표 {goal}km</button>;
}

export default function Home() {
  const { S, mutateS } = useApp();
  const now = new Date();
  const ws = weekStart(now);
  const we = addD(ws, 6);
  const wk = S.runs.filter((r) => inRange(r.date, ws, we));
  const km = sumKm(wk);
  const goal = S.goal || 25;
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = addD(ws, i);
    const k = sumKm(S.runs.filter((r) => r.date === iso(d)));
    return { label: DOW[d.getDay()], km: k, today: iso(d) === todayISO() };
  });
  const maxd = Math.max(...days.map((d) => d.km), 1);
  const list = sorted(S.runs).slice(0, 4);

  return (
    <>
      <SeedBanner />
      <TierHero />

      <div className="homesec">
        <h2 className="week-h">이번 주</h2>
        <div className="weekrow">
          <span><b className="wk-num num">{km.toFixed(1)}</b><span className="wk-unit">km</span></span>
          <WeekGoalEditor goal={goal} onSave={(v) => mutateS((s) => { s.goal = v; s.goalSet = true; })} />
        </div>
        <div className="bars">
          {days.map((d, i) => (
            <div key={i} className={"bar" + (d.km > 0 ? " on" : "") + (d.today ? " today" : "")}>
              <i style={{ height: (d.km > 0 ? Math.max(6, (d.km / maxd) * 100) : 0) + "%" }} />
              <span>{d.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="homesec">
        <NextRaceCard races={S.races} />
      </div>

      <div className="homesec">
        <div className="homesec-h">
          <h2>최근 기록</h2>
          <a href="#runs">모두 보기</a>
        </div>
        {list.length ? (
          <div className="runs divider">{list.map((r) => <RunRow key={r.id} r={r} />)}</div>
        ) : (
          <div className="empty"><b>아직 기록이 없어요</b>달린 거리와 시간을 넣으면 페이스를 계산해 드려요.</div>
        )}
      </div>
    </>
  );
}
