import { useEffect, useRef, useState } from "react";
import { crewErrorCode, crewKick, type CrewMember, type CrewState } from "../lib/crewClient";
import { crewErrorMessage } from "../lib/crewMessages";
import { useApp } from "../state/AppContext";
import { lockScroll, unlockScroll } from "../components/Sheet";

/** SPEC v1.4 §7 — "{닉네임}님을 내보낼까요?" 확인 창. 끝나면 알림 "내보냈어요. 초대
 * 링크가 바뀌었어요."(내보내면 서버가 초대 링크를 새로 만들기 때문). */
export default function CrewKickConfirmSheet({ crew, member }: { crew: CrewState; member: CrewMember }) {
  const { A, closeSheet, setSheetBusy, showToast } = useApp();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const submittingRef = useRef(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    lockScroll();
    cancelRef.current?.focus();
    return unlockScroll;
  }, []);

  function onConfirm() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setSheetBusy(true); // 보내는 동안 취소/바깥 누르기/Escape로 못 닫게 잠금(검수 피드백)
    crewKick(A, crew.id, member.id)
      .then(() => {
        setSheetBusy(false);
        closeSheet();
        showToast("내보냈어요. 초대 링크가 바뀌었어요.");
      })
      .catch((e: unknown) => {
        setSheetBusy(false);
        closeSheet();
        showToast(crewErrorMessage(crewErrorCode(e)));
      })
      .finally(() => { submittingRef.current = false; setBusy(false); });
  }

  const title = `${member.nickname}님을 내보낼까요?`;
  return (
    <div className="confirmscrim" onMouseDown={(e) => { if (e.target === e.currentTarget) closeSheet(); }}>
      <div className="confirm" role="alertdialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <p>내보내면 지금 초대 링크도 새 링크로 바뀌어요. 앞으로 초대할 사람에게는 새 링크를 보내 주세요.</p>
        <div className="row">
          <button type="button" className="btn ghost" ref={cancelRef} disabled={busy} onClick={closeSheet}>취소</button>
          <button type="button" className="btn danger" disabled={busy} onClick={onConfirm}>내보내기</button>
        </div>
      </div>
    </div>
  );
}
