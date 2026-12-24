import type { PSM as PSMType, Worker } from "tesseract.js";
import { todayISO } from "../date";
import { extractDate, extractHeartRate, resolveDistanceAndTime } from "./extract";
import { fallbackYOffsetFraction, loadImageFromFile, toHighContrastDateImage, toNumberImage } from "./image";
import { flattenWords } from "./types";

export class CaptureCancelled extends Error {}
/** 30초 동안 진행 신호가 없음 — 읽기 도구(엔진·언어 파일) 다운로드가 막힌 것으로 보고 취소합니다. */
export class CaptureStalled extends Error {}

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

const STALL_MS = 30000;

/** 버튼을 눌렀을 때만 tesseract.js를 불러옵니다(동적 import, 첫 화면 번들에서 뺌).
 * 시트를 닫으면 cancel()로 작업을 취소하고 진행 중이던 worker를 정리합니다 — 늦게 끝난
 * 결과가 다른 시트를 채우면 안 되므로, 호출부는 반드시 cancel 이후의 promise 거부
 * (CaptureCancelled)를 조용히 무시해야 합니다.
 * onProgress(0~1)로 읽기 진행률을 받을 수 있습니다 — 30초 동안 신호가 없으면
 * CaptureStalled로 끝납니다(네트워크가 막혀 엔진/언어 파일을 못 받는 상황). */
export function startCapture(file: File, onProgress?: (p: number) => void): CaptureHandle {
  let cancelled = false;
  let stalled = false;
  let worker: Worker | null = null;
  let lastProgressAt = Date.now();
  let stallTimer: ReturnType<typeof setInterval> | null = null;

  function clearStallTimer() {
    if (stallTimer) { clearInterval(stallTimer); stallTimer = null; }
  }
  function startStallWatch() {
    lastProgressAt = Date.now();
    clearStallTimer();
    stallTimer = setInterval(() => {
      if (!cancelled && Date.now() - lastProgressAt > STALL_MS) {
        stalled = true;
        cancel();
      }
    }, 2000);
  }

  function killWorker() {
    if (worker) {
      const w = worker;
      worker = null;
      // 작업이 아직 진행 중일 때 바로 terminate()하면 tesseract.js 내부에서 지금 틱에
      // 처리 중이던 메시지가 이미 null이 된 워커에 postMessage하려다 콘솔 에러를 남길 수
      // 있어 — 한 틱 미뤄서 그 처리가 먼저 끝나게 합니다.
      Promise.resolve().then(() => w.terminate().catch(() => {}));
    }
  }

  function guard() {
    if (cancelled) throw stalled ? new CaptureStalled() : new CaptureCancelled();
  }

  function cancel() {
    cancelled = true;
    clearStallTimer();
    killWorker();
  }

  const promise = (async (): Promise<CaptureResult> => {
    try {
      const img = await loadImageFromFile(file);
      guard();
      const numberImage = toNumberImage(img);

      const { createWorker, PSM } = await import("tesseract.js");
      const PSM_: typeof PSMType = PSM;
      guard();

      startStallWatch();
      worker = await createWorker("eng", undefined, {
        logger: (m) => {
          lastProgressAt = Date.now();
          if (typeof m.progress === "number") onProgress?.(m.progress);
        },
      });
      guard();
      // 1) 숫자: 폭 1179 이미지 → eng, PSM 6
      await worker.setParameters({ tessedit_pageseg_mode: PSM_.SINGLE_BLOCK });
      const engResult = await worker.recognize(numberImage, {}, { blocks: true, text: true });
      guard();

      // 2) 날짜·심박 라벨: 같은 이미지 → kor, PSM 11 (kor+eng를 같이 쓰면 "9월 8일"이 "9월 82"처럼 깨짐)
      await worker.reinitialize("kor");
      guard();
      await worker.setParameters({ tessedit_pageseg_mode: PSM_.SPARSE_TEXT });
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

      return {
        date,
        km: dt ? dt.km : null,
        sec: dt ? dt.sec : null,
        heartRate,
        distanceTimeAmbiguous: !dt,
      };
    } finally {
      clearStallTimer();
      killWorker();
    }
  })();

  return { promise, cancel };
}
