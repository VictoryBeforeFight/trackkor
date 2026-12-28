import { FAMILIES, TIER_ART, tierImg } from "./tier";
import { crewCardBarWidth, crewCardBigLine, crewCardSmallLine, type CrewCardData } from "./crewScreen";

/* 로고 워드마크 패스. viewBox가 "0 12 264.08 76"이라(y 12~88) 기준선은 88, 캡 높이는 29.5. */
const LOGO_PATH =
  "M0 12H56A31.75 31.75 0 0 1 56 75.5H39V65.5H56A21.75 21.75 0 0 0 56 22H0ZM0 29.5H56A14.25 14.25 0 0 1 56 58H39V48H56A4.25 4.25 0 0 0 56 39.5H0ZM13 29.5H25V88H13ZM39 29.5H51V88H39ZM55 65.5H68.44L85.99 88H72.55ZM95.75 88V33A21 21 0 0 1 137.75 33V88H125.75V33A9 9 0 0 0 107.75 33V88ZM107.25 57.6H126.25V67.6H107.25ZM194.75 12H186.75A38 38 0 0 0 186.75 88H194.75V76H186.75A26 26 0 0 1 186.75 24H194.75ZM205.75 12H217.75V88H205.75ZM216.75 44.12L233.75 12H248.75L216.75 62.12ZM226.75 44.68H240.25L264.08 88H250.58Z";
const logoPath2D = new Path2D(LOGO_PATH);

/* 승급 회전. -turn 이미지: 8×8칸에 63장, 정면까지 남은 각도 순서.
   0~45도는 2.8도 간격, 180도까지 5도 간격, 그 뒤는 9도 간격 — 확정 시안(tier-code)의 TURN/drawTurn 그대로. */
export const TURN: number[] = (() => {
  const t: number[] = [];
  for (let i = 0; i < 16; i++) t.push((i * 45) / 16);
  for (let i = 0; i < 27; i++) t.push(45 + i * 5);
  for (let i = 0; i < 20; i++) t.push(180 + i * 9);
  return t;
})();

/* left: 정면까지 남은 각도. 정면 칸은 선명한 큰 이미지(still)로 그려서 멈출 때 또렷해집니다 */
export function drawTurn(cv: HTMLCanvasElement, turn: HTMLImageElement, still: HTMLImageElement, left: number) {
  const ctx = cv.getContext("2d")!;
  const W = cv.width;
  const c = turn.naturalWidth / 8;
  const d = ((left % 360) + 360) % 360;
  let i = TURN.length - 1;
  while (TURN[i] > d) i--;
  function put(nRaw: number) {
    const n = nRaw % TURN.length;
    if (n === 0) ctx.drawImage(still, 0, 0, W, W);
    else ctx.drawImage(turn, (n % 8) * c, Math.floor(n / 8) * c, c, c, 0, 0, W, W);
  }
  ctx.clearRect(0, 0, W, W);
  ctx.globalAlpha = 1;
  const to = i + 1 < TURN.length ? TURN[i + 1] : 360;
  const t = (d - TURN[i]) / (to - TURN[i]);
  if (d < 45) {
    put(i + 1);
    ctx.globalAlpha = 1 - t;
    put(i);
    ctx.globalAlpha = 1;
  } else {
    put(t < 0.5 ? i : i + 1);
  }
}

/* 승급 장면 — 메달이 4바퀴를 빠르게 돌다가 느려지며 3초에 정면으로 멈추고,
   색은 1~3.6초에 천천히 번지고, 이름·버튼은 2.5~3.1초에 나타납니다.
   medal: 캔버스, flood: 색이 번지는 div, reveal: 이름·버튼을 함께 감싼 요소, turn/still: 불러온 이미지,
   family: TIER_ART 키, calm: 움직임 줄이기 여부. 돌려주는 함수를 부르면 멈춥니다 */
export function playTierUp(
  medal: HTMLCanvasElement,
  flood: HTMLDivElement,
  reveal: HTMLDivElement,
  turn: HTMLImageElement | null,
  still: HTMLImageElement,
  family: string,
  calm: boolean,
  onDone?: () => void
): () => void {
  medal.style.transform = "none";
  const art = TIER_ART[family];
  const box = flood.parentElement!.getBoundingClientRect();
  const m = medal.getBoundingClientRect();
  const cx = m.left + m.width / 2 - box.left;
  const cy = m.top + m.height / 2 - box.top;
  const R = Math.hypot(Math.max(cx, box.width - cx), Math.max(cy, box.height - cy));
  const D = (R * 2) / 0.8;
  // flood는 fixed로 둡니다 — promo-scrim이 스크롤 가능(overflow-y:auto)해지면서, 화면보다 훨씬
  // 큰 이 원(absolute였다면 scrollHeight를 끌어올림)이 빈 스크롤 영역을 만들지 않게 하기 위함.
  flood.style.cssText =
    "position:fixed;border-radius:50%;pointer-events:none;width:" + D + "px;height:" + D + "px;left:" +
    (cx - D / 2) + "px;top:" + (cy - D / 2) + "px;background:radial-gradient(closest-side," + art.a + "," + art.b + " 80%," + art.b + "00)";
  flood.parentElement!.style.background = "#08090B";
  function part(ms: number, a: number, b: number) { return Math.max(0, Math.min(1, (ms - a) / (b - a))); }
  function ease(v: number, p: number) { return 1 - Math.pow(1 - v, p); }
  function set(ms: number) {
    const left = 1440 * Math.pow(1 - part(ms, 0, 3000), 3);
    const size = "scale(" + (0.7 + 0.3 * ease(part(ms, 0, 2600), 2)) + ")";
    // turn 스프라이트가 없으면(늦거나 실패) drawTurn 대신 정지 메달을 CSS rotateY로 같은 궤적으로 돌립니다
    if (turn) drawTurn(medal, turn, still, left);
    medal.style.transform = turn ? size : "perspective(900px) " + size + " rotateY(" + -left + "deg)";
    medal.style.filter = ms < 1300 ? "brightness(" + (0.08 + 0.92 * ease(part(ms, 0, 1300), 2)) + ")" : "none";
    flood.style.transform = "scale(" + ease(part(ms, 1000, 3600), 1.8) + ")";
    const v = ease(part(ms, 2500, 3100), 3);
    reveal.style.opacity = String(v);
    reveal.style.transform = "translateY(" + (1 - v) * 20 + "px)";
    reveal.style.pointerEvents = v > 0.5 ? "" : "none";
    if (ms >= 3600) {
      flood.parentElement!.style.background = art.b;
      if (onDone) onDone();
    }
  }
  // turn이 없을 때 set()은 drawTurn을 건너뛰므로, 캔버스에 정지 메달을 미리 그려 둡니다(움직임 줄이기 포함)
  if (!turn) {
    const sx = medal.getContext("2d")!;
    sx.clearRect(0, 0, medal.width, medal.height);
    sx.drawImage(still, 0, 0, medal.width, medal.height);
  }
  if (calm) { set(1e4); return () => {}; }
  let id = 0;
  let t0: number | null = null;
  set(0);
  id = requestAnimationFrame(function step(n) {
    if (t0 === null) t0 = n;
    set(n - t0);
    if (n - t0 < 3600) id = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(id);
}

export function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number) {
  const ir = img.width / img.height;
  const dr = w / h;
  let sx: number, sy: number, sw: number, sh: number;
  if (ir > dr) { sh = img.height; sw = sh * dr; sx = (img.width - sw) / 2; sy = 0; }
  else { sw = img.width; sh = sw / dr; sx = 0; sy = (img.height - sh) / 2; }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

export function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/* 공유 카드 — 좌표·크기·그림자까지 확정 시안 그대로.
   글자는 위 250px·아래 340px 밖에 있어 인스타 스토리 UI와 안 겹칩니다.
   photoImg가 있으면 사진 카드(갈무리한 러닝 사진 배경 + 작은 메달), 없으면 색 카드(티어 색 배경 + 큰 메달). */
export function drawTierCard(name: string, score: number, medalImg: HTMLImageElement | null, photoImg: HTMLImageElement | null): HTMLCanvasElement {
  const family = name.split(" ")[0];
  const art = TIER_ART[family];
  const cv = document.createElement("canvas");
  const W = 1080, H = 1920;
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d")!;
  const on = photoImg ? "#FFFFFF" : art.on;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textBaseline = "alphabetic";
  if (photoImg) {
    drawCover(ctx, photoImg, 0, 0, W, H);
    const gb = ctx.createLinearGradient(0, 900, 0, 1600);
    gb.addColorStop(0, "rgba(0,0,0,0)");
    gb.addColorStop(1, "rgba(0,0,0,.78)");
    ctx.fillStyle = gb;
    ctx.fillRect(0, 0, W, H);
    const gt = ctx.createLinearGradient(0, 0, 0, 460);
    gt.addColorStop(0, "rgba(0,0,0,.4)");
    gt.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gt;
    ctx.fillRect(0, 0, W, 460);
  } else {
    const g = ctx.createRadialGradient(540, 800, 0, 540, 800, 1250);
    g.addColorStop(0, art.a);
    g.addColorStop(1, art.b);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.45)";
  if (medalImg) {
    if (photoImg) { ctx.shadowBlur = 40; ctx.shadowOffsetY = 20; ctx.drawImage(medalImg, 38, 930, 400, 400); }
    else { ctx.shadowBlur = 80; ctx.shadowOffsetY = 64; ctx.drawImage(medalImg, 20, 256, 1040, 1040); }
  }
  ctx.restore();
  ctx.fillStyle = on;
  ctx.save();
  const logoScale = 0.65; // 패스 좌표(y 12~88, 기준선 88)를 예전 52px 글자와 비슷한 높이로
  ctx.translate(72, 302 - logoScale * 88);
  ctx.scale(logoScale, logoScale);
  ctx.fill(logoPath2D);
  ctx.restore();
  ctx.textAlign = "right";
  ctx.font = "500 34px 'Pretendard Variable',sans-serif";
  ctx.fillText("trackkor.vercel.app", W - 72, 300);
  let fs = 190;
  ctx.textAlign = "left";
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "-9px";
  do {
    ctx.font = "700 " + fs + "px 'Pretendard Variable',sans-serif";
    fs -= 6;
  } while (ctx.measureText(name).width > 640);
  ctx.fillText(name, 64, 1486);
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "0px";
  ctx.textAlign = "right";
  ctx.font = "500 84px 'Pretendard Variable',sans-serif";
  ctx.fillText(score + "점", W - 72, 1486);
  ctx.textAlign = "left";
  ctx.font = "500 38px 'Pretendard Variable',sans-serif";
  ctx.fillText("많이 뛴 거 말고, 진짜 실력은 몇 티어?", 72, 1566);
  return cv;
}

export function downloadBlob(blob: Blob, filename = "track-tier.png") {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1200);
}

// location.origin을 쓰면 미리보기 배포에서 공유할 때 Vercel 로그인이 필요한 주소가
// 나가므로 고정 주소를 씁니다(1차 공개 재검수 — 카톡 공유에 앱 링크 같이 보내기).
const SHARE_APP_URL = "https://trackkor.vercel.app/#tier";

export function shareOrSaveBlob(
  cv: HTMLCanvasElement, preferShare: boolean,
  filename = "track-tier.png", title = "TRACK 티어", text = "많이 뛴 거 말고, 진짜 실력은 몇 티어?"
) {
  cv.toBlob((blob) => {
    if (!blob) return;
    const canShareFile =
      preferShare &&
      (navigator as any).canShare &&
      (() => {
        try {
          return (navigator as any).canShare({ files: [new File([blob], "a.png", { type: "image/png" })] });
        } catch {
          return false;
        }
      })();
    if (canShareFile) {
      const file = new File([blob], filename, { type: "image/png" });
      // url 항목은 안 씁니다 — 파일과 같이 넘기면 앱에 따라 하나만 받거나 공유 목록에서
      // 빠질 수 있어서, text 끝에 링크를 붙이는 쪽으로 보냅니다.
      (navigator as any)
        .share({ files: [file], title, text: `${text}\n내 티어 보기 ${SHARE_APP_URL}` })
        .catch((err: any) => {
          // 공유 시트를 취소하면 AbortError가 와요 — 이때는 저장하지 않고 그냥 둡니다
          if (err && err.name !== "AbortError") downloadBlob(blob, filename);
        });
    } else {
      downloadBlob(blob, filename);
    }
  }, "image/png");
}

/* document.fonts.ready는 "지금까지 화면에 실제로 쓰인" 글꼴만 기다려서,
   카드를 처음 그릴 때(아직 어디에도 안 쓰인 이름·점수·문구 글자)는 글꼴이 안 온 채로 그려질 수 있어요.
   실패해도(오래된 브라우저, 로드 실패) 카드는 그대로 그려지게 둡니다. */
export function loadCardFonts(nameAndScore: string, tagline: string): Promise<void> {
  const fonts = (document as any).fonts;
  if (!fonts || !fonts.load) return Promise.resolve();
  return Promise.all([
    fonts.load("700 80px 'Pretendard Variable'", nameAndScore),
    fonts.load("500 38px 'Pretendard Variable'", tagline),
    fonts.load("700 52px 'Pretendard Variable'"),
    fonts.load("500 34px 'Pretendard Variable'"),
  ]).then(() => undefined).catch(() => undefined);
}

/* 색 카드(티어 색 배경 + 큰 메달)를 만들어 바로 공유/저장합니다 */
export function shareTierColorCard(gradeName: string, score: number, family: string, step: number): Promise<void> {
  const fonts = loadCardFonts(`${gradeName} ${score}점`, "많이 뛴 거 말고, 진짜 실력은 몇 티어?");
  return Promise.all([fonts, loadImg(tierImg(family, step))]).then(([, medalImg]) => {
    const cv = drawTierCard(gradeName, score, medalImg, null);
    shareOrSaveBlob(cv, true);
  });
}

/* 시즌 카드 — drawTierCard의 색 카드에 시즌 이름·기간을 더합니다(색 카드만, 사진 카드는 없음).
   메달(20,256,1040,1040) 위, 원형 메달 바깥 모서리 자리에 둬서 아래쪽(인스타 UI가 가리는 1580
   아래)과 안 겹치게 합니다 — 검수에서 1620은 가려진다는 지적을 받아 366으로 옮겼습니다. */
export function drawSeasonCard(
  seasonLabel: string, dateRange: string, gradeName: string, score: number, medalImg: HTMLImageElement | null
): HTMLCanvasElement {
  const cv = drawTierCard(gradeName, score, medalImg, null);
  const ctx = cv.getContext("2d")!;
  const family = gradeName.split(" ")[0];
  const art = TIER_ART[family];
  const W = cv.width;
  ctx.fillStyle = art.on;
  ctx.textAlign = "left";
  ctx.font = "700 48px 'Pretendard Variable',sans-serif";
  ctx.fillText(seasonLabel, 72, 366);
  ctx.textAlign = "right";
  ctx.font = "500 34px 'Pretendard Variable',sans-serif";
  ctx.fillText(dateRange, W - 72, 366);
  return cv;
}
export function shareSeasonColorCard(
  seasonLabel: string, dateRange: string, gradeName: string, score: number, family: string, step: number
): Promise<void> {
  const fonts = loadCardFonts(`${gradeName} ${score}점`, seasonLabel);
  return Promise.all([fonts, loadImg(tierImg(family, step))]).then(([, medalImg]) => {
    const cv = drawSeasonCard(seasonLabel, dateRange, gradeName, score, medalImg);
    shareOrSaveBlob(cv, true, "track-season.png", "TRACK 시즌 카드", `${seasonLabel} ${gradeName} ${score}점`);
  });
}

/* 0명 티어의 윤곽 메달 — ctx.filter(brightness/invert/opacity)는 사파시(아이폰)에서 기본
   꺼져 있어(MDN 호환표) 원래 색 그대로 나오는 버그가 있었습니다(D2 재검수 피드백 1번).
   filter 대신, 작은 임시 캔버스에 메달을 그리고 globalCompositeOperation "source-in"으로
   흰색을 채워(불투명한 픽셀만 전부 흰색이 되고 투명도는 그대로 남음) 본 캔버스에
   globalAlpha .15로 그립니다 — 모든 브라우저에서 같은 방식(합성 연산)으로 동작합니다. */
function drawOutlineMedal(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const tmp = document.createElement("canvas");
  tmp.width = w;
  tmp.height = h;
  const tctx = tmp.getContext("2d")!;
  tctx.drawImage(img, 0, 0, w, h);
  tctx.globalCompositeOperation = "source-in";
  tctx.fillStyle = "#FFFFFF";
  tctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.drawImage(tmp, x, y, w, h);
  ctx.restore();
}

/* 크루 카드(SPEC §9) — 색 카드와 같은 1080x1920 틀을 쓰지만 배경은 항상 어두운 고정색이라
   drawTierCard를 재사용하지 않고 따로 그립니다. 집계(막대 합/제외 인원/막대 폭)는 전부
   crewScreen.ts의 crewCardData/crewCardBigLine 등 순수 함수가 맡고, 여기서는 좌표만 다룹니다. */
export function drawCrewCard(data: CrewCardData, medalImgs: Record<string, HTMLImageElement | null>): HTMLCanvasElement {
  const BG = "#14161A", FG = "#F4F5F2", MUT = "#A2A9B2", BAR = "#C6FF00";
  const cv = document.createElement("canvas");
  const W = 1080, H = 1920;
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = FG;
  ctx.save();
  const logoScale = 0.65;
  ctx.translate(72, 302 - logoScale * 88);
  ctx.scale(logoScale, logoScale);
  ctx.fill(logoPath2D);
  ctx.restore();
  ctx.textAlign = "right";
  ctx.font = "500 34px 'Pretendard Variable',sans-serif";
  ctx.fillText("trackkor.vercel.app", W - 72, 300);
  ctx.textAlign = "left";
  let fs = 110;
  ctx.font = "900 " + fs + "px 'Pretendard Variable',sans-serif";
  while (ctx.measureText(data.crewName).width > 936 && fs > 60) {
    fs -= 4;
    ctx.font = "900 " + fs + "px 'Pretendard Variable',sans-serif";
  }
  ctx.fillText(data.crewName, 72, 452);
  ctx.font = "700 44px 'Pretendard Variable',sans-serif";
  ctx.fillText(crewCardBigLine(data), 72, 524);
  const small = crewCardSmallLine(data);
  if (small) {
    ctx.fillStyle = MUT;
    ctx.font = "500 34px 'Pretendard Variable',sans-serif";
    ctx.fillText(small, 72, 574);
  }
  ctx.fillStyle = MUT;
  ctx.font = "500 38px 'Pretendard Variable',sans-serif";
  ctx.fillText("티어는 각자 직접 넣은 기록 기준이에요", 72, 1566);
  const maxCount = Math.max(0, ...data.dist.map((d) => d.count));
  data.dist.forEach((slot, i) => {
    const rowTop = 614 + i * 128;
    const zero = slot.count === 0;
    const img = medalImgs[slot.family];
    if (img) {
      if (zero) drawOutlineMedal(ctx, img, 72, rowTop, 116, 116);
      else ctx.drawImage(img, 72, rowTop, 116, 116);
    }
    ctx.fillStyle = zero ? MUT : FG;
    ctx.textAlign = "left";
    ctx.font = (zero ? "600 " : "800 ") + "48px 'Pretendard Variable',sans-serif";
    ctx.fillText(slot.family, 212, rowTop + 74);
    if (!zero) {
      const bw = crewCardBarWidth(slot.count, maxCount);
      ctx.fillStyle = BAR;
      ctx.beginPath();
      ctx.roundRect(460, rowTop + 45, bw, 26, 13);
      ctx.fill();
    }
    ctx.fillStyle = zero ? MUT : FG;
    ctx.textAlign = "right";
    ctx.font = (zero ? "600 " : "800 ") + "52px 'Pretendard Variable',sans-serif";
    ctx.fillText(slot.count + "명", W - 72, rowTop + 74);
  });
  return cv;
}

/* loadCardFonts는 두 자리에 각각 글자를 넘겨 받는데(글꼴이 글자 단위로 나뉘어 받아지는
   dynamic-subset이라, 안 넘긴 글자는 카드를 처음 그릴 때 다른 글꼴로 그려질 수 있음 — D2
   재검수 피드백 2번), 어느 쪽이 어떤 유니코드 구간을 받아 두는지 모르므로 카드에 실제로
   그려지는 글자 전부를 양쪽에 똑같이 넘겨 모든 경우를 덮습니다. */
export function shareCrewCard(data: CrewCardData): Promise<void> {
  const chars = [
    data.crewName, crewCardBigLine(data), crewCardSmallLine(data) || "",
    "티어는 각자 직접 넣은 기록 기준이에요", "챌린저 마스터 다이아 플래티넘 골드 실버 브론즈",
    "0123456789명", "trackkor.vercel.app",
  ].join(" ");
  const fonts = loadCardFonts(chars, chars);
  const imgs = Promise.all(FAMILIES.map((f) => loadImg(tierImg(f, 1)).then((img) => [f, img] as const)));
  return Promise.all([fonts, imgs]).then(([, pairs]) => {
    const medalImgs: Record<string, HTMLImageElement | null> = {};
    for (const [f, img] of pairs) medalImgs[f] = img;
    const cv = drawCrewCard(data, medalImgs);
    shareOrSaveBlob(cv, true, "track-crew.png", "TRACK 크루 카드", `${data.crewName} ${crewCardBigLine(data)}`);
  });
}
