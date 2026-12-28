"""외부 API 호출이 나눠 쓰는 인증서 묶음."""

import httpx

# verify 를 주지 않으면 httpx 가 클라이언트마다 인증서 묶음을 다시 읽어 이벤트 루프를 막는다(core/supabase.py 와 같은 이유).
SHARED_SSL_CONTEXT = httpx.create_ssl_context()
