import { Wordmark } from "./Logo";
import { UserIcon } from "./Icons";

/* 홈·티어의 전체화면 히어로 안에 올라가는 로고+내 정보 아이콘 — 원래 공용 헤더가 하던 일을
   히어로 색(on) 위에 그대로 올립니다. 아이콘 뒤 원(.avatar 배경)은 없습니다. */
export default function HeroHead({ color }: { color: string }) {
  return (
    <div className="herohead" style={{ color }}>
      <Wordmark />
      <a className="herohead-who" href="#me" aria-label="내 정보"><UserIcon /></a>
    </div>
  );
}
