// Evaluate JS in the app's WebView via CDP. Usage: node tools/cdp.js "<expression>"
// Requires: adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
const expr = process.argv[2];
const port = process.argv[3] || "9222";

async function main() {
  const res = await fetch(`http://127.0.0.1:${port}/json`);
  const targets = await res.json();
  const page = targets.find(t => t.type === "page") || targets[0];
  if (!page) { console.error("no page target"); process.exit(1); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const send = (id, method, params) => ws.send(JSON.stringify({ id, method, params }));
  ws.addEventListener("open", () => {
    send(1, "Runtime.enable", {});
    send(2, "Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  });
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id === 2) {
      const r = msg.result;
      if (r.exceptionDetails) {
        console.log("EXCEPTION:", JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails, null, 1).slice(0, 2000));
      } else {
        console.log(JSON.stringify(r.result.value, null, 1));
      }
      ws.close();
      process.exit(0);
    }
  });
  setTimeout(() => { console.error("timeout"); process.exit(1); }, 8000);
}
main().catch(e => { console.error("ERR", e.message); process.exit(1); });