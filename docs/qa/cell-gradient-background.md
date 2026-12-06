# 표/셀 두 색 선형 그러데이션 — 범위 및 검증

## 구현 전 선정 (2026-12-06 UTC)

- 독립 worktree `cell-gradient-background`, 브랜치 `feat/cell-gradient-background`, 기준 PR127의 `d162ad2be46702e83e69058d977dca5e47db64f5` (그 바탕은 main `6e061db3bfc5df46e2764b3da345a5465a3b773f`). 쪽 배경·캡션·미주 기존 작업 폴더를 변경하지 않는다. 최종 통합/PR 생성은 부모가 조율한다.
- 기능 목록의 `table-background:gradient-image`와 현재 `TableCellPropsDialog`의 읽기 전용 그러데이션 영역을 확인했다. 쪽 배경 그러데이션과는 별도 사용자 표/셀 기능이다.
- 선정 이유: 기존 셀 렌더러와 `GradientFill` 및 HWP/HWPX 직렬화는 그러데이션을 처리하지만, 현재 셀/표 authoring API와 UI는 단색/없음만 지원한다. PR127의 검증된 선형 JSON parser/query 및 UI 값 모델 계약을 재사용하여 중복 parser를 만들지 않는다.
- 최초 지원 범위: 일반 본문의 root 표 전체와 root 표의 단일 셀(기존 병합 셀 포함), cellzone override가 없는 표. 새 authoring은 두 색, 선형, 세로/가로 방향(0/90도)으로 한정한다.
- 초기 제외: 중첩 표, 각주/미주/머리말/꼬리말/글상자 안 표, 여러 셀 선택/하나의 셀처럼(cellzone) 적용, cellzone이 있는 표, 복합/다색/특수 중심·번짐·alpha authoring. 실제 검증이 이 경계를 바꾸면 근거와 함께 기록한다.
- 현재 table setter는 표의 배경 변경을 모든 셀에 적용하지만 기존 zones는 별도 override로 남는다. 따라서 zones가 있으면 새 capability를 제공하지 않고 새 gradient 요청은 변경 전에 거절해야 한다. 셀 배경만 바꿀 때 이웃 브러시·테두리·대각선은 보존해야 한다.
- 가져온 복합 gradient/image/특수 fill은 편집하지 않은 상태로 보존한다. 새로운 cell-specific capability가 없는 이전 SDK에서는 새 그러데이션 선택지를 활성화하지 않는다. 이전 SDK를 교체하거나 수정하지 않는다.
- 저장소 및 상위 경로의 적용 가능한 `AGENTS.md`는 발견되지 않았다. 기존 TDD/완료 전 검증/독립 worktree 스킬 지침을 재사용한다. GUI/배포/설치/삭제, SDK 원본 변경, PR96 및 이전 native 오류/atomic 실패 복구 조사는 하지 않는다.

## 집중 검증 계획

1. 현재 API로 합성 단일 셀/병합 셀/root 표를 확인하고 기존 렌더러·저장 모델 지원을 좁게 증명한다.
2. 새 기능의 실패 테스트를 먼저 실행한 뒤, 쪽 gradient parser/query를 재사용하는 표/셀 전용 API와 UI를 연결한다. 기존 다른 fill 호출자의 정책은 바꾸지 않는다.
3. 각 지원 대상에서 readback, 실제 SVG/paint gradient, snapshot 복원 및 HWP/HWPX 저장·재열기를 검사한다. 이웃 셀과 가져온 복합 fill의 변경 없는 적용도 검사한다.
4. 지원하지 않는 문맥/zone/이전 SDK/잘못된 값에서 무변경 거절을 확인한다. TypeScript와 집중 Rust 테스트만 실행하고, 긴 기존 전체 회귀와 GUI는 실행하지 않는다.

## 구현 계약

- 셀: 표 → 셀 테두리/배경 → 각 셀마다 적용 → 배경. 본문 root 표 안의 단일 셀 커서에서 지원한다. 기존 병합 셀도 지원하며, 여러 셀 선택·범위 선택·'하나의 셀처럼' 적용에서는 새 선택지가 비활성화된다.
- 표 전체: 본문 root 표 객체 선택 → 표/셀 속성 → 배경. 각 셀 영역 안에서 같은 두 색을 세로/가로로 배치한다. 셀마다 기존 테두리·대각선·기타 브러시 속성을 유지한다.
- 두 대화상자에서 새 선형 선택지, 방향(0=세로/90=가로), 시작 색과 끝 색, 미리보기를 제공한다. 방사형·다색·사용자 위치·특수 중심/번짐/alpha의 기존 배경과 그림 배경은 '기존 배경 유지'로 표시한다. 명시적으로 다른 배경을 선택하지 않으면 채우기 패치를 만들지 않는다.
- 기존 쪽 배경의 `page_gradient` parser/query와 `page-background-model` 값 계약을 재사용했다. parser/query 가시성과 UI 함수의 입력 타입만 공유 범위로 넓혔다. 기존 쪽 authoring, unknown fill 정책, 공용 `BorderFill::default` 및 공용 셀/표 일반 setter의 구현은 바꾸지 않았다.
- 새 WASM API는 `setCellLinearGradient(section, paragraph, control, cell, json)`와 `setTableLinearGradient(section, paragraph, control, json)`이다. JSON은 PR127과 동일한 `{fillType:'gradient', gradient:{gradientType:1, angle:0|90, colors:['#RRGGBB','#RRGGBB'], ...}}` 계약이다. 중심 0/0, 번짐 100, 번짐 중심 50, 위치 목록 빈 배열, alpha 0의 기본값을 사용한다.
- 새 API는 대상의 원래 `BorderFill`을 복제하여 **fill만 교체**한다. 이웃 테두리 전파나 cellzone 생성은 호출하지 않는다. 표 전체에서도 셀마다 원본 브러시를 사용한다.
- BFID 0은 '테두리 없음'으로 처리하며 네 방향 모두 None을 유지한다. 유효하지 않은 양수 BorderFill 참조, 빈 표, cellzone과 잘못된 gradient 요청은 새 브러시 할당 전에 거절한다. 조회의 `supportsCellLinearGradient`도 같은 스타일 참조/zone 조건을 반영한다. 기존 다른 API의 zero/unknown 처리 정책은 변경하지 않았다.
- UI는 새 capability와 **실제 두 SDK 메서드 존재 여부**를 모두 확인한다. 편집 가능 여부·문서 세대·현재 root/body 문맥을 적용 직전에 다시 검사한다. 중첩 표·머리말/꼬리말·각주/미주·글상자·캡션 편집·양식·IME 조합 중에는 새 authoring을 실행하지 않는다. 표 객체 참조도 현재 대상과 일치해야 한다.
- 새 그러데이션 적용은 snapshot 편집 작업 한 건으로 보낸다. 배경만 편집한 경우 일반 속성 setter를 호출하지 않는다. 명시적으로 편집한 다른 속성은 같은 작업 안에서 적용하며, 두 번째 단계가 실패하면 임시 checkpoint로 첫 단계까지 복원한다. 새 두 브리지 mutator도 기존 변이 메서드 레지스트리에 등록했다.
- 표의 반올림된 숫자 표시(예: 13 HWPUNIT이 `0.0mm`로 표시되는 경우)와 가져온 대각선의 지원 목록 밖 표시값을 별도로 비교한다. 기존 gradient/image의 변경 없는 확인도 좌표·테두리·대각선을 변경하거나 이력을 만들지 않는다. 기존 단색/없음의 선택 범위 적용 및 역연산 명령 경로는 유지한다.

## 검증 결과

증거 폴더는 작업 루트 `.qa-artifacts/cell-gradient-background/`이다.

- 최초 기존 SDK probe에서 셀 gradient 요청이 `none`으로 처리되는 것을 확인했다(`baseline-cell-api.json`). 신규 API 작성 전 native 계약 테스트와 UI 누락 테스트가 실패했다. 전용 API가 없는 컴파일 단계, 실제 UI 확인 경로 누락, 반올림된 원본 좌표/기존 배경 확인, BFID 0, 잘못된 참조는 각각 red 근거 후 수정했다.
- 독립 검토에서 BFID 0의 검은 테두리 생성과 기존 gradient 확인 시 좌표 반올림 문제를 추가 재현했다. 초기 후보와 실패 로그를 보존했고, 최종 후보에 두 회귀 검사를 포함했다. `zero-brush-wasm-red.txt`는 실제 WASM의 type 0→1 실패 근거이다.
- `cargo test --offline --locked --manifest-path engine/Cargo.toml -p rhwp --lib cell_gradient_`: **6 passed / 0 failed** (`native-final-6.txt`). 단일/병합 셀, 표 전체의 서로 다른 테두리/대각선 보존, snapshot 복원, HWP/HWPX 재열기, 복합 브러시 조회/변경 없는 적용, zone/잘못된 값 무변경 거절, BFID 0과 유효하지 않은 양수 참조를 확인했다.
- 가져온 복합 브러시 검사는 합성 IR로 수행했다. 방사형·특수 중심/번짐·alpha의 **두 색 브러시**는 두 저장 형식 재열기 후 값 보존을 확인했다. 세 색/사용자 색 위치가 있는 브러시는 조회와 변경 없는 적용만 확인했다. 모든 복합 브러시의 형식 변환 보존을 의미하지 않는다.
- 최종 실제 WASM + 이전 SDK 집중 실행은 **10 passed / 0 failed / 0 skipped** (`ui-wasm-after-zero.txt`):

  ```sh
  GEULGYEOL_CELL_GRADIENT_ENGINE=/Users/sw107/Documents/Codex/2026-10-27/task-2/.qa-artifacts/cell-gradient-background/pkg-final \
  GEULGYEOL_CELL_GRADIENT_OLD_ENGINE=/Users/sw107/Documents/Codex/2026-10-27/task-2/.qa-artifacts/page-gradient-background/pkg-final \
  node --test desktop/tests/cell-gradient-background.test.cjs
  ```

  UI 값/문맥/메서드 검사와 단일 snapshot 배선, 바꾸지 않은 일반 setter 생략, 실제 BFID 0의 셀/표 테두리 전후 일치, SVG/paint gradient, 한글·이모지 텍스트, snapshot 복원, 두 형식 재열기를 확인했다. 첫 단계에서 표 여백을 실제로 바꾼 후 두 번째 native 요청을 실패시켰으며 HWP 바이트와 SVG가 이전 값으로 복원됐다.
- 실제 보존 SDK에는 새 cell capability/메서드가 없음을 확인했다. 새 SDK의 capability는 유지한 채 인스턴스 메서드 하나를 제거한 version-skew 대역에서도 브리지가 적용 전에 거절하고 문서 바이트를 유지했다. capability가 없는 환경 전체의 기존 복합 배경 문제가 해결됐다는 의미는 아니다.
- 상속된 PR127 집중 subset도 최종 후보에서 통과했다: `cargo test ... --lib page_gradient_` **6/6** (`page-native-final.txt`), `GEULGYEOL_PAGE_GRADIENT_ENGINE=<cell pkg-final> node --test desktop/tests/page-gradient-background.test.cjs` **8/8, 0 skipped** (`page-ui-final.txt`).
- `./rhwp-studio/node_modules/.bin/tsc -p rhwp-studio --pretty false` 및 `git diff --check`: 통과. 임시 tsconfig는 사용하지 않았다. Node 22의 `stripTypeScriptTypes` 실험 기능 안내만 출력됐다.
- 최종 후보는 독립 dev 프로필 빌드 `pkg-final/rhwp_bg.wasm`이며 SHA-256은 `adbcd6c840bb6aeeaf2b7dc6fa5072318ac886d2c58abdb9afbb1bd2733793e8`이다. 초기 `pkg`와 로그도 보존한다. 기존 Rust 1.93.1/wasm-bindgen 0.2.127을 읽어 쓰고 Cargo cache/target을 독립 APFS 복제로 재사용했다. 설치/다운로드/기존 SDK 교체는 하지 않았다.

## 한계와 전달 상태

- UI 테스트는 생산 TypeScript를 VM에서 실행하고 DOM/편집 라우터 경계를 최소 대역으로 제공한다. 실제 제품 메뉴 클릭·native GUI·화면 픽셀·색 선택기·스크린리더·물리 IME는 검증하지 않았다. GUI와 컴퓨터 제어를 실행하지 않았다.
- 엔진 문서는 메모리에서 만든 표와 합성 브러시이다. 실제 사용자 파일, 모든 복잡한 병합/긴 표 분할/원본 브러시 조합을 검증하지 않았다. source query/브러시 메타데이터와 SVG/paint 계약을 확인한 범위로 제한한다.
- 이전 SDK에서는 새 선택지를 비활성화한다. 새 기능과 보존 수정은 새 엔진 후보를 함께 사용하는 범위이다. 애플리케이션 설치본을 교체하지 않았다.
- 전체/긴 기존 회귀, Rust 전역 회귀, GUI, 배포·설치·삭제, push/PR/merge를 실행하지 않았다. 변경은 커밋하지 않은 상태로 부모의 검토/통합에 전달한다. `node_modules`는 기존 읽기 전용 링크이며, 타입 확인용 로컬 `pkg` 링크는 untracked 보조 파일이므로 커밋에 포함하지 않는다.
