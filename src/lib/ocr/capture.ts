import type { PSM as PSMType, Worker } from "tesseract.js";
import { todayISO } from "../date";
import { extractDate, extractHeartRate, resolveDistanceAndTime } from "./extract";
import { fallbackYOffsetFraction, loadImageFromFile, toHighContrastDateImage, toNumberImage } from "./image";
import { flattenWords } from "./types";

export class CaptureCancelled extends Error {}
/** 읽기 도구(엔진·언어 파일)를 못 받았거나 응답이 없어서 멈췄음 — 사진 문제와는 다른 안내 문구를 씁니다. */
export class CaptureToolUnavailable extends Error {}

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

/** tesseract.js의 logger가 가끔 순서가 뒤집힌 진행률을 보낼 때(예: 55 다음에 56 대신 그보다
 * 작은 값), 지금까지 보여준 값보다 작으면 무시해서 화면상 진행률이 뒤로 가지 않게 합니다. */
export function clampProgress(max: number, next: number): number {
  return Math.max(max, next);
}

// 화면에 보여줄 전체 진행률은 단계별 raw progress(각 단계마다 0→1로 되풀이됨)를 아래 구간에
// 매핑해서 만듭니다 — 안 그러면 0%→100%가 여러 번 반복돼 보입니다.
const STAGE_RANGE: Record<string, [number, number]> = {
  load: [0, 0.35], eng: [0.35, 0.55], kor: [0.55, 0.8], fallback: [0.8, 1],
};

/** 버튼을 눌렀을 때만 tesseract.js를 불러옵니다(동적 import, 첫 화면 번들에서 뺌).
 * 시트를 닫으면 cancel()로 작업을 취소하고 진행 중이던 worker를 정리합니다 — 늦게 끝난
 * 결과가 다른 시트를 채우면 안 되므로, 호출부는 반드시 cancel 이후의 promise 거부
 * (CaptureCancelled)를 조용히 무시해야 합니다.
 * onProgress(0~1)로 전체 진행률을 받을 수 있습니다. stallMs(기본 30초) 동안 진행 신호가
 * 없으면 CaptureToolUnavailable로 끝납니다 — createWorker/reinitialize처럼 네트워크로 파일을
 * 받는 단계는 await 자체가 안 끝나서 평소의 guard() 지점까지 못 가므로, 그 호출들을
 * Promise.race로 취소 신호와 묶어서 바로 끝나게 합니다. */
export function startCapture(file: File, onProgress?: (p: number) => void, stallMs = STALL_MS): CaptureHandle {
  let cancelled = false;
  let stalled = false;
  let worker: Worker | null = null;
  let lastProgressAt = Date.now();
  let stallTimer: ReturnType<typeof setInterval> | null = null;
  let stage: keyof typeof STAGE_RANGE = "load";
  let maxProgress = 0;

  let rejectCancel!: (e: Error) => void;
  const cancelPromise = new Promise<never>((_, rej) => { rejectCancel = rej; });
  cancelPromise.catch(() => { /* Promise.race가 구독하기 전에 거부돼도 unhandled rejection이 안 나게 */ });

  function clearStallTimer() {
    if (stallTimer) { clearInterval(stallTimer); stallTimer = null; }
  }
  function startStallWatch() {
    lastProgressAt = Date.now();
    clearStallTimer();
    const tick = Math.min(2000, Math.max(50, Math.floor(stallMs / 10)));
    stallTimer = setInterval(() => {
      if (!cancelled && Date.now() - lastProgressAt > stallMs) {
        stalled = true;
        cancel();
      }
    }, tick);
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
    if (cancelled) throw stalled ? new CaptureToolUnavailable() : new CaptureCancelled();
  }

  function cancel() {
    if (cancelled) return;
    cancelled = true;
    clearStallTimer();
    rejectCancel(stalled ? new CaptureToolUnavailable() : new CaptureCancelled());
    killWorker();
  }

  // createWorker/reinitialize/recognize가 응답 자체를 안 주면(네트워크가 막혀서) guard()까지
  // 못 가므로, 그 await를 취소 신호와 Promise.race로 묶어 바로 끝나게 합니다.
  function race<T>(p: Promise<T>): Promise<T> {
    return Promise.race([p, cancelPromise]);
  }

  // import()/createWorker()/reinitialize()는 "읽기 도구"를 받는 단계라, 멈추거나 바로
  // 실패해도 모두 CaptureToolUnavailable로 묶습니다(사진 문제와 구분). recognize() 실패는
  // 사진 문제이므로 이 래퍼를 쓰지 않고 race()만 적용해 원래 에러 그대로 둡니다.
  async function toolStep<T>(p: Promise<T>): Promise<T> {
    try {
      return await race(p);
    } catch (e) {
      if (e instanceof CaptureCancelled || e instanceof CaptureToolUnavailable) throw e;
      throw new CaptureToolUnavailable();
    }
  }

  function reportProgress(raw: number) {
    const [s, e] = STAGE_RANGE[stage];
    maxProgress = clampProgress(maxProgress, s + raw * (e - s));
    onProgress?.(maxProgress);
  }

  const promise = (async (): Promise<CaptureResult> => {
    try {
      const img = await loadImageFromFile(file);
      guard();
      const numberImage = toNumberImage(img);

      startStallWatch();
      const { createWorker, PSM } = await toolStep(import("tesseract.js"));
      const PSM_: typeof PSMType = PSM;
      guard();

      const createdWorker = createWorker("eng", undefined, {
        logger: (m) => {
          lastProgressAt = Date.now();
          if (typeof m.progress === "number") reportProgress(m.progress);
        },
      });
      // 취소된 뒤에야 도착한 worker는 쓸 데가 없으니 바로 정리합니다(worker 변수가 아직
      // null이라 보통의 cancel()이 정리할 대상을 못 찾는 경우를 메웁니다).
      createdWorker.then((w) => { if (cancelled) w.terminate().catch(() => {}); }, () => {});
      worker = await toolStep(createdWorker);
      guard();

      // 1) 숫자: 폭 1179 이미지 → eng, PSM 6
      stage = "eng";
      await worker.setParameters({ tessedit_pageseg_mode: PSM_.SINGLE_BLOCK });
      const engResult = await race(worker.recognize(numberImage, {}, { blocks: true, text: true }));
      guard();

      // 2) 날짜·심박 라벨: 같은 이미지 → kor, PSM 11 (kor+eng를 같이 쓰면 "9월 8일"이 "9월 82"처럼 깨짐)
      stage = "kor";
      await toolStep(worker.reinitialize("kor"));
      guard();
      await worker.setParameters({ tessedit_pageseg_mode: PSM_.SPARSE_TEXT });
      const korResultA = await race(worker.recognize(numberImage, {}, { blocks: true, text: true }));
      guard();

      const korWordsA = flattenWords(korResultA.data);
      let date = extractDate(korResultA.data.text, todayISO());
      const hasHrLabelA = korWordsA.some((w) => w.text.includes("심박"));

      let fallbackKorWords: ReturnType<typeof flattenWords> | undefined;
      let fallbackImageWidth: number | undefined;
      let fallbackYOffset: number | undefined;

      if (!date || !hasHrLabelA) {
        // 3) 날짜나 심박 라벨 중 하나라도 없으면 한 번 더: 고대비 이미지로 재시도
        stage = "fallback";
        const highContrast = toHighContrastDateImage(img);
        guard();
        const korResultB = await race(worker.recognize(highContrast, {}, { blocks: true, text: true }));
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

      onProgress?.(1); // fallback 단계를 안 거쳤으면 0.8에 멈춰 있을 수 있어 — 끝나면 항상 100%로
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
