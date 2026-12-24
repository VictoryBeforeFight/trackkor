import { useEffect } from "react";
import { parseD, weeksSince } from "../lib/date";
import { fmtPace, fmtTime } from "../lib/pace";
import { computeTier, hasUsableRun, medalShelf, tierImg, tierStep, TIER_ART } from "../lib/tier";
import { decideTierViewState } from "../lib/screenStates";
import { trackTier } from "../lib/analytics";
import { useApp } from "../state/AppContext";
import TierMedalCanvas from "../components/TierMedalCanvas";

function NoProfileScreen() {
  const { S, openSheet } = useApp();
  const usable = S.runs.filter((r) => r.km >= 4.9).length;
  const desc = usable ? `5km 기록 ${usable}개가 있어요. 티어 계산에만 써요.` : "티어 계산에만 써요.";
  return (
    <>
      <h1 className="view">티어</h1>
      <p className="sub">{desc}</p>
      <div className="card">
        <p>나이와 성별을 넣으면 티어가 나와요</p>
      </div>
      <div style={{ height: 14 }} />
      <button className="btn" type="button" onClick={() => { openSheet({ type: "tierStart" }); trackTier("start"); }}>티어 정보 넣기</button>
      <div style={{ height: 20 }} />
      <p className="hint" style={{ marginBottom: 8 }}>메달장</p>
      <div className="medalshelf">
        {medalShelf(S.runs, S.tierGender, S.tierBirthYear).map((slot) => (
          <div className="medal-slot off" key={slot.family}>
            <img src={tierImg(slot.family, slot.step, "s")} alt="" loading="lazy" />
            <b>{slot.family}</b><span>{slot.sub}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function NoRecordScreen() {
  const { S, openSheet } = useApp();
  const hasShorterRuns = S.runs.length > 0 && !hasUsableRun(S.runs);
  return (
    <>
      <h1 className="view">티어</h1>
      <p className="sub">5km를 한 번 달리면 티어가 나와요</p>
      <div className="card">
        <p>4.9km 이상 달린 기록으로 계산해요.{hasShorterRuns && <><br />지금 기록은 모두 그보다 짧아요.</>}</p>
      </div>
      <div style={{ height: 14 }} />
      <button className="btn" type="button" onClick={() => openSheet({ type: "add" })}>기록 추가</button>
      <div style={{ height: 20 }} />
      <p className="hint" style={{ marginBottom: 8 }}>메달장</p>
      <div className="medalshelf">
        {medalShelf(S.runs, S.tierGender, S.tierBirthYear).map((slot) => (
          <div className="medal-slot off" key={slot.family}>
            <img src={tierImg(slot.family, slot.step, "s")} alt="" loading="lazy" />
            <b>{slot.family}</b><span>{slot.sub}</span>
          </div>
        ))}
      </div>
    </>
  );
}

export default function Tier() {
  const { S, openSheet } = useApp();
  const state = decideTierViewState(S.tierGender, S.tierBirthYear, S.runs);
  const t = computeTier(S.runs, S.tierGender, S.tierBirthYear);

  // #tier 탭에 들어올 때마다 한 번씩만 셉니다 — 재렌더가 아니라 이 뷰가 새로 마운트될 때(해시가
  // 실제로 바뀌어 들어올 때)만 실행되므로 다른 탭을 오가도 중복 집계되지 않습니다. "시작"은
  // 화면을 보는 것만으로 세지 않고, "티어 정보 넣기"를 실제로 누를 때만 셉니다.
  useEffect(() => {
    trackTier("view");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "no-profile") return <NoProfileScreen />;
  if (state === "no-record") return <NoRecordScreen />;
  if (!t) return null;

  const art = TIER_ART[t.grade.family];
  const r = t.run;
  const d = parseD(r.date);
  const pct = t.grade.next ? Math.round(Math.max(0, Math.min(1, (t.score - t.grade.min) / (t.grade.next[0] - t.grade.min))) * 100) : 100;
  const barFill = art.on === "#FFFFFF" ? "#FFFFFF" : "#14161A";
  const barTrack = art.on === "#FFFFFF" ? "rgba(255,255,255,.28)" : "rgba(20,22,26,.18)";

  let body;
  if (t.resting) {
    body = <p>마지막 기록이 {weeksSince(t.run.date)}주 전이에요. 5km 한 번이면 티어가 돌아와요.</p>;
  } else if (t.grade.next) {
    const targetSec = Math.floor((1000 * t.baseline) / t.grade.next[0]);
    body = <p>{t.evt}km를 {fmtTime(targetSec)}에 뛰면 {t.grade.next[1]}예요.<br /><span style={{ color: "var(--muted)" }}>1km당 {fmtPace(targetSec / t.evt)}</span></p>;
  } else {
    body = <p>가장 높은 티어예요.</p>;
  }

  return (
    <>
      <h1 className="view">티어</h1>
      <p className="sub">예상 티어와 메달장</p>
      <div className="hero" style={{ background: `linear-gradient(135deg, ${art.a}, ${art.b})`, color: art.on, textAlign: "center" }}>
        <TierMedalCanvas family={t.grade.family} step={tierStep(t.grade.name)} grayscale={t.resting} />
        <span className="hero-name">{t.grade.name}{t.resting && <span className="hero-badge" style={{ background: barTrack }}>쉬는 중</span>}</span>
        <span className="hero-sub" style={{ marginTop: 2 }}>예상 티어 · {t.score}점</span>
        {!t.resting && <div className="hero-bar" style={{ background: barTrack, marginLeft: "auto", marginRight: "auto", maxWidth: 220 }}><i style={{ width: pct + "%", background: barFill }} /></div>}
        {!t.resting && t.grade.next && <span className="hero-sub">{t.grade.next[1]}까지 {t.grade.next[0] - t.score}점</span>}
      </div>
      {body}
      <div style={{ height: 6 }} />
      <p className="hint" style={{ marginBottom: 4 }}>이 티어를 만든 기록</p>
      <div className="tip flat">{d.getMonth() + 1}.{d.getDate()} {r.course || "러닝"} · {r.km.toFixed(2)}km · {fmtTime(r.sec)}</div>
      <div style={{ height: 16 }} />
      <button className="btn" type="button" onClick={() => openSheet({ type: "cardChoice" })}>인증 카드 만들기</button>
      <div style={{ height: 20 }} />
      <p className="hint" style={{ marginBottom: 8 }}>메달장</p>
      <div className="medalshelf">
        {medalShelf(S.runs, S.tierGender, S.tierBirthYear).map((slot) => (
          <div className={"medal-slot" + (slot.reached ? " on" : " off")} key={slot.family}>
            <img src={tierImg(slot.family, slot.step, "s")} alt="" loading="lazy" />
            <b>{slot.family}</b><span>{slot.sub}</span>
          </div>
        ))}
      </div>
      <div style={{ height: 16 }} />
      <p className="hint" style={{ marginBottom: 8 }}>워치 기록을 자동으로 불러오는 앱을 준비하고 있어요.</p>
      <a className="btn ghost sm" href="https://tally.so/r/2jA6jb" target="_blank" rel="noopener" onClick={() => trackTier("signup")}>나오면 알림 받기</a>
      <div style={{ height: 16 }} />
      <button className="btn ghost sm" type="button" onClick={() => { openSheet({ type: "tierStart" }); trackTier("start"); }}>성별·출생연도 수정</button>
      <details style={{ marginTop: 14 }}>
        <summary style={{ color: "var(--muted)", fontSize: 13, cursor: "pointer" }}>이 티어는 어떻게 정하나요?</summary>
        <p className="hint" style={{ marginTop: 8 }}>나이·성별 기준 기록과 비교해서 매겨요. 기준표는 Alan Jones의 2025년 러닝 나이 보정표(미국 USATF 승인)를 써요. 직접 입력한 기록 기준이라 참고용으로만 봐주세요.</p>
      </details>
    </>
  );
}
