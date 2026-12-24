/* The terrace: a real sky and washing that moves with the real wind. Plain WebGL, no libraries. */
(function () {
  "use strict";
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, f) => a + (b - a) * f, mix3 = (a, b, f) => a.map((v, i) => mix(v, b[i], f));
  const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const lum = c => { const f = c.map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };

  /* Sky colours for a sun height and cloud amount. The page uses these too, to pick readable text. */
  function palette(s) {
    const day = smooth(-7, 14, s.sunAlt), dusk = Math.exp(-(((s.sunAlt - 1) / 7.5) ** 2)), grey = clamp(s.cloud * s.cloud * .82 + s.fog * .6 + (s.rain > 0 ? .25 : 0), 0, .94);
    let zen = mix3(hex("#070d22"), hex("#5ea6e0"), day), hor = mix3(hex("#17254a"), hex("#cfe7f3"), day);
    zen = mix3(zen, hex("#5b5f9e"), dusk * .5); hor = mix3(hor, hex("#f7a35c"), dusk * .85);
    const dark = clamp(s.rain / 9, 0, 1) * .5 + (s.storm ? .36 : 0), g0 = mix3(hex("#10182b"), hex("#a9bac7"), day), g1 = mix3(hex("#1c2740"), hex("#dbe3e6"), day);
    zen = mix3(zen, g0.map(v => v * (1 - dark)), grey); hor = mix3(hor, g1.map(v => v * (1 - dark * .8)), grey);
    return { zen, hor, day, dusk, grey };
  }

  const QUAD = "attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}";
  const SKY = `precision highp float;varying vec2 v;uniform vec2 res;uniform vec3 zen,hor;uniform vec4 sun,moon;uniform float t,cloud,day,dusk,rain,fog,flash,grey,drift;
  float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.7;a*=.5;}return s;}
  void main(){float asp=res.x/res.y;vec2 p=vec2(v.x*asp,v.y);float y=clamp((v.y-.1)/.9,0.,1.);vec3 c=mix(hor,zen,pow(y,.62));
  vec2 sp=vec2(sun.x*asp,sun.y),mp=vec2(moon.x*asp,moon.y);float ds=distance(p,sp),clear=1.-grey;
  c+=vec3(1.,.62,.3)*exp(-ds*2.6)*dusk*.42*clear;c=mix(c,vec3(1.,.95,.80),(exp(-ds*9.)*.72+exp(-ds*2.6)*.2)*sun.z*clear);
  vec2 g=floor(v*res/1.5);float st=step(.9955,h(g))*pow(1.-day,3.)*clear;st*=.55+.45*sin(t*1.5+h(g+7.)*40.);c+=vec3(.85,.9,1.)*st*smoothstep(.12,.45,v.y);
  float r=.036;c=mix(c,vec3(1.,.97,.86),smoothstep(r,r*.9,ds)*sun.z*(1.-grey*.9));
  vec2 m=(p-mp)/.027;float dm=length(m);float ph=moon.w*6.28318;vec3 nn=vec3(m,sqrt(max(0.,1.-dot(m,m))));float lit=smoothstep(-.06,.12,dot(nn,vec3(sin(ph),0.,-cos(ph))));
  float mv=moon.z*(1.-day*.72)*(1.-grey*.92);c+=vec3(.55,.62,.8)*exp(-dm*.42)*.17*mv*(1.-day);c=mix(c,vec3(.96,.95,.9)*(.82+.18*n(m*2.6+5.)),smoothstep(1.,.92,dm)*lit*mv);
  float pr=1./(v.y+.32);vec2 q=vec2((v.x-.5)*asp*pr*1.25,pr*1.9)+vec2(drift,t*.004);float f=fbm(q+.35*fbm(q*1.7+t*.01));
  float th=mix(.80,.27,cloud),d=smoothstep(th,th+.24,f)*smoothstep(.02,.1,cloud);vec2 to=normalize(sp-p+1e-4)*.07;float lt=clamp((f-fbm(q+to*pr))*3.4+.55,0.,1.);
  vec3 lo=mix(hor*.62,vec3(.50,.56,.64),day)*(1.-rain*.42),hi=mix(hor*.95+.03,vec3(1.),day*.93);hi=mix(hi,vec3(1.,.70,.47),dusk*.62*clear);lo=mix(lo,vec3(.46,.34,.44),dusk*.5*clear);
  c=mix(c,mix(lo,hi,lt*(1.-.4*cloud)),d*(.55+.4*cloud)*smoothstep(.06,.24,v.y));
  c=mix(c,mix(hor,vec3(dot(hor,vec3(.333))),.5),fog*smoothstep(.95,.0,v.y)*.8);c+=flash*vec3(.62,.66,.85)*(.45+.55*f);
  c+=(h(v*res+t)-.5)/200.;gl_FragColor=vec4(c,1.);}`;
  const COPY = "precision mediump float;varying vec2 v;uniform sampler2D s;void main(){gl_FragColor=texture2D(s,v);}";
  const TOWNV = "attribute vec2 a;varying vec2 v;uniform float top,sx;void main(){v=vec2((a.x*.5+.5)*sx,.5-a.y*.5);gl_Position=vec4(a.x,mix(-1.,top,a.y*.5+.5),0.,1.);}";
  const TOWN = `precision mediump float;varying vec2 v;uniform sampler2D s;uniform vec3 far,near;uniform float lights;
  void main(){vec4 m=texture2D(s,v);vec3 c=mix(far,near,m.r);c=mix(c,vec3(1.,.77,.42),m.g*lights);gl_FragColor=vec4(c*m.a,m.a);}`;
  const CLOTHV = `attribute vec3 p;attribute vec3 n;attribute vec2 uv;varying vec3 N;varying vec2 U;uniform vec2 view;uniform float px,py;
  void main(){N=n;U=uv;float k=1.+p.z*.16;vec2 q=vec2(px+p.x*k,py+p.y);q.x=px+p.x;gl_Position=vec4(q.x/view.x*2.-1.,1.-q.y/view.y*2.,0.,1.);}`;
  const CLOTH = `precision mediump float;varying vec3 N;varying vec2 U;uniform sampler2D s;uniform vec3 amb,key,dir;uniform float wet,back;
  void main(){vec4 t=texture2D(s,U);if(t.a<.02)discard;vec3 n=normalize(N);float d=dot(n,dir),f=pow(abs(n.z),1.6);
  vec3 b=t.rgb/t.a;b=mix(b,b*(.55+.27*b),wet);vec3 c=b*(amb*(.50+.52*f)+key*(max(d,0.)*.95+max(-d,0.)*back));gl_FragColor=vec4(c*t.a,t.a);}`;
  const FLATV = "attribute vec2 p;attribute vec4 c;varying vec4 C;uniform vec2 view;void main(){C=c;gl_Position=vec4(p.x/view.x*2.-1.,1.-p.y/view.y*2.,0.,1.);}";
  const FLAT = "precision mediump float;varying vec4 C;void main(){gl_FragColor=vec4(C.rgb*C.a,C.a);}";
  const DROPV = `precision highp float;attribute vec4 a;uniform vec2 view;uniform float t,slant,len,snow,speed;varying float A;
  void main(){float z=.45+a.z*.55;float y=fract(a.y+t*speed*z);vec2 q=vec2(fract(a.x+y*slant*view.y/view.x*.9+(snow>.5?sin(t*(.6+a.z)+a.x*50.)*.012:0.)),y*1.12-.06);
  vec2 e=vec2(slant,1.)*len*z*a.w;gl_Position=vec4((q.x*view.x-e.x)/view.x*2.-1.,1.-(q.y*view.y-e.y)/view.y*2.,0.,1.);gl_PointSize=(2.5+3.5*a.z)*snow+1.;A=z*(1.-a.w*.85*(1.-snow));}`;
  const DROP = "precision highp float;varying float A;uniform vec4 col;uniform float snow;void main(){float a=A*col.a;if(snow>.5)a*=smoothstep(.5,.2,length(gl_PointCoord-.5));gl_FragColor=vec4(col.rgb*a,a);}";

  /* What hangs on the line. Sizes are in metres; each one is painted once onto the texture. */
  const WASH = [
    { id: "saree", w: 1.02, h: 1.72, light: 1 }, { id: "shirt", w: .82, h: .86, light: .9 }, { id: "gamcha", w: .56, h: 1.12, light: 1.1 },
    { id: "kurti", w: .84, h: 1.2, light: 1 }, { id: "lungi", w: .96, h: 1.18, light: .85 }, { id: "frock", w: .6, h: .72, light: 1.1 }
  ];
  function paintWash() {
    const S = 1536, C = 512, c = document.createElement("canvas"); c.width = S; c.height = 1024; const x = c.getContext("2d");
    const weave = (w, h) => { x.globalCompositeOperation = "source-atop"; x.globalAlpha = .05; x.fillStyle = "#000"; for (let i = 0; i < w; i += 4) x.fillRect(i, 0, 1, h); for (let i = 0; i < h; i += 4) x.fillRect(0, i, w, 1); x.globalAlpha = 1; };
    const shape = pts => { x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); };
    const draw = {
      saree(w, h) { x.fillStyle = "#e9a50c"; x.fillRect(0, 0, w, h); x.fillStyle = "#a8243a"; x.fillRect(0, 0, 58, h); x.fillRect(w - 58, 0, 58, h); x.fillRect(0, h - 120, w, 120);
        x.fillStyle = "#f6cf5a"; for (const b of [10, 46, w - 14, w - 50]) x.fillRect(b, 0, 5, h); for (let i = 0; i < h - 120; i += 22) { for (const b of [30, w - 30]) { x.beginPath(); x.moveTo(b, i); x.lineTo(b + 9, i + 11); x.lineTo(b, i + 22); x.lineTo(b - 9, i + 11); x.fill(); } }
        for (let k = 0; k < 4; k++) x.fillRect(0, h - 112 + k * 29, w, k % 2 ? 4 : 9); x.fillStyle = "#c97e05"; for (let r = 0; r < 14; r++) for (let q = 0; q < 8; q++) { x.beginPath(); x.arc(88 + q * 48 + (r % 2) * 24, 20 + r * 28, 4.5, 0, 7); x.fill(); } },
      shirt(w, h) { shape([[150, 0], [205, 30], [307, 30], [362, 0], [500, 70], [512, 235], [410, 245], [404, 180], [404, h], [108, h], [108, 180], [102, 245], [0, 235], [12, 70]]); x.fillStyle = "#2f49b8"; x.fill(); x.save(); x.clip();
        x.fillStyle = "#4f6ad6"; for (let i = 0; i < w; i += 30) x.fillRect(i, 0, 4, h); x.fillStyle = "#24398f"; x.fillRect(248, 24, 16, h); x.fillRect(300, 170, 70, 6); x.strokeStyle = "#24398f"; x.lineWidth = 4; x.strokeRect(300, 170, 70, 78);
        x.fillStyle = "#e8ecff"; for (let i = 60; i < h; i += 74) { x.beginPath(); x.arc(256, i, 6, 0, 7); x.fill(); } x.restore(); shape([[150, 0], [205, 30], [256, 74], [307, 30], [362, 0], [322, 92], [256, 60], [190, 92]]); x.fillStyle = "#3d58cb"; x.fill(); },
      gamcha(w, h) { x.fillStyle = "#f4efe6"; x.fillRect(0, 0, w, h); x.fillStyle = "#c2342b"; x.globalAlpha = .86; for (let i = 14; i < w; i += 42) x.fillRect(i, 0, 11, h); x.globalAlpha = .6; for (let i = 14; i < h; i += 42) x.fillRect(0, i, w, 11); x.globalAlpha = 1; x.fillRect(0, h - 62, w, 26); x.fillRect(0, 34, w, 26);
        for (let i = 4; i < w; i += 16) { x.clearRect(i, h - 14, 8, 14); } },
      kurti(w, h) { shape([[150, 0], [215, 26], [297, 26], [362, 0], [512, 60], [506, 190], [412, 200], [398, 210], [450, h], [62, h], [114, 210], [100, 200], [6, 190], [0, 60]]); x.fillStyle = "#1d7d5c"; x.fill(); x.save(); x.clip(); x.fillStyle = "#f3d27a"; x.fillRect(0, h - 34, w, 10); x.fillRect(0, h - 16, w, 4);
        for (let r = 0; r < 11; r++) for (let q = 0; q < 12; q++) { x.beginPath(); x.arc(20 + q * 44 + (r % 2) * 22, 150 + r * 34, 3.4, 0, 7); x.fill(); } x.beginPath(); x.ellipse(256, 30, 52, 92, 0, 0, Math.PI); x.fill(); x.fillStyle = "#1d7d5c"; x.beginPath(); x.ellipse(256, 22, 40, 78, 0, 0, Math.PI); x.fill(); x.restore(); },
      lungi(w, h) { x.fillStyle = "#1f2f6e"; x.fillRect(0, 0, w, h); const b = (c1, s, o, k) => { x.globalAlpha = k; x.fillStyle = c1; for (let i = o; i < w; i += 128) x.fillRect(i, 0, s, h); for (let i = o; i < h; i += 128) x.fillRect(0, i, w, s); }; b("#c2342b", 40, 20, .62); b("#f1eee4", 6, 74, .7); b("#f1eee4", 6, 100, .7); b("#2c8a68", 22, 104, .5); x.globalAlpha = 1; },
      frock(w, h) { shape([[170, 0], [205, 0], [215, 70], [297, 70], [307, 0], [342, 0], [366, 110], [352, 190], [500, h], [12, h], [160, 190], [146, 110]]); x.fillStyle = "#ee6f8e"; x.fill(); x.save(); x.clip(); x.fillStyle = "#fff4e4"; for (let r = 0; r < 14; r++) for (let q = 0; q < 14; q++) { x.beginPath(); x.arc(12 + q * 38 + (r % 2) * 19, 210 + r * 24, 5, 0, 7); x.fill(); } x.fillRect(0, 178, w, 16); x.fillRect(0, h - 22, w, 12); x.restore(); }
    };
    WASH.forEach((g, i) => { x.save(); x.translate((i % 3) * C, Math.floor(i / 3) * C); x.beginPath(); x.rect(2, 2, C - 4, C - 4); x.clip(); draw[g.id](C, C); weave(C, C); x.restore(); g.u = (i % 3) / 3; g.v = Math.floor(i / 3) / 2; });
    return c;
  }

  function paintTown() {
    const c = document.createElement("canvas"); c.width = 2048; c.height = 256; const x = c.getContext("2d"); let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let layer = 0; layer < 2; layer++) {
      const col = layer ? "#ff0000" : "#000000"; let px = -20;
      while (px < 2060) {
        const w = 70 + r() * 130, h = (layer ? 46 : 92) + r() * (layer ? 58 : 74), y = 256 - h; x.fillStyle = col; x.fillRect(px, y, w, h); x.fillRect(px - 3, y - 5, w + 6, 6);
        if (r() < .5) { const tx = px + 12 + r() * (w - 50); x.fillRect(tx + 4, y - 16, 3, 14); x.fillRect(tx + 24, y - 16, 3, 14); x.beginPath(); x.roundRect(tx, y - 40, 31, 26, 6); x.fill(); }
        else if (r() < .55) { const ax = px + 14 + r() * (w - 28); x.fillRect(ax, y - 34, 2, 34); x.fillRect(ax - 9, y - 32, 20, 2); x.fillRect(ax - 6, y - 26, 14, 2); }
        if (r() < .34) { const tx = px + w + 6, ty = y - 26 - r() * 34; x.strokeStyle = col; x.lineWidth = 5; x.beginPath(); x.moveTo(tx, 256); x.quadraticCurveTo(tx + 10, (ty + 256) / 2, tx + 5, ty); x.stroke(); x.lineWidth = 4; for (let k = 0; k < 9; k++) { const a = -Math.PI * (k + .2) / 8.4, l = 26 + r() * 9; x.beginPath(); x.moveTo(tx + 5, ty); x.quadraticCurveTo(tx + 5 + Math.cos(a) * l * .7, ty + Math.sin(a) * l * .8 - 5, tx + 5 + Math.cos(a) * l * 1.25, ty + Math.sin(a) * l * .35 + 15); x.stroke(); } }
        for (let wy = y + 14; wy < 240; wy += 22) for (let wx = px + 10; wx < px + w - 14; wx += 20) if (r() < .33) { x.fillStyle = layer ? "#ffff00" : "#00ff00"; x.fillRect(wx, wy, 7, 10); x.fillStyle = col; }
        px += w + (r() < .35 ? 16 + r() * 34 : 1);
      }
    }
    return c;
  }

  const COLS = 11, ROWS = 13;
  class Cloth {
    constructor(g) {
      this.g = g; const n = COLS * ROWS; this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.nrm = new Float32Array(n * 3); this.links = [];
      const dx = g.w / (COLS - 1), dy = g.h / (ROWS - 1);
      for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const k = (j * COLS + i) * 3; this.p[k] = i * dx - g.w / 2; this.p[k + 1] = j * dy; this.p[k + 2] = Math.sin(i * 1.4 + g.w * 9) * .035; }
      this.o.set(this.p);
      const add = (a, b, r) => this.links.push([a * 3, b * 3, r]);
      for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const k = j * COLS + i; if (i < COLS - 1) add(k, k + 1, dx); if (j < ROWS - 1) add(k, k + COLS, dy); if (i < COLS - 1 && j < ROWS - 1) { add(k, k + COLS + 1, Math.hypot(dx, dy)); add(k + 1, k + COLS, Math.hypot(dx, dy)); } if (i < COLS - 2 && j % 2) add(k, k + 2, dx * 2); }
      this.pins = [0, 5, 10]; this.normals();
    }
    step(dt, wx, wz, t, seed, wet) {
      const { p, o, nrm } = this, n = COLS * ROWS, dt2 = dt * dt, drag = 1 - dt * (1.1 + wet), light = this.g.light * (1 - wet * .55);
      for (let k = COLS; k < n; k++) {
        const i = k * 3, x = p[i], y = p[i + 1], z = p[i + 2], ph = x * 2.3 + y * 1.7 + seed;
        const gust = .62 + .38 * Math.sin(t * 1.25 + seed * .7 + x) + .34 * Math.sin(t * 2.9 - ph) + .2 * Math.sin(t * 6.1 + ph * 1.9), ax = wx * gust, az = wz * (gust + .3 * Math.sin(t * 4.3 + ph * 2.2)), ay = Math.sin(t * 3.1 + ph) * .13 * Math.abs(wz);
        const vx = (x - o[i]) * drag, vy = (y - o[i + 1]) * drag, vz = (z - o[i + 2]) * drag, f = nrm[i] * ax + nrm[i + 1] * ay + nrm[i + 2] * az, q = 1.5 * light;
        o[i] = x; o[i + 1] = y; o[i + 2] = z;
        p[i] = x + vx + (nrm[i] * f * q + ax * .34 * light) * dt2; p[i + 1] = y + vy + (9.8 + nrm[i + 1] * f * q - Math.abs(wx) * .10 * light) * dt2; p[i + 2] = z + vz + (nrm[i + 2] * f * q + az * .12) * dt2;
      }
    }
    solve(line, sway) {
      const { p, g } = this;
      for (let it = 0; it < 5; it++) {
        for (const [a, b, r] of this.links) { const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, f = (d - r) / d * .5; p[a] += dx * f; p[a + 1] += dy * f; p[a + 2] += dz * f; p[b] -= dx * f; p[b + 1] -= dy * f; p[b + 2] -= dz * f; }
        for (const i of this.pins) { const x = (i / (COLS - 1) - .5) * g.w * .97, k = i * 3; p[k] = x; p[k + 1] = line(x); p[k + 2] = sway; }
      }
    }
    normals() {
      const { p, nrm } = this;
      for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
        const l = (j * COLS + Math.max(0, i - 1)) * 3, r = (j * COLS + Math.min(COLS - 1, i + 1)) * 3, u = (Math.max(0, j - 1) * COLS + i) * 3, d = (Math.min(ROWS - 1, j + 1) * COLS + i) * 3;
        const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2];
        const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, m = Math.hypot(x, y, z) || 1, k = (j * COLS + i) * 3; nrm[k] = x / m; nrm[k + 1] = y / m; nrm[k + 2] = z / m;
      }
    }
  }

  /* You look south from the terrace (north, below the equator): east is on your left, west on your right. */
  class Terrace {
    constructor(canvas) {
      this.canvas = canvas; this.s = null; this.goal = null; this.time = 0; this.flash = 0; this.nextFlash = 2; this.drift = 0; this.still = matchMedia("(prefers-reduced-motion:reduce)").matches; this.visible = true; this.q = 1; this.slow = 0; this.ok = false;
      const gl = this.gl = canvas.getContext("webgl", { alpha: false, antialias: true, powerPreference: "high-performance" }); if (!gl) return;
      try { this.build(); this.ok = true; } catch (e) { console.warn("Terrace drawing is off:", e.message); return; }
      canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.ok = false; });
      canvas.addEventListener("webglcontextrestored", () => { this.build(); this.ok = true; this.resize(); });
      new ResizeObserver(() => this.resize()).observe(canvas); new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.kick(); }).observe(canvas); document.addEventListener("visibilitychange", () => this.kick()); this.resize();
    }
    prog(v, f) { const gl = this.gl, p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); const u = {}, a = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); } return { p, u, a }; }
    tex(src) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
    buf(d, kind, use) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(kind || gl.ARRAY_BUFFER, b); gl.bufferData(kind || gl.ARRAY_BUFFER, d, use || gl.STATIC_DRAW); return b; }
    build() {
      const gl = this.gl; this.P = { sky: this.prog(QUAD, SKY), copy: this.prog(QUAD, COPY), town: this.prog(TOWNV, TOWN), cloth: this.prog(CLOTHV, CLOTH), flat: this.prog(FLATV, FLAT), drop: this.prog(DROPV, DROP) };
      this.quad = this.buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); this.wash = this.tex(paintWash()); this.town = this.tex(paintTown()); this.skyTex = this.tex(null); this.fbo = gl.createFramebuffer();
      this.cloths = WASH.map(g => new Cloth(g)); const idx = []; for (let j = 0; j < ROWS - 1; j++) for (let i = 0; i < COLS - 1; i++) { const k = j * COLS + i; idx.push(k, k + 1, k + COLS, k + 1, k + COLS + 1, k + COLS); } this.nIdx = idx.length; this.idx = this.buf(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER);
      for (const c of this.cloths) { const uv = new Float32Array(COLS * ROWS * 2), e = .006; for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const k = (j * COLS + i) * 2; uv[k] = c.g.u + (e + (1 - 2 * e) * i / (COLS - 1)) / 3; uv[k + 1] = c.g.v + (e + (1 - 2 * e) * j / (ROWS - 1)) / 2; } c.uv = this.buf(uv); c.pb = this.buf(c.p, 0, gl.DYNAMIC_DRAW); c.nb = this.buf(c.nrm, 0, gl.DYNAMIC_DRAW); }
      this.flat = gl.createBuffer(); const N = 620, d = new Float32Array(N * 8); let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < N; i++) { const a = [r(), r(), r()]; d.set([...a, 0, ...a, 1], i * 8); } this.drops = this.buf(d); this.nDrops = N; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    resize() {
      if (!this.ok) return; const gl = this.gl, c = this.canvas, w = c.clientWidth, h = c.clientHeight; if (!w || !h) return; const d = Math.min(devicePixelRatio || 1, 2) * this.q; this.w = w; this.h = h; c.width = Math.round(w * d); c.height = Math.round(h * d);
      this.sw = Math.max(2, Math.round(w * .5 * Math.max(1, d * .8))); this.sh = Math.max(2, Math.round(h * .5 * Math.max(1, d * .8))); gl.bindTexture(gl.TEXTURE_2D, this.skyTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.sw, this.sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.skyTex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const wide = w >= 820, m = this.m = wide ? h / 2.95 : Math.min(h / 4.6, w / 2.75); this.x0 = wide ? w * .435 : -10; this.x1 = wide ? w * .972 : w + 10; this.y0 = wide ? h * .17 : h * .5;
      const span = (this.x1 - this.x0 - (wide ? 40 : 30)) / m, gap = .13; let pick = [], used = 0; for (const c1 of this.cloths) { if (used + c1.g.w + gap <= span) { pick.push(c1); used += c1.g.w + gap; } } if (!pick.length) pick = [this.cloths[1]];
      const pad = (span - used + gap) / (pick.length + 1); let x = (wide ? 20 : 15) / m + pad; for (const c1 of pick) { c1.x = x + c1.g.w / 2; x += c1.g.w + gap + pad * (pick.length > 1 ? 1 : 1) - gap * 0; } const over = x - pad - gap - span; if (over > 0) for (const c1 of pick) c1.x -= over / 2; this.pick = pick; this.dirty = true; this.kick();
    }
    set(s) { this.goal = s; if (!this.s || this.still) { this.s = { ...s }; this.dirty = true; } if (!this.ok) return; if (this.still) this.settle(); this.kick(); }
    settle() { for (let i = 0; i < 260; i++) this.sim(1 / 60); this.paint(); }
    kick() { if (this.raf || !this.ok || !this.s) return; if (this.still) { this.paint(); return; } if (!this.visible || document.hidden) return; this.last = 0; this.raf = requestAnimationFrame(t => this.tick(t)); }
    tick(ms) {
      this.raf = 0; if (!this.ok || !this.visible || document.hidden) return; const dt = this.last ? Math.min(.05, (ms - this.last) / 1000) : 1 / 60; this.last = ms;
      if (dt > .024) { if (++this.slow > 50 && this.q > .5) { this.q *= .8; this.slow = 0; this.resize(); } } else this.slow = Math.max(0, this.slow - .5);
      const f = 1 - Math.exp(-dt * 7); for (const k in this.goal) { const a = this.s[k], b = this.goal[k]; this.s[k] = typeof b === "number" && k !== "phase" ? (Math.abs(b - a) < 1e-4 ? b : mix(a, b, f)) : b; }
      const n = dt > .025 ? 3 : 2; for (let i = 0; i < n; i++) this.sim(dt / n); this.paint(); this.raf = requestAnimationFrame(t => this.tick(t));
    }
    lineAt(x) { const L = (this.x1 - this.x0) / this.m, u = clamp(x / L, 0, 1); return .30 * 4 * u * (1 - u) + .02 * Math.sin(this.time * 1.7 + x * 2) * this.push; }
    sim(dt) {
      this.time += dt; const s = this.s, v = s.wind / 3.6; this.push = clamp(v / 9, 0, 1.6); const a = s.dir * Math.PI / 180, side = Math.sin(a) * (s.lat < 0 ? -1 : 1), k = Math.min(v, 17) * 1.12, wx = k * (Math.abs(side) < .25 ? .35 * (side < 0 ? -1 : 1) : side * .85), wz = k * (.55 + .35 * Math.abs(Math.cos(a))), wet = clamp(s.rain / 1.2, 0, 1); this.wet = mix(this.wet || 0, wet, 1 - Math.exp(-dt * 1.4)); this.drift += dt * (side || .3) * (.004 + v * .0022);
      for (const c of this.pick) { c.step(dt, wx, wz, this.time, c.x * 5, this.wet); c.solve(x => this.lineAt(c.x + x), Math.sin(this.time * 1.1) * .03 * this.push); c.normals(); }
      if (s.storm) { this.nextFlash -= dt; if (this.nextFlash < 0) { this.flash = 1; this.nextFlash = Math.random() < .35 ? .16 : 3 + Math.random() * 6; } } this.flash *= Math.exp(-dt * 6);
    }
    quadOn(P) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(P.a.a); gl.vertexAttribPointer(P.a.a, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    paint() {
      const gl = this.gl, s = this.s, P = this.P, pal = palette(s), c = this.canvas; if (!this.w) return; let p;
      const place = o => [clamp(.5 + (((o.az - (s.lat < 0 ? 0 : 180) + 540) % 360) - 180) * (s.lat < 0 ? -1 : 1) / 230, -.2, 1.2), .13 + .8 * Math.sin(clamp(o.alt, -20, 90) * Math.PI / 180)];
      const sunAt = place({ az: s.sunAz, alt: s.sunAlt }), moonAt = place({ az: s.moonAz, alt: s.moonAlt }), fl = this.still ? 0 : this.flash;
      gl.disable(gl.BLEND); p = P.sky; gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, this.sw, this.sh); gl.uniform2f(p.u.res, this.sw, this.sh); gl.uniform3fv(p.u.zen, pal.zen); gl.uniform3fv(p.u.hor, pal.hor); gl.uniform4f(p.u.sun, sunAt[0], sunAt[1], smooth(-2, 1.5, s.sunAlt), 0); gl.uniform4f(p.u.moon, moonAt[0], moonAt[1], smooth(-2, 3, s.moonAlt), s.phase);
      for (const [k, v] of [["t", this.time], ["cloud", s.cloud], ["day", pal.day], ["dusk", pal.dusk], ["rain", clamp(s.rain / 5, 0, 1)], ["fog", s.fog], ["flash", fl * .7], ["grey", pal.grey], ["drift", this.drift]]) gl.uniform1f(p.u[k], v); this.quadOn(p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, c.width, c.height); p = P.copy; gl.useProgram(p.p); gl.bindTexture(gl.TEXTURE_2D, this.skyTex); this.quadOn(p); gl.enable(gl.BLEND);
      const mono = mix3(pal.hor, pal.zen, .35), nightTint = hex("#0a1022"); p = P.town; gl.useProgram(p.p); gl.bindTexture(gl.TEXTURE_2D, this.town); gl.uniform1f(p.u.top, -1 + 2 * Math.min(.24, 135 / this.h)); gl.uniform1f(p.u.sx, Math.min(1, this.w / Math.min(.24 * this.h, 135) * .125)); gl.uniform3fv(p.u.far, mix3(mix3(mono, nightTint, .34), pal.hor, s.fog * .8)); gl.uniform3fv(p.u.near, mix3(mix3(mono, nightTint, .60), pal.hor, s.fog * .55)); gl.uniform1f(p.u.lights, 1 - smooth(-5, 4, s.sunAlt)); this.quadOn(p);
      // poles, line, washing
      const amb = mix3(mix3(hex("#6274a8"), hex("#d6e2ee"), pal.day), hex("#e9b48e"), pal.dusk * .3).map(v => v * .82 + fl * .4), kk = smooth(-1, 12, s.sunAlt) * (1 - pal.grey * .8), key = mix3(hex("#ffb06a"), hex("#fff3dc"), smooth(2, 25, s.sunAlt)).map(v => v * kk * .62), sx = (sunAt[0] - .7) * 1.4, dir = [sx, -.55, .62], dl = Math.hypot(...dir), wood = amb.map((v, i) => v * [.36, .30, .27][i] + key[i] * .1);
      const V = [], seg = (x1, y1, x2, y2, w, col, a = 1) => { const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2, q = [[x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x2 + nx, y2 + ny], [x2 + nx, y2 + ny], [x1 - nx, y1 - ny], [x2 - nx, y2 - ny]]; for (const e of q) V.push(e[0], e[1], ...col, a); };
      const flush = () => { if (!V.length) return; const p2 = P.flat; gl.useProgram(p2.p); gl.bindBuffer(gl.ARRAY_BUFFER, this.flat); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(p2.a.p); gl.vertexAttribPointer(p2.a.p, 2, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(p2.a.c); gl.vertexAttribPointer(p2.a.c, 4, gl.FLOAT, false, 24, 8); gl.uniform2f(p2.u.view, this.w, this.h); gl.drawArrays(gl.TRIANGLES, 0, V.length / 6); V.length = 0; };
      const m = this.m, L = (this.x1 - this.x0) / m; for (const x of [this.x0, this.x1]) { seg(x, this.y0 - 16, x, this.h + 4, 7, wood); seg(x - 20, this.y0 - 3, x + 20, this.y0 - 3, 5, wood); } const rope = wood.map(v => v * .7), K = 40; for (let i = 0; i < K; i++) seg(this.x0 + L * i / K * m, this.y0 + this.lineAt(L * i / K) * m, this.x0 + L * (i + 1) / K * m, this.y0 + this.lineAt(L * (i + 1) / K) * m, 1.8, rope); flush();
      p = P.cloth; gl.useProgram(p.p); gl.bindTexture(gl.TEXTURE_2D, this.wash); gl.uniform2f(p.u.view, this.w / m, this.h / m); gl.uniform1f(p.u.py, this.y0 / m); gl.uniform3fv(p.u.amb, amb); gl.uniform3fv(p.u.key, key); gl.uniform3f(p.u.dir, dir[0] / dl, dir[1] / dl, dir[2] / dl); gl.uniform1f(p.u.wet, this.wet || 0); gl.uniform1f(p.u.back, .55); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idx);
      for (const k of this.pick) { gl.uniform1f(p.u.px, this.x0 / m + k.x); for (const [a, b, d, n] of [["p", k.pb, k.p, 3], ["n", k.nb, k.nrm, 3], ["uv", k.uv, null, 2]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); if (d) gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); gl.enableVertexAttribArray(p.a[a]); gl.vertexAttribPointer(p.a[a], n, gl.FLOAT, false, 0, 0); } gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_SHORT, 0); }
      const peg = amb.map((v, i) => clamp(v * [.86, .66, .42][i] + key[i] * .3, 0, 1)); for (const k of this.pick) for (const i of k.pins) { const x = this.x0 + (k.x + k.p[i * 3]) * m, y = this.y0 + k.p[i * 3 + 1] * m; seg(x, y - 6, x, y + 12, 4.5, peg); } flush();
      if (s.fog > .02) { const f = pal.hor; V.push(0, 0, ...f, s.fog * .12, 0, this.h, ...f, s.fog * .5, this.w, 0, ...f, s.fog * .12, this.w, 0, ...f, s.fog * .12, 0, this.h, ...f, s.fog * .5, this.w, this.h, ...f, s.fog * .5); flush(); }
      if (s.rain > .03 && !this.still) { p = P.drop; gl.useProgram(p.p); gl.bindBuffer(gl.ARRAY_BUFFER, this.drops); gl.enableVertexAttribArray(p.a.a); const snow = s.snow > .5; gl.vertexAttribPointer(p.a.a, 4, gl.FLOAT, false, snow ? 32 : 16, 0); gl.uniform2f(p.u.view, this.w, this.h); const side = Math.sin(s.dir * Math.PI / 180) * (s.lat < 0 ? -1 : 1); gl.uniform1f(p.u.t, this.time); gl.uniform1f(p.u.slant, clamp(side * s.wind / 42, -1.1, 1.1)); gl.uniform1f(p.u.len, 30); gl.uniform1f(p.u.snow, snow ? 1 : 0); gl.uniform1f(p.u.speed, snow ? .13 : 1.75); const col = mix3(hex("#8fa6d2"), hex("#ffffff"), snow ? .9 : pal.day * .75); gl.uniform4f(p.u.col, ...col, snow ? .9 : .5); const n = Math.round(this.nDrops * clamp(.22 + s.rain / 6, 0, 1)); gl.drawArrays(snow ? gl.POINTS : gl.LINES, 0, snow ? n : n * 2); }
    }
  }
  window.Terrace = Terrace; window.skyPalette = palette; window.skyLum = lum;
})();
