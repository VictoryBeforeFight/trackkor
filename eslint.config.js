// AppContext.tsx의 useMemo 의존성 누락(D1 재검수 필수 버그) 같은 실수가 다시 묻히지
// 않도록, .tsx(컴포넌트) 파일에서 react-hooks 규칙만 켭니다. 그 밖의 스타일/타입 규칙은
// 이 프로젝트 기존 코드와 안 맞는 게 많아 일부러 넣지 않았습니다 — 목적은 이 버그 하나.
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";

export default [
  {
    files: ["src/**/*.tsx"],
    // 이 설정이 @typescript-eslint 규칙 자체는 켜지 않다 보니, 코드에 이미 있던 그 쪽
    // eslint-disable 주석이 "안 쓰임" 경고로 뜹니다 — 그 주석은 다른(더 넓은) 설정에서는
    // 여전히 유효하므로 끄지 않고, 이 리포트만 꺼 둡니다.
    linterOptions: { reportUnusedDisableDirectives: false },
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    // @typescript-eslint 규칙 자체는 켜지 않습니다(기존 코드와 안 맞는 게 많음) — 코드에
    // 이미 있는 그 플러그인 쪽 eslint-disable 주석이 "정의를 못 찾음" 에러가 되지 않게,
    // 플러그인만 등록해 둡니다.
    plugins: { "react-hooks": reactHooks, "@typescript-eslint": tsPlugin },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
];
