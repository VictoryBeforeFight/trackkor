import { TabIcon, TAB_ICONS } from "./Icons";
import { useApp } from "../state/AppContext";

export default function Tabs({ current }: { current: string }) {
  const { openSheet } = useApp();
  return (
    <nav className="tabs" id="tabs" aria-label="앱 메뉴">
      <a href="#home" aria-current={current === "home" ? "page" : undefined}>
        <TabIcon d={TAB_ICONS.home} />홈
      </a>
      <a href="#runs" aria-current={current === "runs" ? "page" : undefined}>
        <TabIcon d={TAB_ICONS.runs} />기록
      </a>
      <button className="plus" type="button" aria-label="기록 추가" onClick={() => openSheet({ type: "add" })}>
        <TabIcon d={TAB_ICONS.plus} />
      </button>
      <a href="#best" aria-current={current === "best" ? "page" : undefined}>
        <TabIcon d={TAB_ICONS.best} />랭킹
      </a>
      <a href="#tier" aria-current={current === "tier" ? "page" : undefined}>
        <TabIcon d={TAB_ICONS.tier} />티어
      </a>
    </nav>
  );
}
