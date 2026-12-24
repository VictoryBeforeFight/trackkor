import { useApp } from "../state/AppContext";
import { UserIcon } from "./Icons";

export default function WhoButton() {
  const { A, openSheet } = useApp();
  const loggedIn = !!(A.token && A.nick);
  function onClick() {
    if (!A.token) { openSheet({ type: "auth" }); return; }
    if (!A.nick) { openSheet({ type: "nick" }); return; }
    openSheet({ type: "profile" });
  }
  return (
    <button className="who" type="button" onClick={onClick}>
      <span id="whoName">{loggedIn ? A.nick : "로그인"}</span>
      <span className="avatar" id="whoAv">{loggedIn ? A.nick![0] : <UserIcon />}</span>
    </button>
  );
}
