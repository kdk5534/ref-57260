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

---

# 확장: 전 컴플리케이션 기계 기구화 (계획: ~/.claude/plans/mossy-sparking-codd.md)

목표: 57개 표시 전부를 캠·랙·스네일·휠 실물 기구로 구동, 기능 부품 600~900개, 단면 뷰, 품질 프리셋. 기구 미구현 표시는 digital 태그로 흐림 처리.

## P0: 성능·기반 정리 (sonnet 위임)
- [x] createCrown 널링 22메시 → mergeGeometries 1메시
- [x] panel.update() 문자열 캐시 + 10Hz 스로틀
- [x] 다이얼 JSON.stringify 키 비교 → 필드별 원시값 비교
- [x] dt 클램프 min(dt, 0.1) + visibilitychange에서 delta 1회 폐기
- [x] resize 시 pixelRatio 재적용
- [x] PartEntry에 groupId(A~I 기구 그룹) 필드 추가
- [x] 기존 테스트 111개 + 빌드 통과

## P1: MechanismGraph 코어 (opus 위임)
- [x] src/movement/graph/ 노드 7종 (Source/Gear/CamFollower/SnailRack/Jumper/Differential/StateLever)
- [x] 기존 트레인 9기어 무손실 이관 + 주기 자동 산출 (13h 하드코딩 대체)
- [x] 회귀 게이트: 임의 시각 1000개 전 기어 각도 오차 <1e-9

## P2: 모션 웍스 + 키리스 웍스 (opus→sonnet)
- [x] 캐논 피니언(10)/미닛 휠(30)+피니언(8)/아워 휠(32) = 12:1, 모듈 0.5, MechanismGraph 배선
- [x] 레귤레이터 분침·시침을 모션 웍스 출력으로 전환 (첫 digital→mechanical)
- [x] 키리스 웍스 11부품 (스템·와인딩 피니언·클러치·요크·요크 스프링·세팅 레버·세팅 휠 2·크라운 휠·전달 휠·라체 휠)
- [x] 크라운 당김→클러치 0.15s 슬라이드 + 요크/세팅 레버 회전
- [x] 라체·클릭 4세트(클릭+클릭 스프링), 래칫 각도 sawtooth 순수 함수
- [x] 12:1 테스트, showcase=keyless, 테스트 170개 + 빌드 통과 (신규 부품 23개, 총 64개)

## P3: 품질 프리셋 + 단면 뷰 + 그룹 솔로 (sonnet)
- [x] core/quality.ts low/high, 새로고침 전환 (localStorage + 휴리스틱)
- [x] 클리핑 단면 (방향/오프셋 UI, high 전용 스텐실 캡)
- [x] 그룹 솔로 모드
- [x] 테스트 204개(기존 170 + 신규 34) + 빌드 통과

## P4: 퍼페추얼 캘린더 (opus)
- [x] 24시간 휠 + 날짜 핑거 (아워 휠에서 2:1, 층간 전달 휠 경유)
- [x] 31치 날짜 스타 / 7치 요일 스타 / 12스텝 월 휠 / 53치 ISO 주차 휠 + 점퍼·스프링 4세트
- [x] 그랑 르비에, 12개월 스네일 캠, 48개월 윤년 캠 + 윤년 레버 (CamFollowerNode 프로파일 공유)
- [x] CalendarStarNode — 캠 테이블이 정한 칸 수만큼 자정 창(23:59~24:00)에서 easing 점프
- [x] 기존 날짜/요일/월 디스크를 스타와 동축 결합, updateCalendar 분수 회전 제거
- [x] backDial 날짜·요일·월·윤년·ISO 주차 표시를 스타 각도 입력으로 전환 (gregorianInfo 경로 절단)
- [x] 2000-01-01~2099-12-31 일 스윕(36,525일) == gregorianInfo, 2100 한계 재현 테스트
- [x] ?showcase=calendar, 신규 부품 24개(총 88), 테스트 233개 + 빌드 통과

## P5: 크로노그래프/스플릿 (opus)
- [x] 하트캠 3개(초·분·시) + 스플릿 하트캠, 최단 경로 0점 복귀 순수 함수
- [x] 수평 클러치(캐리어 레버 + 클러치 휠) + 브레이크 + 3면 리셋 해머
- [x] 스플릿 휠·집게 한 쌍·롤러 레버·아이솔레이터, 0.3s 캐치업 수렴
- [x] 역행 랙 2개(32날 섹터 ↔ 8날 피니언 4:1, 60초 플라이백)
- [x] 분 카운터(60치 스타) + 12시간 카운터(60:1 감속) + 점퍼 2세트
- [x] 4번 휠 → 3배 증속 전달 트레인 4마디 → 크로노 센터 휠 1분/회전
- [x] 컬럼휠 3개 상태 배선(StateLeverNode + 0.1s 이징), 기존 회전 유지
- [x] frontDial 크로노 바늘 4개를 기구 출력으로 전환 (표시값 불변)
- [x] ?showcase=chrono, 신규 부품 28개(총 116), 테스트 267개 + 빌드 통과

## P6: 천문 (opus/haiku)
- [x] 항성시 2단 트레인 51/49 × 79/82 = 1.002737680 (오차 0.0197초/일), 24:1 감속 + 24배 증속(분침)
- [x] 별자리 원판·항성시 시·분침을 항성일/항성시 휠 각도로 전환 (localSiderealTime 경로 절단)
- [x] 정밀 문페이즈 4단 (123/14)(67/13)(60/46) = 59.0611562일/회전, 1일 오차 7,531년
- [x] 문 링 기어(60날, 보어 6.9) + 아이들러 + 반지름 27 전달 아버로 앞면 문 디스크 구동, 분수 회전 제거
- [x] 연간 휠 3단 12/89 × 13/97 × 15/99 = 365.2423077일/회전 (100년 0.011일)
- [x] 일출·일몰 연간 캠 2개 + 랙 팔로워 + 리턴 스프링, 오너 도시 위경도로 365샘플 굽기
- [x] 도시 변경 시 캠 프로파일·지오메트리 재생성 + 그래프 노드 교체(MechanismGraph.replace 신설)
- [x] 황도·계절 서브다이얼(연간 휠 1회전 바늘 + 비균등 궁 경계 각인), 태양 점도 기구 위상에서
- [x] 시간방정식 키드니 캠(r = 7.0 + 0.08·EoT) + 팔로워 랙 + 리턴 스프링, ±16분 바늘 전환
- [x] ?showcase=astro, 신규 부품 28개(천문 25 + 이퀘이션 3, 총 144), 테스트 290개 + 빌드 통과

## P7: 히브리력 (opus/sonnet)
- [x] 19년 창(5777~5795, 골든 넘버 1~19) 월 길이 235개를 hebrew.ts로 빌드 타임에 굽기 (합 6940일)
- [x] 235슬롯 프로그램 휠 링(안쪽 235날 + 바깥 월 길이 트랙 24.2/24.6mm) + 이송 핑거 + 점퍼
- [x] 월 길이 전환 레버(29/30 두 자세, 트랙 반지름을 코사인 법칙으로 역산)
- [x] 30치 히브리 날짜 스타 + 점퍼, hebrewWheel 디스크 동축 구동(분수 회전 제거)
- [x] 13스텝 월 휠(평년 아다르 1 칸 2칸 이송으로 건너뜀) + 점퍼
- [x] 19스텝 골든 넘버 휠(윤년 표시 겸용) + 연도 이송 핑거 + 연도 카운터 휠
- [x] 욤 키푸르 연간 캠(19슬롯, 연 길이 353~385 인코딩) + 팔로워 + 역행 카운트다운 포인터
- [x] frontDial 히브리 날짜·월·연도·골든 넘버·욤 키푸르를 기구 출력으로 전환 (표시값 불변)
- [x] 창 밖 거동: 프로그램 휠 모듈로 계속 읽기 + 패널 "유효 범위 밖(재조정 필요)" 경고
- [x] ?showcase=hebrew, 신규 부품 23개(총 167), 테스트 314개 + 빌드 통과

## P8: 차임/소네리/리피터 (opus, 2세션)

### P8a 미닛 리피터 기구 (완료)
- [x] 시각 스네일 12스텝 + 12치 스타·점퍼, 쿼터 스네일 4스텝, 4엽 미닛 스네일(15스텝 × 4) 동축 조립
- [x] 랙 3개 + 랙 스프링, 개더링 팔레트 3개 (타격 1회 = 팔레트 1회전 = 톱니 1개 회수)
- [x] 리피터 슬라이드 · 트리거 레버 · 올-오어-나씽 피스(불완전 조작 차단)
- [x] 서프라이즈 피스(JumperNode 4스텝, 쿼터 경계 직전 2분에 이동)
- [x] 트리거 시각 기준 순수 함수 구동 — 낙하 0.2s, 회수 스케줄은 core/striking.ts 타격 시각 배열에서 유도
- [x] `?showcase=repeater`, 신규 부품 23개(총 190), 테스트 335개 + 빌드 통과

### P8b 소네리 (완료)
- [x] 웨스트민스터 핀 드럼 — 4쿼터 40음을 핀 각도로 구워 넣은 원통(멜로디 데이터 = core/striking.ts)
- [x] 해머 리프팅 레버 5개 (멜로디 4개는 드럼 핀, 최저음 1개는 공유 개더링 팔레트의 시 타격 핀)
- [x] 원심 거버너(플라이 2단 증속 80배) + 타격 트레인 기어 3개
- [x] 소네리 랙/스텝 — P8a 랙·팔레트 노드 재사용, 시 랙·개더링 팔레트를 리피터와 공유(graph.replace)
- [x] 모드 셀렉터 레버 3위치 + 표시 캠, 야간 침묵 24시간 캠 + 감지 레버
- [x] 자동 타격 배선(StrikingWiring → kinematics.triggerSonnerie), `?showcase=sonnerie`
- [x] 신규 부품 19개(총 209), 테스트 365개 + 빌드 통과

## P9: 알람 + PR 차동 (sonnet)
- [x] 알람 세팅 디스크(12h 스네일, 이징) + 릴리즈 레버(striking.ts 발동 시각과 위상 일치)
- [x] 알람 해머 트레인(대기어→감속 기어 2개→소형 원심 거버너) + 온/오프 레버
- [x] 유성 차동 3세트(무브먼트·타격·알람), 태양+유성 3개+링 실제 기어 메시, DifferentialNode 배선
- [x] PR 표시(다이얼 3개 + 패널 3개)를 차동 링 기어 출력으로 전환 (표시값 timeEngine과 동일)
- [x] 크라운 위치 인디케이터 캠(StateLeverNode) + 인카블록 완충 지지 2개(그룹 A)
- [x] `?showcase=alarm`, 신규 부품 19개(알람 7 + 파워리저브 12, 총 228), 테스트 393개 + 빌드 통과

## P10: 마무리 (sonnet/haiku)
- [x] 알람 설정 바늘 2개를 알람 세팅 디스크 각도(`kinematics.alarmSettingRad`) 출력으로 전환
- [x] "다음 분점/지점 날짜" 텍스트 제거 (기구가 알 수 없는 정보, 근거를 context-notes.md에 기록)
- [x] frontDial/backDial/panel 전수 감사 — moonAge 직접 호출 2곳도 발견해 astro.moonAgeDays로 전환. core 직접 읽기 경로 0건
- [x] 보석 InstancedMesh 17→158개, 나사 InstancedMesh 34→81개 (11개 모듈 전부 실제 아버·피벗 좌표에서 확장, `modules/hardware.ts` 공용 헬퍼 + 좌표 중복 제거)
- [x] 물리 부품 수 집계 테스트(`tests/partCount.test.ts`) — 그룹별 표 + 합계 644개(목표 600~900 안), context-notes.md·README.md에 표 기록
- [x] Chrome MCP 성능 실측 — low/high 드로우콜 891(동일), 단면+스텐실 캡 938, FPS는 자동화 rAF 스로틀로 신뢰 불가(정직하게 기록). 드로우콜 근사 회귀 테스트(`tests/drawCalls.test.ts`) 추가
- [x] README.md 갱신(부품 수 표·성능 수치·알려진 한계), checklist.md 전부 체크
- [x] 테스트 397개(기존 393 + 신규 4) + `npm run build`(`tsc --noEmit` 포함) + 브라우저 스모크(콘솔 에러 0, 앞/뒷면 정상) 통과

## P11: 단면(cutaway) 뷰 부품 속 빈 버그 수정
- [x] 부수 버그 3건: CutawayController invert 시 offset 부호 미반영, PartPicker 호버 클론의 clippingPlanes 미이음, 다이얼 즉석 재질 5종에 CUTAWAY_PLANES 미연결
- [x] 비폐곡면 지오메트리: 케이스 밴드(속 찬 링으로 확장), 크라운 캡(완전한 구로 교체), 소네리 핀 드럼(openEnded false)
- [x] noStencilCap 플래그: 보우, 공 튜브 5개, 문페이즈 돔 2개, 헤어스프링 튜브
- [x] `collectStencilCapTargets` — 씬 순회로 캡 대상 자동 수집(재질 인자 순서 고정, InstancedMesh 3종 지원, noStencilCap/배열 재질 제외)
- [x] `assembly.ts`에서 `stencilCapCandidates` 수동 목록 제거, `main.ts`가 무브먼트+케이스+앞뒤 다이얼 그룹을 자동 수집
- [x] 저품질 DoubleSide 폴백(단면 ON 동안 클리핑 대상 8종 side 임시 교체, OFF 시 원복)
- [x] 워터타이트 테스트(`tests/stencilCap.test.ts`)로 기존에 몰랐던 비폐곡면 3건 추가 발견·수정: (1) 투르비용 중간 케이지 반원 토러스(noStencilCap 플래그), (2) sonnerie/repeater의 호+직선 혼합 Shape가 curveSegments 특정 구간에서 ExtrudeGeometry earcut 캡을 빠뜨리는 three.js 0.185 버그(arcLineTo로 호를 lineTo 연쇄로 재작성해 근본 수정 — rackArmGeometry·weightArmGeometry는 완전 해결), (3) armGeometry/liftLeverGeometry는 보어 홀이 실제 채워진 폴리곤 바깥(허브가 절반 원호+대각선 폐곡이라 원점 근방이 진짜 solid에 안 들어감, `THREE.ShapeUtils.triangulateShape` 실측으로 확인)이라 근본 수정은 허브 형상 재설계가 필요해 범위 밖으로 판단, 해당 메시 8개에 noStencilCap 플래그로 대응(레버 형상 재설계는 후속 과제로 남김). sonnerie 중간 피니언(teeth 8·module 0.5·bore 0.6) 1건도 인벌류트 기어 삼각분할의 희귀한 수치 우연으로 비폐곡면이라 같은 방식으로 플래그.
- [x] 테스트 402개(기존 397 + cutaway 반전 회귀 1 + stencilCap 신규 4) + `npm run build`(`tsc --noEmit` 포함) 통과

## P12: 부품 이름/설명 영어 지원
- [x] 12개 모듈 파일에서 add() 호출 전수 추출(id/nameKo/description), 동적 id 6곳 실제 생성 id로 확장
- [x] `src/i18n/parts.en.ts` 신설 — 전 PartEntry id(227개) 영어 이름+설명 카탈로그
- [x] `src/i18n/parts.ts` 신설 — partName/partDescription 헬퍼
- [x] `src/interaction/picking.ts` 소비처 치환 (groupSolo.ts/viewModes.ts는 nameKo 미노출 확인)
- [x] `tests/partsCatalog.test.ts` 신설 — 정방향(모든 id가 카탈로그에 존재)·역방향(고아 키 0개) 검증
- [x] 테스트 413개 + `npm run build`(`tsc --noEmit` 포함) 통과

---

# 품질 극대화 프로그램 (2026-12-13 착수)

목표: 실물 칼리버 3750 수준 — 물리 부품 2,826개·보석 242개(전부 기능 근거가 있는 부품, 채우기용 금지), 사진 같은 렌더 품질, 간섭 없는 조립. 계획·검수는 fable(메인), 작업은 난이도별 서브에이전트에 순차 배분. 근거와 실측은 `context-notes.md` "2026-12-13 품질 극대화 프로그램" 절.

## Q0: 진단·계획 (fable 메인)
- [x] 기준선: 테스트 413개 통과, 드로우콜 836·삼각형 104만, 프레임당 JS 0.27ms
- [x] Rust/WASM 마이그레이션 검토(실측 근거로 기각)
- [x] 단계별 계획·모델 배분 기록

## Q1: 실물 레퍼런스 조사 (sonnet)
- [x] 앞/뒤 다이얼 표시 배치, 케이스 외장(푸셔·슬라이드·크라운), 무브먼트 마감, 투르비용 구조 조사 → context-notes.md

## Q2: 렌더링 파이프라인 (opus)
- [x] 프로시저럴 스튜디오 환경광(소프트박스) + 그림자 + GTAO + 블룸 + AA + 톤매핑 재조정
- [x] 스텐실 캡·단면·X-ray·피킹과 공존, low 프리셋은 후처리 끔

## Q3: 재질·표면 마감 (opus)
- [x] 코트 드 제네브·페를라주·원형 그레이닝·선레이·스네일링 프로시저럴 맵, 루비·사파이어·블루 스틸 물리 재질
- [x] 재질 목록(클리핑·스텐실 캡) 자동 파생으로 정리

## Q4: 공용 부품 지오메트리 정밀화 (fable)
- [x] Q4a: 나사(실제 홈·모따기), 보석(오일 싱크·홀)·샤통, 아버·피벗, 핀·필러·스터드·와셔
- [x] Q4b: 기어 치형·스포크·허브·모따기, 판재 앙글라주·피벗 눈, 보어·아버 맞춤
- [x] Q4c: 브릿지·플레이트 앙글라주·카운터싱크·보석 자리, 배럴·태엽·래칫, 해머·공·컬럼 휠
- [x] 인스턴스 하드웨어 레지스트리(나사·핀·보석·샤통·와셔·필러 종류별 InstancedMesh) + 물리 부품 수 집계 일반화

## Q5: 3축 투르비용·탈진기 (fable)
- [x] 케이지 3중 프레임(필러·나사·베어링), 축별 고정 휠 구동, 밸런스(조정 나사)·구면 헤어스프링(콜릿·스터드), 팔레트·이스케이프 휠 정밀화

## Q6: 케이스 외장 (opus)
- [x] 실물 프로파일(베젤·케이스백·박스 사파이어), 펜던트·크라운·보우, 푸셔·슬라이드, 각인

## Q7: 다이얼·바늘 (opus)
- [x] 다이얼 3D 층 구조(리세스 서브다이얼·아플리케·창 프레임), 고해상도 인쇄, 바늘 31개 입체화 — 57개 표시 바인딩 불변
- [x] 검수 후: 문페이즈 창 너머로 기어가 보이던 결함 — 문 디스크를 앞 다이얼 판 밑면 오목 자리로 올리고 창 표본 테스트로 고정

## Q8: 간섭 감사 + 구조 부품 확충 (opus)
- [x] Q8a: 간섭 감사 도구(물리 부품 831개 쌍 관통·깊이·위치, 의도된 겹침 규칙 5개, 대표 자세 8개)와 기준선 래칫(`tests/interference/baseline.tsv` 433쌍, `npm test`는 P0만)
- [x] Q8b: 배치 계획(현재 지도·층 예산표·묶음별 결정·다이얼 피벗 정렬, `context-notes.md` Q8b)과 고잉 트레인·배럴·투르비용·알람 배럴 재배치 — 투르비용을 (0, −20)·배율 1.31로 키워 뒤 개구부로 케이지 프레임이 통째로 보이게 하고 앞 구동·뒤 코크로 바꿨다(간섭 433 → 349쌍, 두 묶음 0)
- [x] Q8c: 다이얼 판 밑면-하드웨어·천문 — 다이얼 쪽 축 끝을 보석 없는 피벗으로 끝내고, 천문 휠을 다시 놓아 슬라이스 12 → 5장과 천문 브릿지로 축 양끝을 받쳤다(다이얼 30 → 0, 천문 47 → 12쌍, 남은 12쌍은 문 아이들러로 Q8g에 넘김)
- [x] Q8d: 크로노·공-해머 — 크로노 밑 보석을 뒤 플레이트 자리에 심고 레버·랙·점퍼 물림을 고쳤으며, 공 계단을 뒤집고 해머를 6.5~26°로 옮겨 해머마다 제 와이어를 쉴 때 0.38 띄우고 칠 때 0.005 닿게 했다(크로노 31 → 0, 공-해머 11 → 0, 전체 349 → 235쌍)
- [x] Q8e: 케이스·키리스·크라운 위치 — 스템과 직각인 크라운 휠·세팅 중간 휠을 스템 아래위 층으로 갈라 이빨 띠만 물리게 하고, 세팅 트레인을 미닛 휠 위상에 맞췄으며, 크라운 위치 캠을 Z축으로 다시 세우고 밴드에 펜던트 자리와 표시판 자리를 팠다(42 → 0, 전체 235 → 193쌍)
- [x] Q8f: 소네리·리피터·알람·파워리저브·배럴 브릿지 윗면 — 배럴 브릿지를 낮춰 타격 층 8장을 다시 쌓고, 소네리 트레인은 왼쪽 아래 빈 자리, 알람 트레인은 알람 브릿지 위로 내렸으며, 랙·팔레트·리프팅 레버를 접촉 조건으로 다시 짰다(131 → 0, 전체 193 → 62쌍)
- [x] Q8g(간섭 62 → 0쌍): 캘린더·히브리·이퀘이션(48쌍) — 캘린더 층 z, 앞 플레이트 창, `hebProgramWheel` 고리(6시 초침 통로)
- [x] Q8h: 받침 구조 — 새 브릿지 7개와 필러 65개, 고정 스터드·피벗 나사·스프링 핀으로 떠 있던 자리를 0으로 만들고(`tests/structureSupport.test.ts`), 간섭 게이트를 "간섭 0"으로 고정했다
- [x] Q9 관찰(Q8g에서 넘김): 점퍼·이송 핑거·레버 스프링·욤 키푸르·표시 휠 물림·S 아버의 핑거 — Q9f④a~④d에서 모두 고쳤다
- [x] 모듈별 아버·코크/브릿지·필러·스프링 핀·나사·보석 확충(Q8a~Q8h에서 모듈마다 함께 넣음. 스테디 핀은 플레이트에만 두고, 브릿지는 필러 어깨가 자리를 잡는다)

## Q9: 기구 사슬 감사·보강 (opus)
- [x] 57개 컴플리케이션별 입력→출력 기구 사슬 실물 존재 여부 감사, 빠진 마디 보강 — 표시마다 힘의 출발점을 테스트로 고정(`tests/singleDrive.test.ts`)하고, 끊겨 있던 둘을 이었다(Q9g)
- [x] Q9a: 동력 그래프를 하나로 합침 — 시간을 받는 구동원은 배럴 대기어 하나이고, 고잉·모션 웍스·캘린더·히브리·천문·야간 캠·초침이 거기서 이어진다(`tests/singleDrive.test.ts`). 2026-12-27 사용자 기준은 "태엽만으로 모든 기능이 작동해야 한다"이다
- [x] Q9d: 기구 축과 이어지지 않은 바늘·디스크 31개에 구동 휠을 단다(야간 캠·초침·세계시 디스크·제2시간대 포함)
  - [x] ① 관 22개를 기어 열로 구동(`src/movement/modules/handWorks.ts`, 새 부품 28개), 눈금식과 0.01° 일치, 8자세 간섭 0쌍, 회전 스윕 테스트
  - [x] ② 뒷면 여섯 바늘(시간방정식·일출·일몰·역행 날짜·제2시간대 시·분)의 캠·레버·전달 열. 장식이던 날짜 링은 날짜 스네일과 레버로 바꿨다
  - [x] ② 앞면 12/13개월·소네리 모드·알람 온오프의 캠·레버·전달 열
  - [x] ③ 파워리저브 차동 셋을 배럴의 감는 축과 내는 축에 물리고 바늘 셋을 캐리어에서 돌린다
  - [x] ③ 야간 캠을 시각 스네일의 축에서 기어로 돌리고, 달력·하루를 실제로 돌리며 부딪히는 곳을 고쳤다(`tests/motionSweep*.test.ts`)
- [x] Q9e: 크로노그래프를 실제로 작동하는 구조로 다시 짠다(`chronoLayout.ts`·`chronoDrive.ts`·`chronoPushers.ts`, 부품 28 → 58)
  - [x] 구동 휠은 4번 휠에서 늘 돌고, 클러치 휠은 캐리어에 실려 물리고 빠진다. 맞물리는 순간의 이 어긋남은 마찰 결합이 받는다
  - [x] 60분·12시간 카운터를 한 칸씩만 미는 이송 기구
  - [x] 하트캠 셋을 실제로 0점까지 미는 해머
  - [x] 60초마다 실제로 되돌아오는 역행 초침 둘(메인·스플릿)
  - [x] 스플릿 집게·롤러·아이솔레이터의 접촉, 점퍼와 레버의 스프링
  - [x] 작동·스플릿·정지·리셋 훑기 0쌍을 회귀 테스트로 고정(`tests/motionSweepChrono.test.ts`), 힘은 `tests/chronoForces.test.ts`
  - [x] 푸셔가 컬럼 휠의 래칫을 한 칸씩 미는 폴과, 컬럼 휠을 칸마다 붙잡는 점퍼(`chronoPushers.ts`, `tests/chronoPushers.test.ts`)
- [x] Q9f: 타격·알람 트레인을 배럴이 구동하게 뒤집고, 점퍼·핑거·레버 접촉을 고친다
  - [x] ① 배럴 → 이륜 → 차동 셋 → 드럼·시·쿼터·분 축 → 캠·핀 → 해머. 힘은 `tests/energyBudget.test.ts`, 순서와 박자는 `tests/strikeTrain.test.ts`, 작동 훑기는 `tests/motionSweepStriking.test.ts`
  - [x] ②a 드럼의 쿼터 잠금: 릴리즈 캠·앵커·멈춤 원판(`strikeLocks.ts`, `tests/strikeLocks.test.ts`)
  - [x] ②b 랙마다의 훅과 래칫, 드럼이 도는 동안 시 축 막기, 리피터 트리거와 올오어나씽(`strikeHooks.ts`·`repeaterTrigger.ts`, `tests/strikeHooks.test.ts`)
  - [x] ②c 케이스 셀렉터 → 선택 링 → 침묵 레버·쁘띠 훅·모드 바늘(`strikeSelectors.ts`·`strikeSilence.ts`, `tests/strikeSilence.test.ts`, `tests/motionSweepSelectors.test.ts`). 재발동 막기는 넣지 않기로 했다(이유는 context-notes)
  - [x] ③a 알람 배럴 → 이륜 넷 → 핀 드럼 → 해머. 릴리즈 캠·레버가 드럼을 놓고 붙잡고, 케이스의 N·C 셀렉터가 드럼을 올려 소리를 고른다(`alarmPlan.ts`·`alarmDrum.ts`·`alarmRelease.ts`, `tests/alarmWorks.test.ts`, `tests/motionSweepAlarm.test.ts`)
  - [x] ③b 릴리즈 캠을 시각과 알람 설정의 차동으로 돌리고, 알람 크라운을 거꾸로 돌려 설정 시각을 맞춘다(`alarmSetting.ts`·`crownClicks.ts`, `tests/alarmSetting.test.ts`)
  - [x] ④ 핑거·점퍼·레버의 실제 접촉과 남은 받침
    - [x] ④a 그레고리력: 자정 캠과 스프링이 핑거 축을 튕기고, 핑거·폴·점퍼가 스타를 실제로 밀어 넘긴다(`indexWorks.ts`·`calendarLayout.ts`·`midnightWorks.ts`·`monthEnd.ts`·`weekWorks.ts`, `tests/calendarForces.test.ts`, `tests/motionSweepMidnight.test.ts`)
    - [x] ④b 히브리력: 같은 자정 캠이 핑거 축 하나를 더 튕기고, 월 스타와 늘 물린 19년 프로그램 링이 월말 폴을 놓아준다. 욤 키푸르 바늘은 남은 날 대신 날짜를 가리킨다(`hebrewLayout.ts`·`hebrewProgram.ts`·`hebrewGate.ts`·`hebrewYears.ts`)
    - [x] ④c 리피터: 시 스타를 핑거가 밀고 점퍼가 튀기고, 서프라이즈 피스가 두 스네일의 깊은 계단을 덮는다. 치는 도중에 정각·쿼터가 지나가도 부리가 휘어 견딘다. 침묵 레버는 앵커가 드럼의 짐을 넘겨받은 뒤에 빠진다(`hourIndex.ts`, `tests/repeaterWorks.test.ts`, `tests/strikeSilence.test.ts`)
    - [x] ④d 나머지 레버·스프링·받침: 그래프의 이음매를 모두 재서(`tests/linkage.test.ts`) 떨어져 있던 것을 잇고, 가는 피벗에 끼운 부품을 몸통에 앉혔다. 타격·알람 배럴의 아버를 대기어까지 잇고, 태엽의 눈을 아버의 훅에 걸고, 감기 버튼이 크라운을 실제로 돌린다
- [x] Q9b 태엽 회전수·감는 길: 태엽 길이를 보존한 채 60·30·24시간분(23.08·9.375·8.86바퀴)을 돌고, 세 배럴 모두 크라운에서 기어로 감긴다(`tests/winding.test.ts`)
- [x] Q9c 토크 수지: 부품 형상에서 관성과 토크를 적분해 밸런스 진동수·진폭, 태엽·판스프링의 탄성 한계, 달력·해머 에너지를 고정했다(`tests/energyBudget.test.ts`, 가정은 `tests/energy/budget.ts`의 `ASSUMED`)
- [x] Q9f로 넘김: 자정 넘김이 1분 창에 몰려 있다. 그레고리력은 하루 내내 당긴 스프링이 0.3초에 넘기게 바꾸고 그 힘을 테스트로 고정했다(④a). 히브리력도 같은 튕김에 넘어간다(④b)

- [x] Q9g 감사에서 나온 빠진 마디: 조작 상태를 바로 읽던 둘을 케이스의 손잡이에 잇는다
  - [x] 알람 켬/끔: 5시 방향 셀렉터 → 레버 꼬리의 갈래 → 거버너 제동·S/R 바늘, 두 자리를 붙잡는 점퍼(`alarmSwitch.ts`, `tests/alarmWorks.test.ts`, `tests/motionSweepAlarm.test.ts`, 힘은 `tests/energyBudget.test.ts`)
  - [x] 크라운 위치 표시: 세팅 레버의 팔 → 갈래 레버 → 창의 표시판(`keyless.ts`, `tests/keylessLayout.test.ts`)

## Q10: 성능 최적화 (opus)
- [x] 부품 배칭(재질마다 `BatchedMesh` 하나) — 피킹·분해·솔로·단면 유지, 드로우콜 3,461 → 116(단면 8,071 → 274), CPU 8.2 → 2.9ms
- [x] 단면 캡의 스텐실 패스도 같은 정점 버퍼로 묶기, 나사류의 겹친 정점 합치기
- [x] 솔로를 풀어도 부품 안의 부품이 흐린 채 남던 버그 수정

## Q11: 문서·i18n·최종 검증 (sonnet + fable)
- [x] 부품 455개의 한·영 설명을 지금 기구와 대조해 뒤처진 것 고치기, 영어 다이얼에 남은 한국어 없애기
- [x] README 한·영을 지금 상태로 다시 쓰고(기계식인 것과 아닌 것, 한계) 스크린샷 두 장 갱신
- [x] 전 프리셋·뷰·솔로·단면·저품질·쇼케이스 화면 확인, 전체 테스트·8자세 간섭 게이트·빌드

## Q12: 글자로 찍던 값 19개를 기구가 돌리는 디스크로, 빠진 원본 기능 다섯 가지를 기계식으로
- [x] ① 판 밑면 자리·창·디스크 인쇄를 표 하나(`displayDiscs.ts`)로 다루는 공통 부품과, 이미 있는 바늘 관이 바로 돌리는 셋(히브리 연도, 소네리 모드, ISO 요일)
- [x] ② 앞면: 히브리 월·달 길이, 알람 정지·알람음, 야간 침묵
- [x] ②-1 앞면: 크로노 상태(원본에 없는 표시라 마지막에 했다)
- [x] ③ 뒷면: 연도·윤년, 낮/밤, 낮·밤 길이, 계절(연간 바늘이 이미 보인다)
- [x] ③-1 뒷면: 도시 이름(24칸 스타와 점퍼, `zoneWorks.ts`)
- [x] ③-2 뒷면: 별자리 차트의 태양(바늘의 홈과 디스크의 황도 홈이 만나는 자리, `tests/starChart.test.ts`)
- [x] ④ 히브리 요일 이름(원본에 있는데 빠져 있던 표시)
- [x] ⑤ 알람 전용 공과 해머, 점점 세지는 타격(`alarmHammer.ts`·`alarmPlan.ts`, 힘은 `tests/energyBudget.test.ts`)
- [x] ⑤-1 차임 알람의 그랑/쁘띠(`alarmCall.ts`, 여는 때는 `tests/alarmCall.test.ts`, 랙은 `tests/strikeHooks.test.ts`, 힘은 `tests/energyBudget.test.ts`)
- [x] ⑥ 가득 감긴 타격 배럴의 감기를 떼는 장치(`strikingStop.ts`, `tests/strikingStop.test.ts`, 작동 훑기는 `tests/motionSweepWinding.test.ts`)
- [x] ⑦ 크라운 세 번째 자리(`settingLayout.ts`, `tests/settingLayout.test.ts`, 당기는 훑기는 `tests/keylessLayout.test.ts`)
- [x] ⑦-1 그 자리에서 제2시간대 시침과 도시 디스크로 가는 열(`zoneLayout.ts`·`zoneWorks.ts`, 물림·힘·돌리는 훑기는 `tests/zoneWorks.test.ts`)
- [x] ⑧ README 한·영, 부품 설명, 스크린샷, 전체 검수
- [x] ⑨ 단면 사진과 성능 표 갱신, 마지막 전체 검수

## U1: 화면 개편 1단계 — 작동 원리 모드
- [x] 시각·달 모양·날짜·투르비용의 단계 설명(`explain/topics.ts`, 그래프의 힘의 길과 맞는지는 `tests/explainTopics.test.ts`)
- [x] 고른 부품만 남기고 겉에서 속으로 걷어 내기(`focus.ts`, `tests/focus.test.ts`)
- [x] 모드 막대와 작동 원리 화면(`modeBar.ts`, `explainPanel.ts`), 부품을 눌러 원리로 가기
- [x] 솔로를 풀면 투명도 슬라이더와 어긋나던 버그 수정(`meshLook.ts`, `tests/groupSolo.test.ts`)
- [x] 처음 흐려질 때 멈추던 것 줄이기(셰이더 미리 만들기)

## U1b: 분해 모드
- [x] 부품을 층 24개로 나누기와 층 설명(`explode/layers.ts`)
- [x] 바깥에서 안쪽으로 한 겹씩, 축을 따라 펼치고 조립하기(`disassembly.ts`, `tests/disassembly.test.ts`)
- [x] 분해 화면: 층 이름, 층 하나만 보기, 펼친 크기에 맞추는 카메라(`explodePanel.ts`, `stage.ts`)
- [x] 멀리서 판의 무늬가 격자로 어른거리던 것 없애기(`materials.ts`)
- [x] 기구 하나만 분해하기: 시각·달 모양·날짜·투르비용(`explode/mechanisms.ts`, `mechanismSpread.ts`, `tests/mechanismSpread.test.ts`)

## U2: 화면 개편 2단계 — 1단계를 사용자가 보고 난 뒤
- [x] 크로노·타종·알람의 작동 원리와 기구별 분해 조각(`mechanisms.ts`의 `SLICES`), 실제로 울리고 눌러 보는 단추
- [x] 조작 모드의 옛 분해 뷰 슬라이더와 그 코드(`setExplode`) 정리. 부품 표의 `explodeOffset` 값은 남아 있다
- [x] 조작 모드와 부품 설명 창의 디자인, 품질·언어·음량을 톱니바퀴 안으로
