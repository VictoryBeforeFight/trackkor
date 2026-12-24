import { useState } from "react";
import {
  DOW, addD, iso, inRange, monthEnd, monthStart, monthsBetween, parseD, todayISO, weekStart, yearEnd, yearStart,
} from "../lib/date";
import { avgPace, diffWord, fmtPace, fmtTime, paceSec, sumKm } from "../lib/pace";
import { bestByDistance, isPB, sorted } from "../lib/runs";
import { tierScoreOf, hasTierProfile } from "../lib/tier";
import type { Run } from "../lib/tier";
import { useApp } from "../state/AppContext";
import SeedBanner from "../components/SeedBanner";

type Period = "week" | "month" | "year" | "all";
const PERIODS: { key: Period; label: string }[] = [
  { key: "week", label: "주" }, { key: "month", label: "월" }, { key: "year", label: "년" }, { key: "all", label: "전체" },
];

function shortDate(d: Date): string {
  const y = d.getFullYear() === new Date().getFullYear() ? "" : d.getFullYear() + ".";
  return y + (d.getMonth() + 1) + "." + d.getDate();
}

function HistoryRow({ r, gender, birthYear }: { r: Run; gender?: "m" | "f" | ""; birthYear?: number }) {
  const { S, openSheet } = useApp();
  const d = parseD(r.date);
  const pb = isPB(r, S.runs);
  const score = gender && birthYear ? tierScoreOf(r, gender, birthYear)?.score : undefined;
  return (
    <button className="run" type="button" onClick={() => openSheet({ type: "detail", id: r.id })}>
      <span className="m">
        <b>{r.course || "러닝"}{pb && <span className="pb">BEST</span>}</b>
        <span>{shortDate(d)} · {fmtPace(paceSec(r))}/km</span>
      </span>
      <span className="k">
        <b>{r.km.toFixed(2)}km</b>
        <span>{score != null ? score + "점" : fmtTime(r.sec)}</span>
      </span>
    </button>
  );
}

function MyBestByCourse() {
  const { S, mutateS } = useApp();
  const [showAll, setShowAll] = useState(false);
  const courses: Record<string, typeof S.runs> = {};
  S.runs.forEach((r) => {
    const c = r.course || "기타";
    (courses[c] = courses[c] || []).push(r);
  });
  const names = Object.keys(courses).sort((a, b) => courses[b].length - courses[a].length);
  if (!names.length) return null;
  const cur = S.bestTab && courses[S.bestTab] ? S.bestTab : names[0];
  const full = courses[cur].slice().sort((a, b) => paceSec(a) - paceSec(b));
  const list = showAll ? full : full.slice(0, 3);
  const best = full[0];
  const worst = full[full.length - 1];
  return (
    <div className="homesec">
      <h2 className="week-h">코스별 최고 기록</h2>
      <div className="seg">
        {names.map((n) => (
          <button key={n} type="button" aria-pressed={n === cur} onClick={() => { mutateS((s) => { s.bestTab = n; }); setShowAll(false); }}>{n}</button>
        ))}
      </div>
      <ul className="rank">
        {list.map((r, i) => {
          const d = parseD(r.date);
          return (
            <li key={r.id} className={i === 0 ? "best" : undefined}>
              <b className="n">{i + 1}</b>
              <span className="nm">{r.km.toFixed(2)}km<span className="dt">{shortDate(d)}</span></span>
              <span className="tm">{fmtPace(paceSec(r))}/km</span>
            </li>
          );
        })}
      </ul>
      {!showAll && full.length > 3 && (
        <button className="more" type="button" onClick={() => setShowAll(true)}>더 보기 ({full.length - 3})</button>
      )}
      {full.length > 1 && (
        <div className="tip flat">가장 빠른 날과 가장 느린 날의 페이스 차이는 <b className="num">{diffWord(paceSec(worst) - paceSec(best))}</b>예요.</div>
      )}
    </div>
  );
}

function periodRange(period: Period, now: Date, firstDate: Date | null): { from: Date; to: Date; label: string } {
  if (period === "week") {
    const from = weekStart(now);
    return { from, to: addD(from, 6), label: "이번 주" };
  }
  if (period === "month") {
    return { from: monthStart(now), to: monthEnd(now), label: `${now.getFullYear()}년 ${now.getMonth() + 1}월` };
  }
  if (period === "year") {
    return { from: yearStart(now), to: yearEnd(now), label: `${now.getFullYear()}년` };
  }
  return { from: firstDate || now, to: now, label: "처음부터 지금까지" };
}

function PeriodChart({ period, now, runs }: { period: Period; now: Date; runs: Run[] }) {
  const todayStr = todayISO();
  if (period === "week") {
    const ws = weekStart(now);
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = addD(ws, i);
      return { label: DOW[d.getDay()], km: sumKm(runs.filter((r) => r.date === iso(d))), today: iso(d) === todayStr };
    });
    const max = Math.max(...days.map((d) => d.km), 1);
    return (
      <div className="bars">
        {days.map((d, i) => (
          <div key={i} className={"bar" + (d.km > 0 ? " on" : "") + (d.today ? " today" : "")}>
            <i style={{ height: (d.km > 0 ? Math.max(6, (d.km / max) * 100) : 0) + "%" }} />
            <span>{d.label}</span>
          </div>
        ))}
      </div>
    );
  }
  if (period === "month") {
    const ms = monthStart(now);
    const nDays = monthEnd(now).getDate();
    const markDays = [1, 7, 13, 19, 25];
    const days = Array.from({ length: nDays }, (_, i) => {
      const d = addD(ms, i);
      const dayNum = i + 1;
      return {
        km: sumKm(runs.filter((r) => r.date === iso(d))),
        today: iso(d) === todayStr,
        mark: markDays.includes(dayNum) || iso(d) === todayStr ? dayNum : null,
      };
    });
    const max = Math.max(...days.map((d) => d.km), 1);
    return (
      <div className="bars tight">
        {days.map((d, i) => (
          <div key={i} className={"bar" + (d.km > 0 ? " on" : "") + (d.today ? " today" : "")}>
            <i style={{ height: (d.km > 0 ? Math.max(6, (d.km / max) * 100) : 0) + "%" }} />
            <span style={{ visibility: d.mark != null ? "visible" : "hidden" }}>{d.mark ?? 0}</span>
          </div>
        ))}
      </div>
    );
  }
  // year/all — 월별 바
  const from = period === "year" ? yearStart(now) : monthStart(runs.length ? parseD(sorted(runs)[runs.length - 1].date) : now);
  const count = period === "year" ? 12 : monthsBetween(from, now) + 1;
  const months = Array.from({ length: count }, (_, i) => {
    const d = new Date(from.getFullYear(), from.getMonth() + i, 1);
    const km = sumKm(runs.filter((r) => inRange(r.date, d, monthEnd(d))));
    return { km, label: d.getMonth() + 1, cur: d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() };
  });
  const max = Math.max(...months.map((m) => m.km), 1);
  const showLabels = months.length <= 15;
  return (
    <div className="bars">
      {months.map((m, i) => (
        <div key={i} className={"bar" + (m.km > 0 ? " on" : "") + (m.cur ? " today" : "")}>
          <i style={{ height: (m.km > 0 ? Math.max(6, (m.km / max) * 100) : 0) + "%" }} />
          {showLabels && <span>{m.label}</span>}
        </div>
      ))}
    </div>
  );
}

export default function Runs() {
  const { S, openSheet } = useApp();
  const [period, setPeriod] = useState<Period>("week");
  const [historyOpen, setHistoryOpen] = useState(false);
  const all = sorted(S.runs);
  const hasProfile = hasTierProfile(S.tierGender, S.tierBirthYear);

  if (!all.length) {
    return (
      <>
        <SeedBanner />
        <h1 className="view">기록</h1>
        <div className="row2" style={{ marginBottom: 14 }}>
          <button className="btn sm" type="button" onClick={() => openSheet({ type: "add" })}>첫 기록 넣기</button>
          <button className="btn sm ghost" type="button" onClick={() => openSheet({ type: "data" })}>파일에서 불러오기</button>
        </div>
        <div className="empty"><b>아직 기록이 없어요</b>운동 앱 화면을 캡처하거나 직접 넣어 보세요.</div>
      </>
    );
  }

  const now = new Date();
  const firstDate = parseD(all[all.length - 1].date);
  const { from, to, label } = periodRange(period, now, firstDate);
  const periodRuns = all.filter((r) => inRange(r.date, from, to));
  const km = sumKm(periodRuns);
  const [km5, km10, half] = bestByDistance(all);
  const historyList = historyOpen ? periodRuns : periodRuns.slice(0, 12);

  return (
    <>
      <SeedBanner />
      <h1 className="view">기록</h1>

      <div className="pseg">
        {PERIODS.map((p) => (
          <button key={p.key} type="button" aria-pressed={p.key === period} onClick={() => { setPeriod(p.key); setHistoryOpen(false); }}>{p.label}</button>
        ))}
      </div>

      <div className="homesec">
        <h2 className="week-h">{label}</h2>
        <div className="weekrow">
          <span><b className="wk-num num">{km.toFixed(1)}</b><span className="wk-unit">km</span></span>
        </div>
        <PeriodChart period={period} now={now} runs={all} />
      </div>

      <div className="sumrow">
        <div><b>{periodRuns.length}</b><span>횟수</span></div>
        <div><b>{fmtPace(avgPace(periodRuns))}</b><span>평균 페이스</span></div>
        <div><b>{fmtTime(periodRuns.reduce((a, r) => a + r.sec, 0))}</b><span>총 시간</span></div>
      </div>

      <div className="homesec">
        <h2 className="week-h">내 최고 기록</h2>
        <div className="best3">
          {[km5, km10, half].map((b, i) => (
            <div key={i}>
              <span className="lbl">{["5km", "10km", "하프"][i]}</span>
              {b ? (
                <>
                  <span className="val">{fmtTime(b.estSec)}</span>
                  <span className="tag">예상 · {fmtPace(b.estSec / b.km)}/km</span>
                </>
              ) : (
                <span className="val faint">없음</span>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="homesec">
        <h2 className="week-h">달린 기록</h2>
        {periodRuns.length ? (
          <div className="runs divider">
            {historyList.map((r) => <HistoryRow key={r.id} r={r} gender={hasProfile ? S.tierGender : undefined} birthYear={S.tierBirthYear} />)}
          </div>
        ) : (
          <div className="empty"><b>이 기간에는 기록이 없어요</b></div>
        )}
        {!historyOpen && periodRuns.length > 12 && (
          <button className="more" type="button" onClick={() => setHistoryOpen(true)}>더 보기 ({periodRuns.length - 12})</button>
        )}
      </div>

      <MyBestByCourse />
    </>
  );
}
