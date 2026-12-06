# 인쇄용 semantic text plan 준비

기준: main `6e061db3bfc5df46e2764b3da345a5465a3b773f`, 독립 branch `feat/pdf-print-text-plan`.

현재 SVG는 각 cluster를 별도 text 노드로 만들고 공백을 생략한다. 이 변경은 기존 print-profile layer API가 보존하는 source 문자열·순서·cluster·placement·clip을 검증하여 다음 PDF 구현이 사용할 입력 계약을 만든다. **PDF 검색·복사·논리 읽기 순서 문제를 해결한 변경은 아니다.** PDF backend, Mac native 인쇄, 글꼴 정책, SVG 생성·좌표는 바꾸지 않는다.

## 제품 경로와 비용

`commands/file.ts`의 기존 `preparePrintPages`가 쪽별 `preparePrintPage`를 호출한다. 기본 호출은 기존과 같은 `renderPageSvgWithProfile(page, 'print')`와 `getPageInfo(page)`만 실행한다. 추가 layer query·compose가 없고, 화면·로그에 문서 정보나 구현 세부를 추가하지 않는다.

검증 도구가 `preparePrintPage(source, page, {preflightText:true})`를 명시적으로 호출하면 `getPageLayerTreeObject(page, 'print')`를 추가 조회하고 `PrintPage.textPlan`을 반환한다. 이 추가 비용은 opt-in 검사에만 생긴다. 지원하지 않는 source 계약이나 query 실패는 명시적인 `unsupported` 결과이며 기존 가시 SVG 페이지 준비를 막지 않는다. 정상 제품 인쇄가 이 preflight를 자동 실행하거나 PDF 텍스트 보존을 보장한다고 주장하지 않는다.

## 보존하는 계약과 한계

- `textSources` 배열의 순서 그대로 source를 한 번씩 낸다. 텍스트 run의 paint 순번도 별도로 보존한다. y/x나 stable key를 정렬해 읽기 순서를 추측하지 않는다.
- source text·공백·UTF-8/UTF-16 범위·문단/줄 끝 annotation, 원래 run의 style·position·cluster origin/advance·transform, container context 및 바깥쪽부터의 clip을 복사한다. 좌표를 반올림하거나 문자열을 정규화하지 않는다.
- glyph/outline 대체와 shadow style은 source를 중복 생성하지 않는다. 중복/누락 source, 불일치 text/span, 잘못된 Unicode boundary·transform·clip, 비정상 profile, 비verbatim projection, source 계약 밖의 visible text op는 구체적인 issue code를 반환하며 사용할 수 있는 부분 plan은 내주지 않는다.
- `supported`는 이 source 입력 subset의 검증 성공만 뜻한다. 결과에 `logicalReadingOrder`, `fontPortability`, `visualFidelity`가 모두 `unverified`라고 명시된다. 실제 PDF reader의 추출·검색·전체 줄 복사, 글꼴 가용성·임베딩·glyph 동일성은 검증하지 않는다.
- raw PUA가 source와 동일한 메타데이터로 나오면 보존한다. 모든 PUA를 비지원으로 분류하지 않는다. 실제 display projection이 다르면 별도로 비지원이다. layer metadata 자체가 모든 후속 SVG 시각 치환을 설명한다고 가정하지 않는다.

## 검증

추가/변경 코드의 확인:

```sh
node --test rhwp-studio/tests/print-text-plan.test.mjs
cd rhwp-studio
./node_modules/.bin/tsc --noEmit
```

focused 31개 통과, 실패 0. source order와 paint index 분리, style 경계/공백, surrogate·combining cluster, 중첩 clip과 fractional transform, shadow/glyph 대체, 비지원 projection·malformed metadata, 기본 제품 루프의 추가 query 부재 및 opt-in의 가시 페이지 동일성을 검사한다. TypeScript 검사 통과.

```sh
node --test desktop/tests/print-status.test.cjs desktop/tests/print-preview.test.cjs desktop/tests/print-surface-readiness.test.cjs
```

기존 인쇄 상태·미리보기 수명·준비 테스트 17개 통과. 이 결과를 PDF 검색·복사 성공 근거로 세지 않는다.

실제 설치된 SDK의 in-memory 확인:

```sh
node scripts/check-print-text-plan.mjs SDK_DIRECTORY FRESH_OUTPUT_JSON
```

6개 synthetic case 통과: compact token, 공백 5개, emoji/combining text, token 안 bold style split, 동일 source인 raw PUA는 exact text를 보존한다. U+F081C의 실제 `displayText` 차이는 `unsupported` projection으로 반환한다. 실제 production `WasmBridge`의 3개 method와 `preparePrintPage`를 실행했다. 전후 HWP export SHA·전체 text·event log·쪽수 및 기본/opt-in SVG·쪽 크기가 동일했다. 문서는 WASM 메모리에 생성하고 해제했으며 원래 SDK는 읽기만 했다.

그 뒤 독립 검토에서 source UTF 범위 누락 시 TypeError와 잘못된 glyph alternative 범위 수락을 발견했다. 네 회귀 조건의 실패를 먼저 확인하고, 양쪽 range guard와 alternative의 전체 source span 동일성 검사를 추가했다. query 실패 catch도 실제 layer query만 감싸도록 좁혔다. 최종 변경은 focused 31개와 TypeScript로 재검증했다. 이어 최종 source가 유효한 SDK 데이터를 거절하지 않는지 확인하도록 위 in-memory 6개도 fresh output에 한 번 재실행해 모두 통과했다. 기존 인쇄 17개는 마지막 guard 수정 전 실행 기록이며 다시 실행하지 않았다. 잘못된 partial plan은 반환하지 않는다. 부분 source span의 glyph alternative는 이번 bounded 계약에서 지원하지 않는다.

재사용한 `rhwp_bg.wasm` SHA256: `918c9c7dc584e4bdf28a8afa42fce062a077d944744d58bb4c37de74d559f697`. 새 엔진 binary를 빌드하지 않았고, 이 binary가 base6e 엔진 소스와 동일하다고 주장하지 않는다. source 검토는 위 main6e 및 이번 UI/helper diff, runtime 검증은 이 binary를 각각 식별한다.

구현 전 Studio 전체 baseline은 254개 중 228 통과 / caption-position harness 관련 26 실패였다. 부모가 확인한 별도 branch의 기존 fixture 문제이며 이 변경에 포함하지 않았다. 부모 지시에 따라 전체 suite를 반복 실행하거나 caption branch 수정을 가져오지 않았다. focused 검증과 baseline 실패를 구분한다.

처음 runtime checker의 TypeScript stripping에 top-level return을 포함한 syntax 오류를 고쳤다. 이어 첫 PUA fixture를 비지원으로 예상했으나 SDK가 실제 matching source를 내는 것을 확인해 raw-source case로 정정하고, 별도의 관찰 가능한 display projection fixture를 추가했다. projection validator를 완화하거나 PUA blanket rule을 추가하지 않았다. 실패/최종 로그는 별도 로컬 QA artifact에 보존했다.

소스 diff 공백 검사 통과. browser/Electron/GUI/native PDF·새 dependency 설치·원래 SDK 변경·engine build·앱 packaging·배포는 실행하지 않았다. 다음 단계는 이 입력을 소비하는 PDF backend 선택과 실제 출력의 exact search/전체 줄 copy/읽기 순서 검증이다.
