/**
 * WebGL voice orb: a lit sphere with liquid flowing inside.
 * - interior: domain-warped fbm noise sampled on the sphere surface, slowly rotating
 * - lighting: key light from lower-left, soft specular, fresnel rim, dark upper-right falloff
 * - film grain re-rolled every frame
 * Uniforms: u_level (voice 0..1), u_mix (0 warm "speaking" palette → 1 cool "listening"), u_time.
 */

export const VERT = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

export const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_level;
uniform float u_mix;
uniform float u_seed;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
        mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
        mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 1.9 + vec3(1.7, 9.2, 3.1);
    a *= 0.42;
  }
  return v;
}

mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / (0.5 * min(u_res.x, u_res.y));
  float px = 2.0 / min(u_res.x, u_res.y);

  // Sphere radius breathes a touch; the rim wobbles with the voice.
  float ang = atan(p.y, p.x);
  float wob = (sin(ang * 3.0 + u_time * 2.3) * 0.5 + sin(ang * 5.0 - u_time * 1.9) * 0.3) * u_level * 0.018;
  float R = 0.9 + 0.006 * sin(u_time * 0.8) + u_level * 0.02 + wob;
  float r = length(p);
  float alpha = smoothstep(R, R - 1.5 * px, r);
  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }

  vec2 q = p / R;
  float z = sqrt(max(0.0, 1.0 - dot(q, q)));
  vec3 n = normalize(vec3(q, z));

  // Liquid interior: sample noise on the (rotating) sphere surface, warped twice.
  float t = u_time;
  vec3 sp = rotY(t * 0.07) * rotX(t * 0.05) * (n * 0.85 + vec3(u_seed));
  vec3 w1 = vec3(fbm(sp + vec3(0.0, 0.0, t * 0.10)), fbm(sp + vec3(5.2, 1.3, -t * 0.08)), fbm(sp + vec3(2.1, 7.7, t * 0.06)));
  float warp = 1.25 + u_level * 1.2;
  vec3 w2 = vec3(fbm(sp + warp * w1 + vec3(1.7, 9.2, t * 0.12)), fbm(sp + warp * w1 + vec3(8.3, 2.8, -t * 0.1)), 0.0);
  float f = fbm(sp + warp * vec3(w2.xy, w1.z));
  float g = fbm(sp * 1.7 - vec3(t * 0.09) + 3.0 * w2.x);

  // Palettes: warm (speaking) and cool (listening).
  vec3 deep   = mix(vec3(0.055, 0.025, 0.02), vec3(0.03, 0.025, 0.07), u_mix);
  vec3 rust   = mix(vec3(0.42, 0.14, 0.09),   vec3(0.17, 0.12, 0.46), u_mix);
  vec3 coral  = mix(vec3(0.86, 0.38, 0.28),   vec3(0.42, 0.44, 0.98), u_mix);
  vec3 peach  = mix(vec3(0.98, 0.80, 0.74),   vec3(0.86, 0.84, 1.00), u_mix);
  vec3 lilac  = mix(vec3(0.62, 0.64, 1.00),   vec3(0.55, 0.88, 1.00), u_mix);

  float k = smoothstep(0.22, 0.78, f);
  vec3 col = mix(deep, rust, smoothstep(0.0, 0.45, k));
  col = mix(col, coral, smoothstep(0.35, 0.8, k));
  col = mix(col, peach, smoothstep(0.78, 1.0, k) * 0.8);
  // lilac veins near the lit lower-left edge
  float lilacMask = smoothstep(0.45, 0.75, g) * smoothstep(0.35, -0.95, q.x + q.y * 0.6);
  col = mix(col, lilac, lilacMask * 0.85);

  // Lighting.
  vec3 L = normalize(vec3(-0.7, -0.45, 0.6));
  float diff = clamp(dot(n, L), 0.0, 1.0);
  float shadow = smoothstep(-0.2, 0.9, dot(q, normalize(vec2(0.7, 0.75))));   // upper-right darkness
  col *= (0.28 + 1.0 * diff) * (1.0 - 0.66 * shadow);
  col *= 1.0 + u_level * 0.55;                                                  // voice brightens

  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);
  float spec = pow(clamp(dot(n, H), 0.0, 1.0), 28.0);
  col += spec * mix(vec3(1.0, 0.86, 0.82), vec3(0.85, 0.88, 1.0), u_mix) * 0.18;

  float fres = pow(1.0 - z, 3.0);
  col += fres * lilac * 0.75 * smoothstep(0.6, -0.8, q.x + q.y);              // cool rim on the lit side
  col *= 1.0 - 0.35 * fres * shadow;                                            // rim falls off into shadow

  // Film grain, re-rolled each frame.
  float grain = hash(vec3(gl_FragCoord.xy, floor(u_time * 24.0))) - 0.5;
  col += grain * 0.085;

  col = pow(max(col, 0.0), vec3(0.95));
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

export interface OrbGL {
  draw(time: number, level: number, mix: number): void;
  resize(): void;
  dispose(): void;
}

export function createOrbGL(canvas: HTMLCanvasElement): OrbGL | null {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: true, alpha: true });
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a_pos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const u = {
    res: gl.getUniformLocation(prog, "u_res"),
    time: gl.getUniformLocation(prog, "u_time"),
    level: gl.getUniformLocation(prog, "u_level"),
    mix: gl.getUniformLocation(prog, "u_mix"),
    seed: gl.getUniformLocation(prog, "u_seed"),
  };
  gl.uniform1f(u.seed, 3.7);
  gl.clearColor(0, 0, 0, 0);

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const s = Math.round(canvas.clientWidth * dpr);
    if (canvas.width !== s) {
      canvas.width = canvas.height = s;
      gl.viewport(0, 0, s, s);
    }
    gl.uniform2f(u.res, canvas.width, canvas.height);
  };
  resize();

  return {
    draw(time, level, mix) {
      gl.uniform1f(u.time, time);
      gl.uniform1f(u.level, level);
      gl.uniform1f(u.mix, mix);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
    resize,
    dispose() {
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    },
  };
}
