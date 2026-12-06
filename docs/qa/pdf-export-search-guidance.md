# PDF 저장 안내 문구 정정

기준: `6e061db` (`fix/pdf-export-search-guidance`), 2026-12-06.

## 변경 전 근거와 범위

제품 변경 전에 확인한 근거:

- `rhwp-studio/src/ui/pdf-print-dialog.ts:42`는 브라우저 인쇄로 “검색 가능한 PDF”를 만든다고 단정한다.
- `rhwp-studio/src/command/commands/file.ts:642–664`의 PDF 저장 경로는 인쇄용 iframe을 준비한 뒤 `surface.window.print()`를 호출한다.
- `git show 6e061db:verification/mac-os-print-pdf/RESULT_KO.md`의 24–26행: 기존 Mac OS PDF는 시각적으로 본문과 쪽 배치를 보존했지만 PDFKit의 모든 페이지 텍스트 추출 결과는 빈 문자열이었다.
- `git show 6e061db:verification/mac-pdf-font-isolation/RESULT_KO.md`의 17–21행: TrueType 대조의 문자 목록은 보존됐지만 전체 읽기 순서가 불일치했다. 일부 한글 검색과 한 단어 복사는 확인됐으나 `PRINT_00` 정확 검색은 실패했고, 직접 `printToPDF`에도 문자 재배열이 남았다.

이 변경은 PDF 저장 대화상자의 요약 문구만 정정한다. 브라우저 인쇄로 PDF를 저장한다고 설명하고 저장 후 한글 검색·복사가 되는지 확인하도록 안내한다. PDF 생성 경로, 글꼴, SVG, 엔진, 문서 상태 처리에는 변경이 없다. 검색 가능한 텍스트나 읽기 순서 문제가 해결됐다고 주장하지 않는다.

## 확인

- `node --test desktop/tests/print-status.test.cjs desktop/tests/print-preview.test.cjs desktop/tests/print-surface-readiness.test.cjs`: 17개 통과, 실패 0개. 실행 전 테스트와 helper가 소스 읽기·VM·가상 창·타이머만 사용함을 확인했다. 기준 커밋에서도 이 테스트와 관련 helper·제품 모듈은 앞선 읽기 전용 점검의 `d67ca87`과 동일했다.
- `git diff --check`: 통과.

이 테스트는 인쇄 상태·창 수명·준비 동작의 기존 검증이며 PDF의 한글 검색·복사 성공 근거가 아니다. 새 문구를 그대로 비교하는 테스트는 추가하지 않았다. GUI, native 인쇄/PDF 저장, 실제 프린터, 앱 패키징 및 배포는 실행하지 않았다.
