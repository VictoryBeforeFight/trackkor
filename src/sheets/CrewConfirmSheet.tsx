import { useEffect, useRef, useState } from "react";
import { crewDelete, crewErrorCode, crewLeave, crewRegenerateInvite, type CrewState } from "../lib/crewClient";
import { crewErrorMessage } from "../lib/crewMessages";
import { withEulReul } from "../lib/josa";
import { nextLeaderNickname } from "../lib/crewScreen";
import { useApp } from "../state/AppContext";
import { lockScroll, unlockScroll } from "../components/Sheet";

/** SPEC v1.4 §7 확인 창 — 삭제/나가기/링크 새로 만들기. 가운데 role="alertdialog",
 * <Sheet>(아래서 올라오는 시트)가 아니라 따로 둔 화면 가운데 레이어입니다. */
export default function CrewConfirmSheet({ crew, action }: { crew: CrewState; action: "delete" | "leave" | "regenInvite" }) {
  const { A, closeSheet, setSheetBusy, showToast } = useApp();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const submittingRef = useRef(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    lockScroll();
    cancelRef.current?.focus();
    return unlockScroll;
  }, []);

  const me = crew.members.find((m) => m.is_me);
  const isLeader = !!me?.is_leader;
  const others = crew.members.filter((m) => !m.is_me);

  let title: string;
  let body: string;
  let confirmLabel: string;
  let danger = true;
  if (action === "delete") {
    title = `${withEulReul(crew.name)} 삭제할까요?`;
    body = `크루원 ${crew.members.length}명이 모두 크루에서 나가고, 되돌릴 수 없어요. 각자의 기록과 티어는 그대로예요.`;
    confirmLabel = "삭제";
  } else if (action === "regenInvite") {
    title = "링크를 새로 만들까요?";
    body = "지금 링크로는 더 이상 들어올 수 없어요. 앞으로 초대할 사람에게는 새 링크를 보내 주세요.";
    confirmLabel = "새로 만들기";
    danger = false;
  } else {
    title = `${crew.name}에서 나갈까요?`;
    if (isLeader && others.length > 0) {
      const nextNick = nextLeaderNickname(crew.members, crew.next_leader_member_id) || "다음 분";
      body = `가장 먼저 들어온 ${nextNick}님이 크루장을 이어받아요. 다시 들어오려면 초대 링크가 필요해요.`;
    } else if (isLeader) {
      body = "혼자 남은 크루라 나가면 크루가 삭제되고, 되돌릴 수 없어요. 내 기록과 티어는 그대로예요.";
    } else {
      body = "다시 들어오려면 초대 링크가 필요해요. 내 기록과 티어는 그대로예요.";
    }
    confirmLabel = "나가기";
  }

  function onConfirm() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setSheetBusy(true); // 보내는 동안 취소/바깥 누르기/Escape로 못 닫게 잠금(검수 피드백)
    const req = action === "delete" ? crewDelete(A, crew.id)
      : action === "regenInvite" ? crewRegenerateInvite(A, crew.id)
        : crewLeave(A, crew.id);
    req
      .then(() => {
        setSheetBusy(false);
        closeSheet();
        if (action === "regenInvite") showToast("새 링크를 만들었어요.");
      })
      .catch((e: unknown) => {
        setSheetBusy(false);
        closeSheet();
        showToast(crewErrorMessage(crewErrorCode(e)));
      })
      .finally(() => { submittingRef.current = false; setBusy(false); });
  }

  return (
    <div className="confirmscrim" onMouseDown={(e) => { if (e.target === e.currentTarget) closeSheet(); }}>
      <div className="confirm" role="alertdialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <p>{body}</p>
        <div className="row">
          <button type="button" className="btn ghost" ref={cancelRef} disabled={busy} onClick={closeSheet}>취소</button>
          <button type="button" className={"btn" + (danger ? " danger" : "")} disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
