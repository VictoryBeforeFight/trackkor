import { useEffect, useRef, useState } from "react";
import { parseD } from "../lib/date";
import type { Race as RaceRecord } from "../lib/storage";
import { useApp } from "../state/AppContext";
import SeedBanner from "../components/SeedBanner";

const UNDO_MS = 5000;

export default function Race() {
  const { S, mutateS, openSheet } = useApp();
  const [pending, setPending] = useState<RaceRecord | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const list = S.races.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  // 되돌리기 대기 중인 대회도 날짜 순서상 제자리에 섞어 넣어, 지운 자리 그대로 보여줍니다.
  const rows: { race: RaceRecord; deleted: boolean }[] = list.map((race) => ({ race, deleted: false }));
  if (pending) {
    let i = 0;
    while (i < rows.length && rows[i].race.date < pending.date) i++;
    rows.splice(i, 0, { race: pending, deleted: true });
  }

  function del(race: RaceRecord) {
    if (timer.current) clearTimeout(timer.current);
    setPending(race);
    mutateS((s) => { s.races = s.races.filter((x) => x.id !== race.id); });
    timer.current = setTimeout(() => setPending(null), UNDO_MS);
  }
  function undo() {
    if (timer.current) clearTimeout(timer.current);
    if (pending) mutateS((s) => { s.races = [...s.races, pending]; });
    setPending(null);
  }

  return (
    <>
      <SeedBanner />
      <h1 className="view">대회</h1>
      <p className="sub">신청했거나 준비 중인 대회</p>
      <button className="btn sm" type="button" style={{ marginBottom: 14 }} onClick={() => openSheet({ type: "race" })}>대회 추가</button>
      {rows.length ? (
        <div className="racelist">
          {rows.map(({ race: r, deleted }) => {
            if (deleted) {
              return (
                <div className="rr rr-deleted" key={r.id}>
                  <span className="i"><b>{r.name}</b><span>삭제했어요</span></span>
                  <button className="linklike" type="button" onClick={undo}>되돌리기</button>
                </div>
              );
            }
            const d = parseD(r.date);
            const dd = Math.round((d.getTime() - today.getTime()) / 86400000);
            return (
              <div className="rr" key={r.id}>
                <span className="i">
                  <b>{r.name}</b>
                  <span>{r.place ? r.place + " · " : ""}{r.dist || ""} · {r.date}</span>
                </span>
                <span className={"dday" + (dd < 0 ? " past" : "")}>{dd > 0 ? "D-" + dd : dd === 0 ? "D-DAY" : "종료"}</span>
                <button className="xbtn" type="button" aria-label="삭제" onClick={() => del(r)}>&times;</button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="empty"><b>등록된 대회가 없어요</b>목표 대회를 넣으면 남은 날짜를 세어드려요.</div>
      )}
    </>
  );
}
