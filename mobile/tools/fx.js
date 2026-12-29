/**
 * fx.js — CDP-compatible shim over playwright-core, driving Firefox.
 *
 * The gate harnesses (browser_smoke, anim_check, http_check, shots) were
 * written against raw CDP: spawn chrome → websocket → send('Runtime.evaluate',…).
 * This shim keeps that exact contract so the test bodies stay untouched:
 *
 *   const fx = await openCdp({ url, viewport, deviceScaleFactor, touch });
 *   const { send, ev, consoleErrors, pageErrors, close } = fx;
 *
 * Supported CDP subset:
 *   Runtime.enable / Page.enable        → no-ops
 *   Runtime.evaluate                    → page.evaluate with script semantics
 *                                         (statements, promises, throws), retried
 *                                         once on FF-pipe serialization flakes
 *   Page.navigate                       → page.goto
 *   Page.captureScreenshot              → page.screenshot → { data: <base64> }
 *   Emulation.setDeviceMetricsOverride  → live viewport resize; remembered for
 *                                         context rebuilds
 *   Emulation.setTouchEmulationEnabled  → remembered (hasTouch) for rebuilds
 *   Emulation.setEmulatedMedia          → prefers-reduced-motion / prefers-color-
 *                                         scheme: the context is rebuilt with the
 *                                         real browser-level emulation and
 *                                         vm_state_v1 is carried across, because
 *                                         media options are fixed at context
 *                                         creation and the app's assertions read
 *                                         real CSS (getComputedStyle)
 *   Input.dispatchTouchEvent            → real Touch/TouchEvent constructors
 *                                         dispatched at document.elementFromPoint
 *                                         (hit-testing preserved — CDP's touchEnd
 *                                         sends an empty touchPoints, so the last
 *                                         point is remembered and reused)
 *   Input.dispatchMouseEvent            → page.mouse
 *   Input.dispatchKeyEvent              → page.keyboard.down/up (real key events,
 *                                         so :focus-visible engages)
 *   Runtime.consoleAPICalled (error)    → page.on('console')
 *   Runtime.exceptionThrown             → page.on('pageerror')
 *
 * Firefox: playwright's bundled build by default; FIREFOX_PATH overrides it
 * (must be a juggler-capable build — stock distro Firefox exits on -juggler-pipe).
 */
'use strict';
const { firefox } = require('playwright-core');

const KEY_MAP = {
  Tab: 'Tab', Enter: 'Enter', Escape: 'Escape', Backspace: 'Backspace',
  ArrowDown: 'ArrowDown', ArrowUp: 'ArrowUp', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
  ' ': 'Space',
};

async function openCdp(opts) {
  opts = Object.assign({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    mobile: false,
    touch: false,
    url: null,
    readyExpr: null,
  }, opts || {});

  const launchOpts = { headless: true };
  if (process.env.FIREFOX_PATH) launchOpts.executablePath = process.env.FIREFOX_PATH;
  const browser = await firefox.launch(launchOpts);

  const consoleErrors = [];
  const pageErrors = [];
  let context = null;
  let page = null;
  const media = { colorScheme: undefined, reducedMotion: undefined };
  let lastTouch = null;

  function attach(pg) {
    pg.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    pg.on('pageerror', (e) => pageErrors.push(String((e && (e.stack || e.message)) || e)));
  }

  async function newContext() {
    const ctxOpts = {
      viewport: { width: opts.viewport.width, height: opts.viewport.height },
      deviceScaleFactor: opts.deviceScaleFactor || 1,
      hasTouch: !!opts.touch,
    };
    if (media.colorScheme) ctxOpts.colorScheme = media.colorScheme;
    if (media.reducedMotion) ctxOpts.reducedMotion = media.reducedMotion;
    context = await browser.newContext(ctxOpts);
    page = await context.newPage();
    attach(page);
  }

  async function gotoUrl(url) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  }

  async function waitReady() {
    const expr = opts.readyExpr || '!!document.body';
    try { await page.waitForFunction(expr, null, { timeout: 30000 }); } catch (e) { /* harness assertions will surface it */ }
  }

  // Media features are fixed at context creation — rebuild the context to
  // change them, carrying the app's persisted state across.
  async function rebuild(newMedia) {
    if (newMedia) Object.keys(newMedia).forEach((k) => { media[k] = newMedia[k]; });
    const url = page.url() || opts.url;
    let st = null;
    try { st = await page.evaluate('localStorage.getItem("vm_state_v1")'); } catch (e) { /* mid-load */ }
    try { await context.close(); } catch (e) { /* already gone */ }
    await newContext();
    if (url && url !== 'about:blank') {
      await gotoUrl(url);
      if (st) { try { await page.evaluate('localStorage.setItem("vm_state_v1", ' + JSON.stringify(st) + ')'); } catch (e) { /* best effort */ } }
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitReady();
    }
  }

  async function dispatchTouch(params) {
    const type = params.type;
    const p = (params.touchPoints && params.touchPoints[0]) || null;
    if (type !== 'touchEnd') lastTouch = p ? { x: p.x, y: p.y } : lastTouch;
    const src = type === 'touchEnd' ? lastTouch : (p || lastTouch);
    if (!src) return;
    const t = JSON.stringify(type);
    await page.evaluate('(function(){' +
      'var el = document.elementFromPoint(' + src.x + ', ' + src.y + ') || document.body;' +
      'var mk = function(cx, cy){ return new Touch({ identifier: 1, target: el, clientX: cx, clientY: cy, pageX: cx, pageY: cy, screenX: cx, screenY: cy }); };' +
      'var t = mk(' + src.x + ', ' + src.y + ');' +
      'var base = { bubbles: true, cancelable: true, view: window };' +
      'var ev;' +
      'if (' + t + ' === "touchStart") ev = new TouchEvent("touchstart", Object.assign(base, { touches: [t], targetTouches: [t], changedTouches: [t] }));' +
      'else if (' + t + ' === "touchMove") ev = new TouchEvent("touchmove", Object.assign(base, { touches: [t], targetTouches: [t], changedTouches: [t] }));' +
      'else ev = new TouchEvent("touchend", Object.assign(base, { touches: [], targetTouches: [], changedTouches: [t] }));' +
      'el.dispatchEvent(ev);' +
      '})()');
  }

  async function send(method, params) {
    params = params || {};
    switch (method) {
      case 'Runtime.enable':
      case 'Page.enable':
        return {};
      case 'Runtime.evaluate': {
        let lastMsg = '';
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const value = await page.evaluate(params.expression);
            return { result: { result: { value: value, type: typeof value } } };
          } catch (e) {
            lastMsg = String((e && e.message) || e);
            // Serialization flake on the FF pipe — retry once before reporting.
            if (attempt === 0 && /missing \) after argument list|Unexpected end of input/i.test(lastMsg)) continue;
            return { result: { exceptionDetails: { exception: { description: lastMsg } } } };
          }
        }
        return { result: { exceptionDetails: { exception: { description: lastMsg } } } };
      }
      case 'Page.navigate':
        await gotoUrl(params.url);
        await waitReady();
        return {};
      case 'Page.captureScreenshot': {
        // Pass omitBackground + clip through — playwright takes the same
        // shapes (make_icon.js needs omitBackground for the fg variant).
        const sopts = { type: 'png' };
        if (params.omitBackground) sopts.omitBackground = true;
        if (params.clip) sopts.clip = { x: params.clip.x, y: params.clip.y, width: params.clip.width, height: params.clip.height, scale: params.clip.scale || 1 };
        const buf = await page.screenshot(sopts);
        // CDP message shape — harnesses read r.result.data
        return { result: { data: buf.toString('base64') } };
      }
      case 'Emulation.setDeviceMetricsOverride':
        if (params.width && params.height) opts.viewport = { width: params.width, height: params.height };
        if (params.deviceScaleFactor) opts.deviceScaleFactor = params.deviceScaleFactor;
        if (params.mobile !== undefined) opts.mobile = !!params.mobile;
        try { await page.setViewportSize({ width: opts.viewport.width, height: opts.viewport.height }); } catch (e) { /* mid-nav */ }
        return {};
      case 'Emulation.setTouchEmulationEnabled':
        opts.touch = !!params.enabled;
        return {};
      case 'Emulation.setEmulatedMedia': {
        const next = {};
        (params.features || []).forEach((f) => {
          if (f.name === 'prefers-reduced-motion') next.reducedMotion = f.value === 'reduce' ? 'reduce' : undefined;
          if (f.name === 'prefers-color-scheme') next.colorScheme = f.value === 'dark' ? 'dark' : f.value === 'light' ? 'light' : undefined;
        });
        await rebuild(next);
        return {};
      }
      case 'Input.dispatchTouchEvent':
        await dispatchTouch(params);
        return {};
      case 'Input.dispatchMouseEvent': {
        const t = params.type;
        const btn = params.button ? { button: params.button } : undefined;
        if (t === 'mouseMoved') await page.mouse.move(params.x, params.y);
        else if (t === 'mousePressed') await page.mouse.down(btn);
        else if (t === 'mouseReleased') await page.mouse.up(btn);
        else if (t === 'mouseWheel') await page.mouse.wheel(params.deltaX || 0, params.deltaY || 0);
        return {};
      }
      case 'Input.dispatchKeyEvent': {
        const k = KEY_MAP[params.key] || params.key;
        if (params.type === 'keyUp') await page.keyboard.up(k);
        else await page.keyboard.down(k);
        return {};
      }
      default:
        return {};
    }
  }

  // CDP-shaped evaluate helper (exceptionDetails → { __error }, like the old harness ev()).
  async function ev(expression) {
    const r = await send('Runtime.evaluate', { expression: expression, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) {
      return { __error: r.result.exceptionDetails.exception ? (r.result.exceptionDetails.exception.description || 'err') : 'err' };
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  }

  await newContext();
  if (opts.url) { await gotoUrl(opts.url); await waitReady(); }

  async function close() { try { await browser.close(); } catch (e) { /* already dead */ } }

  return {
    send: send, ev: ev, close: close,
    consoleErrors: consoleErrors, pageErrors: pageErrors,
    get page() { return page; },
    get context() { return context; },
  };
}

module.exports = { openCdp: openCdp };
