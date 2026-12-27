import { useEffect, useRef, useState } from "react";
import { crewDelete, crewErrorCode, crewLeave, crewRegenerateInvite, sendLoginMail, type CrewState } from "../lib/crewClient";
import { crewErrorMessage } from "../lib/crewMessages";
import { withEulReul } from "../lib/josa";
import { nextLeaderNickname } from "../lib/crewScreen";
import { useApp } from "../state/AppContext";
import { lockScroll, unlockScroll } from "../components/Sheet";
import { savePendingAnonLeave } from "../lib/storage";

/** SPEC v1.4 §7 확인 창 — 삭제/나가기/링크 새로 만들기/(D3)메일로 로그인. 가운데
 * role="alertdialog", <Sheet>(아래서 올라오는 시트)가 아니라 따로 둔 화면 가운데 레이어입니다.
 * loginAsEmail은 email이 필수입니다(익명 사용자가 이미 다른 계정이 쓰는 메일을 연결하려 할 때,
 * 크루가 있을 때만 이 확인창을 거칩니다 — 크루가 없으면 화면이 바로 로그인 메일을 보냅니다). */
export default function CrewConfirmSheet({
  crew, action, email,
}: {
  crew: CrewState;
  action: "delete" | "leave" | "regenInvite" | "loginAsEmail";
  email?: string;
}) {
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
  } else if (action === "loginAsEmail") {
    title = "이 메일로 로그인할까요?";
    body = "이미 TRACK 계정이 있는 메일이에요. 로그인하면 지금 크루에서 나가게 돼요. 다시 들어오려면 초대 링크가 필요해요.";
    confirmLabel = "로그인";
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
    if (action === "loginAsEmail") {
      // 메일의 링크는 다른 탭/창에서 열릴 수 있어 메모리로는 못 들고 가므로, 옛(익명) 세션 +
      // 크루 id를 저장소에 담아 둡니다 — 새 로그인으로 uid가 바뀐 걸 보면(AppContext) 이
      // 세션으로 crew_leave를 한 번 부릅니다. 이게 실패해도 새 로그인은 그대로 유지됩니다
      // (D3 SPEC) — 그래서 보내기 자체가 끝나면(성공) 곧장 저장해 두고, 뒷일은 AppContext에
      // 맡깁니다.
      sendLoginMail(email!)
        .then(() => {
          if (A.uid && A.token && A.refresh && A.exp) {
            savePendingAnonLeave({ oldUid: A.uid, oldToken: A.token, oldRefresh: A.refresh, oldExp: A.exp, crewId: crew.id });
          }
          setSheetBusy(false);
          closeSheet();
          showToast("메일을 보냈어요. 메일의 링크를 누른 뒤 여기로 돌아와 주세요.");
        })
        .catch((e: unknown) => {
          setSheetBusy(false);
          closeSheet();
          showToast(crewErrorMessage(crewErrorCode(e)));
        })
        .finally(() => { submittingRef.current = false; setBusy(false); });
      return;
    }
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
