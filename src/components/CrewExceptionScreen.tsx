import type { ReactNode } from "react";
import { Wordmark } from "./Logo";

/** SPEC v1.4 §8 — 예외 화면 공통 틀. 위에 글자 로고, 가운데 아이콘(또는 메달)·제목·본문·버튼. */
export default function CrewExceptionScreen({
  icon, title, body, actions,
}: {
  icon: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <div className="crewfull">
      <Wordmark />
      <div className="crewexcept">
        <div className="icon">{icon}</div>
        <h1>{title}</h1>
        {body && <p>{body}</p>}
        <div className="btnrow">{actions}</div>
      </div>
    </div>
  );
}
