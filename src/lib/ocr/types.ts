/* Tesseract.js의 word-level 결과를 그대로 받지 않고, 이 얕은 모양으로 추려서 씁니다.
   recognize(image, {}, {blocks:true, text:true})가 주는 blocks[].paragraphs[].lines[].words[]를
   평탄화한 것 — 테스트에서는 이미지 없이 이 모양만 손으로 만들어 넣을 수 있습니다. */
export interface OcrWord {
  text: string;
  /** 픽셀 좌표. 비교할 때는 항상 이미지 폭으로 나눠 정규화해서 씁니다. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface OcrPage {
  text: string;
  words: OcrWord[];
}

export function flattenWords(data: any): OcrWord[] {
  const out: OcrWord[] = [];
  const blocks = (data && data.blocks) || [];
  for (const b of blocks) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        for (const w of l.words || []) {
          const bbox = w.bbox || {};
          out.push({ text: w.text || "", x0: bbox.x0 || 0, y0: bbox.y0 || 0, x1: bbox.x1 || 0, y1: bbox.y1 || 0 });
        }
      }
    }
  }
  return out;
}
