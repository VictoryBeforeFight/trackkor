import { TabIcon, TAB_ICONS } from "./Icons";

const ITEMS: [string, string][] = [
  ["home", "홈"], ["runs", "기록"], ["best", "베스트"], ["race", "대회"],
];

export default function Tabs({ current }: { current: string }) {
  return (
    <nav className="tabs" id="tabs">
      {ITEMS.map(([key, label]) => (
        <a key={key} href={"#" + key} aria-current={current === key ? "page" : undefined}>
          <TabIcon d={TAB_ICONS[key]} />
          {label}
        </a>
      ))}
    </nav>
  );
}
