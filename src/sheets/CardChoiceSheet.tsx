import { useRef } from "react";
import { computeTier, tierImg, tierStep } from "../lib/tier";
import { loadCardFonts, loadImg, drawTierCard, shareTierColorCard } from "../lib/shareCard";
import { trackTier } from "../lib/analytics";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function CardChoiceSheet() {
  const { S, closeSheet, openSheet } = useApp();
  const t = computeTier(S.runs, S.tierGender, S.tierBirthYear);
  const photoInput = useRef<HTMLInputElement>(null);
  if (!t) return null;

  function colorCard() {
    if (!t) return;
    trackTier("share");
    shareTierColorCard(t.grade.name, t.score, t.grade.family, tierStep(t.grade.name));
    closeSheet();
  }

  function onPhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!t || !file) return;
    trackTier("share");
    const family = t.grade.family;
    const step = tierStep(t.grade.name);
    const reader = new FileReader();
    reader.onload = () => {
      const fonts = loadCardFonts(`${t.grade.name} ${t.score}점`, "많이 뛴 거 말고, 진짜 실력은 몇 티어?");
      Promise.all([fonts, loadImg(reader.result as string), loadImg(tierImg(family, step))]).then(([, photoImg, medalImg]) => {
        closeSheet();
        if (!photoImg) { openSheet({ type: "photoUnreadable" }); return; }
        const cv = drawTierCard(t.grade.name, t.score, medalImg, photoImg);
        openSheet({ type: "cardPreview", canvas: cv });
      });
    };
    reader.onerror = () => { closeSheet(); openSheet({ type: "photoUnreadable" }); };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  return (
    <Sheet>
      <h2>인증 카드 만들기</h2>
      <p className="meta">카드로 만들어서 공유해요</p>
      <div style={{ height: 10 }} />
      <button className="btn sm" type="button" onClick={colorCard}>색 카드</button>
      <div style={{ height: 8 }} />
      <button className="btn sm ghost" type="button" onClick={() => photoInput.current?.click()}>사진으로</button>
      <input ref={photoInput} type="file" accept="image/*" hidden onChange={onPhotoChange} />
    </Sheet>
  );
}
