/* 캔버스 기반 전처리. DOM 캔버스가 있어야 해서 유닛 테스트 대상이 아니고,
   Playwright로 직접 캡처 화면을 넣어 확인합니다. */

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("이미지를 읽지 못했어요"));
    };
    img.src = url;
  });
}

function drawScaledToWidth(img: HTMLImageElement, targetWidth: number): HTMLCanvasElement {
  const scale = targetWidth / img.naturalWidth;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(targetWidth);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** 1) 숫자용: 원본을 폭 1179로 맞춘 캔버스(eng/PSM6 숫자 읽기와, 같은 이미지의 kor/PSM11 날짜·심박 라벨 읽기에 공용으로 씁니다) */
export function toNumberImage(img: HTMLImageElement): HTMLCanvasElement {
  return drawScaledToWidth(img, 1179);
}

/** 3) 날짜·심박 라벨 복구용 고대비 이미지: 높이 8~62%만 잘라 폭 1768로 확대 → 흑백(max(R,G,B)) → 평균<140이면 반전 → 대비 스트레칭 */
export function toHighContrastDateImage(img: HTMLImageElement): HTMLCanvasElement {
  const cropTop = Math.round(img.naturalHeight * 0.08);
  const cropBottom = Math.round(img.naturalHeight * 0.62);
  const cropHeight = cropBottom - cropTop;
  const scale = 1768 / img.naturalWidth;

  const canvas = document.createElement("canvas");
  canvas.width = 1768;
  canvas.height = Math.round(cropHeight * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, cropTop, img.naturalWidth, cropHeight, 0, 0, canvas.width, canvas.height);

  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  const gray = new Uint8ClampedArray(px.length / 4);
  let sum = 0;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const v = Math.max(px[i], px[i + 1], px[i + 2]);
    gray[j] = v;
    sum += v;
  }
  const mean = sum / gray.length;
  const invert = mean < 140;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    let v = gray[j];
    if (invert) v = 255 - v;
    v = ((v - 60) * 255) / (230 - 60);
    v = Math.max(0, Math.min(255, v));
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/** toHighContrastDateImage가 원본에서 잘라낸 높이 비율(이미지 A 기준 정규화 y에 더해줄 보정값) */
export function fallbackYOffsetFraction(numberImage: HTMLCanvasElement): number {
  return 0.08 * (numberImage.height / numberImage.width);
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("캔버스 변환 실패"))), "image/png");
  });
}
