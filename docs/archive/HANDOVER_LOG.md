# HANDOVER 로그 (2026-06-30 ~ 2026-08-28)
## 2026-12-20 — 재심사 대응 종료 · `rejudge` 원상 복귀를 `yunseong` 에 합침 · 초점은 모두의 창업 2라운드

- 도구·브랜치: Claude Code / `yunseong`(병합 커밋 — main `1b117b3` + 되돌림 2건 revert)
- 커밋: 병합 1건(이 기록 포함)
- 한 것: 사용자 전달 — 주최 측이 기존 시상팀의 시상은 확정한 채 재심사를 진행한다고 공지했고, 모두의 창업 2라운드에 진출했다. `rejudge` 가 필요 없어져 REJUDGE_REVERT §6 대로 했다. ① main 머리에서 `5ab3bf4`·`04af414` 를 revert(로컬 임시 브랜치 `return/rejudge-undo`. 관제 'AI 브리핑' 꼬리표만 손으로 합쳤다 — LLM 이 쓴 문장에만 표시(10-31) + 제공자 중립 이름(11-20)) ② 그 결과를 yunseong 에 merge. main 에만 있던 것이 들어왔다 — LLM 키 `LLM_API_KEY`·BizRouter(11-20), PR #13 LLM 호출 제한(11-19), 업종 사진 표지 · 관제 데모 전 화면(11-25), supabase 2.33.0 고정. 코드 충돌 3곳: `search.py`(리미터 import + 지역 격리 import 둘 다) · `course/page.tsx`(업종 사진 + 지역 컨텍스트) · `AdminSidebar.tsx`(developer 전용 + 데모 이동). ③ 재심사 이름 '엔진 검증'(`3ae0c1b`·`4e33da4`)을 '실시간 데이터 리허설'로 되돌리고, 병합이 다시 지운 `landing.badge`(Expo 랜딩이 쓴다)를 살렸다. DEMO_SCENARIO·JUDGE_QA 는 yunseong 판(10-31 화면 기준) + 12-20 머리말, SYSTEM_MAP 의 게스트 제보 줄은 403 으로.
- 동작 변화(yunseong — 운영 main 은 그대로): 관제 시나리오 값 없음 · 효과 지표 10-31 정의, 게스트 혼잡·영업 제보 403, 리허설 화면 developer 전용이 그대로고, 그 위에 11-25 관제 데모(`?demo=1`, 고정값) 7화면과 업종 사진 표지가 얹혔다.
- 서울 수집 확인(운영 DB 읽기만): 12-01 18:10 의 서울시 API 빈 응답 장애는 같은 날 21:00 버킷부터 복구됐다. 12-01~12-20 채움 99.1%(13,684/13,810행). 빠진 구간은 12-01 18:10~18:20 · 19:10~20:50, 12-14 15:20~16:20(70분), 12-04·12-07 낱개 6버킷. 12-15 이후 매일 720행.
- 검증: api ruff · pytest 4037 통과(1 skip) · web lint(0 error) · typecheck · build · test 137 중 136(`engineValidation.test.ts` 는 이 PC 의 CRLF 체크아웃에서만 실패 — 저장소 내용(LF)으로는 통과하는 것을 따로 확인) · 스키마 파리티(yunseong 과 같음) · check-docs · e2e 9개 스펙 155 통과(3 skip — `admin-dashboard-first-screen`·`demo-consoles`·`admin-mobile`·`photo-fallback`·`journey-loop`·`landing`·`console-entries`·`doc-crosswalk`·`judge-surfaces`), 전체 e2e 는 CI. 렌즈가 다른 독립 검토 1회 — 병합이 깬 곳은 없고 아래 미결 ①~③ 을 찾았다.
- 다음·미결: main 반영(사용자 지시 · S3 사람 작업 먼저) · 운영 설정 · `action_logs` 처리 · `rejudge` 정리. 검토가 찾은 것(병합 탓은 아니다): ① 모바일 AI 동의 · 개인정보 문구(`app.aiConsent.*`·`app.settings.aiConsentDesc`·`app.privacy.*` 4로케일, `aiConsentCore.ts` 주석, `MOBILE_PRIVACY_DRAFT.md`)가 받는 곳을 Upstage 로 적는다 — 11-20 부터 운영 제공자는 BizRouter(Claude Haiku 4.5)다. 문구를 고치면 `AI_CONSENT_VERSION` 을 올려 다시 동의받아야 하므로 법무 확인과 함께 사용자 결정 ② 모바일 여정 카드는 해석 한도(429 · `gated`)에도 '표현을 바꿔 보세요'로 안내한다(웹은 칩 선택 안내 `trip.pickBelow`) ③ 전역 `LLM_DAILY_BUDGET`(기본 2000)이 배치 스크립트(`tag_cuisines`·`translate_overviews`)에도 걸린다 — 한 번에 2000건을 넘기는 실행이 있는지는 미확인. 모두의 창업 2라운드 제출물 · 마감은 공지 확인 뒤 `PRODUCT_EVALUATION_PLAN.md` 에 적는다. 11-21 의 돌담 지붕 겹침(영·일·중 낮은 창)과 Expo 첫 화면을 새 디자인에 맞출지는 여전히 사용자 결정 대기.
- 사람 작업: "사람 작업 대기" 12-20 ①~④.

## 2026-11-25b — 관제 데모를 사이드바 전 화면으로 — 통계 리포트·SPOT 시뮬레이터 등 '안 열림' 해소

- 도구·브랜치: Claude Code / `feat/admin-demo-pages`(main `d9c92b5` 위)
- 커밋: 웹 1건 + 이 기록
- 한 것: 관제 데모(`/admin/dashboard?demo=1`, 로그인 없음)의 사이드바 메뉴가 토스트만 띄워 통계 리포트·SPOT 시뮬레이터 등이 안 열리는 것으로 읽혔다(사용자 지적). 장소 관리·SPOT 시뮬레이터·통계 리포트·안전 경보·성과 리포트·문의 관리·시스템 설정 7화면에 데모 분기 + 고정값(`lib/demo/admin*.ts`, 합성값 — 실존 상호·개인정보 없음, 대시보드 데모 숫자 468명·37.9%·3건과 맞춤). 허용 화면·컨텍스트는 `lib/adminDemo.ts` 단일 출처, 레이아웃이 그 화면에서만 `?demo=1` 을 받고, 사이드바는 데모를 유지한 채 이동한다.
- 동작 변화: 데모 중에는 `lib/admin-api.ts` 가 요청을 보내기 전에 거절한다(화면 분기가 빠져도 실 DB 로 가는 길 없음 — 관리자 세션으로 데모 주소를 열어도 같다). 데모의 쓰기 버튼(저장·승인·혼잡도 입력·답변·내보내기·알림 받기)은 '데모에서는 저장되지 않아요' 토스트만. 통계 리포트 데모는 'DB 실시간 반영' 배지를 그리지 않는다. 휴대폰 폭 대시보드 데모에도 관제 메뉴 상단 바가 생긴다(다른 데모 화면으로 가는 길). 관제 레이아웃은 경로의 데모 판정을 읽은 뒤에 화면을 그린다(한 프레임).
- 검증: web lint · typecheck · test(124 파일) 로컬 · build·e2e(`demo-consoles.spec.ts` 관제 데모 화면 7 + 사이드바 이동 + 저장 토스트) 는 CI.
- 이어서(사용자 지적 — 장소 관리 데모의 사장님 사진 1장이 업종 사진이라 인위적): 검토 대기열을 가게 5곳의 실사진(외관·실내·대표 메뉴, `public/demo/merchant/*.webp`, Unsplash — 실존 간판 글자는 지움)으로, 'A·B' 붙은 가게 이름을 지어낸 상호로 바꿨다.
- 다음·미결: 엔진 검증(메뉴에서 감춤)·개발자 콘솔은 데모 없음(토스트 그대로).
- 사람 작업: 없음.

## 2026-11-25 — 가게 사진은 반드시 — 경주시 사진 켜기 + 사진 없는 음식점·카페에 업종 사진 표지

- 도구·브랜치: Claude Code / `feat/category-photo`(main `fac2df3` 위)
- 커밋: 웹 2건(기능 + 독립 검토 반영) + 이 기록
- 한 것: 운영 DB 실측 음식점·카페 1,748곳 중 1,690곳이 사진 0장(카카오로 찾은 1,675곳은 카카오 API 가 사진을 주지 않아 전부). ① Repository Variable `GYEONGJU_CITY_PHOTO_ENABLED=true`(09-29 승인분, 웹 출처 '사진: 경주시'는 이미 배포돼 있었다) + 수동 적재 1회 → 경주시 사진 44곳 추가(`city_photo_added: 44`). ② 실사진(사장님·TourAPI·경주시)이 없거나 다 깨지면 업종 사진(20종, `public/category/*.webp` 약 1MB, Unsplash·Pexels 라이선스 — 출처 표기 의무 없음, 원본 목록은 `lib/categoryPhoto.ts` 끝)을 `PlacePhotoFallback` 의 배경 그림(`cover`, `<img>` 아님)으로 깐다. 업종은 `features.cuisine_tags`, 없으면 유형. 다섯 자리 모두(추천 카드·탐색 추천·대기 보드 카드·썸네일·코스). 관광지·문화시설은 그대로.
- 동작 변화: 업종 사진은 실사진 후보가 아니다 — 대기 보드 '같은 대기면 사진 있는 곳 먼저'·출처 판정은 그대로 실사진만 본다. 저장 목록의 음식점·카페 카드에 표지가 생긴다(전에는 사진 없으면 표지 없음). '카카오맵에서 사진 보기' 버튼은 그대로. 실사진을 받는 중에는 업종 사진을 깔지 않는다(받는 동안 문양 판, 실패·없음일 때만 업종 사진). 탐색 추천·코스도 사장님 사진을 첫 후보로(전에는 두 화면만 빠져 있었다). 사장님 콘솔 ⑤ 가게 사진은 사진이 하나도 없는 가게에 '지금은 업종 대표 사진이 보여요' 안내.
- 검증: `lib/categoryPhoto.test.ts`(로컬) · 나머지 web 게이트·e2e 는 PR CI.
- 다음·미결: 실제 가게 사진을 늘리려면 Google Places 사진(유료·저장 제한) 검토는 사용자 결정 대기(이번엔 보류).
- 사람 작업: 없음.

## 2026-11-21 — 첫 화면 디자인 수정(디자이너 팀원) — 기와 돌담 배경 · 로그인 버튼 · 문구 정리

- 도구·브랜치: Claude Code / `rejudge`(main `4301c2f` 위) — 같은 커밋을 `yunseong` 에도 cherry-pick(디자인 수정은 영구 반영)
- 커밋: 웹 1건 + 이 기록
- 한 것: 디자이너 팀원의 수정 캡처·배경 원화대로 첫 화면(`app/page.tsx`)을 고쳤다. ① 배경을 그라데이션·광원·고분 능선에서 기와 돌담으로(원화 16:9 에서 담장 띠만 잘라 `public/landing-wall.webp` 36KB, `.landing-wall` — 폭 비율로 서고 폰은 104px, 폰 본문은 그 높이만큼 아래를 비워 링크가 기와와 겹치지 않는다) ② 지역 배지('천년고도') 삭제(`landing.badge` 4로케일 삭제) ③ '바로 시작' 화살표 빼고 가운데 정렬, 그 옆에 '로그인 / 회원가입' 버튼(`cta-secondary`) — 맨 아래 로그인·서비스 소개 줄 삭제 ④ 서비스 소개는 데이터 띠 안으로(폰은 콘솔 링크 줄 앞) ⑤ 오른쪽 바로가기 판의 제목·안내 줄 삭제(`FeatureShortcuts heading={false}` — 구역 이름은 aria-label), 1~4번 줄에 '이동'(`featureMap.go` 4로케일), 5번 줄 콘솔 버튼 글자 가운데. 반딧불이는 그대로. DEMO_SCENARIO 가 말하는 '바로 시작' 이름은 그대로다.
- 검증: web lint(0 error)·typecheck·test 122·build · e2e `landing`·`console-entries`·`service-guide`·`doc-crosswalk`·`judge-surfaces`·`fixed-overlays` 86 통과(다크 3건 skip) · check-docs. 스크린샷 1920·1536·1366(ko·en)·390(ko·en)·360.
- 다음·미결: main 반영 11-21(사용자 지시, 위 "배포 상태"). 다크 모드는 꺼져 있어(`DARK_MODE_ENABLED=false`) 야간 돌담(`brightness(0.3)`)은 눈으로 못 봤다 — 켤 때 확인. 소개 모달의 '이렇게 써 보세요' 제목·안내 줄은 그대로 뒀다(수정 지시는 첫 화면 캡처 기준).
- 사람 작업: 없음.

## 2026-11-20 — LLM 제공자 Upstage → BizRouter(Claude Haiku 4.5) · 키 이름 `LLM_API_KEY`

- 도구·브랜치: Claude Code / `rejudge`(main `ac52e78` 위)
- 커밋: API·웹 주석·문서 1건 + 이 기록
- 한 것: 11-19 배포 뒤 LLM 이 전부 폴백 — Render 로그 `403 Forbidden`(api.upstage.ai, 크레딧 만료). 사용자가 모두의 창업 사업지원비로 결제한 BizRouter(OpenAI 호환)로 옮겼다 — 코드 변경 없이 Render env 만(`LLM_BASE_URL=https://api.bizrouter.ai/v1` · `LLM_MODEL`=Claude Haiku 4.5 · `LLM_TIMEOUT_SECONDS=5` · 키는 옛 이름 칸). 모델: Gemini 2.5 계열은 지원 종료 예정, Solar Pro 3 는 BizRouter 에 없고 Solar Pro 4 는 특성 미확인, 추론형(GPT-5 Mini·o 계열)은 150토큰·5초에서 빈 답 위험 → Haiku 4.5. 이어서 키를 제공자 중립 `LLM_API_KEY`(정식, 비면 `UPSTAGE_API_KEY`)로 읽게 하고(`llm_client.api_key()`), 데이터 흐름 주석·관제 'AI 브리핑 · Solar' 꼬리표·디버그 배지·env 문서를 고쳤다. `render.yaml` 은 Blueprint 가 오리건을 가리켜 손대지 않았다.
- 검증: 운영 `/travel-context/parse` — 키워드로 풀리는 문장 0.32초 `keyword`, 아닌 문장 1.56초 `llm`(걷기 10분·이동 편의·문화). 로컬 게이트는 커밋 본문.
- 다음·미결: 모델 종료 공지가 오면 `LLM_MODEL` 만 바꾼다(폴백이 조용해 종료돼도 티가 안 난다 — 바꿀 때마다 `llm_status` 확인). 사업지원비로 관광공모전 재심사 웹까지 쓰는 것이 집행 규정에 맞는지는 사용자 확인.
- 사람 작업: "사람 작업 대기" 11-20 키 이름 옮기기. Upstage 잔액 문의(팀장)는 필요 없어졌다.

## 2026-11-19 — main 을 `rejudge` 로 · PR #13(LLM 호출 제한) 이식 · 리뷰 없는 main 반영 규칙

- 한 일:
  - 팀 합의로 main 반영은 PR·팀장 리뷰 없이 올리는 사람이 직접 fast-forward(`AGENTS.md`, `e745993` — yunseong 에도 `207efdf`).
  - 사용자 지시로 main `0747801..e745993`(`rejudge`). yunseong 은 재심사 문제 5가지(관제 KPI·엔진 검증 403·게스트 제보·S3 배포 순서·격리 롤백 위험)로 올리지 않았다.
  - PR #13(henryseo711) `f4a377d`·`c70cba8` 을 `rejudge` 로 cherry-pick — 비인증·게스트 LLM 경로 IP 리밋(`/travel-context/parse` 분당 30·LLM 5, `/preferences/parse` 20·5) + 전역 일일 LLM 예산 `LLM_DAILY_BUDGET`(기본 2000). 충돌 4곳: `llm_client.py` 머리말(`LLM_ENABLED` 와 예산 둘 다), `search.py`·`rate_limit.py` 는 main 의 `core/client_ip.py` 하나만 쓰게(PR 판의 복제 `client_ip` 삭제), DEPLOY_AND_ENV 는 main 줄에 `LLM_DAILY_BUDGET` 추가, HANDOVER 는 main 판.
  - `3ae0c1b` 가 놓친 `lib/engineValidation.test.ts` 정적 검사를 '엔진 검증'으로 — 11-19 main 의 `npm run test` 가 이것 하나로 실패하고 있었다.
- 검증: api ruff · pytest 3280 통과 · web lint 0 error · typecheck · test · build · e2e `journey-loop`·`voice-controls` 12 통과 · check-docs.
- 다음·미결: Render Manual Deploy(이 커밋들 포함) + `LLM_ENABLED=true` — Upstage 키 유효(사용자 확인), 잔액·월 상한은 팀장 확인 대기. PR #13 은 GitHub 에서 닫아도 된다(이식 끝).

## 2026-11-12b — 재심사 안 2 확정 · `rejudge` 브랜치(main `0747801` + 되돌림 + 행동 기록)

- 도구·브랜치: Claude Code / `rejudge`(worktree) · `yunseong`
- 커밋: `rejudge` = `04af414`(fe80cda 되돌림, 안전 P0-4 유지) · `5ab3bf4`(게스트 제보 다시 받음) · `01edd15`·`d9c6ad4`·행동 기록 17건 옮김 · `3ae0c1b`(엔진 검증 이름) · `b6b9b58`(문서). `yunseong` = REJUDGE_REVERT 갱신
- 한 것: 사용자 "2안으로 가자 — 만든 게 아깝다, 서울 테스트베드는 남기자". 운영은 main 에서 갈라진 `rejudge` 로만 올리고, `yunseong` 은 모두의 창업·실사용을 그대로 잇는다(되돌림 커밋이 안 들어감 → A4 되돌림 불필요). 재심사 뒤 두 되돌림을 revert 하고 yunseong 에 merge(REJUDGE_REVERT §6). 태그 `pre-rejudge-main` = `0747801`
- 검증(`rejudge`): pytest 3249 · ruff · web lint/typecheck/test 122/build · e2e 533 passed(6 skipped) · 스키마 파리티 · check-docs
- 다음·미결: 사용자 main 반영 지시 → Vercel → KST 밤 Render. 관제 실측 집계 제외(P0-5)도 P1-1 과 섞여 함께 심사 당시로 돌아갔다
- 사람 작업: 위 "(11-12 재심사) 안 2 확정" 한 줄

## 2026-11-12 — 관광공모전 전면 재심사: 되돌릴 목록 문서 · 웹 접속·조작 기록(심사위원 이용 확인)

- 도구·브랜치: Claude Code(조사 3 · 구현 3 · 검토 2 · 수정 1 에이전트) / `yunseong`
- 커밋: `9be078b`..`430d202`(웹 기록·i18n·e2e·DB·뷰어·검토 반영) + 이 기록(문서)
- 한 것: 사용자 "공모전이 끝나서 수정한 것을 모두 되돌린다 — 꼼꼼히 문서로, 그리고 심사위원이 심사했는지 알 수 있게 웹앱의 모든 행동을 로그로"(모바일은 범위 밖).
  - 되돌릴 목록 REJUDGE_REVERT(12-29 삭제): A(LLM 끔 · 익명 한도 300→30 · 관제 시나리오 제거·지표 재정의 · 엔진 검증 developer 전용 · 게스트 제보 차단 · 문서 전제) · B(실서비스 기준 변경 9건) · C. 운영 확인 — 웹 `0747801`(번들 문구) · API `a9ecd92`(`/health`, 앱 코드는 `168f979` 와 같다). 권장 안 1: 운영을 `168f979` 로 + 행동 기록(**사용자 확인 대기**).
  - 웹 접속·조작 기록: `public.action_logs`(브라우저 9칼럼 INSERT, 계정·IP·UA 는 트리거, 추가만 1년, 요청당 50줄·IP 1분 600줄, (session_id, seq) 유일) · developer 전용 RPC 둘 · `lib/actionLog.ts`·`ActionLogger`·검색·음성·지도 핀 훅 · `/dev/activity`(기기 요약·타임라인·CSV) · 개인정보 안내 '접속·조작 기록' 절(4로케일). 사용자 결정: 모든 방문 + 계정 연결 · IP 원본 1년 · 글은 검색어·음성 문장만.
  - 문서 전제 정정: HANDOVER 우선순위 0 · PRODUCT_EVALUATION_PLAN 머리말 · SEOUL_TESTBED_PLAN · MOBILE_WEB_PARITY D8/W1 #9 보류 · DEMO_SCENARIO·JUDGE_QA 머리말 · AI 메모리.
- 검증: api ruff · pytest 4018+ · build_reset · check-docs · web lint 0 error · typecheck · test 135 · build · e2e(action-log·mypage·judge-flow·judge-copy·map-time-strip). PGlite 행동 점검(커밋 안 함). 렌즈 다른 검토 2회 → 지적 전부 반영(409 중복이 기록을 멈추던 것 · pagehide 줄 유실 · 마커 장소 · 탭 경합 · 남용 상한 · 안내 누락).
- 다음·미결: 사용자 — 운영 반영 안 고르기(§5) · main 반영 지시. 안 1 이면 `release` 브랜치에서 코드 경로를 `168f979` 로 + `01edd15` + 기록 커밋을 얹는다. yunseong 에서 `54f0c43`→`50ed9b8` revert(A4)는 확인 뒤. 실제 IP 헤더(`ip_chain`)는 배포 뒤 확인.
- 사람 작업: "사람 작업 대기" 11-12 세 줄(안 고르기·콘솔 · 마이그레이션 적용 · 안내 법무).

## 2026-11-11 — 웹 ↔ Expo 동등성 구현 전부(A·B·D·H·F) · 묶음마다 다른 렌즈 검토 반영 · 전체 재촬영

- 도구·브랜치: Claude Code(i7, 메인 + 묶음별 worktree 에이전트 9 · 독립 검토 5) / `yunseong`
- 커밋: e70dea8..(이 기록) — 결정 확정 · A1~A3 · A 검토 수정 2 · B1~B6 · export·PORTING·상태 정리
- 한 것: 사용자 답 "추천대로"로 D1~D19 확정. A1 모달 시트 7곳이 안 열리던 원인(gorhom DISMISSING 함정)을 상태 기계로 고침 + Card 기본색, A2 SPOT ×100·직접 고른 곳 도보 분·킵 북마크를 웹 recToSpot 과 같게, A3 토큰·`navMetrics`·새 키 4. 웨이브 B: 글자 줄 높이·글꼴·유리(B1), Button·Chip·Pressable·ErrorState(B2), 시트 선택 prop·토스트·확인 토스트(B3), 새 그림·조작 부품 14종(B4a·B4b), 지도 래퍼(B5), 웹과 같은 101pt 탭 막대 + 마이 하위·대안 화면을 탭 안으로(B6). 부품 기본값은 지금 모양 — 화면 묶음(D·H)이 웹 값을 넣는다.
- 검증: 모바일 tsc · npm test 90 · check:shared · expo-doctor 21/21 · export android·web, 웹 lint/typecheck/test/build(A3), check-docs. 묶음마다 하네스 재촬영(짝은 i7 세션 scratchpad).
- 이어서(같은 날): 웨이브 B 검토 반영, 화면 D1~D6, 추천 카드 H1, 홈 부품 H2a·H2b, 홈·저장 상세에 카드 연결 H3a, 골든타임 '알림 받기' F1(expo-notifications — 기기 안 예약만, 서버·푸시 토큰 없음). 묶음마다 다른 렌즈 검토 → 중간 이상 반영.
- 마무리(같은 날): H3b 홈 지도·카메라·위치·예측 띠·주차장, F2 ✨ 경주 테마, F3 대안 혼잡 제보, F4 죽은 문구 키 4로케일·재수출·죽은 코드 정리 + 전체 재촬영(78 스크립트), 마지막 갭(첫 카메라 = 지역 중심, 웹 빌드 Reanimated className, 모달 토스트 폭, 콘솔 버튼 줄바꿈, /intro 딥링크 소개). 끝 커밋 `1068c9c`.
- 다음·미결: Z Fold7 실기기 확인(사람 작업), W1 웹 수정(§7 #1~19 — main 반영은 지시 때), L1 개인정보 문안(법무 뒤 — F1 로컬 알림·FCM 미초기화 문구 포함), 옛 3단 시트를 전제로 한 하네스 스크립트 다시 짜기(G3 01~12 등 — 목록은 i7 scratchpad f4-results.md), 남은 P2(언어 알약 폭·코스 핀·레이더 라벨 등). 로컬 web 테스트 `engineValidation.test.ts` 는 이 PC 의 CRLF 체크아웃에서만 실패(코드 문제 아님). Z Fold7 확인 목록은 계획 §8.2 + 각 묶음 보고(시트 빠른 열고 닫기, 안드로이드 유리 흐림 D14, 탭 막대 뒤로 키, 지도 패딩·기본 핀). 웹 `saved/page.tsx` 점수 정규화는 W1(§7 #10).
- 사람 작업: 없음.

## 2026-11-10c — 웹 ↔ Expo 화면 동등성 비교 · 차이 252건 기록 · 구현 계획(결정 답 대기)

- 도구·브랜치: Claude Code(i7, 인벤토리·하네스 각 1 · 비교 7 · 독립 검토 3 · 종합 1) / `yunseong` · 이 기록 + `docs/MOBILE_WEB_PARITY.md` · `docs/parity/*`(발견 7 · 검토 3). 앱 코드 변경 없음.
- 한 것: 사용자 요청 — 웹앱을 폰 비율로 띄워 Expo 앱과 1대1 비교, 차이를 전부 적고 고칠 방법까지. Playwright 하네스(390×844, 웹 정적 빌드 `localhost:3000` ↔ Expo 웹 빌드)로 화면 짝 약 460장을 찍어 G1~G5b 7묶음 235건 + 검토 17건 = 252건(P0 61 · P1 129 · P2 62, 결정 필요 69 · 네이티브 확인 34 — 계획 §2). 검토가 발견을 이기고 계획 §4.3 이 둘을 이긴다. 웹 빌드는 `NEXT_PUBLIC_FASTAPI_URL` 을 운영 API 로 덮어 다시 빌드해 썼다(로컬 `.env.local` 은 `localhost:8000`).
- 운영 안전: 쓰기는 하네스가 가짜 응답으로 막았다. 운영에 닿은 것 = 익명 게스트 1명 · 추천/코스 POST 9회(노출 행 약 27 · 선호 벡터 1, 이후 전부 fixture 재생). 코스 fixture 재기록은 권한 검사에서 막혀 하지 않았다. EAS Hosting 무료 등급이 동시 접속에 429 를 내 비교 중에는 Expo 화면을 로컬 export 로 서빙했다(디자이너 링크 영향 없음).
- 다음·미결: 사용자가 계획 §3.5 양식으로 결정 → 묶음 A1(모달 시트·Card)·A2(SPOT ×100 · 직접 고른 곳 도보 1분 · 킵 북마크 점수)부터. 하네스·스크린샷·fixture 는 i7 `scratch/parity/`(git 제외, 갤북엔 없음). 재촬영 전 Expo 웹을 `scratch/parity/expo-dist` 로 다시 export.
- 사람 작업: 없음(결정 답만).

## 2026-11-10b — Play 주력 Expo 로 복귀 · 웹 판 추천 마커 0px 수정·재배포 · 카카오·Render 도메인 확인

- 도구·브랜치: Claude Code(갤북) / `yunseong` · 커밋 `a6484bb` + 이 기록
- 한 것: ① 사용자가 카카오 JS SDK 도메인 · Render `ALLOWED_ORIGINS` 에 `nextspot.expo.app` 을 넣었다(Render 는 "Save and deploy" — API 는 그대로 `a9ecd92`). ② `nextspot.expo.app` 에서 추천 핀이 안 보이던 것 — Tailwind preflight 의 `img{max-width:100%}` 가 카카오 오버레이(부모 너비 0) 안 핀을 0px 로 접었다. 지도 컨테이너 안 img 만 `max-width:none`(`a6484bb`, 네이티브 무관). ③ 웹 판 재배포(`eas deploy --prod`, 같은 주소).
- 검증: mobile tsc · 테스트 68. Playwright 로 로컬 export(localhost:3000)·운영 `nextspot.expo.app` 둘 다 핀 7개 26×33·42×53·34×43 확인. CORS 사전 요청 3출처 200(엄격 모드). 점검 중 운영 Supabase 게스트(익명) 계정 4개 생김.
- 결정(사용자, 11-10 오후): **Play 주력을 Expo 앱으로 되돌렸다.** TWA 는 보류. 이어서 **패키지명도 Expo 가 `kr.nextspot.app` 을 되찾기로**(코드 반영은 i7 — 절차는 "우선순위").
- 다음·미결: **i7 에서** Expo 앱을 웹앱과 같은 모습으로 맞춘다(기준 = `yunseong` 의 `apps/web` 관광객 화면 390px. 일부러 다르게 만든 곳은 없다 — 11-09 추천 시트·여정 카드도 웹과 다르면 웹에 맞춘다. 지도 바탕 타일만 예외).
- 사람 작업: 11-10 ①~③ 은 하지 않는다(패키지명 복귀로 불필요 — i7 에서 코드 반영 뒤 지운다).

## 2026-11-10 — Play 주력 = 웹 TWA(`feat/twa`) · Expo 앱 패키지 `kr.nextspot.expo` 로

- 도구·브랜치: Claude Code(클라우드) / `feat/twa`(origin/main 기준) `80ed3ce`·`479af46` · `yunseong` 이 기록 + 패키지명 커밋
- 결정(사용자): App Store 를 접어 'WebView 감싸기 금지' 이유가 사라졌다 → **Play 주력은 운영 웹을 Bubblewrap TWA 로 감싼 앱**, Expo 앱은 병렬 유지. 패키지 `kr.nextspot.app` 은 TWA, Expo 는 `kr.nextspot.expo`(한 폰에 둘 다). iOS `bundleIdentifier` 는 iOS 를 접어 그대로 둔다(App Store 로 다시 가면 그때 정한다).
- 한 것: ① `apps/twa` — `@bubblewrap/core` 1.27.0 으로 생성(standalone·portrait·`#faf5ec`·위치 위임 켬·알림 위임 끔·1/1.0.0·minSdk 24·폴백 customtabs). 클라우드가 운영 호스트를 막아 아이콘은 `apps/web/public` 을 로컬 서빙해 만들었다. 서명키는 `.gitignore`. ② `.github/workflows/twa-debug-apk.yml`(`feat/twa` push + dispatch, 디버그 APK 14일) — 첫 실행은 minSdk 21 이 androidbrowserhelper 2.7.4(최소 24)와 맞지 않아 실패 → 24 로 고쳐 [run 42736007454](https://github.com/NextSpot-knu/NextSpot/actions/runs/42736007454) 초록 · 아티팩트 `nextspot-twa-debug-479af46…`(5.2MB, 11-24 만료). ③ `apps/mobile/app.json` `android.package` → `kr.nextspot.expo`.
- 검증: check-docs · mobile tsc · 테스트 68 · expo-doctor 19/21(실패 2 = exp.host·RN Directory 접속 차단, 네트워크 — CI mobile 잡에서 본다).
- 다음·미결: `feat/twa` → main PR(팀장 승인). 그 뒤 Play 앱 서명 지문으로 `apps/web/public/.well-known/assetlinks.json`(PR) → 릴리스 서명·AAB·Play 업로드. 디버그 APK 는 assetlinks 가 없어 주소창이 보이는 게 정상.
- 사람 작업: "사람 작업 대기" 11-10 ①~③(EAS 새 키 빌드 · Maps 키 앱 제한 · 옛 Expo 빌드 지우기).

## 2026-11-09b — 모바일 앱 웹 판(디자이너용) · EAS Hosting `https://nextspot.expo.app` · 시트 반영 preview APK

- 도구·브랜치: Claude Code(i7, 구현 2 · 독립 검토 1) / `yunseong` · 커밋 `fc99dcd`·`dbe498f`·`3a38113` + 이 기록.
- 한 것: Appetize 무료(월 30분·세션 3분)로는 디자이너가 오래 못 써서 웹 판을 만들었다. ① 웹 지도 = 카카오 JS SDK(`features/map/NextSpotMap.web.tsx`·`kakaoWeb.ts`, 키 `EXPO_PUBLIC_KAKAO_MAP_KEY` — 웹 앱과 같은 값) ② 웹 실행 수리 — `web.output` `single`(하이드레이션 #418 제거), expo-sqlite 저장소 설치를 네이티브 전용 파일로, 데스크톱은 430px 가운데 기둥, `Alert`→`window.confirm`, 카카오맵 길안내 https 직행, 위치 거부 배너 ③ 검토 Med 1(실패한 SDK 태그 재사용) 수정 `3a38113`. EAS Hosting 운영 배포(`dist` → `eas deploy --prod`). preview APK `0e946bf4`(시트 반영, `8021caf`).
- 검증: mobile tsc · 테스트 68 · check:shared · expo-doctor · export(웹·안드로이드). Playwright 412×915·1440×900 흐름 전부 + 8분 켜 두기(오류 0). 검토 → 네이티브 회귀 없음, High 0.
- 다음·미결: 웹은 시트 본문 마우스 끌기가 안 된다(손잡이·휠은 됨). 개발 모드 접근성 prop 경고 다수(운영 빌드엔 없음). 웹 재배포 = `apps/mobile` 에서 `npx expo export --platform web` → `npx eas-cli deploy --prod`.
- 사람 작업: 카카오 JS SDK 도메인 · Render `ALLOWED_ORIGINS` 에 `https://nextspot.expo.app` 추가 — **11-10 사용자가 끝냄**(아래 11-10b 에서 확인).

## 2026-11-09 — 모바일: 배포 빌드 지도 버그 · SDK 57 패치 · 추천 시트·여정 카드 한 판(검토 3회)

- 도구·브랜치: Claude Code(i7, 구현 3 · 독립 검토 4회) / `yunseong` · 커밋 `c23ded5`..`d5c0269` + 이 기록. 갤북↔i7 인계 문서는 git 제외 `scratch/`.
- 한 것: ① preview·출시 빌드 지도 안내 판 — Expo 가 공개 설정에서 `android.config` 를 지워 `MAP_AVAILABLE` 이 늘 거짓이었다 → `extra.googleMapsConfigured`(불리언) `c23ded5`. preview 실기기 지도 확인(사용자). ② SDK 57 패치 6개 `e7ac629`(expo-doctor 21/21). ③ 사용자 요청: 추천 시트는 높이와 상관없이 같은 내용(끄는 만큼 이어서 보임, 놓으면 3단 정렬), 가장 낮은 높이는 머리+첫 행동 줄을 재서(글자 1.6배까지), 펼친 뒤에만 예측 API. 여정 카드도 접은 판 없이 남은 자리만큼 + 스크롤. EAS preview `381cf7de`·development `edf9d84d`(폰에 설치). 원격 `claude/pin-supabase-2-33` 삭제(병합됨). i7 시스템 PATH 의 옛 adb 제거.
- 검증: mobile tsc · 테스트 65 · check:shared · expo-doctor · export. 에뮬레이터(폰·360×780·폴드 크기·글자 1.0/1.3/1.6). 검토 4회 → High·Med 0.
- 다음·미결: 실기기 미확인 — 상황 변경 입력 중 키보드(AI 동의 필요)·위치 점·구글 로그인 복귀·TalkBack. **Metro 8081 파일 감시가 반복해서 멈춘다**(옛 번들을 준다 — `--clear` 재시작으로 임시 해결, 원인 미조사). 한 폰에 EAS 빌드와 로컬 빌드를 번갈아 깔면 서명이 달라 설치가 거부된다 — 폰에는 EAS 빌드만. P0 ③ PR #31 설명·리뷰어(진석 님 GitHub 아이디 필요) · P1 개발 빌드 첫 실행 반복 · 계획 iOS 항목 정리.
- 사람 작업: 진석 님 GitHub 아이디 · Play Console 계정 확인. Supabase Redirect·익명 30/h 줄은 지웠다(11-05 완료).

## 2026-11-08 — 갤럭시북 앱 실행 환경 · 팀원용 preview APK · App Store 폐기 · 개발 중 첫 실행 반복 요청

- 도구·브랜치: Claude Code / `yunseong`(`01edd15` — supabase 2.33.0 고정은 사용자가 클라우드 세션으로) · 커밋 이 기록(문서)만
- 한 것: 두 번째 PC(갤럭시북)에 앱 실행 환경 — `apps/mobile/.env.local`(공개 값 + `Expo_Token_for_Claude`), EAS preview APK 빌드 `d5b58709`(팀원 설치 링크), 로컬 개발 빌드 → Z Fold7 설치(USB `adb reverse tcp:8081`). **로컬 빌드는 JDK 21 로**(`C:\Program Files\Java\jdk-21.0.11`) — JDK 25 는 react-native-screens·worklets 의 `configureCMakeDebug` 가 'restricted method' 경고로 실패한다(`--enable-native-access` 로도 안 됨). 갤럭시북에서는 `npx` 캐시가 깨져 eas-cli 를 따로 설치해 썼다.
- 결정(사용자): **App Store 출시 폐기 — Play 스토어만.** `MOBILE_APP_PLAN.md` 의 iOS 항목(TestFlight·4.8·Apple 로그인 철회·진석 님 Apple 권한)은 더 진행하지 않는다(계획 본문 정리는 아직).
- 다음·미결: ① **개발 빌드에서 게스트 세션을 기기에 남기지 않기(사용자 요청, 미구현)** — 지금은 Supabase 세션(`lib/core/supabase.ts` `storage: globalThis.localStorage` = expo-sqlite)과 첫 실행 표시(`features/onboarding/firstRunCore.ts` `INTRO_SEEN_KEY`·`SETUP_SEEN_KEY`)가 재실행에도 남아 취향 조사 화면이 완전 첫 설치에만 뜬다. 개발 중에는 같은 폰에서도 매번 첫 실행 흐름을 검사할 수 있어야 한다. 운영 빌드는 지금 동작 유지(`__DEV__`·`APP_VARIANT=development` 로 가른다). 주의: 실행마다 새 익명 로그인을 하면 익명 한도 30/h(IP)와 운영 DB 의 빈 게스트 행이 늘어난다 — 세션은 두고 첫 실행 표시만 지우는 방식이나 개발 메뉴 '첫 실행 다시 보기'도 함께 검토. ② preview APK(링크 설치)에서 지도가 안 나온다는 사용자 보고 — 같은 패키지·EAS 키(SHA-1 `C8:94…`)라 키 제한 목록·preview 환경 변수부터 확인. ③ 아이폰 팀원 열람은 Appetize(독립 실행 APK 필요) 또는 웹 export(반나절~하루 추정) 중 미정.
- 사람 작업: Play Console — 진석 님 개발자 계정 등록 여부·종류·생성일 확인 후 사용자 초대(로그인만으로는 개발자 계정이 되지 않는다).

## 2026-11-05 — 모바일 3단계: 홈 여정 카드·내 위치·폴드 펼친 화면 · Z Fold7 실기기 연결

- 도구·브랜치: Claude Code(구현 1 · 작은 수정 Sonnet 1 · 독립 검토 3회) / `yunseong` · 커밋 `77684e8`..`890b093` + 이 기록
- 한 것: 여정 카드는 한 번에 하나(방문 확인 먼저), 시트 위 남은 높이 안에서 스크롤, 넓은 화면은 560dp 열. 감출 때는 떼지 않는다(상태 유지). 위치 점·'내 위치로'는 약관 동의+허용일 때만, 거부 상태별 흐름. 줌 대응 실측 고정. 대기 머리글 중복·웹 `userData` 대기열 키. Maps 키 Android 앱 제한 적용(사용자) 뒤 지도 정상.
- 검증: mobile tsc · 테스트 62 · check:shared · expo-doctor · export · i18n · web test. 검토 3회(Med 3 → 0). 화면 확인은 에뮬레이터(폰·폴드 크기). 위치 점·키보드는 실기기 미확인.
- 다음·미결: 실기기에서 위치 점·구글 로그인 복귀·펼친 화면 확인 → 4단계. 오류 URL 이 `seenCodes` 에 안 남는 OAuth 틈(결정 필요). Metro 8081 감시가 죽어 8082 를 쓴다.
- 사람 작업: Supabase Redirect `nextspot://**`·익명 30/h 는 사용자가 저장(11-05). 남은 것: 진석 님 권한(Apple $99 가입 여부 확인 포함)·법무 검토.

## 2026-11-02d — 모바일: EAS 연결 · 지도 키 · 첫 클라우드 개발 빌드

- 도구·브랜치: Claude Code / `yunseong` · 커밋 `c929e52` + 이 기록
- 한 것: EAS 프로젝트 `@oys030408s-team/nextspot`(로봇 사용자 토큰은 `apps/mobile/.env.local` 의 `Expo_Token_for_Claude`, 명령마다 `EXPO_TOKEN` 으로). Supabase 공개 값·`GOOGLE_MAPS_ANDROID_API_KEY` 는 EAS 환경 변수(3환경). 에뮬레이터에서 실제 구글 지도 확인. development APK 빌드 `66dad613`.
- 서명 SHA-1(지도 키 제한용, 비밀 아님): EAS 업로드 키 `C8:94:4D:49:95:9E:8F:96:E2:52:24:DB:BD:98:4D:14:34:2F:35:DF` · 로컬 debug `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` · Play 앱 서명 키는 콘솔 등록 뒤 추가.
- 다음: Z Fold7 실기기 확인 → 3단계(지도 줌 보정·위치 마무리) → 4단계(진석 님 스토어 권한).

## 2026-11-02c — 모바일 2단계: 관광객 화면 전부 이식 · 검토 3렌즈 반영(에뮬레이터 실데이터 확인)

- 도구·브랜치: Claude Code(화면 묶음 에이전트 7 — 반복 이식 Sonnet · 인증 Opus, 검토 Opus) / `yunseong`
- 커밋: `6003a0c`..`bb60ae3` + 이 기록. 묶음·통합·수정 커밋은 [`MOBILE_APP_PLAN.md`](../MOBILE_APP_PLAN.md) §9.2 진행표.
- 한 것: 홈 지도·추천 카드 시트·여정/방문 확인·대안·코스·대기·저장·마이(+7)·로그인·첫 실행(소개 → 위치기반서비스 약관 동의 → 첫 설정). 위치는 약관 동의 없으면 읽지도 묻지도 않는다. 외부 AI(Upstage)로 문장을 보내는 3곳은 첫 사용 허락. 앱 처리방침을 앱 사실로 바꾸고 초안 [`MOBILE_PRIVACY_DRAFT.md`](../MOBILE_PRIVACY_DRAFT.md)(법무 검토 전). 문구 126키 4로케일, 웹 키 검사가 앱도 본다. 안드로이드 구글 지도는 키 없으면 앱이 죽어 키 없는 빌드는 판만 그린다.
- 검증: mobile tsc · 테스트 62 · check:shared · expo-doctor · export · web lint 0 error(148)·test·build · 에뮬레이터 실데이터 흐름. **실수**: `be63804`·`7a49c64`(빨간 테스트)와 `03138ca`(문구 파일 빠짐)를 푸시했다 — 다음 커밋에서 고쳤다(게이트 명령의 실패 코드 유실·없는 경로로 git add 실패).
- 다음·미결: 3단계는 Google Maps 키, 4단계는 Expo 조직·진석 님 권한 대기. 위치정보법 서버 요건과 접속 로그 좌표(M22)는 법무 확인 뒤. 웹에도 같은 버그 하나(`userData.ts` 에 `nextspot_saved_pending_deletes` 없음).
- 사람 작업: "사람 작업 대기" 모바일 ①·② + Supabase Redirect URL `nextspot://**`.

## 2026-11-02b — 모바일 1단계: Expo SDK 57 뼈대 · 공용 층 4개 · 탭 셸(에뮬레이터 확인)

- 도구·브랜치: Claude Code(공용 층 에이전트 4 · worktree) / `yunseong`
- 커밋: `79b8426`..`381b70e`(뼈대 · 테스트 실행기 · 지도 래퍼 · 플랫폼·문구 · 데이터·세션 · 디자인 시스템 · 탭 셸) + 이 기록
- 한 것: `apps/mobile`(루트 workspaces 에서 뺀 독립 패키지, 루트 lock 은 한 줄). 웹 `lib` 순수 모듈 23개를 복사 없이 공유하고 의존 폐포 검사로 지킨다. Android SDK·에뮬레이터를 이 PC 에 설치(관리자 권한 없이)하고 로컬 개발 빌드로 탭 5개 셸을 확인했다. 진행표는 [`MOBILE_APP_PLAN.md`](../MOBILE_APP_PLAN.md) §9.2 아래.
- 검증: mobile tsc · 테스트 16 · check:shared · expo-doctor 21/21 · expo export android · 에뮬레이터 화면. CI 에 `mobile` 잡 추가.
- 다음·미결: 공용 층 검토 3렌즈(진행 중) 반영 → 2단계 화면 이식. 문서 `DEPLOY_AND_ENV.md` 의 운영 API 주소가 옛 오리건이다(앱은 nextspot-t2ib). 글꼴 TTF 6개(약 16MB)는 부분 집합으로 줄일지 출시 전에 정한다.
- 사람 작업: Expo 조직(M6) · Google Maps 키(A21) · Supabase 익명 한도 30/h(A7') — "사람 작업 대기".

## 2026-11-02 — 모바일 앱 계획 답 반영 · CI 시계 의존 테스트 수정

- 도구·브랜치: Claude Code / `yunseong`
- 커밋: `d9c6ad4`(테스트) + 이 기록(문서)
- 한 것: 사용자 답을 [`MOBILE_APP_PLAN.md`](../MOBILE_APP_PLAN.md) 에 반영 — SDK 는 57 로 시작(스토어 빌드 조건을 맞추는 가장 낮은 버전, 2027-04 iOS 27 SDK 전에 58 이상으로), CAPTCHA 끔 확정, 폰 Z Fold7(접힘·펼침 점검 추가)·에뮬레이터 허락, 지도 키는 사용자 Google Cloud, 게스트 문의에 선택 이메일 칸 권장. CI api 잡이 11-02 부터 실패 — S4 때 넣은 보정 라우트 테스트가 고정 날짜 표본을 실제 시계 28일 창으로 잘라 `rank_gate` 가 'insufficient' 가 됐다. 라우트 경로도 고정 시각을 쓰게 테스트만 고쳤다.
- 검증: api ruff · pytest 4004 · check-docs. 다른 파일의 시계 의존 테스트를 찾으려던 시계 이동 실행은 도구 충돌로 접었다(CI 로 잡는다).
- 다음·미결: Expo 조직(M6) 생기면 모바일 1단계. 고정 `NOW` 를 쓰면서 라우트는 실제 시계를 쓰는 테스트가 다른 파일에도 있을 수 있다.
- 사람 작업: "사람 작업 대기" 11-01 모바일 ① 갱신(Expo 조직 · Google Maps 키).

## 2026-11-01c — 모바일 앱(iOS·Android) 재구현 계획(검토 대기)

- 도구·브랜치: Claude Code(조사 에이전트 4 — 화면 목록 · 웹 전용 의존성 · 공유 가능 로직 · 외부 규정) / `yunseong`
- 커밋: 이 기록 포함 1건(문서만 — 코드·스키마 무변경)
- 한 것: 사용자 요청 "현재 NextSpot 을 모바일 앱으로 재구현 — 범위·프레임워크·작업 방식 문서화"(조건: Expo · WebView 금지 · 지도 교체·위치 권한 문구 · EAS → TestFlight·Play 비공개 테스트, 진석 님 권한). [`MOBILE_APP_PLAN.md`](../MOBILE_APP_PLAN.md): v1 = 관광객 화면 전부(사장님·관제·개발자는 웹), Expo SDK 58(첫날 호환 확인, 막히면 57) + Expo Router + react-native-maps(래퍼로 교체 가능), 스타일은 NativeWind·Uniwind 확인 뒤, 웹 `lib` 순수 모듈 97개는 복사 없이 import, `apps/mobile` 은 루트 workspaces 에서 뺀 독립 패키지, 위치 권한 문구 4로케일 초안, 스토어 심사 점검표(4.8 Apple 로그인·토큰 철회, Play 12명×14일, 위치정보법 확인), 에이전트 단계 1~5.
- 검증: 레드팀 에이전트 1개가 코드·공식 문서로 반박 검토(높음 6 · 중간 7 · 낮음 10 — 전부 반영). 결론을 바꾸는 지적은 코드로 재확인: 웹 `lib` 순수 모듈 일부가 API·Supabase 클라이언트를 import(→ Metro 어댑터 치환), 재설정 메일이 PKCE 라 다른 기기에서 실패(→ `token_hash` + `/auth/confirm`), 접속 로그·추천 기록 거리로 위치가 남음(→ M22), 위치 권한 안내 화면은 버튼 하나(Apple HIG). check-docs.
- 다음·미결: ★ 질문 답 → 1단계(호환 확인 · 해석 설정 · Expo 뼈대 + 공용 층 에이전트 3). 위치정보법 법무 확인은 웹에도 걸린다(사람 작업 모바일 ②).
- 사람 작업: "사람 작업 대기" 11-01 모바일 ①(계획 검토 · 스토어 권한 준비) · ②(위치정보법 확인). 10-31c ⑤(Turnstile 켜기)는 M7 답 전 보류 표시.

## 2026-11-01b — 서울 테스트베드 S4: 분산 결정 재생 평가(오프라인) · 지표 약점 4건 보완

- 도구·브랜치: Claude Code(ultracode 워크플로 21 에이전트 + 수정·독립 재검토 에이전트) / `yunseong`(S3 위, main 미반영)
- 커밋: `eec81e5`(KST 달력 · 지표 보완) · `66d6ab9`(재생) · `54f0c43`(리허설 화면) + 이 기록(문서)
- 한 것: 사용자 지시 "홍대 1차 결과까지, 종로는 재실행만 가능하게". 읽기 전용 반출 SQL → CSV 검증 로더(운영 수집 사슬 그대로) → 실제 엔진 경로 재생(미래 정보 없음, 도보 상한 20분 · 라우터 이동) → V3(대안 2곳 이상 결정에서 엔진 − 가장 가까운 곳, 판정 하한 = min(날짜 블록 부트스트랩, 날짜 군집 t)) · V2 절제 · V4 예보 대 지속 → JSON·마크다운·화면 요약. 판정 인자는 CRITERIA 해시(지금 `bc852a570864`, 홍대 검토 뒤 고정)로 묶고, 종로 확인 실행은 `--expect-criteria` 필수 · 커밋 안 된 변경이면 거부. 설계·결정 규칙·한계는 [`SEOUL_TESTBED_PLAN.md`](../SEOUL_TESTBED_PLAN.md) §6 'S4'.
- 검증: 3렌즈 반박 검증 → 수정 2라운드 → 남은 Med 3건 수정 → 독립 재검토(누설·선택 편향·실행 가능성 — High 0, Med 2) → 수정. 합성 홍대 40일·종로 16일을 두 번씩 돌려 바이트 동일, 깨끗한 복제본에서 종로 확인 실행 명령 종료 0. 마지막 트리에서 api ruff · pytest 4004 · build_reset(무변경) · check-docs · web lint 0 error(경고 148 그대로)·typecheck·test 131·build. e2e 는 CI.
- 다음·미결: 홍대 CSV 를 받으면 `run --label pilot` → 1차(예비) 결과 보고 · 집계 요약만 커밋(원본 CSV 금지) → 기준 해시 고정. 홍대는 엔진이 가장 가까운 곳과 갈릴 수 있는 출발지가 홍대 관광특구 하나라 예비·참고 결과다. 결정 대기 Q-S4-1~11 은 기본값으로 돈다. 보정 순위 관문은 보고 전용(Q-S4-3).
- 사람 작업: "사람 작업 대기" 11-01 S4 ①(홍대 반출) · ②(종로 확인 실행).

## 2026-11-01 — 서울 테스트베드 S3: 개발자 전용 내부 지역 · 구역 실측 엔진 연결 · DB 지역 격리

- 도구·브랜치: Claude Code(ultracode 워크플로 24 에이전트 + 수정·검토 에이전트) / `yunseong`(`0747801` 위, main 미반영)
- 커밋: `cc6b299`(DB 격리·region-guard) · `40d6034`(서울 적재·매핑) · `b563db2`(API 지역 판정·엔진) · `50ed9b8`(리허설 화면 개발자 전용) · `d22aeef`(웹) + 이 기록(문서)
- 한 것: 사용자 결정 — 서울은 **developer 만**(admin·심사 계정 포함 그 밖은 0), 서울에선 제보·자리 알림·타임세일·공유·경주 전용 위젯 끔, region-guard 자동 비활성화 켬, 인사동 유지, 순위는 절대 단계. 엔진 검증(리허설) 화면도 서울 실측을 보여 개발자 전용으로 바꿨다(사용자 확인: 관광공모전이 끝나 심사 계정 노출은 필요 없다). 설계·동작은 [`SEOUL_TESTBED_PLAN.md`](../SEOUL_TESTBED_PLAN.md) §6 'S3' 와 커밋 본문.
- 검증: 6 작업 묶음 구현 → 통합 → 4 렌즈(보안·경주 불변·엔진·웹) 반박 검증 → 수정 3회 → 남은 Med 4건·Low 다수를 API·웹 에이전트가 고치고 다른 검토자 2명이 다시 봄(High·Med 0 까지). 마지막 트리에서 api ruff · pytest 3739 · web lint 0 error(경고 148 그대로)·typecheck·test 131·build · build_reset(추가만) · check-docs. 마이그레이션은 PGlite 시나리오(57+ 검사)만 — 실 Supabase 미시험. e2e 는 바뀐 spec 만 로컬, 전체는 CI.
- 다음·미결: 받아들인 잔여 — ① developer 에서 강등된 사람은 자기 서울 추천 행을 브라우저로 계속 읽는다(RLS 소유자 절) — 강등 때 그 행을 지우거나 라벨을 바꾸는 것은 사람 판단 ② 운영 PostgREST 가 임베드 JSON 경로 필터를 받는지 미확인(model-trust 는 실패하면 닫힌 쪽 폴백) ③ 내부 지역 `pack` 을 쓰는 효과 일부(saved 등)는 재확인 때 다시 돈다(무해). S4(재생 평가)는 사용자가 ultracode 로.
- 사람 작업: "사람 작업 대기" 11-01 S3 ①~⑥(사전 확인 쿼리 · 적용 순서 · region-guard · 시험 계정 비밀·적재 · 구역 경계 · 리허설). 계획의 Render 변수 `INTERNAL_REGION_*` 는 없다(코드에 developer 고정).

## 2026-10-31c — 서울 테스트베드 S1·S2·S5·S6 + 게스트 답 그림자 모드(D3) + 문서 답변

- 도구·브랜치: Claude Code / `yunseong`(`4c31b0b` 위, main 미반영)
- 커밋: `47ee20c`..`c1daf72`(12건 — 문서 `47ee20c`·`ef04eef`·`45f5dc9`·`eb3a88b` · 서울 `b6cb50a`·`20096dd`·`c534783`·`65a45ff`·`4052f68`·`22ecc1d`·`8c0de61` · D3 `c1daf72`) + 이 기록(문서)
- 한 것: 상세는 커밋 본문 · [`SEOUL_TESTBED_PLAN.md`](../SEOUL_TESTBED_PLAN.md) §6 진행표 · [`PRODUCT_EVALUATION_PLAN.md`](../PRODUCT_EVALUATION_PLAN.md) §7.
  - 문서 답: 두 계획 문서에 사용자가 단 답·질문(A1·A2·A6·A3·A3', S0 A~E 결과)에 답하고 반영했다. D6 확정(도착 확인 때 쿠폰), D3 은 '받되 2주 그림자 모드 뒤 실시간 여부 결정'. S0 은 사용자 SQL 로 끝났다(5곳 09-20부터 10분, `140000` 적용).
  - 서울: S1 공급원 층 `services/crowd/` + 구역 표 `20261031120000` + 수집기 이중 저장 · S2 9곳(종로 4곳, '인사동'만 — 확인 필요) · 주기 재설계(홍대 권역 10분 · 종로/검증 30분, 주 720 · 최악 864회/일, 동시 조회 4, 조회 45초·실행 80초 마감) · S5 [`CROWD_DATA_CONTRACT.md`](../CROWD_DATA_CONTRACT.md)·통신사 어댑터 틀·합성 격자·계약 테스트 · S6 관리자 '실시간 데이터 리허설'(`pipeline`·`decision_quality`).
  - D3: 게스트 방문 확인 답은 `guest_shadow`(DB 트리거가 `is_anonymous` 로 분류) · 게스트 방문 답에 1인 1표(등록 사용자는 제한 없음) · 네트워크 키(대역 HMAC, 30일 pg_cron) · 측정 `GET /admin/metrics/guest-answers` · 스위치 `GUEST_CROWD_ANSWERS_LIVE`(꺼짐) · Turnstile 기반(키 있을 때만). 구현마다 렌즈가 다른 독립 검토를 돌렸고 `c534783`·`4052f68`·`22ecc1d`·`8c0de61` 이 그 수정이다.
- 검증: 마지막 `c1daf72` 에서 api ruff · pytest 3267 · OpenAPI(추가만) · build_reset(추가만) · web lint(0 error)·typecheck·test 118·build · check-docs. 마이그레이션은 PGlite 시나리오만(실 Supabase 미시험). **커밋 메시지 정정**: `c534783` 의 'pytest 3221' 은 S6 변경이 함께 있던 트리에서 센 값이다. 같은 커밋의 '조회 최악 85초 → 35초' 에서 실제 이전 기본값은 버킷당 6곳(75초)이었고, 35초는 `4052f68` 이 마감(조회 45초 · 실행 80초)으로 다시 고쳤다.
- 다음·미결: main 반영은 오늘 밤 KST(API 먼저 → 웹, 마이그레이션은 API 배포 직후 — 위 "배포 상태"). **S3(엔진 연결)·S4(재생 평가)는 사용자가 ultracode 로 직접** 한다. D3 실시간 전환은 `130000` 적용 2주 뒤 측정으로 정한다. `c1daf72` 보안 검토 지적은 후속 커밋에서 고쳤다. 실시간 전환 전 결정할 것: 게스트+계정 혼합 일치의 약점(L3), 버린 시도의 측정 누락(L7), DB 동작의 CI 검증(L8). S5 남은 결정: 분위수 기준('평소 대비'·'절대 붐빔') · 잠정 임계값.
- 사람 작업: "사람 작업 대기" 10-31c ①~⑧(Render 서울 대상지 변수 · 마이그레이션 2개 · 종로 이름 확인 · Turnstile · 처리방침 · 2주 뒤 전환 결정 · 인사동 확인). 해결된 '서울 수집 0건'·`140000` 적용 줄은 지웠다(S0 확인).

## 2026-10-31b — 승인 없이 할 수 있는 개선안 착수(관제·사장님·추천·영업시간) · 모두의 창업 로컬 트랙 1R 정정

- 도구·브랜치: Claude Code / `yunseong`(`e5703d6` 위, main 미반영)
- 커밋: `a648898` · `fe80cda` · `cfbb1fe` · `9f3c77f` · `5af16c7` · `7a94335` · `97bc930` · `9b65fbe` · 이 기록(9건)
- 한 것: 사용자 지시로 [`PRODUCT_EVALUATION_PLAN.md`](../PRODUCT_EVALUATION_PLAN.md) 개선안 중 결정·사람 작업이 필요 없는 것을 네 에이전트(추천 코어 · 관광객 웹 · 관제 · 사장님)로 나눠 구현하고, 렌즈가 다른 검토 에이전트로 거듭 검증했다. 항목별 상태·후속은 §7.
  - 관제: 운영 화면의 시나리오 값 제거 · 근거 없으면 안전 '판정 불가' · 효과 지표 재정의 · 관리자·개발자 계정 제외. 사장님: 성적표(노출·도착·길안내 정의, 직전 기간 대비, 7/30일, 세일 비용 안내).
  - 추천·관광객: 일요일 휴무 오판 수정 + 웹·API 공용 판정표 · 확인 등급이 모자라면 다음 등급으로 채움(음식점·카페 요청만, A4) · 수락 기록 · '대신 갈 곳 보기' · 유모차 분리 · 임팩트 정리. 영업시간 해석은 운영 대비 나빠진 날 154 → 0(정답지), 보류 세트 꼭 고칠 1건까지 6차에 걸쳐 고쳤다.
  - 문서: 공모전 우수상 · 실서비스 창업 방향 · [`SEOUL_TESTBED_PLAN.md`](../SEOUL_TESTBED_PLAN.md) 재작성(경주 통신사 데이터로 공급원만 바꾸는 구조). 모두의 창업은 사용자 정정으로 **로컬 트랙 1라운드**로 고치고 수상·상용화 선정 취소 조항이 1R 에도 걸린다고 정리했다.
  **동작 변경(공개)**: 효과 지표·임팩트·사장님 노출 숫자가 전보다 작다(정의가 엄격해짐, 의도). 웹이 `stroller` 를 보내므로 **API 먼저 배포**해야 한다(옛 API 는 422 — 웹이 한 번 빼고 다시 보내긴 한다).
- 검증: api ruff · pytest 3028 · OpenAPI 스냅샷(필드 삭제 없음) · web lint(0 error)·typecheck·test 117·build · check-docs · 스키마 파리티. CI e2e 는 `5af16c7` 에서 사장님 화면 key 중복으로 2건 실패 → `97bc930` 에서 고침(로컬 CI 조건 42건 통과).
- 다음·미결: main 반영은 사용자 지시 뒤 KST 밤, **API(Render 수동 배포) 먼저 · 웹 바로 뒤**. 보류: P0-2(D3) · P0-6(D8) · P1-3(서울 — Q1~Q8 답 받음, Q2·Q6 수정안 확인과 S0 A~D 결과 뒤 S1) · P2·P3. 후속 목록은 §7.
- 사람 작업: 모두의 창업 조항 서면 확인(위 "사람 작업 대기" 첫 줄 — 로컬 트랙 2R 마감 · 사업자등록 의무 확인 포함).

## 2026-10-31 — 제품 평가·다음 작업 계획 + 서울 테스트베드 이해 정리(검토 대기)

- 도구·브랜치: Claude Code / `yunseong`(`e8b64ed` 위)
- 커밋: 이 기록 포함 1건(문서만 — 코드·스키마 무변경)
- 한 것: 사용자 요청으로 공모전 이후 할 일을 정리했다.
  - 평가 기준: 2026 공고문 원본 배점(가점 2종·PT 상위 5팀 포함)에 다른 대회(범정부 공공데이터·AI 창업, 병무청 합동, 서울시 빅데이터, 예비관광벤처, 혁신제품)와 품질 프레임워크(Nielsen·ISO 25010·KRDS·KWCAG·UNWTO·ETIS)를 더했다.
  - 평가: 관광객·사장님·기관·공통 관점을 각각 다른 검토 에이전트가 코드 근거로 채점했고, 핵심 주장은 메인 세션이 다시 확인했다.
  - 결과: [`PRODUCT_EVALUATION_PLAN.md`](../PRODUCT_EVALUATION_PLAN.md)(평균 관광객 2.6 · 사장님 2.1 · 기관 2.0 · 공통 3.0, Phase 0~3, 결정 D1~D7).
  - 서울 건은 문서·코드만 읽고 [`SEOUL_TESTBED_PLAN.md`](../SEOUL_TESTBED_PLAN.md)(검토 대기)로 정리했다. 요지: 지금까지는 추정기 검증이고, '분산 알고리즘 유효성'은 새 평가 층(분산 결정 재생)이 필요하다. 질문 10개가 있다.
  - 색인의 `CONGESTION_ENGINE_PLAN.md` '초안' 표기를 바로잡았다.
- 검증: check-docs. 일요일 휴무 오판은 `open_status_at_arrival` 직접 실행으로 재현했다(위 "알려진 이슈").
- 다음·미결: 사용자 검토 뒤 Phase 0(일요일 휴무 버그 · 게스트 방문 확인 체감 혼잡 · 운영 시나리오 값 제거 · 안전 '판정 불가' · 문구 정리)부터.
- 사람 작업: Phase 0-7 의 세 건(`JWT_SECRET` 시크릿 · Render Deploy Hook · 서울 수집 점검 SQL)은 이미 "사람 작업 대기"에 있는 항목이다.

## 2026-10-30 — 게스트(익명 세션) 혼잡·영업 제보 차단 + IP·시설당 한 계정

- 도구·브랜치: Claude Code / `yunseong`(main `168f979` 위)
- 커밋: 이 기록 포함 1건(API·웹·API 테스트·문서, 스키마 무변경)
- 한 것: 보안 진단 '중 — 게스트가 혼잡 근거를 오염'(사용자 결정: 완전 차단). `POST /reports/congestion`·`/reports/availability` 가 새 가드 `authz.get_registered_user`(JWT `is_anonymous`, DB 안 읽음)로 게스트를 403. 계정 여러 개를 한 단말에서 돌려 '두 사람의 일치' 를 꾸미지 못하게 **IP·시설당 한 계정 30분**(DB 교차검증 창과 같은 길이)을 더했다 — 처음엔 IP 쪽도 쿨다운 길이(5분·1분)로 걸었는데, 리뷰 에이전트가 '두 번째 계정이 5분 1초 뒤에 보내면 그대로 corroborated' 임을 짚어 바꿨다. 같은 리뷰로 검사→기록 사이 await 경합(동시 두 계정이 함께 통과)도 닫았다(`_reserve_report_slot` 이 await 없이 자리를 잡고, 저장 실패면 되돌린다). 네 라우터에 복제돼 있던 XFF 해석은 `app/core/client_ip.py` 하나로. 웹: 혼잡 제보 403 → '로그인 후 제보할 수 있어요'(기존 키). 영업 상태 확인이 403(게스트)·429(같은 네트워크 다른 계정)면 답을 서버에 남기지 않고 그 화면에서만 수락·제외를 잇는다(`RecommendationCard` · `explore/recommend` — 영업시간 미확인 가게의 '바로 갈래요' 가 막히지 않는다).
  **동작 변경(공개)**: 게스트는 혼잡을 제보할 수 없고 '방문객 n분 전' 칩·제보 쿠폰 보상은 계정 사용자 제보로만 채워진다. 같은 와이파이·같은 공인 IP(통신사 CGNAT 포함)의 두 번째 계정은 같은 장소를 30분 동안 제보할 수 없다(혼잡 → '잠시 후 다시', 영업 → 그 화면에만 적용). 로그인 사용자의 제보에서 역할 조회가 빠졌다(전보다 DB 읽기 1회 적음).
- 검증: api ruff · pytest 2497 · 새 테스트 6건(게스트 403 두 경로가 DB·프로필 조회 전에 끝남 · 30분 창이 사용자 쿨다운 뒤에도 유지되고 닫히면 풀림(두 경로) · IP 를 바꿔도 사용자 쿨다운 유지 · INSERT 시점에 자리가 이미 잡혀 있고 실패하면 되돌림) · OpenAPI 스냅샷은 두 경로 설명 문구만 · web lint(0 error)·typecheck·test·build · check-docs.
- 다음·미결: main 반영은 사용자 확인 뒤 KST 밤(API 변경 — Render 자동 배포가 안 되므로 반영 뒤 Manual Deploy 또는 Deploy Hook, "사람 작업 대기" 첫 줄). XFF 방향 관측(보안 진단 '중')은 그대로 — Render 가 hop 을 덧붙인다면 IP 규칙이 '전원 한 키' 가 되어 한 장소를 30분에 한 계정만 제보하게 된다(관측 전 위험). IPv6 는 /64 안에서 주소를 바꿔 IP 규칙을 피할 수 있다(정규화 미구현). 영업 확인 안내문(`card.hoursCheckPrivacy` '…만 기록해요')은 게스트에게는 기록하지 않는 경우라 과소가 아닌 과대 진술 — 문구는 그대로 뒀다.
- 사람 작업: 없음(위 배포 항목은 기존 줄).

## 2026-10-24 — 사장님 가게 사진 · '지금 가도 되나' 칩 · 서비스 소개 FAQ · 대기 카드 가로 넘김

- 도구·브랜치: Claude Code / `feat/merchant-photos-1024` · `feat/admin-photo-takedown-1024` · `feat/usage-summary-1024` 외(PR #23~#26·#28 은 이미 main)
- 커밋: 이 기록 포함(웹·스키마·API 테스트·문서, API 코드 무변경)
- 한 것: 디벨롭 로드맵. ① 사장님 가게 사진(PM 10-24: 바로 공개 · 관리자 사후 관리) — 공개 버킷 `facility-photos/<가게 id>/`, 올리기·기록은 그 가게의 현재 사장님만(`owns_facility_folder` 스토리지 정책 · `set_merchant_photo` RPC), 내리기는 사장님 또는 관리자(`clear_merchant_photo`). 사진 자리는 `features.merchant_photo`(밤 적재가 `image_url` 은 지울 수 있지만 features 는 병합한다). 사장님 콘솔 '⑤ 가게 사진'(올리기·바꾸기·내리기, 데모는 토스트만), 추천 카드·'지금 출발하면?'은 이 사진을 첫 후보로. ② 같은 날 웹만: 혼잡 칩이 사장님 30분 안 좌석 상태('사장님 5분 전: 자리 여유', #26) · 방문객 2시간 안 제보('방문객 12분 전: 한산', #25)를 먼저 말한다 · `/guide` '이런 분께'·'자주 묻는 질문'(#24, 펼친 채) · `/waiting` 대표 카드 3장 폰 가로 넘김(#23). ⑥ 관제 대시보드 '서비스 이용 현황'(③ 분산 효과 차트 아래) — 관리자 전용 집계 RPC `usage_summary(p_days)`(1~90일, KST): 방문 → 추천 카드 확인 → 바로 갈래요 → 도착 확인 방문자 수와 날짜별 방문자. 행·익명 번호는 밖으로 나가지 않고, 조회가 안 되면 패널이 숨는다.
- 검증: web lint(0 error)·typecheck·test(110)·build · migrations pytest(새 계약 4) · RESET 재생성.
- 다음·미결: 사진 내리기는 관제 > 인프라 맨 위 '사장님이 올린 가게 사진'(PR #29, 사진이 있을 때만 보인다). 웨이팅 '정확한 분' 입력은 API 변경이라 Render 배포 문제("사람 작업 대기" 첫 줄) 뒤로.
- 사람 작업: 없음.

## 2026-10-23 — 익명 이용 분석(우리 DB) — 화면·추천 카드 반응·도착을 센다

- 도구·브랜치: Claude Code / `feat/usage-events-1023`(main `9cf767c` 위)
- 커밋: 이 기록 포함 1건(웹·스키마·API 테스트·문서, API 코드 무변경)
- 한 것: PM 결정(10-23) — 외부 분석 업체 없이 Supabase `public.usage_events` 에 익명 이벤트를 쌓는다. 브라우저는 고른 칼럼에 INSERT 만(읽기 없음, user_id 칼럼 없음), 이벤트 이름은 CHECK 화이트리스트(`lib/usageEvents.ts` 와 같은 목록 — `tests/migrations/test_usage_events_migration.py` 가 대조), 1년 보관(pg_cron 매일 삭제). 웹은 `page_view`(화면 이동) · `rec_shown`(카드) · `rec_accept`/`rec_drive`/`rec_next`/`rec_later`(카드 버튼) · `visit_arrived`/`visit_congestion`(도착 확인) · `congestion_report` 를 운영 주소에서만, 자동화(`navigator.webdriver`)·Do Not Track 은 빼고 2초씩 모아 보낸다. 실패하면 그 탭에서 멈춘다. 개인정보 안내(`/mypage/privacy`)에 '이용 기록' 절을 4로케일로 더하고 '수집하는 정보' 문장을 고쳤다(최종 업데이트 2026-10-23).
- 검증: web lint(0 error)·typecheck·test(110파일)·build · api ruff · migrations pytest 65 · RESET 재생성.
- 다음·미결: 표 적용("사람 작업 대기" 첫 줄) 뒤 실적 확인 — 집계 예시는 마이그레이션 파일 맨 아래. 관제 대시보드 패널은 다음 단계. 익명 INSERT 라 누구나 행을 넣을 수 있다(행 하나 ~1.3 KB 상한) — 쌓임이 이상하면 이 표만 비우면 된다.
- 사람 작업: 표 적용 1회(위).

## 2026-10-22b — LLM(Upstage) 전체 스위치 · 기본 꺼짐

- 도구·브랜치: Claude Code / `chore/llm-off-1022`(main `9bd5584` 위)
- 커밋: 이 기록 포함 1건(API·문서)
- 한 것: PM "당분간 Upstage 꺼놔 — 보여 줄 사람도 없으니". `LLM_ENABLED`(기본 `false`)를 두고 `llm_client.is_enabled()` 가 스위치와 키를 함께 본다. 모든 Upstage 호출이 `chat_text()` → `is_enabled()` 를 지나므로 음성 해석·검색 재작성·조건 해석·사유·브리핑이 전부 기존 키워드·규칙·템플릿 폴백으로 간다(키 없는 운영과 같은 경로). 키는 Render 에 그대로 둔다.
- 검증: api ruff · pytest(테스트는 `tests/conftest.py` 가 스위치를 켜 기존 LLM 경로 검증을 그대로 유지).
- 배포: Render 자동 배포가 일어나지 않아 23:53 KST PM Manual Deploy 로 반영(`deploy.commit=a9ecd921cb02` 확인). 자동 배포 원인은 "사람 작업 대기" 첫 줄. PR #13 의 밤 23시 e2e 수정 두 건은 PR #21 로 따로 뗐다.
- 다음·미결: 다시 켤 때는 Render `nextspot-t2ib` 환경변수 `LLM_ENABLED=true`. `render.yaml` 에는 넣지 않았다 — Blueprint 가 아직 정지된 오리건 서비스(`nextspot-api`)를 가리켜, 그 파일을 고치면 동기화가 그쪽을 건드린다. PR #13(LLM IP 리밋·전역 예산)은 LLM 이 꺼진 동안 급하지 않다 — 그 안의 밤 23시 e2e 수정만 필요하면 따로 뗀다.
- 사람 작업: 없음.

## 2026-10-22 — main e2e 빨간불(10-19~) 정리 · 관제 데모 튕김 수정 · 휴대폰 미리보기 한 줄 줄임 · 오리건 API 정지

- 도구·브랜치: Claude Code / `fix/ci-e2e-1022`(main `b6d428e` 위)
- 커밋: 이 기록 포함 6건(웹·e2e·문서, API·스키마 무변경)
- 한 것: main CI e2e 10건 실패(10-19부터 — 마지막 초록은 10-11 `3a61300`)를 정리했다. ① 관제 로그인 '데모로 둘러보기'가 로그인 화면으로 다시 튕기던 버그 — 레이아웃이 살아 있는 채 경로가 바뀌면 새 경로의 첫 렌더가 옛 데모 판정으로 리다이렉트를 걸었다. `app/admin/layout.tsx` 가 그 경로의 데모 판정을 읽은 뒤에만 보낸다. ② 화살표 검사 5건은 10-19 `1adb704` 로 가치 상자 머리에 들어온 '출발 → 도착' 시간 줄까지 보고 있었다 → 가치 문장(`value-sentence`)만 본다. ③ SPOT 상자 밀림 검사는 카드 등장 애니메이션 중에 기준을 쟀다 → 다 자란 뒤, 멈춘 자리끼리 비교. ④ 1366×650 '상세 정보 펼치기' 2px 넘침(10-21 첫 문장 메뉴·이동 시간 뒤) → 짧은 패널 간격 4→3px. ⑤ 휴대폰 미리보기: 출발·도착을 칩 줄 맨 앞으로 올려 한 줄 줄였다(PM 결정) — 390×844 미리보기 221→193px, 360×640 지도 띠 101→129px. e2e 예산은 ≤195px · ≥125px(이전 ≤190 · ≥180, PM 결정).
- 운영: 오리건 `nextspot-api` 정지(PM, 10-22 저녁 — 503 확인). 정지 뒤 수집 버킷 11:30Z 가 들어온 것을 `area-demand-alert` 수동 실행(age 6.1분)으로 확인 — pg_cron 은 싱가포르로 간다. 싱가포르 `/health` healthy.
- 검증: 실패했던 e2e 15건(테마·로케일 포함) 로컬 통과 · web lint(0 error)·typecheck·test(110파일). PR #19 CI(리눅스) e2e 518 통과 — 10-20 부터 리눅스 글꼴에서만 72px 로 실패하던 768 태블릿 ja 지도 띠도 미리보기 한 줄 줄임으로 통과.
- 다음·미결: `render.yaml` 의 오리건 서비스 정의 정리(Blueprint 동기화가 정지된 서비스를 되살리지 않게 — 별도 결정) 
- 사람 작업: 없음.

## 2026-10-21e — 탭 전환의 중복 테마 갱신 제거

- 도구·브랜치: Codex / `fix/card-detail-and-grants-1021`.
- 커밋: 이 기록 포함 1건(웹·문서).
- 한 것: 탭을 바꿀 때마다 같은 `light` 값을 HTML 테마 속성에 다시 쓰던 동작을 확인하고, 값이 바뀔 때만 기록하도록 수정했다.
- 검증: 실서비스 브라우저에서 전환 5회 모두 속성 변경 → 수정한 로컬 브라우저에서 0회. web lint·typecheck·test(110파일)·build·문서 검사.
- 다음·미결: 배포 후 사용자 기기에서 글꼴 깜빡임 재확인. 실제 글꼴 재로드는 PC Chrome에서 재현되지 않았다.
- 사람 작업: 없음.

## 2026-10-21d — 추천 카드 상세 배치·Supabase 새 테이블 권한

- 도구·브랜치: Codex / `fix/card-detail-and-grants-1021`(main `7dba684` 위).
- 커밋: 이 기록 포함 1건(웹·스키마·문서).
- 한 것: 카드 상세의 대표메뉴 → 운영시간·휴무일(같은 행) → 소개 → 주소·전화번호(같은 행) 순서로 배치. 기존 전화 연결·실시간 갱신 표시 유지. 서울 검증 표에 API `service_role` GRANT를 명시하고 이후 public 테이블의 역할별 권한 선언을 배포 문서에 기록.
- 검증: web lint·typecheck·test(110파일)·build, 스키마 재생성·문서 검사.
- 다음·미결: Vercel 배포와 라이브 화면 확인. SQL의 원격 적용 여부는 별도 확인.
- 사람 작업: 없음.

## 2026-10-21c — 음식점 추천의 메뉴·이동 시간·선택 버튼을 첫 화면에

- 도구·브랜치: Codex / `fix/rail-indicator-round-1020`(main `ca60e7a` 위)
- 커밋: `4ae4274` · `2f1d119` · `24de2ab` + 이 기록 포함 1건(웹·문서만)
- 한 것: 음식점 추천 문장에 실제 메뉴(없으면 음식 종류)와 도보 시간, 확인된 대기 시간이 있으면 식사까지 예상 시간을 표시. 모바일 미리보기의 출발·도착 시각과 세 선택 버튼 문구를 정리하고, 메뉴명은 카드·미리보기 모두 줄바꿈해 끝까지 표시. '일단 킵하고' 뒤에서 버튼 문구 줄바꿈(동작 무변경). 4개 언어 동기화.
- 검증: 첫 커밋은 web lint·typecheck·test·build·관련 e2e·check-docs 통과. 이번 문구·표시 변경은 web build·check-docs만 실행(PM 지시: 간단한 UI는 테스트 생략).
- 다음·미결: Vercel 배포·라이브 화면 확인. 메뉴 원자료가 없는 가게에는 카카오 음식 종류만 표시.
- 사람 작업: 없음.

## 2026-10-21b — 추천 카드의 메뉴 표시 강조

- 도구·브랜치: Codex / `fix/rail-indicator-round-1020`(main `8d4b56b` 위)
- 커밋: 이 기록 포함 1건(웹·문서만)
- 한 것: 추천 카드 전체와 휴대폰 미리보기의 메뉴·음식 종류에 금빛 배경과 테두리, 진한 글자와 큰 아이콘을 적용해 한눈에 읽히게 했다. 메뉴 데이터·순서·접근성 이름은 유지.
- 검증: web build · check-docs. 간단한 UI 변경이라 테스트는 실행하지 않음(PM 지시).
- 다음·미결: Vercel 배포·라이브 카드 확인.
- 사람 작업: 없음.

## 2026-10-21 — 1366×650 지도 추천 카드의 상세 펼치기 노출

- 도구·브랜치: Codex / `fix/rail-indicator-round-1020`(main `ee5bf19` 위)
- 커밋: 이 기록 포함 1건(웹 CSS·문서만, API·스키마 무변경)
- 한 것: 짧은 데스크톱 추천 패널에서 내부 내용 간격을 8→4px로 줄여, 카드의 ‘상세 정보 펼치기’가 스크롤 아래에 가려지지 않고 첫 화면에 보이게 했다. 시간대 표시·지도·운영 링크는 변경하지 않았다.
- 검증: 현재 작업본 별도 서버(3101)에서 1366×650 및 1536×730의 해당 E2E 각 2건 통과 · web build 통과.
- 다음·미결: main 반영 뒤 Vercel 배포 상태 확인. 다른 E2E 실패 항목은 이번 범위 밖.
- 사람 작업: 없음.

## 2026-10-19c — 데스크톱 왼쪽 바를 떠 있는 유리 캡슐 셋으로(iOS 26 탭 바처럼) · /main 지도가 바 뒤까지

- 도구·브랜치: Claude Code / `feat/floating-rail-1019`(main 위)
- 커밋: 이 기록 포함 1건(웹·문서만 — API·스키마 무변경, Render 재시작 없음)
- 한 것: PM "iOS 탭처럼 바를 다 잡아먹지 않고 플로팅" → 계획 승인(캡슐 별도 · /main 만 지도 확장 · 폰은 다음 단계). 왼쪽 레일(76px 흰 막대, 폭 차지)을 fixed 유리 캡슐 셋(마스코트 · 탭 5 · 콘솔 2 + 서비스 소개)으로. 선택 탭은 하얀 유리 알약. nav 는 `pointer-events-none`(빈 곳은 밑을 누른다). `/main` 은 폭을 차지하지 않아 지도가 왼쪽 끝까지, 다른 페이지는 투명 여백 `--rail-gutter`(100px).
  **동작 변경(공개)**: /main 검색·툴바·예측 줄 시작 ≈ +8px(`--rail-gutter` 100px · 지도 가시영역 왼쪽 여백 `DESKTOP_RAIL_GUTTER_PX`) · 다른 페이지 본문 시작 +24px(76 → 100px) · 지도 왼쪽 가장자리 마커가 캡슐 뒤에 가려질 수 있다 · 콘솔 캡슐은 바닥에서 40px 띄워 Kakao 로고를 가리지 않는다.
- 검증: web typecheck · e2e `console-entries` · `fixed-overlays`(캡슐 순서 탭 → 콘솔 → 서비스 소개, 창 안, 라벨이 nav 밖으로 안 나감). 나머지 e2e 는 푸시 뒤 CI.
- 다음·미결: 휴대폰 아래 바도 같은 방식으로 띄울지(`--tourist-nav-clearance` 사용처 25곳이라 따로) · 화면 확인은 PM 이 라이브에서.
- 사람 작업: 없음.

## 2026-10-19b — /main 데스크톱 툴바를 유리 판 두 장으로 분리(카테고리 / 히트맵·♿·주차)

- 도구·브랜치: Claude Code / `feat/split-toolbar-glass-1019`(main `7559795` 위)
- 커밋: 이 기록 포함 1건(웹·문서만 — API·스키마 무변경)
- 한 것: PM "카테고리 층과 히트맵·♿·주차 층을 분리해" → 한 판(`map-toolbar`)이 감싸던 두 줄을 각자 유리 판으로. 바깥 묶음은 칠하지 않고(`pointer-events-none` — 판 사이 틈은 지도를 누를 수 있다) 1판은 칩 폭에 맞게(`md:w-fit`, 언어·시계 묶음 폭만큼은 비운다), 2판은 전체 폭. 휴대폰은 변화 없음(칩마다 유리).
  이어서 PM "하위 범주를 말풍선 모양 유리로" → 2판을 말풍선으로(꼬리 `.glass-tail` 이 위 판의 선택된 상위 칩 가운데를 가리킨다, 칩·언어·폭이 바뀌면 다시 잰다, 판 사이 틈 8 → 16px). 이어서 PM "삼각형이 티가 안 난다 · 투명 바가 출처까지 이어지지 않게" → 꼬리 26×13px 삼각형 · 윤곽선 없이 둘레에 옅은 검정 외부 광선(야간은 옅은 밝은 광선), 출처 칩은 유리 판 밖 오른쪽 끝에 따로(`toolbar-row-2-line` 이 판 + 출처 칩을 담는다, 주차장 탭은 판 없이 출처 칩만).
  **동작 변경(공개)**: 데스크톱 툴바 전체 높이 ≈ 84 → ≈ 100~106px(판 두 장 + 틈 8px) — 추천 열은 재서(`toolbarClearPx`) 그 아래에 놓이므로 겹치지 않는다. e2e `map-time-strip` 의 높이 상한 84 → 104, 유리 단언을 판마다로.
- 검증: web lint·typecheck·test·build · check-docs · e2e `map-time-strip` · 데스크톱 1366/1536 × 4로케일 화면 확인(스텁 지도).
- 다음·미결: main 반영은 PM 확인 뒤(웹만 — API 재시작 없음).
- 사람 작업: 없음.

## 2026-10-19 — /main 지도 위 탐색 층 유리를 더 비치게(라이트 35% · 야간 40%) · 날씨 알약도 유리

- 도구·브랜치: Claude Code / `feat/stronger-glass-1019`(main `f80454c` 위)
- 커밋: 이 기록 포함 1건(웹·문서만 — API·스키마 무변경, Render 재시작 없음)
- 한 것: PM "반투명 유리같이 위에 — iOS 26 가이드처럼" → 10-10 유리(78%)가 밝은 지도 위에서 거의 불투명해 보였다. 라이트 35% · 야간 40%(처음 45%·50% 를 보고 PM "좀 더 투명하게") · 흐림 20→8px · 밝은 테두리·아래 안쪽 빛·위쪽 빛 반사(라이트) · 날씨 알약(`WeatherChip`)을 유리로(실내 추천 금 테두리는 인라인으로 유지). 유리 안의 보조 글자는 `--nextspot-glass-muk-soft`·`--nextspot-glass-gold-deep` 로 짙게.
  **동작·기준 변경(공개)**: `lib/contrast.test.ts` 7번의 주 글자 기준을 '바탕이 완전히 검거나 흰 최악'에서 '흐린 지도(중간 회색 #808080)'로 — PM 이 비교 화면을 보고 '더 비치는 유리'를 골랐다(옛 기준이면 78% 근처에 묶인다). 유리 위 모든 글자는 그 바탕에서 4.5:1 이상. e2e `map-time-strip` 툴바 단언 0.78 → 0.35. 유리 위 보조 글자는 거의 먹색, 금 아이콘은 짙은 청동색이 된다(대비 유지). 데스크톱 툴바 판 안 흰 칩의 보조 글자도 한 단계 짙어진다.
- 검증: web lint(0 errors)·typecheck·test(contrast 포함)·build · check-docs · e2e `map-time-strip.spec.ts` · 라이브 `/main` 에 같은 CSS 를 주입한 전후 화면(휴대폰 390 · 데스크톱 1536 × 라이트·야간).
- 다음·미결: main 반영은 PM 확인 뒤(웹만이라 낮에도 API 재시작 없음). 반영 뒤 Vercel 프로덕션 id 기록.
- 사람 작업: 없음.

## 2026-10-12 — Render 배포 확인: 10-09 빌드 실패 메일 뒤 '성공 알림 없음' 진단 · /health 에 배포 커밋 · 배포 확인 워크플로

- 도구·브랜치: Claude Code(클라우드) / `claude/nextspot-continuation-hiebei`(main `3a61300` 위)
- 한 것: PM "10-09 Render 빌드 실패 메일 뒤 성공 알림이 없다" → 빠진 배포 없음. main 의 API 코드 마지막 변경은 10-06 `599a7a2`, 10-09 이후 main 커밋은 웹·문서와 `render.yaml`(오리건 Blueprint)뿐이고 Build Filters 가 그 푸시를 건너뛴다. 싱가포르·오리건 `/health` 모두 healthy · 운영 웹 번들은 싱가포르만 부른다 · 웹 최신(`3a61300`)은 운영 CSS 로 확인. 현재 main 은 Render 와 같은 조건(Dockerfile `apps/api/Dockerfile` · 컨텍스트 `apps/api`)으로 Docker 빌드·부팅·`/health` 200 — 10-09 실패는 지금 코드로 재현되지 않는다(어느 서비스였는지는 대시보드에만 있다). 재발 방지: `/health` 에 `deploy.commit`·`deploy.service`(Render 기본 환경변수 `RENDER_GIT_COMMIT`·`RENDER_SERVICE_NAME`) · `deploy-verify.yml` — main 에서 apps/api 를 마지막으로 바꾼 커밋(시험·문서·`[skip render]` 제외)이 운영에 떴는지(그 커밋이거나 그 뒤 커밋) 25분 기다려 보고, 아니면 실패. **지금은 수동 실행만** — 독립 리뷰가 Render Auto-Deploy 'After CI Checks Pass' 면 이 잡과 Render 가 서로 기다려 배포가 막힌다고 지적해, 'On Commit' 확인 뒤 push 트리거를 켠다(사람 작업 ④).
- 검증: api ruff · pytest 2479 · 새 시험(환경변수 있음/없음) · 컨테이너에서 `deploy` 칸 확인 · 워크플로 단계를 임시 git 이력 + 가짜 `/health` 로 `bash -eo pipefail` 아래 6경우(대상 · 뒤 커밋 · 옛 커밋 · JSON 아님 · 응답 없음 · 주소 변수 없음) 시험 · 독립 리뷰 1회(지적 5건 반영) · check-docs.
- 다음·미결: 이 변경은 API 라 KST 밤 반영(PR #13 과 같은 밤이면 순서는 상관없다 — 확인은 수동 실행이고 main 의 마지막 API 커밋을 본다). 반영 전 PM 이 Render Build Filters 경로를 확인해야 확인 잡이 의미 있다(아래 사람 작업). `requirements.txt` 가 `>=` 라 빌드마다 최신 패키지를 받는다(10-12 빌드 fastapi 0.143.0) — 고정은 심사 뒤 검토.
- 사람 작업: "사람 작업 대기" 맨 위 Render 확인 줄.

## 2026-10-10 — PR #12 병합 · PR #13 밤 e2e 원인 수정 · 실서비스 UI 비교 접근성 정리

- 도구·브랜치: Claude Code(클라우드) / `fix/llm-rate-limits-1009`(PR #13 — `6adb171` main 병합 · `4a37ab4` · `c678db4`) · 이 기록은 `claude/nextspot-continuation-hiebei`(main `dc56bab` 위, 문서만)
- 커밋: PR #12 → main `dc56bab`(10-09 23:07 KST, 문서만) · PR #13 에 `6adb171`(GitHub 'update branch') · `4a37ab4`(두 시험 시계 고정 — 증상만) · `c678db4`(e2e 고정 장소 20곳 `'24시간'` · 앞 시계 고정 삭제)
- 한 것: #13 을 main 과 합친 뒤 e2e 가 23:07 KST 실행에서 rec-card 2건 실패, 23:32 실행에서 category-chips ♿·doc-crosswalk 음성 2건 실패 — main `e324134` 에서도 재현(이 PR 무관). 원인은 고정 장소 '00:00~23:59' 가 23:29 부터 '곧 마감' 이 되어 즉시 카드·폴백 후보에서 빠지는 것. 앱이 하루 종일로 읽는 `'24시간'` 으로 바꿈(낮 동작 같음). 강제 푸시는 분류기가 막아 'update branch' 병합 커밋으로 갱신.
- 검증: rebase 트리에서 api ruff · pytest 2494 · web lint 0 errors · typecheck · test 107 · build · 스키마 파리티 · check-docs. 브라우저 시계 23:30 KST 고정에서 고치기 전 5건 실패(밤 CI 와 같은 목록) → 고친 뒤 5건 통과. 전체 e2e 로컬 501 통과(실패 6 은 이 환경 전용 — 13:00 KST 고정에서도 같은 실패, CI 통과). CI `c678db4` 4잡 green(01:30 KST 실행 — 밤 23시대 자체 증거는 로컬 비교).
- 다음·미결: #13 병합은 KST 밤 PM("사람 작업 대기" 맨 위). 오리건 `nextspot-api` 가 10-09 밤 재시작(`parking_history.generation` 419 → 13) — `render.yaml` 플랜 줄 변경의 Blueprint 동기화로 보임, 손님은 싱가포르라 영향 없음. 싱가포르는 재시작 없음. 시계 이동 진단 도구(워커 Date 이동 + 페이지 시계)는 스크래치에만 — 필요하면 `e2e/support` 에 정식으로.
- 사람 작업: #13 병합 · Render 로그로 10분 수집이 `nextspot-t2ib` 로 가는지(`snapshots/collect`) · `JWT_SECRET` · 10-12 무렵 오리건 정지
- 실서비스 UI 비교(같은 날 오후, 웹만 — `63bd658`, 이 가지): 기준은 Toss TDS(`@toss/tds-mobile` 번들 수치 — 버튼 56/48/38/32px · 글자 30~13px · 줄간격 ×1.5) · Apple HIG(탭 44pt · 최소 글자 11pt · 탭 막대 한 단어) · WCAG 2.2(2.5.8 24px · 1.4.3 4.5:1). 라이브 390·1536 실측에서 가장 넓은 미달 = **금 진 글자 대비 3.0~3.7:1(249곳)** → `#705819`(흰·한지·한지 진·금 10~25% 칩 4.5:1 이상, `lib/contrast.test.ts` 가 잠금) · 음성 검색 마이크 18px·select 19~22px → 44px 탭 영역(보이는 크기 그대로) · 9px 내용 글자 → 11px · 카드 행동 버튼 44px. 독립 리뷰가 잡은 회귀 2건(390 검색 알약 58→42 · 가정 시간 알약 44→46) 고침. **손대지 않은 차이(PM 결정)**: ① 탭 이름 '지금 출발하면?'(10px · 문장 — HIG 는 한 단어) ② 탭 막대 위 콘솔 줄(지도 40px 차지 · HIG 는 탭=이동만 — 심사 입구라 둠) ③ /main 위 언어 선택(구글 지도는 검색+칩만) ④ 12px 미만 글자 약 420곳 · 글자 크기 토큰 없음(TDS t1~t7 처럼 6단계로 묶기 — 화면 전반 회귀면 커 심사 뒤) ⑤ 비취·주칠 글자가 한지 진 위 3.98·3.70:1(혼잡 등급 색과 묶여 있어 따로) ⑥ 카드 손잡이 높이 24px(WCAG 통과 · HIG 44 미달 — 위 혼잡 예측 줄과 붙어 있어 넓히면 탭을 빼앗음).
- 디자인 철학(같은 날, `c342590`·`8742733`): 수치만이 아니라 Toss 제품 원칙·라이팅 8원칙 · Apple HIG 원칙(2026)·Liquid Glass을 README 철학('분산은 더 매력적인 선택') 위에 얹어 [`DESIGN_PRINCIPLES.md`](../DESIGN_PRINCIPLES.md) 로 정리(원칙 9 · 글쓰기 규칙 · 측정 기준과 지키는 장치 · PM 결정 7). 그 원칙으로 고친 것: **첫 방문은 기기 언어**(목록에 한국어가 있으면 한국어 · 콘솔 제외 · 저장 안 함 — ⚠️ 동작 변화: 한국어 없는 브라우저의 첫 방문은 영·일·중으로 시작). 독립 리뷰 2회(UI · 언어) 지적 반영. 검증: 단위 108 · 전체 e2e 로컬 502(환경 전용 실패 6 같음) · 새 e2e 4건은 고치기 전 코드에서 실패 확인. **이 가지는 PR 없이 푸시만 — CI 는 PR 을 열어야 돈다.**
- 인터랙션 1단계(같은 날 밤, 웹만 — PR #17): 누름 피드백을 CSS `.toss-pressable` 하나로 통일(0.96 + 살짝 어둡게, 누를 때 90ms · 뗄 때 200ms — TDS 비대칭 · 다크는 밝게) · 겹쳐 두 번 줄던 framer `whileTap`·Tailwind `active:scale-95` 제거(카드 행동 4 · 탭 막대 · 설치 안내 · 혼잡 제보 · 음성 버튼) · 휴대폰 탭 표시를 `left` 대신 transform 으로 · 카드 시트 높이가 바뀔 때만 진동 한 번(Android). 원칙 문서에 '모션' 절. 검증: lint 0 errors · typecheck · 단위 108 · build · 전체 e2e 로컬 506 통과(환경 전용 실패 6 같음). 2단계(시트가 손가락 1:1 · 속도 이어받기)·3단계(View Transitions)는 PM 결정 대기.
- 인터랙션 2단계(같은 날 밤, 웹만 — PR #17): 시트 높이 결정을 '이동 50px 초과 또는 속도 200px/s 초과' 에서 놓은 속도까지 본 투영(이동 + 속도 × 0.25초 > 50px — 두 극단에서 예전 기준과 같음)으로 — 아래로 끌다 위로 되튕겨도 접히던 문제 해결 · 방향별 저항(바뀌는 쪽 0.3 · 끝 0.08) · 12px 미만 흔들림은 높이를 바꾸지 않음(탭과 이중 동작 방지) · 되돌림 스프링 380/32(기본 과감쇠 ~0.7초 → ~0.25초) · 펼침·미리보기 표시가 함께 남은 카드는 보이는 대로 미리보기로 판정. **바로잡음**: 1단계 보고의 'framer 가 놓은 속도를 이미 이어받는다' 는 틀렸다 — 한계가 0/0 이라 되돌림은 정지에서 시작한다(독립 리뷰가 소스로 확인). 1:1 높이 추종은 내용 높이 모델이 필요해 심사 뒤.
- 대표 메뉴 앞으로 · 여닫기 다듬기(같은 날 밤, 웹만 — PR #17, PM "대표 메뉴를 카드 맨 앞에 · 여닫기가 어설프다"): 실제 메뉴(TourAPI 대표·취급 + 경주시 맛집 `menu`)는 음식점 1,121곳 중 71곳뿐이라, 없으면 카카오 분류('한식 · 곱창·막창' — '대표 메뉴' 라고 부르지 않음, 상호 조각 제외)를 쓴다(`lib/cardMenu.ts` — 운영 스냅숏 기준 음식점 1,063곳 · 카페 286곳에 한 줄). 미리보기는 칩 줄 안, 전체 카드는 이름 위 배지 줄 안(둘 다 그림 + 음식 이름 — '대표 메뉴' 이름표는 화면 읽기 프로그램에만 · 새 줄을 만들지 않아 카드가 높아지지 않는다 — 이름 아래 새 줄로 두었을 때 휴대폰 영어 화면에서 '상세 정보 펼치기' 가 스크롤 흐림 밑으로 밀린 것을 4로케일·다크 화면 점검에서 찾아 옮김). 여닫기: 녹화(25fps)로 framer layout 이 내용까지 눌렀다 펴는 것을 확인 → 내용을 `layout="position"` 래퍼로 묶고 둥글기 보정 · 새 내용 160ms 떠오름. ⚠️ 동작 변화: 상세의 '대표 메뉴' 칩에 경주시 메뉴도 들어간다 · 영·일·중 화면에도 메뉴·분류는 한국어 원문(상세와 같음) · 다른 칩이 하나도 없는 미리보기는 메뉴 줄만큼(약 21px) 높아진다. 독립 리뷰 지적(저장 목록에서 메뉴 줄 안 뜸 · '없음'·가격 쉼표 · 시험이 자기와 비교) 반영. 3단계 화면 사이 전환(View Transitions)은 Next 16 의 실험 플래그(문서: 운영 비권장)뿐이라 심사 뒤로(DESIGN_PRINCIPLES '모션').
- 접기 녹화 점검(같은 날 밤, 웹만 — PR #17): 상세 펼치기·접기·미리보기로 접기를 25fps 로 다시 녹화. 미리보기로 접을 때 ① 혼잡 예측 줄이 접힌 카드 높이(`recPanelHeight` — 레이아웃 값)로 곧장 내려앉아 줄어드는 카드 위에 약 0.2초 겹쳤고(이 변경 전부터) ② 내가 넣은 160ms 떠오름이 미리보기 쪽에서는 빈 카드 두 프레임을 만들었다 → 줄은 카드가 다 줄어든 뒤 떠오르게(`.strip-enter` 240ms 기다림 + 180ms), 떠오름은 펼칠 때만. 같은 녹화로 겹침 사라짐 확인.
- 바닥 시트 한 문법(같은 날 밤, 웹만 — PR #17): framer `layout` 은 추천 카드에만 있어(전수 검색) 눌림 왜곡은 다른 곳에 없다. 대신 휴대폰 '필터·편의' 시트만 움직임 없이 툭 나타나고 사라졌다 → 다른 바닥 시트와 같게(바탕 흐려짐 + 40px 아래에서 `sheetSpring`, 닫을 때 거꾸로 · 녹화로 확인). '지금 한산'·설치 안내의 따로 놀던 스프링(bounce 0.25 · 0.5초)도 `sheetSpring` 으로.
- '무장애' → '휠체어·유모차'(같은 날 밤, 웹만 — PR #17, PM "무장애 필터는 뭐야? 안 와닿아"): 정책 용어 대신 누가 쓰는 칩인지 바로 아는 말로 — 칩 · 카드 조건 칩 · 안내 3종 · 출발 설정 · 여정 조건 · 말로 취향 예시 · 서비스 안내, 4로케일(Wheelchair & stroller · 車いす・ベビーカー · 轮椅·婴儿车). 판정('편의가 확인된')과 데이터는 그대로(2곳 — 사람 작업 '(선택)' 줄). 취향 레이더 축 '무장애'는 다른 개념이라 그대로. 기능설명서 문구 '무장애(♿)' 와는 ♿ 로 이어진다. 이어서 PM "위 탭에 iOS 26 가이드대로 반투명 글래스" → `/main` 지도 위 탐색 층만 Liquid Glass(regular · 한지 78% · 20px 흐림 · 투명도 줄이기/대비 높이기/미지원은 불투명 — 원칙 문서 '재질'). 야간은 `html.nextspot-dark .bg-white !important` 가 덮어 같은 무게로 다시 반투명하게. 계획 B3 의 '불투명 툴바 판'을 대신하는 동작 변경 — e2e `map-time-strip` 툴바 단언을 '불투명' → '한지 ≥78% + 흐림'으로 바꿨다. 실제 카카오 지도는 이 환경에서 안 떠 강한 줄무늬 바탕으로 라이트·다크 확인. 이어서 데스크톱 툴바 두 줄이 넘치면 숨은 가로 스크롤 대신 다음 줄로(`xl:flex-nowrap` 제거 · 둘째 줄 `flex-wrap`): 음식점에서 🍽 메뉴 ▾ 가 영어 1280~1440 · 일본어 1280~1366 · 한·중 1280 에서 잘려 마우스로 닿을 수 없었고, 1024px 은 4로케일 모두 둘째 줄의 축제·화장실·지금 한산이 숨어 있었다. 대가로 그 경우에만 판이 38~70px 높아진다(추천 열은 재서 그 아래로) — e2e `with 음식점` 12건이 고치기 전 10건 실패를 확인.

## 2026-10-09 — 클라우드 세션 상태 재확인 · HANDOVER 동기화(문서만) · 심사 화면 3차 중단 기록

- 도구·브랜치: Claude Code(클라우드) / `claude/nextspot-continuation-hiebei`(origin/main `05af862` 위, 문서만 — PR #12) · 코드는 PR #13 `fix/llm-rate-limits-1009` · PR #14 `fix/judge-view-r3`
- 커밋: d46cddc + 이 갱신
- 한 것: 상태 재확인 — origin/main `05af862` 그대로 · 그 CI(run 37583488645) green · Vercel 프로덕션 `dpl_BQEyd1sREmLTUDpYWtRwZZmo3ij4` = `05af862` READY · 열린 PR·이슈 0 · 04:00 적재는 10-07·10-08 첫 시도 실패 → 자동 재시도 성공, 10-09 첫 시도 성공 · `area-demand-alert` 전부 성공 · 주간 학습 7회 연속 실패(원인 `JWT_SECRET` — "사람 작업 대기"). 라이브 `/health`·웹은 **못 봤다**(클라우드 환경 egress 정책이 `nextspot-api.onrender.com`·`nextspot-nu.vercel.app` 을 막음).
  문서: D2-④ 숨기기(교육청 발명체험교육관 TourAPI 3453929)는 10-08 ~19:25 KST PM 이 적용 — 대기 줄 삭제(DB 는 이 세션이 읽지 못해 미확인) · 우선순위를 심사 기간 기준으로 · Keep-Warm 실제 간격 · `plan: free`·빌드 필터 없음 · 학습 실패 원인.
- 검증: check-docs
- 3차 감사(같은 날 저녁, 클라우드): 10-07 노트북 3차는 10-08 19:25 KST 세션 한도로 끊겨 산출물 없이 사라졌고(캡처는 노트북에만) 새로 했다. 라이브 05af862 를 데스크톱 1366·1536·1920 · 폰 390·360 × ko·en·ja·zh × 라이트·다크 × 11화면 = 139쪽 캡처(익명 세션 1개, API 는 첫 호출만 실제·나머지 캐시 재생 — Render 실호출 수십 건) + 카드 상호작용 실측. **환경 제약**: Kakao 지도 SDK·사이트 글꼴(jsDelivr)·TourAPI/Wikimedia 사진 호스트가 egress 정책에 막혀 지도·사진·글꼴은 못 봤다(잘림 판정은 근사). push 1 뒤 메모 중 이미 해결: 1536×730 '상세 정보 펼치기' 첫 화면 안(하단 557px, 1366·1920 도) · SPOT 설명은 카드 흐름 안 상자(펼쳐도 버튼 674px) · 폰 펼친 카드 위끝 173/160px 로 검색창(107px) 안 가림 · ♿ 저장 뒤 하이드레이션 오류 없음 · /waiting 빈 상태 행동형 문구 · 관제 데모 알약 단일 · 브랜드 404 · 콘솔 데모 입구. 새로 찾아 고친 것(PR #14 `fix/judge-view-r3`, 웹만): '경주가 처음이라면' 신라 핵심 산책·한옥 카페가 눌러도 무반응(기준점 별칭 '대릉원(천마총)' ↔ 운영 이름 '천마총(대릉원)') · 코스가 여행 시간 때문에 비면 막다른 길 → '여행 시간을 {n}분으로 늘려 다시 찾기' · 마이페이지 게스트 이름·연결 문구가 en·ja·zh 에서 한국어. PM 결정으로 넘김: 가정 시간을 바꿔도 1위가 그대로(웹은 다시 요청, 서버 순위 — 21번) · en·ja·zh 장소 소개 한국어 원문(I32) · 코스 첫 정류지 '추정 혼잡' · 첫 카드에 혼잡 정보 없음(24시간 넘은 관측 숨김) · 콜드 캐시 로딩 · 대기 분 올림/반올림. 외부 평가 2건(PM 공유, 71·79점)의 항목은 라이브로 하나씩 대조 — 콘솔 로그인 필요·404·마이 임팩트 무반응·축제 재열기·부정 문구('영업시간 미확인'·'N일 전 기준')는 이미 해결이거나 재현 안 됨.
- 다음·미결: `fix/llm-rate-limits-1002` 는 main 위로 다시 올려 PR #13 `fix/llm-rate-limits-1009`(search.py 충돌 해결, CI 전부 초록 — e2e 포함) — main 반영(API 재시작)은 PM. 원격 `-1002` 는 지워도 된다. 노트북 전용 `perf/waiting-board-1002`(`f7471f2` 유형별 리팩터 · `2cde078` `/waiting` 한 요청 보드, `WAITING_BOARD_ENDPOINT` 기본 꺼짐)은 심사 뒤, 원하면 PM 이 원격에 올린다 · Keep-Warm 이 4~7시간마다라 심사일 캐시 예열을 믿을 수 없다 — pg_cron 이 `/api/v1/warmup` 도 10분마다 부르는 잡(마이그레이션 + SQL Editor 적용)을 PM 결정으로 · 실사진 DB 정리 ①~③ 적용 여부 미확인(10-03 전 예정이었다) — 적용됐으면 줄을 지우고 ⑤ 변수 확인.
- 사람 작업: Actions Secret `JWT_SECRET`(+ 시크릿 5개 확인) · Render 대시보드에서 Build Filters 확인(플랜은 Starter 확인됨) · Render 싱가포르 이전(새 서비스 `nextspot-api-sg` · 환경변수 복사 · /health 확인 → Vercel `NEXT_PUBLIC_FASTAPI_URL` 교체·재배포 → `configure_area_demand_collection`·`configure_seoul_citydata_collection` 로 Vault URL 교체 → Actions `BACKEND_HEALTH_URL` → 오리건 2~3일 유지 뒤 정지, 되돌림 = Vercel 즉시 롤백) · 클라우드 세션 환경의 허용 도메인에 `nextspot-nu.vercel.app`·`nextspot-api.onrender.com`·`*.supabase.co`(라이브 확인·3차 감사 전제) · PR #13 main 반영(#12·#14·#15·#16 은 10-09 밤 병합 — 위 "배포 상태") · 3차 화면 확인용 추가 허용 도메인 `dapi.kakao.com`·`*.daumcdn.net`·`cdn.jsdelivr.net`·`tong.visitkorea.or.kr`·`upload.wikimedia.org`

## 2026-10-07 — 심사 화면 배치 B(B1~B5): 랜딩 바로 가기 · 추천 카드·음성 비서 · 혼잡 예측 줄 · 콘솔 배치 · 대기 보드·대안·코스 → `fix/judge-view-1007`

- 도구·브랜치: Claude Code(데스크톱) · 레인 4개 병렬 구현(레인마다 독립 리뷰 → 수정) + 통합 / `fix/judge-view-1007`(main `f031140` 위에 `jv2/core2`·`jv2/landing`·`jv2/consoles`·`jv2/pages` 를 이 순서로 `--no-ff` 병합 — 레인 커밋 33건)
- 커밋: 1c661b0..f13f1ff (병합 4건 + 통합 후속 3건) + 이 기록 + 리뷰 수정 `f4dc88b` 과 그 기록. **웹만**(API·DB 변경 없음)
- 한 것: **B1** 데스크톱 랜딩 = 두 칸 히어로(바로 시작·데이터 띠) + '이렇게 써 보세요' 다섯 줄(기능설명서 §5 순서 — 1~4번은 `/main?focus=`, 5번은 사장님 콘솔·관제 대시보드), 데스크톱 자동 모달 없음(폰은 첫 방문 한 번), 진행 중 축제만 배너. **B2** 카드 앞면 = 가치 상자 · 사진 · '실시간 정보 새로고침' · 이름 + 60px SPOT 배지(누르면 40/40/20 상자) · 혜택 칩 · 출발→도착 · '상세 정보 펼치기'(첫 화면), 근거 원자료는 '추천 근거 자세히' 뒤, 첫 카드는 서버 1위를 스켈레톤으로 최대 3.5초, 'AI 음성 비서' 알약·자막 막대, '양식 먹고 싶어' = 🍽 칩, 음성은 고른 언어로(I21). **B3** 화면 아래 '🔮 혼잡 예측' 줄(지금·+1·+2·+3시간 후, 끌기·방향키) + 예측 배지 + 추천 핀 예측 등급 재채색(PM 4.2a) · 등급 핀(24시간 안 실측만 칠함, 순위 핀 금테·번호) · 조건부 범례 · 두 줄 툴바(🍽 메뉴 ▾ · 출처 칩 하나) · 폰 머리 ≤280px. **B4** 사장님 콘솔 두 열 · 폰 바로 가기 바 · 진행 중 배너('추천 반영 중' · '손님 화면에서 보기' → `/main?place=`) · 0 없는 성적표, 관제 ①→②→③ 순서 · 단계 바 · KPI 32px · 관광객과 같은 히트맵 척도 · 리포트 A4 인쇄 · 폰 '관제 메뉴' 서랍(I30). **B5** /waiting 한 등급 보드는 한 줄·한산 먼저·'대신 갈 곳 보기', /explore 머리글 하나·누른 곳 둘레 같은 종류·앞면 혜택만, /course 정류지 먼저·도착 시각, /mypage 레이더 4로케일, 일·중 조판, 익명 로그인 거절 뒤 재시도 창·자가 회복(I22).
- 통합: 충돌은 4로케일 JSON 뿐(키 단위 3-way — 같은 키는 `card.whyToggle` 하나, e2e 가 기대하는 pages 값). 후속 `d6c7d12` — 지도 위에서 연 소개 모달 바로가기가 /main 에 불을 켜게(`onMainFocus` 구독) · 랜딩 '바로 시작' cta-primary · 1번 줄 설명 '붐빔을 색으로' · /waiting '지금' 곡선 = 세션 곡선(혼잡 예측 줄과 같은 값) · 일·중 랜딩 제목이 한국어보다 커지지 않게 · 여행 조건으로 칩 후보가 0곳이어도 검색·핀으로 고른 카드는 남김. 새 e2e `doc-crosswalk`(`51eb6fd`) — §5 다섯 기능과 입구를 문서의 말 그대로 1536×730·390×844 에서. `f13f1ff` — /explore/recommend 가 주소의 좌표로 시작(대기 보드에서 누르면 경주 중심 기준 추천 POST 가 한 번 더 나가던 경합, 통합 e2e 가 잡음).
- 동작 변화(PM 확인용): 데스크톱 첫 화면이 히어로 + 바로 가기(자동 모달 없음, 빈 곳 클릭으로 시작 안 함) · 카드 앞면 배치 전부(사실은 한 번만, 원자료는 '추천 근거 자세히' 뒤) · 첫 카드 최대 3.5초 스켈레톤(서버 0곳·오류면 즉시 카드) · 보라 오브 → 'AI 음성 비서' 알약 · 음식점 기본 탭에서 술집 태그(camelCase 포함) 제외 · 가정 시간 고르기는 '다른 시간 ▾' 안(툴바 select·'가정:' 알약 없음) · 핀 모양·히트맵 덩어리 줄어듦 · 툴바 두 줄·메뉴 드롭다운 · 주 버튼 색 짙어짐 · 콘솔 레이아웃·관제 순서·히트맵 색 · /waiting 한산 먼저 · /explore·/course 앞면 정리 · /explore 는 대기 보드에서 와도 추천 요청 한 번(전에는 가끔 두 번) · en 'Walk there'·'Est. crowd' · 일·중 시스템 글꼴. **관심 없어요 뒤 다음 카드는 '베스트 추천'**(거절한 곳을 뺀 목록의 1위 — 계획 표의 '2번째 추천' 과 다름, 음성 '다음' 은 '2번째 추천'). **빠져 있던 것(리뷰 10-07)**: ⚠️ **밤의 첫 화면 자동 칩 전환은 계획 밖(B2 에 없음, phase 1 이 일부러 뺀 것) — PM 결정 필요**: 첫 /main 에서 온보딩 칩에 카드가 없으면(주로 밤·다크 시간) 칩을 지금 문 연 곳이 많은 쪽으로 스스로 옮기고 '지금 문 연 곳이 많은 {칩}부터 보여드려요' 알림(/setup 에서 고른 칩을 덮는다). 거절이면 `maybeSwitchFirstView` 를 끈다 — 빈 칩은 A5 제안 카드가 덮는다 · 검색 결과는 Enter·음성 검색일 때만 카드가 된다(`0771b02`) · 축제 0건이면 🏮 칩 숨김 · '손님 화면에서 보기' 는 새 탭 · 수락·거절 뒤 세션에 한 번 '취향 프로필에 반영했어요 · 보기' 알림 · ko 음성은 점수가 가장 높은 한국어 목소리(`pickVoice`, 예전 첫 ko-KR) · 관제 '관측 대기' 표기 삭제(I72).
- 검증: web lint 0 errors(경고 153)·typecheck·test 105파일·build · e2e 전체 494건(3320, 워커 2) — 첫 회 492 통과·2 실패: fixed-overlays 음성 버튼 1건은 단독 재실행 통과(흔들림), recommend-fallback-type 1건은 진짜(/explore 좌표 경합 — `f13f1ff` 로 고침, 고치기 전 같은 화면 4번에 1번 재현·고친 뒤 12/12) → 고친 뒤 전체 494/494 통과 · 새 doc-crosswalk 16건 · `d6c7d12` 의 조건 밖 검색 카드는 doc-crosswalk 가 고치기 전 실패 · api ruff + pytest 2478 · check-docs · RESET_AND_SETUP 재생성 무변경 · 실서버·라이브 부하 없음(전부 스텁)
- 리뷰 수정(10-07 `f4dc88b`, 통합 뒤 독립 리뷰 27건 → 이 브랜치): **대기 보드 다수결 한 줄** — 카드 80% 이상이 같은 등급이면 '지금 경주 시내 중심 {등급} · 추정' 한 줄 + 그 카드들은 '도보 N분', 다른 등급 카드만 자기 등급(새벽 23장 '보통' + 1장 '여유' 가 23번 되풀이되던 것) · **'이 일대' 한 규칙** — /main 칩도 시내 중심 반경 1.5km 장소들의 가운데값(예전엔 경주 전역 가운데값이라 /main '여유' · 대안·대기 '보통'), 추정 피드는 /main·/waiting·/explore 가 4분 동안 한 스냅숏을 나눠 쓴다 · **앞면 취향 일치율은 장소를 가를 때만**(60% 이상 · 후보마다 다를 때 — 게스트 '취향 51% 일치' 가 모든 카드·미리보기·음성·대안 칩에 붙던 것, SPOT 상자·근거에는 남음) · **사장님 ① 콜아웃은 차트의 최저점만**(그 점이 10~21시 밖이면 없음 — 06:50 '10시가 가장 한가' 가 오르기만 하는 차트와 어긋났다) · **호출** — '손님 화면에서 보기' 새 탭(`?place=`)은 세션 프리페치를 하지 않음, 혼잡 예측 줄이 받은 정시를 /waiting 곡선이 다시 묻지 않음(정시 단위 세션 캐시) · **화면** — /explore·/waiting·/course 주 버튼 cta-primary · 레이더 축 ko '무장애'·en 'Barrier-free' · 펼친 미리보기 손잡이에 '추천 간단히 보기' 글자 · 데스크톱(≥1024) 음성 자막은 카드 왼쪽 지도 위(가치 문장을 덮지 않음) · /explore 음성은 먹빛 '🎙 AI 음성 비서' 알약(폰은 둥근 🎙, 목록 오른쪽 56px 를 비워 카드를 덮지 않음) · /waiting 폰 두 칸, 1~2곳 섹션은 전폭 · 데스크톱 /main 알림은 예측 줄 위 · +N 카드 머리 '이 시간대 추천'(예전 '가까운 추천' — 걸어서 16분에도) · 폰 미리보기 '🕒 +2시간 후' · 관제 데모 폰 단계 바 고정 · 대안 전환율 표 폰 3칸 · 레이더 '실시간 학습 반영' 은 이 브라우저에서 수락·거절·좋아요/별로예요 뒤에만 · en 검색 'Search Gyeongju places' · 'New here?' · 사진 없는 음식점 표지는 나란한 수저 · ja·zh 폰 예측 칸 짧은 이름('+2時間'·'+2小时' — D2 화면을 찍다 칸 넘침 발견). 시험: 다수결·가운데값·이 일대·앞면 취향·콜아웃·레이더 배지 단위 + e2e(다수결 보드, 데스크톱 자막 자리, `?place` 새 탭 무프리페치, 둘째 줄을 축제·화장실 칩까지 세운 채 잘림 0 — 4로케일 × 1366·1536, ja·zh 폰 칸, 대안 카드가 🎙 밑으로 안 들어감, 여정 호출 수 `journey-budget`), merchant `?place` 시험의 조건부 건너뛰기 삭제. 규칙이 바뀌어 고친 고정값: photo-fallback·waiting-uniform 보드는 등급을 갈라 둠, photo-credit 카드 줄은 testid, judge-copy 취향 0.51→0.81(51% 숨김 시험 추가), place-search en 문구, 콜아웃 시험의 새벽 3시 섞인 곡선은 이제 콜아웃 없음. **여정 호출 수(정적 빌드 · 스텁)**: 랜딩→/setup→/main→+2시간 후→카드→/waiting→사장님 콘솔 = **34회**(랜딩 5 · setup 1 · /main 12[세션 프리페치 5 포함] · +2h 3 · /waiting 13[보드 4 · 곡선 5 · 골든아워 4] · 콘솔 데모 0), 고치기 전 36 — 계획 12회와의 차이는 D2 ③ PM 결정. 손대지 않음: 관광지 1위 데이터(D2 ④) · 폰 순위 핀이 머리 밑에 걸리는 것(보이는 띠로 지도 맞춤 — 첫 화면 지도 틀·♿ 맞춤 시험과 얽혀 미룸) · `/main?focus=forecast` 히트맵이 거의 비는 것(PM 선택: 그대로 / +1·+2시간 미리 고르기) · TourAPI '21시간 전 동기화'(04:00 적재 확인 — 운영). 검증: web lint 0 errors(경고 153)·typecheck·test 107파일·build · e2e 전체 502/502(3320, 워커 2 — 첫 회 495 통과·3 실패는 /waiting 레이아웃·다수결에 묶인 시험, 고친 뒤 통과) · check-docs · 화면 다시 찍음 `after2/integrated`(d04~d15·d22~d25·p05~p16 + D2 묶음 `d2_{ja,zh}_{light,dark}_{face,forecast_2h,why}__{1536,390}`, 라이브 읽기 28회 탐색·쓰기 차단).
- 다음·미결: **미룬 것** — 툴바 둘째 줄 축제 이름 칩('🏮 {축제 이름}', 랜딩 레인의 compact 모양은 있음 — 지금은 '🏮 축제 N' 칩) · 차가운 심사 여정 Render 12회 예산(정적 빌드로 잰 34회 — 위 리뷰 수정 줄, D2 ③) · 5세션 동시 스모크(배포 직후 KST 밤) · I32 번역 없는 소개 숨김(C2 미승인) · 15번 수락률 재정의(안 함) · 순위를 바꾸는 API(21번, 심사 뒤) · 대기 분 올림/반올림 통일 · 관제 로그인 버튼 대비(I86 범위 밖) · 1366×650 사장님 ④ 좌석 버튼은 오른쪽 열 안에서 조금 스크롤 · 죽은 키 `guide.sourceTour`. **PM 서명 대기(D2)** — 화면 묶음 `scratchpad/judge1006/after2/{core2,landing,consoles,pages}`(목업) + `after2/integrated`(라이브 데이터, ja·zh 카드·예측 줄·근거 라이트/다크 390/1536 포함) — 같은 서명에서 결정 4가지(위 '사람 작업 대기' D2).
  **배포 순서·되돌림**: 웹만이지만 main 푸시는 Render 도 다시 띄운다(`render.yaml` 에 경로 필터 없음) — **KST 밤에만**, PM 승인 뒤. 푸시 전 Vercel 현재 프로덕션 id(지금 `dpl_Gx96gkGe2D7ZAEdRoTefpc3W1dcs`)를 적는다. 되돌림: Vercel instant rollback 으로 그 id, 또는 `f031140..` 범위를 최신부터 `git revert`(병합 4건은 `-m 1`, 통합 후속이 병합 내용에 기대므로 병합만 골라 되돌리지 않는다). 배포 뒤 1536×730·390 라이브 스모크(F1~F5 를 문서의 말로, ⓒ한국관광공사 출처 4화면, 심사 계정 2개 첫 화면 — D6).
- 사람 작업: D2 화면 서명 · D6(배포 뒤) — "사람 작업 대기" 맨 위 배치 D 줄.


## 2026-10-06 — 심사 화면 "더 쉽게 눈에 띄게": 심사위원 시점 감사 → B0 + 배치 A + C1 통합 → `fix/judge-view-1006`

- 도구·브랜치: Claude Code(데스크톱) · 감사 워크플로(심사위원 시점으로 기능설명서 §5 다섯 기능을 1536×730·390 에서 실측 → 계획 → 레드팀) + 레인 6개 병렬 구현(레인마다 독립 리뷰 → 수정) + 통합 / `fix/judge-view-1006`(origin/main `0be9872` 위에 `jv/core`·`jv/waiting`·`jv/nav`·`jv/merchant`·`jv/admin`·`jv/api` 를 이 순서로 `--no-ff` 병합 — 레인 커밋 47건)
- 커밋: 4de5a73..6f01510 (병합 6건 + 통합 후속 5건) + 이 기록
- 감사: 데스크톱 심사위원은 카드 첫 줄이 스스로를 부정하고("지금 첨성대 혼잡 → 대신 첨성대"), 카드 표면에 내부 산식·"서울 실측 보정"·46일 전 관측이 보이며, 사장님 콘솔·관제 대시보드 입구가 없고, 실계정 사장님 콘솔에 ① 예상 혼잡이 없다. 계획은 28개 결정의 권장안을 따른다(15번 수락률 재정의 제외).
- 한 것(레인별): **core** B0 폰 카드 미리보기·관광객 말 SPOT 근거 + A2 첫 줄은 정말 덜 붐비는 *다른* 곳일 때만 화살표(아니면 '도보 N분 · 도착 시 영업 · 취향 N% 일치')·24시간 넘은 관측 숨김·서울 표기 제거 + A3 근거 원자료는 '상세 정보 펼치기' 뒤 + A4 시간 칸=칩의 합·'상시 개방'=영업·'영업시간 미확인' 칩 없음·시간 줄 나눔·전화 `tel:`·미학습이면 /predict/day 안 부름 + A5 카테고리 칩·♿ 막다른 길 없음 + A7 검색 결과를 검색창 바로 아래에 출처와 함께 + A12 토스트·주차 출처·SPOT 점수·분산 코스·경주 밖 안내. **waiting** A8 대기 보드 첫 섹션부터 그리기·문구. **nav** A1 레일·폰 줄 콘솔 입구, 심사용 사장님 로그인 → /merchant, 게스트 /merchant 로그인 카드 · A6 /setup 시작하기 고정 · A11 화면 전환 transform 제거(시트·고정 요소가 화면 기준)·한국어 낱말 줄바꿈·로그인 언어 칩 · A12 마이페이지 예시 숫자 제거·서비스 소개 데이터 표. **merchant** A9 ① 예상 혼잡 항상(미학습이면 업종 요일·시간대 '예측')·한가한 시간 → 타임세일·개발자 문구와 데모 배지 정리. **admin** A10 첫 화면 KPI 4개·추천 신뢰도 맨 아래·'산식 보기'·한국어 메뉴·엔진 검증 메뉴 숨김·403 사유 표시. **api** C1 키워드 검색 법정동 47/130 + 경주 후필터 + 0건 미캐시 + 분당 12회 · 추천 사유 분 표기를 웹 규칙과 같게 · 심사용 관리자(`openapi@gmail.com`) 전체 설정 저장·장소 삭제 403.
- 통합: 충돌 2곳 — 추천 화면 음성 버튼 위치(같은 수정 두 벌 → core 쪽 하나), 관제 403 사유(admin 의 서버 detail 표시로 합치고 api 의 웹 사본 모듈 삭제). model-info 요청 함수 하나로 · 죽은 서울 키·스타일 삭제 · 병합 뒤 e2e 5개 스펙을 바뀐 계약에 맞춤(typesetting 은 폰 미리보기를 먼저 펼치게) · 시연 대본·Q&A·데이터 활용 문서 갱신.
- 동작 변화(PM 확인용): `openapi@naver.com` 로그인(next 없음) → /merchant · 모든 관광객 화면에 콘솔 입구 2개 · 게스트 /mypage 예시 숫자·로그아웃 없음(09-21 결정 뒤집음, PM 4.19a) · 24시간 넘은 관측은 어디에도 안 보임(09-20 '관측은 남긴다' 뒤집음, /waiting 순서가 바뀔 수 있음) · 카드 큰 숫자 +1분 가능 · 한국어 전역 keep-all · 관제 메뉴에서 엔진 검증 숨김(URL 은 열림) · 키워드 검색 분당 12회·0건 미캐시(TourAPI 호출 조금 늘 수 있음) · 사장님 콘솔 model-info 1회가 실패 batch 7회를 대신함.
- 검증: web lint 0 errors(경고 152)·typecheck·test 81파일·build 39쪽 · e2e 전체 282건(3300, 워커 2) 281 통과 · 1 실패는 진짜 실패(typesetting 이 미리보기 뒤 버튼을 기다림)라 고친 뒤 그 스펙 15/15 · api ruff + pytest 2478 · check-docs · RESET_AND_SETUP 재생성 무변경.
- 리뷰 수정(10-07, 통합 뒤 독립 리뷰 → 이 브랜치): ♿ 를 켜면 핀 수가 아니라 **카드에 오를 수**로 칩을 고르고, 어디에도 없으면 무장애 핀으로 지도를 맞추고 카드 자리에 '♿ 무장애 확인 장소 N곳이 지도에 있어요 · 지도에서 보기'(밤 관광지에서 카드·제안·토스트 없는 빈 지도였다) · /explore/recommend 개인화 추천이 비면 같은 유형 by-type 을 한 번 더(빈 경우에만 Render 호출 +1), 그래도 없으면 머리글 '…모았어요' 없이 '지도에서 다른 곳 둘러보기' 버튼 하나('다시 찾아볼까요?·반경을 넓히면' 빈 상자 삭제) · 데스크톱 제안 카드를 톱바 오른쪽 열 실측 아래로(셋째 줄 출처 칩을 덮었다) · /waiting 대기·순서·한산 시각은 5분 박자, 도착 시각 글자만 30초(30초마다 카드가 자리를 바꿀 수 있었다) · 한산 줄이 하나도 없는 보드는 머리글·범례가 한산 시각을 약속하지 않음 · en 'KTO' 4곳 → Korea Tourism Organization, 관광 '상대지수' → '관광 인기도'(ko·en·ja, zh 와 맞춤) · 사장님 데모 칩은 새 키 `demo.sampleChip`('예시 화면'), 관제 데모의 `demo.badgeShort` 는 라이브와 같은 '데모 데이터'로 되돌림 · TourAPI 검색 블록 제목 '경주 장소 검색 결과'(불국사 검색에 음식점 '불국사밀면'이 '관광지' 제목 아래 섰다 — 계획 A7 문구에서 벗어남) · 폰 미리보기 손잡이에 '추천 자세히 보기' 글자 · 야간 음식 세부 칩(`bg-white/85`) 야간 바탕 · 시연 대본의 '관제 주체인 경북문화관광공사' 문구 정리. 리뷰가 짚은 배치 B 몫(카드 '상세 정보 펼치기' 첫 화면·폰 펼친 카드가 검색창을 가림·SPOT 툴팁·카드 사실 반복·랜딩·시간 띠·콘솔 배치)은 그대로 B. 검증: web lint 0 errors(경고 152)·typecheck·test 82파일·build · e2e 전체 286건(3300, 워커 2) 전부 통과 · 심사 경로 화면 다시 찍음(♿·/explore 빈 대안·/waiting 머리글·검색 제목·폰 미리보기·야간 칩·관제 데모) · 새 e2e 4건은 고치기 전 화면에서 실패 · check-docs.
- 다음·미결: **미룬 것** — 배치 B1~B5(랜딩·카드 재배치·지도 시간 띠·콘솔 레이아웃·/waiting·/explore·/course), 순위를 바꾸는 API(I28 개방형 관광지 등급·I09 서버 카테고리 게이트·I01/I06 장소별 예측·I33 — 심사 뒤), 15번 수락률 재정의(안 함). **PM 서명 대기** — B0 화면(D2), 화살표 다섯째 조건(관광 지수만으로 정한 기준지 등급이면 화살표 없음)·'취향 N% 일치' 50% 하한, en '{time} 도착' 문구('Arriving {time}'), 대기 분 정수화 — /main 카드는 올림(A4), 서버 사유(`card_minutes.wait_minutes`)·/explore 대기 칸·Top 3 표·/waiting 은 반올림이라 9.2분이 '10분'·'9분'으로 갈릴 수 있다(모델 미학습인 지금은 /main 카드에 대기 칸이 없어 화면에 안 드러남) — 제안: B2/B5 때 한 릴리스로 올림 통일(`tests/services/test_card_minutes.py` 가 웹 규칙과 대조). **심사 뒤** — 엔진 검증 메뉴 되살리기(`AdminSidebar.tsx` `HIDDEN_FROM_MENU`), 서버 `visit_confirmations_note` 빼기.
  **배포 순서·되돌림(한 경로)**: 이 브랜치는 웹과 API(C1)를 함께 담고, main 푸시 한 번이 Vercel·Render 를 **같이** 배포한다(`render.yaml` 에 자동 배포 끄기 없음 — 웹만 먼저 내보낼 수 없다. C1 병합 `2c0219c` 위에 웹 403 충돌 해결과 뒤 커밋이 얹혀 API 만 떼어 낼 수도 없다). 그래서 **main 푸시 자체를 KST 밤(심사가 없을 시간)에만** 한다 — 낮에 푸시하면 Render 512MB 인스턴스가 재시작해 메모리 캐시·분당 제한 상태가 비는 순간 심사위원이 들어올 수 있다. 푸시 전에 둘 다 적는다: Vercel 현재 프로덕션 배포 id, Render "이전 배포". 되돌림: 웹은 그 id 로 Vercel instant rollback, API 는 그 Render 배포 재배포(또는 `0be9872..` 범위의 커밋을 최신부터 차례로 `git revert` — 병합 6건은 `-m 1` — 해 푸시. 통합 후속 커밋이 병합 내용에 기대므로 병합만 골라 되돌리지 않는다). 배포 뒤 `/health`·메모리, `GET /api/v1/search/keyword?q=골굴사` 가 contentid 127693 을 주는지, `?q=불국사` 에 불국사가 나오는지, 1536×730·390 라이브 스모크(F1~F5, ⓒ한국관광공사 출처 4화면, 심사 계정 2개 첫 화면). `60d80ad`(사유 올림)는 `599a7a2`(웹 규칙 그대로)와 함께만 나간다 — 같은 레인이라 이 브랜치에서는 늘 함께다.
- 사람 작업: 배치 D — D1(Supabase 익명 로그인 300/h)은 10-06 밤 사용자가 끝냄. 나머지는 "사람 작업 대기" 맨 위.

## 2026-10-02 — 실사진 적재(경주시 사진 · 법정동 목록 · 관광지 17곳) + 웹 '사진: 경주시' 출처 → `release/1002`

- 도구·브랜치: Claude Code(노트북) · 리뷰 워크플로(웹·적재 2렌즈 → 반박 검증) / `release/1002`(main `e8cfb33` 위 — 09-29 노트북에만 있던 `feat/real-photos-ingest`·`web/city-credit` 를 10-02 원격에 올리고 코드 커밋만 옮김, 그쪽 HANDOVER 커밋 5건은 이 항목으로 합침) + 데스크톱 `docs/switches-0930` 2건
- 커밋: 526ff09..1a47316(적재 9건) · e5f3d41..14b65b5(웹 5건) · 001d358·dd92462(데스크톱 기록) · 이 기록
- 한 것: ① 경주시 「메뉴별음식점」 대표 사진을 사진이 하나도 없는 매칭 행에만 `gallery_images` + 출처 `features.city_photo` 로(TourAPI 사진이 오면 둘 다 뺀다) — **변수 `GYEONGJU_CITY_PHOTO_ENABLED` 기본 꺼짐**. ② TourAPI 음식점·문화시설·관광지를 법정동 목록으로도 받아 사각지대를 메움(새 행 중복 가드 80m·관광지 300m, 보류 4곳 `EXCLUDED_CONTENTIDS`, 이름 겹치는 이웃 관광지 쌍은 적재 로그). ③ `features.manual_hidden` 행을 밤 적재가 다시 켜지 않는다. ④ 웹: 경주시 사진이 **보인 뒤에만** '사진: 경주시'(4로케일, 관광객 화면 4곳), 짝 없는 경주시 사진은 띄우지 않음 · 320px 영어에서 말줄임 대신 접기 · 대기 보드에서 옆 카드 Wikimedia 출처와 첫 줄 높이 맞춤(`14b65b5` — 09-29 리뷰 2건, 각 3표 확인).
  첫 밤 예상(09-29 대조 + 10-02 리뷰 재현): 새 행 약 31곳(관광지 17 · 문화시설 7 · 음식점 7, 전부 사진) · 적재 쿼터 약 +100콜/밤.
- 검증: api ruff + pytest 2419(보류 반영 뒤 2420) · 스키마 파리티 · check-docs · web lint 0 errors(경고 153)·typecheck·test 71파일·build · e2e 108 passed(3100, 재시도 0) · `14b65b5` 의 새 e2e 2건은 고치기 전 컴포넌트에서 실패 · 독립 리뷰: 웹 0건, 적재 minor 2건(2표 확인 — 아래).
- 다음·미결: **PM 결정 10-02 "추천대로" — 아래 5곳을 `EXCLUDED_CONTENTIDS` 로 보류(`1492402`·`2781625`·`2756694`·`3036159`·`3036287`, 시험 1건 — 목록 없이는 실패), 첫 밤 새 행 약 26곳(관광지 14 · 문화시설 5 · 음식점 7). 월성이랑 숨기기는 반영 뒤 SQL(사람 작업 ⑦).** 당시 안 — ⓐ 한 곳에 카드 두 장: 대릉원 일원 1492402(천마총 204m · 경주역사유적지구 61m) · 금장대 수변공원 2781625 · 흥무로 벚꽃길 2756694 는 넣지 않기, 월성이랑 숨기기를 추천(반영 전이면 `EXCLUDED_CONTENTIDS` 한 줄씩). ⓑ 리뷰가 찾은 같은 자리 새 행 — 가드가 새 행끼리·음식점↔비음식점을 견주지 않는다: 플레이스 씨 3036159(Kakao 플레이스씨 한식당 6m, 같은 가게) · 경주쪽샘유적발굴관 3036287(쪽샘지구 3032585 와 같은 주소 0m) — 둘 다 보류 추천, 국립경주박물관 ↔ 신라천년서고(186m, 다른 건물)는 넣기.
  알아 둘 것: 가드는 숨긴(비활성) 행을 견주지 않는다 — 사람 작업 ③(Kakao 중복 숨기고 TourAPI 행이 대신 들어오게)은 이 동작에 기댄다. 거꾸로 **폐업으로 Kakao 행을 숨길 때는 같은 가게의 TourAPI contentid 를 `EXCLUDED_CONTENTIDS` 에도** 넣어야 다음 밤 새 카드로 돌아오지 않는다(운영 숨김 행 0개 — 지금은 해당 없음).
- 사람 작업: main 반영 뒤 실사진 DB 정리(①~⑦) · 경주시 확인 메일 · 웹 출처가 운영에 뜬 뒤 변수 켜기("사람 작업 대기"). 09-29 의 "오늘 밤 신라고분정보센터 사진 23장" 은 PM 이 09-29 16:00 에 적용했다(빠짐).

## 2026-09-30 — 진행 중: "아직 느리다" — 대기 보드·추천·코스 요청 경로 정밀 최적화 (조사 단계, 코드 변경 없음)

- 도구·브랜치: Claude Code(데스크톱) / `docs/switches-0930`(main `e8cfb33` 위, 문서만)
- 커밋: 4fd6a00 + 이 기록
- 한 것: 사용자 지시(09-30 01:4x) — "Render 에 부하를 더하지 말고, 제한된 자원 안에서 정밀하게 최적화". 운영 공개 GET 실측(데스크톱 → Render, 한 번씩만): `/health` p50 0.25초(한국↔오리건 왕복이 바닥) · `/infrastructures` 0.26~0.57초(유휴 뒤 첫 요청 3.3초 1회 — 시각 경계 재조립 의심, 미확인) · `/congestion/estimates` 0.27~1.5초 · `/area-demand/forecast` 0.26~1.19초.
  무거운 화면은 인증 POST(쓰기 포함)라 운영에서 재지 않는다. 구조 발견: `/waiting` 은 by-type 4유형(각 8곳)을 **순차 4요청**으로 부른다(waiting/page.tsx — 동시 요청 503 이력 때문) — 요청마다 한국↔오리건 왕복·사용자 조회·같은 출발점 보행 탐색·근거 조회·저장이 되풀이된다.
- 다음: 로컬 하니스(실 DB 읽기만 — httpx 층에서 GET·읽기 RPC(`latest_congestion_for_facilities`·`area_demand_points_near`)만 통과, 나머지 쓰기·외부 LLM/카카오 호출은 가짜 응답, 인증은 dependency_overrides) + py-spy(설치됨)로 by-type(4유형·새 사용자)·보드 4연속·`/recommendations`·`/courses/plan` 의 CPU 핫스팟·DB 왕복 수를 잰다 → 오리건↔서울 왕복(~130ms)×왕복 수 + CPU 로 Render 시간을 추정 → 후보: 보드 한 요청(4유형을 한 번의 후보·경로·근거 계산으로) · 요청당 DB 왕복 줄이기 · 핫스팟 제거. 설계는 레드팀 뒤, 결과가 같음을 시험으로 잠근 다음 구현.
- 사람 작업: 없음(shadow 게이트는 10-01 01:37 KST 이후)

## 2026-09-29c — API 재설계 P3 배치 B: 보행 경로 csr 커널 (스위치 꺼진 채 — memo, 09-30 `dd2afc9` 로 main 반영)

- 도구·브랜치: Claude Code(데스크톱) · 독립 리뷰 워크플로(동등성·운영 2렌즈 → 반박 검증, 4에이전트) / `perf/p3b-csr-0929`(`docs/handover-0929-sync` 위)
- 커밋: b6181be..(이 기록) (구현 1 · 리뷰 수리 1 · 이 기록)
- 한 것: `services/spot/walking_csr.py`(순수 — 표준 `array` CSR, numpy/scipy 없음. 원본 순서 노드 번호·같은 공간 칸과 칸 안 순서·같은 엄격한 비교·정수 미터·무방향 연결 요소로 다른 요소 목적지를 미리 뺌) + 커밋된 `app/data/gyeongju_walking_graph.csr.bin`(1.07MB, `build_walking_graph.py --emit-csr`, 머리에 원본·본문 sha256) + `WALKING_ROUTE_KERNEL=csr`(기본 memo 그대로).
  이진이 원본과 안 맞거나 깨졌으면 원본 JSON 에서 만들고, 그것도 안 되면 memo 경로. csr 에서는 dict 그래프를 올리지 않고 부팅 훅(`main._start_boot_presnap`, 이미 있던 것)이 시설 목적지를 미리 스냅한다. csr 을 못 읽으면 예열은 0(dict 그래프를 부팅에 올리지 않음).
- 검증: api ruff + pytest 2100 · legacy 와 repr 까지 같음 — 데스크톱 36,000쌍·스냅 불일치 0, 리뷰 퍼즈(합성 ~4,900 질의 묶음·실제 스냅 20,000·쌍 ~4,700) 불일치 0 · 변이 3종과 리뷰 수리 시험 5건은 고치기 전 코드에서 실패 ·
  Render 모양(WSL systemd scope CPUQuota 50%·MemoryMax 512M, py3.12, 2회): 그래프 적재 뒤 RSS +29.4~29.8MB → **+5.5MB**, 적재 96~124ms → 20~23ms, 목적지 300곳 웜 호출 41 → 25ms.
- 다음·미결: P3 의 나머지(소비자가 스냅샷 읽기 · 예측 표)는 대기. `/health` 에 커널 칸은 없다 — 켠 뒤 로그 `walking_graph_csr_loaded origin=bin`·`walking_graph_presnap kernel=csr` 로 본다(`origin=json`·`walking_graph_csr_load_failed`·`walking_graph_presnap_skipped` 가 보이면 되돌린다).
  시험 한 줄 변경: `test_walking_graph.py` 의 `("csr", "memo")` 는 배치 B 를 기다리던 자리라 `("csr", "csr")` 로.
- 사람 작업: main 반영 뒤 Render `WALKING_ROUTE_KERNEL=csr`("사람 작업 대기")

## 2026-09-29b — 데스크톱: 노트북 124커밋 동기화 · 전수 점검(5영역 리뷰 → 반박 검증) · 문서 어긋남 정리

- 도구·브랜치: Claude Code(데스크톱) · 리뷰 워크플로(5영역 리뷰 → 영역별 반박 검증, 9에이전트, 읽기 전용) / `docs/handover-0929-sync`(main `f0f440b` 위) → main(09-30 `dd2afc9`, 사용자 푸시)
- 커밋: afa4ec0 (수정 1건) + 이 기록
- 한 것: 3cf5bf9..f0f440b(124커밋) 동기화 → 게이트 재실행 → 운영 확인(Vercel 번들 = f0f440b · CI green · `/health` 참조 스냅샷 ready·`parking_history` rpc · 경보가 Supabase 단계로 실제 판정 · Keep-Warm 이 반영 뒤 `/warmup` 호출) → 5영역 리뷰. P2a(rpc 는 스레드·DB 호출 없이 불변)·P3a 는 결함 없음, 확인 2건·가능성 1건(09-28b 다음·미결).
  고친 것: 저장 실패로 같은 합성 id(`mock-rec-id`)가 여러 추천 카드에 오면 카드마다 다른 id(`lib/recommendationIds.ts`) — 사진 커서가 서로를 되돌리며 깜빡이던 것·카드 하나 지우면 합성 id 카드가 다 사라지던 것.
  문서: 배포 상태 · 사람 작업 대기(조건부 문구 · 경보 설명 · 주간 학습 6주 실패 · 폰 스모크) · 09-28b/d/e 의 없는 해시·미푸시·3차 커밋 · 계획 표(P0a·P0b·P2a·P3 상태, B2·B4 예외, 9쪽) · SYSTEM_MAP 경보 판정·warmup · AGENTS 워크플로 목록.
- 검증: 동기화 직후 기준선 api ruff + pytest 2077 · web lint 0 errors(경고 153)·typecheck·test 69파일·build · 스키마 파리티 · check-docs. 수정 뒤 web lint 0 errors(경고 153)·typecheck·test 70파일(새 `recommendationIds.test.ts`)·build · check-docs. 리뷰 원자료는 저장소 밖(세션 워크플로 기록).
- 다음·미결: `/waiting` 을 캐시로 먼저 그린 뒤 0.3~2초에 추정 피드가 오면 같은 대기 카드끼리의 사진 우선 묶음이 갈라져 순위 배지가 바뀔 수 있다(de722e2 부터, 데모에서 같은 기기로 다시 열 때 보인다). 카드 한 줄이 추정 등급으로 바뀌는 것이 원인이라 '추정이 올 때까지 사진 묶음 보류'는 반대 방향 재배열일 뿐이고, 낡은 추정을 캐시에서 쓰는 안은 60분 신선도 규칙과 부딪힌다 — PM 결정 뒤 고친다.
  P3 배치 B 는 09-30 18:00 KST 까지 증명될 때만 · 데스크톱의 잠긴 빈 워크트리 `.claude/worktrees/agent-a20b30c1e3d0047f1`(3cf5bf9, 변경 없음)는 지워도 된다.
- 사람 작업: 폰 스모크 · 주간 학습 실패 로그 한 줄 · P3a Render 로그 · shadow 전환(모두 "사람 작업 대기")

## 2026-09-29 — 대기 보드 웹 27건: 사진 없는 장소 표지 · 같은 대기일 때만 사진 우선 · 줄 단위 자르기 (main 반영 f0f440b)

- 도구·브랜치: Claude Code(노트북) / `release/0930` → main(CI green 15:44 KST). 노트북 세션의 기록이 없어 09-29 데스크톱이 커밋에서 복원했다.
- 커밋: 8ad6266..f0f440b (27건 — fix 12 · feat 4 · test 11)
- 한 것: 대기 보드 조회를 run 단위로(A→B→A 에 옛 조회·예약 재시도가 되살아나지 않음, 버려진 by-type 요청은 AbortSignal) · 대표 카드 이름·메뉴·소개를 줄 단위로만 자름(`wholeLines`) · 사진 없는 장소 표지(장소 id 로 고른 경주 문양 + 유형 그림, `PlacePhotoFallback`·`placeVisual`) · 예상 대기가 같을 때만 사진 있는 장소를 앞에(`orderByWaitThenPhoto` — 더 짧은 대기를 앞지르지 않음) ·
  Wikimedia 출처는 그 사진이 드러난 뒤에만 · /explore 추천 카드 대표 사진이 깨지면 갤러리 사진 · 한국어 대기 한 줄은 띄어쓰기에서만 접음 · 영어 개수 칩 단수 · 하단 ⓒ TourAPI 줄 단축(4로케일). 새 재시도 없음(B4).
- 검증: CI green(f0f440b — web·api·e2e) · 09-29 데스크톱 재실행 web lint 0 errors·typecheck·test 69파일·build
- 다음·미결: 위 2026-09-29b(점검에서 나온 `/waiting` 재배열 · 추천 카드 합성 id 수정)
- 사람 작업: 폰 스모크("사람 작업 대기")

## 2026-09-28e — API 재설계 P3 배치 A: 보행 목적지 스냅 기억 · 시설 조회 왕복·복사 줄이기 (09-29 `f0f440b` 로 main 반영)

- 도구·브랜치: Claude Code(검증된 P3 명세 → 커밋별 구현 · 10ea2d4 원문과 동등성 대조) / `perf/p3a-0929`(10ea2d4 = release/0928 위) → `release/0930` → main
- 커밋: 4ab6eb7..(이 기록) (6건 + 리뷰 수리 3건 — 경계 테스트 둘·이 공개 보강). 순서는 스냅 기억 → 사각형 먼저 복사 → prior 스레드 → 타임세일 한 번 → 영업 근거 한 번. 기존 테스트 계약을 바꾼 마지막 두 건은 끝에 두어 따로 뺄 수 있다(각각 `git revert` 가능).
- 한 것: 보행 목적지 스냅을 그래프 객체에 기억 + 예열(`/warmup`) 때 시설 전체 사전 스냅(스위치 `WALKING_ROUTE_KERNEL` 기본 `memo`, `legacy` = 되돌림) ·
  `fetch_all_facilities` 가 사각형으로 먼저 좁히고 남은 행만 깊은 복사 · 관광 prior 붙이기를 스레드로 · 타임세일(조각 둘 이상) 한 번 조회 · 영업 근거(조각 둘 이상) 한 번 조회.
  손님이 받는 답은 같다. 공개된 차이는 영업 근거 둘(같은 마이크로초 동률은 id 순, 실패하면 그 호출의 근거가 통째로 빈다 — PM 수락).
  한 번 조회를 타는 곳(id 150개 초과): 메인 추천·by-type·부팅 예열 **그리고 `/infrastructures` 실시간 지도 경로**(참조 스냅샷 준비 전·낡음·`REFERENCE_SNAPSHOT_SERVE=legacy` 때,
  활성 시설 전체 ~1,682곳) — 명세 §4.3·611eb13 메시지에는 지도가 빠져 있었다. 실패 범위 차이는 지도에도 같다(그 요청의 근거가 통째로 빈다).
- 검증: api ruff + pytest 2077 passed(리뷰 수리 뒤) · OpenAPI 스냅샷·score.py 10ea2d4 와 동일 · check-docs · 10ea2d4 원문 대조 불일치 0(경로 실제 시설 1,682곳 × 출발 50곳 = 84,100쌍 ·
  시설 사각형 50개(실제 1,682행) · 타임세일 45가지 · 영업 근거 35가지 · prior 실제 1,682행). 기존 테스트 변경: 타임세일 조각 테스트는 단언 그대로 캡 폴백 경로를 타게 픽스처만,
  영업 근거 조각 테스트 둘은 새 계약으로(조각 크기 → 'URL 에 id 없음', 한 조각 실패 → 통째로 빈다).
  **이 두 곳은 '기존 테스트 단언 불변' 규칙의 예외라 PM 확인 필요**(611eb13 `test_availability_service.py` 단언 교체 · 7ee6821 `test_merchant_boost.py` 픽스처만).
  리뷰 수리로 새 테스트만 더했다: 타임세일 정확히 1000행(PostgREST 캡) 응답 → 조각 폴백 · 시설 사각형 경계 위 포함/한 칸 바깥 제외(변이 `>=`→`>`·`<=`→`<` 잡힘).
- 다음·미결: 배치 B(csr 커널 + 커밋된 바이너리, 부팅 사전 스냅 — `main.py` 훅은 이미 있고 csr 전까지 꺼져 있다)는 09-30 18:00 KST 까지 증명될 때만. 서명 전 Render 모양(0.5 CPU/512MB) 컨테이너에서 by-type·추천 콜드/웜 재측정(명세 §8).
- 사람 작업: main 반영 뒤 `/api/v1/warmup` 한 번 → Render 로그 `walking_graph_presnap`·`warmup_run_done` 확인, `merchant_boost_timesale_fetch_failed`·`availability_evidence_unavailable`(추천·by-type·**지도 요청 포함**)이 늘지 않는지. 되돌림은 env `WALKING_ROUTE_KERNEL=legacy`(재시작) 또는 커밋별 `git revert`.

## 2026-09-28d — API 재설계 P2a: 권역 수요 전망을 메모리 주차 이력 행렬로 (스위치 꺼진 채 — rpc)

- 도구·브랜치: Claude Code(명세 → 레드팀 3렌즈 → 수정 → 단계별 구현 워크플로, 단계마다 시험·변이 검사) / `perf/parking-history` → `release/0928` → main(09-29 새벽, 27cbebd 위 — 367514c..27cbebd 에 apps/api 변경이 없어 앱 코드는 rebase 전과 바이트 동일)
- 커밋: e76bd9f..f1af44a (24건 = 처음 10건(첫 기록 be58b13 포함) + 리뷰 수리 11건 + 수리 기록 + 2차 리뷰 수리 1건 + 이 갱신 — 기록에 있던 17c12e1·b72b812 는 rebase 전 해시라 저장소에 없다). 계획·전환 절차는 [`API_ARCHITECTURE_PLAN.md`](../API_ARCHITECTURE_PLAN.md) "P2a 전환 절차"
- 한 것: `services/parking_history.py`(56일 로트×시간 행렬 · 전용 스레드 부팅 적재·5분 꼬리·수집 직후 다시 읽기·30분 대조 · `/health.parking_history`) + 전망 서비스의 행렬 커널(`%.15g` — 운영 RPC 와 비트 동일)·정확 좌표 메모·백테스트 계획 공유 +
  `AREA_DEMAND_SOURCE` 분기: `rpc`(기본 — 도입 전 경로 그대로, 스레드·DB 호출 없음) · `shadow`(답은 rpc, 요청 비교·자기 탐침으로 차이만 셈) · `matrix`(행렬로 답하고 못 하면 그 호출만 rpc, 폴백 뒤 격자 캐시 비움, `/waiting` 전용 차선). PM 결정(09-28): 꺼진 채 반영.
- 검증: api ruff + pytest 2027 passed(rebase 뒤 HEAD, 2차 수리 포함) · OpenAPI 스냅샷·score.py 367514c 와 동일 · RPC 경로 원본 해시 고정(3cf5bf9 와 같음 — 367514c 의 전망 서비스는 3cf5bf9 와 같다, 부르는 도우미 9개 포함) · check-docs. score.py·SPOT 가중치·마이그레이션·웹 무변경.
- 리뷰 수리(기록 뒤 커밋 11건): 부팅 파싱 메모리 9.4→3.4MB(열·칸 객체 공유) · 차선에서 기다린 행렬 호출은 새 세대로 · 실패한 꼬리 도중 kick 은 백오프 존중 ·
  shadow 게이트 표본은 비교를 끝낸 탐침만 + `failed == 0` · 탐침 하루 ≤288회 실제로 · 종료 때 final 요약 · 시험 보강(ulp/value 경계·KST 날짜 경계·최근 좌표 고리).
  2차 리뷰 수리: 종료 때 아직 도는 shadow 비교(탐침·요청 비교)를 최대 3초 기다려 final 요약에 넣는다(shadow 모드만, 못 끝나면 `parking_history_shadow_drain_timeout`).
- 다음·미결: go/no-go 측정(Render 모양 0.5 CPU/512MB, 운영 시설 좌표 읽기 1회 승인됨)은 아직 — `matrix` 전 필수. P2b(격자 캐시·RPC 경로 삭제, 수집 실시간 공급)는 `matrix` 24시간 무폴백 뒤. `_points_locks` 누수(기존)는 P2b 에서.
- 사람 작업: main 반영 뒤 Render `AREA_DEMAND_SOURCE=shadow`(위 "사람 작업 대기").

## 2026-09-28c — P0b: 웹만 — 관제 장소 표 전량 · 지도 비상 경로 활성만 · /waiting 곡선 6점 · 숨은 탭 폴링 멈춤 (09-29 야간 배치로 main 반영)

- 도구·브랜치: Claude Code(하위 에이전트) / `web/batch-0928`(main `367514c` + 사진 출처 `40db900..bd2663b` 위)
- 커밋: 880b2e1..96e31ae (6건) + 이 기록. 스펙은 3렌즈 레드팀 뒤 PM 승인(2026-09-28, C1~C7 트레이드오프 포함). 단계 표는 [`API_ARCHITECTURE_PLAN.md`](../API_ARCHITECTURE_PLAN.md) P0b
- 한 것: 관제 장소 표가 이름순 1,000곳에서 잘리던 것 → (name,id) 전량·비활성 배지·이름 검색 · 지도 비상 경로(API 재시작 중)가 폐업 16곳을 그리던 것 → 활성만·id 페이지·최신 혼잡 RPC·갤러리 사진 · `/waiting` 곡선이 분 30 이후 통째로 안 쓰이던 것 → 서버 창 안으로 당긴 정시 6점·선행 1회 후 동시 3·noRetry·기준 시각별 곡선 · 숨은 관제 탭 폴링 멈춤('알림 받기' 켜짐이면 유지)·안전 화면 첫 진입 1회 · 탭 복귀 `/account/me` 5분 생략(실패 뒤·심사 대기 제외) · 추천 타임아웃 뒤 같은 POST 재전송 대신 by-type 대안(45초). 재시도 추가 없음(B4), 프리페치·Supabase 폴백 유지, API 계약·i18n 키 변화 없음.
- 검증: web lint 0 errors(경고 154 — 바뀐 파일마다 기준과 같은 수) · typecheck · test 62파일 · build 39페이지 · e2e 51 passed(새 2건) · check-docs. 새·확장 단위 테스트 7파일은 bd2663b 소스에서 전부 실패, 새 e2e 2건도 실패(C2 최신 혼잡 RPC 미호출 · C3 13:00 을 15분 앞에 물음 — 서버 창 밖).
- 리뷰 수정 c7b2f47..1c4d6a0 (4건): 추천 대안이 원래 장소 유형을 호출 시점에 읽음(카페 화면 대안이 음식점으로 차던 것 — C6 이 이 경로를 흔하게 만들었다, 새 e2e 로 수정 전 실패 확인) · 관제 이름 검색 대소문자·공백 무시, 지금 탭에 0곳이면 "카페 탭에 N곳" 한 번에 이동 · `/waiting` 곡선은 선행이 전망을 줬을 때만 동시 3(아니면 하나씩), 저장된 프리셋을 읽은 뒤 조회(먼 프리셋에서 'now' 선행 요청 제거), 병합 순수 함수 · 가드 보강(갤러리 매핑·안전 화면 비교·탭 복귀 겹침, 각각 변이로 실패 확인). 검증: lint 0 errors(경고 153) · typecheck · test 62파일 · build 39페이지 · e2e 52 passed · check-docs.
- 최종 리뷰 수정 a0d6c82..866b79d (5건, 사진 출처 작업 포함): 대기 보드 조회도 저장된 프리셋을 읽은 뒤 시작·조회 중 프리셋이 바뀌면 옛 조회는 남은 유형을 묻지 않고 결과·캐시를 버림(곡선만 막던 2e9c202 의 나머지 — 프로덕션부터 있던 'now' 한 벌 중복) · `/waiting`·추천 하단 ⓒ한국관광공사 TourAPI 줄에 '(출처를 따로 적은 사진 제외)' 4로케일(기존 키 값만) · 영어·일본어 대기 카드 2·3번이 이름 없이 뜨던 것 → 이름 한 줄 최소 높이 · 가드 보강(출처가 사진보다 늦게 붙는 프레임 탐침·소스 확인 복원, 두 줄 출처 누르는 폭을 글자로, 카카오 리뷰 줄 아래 ⓒ 자리, 관제 표 is_active 읽기 1곳). 새 테스트는 모두 고치기 전 코드·변이에서 실패 확인. 검증: lint 0 errors(경고 153) · typecheck · test 63파일 · build 39페이지 · e2e 61 passed · check-docs.
- 다음·미결: 09-29 새벽 반영됨(C1~C7 한 번에). 폰 스모크(스펙 §9.4)는 기록이 없다 — 위 "사람 작업 대기". 관제 대시보드는 390px 에서 사이드바 256px + `grid-cols-3` 라 장소 표 카드가 약 39px 로 눌린다 — 이번 이전부터의 문제로 범위 밖, 폰으로 관제를 여는 심사 대비는 별도 결정. 위 2026-09-28 항목의 "웹 경계 파라미터 이름 불일치"는 틀렸다(경계 필터는 적용된다 — 계획 문서에서 정정).
- 사람 작업: 없음

## 2026-09-28b — P0c: TourAPI 일배치가 좋은 값을 덮지 않게 · 수집 경보를 스냅샷 표에서 (main 반영 367514c)

- 도구·브랜치: Claude Code(하위 에이전트) / `fix/ingest-keyset-upsert`
- 커밋: 8a8f54f..d0bacd1 (3건) + 이 기록 + 독립 리뷰 수정 ca91cbe..af24be4 (6건, 각각 되돌릴 수 있게) + 2차 리뷰 수정 ed76621..1f70c50 (4건) + 이 갱신 + 3차 a405abc·4a1a6cb·6002c82·367514c(F401). 단계 표는 [`API_ARCHITECTURE_PLAN.md`](../API_ARCHITECTURE_PLAN.md) P0c
- 한 것: 일배치 bulk 쓰기를 키 집합이 같은 행끼리만(합집합 columns 의 NULL 채움 차단) · capacity 는 기존 행에도 매일 밤 기본값(PM 결정, 아래) · None 열(image_url·address)은 보내지 않음 · 사진 상세가 실패한 날 Wikimedia 대체 사진 금지. area-demand-alert 는 Supabase `area_demand_snapshots` 최신 행을 직접 읽는다(stale·api_unreachable 구분, Supabase 시크릿이 없으면 옛 API 판정 그대로), 매시 28분.
- 실측: 운영 일배치의 1차 bulk upsert 는 매일 42P10(부분 유니크 인덱스는 ON CONFLICT 대상이 못 된다)으로 실패하고 폴백(신규 INSERT·기존 행마다 UPDATE)이 실제 경로다 — '상세 NULL 덮기'는 운영에선 잠재였고, capacity·image_url·address 되돌리기는 실제였다.
- capacity — PM 결정(2026-09-28) "Keep nightly reset": 10월 심사가 끝날 때까지 수용 인원은 main 3cf5bf9 처럼 매일 밤 `CAPACITY_DEFAULTS`(타입별)로 다시 쓴다. 공유 관리자 계정에서 심사위원이 잘못 고친 값이 데모에 남지 않게 하기 위해서다(8f9813b 의 '새 contentid 에만'은 1f70c50 에서 걷어 냄, None 은 여전히 미전송 — NOT NULL). 심사 후 과제: 관리자가 고친 값에 표시(예: 관리자 PATCH 가 `features.capacity_source='admin'`)를 남기고 그 행만 건너뛴다.
- 리뷰 수정(스크립트·워크플로만, `app/**` 는 손대지 않음):
  - 대표 사진: detailCommon2 가 상세 항목을 돌려줬고 목록·상세 firstimage 가 모두 비면 그날만 `image_url=NULL`(거둔 사진이 남거나 Wikimedia 출처 아래 옛 사진이 뜨지 않게). 호출 실패·미호출이면 기존 값 유지. address 는 '확인된 부재' 신호가 없어 계속 None 미전송.
  - 좌표: 저장된 `features.coordinate_source='kakao'` 인 행은 그날 Kakao 매칭이 실패·동점이면 위경도를 보내지 않는다(검증 좌표 유지).
  - 폴백 INSERT 조각이 실패하면 행마다 다시 넣고 실패 contentid 를 로그에 — 나쁜 행 하나가 새 장소 100곳을 막지 않게. `GITHUB_STEP_SUMMARY` 에 "written X/Y" 한 줄. 종료 코드 규칙(75 재시도 사슬)은 그대로.
  - area-demand-alert: 끊긴 응답(IncompleteRead 등)도 재시도 후 `api_unreachable` 안내로(트레이스백 X) · Supabase 모드의 빈 결과는 `no_snapshot` 실패(새 환경만 Variable `AREA_DEMAND_ALERT_ALLOW_EMPTY=true`) · 오류 발췌에서 키·URL 가림 · 주석은 '매시 감지'를 약속하지 않음(스케줄러 best-effort, 실측 3~6시간 간격).
  - 2차: 항목 0개인 detailCommon2 응답은 '사진 없음' 확인이 아니다(image_url 을 지우지도, Wikimedia 로 바꾸지도 않음 — ca91cbe 회귀) · TourAPI 사진(대표 또는 갤러리)이 다시 생기면 저장된 갤러리에서 Wikimedia 사진만 빼고 출처를 `features.image_source=null` 로 걷어 낸다 — 기존 행 SELECT 가 `image_url, gallery_images` 도 읽어 저장된 TourAPI 갤러리는 남기고(`[]` 를 보내지 않는다), Wikimedia 사진이 남지 않은 옛 출처(main 이 남긴 'TourAPI 갤러리 + 옛 출처' 행)는 사진을 건드리지 않고 지운다. detailImage2 항목 0개 응답으로 저장된 TourAPI 갤러리를 Wikimedia 로 덮지 않는다(3차 리뷰). 웹 추천 카드(/main·/saved)가 Wikimedia 사진에 출처 줄을 붙이지 않는 기존 문제는 웹 게이트·화면 확인을 위해 별도 브랜치 `fix/card-photo-credit` 로 분리했다(`40db900`, 09-29 새벽 야간 배치로 main 반영) · 경보 시크릿에 U+200B 같은 글자가 있으면 요청 전 `api_unreachable`(`invalid_key_chars`·`invalid_url_chars`, 위치·코드포인트만 출력).
- 검증: api ruff + pytest 1850(새 9건, 수정 전 코드에서 전부 실패 확인) · actionlint + shellcheck · 스텁 PostgREST 13경우 · 운영 Supabase 읽기 1회(state=ok) · check-docs. 리뷰 수정: pytest 새 6건(수정 전 스크립트에서 전부 실패) · 가짜 HTTP 서버로 경보 스크립트 원문 10경우(ok·stale·빈 결과·허용 변수·IncompleteRead·401·503×3, 로그·Summary 에 키·URL 없음 — 수정 전 원문은 5경우 실패) · actionlint 1.7.12. 2차: pytest 1862(새 6건 — R1·R2 는 수정 전 코드에서 실패, capacity 단언 2건은 PM 결정에 맞춰 뒤집음) · 경보 하네스 12/12(U+200B 키·주소 2경우 추가, 수정 전 원문은 둘 다 실패) · actionlint
- 다음·미결: (09-29 데스크톱) "배포 상태"·"사람 작업 대기"의 경보 설명 갱신함 · 반영 뒤 실제 실행 간격 3~7시간(Supabase 단계로 판정) · 충돌 대상 정리는 RPC 단계에서 — 그때 Kakao 좌표를 지키는 행이 위경도 키를 빼고 보내는 것(`_write_payload`)을 저장된 값으로 채워 보내게 바꿀 것: INSERT … ON CONFLICT 는 충돌 판정 전에 NOT NULL 을 검사해 그 조각 전체가 23502 로 폴백에 떨어진다(오늘은 1차 upsert 가 42P10 으로 먼저 실패해 영향 없음, 가짜 표는 NOT NULL 을 검사하지 않아 시험이 못 잡는다).
  - 3차 6002c82: Wikimedia 조회의 이상 응답·깨진 갤러리 URL 은 그 행의 대체 사진만 건너뛰고 밤 적재는 계속 · `tests/scripts/conftest.py` 가 `GITHUB_STEP_SUMMARY` 를 비워 시험이 CI Summary 에 가짜 적재 줄을 남기지 않는다.
  - 관리자 승인 경로 `app/routers/search.py` `_upsert_facility` 는 이미 있는 contentid 에도 capacity 를 기본값으로, image_url·address 를 None 으로 되돌리고 features 를 통째로 바꾼다(`overview_i18n` 번역·Wikimedia 출처·Kakao 좌표 표시가 지워진다). 일배치와 같은 `_write_payload` + features 병합을 쓰거나 "이미 있음" 가드를 둘 것.
  - 새 장소가 들어온 첫날 밤 사진 호출이 실패하면 Wikimedia 대체 사진을 건너뛴다 — 다음 날 밤 스스로 채워지므로 수용.
- 사람 작업: 없음(Supabase 시크릿은 ingest 가 이미 쓰는 값)

## 2026-09-28 — API 재설계 1단계: 참조 스냅샷으로 지도 4초 → 수 ms (P0a·P1)

- 도구·브랜치: Claude Code(데스크톱 — 노트북 작업 392커밋 동기화 후) · 감사 워크플로(6영역 감사 → 설계 → 레드팀 2렌즈) + 구현 워크플로(구현 → 독립 리뷰 2렌즈 → 수정) / `perf/reference-snapshot`
- 커밋: fd5af2d..9ae0657 (13건) + 이 기록. 계획·실측·단계 상태는 [`API_ARCHITECTURE_PLAN.md`](../API_ARCHITECTURE_PLAN.md)
- 한 것: 지도 `/infrastructures` 가 요청마다 시설 2MB를 서울에서 다시 읽던 구조를 `services/reference_snapshot.py`(불변 스냅샷 + 미리 직렬화한 바이트 · ETag/304 · 시각 경계마다 재조립 · 마지막 정상본 · 건전성 검사 · 쓰기마다 mark_dirty)로 바꿨다. 스냅샷이 없으면 옛 경로(새 503 없음). P0a: RPC 실패 시 1,682 스레드 팬아웃 제거 · 시설 페이지네이션 id 정렬 · httpx URL 로그 차단.
- 검증: api ruff + pytest 1841 · OpenAPI 스냅샷 동일 · check-docs · **실 DB 읽기 대조**(데스크톱): 3개 필터 모두 옛 경로와 JSON 동일(1,682곳·순서 동일), 스냅샷 3~13ms vs 옛 경로 1.2~1.5초, 304 동작, 요청당 힙 12~13MB → 3MB · 리뷰 13건 반영(11 수정, 2 부분 — 사유는 커밋 본문).
- 다음·미결: main 반영 후 Render 로그 `served="snapshot"` 비율·`/health` 의 `reference_snapshot`·RSS 확인 → P2(주차 이력 행렬, −44~109MB) · P3(소비자 이전·보행 CSR·예측 표). 롤백은 Render env `REFERENCE_SNAPSHOT_SERVE=legacy`(재시작). 웹 경계 파라미터 이름 불일치(필터가 한 번도 안 걸림)는 화면 결정 대기.
- 사람 작업: 공공 API 키 회전(아래 "사람 작업 대기").

## 2026-09-27 — TourAPI 일배치: 목록 재시도 · 일시 오류일 때만 새 러너 재실행 · 공개 이슈 알림 없음

- 도구·브랜치: Claude Code / `fix/ingest-reliability-v3`(09-24 `fix/ingest-reliability-v2` 를 main 위로 옮기고 리뷰 반영, 한 커밋) → main
- 커밋: 58c8bfc (1건) + 이 기록
- 한 것: 09-15·19·20·22 일배치 실패는 일부 러너에서 apis.data.go.kr 첫 호출이 10초 안에 안 닿은 것. 목록 호출 4회 재시도, 그래도 일시 오류면
  exit 75 → 그때만 새 러너 재실행(최대 2회, 상세 조회·DB 쓰기 전에만 75). 다른 실패는 재실행 없이 exit 1(쿼터 3배 방지). 실패 이슈는 열지 않는다(공개 저장소 — PM 결정).
- 검증: api ruff+pytest · yaml.safe_load · actionlint+shellcheck · 독립 리뷰(종료 코드 전달·스텁 서버로 75/1 재현).
- 다음·미결: 04:00 실패 메일이 와도 옆에 auto_retry 실행이 초록이면 데이터는 갱신된 것 — **Re-run 금지**(재시도 사슬을 다시 건다), 필요하면 Run workflow(auto_retry 비움).
  상세 조회가 실패한 행은 bulk upsert 가 상세 컬럼을 NULL 로 덮는 기존 문제(main 에도 있음) — 후속.
- 사람 작업: 없음

## 2026-09-26c — Supabase 연결을 요청마다 혼자 쓰게 (by-type 추천 503 세 구간의 근원)

- 도구·브랜치: Claude Code / `fix/supabase-connection-isolation` → main
- 커밋: bd44110 (1건) + 이 기록
- 한 것: 09-26 KST 09:33·15:41·16:40 세 구간에 by-type 추천 503 41건과 관리자·impact·문의·랩 500. 전부 Supabase 가 연결째 끊은
  `ConnectionTerminated error_code:1/9`(정상 종료 0 은 0건) + EBADF 1건 — 여러 스레드가 동기 HTTP/2 연결 하나를 나눠 써 스트림 번호·HPACK 이
  어긋난 것(hpack `deque mutated during iteration` 도 같은 경합). `core/supabase.py` 가 요청마다 연결을 혼자 빌려 쓰게(`_ExclusiveConnectionTransport`),
  HTTP/1.1 로 바꿨다. 재시도 규칙은 그대로, 풀 닫기는 그 요청의 연결에만 닿는다. 08-28 의 http2=False 실패는 당시 풀 통째 닫기 + 재시도 밖 본문 읽기 탓으로 본다.
- 검증: api ruff+pytest 1713 · 새 회귀 테스트 17건(수정 전 코드에서 7건 실패 확인) · WSL 카오스 하니스 45,471요청 — 예전 구성 실패 584·중복 POST 1,381·
  EBADF 2,486, 새 구성 전부 0 · 소크 게이트 회귀 없음 · 독립 리뷰 2렌즈(동시성·실행) 통과. RSS 운영 모양 부하 동일(62연결 동시 +6.5MB).
- 다음·미결: 배포 뒤 Render 로그의 `supabase_stale_connection_retry`·`recommend_by_type_failed`·p95·메모리 확인 · 쓰기 요청이 서버 처리 뒤 끊기면
  재시도가 한 번 더 보내는 기존 경로(심사 뒤 멱등 키/재시도 범위 축소) · `availability_service` 가 예외를 문자열만 남김(traceback 없음) ·
  area-demand-alert 가 API 503 한 번에 JSON 파싱 오류로 거짓 경보(09-26 16:21).
- 배포 직후 회귀·즉시 수정: 운영 `SUPABASE_SERVICE_ROLE_KEY` 끝의 줄바꿈을 HTTP/1.1(h11)이 헤더로 거부해 service_role 호출이 전부 실패
  (20:23~ KST, predict 갱신·서울 적재·영업 근거 조회) → `config.py` 가 Supabase URL·키 앞뒤 공백을 걷는다(회귀 테스트 14건, 수정 전 코드에서 14건 실패).
- 사람 작업: 없음

## 2026-09-26b — 관제 대시보드 추정·예측·시나리오 모드 main 반영

- 도구·브랜치: Claude Code / `feature/admin-predicted-mode-v2`(633487c 를 8033719 위로 충돌 없이 옮김 + 검증 수정 3건) → main
- 커밋: 990b315..c2f97ad (4건) + 이 기록
- 한 것: 실측이 5건 미만인 관제 패널이 빈 칸 대신 라벨 붙은 값(추정·예측·시나리오)을 보인다(09-22 PM 결정). 검증에서 고친 것 — 예측 앵커가
  상한에 붙어 100%로 보이던 문제, 추천 고리 4패널(수락률·DAU·재배치·깔때기)을 **함께** 전환(시나리오 재배치와 실측 수락률 0% 모순 제거 — PM 09-26 승인),
  비활성 시드 제외(`is_active`), 예측 전용 문구의 관광공사 근거 오기, 툴팁의 내부 파일명, 신선도 배지의 추가 무거운 관리자 호출(8→7) 제거.
- 검증: web lint(0 에러)/typecheck/test 56/build 39 · e2e 44 · check-docs · 오프라인 렌더 하네스 14상태(스크린샷) · 독립 리뷰 3렌즈 재검증 통과
- 다음·미결: 자료가 얇을 때 브리핑이 늦게 오면 추천 고리 4패널이 몇 초간 시나리오였다가 실측으로 바뀜(운영은 실측 5건 이상이라 해당 없음) ·
  관제 콘솔 390px 사용 불가(기존과 동일) · 쿠폰 패널이 비활성 시드를 보임(기존과 동일).
- 사람 작업: 없음

## 2026-09-26 — 관제 콘솔 튕김·서버 멈춤·닫힌 HTTP/2 연결 재시도 (운영 긴급 수정 3건)

- 도구·브랜치: Claude Code / `fix/supabase-h2-closed-retry`(`0ae42b8`) + `fix/admin-gate-no-bounce`(`d257f98`→`5f8e4b9`) +
  `fix/walking-routes-off-event-loop`(`4d21383`) → main. Render `4d21383` Live · Vercel 번들에 새 게이트 확인(09-26 02:0x KST).
- 한 것: ① 01:21 KST 관제 콘솔 '튕김→재접속' — 코스 계산 23초 동안 /account/me 가 프런트 10초 타임아웃, `admin/layout.tsx` 가
  그 실패를 권한 없음으로 읽어 로그인으로 보냈다 → `lib/adminGate.ts`(부정 판정일 때만 이동, 닿지 못함은 콘솔 유지/다시 시도).
  ② 멈춤의 근원: `spot/travel.py` 가 28,832노드 Dijkstra 를 **이벤트 루프 위에서** 돌렸다 → `asyncio.to_thread`(결과 동일).
  ③ 09-21 이후 50회+ `SEND_HEADERS in state ConnectionState.CLOSED` 실패(추천·계정·관제) → 해당 LocalProtocolError 만 stale 재시도.
- 검증: api ruff+pytest 1649 · web lint(0 에러)/typecheck/test 55/build 39 · CI(5f8e4b9) 4잡 green · 새 회귀 테스트 3종은 수정 전 코드에서 실패 확인.
- 추가 배포 `b3eefef`(02:52 KST 가동): PostgREST 응답 json.loads 파싱(`core/postgrest_json.py`) · 관리자 무거운 조회 RSS 사전점검(5초 1회 반환,
  400MB 이상이면 그 조회만 503) · 관리자 집계 동시 중복 합류(저장 없음) · OpenAPI 계약 스냅샷 테스트. Linux 실측 기동 132→113MB, 관리자 버스트 CPU 절반.
  배포 확인: Render Live · 파서 설치 경고 0 · 공개 GET 4종 200 · 오류 0.
- 추가 배포(모두 CI green·Render Live·배포 후 오류 0): `0bfc485` pyproj 지연 적재(기동 -15MB) · `353f831` /health async +
  GIL 전환 1ms(스레드풀 포화 시 헬스체크 재시작 방지) · `6b80f50` 권역 수요 백테스트 정확·색인 재작성 + 캐시 잠금·single-flight
  (관광객 CPU 87~96% 원인, Linux 0.5 CPU: 대기 보드 61→5.7초·코스 44→1.7초·흐름 86→9초, 골든 응답 486/486 바이트 동일,
  동시 제거 경쟁 503 수정) + glibc mmap/trim 문턱 128KB(-5MB). 운영 실트래픽에서의 속도는 아직 미관측.
- 다음·미결: 재시도 전송의 풀 전체 닫기(중복 POST·Linux 최대 120초 멈춤) — V4 패치는 독립 리뷰 차단(쓰기 실패 증가·httpcore 내부 의존),
  httpx/httpcore 고정·업그레이드와 함께 심사 뒤 재검토 · 모르는 kid JWKS 재조회 제한 보류(키 교체와 겹치면 401) ·
  구조 개편 G0~G3(라우터 계층 위반 9건 제거, 시제품 1684 통과) 심사 영향 작업 뒤 · 보행망 CSR(-23.5MB)·권역 수요 GridSeries(-74MB) ·
  /account/me 401 시 세션 갱신 1회 재시도(운영 401 0건).
- 사람 작업: 심사 계정 두 개로 로그인 → 관제 대시보드·상인 콘솔 진입 확인(비밀번호 입력은 사람만).

## 2026-09-25 — API OOM 대응 승격: 관제 대시보드 동시 조회 상한·메모리 반환 + 09-24 OOM 수정

- 도구·브랜치: Claude Code(원인 조사 워크플로 5렌즈 + 수정 검증 워크플로 4렌즈) / `fix/api-oom-admin-gate` = `ec127ee` +
  `0408bd7`·`c3e700d`(09-24 OOM 수정, 미배포였음) + `09edacb`·`0ce394d`(관제 대시보드 게이트) → main.
- 한 것: Render `nextspot-api`(512MB 단일 인스턴스)가 09-21 이후 8회 OOM 재시작 — 운영은 OOM 수정이 없는 `6a7d653` API 였다.
  09-25 18:15 KST 는 관제 대시보드가 무거운 관리자 GET 7개를 한꺼번에 쏜 순간(예열이 계단식으로 남긴 ~335MB 위, 09-22 09:40 도
  같은 패턴), 나머지는 예열 직후·예열 타임아웃 직후. `09edacb`: 무거운 관리자 GET 을 동시 2개로 묶는 ASGI 게이트 + 끝날 때마다
  gc·`malloc_trim(0)`(예열 끝에도) · model-trust 는 스냅샷 통째 대신 읽는 칸만 JSON 경로로(거부 시 통째 조회로 물러섬).
- 검증: api `ruff` + `pytest` 1644 통과 · 리뷰 3렌즈(ship, 비차단 지적 1건 `0ce394d` 로 반영) · Linux 전후 RSS(합성 운영 규모,
  관리자 GET 7개 동시): 피크 main 369~375MB → 165~172MB, 예열 뒤 208MB 고정 → 139MB 로 반환, JSON 경로 거부 폴백 시 256MB.
- 다음·미결: 배포 후 Render Metrics 에서 관제 대시보드를 한 번 열어 RSS 가 되돌아오는지, 로그에 `admin_trust_slim_select_failed`
  가 없는지 확인. 예열(GitHub Actions `warmup.yml`)이 남기는 캐시 상한은 `0408bd7` 이 맡는다.
- 사람 작업: Render 대시보드에서 배포 커밋이 `09edacb`+ 인지, `MALLOC_ARENA_MAX=2` 가 이미지 env 로 들어갔는지(Dockerfile) 확인.

## 2026-09-21c — 통합: yunseong 데모 콘솔·비교 헤더·데이터 절 + 심사용 계정 안내 → main 승격 준비

- 도구·브랜치: Claude Code(통합 병합 · 6렌즈 리뷰 워크플로 + 3렌즈 검증 워크플로 · 게이트 전체) / `feature/judge-demo-integration`
  = `feature/judge-account-hint`(`9ec3894`·`73849a7`) + `origin/yunseong`(`c8c1b5f`…`71cfc38`, 4커밋) → main.
- 커밋: `fafdd06`(병합 + 통합 수정) → 리뷰 반영 커밋(해시는 git log) + 이 기록.
- 한 것: 두 갈래가 관문 화면과 4로케일 JSON 끝 블록에서 충돌(5파일) — import 두 줄 모두 유지, JSON 은 키 단위 3-way
  병합(양쪽 변경 충돌 0). yunseong 이 가져온 것: `?demo=1` 읽기 전용 상인 콘솔·관제 대시보드(고정값, 서버 호출 없음),
  추천 카드 "A 혼잡 → 대신 B" 비교 헤더와 반응하는 컨트롤, 소개 '데이터' 절(공사 API 를 어디에 썼는지 표), 대기 보드 대기 시간,
  마이 성과 숫자, 브랜드 404. 통합 수정: 소개 e2e 가 '데이터' 접힘(`data-data-fold`)을 '계획'과 같은 단일 예외로 허용
  (yunseong CI 의 service-guide 실패 원인) · 호출이 사라진 `guide.roleRequired·merchantCta·adminCta` 4로케일 삭제 ·
  yunseong CI 의 api 실패(`test_warmup_recovers_when_the_task_cannot_be_scheduled`)는 main 의 warmup 수정이 빠진 옛 기준
  때문이라 병합 후 통과.
  **6렌즈 리뷰(54 에이전트) + 4 에이전트 수정 반영:** ① 데모 플래그가 `/admin/*` 전 경로의 게이트를 껐다 → `/admin/dashboard`
  한 화면에만, 경로 바뀔 때 재판정, `/admin` 리다이렉트가 쿼리 보존 ② 소개에는 심사 계정 이메일 대신 두 관문 링크
  (`/merchant`·`/admin/login`) — 계정 안내는 관문·로그인 화면이 맡는다 ③ 데모 화면에서 실제 로그인으로 가는 길
  (`demo.realLogin`) + 관제 데모의 390px 대응(데모에서만 사이드바 숨김·반응형 그리드) + 상인 데모 뒤로가기 → 관문
  ④ 마이페이지에 게스트·관광객용 '콘솔 미리보기' 카드(두 데모로) ⑤ 대기 보드: `CONGESTION_DATA.md` §2 대로 주차·관광 지수를
  분(分)으로 바꾸지 않는다 — 대기 형태 근거(server·ranking·baseline·실측)만 분, 나머지는 주변 수요 등급, '대기 없음'은
  server 근거만, 히어로 최단 대기에 추정 칩(`lib/waitEstimate.test.ts`·`areaDemandCurve.test.ts` 추가) ⑥ 추천 카드
  비교 헤더·'수집 중' 패널을 `showCompare`(/main 만)로 게이팅, 재계산 비상 마감 3s→요청 타임아웃+2s(거짓 '같은 결과' 토스트
  제거), 히트맵 주차 요청 실패 시 잠금 해제 ⑦ 문구: `wait.basis*`·`dataTab.screen*` 에서 내부 기제(가중치·엔진·검증값) 제거,
  ja·zh 에 영어 그대로 들어온 약 80키 번역.
  **2차 검증(3렌즈 리뷰 + 반박 검증, 21 에이전트, 확정 6건) 반영:** ⑧ 대기 보드 — 추정 0분은 히어로 '최단 대기'
  후보에서 뺀다(`heroWaitCandidate`, 카드가 '여유'라고만 말하는 것과 같은 규칙) · 분이 없는 등급 카드의 '한산해지는
  시각'은 권역 수요 곡선이 있을 때만(`showsCalmLine`; 내장 시간대 곡선만으로는 말하지 않는다) ⑨ 소개 안내문의 관문
  링크를 문장 아래 줄로(문장과 한 줄로 이어 읽혔다) ⑩ 마이페이지 '콘솔 미리보기' 카드는 계정 판정이 끝난 뒤에만
  ⑪ `/admin?demo=1` — 인덱스 리다이렉트가 데모 플래그를 통과(막으면 로그인으로 떨어졌다) ⑫ 마이 요약 카드 제목을
  두 모드 '누적 임팩트'로 통일(aria·상세 화면과 같은 이름) ⑬ /main — 재계산 비상 마감을 테마 칩 요청(45s) 기준으로,
  주차장 분기에서 예약된 토스트까지 걷기, 열지도 주차 잠금은 정리된 effect 가 풀지 않는다.
  **⑭ 로그인 장애 실측(09-22 09:29~09:31 KST) 반영:** 심사 관리자 계정은 Supabase 로그인에 성공했는데(last_sign_in
  00:29:39Z) 같은 시각 Render 인스턴스가 헬스체크 타임아웃으로 죽어 있어(Events: 9:31 failed → recovered; 앞선 24시간에
  OOM 512MB 로 6회 재시작) `/account/me` 가 실패 → 관제 관문이 '로그인이 필요합니다'로 튕겼다. 서버에 닿지 못한 것은
  세션 없음이 아니다: `lib/account.tsx` 가 `unreachable`(타임아웃·5xx)을 내보내고 자동 재시도를 1회 → 3회(2.5s·5s·8s)로,
  `/admin/login`·`/merchant` 관문은 그때 '서버 연결을 확인하고 있어요 · 다시 시도'(`merchantGate.server*` 4로케일)를
  보여 준다. 근본 원인(API 메모리)은 별도 브랜치 `fix/api-memory-512mb` 의 몫. 심사 상인 계정(openapi@naver.com)은
  09-20 이후 로그인 기록이 없다 — 그 계정이 안 되면 Supabase 가 비밀번호 단계에서 거절한 것이라 시드 재실행
  (`JUDGE_ACCOUNT_PASSWORD`)으로 맞춘다(실 DB 쓰기 — 사람 확인 후).
- 검증: web `lint`(0 에러·155 경고, 전부 기존) · `typecheck` · `test`(54 파일, i18n 키 패리티 포함) · `build`(정적 export) · e2e 44 통과(390px·4로케일) · api `ruff`+`pytest` 1606 통과(병합 직후; 이후 api 무변경) · 스키마 parity(`build_reset.mjs`) · `check-docs` · 390px 스크린샷 ko(라이트)/en(다크): 로그인·`?next=` 로그인·상인 관문·관제 로그인·소개·두 데모·마이페이지 '콘솔 미리보기' 카드. 리뷰 2회: 6렌즈 54 에이전트 → 4 에이전트 수정 → 3렌즈 21 에이전트 반박 검증(확정 6·반박 4·저위험 4).
- 다음·미결: 팀원 브랜치 `yunseong` 은 이 병합으로 main 에 들어가므로 이후 작업은 main 을 다시 당겨 시작한다. 리뷰에서 반박된 항목(권역 곡선 밖 시각의 전망 무시 · 업종 기준선 대기의 표기 · 상인 데모 헤더의 같은 목적지 두 컨트롤 · 관제 로그인의 한국어 고정 문구)은 이 변경 이전부터 있던 동작이라 손대지 않았다. 남은 것: 실제 관제 콘솔(데모 아닌 화면)의 390px 레이아웃 없음 · /saved 의 '수집 중' 배지 고정 · 소개를 열 때마다 신선도 조회 · 마이페이지 프로필 블록의 한국어 고정 문구('AI 취향 프로필'·'추천 엔진이 이해한…' — 4로케일 미적용, en 화면에서 그대로 보인다) · /mypage/impact 예시 값이 요약 카드와 별도 상수.
- 사람 작업: `git push origin feature/judge-demo-integration:main`(fast-forward). 배포 후 시크릿 창에서 데모 두 화면
  (`/merchant?demo=1`·`/admin/dashboard?demo=1`)과 두 계정 로그인 확인. 운영사무국에 추가 계정 통보.

## 2026-09-21b — 심사용 계정 안내: 로그인 화면과 두 콘솔 관문

- 도구·브랜치: claude.ai 세션(패치 초안) → Claude Code(워크트리 적용 · 7렌즈 리뷰 워크플로 + Codex 교차 리뷰 · 검증 · 푸시) /
  `feature/judge-account-hint` → main.
- 커밋: `9ec3894` (기능 1건) + 이 기록.
- 한 것: 제출 양식은 테스트 계정 도메인을 **하나만** 받는데 콘솔 계정은 둘이라(사장님 `openapi@naver.com`, 관제
  `openapi@gmail.com`), 폼에 못 적은 쪽 콘솔은 심사위원이 들어올 방법이 없었다. `JudgeAccountHint`를 `/login`
  (`?next=`가 콘솔이면 그 계정만 + 이메일 자동 입력, 없으면 두 계정을 역할과 함께), `/admin/login` 두 상태, `/merchant` 관문에 붙였다.
  `/merchant`는 게스트(익명)·관리자 계정에 버튼이 하나도 없던 막다른 길이라 로그인 버튼도 넣었다(이미 로그인된 계정에는 '다른 계정으로 로그인').
  서비스 소개(`/guide`)에는 넣지 않았다 — 소개는 관광객 문구만 두기로 한 09-20 결정을 따랐고, 소개의 콘솔 버튼이 곧장 관문으로 보내
  거기서 안내가 보인다(넣으려면 `GuideContent.tsx`에 `<JudgeAccountHint />` 한 줄, 문구 키는 이미 있다).
  계정↔역할 정본은 `seed_judge_accounts.py`이고 `lib/judgeAccounts.test.ts`가 어긋남을 잡는다. 비밀번호는 화면·번들에 두지 않는다.
  리뷰 반영: 라벨 위·주소 아래 2줄 배치(ja 라벨이 고정폭을 넘쳤다) · '입력' 버튼을 `dd` 안으로(HTML 내용 모델) ·
  가입 탭으로 바꾸면 미리 넣은 심사 이메일을 비움 · `auth-flows.spec.ts`에 심사 계정 안내·자동 입력 케이스 추가.
- 검증: web lint 0 errors · typecheck · test 52파일(i18n 4로케일 패리티) · Turbopack `next build` 정적 프리렌더 · check-docs ·
  Playwright e2e 전체 43개 중 42 통과 + `voice-controls.spec.ts:99` 1회 실패 후 단독 재실행 통과(`/main` 음성 테스트, 이 변경과 무관) ·
  리뷰 반영 뒤 `auth-flows.spec.ts` 재실행 · 390px 스크린샷 10장(ko·en × `/login` 3상태·`/merchant`·`/admin/login`)으로
  계정·자동 입력·가로 스크롤 없음 확인.
- 다음·미결: 공용 `/login`(`?next=` 없음)에 두 계정을 보이는 것은 심사 기간의 의도적 선택 — 심사 뒤 관광객 화면에서 빼려면
  `app/login/page.tsx`의 힌트 렌더를 `judgeConsole &&`로 묶는다. 심사 계정의 시설 삭제·설정 변경 차단(관리자 API)은 하지 않았다.
- 사람 작업: 배포 후 시크릿 창에서 두 계정 로그인 → `/merchant`·`/admin/dashboard` 열림 확인. 운영사무국에 추가 계정 통보.

## 2026-09-21 — 제출일 전면 스윕: 출처표기·관제 라이트 테마·상용 UI·심사 대비

- 도구·브랜치: Claude Code(메인 + 병렬 서브에이전트 다수 + 워크플로 2회) + Codex 병행 / `feature/judge-guide` → main (`706353a`…`6a7d653`+).
- 한 것: ① 관제 콘솔 라이트 종이 테마 전환(hanok 토큰 재정의 + 전 화면 잔존 다크 텍스트 색·차트 hex 일소) 및
  NextSpot 워드마크 적용, 대시보드 F-패턴 재배치·로딩 실루엣(시머·블러 고스트·비선형 동기화 스트립).
  ② 공모전 출처표기 보강: 추천 카드 기본 상태 ⓒ배지, /waiting·/course·/explore 푸터, /main 동기화 칩 상시 표기,
  랜딩 출처 줄 승격. 관제 로그인 부제의 공공기관 운영 주체 표기 제거(출처 각주만 허용 — 재발 금지).
  ③ 고백형 문구 정리: 신뢰도 패널(관측 0 카드 게이팅·0.0% 타일 억제·안내/점검 분리), 가드레일·엔진 검증 문구
  상태+행동형 재작성, 관광객 4로케일 문구 12종 교체, 죽은 demoData 키 삭제.
  ④ 상용 UI: 랜딩 히어로(경주 배지·가치 칩 4종), /waiting·/explore·/saved 골드 랭크·히어로 스탯,
  사장님 콘솔 개편, /main 초기 지도 중심 가시영역 보정 + 언어 전환 노출, 대기보드 스테일-우선 캐시.
- 검증: web lint(0 errors)/typecheck/test 50파일/build 전 페이지 프리렌더, api ruff/pytest 1,606건. 배포 후 랜딩·/waiting·/main·관제 로그인 브라우저 확인.
- 다음·미결: 컴플라이언스 감사 결과와 제출 붙여넣기 블록은 팀 로컬 제출 문서에 정리(심사계정 로그인 실증·기능설명서 지정 양식·폼 지역특화 체크가 사람 필수 항목).
- 사람 작업: 심사계정 2종 브라우저 로그인 확인, 콘텐츠랩 제출(16:00 전), data.go.kr 보조 API 2종 승인 확인 후 폼 기재 여부 결정.

## 2026-09-20c — 대기 문제와 해결만 남긴 서비스 소개

- 도구·브랜치: Codex / `feature/judge-guide` → main (`a3b8a6b`).
- 한 것: `/guide`의 추상적인 취향 서사와 점수·데이터·사업·전체 기능 등 6개 설명 장을 제거했다. 첫 화면은
  “줄 서는 대신, 경주를 한 곳 더”를 중심으로 긴 줄·밀리는 일정·포기하는 장소라는 관광객 문제와,
  도착 시점 혼잡 비교→비슷한 경험의 가까운 대안→바로 가는 코스라는 해결만 보여 준다. ko/en/ja/zh를 함께 반영했다.
- 검증: web typecheck · i18n 키/4로케일 파리티 · 정적 build 39페이지 · guide Playwright 7건
  (4로케일, 320/390/1440px, 키보드·테마) 통과. Vercel `/guide` 응답에서 새 문제·해결 문구와 이전 문구 부재를 확인했다.
  최신 main CI에서 guide 포함 e2e는 통과했고, 전체 결과는 별도 변경의 web `congestionEstimate` 테스트와 API pytest 실패로 빨간불이다.
- 다음·미결: 소개 화면 코드 작업은 없음.
- 사람 작업: 최종 제출 전 실제 심사 기기에서 `/guide` 첫 화면을 한 번 눈으로 확인.

## 2026-09-20b — 심사 체험을 연결하는 서비스 소개

- 도구·브랜치: Codex / `feature/judge-guide` — `bf954d0` 원격 main을 새 클론으로 받아 작업.
- 한 것: 왼쪽 아래 도움말 → 상태를 보존하는 소개 대화상자 + 공유 가능한 `/guide`. 경주 문제·같은 경험의 대안·SPOT 근거·데이터 활용·실행 흐름·지역 운영의 여섯 장면. ko/en/ja/zh, 모바일·야간 테마·키보드 접근 지원.
- 보강: 취향→지도→코스 체험 순서, 코스 고정/재계획, 관측·추정·수집 중 구분, 권한이 필요한 콘솔 안내. 창업 신청서의 검증 가능한 계획을 바탕으로 여행 시간 문제·주민 기대효과·12주 실증·단계별 사업 모델·지역 대학 팀 역량을 간결하게 추가했다. 제휴·과금·도착·대기 절감·혼잡 완화는 계획과 실측 조건을 명시한다. 마무리 교차 검토로 목적지 선택 모형 근거·상인 타임세일 수요 유도·B2B 쿠폰 폐루프 근거·타 지역 확장 계획을 보강하고, 팀 표기를 '대구'로 바로잡고 죽은 키(futureTitle)·orphan .future CSS를 정리했다. 전체 기능 챕터 상단에 시그니처 6종 그리드(도착시점 예측·결합 산식·음성 비서·B2G 관제·학습 취향·배리어프리)를 추가해 구현된 독창성을 전면 배치했다.
- 검증: Astra6 전략 검토 + Sol 코드 검토(포커스 복원·모바일 하단 여백 보완). web lint(기존 145 warnings, 0 errors)/typecheck/test(50파일)/build(39페이지), e2e 30건, API ruff/pytest 1,534건, 스키마 파리티·문서 검사 통과.
- 다음·미결: `feature/judge-guide` 검토 후 main 반영. 기존 작업 폴더와 프로덕션은 변경하지 않음. 모바일 하단 여백은 `--tourist-nav-clearance`로 통일해 소개 진입 줄이 기존 버튼을 가리지 않게 함.
- 사람 작업: 기존 심사 계정 로그인 확인 및 제출 양식에 소개 진입 방법 안내.

— 읽기 전용 아카이브

> 2026-09-04 이전의 `docs/HANDOVER.md` 전문을 그대로 옮겼다. 현재 상태는 [`../HANDOVER.md`](../HANDOVER.md)가 정본이다.
> 절 번호는 당시 체계 그대로다 — 음수가 최신(-45)이고 아래로 갈수록 오래됐으며, 맨 아래 0~6절이 최초 인계 문서다.
> ⚠️ -20·-27·-28·-29 번호는 각각 두 번 쓰였다(당시 실수). 다른 문서의 "§-28" 인용은 두 곳 중 문맥으로 고른다.
> 이 파일에는 더 이상 항목을 추가하지 않는다 — 새 세션 기록은 `docs/HANDOVER.md` "최근 세션"에 쓰고, 넘치는 항목만 이 파일 맨 위(이 안내 아래)로 옮긴다.

<!-- 새로 옮겨오는 항목은 이 줄 아래에 붙인다 (최신이 위) -->

## 2026-09-20c — 대기 문제와 해결만 남긴 서비스 소개

- 도구·브랜치: Codex / `feature/judge-guide` → main (`a3b8a6b`).
- 한 것: `/guide`의 추상적인 취향 서사와 점수·데이터·사업·전체 기능 등 6개 설명 장을 제거했다. 첫 화면은
  “줄 서는 대신, 경주를 한 곳 더”를 중심으로 긴 줄·밀리는 일정·포기하는 장소라는 관광객 문제와,
  도착 시점 혼잡 비교→비슷한 경험의 가까운 대안→바로 가는 코스라는 해결만 보여 준다. ko/en/ja/zh를 함께 반영했다.
- 검증: web typecheck · i18n 키/4로케일 파리티 · 정적 build 39페이지 · guide Playwright 7건
  (4로케일, 320/390/1440px, 키보드·테마) 통과. Vercel `/guide` 응답에서 새 문제·해결 문구와 이전 문구 부재를 확인했다.
  최신 main CI에서 guide 포함 e2e는 통과했고, 전체 결과는 별도 변경의 web `congestionEstimate` 테스트와 API pytest 실패로 빨간불이다.
- 다음·미결: 소개 화면 코드 작업은 없음.
- 사람 작업: 최종 제출 전 실제 심사 기기에서 `/guide` 첫 화면을 한 번 눈으로 확인.

## 2026-09-20 — 혼잡 엔진: 경주 추정 모드(관리자·관광객 화면) + 서울 검증 수집기·검증 화면

- 도구·브랜치: Claude Code(메인 + 서브에이전트 4 병렬) / `yunseong` — 커밋 전(사용자 지시 대기)
- 결정: [`CONGESTION_ENGINE_PLAN.md`](../CONGESTION_ENGINE_PLAN.md) D1~D6 전부 권장안, 서울 대상지 **홍대 관광특구 1곳**(§4 반영 블록).
- 한 것:
  - **추정기** `congestion_estimator_service.py` — 0.7·격자 반경 2km 공영주차 점유율 + 0.3·관광 집중률 기준선. `congestion_logs` 에
    적재하지 않고 `area_demand_snapshots`(08-20~ 30일치)에서 **읽을 때 계산**(§5.2 반영 블록 — 하루 12만 행 적재·실측 혼합을 피함).
    실측 확인: 1,669곳 중 846곳 추정, 9/19(토) 대표 관광지 10곳 평균 0.66·피크 0.92.
  - **관리자 대시보드** — `/admin/dashboard/today` 에 `estimated` 키(추가만). 순서: 오늘 실측 → 오늘 추정 → 과거 폴백.
    추정 값은 점선 테두리 + "추정" 배지 + 근거 문장. 성과 리포트 '오늘 현황'도 추정 표시. D6: "24시간 모의 발생"·주차 추정 적재 버튼 제거(엔드포인트 잔존).
  - **관광객 화면** — 지도(점선 핀 + 범례, 새 `GET /api/v1/congestion/estimates`)·시설 상세·추천 카드·코스에 "추정" 근거 배지.
    D2는 `estimated_rules` 를 **만들지 않았다**: `area_stats_rules` 가 이미 같은 산식(주차 0.7 + 관광 0.3)으로 순위에 반영 중이라
    새 모드는 이중 계산이다. 대신 추정 ≥0.9 이면 실측 ≥0.9 처럼 계층 이점을 잃는 **강등 전용** 관문만 추가(`score.py` 4-2, 레드팀 발견).
    추정은 `congestion_source` 를 바꾸지 않는 별도 필드(`congestion_estimate`)라 옛 웹·학습·실측 배지에 닿지 않는다.
  - **서울 수집기** — `seoul_citydata_service.py` + `POST /api/v1/engine-validation/seoul/collect`(기계·관리자) + 테이블·pg_cron 마이그레이션
    (`20260920120000`·`20260920121000`, **미적용**). 샘플 키는 어떤 이름을 요청해도 광화문을 돌려줘 이름 불일치를 거절(`seoul_area_mismatch`).
  - **검증 화면** `/admin/engine-validation` + 사이드바 "엔진 검증" — 등급 일치율·인접 일치율·Spearman·위험 오분류·30분 전망 MAE(지속 모델 대비)·
    커버리지. 1곳이라 구분 가능률은 계산 불가로 명시. 표본 부족·수집 전 상태를 그대로 보여 준다.
- 검증: api ruff · pytest 1,427 · web lint(경고 145 = 기준선) · typecheck · test 48파일 · build · e2e 23 · check-docs · check-i18n.
  관리자 화면은 로그인이 필요해 브라우저 육안 확인은 못 했다(에이전트가 실데이터 읽기 전용으로 값 확인).
- 다음·미결: 사람 작업 "서울 실시간 도시데이터 수집 개시". 통계 리포트(`/admin/reports`)·성과 리포트 30일 차트는 여전히 실측만 읽어 비어 있다
  (하루 계산 1~3초라 일괄 경로가 따로 필요). 단일 제보·오래된 실측이 신선한 추정보다 우선하는 규칙 재검토(§5.2는 신뢰 실측 30분만 덮어쓰기).
- 사람 작업: 위 "사람 작업 대기" 첫 항목.

## 2026-09-09 — 혼잡 엔진 계획 초안: 서울 검증 지역 + 경주 추정 모드

- 도구·브랜치: Claude Code / `yunseong` — **문서만**(코드 변경 없음)
- 커밋: 09-20 구현 커밋에 함께 포함
- 한 것: 회의 결론(통신사 실시간 유동인구는 가격 때문에 배제, 서울 실시간 도시데이터를 엔진 검증용으로 도입, 경주는
  실시간 없음을 인정하고 주차·집중률로 구역 혼잡을 추정)을 [`CONGESTION_ENGINE_PLAN.md`](../CONGESTION_ENGINE_PLAN.md)로 정리.
  §2에 원안과 코드 사실이 어긋난 7곳(집중률은 총량이 아닌 상대지수 · ITS 실시간 주차장 4곳 · `simulated` 이름 충돌 등),
  §10에 결정 D1~D6. 서울 API 사양(121곳 · 5분 · 대상지당 1회 호출 · 이력 미제공 · 공공누리 1유형)은 09-09 웹 확인.
- 검증: `node scripts/check-docs.mjs`
- 다음·미결: 사용자가 §2·§10을 검토·수정 → 확정되면 계획 §8의 사람 작업을 이 문서 "사람 작업 대기"로 옮기고 Phase 1(서울 수집기)부터.
  수집 일수가 병목이라 인증키 발급이 가장 급하다.
- 사람 작업: 계획 §8 참조(서울 열린데이터광장 인증키 · 일 호출 한도 · 대상지 20~30곳 확정) — 확정 전이라 아직 옮기지 않았다.

## 2026-09-08 — 검토 결정 반영 · 관리자 대시보드 · 주차 실측 기반 혼잡 추정 · e2e 결정성

- 도구·브랜치: Claude Code(메인 + 서브에이전트 병렬) / `yunseong` → `main` 승격
- 한 것(요지만 — 이유는 각 커밋 메시지에 있다):
  - **e2e 가 프로덕션 Supabase 를 실제로 호출하고 있었다.** CI 는 이 묶음을 "결정적(외부 네트워크 없이)"
    이라고 적어 두었지만 앱이 부팅하며 `POST /auth/v1/signup` 을 보냈고, 늦으면 `AuthError` 가 나
    화면이 '조건에 맞는 곳 0건' 을 **'장애'** 로 바꿔 말했다. `e2e/support/stubs.ts` 로 인증까지 스텁했고
    **이틀간 빨간불이던 CI e2e 잡이 초록이 됐다.** 소스 배선 가드로 잠갔다.
  - **SPOT 근거 등급 정렬**(다른 시간비용 공식의 점수를 한 줄에 세우지 않는다) + 업종 기준선.
    '이미 붐비는 것이 확인된' 후보는 등급 이점을 받지 않는다(컷오프 0.9 = 대시보드 이상 혼잡 선 재사용).
    코스 화면에도 혼잡 근거를 배선했다 — 그전에는 좌석 방송이 코스에서 `measured_rules` 로 들어갈 수 없었다.
  - **관리자 대시보드**: 오늘이 비면 '같은 최소 표본 기준을 통과하는 최근 날' 로 폴백하되 기준일을 반드시
    함께 그린다. 주차 실측을 출처를 갈라 별도 카드로. 장소 표 상태 칸 줄바꿈. 사실이 아니던 히트맵 문구 제거.
  - **주차 실측 기반 시설 혼잡 추정**(신규): `source='parking_derived'` · `evidence_tier='synthetic'` 로
    **추천 순위·모델 학습에서 구조적으로 제외**되고 화면이 추정임을 말한다. 관리자 수동 트리거만 만들었다.
  - **성과 리포트 그래프가 안 보이던 원인은 색이 아니라 레이아웃**이었다 — `.report-paper` 가 높이 고정된
    플렉스 아이템이라 `bg-white` 가 872px 만 칠하고, 차트는 관제 셸의 다크 배경 위에 그려지고 있었다
    (축 눈금 대비 1.10:1). 인쇄는 `print:h-auto` 덕에 멀쩡해서 PDF 만 보면 안 보이는 버그였다.
  - 결측 구간을 직선으로 잇던 것을 두 차트에서 모두 걷어냈다(`lib/adminSeriesGaps.ts` 공용).
  - `/course` 브라우저 회귀 테스트 6개 추가(e2e 17 → 23).
- 마이그레이션 3건이 **적용 대기**: `20260908090000`(혼잡 경계 75) · `20260908091000`(기본 공지 문구 비우기) ·
  `20260908120000`(parking_derived source + `current_count` NULL 허용 + 버킷 유니크 인덱스).
- 사람 판단이 남은 것은 저장소 밖 검토 문서에 정리했다.

## 2026-09-07 — 문서 사실성 감사: 화면↔API 매핑 4행 · 삭제된 화면 · 배포 상태 · 데모 대본

- 도구·브랜치: Claude Code(문서 전담) / `yunseong` — **문서만 수정**(코드는 읽기 전용, 같은 시각 다른 작업자가 `apps/api`·`apps/web` 작업 중)
- 커밋: 없음 — 작업 트리 상태로 남겼다(커밋·푸시는 사용자 확인 후)
- 한 것: `SYSTEM_MAP` §5.1(관광객)·§5.3(관제) 표를 `apps/web/app` 코드와 1행씩 대조해 재작성 —
  삭제된 `/explore/map`(리다이렉트 스텁), `/setup`의 없는 API 호출, `/waiting`의 실제 호출(`/recommendations/by-type`),
  대시보드에 있는 패널을 `/admin/simulator`·`/admin/report`·`/admin/reports`로 적던 4행 · §5.4(개발자 콘솔) ·
  §6.1(코스 재계획: `alternatives`·`slot_outcomes`·`plan_id`·`pins`) · §7.1(`admin_override`) · §11(`area-demand-alert`) 추가 ·
  `HANDOVER` 배포 상태·예약 워크플로 3개·마이그레이션 15번 · `contest/DEMO_SCENARIO.md` 체크리스트 12
  (비활성 시드는 지도에서도 빠진다 — 배포 API로 실측).
- 검증: `node scripts/check-docs.mjs` 통과 · 배포 API GET 실측(당시 1,645곳 — 2026-09-20 재측정 활성 1,669곳/전체 1,688곳)
- 다음·미결: `/search/keyword`·`/search/ingest-request`가 프런트에서 끊긴 것은 **문서에 사실로 적어 두기만 했다** — 되살릴지 지울지는 코드 결정.
- 사람 작업: 마이그레이션 15번 원격 적용 여부 확인 · `area-demand-alert` 시크릿/변수 등록 확인(위 두 절에 추가).

## 2026-09-06 — 분산 코스 재계획 · 관리자 개입 정직화 · 주차 수집 중단 감시 (커밋 로그에서 복원)

- 도구·브랜치: 팀원 / `yunseong` → main (`b6bdcd8`..`d303d80`, 17건 — 머지 커밋 1 포함)
- 한 것: **역할 신청** 본인 철회·수정(`facility_id`는 수정 불가) + 가게가 없는 신청의 승인 경로(기존 연결 / 새 POI 생성) ·
  **분산 코스** `POST /courses/plan` — 자리마다 현재 위치 기준 재선정, 자리별 대안·고정(`pins`)·`slot_outcomes`·`plan_id`,
  보행경로 슬롯당 1회 배치, 코스가 비어도 이유를 돌려주기(심야 규칙 포함) · **관리자 수동 혼잡 개입**을
  `admin_override`/`single_report`로 내려 모델 학습 정답에서 배제 · **주차 실측 수집 중단 경보**(`area-demand-alert.yml` 매시 +
  `GET /admin/area-demand-reliability`의 `alert.state` + 대시보드 패널) · 코스 공유 링크·온보딩 도보시간 등 web 버그.
- 마이그레이션 추가 1건: `20260906120000_admin_override_source`(**코드보다 먼저 원격 적용돼야 한다** — 위 점검 쿼리 15번).
- 검증: 확인 불가 — 이 항목은 커밋 로그에서 복원한 것이고, 이 17건의 커밋 본문에는 게이트 결과가 적혀 있지 않다.
- 다음·미결: 마이그레이션 원격 적용 여부 미기록. 09-07 감사 라운드 1·2(6건)가 `yunseong`에 남아 main 미반영.

## 2026-09-04 — 저장소 정리: 죽은 파일 제거 · 문서 트리 재편 · 규칙 정본 재작성

- 도구·브랜치: Claude Code(레드팀 하위 에이전트 6렌즈 → 실행 → 재검토 루프) / `chore/repo-cleanup` → main
- 커밋: 이 브랜치 10건(`git log --oneline d267e6b..b6bdcd8`) — 죽은 파일 제거 → 문서 트리 → 규칙·상태 문서 →
  문서 사실 정정 → 설정·워크플로 → web 구조 → api 구조 → 레드팀 2라운드 반영(보안 진단·i18n 삭제) → 3라운드 반영(심사 문서 정정)
- 한 것: InduSpot 잔재(seed.js·bg.png·landmarks.ts 등)와 Gemini 파일 제거 · `docs/`를 운영/contest/archive로 나누고
  색인(`docs/README.md`)과 CI 문서 검사(`scripts/check-docs.mjs`) 추가 · `AGENTS.md`를 현재 사실(RBAC 권한, 브랜치, 게이트,
  새 파일 위치)로 재작성 · HANDOVER를 상태 문서 + 아카이브 로그로 분리 · 낡은 문서 사실 약 40건 정정 ·
  web 컴포넌트/lib 일부 묶기 + 테스트 러너 glob화 · api 테스트 폴더 정리.
- 검증: 커밋마다 해당 게이트(web lint/typecheck/test/build, ruff/pytest, 스키마 파리티, check-docs) 통과 후 커밋.
- 다음·미결: "우선순위" 4번 정리 후속. 원격 브랜치 6개(feature/*, yunseong 등)는 전부 main에 합쳐져 있으나(`ui-editorial-pass`는
  머지 후 되돌려져 작업물이 브랜치에만 남아 있다 — SYSTEM_MAP §14) 팀원 소유라 삭제하지 않았다.
- 사람 작업: 위 "사람 작업 대기"에 정리(토큰 회전·Kakao·Google·Site URL·CORS·시크릿 점검·심사 계정 확인).


## 2026-09-03 — 따라잡기: 08-28 ~ 09-03 73커밋 (기록 없이 main에 올라간 분)

- 도구·브랜치: 팀원(GitHub `ynso-a8`, 커밋 트레일러상 Claude Opus 5 동반) / `yunseong` → main (`e1a058f`..`a02be96`)
- 한 것(08-28): RBAC 배포 전 디버깅(로그 §-45) · 분산코스 간헐 실패 — stale 연결 재시도 3회 + 풀 리셋, 후보 하나의 실패 격리,
  Supabase 요청 15→5건, 업스트림 장애를 503으로 구분(HTTP/1.1 전환 시도는 되돌림) · 개발자 콘솔 "최근 실패" 탭 ·
  관리자 로그인 시 대시보드로 + 시설 응답 타임아웃 2.5→4초 · `account/me`는 camelCase가 맞음(오진 되돌림).
- 한 것(09-02): 역할 변경 신청 동선 + 개발자 콘솔 사용자 관리 개편, 인증 심사 하위 메뉴 · 닉네임 출처 추적(프로바이더 이름
  변경 반영) · 딥링크 진입 시 뒤로가기 5곳 · 마이페이지 관제 진입 카드 · i18n 패리티 검사를 사이드 사전 3개로 확장.
- 한 것(09-03): 사업자등록증 증빙 업로드(버킷·서명 URL·경로 검증 + UI, 심사 화면 증빙 보기, 증빙 삭제 누락 수정) ·
  타임세일이 메인 추천 랭킹에 반영 · 주차 수요 집계를 Postgres RPC(`area_demand_points_near`)로 · `congestion_logs` 신원
  컬럼을 anon에서 차단(컬럼 GRANT) · 계정 삭제 FK + inquiries INSERT 소유권 · `/predict` 미학습 조합 500 · 음성 퍼널 계측
  복구 + XFF 쿨다운 키 · 온보딩 음식 취향 복원 · 파비콘 교체(Gemini 로고였음) · `/mypage/support` i18n · 북마크 되살아남·
  422 표시·저장소 차단 브라우저 첫 화면 등 UI 버그 다수 · 주석·심사 문서 사실 정정 다수.
- 마이그레이션 추가 7건: `20260902130000` role_change_requests · `20260903120000` nickname_source ·
  `20260904090000` account_deletion_fk_fix · `20260904091000` inquiries_insert_ownership · `20260904120000`
  area_demand_points_rpc · `20260904200000` business_documents_bucket · `20260905090000` congestion_logs_column_grants.
  **원격 적용 여부는 문서에 기록되지 않았다** — 위 점검 쿼리 8~14번으로 실측할 것.
- 검증: 각 커밋 메시지에 게이트 결과 기록(pytest·ruff·web 4종). 세션 인계 항목은 남기지 않았다(이 항목은 09-04에 git log로 복원).

## -45. 2026-08-28 — RBAC 배포 전 디버깅: 배포를 막던 버그 1건 + 잠복 회귀 1건

§-44 를 프로덕션에 올리기 전에 전체 디버깅 패스를 돌렸다. 상세는 `docs/archive/RBAC_DEBUG_REVIEW.md`.
`main` 은 `e1a058f` 로 배포 완료 — Render·Vercel 둘 다 새 코드가 떠 있는 것을 확인했다.

**배포가 아예 안 나가던 상태였다.** `/login` 에 `?next=` 를 넣으면서 `useSearchParams()` 를
Suspense 경계 없이 썼다. `output:'export'` 빌드는 그 조합에서 해당 라우트 프리렌더에 실패하고,
`next build` 가 통째로 죽는다. CI 는 build 를 돌리므로 푸시했으면 잡혔다 — 로컬에서 라우트를
고치고 빌드 없이 커밋한 게 원인이다. **프런트 라우트를 건드리면 커밋 전에 빌드 한 번.**

**스케줄러 수집이 배포되는 순간 멈출 뻔했다.** `/area-demand/snapshots/collect` 의 가드를
`require_admin` → `require_role(ROLE_ADMIN)` 로 바꿨는데, 이 경로의 주 호출자는 사람이 아니라
Supabase pg_cron(10분 주기)과 GitHub Actions 다. 둘 다 세션을 가질 수 없어 401 을 받는다.
응답을 보는 사람이 없어 알림도 안 뜨고 시계열만 조용히 멈춘다 — availability 청킹과 같은
실패 모양이다. 배포 전에 막아 실제 중단 구간은 없었다(`origin/main` 이 아직 구 가드였고,
스냅샷이 16:03~16:43Z 10분 간격으로 계속 쌓이고 있었다).

`require_machine_or_role()` 을 추가했다. 폐지한 공유 토큰과 다른 점이 핵심이다: 토큰이
프런트로 나가지 않고(`NEXT_PUBLIC_*` 금지), 관리자 API 전체가 아니라 **수집 트리거 한 경로**에만
유효하며, `hmac.compare_digest` 로 비교한다. `SERVICE_API_TOKEN` 이 있으면 그것만, 없으면
`ADMIN_API_TOKEN` 으로 폴백 — 이미 적용된 pg_cron 함수와 Actions Secret 을 동시에 바꾸지 않고
회전할 수 있게 하기 위해서다. 헤더도 `X-Service-Token` 을 정식으로 하되 구 헤더를 계속 받는다.

**심사 승인/반려가 증빙을 상태 갱신보다 먼저 지웠다.** 갱신이 실패하면 요청은 `pending` 인 채
증빙만 사라져 다시 심사할 수도, 신청자에게 돌려줄 수도 없다. 순서를 뒤집었고, 테스트가
"삭제 시점의 status" 를 직접 관찰해 순서를 잠근다.

**테스트를 붙였다.** `/dev` 콘솔(45개) — 앱에서 가장 강한 권한 표면인데 12개 라우트 전부
무방비였다. 기존 `test_routers.FakeSupabase` 는 체이닝을 흡수해 정해둔 데이터만 돌려주고
필터링도 변경도 하지 않아 상태 전이 검증에 쓸 수 없다 — `_MiniSupabase` 를 따로 뒀다.
프런트는 `canEnter*` 를 `lib/accountRoles.ts` 로 빼서 React 없이 테스트 가능하게 했다.

**실측 검증**: 실제 Supabase 의 `users.role` 로 4역할 × 5경로 매트릭스(merchant 는 자기 가게만
200/남의 가게 403, admin 은 사장님 콘솔 403, 폐지 헤더 전 경로 401), 로그인한 관광객 토큰으로
권한 상승 6종 시도 전부 차단(가드 트리거 400 + RLS 403 + 0행 영향).

⚠️ **그 매트릭스를 실 DB 로 돌리다 프로덕션에 가짜 `verified` 행 3개를 썼다.** 즉시 정리했고
잔여 0건을 확인했지만, 스테이징이 없다는 사실 자체가 문제다. **읽기만 실 DB, 쓰기는 대역으로.**

미결(판단 필요): 집중률 상대지수를 절대 점유율처럼 0.7/0.3 블렌딩하는 문제,
developer 방송이 `verified` 로 학습에 들어가는 문제, `ADMIN_API_TOKEN` 회전(구 값은
`NEXT_PUBLIC_` 으로 번들에 미러됐던 값이라 공개된 것으로 취급), `/voice/turn` 유량 제한.

## -44. 2026-08-28 — 사장님 콘솔 RBAC: 스키마·백엔드·프런트 적용 + 보안 구멍 차단

계획서는 `docs/MERCHANT_CONSOLE_RBAC_PLAN.md`(로컬 전용 — 심사 계정 자격증명이 있어 커밋하지 않음).

**닫은 구멍**: `/merchant/seat-status`·`/timesale` 이 본문의 `facility_id` 를 그대로 신뢰했다.
공유 토큰(프런트 번들 포함, 기본값 공개)만 알면 **누구나 아무 가게의** 좌석 상태를 방송할 수
있었고, 그 방송은 `evidence_tier='verified'` 로 기록된다 — 모델 승격 게이트가 학습에 쓰는
유일한 등급이다. 즉 외부인이 학습 데이터를 오염시킬 수 있었다.

**적용 범위**
- P0 스키마(원격 DB 적용 완료): `users.role` 4종 · `is_admin_or_dev()` · role 직접변경 차단 트리거 ·
  `facility_owners` · `business_verification_requests` · `role_audit_log` ·
  `system_settings.merchant_console_enabled` · 기존 admin RLS 8곳 교체.
- P1 백엔드: `app/core/authz.py`(역할·소유권·콘솔 스위치·감사), 머천트 6개 엔드포인트에 강제,
  `/account/me`, 사업자 인증 요청 API, `/dev/*` 12라우트.
- P2 프런트: `lib/account.tsx` 컨텍스트, `/merchant` 진입 5분기, 대시보드 소유권 재확인,
  `merchant-api.ts` JWT 전환, 진입점 게이팅, `/account/business` 폼.
- P4 조기 실행: `LEGACY_CONSOLE_TOKENS=False` — 구 공유 토큰 완전 폐지.

**프로덕션 실측**
| 검증 | 결과 |
|---|---|
| 익명이 본인 role→developer | 차단 `role 은 직접 변경할 수 없습니다` |
| 익명이 nickname 변경 | 통과(role 유지) |
| 익명이 남의 role 강등 | 차단(RLS 가 행을 숨김) |
| SQL Editor 부트스트랩 | 통과 |
| 구 X-Merchant-Token | **401** |
| 사업자 계정 — 내 가게 / 남의 가게 / `/dev` | 200 / 403 / 403 |
| 관리자 계정 — 사장님 콘솔 / `/dev` | 403 / 403 |
| 개발자 계정 — `/dev` / 전 가게 | 200 / 접근 |

**트리거는 `SECURITY INVOKER` 여야 한다.** `DEFINER` 면 함수 안에서 `current_user` 가 소유자로
바뀌어 호출자 롤을 알 수 없다 — service_role 백엔드와 SQL Editor 부트스트랩이 **둘 다** 막힌다.
그러면서도 `authenticated`/`anon` 은 정확히 차단한다(위 실측).

**소유권 검사가 존재 확인보다 먼저다.** 소유하지 않은 가게는 존재 여부와 무관하게 403 —
존재를 흘리지 않는다. 테스트에서 '없는 시설 → 404' 를 보려면 소유가 전제여야 한다.

**심사 계정**(§7): `scripts/seed_judge_accounts.py` 로 시드 완료.
`openapi@naver.com`=merchant(이풍녀 구로쌈밥·맥심가옥 소유), `openapi@gmail.com`=admin.
비밀번호는 저장소에 두지 않고 `JUDGE_ACCOUNT_PASSWORD` 환경변수로 넘긴다.
자체 이메일 계정인 이유: OAuth 는 첫 로그인 시점에야 사용자 행이 생겨 역할을 미리 못 박는다.

**개발자 부트스트랩**: `oys030408@gmail.com`(구글 OAuth) → developer. 감사 로그 actor=NULL 로 기록.
`/dev` 는 **마지막 developer 강등을 거부**한다(아무도 권한을 못 주는 잠김 방지).

**남은 것**: 관리자 대시보드 `/admin/login` 의 Supabase 로그인 전환 + admin 라우터 7곳 가드 교체
(둘은 함께 배포해야 프런트가 안 깨진다) · `/dev` 콘솔 화면 · `DEMO_SCENARIO`/`JUDGE_QA` 갱신.

**검증**: pytest 814 passed, ruff clean, 웹 typecheck 0, 웹 단위 전체 통과,
lint 0 errors, check:i18n 0 누락(패리티 776키).

## -43. 2026-08-27 — OAuth 마무리: 구글 왕복 절반, 카카오 차단 원인 규명

**구글 — 재방문자가 계정 선택을 두 번 하던 문제 해결**

`/login` 의 'SNS 계속하기' 가 `linkOAuth`(=`linkIdentity`)를 썼다. 이미 그 소셜 계정으로 가입한
사용자면 `identity_already_exists` 로 실패하고, 콜백이 `signInOAuth` 로 자동 폴백해 **프로바이더를
두 번 왕복**한다. 로그인은 되지만 계정 선택 화면이 두 번 떠서 "처음엔 실패했다" 로 읽힌다.
**기존 계정은 항상 이 경로**라 출시 후 재방문자 다수가 겪는다. `/login` 을 `signInOAuth` 로 바꿔
1회로 줄였고, 게스트 승격 의도인 마이페이지 `AccountSection` 만 `linkOAuth` 를 유지했다.
브라우저에서 계정 선택 1회 → `/main` 진입 확인.

**카카오 — KOE205, 비즈 앱 전환 전까지 사용 불가**

- 실측: `scope=account_email profile_image profile_nickname` → **KOE205**(잘못된 요청).
  `account_email` 만 뺀 `profile_image profile_nickname` → 동의 화면 정상 렌더. **원인 확정.**
- `account_email` 은 **Supabase Auth(GoTrue)가 서버에 하드코딩**해 항상 요청한다.
  대시보드에 Kakao **Scopes 칸이 없고**, 코드의 `options.scopes` 는 대체가 아니라 **덧붙기**다
  (실측: 코드로 넘기면 `account_email … + profile_nickname profile_image` 중복). 즉 **앱에서 뺄 방법이 없다.**
- 업스트림 이슈 `supabase/supabase#36878` **Open**, PR #47195 **미병합**. 기다려서 풀릴 문제가 아니다.
- 해법: **카카오 '개인 개발자 비즈 앱 전환'**(사업자등록번호 불요, 본인인증 필요).
  2026-08-05 데브톡 운영자 답변 기준 *"개별 심사에서 디벨로퍼스 설정 방식으로 변경"* — 콘솔 셀프서비스다.
- ⚠️ **카카오 앱 이름이 `Induspot`** — 동의 화면에 옛 프로젝트명이 그대로 노출된다. `NextSpot` 으로 변경 필요.

**구글 콘솔**: OAuth 동의 화면이 '테스트' 면 허용목록 계정만 로그인되고 리프레시 토큰이 7일 만에
만료된다. NextSpot 은 `email profile`(비민감)만 쓰므로 **게시에 구글 검토가 불필요**하다 — 팀원
로그인을 열려면 '앱 게시' 한 번이면 된다.

**부수 수정 — 이메일 없는 소셜 계정의 가짜 주소**: `displayEmail` 기본값이 `guest@nextspot.app`
이라 로그인한 사용자에게도 게스트 주소가 보였다. 빈 값이면 줄을 숨기고, 이메일이 없으면
`카카오 연동됨` 을 표시한다(기존 `auth.linkedVia` 재사용 — 신규 문구 0개).

**회귀 테스트 신설** `lib/oauthFlow.test.ts` 32단언: `//evil.com` 오픈 리다이렉트 차단, `retry` 표식
(폴백 무한루프 방지), `providers` 추림(이메일 회원의 email identity 가 소셜 뱃지에 뜨지 않을 것).
원래 `lib/auth.ts` 비공개 함수라 테스트가 불가능했던 부분을 `lib/oauthFlow.ts` 로 분리했다.

**실측 참고**: `auth.users` 544명 = 익명 539 + 실계정 5(구글 2·이메일 3). 카카오 연동 **0건**.

**검증**: typecheck 0, 웹 단위 전체 통과(oauthFlow 포함), lint 0 errors, check:i18n 0 누락.

## -42. 2026-08-27 — 분산 코스 전면 실패 원인(영업근거 조회가 URL 한도를 넘김) 수정

**증상**: `/course`(분산코스)가 로딩 스켈레톤에서 영영 벗어나지 못했다. 브라우저에서 재현하니
백엔드는 200 을 돌려주는데 화면은 그대로였다.

**원인**: `availability_service.fetch_effective_availability_map` 이 시설 **전체 id 를 한 번에**
PostgREST 의 `in.(...)` 필터에 실었다. 시설이 85곳이던 시절의 코드인데 지금은 1,628곳이다.
UUID 하나가 구분자 포함 ~39바이트라 URL 이 60KB 를 넘고, Supabase 앞단 Cloudflare 가
**520(Web server is returning an unknown error)** 을 낼 때까지 ~9초를 소모한다. 그러면
`except` 가 조용히 `{}` 를 돌려주므로 두 가지 일이 동시에 벌어지고 있었다:

1. **영업 근거가 항상 비어 있었다.** 실패가 무해 폴백으로 흡수되어 정상처럼 보였다.
2. **그 9초가 `/courses/recommend` 를 프런트 10초 타임아웃 밖으로 밀어냈다.** 다른 화면은
   `fetch_all_facilities(center_lat=…, radius_m=…)` 로 좁힌 뒤 이 조회를 타서 영향이 적었지만,
   코스 라우터만 반경 없이 전체를 넘긴다 → 코스만 100% 실패.

**실측** (브라우저에서 같은 엔드포인트 5회):

| | 수정 전 | 수정 후 |
|---|---|---|
| `/courses/recommend` | 10,299 / 9,960 / 9,806 ms → 전부 타임아웃 | 785 / 976 / 1,133 / 1,621 / 1,650 ms |
| `fetch_all_facilities()` | 10.67s (cold) · 9.19s (warm) | 1.54s (cold) · 0.38s (warm) |

**수정**
- `fetch_effective_availability_map` 을 id 150개 단위로 쪼개 `asyncio.gather` 로 동시 조회한다
  (150개 ≈ 5.9KB — 흔한 URL 상한 8KB 에 여유). 조각 하나가 실패해도 나머지 근거는 살린다.
- `/course` 페이지의 코스 호출에 `timeoutMs: 20000` 을 명시했다. 멀티스톱 계산은 단일 추천보다
  본질적으로 무겁고 캐시가 식은 첫 요청은 더 느리다 — 기본 10초는 정상 범위와 너무 가까웠다.
  **병목 자체는 위에서 고쳤고 이 값은 그 위의 여유분이다**(타임아웃을 늘려 증상을 덮은 게 아니다).
- 회귀 테스트 2건(`tests/services/test_availability_service.py`): 조각 크기 상한·전체 커버리지
  잠금, 조각 1건 실패 시 나머지 생존.

**부수 발견 — `optimization.*` i18n 네임스페이스 통째 누락**: `/course` 와 `/waiting` 로딩 화면이
번역문 대신 `optimization.course.title` 같은 **원시 키를 사용자에게 그대로** 보여주고 있었다
(§-29 F1 로 보고만 해뒀던 건). ko/en/ja/zh 4개 로케일에 13키를 채웠다(§-41 의 인증 문구 2키와 병합 후 패리티 736키). 문구는 도착시점 혼잡 예측을 주장하지 않는다(현재 `degraded_rules` 라 정직하지 않다):
`분산 코스를 짜는 중 / 도보 이동시간과 취향을 함께 계산하고 있어요 / 취향 반영 · 도착 시각 계산 · 동선 정리`.

**⚠️ 이 절의 초판에 적었던 "남은 i18n 누락 41종"은 틀린 수치였다 — 검사기 버그.**
`scripts/check-i18n-keys.mjs` 가 `messages/*.json` 만 읽었는데, `I18nProvider` 의 `t()` 는
**JSON 보다 먼저** 사이드 모듈 3개를 조회한다:
`discovery-messages.ts` · `area-demand-messages.ts` · `theme-messages.ts`(합계 65키).
그래서 `discovery.*`(12) · `card.hours*`(7) · `recommend.*` 대부분 · `theme.*` 를 통째로
오검출했다. 검사기가 세 모듈의 `ko` 블록을 함께 읽도록 고쳤고, **실제 누락은 6종**이었다.

그 6종은 이번에 4로케일 모두 채웠다:
- `common.back` — 온보딩·비밀번호 찾기 뒤로가기 `aria-label`. 스크린리더가 "common.back" 을
  그대로 읽고 있었다(눈에 보이는 텍스트가 아니라 시각적으로는 멀쩡해 보였다).
- `festival.aiSummary` — 축제 소개의 LLM 요약 배지 라벨.
- `recommend.nlSummary{Empty,AnyPlace,Understood,CatsOnly}` — 자연어 선호 파싱 결과 요약
  ("{cats} 중에서 {attrs} 조건으로 찾아볼게요"). 서버가 파싱한 내용을 되읽어주는 문구라
  제품 주장(혼잡 예측 등)을 담지 않는다.

**이제 `check:i18n` 이 0 을 반환하므로 `apps/web` 의 `npm test` 체인 맨 앞에 넣었다.**
그동안은 이 스크립트가 항상 1 로 끝나 CI 에 붙일 수 없었다(§-29 에서 도구만 추가하고 배선은
보류했던 이유). 로케일끼리 비교하는 `parity.test.ts` 와 방향이 반대라 둘 다 필요하다 —
패리티는 "네 로케일이 사이좋게 전부 비어 있는" 경우를 구조적으로 잡을 수 없다.

**검증**: API pytest **808 passed**(신규 2건 포함), ruff 통과, 웹 typecheck 0, 웹 단위 테스트 전체
통과(로케일 패리티 742키 × 3, check:i18n 0 누락), lint 0 errors / 142 warnings,
브라우저에서 코스 3정류지 렌더 확인.

## -41. 2026-08-27 — 회원가입 실패 원인별 안내

- 운영에서 "계정 생성이 안 된다" 증상을 조사했다. Supabase 가입 설정·신규 이메일 가입·익명 승격
  모두 정상이었고, 실제 원인은 **이미 가입된 이메일로 재가입 시도** 시 서버가 `email_exists`(422)를
  반환하는데 화면이 모든 실패를 "다시 시도해 주세요" 하나로 뭉개 원인을 숨기던 것.
- `lib/authErrors.ts`의 `classifySignUpError`가 GoTrue `error_code`(email_exists/
  user_already_exists/weak_password)와 메시지 폴백으로 원인을 분류한다. 이미 가입된 이메일은
  "로그인 탭에서 로그인해 주세요" 안내와 함께 로그인 탭으로 자동 전환하고, 6자 미만 비밀번호
  (서버 실측 최소 6자)는 전용 문구를 보여준다. 그 외 실패는 기존 일반 안내를 유지한다.
  ko/en/ja/zh 4로케일 동시 추가(parity 723 keys).
- 검증: 단위 테스트 `lib/authErrors.test.ts`(테스트 체인 등록), lint 0 errors(기존 warnings),
  typecheck, 정적 build 통과. 빌드 산출물을 로컬 서빙해 Playwright로 기존 이메일 → 전용 토스트
  +로그인 탭 전환, 5자 비밀번호 → 전용 토스트를 실측했다. 진단·검증에 쓴 테스트 계정은 admin
  API로 전부 삭제해 운영 DB 잔여물 0을 확인했다.
- 사장님(비즈니스) 콘솔 데모 게이트 비밀번호 기본값을 `merchant` → `business`로 변경
  (`merchant-auth.ts`, 사용자 요청). `NEXT_PUBLIC_MERCHANT_PASSWORD` env는 로컬·배포 어디에도
  미설정이라 기본값이 그대로 적용된다. 데모 대본(DEMO_SCENARIO/JUDGE_QA)에는 이 비밀번호 언급이
  없음을 대조 확인. 백엔드 `MERCHANT_API_TOKEN`/`X-Merchant-Token` 검증은 무관하게 유지된다.

## -40. 2026-08-26 — 경주 현지 시각 자동 야간 다크모드

- 관광객 화면은 경주 현지 시각(KST) `18:00~06:00`에 자동으로 한옥 먹빛 다크모드를 적용한다.
  기기 시간대가 다른 외국인 관광객도 경주 시각을 기준으로 판정하며, 첫 렌더 전 부트스트랩 스크립트로
  적용해 밝은 화면이 잠깐 번쩍이는 현상을 막았다.
- 설정 화면에 `자동 / 라이트 / 다크` 선택을 추가했고 `nextspot_theme`에 저장해 재방문 때 복원한다.
  한국어·영어·일본어·중국어 문구를 모두 제공하며 관리자·사장님 화면은 기존 전용 테마를 유지한다.
- 한지 배경·본문·보조문구·테두리·금빛 강조를 런타임 CSS 토큰으로 전환했고, 흰 카드·토스트·하단
  내비게이션·지도 타일까지 야간 대비를 맞췄다. Kakao 지도는 공식 다크 스킨이 없어 관광객 지도
  타일에만 저휘도 필터를 적용하고 NextSpot SVG 마커는 제외한다.
- 검증: 테마 경계/경로/4개 언어 단위 테스트, typecheck, lint 0 errors(기존 warnings), 정적 build
  34 pages, Playwright 모바일·추천·방문·음성 전체 **17/17**, `git diff --check` 통과. 외부 Kakao SDK는
  E2E에서 빈 응답으로 고정해 네트워크 상태가 테스트 결과를 바꾸지 않게 했다.

## -39. 2026-08-25 — 유명 명소를 기준으로 한 ‘같은 경험’ 대안 추천

- 메인 검색 아래 `경주가 처음이라면` 진입점을 추가했다. 신라 핵심 산책·야경·황리단길 한옥 카페·
  실내 역사·교촌/월정교 산책을 고르면 유명 장소를 목적지로 강제하지 않고 추천의 기준점으로 쓴다.
- 테마 요청은 기존 `/recommendations`의 원본 장소 재배치 경로를 사용한다. 후보 유형·테마 ID를 함께
  보내고, TourAPI 연관 목적지이거나 실제 장소명·분류·소개에 테마 근거가 있는 후보만 영업 가능성·
  실제 보행 경로를 거쳐 기존 SPOT 점수순으로 정렬한다. 근거가 없으면 임의 후보로 3개를 채우지 않는다.
- 화면에는 기준 명소, 테마 근거, 상위 3개 대안의 이름·도보시간·1위 대비 실제 SPOT 입력 차이를
  함께 보여준다. 테마 선택은 SPOT 가중치 `0.4/0.4/0.2`를 바꾸지 않고 후보 자격만 좁힌다.
- 테마 ID와 기준 시설은 추천 스냅샷에 저장되어 길찾기·방문 결과와 조인할 수 있다. 익명 세션 생성 전
  고정 모의 사용자로 추천하던 레거시 `/recommendations` 클라이언트 경로도 공용 세션 Promise로 교체했다.
- 한국어·영어·일본어·중국어 문구와 키/placeholder 패리티를 추가했다. 검증: API pytest **804 passed**,
  API ruff, 웹 typecheck/unit, lint 0 errors(기존 warnings), 정적 build 34 pages, Playwright **16/16**,
  `git diff --check` 통과.

## -38. 2026-08-25 — 영업 근거 삭제 재계산 운영 검증

- 사용자 탈퇴·게스트 병합 등으로 `facility_availability_reports` 행이 삭제될 때 남은 행의
  `corroborating_count`와 `evidence_tier`를 즉시 다시 계산하는 migration
  `20260825210000_recompute_availability_after_delete.sql`을 추가했다. 삭제 전 2명이었던 근거가
  남은 1명에게 `corroborated`로 계속 붙는 오류를 막는다.
- 최근 30분 밖의 보존 행은 현재 일치 인원이 0명일 수 있으므로 DB 제약을 `>= 0`으로 정정했다.
  이 행은 `single_report`이며 만료 필터 때문에 추천에는 사용되지 않는다.
- 운영 Supabase에 migration을 적용한 뒤, 추천에 노출되지 않는 `is_active=false` 장소와 자동 삭제되는
  임시 익명 계정 2개로 실제 API를 검증했다. 첫 제보 `single_report:1`, 두 번째 제보
  `corroborated:2`, 한 계정 삭제 직후 `single_report:1`을 확인했다. 마지막 계정도 삭제해 테스트
  계정과 제보를 모두 정리했다.

## -37. 2026-08-25 — 영업시간 미확인 장소의 방문객 확인 루프

- 영업시간이 없는 카페·식당은 기존처럼 Kakao Local의 공식 장소 상세로 먼저 보낸 뒤, 돌아온 카드에서
  `영업 중 / 닫힘 / 잘 모르겠어요`만 묻는다. 위치·이동 경로·자유입력은 수집하지 않는다.
- 인증 API `POST /api/v1/reports/availability`는 서버 시각으로 사용자·장소별 최신 상태 하나만 저장한다.
  서로 다른 사용자의 최근 일치 제보가 2건 이상이고 반대 상태보다 많을 때만 `corroborated`가 된다.
  동률·단일 제보는 추천 자격을 바꾸지 않는다.
- 확인 근거는 영업 중 30분, 닫힘 60분 뒤 만료된다. 유효한 `corroborated`만 도착시점 영업 판정에
  반영하며, 추천 스냅샷에도 사용한 근거를 보존한다. DB/RPC migration은
  `20260825190000_add_facility_availability_reports.sql`이다.
- 추천 카드에는 상태·확인 인원·신선도를 4개 언어로 표시한다. 닫힘 확인은 해당 후보를 넘기고,
  제보 저장 실패 시 추천 자체를 망가뜨리지 않고 재시도 문구를 보여준다.
- 운영 반영 순서: migration 적용 → API 배포 → web 배포 → 서로 다른 테스트 계정 2개로 같은 장소를
  같은 상태로 확인 → 세 번째 추천에서 corroborated 근거 및 영업 판정 반영 확인.

## -36. 2026-08-25 — 관광객 계정 DB·복구·탈퇴 완성

- 익명 세션 Promise를 생성 중에만 공유하도록 바꿨다. 이메일 로그인이나 로그아웃 뒤 과거 게스트 uid가
  현재 JWT와 섞여 추천 API가 403이 되던 계정 전환 결함을 제거했고, 인증 이벤트마다 저장·방문 큐를
  현재 uid로 다시 동기화한다.
- 기존 계정 로그인 시 게스트 데이터를 여러 REST 요청으로 옮기던 코드를 service-role 전용
  `merge_guest_account_data` RPC 하나로 교체했다. 추천·피드백·방문 결과·저장 장소·쿠폰·취향 벡터·
  혼잡 제보·문의·프로필 집계를 한 DB 트랜잭션에서 이동하며, 중복 장소는 기존 계정 행을 보존하고
  재시도는 멱등이다.
- 마이페이지 표시 이름은 `public.users.nickname`에 저장되어 다른 로그인 기기에서 복원된다. 이메일
  계정 배지도 실제 이메일로 표시한다.
- `/forgot-password`와 `/auth/reset-password`를 추가해 Supabase 복구 메일로 비밀번호를 다시 설정한다.
  설정 화면의 계정 삭제는 인증된 현재 사용자만 FastAPI를 거쳐 `auth.users`에서 삭제하고, FK cascade로
  프로필·저장·추천·방문·쿠폰·문의 데이터를 함께 제거한다. 혼잡 제보 원본은 사용자 연결만 제거되어
  익명 통계로 남는다.
- 복구 메일은 이미 허용된 `/auth/callback`을 공유하므로 새 Redirect URL 설정은 필요 없다. 운영
  Supabase에는 migration `20260825120000_atomic_account_merge.sql`을 적용했고, service-role 동일 uid
  무변경 호출이 모든 카운트 0으로 성공해 RPC 등록·권한을 확인했다. 남은 운영 반영은 web/api 배포다.

## -35. 2026-08-24 — 실측 수집 예약을 Supabase Cron으로 안정화

- GitHub Actions 예약은 실제로 30~90분 공백이 생겨, 정기 수집의 주체를 데이터베이스와 가까운
  Supabase Cron으로 바꿨다. 본 실행은 매시 `3,13,23,33,43,53분`, 누락 전용 재시도는
  `6,16,26,36,46,56분`이다. 현재 10분 버킷이 있으면 재시도는 HTTP 요청조차 만들지 않는다.
- `request_area_demand_collection`은 `pg_net` 비동기 HTTP로 기존 Render 수집 API를 호출한다.
  API URL과 관리자 토큰은 Supabase Vault의 `nextspot_area_demand_api_url`,
  `nextspot_area_demand_admin_token`에서 읽는다. 새 토큰을 만들지 않고 Render의 기존
  `ADMIN_API_TOKEN`을 재사용하며, migration과 `cron.job.command`에는 원문이 남지 않는다.
- `.github/workflows/collect-area-demand.yml`의 예약 트리거는 제거하고 `workflow_dispatch`만 남겨
  운영 장애 시 수동 복구 경로로 유지했다. 수집 성공 판정은 Cron 실행 성공이 아니라 실제 10분
  버킷 저장·`net._http_response`의 2xx·부모/자식 원본 일치를 함께 확인한다.
- 운영 Supabase에 migration과 Vault 설정을 적용했다. 자동 실행으로 22:30 버킷
  (`observed_at=22:33:34 KST`)과 22:40 버킷(`observed_at=22:43:01 KST`)이 연속 저장됐고,
  둘 다 `bucket_minutes=10`, ITS 주차장 3곳·총 880면으로 확인했다. 22:46 재시도 뒤에도
  22:40 행의 `observed_at`이 그대로여서, 이미 채운 버킷을 다시 호출·덮어쓰지 않는 것도 확인했다.
  설정 전 Cron 실패 구간은 학습 원본으로 복원하거나 보간하지 않고 결측으로 유지한다.

## -34. 2026-08-24 — 관광 통계 근거 분리·10분 주차 수집 전환

- 경주 ITS 주차 스냅샷을 매시 `3,13,23,33,43,53분` 수집하도록 바꿨다. 당시에는 정각 GitHub Actions
  혼잡을 피하도록 구성했으며 이후 -35에서 Supabase Cron으로 교체했다. 기존 15분
  원본은 `bucket_minutes=15`로 보존하며 신규 RPC 기록만 10분 버킷을 쓴다.
- 운영 Supabase의 실제 테이블·핵심 컬럼을 확인한 뒤 누락된 migration history 8건을 `applied`로
  복구했고, `20260824120000_area_demand_ten_minute_buckets.sql`만 별도로 적용했다. 운영 API 수동
  수집 결과 `observed_at=2026-08-24T10:21:21Z`, `bucket_at=10:20:00Z`, DB
  `bucket_minutes=10`, 주차장 3곳·총 880면·가용 174면으로 확인했다.
- 한국관광공사 집중률은 주차 점유와 하나의 절대 혼잡도로 표시하지 않는다. 추천 응답과 3개 사용자
  화면에서 기준 관광지, 후보와 거리, 예측 날짜, 원본 상대지수를 독립 근거로 표시하고, 해당 관광지
  자체 최고 시기=100인 일별 상대지수이며 매장 내부 혼잡·대기시간이 아님을 한국어·영어·일본어·
  중국어로 설명한다.
- 이름만 있는 관광 통계를 좌표 앵커로 삼기 때문에 NFKC·공백·안전한 메타데이터 차이만 정규화하고,
  관광지/문화시설의 유일 일치만 허용한다. 중복 이름, 카페·식당, 지점 구분 괄호는 fail-closed다.
- 2026-08-24 운영 읽기 전용 평가: 직접 앵커 10곳(기존 exact와 동일), 2km 전파 1,037/1,624곳
  (63.85%), 12개 통제 시나리오의 Top 3 근거 보유 100%, 충분히 구분되는 수요 4/12(33.33%),
  Top 3 동일 앵커 쏠림 4/12(33.33%), 통제 순위 변화 2/12(16.67%)다. 이는 실제 개인화 정확도나
  장소 내부 혼잡 검증이 아니라 관광 통계의 구분력 평가다.
- 검증: API pytest **773 passed** 및 ruff, 웹 typecheck/unit(4개 언어 695키), lint 0 errors
  (기존 warnings 191), 정적 build 32 pages, `git diff --check` 통과.

## -33. 2026-08-21 — 2학기 전 자체 해결 품질 패스

- 경북대·관광기관·B2G 접촉은 2학기 개강 뒤 검토하기로 했다. 그 전에는 외부 협조 없이 해결 가능한
  장소 정확도, 영업 신뢰, 보행시간, 첫 추천 속도와 배포 완성도에만 집중한다.
- 월정교의 수동 검증 Kakao 좌표·주소·영업시간·장소 ID를 반영하는
  `20260821150000_verify_woljeonggyo.sql`과 회귀 테스트를 추가했다. 운영 Supabase에는 아직 적용하지
  않았으므로 마이그레이션 적용 전 배포 화면의 월정교는 이전 상태일 수 있다.
- 정적 export의 Open Graph/Twitter 이미지가 `localhost`로 생성되던 경고를 없앴다.
  `NEXT_PUBLIC_SITE_URL`을 추가하고 기본 운영 주소를 `https://nextspot-nu.vercel.app`로 두어
  `/og.png` 절대 URL을 생성한다.
- 사용자 홈의 우연한 lockfile을 Turbopack 루트로 오인하던 빌드 경고를 제거하고 저장소 루트를
  명시했다. 동일 환경의 컴파일은 17.6초에서 9.8초로 줄었지만 캐시 영향이 포함될 수 있으므로
  운영 사용자 응답속도 개선 수치로 해석하지 않는다.
- 검증: API pytest **758 passed**, ruff clean, 웹 typecheck/unit(4개 언어 695키), lint 0 errors
  (기존 warnings 190), 정적 build 32 pages, journey-loop Playwright **8/8**, `git diff --check` 통과.
  이번 변경은 아직 커밋·푸시·원격 마이그레이션·배포하지 않았다.

## -32. 2026-08-21 — 혼잡 데이터·라이선스·공공 협업 정본 고정

- 저장소 최상위 [`docs/CONGESTION_DATA.md`](../CONGESTION_DATA.md)에 SKT·로플랫·FlowEye·
  경주 ITS·관광공사 예측의 측정 범위, 공개 가격, 계약 조건과 도입 순서를 정리했다. 다음 에이전트는
  혼잡 데이터 또는 제휴 판단 전에 이 문서를 먼저 읽는다.
- NextSpot의 현재 상태는 `개인용`이 아니라 **무광고·무과금·비수익 공익형 공개 실증/공모전 서비스**다.
  공익 목적이 공급자 약관의 비상업 이용을 자동 보장하지 않으므로, 공개 배포·상금 가능성·향후 사업화
  계획을 밝히고 제한 실증 허가와 화면 표시·파생 등급 권리를 서면으로 받는다.
- 제휴는 관광공사 15128555 개발승인 완료(2026-08-24) → SKT 경주 커버리지 시험 → 공모전 멘토를 통한 경북관광기업
  지원센터/경주스마트미디어센터 소개 → 로플랫·ENCLE 제한 실증 순으로 진행한다. 사용자의 명시적 승인
  없이 에이전트가 업체나 기관에 실제 문의를 보내지 않는다.

## -31. 2026-08-21 — 장소·영업·보행 신뢰 계약과 검색 범위 확장

- Kakao Local의 장소 ID·주소·좌표를 한 레코드로 보존해 경주 카페·식당 검색 모집단을 확장했다.
  외부 ID가 없는 과거 데모 시설 15개는 삭제하지 않고 비활성화했다. 운영 검색 모집단과 추천
  후보를 분리하며, 검색 결과가 곧 추천 자격을 의미하지 않는다.
- 도보 시간은 번들된 OpenStreetMap 보행 그래프의 최단경로로 계산한다. 이치니산도→피자옥은
  직선 138m가 아니라 보행 약 196m·2.9분으로 회귀 테스트하며, 화면은 소수점을 올림 표시한다.
- 도착시점에 닫힘이 확인된 음식점·카페는 추천하지 않는다. 영업시간을 모르는 장소는 영업 중으로
  만들지 않고 확인 필요 경고를 표시한다. 운영 카페·식당 1,567곳 중 1,513곳(96.55%)에 영업시간이
  없어 여전히 가장 큰 데이터 병목이다. 다만 황리단길 중심 10분 보행권의 확인된 후보는 평일
  11시 20곳, 14시 22곳, 19시 18곳이며 새벽 2시는 0곳으로 정확히 비운다.
- 주차장 탭은 경주시 ITS 공영주차의 실제 잔여면과 관측 시각을 별도로 보여준다. 주변 수요 카드에는
  계산에 사용한 반경을 표시해 매장 내부 혼잡과 구분한다.
- 장소 검색은 상호·주소뿐 아니라 검증된 대표메뉴/취급메뉴, Kakao 업종, 음식 태그, 소개를 찾는다.
  `돼지고기→삼겹살·돼지갈비`, `구이→고깃집·숯불구이`처럼 제한된 동의어를 Kakao에 재조회하지만
  그 동의어를 해당 가게의 대표메뉴로 저장하거나 표시하지 않는다.
- 동일 주소이면서 30m 이내인 복합건물 점포는 `이 건물의 장소 N곳`으로 묶고, 출처 없는 평균 좌표를
  만들지 않는다. Kakao 기본지도 라벨과 같은 필지의 검색 핀이 겹칠 때는 선택한 장소명을 핀 위에
  따로 표시한다.
- 영업시간 미확인 카페·식당은 이동을 바로 기록하지 않고 Kakao Local이 반환한 해당 장소의
  `place_url`에서 최신 영업정보를 먼저 확인하게 한다. 심야 경고에는 도착 예상 시각과
  `등록된 영업시간 없음`이라는 판정 이유를 함께 표시하며, 실제 폐점 확률을 만들지 않는다.
- 검증: API pytest **756 passed** 및 ruff, web lint 0 errors, typecheck/unit(4개 언어 695키
  패리티), 프로덕션 build 32 pages, journey-loop Playwright **8/8**, `git diff --check` 통과.

## -30. 2026-08-21 — 대안 추천의 주변 수요 근거를 전면에 표시

- 장소 내부 혼잡·검증 대기가 없을 때 추천 카드가 이동시간만 보여주던 문제를 수정했다. 경주 ITS
  공영주차와 관광 통계에서 계산한 `areaDemandLevel`이 있으면 카드 첫 상태를 `주변 수요: 한산/보통/붐빔`으로
  표시하고 `실시간 주변 수요` 또는 `통계 기반 주변 수요` 출처를 함께 보여준다. 매장 내부 좌석이나 대기로
  오인되지 않도록 장소 혼잡과 주변 권역 수요 라벨은 계속 분리한다.
- 메인 추천 사유와 대기 없는 여행 보드도 같은 주변 수요 근거를 사용한다. 검증된 예상 대기시간이 없으면
  가짜 `0분` 대신 주변 수요를 우선 표시하고, 그 근거도 없을 때만 `대기 정보 수집 중`으로 폴백한다.
- TourAPI 장소 소개는 3줄에서 6줄까지 보여주도록 늘렸다. 원문이 짧은 장소는 내용을 생성하지 않고 실제
  overview 길이만큼만 표시한다.
- SPOT 가중치 `0.4/0.4/0.2`, 시설 내부 혼잡·대기 생성 금지, 30분 실시간 신선도 제한은 변경하지 않았다.
- 검증: web typecheck, unit(음성 29/29·4개 언어 658키 패리티), journey-loop Playwright 8/8,
  webpack 정적 build 32 pages와 `git diff --check` 통과.

## -29. 2026-08-20 — 첫 추천 신뢰성·체감 속도·실데이터 관제 보강

- 모델 없는 응답의 `wait_time=null`을 관광객 화면이 `0분`으로 바꾸던 경로를 제거했다. 대기 보드,
  대안 음성/카드, 저장 목록과 상세 타임라인, 추천 비교 설명은 검증 대기가 없으면 `수집 중`으로
  표시하거나 대기 단계를 생략한다. 정성 혼잡 제보로 처리시간을 곱해 대기를 만들던 코드와 저장
  화면의 가상 총 100석/잔여석도 제거했다.
- 첫 방문의 익명 로그인과 추천 요청이 하나의 Promise를 공유해 고정 mock 사용자로 빠지는 경합을
  없앴다. 온보딩 완료는 로컬 여행 조건을 저장한 즉시 `/main`으로 이동하고 원격 선호 저장은 뒤에서
  처리한다.
- 메인은 24시간 시설 캐시가 있으면 즉시 지도와 추천을 그리고, 없더라도 취향·추정 도보·혜택의
  degraded 순위를 네트워크 전에 먼저 표시한다. `/infrastructures` 첫 응답은 2.5초 안에 없으면
  Supabase 읽기로 전환하며, 서버 결과가 오면 근거 포함 순위로 교체한다.
- 추천 응답의 선택적 LLM 문체 다듬기를 핵심 경로에서 제외해 최대 1.5초 지연을 없앴다. 서버/화면
  문구는 근거 없는 혼잡·대기 주장을 하지 않도록 4개 언어에서 정리했고, 비한국어 화면에 한국어
  추천 사유가 새는 경로도 구조화 값 기반 로컬 문장으로 바꿨다. 검증 모델이 없으면 지도 예측
  슬라이더도 노출하지 않는다.
- 관리자 `GET /api/v1/admin/area-demand-reliability`와 패널을 추가했다. 최근 24시간 10분 버킷의
  수신/누락률·최장 공백·최신성·부모/주차장 상세 일치와 실제 주차면 원본을 보여주며, 장소 내부
  혼잡이 아닌 경주 ITS 주차 수요임을 명시한다.
- SPOT 가중치 `0.4/0.4/0.2`는 변경하지 않았고, 기존 합성 로컬 모델은 계속 운영에서 제외한다.
- 검증: API pytest **725 passed** 및 ruff, web lint 0 errors(기존 warnings 184), typecheck/unit
  (4개 언어 658키 패리티), 정적 build 32 pages, journey-loop Playwright **8/8**(단일 워커),
  스키마 34개 재생성·parity와 `git diff --check` 통과.

## -28. 2026-08-20 — 경주 ITS 실측 스냅샷 수집 운영 활성화 완료

- 2026-08-20 21:27 KST 운영 스모크는 정상이다. Vercel `https://nextspot-nu.vercel.app`
  `HTTP 200`(0.469s), Render `/health` `HTTP 200`(0.619s, `production/healthy`),
  `/api/v1/area-demand/status?lat=35.8400&lng=129.2100` `HTTP 200`(0.330s)을 확인했다.
  지역 수요 응답은 `gyeongju_its` 시설 4곳·실시간 3곳·반경 2km 2곳,
  총 316면·가용 209면(관측 21:28:27 KST)이었다. CI run `32367320418`도 4개 job이 모두 성공했다.
- 경주 ITS가 제공한 실시간 전체/잔여 주차면만 저장한다. 2026-08-24부터는 10분 버킷이며,
  전환 전 15분 원본은 `bucket_minutes=15`로 보존한다.
  `area_demand_snapshots`는 시점별 집계, `area_demand_snapshot_lots`는 주차장별 원본
  관측이다. `record_area_demand_snapshot` RPC가 부모 집계·자식 관측을 한 트랜잭션에서
  교체하며, 같은 소스·버킷 재시도는 멱등이다. 늦게 도착한 오래된 관측은 최신 행을
  되돌리지 않는다.
- 관리자 전용 `POST /api/v1/area-demand/snapshots/collect`와 매시 `3,13,23,33,43,53분` GitHub Actions
  workflow를 추가했다. 수집기는 실측 주차면이 없거나 저장이 실패하면 가짜 행을
  남기지 않고 실패한다.
- 현재 실시간 주차 관측은 관측 시각에서 **30분 이내 도착**에만 적용한다. 30분을
  넘기면 관광 통계 근거로 폴백하거나 근거가 없을 때 빈다. 이력 백테스트 전에는 현재값을
  먼 미래의 예측값으로 확장하지 않는다.
- stale-while-revalidate 갱신 시 기존 실측 숫자는 남아 있는데 출처·관측 시각이
  순간적으로 `None`이 되던 메타데이터 회귀를 수정해 `52fa086`으로 main 배포했다.
- GitHub `ADMIN_API_TOKEN`은 로컬 값을 출력하지 않고 운영 Render와 일치함을 `HTTP 200`으로
  확인한 뒤 Actions secret에 등록했다(2026-08-20 21:41 KST). `BACKEND_HEALTH_URL`도 현재
  `https://nextspot-api.onrender.com/health`로 등록되어 있다.
- 사용자가 운영 Supabase에 migration을 적용했고, `AREA_DEMAND_COLLECTION_ENABLED=true`를
  등록했다. 수동 workflow run `32371668353`의 실제 수집 단계가 6초 만에 성공했다.
  첫 저장은 ITS 실시간 3곳, 총 880면·가용 233면으로 부모/자식 합계와 건수가 일치했다.
  같은 버킷에서 연속 재수집해도 같은 snapshot ID, 부모 1행, 자식 3행을 유지해 운영 DB
  멱등성까지 확인했다. 10분 전환 migration 적용 전까지 운영 스케줄은 기존 15분 상태다.
- 저장값은 특정 카페·관광지 내부 혼잡도나 예상 대기시간이 아니다. 검증 모델 없이
  그 숫자를 만들지 않으며, SPOT 가중치 `0.4/0.4/0.2`도 변경하지 않았다.

## -27. 2026-08-20 — 초기 사용자용 공개 지역 수요 신호

- 전국 API 장애를 서비스 내부에서 우회했다. 키가 필요 없는 경주시 교통정보센터 ITS의 공개
  `selectPisListAjax.do`/`getPopupDetail.do`를 1순위로 연결하고 전국 API는 2순위로 내렸다.
  경주시 서버가 누락한 Sectigo 중간 인증서를 공식 AIA 인증서로 보완하되 TLS 검증은 유지한다.
  2026-08-20 실측: 시설 4곳, 실시간 3곳, 황리단길 반경 2km 2곳(총 316면·가용 196면),
  가중 점유율 0.3757. 새 API 키는 필요 없다.
- 주차 클라이언트는 공공데이터포털의 표준/구형 JSON, XML, `HTTP 200` 비표준 오류 응답을 구분하고
  한 페이지 요청량을 1,000건으로 제한한다. 외부 API 전체 페이지 조회는 추천 요청과 분리된
  stale-while-revalidate 캐시로 실행하므로, 첫 사용자와 상류 타임아웃이 추천 응답을 막지 않는다.
- `GET /api/v1/area-demand/status`를 추가했다. 키 원문 없이 설정 여부, 경주 시설/실시간/반경 2km
  건수, 가용 주차면, 마지막 확인 시각과 안전한 오류 코드를 반환한다. 로컬 키 실측은 API 서버가
  `HTTP 200 + result_code=-999`를 반환해 현재 `upstream_rejected`이나 경주시 ITS가 정상 대체한다.
- 사용자 제보·매장 제휴가 없어도 동작하도록 한국교통안전공단 `PrkSttusInfo`/`PrkRealtimeInfo`를
  결합한 경주 공영주차 실시간 점유 신호를 추가했다. 시설 좌표는 24시간, 가용면은 5분 캐시하고
  반경 2km를 거리·주차면수로 가중한다. 키·활용승인·경주 커버리지가 없으면 값을 만들지 않는다.
- 관광공사 일별 집중률은 이름 일치 관광지를 좌표 앵커로 삼아 반경 2km에 중립값 50으로 감쇠해
  인근 카페·식당의 통계 기준선으로 쓴다. 공영주차 70%·관광 통계 30%를 기본으로 하며 축제와
  기상 위험은 제한 보정한다. 이 값은 `congestion_logs`나 장소 내부 혼잡도로 저장하지 않는다.
- 모델이 없고 공개 근거가 있으면 `area_stats_rules`로 취향·실제 이동시간·혜택에 최대 약 12분의
  지역 수요 비용만 더한다. 예상 대기시간·시설 혼잡도·혼잡 완화 인센티브는 계속 비운다. 활성 모델
  환경에서는 관광/행사 중복 보정을 피하고 공영주차 비용만 최대 4분 추가한다. SPOT 0.4/0.4/0.2는 유지했다.
- 추천 API breakdown과 `/main`·`/explore/recommend`에 주변 수요 단계, live/statistical 구분,
  사용한 근거와 주차 신선도를 연결했다. 4개 언어 모두 장소 내부 혼잡이 아니라는 설명을 표시한다.
- 주차 실시간 경로는 별도 키 없이 동작한다. 선택적인 전국 보조 경로는 기존 `TOURAPI_KEY`를
  재사용하거나 `PARKING_API_KEY`를 지정할 수 있다. 관광 통계는 기존
  `TOURAPI_INSIGHTS_ENABLED=true` 배치를 쓴다.
- 검증: API pytest 685개 및 ruff, web lint/typecheck/unit/build 32 pages, journey-loop Playwright
  8/8(390px·ko/en/ja/zh 주변 수요 문구 포함), 추천 품질 12개 시나리오 통과.

## -29. 2026-08-21 새벽 — 브라우저 전수조사 (Claude 자율 사이클)

origin/main(`433f29b`)을 별도 워크트리로 받아 실제로 띄우고(API 8000 + web 3000) 크롬으로
화면을 돌았다. **내 브랜치가 아니라 main 코드를 봤다** — 팀원이 이미 고친 것을 중복 보고하지
않기 위해서다.

### 🔴 F1. `/course`·`/waiting` 로딩 화면이 번역 키를 그대로 노출한다

`OptimizationLoader` 가 `optimization.{mode}.title` / `.step1~3` / `optimization.hint` 를
부르는데 **`optimization` 네임스페이스가 ko.json 에 통째로 없다.** 화면에는
`optimization.course.title`, `optimization.hint` 같은 원시 키가 그대로 찍힌다.
하단 내비 5개 중 2개(`/course`, `/waiting`)가 로딩할 때마다 이 상태다.

`lib/i18n/parity.test.ts` 가 이걸 못 잡는 이유가 중요하다 — 그 테스트는 **로케일끼리**
비교한다. ko 에도 없으면 네 로케일이 사이좋게 비어 있어 패리티는 통과한다. 즉 '번역 누락'은
잡지만 '키 자체 부재'는 못 잡는다.

→ 반대 방향 검사기 `scripts/check-i18n-keys.mjs` 를 추가했다(`npm run check:i18n`).
   **`npm test` 에는 아직 안 붙였다** — 지금 붙이면 즉시 red 라 CI 가 멈춘다. 키를 채운 뒤 편입할 것.

### 🔴 F2. 누락 키 전수 목록

| 키 | 영향 |
|---|---|
| `optimization.*` (13종) | `/course`·`/waiting` 로딩 — 원시 키 노출 |
| `recommend.nlSummary{Empty,AnyPlace,Understood,CatsOnly}` | 추천 화면 자연어 검색 요약 — 원시 키 노출 |
| `festival.aiSummary` | 축제 배너 AI 배지 — 원시 키 노출 |
| `common.back` | 온보딩 뒤로가기 **aria-label** — 스크린리더가 "common.back" 이라고 읽는다(화면엔 안 보임) |
| `map.liveSearch*` (5종) | **yunseong 에만** 해당 — main 은 해당 기능이 교체돼 없다 |

main 기준 8종 · yunseong 기준 13종. 목록은 `npm run check:i18n` 으로 항상 최신 확인 가능.

아이러니: `explore/recommend/page.tsx:89` 주석은 "알 수 없는 코드가 와도 **원시 키가 노출되지
않게** 재필터"라고 적혀 있다. 서버가 준 코드는 막았는데 정작 자기 요약 키가 없었다.

### 🟡 F3. LLM 디버그 배지가 프로덕션에서도 켜져 있다

`components/LlmDebugToast.tsx` 의 `LLM_DEBUG_DEFAULT = true` 이고 `app/layout.tsx:74` 가
환경 게이팅 없이 렌더한다. 좌하단에 `추천 사유: AI 0 · 템플릿 6` 같은 개발자 배지가 뜬다.
코드 주석에 "심사/고객 공개 시 false 로 전환"이라고 적힌 **기지의 사람 작업**이지만 지금 켜져 있다.
게다가 의도적으로 i18n 제외라 한국어 하드코딩이다 — 외국 심사위원에게 한국어 디버그 문구가 보인다.
런타임으로 끄려면 localStorage `nextspot_llm_debug` = `'0'`.

### 🟡 F4. 심야에 "잠시 후 다시 확인해 주세요"가 부정확하다

새벽 4시에 음식점/카페 카테고리가 빈 것은 **정상**이다(`isRecommendationOpen` 이 영업시간으로
거른다 — `restDate.test.ts` 에 그 단언이 있다). 문제는 문구다. 빈 상태 문구는 두 가지뿐이다.
- `map.noRecBody` : "다른 카테고리를 선택하거나 **잠시 후** 다시 확인해 주세요"
- `map.noRecClosedBody` : "…모두 **오늘 휴무**예요"

`noOpenTodayOnly` 를 true 로 만드는 곳은 거절/다음 소진 경로 한 곳뿐이고, 그것도 `openToday`
**일 단위** 판정이다. 초기 로드가 `isRecommendationOpen` **시 단위**로 전부 걸러낸 심야에는
false 로 남아 "잠시 후"가 뜬다 — 실제로는 5~6시간 뒤다. '지금 영업시간 아님' 상태가 없다.

### 🟡 F5. `/waiting` 카드 레이아웃 잘림 · 이미지 폴백 부재

상단 3열 카드에서 하단 `데이터 없음` 배지가 카드 경계에 잘린다(카드 높이 고정 + 내용 초과).
이미지가 없는 항목("경주 쌈밥거리")은 플레이스홀더 없이 흰 여백만 남는다.

### ℹ️ 정상 확인된 것

- 혼잡 라벨은 정직하게 동작한다 — 전 카드가 `대기 정보 수집 중` / `데이터 없음` /
  `혼잡 차이는 아직 확인되지 않았어요`. degraded_rules 상태를 실측처럼 팔지 않는다.
- `/main` 지도·마커·필터·검색바, `/setup` 온보딩, API 8개 엔드포인트 전부 200.
- 부팅 워밍업 2.2초, 시설 1,600건 프리필 정상.

### 조치

**F1~F5 전부 코드 수정 없이 보고만 한다.** 누락 키를 채우는 것은 4로케일 문구를 새로 쓰는
일이고, F3~F5 도 사용자에게 보이는 문구·동작이라 자율 범위에서 제외한 항목이다.
재발 방지 도구(`check:i18n`)만 추가했다.

---

## -28. 2026-08-21 — 마이그레이션 2건 적용 완료 + 신뢰 폐루프 실데이터 실측

### ✅ 적용 완료 (사람이 SQL Editor 로 실행, service_role 로 검증)

`20260719120000_recommendation_snapshot` · `20260721120000_localdata_sources` 적용 완료.
PostgREST 스키마 캐시도 갱신돼 백엔드가 새 컬럼/테이블을 정상 인식한다(실조회로 확인).
이로써 8개 마이그레이션 전부 적용 상태다.

해소된 퇴화 2건: 추천 설명이 `"추천 장소"` 자리표시자 대신 실제 시설명을 쓰고,
시설 출처가 `"tourapi"` 고정 폴백에서 벗어난다.

### 🔴 실측 — 검증 모델까지의 경로가 사실상 막혀 있다

service_role 로 원격 실데이터를 세어 본 결과(2026-08-21):

| 항목 | 값 |
|---|---|
| congestion_logs 전체 | 2,705 |
| ├ `user_report` | 1,353 |
| └ `seed`(합성, 공개 조회·학습에서 제외) | 1,352 |
| evidence_tier `single_report` | 1,353 |
| **evidence_tier `corroborated`** | **0** |
| **evidence_tier `verified`** | **0** |
| **→ 학습 가능 관측** | **0** / 승격 문턱 300 |
| recommendation_outcomes | 0 |
| model_registry | 0행 (active 0) |
| facility_source_refs | 0 |
| facilities / users / recommendations | 1,619 / 431 / 119 |

**즉 추천 엔진은 지금 `degraded_rules` 로 동작한다** — 혼잡·대기 항이 SPOT 산식에서
통째로 빠지고 취향·실제 이동시간·혜택만 쓴다. 제품의 핵심 차별점인 '도착시점 예측 혼잡'이
프로덕션에서 꺼져 있다.

원인은 버그가 아니다. 코드는 정상이다(`reports.py:170` 이 `reporter_user_id` 를 올바르게 쓴다).
구조가 이렇다:

- `user_report` 1,353건 중 **1,352건이 `reporter_user_id = NULL`** 이다. 그 컬럼은 20260819
  마이그레이션이 추가했고, 기존 행(전부 2026-07-09 백필분)은 채워질 수 없다. 승격 트리거
  `correlate_congestion_report_evidence` 는 `reporter_user_id IS NULL` 이면 즉시 반환하므로
  **이 1,352건은 영원히 승격 불가**다 — 학습 관점에서 죽은 데이터다.
- 실제 유효 제보는 **1건**(2026-08-20 17:05, 폐루프 가동 이후 첫 제보).
- corroborated 승격 조건은 **서로 다른 사용자 2명 이상**이 같은 시설에 **±30분** 안에
  **혼잡도 ±0.05** 로 일치 제보하는 것이다. 현재 트래픽 밀도에서 이 동시발생은 거의 일어나지 않는다.

### 💡 가장 빠른 해소 경로 (설계 변경 없이)

`merchant_report`·`event` 출처는 **단일 소스로 바로 `verified`** 라 상호확인이 필요 없다.
즉 사장님 좌석 방송 1회 = 즉시 학습 가능 관측 1건이다. 사용자 제보를 300쌍 모으는 것보다
**시연 매장 몇 곳의 좌석 방송 + 관리자 확인**이 압도적으로 빠른 경로다.
(현재 `merchant_report` 0건 · `event` 0건 — 이 경로가 한 번도 안 쓰였다.)

→ 개선 후보 상세는 `docs/archive/IMPROVEMENT_PLAN.md` 의 2026-08-21 절 참조.

---

## -28b. 2026-08-21 — 적용 전 실측 기록 (§6-4 기록 정정)

Supabase 원격에 점검 쿼리를 돌려 8개 마이그레이션의 실제 적용 여부를 확인했다.
**결과가 문서와 달랐다.**

| 마이그레이션 | 실측 |
|---|---|
| 20260710170000_add_coupon_expiry | 적용됨 |
| 20260710171000_add_user_report_count | 적용됨 |
| 20260710172000_congestion_source_honesty | 적용됨 |
| 20260710173000_add_app_events | 적용됨 |
| **20260719120000_recommendation_snapshot** | **미적용** |
| **20260721120000_localdata_sources** | **미적용** |
| 20260819120000_recommendation_trust_loop | 적용됨 |
| 20260820123000_connect_congestion_collection | 적용됨 |

### 기록 정정

- **§6-4 의 "미적용 4건"(20260710170000·171000·172000·173000)은 이미 전부 적용돼 있다.**
  그 절은 낡았다 — 다음 사람이 그대로 믿고 붙여넣지 않도록 여기서 정정한다.
- 실제로 빠진 것은 **20260719120000·20260721120000** 두 건이다. 둘 다 7·8번(신뢰 폐루프·
  혼잡 수집)보다 **타임스탬프가 낮은데도 빠져 있다** — 원격에 순서가 어긋나게 적용돼 왔다는 뜻이다.
  앞으로는 파일명 순서를 가정하지 말고 이 절의 점검 쿼리로 실측할 것.

### 이 두 건이 빠져 있어서 지금 조용히 퇴화 중인 것

둘 다 코드에 무해 폴백이 있어 앱은 죽지 않는다. 그래서 **아무도 눈치채지 못한 채** 기능만 죽어 있었다.

- `recommendation_snapshot` 미적용 → `recommendations.py:433` 이 그 컬럼을 뺀 legacy_payload 로
  재시도하고, `:522` 의 설명 API 는 실제 시설명 대신 `"추천 장소"` 자리표시자로 폴백한다.
  관리자 모델 신뢰 패널(`admin.py:338`)도 빈 스냅샷을 읽는다.
- `localdata_sources` 미적용 → `infrastructures.py:177` 이 `facility_source_refs_unavailable`
  경고를 찍으며 출처를 무조건 `"tourapi"` 로 폴백한다. 공공 인허가 기준일이 표시되지 않는다.

### 적용 시 주의 (사람 작업)

- **`20260721120000_localdata_sources` 는 멱등이 아니다.** `CREATE TRIGGER`(18행)·
  `CREATE POLICY`(23행)에 `IF NOT EXISTS`/`OR REPLACE` 가 없어, 성공 후 재실행하면
  `already exists` 로 실패한다. 한 번만 실행할 것. (§6-4 의 "전부 멱등" 서술은 옛 4건 한정이다.)
- 회귀 위험은 없다 — 6번은 `facility_source_refs` 만 다루고 7·8번이 만든 객체
  (`congestion_logs`·`latest_congestion_for_facilities`·`recommendations`)를 전혀 건드리지 않는다.
  5번은 `ADD COLUMN IF NOT EXISTS` 하나뿐이라 순서 무관하게 안전하다.
- **적용 후 `NOTIFY pgrst, 'reload schema';` 를 반드시 실행할 것.** PostgREST 가 스키마를
  캐시하므로, 이걸 빠뜨리면 새 컬럼·테이블을 한동안 못 보고 백엔드가 계속 폴백 경로로 돈다
  ("적용했는데 왜 그대로지?" 의 원인).

### 점검 쿼리 (읽기 전용 — 다음에도 이걸로 실측할 것)

```sql
with checks(seq, migration, applied) as (values
  (1, '20260710170000_add_coupon_expiry', (select count(*)>0 from information_schema.columns
      where table_schema='public' and table_name='user_coupons' and column_name='expires_at')),
  (2, '20260710171000_add_user_report_count', (select count(*)>0 from information_schema.columns
      where table_schema='public' and table_name='users' and column_name='report_count')),
  (3, '20260710172000_congestion_source_honesty', (select count(*)>0 from pg_constraint
      where conname='congestion_logs_source_check' and pg_get_constraintdef(oid) like '%seed%')),
  (4, '20260710173000_add_app_events', to_regclass('public.app_events') is not null),
  (5, '20260719120000_recommendation_snapshot', (select count(*)>0 from information_schema.columns
      where table_schema='public' and table_name='recommendations' and column_name='recommendation_snapshot')),
  (6, '20260721120000_localdata_sources', to_regclass('public.facility_source_refs') is not null),
  (7, '20260819120000_recommendation_trust_loop', to_regclass('public.model_registry') is not null),
  (8, '20260820123000_connect_congestion_collection', (select count(*)>0 from information_schema.columns
      where table_schema='public' and table_name='congestion_logs' and column_name='origin_outcome_id'))
)
select seq, migration, case when applied then '적용됨' else '미적용' end as status
from checks order by seq;
```

---

## -27. 2026-08-20 야간 — 전면 점검 + 안전 수정 6커밋 (Claude 자율 사이클)

앱 전체를 훑어 문제/개선점을 정리하고, 판단이 필요 없는 것만 골라 고쳤다. 위험하거나
제품 판단이 필요한 항목은 **손대지 않고 아래에 남긴다**. 원격 DB·배포·push 는 수행하지 않았다.

### 고친 것 (전부 게이트 통과 후 커밋)

- `docs/SYSTEM_MAP.md` 신규 — 코드 조사 기반 구조/기능/연결관계 정본(화면↔API↔서비스↔테이블
  전수 매핑). `README.md`·`docs/archive/ARCHITECTURE_OVERVIEW.md` 의 낡은 서술 3종도 정정했다
  (LLM 재도입 반영, 폴백 체인, Gemini→Upstage Solar).
- `next` 16.2.6 → 16.3.1 — npm audit high 6건 → **0건**. semver major 아님.
- **머천트 토큰 인증 구멍(실제 버그)** — `merchant.py` 가 `os.environ.get` 으로 토큰을 읽었는데
  pydantic-settings 는 `.env` 를 os.environ 에 주입하지 않는다. 즉 `.env` 에
  `MERCHANT_API_TOKEN` 을 적어도 **조용히 무시되고 데모 기본값이 계속 유효**했다. Settings 로
  승격하고 회귀 테스트 2건으로 잠갔다. 프런트의 하드코딩 `SESSION_TOKEN` 도 admin 패턴을
  미러해 `NEXT_PUBLIC_MERCHANT_API_TOKEN` 으로 풀었다.
- **지도 초기화 언마운트 레이스(실제 버그)** — `initMap` 이 컨테이너를 확인한 뒤
  `kakao.maps.load(콜백)` 안에서 지도를 만드는데 load 는 비동기다. SDK 로딩 중 이탈하면
  `new Map(null)` 로 throw. Kakao 타입을 붙이자마자 tsc 가 잡아냈다.
- lint warning **187 → 132**. Web Speech / Kakao Maps 앰비언트 타입 선언 2개(`types/`),
  `catch (err: any)` → `unknown` + `lib/errors.ts` 헬퍼, 죽은 식별자 3건 제거.

검증(매 커밋): pytest **678 passed**(+2) · ruff All checks passed · web lint 0 errors ·
typecheck 클린 · unit 전체 통과 · build 32 pages · 스키마 재생성 diff 없음.

### ⚠️ 사람 판단이 필요해 남긴 것

1. **`/saved` 의 라이브 혼잡 재조회가 배선되지 않았다.** `applyLive`(35줄)가 완성돼 있고
   `/infrastructures` 도 받아오는데 **렌더가 호출하지 않는다.** `refreshTried` 도 set 만 하고
   아무도 읽지 않는다. 결과적으로 저장 페이지는 **저장 당시의 옛 혼잡도를 현재값처럼** 보여준다
   — 이 저장소의 '정직한 데이터 표시' 원칙에 정면으로 어긋난다. 배선하려면 렌더 변경 +
   '저장 당시 기준' 라벨의 4로케일 문구가 필요해(현재 i18n 키 없음) 제품 판단으로 남긴다.
   (그래서 이 2건의 unused-vars warning 도 일부러 남겼다 — 지우면 기능 의도가 사라진다.)
2. **PR #4(`feature/ui-editorial-pass`) revert 미복구** — 랜딩·온보딩·추천카드·4로케일
   219줄과 `onboarding-usability.spec.ts` 가 main 에서 빠져 있다. 머지 10분 뒤 revert 라
   사유 파악이 먼저다. 작업물은 `origin/feature/ui-editorial-pass` 에 남아 있다.
3. **남은 lint warning 132건 중 70건이 `react-hooks/*`** (set-state-in-effect 50 ·
   exhaustive-deps 10 · purity 9 · refs 6 · immutability 5). 전부 렌더 타이밍이 바뀔 수 있어
   기계적으로 밀면 안 된다. 나머지 60건은 도메인 데이터 형태 `any` 라 타입 정의가 선행돼야 한다.
4. **P0 — 운영 반영 갭**: `model_registry` active 행 존재 여부(없으면 추천이
   `degraded_rules` 로 동작 = 도착시점 예측 혼잡이 실제로 꺼져 있다), LOCALDATA baseline CSV.
   새 기능보다 이미 만든 것을 켜는 게 먼저다.
   → 마이그레이션 항목은 아래 §-28 에서 원격 실측으로 해소했다.

### 참고

- 설치는 반드시 저장소 루트에서 `npm install` — `--prefix apps/web` 로 하면 워크스페이스를
  우회해 `apps/web/package-lock.json` 이 따로 생기고 루트 lockfile 과 갈라진다.
- `app/` 안에서 `os.environ` 을 직접 읽던 설정은 merchant 가 유일했고, 이제 없다.

---

## -26. 2026-08-20 — 혼잡 실데이터 수집 경로 운영 연결

- 모델 부재를 이유로 현장 관측까지 숨기던 로직을 수정했다. `degraded_rules`에서도 최신 방문객·사장·
  운영자 관측은 출처/시각과 함께 표시하되, 예측 대기시간과 혼잡 점수 반영은 검증 모델 전까지 하지 않는다.
- 방문 완료의 체감 혼잡도를 추천 시설과 조인해 `congestion_logs`로 중복 없이 자동 투영한다. 기존 결과도
  마이그레이션 시 backfill하며, 기존 30분·서로 다른 사용자 2명 일치 트리거가 corroborated로 승격한다.
- 사장 좌석 방송을 `merchant_report/verified` 시계열로 영속하고 관리자 확인은 `event/verified`로
  기록한다. 방문객 혼잡 제보는 3단계 중 하나를 한 번 탭하면 바로 저장되고, 성공 직후 3회 보상
  진행도 또는 쿠폰 발급을 표시하며 카드 혼잡 상태도 즉시 갱신한다.
- 체감 제보의 `capacity×level` 환산값은 DB 호환용으로만 보존한다. API와 카드에서는 실제 계수형
  CCTV 값이 아닌 이상 현재 인원·잔여 좌석으로 노출하지 않고, 혼잡 단계 자체는 계속 표시한다.
  관리자 시설 화면도 seed/simulated와 장애 시 합성 차트를 제외하고 실제 관측만 보여준다.
- 관리자 추천 신뢰도 패널에 전체/검증 관측 수, 후보 생성까지 남은 수, 시설 커버리지, 출처 구성과
  수집 공백 시설 우선순위를 추가했다. 새 migration 원격 적용과 배포 전에는 운영 수집이 시작되지 않는다.
- 검증: API pytest 671개 및 ruff, web lint 0 errors(기존 warning 187), typecheck/unit,
  webpack 정적 build 32 pages, journey-loop Playwright 8/8, 스키마 33개 재생성·diff check 통과.

## -25. 2026-08-20 — 관광객 핵심 여정 인터랙션 개선

- Toss 계열의 짧고 단단한 입력 피드백을 공통 모션 토큰으로 정리했다. 모바일 햅틱은 지원 환경에서만
  동작하고, CSS와 Framer Motion 모두 OS의 `prefers-reduced-motion` 설정을 따른다.
- 모바일·데스크톱 하단 내비게이션은 낙관적 탭 상태를 스프링 인디케이터로 즉시 표시한다. 추천 카드의
  저장·길찾기에는 눌림/확정 상태를, 이동 중 카드에는 진입·조건 변경 전환을 추가했다.
- 방문 확인은 도착→평가→선택형 혼잡 제보를 3단계 진행 표시와 방향성 전환으로 연결하고 완료 체크
  피드백을 추가했다. 혼잡 데이터 신뢰 규칙, SPOT 산식·가중치·정렬은 변경하지 않았다.
- 검증: web lint 0 errors(기존 warning 187), typecheck/unit, webpack 정적 build 32 pages,
  journey-loop Playwright 8/8 통과. 원격 배포·push는 수행하지 않았다.

## -24. 2026-08-20 — 추천 신뢰도 폐루프·검증 모델 배포 구현 (코드 완료, 운영 반영 대기)

- 비공개 `recommendation-models` Storage, `model_registry`, 원자적 승격/롤백, SHA-256·피처
  스키마·품질 게이트와 5분 활성 버전 폴링을 구현했다. 저장소의 합성 `model.pkl`은 운영에서
  읽지 않으며 검증 모델이 없으면 `degraded_rules`로 취향·실제 이동시간·혜택만 사용한다.
- `recommendation_outcomes`와 소유권/단계 순서/멱등 DB RPC, 인증 PATCH API, 브라우저 오프라인
  재시도 큐를 추가했다. 길찾기→도착→평가→선택형 체감 혼잡을 추천 UUID에 연결하며 GPS·경로·
  자유 텍스트와 일반 익명 분석 이벤트에는 추천 UUID를 저장하지 않는다.
- 혼잡 `evidence_tier`와 30분 내 서로 다른 사용자 일치 제보의 corroborated 승격을 추가했다.
  학습은 verified/corroborated와 상호확인 방문 결과 중앙값만 사용하고 최근 7일 홀드아웃,
  300/유형별50/홀드아웃60, MAE≤0.15, 기준선 20% 개선, 유형별 회귀≤0.03을 강제한다.
- 매주 월요일 03:00 KST 후보 생성 및 수동 승격/롤백 workflow와 관리자 추천 신뢰도 패널을 추가했다.
  SPOT 가중치 0.4/0.4/0.2는 변경하지 않았다.
- 검증: API pytest 668개 및 ruff, 웹 lint 0 errors(기존 warning 187), typecheck/unit,
  webpack 정적 build 32 pages, journey-loop Playwright 8/8, 스키마 재생성·diff check 통과.
- 운영 반영 대기: 새 Supabase migration 적용과 GitHub/Render의 기존 Supabase service-role secrets 확인.
  첫 두 후보는 workflow 수동 승인 전까지 candidate로 유지한다. 원격 DB·배포·push는 수행하지 않았다.

## -23. 2026-07-21 — LOCALDATA 공공 인허가 후보 확장 (코드 완료, 운영 반영 대기)

- 경주시 일반·휴게음식점(`07_24_04_P`, `07_24_05_P`) baseline CSV/delta OpenAPI CLI를 추가했다.
  기본 dry-run, 7일 중첩 조회, UTF-8/CP949/EUC-KR, 필드 변형, EPSG:5174 우선·역사
  EPSG:2097 모호성 격리, 서비스 경계, 업태 제외, 3단계 중복 규칙을 구현했다.
- `facility_source_refs`와 service-role 전용 원자적 RPC를 추가했다. LOCALDATA 폐업·휴업 근거가
  TourAPI 재표출보다 우선하며, 기존 TourAPI 상세 필드는 덮지 않는다. 고정 음식점은 실내 근거,
  capacity는 `synthetic_type_default`, 영업시간 없음은 `{}`로 보존한다. SPOT 산식·정렬은 미변경.
- 추천/시설 API에 Optional `place_data_source`, `data_updated_at`을 연결하고 추천 카드·상세에
  공공 인허가 기준일을 혼잡 근거와 분리해 4로케일로 표시한다. Kakao 적재 스크립트의 `--apply`와
  DB INSERT를 제거했다. 일일 workflow에는 독립 LOCALDATA delta 단계를 추가했으며 최초 또는 7일
  초과 공백이면 baseline을 요구한다.
- 로컬 검증: API pytest **655 passed**, ruff, web lint 0 errors(기존 187 warnings), typecheck,
  unit(i18n 638키), build 32 pages, Playwright 390×844/4로케일 **5/5**, 결정적 스키마 재생성과
  `git diff --check` 통과.
- **운영 반영 대기**: 원본 전체 CSV가 `scratch`에 없어 baseline dry-run 보고서를 만들지 못했다.
  두 CSV 확보 → 공식 황리단길 검증점 좌표 오차 보고 → baseline dry-run 검토 → 별도 승인 후
  마이그레이션/baseline apply → 인증 live 12시나리오 순으로 진행한다. 원격 DB·push는 수행하지 않았다.

## -22. 2026-07-19 — 추천 품질 골든 게이트 + 현장 폐루프 + Playwright

### 2026-07-20 후속 완료

- 음식점·카페는 장소 유형 자체를 실내 자격 근거로 사용하되 `indoor=false` 또는
  `indoor_verified=false`가 있으면 제외하도록 서버·클라이언트·품질 CLI 규칙을 통일했다
  (`6b8a32e`). 문화시설·관광지는 기존대로 명시적 true가 있어야 실내 후보가 된다.
- `/main` 한국어 음성 앱 제어 v1을 추가했다. 카테고리 변경, 실내/우천 모드, 도보 5·10·20분,
  대기 보드 이동만 구조화 명령으로 허용하며 구버전 요청은 `app_context`가 없으면 명령을 활성화하지
  않는다. 후보 0건은 필터·카드를 유지하고 `voice_tool_executed`에는 명령명·상태·정규화 값만
  기록한다. SPOT 산식·가중치·정렬은 변경하지 않았다(`4443404`, `f553657`).
- 음성 명령 Playwright를 추가해 카페 전환, 후보 없는 문화시설 전환의 기존 카드 유지, 대기 보드
  이동을 390×844에서 검증했다(`6bb2bfd`). 최종 평가일 **2026-07-20**, 골든 시나리오 **12개**,
  인증 라이브 하드 실패 **0건**. 로컬 게이트는 API pytest **641 passed**, ruff, 웹 lint **0 errors**
  (기존 warning 187), typecheck/unit/build 32 pages, Playwright **15/15**, 스키마 파리티와
  `git diff --check` 통과.
- 일일 TourAPI showflag 동기화가 공식 임시휴관 중인 시설도 `showflag=1`이면 즉시 재활성화하는 공백을
  수정했다(`07bc7c8`). `features.temporarily_inactive_until` 종료일까지 복구를 보류하고 다음 날부터
  정상 복구한다. 날짜 판정은 CI 서버의 UTC가 아니라 KST 달력일을 사용해 재개관일 오전 9시 지연을
  방지한다(`947a7d5`). 별도 승인 후 중앙도서관에 종료일 `2026-12-28`과 사유 표식을 원격 병합했으며
  적용 감사는 `scratch/library_temporary_closure_guard_apply.json`에만 저장했다. 반영 후 인증 라이브
  12개 시나리오는 하드 실패/경고 **0건**, 활성 장소 **103개**를 유지한다.
- culture 실내 근거 상태를 `미확인`과 `검증된 비실내`로 분리해 라이브 보고서에 기록한다
  (`8189c0d`). 공식 경주시 자료에 따라 교촌마을·황리단길 공예공방거리·최부자댁은 집합 전체가
  우천 대피 가능한 단일 실내 시설이 아니므로 별도 승인 후 원격 `features.indoor_verified=false`를
  병합 반영했다. 적용 감사는 `scratch/non_indoor_evidence_apply.json`에만 저장했다. 최종 인증 라이브
  평가는 활성 장소 **103개**, 12개 시나리오, 하드 실패 **0건**, 경고 **0건**, 실내 근거 미확인
  **0건**, 검증 비실내 **3건**이다.
- 추가 공식 근거 감사 후 별도 승인으로 신라고분정보센터에 `features.indoor_verified=true`,
  경주중앙도서관에 동일 표식과 `is_active=false`를 원격 반영하고 재조회 검증했다. 중앙도서관은 공식
  그린리모델링 공지에 따라 **2026-07-14~12-28 전체 휴관**이므로 **2026-12-29 재개관 확인 후
  `is_active=true` 복원 필요**. 적용 감사는 `scratch/indoor_evidence_followup_apply.json`에만 저장했다.
  인증 라이브 재평가는 활성 장소 **103개**, 12개 시나리오, 하드 실패 **0건**, 경고 **0건**이며
  실내 근거 미확인 culture는 3곳(교촌마을·황리단길 공예공방거리·최부자댁)만 남았다. 이 3곳은
  야외/복합 장소라 집합 전체를 우천 대피 가능한 실내 후보로 표식하지 않았다.
- `ingest.yml`이 `if:`에서 `secrets.*`를 직접 참조해 GitHub가 잡 생성 전 구성 실패시키던 기존 문제를
  job env 가드로 수정했다(`dc96f14`). GitHub 등록명이 `.github/workflows/ingest.yml`에서
  `TourAPI Ingest`로 복구됐고 active 상태이며, 후속 CI 네 잡(API/web/schema/390px E2E) 모두 성공했다
  (run `29724521775`).
- 별도 승인 후 공식 시설 페이지 근거가 있는 국립경주박물관·경주예술의전당 2곳의 원격
  `features.indoor_verified=true`를 기존 JSON 보존 병합으로 반영하고 즉시 재조회 검증했다. 적용 감사는
  `scratch/indoor_evidence_apply.json`에만 저장했다. 인증 라이브 재평가는 활성 장소 **104개**,
  12개 시나리오, 하드 실패 **0건**이며 실내 근거 미확인 culture는 7곳에서 5곳으로 감소했다.
  실내 시나리오의 빈 결과 경고 2건은 평가일이 월요일이고 두 검증 시설 모두 확정 월요 휴무여서
  휴무 필터가 정상 작동한 결과다. 나머지 5곳은 공식 근거 확보 전까지 검증 표식을 보류한다.
- Supabase 익명 세션을 메모리에서만 발급해 배포 추천 API 인증 라이브 스모크를 완료했다. 활성 장소
  **104개**, 12개 시나리오, 하드 실패 **0건**. 토큰·사용자 ID는 보고서에 기록하지 않았고 결과는
  `scratch/recommendation_quality_live_authenticated.json`에만 저장했다. 라이브 CLI는 이제 유형,
  도보 상한, 확정 휴무, 검증 접근성, 실내 자격, 혼잡 근거, SPOT 동점 정렬을 실제 응답에서 검사하며
  인증 없이 실행하면 성공으로 오인하지 않고 실패한다.
- Playwright 상세 흐름 3개 추가: 고정 SPOT 순위→비교 설명 실패 폴백→길안내 상태 저장,
  도착→만족도→완료 화면 유지→쿠폰함 CTA, 재추천 0건→기존 여정 유지. 기존 4로케일/외부
  길안내와 합쳐 Chromium 390×844 **8/8 통과**. CI는 서버를 별도 기동·준비 확인한 뒤 테스트해
  Windows의 Playwright 자식 서버 종료 지연과 무관하게 동작한다.
- 원격 `main@a97c1e0` CI 확인: e2e/API/web/schema 네 잡 모두 성공(run `29720309139`).
  후속으로 SOLAR on/timeout/disabled의 추천 카드 이름·순서 동일성과 ko/en/ja/zh 실제 추천 화면의
  3개 순위 카드·390px 가로 오버플로를 추가해 로컬 Chromium **13/13 통과**. 화면 전환 중 폭을
  즉시 샘플링하지 않고 안정 상태까지 poll해 애니메이션 타이밍 플레이크를 제거했다.
- 원격 `main@411f094` CI도 네 잡 모두 성공(run `29720645883`). 이후 골든 현장 문구 4종을
  결정적 조건 정규화로 연결: 돼지고기→restaurant, 조용한 카페→cafe, 비가 와서 실내→indoor,
  너무 멀어서 가까운 곳→도보 10분 상한. 모호한 `near`는 후보 자격에만 적용하고 SPOT 점수에는
  개입하지 않는다. 방문 E2E는 혼잡도 `한산` 제보 payload까지 검증한다.
- 4로케일 병렬 E2E가 음성 오브의 `animate-ping` 도중 7~10px 문서 폭 증가를 포착했다. 오브 펄스를
  원형 버튼 내부로 클리핑하고 페이지 x축도 paint clip 처리해 수정; Chromium 13/13을 연속 2회 통과.
  최종 게이트: API pytest **624 passed**, ruff, web lint 0 errors/typecheck/unit/build 32 pages,
  스키마 파리티와 `git diff --check` 통과.
- 라이브 데이터 후속 감사(적용 전): culture 7곳 중 실내 근거가 채워진 곳이 0곳이라 `첨성대 실내 문화`와
  `비가 와서 실내`가 빈 결과였다. 라이브 보고서는 이를 하드 실패와 분리한 경고 2건 및 7개 시설 ID
  데이터 공백으로 기록한다. 공식 시설 페이지가 확인된 국립경주박물관·경주예술의전당 2곳만
  `scratch/indoor_evidence_dry_run.json`에 `indoor_verified=true` 제안으로 작성했다. 이후 별도 승인을 받아
  위 2026-07-20 후속 완료 항목대로 원격 반영했다.
- 운영시간 파서는 시드 `weekday/weekend`와 영문 휴무 요일(`monday` 등)을 지원한다. TourAPI `open`
  폴백과 도착 시점 `closing_soon` 규칙은 유지한다.

- 추천 품질 CLI `apps/api/scripts/recommendation_quality.py` 추가(`fixture/live`, `--base-url`,
  `--output`, 인증 라이브용 `--bearer/--user-id`). 공개 관광 거점과 고정 시각을 쓰는 12개 JSON
  시나리오에서 실제 SPOT 함수·도보 상한·영업시간·유형·실내·검증 접근성·방문 제외를 검증한다.
  평가일 2026-07-19, fixture 12개, 하드 실패 **0건**. 커밋 `b73efa4`.
- 무인증 라이브 스모크는 배포 `/api/v1/infrastructures`에서 활성 장소 **104개**를 확인해
  `scratch/recommendation_quality_live.json`에 저장(비커밋). 추천 상세은 JWT 소유권 계약 때문에
  토큰 없이 비워 두었으며, 인증 라이브 실행은 `--bearer/--user-id`를 함께 전달해야 한다.
- 방문 만족도 뒤 완료 화면과 `내 쿠폰함` CTA를 유지하고 완료 닫기가 여정을 복원하지 않게 분리.
  재추천 0건이면 기존 여정을 유지하며 안내하고, 재추천·길안내 재개에 `navigation_started`, 설명
  요청 예외에 `recommendation_explained(llm_failed)`를 기록한다. 원문 분석 필드는 추가하지 않았다.
- Chromium Playwright/CI 도입: 390×844, ko/en/ja/zh 가로 오버플로, 고정 여정과 Kakao 외부 이동
  스텁을 검증한다. 로컬 assertion 5/5 통과(Windows 개발 서버 종료 지연은 direct Next 실행으로 보정),
  커밋 `80c0b6e`.
- 검증: API pytest **620 passed**, ruff 통과; web lint 0 errors(기존 warning 178), typecheck,
  단위 테스트(음성 29/29+i18n 636키+travel context), build 32 pages 통과; 스키마 패리티와
  `git diff --check` 통과. SPOT 가중치·산식·정렬은 변경하지 않았다.

## -20. 2026-07-18 — Upstage Solar 확장 기획 확정 (신규 5종) + Kakao 키 사람 작업 완료

- §-19 의 **사람 작업(P0) 완료**: Vercel `NEXT_PUBLIC_KAKAO_MAPS_APP_KEY` JavaScript 키 교체 +
  Kakao Web 도메인 등록 완료(PM 직접 수행). SDK 401 해소 전제 충족.
- **Solar 신규 활용 기획 확정** — 정본: [`SOLAR_LLM_EXPANSION.md`](./SOLAR_LLM_EXPANSION.md).
  방법론은 Codex A안(8후보) ∥ Fable 멀티에이전트 B안(5렌즈 29건→18후보→적대 검증→누락 비평,
  에이전트 30) 병렬 발산+합성. PM 확정: **P0 2종(자연어 선호 백스톱·관제 오늘의 브리핑) +
  P1 3종(검색 0건 재작성·축제 다국어 요약·머천트 실행 브리핑) 구현, 데모 대본은 현행 유지**.
- 검증 핵심 발견: ① `/preferences/parse` 의 `nlAppliedAi` 프런트 분기는 백엔드
  `is_fallback=True` 고정으로 도달 불가한 죽은 코드(P0-1 이 부활시킴) ② 심사 임팩트 변별점은
  데모 대본 노출 여부(머천트·안전·문의·실험실은 대본 grep 0건) ③ 신규 지점은 JUDGE_QA "사전
  배치+캐시" 서사와 정합해야 함(요청 경로 LLM 블로킹 금지). 금지 구역 7종 양안 일치(문서 §4).
- **PM 작업분 커밋**: OptimizationLoader(course/waiting 로딩 최적화 안내 카드 + optimization.* 4로케일
  키) — 게이트(lint 0·tsc·build 32p·음성 29/29) 확인 후 P0 구현 착수 전 선커밋(i18n 한 줄 JSON 이
  P0-1 신규 키와 섞이는 것 방지). `ingest_kakao_places.py`+테스트는 미완 판단으로 미커밋 유지.

### P0 2종 구현 완료 (`7c433d7` P0-1 · `8d342df` P0-2)

- **P0-1 자연어 선호 백스톱**: 키워드 전량 미스일 때만 Solar → `_coerce` 화이트리스트 재검증 →
  기존 `build_preference_vector()` 전용(벡터 직접 출력 무시). LLM 실기여 시 `is_fallback=False` 로
  죽어 있던 `nlAppliedAi` 분기 부활. 요약은 백엔드 summary(하위 호환 유지) 대신 구조화 코드를
  프런트 t() 조립(4로케일 신규 10키). Codex 감사 전 항목 통과.
- **P0-2 관제 브리핑**: Codex 적대 감사 2회가 게이트를 두 번 뚫었다 — ①1차: 자유 문장 숫자
  부분집합 검사는 한글 수사·콤마·부호·필드 바꿔치기로 우회 실증 → **플레이스홀더 치환 설계**
  전환(LLM 은 `{avg}` 류 토큰만, 숫자는 유니코드 N* 전 카테고리 거부, 치환은 서버) ②2차: 의미
  오배치("{anomalies}의 재배치")·원문자 ①·비정량 수량어("여러 건")·추세어 빈틈(웃돌/기록적) →
  토큰 직전 문맥 지표 키워드 게이트 + 목록 확장 + 실패 캐시 TTL 60s 분리. **잔존 리스크(정직)**:
  문맥 게이트는 한국어 표현 변형상 완전 방어가 아님 — 내부 admin 화면 + KPI 타일 병기로 수용,
  완전 방어인 '서버 고정 템플릿 선택'은 LLM 실질 소멸이라 기각(기획 문서 P0-2 에 명시).
- 게이트: pytest **477 passed**(적대 회귀 14종 포함) · ruff · lint 0 · tsc · 29/29 · build ·
  스키마 패리티 · i18n 패리티 0 missing. 오케스트레이션: 구현 Fable 에이전트 2(파일 소유권 분리)
  + Codex 적대 감사 2회(P0-2 재설계 유발) — 감사가 게이트로 못 잡는 결함을 잡는 패턴 재확인.
- 🟢 브라우저 검증(사람): ① /explore/recommend 온보딩 자유문장("조용하고 사람 적은 데") →
  'AI가 선호를 반영했어요' 토스트 + 디버그 배지 '선호 분석: Solar 응답' ② /admin/dashboard 상단
  '오늘의 브리핑' 카드(hasLogs 충족 시) — KPI 타일 수치와 브리핑 문장 수치 일치 확인.
- ⚠️ 프로덕션 발현 전제: Render `UPSTAGE_API_KEY` 등록(§-14 사람 작업, 미등록 시 두 기능 모두
  조용히 비활성 — 무해).
## -21. 2026-07-18 — 혼잡 근거 전수 감사 + 신뢰성 명세 초안 + 장소 밀도 이슈

### §-20 RESUME 실행 — 「추천 근거 신뢰성 개선 명세」 초안 완료 (PM 검토 대기)

- 혼잡 데이터 생산→전달→표시 전 경로 전수 감사 완료. 핵심: **지도 경로는 이미 정직**
  (로그 없으면 null → 회색 마커·`card.noData`·`source`/`is_stale`/`anchored` 완비),
  **추천 경로만 비정직** — `recommendations.py:257,429`의 `.get(id, 0.0)` 폴백이
  `current_count=0`(잔여석 전체)과 `reason_service.py:67,74`의 "혼잡도 0%, 여유가 있습니다"로
  흘러 실측처럼 노출. `RecommendItem`에 혼잡 출처 필드 자체가 없음. SPOT 랭킹은 0.0을 쓰지
  않고 `predict_congestion`을 쓰므로(`score.py:83-88`) **점수는 오염되지 않음 — 표시만 문제**.
- 명세 초안: **`docs/archive/CONGESTION_TRUST_SPEC.md`** — 3단계(`measured`/`predicted`/`none`) 근거
  모델, API 필드 신설, 사유 문구 규칙, UI 표(수정 대상 file:line 전부 포함), 테스트·완료 조건,
  PM 결정 요청 4건(D-1~D-4). 미학습 모델의 0.5 폴백을 "AI 예측"으로 팔지 않는 규칙 포함.
  대본 충돌 확인 완료: "혼잡도 0%"는 `DEMO_SCENARIO.md`·`JUDGE_QA.md`에 미등장 — 교정 안전.

### PM 제기 — 황리단길 마커 밀도 문제 (2026-07-18)

- PM 관찰: 카카오맵 대비 마커가 드문드문함. 원인은 버그가 아니라 **TourAPI 등록 밀도**
  (§-16 실측: 반경 4km에도 108곳). 대응 A안(Kakao Local FD6/CE7 보강 적재, 표시 전용→추천
  편입 2단계) 권장, 단 **신뢰성 명세가 선행 조건**(신규 장소 전부 로그 0건). 상세는 명세 §8.

### 환경·P0 확인 결과

- 재시작 후 재확인 완료: `py -3.11` = 3.11.9, ruff 0.15.22. §-20의 `search.py`/`test_search.py`
  줄바꿈 의사변경은 내용 diff 없음 확인 — 사용자 변경 아님.
- 🔴 **사람 작업(P0 신규): `apps/api/.env` 소실** — 이 저장소 사본(`Desktop/NEXTSPOT`)에는
  `.env.example`만 존재하고 AGENTS.md의 옛 경로(`Desktop/nextspot/NextSpot`)는 더 이상 없음.
  저장소 이동 시 `.env`가 따라오지 않은 것으로 추정. fail-fast 4종(`SUPABASE_URL`
  `SUPABASE_ANON_KEY` `JWT_SECRET` `ADMIN_API_TOKEN`) + `KAKAO_REST_API_KEY` `GEMINI_API_KEY`
  복원 전까지 로컬 백엔드 구동·원격 DB 조회 불가. (AGENTS.md 경로 문구도 갱신 필요)
- P0 원격 검증 한계: 프로덕션 정적 HTML에서는 Kakao SDK 키 확인 불가, `gh` CLI 미설치로
  Actions 상태 확인 불가. Vercel JavaScript 키 교체·Web 도메인 등록은 여전히 사람 확인 필요.

### PM 결정 + Phase 1 구현 완료 (같은 날 후속)

- PM 결정 4건 확정: D-1 신규 키 "혼잡 정보 준비 중" / D-2 Phase 1 점수 입력 불변 /
  D-3 데모 라벨 표시 / D-4 Kakao 확충 병행 기획. 상세는 `CONGESTION_TRUST_SPEC.md` §9.
- **Phase 1 구현 완료**: 서버 — `RecommendItem`에 `congestion_level/source/log_source/is_stale/
  timestamp` 신설, `fetch_congestion_map` 이 로그 info dict 반환(0.0 합성 제거),
  `resolve_congestion_evidence`(measured/predicted/none 판정 — 미학습 0.5 폴백은 none),
  `predict_congestion_detailed` 신설(래퍼 `predict_congestion` 동작 불변), reason 3단계 문구
  (predicted="예상 혼잡도 N% (AI 예측)", none=혼잡 문구 생략). 이후 -26에서 정성 제보의
  `current_count` 합성을 외부 노출에서 제거하고 실제 계수형 소스만 인원·잔여석을 표시하도록 강화했다.
  프런트 — explore/recommend 3단계 배지·원본 중립 헤드라인, RecommendationCard D-1/D-3 라벨,
  bookmark `unknown` 상태(null→'한산' 저장 버그 수정), 음성 후보 congestion null 전송,
  i18n 4로케일 4키 추가. **주의(구현 중 정정)**: `courses.py:153` 기준선은 표시가 아니라 점수
  입력이라 Phase 1 에서 제외(D-2 와 함께 Phase 2) — 명세 §3-2 에 정정 기록.
- 검증: api pytest 455 통과·ruff 클린 / web lint 0 err·typecheck·test 29/29·build 통과 / 파리티 클린.
- **D-4 병행 기획 완료**: `docs/archive/KAKAO_LOCAL_EXPANSION.md` — 조사 결과 Kakao Local 결과의 자체 DB
  영속 저장은 약관상 금지(데브톡 공식 답변) → 기본안을 A-2(준수형: kakao_place_id+url 만 인덱싱,
  표시 데이터는 실시간 프록시)로 재설계. 기존 좌표 정합의 features 저장도 같은 정책 확인 범위(R-2).
  사람 확인: 2026 공모전 요강의 보조 데이터 허용 여부, 데브톡 캐시 TTL 문의.
- `.env`는 사용자가 복원 완료(키 14종 확인). node_modules·pip 의존성도 재설치 완료(이동 여파).

### 화장실 검색 1건 버그 수정 (PM 신고, 같은 날)

- 원인 실측: Kakao 키워드 `공중화장실`은 황리단길 3km 에서 **1건, 그마저 월정교(문화유적) 오탐**.
  카카오는 화장실을 `화장실` 명칭 + `가정,생활 > 화장실` 카테고리로 등록한다(실측 12건+).
- 수정(`restroom_service.py`): 키워드 `화장실` + 카테고리 필터(문화유적류 오탐 차단) +
  최대 3페이지 수집(is_end 조기 종료)·id 중복 제거. 라이브 재검증 1건→12건. 테스트 6건 추가.

### 음성 '삼겹살→화덕피자' 오탐 수정 (PM 신고, 같은 날)

- 원인 실측: `_FOOD_QUERY_ALIASES` 확장 토큰 `고기`가 반월성화덕피자의 TourAPI 대표메뉴
  **"반월성 불고기"**(피자 이름)에 부분문자열 매칭(`고기`⊂`불고기`). cuisine_tags=None 이라
  분류 게이트도 미작동. 수정: 우산 토큰(`고기`·`육류`)은 자유 텍스트(name/menu) 금지,
  분류 태그(cuisine/category)에만 매칭(`_TAG_ONLY_TOKENS`, embedding_service.py). 테스트 3건 추가.
- DB 실측 참고: 식당 43곳 중 삼겹살 전문점 0(갈비·숯불구이 계열 8곳) — '삼겹살' 발화는 이제
  구이 계열 매칭 또는 정직한 0건 응답. 근본 해소는 장소 밀도 확충(KAKAO_LOCAL_EXPANSION) 몫.
- 운영 방식: 이 수정부터 진단(Fable)→구현·검증(서브에이전트) 분업 적용(PM 지시 — AI_OPS 관례).

### 음성 filter 에 Solar 최종 선택권 부여 (PM "Solar가 이거밖에 안돼?" 후속)

- 구조 원인: Solar 는 후보 name/cuisine/menu 를 프롬프트로 받으면서도 `_llm_interpret` 가
  `match_ids: []` 고정 — 선택 질문 자체를 받지 않았고, 최종 선택은 로컬 부분문자열 매처 몫이었다.
- 개선: 기존 filter LLM 호출(추가 비용 0)에 `match_names` 스키마 추가 — Solar 가 cuisine·menu
  근거로 "실제로 파는 곳"만 선택(글자 겹침 매칭 금지 지시, '불고기 피자' 사고 사례 명시).
  라우터는 `llm_status=="llm"` 턴에서 Solar 선택을 정본으로(로컬 매처와 교집합 우선, 비면 Solar
  단독, Solar 빈 배열=정직한 0건 — 로컬 매처 폴백 없음). LLM 미개입/실패 턴은 기존 동작.
- 라이브 검증(실 Upstage): "삼겹살 먹고싶다" + 반월성화덕피자(메뉴 반월성 불고기)·숯불갈비·칼국수
  후보 → Solar match 0건(피자 거부, 갈비도 삼겹살 미판매라 거부) → "확인된 후보 없음" 정직 응답.
  pytest 468 통과(신규 6)·ruff 클린. 참고: DB에 삼겹살 전문점 0곳 — 진짜 해소는 밀도 확충 몫.

### 음성 유사 대안 제안 2턴 흐름 (PM 요구 — "갈비집은 있는데 추천해드릴까요?")

- Solar 스키마에 `similar_names` 추가(정확 매치 0건일 때만, 같은 계열·cuisine/menu 근거,
  전혀 다른 음식 금지) → `similar_ids` 화이트리스트 검증(`_coerce`, 비-filter/match 존재 시 강제 []).
- 라우터: match 0건 + similar 존재 → `VoiceTurnResponse.suggestion_id` + 서버 템플릿 spoken
  ("…후보가 없어요. 대신 비슷한 곳으로 {이름}이/가 있어요. 안내해드릴까요?" — 받침 기반 조사 확정,
  LLM spoken 미사용 원칙(P1-1) 유지). 프런트 `useVoiceAssistant`에 pendingSuggestion(1턴 한정):
  다음 턴 accept("네/좋아") → 제안 후보 select, reject/기타 → 소멸.
- 라이브 검증(실 Upstage): "삼겹살 먹고싶다" → match 0건 + suggestion=숯불갈비집,
  "…대신 비슷한 곳으로 퇴근길숯불갈비가 있어요. 안내해드릴까요?" 정상. pytest 474·web 4종 게이트 통과.

### Solar 자율권 기획 확정 + 1번(태깅 배치) 구현·적용 완료

- 기획 정본 **`docs/archive/SOLAR_AUTONOMY_PLAN.md`** 신설(PM 지시 — 세션 재시작에도 인수인계).
  대원칙: "Solar는 심사위원이 아니라 통역사" — 적격 판정·설명은 Solar, **랭킹은 SPOT 독점**
  (공모전 방어력·재배치 목적함수·재현성). 5안 우선순위: ①태깅 ②tool-calling ③사유 사실선택
  ④다턴 슬롯필링 ⑤거절 이해. ①은 완료, 다음은 ②.
- ①구현: `apps/api/scripts/tag_cuisines.py` — Solar가 상호+공식메뉴 근거로
  `features.cuisine_tags`·`category` 결손 보충. `_INTENT_CATEGORIES` 화이트리스트 게이트 +
  **상호 조각 태그 차단**(1차 dry-run 실측 '소소밀밀 서악점'→[소소밀밀,서악점] 오태깅 → 게이트
  추가) + dry-run 기본 + `tagging_source` 출처 기록 + fill-missing only. 음성 후보에 `category`
  전달(VoiceCandidate 필드 + main/page.tsx payload) — **분류 게이트 소생**.
- 원격 적용 결과(3패스, 사전 백업 스크래치패드 features_backup_pre_tagging.json):
  **restaurant/cafe 64곳 중 59곳 태깅**(5곳은 메뉴 근거 없어 정직 skip — 십원빵 등).
  반월성화덕피자=양식(고깃집 게이트가 구조적으로 차단), 퇴근길숯불갈비=갈비집, 기존 키 무손실 검증.
- 게이트: api pytest 499 통과·ruff 클린 / web 4종 통과.

### RESUME

다음 후보: ① Phase 2(원본·코스 혼잡 기준선 predicted 대체 — score 영향 검토 필수, 신중 구역),
② KAKAO_LOCAL_EXPANSION 의 사람 확인 2건 후 구현 착수 판단, ③ P1 추천 품질 스냅샷 평가(§-20 3번).
프로덕션 Kakao SDK 키 교체 여부는 여전히 사람 확인 필요.

## -20. 2026-07-18 — 개발환경 복구 + 다음 사이클 기획 체크포인트

### 재시작 전 상태

- Python **3.11.9**를 winget(`Python.Python.3.11`)으로 시스템 설치했다.
- Python 3.11 환경에 Ruff **0.15.22**를 설치했다. 설치 직후 열린 기존 셸에서는 `py -3.11`의
  런처 캐시가 갱신되지 않았지만 직접 경로
  `C:\Users\hennr\AppData\Local\Programs\Python\Python311\python.exe`로 두 버전을 확인했다.
  **컴퓨터 재시작 후** `py -3.11 --version`과 `py -3.11 -m ruff --version`을 먼저 재확인한다.
- 잠시 시도했던 `search.py` XFF 레이트리밋 수정과 테스트는 모두 되돌렸다. 실제 코드 diff는 없다.
  apply_patch의 줄바꿈 변환 때문에 두 파일이 `git status`에서 수정으로 보일 수 있으나 `git diff`는 비어
  있었다. 재시작 후 상태를 다시 확인하고 내용 차이가 없으면 사용자 변경으로 취급하지 않는다.

### PM 결정 — 지금은 보안 부채 구현보다 기획 우선

다음 개발 사이클은 아래 순서로 기획한다. 구식 `NEXTSPOT_PIVOT.md` 체크박스를 그대로 실행하지 말고,
이 섹션과 최신 인계 섹션을 정본으로 삼는다.

1. **P0 배포 기반 정상화**: Kakao JavaScript 키·Web 도메인·Vercel 재배포를 최우선으로 확인하고,
   Render의 Upstage/KMA 환경변수와 GitHub Actions Kakao REST 키를 점검한다. 프로덕션 지도·음성·날씨·
   TourAPI 일배치 스모크 테스트까지 완료 조건으로 둔다.
2. **P1 추천 데이터 정직성 명세**: 혼잡 정보를 `실측 혼잡 / AI 예측 / 정보 준비 중`으로 구분하는
   데이터 모델·API 근거 필드·카드·지도·음성·코스 표시 규칙을 하나의 명세로 만든다. 카드 일부에는 이미
   `데이터 없음` 처리가 있으므로 중복 구현 전에 전체 소비 경로를 감사한다.
3. **P1 105개 장소 추천 품질 평가**: 대표 출발 좌표와 의도(돼지고기·조용한 카페·비 오는 날 실내 등)의
   상위 5 결과를 스냅샷으로 검증한다. 관련 없는 후보·휴무·도보권 밖·좌표 오류를 실패 사례로 모으고,
   SPOT 산식 변경 전에 후보 생성과 데이터 품질을 먼저 개선한다.
4. **P1 실증 자료 확보**: 추천 노출→수락→방문 의도→쿠폰 발급 폐루프를 검증하고 관리자 지표의 표본
   부족을 정직하게 표시한다. 합성/데모와 실측 라벨을 재점검한 뒤 `DEMO_SCENARIO.md`·`JUDGE_QA.md`를
   실제 결과에 맞춘다.
5. **P2 후보**: 다국어 STT/TTS, 추천 API 실패와 정상 0건 분리, admin 익명 세션 방지, TourAPI client
   lifespan 정리. 경주시 교통데이터와 Tmap 도보 경로는 API 가용성·쿼터·심사 가치 조사 후 결정한다.

### RESUME

재시작 후 첫 작업은 코드를 수정하는 것이 아니라 **「추천 근거 신뢰성 개선 명세」**를 작성하는 것이다.
실측/AI 예측/정보 없음의 서버 근거, UI 표시, 음성 문구, 실패 폴백, 테스트·데모 완료 조건을 확정하고
PM 검토를 받은 뒤 구현 범위를 정한다. 동시에 P0 사람 작업 중 실제 완료/미완료 상태를 짧게 확인한다.

## -19. 2026-07-17 — Kakao 좌표 72곳 적용 + 모바일 지도 우선 UI + Upstage 선호 우선 해석

- Kakao 로컬 API 활성화 후 TourAPI 시설 89곳 전수감사: **72곳 유일 매칭 적용, 17곳 애매하여 보류**.
  원 TourAPI 좌표는 `features.tourapi_coordinates`, 근거는 `coordinate_source=kakao`와 place id/url로 보존.
  내물왕릉은 807m 교정되어 Kakao 교동 14 핀(`35.8325584, 129.2173047`)과 일치하며 석하한정식·
  금산재 칼국수도 적용 후 원격 재검증 완료.
- 모바일 `/main` 상단은 검색+카테고리+`필터·편의`만 유지. 세부 음식·히트맵·배리어프리·주차·대기·
  축제·화장실을 바텀시트로 이동해 390×844 실측 상단 점유를 약 300px→190px로 축소. 데스크톱 유지.
- 음성 선호 발화는 키워드가 잡혀도 Upstage가 우선 구조화하고 실제 후보의 업종·TourAPI 공식메뉴와
  대조한다. 단순 수락/다음/중지는 결정적 규칙 유지. 매칭 0건이면 무관한 다음 식당으로 넘기지 않고
  현재 카드를 유지한다. `돼지고기 먹고 싶어` 실제 Upstage 응답 `llm_status=llm` 확인.
- **사람 작업(P0)**: Vercel의 `NEXT_PUBLIC_KAKAO_MAPS_APP_KEY`는 현재 SDK 요청이 401. REST 키가 아닌
  같은 Kakao 앱의 **JavaScript 키**로 교체 후 재배포하고 Web 도메인에
  `https://nextspot-nu.vercel.app`, `http://localhost:3000` 등록.

## -18. 2026-07-17 — 날씨 맞춤 추천 UI + Kakao 좌표 전수감사 안전장치

- 날씨를 필터 행 뒤의 작은 칩에서 검색창 바로 아래 상시 카드로 이동. 현재 기온·기상 위험을 즉시
  노출하고 펼침 시 향후 6시간 예보와 기상청 기준 시각을 표시한다(ko/en/ja/zh 동시 반영).
- 악천후일 때 사용자가 `날씨 맞춤 추천`을 명시적으로 켤 수 있다. 문화시설로 전환하고 명확한 실내
  유형(문화시설·카페·음식점)을 우선하되 기존 SPOT 점수는 변경하지 않으며 카드에 기상 조정 근거를 표시한다.
- 좌표 교정은 기존 좌표 반경 2km 검색뿐 아니라 `경주 + 장소명` 전역 검색을 병행한다. 경주시 밖은
  거절하고, 같은 근거 점수의 복수 후보는 변경하지 않는 fail-closed 정책이다.
- `reconcile_kakao_coordinates.py`는 기본 dry-run으로 바꾸고 JSON 감사 보고서를 남긴다. 실제 DB 반영은
  `--apply`를 명시해야 한다. 로컬 `KAKAO_REST_API_KEY` 값이 비어 있어 105곳 전수 실행은 아직 미실행.

## -17. 2026-07-17 — Gemini 선택적 읽기 전용 교차 검토 도입

- `apps/api/.env`의 `GEMINI_API_KEY` 설정을 확인했다(값은 출력·커밋하지 않음).
- `scripts/gemini_review.ps1` 추가: 프로세스 환경 또는 Git 제외 `.env`에서 키를 로드하고,
  Gemini CLI를 `--approval-mode plan`으로 고정해 파일 변경 없는 교차 검토만 수행한다.
- 상시 호출하지 않고 대규모 변경·데이터 신뢰성·다국어·이미지 검토 등 고위험 작업에 선택 적용한다.
  결과는 severity + file:line + 근거 형식으로 받고 Codex가 실제 코드·테스트로 재검증한다.

## -16. 2026-07-17 심야 — 장소 DB 확장 실행: 85→105곳 (황리단길 도보 회랑 3km)

PM 확정("황리단길에서 걸어서 갈 수 있는 주변까지만") 후 **원격 적재 실행 완료** — §-15 의
"적재 미실행" 문구는 이 섹션으로 대체된다.

### 실측 근거 → 3km 결정

반경별 TourAPI(12/14/39) dry-run 커브: 2.0km ≈ 69 · 2.5km 71 · **3.0km 87** · 4.0km 108.
병목은 반경이 아니라 **TourAPI 등록 밀도**다. 4km 증분은 도보권 밖 원거리 관광지뿐이라 제외.
3km 가 회랑(첨성대~동궁과월지~국립경주박물관) 전체를 덮고, 추천은 어차피 사용자 위치 기준
150m/1,500m 컷(`recommendations.py`)이라 "걸어서 갈 수 있는 것만 추천"은 코드가 보장한다.

### 실행 결과 (전부 원격 검증 완료)

- 목록 87/87 upsert(42P10 폴백 정상) + showflag 동기화 87건 · 상세 4콜/장소 전건 · 신규 순증
  **+20**(한적 관광지 10 — 왕릉·고분군·사지 계열, 카페 4, 식당 5, 문화 1) → **facilities 105행**.
- features 병합 수정(`ed690df`) 실증: 재적재 후 기존 번역 67곳 무손실 확인.
- 신규 20곳 번역: 기본→fill-missing→via-en 체인으로 **en 20/20 · ja 20/20 · zh 17/20**.
  전체 번역: **87곳 — en 87 · ja 87 · zh 86**(zh 1곳 한국어 폴백), 한글 잔존 **0**.
- 시드 중복 1쌍 해소: 시드 '동궁과 월지'(f3000000-…0003) **is_active=false**(삭제 아님, 복구 가능)
  — TourAPI 행(contentid 128526, 사진·번역 보유)만 노출. 신규 20곳은 시드 충돌 0(프로브 실측).
- 사전 백업: 적재 직전 85행 전체 덤프(스크래치패드 facilities_backup_pre_expansion.json, 세션 한정).

### 기획 이력 — Codex vs Claude 블라인드 A/B 1차(§-15 예고분 완료)

동일 브리프 병렬 기획 → Fable 합성. Codex 강점 = 운영 실행력(단계 게이트·배치 분할·쿼터 수치화·
회귀 리허설), Claude 강점 = 코드 근거 리스크 발굴(시드 중복·cron 반경 불일치·features 통째 교체
P0 는 실행 직전 Fable 검증에서 확정). 결론: 기획은 병렬 발산+합성이 기본값(AI_OPS 참고).

### 남은 리스크·백로그

- 🟠 **신규 20곳 혼잡 0.0 폴백 표시**: 로그 없는 시설을 추천 경로가 혼잡 0.0 으로 폴백해
  카드에 "여유 0%"처럼 보일 수 있다(기존 동작, 신규 유입으로 실노출 가능성 상승) —
  '혼잡 정보 준비중/AI 예측' 배지 후속 작업 필요.
- 42P10 폴백 직렬 UPDATE: 87행은 무해. 200행 이상 확장 시 전면 유니크 인덱스 마이그레이션 검토.
- 데모 회귀: 확장 후 데모 좌표 발화로 상위 5 추천·코스가 대본과 여전히 정합한지 브라우저 확인(사람).

## -15. 2026-07-17 밤 — 번역 한글 잔존 정화(57곳→0) + LLM 동작 디버그 인디케이터

### 번역 정화 (`9cfc377`) — §-14 배치의 "무해" 오판 정정

§-14 에서 "일부 고유명사 한글 잔존 무해"로 넘겼으나 PM 지적 후 전수 스캔 결과 **67곳 중 57곳
잔존**(문장 통째 미번역 다수) — 원인은 프롬프트의 '원문 괄호 병기' 허용. 조치:
① 한글 0자 지시 + 로케일별 표기 규칙(병기 금지) ② **한글 잔존 검증 게이트** — 잔존 검출 시
교정 재시도 1회, 최종 실패면 기존 오염 번역 **삭제(정화)** → 프런트 한국어 원문 폴백(정직).
LLM 자체 실패(타임아웃)와 구분해 후자는 보존 ③ `--fill-missing`(결손 로케일만 재시도, churn 0)
④ `--via-en`(en 번역을 소스로 우회 — zh 창작 상호명 잔존의 구조적 차단) ⑤ 종료 코드
0/2/1(전성공/부분실패/무갱신). Codex 감사 2회 전건 반영(P0: 정화 없인 배치 목적 미달성,
P1: 정규식 범위·성공 위장 종료코드, P2: 저장 후 카운터).

**최종 실측: 한글 잔존 0곳, en 67/67 · ja 67/67 · zh 66/67**(경주 쌈밥거리 1곳 zh 표기 불가
→ 한국어 폴백). zh 는 직번역 실패분을 en 경유로 회복(8/9) — 향후 DB 확장 시 신규 번역도
`--fill-missing --via-en` 패턴 재사용.

### LLM 동작 디버그 인디케이터 (`d388b09`) — PM 요청(개발 단계 가시성)

기능 사용 시마다 'AI(Solar) 실동작 vs 폴백'을 좌하단 토스트로 표시(4초 소멸):
- 백엔드 관찰 필드(동작 불변): 음성 `llm_status`(keyword/llm/llm_failed/gated/disabled),
  추천 항목 `reason_source`(llm/template, 캐시에 출처 저장), 실험실 `llm_status`
- 웹: `components/LlmDebugToast.tsx` + api-client 중앙 CustomEvent. 개인정보 0(상태 문자열만)
- **숨김 2법**: `LlmDebugToast.tsx` 상단 `LLM_DEBUG_DEFAULT=false` 전환(심사·공개 시, 사람 작업)
  또는 localStorage `nextspot_llm_debug='0'`(배포 없이 즉시)
- 디버그 문구는 개발용 도구라 한국어 하드코딩(4로케일 i18n 의도적 제외, 주석 명시)

게이트: pytest 429 · ruff · lint 0 에러 · tsc · 29/29 · build 32p · 스키마 파리티.
오케스트레이션: 구현 에이전트 2(백/프런트 병렬, 파일 소유권 분리) + Codex 적대 감사 2회.
참고: `225a521`(FestivalBanner 개행 표시·festival.* 4로케일 키)은 PM 직접 커밋(이 세션 산출물 아님).

### 사람 작업 (갱신)

- 🔴 **심사/공개 전**: `apps/web/components/LlmDebugToast.tsx` 의 `LLM_DEBUG_DEFAULT` → `false`.
- 🟢 브라우저 검증 추가: 기능 사용 시 좌하단 디버그 배지("🤖 Solar 응답"/"⚙️ 폴백" 등) 표시 확인,
  en/ja/zh 로케일 소개문에 한글 미노출 확인.

### TourAPI 일배치 features 보존 P0 수정 (2026-07-17 밤)

- `upsert_facilities`가 기존 행의 `features`를 통째로 교체해, 번역 배치가 쌓은
  `overview_i18n`과 Wikimedia `image_source` 등이 다음 cron에 사라질 수 있던 문제를 수정했다.
  쓰기 전 기존 `contentid, features`를 읽어 `{**기존, **신규}`로 병합하며, 기존 features 조회가
  실패하면 데이터 소실 방지를 위해 **fail-closed(0건 기록)** 한다. 신규 TourAPI 값은 기존 키보다 우선한다.
- 회귀 테스트 2건: 외부 축적 키 보존+신규 키 우선, 기존 features 조회 실패 시 쓰기 0건.
- 일배치도 확장 후보를 다시 상세화하도록 `--radius 3000`으로 맞췄다(원격 대량 적재 자체는 미실행).
- 검증: API pytest **431 passed**, Ruff 전체 clean.

### 날씨 + 인근 공중화장실 관광 편의 레이어 (2026-07-17 밤)

- **TourAPI에는 일반 지역 기상예보가 없음**을 공식 데이터 상품 기준으로 확인. 별도 기상청 단기예보
  `getVilageFcst`를 결합해 경주 황리단길의 현재 기온·강수확률을 메인 칩에 표시한다. 강수·폭염
  (33℃+)·한파(-5℃ 이하)·강풍(9m/s+)이면 `실내 추천` 신호를 함께 표시한다. 성공 30분/실패 5분
  캐시, 키 미설정·장애 시 `source=unavailable`로 칩만 숨는 무해 폴백.
- **공중화장실**은 현재 위치 3km 내 최대 15곳을 거리순 바텀시트로 제공하고 Kakao 장소 상세로
  연결한다. 행정안전부 전국 공중화장실 API는 2025-02부터 위경도 제공을 중단해 위치 기반 검색에
  직접 쓸 수 없으므로, 좌표는 기존 Kakao REST 앱 키의 장소검색을 사용한다. SPOT 추천 후보·점수와는
  분리된 편의 레이어라 추천 품질을 왜곡하지 않는다.
- 4로케일(ko/en/ja/zh) 동시 반영. 검증: API pytest **436 passed**, Ruff clean, 웹 lint 0 errors,
  typecheck, 음성 29/29, 정적 build 32페이지.
- **사람 작업**: 공공데이터포털에서 `기상청_단기예보 조회서비스(15084084)` 자동승인 활용신청 후
  Render `KMA_API_KEY` 등록. Render `KAKAO_REST_API_KEY`에도 Kakao 개발자 앱 REST API 키 등록.

### 장소 좌표 Kakao 정합화 (2026-07-17 밤)

- 사용자 신고(석하한정식·금산재 칼국수 등): TourAPI `mapx/mapy` 순서 오류는 아니나, 원본 좌표가
  Kakao의 실제 장소 핀과 어긋날 수 있음. 지도 UX의 좌표 정본을 Kakao로 확정했다.
- 이름 일치 + 도로명주소 일치 또는 150m 이내 근접 조건을 통과한 경우에만 Kakao 좌표로 교체한다.
  동점 후보가 모호하면 변경하지 않는 fail-closed 방식이다. 원래 좌표는
  `features.tourapi_coordinates`, 근거는 `coordinate_source=kakao`, `kakao_place_id/url`로 보존한다.
- `scripts/reconcile_kakao_coordinates.py`로 기존 contentid 시설을 일괄 교정하며, 이후 일배치도
  `KAKAO_REST_API_KEY`가 있으면 동일 교정을 upsert 전에 적용해 TourAPI 좌표로 되돌아가지 않는다.
- **사람 작업**: GitHub Actions Secrets에 `KAKAO_REST_API_KEY` 등록 후 TourAPI Ingest를 수동 실행.
  Render에만 등록된 시크릿은 GitHub Actions가 읽을 수 없다.

### 진행 중 — 장소 DB 확장 기획(PM 질문 "장소 부족, DB 끌어모을까?")

Codex vs Claude 블라인드 A/B 기획 진행(약속했던 방식 첫 적용). Codex A안 도착:
85→1차 150(도보권 100+)→최종 180~220 상한, 전역 570곳 일괄 비권고, 상세 호출 실측
4콜/장소(쿼터 재계산), 합성 capacity·무실측 혼잡 정직 라벨. Claude B안 대기 → 심판·종합 후
PM 확정받고 실행 예정(원격 대량 뮤테이션이므로 사전 확정 필수).

## -14. 2026-07-17 저녁 — LLM 도입(국산 Upstage Solar Pro 3) 4개 적용 지점 + 보안 하드닝

### 결정 근거 (PM 확정)

국산 LLM 우선(공모전 가점) + 비용 최소화 → **Upstage solar-pro3** (가입 $10 크레딧,
$0.15/$0.60 per MTok, 실측 지연 0.8~1.1초). solar-mini 는 JSON 신뢰성 미달로 기각.
2026 관광데이터 공모전 규정 직접 확인: 외부 AI API 제한 없음(TourAPI 필수 활용 조건은 별도 충족 중).
1차·최종 심사 10월, 시상 11월.

### 구현 (`1769f64` 어댑터+음성, `af01b4a` 적용 3종+하드닝)

**설계 원칙 = 무해 폴백**: `UPSTAGE_API_KEY` 미설정 → 전 기능 자동 비활성(네트워크 0),
어떤 실패(타임아웃/HTTP/파싱)도 None → 기존 결정적 경로 그대로. LLM 장애가 기능 장애로 승격되지 않는다.

| 적용 지점 | 파일 | 동작 |
|---|---|---|
| ① 음성 자유발화 | `voice_intent_service.py` | 키워드 분류기 **주 경로** 유지, `unknown`+후보 존재+레이트리밋 통과 시에만 LLM. 출력은 `_coerce` 재검증(action enum·후보 id 화이트리스트) |
| ② 실험실 자유텍스트 | `routers/lab.py` | `POST /lab/{id}/reason/classify` — 자유 거절 사유 → REASON_CODES 화이트리스트 분류 → 기존 `apply_reason` 재사용(학습 exactly-once). 실패 시 `{"resolved": false}` |
| ③ overview 번역 | `scripts/translate_overviews.py` | 배치로 `features.overview_i18n{en,ja,zh}` 적재. 웹 카드/waiting 이 로케일별 표시 |
| ④ 추천 사유 다듬기 | `reason_service.py` | 템플릿=사실 원천, LLM 은 문체만. `_is_honest_polish`(숫자 부분집합+시설명 보존) 실패 시 템플릿 폴백. (facility_id, 템플릿) 키 10분 캐시 |

**Codex 적대 감사 2회(음성 경로 P1×4·P2×5 / 최종 통합 P1×4·P2×1) 전건 반영 또는 근거 반박**:
LLM `spoken` 전면 폐기→서버 템플릿(TTS 인젝션 방어), 프롬프트 json.dumps 데이터 경계,
제어·bidi 문자 새니타이즈, `VoiceCandidate` 타입 강제(id 필수·길이 절단), IP 슬라이딩 윈도우
레이트리밋 5/min(XFF **마지막** 값 — 첫 값은 위조 가능), `extract_json` 단일 객체 엄격 파싱,
lifespan `aclose`, 실험실 원문·LLM 응답 본문 **로그 금지**(길이만). 게이트: pytest 401 · ruff ·
lint 0 · tsc · 29/29 · build 32p · 스키마 파리티 · i18n 550키×4.

### 번역 배치 실행 결과 (원격 실측 검증 완료)

65/65 시설 × en·ja·zh 전 성공 + ja 프롬프트 보강판(제목 줄 아티팩트 수정)으로 기존 프로브 2곳
재번역 2/2. 원격 카운트: **overview_i18n 보유 67/85**(en=ja=zh=67, overview 있는 시설 전부).
ja 샘플 검증 — 개행 없는 단일 문단, 제목 반복 없음. 소소한 잔여: 일부 고유명사가 한글로
남는 사례(예: '경상북도교육청 발명체험교육館') — 무해, 필요시 `--force --limit` 재번역.

### 사람 작업 (신규)

- 🔴 **Render 에 `UPSTAGE_API_KEY` 등록** — dashboard.render.com → nextspot-api → Environment.
  미등록이어도 무해(LLM 만 조용히 꺼짐)이나 프로덕션에서 ①②④ 가 비활성 상태.
- 🟢 브라우저 검증 추가: 음성 복합 발화("조용한 분위기면 좋겠어" → 카테고리 추천),
  실험실 자유 텍스트 입력 → 분류 확인, en/ja/zh 로케일에서 카드·waiting overview 번역 표시.

### 남은 리스크 (백로그)

- `search.py` `_client_ip` 는 여전히 XFF **첫 값**(위조 가능) — 음성 경로만 수정됨. 후속 통일 필요.
- 레이트리밋·사유 캐시는 인메모리(단일 프로세스 데모 서버 전제) — 다중 워커 전환 시 재설계.
- tourapi client 도 lifespan aclose 미적용(기존 부채, llm_client 만 정리됨).
- 실험실 학습은 at-most-once(클레임 후 적용 실패 시 유실) — 기존 리스크, 이번에 변경 없음.

## -13. 2026-07-17 오후 — 갤러리 부활(detailImage2 원인 확정) + Tier 1 소비 갭 5종

### 갤러리 전건 실패 원인 확정·수정 (`c95f312`) — §-12 의 미해결 1번 해소

실 API 프로브 3변형으로 원인 실측: **KorService2 는 구(KorService1) 파라미터 `subImageYN` 을 받으면
봉투(response.header) 없는 평면 에러 JSON**(`resultCode "10", INVALID_REQUEST_PARAMETER_ERROR(subImageYN)`)을
반환한다 — 그래서 'resultCode 없는 응답'으로 보였다. searchFestival2 의 areaCode 무시와 같은 함정 계열.
제거 후 재적재(폴백 upsert 67/67): **gallery_images 61/85 채워짐**(잔여 = 시드 16 + 목록 미반환 2 +
TourAPI 에 갤러리 없는 6). 회귀 방지 테스트 3건 추가. 활용신청 문제가 아니었다.

**§-12 의 42P10 진단 정정**: "원격 DB 에 contentid UNIQUE 인덱스가 없다"는 추정은 근거 부족.
로컬 스키마의 `uq_facilities_contentid` 는 **부분(partial) 인덱스**라 인덱스가 있어도 PostgREST
`on_conflict` 추론에 잡히지 않는다(§-1 에 이미 '정상 설계(폴백)'로 기록된 사항). 일 85행 배치엔
SELECT→INSERT/UPDATE 폴백으로 충분 — 마이그레이션 불요 판단(전면 인덱스 전환은 상용 단계 검토).

### Tier 1 소비 갭 5종 (`48432a9`) — 소비 경로 감사 결과 반영

Tier 1 데이터(5779d3a 적재 + 9bf1ca4 소비)가 /main 중심으로만 쓰이고 있었다:
① `/infrastructures` 에 gallery_images 필드 누락(→ /main 갤러리 불가) + 오염 행 방어 정제
② RecommendationCard 대표사진 → 갤러리 순차 폴백 ③ explore/recommend 오늘 휴무 배지+대표메뉴
④ waiting 대표 카드 대표메뉴 ⑤ 음성 후보 menu 동봉 + '메뉴 뭐 있어?' 가 실메뉴로 답하게
`_details_spoken` 확장(라우터의 과약속 주석도 정정). 추가: main 스와이프 다음 후보 오늘 휴무 제외 +
소진 원인이 '전부 오늘 휴무'면 빈 상태 문구 구분(`map.noRecClosedBody`, 545키×4로케일 패리티 유지).

Codex 교차 리뷰(읽기 전용) P0 0 · P1 2 · P2 2 — 전건 반영. 게이트 전부 통과(pytest 341 · ruff ·
lint 0 · tsc · 29/29 · build 32p · 파리티 2종).

**Tier 1-1(수용인원 accomcount) 보류 사유**: 원격 실측 `features.accom_count` 적재 **0건**
(TourAPI 가 경주 대상 시설에 값을 안 준다) — 데이터 근거 없이 혼잡 정규화 피처를 만들지 않는다(정직성).
TOURAPI_EXPANSION 의 "심사 전: Tier 0→1-2·1-3·1-4" 는 이로써 완료.

### 프로덕션 실측·주의

- **콜드 스타트 24.3초 실측**(유휴 후 `/api/v1/infrastructures`, 웜 0.34초) — 프런트 타임아웃 10초 초과.
  🟡 `BACKEND_HEALTH_URL` 변수 등록(아래 사람 작업)이 그만큼 시급하다.
- `/waiting`·`/explore` 갤러리는 추천 응답이 원본 dict 통과라 **재적재만으로 프로덕션 즉시 반영**.
  `/main` 갤러리 폴백은 이번 `infrastructures.py` 가 main 배포된 뒤 활성화.

### 사람 작업 (변동 없음 + 검증 항목 추가)

- 🟡 `BACKEND_HEALTH_URL` — GitHub repo → Settings → Secrets and variables → Actions →
  **Variables 탭**에 `https://nextspot-api.onrender.com/health` (콜드 스타트 24s 실측으로 시급 상향).
- 🟢 브라우저 실화면 검증에 추가: /waiting 카드 사진·대표메뉴 → /explore/recommend 휴무 배지·대표메뉴 →
  /main 카드 펼침 사진(갤러리 폴백) → 음성 "메뉴 뭐 있어?" 실메뉴 응답.

## -12. 2026-07-17 — Tier 0 상세 적재 완료 (심사 전 필수 운영 항목)

`ingest_tourapi.py --details` 실행(dry-run 선검증 후 실적재). **67/67 upsert**, showflag 동기화 정상(비표출 0).

| 필드 | 적재 전 | 적재 후 |
|---|---|---|
| overview(소개) | 0/85 | **67/85** |
| phone(전화) | 0/85 | **63/85** |
| homepage | 0/85 | 37/85 (홈페이지 없는 가게 다수 — 정상) |
| operating_hours | 0/85 | **83/85** |

프로덕션 API 서빙 확인(`/api/v1/infrastructures` 실측 67곳 overview). **데모 대본 '소개' 멘트 사용 가능.**
잔여 18곳 = 시드 16 + 이번 조회에 미반환 2(TourAPI 목록 변동).

**⚠️ 알려진 실패 2건(적재 결과에는 무해)**:
- `detailImage2`(갤러리) **전건 실패** — resultCode 없는 응답. images 는 여전히 0/85.
  waiting 카드의 galleryImages 폴백(7059e69)은 빈 배열로 무해 동작하나 갤러리 기능 자체가 죽어 있다.
  엔드포인트 파라미터/상품 포함 여부 확인 필요(활용신청과 별개일 수 있음).
- `on_conflict=contentid` upsert 가 42P10 으로 실패해 SELECT→INSERT/UPDATE 폴백으로 성공.
  원격 DB 에 contentid UNIQUE 인덱스가 없다 — 폴백이 있어 동작엔 문제없으나 배치 성능상
  마이그레이션 추가 검토(후속).

> 현재 상태 스냅샷 + 다음 단계. 브랜치 `feature/jinseok` (origin 동기화).
> 자율 개선 세션 로그·재개 규칙: [`AUTONOMOUS_SESSION.md`](./AUTONOMOUS_SESSION.md) · 전략: [`CONTEST_STRATEGY.md`](../contest/CONTEST_STRATEGY.md)

---

## ✅ 해소 — 마이그레이션 2건 원격 적용 확인 (2026-07-17 실측)

위에 있던 "🔴 프로덕션 깨짐(마이그레이션 2건 미적용)"은 **해소됐다**. 2026-07-17 원격 PostgREST
읽기 전용 프로브로 `user_feedback.reason_status` ✅ / `user_feedback.learning_applied_at` ✅ /
`recommendations.source` ✅ 전부 HTTP 200 확인 — `20260716140000_rejection_lab.sql` ·
`20260716150000_recommendation_source.sql` 둘 다 적용됨(각 파일은 단일 실행이므로 컬럼 존재 =
파일 전체 실행). 쿠폰 발급·실험실 목록·👍/👎 의 스키마 원인은 제거됐다.

### 남은 사람 작업
- 🟡 `BACKEND_HEALTH_URL` 미설정 — **Secrets 가 아니라 Variables 탭**이다(워크플로가 `vars.` 로 읽음).
  현재 uptime 워크플로는 초록불이지만 실제로는 `⏭ Ping` 을 건너뛰고 `Skip(미설정)` 만 실행 중이다.
  없으면 Render 스핀다운 → 콜드 스타트 9.9초(프런트 타임아웃 10초와 아슬아슬).
  값: `https://nextspot-api.onrender.com/health`
- 🟢 브라우저 실화면 검증(마이그레이션 적용 후): 메인 연속 거절 → 즉시 다음 → 마이탭 카드 건수 →
  실험실 답변 → 목록 제거 / 사장님 콘솔 타임세일 발행 확인 → 만료 배지 → 방송 끄기

## -11. 2026-07-16 — 팀 브랜치 3종 통합 + 게스트 기록 승계

### 통합 결과 (`8b4b5c9` 병합, `ff4cc5a` 승계 수정)

`feature/jinseok` 이 `origin/main` 대비 **14 앞 / 0 뒤** — fast-forward 가능 상태.

- **윤성 `yunseong`**: 구글 OAuth(`5e1e655`) + 이메일/비밀번호 회원(`864139f`) → main 에 이미 머지됨(`1aefe37`).
- **승용 `feature/seungyong`(`69b620c`)**: **이미 main 조상**이다(2026-07-10 머지, 이후 121커밋).
  낡은 브랜치이므로 **병합 대상이 아니다** — 이후 이 브랜치를 다시 머지하려 하지 말 것.
- **진석(Claude)**: 나의 실험실 + 사장님 콘솔 + JWKS 503.

**충돌 5건 해결 방식(재발 시 참고)**:
- `i18n messages ko/en/ja/zh` — 같은 키를 양쪽이 바꾼 건 **0건**. 텍스트 충돌뿐이라 합집합 병합
  (공통 475 + 인증 39 + lab 26 = 540키). ⚠️ **원본이 한 줄 압축 JSON** 이다 — indent 를 넣어 재포맷하면
  전체가 diff 로 뜬다. 형식 유지 필수.
- `supabase/RESET_AND_SETUP.sql` — 생성물이다. **충돌 마커를 편집하지 말고 `node scripts/build_reset.mjs`
  재생성**으로 해결한다(마이그레이션 29개 타임스탬프 순 정렬됨).

**의미 충돌 검토(자동 병합된 파일 — 양쪽 로직 공존 확인)**: `saved/page.tsx`(notifyUnsaved + removeBookmark),
`mypage/page.tsx`(AccountSection + 실험실 카드), `main/page.tsx`(rejectRecommendation + lab.hint).
`SessionBootstrap` 은 익명 세션(signInAnonymously)을 유지 → 실험실 전제 보존.

### 게스트 기록 승계 `ff4cc5a` — 보안 설계 주의

문제: 기존 계정 로그인 시 UID 교체로 게스트 실험실 기록이 조회되지 않았다(DB 에는 남아 있음).
신규 가입·OAuth 연동은 UID 유지라 원래 문제없었고 **기존 계정 로그인만** 해당.

- **증명 = 로그인 직전 익명 access_token 소지.** 클라이언트가 보낸 uid 를 신뢰하면 **남의 게스트 기록을
  훔칠 수 있다** — body 의 uid 는 절대 쓰지 않는다.
- `POST /api/v1/account/merge-guest`: target=current_user(JWT), guest=검증된 guest_token 의 sub.
  **`is_anonymous is not True` → 403** 이 계정 탈취 차단선이다. 실코드 E2E 로 탈취 벡터 4종
  (false / 필드없음 / 문자열 "true" / 숫자 1) 전부 403 확인. 위조 401.
- `lib/userData.ts` 의 `reconcileUserData` 는 **버그가 아니라 프라이버시 기능**이다(기기 공유 시 다음
  사용자에게 로컬 데이터 누수 차단). **무력화하지 말 것.** 서버 데이터만 승계한다.
- `saved_facilities` 는 `(user_id, facility_id)` 복합 PK — 대상이 이미 가진 시설의 게스트 행을 먼저
  제거 후 나머지만 이동(대상 스냅샷 보존).
- 익명 `users` 행은 **삭제하지 않는다** — ON DELETE CASCADE 로 방금 옮긴 기록이 날아간다.

**남은 위험**: 병합은 로그인 시점 1회뿐이다. 익명 토큰 만료(약 1시간) 후 로그인하면 승계되지 않는다.
기기 B 의 게스트 데이터도 병합 대상이 아니다(팀원 설계 그대로).

## -10. 2026-07-16 야간 — Codex 교차 리뷰 P0 2건 수정 + 사장님 콘솔 운영 마감

### 실험실 P0 2건 (리뷰가 잡아낸 것 — 게이트로는 못 잡혔다)

1. **`29ca305` 실험실이 죽어 있었다.** 프런트 어디에도 `rejected` 를 서버로 보내는 경로가 없어
   pending 이 0건이었고 `/mypage/lab` 은 영원히 빈 화면이었다. 그런데 메인은 "이유는 나의 실험실에서
   알려줄 수 있어요" 힌트를 띄워 **기록 없이 거짓 약속**을 했다. **pytest 294 통과 상태에서 제품은 성립하지 않았다.**
   → **§-9 의 판단 1(by-type 서버 미저장)을 철회한다.** 그 결정이 실험실의 유일한 유입 경로를 없앴다.
   지표 코드를 실제로 읽어보니 우려는 부분적으로만 맞았다: `impact.py:69` 는 accepted=true 행만 세므로
   거절 행을 넣어도 **분산 성과 지표는 불변**이고, 수락률 '분모'를 세는 곳만 영향받는다.
   → 채택: `recommendations.source`('spot'|'browse') + `POST /recommendations/reject`(fire-and-forget) +
   분모 집계에서만 browse 제외(merchant '추천 제안', admin `/metrics`·`/metrics/trend`.
   `/impact` 는 accepted=true 만 세므로 필터 미적용).
2. **`b88cee1` 학습 '정확히 1회' 가 실제로는 깨져 있었다.** `learning_applied_at` 을 로컬 값으로 검사하고
   id 로만 UPDATE 해 동시 요청 둘이 모두 학습했다(계약 10 위반). → 조건부 원자적 UPDATE
   (`WHERE learning_applied_at IS NULL`) + 갱신 행이 있을 때만 학습. 경합 테스트 추가.

**남은 리뷰 지적(미해결)**:
- **P1 claim 후 장애 시 학습 유실** — claim 을 먼저 찍고 벡터 이동은 별도 호출이라, 그 사이 실패하면
  재시도가 '이미 학습됨'으로 판단한다. 현재는 at-most-once 이지 '정확히 1회'가 아니다.
  제대로 하려면 `claimed_at`/`applied_at` 분리 + 오래된 claim 재처리 또는 outbox 가 필요하다(후속 과제).
- **P1 수락 CTA 연타 가드 부재**(explore/recommend:623, :1295) — 결정 행·벡터는 멱등이나 쿠폰 발급
  경로가 반복 호출된다(쿠폰 서비스 자체 멱등성에 의존).
- **P2 마이그레이션의 dedupe DELETE** — 분석 이력이라면 삭제보다 사전 검증 실패/archive 가 안전하다는 지적.
  현재 중복 0건이라 실질 영향 없음.
- **계약 9 부분**: `already_visited` → 재추천 억제의 **실제 억제 로직은 아직 없다**(매핑만 존재).

### 사장님 콘솔 `92d43de`

Codex 감사(읽기 전용) P0/P1 반영. 기능은 이미 실동작했고 '운영 마감'이 admin 수준에 못 미쳤다.
- 정직성: '예측 유입'→'예상 혼잡'(우리가 가진 건 혼잡도 예측이지 유입/매출이 아니다),
  '추천 노출'→'추천 제안'(레코드 수이지 화면 노출 보장이 아님)
- 좌석 상태: 추천은 30분 이내만 반영하는데 콘솔은 만료값을 '현재 상태'로 계속 보여줬다 →
  적용 중/만료됨 배지 + 남은 시간 + '방송 끄기'(백엔드 level=null 해제)
- 실수 방지: 타임세일 발행/취소 인라인 확인, 저장류 전부 성공·실패 토스트
- P1: 성적표 0건 설명, 분모 명시(사용 3/발급 12), 가게 검색 + 음식점·카페 기본 필터, a11y, 12px 이상
- 문서-코드 불일치 정정: `merchant.py` 주석·`COMMERCIAL_PRODUCT_IDEAS.md:43` 의 '추천 랭킹 미연동'
  서술이 코드 실제(merchant_boost → recommendations 반영)와 어긋났다 — 심사 질의 신뢰 직결

**알려진 위험**: 프런트 `SEAT_FRESH_MINUTES=30` 은 백엔드 `merchant_boost.SEAT_STATUS_FRESH_MINUTES`
하드코딩 미러다(서버가 값을 안 내려줌). 한쪽만 바꾸면 표시가 어긋난다.

### 사람 작업 (추가)

- **[필수·선행]** 원격 Supabase SQL Editor 에 마이그레이션 **2개**를 순서대로 실행:
  `20260716140000_rejection_lab.sql` → `20260716150000_recommendation_source.sql`.
  둘 다 멱등·기존 행 무손실. **백엔드 배포보다 먼저** (action VARCHAR(20)→TEXT 가 선행 전제).
- 브라우저 실화면 검증 미실시: 메인 연속 거절 → 즉시 다음 → 마이탭 카드 건수 → 실험실 답변 → 목록 제거,
  그리고 사장님 콘솔 타임세일 발행 확인 → 만료 배지 → 방송 끄기.

## -9. 2026-07-16 — `나의 실험실` MVP 구현 완료 (Claude, 6커밋 · Codex 교차 리뷰 대기)

감사([`REJECTION_LAB_AUDIT.md`](./REJECTION_LAB_AUDIT.md))의 구현 계약 12개를 기준으로 구현.
착수 전 감사 주장을 file:line 으로 전수 재확인 — **전부 현행 코드와 일치**했다(멱등성 부재,
accepted 외 -5% 오학습, main 서버 미저장, UNIQUE 부재).

**커밋**: `9a4a394` DB → `aba9bd8` 서비스 → `c58a3b7` API → `9ee5d10` 클라이언트/i18n →
`2f2e1df` 실험실 UI → `dd4e410` 기존 화면 행동 타입 분리.

**게이트**: ruff clean · pytest **294 passed**(227→+67) · web lint 0 errors(신규 any 없음) ·
typecheck · 29/29 · 스키마 파리티(재생성 동일) · i18n lab 26키 × ko/en/ja/zh 패리티 0 missing.

### ⚠️ 구현 판단과 타협 (Codex 리뷰 시 이 항목들을 우선 검토할 것)

1. **main 지도 `관심 없음`은 서버 저장하지 않기로 했다** — 감사 P0-2 의 미해결 잔여.
   by-type 은 `bytype-{facilityId}` 합성 ID 라 DB 행이 없어 `/feedback` 은 404 다. 서버 저장하려면
   `recommendations` 행을 만들어야 하는데 **그 테이블이 B2G 수락률·분산 성과 지표의 소스**라
   브라우즈 임프레션을 섞으면 심사에서 제시할 지표가 오염된다. 감사도 이 건은 "별도 해결 필요"로
   유보했다. 기존 로컬 세션 제외 유지 = 감사 계약 3("이유 미입력 거절은 세션 후보 제외에만 사용")과 정합.
   **결과: 실험실 목록은 `/recommendations`(추천 상세) 경로의 거절만 담는다.** 가장 흔한 거절 경로가
   빠지므로 목록이 얇을 수 있다 — 대안 설계는 후속 과제.
2. **`action VARCHAR(20)` → `TEXT` 확장이 필수 전제.** `accepted_visit_intent` 가 21자다.
   **마이그레이션이 백엔드 배포보다 먼저 원격 DB 에 적용되어야 한다** — 순서가 뒤바뀌면 INSERT 가
   `value too long for type character varying(20)` 로 500 이 난다.
3. **벡터 학습 위치 분리**: '정확히 1회' 보장은 서비스가 `learning_applied_at` 선점(claim)으로 담당하고,
   실제 벡터 이동은 라우터가 수행한다(CATEGORY_VECTORS 가 라우터 쪽이라 facility 조회 결합을 피함).
   서비스가 claim 후 라우터가 죽으면 **학습이 유실될 수 있다**(중복보다 유실을 택한 설계).
4. **부분 UNIQUE 인덱스를 `(recommendation_id)` 단독**으로 걸었다(user_id 미포함). 한 추천은 한 사용자
   소유라 논리적으로 안전하나, 추천 공유 설계가 생기면 과도한 제약이 된다.
5. **RLS 는 백엔드를 막아주지 않는다** — `/lab/*` 은 service_role 로 접근하므로 소유권 검사는
   라우터의 `current_user['id']` 대조가 유일한 방어선이다.
6. **legacy `accepted`/`ignored` 를 결정 액션 UNIQUE 목록에 포함**했다. 과거에 같은 추천에 여러 결정을
   의도적으로 쌓은 이력이 있었다면 dedupe 로 하나만 남는다(현재 1행뿐이라 실질 영향 없음).

### 사람 작업

- **[필수·선행]** 원격 Supabase SQL Editor 에 `supabase/migrations/20260716140000_rejection_lab.sql`
  을 붙여넣어 실행(멱등, 기존 행 보존). **백엔드 배포보다 먼저.** RESET_AND_SETUP.sql 은 전체 리셋이라
  프로덕션에 쓰면 안 된다.
- 적용 전 안전 확인(선택): `SELECT recommendation_id, count(*) FROM user_feedback GROUP BY 1 HAVING count(*)>1;`
  → 0행이어야 dedupe DELETE 가 아무것도 지우지 않는다(2026-07-16 기준 user_feedback 1행, 중복 0).
- 브라우저 검증 미실시(감사 권장 분할 5): 연속 거절 → 즉시 다음 → 실험실 답변 → 목록 제거 흐름을
  실제로 클릭해 확인 필요. 게이트는 전부 통과했으나 실화면 확인은 안 했다.

## -8. 2026-07-16 — `나의 실험실` 구현 전 Codex 감사

- 구현 전 거절 UI→API→DB→선호 벡터→RLS 경로를 읽기 전용 감사하고 결과를
  [`REJECTION_LAB_AUDIT.md`](./REJECTION_LAB_AUDIT.md)에 기록했다.
- **P0**: `/feedback`은 recommendation 기준 멱등성이 없어 재호출마다 `user_feedback` INSERT와
  선호 벡터 -5%가 반복된다. 메인 지도의 `관심 없음`은 sessionStorage만 갱신해 서버 실험실 목록에
  나타나지 않는다.
- **P1**: 만족도 👎, 일괄 새로고침, 음성 다음, 북마크 제거가 서로 다른 의미인데 거절/ignored로
  혼용된다. 👍 accepted도 실제 방문 수락·쿠폰 발급과 섞여 지표가 오염될 수 있다.
- 구현 계약: 거절 순간에는 pending만 저장, 상세 이유 확정 후 의미에 맞는 장기 학습을 정확히 한 번
  적용한다. skip/batch/unsave/helpfulness/visit intent를 분리하고 최근 10건·30일 만료를 적용한다.
- 다음 구현 주체(권장 Claude)는 `COMMERCIAL_PRODUCT_IDEAS.md` §2와 위 감사 문서를 모두 읽고,
  DB/서비스 → API → 기존 행동 정리 → UI/i18n 순으로 작은 커밋을 만든다.

## -7. 2026-07-16 — TourAPI 4차 상용화 기획

- 기존 1~3차 확장안과 코드 현황을 대조한 뒤, 고객 행동 폐루프 중심의 4차 기획을
  [`TOURAPI_EXPANSION.md` §4차 기획](./TOURAPI_EXPANSION.md)에 추가했다.
- 우선순위는 ① 여행 날짜 기반 30일 혼잡 회피 플래너 ② 연관/중심 관광지 기반 분산 그래프
  ③ 공식 다국어 장소 카드 ④ 포토코리아+Odii 이야기형 대안 추천 ⑤ 조건 충족형 안심 코스
  ⑥ B2G 관광 다양성 KPI 순이다.
- `나의 실험실`의 영업 오류·부정확 추천 피드백을 TourAPI 최신값 재조회와 운영 검증 큐로 연결하는
  데이터 품질 폐루프도 기획에 포함했다.
- 공식 공공데이터포털을 2026-07-16 기준 재확인했으며, 상품별 활용신청·경주 커버리지 실측·기능
  플래그를 선행 조건으로 명시했다. **아직 구현 승인이 아닌 제품 제안 상태다.**

## -6. 2026-07-16 — 상용화 제품 논의 및 `나의 실험실` 방향

- PM과 논의한 고객/상인/B2G 상용화 기능 및 우선순위를
  [`COMMERCIAL_PRODUCT_IDEAS.md`](./COMMERCIAL_PRODUCT_IDEAS.md)에 정리했다.
- **제품 방향 확정**: 추천 거절 시마다 이유를 묻지 않는다. 거절은 즉시 처리하고, 마이탭
  `나의 실험실`에서 최근 거절 목록의 이유를 사용자가 선택적으로 나중에 입력한다.
- 모든 거절을 같은 취향 감점으로 해석하지 않는다. 거리·혼잡·가격은 해당 선호를 조정하고,
  휴업은 데이터 오류로, 이미 방문은 재추천 억제로, 상황 불일치는 세션 신호로 분리한다.
- 미응답은 최근 5~10건/30일 만료로 제한하고, 건너뛰기와 제거를 제공해 숙제처럼 쌓이지 않게 한다.
- 후속 구현 전 기존 feedback/recommendations 스키마·RLS, 현재 거절 `-5%` 학습과의 중복 반영을
  먼저 감사해야 한다. **이 기록은 제품 기획 정본이며 아직 구현 지시는 아니다.**

## -5. 2026-07-15 오전 — 상용화 신규 서비스 5종 (PM 지시로 freeze 해제, 6커밋)

- **PM(진석) 지시로 feature 브랜치 freeze 해제** — 상용화 아이디에이션(4페르소나 발산 24건 →
  투자심사 킬테스트) 후 선정 5종을 병렬 구현(파일 소유권 분할, 에이전트 5 + 통합).
- **C(관광객)**: `226df81` 골든타임 알리미(GET /predict/golden-hour, 카드 배지+알림 예약) +
  /waiting 대기 보드('지금 출발하면?' 도착시점 대기 순 리스트) · `46da84b` /mypage/impact
  여행 임팩트 카드(score_breakdown 실저장값 기반 — visit 지표는 서버 근거 없어 정직 제외).
- **B(소상공인)**: `44035df` /merchant 콘솔(데모 게이트) — 예측 유입 곡선·7일 성적표·셀프
  타임세일(신규 merchant_timesales 테이블)·좌석 상태 방송(features.seat_status).
  ⚠️ **랭킹 연동(타임세일→인센티브항, 좌석→혼잡 보정)은 미구현 2단계** — score.py 무변경.
- **B2G**: `05f707b` /admin/safety 인파 안전 경보(임계값 0.85/0.7, 150m 격자 존 롤업, +1h 예측) ·
  `6b659d9` /admin/report 성과 리포트 원클릭(A4 인쇄, 데모 폴백 없는 제출용 정직 표기).
- **통합**: `94f77f4` 라우터 3종 배선·i18n 461키×4로케일(패리티 0 missing)·관제 메뉴·RESET 재생성.
- **검증**: pytest 152(신규 34) · ruff · tsc · next build(신규 정적 라우트 6종) · voiceIntent 29/29 ·
  실서버 E2E 5기능 스크린샷(골든 배지 12~13시 실발동, 대기 보드 실데이터, 안전 경보 14존).
  익명 세션 부트스트랩 레이스(직행 401)는 waiting/impact 에 2.5초 유예 1회 재시도로 보강.
- **사람 작업(신규)**: ① 원격 Supabase SQL Editor 에서
  [`supabase/migrations/20260715100000_merchant_timesales.sql`](../../supabase/migrations/20260715100000_merchant_timesales.sql)
  1회 실행(미적용 시 머천트 타임세일 섹션만 '조회 실패' 폴백) ② Render/배포 env 에
  `MERCHANT_API_TOKEN`(기본 nextspot-merchant-local — 운영 시 반드시 교체) 추가.
- 같은 날 오전 사용자 신고 버그 수정: `2aa416b` 세부 음식 칩 오분류(상호명 구체성·임계값 0.8)
  + 카드 컨테이너 pointer-events 칩 탭 가로채기 해소. 코스 핀 1·2·3 = 실좌표·실순서 3단계 검증.

## -4. 2026-07-15 새벽 — 야간 CX 감사 사이클 (freeze 내 버그픽스 5커밋)

- **감사 방법**: 고객 관점 8차원 멀티에이전트 감사(37건) → 적대 재검증 → 2·3차 표적 감사(로케일
  실화면·관리자 실백엔드·데모 대본 실기기 대조·공유 딥링크 왕복). **주의: 초기 감사의 상위 3건
  ('하이드레이션 정지'·'전 페이지 무한로딩')은 재검증에서 반증** — 에이전트가 127.0.0.1 로 접속해
  로컬 CORS(localhost 만 허용)에 막힌 환경 아티팩트였음(apps/api/.env 에 127.0.0.1 오리진 추가로 해소).
- **freeze 내 수정 5커밋(전부 feature/jinseok 푸시, main 미반영)**:
  `bc9b6f0` 코스 순서 피커 중복 칩 구분선+라벨 · `f331124` mypage 가짜 '이상 혼잡 알림' 스위치 →
  실제 CongestionAlertToggle · `62420f6` STT 에러 토스트(권한/실패 구분)+메인 지도 8초 타임아웃 폴백
  (CourseMap 패턴 미러)+/explore/recommend 무파라미터 가드(공유 전용 경로라 가드가 유일한 탈출구)
  +i18n 5키 4로케일 · `797edc2` 음성 오브 하드코딩 한국어 8곳 → 기존 recommend 키 배선(신설 0)
  +en 'Wait n min' 배지 nowrap+관제 대시보드 콜드 500 재시도 1회 · `5eddd79` DEMO_SCENARIO 교정.
- **정적 export 실검증**: out/ 서빙(3005)에서 지도 폴백·recommend 가드·순서 피커·공유 딥링크
  왕복(5항목 PASS) 확인. 특히 **카카오 도메인 미등록 상황을 실제로 재현** — 예전엔 검은 화면
  무한 대기였을 것이 폴백 칩+추천 카드 정상 동작으로 강등됨(프로덕션 리스크 완화 실증).
- **미재현/반려 기록**: 쿠폰 정책 정렬 버그(REST·DOM 이중 검증 미재현) · 'SPOT 점수' 용어 교체
  (데모 대본이 SPOT 을 정의·설명 — 발표와 충돌) · Kakao SDK beforeInteractive→afterInteractive
  (재현 안 됨 + 회귀면 넓음 → freeze 후 검토).
- **freeze 후 백로그(코드)**: Kakao SDK 페이지별 로드 · 음성(STT/TTS) 언어 로케일 연동(현재 ko-KR
  고정) · 축제명 비-ko 로케일 원문 삽입 · admin infrastructure/reports 모바일 오버플로(관제 데모는
  데스크톱이라 비긴급) · SessionBootstrap 이 /admin 경로에서도 익명가입 POST · 추천 API 실패 vs
  0건 빈 상태 구분(explore/recommend) · /mypage/support i18n 미적용 · freshness 배지 2종 산정 불일치.
- **데이터/운영 관찰(사람 판단 필요)**: facilities.overview 전 시설 미적재(0건) — 대본 '소개' 멘트
  성립 불가, ingest 1회 실행으로 채워질지 확인 필요(TourAPI 쿼터 소모 주의) · 실측 congestion_logs
  표본이 07-06~09 나흘뿐, 추천 표본 11건이 07-14 하루 집중(리포트 '수락 트렌드' 패널 빈 상태 유발) ·
  백엔드 유휴 후 첫 요청 간헐 500(supabase 싱글턴 stale 커넥션 추정 — Render 배포판에서 재발 시
  근본 수정 필요, 프런트 재시도 1회는 적용됨).
- **검증 스냅샷(03:40)**: pytest 118 · ruff clean · tsc · next build(정적 23페이지) · i18n 패리티
  420키×4로케일 0 missing · voiceIntent 29/29.
- **프로덕션 상태(03:40 기준)**: main 프로덕션 배포 READY이나 **Deployment Protection SSO 302 지속
  (외부 접근 불가) — 사람 작업 미완**. main 은 feature/jinseok 대비 5커밋 뒤(위 5커밋 반영 대기).

## -3. 2026-07-15 — main 의미 병합 + Vercel 프로덕션 개통

- **델타 SQL 적용 완료(사람)** — supabase/APPLY_DELTA_20260714.sql 실행됨. E2 백업 영상은 pass 결정.
- **main 병합** (`b6598a0`) — 승용님 리팩터(69b620c, 죽은 코드·타이핑·헬퍼 통합)를 feature/jinseok 에
  의미 병합(충돌 20파일: 기능=ours, 리팩터 의도 중 유효분만 재적용). main 은 fast-forward 로 동기화
  (`git push origin feature/jinseok:main`) — **이후 main 이 프로덕션 정본, D1 cron 발화 조건 충족**.
- **Vercel 배포 원인 2건 해소**: ① 프로덕션 브랜치(main)가 70+커밋 뒤라 프로덕션 배포 0건 → main 동기화로 해소.
  ② env 부재 → `NEXT_PUBLIC_SUPABASE_URL`·`SUPABASE_ANON_KEY`·`KAKAO_MAPS_APP_KEY` 3종을 production+preview 에 등록(CLI).
  `NEXT_PUBLIC_FASTAPI_URL` 은 Render 미배포로 보류 — Render Blueprint 적용(§6-1) 후 추가할 것.
- **남은 사람 작업**: Kakao 개발자콘솔 Web 도메인에 Vercel 프로덕션 도메인 등록(미등록 시 지도 미렌더),
  Render Blueprint + FASTAPI_URL env, GitHub Actions Secrets(D1 cron 용).

## -2. 2026-07-14 사이클 — A2·D1·D5·A4 + 발표 산출물

- **A2 상세카드 확장** (`5d0e51f`) — detailCommon 상세 필드(개요·홈페이지·주소·전화) 마이그레이션
  (`20260713090000_add_detail_common_fields.sql`, **Supabase 미적용 — 사람 작업**) + 추천 카드 상세 표시 + i18n.
- **D1 TourAPI 일배치 인제스트** (`5d0e51f`) — `.github/workflows/ingest.yml`, 매일 KST 04:00 upsert.
  ⚠️ schedule 은 main 브랜치에서만 발화 — 머지 전엔 workflow_dispatch 수동 실행.
  **사람 작업**: GitHub Actions Secrets 4종(TOURAPI_KEY·SUPABASE_URL·SUPABASE_ANON_KEY·SERVICE_ROLE_KEY) 등록.
- **D5 데이터 신선도** (`5d0e51f`) — `GET /api/v1/freshness`(app_events `tourapi_sync` 마커 정본 →
  updated_at 추정 폴백) + 관리자 DataFreshnessBadge.
- **A4 행사 혼잡 보정** (`06fd55a`) — `services/event_boost.py`: 당일 진행 축제 거리감쇠 가중
  (MAX_BOOST 0.15 × (1−거리/1.5km), 성공 1h·실패 10분 캐시). score.py 도착시점 예측 + `/predict/batch`
  양쪽 반영, breakdown `event_boost`/`event_title`, 추천 카드 🎪 배지(4로케일).
  테스트 격리: tests/conftest.py autouse 픽스처가 TourAPI 조회 차단(로컬 실키 오염 방지).
- **발표 산출물** (`cb9cf07`) — [`DEMO_SCENARIO.md`](../contest/DEMO_SCENARIO.md)(E1, 관광객/관리자 각 3분 대본+체크리스트+폴백),
  [`JUDGE_QA.md`](../contest/JUDGE_QA.md)(E4, 예상 질문 10문+답변), [`TIMELINESS.md`](../contest/TIMELINESS.md)(C2, 검증 보도 8건).
- **E3 지표 리얼리티** — 대시보드 '③ 분산 효과' 30일 차트를 실측 전환: 신규 `GET /api/v1/admin/metrics/trend`
  (congestion_logs 일평균 혼잡도 + recommendations 일별 수락률, KST 일 단위·결측일 null 센티넬·20k 캡 truncated 플래그).
  프런트는 혼잡 표본일 ≥3이면 '실측 집계(30일)' 모드(반사실 '도입 전' 계열 제거), 미만이면 기존 데모 폴백
  — 어느 쪽인지 차트 라벨로 구분(정직성 원칙). 로컬 실데이터 기준 표본 4일 → 실측 모드 동작 확인.
- **E1/E4 기술 리허설 반영** — 로컬 실서버·실DB로 데모 대본 전 구간 자동 검증(DEMO_SCENARIO §4 로그).
  ✅ 페이지 8종·익명 인증 ON·추천 5건·A4 축제 배지 실발동(진행 중 실축제, ~08-17)·모델 재학습
  (MAE 0.0802 vs 기준선 0.2159, R²=0.73 — model-info 배지 라이브)·분산 추이 실측 모드.
  ❌ **데모 블로커 2건 실증**: simulate-peak 500 + 쿠폰 무음 미발급 — 원인은 미적용 마이그레이션 5종.
  **사람 작업(최우선·1회 붙여넣기)**: `supabase/APPLY_DELTA_20260714.sql`(적용 완료 후 2026-09-04 삭제)
  을 SQL Editor에서 Run → simulate-peak·쿠폰 발급 재검증. JUDGE_QA Q2(실측 MAE)·Q9(E3 완료) 갱신됨.
- **freeze 전 최종 버그 스윕(2026-07-14 오후)** — 6차원 병렬 감사(백엔드/프런트 최근 커밋·에러 상태 B8·데모 대본 추적·PWA sw 스테일·관리자 전수) + 발견별 회의적 검증. 5차원 발견 0건, **확정 demo-blocker 1건 수정**(`42e47e0`): 축제 🎪 배지가 explore/recommend 에만 렌더되고 관광객 데모 화면(/main RecommendationCard)엔 부재 → recToSpot 이 breakdown.eventBoost/eventTitle 보존, 카드에 동일 배지 블록(기존 4로케일 키 재사용). i18n 패리티 스크립트 점검 4로케일 414키 일치. 랜딩 능선 실루엣 SVG 커밋(`747fdcd`).
- **검증 스냅샷**: pytest 118 passed · ruff clean · tsc/next build(정적 export) · RESET 패리티 일치 (스윕 후 재확인).
- **다음 큐**: **코드 freeze 발효(버그픽스만)**. 잔여는 전부 사람 작업 — ① supabase/APPLY_DELTA_20260714.sql 적용 후 블로커 2건(simulate-peak·쿠폰) 재검증 ② E2 백업 영상 녹화.

## -1. TourAPI 실연동 (2026-07-10 · 키 검증 완료)
- **TOURAPI_KEY 발급·검증 완료** — `apps/api/.env`(gitignore)에 Decoding 키 저장. dry-run(목록+`--details` 상세)으로
  실 경주 POI·영업시간·배리어프리 수신 확인. ⚠️ 백엔드 스크립트는 반드시 `py -3.11`(시스템 Python 3.14의
  `websockets` 12.0에는 realtime 2.31.0이 요구하는 `websockets.asyncio`가 없어 앱 import 실패).
- **축제 기능 신설** — `GET /api/v1/events`(routers/events.py) + 메인 지도 축제 칩·바텀시트(components/FestivalBanner.tsx).
  키 미설정/장애 시 `source="unavailable"` 빈 목록 → 프런트 칩 자동 숨김(무해 폴백). 실데이터: 신라문화제 등 2건 확인.
- **⚠️ KorService2 함정(실측)**: `searchFestival2` 는 구 `areaCode` 를 **조용히 무시**(0건) — 법정동 코드
  `lDongRegnCd=47`(경북)+`lDongSignguCd=130`(경주) 를 써야 한다. `areaBasedList2` 는 legacy 도 동작(둘 다 유지).
- **Supabase 연결 + 실적재 완료(2026-07-10)** — 프로젝트 ref `epqdxkipwyy…` 아님 주의: `epqdxkydhptlivecwfwu`(ACTIVE).
  URL/anon/service_role 키는 `apps/api/.env` + `apps/web/.env.local` 에 기록됨(CLI 로 조회, 채팅 미노출).
  **실적재 결과: facilities 85행 = TourAPI 실데이터 69(음식점34·카페13+α·관광지·문화) + 시드 16.**
  운영시간 67건·이미지 63건(전부 https)·배리어프리 2건(천마총·김유신묘). contentid 부분 유니크 인덱스는
  PostgREST on_conflict 미지원 → 스크립트가 SELECT 후 INSERT/UPDATE 폴백으로 처리(정상 설계).
- **남은 사람 작업**: ① 최신 3개 마이그레이션 적용 — 대시보드 SQL Editor 에 리포 루트 `supabase_delta.sql`(임시,
  미커밋) 붙여넣기 실행(user_coupons·timestamp 인덱스·handle_new_user 트리거, 전부 멱등) 또는 `supabase link`+`db push`.
  ② 대시보드 JWT Secret → `apps/api/.env` `JWT_SECRET=`. ③ Authentication → "Allow anonymous sign-ins" ON.

## 0. 미완성 기능 완성 (실배포 관점 · tip `148bff0`)
- **관광객 인증 완성** — Supabase 익명 세션 무마찰 자동 로그인(로그인 UI 없이 per-device 세션) + 신규 유저 `public.users` 자동생성 트리거(`20260710160000_handle_new_user.sql`) + 세션 지속. 개인화(추천·코스·쿠폰·저장·제보) 401 블로커 해소.
- **마이페이지 스텁 실동작화** — 설정(`/mypage/settings`: 언어·알림·저장초기화·앱정보)·개인정보(`/mypage/privacy`)·프로필 수정(로컬 저장)·헤더 메뉴/벨.
- **메인 음성 검색(STT)** — 검색바 마이크 실동작(ko-KR, 미지원 폴백).
- **관리자 인프라 3종** — 수동 혼잡도 Override(신규 `POST /api/v1/admin/facilities/{id}/congestion`)·시설 검색·이상 알림 벨.

### ⚠️ 활성화에 필요한 사람 작업 (안 하면 무해하게 목업 폴백)
1. **인증:** Supabase Dashboard → Authentication → "Allow anonymous sign-ins" 켜기 + `supabase db push`(트리거 마이그레이션 적용).
2. **실데이터(TourAPI):** ① 국문 관광정보 서비스(data.go.kr `15101578`) → `apps/api/.env`의 `TOURAPI_KEY` → 기존 POI·축제 즉시 동작. ② 관광지별 혼잡도(방문자 집중률, `api.visitkorea.or.kr`) → 실혼잡 데이터(`congestion_logs.source='tour_api'`)로 SPOT/코스 격상(승인 후 client.py 연동 예정). 선택: 무장애(15101897)·연관 관광지(15128560).

## 1. 이번 사이클에 추가/개선된 것 (전부 커밋·푸시됨)

**성능/UX 최적화**
- 관리자 대시보드: 병렬 슬라이스 로딩 + 섹션 스켈레톤(전면 스피너 제거), 서버측 집계 `GET /api/v1/admin/dashboard/today`(12k행 클라 집계 제거)
- `congestion_logs(timestamp DESC)` 인덱스 — timestamp 범위조회 최적화
- 로그인 첫 페인트 개선(불필요 isMounted 게이트 제거)
- 메인 지도 초기 로딩: `/api/v1/infrastructures` 단일 호출(시설별 최신 혼잡 서버 조인) + supabase 폴백 병렬화
- 주 내비게이션 반응형: PC 왼쪽 세로 레일 / 모바일 하단 바
- 예측 시점 **슬라이더 바**(지금·+1~3h, 드래그 놓을 때 커밋)

**신규 관광객 기능**
- 최적 방문 시각: `GET /predict/day` + 추천 카드 24시간 미니 막대(최한산 시각 하이라이트)
- 분산 코스(멀티스톱 동선): `POST /api/v1/courses/recommend` + `/course` 페이지(타임라인) + 공유 버튼
- 혼잡 제보(크라우드소싱): `POST /api/v1/reports/congestion`(service_role 기록, 5분 쿨다운 레이트리밋) + 카드 제보 버튼(portal 모달)
- 내 쿠폰함(인센티브 지갑): `user_coupons` 테이블 + `GET /coupons/mine`·`POST /coupons/issue`·`POST /coupons/{id}/use`. **수락 시 서버측 자동 발급** → 지갑에서 사용까지 폐루프
- 배리어프리 필터(♿): 지도에서 무장애 시설만 표시(top-level 컬럼 + features 둘 다 인식)
- 인앱 한산 알림(옵트인): 저장한 곳이 한산해지면 로컬 Notification(visibility-aware 폴링)
- 공유(Share): Web Share API + 클립보드 폴백
- 다국어(i18n): 클라이언트 사전(ko/en/ja/zh), `useT()`, 랜딩·마이 언어 스위처 — 핵심 관광객 UI 전면 치환

## 2. 신규 엔드포인트 (전부 FastAPI, main.py 등록됨)
`/predict/day` · `POST /api/v1/courses/recommend` · `POST /api/v1/reports/congestion` ·
`GET /api/v1/coupons/mine` · `POST /api/v1/coupons/issue` · `POST /api/v1/coupons/{id}/use` ·
`GET /api/v1/admin/dashboard/today` (관리자)

## 3. 스키마
- 신규 마이그레이션 `20260710120000_add_congestion_timestamp_index.sql`, `20260710130000_add_user_coupons.sql`
- RESET_AND_SETUP.sql 은 자동 생성(직접 수정 금지 — 변경 시 `node scripts/build_reset.mjs` 후 파리티 확인)
- 사람이 할 일: `supabase db push`(신규 마이그레이션 적용) — user_coupons·index 반영 전까지 쿠폰/최적화 미적용

## 4. 검증 (CI 게이트)
```
cd apps/web && npx tsc --noEmit && npm run build            # 21 static routes
PYTHONUTF8=1 py -3.11 -m pytest apps/api -q                 # 118 passed
(cd apps/api && py -3.11 -m ruff check .)                   # clean
node scripts/build_reset.mjs && git diff --exit-code supabase/RESET_AND_SETUP.sql  # parity
```

## 5. 알려진 한계 / 다음 작업
- 코스 SPOT 점수 하위항이 단일 leg 시간 사용(누적 도착 미반영) — 응답 predicted_congestion 은 정직. score.py 시그니처 리팩터 필요(위험도 있어 검토 후).
- 로그아웃 방문자는 인증 필요 엔드포인트(추천/코스/제보/쿠폰) 401 → 폴백 상태로 강등(기존과 동일). 게스트 온보딩 개선 여지.
- 날씨·행사(TourAPI festival) 연동은 TOURAPI_KEY + 외부 날씨 API 필요로 보류.
- 프로덕션 품질 2차 감사 진행 중(전체 앱 a11y/모바일/엣지 상태) — 발견 사항 순차 수정 예정.

## 6. 배포 (FastAPI → Render, 웹 → Vercel)

코드/설정은 준비되어 있으나 아래는 **외부 계정 접근이 필요해 사람이 직접 해야 하는 작업**이다.

### 6-1. FastAPI 백엔드 — Render Blueprint 적용
1. https://dashboard.render.com 로그인 → **New → Blueprint** → GitHub 리포(`NextSpot-knu/NextSpot`) 연결
2. Render 가 루트 `render.yaml` 을 자동 인식(type web · runtime docker · `apps/api/Dockerfile`, 컨텍스트 `apps/api`) → 서비스 `nextspot-api` 생성 제안
3. `render.yaml` 은 아래 env 값을 전부 `sync: false` 로 선언해뒀다 — Render 가 값을 자동으로 채우지 않으므로 **Blueprint 적용 화면(또는 서비스 생성 후 Environment 탭)에서 직접 입력**해야 배포가 정상 기동한다. 값 자체는 아래 "출처" 열의 로컬 파일에서 그대로 복사(여기 문서에는 키 이름만 남기고 값은 적지 않는다):

| Render env var | 값 출처 |
|---|---|
| `SUPABASE_URL` | `apps/api/.env` 의 동일 키 |
| `SUPABASE_SERVICE_ROLE_KEY` | `apps/api/.env` 의 동일 키 |
| `SUPABASE_ANON_KEY` | `apps/api/.env` 의 동일 키 |
| `JWT_SECRET` | `apps/api/.env` 의 동일 키(Supabase Dashboard → Project Settings → API → JWT Secret) |
| `ADMIN_API_TOKEN` | 로컬 데모값(`nextspot-admin-local`) 재사용 금지 — `openssl rand -hex 32` 로 새 값 발급 후 `apps/web`(Vercel) `NEXT_PUBLIC_ADMIN_API_TOKEN` 과 동일하게 맞출 것 |
| `ALLOWED_ORIGINS` | Vercel 배포 도메인(6-3 참고) |
| `TOURAPI_KEY` | `apps/api/.env` 의 동일 키 |
| `PARKING_API_KEY` | `apps/api/.env` 의 동일 키(한국교통안전공단 주차 API 활용승인 확인) |

4. Deploy 완료 후 `https://<서비스>.onrender.com/health` 가 200 을 반환하는지 확인(`render.yaml` 의 `healthCheckPath`, `apps/api/app/main.py` 의 `/health` 라우트 기준).
5. (선택) `.github/workflows/uptime.yml` 이 10분마다 `/health` 를 핑한다. GitHub repo → **Settings → Secrets and variables → Actions → Variables** 에 `BACKEND_HEALTH_URL`(예: `https://<서비스>.onrender.com/health`)을 등록하면 활성화되고, 미등록이면 워크플로가 무해하게 skip 된다.

### 6-2. 웹(Next.js) — Vercel 환경변수 추가
Vercel 프로젝트(Root Directory `apps/web`) → Settings → Environment Variables 에 아래 4개가 있어야 백엔드/지도가 붙는다:

| Vercel env var | 값 출처 |
|---|---|
| `NEXT_PUBLIC_FASTAPI_URL` | Render 서비스 URL(예: `https://nextspot-api.onrender.com`) |
| `NEXT_PUBLIC_SUPABASE_URL` | `apps/web/.env.local` 의 동일 키 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `apps/web/.env.local` 의 동일 키 |
| `NEXT_PUBLIC_KAKAO_MAPS_APP_KEY` | `apps/web/.env.local` 의 동일 키 |

Kakao Maps JS SDK 는 도메인 화이트리스트 방식이므로, **Kakao 개발자콘솔 → 내 애플리케이션 → 플랫폼 → Web 플랫폼 도메인**에 Vercel 배포 도메인(예: `https://nextspot-xxx.vercel.app`, 커스텀 도메인이 있으면 그것도 함께)을 등록해야 지도가 렌더링된다.

### 6-3. CORS — ALLOWED_ORIGINS 지정 시 엄격 모드 자동 전환
`apps/api/app/main.py` 는 `ALLOWED_ORIGINS` 에 `*` 가 포함되거나 미설정이면 모든 오리진을 허용하되 `allow_credentials=False`(느슨 모드)로 동작하고, 실제 도메인 목록이 들어오면 해당 오리진만 허용 + `allow_credentials=True`(엄격 모드)로 자동 전환한다. Render 의 `ALLOWED_ORIGINS` 를 Vercel 배포 도메인으로 지정(콤마 구분, 예: `https://nextspot-xxx.vercel.app,https://your-custom-domain.com`)하면 배포와 동시에 엄격 모드가 켜진다 — 운영 전 반드시 지정할 것(방치 시 와일드카드로 열려 있음).

### 6-4. 미적용 DB 마이그레이션 4개

> ⚠️ **이 절은 낡았다(2026-08-21 원격 실측).** 아래 4개는 **이미 전부 적용돼 있다.**
> 그대로 믿고 붙여넣지 말 것 — 실제로 빠진 것은 `20260719120000_recommendation_snapshot` 과
> `20260721120000_localdata_sources` 두 건이었다. 현재 상태는 항상 §-28 의 점검 쿼리로 실측하라.
> (원격에 파일명 타임스탬프 순서와 다르게 적용돼 온 이력이 있어, 순서를 가정하면 틀린다.)

아래 4개는 아직 Supabase 에 적용되지 않은 상태다(기존 DB 유지 경로 — `DEPLOY_AND_ENV.md` 1-1 절 "기존 DB를 유지" 참고):
- `supabase/migrations/20260710170000_add_coupon_expiry.sql`
- `supabase/migrations/20260710171000_add_user_report_count.sql`
- `supabase/migrations/20260710172000_congestion_source_honesty.sql`
- `supabase/migrations/20260710173000_add_app_events.sql`

적용 방법: Supabase 대시보드 → **SQL Editor** → 위 4개 파일을 **파일명 오름차순(타임스탬프 순)** 으로 하나씩 전체 복사 → 붙여넣기 → Run(전부 멱등이라 재실행해도 안전). 또는 `supabase link` 후 `supabase db push` 로 일괄 적용해도 된다.
