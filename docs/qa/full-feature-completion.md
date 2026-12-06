# 글결 전체 기능 완료 기준과 작업 목록

2026-12-06 사용자 목표: **글결의 모든 기능을 완성한다.** 기본 Mac 베타 완료와 구분한다. 이전 기본 베타 기준의 잔여 30–40% 추정은 전체 제품 완료율로 사용하지 않는다.

이후 사용자가 “일단 지금까지 하고 있던거까지만 하고 멈춰”라고 지시했다. 새 기능·새 통합은 시작하지 않고 이미 착수한 표 서식 보존·도형 그러데이션 색·문서 전체 페이지 설정의 검증/독립 검토/draft 전달까지만 정리한 뒤 개발과 자동 목표를 중단한다. 전체 제품 완성을 선언하지 않으며 병합·배포는 하지 않는다.

## 범위와 완료 판정

범위는 현재 제품의 메뉴·명령·대화상자, 지원 파일 형식·플랫폼과 채택된 제품 문서의 기능이다. 역사적 upstream 에이전트 로드맵의 제안, 사용되지 않는 helper, frozen legacy SDK 구현을 새 요구사항으로 자동 편입하지 않는다. 한컴의 모든 기능이나 아직 계획하지 않은 플랫폼을 이미 약속한 것으로 간주하지 않는다. 현 UI가 노출한 미구현 옵션과 기존 문서의 알려진 결함은 완료 목록에서 숨기지 않는다.

각 기능에서 다음을 구분해 기록한다.

1. 지원 입력·문맥·의도한 결과와 지원 밖 경계를 명시한다.
2. 실제 변경 경로를 구현하고 취소·빈 입력·동일 값·잘못된 문맥에서 원본을 보존한다.
3. 기능의 위험에 맞는 집중 자동 검사로 동작과 실패를 검증한다. 문서를 바꾸는 기능은 필요한 snapshot undo/redo와 HWP/HWPX 저장·재열기를 포함한다.
4. 독립 검토와 필요한 실제 앱·플랫폼 검증을 기록한다. VM·엔진 검사는 실제 OS 클립보드·물리 IME·파일 대화상자 검증을 대신하지 않는다.
5. 변경이 포함된 정확한 소스 커밋·빌드/엔진 식별자와 전달 상태를 남긴다. Draft PR, main 반영, 배포는 서로 다른 상태다.

실행 함수가 있다는 사실이나 테스트 소스에서 명령 ID를 발견한 사실만으로 완료 처리하지 않는다. 미실행은 통과가 아니다. 알려진 제한이 있는 기능은 부분 완료로 남기며 안전 가드를 일괄 해제하지 않는다. 릴리스·배포는 기능 완료와 별도 승인 범위이며 이 작업에서는 하지 않는다.

## 소스 조사 기준점

원격 main `6e061db3bfc5df46e2764b3da345a5465a3b773f` 및 PR 121·122·123의 로컬 통합 후보를 조사했다. 통합 후보는 main이나 배포본이 아니다. Full 프로필 명령은 194개(생성 ID 23개 포함), 실행 handler가 있는 명령은 188개, 실제 빈 명령은 좌우 캡션 6개다. 메뉴 8개, 정적 data-cmd 참조 252개(고유 152개, 미등록 0개), HTML 명령/입력 컨트롤 306개, 개체 종류별 변형을 포함한 탭 정의 47개를 확인했다.

이 수는 완료율의 분모가 아니다. PDF·조판·IME처럼 여러 명령에 걸친 문제와 옵션·문맥별 부분 지원이 있으며 작업 크기도 다르다. 기능별 인수 기준과 남은 작업 크기가 정리되기 전에는 전체 퍼센트를 발표하지 않는다.

현재 제품 진입점에서 로컬 import로 도달하는 248개 모듈 중 frozen `src/hwpctl` 모듈은 0개다. `page.ts`·`table.ts`의 사용하지 않는 stub helper와 동적으로 활성화되는 컨트롤은 추가 미구현 명령으로 세지 않았다. 공개 beta.1과 개발 패키지 beta.3의 차이도 배포 단계 확인 없이 결함으로 단정하지 않았다.

후속 수용 목록은 현재 명령 194개를 67개 행동 묶음의 고유 주 소유자에, UI 표면 306개를 그 별칭에 대응했다. 기존 25개 공백·15개 경계와 정확한 PR121–135 근거도 연결했다. 이는 목록의 누락·중복 확인이며 제품 시험 통과가 아니다. 탭 47개·도달 가능한 단일 패널 36개·교차 범위 9개, 총 92개 위치의 세부 수용 분류가 남는다. 미구현 기능 92개라는 뜻도, 67개가 확정된 완료율 분모라는 뜻도 아니다. 로컬 `.qa-artifacts/full-feature-goal/acceptance-ledger-dec06/VALIDATION-SUMMARY.json`과 각 criterion/미분류 슬롯을 기준으로 분모를 보완하며 전체 퍼센트는 계속 미산정이다.

## 병렬 작업과 남은 공백

다음은 확인한 공백과 제한이다. 행 수는 같은 크기의 작업 수나 남은 전체 기능 수를 뜻하지 않는다. 경계 확대는 기존 지원 동작의 보존 근거를 먼저 확보하고 작은 단위로 진행한다.

| 영역 | 확인한 미완료·제한 | 완료에 필요한 근거 |
| --- | --- | --- |
| 그림 캡션 | 왼쪽/오른쪽 위·가운데·아래 6개 명령은 main의 실제 stub. 인라인 옆 캡션 조판·옆 캡션 내용 편집도 미완료 | 위치·서식·번호·폭·간격 보존, 혼합 서식 저장/재열기의 동일 배치, undo/redo. 떠 있는 그림 구현만으로 전체 캡션 완료 처리 금지 |
| 그림 효과 | 반사·네온·부드러운 테두리 탭의 authoring 컨트롤 비활성, capture/apply 상태 없음 | 효과별 모델·렌더링·양형식 보존·실행취소 후 UI 활성화 |
| 쪽 테두리/배경 | 그러데이션·그림, 홀짝/첫 쪽 변형, 머리말/꼬리말 포함 옵션 제한 | 변형별 적용 범위와 기존 배경 보존, 저장/재열기 |
| 표/셀 배경 | 그러데이션·그림 authoring 제한 | 셀/표 범위 구분, 병합·기존 배경 보존, 저장/재열기 |
| 개체 변환 | 개체 skew, 표 회전/skew 제한 | 행렬·위치·크기 보존. 일반 그림 회전 성공을 다른 개체 지원으로 확대 해석하지 않음 |
| 수식 속성 | 여백/캡션·배치 탭의 지원 공백, 폭/높이 authoring 의도는 미확정 | 속성별 apply·조판·undo/redo·보존. 기존 글꼴/크기/색/기준선 편집과 구분. W/H readonly만으로 새 수동 변형을 요구로 채택하지 않음 |
| 글상자 | 세로쓰기·영문 방향·한줄·필드명·폼 속성 제한 | 속성별 엔진 반영과 문서 보존 |
| 도형 채우기 | 그림 채우기 authoring 제한 | 이미지 저장소·참조·렌더링·양형식 보존 |
| 개체 부가 속성 | 캡션 한줄, 호 경계선, 선 투명도/안쪽선, 그림자 투명도, 그림 반전 일부 제한 | 해당 값이 실제로 적용되는지 검증하고 기존 선·그림자 동작 보존 |
| 미주 번호 | 내용 번호 '작게' 옵션 비활성 | API 값 보존뿐 아니라 번호의 실제 크기·기준선 변경, 양형식 재열기·undo/redo |
| PDF | 한글 검색·복사·읽기 순서 미해결 | 출력 PDF의 정확한 문자열·공백·순서와 실제 검색/복사. 안내 문구 정정만으로 해결 처리 금지 |
| 조판/호환성 | 긴 표 행 분할·복합 조판·대체 글꼴·한컴 호환성 추가 검증 필요 | 권리 확인된 synthetic 사례군별 기대 결과와 파일/플랫폼별 검증 |
| 묶음 해제 | 혼합 인라인·복수 저장 줄·중첩·shear·필드·불명확 범위 등의 문맥 차단 | 문맥별 소유권·변환·내용 보존. 기존 가드 일괄 제거 금지 |
| 셀 수식 | 중첩 표·글상자·다른 개체/필드 혼합 문단·떠 있는 수식의 일부 작업 제한 | 문맥별 UTF-16/컨트롤 소유권과 삽입·편집·삭제·양형식 보존 |
| 스타일 | 바탕쪽 스타일 삭제/전파·변환 보존 제한 | 바탕쪽/캐시와 HWPX↔HWP 변환의 내용·서식·문단 보존 |
| 일반 편집과 플랫폼 | 최신 통합본 실제 Mac 편집/저장, 물리 한국어 IME, Linux의 남은 사용자 흐름 확인 | 실제 대상 빌드에서 입력·메뉴·저장 대화상자·재열기. 자동 붙여넣기를 물리 IME로 간주하지 않음 |

기존 지원 경계도 추적한다. 본문·셀·중첩 셀·캡션·글상자·머리말/꼬리말·각주/미주를 한 문맥으로 합치지 않는다. 하이퍼링크는 본문/지원 셀의 단일 문단, 책갈피 authoring과 검토 주석은 일반 본문 등 현재 범위가 있다. Form/embed의 의도적 명령 제한은 미구현과 구분한다. Desktop의 64 MiB 초과·암호 문서 저장 제한과 Studio의 다른 저장 경로, HWP/HWPX 및 HML/XML/HTML/DOC 표면의 계약 차이도 별도로 유지한다. 지원 플랫폼 확장을 암묵적으로 약속하지 않으며 현재 Mac arm64·실험 Ubuntu amd64의 검증 공백을 남긴다.

## 현재 변경의 전달 상태

| 변경 | 소스 커밋 | 상태와 검증 한계 |
| --- | --- | --- |
| 날짜 삽입 PR 120 | `f41e1b5d11f4c46ff7a59ce30b8dc0aadf83fee0` | main `6e061db…`에 병합. 과거 해당 후보의 실제 앱 검증을 전체 최신 기능 검증으로 전용하지 않음 |
| [텍스트만 붙이기 PR 121](https://github.com/sw107/geulgyeol/pull/121) | `457f8bb60abe93ba236185f7be191710520ce721` | Draft·병합 보류. 집중/메뉴/시작 연결 10/10, 실제 앱 메뉴 비활성 원인 미확정, 실제 붙이기·Undo/Redo 미검증 |
| [본문 글자 수 PR 122](https://github.com/sw107/geulgyeol/pull/122) | `05d6262f204b71e9025977aeb8b383a71a8e453c` | Draft. 집중 13/13·TypeScript·UI 빌드 통과. 본문만 계산, 실제 앱 미검증 |
| [PDF 안내 PR 123](https://github.com/sw107/geulgyeol/pull/123) | `1e6577d446f0b438a711d1ea11c3d3901a57852c` | Draft. 기존 집중 17/17. 문구 변경이며 PDF 검색/복사 결함은 미해결 |
| [인쇄 원문 계약 준비 PR 125](https://github.com/sw107/geulgyeol/pull/125) | `fd2194159b2d3f4a504551bc889fa3e6feef6d12` | Draft. 집중 31/31·SDK 6사례·TypeScript·UI 빌드·독립 검토 통과. 선택적 preflight이며 실제 PDF 검색/복사·읽기 순서는 미해결 |
| [떠 있는 그림 좌우 캡션 PR 126](https://github.com/sw107/geulgyeol/pull/126) | `4b6a74bb51608fda74e7a997242673a94872cf4b` | Draft. 새 소스 후보로 집중 109/109·native 3/3·양 형식 저장/재열기·undo/redo·UI 빌드·독립 검토 통과. 일반 본문·단일·회전 없는 떠 있는 그림만 지원, 인라인/내용 편집·실제 GUI 미완료 |
| [쪽 선형 그러데이션 PR 127](https://github.com/sw107/geulgyeol/pull/127) | `d162ad2be46702e83e69058d977dca5e47db64f5` | Draft. 새 소스 후보로 집중 8/8·native 6/6·양 형식 재열기·undo/redo·UI 빌드·독립 검토 통과. 두 색·가로/세로만 authoring, 고급 변형·그림 배경 만들기·실제 GUI 미완료 |
| [미주 내용 번호 작게 PR 128](https://github.com/sw107/geulgyeol/pull/128) | `046f1edd8161dda1623af0db8314ded426e6440c` | Draft. UI 7/7·native 재열기 12회·새 WASM 재열기 4회·undo/redo·실제 번호 크기/기준선·UI 빌드·독립 검토 통과. 실제 Electron 대화상자·앱 Undo·native 저장 미검증 |
| [인쇄 SVG 공백 보존 PR 129](https://github.com/sw107/geulgyeol/pull/129) | `03d494212c95311b9d8a3afc03fa00502573f328` | Draft. Print에만 공백·탭 보존. native 새 4/관련 기존 10·새 WASM/XML 9사례와 독립 9사례 통과. 다른 프로필·비공백 출력 보존. 실제 PDF 검색/복사·읽기 순서·픽셀·GUI 미검증 |
| [홀짝 쪽 테두리/배경 PR 130](https://github.com/sw107/geulgyeol/pull/130) | `8f3d388ee8ab7bc5fcb13d801c7b64f9d311e042` | PR127 위 stacked Draft. 집중 14/14·native 재열기 30회·WASM 6회·UI 빌드·독립 검토 통과. 변경한 양쪽은 알려진 홀짝 설정 전체를 바꾸며 무변경/개별 반대쪽은 보존. 실기 한컴/GUI 미검증 |
| [단색 그림 네온 PR 131](https://github.com/sw107/geulgyeol/pull/131) | `4f96507123759ea66d95c0ff8adff4d4f475cbef` | Draft. 원기능 `cf2bd4d…`과 JS/실제 CPU CanvasKit 17/17·기존 캡션 22/22·대화상자/이력 WASM 4/4·native wire/양형식·UI 빌드·독립 검토 통과. 정상 본문 단일 내장 floating 비회전 그림 범위. PR133 전에는 회전/인라인 전 효과 제거가 필요. 후속은 constructor 기본 배열과 derived token 비교를 보완한 test-only 변경이며 제품/엔진은 같음. 다른 효과·GUI 미완료 |
| [표/셀 선형 배경 PR 132](https://github.com/sw107/geulgyeol/pull/132) | `e4083d02494168681791794352087a762b71fb57` | PR127 위 stacked Draft. 집중 10/10·native 셀 6/쪽 6·기존 쪽 집중 8/8(실제 WASM 포함)·UI 빌드·독립 검토 통과. root 표 전체/단일·병합 셀, cellzone 없는 범위. 다중/중첩·고급 채우기·GUI 미완료 |
| [그림 네온 회전/인라인 유지 PR 133](https://github.com/sw107/geulgyeol/pull/133) | `5074634e01fef402808d23ce8b7848075f84c92f` | PR131 위 stacked Draft. native 4변환·양형식/공개 저장 어댑터·Undo/Redo, 실제 WASM 이력 5/5·CPU CanvasKit 1/1(4변환)·기존 JS 17/17·TypeScript 통과. 독립 실제 WASM/CPU 6/6, skip 0. 변환 후 authoring은 제한하며 원위치 복귀 후 편집 가능. HWPX 회전/인라인 캡션 위치 차이는 같은 no-glow baseline에도 존재하는 미완료, 실제 GUI/한컴 미검증 |
| [첫쪽 테두리/배경 표시 PR 134](https://github.com/sw107/geulgyeol/pull/134) | `070441728747caab5b49017da9cb63937c7775f7` | PR130 위 stacked Draft. native 재열기 41회·실제 WASM 22회·집중 19/19·TypeScript/UI 빌드, 독립 19/19와 소스/산출물 해시 검토 통과. 표시 범위는 구역 공통·실제 첫 물리 쪽 기준이며 표시만 바꾸면 브러시/홀짝 슬롯을 보존. 표준 HIDE_FIRST 출력과 기존 alias 입력 지원. GUI/한컴 실기는 미검증이며 모순 flags의 HWPX 완전 왕복은 미지원 |
| [수식 바깥 여백 PR 135](https://github.com/sw107/geulgyeol/pull/135) | `9ab95366029ed362afd632a4174cb8478d24dcfd` | Draft. native 7/7·실제 WASM/UI 11/11·관련 5/5·TypeScript/UI 빌드, 독립 11/11·실제 paint·후보 해시 검토 통과. 일반 본문 인라인 저술, 크기/미편집 반올림 값 보존. 유효한 기존 여백 렌더도 셀/미주/표 캡션 공통 경로에 반영하며 기본 좌우 56HU씩의 advance가 의도적으로 늘어남. 일반 크기의 여백0 동일성·큰 기하의 i64 계산 차이·각주 fixture paint 한계는 QA에 명시. 자식 문맥 저술/GUI는 미완료 |
| [도형 그림자 투명도 PR 136](https://github.com/sw107/geulgyeol/pull/136) | `9d658314524b93c301ec72abadc9ab9fa39a62c6` | Draft. 원기능 `527e75b…`의 새 in-memory 독립 11/11·native 256-byte 왕복/8입력·실제 dialog/history/공개 양형식 adapter·CPU CanvasKit·TypeScript/UI 빌드 통과. 후속은 통합 속성창의 실제 네온 helper를 검사 loader에 연결하며 원래 검사 본문/엔진은 유지, 직접 11/11 재확인. canonical root 사각형·type1·none/단순 solid fill 범위. 원래 HU/색 flags/미편집 fill 보존. 정규화는 내부 reader 계약이며 한컴 fidelity를 보증하지 않음. 과거 자체 임시파일 정리 실행을 공개하고 추가 실행에서 제외. GUI/PDF/한컴 미검증 |
| [떠 있는 좌우 캡션 내용 편집 PR 137](https://github.com/sw107/geulgyeol/pull/137) | `9e5f7df9542342ea08e75b9404b9846c256fdb22` | PR126 위 stacked Draft. 새 실제 편집/이동 13/13·기존 위치/서식 109/109·native 9/9·history 19작업/76저장/91 UndoRedo쌍·양형식/TypeScript/UI 빌드, 독립 13/13·후보 해시 검토 통과. 포인터/번호 표시와 HWPX 재열기 후 Home 원점 이동을 수정하고 같은 재현으로 확인. 단일 root 비회전 floating·단순 텍스트·첫 문단 소유 번호 최대1개 범위. 인라인/복잡 문맥·GUI/물리 IME는 미완료 |
| [호 경계선 선택 PR 138](https://github.com/sw107/geulgyeol/pull/138) | `3b7b70bfce74a6766732cee524ab09e77339b3bb` | PR136 위 stacked Draft. 열린 호/부채꼴/활모양0/1/2 authoring 연결. 집중/독립 19/19·native 비정형 축/전체 모델·실제 SVG/CPU·양형식/history·TypeScript/UI 빌드·후보 해시 검토 통과. 단일 root floating 비회전/비반전 identity Arc 범위, 원래 축·각도·크기·서식을 보존. 실제 GUI/한컴/PDF는 미검증 |
| [쪽 테두리 머리말/꼬리말 포함 PR 139](https://github.com/sw107/geulgyeol/pull/139) | `bd113fb2282499bbbe723982784de0f8510dcdf1` | PR134 위 stacked Draft. 독립 24/24·후보 연결 TypeScript·BFID0 조합4/양형식8재열기, native30/기존41·30·별도 실제40재열기/8snapshot쌍·UI 빌드 통과. 쪽 기준의 기존 예약영역으로 border/BORDER fill만 확장, 본문/HF 내용·배치·캐럿·쪽수 보존. basis+HF 등 metadata만 편집해도 기본 선이 생기던 P2 수정. 용지 기준 flags는 보존하며 포함 UI 비활성. GUI/한컴 픽셀 동일성 미검증 |


| [그림 테두리 투명도 PR 140](https://github.com/sw107/geulgyeol/pull/140) | `6260be4585d5274dfda187034cb91f776175fec5` | PR138 위 stacked Draft. 집중40/40·독립 신규11/11·native·양형식/history·실제 SVG/CPU·TypeScript/UI263 modules/7 outputs·13파일 해시 검토 통과. 단일 root 내장 floating 비회전/비skew/잠금 없는 SOLID border 범위. 완전 투명 원복과 byte1 무변경을 보존. 기존 캡션 검사6건의 derived token equality 실패는 원래 로그를 남기고 token만 비교에서 제외, 제품/후보는 동일. GUI/한컴 미검증 |
| [글상자 세로쓰기 PR 141](https://github.com/sw107/geulgyeol/pull/141) | `b2403963844d5d1653745a9efb2554cbfd7ff202` | PR138 위 stacked Draft. 집중/독립27/27·native 예제2·양형식/history·실제 SVG/CPU glyph·cursor/hit/실제 editor metadata·TypeScript/UI263 modules/7 outputs·26파일 해시 검토 통과. absolute 크기의 단일 root 비변형 textbox, 적합한 현대 한글/ASCII 한 문단·한 열 범위. 알려진 VERTICALALL wire 수정은 저술보다 넓은 retained context에 적용되며 legacy 경계는 QA에 명시. 복잡/overflow/linked·GUI/물리입력은 미검증 또는 미지원 |


| [단일 셀 선 모양 바로 적용 PR 142](https://github.com/sw107/geulgyeol/pull/142) | `390f2dfa38211c3b8d5ca7e206797fb7f37d37a5` | PR132 위 stacked Draft. 전용17/17(실제경로16+별도constructor-defensive1)·독립16/16·양형식/명령UndoRedo·TypeScript/UI266 modules/7 outputs. 관련gradient7통과/optional1skip는통과로세지 않음. 단일 root 각셀 selected/범위없음만 신규지원; 자동staging 후all확인은쓰기·이력없이거절. 전체표border-only mixedbrush평탄화·legacy다중fullapply·일반asOnepaint는별도미완료. GUI미검증 |
| [충돌 없는 zone 외곽선 PR 143](https://github.com/sw107/geulgyeol/pull/143) | `21f4e8ae4bdaff24ca545aff93a15922b76f391a` | PR132 위 stacked Draft. native4/4·실제WASM/독립5/5·SVG/CPU/양형식/history·8baseline출력negative/22admissionnegative. root 정렬된 비분할 표의 단일zone·모든ownBFID0·보이는표외곽선없음 등 유한 retained입력만보완. 보이는BFID3 외곽선이있는기존UI재현은범위밖, 일반asOne지원아님. UI/API/wire변경없어standaloneUI재빌드생략, GUI/한컴미검증 |


| [문서 전체 페이지 설정 PR 144](https://github.com/sw107/geulgyeol/pull/144) | `e04635a9b401d64eb174866a467039fabea60168` | PR139 위 stacked Draft. 실제/독립9/9·native 보존 예제·TypeScript/UI264 modules/7 outputs. 현재 폼11값을 기존 모든 구역에1snapshot으로 적용하고 숨은 구역/HF/테두리 정보를 유지. same-display라도 다른HU는 명시all에따라 동일화. 새 구역 삽입은 비활성·미완료. HWP fullSVG exact, HWPX는 기존single-setter와 같은8glyph 기준선차이를 명시하며 나머지줄 exact. 자원기록/metadata사후재구성 한계도 QA에 남김. GUI미검증 |
| [표 테두리 변경의 셀별 서식 보존 PR 145](https://github.com/sw107/geulgyeol/pull/145) | `ed8f02285136db16fa7ccbdfb1adc912659fb76e` | PR132 위 stacked Draft. native6/6·새WASM/독립3/3·실제SVG/양형식/snapshot. border-only·명시brush/diagonal/BFIDreference없는 요청에서 owner별 원본을 복제해 명시선만 수정, own0는 underlay유지. 명시mixed/reference는 기존의도 유지. 유효HWPrawtail은HWP→HWP만보존, sourcehash의postbuild기록 한계 명시. UI/API/PR142guard/새UIbuild/GUI변경없음 |


| [도형 그러데이션 색 입력 PR 146](https://github.com/sw107/geulgyeol/pull/146) | `d5014300903b57f09cd53b57449f1d5fddc1649d` | PR140 위 stacked Draft. 필수/독립11/11·후보연결TS·native40양형식재열기/6snapshot쌍/14경계·실제SVG/CPU·UI263 modules/7 outputs. 단일root floating 비변형 Rectangle/Ellipse의표준2색LINEAR 색/각도와clean none/solid활성화만지원. 별도state getter로일반props에volatiletoken없음. TextBox·고급/다중stop·inline/nested등은제외,기존blur/stepcenter미렌더/GUI한계명시 |

위 시험 수는 각 후보의 기록이며 합산해 제품 완료율로 쓰지 않는다. 현재 SDK 사본에서 얻은 성공은 새 엔진 소스와 바이너리의 일치를 증명하지 않는다. 엔진 변경 시 별도 식별자와 새 검증이 필요하다.

라운드3의 PR133–137을 별도 로컬 통합 worktree에서 빌드·검증했다. 선택 검사184개·TypeScript/UI 빌드·실제 복합 문서의 캡션/네온/firstOnly·양형식/UndoRedo가 통과했다. 처음 발견한 source-test loader 결합 실패는 원래 로그를 보존하고 실제 helper로 연결한 뒤 직접11개 검사로 해소했다. 이11개는184개에 중복 추가하지 않는다. 원래 freeze/빌드/사후 불변 증거와 검사 코드만 바뀐 후속 검증 단계를 분리했고 제품 코드·엔진 재빌드는 없었다. 통합 WASM은 `7e2b06702da6c06e74eb9846a34d9581ea6bd509b885ec7628d7e2930c6aaf17`이다. PR138·139는 별도 후보에서 검증됐으며 다음 독립 worktree에서 함께 통합 검증 중이다. 일곱 draft의 원격 head는 확인했으며 CI 검사는 보고되지 않아 통과로 집계하지 않는다. 글상자 세로쓰기를 구현·검토 중이며 수식 크기는 미구현 authoring과 의도적 readonly 표시를 먼저 구분하고 있다. 둘 다 완료로 집계하지 않는다.

## 보류와 작업 방식

- 독립 기능은 독립 worktree에서 병렬 개발하고 다른 검토자가 검증한다. 기존 긴 회귀를 일괄 재개하지 않고 변경한 기능에 필요한 집중 검사만 실행한다.
- 텍스트만 붙이기 QA 앱의 마지막 `getApp`은 사용자 중단 상태다. 이전 UI 선택/관찰의 실행 결과는 불확실하며 재시도나 대체 GUI 조작을 하지 않는다. 실제 앱 확인 전 PR 121 병합 보류를 유지한다.
- Native 오류 경계·atomic-field-fill·실패 입력 재현과 후속 복구는 별도 플랫폼 차단으로 보류한다. 정상 기능 개발에 옮기거나 우회하지 않는다.
- 사용자 원본·기존 checkout/변경·SDK·검증 증거와 PR 96 권리 보류 자료를 보존한다. 권리 보류 자료를 가져오지 않는다.
- 설치 앱 교체·배포·릴리스·파일 삭제·새 도구 설치는 하지 않는다. 보류 항목이 있어도 독립적으로 진행 가능한 구현·검증을 계속한다.

라운드4는 PR138·139를 앞선 통합에 더한 별도 worktree에서 고유 집중197개·TypeScript/UI 빌드·HF/캡션/네온/이력/양형식 계약을 통과했다. 통합 WASM은 `3f73ec7fd4a8e90b33c64d27ce788109bcd5f62932a4db09154ce19b0614ca9d`다. Arc control을 읽는 검사 fixture의 constructor 기본 배열 누락은 원래 실패·adapter 증거를 보존하고 PR131 test-only 후속으로 보완한 뒤 원래 source6검사를 직접 재확인했다. 이6개는197에 중복 추가하지 않으며 엔진 재빌드는 없었다. `.qa-artifacts/editor-features-round4-integration/aggregate.test-followup.json`에 초기/후속 단계와 불변 증거를 구분한다. 통합 소스는 미커밋 로컬 검증 상태이며 main 반영·배포·GUI 확인을 뜻하지 않는다.

47탭·36단일 패널의 소스 대응을 보완했고, 미확정 binding147곳 중130곳의 값 적용/alias/readonly 경로를 설명했다. 나머지17곳은 cutoff의 capture 마지막 경계이며17기능 gap으로 세지 않는다. 문서113줄은 현 요구8·과거 근거46·범위26·제목/설명31·채택 범위 미확정2로 구분해 과거 검증을 최신 pass로 전용하지 않았다. 호환 사례 범위·형식/플랫폼 계약·기준별 현재 증거/가중치가 남아 전체 퍼센트는 계속 미산정이다. 수식 W/H 수동 편집은 의도 미확정으로 재분류했고 새 Ystretch는 추가하지 않았다. 두 기능은 PR140·141로 게시했고 별도 라운드5 통합 검증을 진행한다. 표 테두리 미리보기는 실제 혼합 서식 평탄화 재현 후 단일 셀 범위로 좁혀 PR142로 게시했다. zone 외곽선은 충돌 없는 유한 retained 범위만 PR143으로 보완했고 일반 asOne/혼합 서식은 미완료로 유지한다.

PR140·141의 원격 head는 위 커밋과 일치하며 OPEN/Draft/MERGEABLE이다. 보고된 CI 검사는 없고 통과로 집계하지 않는다. 원격 main은 계속 `6e061db3bfc5df46e2764b3da345a5465a3b773f`다. 새 기능의 실제 GUI/플랫폼 확인, main 반영과 배포는 수행하지 않았다.

라운드5 로컬 통합은 고유216개를 단계별로 통과했다. 최초196통과/20실패는 새 ephemeral `pictureBorderTransparencyToken`을 문서 속성으로 비교한 세 helper 문제였으며 원래 실패/소스freeze를 보존했다. 검토된 수정은 해당 파생 필드 하나만 제외하고 모든 실제 속성/내용/서식/byte/SVG/history 검사를 유지한다. 영향128개 재실행 성공과 동일 후보·변경 없는 초기88개 성공을 합친216이며 새 monolithic216 실행을 주장하지 않는다. 독립 신규19+영향128=147개는 중복 합산하지 않는다. TypeScript·UI272 modules/7 outputs·네온/테두리 동시 편집·snapshot 복원도 통과했다. 후보 WASM은 `eee41bf76c38bd1b6e1ef7d4e7452785a11141dd16d7dd797eed92c5561d7e8d`, `.qa-artifacts/editor-features-round5-integration/aggregate.json`이 근거다. R4 소스142개·증거210개는 불변이며 PR142·143은 이 통합에 포함하지 않았다.

위 세 helper의 작은 hunk만 원본 PR126/131/137에도 test-only 후속으로 게시했다. 이들 최신 head는 표에 기록했으며 원제품·엔진은 그대로다. 원본 component 전체 suite를 다시 실행했다고 주장하지 않으며 동일 helper의 R5 실제 후보 검증을 기록한다. 실제 GUI/IME/PDF 및 전체 기능 완료가 아니다. 다음 독립 작업은 테두리만 바꿀 때 개별 셀 혼합 서식 보존, 도형 두색 그러데이션 색 입력 연결, 페이지 설정의 실제 문서전체 범위 적용이다. 새 구역 삽입·고급 그러데이션·일반 asOne은 완료로 세지 않는다.

라운드6은 동결R5 합집합에 정확한 PR142·143 부모diff만 더한 별도 로컬 검증이다. clean3way/수동해결0의167개 소스 합집합을 독립 검토했고, 새 후보에서 선택된238개를 모두 다시 실행해238통과/실패0/skip0을 확인했다. 신규영향 독립22개는 중복 합산하지 않는다. 후보연결 TypeScript·UI273 modules/7 outputs도 통과했다. 최초TS는 새 검증 worktree의 기본 @wasm alias가 없는 localpkg를 가리킨 설정실패였으며 원기록을 보존하고 실제후보를 명시한 전체동일소스config로 통과했다. 제품·SDK 변경으로 해결한 것이 아니다. WASM은 `1251c28388541b6ca5bd80eaa67b180560b7fc7b498f9aade506cdcf72a5bcf4`, 합집합은 `4afb86f0556f8bd6ea60521b86be985df0e436aec8cbe4c65ac4ea25e3d746f8`이다. 소스167/Rust990/자원8/후보5/UI7·원래R5소스158/증거73과각합집합 불변을 확인했다. 근거는 `.qa-artifacts/editor-features-round6-integration/{RESULT.md,aggregate.json,independent-final-receipt.json}`이다. PR144 이후의세작업은 이통합에포함하지 않았고, 사용자중단요청후새통합을하지않는다.

사용자의 중단 요청에 따른 현재 착수 작업 정리는 PR144·145·146으로 마쳤다. 각 담당 개발자와 독립 검토자는 추가 작업 없이 종료했다. 세 PR은 모두 Draft이며 원격 head를 확인했고 보고된 CI 검사는 없으므로 CI 통과를 주장하지 않는다. PR144·145·146을 합치는 새 통합이나 추가 기능 개발은 시작하지 않았다. 기존 R6 검증 트리와 모든 증거는 보존한다. 원격 main은 마지막 확인 `6e061db3bfc5df46e2764b3da345a5465a3b773f`이며 이번 정리에서 병합·배포·설치 앱 교체를 하지 않았다. 글결 전체 기능은 완성되지 않았고 실제 앱/물리 IME/PDF·형식/문맥별 미완료와 완료율 미산정 상태는 그대로다. 재개는 사용자의 새 지시가 있을 때만 한다.
