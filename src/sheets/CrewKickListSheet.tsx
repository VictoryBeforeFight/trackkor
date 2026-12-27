import { sortedCrewMembers } from "../lib/crewScreen";
import type { CrewState } from "../lib/crewClient";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

/** SPEC v1.4 §7 — "크루원 내보내기" 메뉴에서 열리는, 내보낼 사람을 고르는 목록. 각 줄
 * 오른쪽의 "내보내기" 글자 버튼을 누르면 확인 창(crewKickConfirm)으로 이어집니다. */
export default function CrewKickListSheet({ crew }: { crew: CrewState }) {
  const { openSheet } = useApp();
  const others = sortedCrewMembers(crew.members).filter((m) => !m.is_me);
  return (
    <Sheet>
      <h2>크루원 내보내기</h2>
      <div className="crewkicklist">
        {others.length === 0 ? (
          <p className="hint">내보낼 크루원이 없어요.</p>
        ) : (
          others.map((m) => (
            <div className="row" key={m.id}>
              <span className="nick">{m.nickname}</span>
              <button type="button" className="kick" onClick={() => openSheet({ type: "crewKickConfirm", crew, member: m })}>
                내보내기
              </button>
            </div>
          ))
        )}
      </div>
    </Sheet>
  );
}
