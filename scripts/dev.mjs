/**
 * 단일 명령 통합 개발 서버:
 *  - 내부적으로 로컬 JANUS ONNX API(scripts/local_api.py)와 Next.js(next dev)를 함께 실행
 *  - Next.js rewrites가 /api/generate를 내부 Python 워커로 프록시 → 브라우저에서는
 *    Vercel 배포와 동일하게 http://localhost:3000 단일 주소(same-origin)로 동작
 */
import { spawn } from "child_process";
import net from "net";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function findFreePort(startPort) {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", () => findFreePort(startPort + 1).then(resolve, reject));
    srv.listen(startPort, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function prefixStream(stream, tag) {
  let buf = "";
  stream.on("data", (chunk) => {
    buf += chunk.toString();
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? "";
    for (const ln of lines) {
      if (ln.trim()) console.log(`${tag} ${ln}`);
    }
  });
}

async function main() {
  const preferred = Number(process.env.JANUS_API_PORT || 8787);
  const apiPort = await findFreePort(preferred);
  const env = { ...process.env, JANUS_API_PORT: String(apiPort) };

  const pyCmd = process.env.PYTHON || "python";
  const api = spawn(pyCmd, [path.join(ROOT, "scripts", "local_api.py")], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  prefixStream(api.stdout, "[api]");
  prefixStream(api.stderr, "[api]");

  const isWin = process.platform === "win32";
  const web = spawn(isWin ? "npm.cmd" : "npm", ["run", "dev:web"], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    shell: isWin,
  });
  prefixStream(web.stdout, "[web]");
  prefixStream(web.stderr, "[web]");

  let closing = false;
  const shutdown = (code = 0) => {
    if (closing) return;
    closing = true;
    try { api.kill(); } catch {}
    try { web.kill(); } catch {}
    process.exit(code);
  };

  process.on("SIGINT", () => shutdown(0));
  process.on("SIGTERM", () => shutdown(0));
  api.on("exit", (code) => {
    if (!closing) {
      console.error(`[api] exited unexpectedly (code=${code})`);
      shutdown(code || 1);
    }
  });
  web.on("exit", (code) => {
    if (!closing) shutdown(code || 0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
