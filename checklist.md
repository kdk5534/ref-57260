# Ref. 57260 3D 시계 — 진행 체크리스트

## 1단계: 스캐폴드
- [x] package.json / tsconfig / vite 설정
- [x] index.html + main.ts + scene.ts (기본 씬)
- [x] checklist.md / context-notes.md
- [x] npm install + dev 서버 렌더 확인
- [x] git init + 첫 커밋

## 2단계: 코어 엔진 (opus 위임)
- [x] core/timezone.ts — IANA 시간대 벽시계 변환 헬퍼 (추가 모듈)
- [x] core/timeEngine.ts — 시간 상태, 배속, 파워리저브 모델
- [x] core/astronomy.ts — 항성시, 시간 방정식, 태양 황경, 일출/일몰, 월령
- [x] core/gregorian.ts — 퍼페추얼 캘린더, ISO 8601
- [x] core/hebrew.ts — Intl 히브리력 + 골든 넘버/윤달
- [x] core/striking.ts — 소네리/리피터/알람 상태 머신
- [x] core/chronograph.ts — 더블 역행 라트라팡트 상태 머신
- [x] core/cities.ts, core/stars.ts — 데이터 테이블
- [x] vitest 테스트 통과 (7파일 111케이스)

## 3단계: 지오메트리 (fable 직접)
- [x] geometry/involuteGear.ts — 인벌류트 치형 기어
- [x] geometry/mainspring.ts — 감김도 파라메트릭 태엽
- [x] geometry/tourbillon.ts — 3축 아미러리 케이지 + 구면 헤어스프링
- [x] geometry/escapement.ts — 스위스 레버 탈진기
- [x] geometry/parts.ts — 배럴/브릿지/보석/나사/해머/공/컬럼휠/바늘
- [x] geometry/hands.ts — 바늘 5종 스타일
- [x] scene/materials.ts — 공용 PBR 재질 + RoomEnvironment 환경 조명
- [x] dev/showcase.ts — 부품 쇼케이스 검증 씬 (?showcase)

## 4단계: 무브먼트 조립 (opus 위임)
- [x] movement/assembly.ts — 부품 배치·조립 + 분해 뷰 메타데이터 (parts 41개)
- [x] movement/kinematics.ts — 기어비 체인, 캘린더 휠, 해머 구동
- [x] main.ts 기본 진입 = 조립된 시계 + window.__watch 디버그 노출
- [x] 브라우저 렌더 확인 (콘솔 에러 없음, 드로우콜 약 153)

## 5단계: 다이얼 (sonnet 위임)
- [x] dials/dialTextures.ts — CanvasTexture 문자판
- [x] dials/frontDial.ts — 앞면 (레귤레이터/히브리력/크로노/모드표시)
- [x] dials/backDial.ts — 뒷면 (별자리/그레고리력/ISO/일출일몰/투르비용 개구부)
- [x] appState.ts 신설 + main.ts 배선 (AppState, 다이얼 2개, onFrame 갱신)
- [x] 57개 표시 전부 코어 엔진 값 바인딩
- [x] tsc/build/vitest(111) 통과, Chrome MCP 스크린샷 검증(콘솔 에러 0)

## 6단계: 인터랙션/UI (sonnet 위임)
- [x] interaction/viewModes.ts — 뷰 프리셋, X-ray, 분해 뷰
- [x] interaction/picking.ts — 부품 선택 + 한국어 라벨
- [x] interaction/crown.ts — 와인딩/세팅 (태엽 조임 연동)
- [x] ui/panel.ts — 한국어 컨트롤 패널

## 7단계: 오디오 (sonnet 위임)
- [x] audio/westminster.ts — 5음 공 합성 + 해머 동기화 (기존 구현, 6/7단계에서 wiring만 신설)
- [x] 그랑/쁘띠 소네리, 미닛 리피터, 알람 사운드 — striking/wiring.ts로 배선

## 8단계: 폴리시 + 최종 검증
- [x] 재질/조명 품질 (노출 0.95, 환경광 0.75로 금속 대비 강화)
- [x] 성능 (나사/보석 InstancedMesh 3개, 드로우콜 ~153)
- [x] README.md
- [x] 57개 표시 전수 대조 (5단계 브라우저 검증 + 뒷면 실측값 대조: 서울 7/25 일출 05:30·낮 14h17m·W30·2026)
- [x] 투르비용 프리셋 뒷면 접근으로 수정 (개구부가 뒷면에 있음)
- [x] 최종 빌드 + 테스트 111개 + 브라우저 스크린샷 검증 (콘솔 에러 0)
