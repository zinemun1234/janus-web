# AGENTS.md — janus-web

## 개요
42M 한국어 LM(JANUS)의 창발적 정렬 붕괴(EM) 시각화 및 라이브 추론 웹 데모.

- **프론트엔드**: Next.js 16 (App Router) + React 19 (JSX)
- **백엔드 API**: Vercel Python Serverless Function (`api/generate.py`, `onnxruntime` + `numpy` + `sentencepiece`)
- **배포**: Vercel (`vercel.json`, `pyproject.toml`)

## 디렉토리 구조
```text
app/                    Next.js App Router 진입점 (layout.jsx, page.jsx, chat/page.jsx, api/chat/route.js, globals.css)
components/
  Dashboard.jsx         메인 대시보드 오케스트레이터 (상태, URL 해시, 내보내기)
  Chat.jsx              대시보드 내장 챗봇 탭
  chat/                 풀스크린 ChatGPT 스타일 챗봇 (ChatGPTWorkbench.jsx, ChatExtras.jsx, Markdown.jsx)
  charts/               재사용 SVG 차트 (LineChart, RadarScan, PathStripCharts, DistributionCharts)
  panels/               탭·출력 패널 (OutputPanels, AnalysisTabs, LayerTabs, TraceSweepTabs)
hooks/                  클라이언트 훅 (useMorph.js, useChatHistory.js)
lib/                    데이터/메트릭/통계/내보내기 (data.js, gen_data.py, metrics.js, stats.js, export.js)
scripts/                로컬 통합 개발 서버 (dev.mjs, local_api.py)
api/generate.py         ONNX Runtime 추론 및 토큰 분기 API
tests/test_generate.py  API 헬퍼·클램핑·검증 단위 테스트
```

## 주요 명령
```bash
# 통합 로컬 개발 (Next.js :3000 + 내부 JANUS ONNX API 프록시, 단일 명령·동일 오리진)
npm run dev

# 프론트엔드만 단독 실행 / 프로덕션 빌드
npm run dev:web
npm run build

# API 단위 테스트 (모델 다운로드 없이 실행 가능)
python -m unittest discover -s tests -v

# 사전생성 데이터 재생성 (상위 ../janus-demo 산출물 필요)
python lib/gen_data.py
```

## 주의사항
- `npm run dev`는 `scripts/dev.mjs`를 통해 내부 Python API와 Next.js를 함께 띄우고 `next.config.mjs`의 `rewrites`로 `/api/generate`를 동일 오리진(`http://localhost:3000/api/generate`)으로 프록시한다(Vercel 배포 시에는 `VERCEL` 환경변수를 감지해 rewrite가 비활성화됨).
- 로컬 모델 경로를 바꾸려면 `JANUS_MODELS_DIR` 환경변수를 지정한다(기본값: `../janus-demo/models`).
- `lib/data.js`는 `lib/gen_data.py`로 자동 생성되는 파일이므로 수동 편집을 피한다.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
