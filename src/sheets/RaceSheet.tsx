import { useRef } from "react";
import { todayISO } from "../lib/date";
import { uid, useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function RaceSheet() {
  const { mutateS, closeSheet } = useApp();
  const rName = useRef<HTMLInputElement>(null);
  const rDate = useRef<HTMLInputElement>(null);
  const rDist = useRef<HTMLSelectElement>(null);
  const rPlace = useRef<HTMLInputElement>(null);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    mutateS((s) => {
      s.races.push({
        id: uid(),
        name: rName.current!.value.trim(),
        date: rDate.current!.value,
        dist: rDist.current!.value,
        place: rPlace.current!.value.trim(),
      });
    });
    closeSheet();
  }

  return (
    <Sheet>
      <h2>대회 추가</h2>
      <p className="meta">남은 날짜를 자동으로 세어드려요.</p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="rName">대회 이름</label>
          <input ref={rName} id="rName" required placeholder="예: 가을 10K 레이스" />
        </div>
        <div className="field">
          <label htmlFor="rDate">날짜</label>
          <input ref={rDate} id="rDate" type="date" defaultValue={todayISO()} required />
        </div>
        <div className="field">
          <label htmlFor="rDist">종목</label>
          <select ref={rDist} id="rDist" defaultValue="10K">
            <option>5K</option><option>10K</option><option>하프</option><option>풀</option><option>기타</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="rPlace">장소 (선택)</label>
          <input ref={rPlace} id="rPlace" placeholder="예: 서울" />
        </div>
        <button className="btn" type="submit">저장</button>
      </form>
    </Sheet>
  );
}
