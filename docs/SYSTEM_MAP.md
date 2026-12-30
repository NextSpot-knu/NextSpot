# NextSpot 시스템 맵 — 구조 · 기능 · 연결관계

> 작성 기준: 2026-08-20 코드 직접 조사(`8f84803`) → 2026-08-28 RBAC 반영 → 2026-09-04 저장소 정리 반영(경로·개수·인증 갱신)
> → 2026-09-07 화면↔API 매핑 전수 재확인(§5 표 전체를 `apps/web/app` 코드와 1행씩 대조, §6.1 코스 재계획 · §11 수집 감시 추가)
> → 2026-09-20 **추정 모드 · 서울 검증** 반영(§5.1 추정 피드 · §5.3 엔진 검증 화면과 기계 엔드포인트 · §9 외부 데이터 2종 · §10 새 표 · §11 서울 10분 수집)
> → 2026-10-31 **서울 테스트베드 S1·S2·S5·S6 · 게스트 답 그림자 모드(D3)** 반영(§2 `crowd/` · §5.3 실시간 데이터 리허설 · 게스트 답 측정 · §7.1 방문 확인 · §10 구역 표 · §11 서울 수집 주기 · 네트워크 키 보관)
> → 2026-11-01 **서울 테스트베드 S3 — 개발자 전용 내부 지역** 반영(§5.3 리허설 화면 developer 전용 · §5.5 내부 지역 · 지역 격리)
> → 2026-11-01 **서울 테스트베드 S4 — 분산 결정 재생(오프라인) · 검증 지표 기준선 보완** 반영(§2 `batch/`·`kst_calendar` · §5.3 결정 품질·지표·순위 관문 · §11 수동 스크립트)
>
> 이 문서는 **현재 코드에 실제로 구현된 것**만 기술한다. `README.md`와
> `docs/archive/ARCHITECTURE_OVERVIEW.md`는 각각 공모전 서사·상속 베이스 문서라 최신 상태와
> 어긋나는 부분이 있다(§14 참조). 구조를 파악할 때는 이 문서를 우선한다.

---

## 1. 제품 한눈에

경주 황리단길의 **오버투어리즘을 분산**시키는 대안 장소 추천 서비스.
사용자가 가려는 곳이 붐빌 때, **"당신이 도착할 시점"** 기준으로 한산한 대안을 추천한다.

> 현재 상태(2026-09-20): 시설 단위 실시간 유동인구 데이터가 없어 혼잡은 **추정**이고(주차 10분 실측
> 0.7 + 관광 집중률 0.3, §5.1), 승격된 예측 모델도 없다(`degraded_rules` — 혼잡 항이 산식에서 빠진다,
> §7.2). 코드는 "실시간"이라고 말하지 않는다.

핵심 산식은 **SPOT Score** 하나로 수렴한다.

```
SPOT = 0.40 · 취향일치  −  0.40 · 시간비용  +  0.20 · 인센티브
```

이 한 줄이 제품 전체의 축이다. 나머지 기능은 대부분 이 산식의
**입력을 개선하거나**(수집·예측·신뢰도), **출력을 설명하거나**(사유·비교·임팩트),
**출력에 개입하는**(쿠폰·타임세일) 역할이다.

세 종류의 사용자가 하나의 데이터 루프를 공유한다.

| 사용자 | 진입점 | 하는 일 |
|---|---|---|
| **관광객** | `/main` | 혼잡 확인 → 대안 추천 수락 → 방문 → 체감 혼잡 제보 |
| **소상공인(사장님)** | `/merchant` | 내 가게 성적표 확인 → 타임세일·좌석상태 방송 |
| **지자체/관제(B2G)** | `/admin` | 혼잡 관제 → 쿠폰 정책 개입 → 분산 효과 측정 |

관광객의 제보가 혼잡 데이터가 되고, 그 데이터가 예측 모델을 학습시키고,
모델이 추천을 만들고, 관제가 쿠폰으로 추천에 개입하고, 그 결과가 다시 임팩트로 측정된다.

---

## 2. 저장소 구조

모노레포(npm workspaces). 배포 단위는 **웹(정적) / API(컨테이너) / DB(Supabase)** 3개.

```
NextSpot/
├── apps/
│   ├── web/                    # Next.js 16 · React 19 · 정적 export → Vercel
│   │   ├── app/                # App Router — 33개 page.tsx (§5)
│   │   │   ├── (관광객)         main · explore/recommend · course · waiting · saved · setup
│   │   │   │                    mypage/* · account/business · login · auth/*
│   │   │   │                    (explore/map 은 /main 으로 보내는 리다이렉트 스텁뿐)
│   │   │   ├── admin/*         # B2G 관제 10화면
│   │   │   ├── merchant/*      # 사장님 콘솔 2화면 (API·로컬 상태는 lib/merchant/)
│   │   │   └── dev             # 개발자 콘솔 — 역할 임명 · 사업자 심사 · 최근 실패
│   │   ├── components/         # 공용 + main/(메인 화면 전용) · shell/(앱 셸·PWA) · admin/(관제)
│   │   ├── lib/                # API 클라이언트 · 인증 · 지역팩 · 로컬 상태 + voice/ · map/ · merchant/
│   │   │   └── i18n/           # ko · en · ja · zh 4개 로케일
│   │   ├── types/              # 앰비언트 타입 선언 (Web Speech · Kakao Maps — 런타임 코드 없음)
│   │   ├── e2e/                # Playwright — 여정루프 · 음성 · 다국어
│   │   └── public/             # PWA 매니페스트 · 서비스워커 · 마스코트
│   │
│   └── api/                    # FastAPI · Python 3.11 → Render
│       ├── app/
│       │   ├── main.py         # 라우터 23개 등록 + 부팅 워밍업 4단계 (§3.2)
│       │   ├── core/           # config(env) · authz(역할·소유권) · supabase(JWT·클라이언트) · logging · failure_log · vector
│       │   │                   #   · client_ip · report_slots(혼잡 1인 1표) · network_key(게스트 답 네트워크 키) — §7.1
│       │   ├── routers/        # 23개 — HTTP 경계 (§5 표)
│       │   └── services/       # 도메인 로직 (평면 34개 + 하위 패키지 4)
│       │       ├── spot/       # ★ SPOT 산식 런타임 정본 (score·preference·travel·wait_time)
│       │       ├── crowd/      # 혼잡 공급원 층(서울 테스트베드 S1·S5) — CrowdObservation · CrowdProvider · seoul_provider · store · telecom_template
│       │       │               #   · decision_quality(S4 요약 읽기 — data/decision_quality/<cluster>.json)
│       │       ├── tourapi/    # 한국관광공사 OpenAPI 클라이언트·변환·인사이트
│       │       └── batch/      # 적재 스크립트 전용 (localdata · wikimedia · kakao_coordinate · tourism_demand_evaluation)
│       │                       #   + S4 재생 crowd_replay_data · crowd_replay_engine · crowd_dispersion_replay (운영 런타임은 import 하지 않음)
│       │                       #   공용 KST 달력·시간대 평균은 평면 kst_calendar.py(재생·검증 지표가 같이 씀)
│       ├── scripts/            # 12개 배치 — 적재 · 학습 · 품질평가 · 번역 · 태깅 · 보행 그래프
│       └── tests/              # pytest — routers · services · core · scripts · migrations
│
├── packages/shared-types/      # ★ SPOT 상수 단일 정의점 (web ↔ api, CI 패리티 강제)
├── supabase/
│   ├── migrations/             # 스키마 정본 (타임스탬프 순)
│   └── RESET_AND_SETUP.sql     # scripts/build_reset.mjs 가 마이그레이션에서 자동 생성
├── scripts/                    # build_reset.mjs · check-i18n-keys.mjs · check-docs.mjs · run-web-tests.mjs
├── .github/workflows/          # ci · ingest · ingest-seoul · train-recommendation-model · area-demand-alert · warmup · deploy-verify · region-guard
│                               # + 수동: collect-area-demand · uptime
└── docs/                       # 운영 문서 · contest/ · archive/ (색인 docs/README.md)
```

**단일 정의점 3곳** — 여기를 바꾸면 여러 곳이 동시에 움직인다.

| 파일 | 무엇의 단일 소스 | 강제 장치 |
|---|---|---|
| `apps/api/app/services/spot/score.py` | SPOT 가중치·산식 | `packages/shared-types/spot.ts`와 CI 패리티 테스트 |
| `apps/web/lib/region.ts` | 서비스 지역(중심좌표·지오펜스·프리셋) | 다지역 확장 시 이 파일 + `.env` 좌표만 교체 |
| `supabase/migrations/` | DB 스키마 | CI `schema` 잡이 RESET_AND_SETUP.sql 일치 검증 |

---

## 3. 런타임 아키텍처

### 3.1 전체 흐름

```mermaid
flowchart TB
    subgraph EXT["외부 데이터"]
        TOUR["TourAPI<br/>한국관광공사"]
        KMA["기상청<br/>단기예보"]
        KAKAO["Kakao<br/>Local · Directions · Maps"]
        LOCAL["LOCALDATA<br/>행안부 인허가"]
        SOLAR["Upstage Solar<br/>LLM (선택)"]
    end

    subgraph WEB["apps/web — Next.js 정적 export"]
        U["관광객 앱"]
        M["사장님 콘솔"]
        A["B2G 관제"]
    end

    subgraph API["apps/api — FastAPI"]
        R["routers/ 23"]
        S["services/ 34 + spot·tourapi·batch"]
        SPOT["★ SPOT 엔진"]
        ML["sklearn 혼잡예측<br/>+ 모델 레지스트리"]
    end

    DB[("Supabase<br/>PostgreSQL + RLS<br/>+ Storage")]

    U -->|"Supabase JWT"| R
    M -->|"Supabase JWT (role=merchant)"| R
    A -->|"Supabase JWT (role=admin)"| R
    R --> S
    S --> SPOT
    SPOT --> ML
    S <--> DB
    ML <-->|"검증된 model.pkl"| DB
    TOUR --> S
    KMA --> S
    KAKAO --> S
    LOCAL -.배치.-> DB
    SOLAR -.무해폴백.-> S
    U -.Kakao Maps SDK.-> KAKAO
```

### 3.2 부팅 워밍업 (`main.py` lifespan)

Render 무료 티어(0.1 CPU)의 콜드 비용을 첫 사용자에게 전가하지 않기 위해,
`/health`가 준비 완료를 알리기 전에 4가지를 미리 채운다. **전부 best-effort** —
실패해도 서버는 기존 lazy 경로로 정상 기동한다.

| 순서 | 워밍업 | 해결하는 문제 |
|---|---|---|
| 1 | 모델 매니저 기동 (`start_model_manager`) | Storage 모델 아티팩트 최초 다운로드·언피클 비용(로컬 866ms → 0.1 CPU에서 10배) |
| 2 | JWKS 공개키 프리페치 | 첫 인증 요청의 DNS+TLS 신규 왕복(실측 772ms) |
| 3 | 시설 캐시 프리필 (`fetch_all_facilities`) | 첫 `by-type`의 캐시 미스(실측 최악 13초) |
| 4 | 지역 근거 병렬 준비 — 주차·날씨·축제(전체 12초 상한) | 첫 추천에서 지역 수요가 빠지거나 콜드 호출로 늦어지는 것 |

> 배경: 2026-07-16 프로덕션에서 첫 `/recommendations/by-type`이 **18.8초** 걸려
> 프런트 10초 타임아웃을 넘겼다. 콜드 스타트가 아니라 위 1~3의 합이었다(4는 2026-08-20 추가).

종료 시엔 LLM AsyncClient와 모델 폴링 태스크를 정리한다.

### 3.3 성능·안정성 장치

- **시설 캐시** — 단일 키(`'all'`) TTL 캐시. 모든 사용자·모든 위치가 한 번의 프리필을 공유
- **N+1 제거** — 혼잡도(`fetch_congestion_map`)·보행 경로(`get_walking_routes`)를 후보 전체 일괄 조회
- **워커 스레드 오프로드** — 동기 sklearn 추론을 `asyncio.to_thread`로 이벤트 루프 밖에서
- **stale connection 재시도** — `_StaleConnectionRetryTransport`가 keepalive 만료 500을 1회 재시도
- **프런트 타임아웃** — Supabase 6초 / API 10초. 초과 시 무한 로딩 대신 폴백 UI
- **권역 수요 전망 원본 스위치** — `AREA_DEMAND_SOURCE`(기본 `rpc`): `area_demand_forecast_service` 가 좌표마다 DB RPC
  `area_demand_points_near`(격자 캐시)로 계산한다. `shadow`·`matrix` 면 `parking_history.py` 가 `area_demand_snapshots` 56일을
  메모리 행렬로 들고(전용 스레드 `nextspot-parking` — 부팅 적재·5분 꼬리·수집 직후 다시 읽기·30분 대조) 정확한 좌표로 계산한다.
  `shadow` 는 답은 RPC 그대로·차이만 세고, `matrix` 는 행렬로 답하되 준비 전·오래됨이면 그 호출만 RPC. 상태는 `/health.parking_history`,
  전환 절차는 [`API_ARCHITECTURE_PLAN.md`](./API_ARCHITECTURE_PLAN.md) "P2a 전환 절차"

---

## 4. 역할 기반 접근 제어(RBAC) — 누가 무엇을 할 수 있나

세 앱이 **하나의 인증**을 쓴다. Supabase JWT 로 사용자를 특정하고, `public.users.role` 이
무엇을 할 수 있는지 정한다. 가드는 `apps/api/app/core/authz.py` 하나다.

| 역할 | 들어갈 수 있는 곳 | 판정 |
|---|---|---|
| `tourist` | 관광객 앱 | 기본값. 익명(게스트) 세션도 여기 속한다 |
| `merchant` | `/merchant` 사장님 콘솔 | `require_role("merchant")` |
| `admin` | `/admin` 관제 대시보드 | `require_role("admin")` — 사장님 콘솔에는 못 들어간다 |
| `developer` | 전부 + `/dev` | 모든 `assert_role` 을 통과한다 |

**역할과 소유권은 다른 축이다.** `merchant` 는 "콘솔에 들어갈 수 있다"만 뜻하고,
**어느 가게를 다루는가**는 `facility_owners` 가 정한다(`require_facility_owner`).
이게 없으면 아무나 남의 가게 좌석 상태를 방송할 수 있고, 그 방송은 `evidence_tier='verified'`
로 학습 데이터에 들어간다(CONGESTION_TRUST_SPEC).

**역할 판정은 DB 조회 + 30초 캐시**다. JWT 커스텀 클레임을 쓰지 않는 이유는 토큰 갱신(최대
1시간)까지 구 역할이 남아 **권한 회수가 늦어지기** 때문이다. 임명·회수 API 가 해당 사용자
캐시를 즉시 무효화한다.

### 예외 하나 — 세션이 없는 기계 호출자

스케줄러(Supabase pg_cron, GitHub Actions)는 Supabase 세션을 가질 수 없다. 이들만
`X-Service-Token`(구 `X-Admin-Authorization` 도 수용) 공유 토큰을 쓰며,
`require_machine_or_role` 을 건 **수집 트리거 한 경로**에서만 유효하다.

| | 폐지된 구 방식 | 지금의 서비스 토큰 |
|---|---|---|
| 토큰 위치 | `NEXT_PUBLIC_*` — 정적 번들에 노출 | 서버 env / Vault / Actions Secret 전용 |
| 통하는 범위 | 관리자 API 전체 | `/api/v1/area-demand/snapshots/collect` 하나 |
| 사용자 특정 | 불가(소유권 검사 불가) | 불필요(사람이 아님) |

> 폐지 이력: 사장님 `X-Merchant-Token` 은 `LEGACY_CONSOLE_TOKENS=false` 로 꺼져 있고,
> 관리자 비밀번호(`NEXT_PUBLIC_ADMIN_PASSWORD`)와 프런트 미러 토큰은 제거됐다.

**관광객 세션 생애주기** — 마찰 없는 진입이 설계 목표다.

```
SessionBootstrap: 익명 세션 자동 발급
        │
        └─ signInOAuth → 소셜 계정으로 로그인(계정 전환). 처음이면 새 계정 생성
                          진입점: /login 의 'SNS 계속하기' · 마이페이지 AccountSection
                          → POST /api/v1/account/merge-guest 로 게스트 데이터 소유증명 승계
                          → lib/userData.ts 가 이전 사용자 개인 데이터만 allowlist 로 삭제
                             (언어·지도뷰·PWA 스누즈 같은 '기기 설정'은 보존)
```

> **identity 연결(`linkIdentity`)을 쓰지 않는 이유**(2026-08-27): 연결을 먼저 시도하면, 이미 그
> 소셜 계정으로 가입한 사용자는 `identity_already_exists` → 콜백 자동 폴백 → **프로바이더 2회 왕복**이
> 된다(계정 선택 화면이 두 번 뜬다). 재방문자는 전부 이 경로다. 그래서 `/login` 과 마이페이지 모두
> 처음부터 `signInOAuth` 로 1회에 끝낸다.

> **소셜 프로바이더 상태**: 구글 정상. **카카오는 KOE205 로 막혀 있다** — Supabase Auth 가
> `account_email` scope 를 서버에 하드코딩해 항상 요청하는데(대시보드에 Kakao Scopes 칸이 없고,
> 코드의 `options.scopes` 는 대체가 아니라 **덧붙기**다), 그 동의항목은 카카오 비즈 앱 전용이다.
> 업스트림 이슈 supabase/supabase#36878 미해결. **카카오 '개인 개발자 비즈 앱 전환'** 이 선행되어야
> 한다. 코드는 프로바이더 무관하게 준비돼 있어 승인 후 별도 수정이 필요 없다.

**보안 원칙 (코드에 강제되어 있음)**

- `ADMIN_API_TOKEN`·`JWT_SECRET`은 기본값 없는 필수 env — 비어 있으면 **부팅 실패**
  (빈 토큰이면 `Bearer ` 만으로 서비스 토큰 가드가 뚫린다)
- 서비스 토큰은 **절대 `NEXT_PUBLIC_` 으로 미러하지 않는다** — 그 순간 다시 공개된다
- 브라우저 번들에 `service_role` 키를 절대 두지 않음 — 관리 작업은 반드시 백엔드 경유
- CORS: `ALLOWED_ORIGINS`가 명시 목록이면 엄격 모드(credentials 켬),
  `*`면 credentials 끔 (와일드카드 + credentials는 CORS 표준 위반)
- IDOR 가드: 본문 `user_id`가 토큰 주체와 다르면 403

---

## 5. 기능 카탈로그 — 화면 ↔ API ↔ 서비스

### 5.1 관광객 앱

| 화면 | 기능 | 호출 API | 핵심 서비스/모듈 |
|---|---|---|---|
| `/` | 랜딩 | — | — |
| `/guide` | 서비스 소개 6개 장면·전체 기능·체험 링크 (랜딩/내비게이션 `?`에서도 대화상자로 열림) | 소개 전용 API 없음 | `components/guide/GuideContent.tsx` · `GuideProvider.tsx`, ko/en/ja/zh |
| `/setup` | 온보딩 Cold Start (카테고리·도보시간·체류시간·음식취향) | `POST /track` (분석) + Supabase 직접 `users.preferred_categories` UPDATE (로그인 상태일 때만, 실패해도 진행) | `lib/travelContext.ts` `lib/analytics.ts` |
| `/main` | 홈 — 혼잡 지도·날씨·축제·화장실·주차·진행중 여정 | `GET /infrastructures` `/weather` `/events` `/restrooms` `/freshness` `/area-demand/parking-lots` | `facility_cache` `weather_service` `restroom_service` `parking_demand_service` |
| ″ | 핀·검색·저장으로 연 카드의 소개글 — 목록(`GET /infrastructures`)은 싣지 않는다(`overview` 는 null) | Supabase 직접 `facilities` 한 행(`overview`·`features->overview_i18n`), 관광공사 장소만 | `lib/usePlaceTexts.ts` · `lib/placeTexts.ts`(앱 공용) — 내부 지역(서울)은 `GET /internal/regions/{region}/infrastructures` 가 글을 함께 준다 |
| ″ | **추정 모드 피드**(실측·예측이 없는 시설의 '추정' 혼잡) | `GET /congestion/estimates` (공개·캐시는 다음 10분 수집 뒤 5분까지, 수집이 새 값을 저장하면 바로 다시 계산. `routers/infrastructures.py`) | `congestion_estimator_service` ← `area_demand_snapshots`(주차 10분) + 관광 집중률 · 웹은 `lib/congestionEstimate.ts` |
| ″ | 히트맵 + 시간대별 AI 예측 타임슬라이더 | `POST /predict/batch` | `predict_service` |
| ″ | 지도 위 추천 바텀시트 (수락·거절) | `POST /recommendations` `/recommendations/by-type` `/recommendations/accept` `/recommendations/reject` | **SPOT 엔진** `feedback_service` — 수락은 `recommendation_id` 가 있으면 노출된 그 추천 행을 수락으로 갱신하고 취향 +10%(응답 `updated_vector`), 없으면 예전처럼 원본=추천 행을 넣는다(2026-10-31) |
| ″ | 음성 비서 | `POST /voice/turn` | `voice_intent_service` + `lib/voice/voiceCommands.ts` |
| ″ | 진행중 여정의 자연어 현장조건 변경 (`ActiveJourneyCard`) | `POST /travel-context/parse` | `travel_context_parser` |
| ″ | 검색 — 로컬 0건일 때만 외부 조회 | `GET /search/places` (Kakao) | `kakao_place_search_service` |
| `/explore/recommend` | **대안 추천 (핵심)** | `POST /recommendations` | **SPOT 엔진** |
| ″ | 추천 사유·비교 설명 (`RecommendationComparison`) | `POST /recommendations/{id}/explain` | `reason_service` `recommendation_explanation_service` |
| ″ | 수락 / 거절 / 만족도 피드백 | `POST /feedback` | `feedback_service` `preference_vector_service` |
| ″ | 자연어 취향 입력 | `POST /preferences/parse` | `preference_nlp_service` |
| ″ | 영업 상태 확인(영업 중·닫힘 — 계정 로그인 필수. 게스트 403 · 같은 네트워크 다른 계정 429 면 답은 그 화면에만 적용) | `POST /reports/availability` | `availability_service` |
| `/course` | 멀티스톱 분산 코스 | `POST /courses/plan` (구 번들은 `POST /courses/recommend`) | 누적 도착시각 기반 SPOT 반복 · 자리마다 현재 위치 기준 후보 재선정 |
| ″ | 자리 고정·대안 갈아끼우기 | `POST /courses/plan` 의 `pins` | 고정된 자리 뒤를 다시 그리디 (§6.1) |
| `/waiting` | 스마트 줄서기 보드 — 4유형 섹터별 '도착 시점 대기' 순 | `POST /recommendations/by-type` (유형당 1회) | SPOT `breakdown.waitTime/travelTime` 재사용 (새 예약 백엔드 없음) |
| `/saved` | 저장한 장소 (목록은 로컬) | `POST /feedback` | `lib/savedFacilities.ts` |
| `/mypage` | 취향 레이더 · 임팩트 요약 · 실험실 대기 수 | `GET /users/me/vector` `/impact/summary` `/lab/pending/count` | `preference_vector_service` |
| `/mypage/coupons` | 내 쿠폰함 | `GET /coupons/mine` · `POST /coupons/{id}/use` | `coupon_service` |
| `/mypage/impact` | 내 여행 임팩트 | `GET /impact/summary` | 길안내 출발(같은 시설·같은 날 1회)·도착 확인(`arrivals_confirmed`)·혼잡회피·쿠폰 — 값이 0 이거나 근거가 없는 타일은 그리지 않는다 |
| `/mypage/lab` | **거절 실험실** | `GET /lab/pending` · `POST /lab/{id}/reason` · `.../reason/classify` · `.../skip` · `.../hide` | `lab` 라우터 + LLM 분류 |
| `/mypage/settings` | 회원 탈퇴 | `DELETE /account/me` | `account` 라우터 |
| `/account/business` | 역할 신청 — 제출·내역·**철회·수정** | `POST /account/verification-requests` · `GET …/mine` · `PATCH …/{id}` · `POST …/{id}/withdraw` | `account` 라우터 (심사는 `/dev` — §5.4) |
| 추천 카드(전역) | 최적 방문 시각 · 골든아워 배지 | `GET /predict/day` · `/predict/golden-hour` | `predict_service` |
| 전역 | 혼잡 제보(계정 로그인 필수 — 게스트는 403) | `POST /reports/congestion` | `congestion_evidence` |
| 전역 | 방문 결과 기록(체감 혼잡 포함 — 게스트 답은 그림자 저장, 응답 `crowd_answer`, §7.1) | `PATCH /recommendations/{id}/outcome` | `recommendationOutcomes.ts` (오프라인 큐) |
| 전역 | 사용성 트래킹 | `POST /events/track` | `tracking` (무인증, IP 쿨다운) |

- **`/explore/map` 은 더 이상 화면이 아니다.** 히트맵·예측 타임슬라이더가 `/main` 으로 이식되면서
  중복이던 `CongestionMap` 을 제거했고, 지금 `app/explore/map/page.tsx` 는 `/main` 으로 보내는
  리다이렉트 스텁뿐이다(구 링크·북마크 보호용).
- `GET /search/keyword`(TourAPI 키워드 폴백 + `search_rewrite_service`)와 `POST /search/ingest-request`
  (적재 요청 큐잉)는 **백엔드에는 살아 있지만 현재 웹에서 호출하는 지점이 없다.** 지도 검색이
  Kakao `GET /search/places` 로 옮겨 가면서 끊겼다 — 관리자 승인 큐(§5.3)는 그대로 동작한다.
- **추정은 관측 자리에 들어가지 않는다**(2026-09-20). `GET /congestion/estimates` 는 `/infrastructures`
  와 **따로** 받는다 — 시설이 어느 경로(API·Supabase 폴백·캐시)로 그려졌든 같은 추정을 덧씌우기
  위해서다. 응답의 `level` 은 `congestionLevel`·`baseCongestion` 에 절대 섞이지 않고,
  **'추정' 배지로 시설 상세·추천 카드(`RecommendationCard`)·`/course` 에만** 붙는다.
  **지도 마커는 추정으로 칠하지 않는다**(2026-09-20 `a64eb1c` 로 되돌림 — 마커 색은 관측/예측의 자리다).
  실측·예측 값이 있으면 웹이 추정을 숨긴다(측정 > 예측 > 추정). 구 서버의 404 는 '추정 없음'으로 처리한다.
- **역할 신청은 `pending` 인 동안만 신청자가 손댈 수 있다.** 철회는 `status='withdrawn'` 으로 남고
  (`role_audit_log` 에는 적지 않는다 — 철회는 심사가 아니다), 수정은 연락처·사업자번호·증빙을
  바꾼다. **`facility_id` 만은 수정할 수 없다**(422) — 연결을 바꾼 뒤 승인받으면 심사자가 본 가게가
  아닌 곳에 소유권이 붙기 때문이다. 게스트 세션은 둘 다 403.

**거절 실험실**(`/mypage/lab`)은 이 제품 특유의 기능이다 — 거절한 추천의 사유를
나중에 되묻고, **답한 만큼만 1회** 취향 벡터에 반영한다. 무응답 거절이 선호를
잘못 학습시키는 것을 막는 장치다.

#### 5.1.1 홈 상단 칩 — 두 의미 그룹의 색 체계

`/main` 검색창 오른쪽 칩들은 **역할이 다른 두 묶음**이 세로로 쌓인 구조다. 둘을 색으로
가른다(2026-08-27). 지도 위에 떠 있는 반투명 칩이라 테두리만으로는 구분이 안 되므로,
**꺼져 있을 때도 보이는 요소**(카테고리 아이콘 / 토글 앞의 점)에 그룹 색을 얹는다.

| 그룹 | 행 | 의미 | 색 | 항상 보이는 신호 |
|---|---|---|---|---|
| A | 카테고리 칩 (`filters`) | **무엇을 찾을지** | 금(`gold`) | 아이콘 `text-gold/55`, 왼쪽 `border-gold/70` 띠 |
| A | 음식분류 칩 (`cuisineChips`, `음식점`일 때만) | 위 행의 하위 분류 — 의미를 공유 | 금(한 단계 옅게) | 테두리 `border-gold/25`, 같은 금색 띠 |
| B | 레이어·조건 토글 (히트맵·배리어프리·주차·반려동물) | **추가 조건 적용** | 청록(`jade`) | 앞의 점 `bg-jade/45`, 왼쪽 `border-jade/70` 띠 |

- 히트맵 칩은 이전에 홀로 주칠(`terracotta`)이었다 — 같은 줄에서 혼자 튀어 그룹이 깨졌다.
  칩 색은 B 그룹(청록)을 따르고, '혼잡'이라는 의미는 🔥 이모지와 **켜졌을 때의 주칠 맥동 점**이
  계속 전달한다.
- 모바일 도구 시트(`showMobileTools`)의 같은 버튼들도 동일한 색을 쓴다 — 어긋나면 그룹 학습이 깨진다.
- **`/waiting` 진입 칩은 이 줄에서 제거했다**(2026-08-27). 토글이 아니라 화면을 아예 떠나는
  내비게이션이라 '조건 적용' 그룹의 의미와 맞지 않았다. `/waiting` 은 하단 탭바로 그대로 간다
  (진입 경로가 탭바 하나로 단일화됨 — 데스크톱 칩·모바일 시트 양쪽에서 삭제).

### 5.2 사장님 콘솔 (`/merchant`)

| 기능 | API | 설명 |
|---|---|---|
| 내 가게 성적표 | `GET /merchant/stats?days=7\|30` | 노출(손님 화면에 뜬 추천 카드 `rec_shown` — 기록이 없으면 '추천 목록에 포함된 횟수')·길안내(손님·날짜당 1회)·도착 확인·쿠폰·제보, 직전 기간 비교·표본(`metrics`). 관리자·개발자 계정은 뺀다(`app/core/internal_accounts.py`) |
| AI 브리핑 | `GET /merchant/briefing` | `merchant_briefing_service` (LLM) |
| 셀프 타임세일 | `POST /merchant/timesale` · `/timesale/cancel` | 쿠폰율 즉시 상향 → **SPOT w₃에 직결** |
| 좌석상태 방송 | `POST /merchant/seat-status` | 30분 신선도 내 **실측으로 취급** (`verified` 등급) |

진입 경로는 `/mypage`(비즈니스 계정으로 전환) · `/mypage/settings` · `/merchant/dashboard`(가게 변경)
세 곳이다. 게이트(`/merchant`)는 전체화면이라 그동안 **어느 단계에서도 되돌아갈 수단이 없었다** —
역할이 없거나 가게 선택 전이면 브라우저 뒤로가기 외에는 갇혔다. 2026-08-27 에 상단 좌측 `← 나가기` 를 추가했고,
진입 분기(로그인 필요 · 역할 신청 · 최근 가게 · 가게 선택) 모두에서 노출된다(비밀번호 게이트는 08-28 RBAC 전환으로 폐지). 동작은 이력이 있으면
`router.back()`, 새 탭에서 직접 연 경우처럼 돌아갈 이력이 없으면 `/mypage` 로 보낸다.

### 5.3 B2G 관제 (`/admin`)

`/admin` 은 `/admin/dashboard` 로 보내는 리다이렉트이고, 권한이 없으면 `admin/layout.tsx` 가드가
`/admin/login` 으로 보낸다(앱 계정 로그인 — 관리자 전용 비밀번호는 08-28 에 폐지). 아래는 사이드바
(`AdminSidebar`) 순서대로다. 관제 화면은 관리자 API(`service_role` 경유)와 Supabase anon 읽기를 섞어 쓴다.

| 화면 | API | 설명 |
|---|---|---|
| `/admin/dashboard` | `GET /admin/dashboard/today` `/dashboard/briefing` `/metrics?days=8` `/metrics/trend?days=30` | 지표·추세·AI 브리핑 |
| ″ | `GET /admin/model-trust` | **모델 신뢰 패널** (§7.2) |
| ″ | `GET /admin/area-demand-reliability?hours=24` | **주차 수집 신뢰도 패널** — `alert.state`(§11) |
| ″ | `POST/PATCH/DELETE /admin/facilities` (`FacilityTable`) | 시설 등록·수정·숨김(`DELETE` 는 행을 지우지 않고 `is_active=false` + `features.manual_hidden`) |
| ″ | (쿠폰 정책 패널) `PATCH /admin/facilities/{id}` 의 `coupon_rate` | **POI별 할인율 조정 → 추천 순위 즉시 반영** |
| ″ | `GET /admin/dashboard/today` 의 `estimated` | **추정 모드** — 현장 관측이 없을 때 주차 실측 + 관광 통계로 읽을 때 계산한 추정 집계(`congestion_estimator_service`). 대시보드에서 **"24시간 모의 발생"·"주차 실측 기반 추정 적재(수동)" 두 버튼은 2026-09-20 제거**(D6 — 합성 로그로 화면을 채우지 않는다). 백엔드 엔드포인트(`POST /admin/simulate-peak`, `GET/POST /admin/congestion-estimates/parking-derived*`)는 잔존하나 호출하는 화면이 없다 |
| `/admin/engine-validation` | `GET /admin/engine-validation/seoul/summary?days=` | **실시간 데이터 리허설**(옛 '엔진 검증', 2026-10-31 S6 — **11-01 부터 developer 전용**: 이 절의 리허설 API 3종·`GET /engine-validation/seoul/status` 는 admin 에게 403, 메뉴·대시보드 링크는 개발자에게만. 수집 `POST …/collect` 는 기계 토큰 또는 developer) — 서울 실시간 도시데이터 실측 대비 추정 등급·전망 오차. 지표는 값·표본·기준·판정(`pass`/`fail`/`insufficient`/`report`)을 **항상** 함께 낸다(`engine_validation_metrics.py` — 최소 표본 36 버킷 = 10분 대상지 6시간 · 30분 대상지 18시간). **S4(11-01) 기준선 보완** — 지표 키는 그대로, 필드만 덧붙임: Spearman 은 시간대 평균(다른 날 LODO, `kst_calendar`)을 뺀 `anomaly_rho ≥ 0.10` 도 요구 · 30분 전망 MAE 는 목표 날짜 뒤 1/3 홀드아웃에서 학습 날짜 보정 곡선 대 학습 날짜 시간대 평균(`baseline_mae` 의 0.95배 이하, 지속 모델은 `oracle_reference_mae` 참고값) · 등급 일치는 `cohen_kappa`/`weighted_kappa_linear ≥ 0.20` 도 요구(`rank_mapped_*` 는 보고만). 응답에 더해진 `pipeline`(설정·키·원본 표 상태·사람 작업·호출 예산·대상지별 주기/신선도 기준/채움률·구역 표 행 수·마지막 시도)과 `decision_quality` — `services/crowd/decision_quality.py` 가 커밋된 S4 요약 `crowd/data/decision_quality/<cluster>.json`(스키마 `decision_quality_summary/2`, ≤ 16KB, 결정 행 없음)을 읽는다: 파일 없음 `not_evaluated`(S4 전과 같은 상수) · 전부 검사 통과 `evaluated`(권역 카드 — 실행 성격·V3/V4 배지·n·CI) · 하나라도 틀림 `invalid_summary`(숫자 없이 이유만, 5xx 아님). 운영 API 는 재생을 돌리지 않는다 — 판정 규칙은 `services/seoul_collection_status.py`: 신선도 기준 `max(30, 2×주기+8)`분(10분 30 · 30분 68), 채움률 분모 = max(창 시작, 그 대상지 첫 버킷)부터 차례였던 버킷 수(`counted_since_at`). 배너는 대상지 하나라도 마지막 시도가 실패면 경고. '가동 중' 문구는 쓰지 않는다 |
| ″ | `GET /admin/engine-validation/seoul/calibration?days=` | **보정 곡선 패널**(`SeoulCalibrationPanel`) — 주차 신호 → 실측 인파 단조 곡선. 관문(3일·300버킷·홀드아웃 MAE 개선) 통과 전에는 **항등**이라 값이 바뀌지 않는다 (`congestion_calibration_service`, 쓰기 없음). 최상위 `rank_gate`(S4, **보고 전용** — 홀드아웃 ρ ≥ 0.30 · 상수보다 나음 · 36점/5일, `enforced:false`)는 화면에 '순위 관문(참고 — 적용 기준 아님)' 행으로만 보이고 적용 관문 `assess()` 는 그대로다 |
| ″ | `GET /admin/engine-validation/seoul/alternatives?origin=` | **권역 대안 패널**(`SeoulAlternativesPanel`) — 홍대(`POI007`)·연남동(`POI073`)·합정역(`POI053`) 시연 권역의 실측 인파 비교("여기가 붐비니 저기로") |
| ″ | `GET /admin/impact?since=` (`ImpactWidget`) | **추천 수락 결과** — 재배치 = 수락 · 원본 ≠ 목적지 · 도착 확인. 도착 미확인·같은 장소 수락은 따로 센다. '예상 대기 차이(모델 추정)'는 재배치 건만. 내부 계정 제외, 표본 수를 함께 낸다(2026-10-31) |
| ″ | `GET /freshness` (`DataFreshnessBadge`) | TourAPI 마지막 동기화 |
| (화면 없음) | `GET /admin/metrics/guest-answers?days=` | **게스트 답 그림자 측정**(D3, 2026-10-31) — 게스트 대 계정 사용자·실측 일치율, 공유 네트워크 비율. 숫자만(행·계정·네트워크 키는 나가지 않음), 기간 1~30일(기본 14), 표본 30 미만이면 null + 이유. DB 함수(service_role)는 `20261031130000` |
| `/admin/infrastructure` | `POST /admin/facilities/{id}/congestion` | 혼잡 수동 입력 (`admin_override` · §7.1) |
| ″ | `GET /search/ingest-requests?status=pending` · `POST /search/ingest-requests/approve` | **검색 0건 → 승인형 배치 적재** 큐 |
| ″ | (Supabase anon 직접 조회 — `facilities` 페이지네이션 + `latest_congestion_for_facilities`) | 장소 목록·이상 혼잡 알림 |
| `/admin/simulator` | `GET /users/me/vector` | SPOT 시뮬레이터 (가중치 슬라이더 — 쓰기 없음) |
| `/admin/reports` | `GET /admin/metrics?days=28` + Supabase anon `congestion_logs` | 통계 리포트 (요일·카테고리 집계, AI 수락 추이) |
| `/admin/safety` | `GET /admin/safety/status` | 인파 안전 조기경보 — 최근 30분 관측만 판정에 쓰고, 관측이 없으면 '판정 불가'(`judgement`). 존마다 관측 시각·출처. 경보 기준 0.9(`ANOMALY_LEVEL`과 같음) |
| `/admin/report` | `GET /admin/metrics/trend?days=30` · `/admin/dashboard/today` · `GET /freshness` | 성과 리포트 — 의회·평가 제출용 인쇄물 |
| ″ | `GET /admin/reports/estimated?days=` (`estimated_report_service`) | **추정 일별 시계열** — 2026-09-20 신설. 이 글을 쓰는 시점에 웹 호출부는 아직 없다(다른 에이전트가 배선 중) |
| `/admin/support` | `GET/PATCH /admin/inquiries` | 문의 처리 |
| `/admin/settings` | `GET/PUT /admin/settings` + Supabase anon 카운트 | `system_settings` 단일 행(공지·임계치) · DB 통계 |

관제의 폐루프는 **관제 → 개입(쿠폰) → 효과 측정**으로 닫힌다.
쿠폰 정책 패널에서 할인율을 올리면 `coupon_rate`가 SPOT 인센티브 항에 즉시 반영되고,
그 결과가 **같은 대시보드 화면의** `ImpactWidget`("추천 수락 결과" — 재배치·예상 대기 차이(모델 추정), `GET /admin/impact`)으로
되돌아온다. 세 패널이 한 화면에 있는 것이 데모 동선의 전제다(`contest/DEMO_SCENARIO.md` §2).
`/admin/report` 는 그 지표를 인쇄물로 조립하는 별도 화면이고, 파생 불가능한 수치는 지어내지 않고 뺀다.

**엔진 검증의 수집 쪽은 화면이 아니라 기계가 부른다**(`routers/engine_validation.py`, 2026-09-20).
`POST /api/v1/engine-validation/seoul/collect` 는 Supabase pg_cron 이 10분마다 부르는 적재 경로이고
(§11), `GET /api/v1/engine-validation/seoul/status` 는 키 설정 여부·대상지·추정기 버전
(`ESTIMATOR_VERSION`)·마지막 수집 결과를 돌려준다. 둘 다 관리자/서비스 토큰이 필요하다(무인증 401).
수집 대상지는 코드 기본값 9곳이다(2026-10-31 S2 — 그 전 운영은 5곳). **홍대 권역** 홍대 관광특구·연남동·합정역
(실시간 주차장 0 → 추정치 없이 서울시 실측 인파만), **종로 유산 권역** 경복궁·북촌한옥마을·인사동·창덕궁·종묘,
**검증 지점** 명동·동대문(주차 각 5곳·8곳). 대상지별 주기는 설정 한 줄 `SEOUL_CITYDATA_TARGETS` 의 `이름@N+P`
표기로 정한다(10분 버킷 번호 n 이 `n % N == P` 일 때 부름) — 기본은 홍대 권역 매 10분 · 종로 `@3+1` · 명동·동대문 `@3+2`,
주 720 · 보충 최악 864회/일(한도 1,000). 빈 값은 503 `seoul_targets_missing`, 틀린 표기는 503 `seoul_targets_invalid`.
조회는 최대 4곳 동시, 조회 마감 45초 · 실행 전체 80초(pg_cron 요청 제한 90초 안). 서울을 부르기 전에 원본 표를
한 번 확인해 없으면 호출 0회로 `migration_not_applied`.
저장은 `seoul_citydata_snapshots` 전용 표이고 `congestion_logs` 와 섞지 않는다. 저장에 성공한 대상지는
`services/crowd/seoul_provider` 로 정규화(`CrowdObservation`, `zone_id` 예: `seoul:POI007`)해 `zone_crowd_snapshots` 에도
저장한다(이중 저장, `crowd/store`). 구역 표(`20261031120000`)가 아직 없으면 수집은 멈추지 않고 상태에만 남긴다.
원본 표 `20260920120000` 과 예약 `20260920121000`·`20260920140000` 은 운영에 적용돼 있다(2026-10-31 S0 점검 — 09-20부터 적재).

### 5.4 개발자 콘솔 (`/dev`)

`developer` 역할에게만 사이드바에 노출된다(관제 화면에는 운영 도구를 내보내지 않는다).

| 기능 | API | 설명 |
|---|---|---|
| 사용자 목록·역할 임명 | `GET /dev/users` · `PATCH /dev/users/{id}/role` | 마지막 developer 강등은 거부 |
| 소유권 직접 부여·회수 | `GET/POST /dev/facility-owners` · `DELETE /dev/facility-owners/{id}` | uuid 형식·`is_active` 를 먼저 본다 |
| 사업자 신청 심사 | `GET /dev/verification-requests` · `GET .../{id}/document` | 증빙은 서명 URL(300초) |
| 승인 — 신청에 가게가 붙어 있을 때 | `POST /dev/verification-requests/{id}/approve` | 그 시설에 소유권 부여 |
| 승인 — **가게가 없는 신청** | 〃 (본문에 기존 시설 id **또는** 새 POI 스펙) | 새로 만들 때 `features.origin='merchant_request'` + `verification_request_id` 를 박아 적재분과 구분한다 |
| 반려 · 감사 로그 · 최근 실패 | `POST .../reject` · `GET /dev/audit-log` · `GET /dev/failures` | 심사 이력은 `role_audit_log` |
| 접속·조작 기록 보기(`/dev/activity`, 11-12) | Supabase RPC `action_log_devices` · `action_log_rows`(API 아님) | developer 만(그 밖 42501). 쓰기는 브라우저가 `public.action_logs` 에 9칼럼 INSERT, 계정·IP 는 DB 트리거가 찍는다 — 상세는 `supabase/migrations/20261112090000_action_logs.sql` 머리 주석 · `lib/actionLog.ts` |

---

### 5.5 서울 내부 지역 (개발자 전용 — 2026-11-01 S3)

서울 테스트베드를 **developer 에게만** 두 번째 서비스 지역으로 보인다(그 밖의 역할은 경주만, 요청 0). 설계는 `SEOUL_TESTBED_PLAN.md` §6 'S3'.

| 무엇 | 어디 | 비고 |
|---|---|---|
| 지역 판정 | `app/core/region.py` `resolve_request_region` | 헤더 `X-NextSpot-Region` 은 요청일 뿐 — `users.role` 이 developer 일 때만 받아들인다. 헤더가 없으면 I/O 없이 gyeongju. service_role 시설 읽기는 `apply_region`·`run_region_scoped`(빠진 곳은 `tests/structure/test_facility_region_scope.py` 가 잡는다). 지역 열이 없으면(42703) 경주는 거르지 않고 읽고 서울은 빈 값 |
| 내부 지역 API | `GET /api/v1/internal/regions` · `…/{region}/infrastructures?type&min_lat&max_lat&min_lng&max_lng` · `…/{region}/zones` (`routers/internal_regions.py`) | developer 외 403, 모르는 지역 404, `Cache-Control: private, no-store`, 접근 감사 로그. 일부 구역만 관측된 시설은 단계 없이 관측 시각만 |
| 지역을 따르는 기존 API | `/recommendations`·`/by-type`·`/{id}/explain`·`/accept`·`/reject`·`/{id}/outcome`·`/feedback`·`/courses/plan`·`/courses/recommend` | 캐시 전에 지역을 정한다. by-type·코스 캐시 키는 경주가 아닐 때만 `('region', r)` 를 더한다. 서울 outcome 은 체감 혼잡을 버리고 `crowd_answer=not_recorded_region` |
| 서울에서 막힌 쓰기 | 제보(404) · 쿠폰 발급·목록 · 사장님 타임세일·자리 · 계정 인증(422) · dev 소유 승인(409/422) · admin 시설 수정 · 검색 적재 승인(같은 422) | DB 트리거도 자식 표 6곳에서 서울 시설 id 를 거절한다 |
| 엔진 | `services/crowd/zone_evidence.py` → `congestion_evidence.py` · `spot/score.py` | 구역 실측 = `measured_rules`(§7.1). 경주는 이 경로를 한 번도 부르지 않는다(`ZONE_EVIDENCE_REGIONS={'seoul'}`) |
| `/health` | `capabilities.region_isolation = 1` | region-guard 가 이 값으로 격리를 아는 API 인지 본다 |
| 웹 | `lib/regionContext.tsx`(RegionProvider) · `regionState.ts` · `regionPacks.ts` · `regionHeaders.ts` · `components/RegionSwitcher.tsx` · `components/shell/RegionBadge.tsx` | `/internal/regions` 는 developer 일 때만(저장된 선택 확인 · 스위처 · 5분/포커스 재확인). api-client 는 내부 지역일 때만 헤더를 붙인다. 내부 지역 기기 캐시는 키 뒤 `__<지역>`, 계정 전환·권한 회수 때 지운다. 내부 지역에서는 분석 이벤트를 보내지 않는다. `/`·`/guide`·`/admin`·`/merchant`·`/dev` 는 항상 경주 |
| 화면 | /main(지도 구역 원) · /waiting(가까운 구역 줄) · /course · /explore/recommend · /saved(북마크 지역 표시) · /mypage | 서울에서 숨김: 날씨·축제·주차·발견·외부 검색·예보 띠·공유·제보·체감 혼잡 질문·타임세일·자리 칩·쿠폰함 링크 |

## 6. 추천 파이프라인 — `POST /recommendations/by-type`

핵심 엔드포인트의 실제 흐름. 순서에 의미가 있다.

```mermaid
flowchart TB
    A["요청: user_id · 좌표 · 시설타입 · context"] --> B{"IDOR 가드<br/>user_id == 토큰 주체?"}
    B -->|불일치| X["403"]
    B -->|일치| C["사용자 + 전체 시설 병렬 조회"]
    C --> D["1차 필터<br/>타입 · 제외목록 · context 조건"]
    D --> E["머천트 오버레이<br/>타임세일 쿠폰율 · 좌석상태"]
    E --> F["보행 경로 일괄 계산<br/>(N+1 제거)"]
    F --> G["2차 필터<br/>도보시간 초과 · 도착시점 확정휴업 제외"]
    G --> H["선호벡터 1회 조회<br/>(없으면 Cold Start 생성·업서트)"]
    H --> I["혼잡도 일괄 조회"]
    I --> J["후보별 SPOT 채점 (병렬)"]
    J --> K["정렬: 점수 ↓ → 거리 ↑ → id"]
    K --> L["상위 N개 사유 생성"]
    L --> M["recommendations 스냅샷 저장<br/>방문 결과와 조인 가능한 UUID 발급"]
```

### SPOT 채점 내부 (`spot/score.py`)

```
1. 취향 일치      preference.py — 8차원 코사인 (barrier_free는 features로 브리지)
2. 이동 시간      travel.py — 번들된 OSM 보행 그래프 최단경로(그래프 밖은 Haversine 도보환산)
3. 도착시점 혼잡  ★ arrival = 출발시각 + 이동시간   ← 이 제품의 정체성
                  ├ 신선한 실측 있음 → measured (그대로 사용)
                  └ 없음             → sklearn 예측
                     ├ + TourAPI 집중률 25% prior (이름 정확매칭 후보만)
                     └ + 축제 혼잡 보정 (거리감쇠 가중, cat2=A0207 축제만)
4. 대기 시간      wait_time.py — 도착시점 혼잡 → 대기 분 (피크판정은 KST)
5. 인센티브       0.5·min(1, coupon_rate/20%) + 0.5·max(0, 원본혼잡 − 도착시점혼잡)
6. 종합·정규화    (0.4·pref − 0.4·time + 0.2·incent + 0.4) / 1.2  →  [0,1]
```

**시각 규약** — 모델 입력 `hour`는 **UTC**(학습 계약), 영업 피크 판정은 **KST**.
호스트 타임존이 흔들려도 결과가 변하지 않도록 명시적으로 처리한다.

**`scoring_mode` 3종** — 응답에 실려 프런트 라벨을 결정한다.

| 모드 | 조건 | 사용자에게 보이는 것 |
|---|---|---|
| `measured_rules` | 신선·신뢰 실측 존재 | 혼잡 회피는 순위에 반영, **대기 숫자는 비노출** |
| `model` | 검증된 모델 추론 | 'AI 예측' 라벨 + 대기시간 |
| `degraded_rules` | 검증된 모델 없음 | 혼잡·대기 **완전 제외**, 이동시간만 |

> **정직한 데이터 표시 원칙** — 정성 실측을 인원수로 합성하지 않고,
> 로그 없는 시설을 `0.0` 실측처럼 팔지 않으며, 예측값에는 반드시 'AI 예측' 라벨을 단다.
> 응답의 `breakdown`이 점수 분해를 전부 노출해 추천 사유가 검증 가능하다.

### 6.1 분산 코스 재계획 — `POST /courses/plan` (`routers/courses.py`)

코스는 한 번 뽑고 끝나는 목록이 아니라 **자리(slot) 단위로 다시 짜는** 대상이다.
자리마다 "지금 서 있는 자리"(직전 정류지 좌표 + 누적 도착 시각)를 기준으로 후보를 다시 추린다.
최대 정류지는 `MAX_STOPS = 3`, 한 자리에 함께 실어 보내는 차점 후보는 `MAX_ALTERNATIVES_PER_STOP = 3`
(채점은 이미 끝나 있어 추가 연산이 없다).

| 응답 필드 | 무엇 |
|---|---|
| `stops[].alternatives` | 그 자리의 차점 후보 — 화면에서 바로 갈아끼운다 |
| `slot_outcomes[]` | **자리마다 왜 그렇게 됐는지**. `filled` · `no_candidate_of_type` · `closed_at_arrival` · `late_night_unconfirmed`(심야 + 영업 미확인) · `over_time_budget` · `pin_unavailable` |
| `plan_id` | 선택된 시설 id 열의 sha256 앞 16자. 프런트가 "정말 바뀌었는지"를 추측이 아니라 사실로 판정한다 |

- 요청의 `pins`(`{order, facility_id}`)로 자리를 고정하면 그 자리 후보는 1개가 되고, **뒤 자리의
  출발점과 누적 도착 시각이 실제로 달라져** 나머지가 다시 그리디로 채워진다. `max_length=MAX_STOPS` —
  자리 수를 넘는 핀은 받지 않는다(상한이 없던 시절 같은 `order` 를 반복해 보내 후보 풀만 부풀릴 수 있었다).
- **코스가 비어도 이유를 돌려준다.** 후보가 0곳이어도 `slot_outcomes` 는 자리 수만큼 나가고,
  고정한 자리는 고정 사실을 그대로 전한다.
- 최상위 응답이 배열인 `POST /courses/recommend` 는 **구 번들 호환용으로 유지**한다. Vercel(정적
  export)과 Render 의 배포 시점이 달라 새 API 가 먼저 뜨는 창이 생기는데, 그때 구 번들의
  `Array.isArray(data) ? data : []` 가 장애를 '갈 곳 없음'으로 보이게 만들기 때문이다.

---

## 7. 신뢰 폐루프 — 이 프로젝트에서 가장 정교한 부분

"합성 데이터로 만든 모델이 실측인 척하지 않게" 하기 위한 2단 게이트.

### 7.1 혼잡 근거 등급 (`congestion_evidence.py`)

```
single_report   → 지도 표시 O, 순위 반영 X
corroborated    → 순위 반영 O  ┐ 단, 30분 이내(RANKING_FRESHNESS)일 때만
verified        → 순위 반영 O  ┘
seed/simulated  → 공개 조회에서 아예 제외 (개발 이력으로만 보존)
```

`latest_congestion_for_facilities` RPC가 **DB 레벨에서** 이 필터를 강제한다.
애플리케이션 버그가 나도 seed 데이터가 '지금 혼잡'으로 새어 나갈 수 없다.

**수집 경로 3개** — 마이그레이션 `20260820123000`이 연결했다.

| 출처 | 등급 | 경로 |
|---|---|---|
| 사용자 혼잡 제보(계정만 — 게스트 403 · 사용자·시설당 5분 · IP·시설당 30분 한 계정, 2026-10-30) | `single_report` → 교차검증 시 `corroborated` | `POST /reports/congestion` → `correlate_congestion_report_evidence` |
| 방문 후 체감 혼잡(계정 사용자 · 게스트는 아래) | 투영 | `recommendation_outcomes` → `project_outcome_congestion_log` |
| 사장님 좌석 방송 | `merchant_report` / `verified` | `POST /merchant/seat-status` |

- **게스트의 방문 후 체감 혼잡은 그림자로만 받는다**(D3, 2026-10-31 `20261031130000`). BEFORE 트리거가
  `auth.users.is_anonymous` 로 답을 한 번 분류해 `recommendation_outcomes.observed_answer_mode` 에 남긴다
  (`registered` / `guest_shadow` / `guest_live` — API 값을 믿지 않고, auth 행이 없으면 게스트). `guest_shadow` 는
  `congestion_logs` 로 투영하지 않으므로 지도·순위·corroborated 어디에도 들어가지 않는다. 계정 사용자 동작은 그대로다.
- 실시간 스위치 `GUEST_CROWD_ANSWERS_LIVE`(기본 꺼짐)를 켜면 `guest_live` 가 되고, 게스트끼리만의 일치는 서로 다른
  네트워크 키 2개 이상이거나 ±30분 같은 단계의 verified 실측이 있어야 corroborated 가 된다.
- **1인 1표**: 같은 IP·같은 장소 30분 한 계정 규칙(10-30 제보 경로)을 **게스트** 방문 답에도 건다(+ 같은 게스트·장소 30분 쿨다운). 등록 사용자 방문 답은 제한 없음 — `app/core/report_slots.py`. 막히면 평가만 저장하고 응답 `crowd_answer` 로 알린다(`not_recorded_shared_network` · `not_recorded_cooldown` · `not_recorded_pending_migration`). 인메모리 IP 표는 창 + 최대 1분 뒤 지운다
  로 공용화(원본 IP 는 이 프로세스 메모리 표의 키로 최대 30분만 있고 DB·로그에 없다). 막히면 429 대신 평가만 저장하고
  응답 `crowd_answer` 로 알린다(오프라인 큐가 멈추지 않게).
- **네트워크 키**: `app/core/network_key.py` 가 IPv4 /24 · IPv6 /64 대역을 서버 비밀값(`NETWORK_HASH_SALT`, 없으면
  `JWT_SECRET` 에서 파생)으로 HMAC 한 32자만 넘긴다. 게스트 답에만 남고 30일 뒤 pg_cron `nextspot-network-hash-retention`
  (§11)이 지운다. 측정은 `GET /admin/metrics/guest-answers`(§5.3).

**여기에 더해 관리자 개입 1개** — 수집이 아니라 사람이 슬라이더로 넣는 값이라 따로 센다.

| 출처 | source · 등급 | 경로 |
|---|---|---|
| 관리자 수동 혼잡 입력 | `admin_override` · `single_report` | `POST /admin/facilities/{id}/congestion` (`/admin/infrastructure`) |

- `source` 를 `event` 에서 **`admin_override`** 로 분리한 것은 마이그레이션 `20260906120000` 이다.
  그전에는 `20260819120000` 이 `event` 를 운영 검증 소스로 백필해, source 만 봐서는 '측정된 이벤트
  관측'과 '사람이 넣은 값'을 구분할 수 없었다. 과거 `event` 행은 추측해서 다시 쓰지 않는다 —
  **구분이 되는 것은 이 시점 이후부터다.**
- 등급이 `verified` 가 아니라 **`single_report`** 인 이유: `scripts/train.py` 가 `verified`·`corroborated`
  행을 그대로 학습 정답으로 넣는다. 관측된 적 없는 숫자가 모델의 정답이 되면 안 된다
  (`NEVER_TRAINABLE_SOURCES = {seed, simulated, admin_override}` 로 이중 차단).
  **표시에는 그대로 반영된다** — `latest_congestion_for_facilities` 의 source 필터는 거부목록
  (`seed`·`simulated`)이라 `admin_override` 는 통과하고 tier 허용목록에도 든다.

### 7.2 모델 승격 게이트 (`predict_service.py`)

로컬 pkl 파일은 저장소에 없고, 운영 추론은 **검증된 Storage 아티팩트만** 쓴다.
비공개 Storage(`recommendation-models` 버킷, `public=false`)의 아티팩트가
`model_registry.status='active'`이고 아래를 **전부** 통과해야 메모리에 올라간다.

```
sha256 형식 검증 · feature_schema_version == "congestion-v1:type-hour-dow"
real_data_count      ≥ 300        holdout_n              ≥ 60
MAE                  ≤ 0.15       baseline_improvement   ≥ 20%
타입별 관측수        ≥ 50 (활성 타입 전부)
source_composition 에 synthetic/seed/simulated/single_report 가
                   하나라도 포함되면 → 거부
```

- 활성 모델은 **항상 하나** — 부분 유니크 인덱스 + `promote_recommendation_model` 단일 트랜잭션
- **5분 폴링**으로 새 버전 감지. 검증 실패 시 **기존 정상 스냅샷 유지**
- 검증된 모델이 없으면 → `degraded_rules`로 정상 기동 (서비스는 절대 죽지 않는다)
- 학습은 매주 월요일 03:00 KST GitHub Actions (`train-recommendation-model.yml`)

---

## 8. LLM 보조 레이어 — 항상 '보조'

`services/llm_client.py` — 제공자 독립 OpenAI 호환 어댑터. 기본 **Upstage Solar (`solar-pro3`)**.

**설계 원칙: 무해 폴백.** 전신 InduSpot에서 Vertex Gemini를 제거했던 이유(외부 의존·데모 리스크)를
코드 주석이 명시적으로 기억하고 있다 — *"LLM은 항상 보조다. 주 경로를 LLM으로 바꾸는 변경은
이 원칙 재검토 후에만."*

```
LLM_ENABLED 꺼짐 또는 LLM_API_KEY(옛 UPSTAGE_API_KEY) 미설정 → is_enabled() False → 네트워크 없이 즉시 None
타임아웃(3초) / HTTP 오류 / JSON 파싱 실패 → 전부 None
                    ↓
   호출자는 기존 결정적 경로(키워드 분류기·템플릿)를 그대로 사용
   ⇒ LLM 장애가 기능 장애로 승격되지 않는다
```

**소비 지점 9곳** — 모두 결정적 폴백을 가진다.

| 모듈 | LLM 역할 | 폴백 |
|---|---|---|
| `reason_service` | 추천 사유 문체 다듬기 | 결정적 한국어 템플릿 |
| `voice_intent_service` | 음성 의도 분류 | 키워드 분류기 |
| `preference_nlp_service` | 자연어 취향 파싱 | 한국어 키워드 규칙 |
| `travel_context_parser` | 현장 조건 파싱 | allowlist 규칙 |
| `search_rewrite_service` | 검색 0건 질의 재작성 | 빈 결과 |
| `recommendation_explanation_service` | 상세 설명 | 템플릿 |
| `briefing_service` / `merchant_briefing_service` | 관제·사장님 브리핑 | 수치 요약 |
| `festival_summary_service` | 축제 요약 | 원문 |
| `lab` 라우터 | 거절 사유 분류 | 사용자 선택 |

비용 방어: 무인증 검색 경로에는 **IP 분당 리밋 + 전역 일일 예산 캡**
(`SEARCH_REWRITE_DAILY_BUDGET`, 기본 200회, KST 리셋) 2중 장치. `/travel-context/parse`(무인증)·`/preferences/parse`(게스트 허용)는
IP 분당 요청 리밋(30·20회 초과 → 429) + LLM 백스톱 전용 IP 리밋(분당 5회 초과 → LLM 없이 `gated`). 모든 LLM 호출은
`llm_client`의 전역 일일 예산(`LLM_DAILY_BUDGET`, 기본 2000회, KST 리셋)을 함께 쓴다 — 소진 시 결정적 경로. 리미터 공용 헬퍼는 `app/core/rate_limit.py`.

---

## 9. 외부 데이터 연동

| 소스 | 용도 | 키 없을 때 |
|---|---|---|
| **TourAPI** (한국관광공사) | POI 적재·상세·무장애·축제 조회 | 호출 시점에 한국어 오류 (부팅은 정상) |
| **기상청 단기예보** | 시간대별 날씨 칩 | `unavailable` 폴백 |
| **Kakao Local** | 좌표 검색·화장실·POI 보강 | 해당 기능 비활성 |
| **OSM 보행 그래프**(번들, 외부 호출 없음) | 실경로 도보 시간 | 그래프 범위 밖은 **Haversine 직선거리 도보 환산** |
| **Kakao Maps SDK** | 프런트 지도 | — |
| **LOCALDATA** (행안부) | 인허가 기반 영업상태 검증 | 배치 미실행 |
| **경주 ITS 공영주차 실시간** | 주변 권역 수요 + **추정 모드의 주차 성분**(0.7 가중) | 수집 중단 → 스냅샷이 낡으면 추정을 **만들지 않는다**(빈칸) |
| **서울 실시간 도시데이터**(서울시 열린데이터광장, OA-21285, 공공누리 제1유형) | 추정 엔진 **검증**·실시간 파이프라인 리허설(`/admin/engine-validation` '실시간 데이터 리허설') + 시연. 경주 서비스 화면에는 나오지 않는다 | `SEOUL_OPENDATA_KEY` 없으면 503 `seoul_key_missing` — 수집만 멈추고 서비스는 무관 |
| **Wikimedia** | 이미지 보강 | 기본 이미지 |
| **Upstage Solar** | LLM 보조 | 결정적 경로 (§8) |

**모든 외부 연동이 무해 폴백을 가진다** — 키 하나가 빠져도 서비스 전체는 계속 동작한다.
이것이 이 코드베이스에서 가장 일관되게 지켜지는 규칙이다.

---

## 10. 데이터 모델 (24 테이블 중 주요 표)

```
facilities ──┬── congestion_logs ────── (evidence_tier · source)   ※ facilities.region — 브라우저는 gyeongju 행만(RESTRICTIVE, 20261101090000), 자식 표는 서울 id 쓰기 거절
             ├── facility_source_refs   (TourAPI/LOCALDATA/Kakao 출처 추적)
             ├── merchant_timesales     (사장님 쿠폰율 상향)
             ├── saved_facilities
             └── recommendations ─── recommendation_outcomes ──┐
                                                               │ project_outcome_
                                                               │ congestion_log
                                          congestion_logs ◀────┘  (역류)

users ──┬── user_preference_vectors   (8차원, 수락 +10% / 거절 −5%)
        ├── user_feedback             (거절 실험실 원천)
        ├── user_coupons
        ├── inquiries
        ├── business_verification_requests  (역할 신청 — pending 동안만 본인이 철회·수정)
        ├── facility_owners                 (승인 결과 = 가게 소유권)
        └── role_audit_log                  (역할·소유권·심사 이력)

area_demand_snapshots ─── area_demand_snapshot_lots   (경주 ITS 주차 10분 실측 — AREA_DEMAND_SOURCE≠rpc 면 API 메모리 행렬로도 적재)
seoul_citydata_snapshots  (서울 실시간 도시데이터 10분 — 실측 인파 정답 + 같은 버킷의 우리 추정 level_est.
                           검증 전용, congestion_logs 와 분리. 마이그레이션 20260920120000)
zones ──┬── zone_crowd_snapshots      (공급원 무관 정규화 구역 혼잡 — 서울 수집기가 이중 저장. 경주 통신사도 같은 표)
        └── facility_zones            (시설 → 구역 매핑 — S3 에서 채움)
                           (20261031120000, RLS 켬 · service_role 전용, 서울 9곳 시드)
model_registry ──── Storage: recommendation-models (private)
tourism_concentration_forecasts · tourism_insight_snapshots   (TourAPI 데이터랩)
admin_ingest_requests   (검색 0건 → 승인형 적재)
app_events              (경량 제품 분석)
system_settings
```

**주요 DB 함수** — 비즈니스 규칙 일부가 의도적으로 DB에 있다.

| 함수 | 역할 |
|---|---|
| `latest_congestion_for_facilities` | 신뢰 등급·출처 필터를 **DB에서 강제** |
| `promote_recommendation_model` | 모델 활성화 (service_role 전용, 단일 트랜잭션) |
| `record_recommendation_outcome` / `project_outcome_congestion_log` | 방문 결과 → 혼잡 로그 투영(게스트 답은 `observed_answer_mode` 분류 트리거가 그림자로 남겨 투영하지 않음 — §7.1, `20261031130000`) |
| `correlate_congestion_report_evidence` | 제보 교차검증 → 등급 승격 |
| `region_isolation_status` / `region_guard_contain` | 지역 격리가 온전한지 카탈로그로 확인(1/0) / 격리 정책 복구 — service_role 전용, region-guard 가 부른다 |
| `zone_population_baseline` | 구역 '평소 대비' 기준선(표시 전용, service_role) |
| `apply_localdata_sync` | 인허가 데이터 동기화 (임시휴업 보존) |
| `handle_new_user` / `get_auth_user_role` | 가입 트리거 · RLS 역할 판정 |

---

## 11. 배치 자동화

| 워크플로 | 주기 | 하는 일 |
|---|---|---|
| `ci.yml` | push / PR | web(lint→typecheck→test→build) · api(ruff→pytest) · schema · e2e(Chromium 390px, 4로케일) |
| `ingest.yml` | 매일 04:00 KST | TourAPI POI 적재 (contentid upsert) |
| `train-recommendation-model.yml` | 매주 월 03:00 KST | 모델 학습 → 게이트 검증 → 승격 |
| `area-demand-alert.yml` | **매시 28분** 예약(GitHub 스케줄러 best-effort — 실측 3~6시간 간격) | 주차 실측 수집이 멈췄는지 감시 — Supabase PostgREST 로 `area_demand_snapshots` 최신 행을 직접 읽는다(35분 넘게 오래되면 `stale`, 읽지 못하면 `api_unreachable`, 200 인데 0행이면 `no_snapshot` — 모두 실패. 새 환경만 Variable `AREA_DEMAND_ALERT_ALLOW_EMPTY=true` 로 0행 통과). Supabase 시크릿이 없으면 예전처럼 `GET /admin/area-demand-reliability?hours=6` 의 `alert.state` |
| `collect-area-demand.yml` | 수동 | 주차 실측 수집 수동 복구(정기 수집은 Supabase pg_cron 10분 주기) |
| (워크플로 아님) Supabase pg_cron — **서울 실시간 도시데이터** | 10분(분 4·14·… 주 호출 / 9·39분 — :00·:30 버킷이 비었을 때만 보충) | `POST /api/v1/engine-validation/seoul/collect` 호출 → `seoul_citydata_snapshots` 적재(+ `zone_crowd_snapshots` 이중 저장). 어느 대상지를 부를지는 API 설정 `SEOUL_CITYDATA_TARGETS` 의 `이름@N+P` 주기가 정한다(§5.3). URL 은 Vault `nextspot_seoul_citydata_api_url`(호스트 = 싱가포르 Render API), 토큰은 경주 수집기와 같은 Vault 비밀을 **공유**한다(회전 한 번이면 둘 다 반영). 마이그레이션 `20260920121000`·보충 예산 `20260920140000` — **둘 다 적용됨**(2026-10-31 S0 점검) |
| (워크플로 아님) Supabase pg_cron — `nextspot-network-hash-retention` | 매일 03:37 KST(`37 18 * * *` UTC) | 게스트 답 네트워크 키(`recommendation_outcomes.observed_network_hash` · `congestion_logs.reporter_network_hash`)를 30일 지나면 NULL 로 지운다(답은 남는다). 마이그레이션 `20261031130000` — 원격 적용 대기 |
| `warmup.yml` (API Keep-Warm) | 10분 예약(best-effort — 실측 몇 시간 간격) | `/api/v1/warmup`(무인증 캐시 예열 — P3 배치 A 의 보행 목적지 사전 스냅 포함)·`/health` 호출. 혼잡 추정과 전망 백테스트는 이와 별개로 10분 주차 수집이 응답을 보낸 뒤 API 가 스스로 데운다(`warm_after_collection`) |
| `uptime.yml` | 수동 | 헬스체크(장애 진단용) |
| `deploy-verify.yml` (API Deploy Verify) | 수동(main 푸시 트리거는 Render Auto-Deploy 'On Commit' 확인 뒤 — 'After CI Checks Pass' 면 서로 기다려 배포가 막힌다) | main 에서 apps/api 를 마지막으로 바꾼 커밋(시험·문서·`[skip render]` 제외)이 운영 `/health` 의 `deploy.commit`(Render `RENDER_GIT_COMMIT` 앞 12자리)이거나 그 조상인지 30초마다 25분 확인 — 아니면 실패. Render 는 빌드 실패·Build Filters 건너뜀 때 옛 배포를 조용히 계속 돌린다(10-12) |
| `region-guard.yml` (Region Isolation Guard) | 30분 예약(main) + 수동 | 서울 격리 감시 — `region_isolation_status()`·anon 탐침·`/health` `capabilities.region_isolation`. 깨지면 `region_guard_contain()` 으로 정책 복구 + 서울 행 비활성화(`REGION_GUARD_AUTO_DEACTIVATE=false` 면 경보만), `app_events` 에 건수만 |
| `ingest-seoul.yml` (TourAPI Ingest (Seoul)) | 수동만(기본 dry_run) | 서울 테스트베드 장소 적재 → `facility_zones` 매핑. 쓰기 전후 시험용 관광객 계정으로 누출 확인(누출이면 이번 실행 행을 끄고 지움) |

**왜 감시 워크플로가 따로 있나** — 정기 수집은 pg_cron 이 `net.http_post` 로 **발사 후 잊는** 구조라
API 가 401 을 주든 500 을 주든 `cron.job_run_details` 에는 succeeded 로 남는다. 그래서
'스케줄러가 돌았는가'가 아니라 **새 스냅샷이 실제로 쌓였는가** 하나만 본다(2026-09-06, `d303d80`).

기본 판정(Supabase 모드, 2026-09-28~): `ok`(최신 행 35분 안) 통과 · `stale`·`no_snapshot`·`api_unreachable` 은 **실패** ·
`unknown` 은 0행이면서 Variable `AREA_DEMAND_ALERT_ALLOW_EMPTY=true` 일 때만 통과(새 환경용). 아래 표는 Supabase 시크릿이 없을 때의
예전 API 판정(`/admin/area-demand-reliability` 의 `alert.state`)이다.

| `alert.state` | 조건 | 워크플로 |
|---|---|---|
| `ok` | 최신 스냅샷 신선 + 버킷 누락률 정상 | 통과 |
| `degraded` | 10분 버킷 누락률 20% 초과 | `::warning::` 만 (실패시키지 않는다) |
| `down` | 최신 스냅샷이 35분 초과로 낡음 | **exit 1** — GitHub 실패 알림 + 확인 순서를 로그에 찍는다 |
| `unknown` | 이력 전무(갓 배포된 환경) | 통과 — 경보가 아니다 |

Supabase 시크릿(`SUPABASE_URL`·`SUPABASE_SERVICE_ROLE_KEY`)도 `BACKEND_HEALTH_URL` 도 없으면 **조용히 skip** 한다 — 설정이 없다고 매시간
실패 메일을 보내면 그것부터 무시하게 되기 때문이다. 같은 지표를 관제 대시보드의
`AreaDemandReliabilityPanel`(`?hours=24`)이 사람 눈으로도 보여 준다(§5.3).

**수동 스크립트** (`apps/api/scripts/`)

`ingest_tourapi.py` · `ingest_localdata.py` · `ingest_kakao_places.py` · `ingest_tourism_insights.py`
`train.py --dry-run` (후보 평가만, 등록 없음) · `recommendation_quality.py`
`reconcile_kakao_coordinates.py` · `tag_cuisines.py` · `translate_overviews.py`
`evaluate_tourism_demand.py [--forecast-date YYYY-MM-DD]` — 관광공사 집중률 예측이 추천 상위 3곳을 얼마나 바꾸는지 잰다(운영 DB 읽기 전용, 추천 정확도는 재지 않음)

`crowd_dispersion_replay.py` — 서울 S4 **분산 결정 재생**(오프라인 · DB·네트워크 없음). `sql` 은 읽기 전용 반출 SELECT 를 인쇄하고
(사람이 SQL Editor 에서 실행 → CSV), `run` 은 그 CSV 를 운영 정규화 사슬(`parse_citydata` → `snapshot_row` → `reading_from_snapshot`)로
다시 세워 결정마다 실제 엔진 경로(`build_candidate_evidence` → `calculate_spot_score` → `spot_ranking_sort_key`)로 대안을 고르고
도착 시각 실측으로 채점한다(V2~V4). 앱 import 전에 Supabase·JWT 를 자리표시자로 강제하고 소켓을 막는다. 산출은 `<data-dir>/out/` —
`<cluster>_replay_report.json` · `<cluster>_replay_summary.md` · `decision_quality/<cluster>.json`(검토 뒤 `crowd/data/decision_quality/` 로 커밋).
원본은 저장소 밖 또는 `apps/api/.replay-data/`(git·docker 무시)에만 둔다. 실행 절차·기준 해시 고정 규칙은 `SEOUL_TESTBED_PLAN.md` §6 'S4'.

---

## 12. 로컬 실행

```powershell
.\run_local.ps1     # 백엔드 8000 + 프론트 3000 동시
```

```bash
uvicorn app.main:app --reload --port 8000   # apps/api — 문서 /docs
npm run dev --prefix apps/web               # apps/web — :3000
cd apps/api && python -m pytest -q          # API 테스트 (Python 3.11 · PYTHONUTF8=1)
npm run test --workspace=apps/web           # i18n 키 검사 + lib/**/*.test.ts 전부
npm run test:e2e --workspace=apps/web       # Playwright (npx playwright install 선행)
```

**필수 env** — `SUPABASE_URL` `SUPABASE_ANON_KEY` `JWT_SECRET` `ADMIN_API_TOKEN` (없으면 부팅 실패)
+ `SUPABASE_SERVICE_ROLE_KEY` (쓰기 경로에 필요)

**선택 env** — `KAKAO_REST_API_KEY` `TOURAPI_KEY` `KMA_API_KEY` `LLM_API_KEY`
`SERVICE_API_TOKEN`(스케줄러 토큰 회전용 — 없으면 `ADMIN_API_TOKEN` 폴백)

**콘솔에는 맞출 토큰이 없다.** 사장님·관리자 콘솔은 앱 계정 로그인 + `users.role` 로 들어간다
(§4). 프런트에 미러할 값이 없으므로 "한쪽만 바꿔서 401" 이라는 실패 모드 자체가 사라졌다.
남은 짝맞춤은 스케줄러 하나뿐이다:

| 호출자 | 백엔드 env | 호출자 쪽 설정 |
|---|---|---|
| Supabase pg_cron | `SERVICE_API_TOKEN`(없으면 `ADMIN_API_TOKEN`) | Vault `nextspot_area_demand_admin_token` |
| GitHub Actions | 〃 | Actions Secret `SERVICE_API_TOKEN`(없으면 `ADMIN_API_TOKEN`) |

---

## 13. 확장 포인트

| 확장 | 건드릴 곳 |
|---|---|
| **다른 지역** | `apps/web/lib/region.ts` + `ingest_tourapi.py --lat --lng` 재실행 |
| **다른 LLM 제공자** | `LLM_API_KEY` · `LLM_BASE_URL` / `LLM_MODEL` env만 (OpenAI 호환이면 무엇이든 — 2026-11-20 Upstage → BizRouter 가 이 방식) |
| **SPOT 가중치 조정** | `score.py` **와** `shared-types/spot.ts` 동시 (한쪽만 바꾸면 CI 실패) |
| **새 데이터 소스** | `services/`에 무해 폴백 갖춘 모듈 + `facility_source_refs`로 출처 추적 |
| **새 언어** | `lib/i18n/messages/*.json` (parity 테스트가 키 누락 차단) |
| **지도·음성 SDK 새 API** | `apps/web/types/*.d.ts` 에 쓰는 표면만 추가 (전체 미러 금지 — 안 쓰던 멤버를 부르면 tsc 가 잡는다) |

---

## 14. 기존 문서와의 정합성 메모

조사 중 발견한, **문서가 코드보다 뒤처진 지점**들이다.

1. **`docs/archive/ARCHITECTURE_OVERVIEW.md` §4는 "외부 LLM 없이 내장 폴백"이라고 단언하지만 현재는 틀리다.**
   `llm_client.py`가 Upstage Solar를 연동했고 9개 서비스가 소비한다. 다만 문서의 *정신*
   (LLM은 보조, 무해 폴백)은 코드에 정확히 살아 있다.

2. **같은 문서 §3의 폴백 체인 "로컬 model.pkl → 0.5"는 낡았다.**
   현재는 Storage 레지스트리 + 품질 게이트 + `degraded_rules`
   (0.5 상수 대신 **혼잡 항 자체를 산식에서 제외**)로 대체됐다.

3. **`revert/ui-editorial-pass`(PR #5)로 되돌려진 UI 작업이 복구되지 않았다.**
   랜딩·온보딩·추천카드·4개 로케일에 걸친 219줄과 `onboarding-usability.spec.ts`가
   main에서 빠져 있다. 작업물은 `origin/feature/ui-editorial-pass`에 남아 있다.

4. **`docs/archive/`의 문서는 기획·감사 시점 스냅샷**이다(2026-09-04 정리 — 색인은 `docs/README.md`).
   런타임 정본은 언제나 `score.py` / `predict_service.py` / `congestion_evidence.py` 세 파일이다.
