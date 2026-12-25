/* Ожившие страницы книги легенд. Рисует страницу на холсте: качание, течение и свечение размечены картами a, b, c из assets/legends. */
window.Alive = (function () {
  var HEAD = `#version 300 es
precision highp float;
uniform sampler2D P,A,B,C,D;uniform vec2 R;uniform float T,ON,MIST,U,SPIN;uniform vec4 Z;out vec4 O;
float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return .5*ns(p)+.27*ns(p*2.1+7.)+.15*ns(p*4.3+3.)+.08*ns(p*8.7);}
float star(vec2 d,float s){vec2 a=abs(d)/s;float c=exp(-a.x*3.)*exp(-a.y*30.)+exp(-a.y*3.)*exp(-a.x*30.);vec2 r=abs(vec2(d.x+d.y,d.x-d.y))/s;return c+.35*(exp(-r.x*5.)*exp(-r.y*34.)+exp(-r.y*5.)*exp(-r.x*34.))+.8*exp(-dot(d,d)/(s*s*.012));}
const vec2 S=vec2(1176,1600);
`;
  var BODY = `
#if K==4
const vec2 DC=vec2(588,668.68);
float wing(float t){return .10*sin(t*1.3);}
vec2 fl(vec2 g,float dn,float st){ // снежинка в клетке: x — сама, y — её тень
  vec2 i=floor(g),f=fract(g)-.5;float h=h2(i+.5);if(h>dn)return vec2(0);
  float r=mix(.07,.19,h2(i+7.3)),m=.5-r;vec2 o=vec2(h2(i+3.1),h2(i+9.7))*2.-1.;o*=vec2(max(m-r*st,.0),m)*.85;vec2 e=(f-o)/vec2(st,1);
  float l=length(e);return vec2(smoothstep(r,r*.35,l),smoothstep(r*1.9,r*.5,length((f-o-vec2(.02,.05))/vec2(st,1))))*(.6+.4*h2(i+1.9));}
vec2 over(vec2 a,vec2 b){return a+b-a*b;}
vec2 storm(vec2 p){
  vec2 r=vec2(0);
  // косой снег с порывами
    float an=.52+.10*sin(T*.45)+.05*sin(T*1.1);vec2 w=vec2(-cos(an),sin(an)),n=vec2(-w.y,w.x);float gu=60.*sin(T*.9)+34.*sin(T*2.1+1.);
    vec2 q=vec2(dot(p,w),dot(p,n));
    r=over(r,fl(vec2(q.x-T*300.-gu,q.y+5.*sin(T*2.+q.x*.01))/vec2(46,24),.62,2.0*.52)*.75);
    r=over(r,fl(vec2(q.x-T*470.-gu*1.5,q.y+9.*sin(T*1.7+q.x*.008))/vec2(84,40)+17.3,.55,2.3*.48)*.9);
    r=over(r,fl(vec2(q.x-T*720.-gu*2.2,q.y+14.*sin(T*1.4+q.x*.006))/vec2(170,72)+41.7,.42,2.6*.42));
    r=over(r,fl(vec2(q.x-T*1050.-gu*3.,q.y)/vec2(380,150)+83.1,.22,3.*.40)*.8);
  return r;}
float veil(vec2 p){ // снежная пелена, которую несёт ветром
  vec2 w=vec2(-.86,.5),q=vec2(dot(p,w),dot(p,vec2(-w.y,w.x)));return smoothstep(.42,.85,fb(vec2(q.x*.0028-T*.95,q.y*.011+.6*ns(vec2(q.x*.004-T*.5,3)))))*(.75+.35*sin(T*.9));}
vec2 shed(vec2 p){ // снег, который сыплется с крыльев
  vec2 r=vec2(0);float pf=.55+.15*sin(T*.8);
  for(int k=0;k<4;k++){float f=float(k),c=13.+8.*f,v=95.+46.*f;vec2 g=vec2(p.x+(5.+3.*f)*sin(T*(1.1+.2*f)+p.y*.018+f*2.),p.y-T*v)/c+f*23.7;
    vec2 ce=(floor(g)+.5-f*23.7)*c;ce.y+=T*v;float d=texture(B,ce/S).r;r=over(r,fl(g,d*pf*(1.7-.2*f),1.)*smoothstep(.02,.3,d));}
  return r;}
float halo(vec2 d){return exp(-dot(d,d)/5200.);}
void owl(vec2 p,vec2 q,vec2 dd,inout vec3 col,inout vec3 L){
  vec2 o=p-DC;float l=length(o),wh=smoothstep(403.4,404.6,l),an=mix(SPIN*-1.25,SPIN,wh),cs=cos(an),sn=sin(an);
  vec2 u=vec2(cs*o.x+sn*o.y,-sn*o.x+cs*o.y);vec3 rg=texture(D,(u+456.)/912.,-.5).rgb;
  vec4 m=texture(C,q/S);float vis=m.g*smoothstep(.0,.35,ON);col=mix(col,rg,vis);
  float rd=clamp((rg.r-rg.g-.18)*3.,0.,1.)*vis*(1.-wh);
  col*=mix(vec3(1),vec3(.80,.865,.95),ON);
  float pu=.9+.1*sin(T*1.7);vec2 e1=p-vec2(532,453),e2=p-vec2(644.3,453),e3=p-vec2(588.3,393);
  col=mix(col,vec3(1.,.24,.10),rd*ON*(.6+.4*ns(vec2(l*.03,T*1.3))));L+=rd*vec3(.9,.18,.05)*(.6+.35*sin(T*2.+atan(o.y,o.x)*5.)); // руны тлеют
  float b2=texture(B,p/S).g;
  // пелена, метель и снег с крыльев
  float ve=veil(p)*ON*(1.-.55*smoothstep(1300.,1360.,p.y));col=mix(col,vec3(.90,.95,1),ve*.5);
  float be=texture(B,p/S).r*(1.-.92*smoothstep(.3,.7,b2)),pw=be*(.90+.15*sin(T*.8))*smoothstep(.40,.80,ns(vec2(p.x*.085+.7*sin(T*.9+p.y*.012),p.y*.011-T*1.5))*.62+ns(vec2(p.x*.21,p.y*.024-T*2.6))*.38)*ON;
  pw=min(pw*1.15,.8);col=mix(col,vec3(.93,.965,1),pw);
  vec2 s=over(storm(p),shed(p))*ON;vec3 fc=vec3(.985,.995,1);
  col=mix(col,vec3(.30,.42,.60),clamp(s.y-s.x,0.,1.)*.42);col=mix(col,fc,s.x*.97);
  // глаза и ромб
  vec2 cu=q/S;float gl=textureLod(C,cu,3.).r*1.3+textureLod(C,cu,4.6).r*2.1+textureLod(C,cu,5.8).r*2.6;
  L+=(m.r*3.2+gl*pu)*vec3(.95,1.,1.08);
  L+=(halo(e1)+halo(e2)+.55*halo(e3))*.42*pu*vec3(.86,.95,1.1);
  L+=(star(e1,150.+16.*sin(T*2.3))+star(e2,150.+16.*sin(T*2.3+.6))+.8*star(e3,125.+14.*sin(T*1.9+2.)))*1.25*vec3(.95,1,1.1);
}
#endif
#if K==5
vec3 heat(float x){x=clamp(x,0.,1.);return mix(mix(vec3(.42,.05,.01),vec3(1.,.30,.03),smoothstep(0.,.45,x)),mix(vec3(1.,.58,.10),vec3(1.,.93,.58),smoothstep(.75,1.,x)),smoothstep(.35,.85,x));}
float hd(vec2 p){return (texture(B,p/S).r-.5)*255.;} // расстояние до кисти, внутри меньше нуля
vec2 haze(vec2 p){float n=ns(vec2(p.x*.016,p.y*.030+T*1.5)),m=ns(vec2(p.x*.034+9.,p.y*.055+T*2.5));return vec2((n-.5)*7.+(m-.5)*3.6,(m-.5)*3.);}
float flame(vec2 p){ // языки пламени вокруг кисти
  float o=0.;for(int k=0;k<7;k++){float h=float(k)*15.,w=h*.30;vec2 q=p+vec2((ns(vec2(p.x*.020,p.y*.017+T*1.9))-.5)*w*2.6+(ns(vec2(p.x*.05+4.,p.y*.04+T*3.1))-.5)*w,h);
    float d=hd(q),n=ns(vec2(p.x*.045,p.y*.022+T*2.7))*.65+ns(vec2(p.x*.10,p.y*.05+T*4.4))*.35;o=max(o,(1.-smoothstep(-2.,17.-h*.08,d))*smoothstep(h*.0072,h*.0072+.30,n+.12));}
  o*=.62+.55*smoothstep(.25,.75,ns(vec2(p.x*.032+2.,p.y*.017+T*2.3))*.6+ns(vec2(p.x*.08,p.y*.035+T*3.7))*.4);return o*smoothstep(650.,560.,p.y)*smoothstep(229.,262.,p.y);}
vec2 stream(vec2 p,vec2 e,float id,float len){ // потёк по камню
  float y=p.y-e.y,x=e.x+7.*sin(y*.035+id*2.)+4.*sin(y*.085+id);float L0=len*(.86+.14*sin(T*.6+id*2.)),w=mix(5.6,2.6,clamp(y/L0,0.,1.))*(.72+.5*ns(vec2(id*5.,y*.06-T*2.2)));
  float d=abs(p.x-x),s=smoothstep(-6.,0.,y)*smoothstep(L0+5.,L0-5.,y);float b=(1.-smoothstep(w-1.2,w+1.2,d))*s;
  float xe=e.x+7.*sin(L0*.035+id*2.)+4.*sin(L0*.085+id);vec2 k=p-vec2(xe,e.y+L0);b=max(b,1.-smoothstep(5.,7.4,length(k*vec2(1,.8))));
  float f=fract(T/2.3+id*.41)*2.3;vec2 q=p-vec2(xe,e.y+L0+330.*f*f);float li=smoothstep(.75,.45,f);b=max(b,(1.-smoothstep(3.6,5.6,length(q*vec2(1,q.y<0.?.42:.9))))*li);
  return vec2(b,exp(-d*d/190.)*s*.8+exp(-dot(q,q)/300.)*li);}
void dragorn(vec2 p,vec2 q,inout vec3 col,inout vec3 L){
  vec2 u=q/S;vec4 m=texture(C,u);vec3 fl=texture(A,u).rgb,bb=texture(B,u).rgb;float man=bb.g;
  // общий свет
  {float lg=1.-smoothstep(300.,1250.,p.y);col*=mix(vec3(1),mix(vec3(.90,.72,.61),vec3(.76,.56,.48),lg),ON);}
  // татуировки
  float ph=fl.b,pu;{float w=fract(ph*.9-T*.42);pu=.34+1.05*exp(-pow((w-.5)/.13,2.))+.12*sin(T*2.);}
  float ig=smoothstep(ph*.55,ph*.55+.42,ON),gr=ns(q*.05+vec2(0,T*.9))*.6+ns(q*.13-vec2(0,T*1.5))*.4;
  float g1=textureLod(C,u,3.).r,g2=textureLod(C,u,4.6).r,g3=textureLod(C,u,6.).r;
  col=mix(col,mix(vec3(.50,.10,.02),vec3(1.,.46,.05),clamp(.12+.72*pu+.55*(gr-.5),0.,1.)),m.r*ig*.96);L+=ig*pu*(m.r*vec3(.20,.05,.0)+(g1*.22+g2*.36+g3*.42)*vec3(1.,.32,.05));
  // жилы: лава течёт вдоль линии
  vec2 v=(fl.rg*2.-1.);vec2 vv=v*(46.);float r=.42,f1=fract(T*r),f2=fract(T*r+.5),k=abs(f1*2.-1.);
  #define LV(z) (ns((z)*.055)*.6+ns((z)*.13+3.)*.4)
  float la=mix(LV(q-vv*(f1-.5)),LV(q-vv*(f2-.5)+37.),k),ve=max(m.g,smoothstep(.10,.55,textureLod(C,u,2.).g)*.75*ON),vg=textureLod(C,u,3.4).g*.45+textureLod(C,u,5.).g*.9;vec3 lv;float gl;
  {float cr=smoothstep(.36,.60,la);lv=heat(.10+.95*cr);gl=.65+.25*sin(T*1.3);}
  col=mix(col,lv,ve*ON);L+=ON*vg*gl*(1.-man*.55)*vec3(1.,.34,.05);
  // глаза Колосса
  float ey=m.b,eg=textureLod(C,u,3.6).b*.55+textureLod(C,u,5.2).b*1.3,ef=.85+.15*sin(T*2.1);float el=ns(q*.06+vec2(0,-T*.8))*.6+ns(q*.15+vec2(0,-T*1.3))*.4;
  col=mix(col,heat(.55+.65*(el-.25)),ey*ON);L+=ON*(ey*.35+eg*ef)*vec3(1.,.42,.08);
  vec2 d=vec2(0);if(p.y>300.&&p.y<900.&&p.x>740.&&p.x<1010.){
    d=max(stream(p,vec2(847,336),0.,96.),max(stream(p,vec2(932,357),1.,120.),stream(p,vec2(815,329),2.,54.)));}
  float dn=(1.-man);col=mix(col,heat(.62+.38*ns(p*.12-vec2(0,T*3.))),d.x*dn*ON);L+=ON*dn*(d.x*.25+d.y*.55)*vec3(1.,.40,.07);
  // кисть
  if(p.x<430.&&p.y<700.){float hi=smoothstep(3.,-6.,hd(q)),hg=smoothstep(.45,1.,ON)*smoothstep(68.,84.,p.x);
    float f=flame(p);vec3 fc=heat(f*.92-.16);float a=smoothstep(.08,.70,f)*mix(1.,.16,hi)*hg;col=mix(col,fc,a*.86);L+=hg*(bb.b*.20+f*.16*(1.-hi*.7))*vec3(1.,.42,.08);
      float rm=smoothstep(-15.,-2.,hd(q))*hi;L+=hg*rm*.40*(.7+.5*ns(vec2(p.x*.05,p.y*.05+T*3.)))*vec3(1.,.42,.08);
  }
  // искры
  for(float i=0.;i<5.;i++){float c=62.+i*17.,sp=48.+i*21.;vec2 z=vec2(p.x+14.*sin(T*(.7+i*.13)+p.y*.012+i*2.),p.y+T*sp)/c+i*31.7,id=floor(z),f=fract(z)-.5;float h=h2(id+.5);
    if(h<.30){vec2 o=(vec2(h2(id+3.1),h2(id+9.7))-.5)*.7;float r0=(1.+1.7*h2(id+5.))/c,l=length((f-o)*vec2(1.25,.8)),tw=.5+.5*sin(T*(3.+4.*h)+h*40.);
      float a=(1.-smoothstep(r0*.6,r0*1.25,l))*tw*ON*smoothstep(228.,300.,p.y)*smoothstep(1310.,1260.,p.y)*smoothstep(72.,95.,p.x)*smoothstep(1104.,1082.,p.x);col=mix(col,vec3(1.,.55,.14),a);L+=a*.5*vec3(1.,.5,.1)+ON*tw*exp(-l*l/(r0*r0*9.))*.07*vec3(1.,.4,.1);}}
}
#endif
vec3 page(vec2 p){
  vec2 uv=p/S;vec3 a=texture(A,uv).rgb,b=texture(B,uv).rgb,c=texture(C,uv).rgb;
  vec2 d=(a.rg*255.-128.)/255.*40.;float ph=a.b*4.,s;vec3 L=vec3(0);vec2 q=p;
#if K==5
  s=0.;{float fr=smoothstep(70.,130.,p.x)*smoothstep(1106.,1046.,p.x)*smoothstep(226.,300.,p.y)*smoothstep(1330.,1240.,p.y);q-=haze(p)*ON*fr*.75*mix(1.,.45,texture(B,uv).g);}
#elif K==4
  s=wing(T);
#elif K==3
  float g=.8+.2*sin(T*.9)+.15*sin(T*2.3);s=g*(.3+.5*sin(T*4.6-ph*2.3)+.22*sin(T*7.9-ph*4.1+1.));
#else
  s=.75*sin(T*1.7-ph*1.9)+.25*sin(T*2.9-ph*2.7+.7);
#endif
  q-=d*s*ON;
#if K==1
  float lev=6.*sin(T*1.4);vec2 e=(p-vec2(787,420))/vec2(27,50);q.y-=ON*lev*(1.-smoothstep(.85,1.5,length(e)));
#endif
#if K==2
  q-=ON*b.g*vec2(5.*sin(p.y*.09+T*1.1),4.5*sin(p.x*.028+p.y*.05-T*1.7));
#endif
#if K==3
  float cy=fract(T/6.5),t=cy*6.5,jl=(exp(-t*1.5)+.6*exp(-abs(t-3.6)*3.5))*ON;
  vec2 jt=(vec2(ns(vec2(T*17.,1)),ns(vec2(T*19.,9)))-.5)*jl;q-=jt*(b.r*17.+3.);
  q-=ON*b.g*vec2(8.*sin(T*.75+p.y*.013),3.5*sin(T*1.1+p.x*.011));
#endif
  vec3 col=texture(P,q/S,-.6).rgb;
#if K==4
  owl(p,q,d,col,L);
#endif
#if K==5
  dragorn(p,q,col,L);
#endif
#if K==1
  vec2 v=vec2(p.y<375.?10.:0.,34);float f1=fract(T*.55),f2=fract(T*.55+.5);
  vec3 w=mix(texture(P,(p-v*(f1-.5))/S,-.6).rgb,texture(P,(p-v*(f2-.5))/S,-.6).rgb,abs(f1*2.-1.));
  float st=ns(vec2(p.x*.21,p.y*.028-T*3.2))*.65+ns(vec2(p.x*.47,p.y*.05-T*4.6))*.35;
  col=mix(col,w*mix(.82,1.32,smoothstep(.3,.72,st)),b.r*ON);
  col+=ON*.35*exp(-dot((p-vec2(232,500))/vec2(48,16),(p-vec2(232,500))/vec2(48,16)))*fb(vec2(p.x*.05,p.y*.05+T*.8));
#endif
  float sil=smoothstep(.25,.75,b.b);
#if K<4
  col*=mix(vec3(1),vec3(.90,.88,.88),ON);
#endif
#if K==1
  vec2 r=p-vec2(768,493);float l=length(r),pu=.8+.2*sin(T*1.5);vec2 n=r/max(l,1.);
  float ray=smoothstep(.35,.85,ns(n*7.+T*.13)*.6+ns(n*17.-T*.09)*.4);
  L+=(1.-sil)*pu*(c.g*vec3(1.1,.95,.66)+c.b*vec3(.62,.5,.3)+ray*step(190.,l)*exp(-max(l-197.,0.)/120.)*vec3(.7,.58,.36));
  vec2 fp=p+vec2(ns(vec2(p.x*.045,p.y*.035+T*2.4))-.5,.5*ns(vec2(p.x*.07+9.,p.y*.05+T*2.)))*vec2(22,20);
  float fi=texture(C,fp/S).r;L+=fi*(1.1+.5*ns(vec2(T*5.,p.x*.02)))*vec3(1,1.05,1.12)+textureLod(C,uv,4.3).r*.95*vec3(.72,.88,1.1)*(.85+.3*ns(vec2(T*3.,p.x*.01)));
  vec2 sd=p-vec2(787,420.+lev);L+=vec3(.45,.75,1)*.55*exp(-dot(sd,sd)/2600.)*pu;
#endif
#if K==2
  vec2 r=p-vec2(588,426);float l=length(r),pu=.85+.15*sin(T*1.1);vec2 n=r/max(l,1.);
  float ray=smoothstep(.4,.85,ns(n*8.+T*.1)*.6+ns(n*19.-T*.07)*.4);
  L+=(1.-sil)*pu*(c.g*vec3(.9,.7,.4)+c.b*vec3(.62,.44,.2)+ray*step(236.,l)*exp(-max(l-243.,0.)/150.)*vec3(.6,.42,.2));
  float k=fract(T/3.4),y=mix(830.,1330.,smoothstep(0.,.42,k));L+=c.r*(.12+1.2*exp(-pow((p.y-y)/38.,2.)))*vec3(.95,1,1.1);
  L+=star(p-vec2(588,mix(905.,1225.,h2(vec2(floor(T/3.4),3)))),95.)*smoothstep(.0,.1,k-.12)*(1.-smoothstep(.1,.3,k-.12))*vec3(1,1.05,1.15);
  L+=b.g*.35*smoothstep(.62,.9,ns(vec2(p.x*.03-T*.5,p.y*.16+T*.25)))*vec3(1,.95,.8);
#endif
#if K==3
  float bm=c.r*(.95+.35*ns(vec2(3,p.y*.012+T*2.2)))+textureLod(C,uv,4.6).r*1.15*(.85+.2*sin(T*2.1))+textureLod(C,uv,6.).r*.7;L+=bm*vec3(.95,1.02,1.12);
  L+=b.r*exp(-pow((p.x-805.)/70.,2.)-pow((p.y-740.)/130.,2.))*.6*vec3(.9,1,1.15);
  vec2 cu=(p-jt*4.)/S;float re=smoothstep(0.,.34,cy)*1.12,vi=(1.-smoothstep(.8,.98,cy))*ON,od=texture(C,cu).b;
  float cr=texture(C,cu).g*(1.-smoothstep(re-.07,re,od))*vi,cw=textureLod(C,cu,2.6).g*(1.-smoothstep(re-.12,re+.04,od))*vi;
  col=mix(col,vec3(.13,.065,.03),min(cr*1.25+cw*.35,1.));
  float tw=.55+.45*sin(T*2.6)*sin(T*1.1+1.);L+=star(p-vec2(577,288),120.+110.*tw)*(.55+.75*tw)*vec3(1,1.03,1.1);
#endif
  L*=ON;col=1.-(1.-min(col,1.))*exp(-L*1.5);
#if K!=3
  if(MIST>.002){
    vec2 wq=vec2(ns(p*.006+T*.12),ns(p*.006-T*.1+5.));float m;
    float z=smoothstep(20.,330.,p.x+wq.x*160.-80.)*(1.-smoothstep(850.,1160.,p.x+wq.y*160.-80.))*smoothstep(130.,420.,p.y)*(1.-smoothstep(1230.,1330.,p.y));m=z*smoothstep(.36,.86,fb(p*.0042+wq*1.9+vec2(-T*.07,T*.1))+.30*(p.y-300.)/1000.)*(1.-.35*sil)*1.05;
    float wi=smoothstep(.30,.68,fb(p*vec2(.009,.015)+wq*2.6+vec2(-T*.13,T*.17)));m=min(m,1.)*MIST*mix(.34,1.,wi);col=mix(col*mix(vec3(1),vec3(.80,.89,1),MIST*.4),mix(vec3(.33,.62,.92),vec3(.62,.86,1),wi),m*.74);
  }
#endif
  return col;
}
#if K==2
// меч, который проходит сквозь страницу: s — расстояние за остриём, c — поперёк
vec4 blade(float s,float c){
  c+=s*s*.00003;float w=19.*smoothstep(-10.,120.,s+c*2.5);vec4 o=vec4(0);
  if(s>0.&&s<1000.&&abs(c)<w){float hm=c+3.*sin(s*.045)+2.*sin(s*.11);o=vec4(mix(vec3(.66,.70,.76),vec3(1),smoothstep(1.,4.,hm)),1);o.rgb*=mix(.35,1.,smoothstep(0.,3.5,w-abs(c)));}
  float gd=length(vec2((s-1006.)/15.,(c)/62.));if(gd<1.)o=vec4(mix(vec3(.25,.13,.06),vec3(.66,.40,.2),smoothstep(1.,.75,gd)),1);
  if(s>1018.&&s<1330.&&abs(c)<21.){vec2 z=abs(fract(vec2(s/52.,.5))-.5);float dm=step(z.x*52.+abs(c)*1.1,15.);o=vec4(mix(vec3(.17,.09,.06),vec3(.86,.78,.62),dm)*mix(.4,1.,smoothstep(0.,5.,21.-abs(c))),1);}
  return o;}
void main(){
  vec2 p=Z.xy+vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/R*Z.zw;if(p.x<0.||p.y<0.||p.x>S.x||p.y>S.y){O=vec4(0);return;}if(U<0.){O=vec4(page(p),1);return;}
  vec2 ce=vec2(588,800),dr=vec2(0,1),n=vec2(dr.y,-dr.x),o=p-ce;
  float s=dot(o,dr),c=dot(o,n),head=mix(-1050.,2450.,pow(clamp(U/.46,0.,1.),1.15)),k=clamp((U-.34)/.66,0.,1.);vec4 r=vec4(0);
    float j=(fb(p*.011)-.5)*210.+(ns(p*.09)-.5)*26.,ds=abs(c)+j-(k*1000.-110.*(1.-smoothstep(0.,.08,k)))+0.;
    if(k<=0.)ds=1e3;vec3 g=page(p);g*=mix(.12,1.,smoothstep(8.,80.,ds));g+=vec3(1.5,.62,.16)*exp(-abs(ds-9.)/9.)+vec3(.9,.95,1)*exp(-abs(ds)/3.5);
    float a=smoothstep(-3.,3.,ds);r=vec4(min(g,1.)*a,a);r.rgb+=vec3(.9,.38,.1)*.55*exp(min(ds,0.)/38.)*(1.-a)*step(.001,k)*(1.-k);
  float cut=step(s,head)*(1.-smoothstep(.36,.5,U));r.rgb+=vec3(.9,1,1.12)*cut*(1.3*exp(-abs(c)/3.)+.5*exp(-abs(c)/26.));
  vec4 bl=blade(head-s,c);r=mix(r,bl,bl.a);float gl=exp(-dot(vec2(s-head,c)/70.,vec2(s-head,c)/70.));r.rgb+=gl*vec3(.8,.9,1);
  O=clamp(r,0.,1.);
}
#else
void main(){vec2 p=Z.xy+vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/R*Z.zw;if(p.x<0.||p.y<0.||p.x>S.x||p.y>S.y){O=vec4(0);return;}O=vec4(page(p),1);}
#endif
`;
  // files: { p1: [страница, a, b, c], p3: …, p3b: …, p5: [страница, a, b, c, кольца] }
  return function (canvas, files, names) {
    var gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;
    var K = { p1: 1, p3: 2, p3b: 3, p5: 4, p7: 5 }, set = {}, lost = false, WHOLE = [0, 0, 1176, 1600];
    canvas.addEventListener('webglcontextlost', function () { lost = true; });
    var quick = gl.getExtension('KHR_parallel_shader_compile'); // собирать программы, не подвешивая страницу
    names.forEach(function (name) {
      var pr = gl.createProgram();
      [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0,1);}'], [gl.FRAGMENT_SHADER, HEAD + '#define K ' + K[name] + BODY]].forEach(function (x) {
        var s = gl.createShader(x[0]); gl.shaderSource(s, x[1]); gl.compileShader(s); gl.attachShader(pr, s);
      });
      gl.linkProgram(pr);
      set[name] = { pr: pr, u: {}, tx: [] };
    });
    function built(o) {
      return new Promise(function (ok, no) {
        (function look() {
          if (lost) return no(new Error('WebGL'));
          if (quick && !gl.getProgramParameter(o.pr, quick.COMPLETION_STATUS_KHR)) return setTimeout(look, 40);
          if (!gl.getProgramParameter(o.pr, gl.LINK_STATUS)) return no(new Error(gl.getProgramInfoLog(o.pr) || 'WebGL'));
          gl.useProgram(o.pr);
          ['R', 'T', 'ON', 'MIST', 'U', 'Z', 'SPIN'].forEach(function (n) { o.u[n] = gl.getUniformLocation(o.pr, n); });
          'PABCD'.split('').forEach(function (n, i) { gl.uniform1i(gl.getUniformLocation(o.pr, n), i); });
          ok();
        })();
      });
    }
    function texture(o, src, i) {
      var im = new Image(); im.src = src;
      return im.decode().then(function () {
        var t = o.tx[i] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      });
    }
    function pass(name, s, on, cut, W, H, area) {
      var o = set[name]; gl.useProgram(o.pr);
      o.tx.forEach(function (t, i) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(o.u.R, W, H); gl.uniform1f(o.u.T, s.t); gl.uniform1f(o.u.ON, on); gl.uniform1f(o.u.MIST, s.mist); gl.uniform1f(o.u.U, cut); gl.uniform4fv(o.u.Z, area); gl.uniform1f(o.u.SPIN, s.spin || 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return {
      ready: Promise.all(names.map(function (n) { return Promise.all([built(set[n])].concat(files[n].map(function (f, i) { return texture(set[n], f, i); }))); })),
      lost: function () { return lost; },
      // s: t — секунды, on — сила оживания 0…1, mist — дымка 0…1, cut — удар мечом (меньше 0 — ещё не было, 1 — закончен), spin — поворот колец за совой.
      // W, H, area — нарисовать в левом нижнем углу холста только кусок страницы, для лупы.
      draw: function (page, s, W, H, area) {
        W = W || canvas.width; H = H || canvas.height; area = area || WHOLE;
        gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        if (page === 'p1' || page === 'p5' || page === 'p7') return pass(page, s, s.on, -1, W, H, area);
        if (s.cut >= 0) pass('p3b', s, 1, -1, W, H, area);
        if (s.cut < 1) pass('p3', s, s.on, s.cut, W, H, area);
      }
    };
  };
})();
