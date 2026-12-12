export type DialState = "on" | "off" | "waiting" | "paused" | "error";

const WIDTH = 412;
const HEIGHT = 268;
const LEVEL: Record<DialState, number> = { on: 1, off: 0, waiting: 0.54, paused: 0.03, error: 0.1 };

function dialGlyph(status: DialState): string {
  switch (status) {
    case "waiting": return '<path d="m6 6 12 12M18 6 6 18"/>';
    case "error": return '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>';
    case "paused": return '<path fill="currentColor" d="M5 5a2 2 0 0 1 3-1.73l12 7a2 2 0 0 1 0 3.46l-12 7A2 2 0 0 1 5 19Z"/>';
    default: return '<path d="M12 2v10M18.4 6.6a9 9 0 1 1-12.77.04"/>';
  }
}

/** Normal button activation stays with the application, including cancellation during setup. */
export function connectionDial(status: DialState, label: string, disabled: boolean): string {
  const name = label.replace(/[\r\n]/g, "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
  const ratio = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const density = Math.min(3, Math.max(2, ratio * 1.35));
  // Keep the backing resolution in the template. Otherwise patchHtml resets the canvas on every snapshot.
  return `<div class="hero" data-dial-state="${status}">
    <canvas class="silk" width="${Math.round(WIDTH * density)}" height="${Math.round(HEIGHT * density)}" aria-hidden="true"></canvas>
    <div class="bloom" aria-hidden="true"></div>
    <div class="dial">
      <span class="ticks" aria-hidden="true"></span><span class="orbit" aria-hidden="true"></span>
      <button type="button" id="power-button" class="power-button" aria-label="${name}" aria-busy="${status === "waiting"}"${disabled ? " disabled" : ""}>
        <span class="dial-ring" aria-hidden="true"><span class="dial-glass">
          <svg width="65" height="65" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${dialGlyph(status)}</svg>
        </span></span>
      </button>
    </div>
  </div>`;
}

const { abs, sin, cos, exp, PI } = Math;
const clamp = (x: number): number => Math.min(1, Math.max(x, 0));
const mix = (a: number, b: number, fraction: number): number => a + (b - a) * fraction;
function ease(time: number): number {
  const x = clamp(time);
  return x * x * (3 - 2 * x);
}

const SEGMENTS = 32;
const STEP = (WIDTH + 20) / SEGMENTS;

// Two cubic arcs share their middle control point. Precompute the resting surface for each fold.
type Edge = readonly [number, number, number, number, number, number, number];
function curve(edge: Edge, u: number): number {
  const start = u < 0.5 ? 0 : 3;
  const t = u < 0.5 ? u * 2 : u * 2 - 1;
  const r = 1 - t;
  return r ** 3 * edge[start] + 3 * r * r * t * edge[start + 1]! +
    3 * r * t * t * edge[start + 2]! + t ** 3 * edge[start + 3]!;
}

function sheet(top: Edge, bottom: Edge, fold: number, shift: number, strength: number) {
  const slices = Array.from({ length: SEGMENTS + 1 }, (_, index) => {
    const u = index / SEGMENTS;
    return {
      u, a: curve(top, u), b: curve(bottom, u), top: 0, bottom: 0, bend: 0, depth: 0, twist: 0,
    };
  });
  return { fold, shift, strength, slices };
}

function createSilk() {
  const layers = [
    sheet([153, 205, 245, 206, 167, 210, 150], [111, 120, 204, 202, 200, 182, 117], 16, 2.1, 0.37),
    sheet([141, 174, 238, 215, 192, 109, 138], [186, 229, 232, 201, 170, 234, 155], -12, 1.3, 0.51),
    sheet([119, 126, 244, 218, 192, 84, 84], [107, 162, 245, 204, 163, 158, 114], 17, 3.8, 0.53),
    sheet([90, 94, 233, 206, 179, 43, 51], [145, 162, 256, 213, 170, 99, 124], -8, 0.15, 1),
  ];

  // A fixed weave prevents glitter from jumping after navigation or a theme switch.
  let seed = 5379;
  const sample = (): number => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const glints = Array.from({ length: 94 }, () => ({
    u: sample() * SEGMENTS, size: sample() * 0.63 + 0.22, drift: sample() ** 2 * 17 + 1, phase: sample() * 6.28,
  }));
  const fibers = Array.from({ length: 91 }, () => 0.09 + 0.26 * (0.48 + 0.92 * sample()));
  const threads = (count: number) => Array.from({ length: count + 1 }, (_, i) => {
    const v = (1 - cos(PI * i / count)) / 2;
    return { v, lift: sin(PI * v), width: fibers[i]! };
  });
  const fine = threads(46);
  const main = threads(90);
  const line = new Float32Array(SEGMENTS + 1);

  function section(layer: typeof layers[number], v: number, lift: number): void {
    for (let i = 0; i <= SEGMENTS; i++) {
      const s = layer.slices[i]!;
      const z = s.depth * (2 * v - 1) + s.twist * lift * 12;
      const y = mix(s.top, s.bottom, v) + lift * s.bend;
      line[i] = 134 + (y - 134) * (730 / (730 - z));
    }
  }

  function stroke(c: CanvasRenderingContext2D, width: number, alpha: number, color: string | CanvasGradient): void {
    c.beginPath();
    c.moveTo(-10, line[0]!);
    for (let i = 1; i <= SEGMENTS; i++) {
      const x = i * STEP - 10;
      const p = line[i - 1]!;
      const q = line[i]!;
      c.bezierCurveTo(
        x - STEP * 2 / 3, p + (q - line[Math.max(i - 2, 0)]!) / 6,
        x - STEP / 3, q - (line[Math.min(i + 1, SEGMENTS)]! - p) / 6, x, q,
      );
    }
    c.lineWidth = width;
    c.globalAlpha = clamp(alpha);
    c.strokeStyle = color;
    c.stroke();
  }

  return function paint(
    c: CanvasRenderingContext2D, light: boolean, t: number, level: number, age: number, depth: number,
  ): void {
    // A resting or reduced-motion canvas has no press timestamp. Keep the
    // distance finite even when the pulse has zero amplitude.
    const front = 64 + Math.min(age, 1) * 247;
    const pulse = age < 1 ? ease(age / 0.14) * (1 - ease((age - 0.45) / 0.55)) : 0;
    const power = (0.24 + 0.64 * level) * (1 - 0.035 * cos(0.92 * t)) + 0.06 * depth;
    const spike = pulse * (0.54 + 0.12 * level);
    const amplitude = 4.2 + level * 6.2;
    const azure = light ? "#2567cf" : "#208aff";
    const cyan = light ? "#1f85da" : "#6dcaff";
    const bright = light ? "#135ab9" : "#a7efff";
    const violet = light ? "#557acf" : "#384bfc";
    c.clearRect(0, 0, WIDTH, HEIGHT);
    c.globalCompositeOperation = light ? "source-over" : "lighter";
    const flow = c.createLinearGradient(0, 0, WIDTH, 0);
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const dist = abs(WIDTH * (u - 0.5));
      const hit = spike ? spike * exp(-(((dist - front) / 38) ** 2)) : 0;
      const gleam = 0.5 + 0.5 * cos(u * 12 - t * 1.35);
      const alpha = power * (0.66 + 0.23 * gleam) + hit;
      flow.addColorStop(u, light
        ? `rgba(44,119,216,${clamp(alpha * 0.76)})`
        : `rgba(${Math.round(46 + gleam * 35)},${Math.round(142 + gleam * 42)},255,${clamp(alpha)})`);
    }

    for (const [j, layer] of layers.entries()) {
      const { shift } = layer;
      for (const s of layer.slices) {
        const u = s.u;
        const distance = (abs(u - 0.5) * 432 - front) / 36;
        const hit = pulse ? pulse * exp(-distance * distance) : 0;
        const breath = amplitude * (0.78 * sin(t - 6.8 * u + shift * 0.36) + 0.44 * sin(9.2 * u + t * 0.62 + shift * 0.72));
        const plane = breath - hit * (11 - 6 * distance) + depth * 3.6 + 7 * (1 - level);
        s.top = s.a + plane + sin(t * 0.72 + u * 7.7 + shift) * amplitude * 0.39;
        s.bottom = s.b + plane - amplitude * 0.64 * cos(t * 0.81 - u * 6 + shift) - hit * 3;
        s.bend = layer.fold * (0.76 * sin(u * 6.2 + t * 0.64 + shift) + 0.35);
        s.depth = 8 * cos(t * 0.56 - 5.8 * u + shift) + 10 * sin(u * 3.4 + shift * 1.2);
        s.twist = sin(u * 6.1 + t * 0.66 + shift);
      }
      const opacity = layer.strength * (light ? 0.74 : 1);
      const strength = opacity * power;
      section(layer, 0.4, sin(PI * 0.4));
      stroke(c, 64, 0.04 * strength, azure);
      stroke(c, 44, 0.034 * strength, azure);
      const crest = 0.22 + 0.115 * sin(0.67 * t + j);
      for (const { v, lift, width } of j === 3 ? main : fine) {
        section(layer, v, lift);
        const sheen = 1 + 0.8 * exp(-(((v - crest) / 0.085) ** 2));
        const tint = opacity * width * sheen * (j === 3 ? 0.57 : 0.48);
        stroke(c, 1.35 + width, v < 0.48 ? tint : tint * power * 0.58, v < 0.48 ? flow : violet);
      }
      section(layer, 0, 0);
      stroke(c, 19, 0.044 * strength, azure);
      stroke(c, 10, 0.06 * strength, azure);
      stroke(c, 4, 0.14 * strength, cyan);
      stroke(c, 1.15, 0.62 * opacity, flow);
      stroke(c, 0.55, 0.44 * strength, bright);
      if (j === 3) {
        c.fillStyle = cyan;
        for (const p of glints) {
          const index = Math.floor(p.u);
          const y = mix(line[index]!, line[index + 1]!, p.u - index) - p.drift + sin(t * 0.8 + p.phase) * 1.6;
          c.globalAlpha = (0.12 + 0.09 * sin(t * 1.4 + p.phase)) * power;
          c.beginPath();
          c.arc(p.u * STEP - 10 + cos(t * 0.8 + p.phase) * 3, y, p.size, 0, 2 * PI);
          c.fill();
        }
      }
      section(layer, 1, 0);
      stroke(c, 6, 0.094 * strength, azure);
      stroke(c, 1.05, 0.46 * strength, cyan);
    }
    if (pulse > 0) {
      const trail = c.createLinearGradient(0, 0, WIDTH, 0);
      for (let i = 0; i <= 32; i++) {
        const dist = abs(i / 32 - 0.5) * WIDTH;
        const alpha = spike * exp(-(((dist - front) / 34) ** 2));
        trail.addColorStop(i / 32, light ? `rgba(57,147,246,${alpha})` : `rgba(136,226,255,${alpha})`);
      }
      stroke(c, 12, 0.18, trail);
      stroke(c, 1.6, 0.68, trail);
    }
    c.globalAlpha = 1;
  };
}
interface Surface {
  hero: HTMLElement;
  button: HTMLButtonElement;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  state: DialState;
}

interface Animation {
  sync(surface: Surface): void;
  dispose(): void;
}

const animations = new WeakMap<HTMLElement, Animation>();

function createAnimation(root: HTMLElement, initial: Surface): Animation {
  const events = new AbortController();
  const options = { signal: events.signal };
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const paint = createSilk();
  let current = initial;
  let target = LEVEL[initial.state];
  let source = target;
  let sourceFace = target;
  let changed = -Infinity;
  let pressed = -Infinity;
  let released = -Infinity;
  let visible = true;
  let running = false;
  let phase = 0.58;
  let last = 0;
  let raf = 0;
  let light = false;

  function draw(ms: number, elapsed: number): void {
    const { hero, context, state } = current;
    const age = (ms - pressed) / 1000;
    const level = mix(source, target, ease((ms - changed) / 900));
    const face = mix(sourceFace, target, ease((ms - changed) / 420));
    const depth = pressed === -Infinity ? 0 :
      ease(age / 0.115) * (1 - ease((ms - Math.max(released, pressed + 115)) / 220));
    phase += elapsed * (0.51 + 0.26 * level + (state === "waiting" ? 0.36 : 0));
    paint(context, light, phase, level, age, depth);
    // Only the canvas changes during ambient motion. Do not invalidate the DOM or update the session timer.
    if (!elapsed || ms - changed < 1000 || ms - released < 360 || released === Infinity) {
      hero.style.setProperty("--dial-energy", level.toFixed(3));
      hero.style.setProperty("--dial-face", face.toFixed(3));
      hero.style.setProperty("--dial-press", depth.toFixed(3));
    }
  }

  function tick(ms: number): void {
    if (!current.canvas.isConnected) {
      dispose();
      return;
    }
    const active = ms - pressed < 1050 || ms - changed < 1000 || current.state === "waiting";
    const interval = active ? 30 : current.state === "on" ? 40 : 60;
    if (ms - last >= interval) {
      draw(ms, Math.min(ms - last, 75) / 1000);
      last = ms;
    }
    raf = window.requestAnimationFrame(tick);
  }

  function resume(): void {
    if (raf) window.cancelAnimationFrame(raf);
    const { hero, canvas, context } = current;
    light = document.documentElement.dataset.theme === "light";
    running = visible && !document.hidden && !reduce?.matches && !hero.closest("[inert], [hidden]") &&
      !root.querySelector('[aria-modal="true"]');
    if (!running) {
      changed = pressed = released = -Infinity;
    }
    hero.classList.toggle("dial-still", !running);
    last = performance.now();
    context.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    if (!document.hidden && visible) draw(last, 0);
    raf = running ? window.requestAnimationFrame(tick) : 0;
  }

  function press(event: PointerEvent | KeyboardEvent): void {
    if (!running || !(event.target instanceof Node) || !current.button.contains(event.target) ||
        current.button.matches(':disabled,[aria-disabled="true"]')) return;
    pressed = performance.now();
    released = Infinity;
  }

  function release(): void {
    if (released === Infinity) released = performance.now();
  }

  const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
    const entry = entries.find((item) => item.target === current.canvas);
    if (entry && visible !== entry.isIntersecting) {
      visible = entry.isIntersecting;
      resume();
    }
  });
  observer?.observe(initial.canvas);
  root.addEventListener("pointerdown", (event) => {
    if (event.isPrimary && event.button === 0) press(event);
  }, options);
  root.addEventListener("keydown", (event) => {
    if (!event.repeat && (event.key === " " || event.key === "Enter")) press(event);
  }, options);
  window.addEventListener("pointerup", release, options);
  window.addEventListener("pointercancel", release, options);
  window.addEventListener("keyup", release, options);
  window.addEventListener("blur", release, options);
  document.addEventListener("visibilitychange", resume, options);
  reduce?.addEventListener?.("change", resume, options);

  function dispose(): void {
    if (raf) window.cancelAnimationFrame(raf);
    events.abort();
    observer?.disconnect();
    animations.delete(root);
  }

  function sync(next: Surface): void {
    if (current.canvas !== next.canvas) {
      observer?.disconnect();
      observer?.observe(next.canvas);
      visible = true;
    }
    if (current.state !== next.state) {
      const ms = performance.now();
      source = mix(source, target, ease((ms - changed) / 900));
      sourceFace = mix(sourceFace, target, ease((ms - changed) / 420));
      changed = ms;
      target = LEVEL[next.state];
    }
    current = next;
    resume();
  }

  return { sync, dispose };
}

/** Called after DOM reconciliation, even when the home screen has been replaced by another page. */
export function syncConnectionDial(root: HTMLElement): void {
  const hero = root.querySelector<HTMLElement>(".hero[data-dial-state]");
  const canvas = hero?.querySelector<HTMLCanvasElement>("canvas.silk");
  const button = hero?.querySelector<HTMLButtonElement>("#power-button");
  const state = hero?.dataset.dialState;
  const previous = animations.get(root);
  if (!hero || !canvas || !button || !state || !isDialState(state) ||
      typeof window.CanvasRenderingContext2D === "undefined" || !window.requestAnimationFrame) {
    previous?.dispose();
    return;
  }
  const context = canvas.getContext("2d");
  if (!context) {
    previous?.dispose();
    return;
  }
  const surface = { hero, button, canvas, context, state };
  const animation = previous ?? createAnimation(root, surface);
  if (!previous) animations.set(root, animation);
  animation.sync(surface);
}

function isDialState(state: string): state is DialState {
  return Object.prototype.hasOwnProperty.call(LEVEL, state);
}
