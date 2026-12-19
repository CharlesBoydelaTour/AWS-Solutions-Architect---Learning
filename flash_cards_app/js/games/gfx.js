// gfx.js — a small 2D renderer for the games: WebGPU first, Canvas 2D fallback.
//
// Everything is drawn as batched triangles in pixel coordinates. The fragment
// shader turns some quads into shapes (signed-distance circles with glow,
// rounded rectangles, a striped synthwave sun, procedural animated tiles), so
// a frame is one draw call. A second pass adds bloom, vignette, scanlines and
// a hit flash. The Canvas 2D backend draws the same API with plain paths.
//
//   SH.gfx.create(canvas, { preferWebGPU }) -> Promise<renderer>
//   r.backend                    "webgpu" | "canvas2d"
//   r.begin(width, height, shakeX?, shakeY?)   start a frame (CSS pixels; DPR is handled)
//   r.rect(x, y, w, h, c, c2?)   c2 = bottom colour for a vertical gradient
//   r.quad(x0,y0, x1,y1, x2,y2, x3,y3, cTop, cBottom?)   corners clockwise from top-left
//   r.tri(x0,y0, x1,y1, x2,y2, c)
//   r.circle(x, y, radius, c, glow?)        glow 0..0.9 = share of the radius used for a soft halo
//   r.roundRect(x, y, w, h, radius, c)
//   r.sun(x, y, radius, cTop, cBottom, t)   synthwave sun with sliding stripes
//   r.tile(x, y, size, type, c, wx, wy)     procedural tile (0 grass, 1 water, 2 path, 3 floor, 4 wall, 5 lava)
//   r.end({ flash, fx })         submit; fx=false skips post-processing
// Colours are [r, g, b, a] with components 0..1.
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});

  var FLOATS = 12; // pos2 color4 uv2 prm4

  var SCENE_WGSL = [
    "struct U { res: vec2f, shake: vec2f, time: f32, flash: f32, fx: f32, pad: f32 };",
    "@group(0) @binding(0) var<uniform> u: U;",
    "struct VO { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) uv: vec2f, @location(2) p: vec4f };",
    "@vertex fn vs(@location(0) pos: vec2f, @location(1) c: vec4f, @location(2) uv: vec2f, @location(3) p: vec4f) -> VO {",
    "  var o: VO;",
    "  let q = pos + u.shake;",
    "  o.pos = vec4f(q.x / u.res.x * 2.0 - 1.0, 1.0 - q.y / u.res.y * 2.0, 0.0, 1.0);",
    "  o.c = c; o.uv = uv; o.p = p; return o;",
    "}",
    "fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }",
    "fn vnoise(p: vec2f) -> f32 {",
    "  let i = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(hash(i), hash(i + vec2f(1.0, 0.0)), s.x), mix(hash(i + vec2f(0.0, 1.0)), hash(i + vec2f(1.0, 1.0)), s.x), s.y);",
    "}",
    "fn tileColor(t: f32, base: vec3f, w: vec2f) -> vec3f {",
    "  let n = vnoise(w * 4.0); let n2 = vnoise(w * 11.0 + 7.0);",
    "  if (t < 0.5) {", // grass: blades and tufts
    "    let blade = smoothstep(0.62, 0.9, n2) * 0.18;",
    "    return base * (0.82 + n * 0.3) + vec3f(blade * 0.4, blade, blade * 0.2);",
    "  }",
    "  if (t < 1.5) {", // water: moving caustics
    "    let tt = u.time * 0.8;",
    "    let wv = sin(w.x * 6.0 + tt * 2.0 + sin(w.y * 4.0 + tt)) * 0.5 + 0.5;",
    "    let c2 = smoothstep(0.75, 1.0, vnoise(w * 3.0 + vec2f(tt * 0.6, -tt * 0.4)) * wv + 0.15);",
    "    return base * (0.75 + wv * 0.25) + vec3f(0.25, 0.45, 0.55) * c2;",
    "  }",
    "  if (t < 2.5) { return base * (0.85 + n * 0.25 + n2 * 0.08); }", // path
    "  if (t < 3.5) {", // stone floor with grout lines
    "    let g = fract(w * 2.0); let edge = min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y));",
    "    return base * (0.8 + n * 0.25) * (0.55 + 0.45 * smoothstep(0.0, 0.06, edge));",
    "  }",
    "  if (t < 4.5) {", // wall: bricks
    "    var b = w * vec2f(2.0, 4.0); b.x = b.x + floor(b.y) * 0.5; let g = fract(b);",
    "    let edge = min(min(g.x, 1.0 - g.x) * 0.5, min(g.y, 1.0 - g.y));",
    "    return base * (0.75 + n2 * 0.3) * (0.5 + 0.5 * smoothstep(0.0, 0.08, edge));",
    "  }",
    // lava: flowing glow
    "  let tt = u.time * 0.5; let l = vnoise(w * 2.5 + vec2f(tt, tt * 0.7)) * vnoise(w * 5.0 - vec2f(tt * 0.8, 0.0));",
    "  return mix(base * 0.6, vec3f(1.6, 0.9, 0.2), smoothstep(0.15, 0.5, l));",
    "}",
    "@fragment fn fs(i: VO) -> @location(0) vec4f {",
    "  let k = i.p.x; var a = i.c.a; var col = i.c.rgb;",
    "  if (k > 0.5 && k < 1.5) {", // circle: uv in [-1, 1], p.y glow share, p.w = 1 / radius in px
    "    let d = length(i.uv); let rc = 1.0 - i.p.y; let aa = max(i.p.w * 1.5, 0.002);",
    "    let core = 1.0 - smoothstep(rc - aa, rc + aa, d);",
    "    var halo = 0.0; if (i.p.y > 0.0) { let h = clamp(1.0 - (d - rc) / max(1.0 - rc, 0.001), 0.0, 1.0); halo = h * h * 0.55; }",
    "    a = a * max(core, halo);",
    "  } else if (k > 1.5 && k < 2.5) {", // rounded rect: uv in px from centre, p.yz half size, p.w radius
    "    let r = i.p.w; let q = abs(i.uv) - vec2f(i.p.y - r, i.p.z - r);",
    "    let sd = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;",
    "    a = a * clamp(0.5 - sd, 0.0, 1.0);",
    "  } else if (k > 2.5 && k < 3.5) {", // sun: uv in [-1,1]; stripes slide down the lower half
    "    let d = length(i.uv); a = a * (1.0 - smoothstep(0.985, 1.0, d));",
    "    if (i.uv.y > 0.05) { let s = fract(i.uv.y * 7.0 - i.p.y); let gap = (i.uv.y - 0.05) * 1.1; if (s < gap) { a = 0.0; } }",
    "  } else if (k > 3.5) {", // procedural tile: uv = world position in tiles, p.y = tile type
    "    col = tileColor(i.p.y, col, i.uv);",
    "  }",
    "  return vec4f(col * a, a);",
    "}",
  ].join("\n");

  var POST_WGSL = [
    "struct U { res: vec2f, shake: vec2f, time: f32, flash: f32, fx: f32, pad: f32 };",
    "@group(0) @binding(0) var<uniform> u: U;",
    "@group(0) @binding(1) var samp: sampler;",
    "@group(0) @binding(2) var tex: texture_2d<f32>;",
    "struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };",
    "@vertex fn vs(@builtin(vertex_index) vi: u32) -> VO {",
    "  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));",
    "  var o: VO; o.pos = vec4f(p[vi], 0.0, 1.0); o.uv = vec2f((p[vi].x + 1.0) * 0.5, 1.0 - (p[vi].y + 1.0) * 0.5); return o;",
    "}",
    "fn bright(c: vec3f) -> vec3f { let l = max(c.r, max(c.g, c.b)); return c * smoothstep(0.6, 1.0, l); }",
    "@fragment fn fs(i: VO) -> @location(0) vec4f {",
    "  let base = textureSample(tex, samp, i.uv).rgb;",
    "  var bloom = vec3f(0.0);",
    "  let px = 1.0 / u.res;",
    "  for (var ring = 1; ring <= 3; ring = ring + 1) {",
    "    let rad = f32(ring) * 5.0;",
    "    for (var s = 0; s < 8; s = s + 1) {",
    "      let ang = f32(s) * 0.7853982 + f32(ring) * 0.4;",
    "      bloom = bloom + bright(textureSample(tex, samp, i.uv + vec2f(cos(ang), sin(ang)) * rad * px).rgb) / f32(ring);",
    "    }",
    "  }",
    "  var c = base + bloom * 0.032 * u.fx;",
    "  let v = i.uv - 0.5; c = c * mix(1.0, 1.0 - dot(v, v) * 0.9, u.fx);",
    "  let scan = 0.96 + 0.04 * sin(i.uv.y * u.res.y * 1.6); c = c * mix(1.0, scan, u.fx);",
    "  c = mix(c, vec3f(1.0, 0.95, 0.9), u.flash);",
    "  return vec4f(c, 1.0);",
    "}",
  ].join("\n");

  // ---------------------------------------------------------------- batching
  function Batch() {
    this.data = new Float32Array(FLOATS * 6 * 2048);
    this.n = 0; // vertices
  }
  Batch.prototype.push = function (x, y, c, u, v, k, p1, p2, p3) {
    if ((this.n + 1) * FLOATS > this.data.length) {
      var bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    var d = this.data, o = this.n * FLOATS;
    d[o] = x; d[o + 1] = y;
    d[o + 2] = c[0]; d[o + 3] = c[1]; d[o + 4] = c[2]; d[o + 5] = c[3] === undefined ? 1 : c[3];
    d[o + 6] = u; d[o + 7] = v;
    d[o + 8] = k; d[o + 9] = p1 || 0; d[o + 10] = p2 || 0; d[o + 11] = p3 || 0;
    this.n++;
  };
  // A quad as two triangles; corners (a top-left, b top-right, c bottom-right, d bottom-left).
  Batch.prototype.quad = function (ax, ay, bx, by, cx, cy, dx, dy, ct, cb, uv, k, p1, p2, p3) {
    cb = cb || ct;
    uv = uv || [0, 0, 0, 0, 0, 0, 0, 0];
    this.push(ax, ay, ct, uv[0], uv[1], k, p1, p2, p3);
    this.push(bx, by, ct, uv[2], uv[3], k, p1, p2, p3);
    this.push(cx, cy, cb, uv[4], uv[5], k, p1, p2, p3);
    this.push(ax, ay, ct, uv[0], uv[1], k, p1, p2, p3);
    this.push(cx, cy, cb, uv[4], uv[5], k, p1, p2, p3);
    this.push(dx, dy, cb, uv[6], uv[7], k, p1, p2, p3);
  };

  function sharedApi(r, batch) {
    r.rect = function (x, y, w, h, c, c2) {
      batch.quad(x, y, x + w, y, x + w, y + h, x, y + h, c, c2, null, 0);
    };
    r.quad = function (x0, y0, x1, y1, x2, y2, x3, y3, c, c2) {
      batch.quad(x0, y0, x1, y1, x2, y2, x3, y3, c, c2, null, 0);
    };
    r.tri = function (x0, y0, x1, y1, x2, y2, c) {
      batch.push(x0, y0, c, 0, 0, 0); batch.push(x1, y1, c, 0, 0, 0); batch.push(x2, y2, c, 0, 0, 0);
    };
    r.circle = function (x, y, rad, c, glow) {
      if (rad <= 0) return;
      batch.quad(x - rad, y - rad, x + rad, y - rad, x + rad, y + rad, x - rad, y + rad, c, c,
        [-1, -1, 1, -1, 1, 1, -1, 1], 1, glow || 0, 0, 1 / rad);
    };
    r.roundRect = function (x, y, w, h, rad, c) {
      var hw = w / 2, hh = h / 2;
      rad = Math.max(0, Math.min(rad, hw, hh));
      batch.quad(x, y, x + w, y, x + w, y + h, x, y + h, c, c, [-hw, -hh, hw, -hh, hw, hh, -hw, hh], 2, hw, hh, rad);
    };
    r.sun = function (x, y, rad, ct, cb, t) {
      batch.quad(x - rad, y - rad, x + rad, y - rad, x + rad, y + rad, x - rad, y + rad, ct, cb,
        [-1, -1, 1, -1, 1, 1, -1, 1], 3, (t || 0) % 1, 0, 0);
    };
    r.tile = function (x, y, s, type, c, wx, wy) {
      batch.quad(x, y, x + s, y, x + s, y + s, x, y + s, c, c,
        [wx, wy, wx + 1, wy, wx + 1, wy + 1, wx, wy + 1], 4, type, 0, 0);
    };
  }

  // ---------------------------------------------------------------- WebGPU
  function createWebGPU(canvas) {
    if (!root.navigator || !navigator.gpu) return Promise.reject(new Error("WebGPU not available"));
    return navigator.gpu.requestAdapter({ powerPreference: "high-performance" }).then(function (adapter) {
      if (!adapter) throw new Error("No WebGPU adapter");
      return adapter.requestDevice().then(function (device) {
        var ctx = canvas.getContext("webgpu");
        if (!ctx) throw new Error("No WebGPU canvas context");
        var format = navigator.gpu.getPreferredCanvasFormat();
        ctx.configure({ device: device, format: format, alphaMode: "opaque", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
        var sceneFormat = "rgba8unorm";

        var uniform = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        device.addEventListener("uncapturederror", function (e) {
          if (root.console) console.error("StudyHub games WebGPU error: " + (e.error && e.error.message));
        });
        var sceneMod = device.createShaderModule({ code: SCENE_WGSL });
        var postMod = device.createShaderModule({ code: POST_WGSL });
        [sceneMod, postMod].forEach(function (m, idx) {
          if (!m.getCompilationInfo) return;
          m.getCompilationInfo().then(function (info) {
            info.messages.forEach(function (msg) {
              if (msg.type === "error" && root.console) console.error("StudyHub games WGSL (" + (idx ? "post" : "scene") + ") " + msg.lineNum + ":" + msg.linePos + " " + msg.message);
            });
          });
        });
        var blend = {
          color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
          alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
        };
        var scenePipe = device.createRenderPipeline({
          layout: "auto",
          vertex: {
            module: sceneMod, entryPoint: "vs",
            buffers: [{
              arrayStride: FLOATS * 4,
              attributes: [
                { shaderLocation: 0, offset: 0, format: "float32x2" },
                { shaderLocation: 1, offset: 8, format: "float32x4" },
                { shaderLocation: 2, offset: 24, format: "float32x2" },
                { shaderLocation: 3, offset: 32, format: "float32x4" },
              ],
            }],
          },
          fragment: { module: sceneMod, entryPoint: "fs", targets: [{ format: sceneFormat, blend: blend }] },
          primitive: { topology: "triangle-list" },
        });
        var postPipe = device.createRenderPipeline({
          layout: "auto",
          vertex: { module: postMod, entryPoint: "vs" },
          fragment: { module: postMod, entryPoint: "fs", targets: [{ format: format }] },
          primitive: { topology: "triangle-list" },
        });
        var sampler = device.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
        var sceneBind = device.createBindGroup({ layout: scenePipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniform } }] });

        var vbuf = null, vbufSize = 0;
        var sceneTex = null, postBind = null, texW = 0, texH = 0;
        var batch = new Batch();
        var frame = { w: 0, h: 0, dpr: 1 };
        var start = performance.now();
        var lost = false, selfDestroyed = false, r = null;
        device.lost.then(function (info) {
          lost = true;
          if (selfDestroyed) return;
          if (info && info.reason !== "destroyed" && root.console) console.warn("StudyHub games: WebGPU device lost (" + (info.message || info.reason) + ")");
          if (r && r.onlost) r.onlost(info);
        });

        function ensureTargets(pw, ph) {
          if (sceneTex && texW === pw && texH === ph) return;
          if (sceneTex) sceneTex.destroy();
          texW = pw; texH = ph;
          sceneTex = device.createTexture({ size: [pw, ph], format: sceneFormat, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
          postBind = device.createBindGroup({
            layout: postPipe.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: uniform } },
              { binding: 1, resource: sampler },
              { binding: 2, resource: sceneTex.createView() },
            ],
          });
        }

        r = { backend: "webgpu", get lost() { return lost; } };
        sharedApi(r, batch);
        r.begin = function (w, h, sx, sy) {
          frame.sx = sx || 0; frame.sy = sy || 0;
          var dpr = Math.min(root.devicePixelRatio || 1, 2);
          var pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
          if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
          frame.w = w; frame.h = h; frame.dpr = dpr;
          ensureTargets(pw, ph);
          batch.n = 0;
        };
        r.end = function (opts) {
          if (lost) return;
          var o = opts || {};
          device.queue.writeBuffer(uniform, 0, new Float32Array([
            frame.w, frame.h, frame.sx, frame.sy,
            (performance.now() - start) / 1000, Math.min(1, o.flash || 0), o.fx === false ? 0 : 1, 0,
          ]));
          var bytes = batch.n * FLOATS * 4;
          if (bytes > vbufSize) {
            if (vbuf) vbuf.destroy();
            vbufSize = Math.max(bytes, 1 << 16) * 2;
            vbuf = device.createBuffer({ size: vbufSize, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
          }
          if (bytes) device.queue.writeBuffer(vbuf, 0, batch.data.buffer, 0, bytes);
          var enc = device.createCommandEncoder();
          var p1 = enc.beginRenderPass({ colorAttachments: [{ view: sceneTex.createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
          if (bytes) {
            p1.setPipeline(scenePipe);
            p1.setBindGroup(0, sceneBind);
            p1.setVertexBuffer(0, vbuf);
            p1.draw(batch.n);
          }
          p1.end();
          var outTex = ctx.getCurrentTexture();
          var p2 = enc.beginRenderPass({ colorAttachments: [{ view: outTex.createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
          p2.setPipeline(postPipe);
          p2.setBindGroup(0, postBind);
          p2.draw(3);
          p2.end();
          var cap = pendingCapture;
          pendingCapture = null;
          var rowBytes, capBuf;
          if (cap) {
            rowBytes = Math.ceil(outTex.width * 4 / 256) * 256;
            capBuf = device.createBuffer({ size: rowBytes * outTex.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
            enc.copyTextureToBuffer({ texture: outTex }, { buffer: capBuf, bytesPerRow: rowBytes }, [outTex.width, outTex.height]);
          }
          device.queue.submit([enc.finish()]);
          if (cap) {
            var w = outTex.width, h = outTex.height, bgra = format === "bgra8unorm";
            capBuf.mapAsync(GPUMapMode.READ).then(function () {
              var src = new Uint8Array(capBuf.getMappedRange());
              var out = new Uint8ClampedArray(w * h * 4);
              for (var y = 0; y < h; y++) {
                for (var x = 0; x < w; x++) {
                  var si = y * rowBytes + x * 4, di = (y * w + x) * 4;
                  out[di] = src[si + (bgra ? 2 : 0)]; out[di + 1] = src[si + 1]; out[di + 2] = src[si + (bgra ? 0 : 2)]; out[di + 3] = 255;
                }
              }
              capBuf.unmap(); capBuf.destroy();
              cap({ width: w, height: h, data: out });
            });
          }
        };
        // Debug/test hook: resolves with the next presented frame's pixels.
        var pendingCapture = null;
        r.capture = function () {
          return new Promise(function (resolve) { pendingCapture = resolve; });
        };
        r.destroy = function () {
          selfDestroyed = true;
          try { if (sceneTex) sceneTex.destroy(); if (vbuf) vbuf.destroy(); uniform.destroy(); device.destroy(); } catch (e) { /* ignore */ }
        };
        return r;
      });
    });
  }

  // ---------------------------------------------------------------- Canvas 2D
  function css(c, alphaMul) {
    var a = (c[3] === undefined ? 1 : c[3]) * (alphaMul === undefined ? 1 : alphaMul);
    return "rgba(" + Math.round(Math.min(1, c[0]) * 255) + "," + Math.round(Math.min(1, c[1]) * 255) + "," + Math.round(Math.min(1, c[2]) * 255) + "," + a + ")";
  }

  var TILE_2D = [
    function (g, x, y, s, c) { g.fillStyle = css(c); g.fillRect(x, y, s + 0.5, s + 0.5); },
    function (g, x, y, s, c, wx, wy, t) {
      g.fillStyle = css(c); g.fillRect(x, y, s + 0.5, s + 0.5);
      g.fillStyle = "rgba(160,220,255,0.18)";
      g.fillRect(x + ((wx * 7 + t * 20) % s), y + s * 0.4, s * 0.3, 2);
    },
  ];

  function createCanvas2D(canvas) {
    var g = canvas.getContext("2d");
    var frame = { w: 0, h: 0, dpr: 1 };
    var start = performance.now();
    var r = { backend: "canvas2d", lost: false };
    function now() { return (performance.now() - start) / 1000; }
    r.begin = function (w, h, sx, sy) {
      var dpr = Math.min(root.devicePixelRatio || 1, 2);
      var pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      frame.w = w; frame.h = h; frame.dpr = dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = "#000";
      g.fillRect(0, 0, w, h);
      g.save();
      g.translate(sx || 0, sy || 0);
    };
    r.rect = function (x, y, w, h, c, c2) {
      if (c2) {
        var gr = g.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, css(c)); gr.addColorStop(1, css(c2));
        g.fillStyle = gr;
      } else g.fillStyle = css(c);
      g.fillRect(x, y, w, h);
    };
    r.quad = function (x0, y0, x1, y1, x2, y2, x3, y3, c, c2) {
      if (c2) {
        var gr = g.createLinearGradient(0, Math.min(y0, y1), 0, Math.max(y2, y3));
        gr.addColorStop(0, css(c)); gr.addColorStop(1, css(c2));
        g.fillStyle = gr;
      } else g.fillStyle = css(c);
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.closePath(); g.fill();
    };
    r.tri = function (x0, y0, x1, y1, x2, y2, c) {
      g.fillStyle = css(c);
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.closePath(); g.fill();
    };
    r.circle = function (x, y, rad, c, glow) {
      if (rad <= 0) return;
      if (glow) {
        var gr = g.createRadialGradient(x, y, 0, x, y, rad);
        var core = 1 - glow;
        gr.addColorStop(0, css(c)); gr.addColorStop(Math.max(0, core - 0.01), css(c));
        gr.addColorStop(Math.min(1, core + 0.02), css(c, 0.45)); gr.addColorStop(1, css(c, 0));
        g.fillStyle = gr;
      } else g.fillStyle = css(c);
      g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    };
    r.roundRect = function (x, y, w, h, rad, c) {
      g.fillStyle = css(c);
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, w, h, Math.max(0, Math.min(rad, w / 2, h / 2)));
      else g.rect(x, y, w, h);
      g.fill();
    };
    r.sun = function (x, y, rad, ct, cb, t) {
      g.save();
      g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.clip();
      var gr = g.createLinearGradient(0, y - rad, 0, y + rad);
      gr.addColorStop(0, css(ct)); gr.addColorStop(1, css(cb));
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      g.globalCompositeOperation = "destination-out";
      for (var i = 0; i < 8; i++) {
        var yy = (i + ((t || 0) % 1)) / 7;
        if (yy < 0.05) continue;
        var gap = (yy - 0.05) * 1.1 / 7;
        g.fillRect(x - rad, y + yy * rad, rad * 2, gap * rad);
      }
      g.restore();
    };
    r.tile = function (x, y, s, type, c, wx, wy) {
      (TILE_2D[type] || TILE_2D[0])(g, x, y, s, c, wx, wy, now());
    };
    r.end = function (o) {
      g.restore();
      var opts = o || {};
      if (opts.fx !== false) {
        var v = g.createRadialGradient(frame.w / 2, frame.h / 2, frame.h * 0.3, frame.w / 2, frame.h / 2, frame.h * 0.9);
        v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.45)");
        g.fillStyle = v; g.fillRect(0, 0, frame.w, frame.h);
      }
      if (opts.flash) { g.fillStyle = "rgba(255,245,230," + Math.min(1, opts.flash) + ")"; g.fillRect(0, 0, frame.w, frame.h); }
    };
    r.destroy = function () {};
    return r;
  }

  function create(canvas, opts) {
    var o = opts || {};
    if (o.preferWebGPU === false) return Promise.resolve(createCanvas2D(canvas));
    // A canvas can only ever have one context type, so WebGPU gets a probe first.
    return createWebGPU(canvas).catch(function (err) {
      if (root.console) console.info("StudyHub games: WebGPU unavailable (" + err.message + "), using Canvas 2D.");
      var fresh = canvas.cloneNode(false);
      canvas.parentNode.replaceChild(fresh, canvas);
      var r = createCanvas2D(fresh);
      r.canvas = fresh;
      return r;
    }).then(function (r) {
      if (!r.canvas) r.canvas = canvas;
      return resilient(r);
    });
  }

  // Wraps a renderer so the games can keep their reference when the backend
  // changes: if the GPU device is lost (driver reset, sleep, tab eviction) the
  // wrapper swaps in Canvas 2D on a fresh canvas and play carries on.
  function resilient(inner) {
    var impl = inner;
    var w = { backend: inner.backend, canvas: inner.canvas, onswitch: null };
    ["begin", "rect", "quad", "tri", "circle", "roundRect", "sun", "tile", "end", "destroy"].forEach(function (k) {
      w[k] = function () { return impl[k].apply(impl, arguments); };
    });
    w.capture = function () { return impl.capture ? impl.capture() : Promise.reject(new Error("capture is WebGPU-only")); };
    Object.defineProperty(w, "lost", { get: function () { return impl.lost; } });
    if (inner.backend === "webgpu") {
      inner.onlost = function () {
        var old = impl.canvas;
        if (!old || !old.parentNode) return;
        var fresh = old.cloneNode(false);
        old.parentNode.replaceChild(fresh, old);
        impl = createCanvas2D(fresh);
        impl.canvas = fresh;
        w.backend = "canvas2d";
        w.canvas = fresh;
        if (root.console) console.info("StudyHub games: switched to Canvas 2D after the GPU device was lost.");
        if (w.onswitch) w.onswitch(w);
      };
    }
    return w;
  }

  // Colour helpers shared by the games.
  function hex(h, a) {
    var n = parseInt(h.replace("#", ""), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a === undefined ? 1 : a];
  }
  function mix(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, (a[3] === undefined ? 1 : a[3]) + ((b[3] === undefined ? 1 : b[3]) - (a[3] === undefined ? 1 : a[3])) * t];
  }
  function scale(c, k, a) {
    return [c[0] * k, c[1] * k, c[2] * k, a === undefined ? (c[3] === undefined ? 1 : c[3]) : a];
  }

  SH.gfx = { create: create, hex: hex, mix: mix, scale: scale };
})(window);
