# 미주 내용 번호 작게 — 선정과 지원 경계

2026-12-06, main `6e061db3bfc5df46e2764b3da345a5465a3b773f`에서 독립 `feat/endnote-small-number` 작업을 시작한다. 원격 출처는 `https://github.com/sw107/geulgyeol.git`이며 공유 checkout의 origin은 로컬 경로라 원격 조회/전송에 사용하지 않는다. 이 작업은 배포·GUI·설치·삭제·SDK 변경을 하지 않는다.

선정: 기존 미주 모양 창에 보통/작게 선택이 있지만 작게는 비활성이며 설정을 읽거나 적용하지 않는다. 같은 기능을 가진 다른 UI는 없었다. 기존 native getter/apply는 `numberCodeSuperscript`를 읽고 쓰며 HWP attr bit12와 HWPX `autoNumFormat supscript`로 저장한다. 기존 preserved WASM에서 false→true→false, 두 형식 재열기 6회와 snapshot 복원은 값을 보존하지만 SVG가 전부 같았다. 증거는 작업 루트 `.qa-artifacts/endnote-small-capability/proof.json`에 있다.

미주 번호는 `renderer/typeset.rs`의 `format_endnote_marker_text`와 `prepend_endnote_marker_text`가 렌더 전용 가상 문단 앞에 붙인다. 본문 참조 위첨자 및 각주 영역의 번호와 별도 경로다. 이 기능은 원본 미주 첫 문단에 붙는 정확한 번호 prefix만 기존 superscript 렌더 스타일(글꼴 크기0.7배, 기준선0.3em 상승)로 투영한다. 실제 모델 텍스트·글자모양·본문 참조 표시·각주는 바꾸지 않는다. prefix 뒤에 renderer가 붙이는 공백은 범위에서 제외하고, prefix/suffix의 공백·탭 및 Unicode 문자 수를 임의 숫자 정규식으로 추정하지 않는다.

최소 검증은 synthetic 문서에서 번호 범위·미주 본문/본문 참조/실제 스타일 불변, false 원래 SVG 복원, snapshot undo/redo, HWP/HWPX 재열기와 렌더 표시, UI 읽기/쓰기/무변경/편집 제한 라우팅이다. 테스트를 먼저 실패시킨 뒤 구현한다. 전체 Rust 검사와 기존 차단 입력 복구는 수행하지 않는다. 기존 toolchain을 직접 지정하고 Cargo cache는 작업 산출물에 APFS clone한 사본, native/WASM target 및 생성 SDK는 독립 산출물 디렉터리에 둔다. 기존 toolchain/cache/SDK는 변경하지 않는다.

## 구현과 결과

- 렌더 전용 `endnote_number` 모듈은 원본 구역/컨트롤과 기존 번호 formatter를 사용해 미주 첫 가상 문단의 번호 범위만 변경한다. `Paragraph.apply_char_shape_range`의 문자→UTF16 매핑을 사용하며, 원본 텍스트/char_offsets/스타일 정의를 변경하지 않는다. 복사본에 추가한 임시 스타일 ID는 최종 TextRun 메타데이터에서 원본 ID로 되돌린다. 본문 참조 위첨자와 각주 경로는 변경하지 않았다.
- getter에 `numberCodeSuperscriptRenderingSupported` capability를 추가했다. UI는 이 값이 true일 때만 보통/작게 편집을 활성화한다. 이전 엔진은 설정을 저장해도 렌더하지 않으므로 UI만 새 버전인 조합에서는 계속 비활성으로 유지하고 기존 설정값을 보존한다. 새 값의 읽기/적용과 기존 snapshot/no-op 라우팅을 연결했다.
- 테스트 우선 native 계약은 기존 코드에서 번호의 superscript가 false라는 assertion으로 실패했다. 별도 스타일 ID 검사를 추가해 임시 ID가 공개 메타데이터에 새는 실패도 확인한 뒤 수정했다. UI는 최초 6개 중 5개가 실패했고, capability 경계 사례를 추가한 최종 7개가 모두 통과했다.
- `cargo run --offline --locked --manifest-path engine/Cargo.toml --example endnote_small_number_check`: **최종 성공**. 합성 문서에서 HWP/HWPX 재열기 12회, snapshot undo/redo, 보통 복원 시 정확한 SVG 일치, 원본 텍스트/UTF16/스타일 정의와 본문 참조 모양 불변, 공개 style ID 유효성을 확인했다. CJK 앞/뒤 장식·탭·공백·Roman/동그라미 번호, emoji 본문, 긴 Unicode 미주 400반복의 줄/쪽 fragment 누락·중복 없음, 두 구역의 true/false 혼합과 문서 끝/구역 끝 배치를 포함한다.
- 독립 검토에서 미주 본문 검증용 글리프가 본문에도 있다는 모호성을 찾아 미주에만 있는 소문자 `n`으로 바꾼 뒤 다시 통과했다. 실제 SVG 번호 크기 12→8.4px, baseline 174.846666…→171.246666…이며 미주 본문 `n`은 12px/baseline 174.846666…를 유지했다. 기존 공통 superscript 규칙인 0.7배/0.3em 상승을 실제 미주 경로에서 검증했다.
- 최종 WASM release 빌드와 기존 wasm-bindgen 0.2.127이 통과했다. 새 WASM SHA-256은 `b24a92a6a8d787c9023d00eef295b62705aa6d8f9adb24f750fa22839e3ecd2d`이다. SDK 소스나 기존 생성물을 교체하지 않고 작업 산출물에 별도 생성했다.
- 새 WASM에서 보존된 이전 엔진 `918c9c7d…`의 false SVG와 **문자열 전체가 정확히 일치**했다. 두 형식 재열기 4회와 snapshot 복원, 렌더 전후 HWP 바이트 불변, 새/이전 엔진 capability를 확인했다. 실제 paint layer에서도 번호 `1)`만 superscript이며 미주 본문은 일반 스타일임을 확인했다. proof는 작업 루트 `.qa-artifacts/endnote-small-number/wasm-proof.json`에 있다.
- `node --test desktop/tests/endnote-small-number.test.cjs`: **7 pass / 0 fail / 0 skip**. 생산 UI/공용 router를 VM에서 실행해 활성화, 기존 값 읽기, 작은 번호↔보통, no-op, 편집 제한/거절, fallback과 이전 엔진 보존을 확인했다. DOM·물리 키보드·앱 history 명령 자체의 GUI 검사는 아니다.
- 전체 Studio TypeScript 검사와 새 WASM을 참조한 제품 Vite UI 빌드, `git diff --check`가 통과했다. 기존 CanvasKit fs/path 브라우저 외부화 안내가 출력됐으며 빌드 오류는 없었다.

## 재현과 남은 경계

위 cargo 명령은 기존 1.93.1 compiler를 `RUSTC`로 직접 지정하고 `RUSTUP_AUTO_INSTALL=0`, 복제한 `CARGO_HOME`, 독립 `CARGO_TARGET_DIR`, debug0/incremental0/jobs2로 실행했다. 최초 sparse manifest는 필수 tracked example이 없어 파싱되지 않았으며 examples 소스만 추가로 materialize했다. 사용자/외부 fixture나 보류된 실패 입력을 복구하지 않았다. 전체 Rust tests와 새로운 패키징/설치/앱 실행은 하지 않았다.

결과는 이 기능의 소스·집중 자동 검증이다. 실제 Electron 미주 모양 창/앱 undo 명령·물리 IME·native 저장 대화상자·한컴 독립 호환성을 검증한 결과는 아니다. 기존 사용자 중단 GUI 및 native/atomic-field-fill/실패 입력 복구, PR96 권리 보류를 유지한다. 현재 변경은 독립 후보이며 main 병합·push·배포하지 않았다. 로컬 `pkg`/`node_modules` 링크와 빌드 산출물은 소스 변경에 포함하지 않는다.
