import { parseD } from "../lib/date";
import { useApp } from "../state/AppContext";
import SeedBanner from "../components/SeedBanner";

export default function Race() {
  const { S, mutateS, openSheet } = useApp();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const list = S.races.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  return (
    <>
      <SeedBanner />
      <h1 className="view">대회</h1>
      <p className="sub">신청했거나 준비 중인 대회</p>
      <button className="btn sm" type="button" style={{ marginBottom: 14 }} onClick={() => openSheet({ type: "race" })}>대회 추가</button>
      {list.length ? (
        <div className="racelist">
          {list.map((r) => {
            const d = parseD(r.date);
            const dd = Math.round((d.getTime() - today.getTime()) / 86400000);
            return (
              <div className="rr" key={r.id}>
                <span className="i">
                  <b>{r.name}</b>
                  <span>{r.place ? r.place + " · " : ""}{r.dist || ""} · {r.date}</span>
                </span>
                <span className={"dday" + (dd < 0 ? " past" : "")}>{dd > 0 ? "D-" + dd : dd === 0 ? "D-DAY" : "종료"}</span>
                <button
                  className="xbtn" type="button" aria-label="삭제"
                  onClick={() => mutateS((s) => { s.races = s.races.filter((x) => x.id !== r.id); })}
                >&times;</button>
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
