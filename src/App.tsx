import { AppProvider, useApp } from "./state/AppContext";
import Tabs from "./components/Tabs";
import WhoButton from "./components/WhoButton";
import Home from "./views/Home";
import Runs from "./views/Runs";
import Best from "./views/Best";
import Race from "./views/Race";
import AddForm from "./sheets/AddForm";
import DetailSheet from "./sheets/DetailSheet";
import RaceSheet from "./sheets/RaceSheet";
import DataSheet from "./sheets/DataSheet";
import NormSheet from "./sheets/NormSheet";

const VIEWS: Record<string, React.ComponentType> = { home: Home, runs: Runs, best: Best, race: Race };

function CurrentView() {
  const { hash } = useApp();
  const V = VIEWS[hash] || Home;
  return <V />;
}

function SheetHost() {
  const { sheet } = useApp();
  if (!sheet) return null;
  switch (sheet.type) {
    case "add": return <AddForm run={sheet.run} />;
    case "detail": return <DetailSheet id={sheet.id} />;
    case "race": return <RaceSheet />;
    case "data": return <DataSheet />;
    case "norm": return <NormSheet />;
    default: return null; // 로그인/티어/랭킹 제출 관련 시트는 다음 커밋에서 연결
  }
}

function Shell() {
  const { hash } = useApp();
  return (
    <div className="app">
      <header className="top">
        <span className="logo">TRACK<b>.</b></span>
        <WhoButton />
      </header>
      <main id="view"><CurrentView /></main>
      <p className="foot" id="foot">기록은 이 브라우저에 저장돼요<br />랭킹에 올린 기록만 서버에 보관돼요</p>
      <Tabs current={hash} />
      <div id="modal"><SheetHost /></div>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
