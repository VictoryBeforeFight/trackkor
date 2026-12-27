import type { CrewState } from "../lib/crewClient";
import Sheet from "../components/Sheet";
import { useApp } from "../state/AppContext";

/** SPEC v1.4 §7 — 크루장은 "크루 관리", 크루원은 "크루"(나가기만). */
export default function CrewMenuSheet({ crew }: { crew: CrewState }) {
  const { openSheet } = useApp();
  const isLeader = !!crew.members.find((m) => m.is_me)?.is_leader;
  return (
    <Sheet>
      <h2>{isLeader ? "크루 관리" : "크루"}</h2>
      <div className="crewmenu">
        {isLeader && (
          <>
            <button type="button" onClick={() => openSheet({ type: "crewRename", crew })}>이름 바꾸기</button>
            <div className="item">
              <button type="button" onClick={() => openSheet({ type: "crewConfirm", crew, action: "regenInvite" })}>링크 새로 만들기</button>
              <p className="fine">지금 링크는 더 이상 쓸 수 없게 돼요</p>
            </div>
            <button type="button" onClick={() => openSheet({ type: "crewKickList", crew })}>크루원 내보내기</button>
          </>
        )}
        <button type="button" className="err" onClick={() => openSheet({ type: "crewConfirm", crew, action: "leave" })}>크루 나가기</button>
        {isLeader && (
          <button type="button" className="err" onClick={() => openSheet({ type: "crewConfirm", crew, action: "delete" })}>크루 삭제</button>
        )}
      </div>
    </Sheet>
  );
}
