# 본문 글자 수 — 범위와 검증

## 구현 전 선정 및 설계 (2026-12-06 UTC)

- 기준: `main` `6e061db3bfc5df46e2764b3da345a5465a3b773f`, 독립 브랜치 `feat/body-text-statistics`.
- 기존 `tool.ts`, 도구 메뉴, UI/명령 소스를 검색했다. 문서 점검과 날짜 삽입은 있지만 본문 글자 수 기능은 없다. 저장소 및 상위 경로의 적용 가능한 `AGENTS.md`, 로컬 `.agents`/`.codex` 지침은 발견되지 않았다.
- 선정 이유: 보고서 본문의 분량을 문서를 변경하지 않고 확인할 수 있다. 기존 WASM 읽기 API만 사용하므로 SDK/Rust 변경이 필요 없다.
- UI: 도구 → 본문 글자 수. 공백 포함/제외 글자 수와 본문 문단 수를 표시하는 읽기 전용 모달. 열린 문서가 있으면 읽기 전용/양식 모드에서도 사용한다. 창을 연 시점의 값이며 다시 열면 재집계한다.
- 집계: 모든 구역의 **최상위 본문 문단**에 `getParagraphCount`, `getParagraphLength`, `getTextRange`만 적용한다. 표 셀(중첩 표 포함), 캡션, 글상자, 머리말/꼬리말, 각주/미주 안의 문단은 순회하지 않는다. 선택 영역은 사용하지 않는다.
- 각 문단의 반환 텍스트를 Unicode 코드 포인트 단위(`for…of`)로 센다. UTF-16 코드 단위나 사용자가 인식하는 글자 묶음(grapheme)이 아니다. 예: `😀`는 1, `e`+결합 악센트는 2, 분해 한글 자모 2개는 2, ZWJ 가족 이모지는 여러 코드 포인트이다. 정규화하지 않는다.
- 모든 본문 문단 사이에 구역 경계를 포함해 가상의 LF 하나를 센다. 마지막 문단 뒤에는 추가하지 않는다. 빈 문단도 문단 수와 문단 사이 LF 수에 포함한다. 엔진이 반환한 문단 내부 줄바꿈은 그대로 센다. 공백 제외 수에서는 ECMAScript `\s`에 해당하는 공백(스페이스, 탭, LF/CR, NBSP, 전각 공백 등)을 뺀다. 따라서 가상의 LF도 공백 제외 수에는 들어가지 않는다.
- 모달은 기존 `modal-overlay`/`dialog-wrap` 스타일과 문서 점검 창의 키보드 격리·포커스 복원 방식을 따른다. 제목/결과 영역 접근성 이름, 결과 영역과 닫기 버튼 사이의 Tab 순환, 결과 영역의 기본 키보드 스크롤, Escape/닫기, IME 조합 중 Escape 무시, 중복 창 방지와 실패 안내를 제공한다. 문서 전환 시에는 `closeBodyTextStatistics()`로 이전 편집기 포커스를 복원하지 않고 닫는다.
- 금지/제외: 문서 변경/히스토리 작업, Rust/SDK 변경, 의존성 설치, GUI/컴퓨터 제어, 배포/앱 교체/설치/삭제, push/PR/merge, PR96 및 이전 native/atomic-field-fill/입력 실패 복구 조사. 기존 긴 회귀 테스트는 실행하지 않는다.

## 집중 검증 계획

1. 집계 테스트를 먼저 작성하고 누락된 기능 때문에 실패함을 기록한다. 여러 구역·빈 문단·공백·이모지·결합 문자와 잘못된 범위 호출을 검사한다.
2. 별도 Node 테스트에서 실제 UI 클래스/명령을 로드해 결과 표시, 읽기 전용 가용성, 포커스, 키 차단, 재열기/실패 처리를 검사한다. DOM 경계만 최소 대역으로 제공한다.
3. 기존 WASM으로 만든 메모리 문서에서 본문/표 셀의 제외 범위와 문서 직렬화 불변을 확인한다. 사용자 파일은 사용하지 않는다.
4. 변경 파일에 대한 TypeScript 진단 및 `git diff --check`를 실행한다. 전체 빌드나 긴 기존 회귀/GUI 확인은 범위 밖이다.

## 결과

- 테스트 우선: 구현 파일이 없는 상태에서 `node --test desktop/tests/body-text-statistics.test.cjs`를 실행해 집계기 누락에 따른 11개 실패를 확인했다. 최초 red 출력은 `/tmp/body-text-statistics-red.txt`에 기록했다. 결과 영역 키보드 접근성과 문서 전환 닫기 훅도 각각 먼저 실패하는 집중 테스트를 실행한 뒤 구현했다.
- 최종 `node --test desktop/tests/body-text-statistics.test.cjs`: **13 passed / 0 failed**. 코드 포인트·결합 문자·여러 구역·빈 문단·문단 경계·스페이스/탭/NBSP/전각 공백/줄바꿈, 읽기 실패 시 부분 집계 방지, 결과 표시/범위 안내, Tab/Shift+Tab/스크롤 키 계약, 키 전파 차단, 조합 중 Escape/키 코드 229, Enter/Space/수정키, 중복 열기와 재열기, 문서 세대 변경, 호스트 전환 닫기/리스너 해제, 읽기 전용/양식 모드 가용성을 검사했다.
- 실제 기존 WASM 메모리 문서: `본문😀`과 1×1 표를 생성하고 표 셀에 긴 한글을 넣었다. 엔진이 만든 최상위 본문 문단은 4개(본문 텍스트 문단 1개와 빈 문단 3개)이고, 공백 포함 6/공백 제외 3을 확인했다. 표 셀 텍스트는 포함되지 않았으며 집계 전후 `exportHwp()` 바이트가 완전히 동일했다. 사용자 문서는 읽거나 수정하지 않았다.
- 기존 의존성과 엔진을 무설치로 재사용했다. 로컬 링크는 `rhwp-studio/node_modules` → `../../plain-paste/rhwp-studio/node_modules`, `pkg` → `../plain-paste/pkg`이다. `node_modules`는 무시되지만 `pkg` 심볼릭 링크 자체는 untracked로 보이므로 소스 변경에 포함하지 않는다. WASM 테스트는 다른 위치에서도 `GEULGYEOL_QA_ENGINE_DIR`로 경로를 지정할 수 있다.
- `./rhwp-studio/node_modules/.bin/tsc -p /tmp/body-text-statistics-tsconfig.json --pretty false`: **exit 0**. 임시 설정은 기존 `rhwp-studio/tsconfig.json`을 확장하고 `include: []`, `files`를 변경된 `core/body-text-statistics.ts`, `ui/body-text-statistics-dialog.ts`, `command/commands/tool.ts`와 기존 `vite-env.d.ts`로 한정한다. `typeRoots`는 기존 `rhwp-studio/node_modules/@types` 절대 경로이다. 의존 모듈은 TypeScript가 정상 해석한다. 전체 프로젝트를 별도 검사했다는 의미는 아니다.
- `git diff --check`: 통과. 도구 메뉴 항목과 명령 등록은 소스 검토했다. 부모 작업에서 `main.ts`의 기존 문서 점검 닫기 두 지점(문서 열기/새 문서)에 집계 창 닫기 훅도 연결했다.
- Node 22의 `stripTypeScriptTypes` 실험 기능 안내는 출력되지만 테스트 실패나 제품 경고는 아니다.

## 검증 한계 및 미실행 범위

- UI 테스트는 실제 생산 TypeScript 모듈을 VM에서 실행하며 DOM/포커스/이벤트 경계만 최소 대역으로 제공한다. 브라우저의 실제 Tab 기본 동작·스크롤·스크린리더·물리 IME 또는 실제 제품 메뉴 클릭을 검증한 것은 아니다. GUI와 컴퓨터 제어는 요청에 따라 실행하지 않았다.
- 실제 WASM 범위 검사는 본문과 표 셀만 다뤘다. 중첩 표/캡션/글상자/머리말/꼬리말/각주/미주의 모든 실제 파일 조합이나 저장 후 재열기는 이번 집중 테스트에 포함하지 않았다. 집계기는 이들 내부 문단을 순회하는 API를 사용하지 않는다.
- 코드 포인트 집계는 사용자 인식 글자 묶음(grapheme) 집계가 아니다. 문단 경계와 공백 제외 규칙은 UI와 위 설계에 명시했다. 페이지 수/선택 영역 글자 수/자동 갱신은 제공하지 않는다.
- 기존 전체/긴 회귀, Rust/SDK 테스트·빌드, 의존성 설치, 배포·앱 설치/교체, push/PR/merge는 실행하지 않았다. 부모의 독립 생산 UI 빌드 결과는 별도로 확인해야 한다. 변경사항은 커밋하지 않은 상태로 전달한다.

## 통합 지점 검토 및 로컬 UI 빌드

- `main.ts`의 기존 문서 점검 창 닫기 위치 두 곳(`loadBytes`, `createNewDocument`)에 `closeBodyTextStatistics()`를 함께 호출해 문서 전환 전에 이전 집계를 닫는다. 독립 검토자가 helper·두 호출 지점·키보드/포커스 처리와 최종 문서를 검토했고 코드/집중 테스트 범위에서 차단 문제를 찾지 못했다.
- 최종 기능 테스트를 루트 작업자와 독립 검토자가 각각 실행해 **13/13** 통과를 확인했다. `./rhwp-studio/node_modules/.bin/tsc -p rhwp-studio` 전체 TypeScript 검사도 exit 0으로 통과했다. 이 검사는 Rust 회귀나 실제 앱 검증이 아니다.
- `vite.geulgyeol-beta.config.mjs` 제품 설정의 Vite production UI 빌드가 통과했다. 출력은 별도 작업 폴더 `.qa-artifacts/20261206-body-statistics-build/`에만 기록했으며 기존 출력 삭제, 엔진/SDK 재빌드, 설치 앱 변경 또는 배포는 하지 않았다. 기존 CanvasKit의 fs/path 브라우저 외부화 안내가 출력됐다.
- 이번 결과는 소스·자동 검증 완료이며 실제 Electron 화면, 스크린리더와 물리 IME 확인을 통과로 주장하지 않는다. Draft PR로 독립 보존한다.
