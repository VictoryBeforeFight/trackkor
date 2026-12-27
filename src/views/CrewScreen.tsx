import { useState } from "react";
import { hasTierProfile, hasUsableRun, tierImg } from "../lib/tier";
import { crewInviteUrl } from "../lib/crewLink";
import { addD, iso, todayISO } from "../lib/date";
import {
  crewCardAvailable, crewCardData, noTierCount, promotedThisMonth, restingCount, sortedCrewMembers, tierDistribution,
} from "../lib/crewScreen";
import { shareCrewCard } from "../lib/shareCard";
import { emailLinkBoxVisible, isAnonymousSession } from "../lib/crewClient";
import type { CrewMember, CrewState } from "../lib/crewClient";
import { MenuGlyph, ShareGlyph } from "../components/crewIcons";
import { useApp } from "../state/AppContext";

const MEMBER_PAGE = 20;
const PROMOTED_CAP = 5;

/** "다음 할 일" 상자(SPEC §6) — 내 티어가 아직 안 보일 때만(크루에 들어와 있고 tier_name이
 * null인 나에게만). 성별·출생연도가 없는지, 있는데 쓸 기록이 없는지로 안내 문구가 갈립니다. */
function TodoBox({ hasProfile, hasRecord }: { hasProfile: boolean; hasRecord: boolean }) {
  const { openSheet } = useApp();
  if (hasProfile && hasRecord) return null; // 둘 다 있으면 서버에 곧 반영되니 안내할 게 없음.
  return (
    <div className="crewtodo">
      <p className="t">크루에 내 티어가 아직 안 보여요</p>
      {!hasProfile ? (
        <>
          <p className="d">성별과 출생 연도를 넣으면 티어를 계산할 수 있어요.</p>
          <button className="btn crewsm" type="button" onClick={() => openSheet({ type: "tierStart" })}>티어 정보 넣기</button>
        </>
      ) : (
        <>
          <p className="d">5km 기록을 하나 넣으면 티어가 나오고 크루에도 보여요.</p>
          <button className="btn crewsm" type="button" onClick={() => openSheet({ type: "add" })}>기록 추가</button>
        </>
      )}
      <p className="fine">나에게만 보이는 안내예요.</p>
    </div>
  );
}

/** "메일을 연결해 두세요" 상자(SPEC §6, D3) — 익명 사용자에게만, "다음 할 일" 상자가 없을
 * 때만(그게 있으면 그게 우선) 보여줍니다. "나중에"는 14일 동안 숨깁니다. */
function EmailLinkBox({ onDismiss }: { onDismiss: () => void }) {
  const { openSheet } = useApp();
  return (
    <div className="crewtodo">
      <p className="t">메일을 연결해 두세요</p>
      <p className="d">휴대폰을 바꾸거나 브라우저 데이터를 지우면 크루에 다시 들어와야 해요.</p>
      <div className="row">
        <button className="btn crewsm" type="button" onClick={() => openSheet({ type: "auth" })}>메일 연결하기</button>
        <button className="later" type="button" onClick={onDismiss}>나중에</button>
      </div>
    </div>
  );
}

function TierDistGrid({ members }: { members: CrewMember[] }) {
  const dist = tierDistribution(members);
  const resting = restingCount(members);
  const noTier = noTierCount(members);
  const parts: string[] = [];
  if (resting > 0) parts.push(`쉬는 중 ${resting}명`);
  if (noTier > 0) parts.push(`티어 없음 ${noTier}명`);
  const sub = parts.length > 0
    ? `${parts.join(", ")}. 티어는 각자 직접 넣은 기록 기준이에요.`
    : "티어는 각자 직접 넣은 기록 기준이에요.";
  return (
    <div className="tierdistsec">
      <div className="tierdist">
        {dist.map((slot) => (
          <div className={"cell" + (slot.count === 0 ? " zero" : "")} key={slot.family}>
            <img src={tierImg(slot.family, 1, "s")} alt="" loading="lazy" />
            <b>{slot.family}</b>
            <span>{slot.count}명</span>
          </div>
        ))}
      </div>
      <p className="fine">{sub}</p>
    </div>
  );
}

function PromotedList({ members }: { members: CrewMember[] }) {
  const [expanded, setExpanded] = useState(false);
  const list = promotedThisMonth(members);
  if (list.length === 0) return null;
  const shown = expanded ? list : list.slice(0, PROMOTED_CAP);
  const more = list.length - shown.length;
  return (
    <div className="crewsection">
      <p className="h">이번 달 승급</p>
      {shown.map((m) => (
        <div className="promorow" key={m.id}>
          <span className="nick">{m.nickname}</span>
          <span className="chg">{m.promoted_from} <i>→</i> {m.tier_name}</span>
        </div>
      ))}
      {more > 0 && (
        <button className="more" type="button" onClick={() => setExpanded(true)}>{more}명 더 보기</button>
      )}
    </div>
  );
}

function MemberRow({ m }: { m: CrewMember }) {
  const noTier = !m.tier_name;
  const family = m.tier_name ? m.tier_name.split(" ")[0] : "브론즈";
  return (
    <div className={"crewrow" + (m.resting ? " resting" : "") + (noTier ? " notier" : "")}>
      <img src={tierImg(family, 1, "s")} alt="" loading="lazy" />
      <span className="nick">
        {m.nickname}
        {m.is_me && <i className="me">나</i>}
      </span>
      {noTier ? (
        <span className="t mut">티어 아직 없음</span>
      ) : m.resting ? (
        <span className="t mut">{m.tier_name}, 쉬는 중</span>
      ) : (
        <span className="t">{m.tier_name}</span>
      )}
    </div>
  );
}

function MemberList({ members }: { members: CrewMember[] }) {
  const [expanded, setExpanded] = useState(false);
  const sorted = sortedCrewMembers(members);
  const shown = expanded ? sorted : sorted.slice(0, MEMBER_PAGE);
  const more = sorted.length - shown.length;
  return (
    <div className="crewsection">
      <p className="h">크루원</p>
      {shown.map((m) => <MemberRow m={m} key={m.id} />)}
      {more > 0 && (
        <button className="more" type="button" onClick={() => setExpanded(true)}>{more}명 더 보기</button>
      )}
    </div>
  );
}

function useInvite(crew: CrewState, offline: boolean) {
  const { showToast } = useApp();
  return function doInvite() {
    if (offline) { showToast("인터넷에 연결한 뒤 다시 해 주세요."); return; }
    if (crew.members.length >= 50) { showToast("크루가 50명으로 꽉 찼어요."); return; }
    const url = crewInviteUrl(crew.invite_token);
    if (navigator.share) {
      navigator.share({ title: "TRACK 크루 초대", url }).catch(() => {});
      return;
    }
    // 검수 피드백: clipboard가 없거나 복사가 실패하면 아무 반응이 없었음 — 실패해도 알림을 남김.
    if (!navigator.clipboard) { showToast("링크를 복사하지 못했어요."); return; }
    navigator.clipboard.writeText(url).then(
      () => showToast("링크를 복사했어요."),
      () => showToast("링크를 복사하지 못했어요."),
    );
  };
}

/** 혼자일 때(SPEC §6) — 버튼·분포·승급 대신 "아직 나 혼자예요" 상자 + 크루원(나). */
function SoloBox({ crew, offline }: { crew: CrewState; offline: boolean }) {
  const doInvite = useInvite(crew, offline);
  return (
    <div className="crewalone">
      <p className="t">아직 나 혼자예요</p>
      <p className="d">초대 링크를 보내면 같이 달리는 사람들의 티어가 여기에 모여요.</p>
      <button className="btn" type="button" onClick={doInvite}>초대하기</button>
      <div className="crewsection">
        <p className="h">크루원</p>
        {crew.members.map((m) => <MemberRow m={m} key={m.id} />)}
      </div>
    </div>
  );
}

export default function CrewScreen({ crew, offline }: { crew: CrewState; offline: boolean }) {
  const { A, S, mutateS, openSheet, showToast } = useApp();
  const me = crew.members.find((m) => m.is_me);
  const hasProfile = hasTierProfile(S.tierGender, S.tierBirthYear);
  const hasRecord = hasUsableRun(S.runs);
  const showTodo = !!me && !me.tier_name;
  const showEmailLinkBox = !showTodo && emailLinkBoxVisible(isAnonymousSession(A), S.emailBoxSnoozedUntil, todayISO());
  const alone = crew.members.length === 1;
  const doInvite = useInvite(crew, offline);

  function snoozeEmailLinkBox() {
    mutateS((s) => { s.emailBoxSnoozedUntil = iso(addD(new Date(), 14)); });
  }

  function openMenu() {
    if (offline) { showToast("인터넷에 연결한 뒤 다시 해 주세요."); return; }
    openSheet({ type: "crewMenu", crew });
  }

  function makeCard() {
    if (offline) { showToast("인터넷에 연결한 뒤 다시 해 주세요."); return; }
    const data = crewCardData(crew.name, crew.members);
    if (!crewCardAvailable(data)) { showToast("티어가 있는 크루원이 생기면 만들 수 있어요."); return; }
    shareCrewCard(data).catch(() => {});
  }

  return (
    <div className="crewscreen">
      {offline && (
        <div className="offlineband">인터넷이 끊겨서 마지막으로 받은 크루 정보를 보여 주고 있어요.</div>
      )}
      <div className="crewhead">
        <div>
          <h2>{crew.name}</h2>
          <p className="cnt">{crew.members.length}명</p>
        </div>
        <button className="menubtn" type="button" aria-label="크루 메뉴" onClick={openMenu}>
          <MenuGlyph />
        </button>
      </div>

      {showTodo && <TodoBox hasProfile={hasProfile} hasRecord={hasRecord} />}
      {showEmailLinkBox && <EmailLinkBox onDismiss={snoozeEmailLinkBox} />}

      {alone ? (
        <SoloBox crew={crew} offline={offline} />
      ) : (
        <>
          <div className="crewbtnrow">
            <button className="btn ghost crewsm" type="button" onClick={doInvite}>
              <ShareGlyph />초대하기
            </button>
            <button className="btn ghost crewsm" type="button" onClick={makeCard}>
              크루 카드 만들기
            </button>
          </div>
          <TierDistGrid members={crew.members} />
          <PromotedList members={crew.members} />
          <MemberList members={crew.members} />
        </>
      )}
    </div>
  );
}
