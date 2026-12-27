import type { CrewErrorCode } from "./crewClient";

/** 크루 만들기·참여 화면에서 에러 코드를 바로 보여줄 문구로 바꿉니다. already_in_crew·
 * crew_full·invite_invalid는 여기서 문구로 안 바뀌고 예외 화면(8번)으로 따로 빠지므로
 * 이 함수는 호출하는 쪽에서 그 셋을 먼저 걸러낸 뒤에 씁니다. */
export function crewErrorMessage(code: CrewErrorCode): string {
  switch (code) {
    case "crew_name_length": return "크루 이름은 2자 이상이에요.";
    case "crew_name_invalid": return "크루 이름에 쓸 수 없는 글자가 있어요.";
    case "nickname_invalid": return "한글, 영문, 숫자로 2~12자를 넣어 주세요.";
    case "nickname_taken": return "이미 쓰고 있는 닉네임이에요.";
    case "rate_limited": return "같은 와이파이에서 많은 사람이 한꺼번에 들어와 잠시 막혔어요. 와이파이를 끄거나 잠시 뒤에 다시 해 주세요.";
    case "offline": return "인터넷에 연결한 뒤 다시 해 주세요.";
    case "leader_only": return "크루장만 할 수 있어요.";
    case "not_a_member": case "crew_not_found": return "지금은 이 크루에 없어요.";
    default: return "잠시 후 다시 시도해 주세요.";
  }
}
