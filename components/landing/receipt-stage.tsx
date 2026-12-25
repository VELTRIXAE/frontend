"use client";

import { useEffect, useRef, useState } from "react";
import { paintReceipt } from "./receipt-art";

const rows = 110;
const paperLength = 4.55;
const halfWidth = 1;

const vertexSource = `#version 300 es
in vec3 position; in vec3 normal; in vec2 uv;
uniform mat4 view; uniform vec2 tilt;
out vec3 vNormal; out vec2 vUv; out vec3 vPoint;
void main() {
  float a = tilt.x; float b = tilt.y;
  mat3 turn = mat3(cos(a),0.,-sin(a), 0.,1.,0., sin(a),0.,cos(a));
  mat3 lean = mat3(1.,0.,0., 0.,cos(b),sin(b), 0.,-sin(b),cos(b));
  vec3 point = lean * turn * position;
  vNormal = lean * turn * normal; vUv = uv; vPoint = point;
  gl_Position = view * vec4(point, 1.);
}`;

const fragmentSource = `#version 300 es
precision highp float;
in vec3 vNormal; in vec2 vUv; in vec3 vPoint;
uniform sampler2D art; uniform float time;
out vec4 color;
vec3 spectrum(float t) { return .70 + .27 * cos(6.28318 * (t + vec3(.0, .34, .67))); }
void main() {
  // Torn lower edge.
  float tooth = abs(fract(vUv.x * 24.) - .5) * .014;
  if (vUv.y > .994 - tooth) discard;
  vec3 n = normalize(vNormal);
  bool front = gl_FrontFacing;
  if (!front) n = -n;
  vec3 eye = normalize(vec3(0., 0., 9.) - vPoint);
  vec3 light = normalize(vec3(-.5, .75, .95));
  float diffuse = max(dot(n, light), 0.);
  vec3 base = front ? texture(art, vUv).rgb : vec3(.80, .76, .97);
  if (!front) base -= .05 * step(.5, fract((vUv.x + vUv.y * 2.5) * 30.));
  vec3 lit = base * (mix(vec3(.45, .38, .82), vec3(.62, .58, .84), n.y * .5 + .5) + diffuse * .5);
  if (front) {
    // Holographic strip: its colour follows the viewing angle, like real foil.
    float band = smoothstep(.812, .816, vUv.x) * (1. - smoothstep(.898, .902, vUv.x));
    vec3 halfway = normalize(light + eye);
    float facing = dot(n, halfway);
    float cell = abs(fract(vUv.y * 87.) - .5) + abs(fract((vUv.x - .815) * 34.8) - .5);
    float facet = smoothstep(.46, .54, cell) * .13;
    vec3 foil = spectrum(facing * 2.6 + vUv.y * 2.2 + facet + time * .03) * (.66 + .4 * diffuse);
    foil += pow(max(facing, 0.), 30.) * .4;
    lit = mix(lit, foil, band * .96);
    lit += pow(max(facing, 0.), 60.) * .08;
  }
  color = vec4(min(lit, 1.), 1.);
}`;

function perspective(aspect: number, distance: number, offsetY: number) {
  const near = 0.1;
  const far = 40;
  const focal = 1 / Math.tan(0.36);
  const depth = 1 / (near - far);
  return new Float32Array([
    focal / aspect, 0, 0, 0,
    0, focal, 0, 0,
    0, 0, (far + near) * depth, -1,
    0, -offsetY * focal, -distance * (far + near) * depth + 2 * far * near * depth, distance,
  ]);
}

/** Writes the paper as a strip whose curve changes with time and with how much has been printed. */
function shapePaper(target: Float32Array, printed: number, time: number, energy: number) {
  const length = paperLength * printed;
  const segment = length / (rows - 1);
  let y = 0;
  let z = 0;
  for (let index = 0; index < rows; index++) {
    const along = index * segment;
    const share = along / paperLength;
    const fromEnd = (length - along) / paperLength;
    const sway = Math.min(1, share * 2.4);
    let angle = sway * (0.38 * Math.sin(share * 6.4 - time * 0.75) + 0.12 * Math.sin(share * 11 - time * 1.3));
    angle += energy * 0.2 * Math.sin(share * 26 - time * 22) * sway;
    const curl = Math.max(0, 1 - fromEnd / 0.2) * Math.min(1, printed * 3);
    angle += curl * curl * 2.1;
    const twist = sway * (0.2 * Math.sin(share * 3.6 - time * 0.55) - 0.1);
    if (index) {
      y -= Math.cos(angle) * segment;
      z += Math.sin(angle) * segment;
    }
    const v = 1 - printed + (printed * index) / (rows - 1);
    const cos = Math.cos(twist);
    const sin = Math.sin(twist);
    const drift = sway * 0.12 * Math.sin(share * 3 - time * 0.4);
    for (let side = 0; side < 2; side++) {
      const x = side ? halfWidth : -halfWidth;
      target.set([
        x * cos + drift, y, z - x * sin,
        sin * Math.cos(angle), Math.sin(angle), cos * Math.cos(angle),
        side, v,
      ], (index * 2 + side) * 8);
    }
  }
}

function build(context: WebGL2RenderingContext) {
  const program = context.createProgram();
  for (const [type, source] of [[context.VERTEX_SHADER, vertexSource], [context.FRAGMENT_SHADER, fragmentSource]] as const) {
    const shader = context.createShader(type);
    if (!shader) return null;
    context.shaderSource(shader, source);
    context.compileShader(shader);
    context.attachShader(program, shader);
  }
  context.linkProgram(program);
  return context.getProgramParameter(program, context.LINK_STATUS) ? program : null;
}

/** The hero receipt: a 3D strip of paper that prints out from under the header. */
export function ReceiptStage({ fallback }: { fallback: React.ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const context = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
    const program = context && build(context);
    if (!context || !program) {
      const timer = window.setTimeout(() => setSupported(false), 0);
      return () => window.clearTimeout(timer);
    }

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const vertices = new Float32Array(rows * 2 * 8);
    const indices = new Uint16Array((rows - 1) * 6);
    for (let row = 0; row < rows - 1; row++) {
      const start = row * 2;
      indices.set([start, start + 2, start + 1, start + 1, start + 2, start + 3], row * 6);
    }
    const vertexBuffer = context.createBuffer();
    context.useProgram(program);
    context.bindBuffer(context.ARRAY_BUFFER, vertexBuffer);
    context.bufferData(context.ARRAY_BUFFER, vertices.byteLength, context.DYNAMIC_DRAW);
    context.bindBuffer(context.ELEMENT_ARRAY_BUFFER, context.createBuffer());
    context.bufferData(context.ELEMENT_ARRAY_BUFFER, indices, context.STATIC_DRAW);
    ([["position", 3, 0], ["normal", 3, 12], ["uv", 2, 24]] as const).forEach(([name, size, offset]) => {
      const location = context.getAttribLocation(program, name);
      context.enableVertexAttribArray(location);
      context.vertexAttribPointer(location, size, context.FLOAT, false, 32, offset);
    });
    const viewLocation = context.getUniformLocation(program, "view");
    const tiltLocation = context.getUniformLocation(program, "tilt");
    const timeLocation = context.getUniformLocation(program, "time");
    context.enable(context.DEPTH_TEST);
    context.clearColor(0, 0, 0, 0);

    const pointer = { x: 0, y: 0 };
    const tilt = { x: -0.32, y: 0.04 };
    let frame = 0;
    let started = 0;
    let visible = true;
    let ready = false;
    let disposed = false;

    const render = (now: number) => {
      const seconds = still ? 2.4 : now / 1000;
      const elapsed = still ? 99 : (now - started) / 1000;
      // The feed moves one line at a time, like a till printer.
      const feed = Math.min(1, Math.max(0, elapsed - 0.25) / 2.3);
      const step = feed * 22;
      const notch = Math.floor(step) + Math.min(1, (step % 1) * 1.8);
      const printed = Math.max(0.02, Math.min(1, notch / 22));
      const energy = feed < 1 ? 0.35 : Math.max(0, 0.35 - (elapsed - 2.55) * 0.5);
      shapePaper(vertices, printed, seconds, still ? 0 : energy);
      tilt.x += (-0.32 + pointer.x * 0.42 - tilt.x) * 0.06;
      tilt.y += (0.04 + pointer.y * 0.14 - tilt.y) * 0.06;
      const aspect = canvas.width / canvas.height;
      // Fit the full paper in tall frames and its width in narrow ones.
      const distance = Math.max(5.8, 3.3 / aspect);
      const top = distance * Math.tan(0.36);
      context.viewport(0, 0, canvas.width, canvas.height);
      context.clear(context.COLOR_BUFFER_BIT | context.DEPTH_BUFFER_BIT);
      context.bindBuffer(context.ARRAY_BUFFER, vertexBuffer);
      context.bufferSubData(context.ARRAY_BUFFER, 0, vertices);
      const view = perspective(aspect, distance, 0);
      view[13] = (top + 0.12) / Math.tan(0.36);
      context.uniformMatrix4fv(viewLocation, false, view);
      context.uniform2f(tiltLocation, tilt.x, tilt.y);
      context.uniform1f(timeLocation, seconds);
      context.drawElements(context.TRIANGLES, indices.length, context.UNSIGNED_SHORT, 0);
    };
    const loop = (now: number) => {
      started ||= now;
      render(now);
      if (!still && visible) frame = window.requestAnimationFrame(loop);
    };
    const restart = () => {
      window.cancelAnimationFrame(frame);
      if (ready) frame = window.requestAnimationFrame(loop);
    };

    const styles = getComputedStyle(canvas);
    const mono = styles.getPropertyValue("--font-mono").trim() || "monospace";
    const display = styles.getPropertyValue("--font-display").trim() || "sans-serif";
    void Promise.allSettled([
      document.fonts.load(`600 32px ${mono}`), document.fonts.load(`800 48px ${display}`),
    ]).then(() => {
      if (disposed) return;
      const art = document.createElement("canvas");
      paintReceipt(art, mono, display);
      context.bindTexture(context.TEXTURE_2D, context.createTexture());
      context.texImage2D(context.TEXTURE_2D, 0, context.RGBA, context.RGBA, context.UNSIGNED_BYTE, art);
      context.generateMipmap(context.TEXTURE_2D);
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MIN_FILTER, context.LINEAR_MIPMAP_LINEAR);
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_S, context.CLAMP_TO_EDGE);
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_WRAP_T, context.CLAMP_TO_EDGE);
      const sharp = context.getExtension("EXT_texture_filter_anisotropic");
      if (sharp) context.texParameterf(context.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      ready = true;
      restart();
    });

    const resize = new ResizeObserver(() => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      restart();
    });
    resize.observe(canvas);
    const watch = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) restart();
    });
    watch.observe(canvas);
    const move = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", move, { passive: true });
    const lost = (event: Event) => {
      event.preventDefault();
      window.cancelAnimationFrame(frame);
      setSupported(false);
    };
    canvas.addEventListener("webglcontextlost", lost);
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      resize.disconnect();
      watch.disconnect();
      window.removeEventListener("pointermove", move);
      canvas.removeEventListener("webglcontextlost", lost);
    };
  }, []);

  return supported
    ? <canvas ref={ref} className="receipt-canvas" aria-hidden="true" />
    : <div className="receipt-fallback" aria-hidden="true">{fallback}</div>;
}
