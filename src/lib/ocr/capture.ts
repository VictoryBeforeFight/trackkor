import { createWorker, PSM, type Worker } from "tesseract.js";
import { todayISO } from "../date";
import { extractDate, extractHeartRate, resolveDistanceAndTime } from "./extract";
import { fallbackYOffsetFraction, loadImageFromFile, toHighContrastDateImage, toNumberImage } from "./image";
import { flattenWords } from "./types";

export class CaptureCancelled extends Error {}

export interface CaptureResult {
  date: string | null;
  km: number | null;
  sec: number | null;
  heartRate: number | null;
  /** 거리·시간을 확정하지 못했음(후보가 없거나 여럿) — 두 칸 다 비우고 확인 요청 표시용 */
  distanceTimeAmbiguous: boolean;
}

export interface CaptureHandle {
  promise: Promise<CaptureResult>;
  cancel: () => void;
}

/** 버튼을 눌렀을 때만 불러옵니다(지연 로딩). 시트를 닫으면 cancel()로 작업을 취소하고
 * 진행 중이던 tesseract worker를 정리합니다 — 늦게 끝난 결과가 다른 시트를 채우면 안 되므로,
 * 호출부는 반드시 cancel 이후의 promise 거부(CaptureCancelled)를 조용히 무시해야 합니다. */
export function startCapture(file: File): CaptureHandle {
  let cancelled = false;
  let worker: Worker | null = null;

  function killWorker() {
    if (worker) {
      const w = worker;
      worker = null;
      w.terminate().catch(() => {});
    }
  }

  function guard() {
    if (cancelled) {
      killWorker();
      throw new CaptureCancelled();
    }
  }

  function cancel() {
    cancelled = true;
    killWorker();
  }

  const promise = (async (): Promise<CaptureResult> => {
    const img = await loadImageFromFile(file);
    guard();
    const numberImage = toNumberImage(img);

    worker = await createWorker("eng");
    guard();
    // 1) 숫자: 폭 1179 이미지 → eng, PSM 6
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const engResult = await worker.recognize(numberImage, {}, { blocks: true, text: true });
    guard();

    // 2) 날짜·심박 라벨: 같은 이미지 → kor, PSM 11 (kor+eng를 같이 쓰면 "9월 8일"이 "9월 82"처럼 깨짐)
    await worker.reinitialize("kor");
    guard();
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const korResultA = await worker.recognize(numberImage, {}, { blocks: true, text: true });
    guard();

    const korWordsA = flattenWords(korResultA.data);
    let date = extractDate(korResultA.data.text, todayISO());
    const hasHrLabelA = korWordsA.some((w) => w.text.includes("심박"));

    let fallbackKorWords: ReturnType<typeof flattenWords> | undefined;
    let fallbackImageWidth: number | undefined;
    let fallbackYOffset: number | undefined;

    if (!date || !hasHrLabelA) {
      // 3) 날짜나 심박 라벨 중 하나라도 없으면 한 번 더: 고대비 이미지로 재시도
      const highContrast = toHighContrastDateImage(img);
      guard();
      const korResultB = await worker.recognize(highContrast, {}, { blocks: true, text: true });
      guard();
      if (!date) date = extractDate(korResultB.data.text, todayISO());
      fallbackKorWords = flattenWords(korResultB.data);
      fallbackImageWidth = highContrast.width;
      fallbackYOffset = fallbackYOffsetFraction(numberImage);
    }

    const engWords = flattenWords(engResult.data);
    const dt = resolveDistanceAndTime(engResult.data.text);
    const heartRate = extractHeartRate({
      numberWords: engWords,
      primaryKorWords: korWordsA,
      imageWidth: numberImage.width,
      fallbackKorWords,
      fallbackImageWidth,
      fallbackYOffsetFraction: fallbackYOffset,
    });

    killWorker();

    return {
      date,
      km: dt ? dt.km : null,
      sec: dt ? dt.sec : null,
      heartRate,
      distanceTimeAmbiguous: !dt,
    };
  })();

  return { promise, cancel };
}
