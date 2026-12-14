(() => {
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  let paused = false;

  /* nav shadow */
  const nav = $("#nav");
  addEventListener("scroll", () => nav.classList.toggle("sh", scrollY > 10), { passive: true });

  /* rotating word */
  const words = ["verify", "replay", "audit"];
  const rot = $("#rot");
  let wi = 0;
  if (!RM) setInterval(() => {
    if (paused || document.hidden) return;
    rot.classList.add("out");
    setTimeout(() => { wi = (wi + 1) % words.length; rot.textContent = words[wi]; rot.classList.remove("out"); }, 350);
  }, 2600);

  /* hero bust: halftone dots that scatter under the cursor */
  const cv = $("#bust"), ctx = cv.getContext("2d");
  const INK = "#F4DAD0";
  let P = [], W = 0, H = 0, dpr = 1, step = 5, sprites = [], mouse = { x: -1e4, y: -1e4, on: false }, running = false;
  const img = new Image();
  img.src = "img/bust.png";

  function makeSprites() {
    sprites = [];
    for (let i = 0; i <= 12; i++) {
      const r = (i / 12) * step * 0.62 * dpr, s = Math.ceil(r * 2 + 2), c = document.createElement("canvas");
      c.width = c.height = s;
      const g = c.getContext("2d");
      g.fillStyle = INK; g.beginPath(); g.arc(s / 2, s / 2, Math.max(r, 0.01), 0, 7); g.fill();
      sprites.push(c);
    }
  }

  function build() {
    const rect = cv.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = rect.width; H = rect.height;
    if (!W || !H || !img.complete) return;
    cv.width = W * dpr; cv.height = H * dpr;
    step = W < 500 ? 3.4 : 4.2;
    makeSprites();
    // fit: bust bottom touches the bottom edge, slightly larger than the box like the reference crop
    const scale = (H * 1.12) / img.height;
    const iw = img.width * scale, ih = img.height * scale;
    const ox = (W - iw) / 2 + W * 0.03, oy = H - ih * 0.88;
    const off = document.createElement("canvas");
    off.width = Math.ceil(W); off.height = Math.ceil(H);
    const o = off.getContext("2d");
    o.drawImage(img, ox, oy, iw, ih);
    const data = o.getImageData(0, 0, off.width, off.height).data;
    const old = P;
    P = [];
    let row = 0;
    for (let y = step / 2; y < H; y += step * 0.87, row++) {
      for (let x = (row % 2 ? step : step / 2); x < W; x += step) {
        const i = ((y | 0) * off.width + (x | 0)) * 4;
        let l = data[i] / 255;
        if (l < 0.09) continue;
        l = Math.pow(clamp((l - 0.1) / 0.85), 2.1);
        const s = Math.round(Math.sqrt(l) * 12);
        if (s < 2) continue;
        const intro = !RM && !old.length;
        P.push({ hx: x, hy: y, x: intro ? x + (Math.random() - 0.5) * W * 0.9 : x, y: intro ? y + (Math.random() - 0.5) * H * 0.9 : y, vx: 0, vy: 0, s });
      }
    }
    kick();
  }

  function frame() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    const R = Math.min(130, W * 0.2), R2 = R * R;
    let moving = 0;
    for (const p of P) {
      if (!paused && !RM) {
        if (mouse.on) {
          const dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
          if (d2 < R2) {
            const d = Math.sqrt(d2) || 1, f = (1 - d / R) ** 2 * 3.2;
            p.vx += (dx / d) * f + (Math.random() - 0.5) * 1.6;
            p.vy += (dy / d) * f + (Math.random() - 0.5) * 1.6 - f * 0.35;
          }
        }
        p.vx = (p.vx + (p.hx - p.x) * 0.035) * 0.88;
        p.vy = (p.vy + (p.hy - p.y) * 0.035) * 0.88;
        p.x += p.vx; p.y += p.vy;
        if (Math.abs(p.vx) + Math.abs(p.vy) > 0.03 || Math.abs(p.hx - p.x) > 0.3) moving++;
      }
      const sp = sprites[p.s];
      ctx.drawImage(sp, p.x * dpr - sp.width / 2, p.y * dpr - sp.height / 2);
    }
    if (moving || mouse.on) requestAnimationFrame(frame); else running = false;
  }
  function kick() { if (!running) { running = true; requestAnimationFrame(frame); } }

  img.onload = build;
  let rz;
  addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { P = []; build(); }, 150); });
  const setMouse = (e) => { const r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.on = true; kick(); };
  cv.addEventListener("pointermove", setMouse);
  cv.addEventListener("pointerdown", setMouse);
  cv.addEventListener("pointerleave", () => { mouse.on = false; });

  /* pause */
  const pb = $("#pause");
  pb.addEventListener("click", () => {
    paused = !paused;
    pb.setAttribute("aria-pressed", paused);
    pb.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
    $(".track").style.animationPlayState = paused ? "paused" : "running";
    if (!paused) kick();
  });

  /* capabilities: pinned, zoom between statues */
  const caps = $("#caps"), panels = $$(".cap"), tabs = $$(".tabs button"), N = panels.length;
  function capsUpdate() {
    const top = caps.offsetTop, len = caps.offsetHeight - innerHeight;
    const p = clamp((scrollY - top) / len);
    const f = p * N;
    panels.forEach((el, i) => {
      const d = f - i; // 0..1 while this panel is current
      const last = i === N - 1, first = i === 0;
      let op = 0;
      if (d > -0.08 && (d < 1 || last)) {
        const fin = first ? 1 : clamp((d + 0.08) / 0.16);
        const fout = last ? 1 : 1 - clamp((d - 0.86) / 0.14);
        op = Math.min(fin, fout);
      }
      el.style.opacity = op;
      el.classList.toggle("vis", op > 0.01);
      if (op <= 0.01) return;
      const im = el.querySelector("img"), cp = el.querySelector(".cap-copy");
      // leaving: zoom deep into the statue; arriving: settle from slightly large
      const zin = first || RM ? 1 : 1 + 0.18 * (1 - clamp((d + 0.08) / 0.2));
      const zout = last || RM ? 1 : 1 + 2.4 * clamp((d - 0.7) / 0.3) ** 2;
      im.style.transform = `scale(${zin * zout})`;
      cp.style.opacity = last ? clamp((d + 0.08) / 0.16) : clamp(1 - (d - 0.56) / 0.13) * clamp((d + 0.08) / 0.16 + (first ? 1 : 0));
      cp.style.transform = RM ? "" : `translateY(${(1 - clamp((d + 0.08) / 0.2)) * 14}px)`;
    });
    tabs.forEach((t, i) => {
      const fill = clamp(f - (i + 1));
      t.querySelector("b").style.transform = `scaleX(${fill})`;
      t.classList.toggle("on", f >= i + 1 && (f < i + 2 || i === N - 2));
    });
  }
  tabs.forEach((t) => t.addEventListener("click", () => {
    const i = +t.dataset.go, len = caps.offsetHeight - innerHeight;
    scrollTo({ top: caps.offsetTop + ((i + 0.3) / N) * len, behavior: RM ? "auto" : "smooth" });
  }));

  /* risk tiers: circle reveal + drawings */
  const tw = $("#tiers"), pane = $("#tiersPane");
  function tiersUpdate() {
    const q = clamp((scrollY - tw.offsetTop + innerHeight * 0.15) / (innerHeight * 0.85));
    pane.style.clipPath = q >= 1 ? "none" : `circle(${(RM ? (q > 0 ? 1 : 0) : q) * 120}% at 50% 55%)`;
  }

  const svg = $("#drawing");
  const g = (cls, inner, extra = "") => `<g class="${cls}" ${extra}>${inner}</g>`;
  const L = (x1, y1, x2, y2, c = "stroke") => `<line class="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  function guides() {
    let s = `<circle class="guide" cx="260" cy="280" r="200"/><circle class="guide" cx="260" cy="280" r="168"/>`;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2, r1 = i % 6 ? 196 : 188;
      s += L(260 + r1 * Math.cos(a), 280 + r1 * Math.sin(a), 260 + 204 * Math.cos(a), 280 + 204 * Math.sin(a), "guide");
    }
    s += `<line class="guide" x1="20" y1="280" x2="500" y2="280" stroke-dasharray="4 5"/><line class="guide" x1="260" y1="40" x2="260" y2="510" stroke-dasharray="4 5"/>`;
    s += L(130, 60, 130, 500, "guide") + L(390, 60, 390, 500, "guide");
    return s;
  }
  function steps(x1, x2, y, n = 3, dx = 46, dy = -26) {
    let s = "";
    for (let k = 0; k < n; k++) {
      const a = x1 - (n - 1 - k) * 10, b = x2 + (n - 1 - k) * 10, yy = y - k * 12;
      s += `<path class="fill" d="M${a} ${yy}h${b - a}l${dx} ${dy}v-12l${-dx} ${-dy}h${a - b}z"/>`;
      s += `<path class="fill" d="M${a} ${yy - 12}l${dx} ${dy}h${b - a}l${-dx} ${-dy}z" style="fill:#f3d3cc"/>`;
    }
    return s;
  }
  function column(cx, top, bot, w, hi = false) {
    let s = `<rect class="fill" x="${cx - w / 2}" y="${top}" width="${w}" height="${bot - top}" ${hi ? 'style="fill:#d99a2b"' : ""}/>`;
    for (let k = 1; k < 5; k++) s += L(cx - w / 2 + (w * k) / 5, top + 2, cx - w / 2 + (w * k) / 5, bot - 2);
    s += `<rect class="fill" x="${cx - w / 2 - 4}" y="${top - 8}" width="${w + 8}" height="8"/><rect class="fill" x="${cx - w / 2 - 3}" y="${bot}" width="${w + 6}" height="6"/>`;
    return s;
  }
  const drawings = [
    // routine: one column
    () => {
      let s = steps(205, 315, 470, 3);
      s += `<rect class="fill" x="232" y="132" width="56" height="300"/>`;
      for (let k = 1; k < 8; k++) s += L(232 + k * 7, 140, 232 + k * 7, 428);
      s += `<rect class="fill" x="212" y="110" width="96" height="14"/><rect class="fill" x="222" y="124" width="76" height="10"/>`;
      s += `<circle class="fill" cx="216" cy="132" r="12"/><circle class="stroke" cx="216" cy="132" r="6"/><circle class="fill" cx="304" cy="132" r="12"/><circle class="stroke" cx="304" cy="132" r="6"/>`;
      s += `<rect class="fill" x="226" y="432" width="68" height="8"/>`;
      return s;
    },
    // high: temple
    () => temple(false),
    // critical: temple with one column flagged
    () => temple(true),
  ];
  function temple(flag) {
    let s = steps(110, 390, 450, 3);
    s += `<path class="fill" d="M390 414l46 -26v-150l-46 26z" style="fill:#f3d3cc"/>`;
    const xs = [126, 178, 230, 282, 334, 374];
    xs.forEach((x, i) => (s += column(x + 7, 262, 414, 18, flag && i === 3)));
    s += `<rect class="fill" x="104" y="236" width="292" height="26"/>`;
    s += L(104, 248, 396, 248);
    s += `<path class="fill" d="M396 236l46 -26v26l-46 26z" style="fill:#f3d3cc"/>`;
    s += `<path class="fill" d="M100 236L250 176L396 236z"/><path class="stroke" d="M126 228L250 184L372 228z"/>`;
    s += `<path class="fill" d="M250 176l46 -26l146 60l-46 26z" style="fill:#e9b9b4"/>`;
    for (let k = 1; k < 7; k++) s += L(250 + (146 * k) / 7, 176 + (60 * k) / 7, 296 + (146 * k) / 7, 150 + (60 * k) / 7);
    s += `<circle class="fill" cx="250" cy="214" r="7"/><circle cx="250" cy="214" r="2.5" fill="#5B0931"/>`;
    if (flag) s += `<g transform="translate(292 300)"><circle r="15" fill="#5B0931"/><text y="5" text-anchor="middle" font-size="16" font-weight="700" fill="#FDF6DC" font-family="Inter">!</text></g><text x="262" y="500" text-anchor="middle" font-size="11" font-family="JetBrains Mono" fill="#5B0931">account ≠ last invoice</text>`;
    return s;
  }
  function net() {
    const pts = [[78, 220], [140, 110], [262, 80], [400, 120], [452, 250], [410, 400], [110, 400]];
    let s = "";
    const pairs = [[0, 2], [1, 3], [2, 4], [3, 5], [4, 6], [5, 0], [6, 1], [0, 4], [1, 5]];
    pairs.forEach(([a, b]) => (s += `<line class="net" x1="${pts[a][0]}" y1="${pts[a][1]}" x2="${pts[b][0]}" y2="${pts[b][1]}"/>`));
    pts.forEach(([x, y]) => (s += `<rect class="node" x="${x - 6}" y="${y - 6}" width="12" height="12" rx="2"/>`));
    return s;
  }
  let tier = 0, anchored = false;
  function draw() {
    svg.innerHTML = guides() + g("g-in", drawings[tier]()) + g("g-in", net(), `style="opacity:${anchored ? 1 : 0}"`);
  }
  draw();
  $$(".acc .row[data-t]").forEach((r) => r.addEventListener("click", () => {
    $$(".acc .row[data-t]").forEach((x) => { x.classList.remove("on"); x.setAttribute("aria-checked", "false"); });
    r.classList.add("on"); r.setAttribute("aria-checked", "true");
    tier = +r.dataset.t;
    const cur = svg.querySelector(".g-in");
    if (cur && !RM) { cur.style.opacity = 0; setTimeout(draw, 220); } else draw();
  }));
  $("#anchor").addEventListener("change", (e) => { anchored = e.target.checked; draw(); });

  /* numbers */
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const to = +e.target.dataset.to, t0 = performance.now();
    const tick = (t) => { const k = clamp((t - t0) / 900); e.target.textContent = Math.round(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(tick); };
    RM ? (e.target.textContent = to) : requestAnimationFrame(tick);
  }), { threshold: 0.6 });
  $$(".bign [data-to]").forEach((n) => io.observe(n));

  /* reveal */
  const rv = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); rv.unobserve(e.target); } }), { threshold: 0.2 });
  $$(".why .eyebrow,.why-text,.nums .eyebrow,.nums .h-mid,.bign,.next-copy > *,.next-art").forEach((el) => { el.classList.add("rv"); rv.observe(el); });

  const onScroll = () => { capsUpdate(); tiersUpdate(); };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll);
  onScroll();
})();
