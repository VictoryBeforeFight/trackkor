import { useEffect } from "react";
import { parseD, todayISO, weeksSince } from "../lib/date";
import { fmtPace, fmtTime } from "../lib/pace";
import { computeTier, eyo, hasUsableRun, medalShelf, tierImg, tierStep, TIER_ART } from "../lib/tier";
import { currentSeasonView, pastSeasonsWithRuns, seasonDateRange, seasonDay, seasonIGa, seasonMonthRange, type Season } from "../lib/season";
import { decideTierViewState } from "../lib/screenStates";
import { trackTier } from "../lib/analytics";
import { shareSeasonColorCard } from "../lib/shareCard";
import { useApp } from "../state/AppContext";
import HeroHead from "../components/HeroHead";
import TierMedalCanvas from "../components/TierMedalCanvas";
import TierGraph from "../components/TierGraph";
import { CheckIcon } from "../components/Icons";

function NoProfileScreen() {
  const { S, openSheet } = useApp();
  const usable = S.runs.filter((r) => r.km >= 4.9).length;
  return (
    <>
      <div className="herobleed center plain">
        <HeroHead color="var(--fg)" />
        <img className="hero-outline" src={tierImg("브론즈", 1, "s")} alt="" loading="lazy" style={{ position: "static", width: 160, height: 160, margin: "0 auto" }} />
        <p className="hero-note" style={{ margin: "0 auto" }}>나이와 성별을 넣으면 티어가 나와요</p>
        {usable > 0 && <p className="hero-sub2" style={{ margin: "4px auto 0" }}>티어를 계산할 기록이 {usable}개 있어요</p>}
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
   현재 티어(56일 기준)는 이 칸과 상관없이 그대로라서, 안심 문구를 늘 같이 두되 쉬는 중이면 문구가 바뀝니다. */
function CurrentSeasonCard({ season, resting }: { season: NonNullable<ReturnType<typeof currentSeasonView>>; resting: boolean }) {
  const pct = season.total ? Math.round((season.passed / season.total) * 100) : 0;
  const daysText = season.daysLeft > 0 ? `${season.daysLeft}일 남음` : "오늘 끝나요";
  return (
    <div className="season-card">
      <div className="season-card-row1">
        <b>{season.label}</b>
        <span>{daysText}</span>
      </div>
      <div className="season-card-row2">
        {season.grade ? (
          <>
            <img className="season-card-medal" src={tierImg(season.grade.family, tierStep(season.grade.name), "s")} alt="" loading="lazy" />
            <div>
              <span className="season-card-sub">이번 시즌 최고 티어</span>
              <b className="season-card-grade">{season.grade.name}</b>
            </div>
          </>
        ) : (
          <>
            <img className="season-card-medal is-outline" src={tierImg("브론즈", 1, "s")} alt="" loading="lazy" />
            <div>
              <b className="season-card-empty-title">5km 한&nbsp;번이면 시즌 메달이 생겨요</b>
              <span className="season-card-sub">{seasonDay(season.from)}부터 달린 기록으로 정해요</span>
            </div>
          </>
        )}
      </div>
      <div className="season-card-bar">
        <div
          className="season-progress" role="img"
          aria-label={`시즌 ${season.total}일 중 ${season.passed}일 지남`}
        >
          <div className="season-progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="season-bar-labels">
          <span>{seasonDay(season.from)}</span>
          <span>{seasonDay(season.to)}</span>
        </div>
      </div>
      <div className="season-card-reassure">
        <CheckIcon size={20} />
        <span>{resting ? "쉬는 중이어도 티어는 지워지지 않아요. 5km 한\u00A0번이면 돌아와요." : "시즌이 바뀌어도 지금 티어는 그대로예요."}</span>
      </div>
    </div>
  );
}

/* 지난 시즌 목록 — 누르면 그 시즌의 색 카드를 바로 만들어요(사진 카드는 없음).
   지난 시즌이 아직 없어도 숨기지 않고, 언제 생기는지 알려줍니다. */
function PastSeasonsList({ seasons, currentSeason }: { seasons: Season[]; currentSeason: NonNullable<ReturnType<typeof currentSeasonView>> }) {
  return (
    <>
      <div style={{ height: 16 }} />
      <p className="season-list-title">지난 시즌</p>
      {seasons.length ? (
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
                <span>{seasonMonthRange(s)}</span>
              </span>
              <span className="season-row-grade">{s.grade.name}</span>
              <svg className="season-row-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </button>
          ))}
        </div>
      ) : (
        <div className="season-empty">
          <b>지난 시즌은 아직 없어요</b>
          <span>{currentSeason.label}{seasonIGa(currentSeason.label)} 끝나는 {seasonDay(currentSeason.to)} 뒤에 여기에 남아요.</span>
        </div>
      )}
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
    body = <p>{t.evt}km를 {fmtTime(targetSec)}에 뛰면 {t.grade.next[1]}{eyo(t.grade.next[1])}.<br /><span style={{ color: "var(--muted)" }}>1km당 {fmtPace(targetSec / t.evt)}</span></p>;
  } else {
    body = <p>가장 높은 티어예요.</p>;
  }

  const curSeason = currentSeasonView(S.runs, S.tierGender, S.tierBirthYear, todayISO())!;

  return (
    <>
      <div className="herobleed center" style={{ background: `linear-gradient(160deg, ${art.a}, ${art.b})`, color: art.on }}>
        <HeroHead color={art.on} />
        <TierMedalCanvas family={t.grade.family} step={tierStep(t.grade.name)} grayscale={t.resting} />
        <span className="hero-nowlabel">지금 티어</span>
        <span className="hero-tiername">{t.grade.name}{t.resting && <span className="hero-badge" style={{ background: art.on === "#FFFFFF" ? "rgba(255,255,255,.22)" : "rgba(20,22,26,.22)" }}>쉬는 중</span>}</span>
        <span className="hero-score">예상 {t.score}점</span>
      </div>
      <div style={{ height: 16 }} />
      <CurrentSeasonCard season={curSeason} resting={t.resting} />
      <div style={{ height: 14 }} />
      <button className="btn cardbtn" type="button" onClick={() => openSheet({ type: "cardChoice" })}>인증 카드 만들기</button>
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
          <div className={"medal-slot" + (slot.reached ? " on" : " off") + (slot.sub === "지금 티어" ? " cur" : "")} key={slot.family}>
            <img src={tierImg(slot.family, slot.step, "s")} alt="" loading="lazy" />
            <b>{slot.family}</b><span>{slot.sub}</span>
          </div>
        ))}
      </div>
      <PastSeasonsList seasons={pastSeasonsWithRuns(S.runs, S.tierGender, S.tierBirthYear, todayISO())} currentSeason={curSeason} />
      <div style={{ height: 16 }} />
      <button className="btn ghost sm" type="button" onClick={() => { openSheet({ type: "tierStart" }); trackTier("start"); }}>성별·출생연도 수정</button>
      <details style={{ marginTop: 14 }}>
        <summary style={{ color: "var(--muted)", fontSize: 13, cursor: "pointer" }}>이 티어는 어떻게 정하나요?</summary>
        <p className="hint" style={{ marginTop: 8 }}>나이·성별 기준 기록과 비교해서 매겨요. 기준표는 Alan Jones의 2025년 러닝 나이 보정표(미국 USATF 승인)를 써요. 직접 입력한 기록 기준이라 참고용으로만 봐주세요.</p>
      </details>
    </>
  );
}
