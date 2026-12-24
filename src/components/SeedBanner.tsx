import { useApp } from "../state/AppContext";

export default function SeedBanner() {
  const { S, mutateS } = useApp();
  if (!S.seeded) return null;
  return (
    <div className="banner">
      <span>예시 기록으로 보고 있어요.</span>
      <button
        type="button"
        onClick={() =>
          mutateS((s) => {
            s.seeded = false;
            s.runs = [];
            s.races = [];
            s.submitted = {};
          })
        }
      >
        비우고 시작
      </button>
    </div>
  );
}
