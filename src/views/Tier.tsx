import { useEffect } from "react";
import { parseD, todayISO, weeksSince } from "../lib/date";
import { fmtPace, fmtTime } from "../lib/pace";
import { computeTier, hasUsableRun, medalShelf, tierImg, tierStep, TIER_ART } from "../lib/tier";
import { currentSeasonView, pastSeasonsWithRuns, seasonMonthRange, seasonDateRange, type Season } from "../lib/season";
import { decideTierViewState } from "../lib/screenStates";
import { trackTier } from "../lib/analytics";
import { shareSeasonColorCard } from "../lib/shareCard";
import { useApp } from "../state/AppContext";
import HeroHead from "../components/HeroHead";
import TierMedalCanvas from "../components/TierMedalCanvas";
import TierGraph from "../components/TierGraph";

function NoProfileScreen() {
  const { S, openSheet } = useApp();
  const usable = S.runs.filter((r) => r.km >= 4.9).length;
  return (
    <>
      <div className="herobleed center plain">
        <HeroHead color="var(--fg)" />
        <img className="hero-outline" src={tierImg("브론즈", 1, "s")} alt="" loading="lazy" style={{ position: "static", width: 160, height: 160, margin: "0 auto" }} />
        <p className="hero-note" style={{ margin: "0 auto" }}>나이와 성별을 넣으면 티어가 나와요</p>
        {usable > 0 && <p className="hero-sub2" style={{ margin: "4px auto 0" }}>5km 기록 {usable}개가 있어요</p>}
      </div>
      <button className="btn cardbtn" type="button" onClick={() => { openSheet({ type: "tierStart" }); trackTier("start"); }}>티어 정보 넣기</button>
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
      <div className="herobleed center plain">
        <HeroHead color="var(--fg)" />
        <img className="hero-outline" src={tierImg("브론즈", 1, "s")} alt="" loading="lazy" style={{ position: "static", width: 160, height: 160, margin: "0 auto" }} />
        <p className="hero-note" style={{ margin: "0 auto" }}>4.9km 이상 달린 기록으로 계산해요.{hasShorterRuns && " 지금 기록은 모두 그보다 짧아요."}</p>
      </div>
      <button className="btn cardbtn" type="button" onClick={() => openSheet({ type: "add" })}>기록 추가</button>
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

/* 이번 시즌 칸 — 이번 시즌에 점수로 쓸 기록이 없어도(grade: null) 기간·진행률은 보여줍니다.
   현재 티어(56일 기준)는 이 칸과 상관없이 그대로라서, 안심 문구를 늘 같이 둡니다. */
function CurrentSeasonCard({ season }: { season: NonNullable<ReturnType<typeof currentSeasonView>> }) {
  const pct = season.total ? Math.round((season.passed / season.total) * 100) : 0;
  const daysText = season.daysLeft > 0 ? `${season.daysLeft}일 남음` : "오늘 끝나요";
  return (
    <div className="tip flat season-card">
      {season.grade ? (
        <div className="season-card-head">
          <img src={tierImg(season.grade.family, tierStep(season.grade.name), "s")} alt="" loading="lazy" />
          <div>
            <b>{season.label} · {season.grade.name}</b>
            <span>{season.score}점</span>
          </div>
        </div>
      ) : (
        <div className="season-card-head">
          <div>
            <b>{season.label}</b>
            <span>5km 한 번이면 이번 시즌 메달이 생겨요</span>
          </div>
        </div>
      )}
      <div className="season-progress"><div className="season-progress-fill" style={{ width: `${pct}%` }} /></div>
      <p className="season-days">{daysText}</p>
      <p className="season-reassure">시즌이 바뀌어도 지금 티어는 그대로예요</p>
    </div>
  );
}

/* 지난 시즌 목록 — 누르면 그 시즌의 색 카드를 바로 만들어요(사진 카드는 없음) */
function PastSeasonsList({ seasons }: { seasons: Season[] }) {
  if (!seasons.length) return null;
  return (
    <>
      <div style={{ height: 16 }} />
      <p className="hint" style={{ marginBottom: 8 }}>지난 시즌</p>
      <div className="season-list">
        {seasons.map((s) => (
          <button
            key={s.key} type="button" className="season-row"
            onClick={() => {
              trackTier("share");
              shareSeasonColorCard(s.label, seasonDateRange(s), s.grade.name, s.score, s.grade.family, tierStep(s.grade.name));
            }}
          >
            <img src={tierImg(s.grade.family, tierStep(s.grade.name), "s")} alt="" loading="lazy" />
            <span className="season-row-main">
              <b>{s.label}</b>
              <span>{seasonMonthRange(s)} · {s.grade.name}</span>
            </span>
            <span className="season-row-score">{s.score}점</span>
          </button>
        ))}
      </div>
    </>
  );
}

export default function Tier() {
  const { S, openSheet, requestSeasonFinaleCheck } = useApp();
  const state = decideTierViewState(S.tierGender, S.tierBirthYear, S.runs);
  const t = computeTier(S.runs, S.tierGender, S.tierBirthYear);

  // #tier 탭에 들어올 때마다 한 번씩만 셉니다 — 재렌더가 아니라 이 뷰가 새로 마운트될 때(해시가
  // 실제로 바뀌어 들어올 때)만 실행되므로 다른 탭을 오가도 중복 집계되지 않습니다. "시작"은
  // 화면을 보는 것만으로 세지 않고, "티어 정보 넣기"를 실제로 누를 때만 셉니다.
  useEffect(() => {
    trackTier("view");
    requestSeasonFinaleCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === "no-profile") return <NoProfileScreen />;
  if (state === "no-record") return <NoRecordScreen />;
  if (!t) return null;

  const art = TIER_ART[t.grade.family];
  const r = t.run;
  const d = parseD(r.date);

  let body;
  if (t.resting) {
    body = <p>마지막 기록이 {weeksSince(t.lastDate)}주 전이에요. 5km 한 번이면 티어가 돌아와요.</p>;
  } else if (t.grade.next) {
    const targetSec = Math.floor((1000 * t.baseline) / t.grade.next[0]);
    body = <p>{t.evt}km를 {fmtTime(targetSec)}에 뛰면 {t.grade.next[1]}예요.<br /><span style={{ color: "var(--muted)" }}>1km당 {fmtPace(targetSec / t.evt)}</span></p>;
  } else {
    body = <p>가장 높은 티어예요.</p>;
  }

  return (
    <>
      <div className="herobleed center" style={{ background: `linear-gradient(160deg, ${art.a}, ${art.b})`, color: art.on }}>
        <HeroHead color={art.on} />
        <TierMedalCanvas family={t.grade.family} step={tierStep(t.grade.name)} grayscale={t.resting} />
        <span className="hero-tiername">{t.grade.name}{t.resting && <span className="hero-badge" style={{ background: art.on === "#FFFFFF" ? "rgba(255,255,255,.22)" : "rgba(20,22,26,.22)" }}>쉬는 중</span>}</span>
        <span className="hero-score">예상 {t.score}점</span>
      </div>
      <button className="btn cardbtn" type="button" onClick={() => openSheet({ type: "cardChoice" })}>인증 카드 만들기</button>
      <div style={{ height: 16 }} />
      <CurrentSeasonCard season={currentSeasonView(S.runs, S.tierGender, S.tierBirthYear, todayISO())!} />
      <div style={{ height: 20 }} />
      {body}
      <div style={{ height: 6 }} />
      <p className="hint" style={{ marginBottom: 4 }}>이 티어를 만든 기록</p>
      <div className="tip flat">{d.getMonth() + 1}.{d.getDate()} {r.course || "러닝"} · {r.km.toFixed(2)}km · {fmtTime(r.sec)}</div>
      <div style={{ height: 20 }} />
      <p className="hint" style={{ marginBottom: 8 }}>최근 6개월 점수</p>
      <TierGraph runs={S.runs} tierGender={S.tierGender} tierBirthYear={S.tierBirthYear} grade={t.grade} />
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
      <PastSeasonsList seasons={pastSeasonsWithRuns(S.runs, S.tierGender, S.tierBirthYear, todayISO())} />
      <div style={{ height: 16 }} />
      <button className="btn ghost sm" type="button" onClick={() => { openSheet({ type: "tierStart" }); trackTier("start"); }}>성별·출생연도 수정</button>
      <details style={{ marginTop: 14 }}>
        <summary style={{ color: "var(--muted)", fontSize: 13, cursor: "pointer" }}>이 티어는 어떻게 정하나요?</summary>
        <p className="hint" style={{ marginTop: 8 }}>나이·성별 기준 기록과 비교해서 매겨요. 기준표는 Alan Jones의 2025년 러닝 나이 보정표(미국 USATF 승인)를 써요. 직접 입력한 기록 기준이라 참고용으로만 봐주세요.</p>
      </details>
    </>
  );
}
