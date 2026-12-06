# 쪽 테두리/배경 첫 쪽만

2026-12-06. PR130 `8f3d388ee8ab7bc5fcb13d801c7b64f9d311e042` 기반 독립 `feat/page-border-first-only`; stacked base `feat/page-border-parity`, 원격 `https://github.com/sw107/geulgyeol.git`. 지정 경로를 받지 않는 native worktree 도구 대신 명시된 `page-border-first-only` 경로를 Git으로 만들었다. Worktree/TDD/완료 전 검증 스킬을 적용하며 설치·광역 Rust 검사 대신 허가된 집중 검사를 사용한다. 적용 가능한 AGENTS.md는 발견되지 않았다.

선정 이유: 기존 적용 쪽 selector의 ‘첫 쪽만’ 옵션이 비활성이며 같은 편집 UI가 없다. 홀짝/gradient를 재구현하지 않는다. 기존 `SectionDef.first_page_border/fill` renderer와 HWP/HWPX 저장 경로에 capability·조회·편집·UI를 연결한다.

## 표시와 편집 계약

첫 쪽은 구역의 실제 첫 물리 쪽이다. 표시 번호 1, 새 번호 재시작 쪽, 첫 홀수/짝수 쪽이 아니다. 표시 범위는 구역 공통이며 선택한 BOTH/EVEN/ODD 브러시 종류와 독립이다. UI에 “적용 쪽은 구역의 모든 종류에 공통입니다. 첫 쪽은 구역의 실제 첫 쪽입니다.”를 안내한다. 두 탭은 서로 다른 radio group과 동기화된 값을 사용하며 가져온 혼합 설정의 보존 행도 두 탭에서 보인다.

세 authoring 상태는 다음처럼 네 flag를 정의한다. 그 외 조합은 `mixed` 조회 상태이며 새 상태로 authoring하지 않는다.

| 선택 | hide_border / hide_fill | first_page_border / first_page_fill |
| --- | --- | --- |
| 모두 | false / false | false / false |
| 첫 쪽 제외 | true / true | false / false |
| 첫 쪽만 | false / false | true / true |

가져온 독립적인 테두리/배경 범위는 ‘가져온 개별 설정 유지’로 표시한다. 사용자가 범위를 실제로 바꾸기 전까지 원래 네 flag를 보존한다. 새 getter의 `supportsFirstPageOnly`, `firstPageBorder`, `firstPageFill`은 지원/읽기용 metadata이며 범위 쓰기는 `applyPage`로 수행한다. 이전 엔진에서는 첫 쪽만 옵션이 비활성이다.

**표시 범위만 변경하면 브러시를 변경하지 않는다.** 선택한 종류가 비어 있어도 새 variant를 만들지 않고 원래 슬롯/placeholder/unknown tail/BorderFill 배열을 그대로 둔다. 전체 getter echo에 원래 모양을 포함하더라도 실제 모양 delta가 없으면 같은 규칙이다. 이전 hide flag가 함께 온 전체 echo에서도 새로 고른 범위를 적용한다. 형식이 잘못된 값은 변경 전에 거부한다.

PR130 계약 A는 **BOTH 모양이 실제로 변경된 경우** 계속 적용된다. 결과 모양 전체가 알려진 EVEN/ODD 두 슬롯에 적용되고 unknown tail은 보존된다. 개별 EVEN/ODD 모양 편집은 반대 종류와 BOTH를 유지한다. 모양+표시 범위를 함께 편집하면 해당 모양 규칙과 구역 공통 표시 변경을 함께 적용한다. 무변경 확인/종류만 선택/취소는 문서·브러시·히스토리를 바꾸지 않으며 snapshot undo는 원래 flags/brushes/slot presence/placeholder를 복구한다. UI의 양쪽 도움말은 범위와 구별해 모양 덮어쓰기를 설명한다.

## 표준 저장 의미와 renderer

한컴 공식 OWPML 구현의 [enumdef.h](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/enumdef.h)의 `g_VisibilityValueList`는 `HIDE_FIRST`, `SHOW_FIRST`, `SHOW_ALL`이다. [visibility.cpp](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/Para/visibility.cpp)는 이 목록으로 border/fill을 읽고 쓴다. 기존 앱의 잘못된 `HIDE_ALL` 출력은 표준 `HIDE_FIRST`로 고치며, 기존 앱 입력 호환 alias로만 `HIDE_ALL`을 읽는다. 별도 wire attribute는 만들지 않는다.

HWP bits3/4는 첫 쪽 숨김, bits8/9는 첫 쪽만 표시다. 실제 렌더는 기존 logical section 첫 물리 페이지 판정을 사용한다. 첫 쪽 숨김은 원본 pagination을 바꾸지 않는 local PageContent projection에서 별도 PageHide control의 border/fill 숨김과 OR한다. 따라서 원래 PageHide·머리말·꼬리말 등은 지우지 않는다. 첫 쪽만은 기존 renderer의 first-only 경로를 사용한다. `getPageInfo`의 편집용 테두리 기준/좌표를 표시 변경으로 정규화하지 않는다. 한컴 실기 GUI 동일성을 검증했다고 주장하지 않는다.

## 집중 검증과 제한

Native/UI 테스트를 먼저 실패시킨 뒤 구현했다. 표시만 바꾸는 BOTH가 custom 홀짝 모양을 덮는 실패와, 실제 같은-name radio 상호 배타 조건에서 두 탭 선택/혼합 보존 행이 깨지는 실패도 별도 로그에 보존한다.

- `node --test desktop/tests/page-border-first-only.test.cjs desktop/tests/page-border-parity.test.cjs desktop/tests/page-gradient-background.test.cjs`: 새 UI 5개와 기존 14개. 새 fixture는 실제 applyGroup을 두 번 만들고 browser의 같은-name radio 상호 배타 동작을 재현한다. 기존 ModalDialog 취소·background value model·apply router를 사용하고 DOM/서비스 경계는 double이다.
- `cargo run --offline --locked --manifest-path engine/Cargo.toml --example page_border_first_only_check`: 최종 synthetic native 재열기 41회. 세 범위×BOTH/EVEN/ODD, 두 구역 경계, 실제 첫 쪽 표시 번호 2/8 및 뒤 쪽 재시작 1, 두 형식, standard/legacy alias, 혼합 설정, PageHide, placeholder/brush 보존, 모양+범위 조합, full echo, no-op/undo와 잘못된 gradient+범위 요청의 원자성을 확인한다. `GEULGYEOL_FIRST_ONLY_FIXTURE_DIR` 지정 시 자체 생성한 두 구역 HWPX만 해당 artifact 경로에 기록해 WASM 검사에 사용한다.
- 최종 실제 WASM ABI/렌더/양형식/undo, 기존 PR130 정상 표시 baseline, TypeScript와 production UI 빌드 결과 및 소스/산출물 해시는 `.qa-artifacts/page-border-first-only/result.json`과 로그를 기준으로 판정한다. 기존 toolchain/cache/SDK를 읽기만 하고 소유한 캐시 복제본·독립 target/pkg/UI output을 사용한다.

최종 후보는 native 재열기 41회, actual WASM 재열기 22회(두 구역과 표시 번호 2/8→1 포함), 집중 Node 검사 19/19(기존 14개 무수정, skip 0), TypeScript 및 production UI 빌드를 통과했다. 정상 범위의 기존 PR130 SVG baseline은 그대로다. 최종 WASM SHA-256은 `4567557f87a5382a083bd3e336192f7c0be73b02930f2e8b59efdcc5b58ef8dd`이며 독립 검토 상태와 frozen source/artifact 해시는 최종 결과 JSON을 따른다.

한 축에서 hide-first와 first-only가 동시에 켜진 입력은 HWPX의 단일 enum으로 그대로 표현할 수 없다. 이 모순 조합은 새로 authoring하지 않는다. 수정하지 않은 값은 메모리/HWP에서 보존하고 HWPX는 편집 전·후 각 형식 baseline으로 비교한다. 임의 네-bit 조합의 HWPX 완전 왕복을 주장하지 않는다. 복잡한 imported gradient의 기존 HWP→HWPX stop-position 매핑 제한도 이 후보가 해결하지 않는다.

배포·설치·삭제·GUI·기존 native 오류/atomic/실패 복구·사용자 중단 GUI·PR96 보류 자료는 실행하지 않는다. 모든 기능의 완료율이나 실기 호환 완료를 주장하지 않는다.
