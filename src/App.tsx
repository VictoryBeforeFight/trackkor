import { useEffect } from "react";
import { AppProvider, useApp } from "./state/AppContext";
import Tabs from "./components/Tabs";
import { Wordmark } from "./components/Logo";
import { UserIcon } from "./components/Icons";
import PromoteOverlay from "./components/PromoteOverlay";
import SeasonFinaleOverlay from "./components/SeasonFinaleOverlay";
import Home from "./views/Home";
import Runs from "./views/Runs";
import Best from "./views/Best";
import Race from "./views/Race";
import Tier from "./views/Tier";
import Me from "./views/Me";
import AddForm from "./sheets/AddForm";
import DetailSheet from "./sheets/DetailSheet";
import RaceSheet from "./sheets/RaceSheet";
import DataSheet from "./sheets/DataSheet";
import NormSheet from "./sheets/NormSheet";
import AuthSheet from "./sheets/AuthSheet";
import NickSheet from "./sheets/NickSheet";
import ProfileSheet from "./sheets/ProfileSheet";
import TierStartSheet from "./sheets/TierStartSheet";
import PickerSheet from "./sheets/PickerSheet";
import SubmitSheet from "./sheets/SubmitSheet";
import ResultSheet from "./sheets/ResultSheet";
import CardPreviewSheet from "./sheets/CardPreviewSheet";
import PhotoUnreadableSheet from "./sheets/PhotoUnreadableSheet";
import CardChoiceSheet from "./sheets/CardChoiceSheet";
import CrewCreateSheet from "./sheets/CrewCreateSheet";
import CrewMenuSheet from "./sheets/CrewMenuSheet";
import CrewRenameSheet from "./sheets/CrewRenameSheet";
import CrewKickListSheet from "./sheets/CrewKickListSheet";
import CrewConfirmSheet from "./sheets/CrewConfirmSheet";
import CrewKickConfirmSheet from "./sheets/CrewKickConfirmSheet";
import CrewInvite from "./views/CrewInvite";
import { crewTokenFromHash } from "./lib/crewLink";

const VIEWS: Record<string, React.ComponentType> = {
  home: Home, runs: Runs, best: Best, race: Race, tier: Tier, me: Me,
};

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
    case "auth": return <AuthSheet />;
    case "nick": return <NickSheet />;
    case "profile": return <ProfileSheet />;
    case "tierStart": return <TierStartSheet />;
    case "picker": return <PickerSheet />;
    case "submit": return <SubmitSheet id={sheet.id} />;
    case "result": return <ResultSheet rec={sheet.rec} />;
    case "cardPreview": return <CardPreviewSheet canvas={sheet.canvas} />;
    case "photoUnreadable": return <PhotoUnreadableSheet />;
    case "cardChoice": return <CardChoiceSheet />;
    case "crewCreate": return <CrewCreateSheet />;
    case "crewMenu": return <CrewMenuSheet crew={sheet.crew} />;
    case "crewRename": return <CrewRenameSheet crew={sheet.crew} />;
    case "crewKickList": return <CrewKickListSheet crew={sheet.crew} />;
    case "crewConfirm": return <CrewConfirmSheet crew={sheet.crew} action={sheet.action} email={sheet.email} />;
    case "crewKickConfirm": return <CrewKickConfirmSheet crew={sheet.crew} member={sheet.member} />;
    default: return null;
  }
}

function SaveFailBanner() {
  const { saveFailed, openSheet } = useApp();
  if (!saveFailed) return null;
  return (
    <div className="tip bad" style={{ margin: "0 20px 12px" }}>
      방금 바꾼 내용이 이 기기에 저장되지 않았어요. 저장 공간이 꽉 찼을 수 있어요 — 기록이 사라지기 전에{" "}
      <button type="button" style={{ color: "inherit", fontWeight: 700, textDecoration: "underline" }} onClick={() => openSheet({ type: "data" })}>내보내기</button>로 백업해 주세요.
    </div>
  );
}

/** 전역 알림(2초, SPEC 공통) — 시트(SheetHost)가 Best.tsx와 형제라 그쪽 state에 못 닿아서
 * 여기 Shell에 한 번 둡니다. */
function Toast() {
  const { toast } = useApp();
  if (!toast) return null;
  return <div className="toast" role="status">{toast}</div>;
}

function Shell() {
  const { hash, promote, seasonFinale, crewTabActive } = useApp();
  const inviteToken = crewTokenFromHash(hash);
  const view = VIEWS[hash] ? hash : "home";
  const heroView = view === "home" || view === "tier";
  useEffect(() => {
    document.body.dataset.view = inviteToken !== null ? "crew-invite" : view;
  }, [view, inviteToken]);
  if (inviteToken !== null) {
    // 초대받은 사람 화면(SPEC §4/§5/§8) — 전체 화면, 아래 탭바·헤더 없음.
    return (
      <div className="app">
        <CrewInvite token={inviteToken} />
        <div id="modal"><SheetHost /></div>
        <Toast />
      </div>
    );
  }
  return (
    <div className="app">
      {!heroView && (
        <header className="top">
          <Wordmark />
          <a className="who" href="#me" aria-label="내 정보">
            <span className="avatar"><UserIcon /></span>
          </a>
        </header>
      )}
      <SaveFailBanner />
      <main id="view"><CurrentView /></main>
      {/* 크루 탭에서는 티어도 서버로 보고되므로(D1) "랭킹에 올린 기록만 서버에 보관돼요"가
       * 사실과 다릅니다 — 검수 피드백: 그 탭에서만 문구를 바꿉니다. */}
      <p className="foot" id="foot">
        {crewTabActive
          ? <>기록은 이 브라우저에 저장돼요<br />크루에는 닉네임과 티어, 티어가 유지되는 날짜만 보내요</>
          : <>기록은 이 브라우저에 저장돼요<br />랭킹에 올린 기록만 서버에 보관돼요</>}
      </p>
      <Tabs current={VIEWS[hash] ? hash : "home"} />
      <div id="modal"><SheetHost /></div>
      {promote && <PromoteOverlay grade={promote.tier.grade} score={promote.tier.score} isFirst={promote.isFirst} />}
      {!promote && seasonFinale && <SeasonFinaleOverlay season={seasonFinale} />}
      <Toast />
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
