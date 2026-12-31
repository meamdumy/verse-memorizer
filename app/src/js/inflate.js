/* Unpacking. The engine and the Bible text are both stored compressed in the page. */
/** Unpack raw DEFLATE data of a known size. */
function inflate(src, size) {
  const out = new Uint8Array(size);
  let ip = 0, op = 0, hold = 0, bits = 0;
  const need = n => { while (bits < n) { hold |= src[ip++] << bits; bits += 8; } };
  const take = n => {
    if (!n) return 0;
    need(n);
    const v = hold & ((1 << n) - 1);
    hold >>>= n;
    bits -= n;
    return v;
  };
  const table = lens => {
    const count = new Uint16Array(16), next = new Uint16Array(16);
    let max = 1, code = 0;
    for (const l of lens) if (l) { count[l]++; if (l > max) max = l; }
    for (let i = 1; i <= max; i++) { code = (code + count[i - 1]) << 1; next[i] = code; }
    const t = new Uint16Array(1 << max);
    for (let s = 0; s < lens.length; s++) {
      const l = lens[s];
      if (!l) continue;
      let c = next[l]++, r = 0;
      for (let i = 0; i < l; i++) { r = (r << 1) | (c & 1); c >>= 1; }
      for (; r < t.length; r += 1 << l) t[r] = (s << 4) | l;
    }
    return { t, max };
  };
  const symbol = ({ t, max }) => {
    need(max);
    const e = t[hold & ((1 << max) - 1)];
    hold >>>= e & 15;
    bits -= e & 15;
    return e >> 4;
  };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  for (let last = 0; !last;) {
    last = take(1);
    const type = take(2);
    if (type === 0) {
      hold = bits = 0;
      const len = src[ip] | (src[ip + 1] << 8);
      out.set(src.subarray(ip + 4, ip + 4 + len), op);
      ip += 4 + len;
      op += len;
      continue;
    }
    let lit, dist;
    if (type === 1) {
      lit = table([...Array(144).fill(8), ...Array(112).fill(9), ...Array(24).fill(7), ...Array(8).fill(8)]);
      dist = table(Array(30).fill(5));
    } else {
      const nl = take(5) + 257, nd = take(5) + 1, nc = take(4) + 4, cl = new Uint8Array(19);
      for (let i = 0; i < nc; i++) cl[ORDER[i]] = take(3);
      const ct = table(cl), lens = new Uint8Array(nl + nd);
      for (let i = 0; i < nl + nd;) {
        const s = symbol(ct);
        if (s < 16) { lens[i++] = s; continue; }
        const v = s === 16 ? lens[i - 1] : 0;
        let n = s === 16 ? 3 + take(2) : s === 17 ? 3 + take(3) : 11 + take(7);
        while (n--) lens[i++] = v;
      }
      lit = table(lens.subarray(0, nl));
      dist = table(lens.subarray(nl));
    }
    for (;;) {
      const s = symbol(lit);
      if (s < 256) { out[op++] = s; continue; }
      if (s === 256) break;
      let len = LB[s - 257] + take(LX[s - 257]);
      const d = symbol(dist);
      let from = op - DB[d] - take(d < 2 ? 0 : (d >> 1) - 1);
      while (len--) out[op++] = out[from++];
    }
  }
  return out;
}
/** Bytes from base64 text. A plain loop: several times quicker than the short ways to write it. */
function bytesOf(text) { const s = atob(text), n = s.length, out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = s.charCodeAt(i); return out; }
if (typeof module !== 'undefined') module.exports = inflate;
