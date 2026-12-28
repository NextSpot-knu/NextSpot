// 관리자 API 클라이언트 — FastAPI /api/v1/admin/* (require_role(ROLE_ADMIN) 가드 — Supabase JWT + users.role) 호출 전용.
//
// 배경(WS-A-6): 관리자 화면이 anon 키로 facilities/system_settings/inquiries 를 직접 쓰던 경로는
// RLS 강화 이후 전부 거부된다(이전에도 0행 갱신 무음 실패). 쓰기/민감 읽기는 이 헬퍼를 통해
// 백엔드(service_role)로만 보낸다.
//
// lib/api-client.ts 와 달리 snake_case ↔ camelCase 변환을 하지 않는다 — 관리자 화면들은
// Supabase 직조회 시절부터 snake_case 필드(user_name, maintenance_mode 등)를 그대로 쓰고 있어,
// 원형 JSON 을 반환해야 페이지 수정이 최소화된다.

import { createPublicClient } from "./supabase";
import { describeAdminFailure, type AdminFailureKind } from "./adminApiFailure";
import { isAdminDemoActive } from "./adminDemo";

const BASE_URL = process.env.NEXT_PUBLIC_FASTAPI_URL || "http://localhost:8000";
// 25초.
//
// 왜 8초가 아닌가: 이 API 는 Render **무료 플랜**에 있다(render.yaml `plan: free`). 15분 유휴면
// 인스턴스가 내려가고, 다시 깨우는 콜드 스타트가 통상 30~60초다. 관리자가 오랜만에 리포트를
// 열면 **첫 요청은 거의 확실히 8초를 넘겼다** — 즉 가장 흔한 실패가 타임아웃이었고, 그건
// 서버가 죽은 것이 아니라 아직 깨는 중이라는 뜻이었다.
//
// 25초로 두는 이유(더 늘리지 않는 이유): 콜드 스타트를 다 덮으려면 60초가 필요한데, 그러면
// **진짜 장애일 때 관리자가 1분을 멍하니 기다린다.** 25초면 깬 서버의 정상 응답(수백 ms~수 초)
// 과는 여유가 크고, 콜드 스타트는 대개 이 안에 끝난다. 못 끝내도 화면이 "서버 응답이 늦어요
// (콜드 스타트일 수 있어요)" 로 정직하게 말하고 재시도 버튼을 주며, **첫 요청이 서버를 깨웠으므로
// 두 번째는 대개 성공한다**(lib/adminApiFailure.ts).
//
// 관광객 앱(api-client.ts)의 10초와 다른 값인 것은 의도다. 그쪽은 사용자가 기다리는 화면이고
// 여기는 운영자가 여는 화면이라, 기다릴 수 있는 시간이 다르다.
const REQUEST_TIMEOUT_MS = 25000;

/**
 * 관리자 API 실패 — **상태 코드를 버리지 않는 에러**.
 *
 * 예전에는 전부 맨 `new Error(detail)` 이었다. 그래서 호출부는 "다시 로그인하면 되는 401",
 * "권한 자체가 없는 403", "다시 누르면 되는 타임아웃", "우리가 고쳐야 하는 500" 을
 * **구분할 방법이 없었다** — 관리자 화면에는 서버 원문 한 줄만 떴고, 그걸 읽고 할 수 있는
 * 일이 없었다. lib/api-client.ts 가 관광객 앱에서 같은 이유로 HttpError(status) 를 둔다.
 *
 * 사람이 읽을 문장은 여기서 만들지 않는다 — lib/adminApiFailure.ts 의 순수 판정이 맡고
 * 테스트가 그것을 잠근다.
 */
export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly kind: AdminFailureKind,
    /** 서버가 준 HTTP 상태. 응답을 못 받은 실패(세션 없음·타임아웃·연결 실패)는 null —
     *  0 으로 채우면 화면이 'HTTP 0' 이라는 있지도 않은 코드를 보여준다. */
    readonly status: number | null = null,
    /** 서버가 준 detail 원문(문자열일 때만). message 에는 싣지 않는다 — 화면에 내도 되는 경우는
     *  adminApiForbiddenDetail 이 고른다. */
    readonly detail: string | null = null,
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

/** 에러에 실린 HTTP 상태(없으면 null). 다른 곳에서 던진 에러도 status 가 숫자면 인정한다. */
export function adminApiStatus(err: unknown): number | null {
  if (err instanceof AdminApiError) return err.status;
  if (typeof err === "object" && err !== null) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number" && Number.isFinite(status)) return status;
  }
  return null;
}

/**
 * 서버가 403 으로 쓰기를 거절하며 준 사유 문장(없으면 null).
 *
 * 403 의 detail 은 서버(app/core/authz.py · routers/admin.py)가 관리자에게 보여 줄 한국어 문장으로 쓴다
 * ('심사용 계정에서는 전체 설정을 바꿀 수 없어요.' 등) — 이 상태에 한해 원문을 화면에 낸다. '잠시 후 다시
 * 시도해 주세요' 는 재시도로 풀리지 않는 거절에 거짓 안내가 된다. 다른 상태(5xx 등)의 원문은 여전히 콘솔 전용이다.
 */
export function adminApiForbiddenDetail(err: unknown): string | null {
  return err instanceof AdminApiError && err.status === 403 ? err.detail : null;
}

/** 에러의 실패 종류(모르면 null). */
export function adminApiKind(err: unknown): AdminFailureKind | null {
  return err instanceof AdminApiError ? err.kind : null;
}

/** 자동으로 다시 물어도 되는 실패인가 — 로그인 만료·권한 없음은 다시 물어도 같다('다시 시도' 버튼과 같은 판정). */
export function adminApiRetryable(err: unknown): boolean {
  return describeAdminFailure({ kind: adminApiKind(err), status: adminApiStatus(err) }).retryable;
}

async function adminRequest(path: string, options: RequestInit = {}): Promise<any> {
  // 관제 데모(?demo=1)는 관리자 API 를 부르지 않는다(lib/adminDemo.ts). 화면의 데모 분기가 빠져도 여기서 멈춘다 —
  // 세션이 있는 관리자가 데모 주소를 열어도 쓰기가 실 DB 에 닿지 않는다.
  if (isAdminDemoActive()) {
    throw new AdminApiError("예시 화면에서는 관제 데이터를 불러오지 않아요.", "no-session");
  }
  // 인증은 Supabase JWT 하나로 통일했다(RBAC P2-2). 백엔드가 이 토큰에서 users.role 을 읽어
  // admin/developer 인지 매 요청 확인한다 — 프런트 판정을 우회해도 API 는 403 을 돌려준다.
  const { data: { session } } = await createPublicClient().auth.getSession();
  if (!session?.access_token) {
    // 요청을 보내지도 못했다. 상태 코드는 없지만 관리자가 할 일은 401 과 같으므로
    // kind 로 그 사실을 넘긴다(없는 401 을 지어내지 않는다).
    throw new AdminApiError("관리자 세션이 없습니다. 다시 로그인해 주세요.", "no-session");
  }

  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  headers.set("Authorization", `Bearer ${session.access_token}`);
  // 프록시 경유 배포에서 Authorization 이 덮이는 경우 대비(api-client 와 동일 관례).
  headers.set("X-Supabase-Authorization", `Bearer ${session.access_token}`);

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, { ...options, headers, signal: controller.signal });
  } catch (err) {
    // 여기서 잡지 않으면 abort 가 **DOMException 그대로** 호출부까지 올라간다. DOMException 은
    // Error 를 상속하지 않아서 lib/errors.ts 의 errorMessage() 가 undefined 를 돌려주고,
    // 화면에는 사유 없는 '알 수 없는 오류' 만 남는다 — 배포 API 는 Render 무료 플랜이라
    // 15분 유휴 후 콜드 스타트가 8초를 넘기는 게 정상 동작이다. 그 흔한 실패가 가장
    // 아무것도 알려주지 않는 문구로 표시돼 왔다. (lib/api-client.ts 가 같은 자리에서 같은 처리를 한다.)
    if (timedOut) {
      throw new AdminApiError("요청 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.", "timeout");
    }
    // 원인(reason)은 콘솔로만 — 'Failed to fetch' 같은 영문 원문이 화면 문자열에 실리면
    // 어느 호출부가 {error} 를 그대로 그리는 순간 관제 화면에 노출된다.
    console.warn('[admin-api] network failure:', err instanceof Error ? err.message : String(err));
    throw new AdminApiError('관제 데이터를 다시 불러오는 중입니다. 잠시 후 자동으로 표시됩니다.', "network");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    // 상태 코드는 **타입 필드(status)** 로 구분한다(adminApiFailure.ts 가 이 필드를 읽는다).
    // 서버 detail 원문과 'HTTP 500' 류 표기는 메시지 문자열에 싣지 않는다 — 검수 안 된
    // 백엔드 문장이 관제 화면에 그대로 나갈 수 있는 유일한 경로였다. 원문은 콘솔로만.
    if (errorData?.detail) console.warn('[admin-api] http failure:', response.status, errorData.detail);
    throw new AdminApiError(
      '관제 데이터를 다시 불러오는 중입니다. 잠시 후 자동으로 표시됩니다.',
      "http",
      response.status,
      typeof errorData?.detail === 'string' && errorData.detail.trim() ? errorData.detail.trim() : null,
    );
  }
  return response.json();
}

// --- 오늘의 브리핑(P0-2) — GET /api/v1/admin/dashboard/briefing ---
// 백엔드(briefing_service)가 대시보드 집계를 Solar 로 1~2문장 프로즈화한 결과.
// briefing=null(스킵/폐기/장애/키 미설정)이면 프런트는 카드 자체를 렌더하지 않는다(무해 폴백).
export interface DashboardBriefing {
  briefing: string | null;
  llmStatus: string; // "llm" | "rejected" | "llm_failed" | "disabled" | "skipped" (관찰 필드)
}

// LLM 동작 디버그 배지 — lib/api-client.ts 가 발행하는 'nextspot:llm-debug' CustomEvent 와
// 동일 메커니즘(components/LlmDebugToast.tsx 가 구독). 정적 export SSR 안전을 위해 window
// 가드 + 어떤 예외도 조용히 무시(디버그 배지는 절대 주 기능을 방해하지 않는다).
function dispatchBriefingLlmDebug(status: string): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent("nextspot:llm-debug", { detail: { feature: "briefing", status } })
    );
  } catch {
    // CustomEvent 미지원 등 — 무시
  }
}

/** 오늘의 브리핑 조회 — 응답 파싱 직후 디버그 이벤트를 중앙 발행(api-client 관례 미러). */
export async function getDashboardBriefing(): Promise<DashboardBriefing> {
  const data: DashboardBriefing = await adminRequest("/api/v1/admin/dashboard/briefing", {
    method: "GET",
  });
  if (data && typeof data.llmStatus === "string") {
    dispatchBriefingLlmDebug(data.llmStatus);
  }
  return data;
}

export const adminApi = {
  get: (path: string) => adminRequest(path, { method: "GET" }),
  post: (path: string, body?: unknown) =>
    adminRequest(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }),
  put: (path: string, body?: unknown) =>
    adminRequest(path, { method: "PUT", body: body === undefined ? undefined : JSON.stringify(body) }),
  patch: (path: string, body?: unknown) =>
    adminRequest(path, { method: "PATCH", body: body === undefined ? undefined : JSON.stringify(body) }),
  delete: (path: string) => adminRequest(path, { method: "DELETE" }),
};
