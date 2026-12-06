# 쪽 선형 그러데이션 배경 — 범위 및 검증

## 선정·범위 (2026-12-06 UTC)

- 독립 worktree `page-gradient-background`, 브랜치 `feat/page-gradient-background`, 기준 `6e061db3bfc5df46e2764b3da345a5465a3b773f`.
- 전체 기능 목록의 `page-border:advanced-background`를 확인했다. 현재 쪽 테두리/배경 대화상자의 그러데이션 라디오는 비활성이고, 일반 색·무늬 배경은 실제로 동작한다. 다른 작업의 그림 캡션·미주·PDF 경로와 겹치지 않는다.
- 선정 이유: 쪽 배경에 이미 보이는 미구현 선택지 중 선형 그러데이션 한 종류만 완성할 수 있는지 기존 모델/API/렌더러와 저장 계약부터 검증한다.
- 선행 조건: 보존된 기존 WASM이 선형 그러데이션 값의 설정/재조회, 실제 쪽 렌더링 명령 생성, snapshot 복원 및 HWP/HWPX 저장·재열기를 모두 지원해야 한다. `ok: true`만으로 지원을 판정하지 않는다.
- 현 소스의 `PageBorderFillSettings`는 공통 채우기 종류 문자열과 단색/무늬 필드만 명시한다. `PageBorderDialog.onConfirm()`은 `solid`/`none`만 전달한다. WASM 계약을 먼저 확인하고, 지원하지 않으면 UI를 억지로 활성화하지 않는다.
- 적용 가능한 저장소/상위 `AGENTS.md` 지침은 발견되지 않았다. TDD/완료 전 검증 및 독립 worktree 스킬을 적용한다. 의존성 설치/기존 SDK 변경/Rust 전역 회귀/GUI 실행/배포/앱 설치·삭제/PR96 열람은 하지 않는다.

## 지원 확인과 최종 구현 범위

- 보존된 기존 WASM에서 `setPageBorderFill({fillType:'gradient', ...})`는 `ok:true`를 반환하지만 배경을 `none`으로 바꿨고 SVG에도 그러데이션이 없었다. 기존 바이너리를 지원된 엔진으로 간주하지 않았다.
- 정확한 기준 main의 `engine` 디렉터리는 sparse checkout에서만 빠져 있었다. 기존 sparse 경로를 유지한 `git sparse-checkout add engine`으로 추적된 소스를 펼쳤다. 이전 엔진/SDK 원본을 복사해 수정하지 않았다.
- 기존 `GradientFill` 모델, 쪽 배경 레이어/SVG 렌더러 및 HWP/HWPX 직렬화 지원을 확인한 뒤, 부모가 승인한 쪽 배경 전용 authoring/query API 확장과 UI를 구현했다. 표·셀·문단이 공유하는 `create_border_fill_from_json`과 다른 기능의 렌더링 코드는 수정하지 않았다.
- UI: 쪽 테두리/배경 → 배경 → 선형 그러데이션. 두 색과 방향(세로/가로)을 선택한다. 기존 엔진 좌표 규칙에 따라 `angle:0`은 위→아래, `angle:90`은 왼쪽→오른쪽이다. 기존 snapshot 라우터의 `pageBorder` 작업 하나로 적용한다.
- 편집 대상은 선형(`gradientType:1`)·두 색·방향 0/90도·기본 번짐/중심·불투명도 기본값인 배경으로 한정한다. 다른 종류/여러 색/사용자 위치/특수 중심·번짐·alpha의 가져온 배경은 '기존 배경 유지'로 표시하고, 사용자가 새 배경을 명시적으로 선택하기 전까지 채우기 필드를 보내지 않는다. 그림 배경 만들기는 지원하지 않는다.
- 쪽 설정 조회에 `supportsLinearGradient:true`와 그러데이션 설명을 추가하고, 기존 그림 채우기는 `fillType:'image'`로 구분한다. 기존 호출자는 대화상자와 격자 기준 계산뿐이며, 격자 계산은 기존 `basis`만 사용한다. 다른 필드의 기존 의미는 유지한다.
- UI는 capability가 없는 이전 엔진에서 새 그러데이션 선택을 비활성화한다. **이 가드는 새 authoring을 막는 범위이다.** 정확한 브러시 보존 및 그림 배경 구분/명시적 지우기 수정에는 새 엔진이 필요하다. 이전 SDK 전체의 가져온 배경 보존이 해결됐다는 뜻이 아니다.

## 쪽 배경 API 계약

```json
{
  "fillType": "gradient",
  "gradient": {
    "gradientType": 1,
    "angle": 0,
    "colors": ["#ffffff", "#000000"],
    "centerX": 0,
    "centerY": 0,
    "blur": 100,
    "stepCenter": 50,
    "positions": [],
    "alpha": 0
  }
}
```

- `gradientType`, `angle`, 두 `#RRGGBB` 색은 필수이다. 중심/번짐/위치/alpha를 생략하면 위 기본값을 사용한다. 조회는 가져온 모델 값을 그대로 설명할 수 있지만, authoring은 위 범위만 허용한다.
- 잘못된 색/색 개수/종류/방향/부가 값/필드 및 잘못된 gradient 요청 루트는 문서 변경 전에 거절한다. 다른 기존 채우기 종류의 관대한 파싱·알 수 없는 종류를 `none`으로 처리하는 기존 정책은 바꾸지 않는다.
- 배경을 건드리지 않은 적용은 `borderFillId`를 유지하면서 `fillType`/단색/무늬/gradient 필드를 생략한다. 쪽 배경 경로는 전체 브러시를 비교하므로 기존 공용 비교 함수가 그러데이션 색을 무시해 다른 배경을 선택하는 문제를 피한다. 공용 비교 함수는 수정하지 않았다.

## 집중 검증 계획

1. 현재 모델과 기존 그러데이션 입력/렌더링 필드 이름을 소스로 확인한다.
2. 기존 WASM의 메모리 문서에만 배경 설정을 적용해 `getPageBorderFill` 및 쪽 레이어 명령을 대조한다. 정상 단색 설정을 비교군으로 사용한다.
3. 기존 엔진의 snapshot 및 HWP/HWPX 내보내기·재열기 후 값을 확인한다. 사용자 문서는 사용하지 않는다.
4. 지원이 증명되면 최소 실패 테스트를 먼저 작성하고 대화상자에 연결한다. 엔진 계약이 누락되어 있으면 정확한 재현과 지원 경계를 기록하고 생산 UI를 변경하지 않는다.

## 결과

- 테스트 우선: 새 UI 값 모델 누락으로 6개가 실패함을 확인했다(`ui-red.txt`). Rust API 조회/잘못된 요청 거절, 여러 그러데이션 간 변경 없는 적용, 그림 채우기 identity, 잘못된 루트/공백을 포함한 요청은 각각 집중 red 실행 후 구현했다. 방향 라벨의 0/90도 매핑도 먼저 실패하는 테스트로 고정했다.
- `cargo test --offline --locked --manifest-path engine/Cargo.toml -p rhwp --lib page_gradient_`: **6 passed / 0 failed**, 3919개 기존 테스트는 필터링했다. 결과는 작업 루트 `.qa-artifacts/page-gradient-background/native-final-6.txt`에 보관한다. 전체 Rust 회귀는 실행하지 않았다.
- Rust 집중 범위: 기존 모델의 실제 SVG와 두 형식 재열기 보존, API readback 및 snapshot 복원, 여러 배경이 있을 때 정확한 원본 브러시 보존, 그림 브러시 identity/유지/명시적 제거, 잘못된 선형 요청의 무변경 실패와 기존 unknown 정책, 새 gradient 요청의 엄격한 루트 검사.
- 최종 `GEULGYEOL_PAGE_GRADIENT_ENGINE=/Users/sw107/Documents/Codex/2026-10-27/task-2/.qa-artifacts/page-gradient-background/pkg-final node --test desktop/tests/page-gradient-background.test.cjs`: **8 passed / 0 failed / 0 skipped**. 7개 UI/값 모델 계약과 1개 실제 WASM 테스트이다. SVG의 두 색/가로 방향, 쪽 paint 레이어 gradient 값, snapshot undo/redo, HWP/HWPX 저장·재열기 및 변경 없는 배경 적용을 확인했다. 로그는 `ui-wasm-final.txt`이다. 첫 후보 `pkg`와 로그도 보존했으며, 최종 후보는 별도 `pkg-final`에 생성했다. 이는 독립 검증용 dev 프로필 WASM이며 앱에 설치하거나 배포하지 않았다.
- `./rhwp-studio/node_modules/.bin/tsc -p rhwp-studio --pretty false`: 통과. 의존성은 기존 `../plain-paste/rhwp-studio/node_modules`를 읽기 전용 링크로 재사용했다. 로컬 `pkg` 링크는 타입 해석에 기존 SDK를 사용하며, 실제 WASM 검증에는 명시한 새 후보 경로를 사용한다. `pkg` 심볼릭 링크는 untracked 보조 파일이므로 소스 커밋 대상이 아니다.
- 기존 Rust 1.93.1 도구체인과 wasm-bindgen 0.2.127을 읽어 사용했다. 기존 Cargo 캐시를 APFS 복제로 독립 `CARGO_HOME`에 복사하고, 별도 `CARGO_TARGET_DIR`에서 `--offline --locked`로 빌드했다. 다운로드/설치와 기존 SDK 교체는 하지 않았다.
- `git diff --check`: 통과. Node 22의 TypeScript 제거 API 실험 기능 안내만 출력되며 제품 오류가 아니다. 실제 WASM 테스트를 엔진 경로 없이 실행하면 해당 테스트는 skip되므로, 위처럼 최종 후보 경로를 지정한 결과만 엔진 검증으로 센다.
- 최종 `pkg-final/rhwp_bg.wasm` SHA-256: `b76b2c9a1ce45107ff8a2c4f7bc674784d7830f04a6070db38c3f1faf90bd3d5`. 독립 검토자가 같은 후보로 8/8(0 skipped)·TypeScript·diff 검사를 재실행하고 Rust 6/6 근거를 대조해 남은 차단 사항 없이 승인했다. 검토 기록은 작업 루트 `.qa-artifacts/page-gradient-review/REVIEW.md`에 있다.

## 검증 한계

- UI 테스트는 생산 TypeScript를 VM에서 실행하고 DOM/라우터 경계만 최소 대역으로 제공한다. 실제 메뉴 클릭·native GUI·화면 픽셀·스크린리더·물리 IME는 검증하지 않았다. GUI/컴퓨터 제어는 실행하지 않았다.
- 실제 엔진 검증 문서는 메모리에서 만든 빈 문서/합성 브러시이다. 그림 배경 테스트는 브러시 메타데이터 구분과 유지/제거를 확인하며, 실제 이미지 픽셀 렌더링이나 모든 가져온 복합 파일을 검증하지 않는다.
- 선형 그러데이션 이외의 새로운 배경 authoring, 쪽 홀짝/첫 쪽 전용/머리말·꼬리말 고급 옵션, 표/셀 배경, 다른 효과는 이번 범위에 포함하지 않는다.
- 앱 설치·교체·삭제·배포 및 push/PR/merge를 실행하지 않았다. 변경사항은 부모의 독립 검토/통합을 위해 커밋하지 않고 전달한다.
