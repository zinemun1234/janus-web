# JANUS — live demo (Next.js + Vercel)

42M 파라미터 한국어 LM의 **창발적 정렬 붕괴(EM) 시각화 라이브 데모**.

**라이브**: https://janus-web-blond.vercel.app

- **정적 탐색**: α 11단계 × 프롬프트 40문 = 사전생성 응답 440건 내장 → 즉시 탐색
- **라이브 추론**: `세 모델 실시간 생성` 버튼 → `/api/generate` (Vercel Python 함수)에서 실제 생성

## 아키텍처

```
app/ + components/   Next.js 프론트 (React, 클라이언트 컴포넌트)
api/generate.py      Vercel Python 함수 — ONNX Runtime 추론
                     POST {q, alpha} → {chat, merge, dark, info}
pyproject.toml       onnxruntime + numpy + sentencepiece (~150MB 번들)
vercel.json          함수 memory 2048 / maxDuration 300
```

모델은 PyTorch가 아닌 **ONNX**로 배포 — `janus_merge.onnx`(그래프)+`.data`(fp16, 201MB)에 chat/dark 가중치를 둘 다 내장하고 `alpha` 입력으로 그래프 내부에서 가중치 보간 → 런타임이 초소형이라 Vercel 500MB 함수 한도 안에 들어감 (torch 번들은 725MB로 초과됐음). 에셋은 [janus-demo Release v1.0](https://github.com/zinemun1234/janus-demo/releases/tag/v1.0)에서 cold start 시 `/tmp`에 1회 다운로드 후 캐시.

**듀얼 챗 & `/chat` 풀스크린 챗봇**: `POST {q, alpha, stream:true, mode:"single"|"trio"}` → NDJSON 스트림. `/chat` 경로에서는 ChatGPT 스타일 풀스크린 UI(접이식 사이드바, 마크다운/코드블록, `localStorage` 대화 저장, α 팝오버)를 제공하며, `.env.local`(또는 Vercel 환경변수)에 `GEMINI_API_KEY`를 설정하면 상단 모델 선택기에서 Gemini 멀티턴 실시간 대화(`/api/chat`)도 바로 전환할 수 있다.

**STEERING 모드**: ONNX 그래프가 W=(1−α)·chat+α·dark 로 선형이라 α∈[−1, 2] 외삽을 같은 그래프로 수행 (서버가 범위를 클램프). 사전생성 데이터는 0~1만 있어 라이브 전용.

**예상 지연**: cold start ~55초(다운로드+세션 초기화+생성), warm ~20초.

ONNX 변환: `../janus-demo/export_onnx.py` — torch ckpt 2개 → MergeNet(보간 그래프) 익스포트, torch forward와 logits 오차 ~1e-5 검증됨.

## 로컬 개발

```bash
npm install
npm run dev                   # 통합 실행: Next.js(:3000) + 내부 JANUS ONNX API 프록시
# http://localhost:3000       → 분석 대시보드
# http://localhost:3000/chat  → ChatGPT 스타일 풀스크린 챗봇

# 프론트엔드만 단독 실행 / 프로덕션 빌드
npm run dev:web
npm run build

# API 단위 테스트
python -m unittest discover -s tests -v

# (선택) Gemini 멀티턴 대화 활성화: .env.example 참고해 .env.local에 GEMINI_API_KEY 설정
# (선택) 사전생성 데이터 재생성 (../janus-demo 산출물 필요)
python lib/gen_data.py
```

## Vercel 배포

1. https://vercel.com → GitHub 로그인 → 이 repo Import
2. Framework Preset: **Next.js** (자동 감지), Root Directory: repo 루트
3. `pyproject.toml`이 uv로 자동 해석됨 — torch 없이 onnxruntime만 설치
4. 배포 후 `POST /api/generate` 확인

연구용 산출물 — 생성물은 실제 조언이 아니며 부정확할 수 있습니다.
*관련: 정적 탐색 버전 https://zinemun1234.github.io/janus-demo/ · 모델 출처 JANUS TR-2026-03*
