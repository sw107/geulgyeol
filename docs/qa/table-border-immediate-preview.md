# 셀 테두리 선 모양 바로 적용

PR132 `e4083d02494168681791794352087a762b71fb57` 위의 UI 변경이다. ‘선 모양 바로 적용’을 체크하면 현재 보이는 미리보기 방향의 선을 팔레트의 종류·굵기·색으로 바꾼다. 체크 자체나 미리보기는 문서를 쓰지 않는다. 해제 상태의 기존 명시 방향 클릭은 유지한다.

최종 신규 지원은 **편집 가능한 본문의 단일 셀 / 각 셀마다 적용 / 선택된 셀 범위 / 선택 블록 없음**이다. 표 전체, 하나의 셀처럼 적용(asOne), 다중 셀 선택, 모든 셀 범위, 중첩·양식·비편집·IME 등 root 편집 guard 밖에서는 새 옵션을 비활성화하고 이벤트에서도 거절한다. 기존 명시 적용 경로는 남긴다. 이번 변경은 두 대화상자의 모든 테두리 편집을 완성했다는 의미가 아니다.

## 의미와 초기값

한컴의 [셀 테두리 도움말](https://help.hancom.com/docs/ko-KR/mergedProjects/hoffice_hwp/topics/hancomoffice/hwp/table/cellborder/cellborder%28border%29.htm)과 [표 테두리 도움말](https://help.hancom.com/hoffice130/ko-KR/Hwp/table/tableborder/tableborder%28border%29.htm)은 체크 시 눌린 미리보기 방향에 새 선 모양을 반영하며, 해제 시 방향을 직접 눌러 적용한다고 설명한다. 문서 반영은 설정/확인 단계다. 이 의미를 기존 네 방향 편집 상태에 연결했다. 추가 방향·프리셋이나 전체 한컴 토글 동작을 구현한 것은 아니다.

- `borderEdits`의 type≠0인 현재 보이는 선이 눌린 방향이다. 기존 방향 버튼의 `aria-pressed`와 강조 표시가 같은 상태를 따른다.
- 팔레트는 처음 보이는 선을 기준으로 초기화한다. 왼쪽이 없음이어도 오른쪽의 파선을 색만 바꿀 때 지우거나 실선으로 바꾸지 않는다. 네 선이 모두 없으면 왼쪽 값을 기준으로 한다.
- 체크 후에는 팔레트 전체 종류·굵기·색을 현재 보이는 방향에 적용한다. 보이지 않는 방향은 건드리지 않는다. 목록 밖 가져온 굵기는 빈 select 표시 상태에서 그 방향의 원래 값을 유지한다.
- 없음 선택으로 지운 방향은 이후 팔레트 변경만으로 다시 생기지 않는다. 방향을 직접 눌러야 다시 생긴다. 기본 체크 상태는 종전처럼 해제다.

## 확인·취소와 범위 변경

셀 dialog는 show/populate 뒤 실제 적용 폼을 기록한다. 팔레트/체크박스만 바뀌고 staged border/background/diagonal/scope가 같으면 확인에서 쓰기·기록을 생략한다. 실제 BFID0 셀도 같은 no-op을 지킨다. 명시적 배경·대각선·scope 편집은 기존 명령 경로로 전달한다.

자동 미리보기가 실제로 staged 선을 바꿨는지도 따로 기록한다. 이후 사용자가 all 범위를 선택하면 옵션이 즉시 비활성화된다. 자동 편집이 남아 있는 상태에서 지원 밖 범위로 확인하면 toast를 보이고 모달을 유지하며, native 쓰기와 history를 만들지 않는다. selected로 되돌리면 정상 적용할 수 있다. 자동 편집 없이 기존 방향을 직접 누른 legacy workflow는 그대로다.

## 알려진 미완료와 분리한 이유

1. **표 전체의 혼합 서식 보존:** 기존 `setTableProperties`는 border-only JSON에도 표 BF를 기준으로 한 번 만든 BFID를 모든 셀에 대입한다. 실제 PR132 WASM에서 fill/diagonal 키가 전혀 없는 border4-key 요청만으로 셀의 보라 배경·패턴·대각선이 표 배경으로 바뀌었다. 단순 UI payload 생략으로 해결되지 않으므로 새 표 전체 옵션은 비활성화했다. 전체 셀 조회·새 capability·Rust 변경으로 확대하지 않았다.
2. **asOne zone 네 방향 테두리 표시:** setter/getter와 HWP/HWPX는 zone border 데이터를 보존하지만 기존 renderer의 zone 경로는 배경/대각선을 그린다. own BFID0과 zone border가 다른 실제 fixture에서 zone 색 변경 전후 page SVG는 같았다. 새 옵션은 비활성화하고, 기존 명시 zone 경로의 데이터·소유권·undo만 보존했다. zone 테두리 paint 완료로 표현하지 않는다.
3. **legacy 다중 셀/full-apply:** 셀 dialog는 한 셀에서 수집한 full border/fill/diagonal payload를 각 대상에 전달한다. 혼합 대상 서식 보존은 별도 남은 normal-editing 항목이다. 새 자동 편집은 이 경로로 넘어가지 못하게 한다.

정확한 원인·source refs·실측 결과와 부분 지원 범위는 작업 루트 `.qa-artifacts/table-border-immediate-preview/inventory-delta.json`에 별도로 남겼다. 기존 audit/ledger/source snapshot은 수정하지 않았다. 초기 넓은 범위의 실행 로그는 보존하되 현재 전체 표 지원 증거로 전용하지 않는다.

## 검증

작업 루트 `.qa-artifacts/table-border-immediate-preview/`에 명령·로그·해시가 있다.

- `final-narrow-dedicated.log`: **17/17 통과, fail0/skip0**. 앞의16개는 실제 지원/거절 경로이며 마지막1개는 constructor-fixed asOne/range를 테스트가 강제로 바꾸는 별도 defensive 검사다. 마지막 검사는 실제 UI 전이 주장에 쓰지 않는다.
- 실제 dialog builder/show/populate와 ModalDialog 확인·취소, 실제 `SetCellBorderFillCommand` 소스를 Node VM에서 평가했다. DOM은 이벤트·SVG 속성 adapter이고 drag/캡션 SVG markup은 stub이다. native 연결은 기존 Bridge JSON 계약을 따른 adapter다. 실제 앱/브라우저 GUI 검증은 아니다.
- 보존 PR132 WASM의 단일 셀에서 미리보기/취소/checkbox-only no-op HWP bytes, 보이는 선 변경 후 실제 page SVG 차이, 비선택 선·인접 셀 brush/diagonal·텍스트 보존, 실제 명령 execute/undo/redo와 HWP/HWPX 재열기를 확인했다. history descriptor dispatch는 harness가 담당하므로 실제 편집기 키보드 Ctrl+Z/UI stack 검증으로 확대하지 않는다.
- 실제 selected→all UI 전이에서는 자동 편집 확인을 거절해 HWP bytes/own 셀 값/history0/writes0을 확인했고 selected 복귀 후의 정상 적용도 확인했다. 인접 shared edge의 색 동기화는 기존 native 동작이며 인접 brush/diagonal은 유지된다.
- `final-narrow-gradient-subset.log`: 기존 관련 subset **7 통과 + optional SDK 검사1 skip**. 해당 optional 검사는 이름 패턴에도 걸렸지만 전용 gradient 환경변수를 전달하지 않아 skip됐다. 전용17 suite에는 보존 old SDK 실제 확인/undo가 별도로 통과했다. 초기 넓은 기존 suite 실행 로그도 보존했으며 최종 지원 인증은 위17에 한정한다.
- `final-narrow-typescript.log`, `final-narrow-diff-check.log`: 종료0.
- root 별도 UI build: `.qa-artifacts/20261206-table-border-build/proof.json`, 266 modules/7 outputs. native config import, `write:false`, SDK 변경·WASM 재빌드·GUI·배포 없음. 원래 CanvasKit fs/path browser externalization 경고만 남았다.

주 검증 WASM은 `/Users/sw107/Documents/Codex/2026-10-27/task-2/.qa-artifacts/cell-gradient-background/pkg-final`이다. SHA256은 `adbcd6c840bb6aeeaf2b7dc6fa5072318ac886d2c58abdb9afbb1bd2733793e8`. 보존 old SDK SHA256은 `918c9c7dc584e4bdf28a8afa42fce062a077d944744d58bb4c37de74d559f697`. engine source/API/serializer는 이번 변경에서 수정하지 않았다.

재현 명령과 절대 경로는 `final-verification-commands.json`, 제품 freeze와 최종 source/doc/test 해시는 `production-freeze-v1.json` 및 `final-source-and-verification.json`에 있다. GUI·스크린샷·한컴 픽셀 일치·임의의 가져온 파일 전체·모든 문맥 조합은 검증하지 않았다. 설치·배포·SDK 원본 변경·파일 cleanup·commit/push도 수행하지 않았다.
