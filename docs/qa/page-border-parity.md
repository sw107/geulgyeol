# 쪽 테두리/배경 홀수·짝수 구분

2026-12-06. PR127 `d162ad2be46702e83e69058d977dca5e47db64f5` 기반 `feat/page-border-parity` 후보. Stacked base는 `feat/page-gradient-background`, 원격은 `https://github.com/sw107/geulgyeol.git`이다. 기존 worktree/TDD/완료 전 검증 스킬을 적용했고 적용 가능한 AGENTS.md는 발견되지 않았다.

선정 이유: 기존 대화상자의 양쪽/홀수/짝수 선택 중 홀수·짝수가 비활성이며 중복 편집 UI가 없다. PR127 선형 배경 parser/query·공유 브러시 정책을 재구현하지 않는다. 같은 BorderFill 전체를 선택하므로 테두리와 배경 모두에 적용된다. 실제로 변경한 양쪽 설정은 알려진 EVEN/ODD 두 슬롯에도 결과 설정 전체를 적용한다. UI에 “양쪽 설정을 변경하면 홀수·짝수의 개별 설정도 양쪽 설정으로 바뀝니다.”를 표시한다.

## 동작과 저장 계약

`SectionDef.page_border_fill`은 BOTH, `extra_page_border_fills[0]`은 EVEN, `[1]`은 ODD다. 새 getter와 기존 setter의 선택적 `pageVariant`(`both|even|odd`)가 조회·적용 종류를 선택한다. 개별 홀수·짝수는 지정한 슬롯을 편집하고, 변경한 양쪽은 알려진 세 종류의 설정을 함께 바꾼다. `getPageBorderFill`은 기존 BOTH 조회를 유지하고 `getPageBorderFillVariant`가 새 조회 경로다. `supportsPageParity` 없는 엔진에서는 홀수·짝수 선택을 비활성화한다.

한 번에 한 종류를 적용한다. 종류 선택은 조회만 수행하며 변경 없는 확인·취소는 문서/히스토리를 변경하지 않는다. 미적용 입력이 있으면 다른 종류로 전환하지 않고 현재 종류와 입력을 유지한다. 두 탭의 선택은 동기화되지만 서로 다른 radio group이므로 숨은 탭이 현재 탭의 선택을 해제하지 않는다. 수정하지 않은 표시용 반올림 간격은 정확한 원래 값을 사용한다. 개별 홀수·짝수 편집은 반대쪽/BOTH/뒤쪽 추가 슬롯/복잡한 imported brush 및 독립 `hide_border`, `hide_fill`, `first_page_border`, `first_page_fill`을 정규화하지 않는다.

새 ODD 생성 시 앞 EVEN이 없으면 현재 BOTH 사본으로 채워 표시를 보존한다. 표준 HWPX의 BOTH+ODD-only 입력은 EVEN 부재와 실제 명시적 빈 EVEN을 구별해야 한다. importer가 만든 벡터 구멍에만 내부 bool을 붙이고 기본값은 false로 유지한다. 변경한 양쪽 적용은 알려진 두 슬롯을 명시적으로 대체하지만, 열기·조회·렌더·변경 없는 양쪽 확인은 원래 placeholder와 custom variant를 유지한다. 현재 gradient와 같은 종류라는 이유로 설명 값 누락/중복 fillType 요청의 기존 오류 검증을 생략하지 않는다. snapshot undo는 모든 원래 variant/marker/brush를 복구한다. getter/renderer는 이 구멍만 BOTH로 fallback하며 실제 빈 EVEN은 그대로 빈 표시다. HWPX writer는 구멍을 출력하지 않는다. HWP5는 위치형 기록이므로 구멍 자리에 현재 BOTH를 기록하되 원본 IR/ODD/추가 tail은 변경하지 않는다. 별도 사용자 wire attribute를 만들지 않는다. 문서 snapshot은 typed `Document::clone`이므로 marker가 유지된다. 모델 JSON은 diagnostic Serialize 경로이고 역직렬화 snapshot 소비자는 없다.

renderer와 `getPageInfo` 테두리 좌표는 같은 최종 `PageContent.page_number`로 선택한다. 이는 현재 `HeaderFooterState::active`와 맞쪽 배치의 기준이며 구역 간 번호 이어짐과 `NewNumber(Page)` 재시작을 포함한다. 물리 쪽 index의 modulo를 사용하지 않는다. 한컴 실기 홀짝 일치 검증은 수행하지 않았다.

[공식 도움말](https://help.hancom.com/hoffice/multi/ko_kr/hwp/format/pageborder/page_border.htm)은 BOTH+ODD이면 짝수는 BOTH, 홀수는 ODD가 적용된다고 설명하며 [배경 도움말](https://help.hancom.com/hoffice/multi/ko_kr/hwp/format/pageborder/page_border%28background%29.htm)은 종류별 재열기 편집을 예시한다. 표시 번호 재시작의 홀짝 의미는 이 도움말로 확정하지 않고 위 프로젝트 계약을 따른다.

## 집중 검증

실패를 먼저 기록한 UI 및 native synthetic 계약 후 구현했다. 외부 문서/GUI 없이 3쪽 합성 문서, 구역 경계, 실제 `NewNumber` 재시작을 사용한다.

- `node --test desktop/tests/page-border-parity.test.cjs`: 6개 UI 계약. 기존 background model/router와 실제 ModalDialog 취소 경로를 사용하며 DOM/서비스 경계는 double이다. capability, 두 탭 radio group, 종류 조회, dirty 전환, no-op/취소, 오래된 엔진 및 읽기 실패를 확인한다.
- `cargo run --offline --locked --manifest-path engine/Cargo.toml --example page_border_parity_check`: 좁은 native 계약. BOTH 불변, 실제 SVG 배경/테두리, PageInfo의 종류별 간격/기준, 구역 이어짐/번호 재시작, snapshot undo/redo, 두 형식 재열기, BOTH+ODD-only/실제 빈 EVEN, 첫 쪽 독립 플래그, imported image/복잡한 gradient 및 추가 tail을 확인한다. 최종 synthetic native 계약은 30회 재열기를 통과했다. 실행별 정확한 재열기 수는 출력 JSON에 기록한다.
- 독립 WASM ABI/렌더 확인과 PR127 선형 배경 회귀, TypeScript 및 production UI 빌드는 `.qa-artifacts/page-border-parity`의 최종 결과 JSON과 로그를 기준으로 판정한다. 기존 toolchain/cache/SDK는 읽기만 하고 캐시 복제본/독립 target/pkg/UI 산출물을 사용한다.

최종 후보 결과: native synthetic 재열기 30회, actual WASM 재열기 6회와 snapshot undo/redo 및 invalid-request 원자성, UI/기존 선형 배경 집중 검사 14/14(기존 PR127 8개 무수정, skip 0), TypeScript 검사, production UI 빌드를 통과했다. 최종 WASM SHA-256은 `a497d5df89d2b777f6627cec84de672e35ac60807c9b4faeb6d35b2467fe6855`다. 변경 전 실패(양쪽 회귀 및 gradient no-op 검증 누락)는 별도 로그에 보존하며 결과를 약화하지 않았다. 소스/산출물 해시 및 독립 검토 상태는 `.qa-artifacts/page-border-parity/result.json`을 따른다.

## 형식 제한과 보류 범위

다른 종류의 복잡한 gradient는 메모리와 HWP에서 stop 위치까지 그대로 유지된다. 기존 HWPX 경로는 arbitrary HWP stop 위치를 표현하지 않으므로 수정 전/후 각 형식의 재열기 baseline을 비교한다. 공식 OWPML 구현의 [gradation.cpp](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/Core/gradation.cpp)는 전체 gradient 속성을, [color.cpp](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/Core/color.cpp)는 색의 `value`만 쓰고 읽는다. 이 후보는 별도 stop-position 속성을 발명하거나 공유 브러시 정책을 변경하지 않는다. HWPX의 이 기존 형식별 매핑 제한이 해소됐다고 주장하지 않는다.

배포/설치/삭제/실기 GUI는 수행하지 않는다. 기존 native 오류·atomic-field-fill·실패 입력 복구·사용자 중단 GUI 및 PR96 보류 자료는 재실행하지 않는다. 이 문서는 full-product 완료율이나 한컴 실기 호환 완료를 주장하지 않는다.
