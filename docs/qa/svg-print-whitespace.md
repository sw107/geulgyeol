# Print SVG 원문 공백 보존

기준 main `6e061db3bfc5df46e2764b3da345a5465a3b773f`, branch `fix/svg-print-whitespace`. 구현 전 선정·범위는 작업 루트 `.qa-artifacts/svg-print-whitespace/SCOPE.md`에 먼저 기록했다. glow 작업자와 image/text 함수 경계도 조율했다.

기존 Print SVG는 `PRINT_00 한글 미리보기 ABC 123 é`의 공백 5개를 모두 생략했다. 이 변경은 **Print 프로필의 일반 text serializer에서 ASCII 공백·탭을 생략하던 문제만** 수정한다. PDF 검색·복사·읽기 순서나 Mac Quartz 문제 해결을 뜻하지 않는다.

## 구현과 표시 계약

- `renderPageSvgWithProfile(page, 'print')`가 사용하는 `SvgLayerRenderer`는 기존대로 `SvgRenderer.profile`을 전달한다. `Print`의 원본 text pass에만 실제 공백/탭 text 노드를 보존한다. legacy `renderPageSvg`, Screen, HighQuality, FastPreview는 기존 생략 정책을 유지한다.
- 새 공백 노드에 `xml:space="preserve"`를 넣고 기존 cluster의 명시적 좌표/ratio transform을 사용한다. 양수 layout advance는 `textLength`와 기존 길이 맞춤 규칙으로 기록한다. 탭을 SVG tab-stop 구현에 맡기지 않는다. 비공백 glyph, 밑줄/장식, PUA·middle-dot 및 control-code 경로는 변경하지 않는다.
- 기존 shadow pass는 공백·탭 생략을 유지해 새 공백이 두 번 생기지 않는다. 기존 비공백 shadow text는 그대로이며, 전체 shadow SVG의 모든 text를 연결한 값이 원문과 같다고 주장하지 않는다. 숨겨진 text layer나 grouped-text 구조를 추가하지 않았다.

[SVG1.1의 공백 규칙](https://www.w3.org/TR/SVG11/text.html#WhiteSpace)과 [SVG2의 호환 규칙](https://www.w3.org/TR/SVG2/text.html#WhiteSpace)은 XML/DOM 문자와 이후 SVG 표시 처리를 구분한다. `xml:space=preserve`는 앞뒤/연속 공백을 보존하지만 탭은 표시 단계에서 공백으로 바뀐다. 이 변경은 원문 탭 자체와 engine 위치·advance를 각각 기록한다. SVG2는 새 콘텐츠에 CSS `white-space`를 권장하며, 이번 변경은 기존 serializer의 SVG1.1 호환 방식으로 한정했다. 실제 viewer의 픽셀·선택 영역·PDF 텍스트를 검사한 결과는 아니다.

## 집중 테스트

기존 설치 도구 Rust 1.93.1 및 wasm-bindgen 0.2.127을 사용했다. 기존 Cargo cache/target은 APFS clone으로 별도 artifact 경로에 복사했고, 독립 `CARGO_HOME`/`CARGO_TARGET_DIR`, `--offline --locked`, jobs=2, incremental/debug-info 비활성 조건으로만 빌드했다. 도구·dependency를 설치하거나 원래 SDK를 교체하지 않았다.

```sh
cargo test --offline --locked --manifest-path engine/Cargo.toml -p rhwp --lib print_whitespace_
cargo test --offline --locked --manifest-path engine/Cargo.toml -p rhwp --lib svg::tests::test_svg_draw_text
cargo test --offline --locked --manifest-path engine/Cargo.toml -p rhwp --lib svg::tests::test_svg_text_
```

- 구현 전 새 테스트: **3 실패 / 1 통과**. 원문 `A B`가 `AB`가 되고 space/tab 노드가 사라지는 실패를 확인했다(`native-red.txt`).
- 최종 새 serializer 검사 **4/4**: 일반/연속/앞뒤/공백만 있는 text, 탭, Unicode/Jamo/combining cluster, ratio별 명시적 위치와 advance/밑줄, 원본과 shadow의 공백 수, 다른 프로필 및 PUA·middle-dot를 포함한 비공백 출력의 byte 동일성. 결과 `native-final-four.txt`.
- 관련 기존 text 검사 **6/6**, 위치/ratio/장식 검사 **4/4** 통과. 전체 Rust 회귀는 실행하지 않았다. 소스 파일 전체를 재format하지 않았다.

## 실제 source candidate WASM/XML 검사

```sh
cargo build --offline --locked --manifest-path engine/Cargo.toml -p rhwp --lib --target wasm32-unknown-unknown
wasm-bindgen --target web --out-name rhwp --out-dir FRESH_PKG TARGET/wasm32-unknown-unknown/debug/rhwp.wasm
node scripts/check-print-svg-whitespace.mjs FRESH_PKG FRESH_OUTPUT_DIRECTORY
```

새 source 후보 WASM SHA256: `1d1b751922119de58173f78341b25696eea7dcddcbc147aa9dc69fff112269f5`. 기존 재사용 SDK와 별도 artifact 디렉터리에 생성한 후보이며 앱이나 배포 SDK에 반영하지 않았다. 소스·bindings·도구 식별자는 `.qa-artifacts/svg-print-whitespace/source-and-verification.json`에 보존한다.

최종 **9/9**: 원래 5공백, 앞뒤/연속 공백, 탭, Unicode, 공백만 있는 문단, 125%/75% ratio, shadow, control-code 설정 사례. 실제 Print layer profile을 확인하고 Python 표준 XML parser로 생성 SVG를 읽었다. 원본 pass text가 입력과 정확히 같고, 새 공백의 좌표/advance가 실제 layer cluster 값과 일치했다. shadow 사례는 원본 색 pass를 구분하고 공백은 한 번만 센다. 편집 부호가 다른 사례에서는 Print의 부호 설정 on/off를 비교했다. 다른 사례는 Screen과 Print의 비공백 노드 속성이 동일함을 확인했다.

전후 HWP export SHA·전체 text·event log·쪽수를 보존했다. 다른 3개 explicit 프로필에는 새 공백 노드/속성이 없었다. 결과와 합성 SVG는 `runtime-reviewed/proof.json`에 보존한다. browser DOM, GUI, native app/PDF 또는 픽셀 검사는 실행하지 않았다.

초기 bindgen 완료 전 package metadata 쓰기 순서 때문에 새 artifact package의 `package.json` 생성이 한 번 실패했다. bindgen 완료 확인 후 새 package에만 metadata를 작성했다. 첫 성공 실행의 module-type 추론 경고도 보존했고, metadata와 control-case 비교를 정리한 최종 실행은 stderr 없이 통과했다. 원본 SDK에는 쓰지 않았다.

이 변경은 PDF 기능 완료가 아니라 upstream Print SVG의 공백 손실 수정이다. 다음 PDF 단계에서 실제 출력의 정확 검색·공백·전체 줄 복사·읽기 순서를 별도로 검증해야 한다. PR96 자료, 보류 GUI 경로, 새 도구 설치, 파일 삭제, packaging·배포·commit/push는 사용하지 않았다.
