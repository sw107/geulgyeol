# 쪽 테두리 머리말·꼬리말 포함

PR134 `070441728747caab5b49017da9cb63937c7775f7` 위 `feat/page-border-header-footer`의 독립 기능이다. 기존 비활성 머리말 포함·꼬리말 포함을 연결한다. Worktree/TDD 스킬을 적용했고 지정 경로와 집중 검사 제한을 따른다. 설치·파일 삭제·GUI·배포·기존 native/atomic 실패 복구는 수행하지 않는다.

## 의미와 기준 영역

[한컴 공식 도움말](https://help.hancom.com/docs/ko-KR/mergedProjects/hoffice_hwp/topics/hancomoffice/hwp/format/pageborder/page_border%28border%29.htm)은 두 선택을 **쪽 기준에서만** 지정한다고 명시한다. 종이 기준은 종이 가장자리에서 안쪽으로, 쪽 기준은 본문 가장자리에서 바깥쪽으로 간격을 적용한다. [공식 HWP5 rev1.2 PDF](https://cdn.hancom.com/link/docs/%ED%95%9C%EA%B8%80%EB%AC%B8%EC%84%9C%ED%8C%8C%EC%9D%BC%ED%98%95%EC%8B%9D_5.0_revision1.2.pdf) 표130(PDF61쪽, 인쇄55쪽)의 bit1/bit2, [공식 OWPML 구현](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/Para/pageBorderFill.cpp)의 boolean `headerInside`/`footerInside`를 재사용한다. 기존 bit0·UI basis·render basis 분리 해석은 바꾸지 않는다.

`PageAreas`의 현재 실제 예약 사각형을 그대로 사용한다. 머리말 포함은 본문 위 경계를 header.top까지, 꼬리말 포함은 아래 경계를 footer.bottom까지 확장하고 기존 spacing/outset을 적용한다. 내용이 없는 머리말·꼬리말도 예약 영역을 포함한다. 현재 모델에서 body.top=margin_top+margin_header, header.top=margin_top이고 footer.bottom=page_height-margin_footer다. 이 엔진 좌표 계약은 한컴 앱과의 픽셀 동일성 주장이 아니다. PageDef/PageAreas, 내용 위치·줄바꿈·쪽수·캐럿은 바꾸지 않는다.

종이 기준에서는 두 checkbox를 비활성으로 표시하고 가져온 원래 flag를 유지한다. 새 `supportsHeaderFooterInclusion` capability가 없는 SDK도 비활성이다. 적용 직전 문서 세대, capability, 원래 basis와 flags를 다시 확인한다. 실제 flag 변경만 기존 snapshot route에 넣고 무편집 확인·취소·종류만 선택은 히스토리를 만들지 않는다.

## 배경·모양 보존

[공식 배경 도움말](https://help.hancom.com/hoffice/multi/ko_kr/hwp/format/pageborder/page_border%28background%29.htm)의 종이=전체 용지, 쪽=본문 영역, 테두리=테두리 안쪽을 따른다. 기존 BORDER 배경이 용지 전체로 떨어지던 경로를 실제 outline과 같은 helper로 연결했다. PAPER/PAGE 배경은 그대로다. 테두리와 배경 표시 범위는 독립이며 숨겨진 outline도 BORDER 배경의 기준 사각형을 계산할 수 있다.

Flag만 변경하면 기존 BorderFill ID와 brush 배열을 유지한다. 특히 BFID0에서 기준·간격·채울 영역과 포함 선택을 함께 바꿔도 기본 solid brush를 새로 만들지 않는다. 홀짝 종류·first-only·unknown tail·slot 보존과 BOTH의 명시적 모양 덮어쓰기 계약은 기존 PR130/134를 재사용한다. 별도 wire 속성을 추가하지 않는다.

## 집중 검증

UI/native 기대 검사를 먼저 실패시킨 뒤 구현했다. 서로 다른 머리말1200HU·꼬리말1800HU 예약치로 좌표를 확인하며, 비어 있거나 내용 있는 HF의 네 flag 조합, 세 fillArea와 두 basis, 실제 SVG, 본문·서식·PageDef·캐럿·쪽수 불변, 양형식 재열기, Snapshot Undo/Redo, BFID0 및 브러시 불변을 검사한다. UI는 실제 dialog/model/router와 SnapshotCommand/CommandHistory/Bridge 경로를 사용하며 DOM·서비스 경계는 adapter다. 물리 GUI/IME 검증을 의미하지 않는다.

최종 source-built 후보는 `.qa-artifacts/page-border-header-footer/pkg-v2`이며 WASM SHA256은 `634bdaaad3927d3018cb91c80133e7919c59a264c20e82a95092051eb77f7708`이다. 새 native 계약30회 재열기와 기존 first-only41회·parity30회가 통과했다. 집중 Node24/24(skip0)는 새 UI4개·실제 dialog/history/WASM1개와 기존19개(실제 gradient/WASM1개 포함)다. 별도 실제 WASM 정상 proof는40회 재열기·8 snapshot 왕복, BFID0 복합 선택 proof는8회 재열기를 통과했다. Node24개 모두가 실제 WASM 검사는 아니다.

본문·HF text paint·줄 정보·PageDef·캐럿·쪽수·브러시 보존 및 실제 SVG·양형식·Undo/Redo를 확인했다. PR134 SDK의 capability 부재와 PAPER fill 정상 SVG baseline을 비교했고, 종전 BORDER 전체용지 fallback 차이는 의도한 교정으로 구분했다. v1 정상 결과와 복합 BFID0 실패 근거는 별도로 보존한다.

빌드 전후972 Rust/Cargo 파일과 embedded blank2010.hwp1개가 동일하고 original SDK 및 PR134 SDK가 유지됐다. TypeScript와 diff whitespace 검사를 통과했다. Root의 별도 production UI 빌드도 이 v2 후보로264 modules/7 outputs를 통과했다(fresh output, `write:false`); 근거는 `.qa-artifacts/20261206-page-header-footer-build/proof.json`이다. 정확한 명령·manifest·독립 검토 결과는 `.qa-artifacts/page-border-header-footer/RESULT.md` 및 `aggregate.json`을 따른다. 이전 SDK capability 부재와 실제 새 후보 기능 실행 증거를 구분한다. 모든 편집기 기능이 완료됐다는 주장은 하지 않는다.
