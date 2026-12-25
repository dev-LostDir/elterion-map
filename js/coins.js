/* Тайна пяти монет: на столе лежат пять монет, их надо нажать в правильном порядке (он и есть порядок в COINS).
   Верная горит HOLD секунд и ждёт следующую, неверная гасит все. После пятой свет стекается к середине карты,
   складывается в знак затмения, знак рассыпается искрами, и столб света падает на Люмерис.
   Видит только тот, кто нажимал. Подсказок нет нарочно: даже указатель над монетой не меняется. */
(function () {
  'use strict';
  const App = window.ElterionApp;
  if (!App || !App.map) return;
  const map = App.map, box = map.getContainer();

  // Всё в точках карты. Монеты по порядку: x, y, радиус
  const COINS = [[2950, 3420, 105], [-190, 2610, 125], [-1560, 1560, 105], [4330, 2560, 95], [1330, -330, 100]];
  const C = [2048, 1500], CITY = [675, 1375], HOLD = 20, STAY = 12; // середина, город, сколько секунд ждёт монета и сколько светит столб
  // Извилистый путь каждой монеты к середине карты: точки, через которые он проходит
  const WAY = [
    [[3280, 3020], [2900, 2640], [2260, 2820], [1960, 2400], [2440, 2090], [2330, 1720]],
    [[200, 2960], [690, 2720], [700, 2180], [1160, 1960], [1500, 2260], [1840, 2060], [1760, 1690]],
    [[-1130, 1230], [-640, 1660], [-170, 1420], [170, 900], [700, 860], [930, 1290], [1330, 1470], [1590, 1130], [1900, 1210]],
    [[4040, 2150], [3520, 2470], [3120, 2210], [3330, 1720], [2890, 1450], [2620, 1830], [2340, 1610]],
    [[1690, -30], [1420, 390], [930, 560], [1230, 1010], [1830, 760], [2300, 960], [2130, 1260]]];
  const SEGS = 28, PATH = WAY.map((w, i) => {
    const q = [COINS[i].slice(0, 2), ...w, C], f = [];
    for (let k = 0; k < q.length - 1; k++) for (let j = 0; j < 40; j++) {
      const a = q[Math.max(0, k - 1)], b = q[k], c = q[k + 1], d = q[Math.min(q.length - 1, k + 2)], t = j / 40;
      f.push([0, 1].map(n => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t)));
    }
    f.push(C);
    const L = [0]; for (let k = 1; k < f.length; k++) L.push(L[k - 1] + Math.hypot(f[k][0] - f[k - 1][0], f[k][1] - f[k - 1][1]));
    const len = L[L.length - 1], at = z => { let k = 1; while (k < L.length - 1 && L[k] < z) k++; const t = (z - L[k - 1]) / (L[k] - L[k - 1]); return [0, 1].map(n => f[k - 1][n] + (f[k][n] - f[k - 1][n]) * t); };
    return { len, at, pts: Array.from({ length: SEGS + 1 }, (_, k) => [...at(len * k / SEGS), len * k / SEGS]) };
  });
  // Общее для обоих шейдеров: шум, форма луны и когда рассыпается каждое место знака (0 — первым, верх раньше низа)
  const NOISE = `float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.7;a*=.5;}return s;}
float mn(vec2 p){return max(length(p-vec2(-.03,0.))-.62,.49-length(p-vec2(-.21,0.)));}
float when(vec2 p){return clamp(.30*(p.y+1.)*.5+.62*(fb(p*3.2+11.)-.2)+.05,.01,.58);}`;
  // Искры распавшегося знака: каждая знает своё место в знаке, срывается в свой миг и летит вверх, туда, откуда придёт столб света
  const COUNT = 14000, VS2 = `#version 300 es
precision highp float;uniform vec2 O,C,RES;uniform float K,T,FALL;out vec4 v;
${NOISE}
void main(){float id=float(gl_VertexID);vec4 r=vec4(h1(vec2(id,1.)),h1(vec2(id,2.)),h1(vec2(id,3.)),h1(vec2(id,4.)));
  float a=r.x*6.2831853,q=sqrt(r.y)*.66;bool ring=r.z<.22;if(ring)q=.92;
  vec2 p=q*vec2(cos(a),sin(a));if(!ring)p.x-=.03;float sun=length(p-vec2(-.24,0.))-.33;gl_Position=vec4(9.);gl_PointSize=1.;v=vec4(0);
  if(!ring&&min(sun,mn(p))>0.)return;float t0=when(p)+.03*(r.w-.5),age=(FALL-t0)/mix(.30,.42,r.y);if(age<=0.||age>=1.)return;
  float up=.10*age+mix(3.2,5.2,r.w)*age*age*(.45+.55*age);vec2 sw=vec2(sin(age*7.+r.x*20.+p.y*4.)*.10+(fb(vec2(p.x*2.+r.x,age*3.+T*.2))-.47)*.55,0.)*smoothstep(0.,.35,age);
  vec2 w=C+640.*(p+vec2(-up*.22,-up)+sw);vec2 s=(w-O)/K;gl_Position=vec4(s.x/RES.x*2.-1.,1.-s.y/RES.y*2.,0.,1.);
  float big=mix(16.,44.,r.w*r.w)*(1.-.4*age);gl_PointSize=clamp(big/K*2.2,3.5,40.);
  float tw=.7+.3*sin(T*14.+id);v=vec4(sun<0.&&!ring?vec3(1.,.86,.55):mix(vec3(.25,.6,1.),vec3(.75,.93,1.),r.z),smoothstep(0.,.05,age)*(1.-smoothstep(.55,1.,age))*tw);}`;
  const FS2 = `#version 300 es
precision highp float;in vec4 v;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;float g=exp(-r*r*5.)*.75+smoothstep(.38,.0,r)*.9;g*=smoothstep(1.,.7,r)*v.a;o=vec4(v.rgb*g+vec3(.5)*smoothstep(.3,0.,r)*v.a,0.);}`;
  const FS = `#version 300 es
precision highp float;out vec4 o;
uniform vec2 O,C,CITY;uniform float K,HH,T;uniform vec3 M[5],PT[145];uniform vec4 BB[5];uniform vec2 HD[5];uniform float LIT[5];uniform vec2 SEG;uniform float SGN,FALL,RAY,DIM,FLASH;uniform sampler2D AT;
#define TAU 6.2831853
${NOISE}
const vec3 B=vec3(.10,.42,1.),I=vec3(.55,.86,1.),W=vec3(.95,.99,1.);
vec3 heat(float x){return B*min(x,1.2)+I*smoothstep(.35,1.4,x)*.8+W*smoothstep(1.1,2.6,x)*.9;}
vec3 coins(vec2 w){vec3 c=vec3(0);for(int i=0;i<5;i++){float L=LIT[i];if(L<.002)continue;vec2 p=(w-M[i].xy)/M[i].z;float r=length(p);if(r>2.35)continue;
  vec3 a=texture(AT,vec2((float(i)+clamp(p.x/4.8+.5,.004,.996))/5.,p.y/4.8+.5)).rgb;float in_=smoothstep(1.03,.97,r),fl=.88+.12*ns(vec2(T*3.,float(i)*7.))+.05*sin(T*2.3+float(i));float an=atan(p.y,p.x);float x;
  {float run=pow(.5+.5*sin(an*2.-T*1.7+r*3.),3.);float gap=in_*(1.-a.r);float edge=in_*a.r*smoothstep(.45,.95,a.g);x=gap*(1.5+.6*fb(p*3.+T*.6))+edge*(.5+1.6*run)+.42*exp(-max(r-.95,0.)*3.4)*(1.-in_)*(.7+.6*fb(vec2(an*2.,r*2.-T*1.2)));}
  c+=heat(x*L*fl)*a.b*smoothstep(2.35,1.7,r);}return c;}
// неровный луч от монеты к середине: s вдоль, d поперёк
vec3 beams(vec2 w){vec3 c=vec3(0);if(SEG.y<=SEG.x)return c;for(int i=0;i<5;i++){vec4 bb=BB[i];if(w.x<bb.x||w.y<bb.y||w.x>bb.z||w.y>bb.w)continue;
  float m=1e9,z=0.,d=0.;for(int j=0;j<28;j++){vec3 A=PT[i*29+j],Q=PT[i*29+j+1];vec2 p=w-A.xy,b=Q.xy-A.xy;float h=clamp(dot(p,b)/dot(b,b),0.,1.);vec2 e=p-b*h;float q=dot(e,e);if(q<m){m=q;z=mix(A.z,Q.z,h);d=(b.x*p.y-b.y*p.x)<0.?-1.:1.;}}
  d*=sqrt(m);if(abs(d)>330.)continue;float s=z/PT[i*29+28].z;
  float env=sqrt(clamp(s*(1.-s)*4.,0.,1.)),fi=float(i)*13.7;float x=0.;
  float on=smoothstep(SEG.x-.05,SEG.x+.06,s)*smoothstep(SEG.y,SEG.y-.02,s);
  {for(int k=0;k<4;k++){float ph=float(k)*1.57+fi;float j=sin(z*.0062-T*3.1+ph)*40.+sin(z*.0133-T*4.7+ph*2.)*16.+(fb(vec2(z*.004-T*1.1,ph))-.47)*110.;float e=abs(d-j*env);x+=5./(e+5.)*(.6+.8*ns(vec2(z*.02-T*9.,ph)));}
    float fl=fb(vec2(z*.0065-T*2.6,d*.016+fi));x+=exp(-d*d/(2.*pow(52.*env+18.,2.)))*(.25+1.1*fl*fl*1.8);
    vec2 g=vec2(z-T*620.,d)/46.;vec2 id=floor(g);vec2 f=fract(g)-.5-(vec2(h1(id+fi),h1(id+7.))-.5)*.7;x+=step(.80,h1(id+31.+fi))*.10/(length(f)+.05)*exp(-abs(d)*.011);}
  float hd=length(w-HD[i]);float head=SEG.y<1.&&SEG.y>0.?exp(-hd*.020)*1.9+22./(hd+16.):0.;c+=heat((x*on+head)*smoothstep(330.,130.,abs(d)));}return c;}
vec3 sign_(vec2 w){if(SGN<=0.||FALL>=1.)return vec3(0);float R=640.;vec2 p=(w-C)/R;float al=1.;
  if(FALL>0.){float k=when(p),e=FALL-k;al=(1.-smoothstep(-.012,.012,e))*(1.+.8*smoothstep(-.09,-.005,e));}
  float r=length(p);if(r>1.9)return vec3(0);float an=atan(p.y,p.x);float sn=length(p-vec2(-.24,0.))-.33,mo=mn(p),ri=abs(r-.92)-.012,d=min(sn,mo);vec3 c=vec3(0);float n=fb(p*4.+vec2(T*.35,-T*.2));
  vec3 sunc=mix(I,vec3(1.,.93,.72),.65);float who=step(sn,mo);
  {float q=1.-SGN;float a=q*q*5.*(1.-r*.4)+0.;vec2 u=mat2(cos(a),sin(a),-sin(a),cos(a))*p;float su=length(u-vec2(-.24,0.))-.33,mu=mn(u);who=step(su,mu);float dd=min(su,mu)+(fb(u*3.5+vec2(T*.5,T*.3))-.47)*1.5*q*q+q*.0;
    float cl=exp(-r*r*2.4)*fb(vec2(an*1.6+r*3.-T*1.3,r*4.-T*.8))*2.2*smoothstep(0.,.25,SGN)*q;float body=smoothstep(.05*q+.02,-.10*q-.05,dd)*smoothstep(.05,.6,SGN);
    float x=cl*1.4+body*(.15+1.5*n*n)+(.012/(abs(dd)+.012)+.4*exp(-max(dd,0.)*7.))*smoothstep(.3,1.,SGN);x+=(.007/(abs(ri)+.01))*smoothstep(.7,1.,SGN);
    vec2 g=vec2(an*7.,r*9.+T*(1.5+2.*q));vec2 id=floor(g),f=fract(g)-.5;x+=step(.8,h1(id))*.05/(length(f)+.06)*smoothstep(1.7,.6,r)*(.35+q);c=heat(x);c=mix(c,sunc*length(c)*.6,who*body*.85*SGN);}
  c*=smoothstep(1.9,1.2,r);c*=al*(1.+FLASH*1.3);return c;}
vec3 ray(vec2 w){vec3 c=vec3(0);
  float g=clamp(RAY,0.,1.),k=1.-smoothstep(0.,1.,RAY-1.);if(g>0.){
  vec2 a=CITY+vec2(760.,-3100.);vec2 v=CITY-a;float l=length(v);v/=l;vec2 q=w-a;float s=dot(q,v)/l,d=dot(q,vec2(-v.y,v.x));float hw=mix(210.,92.,s);
  float du=.65+.7*fb(vec2(s*l*.0016-T*.35,d/hw*2.2+4.));float st=.75+.5*ns(vec2(d/hw*3.5+T*.25,2.));
  float body=smoothstep(1.25,.15,abs(d)/hw)*step(0.,s)*(1.-.45*smoothstep(.94,1.,s))*smoothstep(.04,.4,s)*1.25*smoothstep(1.03,.985,s)*smoothstep(g,g-.05,s);
  float x=body*.62*du*st;
  vec2 gg=vec2(d/hw*4.,s*l/70.-T*.9);vec2 id=floor(gg),f=fract(gg)-.5-(vec2(h1(id),h1(id+5.))-.5)*.6;x+=step(.78,h1(id+11.))*.06/(length(f*vec2(1.,1.))+.07)*body;
  c+=(heat(x)+vec3(.30,.26,.16)*body*du)*k;
  float e=smoothstep(.93,1.,g)*k;vec2 p=(w-CITY)/vec2(1.,.62);float r=length(p);float x2=exp(-r*r/26000.)*.32+exp(-r*.0075)*.22+(5./(abs(r-128.-5.*sin(T*1.6))+7.))*.7;float pu=fract(T*.35);x2+=(1.-pu)*5./(abs(r-128.-pu*190.)+9.);c+=(heat(x2*e)+vec3(.30,.25,.13)*exp(-r*r/30000.)*e);}
  return c;}
void main(){vec2 w=O+vec2(gl_FragCoord.x,HH-gl_FragCoord.y)*K;vec3 c=coins(w)+beams(w)+sign_(w)+ray(w);c=1.-exp(-c*1.25);c+=(h1(gl_FragCoord.xy+fract(T))-.5)/255.;o=vec4(max(c,0.),clamp(DIM,0.,1.));}`;
  const PTS = PATH.flatMap(p => p.pts.flat()), BOX = PATH.flatMap(p => { const x = p.pts.map(q => q[0]), y = p.pts.map(q => q[1]); return [Math.min(...x) - 330, Math.min(...y) - 330, Math.max(...x) + 330, Math.max(...y) + 330]; });
  // ---------- Рисовальщик: собирается при первом касании карты, чтобы не тормозить открытие сайта ----------
  const canvas = document.createElement('canvas');
  canvas.className = 'coin-light';
  canvas.hidden = true;
  let gl = null, p, dust, u, du, state = 0; // 0 — не собран, 1 — собирается, 2 — готов, 3 — не выйдет
  function program(vs, fs) {
    const q = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(a => {
      const x = gl.createShader(a[0]); gl.shaderSource(x, a[1]); gl.compileShader(x); gl.attachShader(q, x);
    });
    gl.linkProgram(q); return q;
  }
  function build() {
    if (state) return;
    state = 1;
    gl = gl || canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) { state = 3; return; }
    p = program('#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}', FS);
    dust = program(VS2, FS2);
    const par = gl.getExtension('KHR_parallel_shader_compile'), img = new Image();
    img.onload = function wait() {
      if (state !== 1) return;
      if (par && ![p, dust].every(q => gl.getProgramParameter(q, par.COMPLETION_STATUS_KHR))) { setTimeout(wait, 40); return; }
      if (![p, dust].every(q => gl.getProgramParameter(q, gl.LINK_STATUS))) { state = 3; return; }
      const names = (q, list) => { const o = {}; list.forEach(n => o[n] = gl.getUniformLocation(q, n)); return o; };
      u = names(p, ['O', 'C', 'CITY', 'K', 'HH', 'T', 'M', 'PT', 'BB', 'HD', 'LIT', 'SEG', 'SGN', 'FALL', 'RAY', 'DIM', 'FLASH', 'AT']);
      du = names(dust, ['O', 'C', 'RES', 'K', 'T', 'FALL']);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      state = 2;
      wake();
    };
    img.onerror = () => { state = 0; };
    img.src = 'assets/coins/glow.webp';
  }
  // Видеокарта сбросилась (телефон уснул): собрать всё заново при следующем касании
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); state = 3; game.stop(); });
  canvas.addEventListener('webglcontextrestored', () => { state = 0; });

  // ---------- Что происходит ----------
  const lit = [0, 0, 0, 0, 0], want = [0, 0, 0, 0, 0], from = [0, 0, 0, 0, 0], gone = [9, 9, 9, 9, 9], BURN = 0.7, FADE = 2.6; // после ошибки горит BURN секунд, потом гаснет за FADE
  let step = 0, left = 0, fin = -1, t = 0, roar = null;
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ez = x => (x = cl(x), x * x * (3 - 2 * x)), seg = (a, b) => cl((fin - a) / (b - a));
  function reset() { step = 0; for (let i = 0; i < 5; i++) if (want[i]) { want[i] = 0; from[i] = lit[i]; gone[i] = 0; } }
  const game = {
    get fin() { return fin; },
    press(i) { // true: верная, false: нет
      if (fin >= 0) return null;
      if (i === step) { want[i] = 1; step++; left = HOLD; if (step === 5) fin = 0; return true; }
      if (!want[i]) want[i] = 1; // неверная вспыхивает и гаснет вместе с остальными
      reset(); from[i] = 1; return false;
    },
    stop() { if (roar) roar.stop(.3); fin = -1; reset(); lit.fill(0); gone.fill(9); },
    busy() { return fin >= 0 || step > 0 || lit.some(v => v > 0.002) || gone.some(v => v < BURN + FADE); },
    tick(dt) {
      t += dt;
      if (fin >= 0) { const f = fin; fin += dt; if (f < .9 && fin >= .9) roar = App.sound('gather'); if (f < 11.1 && fin >= 11.1) roar = App.sound('ray'); if (fin > 4.4) for (let i = 0; i < 5; i++) if (want[i]) { want[i] = 0; from[i] = lit[i]; gone[i] = BURN; } if (fin > 16 + STAY) { fin = -1; reset(); } }
      else if (step) { left -= dt; if (left <= 0) reset(); }
      for (let i = 0; i < 5; i++) {
        gone[i] += dt;
        const k = 1 - cl((gone[i] - BURN) / FADE), goal = want[i] ? 1 : from[i] * k * k * (3 - 2 * k);
        lit[i] += (goal - lit[i]) * (1 - Math.exp(-dt * 7));
        if (!want[i] && k === 0 && lit[i] < 0.004) lit[i] = 0;
      }
    },
    draw(ox, oy, k) { // левый верхний угол холста в точках карты и сколько точек карты в пикселе холста
      const fall = fin >= 0 ? seg(9, 13.4) : 0;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(p); gl.disable(gl.BLEND);
      gl.uniform2f(u.O, ox, oy); gl.uniform1f(u.K, k); gl.uniform1f(u.HH, canvas.height); gl.uniform1f(u.T, t % 600);
      gl.uniform2fv(u.C, C); gl.uniform2fv(u.CITY, CITY); gl.uniform3fv(u.M, COINS.flat()); gl.uniform3fv(u.PT, PTS); gl.uniform4fv(u.BB, BOX);
      const boost = fin >= 0 ? 1 + 0.9 * ez(fin / 1) : 1;
      gl.uniform1fv(u.LIT, lit.map(v => v * boost));
      const on = fin >= 0;
      const e = on ? ez(seg(0.9, 3.6)) : 0, tail = on ? Math.pow(seg(4.4, 6.4), 1.6) * 1.12 - 0.06 : 0;
      gl.uniform2fv(u.HD, PATH.flatMap(p => p.at(p.len * e)));
      gl.uniform2f(u.SEG, on ? tail : 0, on && e > 0 ? (e < 1 ? e : 1.02) : 0);
      gl.uniform1f(u.SGN, on ? seg(3.1, 7) : 0); gl.uniform1f(u.FLASH, on ? Math.exp(-Math.pow((fin - 7.2) * 2.6, 2)) * (App.calm.matches ? 0.2 : 1) : 0);
      gl.uniform1f(u.FALL, fall);
      const end = 14 + STAY; gl.uniform1f(u.RAY, on ? (fin < end ? ez(seg(12.1, 13.6)) : 1 + cl((fin - end) / 1.8)) : 0);
      gl.uniform1f(u.DIM, on ? 0.5 * ez(seg(0.6, 3)) * (1 - 0.35 * ez(seg(12.1, 13.6))) * (1 - ez((fin - end) / 1.8)) : 0);
      gl.uniform1i(u.AT, 0);
      if (on) gl.drawArrays(gl.TRIANGLES, 0, 3);
      else { // горят только монеты: считаем лишь квадраты вокруг них
        gl.enable(gl.SCISSOR_TEST);
        COINS.forEach((c, i) => {
          if (!lit[i]) return;
          const r = c[2] * 2.4 / k;
          gl.scissor(Math.floor((c[0] - ox) / k - r), Math.floor(canvas.height - (c[1] - oy) / k - r), Math.ceil(2 * r), Math.ceil(2 * r));
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        });
        gl.disable(gl.SCISSOR_TEST);
      }
      if (fall > 0 && fall < 1) {
        gl.useProgram(dust); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
        gl.uniform2f(du.O, ox, oy); gl.uniform2fv(du.C, C); gl.uniform2f(du.RES, canvas.width, canvas.height); gl.uniform1f(du.K, k); gl.uniform1f(du.T, t % 600); gl.uniform1f(du.FALL, fall);
        gl.drawArrays(gl.POINTS, 0, COUNT);
      }
    }
  };

  // ---------- Холст поверх карты: место берём у картинки стола, она двигается и растёт вместе с картой ----------
  box.appendChild(canvas);
  const table = box.querySelector('.leaflet-table-pane img'), TABLE = [-1752, -1664, 7600];
  let running = false, prev = 0, sharp = 1, slow = 0;
  function paint() {
    const r = table.getBoundingClientRect(), b = box.getBoundingClientRect();
    // Не больше двух миллионов точек, а на слабом устройстве (sharp) ещё меньше
    const d = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2e6 / Math.max(1, b.width * b.height))) * sharp;
    const w = Math.max(1, Math.round(b.width * d)), h = Math.max(1, Math.round(b.height * d));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const k = TABLE[2] / r.width;
    game.draw(TABLE[0] + (b.left - r.left) * k, TABLE[1] + (b.top - r.top) * k, k * b.width / w);
  }
  function wake() {
    if (running || state !== 2 || !game.busy()) return;
    running = true; prev = performance.now(); canvas.hidden = false;
    requestAnimationFrame(frame);
  }
  function frame(now) {
    const dt = Math.max(0, (now - prev) / 1000);
    prev = now;
    if (state !== 2) { running = false; canvas.hidden = true; return; }
    if (game.fin >= 0 && dt < 0.5) { // финал идёт рывками — рисуем мельче
      slow = dt > 0.034 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 12 && sharp > 0.4) { sharp *= 0.75; slow = 0; }
    }
    game.tick(game.fin >= 0 ? Math.min(dt, 0.1) : Math.min(dt, 30)); // вкладку прятали: ожидание монеты идёт, финал — нет
    running = game.busy();
    canvas.hidden = !running;
    if (running) { paint(); requestAnimationFrame(frame); }
  }

  // ---------- Нажатия ----------
  ['pointerdown', 'pointermove'].forEach(n => box.addEventListener(n, build, { passive: true }));
  // Щелчок по карте, а не по слою: так не меняется указатель, а перетаскивание не считается нажатием
  map.on('click', e => {
    if (state === 3 || box.classList.contains('drawing') || document.documentElement.classList.contains('intro')) return;
    const x = e.latlng.lng, y = -e.latlng.lat, k = TABLE[2] / table.getBoundingClientRect().width;
    const i = COINS.findIndex(c => Math.hypot(x - c[0], y - c[1]) <= Math.max(c[2], 15 * k)); // на телефоне монеты мелкие
    if (i < 0) return;
    build();
    if (game.press(i)) App.sound('coin' + (i + 1));
    wake();
    if (game.fin === 0) { // финал виден целиком
      map.flyTo(App.toLL(2048, 1536), map.getMinZoom() + 0.25, { duration: 1.6, animate: !App.calm.matches });
    }
  });
})();
