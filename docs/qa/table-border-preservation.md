# 표 border-only 요청의 셀별 서식 보존

PR132 `e4083d02494168681791794352087a762b71fb57` 기준이다. 기존 `setTableProperties`는 테두리만 요청해도 표 BF로 만든 하나의 BFID를 모든 셀에 대입했다. 서로 다른 셀 배경·무늬·그러데이션·이미지·대각선이 표 서식으로 바뀌었다. 이번에는 각 소유자의 원본 BF를 복제해 **명시한 방향의 선만** 바꾸고, 나머지 필드를 유지한다.

새 UI 옵션·SDK API·query capability는 추가하지 않았다. PR142의 비활성 범위와 guard, 셀 다중 적용 및 asOne 렌더러도 변경하지 않았다. 사용자 중단 지시에 따라 이 유한 수정·검증·문서까지만 마감한다.

## 정확한 요청 경계

- `borderLeft/Right/Top/Bottom` 중 어느 방향이든 top-level object로 명시하면 새 border-only 경로를 사용할 수 있다. Right/Top/Bottom 단독 요청도 처리한다. 방향 object 내부의 누락 멤버·수치 cast는 기존 parser 계약을 따른다.
- `fillType/fillColor/patternColor/patternType/gradient`, diagonal/center 관련 키, 명시 `borderFillId` 등의 brush 요청이 있으면 기존 full-apply 경로를 유지한다. `fillAlpha/threeD`도 새 per-owner 경로 밖이다. 전역 JSON parser·공유 import helper·효과 우선순위를 재해석하지 않았다.
- 명시 fill+border, diagonal+border 및 BFID reference+border는 기존 공통 BF 적용 의미다. BFID 단독은 종전처럼 trigger가 아니다. 실제 보존 SDK의 여섯 baseline 요청을 `baseline-contract.json`에 기록했고 새 WASM과도 비교했다.
- 독립 geometry 요청은 원래 동작을 따른다. 새 border-only의 원본 참조 검사는 geometry/DocInfo 변경 전에 끝낸다. 없는 양수 BFID를 추측해 대체하지 않는다.

## 소유권과 원본 데이터

표 BF와 각 cell own BF를 개별 처리한다. own0은 table fill을 복사할 대상이 아니라 **고유 paint 없음**이다. 표 underlay를 유지하고 요청하지 않은 선은 없음으로 둔다. 양수 BF의 명시 None도 별도 소유 값으로 보존한다. canonical None 요청이 own0과 같으면 새 BF를 만들지 않는다. zone ID와 영역은 그대로다.

공유 `create_border_fill_from_json`/`border_fills_equal`은 이 경로에서 사용하지 않는다. 새 경로의 정확한 비교는 전체 Fill(무늬·gradient/image payload·alpha), attr/three_d, diagonal/center와 raw bytes를 포함한다. 같은 요청을 반복하면 기존 소유 ID·서식 개수를 유지한다. 요청한 여러 방향은 모두 적용하므로, caller가 네 방향을 모두 보내면 네 방향 모두 명시 요청이다.

유효한 HWP raw 레코드는 attr 뒤의 방향별6바이트(type/width/COLORREF)만 수정하고 다른 바이트를 유지한다. 기존 `record_raw_permitted`를 통과한 원본만 raw patch에 사용한다. stale raw는 버리고 현재 모델로 재생성한다. raw가 있지만 provenance가 유효하지 않은 dedupe 후보는 재사용하지 않는다. 새로 만든 레코드에만 정확한 seal을 추가하며, 다른 레코드의 seal을 갱신하거나 전역 gate를 완화하지 않는다.

## 검증과 증거

작업 루트 `.qa-artifacts/table-border-preservation/`에 로그·fixture·명령·해시가 있다.

- Native 최초 red: `native-red.log`, 확장한 기존 여섯 계약 red: `native-six-red.log`(1pass/5fail). raw-bearing 무효 seal 후보 재사용은 `native-dedupe-seal-red.log`에 별도 재현했다(5pass/1fail).
- Native 최종 **6/6 pass**, `native-six-fixtures-final.log`. 다른3931개는 filter로 실행하지 않았다. 혼합 무늬/gradient/image/alpha/three_d 모델, 명시하지 않은 선, own0/None/underlay/zone, 반복 no-op, mixed/reference 호환, HWP opaque tail 및 stale/collision seal, 실제 SVG·양형식·snapshot을 검사했다.
- Source-WASM 최종 **3/3 pass, fail0/skip0**, `wasm-three-first.log`. HWP/HWPX 입력에서 실제 임베디드 PNG·pattern/radial gradient를 포함한 owner별 exported XML과 public 값을 비교했다. 실제 SVG 차이, 텍스트·다른 선·이미지 resource 보존, 양형식 재열기, 반복 적용, snapshot restore/재적용을 확인했다. 빈/geometry 요청과 명시 mixed/reference 요청은 보존 baseline WASM과 같았다.
- `wasm-red.log`는 최초 control0 주소 오류, `wasm-border-red.log`는 합성 HWP BinData descriptor fixture 오류다. 기능 red로 전용하지 않았다. Native fixture가 출력한 실제 주소(section0/paragraph0/control2)를 사용하고, HWP image 입력을 public HWPX parser→HWP export로 정규화한 후 `wasm-border-red-normalized.log`에서 기존 SDK의 실제 fill/pattern/diagonal 손실을 재현했다. 초기 실패 기록도 보존했다.
- 독립 검토자 `full_feature_inventory`가 후보에서 동일 Node **3/3**을 실행했고 전후 source/candidate/fixture 해시 불변을 확인했다. native를 별도로 재실행하거나 검사 범위를 늘리지 않았다. 리뷰 증거는 `.qa-artifacts/table-border-preservation-review/`다.

후보는 `.qa-artifacts/table-border-preservation/pkg-candidate`, WASM SHA256 `5de10d6dce5000b30cb930413da5e11caf5904f7dde0f057447b1cc17b469423`이다. 보존 baseline은 `.qa-artifacts/cell-gradient-background/pkg-final`, SHA256 `adbcd6c840bb6aeeaf2b7dc6fa5072318ac886d2c58abdb9afbb1bd2733793e8`이다. 기존 read-only Rust1.93.1/wasm-bindgen0.2.127과 별도 복제한 offline cache/target만 사용했다. 상세 명령은 `run-native.sh`, `build-wasm.sh`, 최종 해시는 `final-source-and-verification.json`, stage 목록은 `STAGE-FILES.txt`다.

## 한계와 남긴 범위

불투명 HWP 부가 바이트 보존은 유효한 원본의 **HWP→HWP**에서 확인했다. 임의 HWP opaque bytes가 HWPX에 표현된다고 주장하지 않는다. 양형식 검사는 각 형식의 미편집 baseline에 대한 보존이다. 기존 변환의 image alpha 등의 정규화나 미확정 효과 우선순위를 이번 수정에서 고치거나 새로 규정하지 않았다. three_d의 전체 모델 보존은 native에서 확인했으며 모든 형식·조합의 표현 일치로 확대하지 않는다.

Snapshot 검사는 실제 DocumentCore/WASM의 저장·복원이며, 앱의 키보드 Ctrl+Z/history UI를 실행한 것이 아니다. GUI·한컴 픽셀 비교·모든 가져온 파일/문맥 조합·broad Rust suite·새 UI build를 수행하지 않았다. 기존 UI와 API signature가 같아 TypeScript 변경도 없다. 원본 SDK/cache/checkout·기존 증거를 수정하거나 설치·삭제·배포·병합·commit/push하지 않았다. PR142의 guard 완화 및 전체 목표의 추가 개발·통합은 범위 밖이며 여기서 멈춘다.
