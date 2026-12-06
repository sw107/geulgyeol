# 수식 바깥 여백

## 선정과 범위 (구현 전)

main `6e061db3bfc5df46e2764b3da345a5465a3b773f`의 수식 속성 → 여백/캡션 탭은 네 바깥 여백을 읽기 전용으로 표시한다. 기존 공통 모델/두 저장 형식에는 여백이 있지만 인라인 폭과 배치에서 여백을 사용하지 않고, 일반 수식 setter는 여백만 바꿔도 고유 크기를 재계산한다. 따라서 저장만 하는 UI를 열지 않고 전용 부분 setter와 실제 인라인 배치를 함께 검증한다.

이번 범위는 편집 가능한 일반 본문의 글자처럼 취급되는 수식이다. 네 값은 mm로 표시하고 HWPUNIT(1/7200 inch) 정수로 저장한다. 새 입력은 0..32767 HWPUNIT으로 제한하며 기존 음수 값/잠긴 개체, 표/중첩/캡션/각주·미주/머리말·꼬리말/글상자/양식/IME 문맥은 저술 대상에서 제외한다. 글꼴·크기·내용 등 기존 편집은 별도 기능으로 유지한다. 기존 엔진에 새 계약이 없으면 여백을 읽기 전용으로 둔다.

## 검증 계획

먼저 네 값/다른 속성 보존과 유효성 거절을 native focused test로 실패시킨다. 실제 후보 WASM으로 수식 및 앞뒤 본문 텍스트·캐럿·줄 높이·다음 문단 배치, snapshot 복원, HWP/HWPX 재열기를 확인한다. UI 경계 테스트는 실제 TypeScript 로직을 VM DOM에서 실행하여 반올림된 무편집 확인·취소·잘못된 입력·오래된 capability·라이브 문맥 거절을 확인한다. 기존 종속성을 읽기만 하며 설치/GUI/배포/긴 전체 Rust 회귀는 실행하지 않는다.

## 결과

최종 후보는 `.qa-artifacts/equation-outer-margins/pkg-final-verified`이며 WASM SHA-256은 `499e1c5ad05742ffed92770bbb5db5888e5057a57ff3c36464358f1e044f57a7`이다. 이 디렉터리는 기존 SDK와 별도로 생성했으며 초기 후보/실패 로그를 덮어쓰지 않았다.

- focused native `cargo test --offline --locked --manifest-path engine/Cargo.toml -p rhwp --lib equation_outer_margins`: **7/7**, 0 실패 (`native-final-verified.txt`). 유효성/무편집, 크기 보존, 큰 수치 중간 계산, 잘못된 wire 값, 여러 줄·복수 수식, 상하 여백이 반대인 개체의 상승/하강 결합, 셀·미주·표 캡션의 여백4/글리프 x/y를 포함한 양 형식 재열기 검증.
- 전용 Node UI/WASM: **11/11**, 0 실패·skip (`node-final-11.txt`). `GEULGYEOL_QA_ENGINE_DIR`는 최종 후보, `GEULGYEOL_QA_OLD_ENGINE_DIR`는 보존된 `plain-paste/pkg`를 지정해 `node --test desktop/tests/equation-outer-margins.test.cjs desktop/tests/equation-outer-margins-wasm.test.cjs`를 실행했다.
- 관련 기존 equation-target 4건 + cell-equations 1건: **5/5**, 0 실패·skip (`related-routing-cell-5.txt`). 기존 셀 수식의 독립 대상/이웃·본문 보존·history·양 형식 재열기 경로를 새 후보에서 실행했다.
- `./rhwp-studio/node_modules/.bin/tsc -p rhwp-studio --pretty false` 및 `git diff --check`: exit 0. Node의 기존 `stripTypeScriptTypes` 실험 기능 경고는 남는다.
- 실제 WASM에서 폭2000/높이1600 HWPUNIT 수식에 좌300/우600/상900/하1200을 적용하면 96dpi 기준 글리프 x+4/y+12px, 뒤 본문·뒤 캐럿 x+12px, 줄 높이·다음 문단 y+28px였다. 앞 개체 캐럿 x는 그대로이고 본문 기준선과 글리프의 원래 관계를 유지한다. 본문/글자모양/수식 내용·크기·기준선과 snapshot 복원, root HWP/HWPX 재열기가 통과했다. 문단 끝 수식도 별도로 확인했다. `final-positive-probe.json`에는 최종 후보의 SVG와 좌표가 있다.
- 이번에 시험한 일반 크기(폭2000/높이1600 HWPUNIT)의 여백0 fixture는 보존 SDK와 새 후보의 SVG·본문 배치·캐럿이 정확히 같았다. 모든 가능한 저장 크기에 대한 동일성 주장은 아니다. 새 capability가 없는 SDK 또는 메서드/flag가 불일치하는 실제 문서 인스턴스는 저술 거절 경로를 확인했다.
- `final-source-and-verification-v4.json`은 base HEAD, 빌드 전/후 소스 일치, 후보·보존 SDK·결과 로그의 해시를 기록한다. GUI 실측은 수행하지 않았다. Root의 별도 실제 후보 production UI 빌드도 263 modules/7 outputs로 통과했으며 `.qa-artifacts/20261206-equation-margins-build/proof.json`에 기록되어 있다. 해당 산출 WASM 해시는 위 최종 후보와 같고 SDK 변경·GUI·배포는 없다. CanvasKit의 기존 fs/path browser externalization 경고만 남았다.

## 구현 계약과 의도된 배치 변화

- `setEquationOuterMargins(sec, para, ci, partialJSON)`은 네 여백 키만 받는다. 정수 0..32767 이외의 null/문자열/boolean/소수/음수/초과 값과 알 수 없는 키를 변경 전에 거절한다. 원래 값과 같으면 재조판하지 않는다. 폭·높이·스크립트·글자 모양을 자동 계산하는 기존 setter와 분리했다.
- getter의 `canEditOuterMargins`와 실제 새 메서드의 존재를 모두 확인한다. 일반 편집 모드·쓰기 가능·선택된 단일 본문 수식·문서 세대/개체 ID를 확인하고 Confirm에서도 다시 확인한다. 자식 문맥과 IME/필드/양식에서는 네 입력을 비활성으로 둔다.
- mm의 초기 표시 문자열을 보존한다. 13 HWPUNIT→0.05 mm, 1050 HWPUNIT→11pt처럼 반올림되어 보여도 건드리지 않은 값은 setter에 보내지 않는다. 명시적으로 바꾼 기존 글꼴·색·크기·기준선과 여백은 같은 snapshot 작업에 들어간다.
- 공통 저장 계약은 기존 `CommonObjAttr.margin`을 사용한다. HWP 공통 헤더의 좌/우/상/하 signed 16bit 위치는 `model/shape.rs::common_obj_offsets`의 24..32바이트이며, HWPX는 기존 `hp:outMargin` 파서/수식 writer를 그대로 쓴다. Rust 저장 형식이나 SDK 원본을 변경하지 않았다.
- 저술 범위와 별개로 기존의 유효한 인라인 수식 여백도 공통 배치에서 반영한다. 전체 자리는 `왼쪽+수식 폭+오른쪽`, 상승 높이는 `위+수식 높이×기준선%`, 하강 높이는 `수식 높이−(수식 높이×기준선%)+아래`다. 한 줄에 있는 여러 개체의 상승/하강 최댓값을 따로 결합한다. 수식 잉크/선택 상자는 원래 크기이고 캐럿은 전체 자리의 양 끝을 사용한다.
- **기존 새 수식의 기본 좌우 56 HWPUNIT도 이제 반영되어 전체 advance가 112 HWPUNIT(96dpi에서 약 1.49px) 늘어난다.** 이는 저장된 표준 여백을 반영하는 의도된 배치 수정이다. 본문뿐 아니라 같은 소비자를 쓰는 셀·미주·표 캡션의 가져온 여백에도 적용된다. 이들 문맥의 여백 저술은 계속 비활성이다.
- 음수 여백, LINE 모드 수식, 0/표현 범위 밖 크기, 기준선 0/100 초과 등의 입증되지 않은 wire 값은 정규화하지 않고 기존 배치 경로를 유지한다. 잠긴 수식은 저술만 거절하며 원래 화면 표시는 유지한다. 큰 유효 높이의 % 중간 계산은 여백이 0인 경우에도 i64를 사용한다. 예를 들어 높이30,000,000/기준선100%는 기존 i32 포화 중간 계산의21,474,836이 아니라30,000,000을 사용한다. 이 비정상적으로 큰 저장 기하에서는 여백0이라도 기존 배치와 달라질 수 있으며, 일반 크기 fixture의 동일성 주장과 구분한다.

## 검증 범위와 제한

전용 UI 테스트는 TypeScript를 실제 실행하는 Node VM 경계 테스트이며 GUI 사용성/OS 포커스의 실측은 아니다. WASM 테스트는 실제 엔진과 메모리 안에서 만든 문서를 사용한다. 실제 사용자 파일이나 한컴 앱과의 픽셀 일치, 인쇄·PDF, 전 범위 회귀를 주장하지 않는다. 셀·미주·캡션의 양수 여백 증거는 저장된 여백의 표시/저장 검증이며 해당 문맥의 저술을 허용한다는 뜻이 아니다. 각주 전용 합성 수식은 기존 소비자에서도 Equation paint를 만들지 않아 노트 증거는 지원되는 deferred 미주로 한정했다. 기존 각주 수식 paint 문제는 이번 범위에서 고치지 않았다.
