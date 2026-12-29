/** Shaders for Neon: glass tubes drawn as short round pieces, their light spread over a wall, and a wet street below. */
const HASH = `
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p,float P){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 j=mod(i+1.,P); i=mod(i,P); return mix(mix(h1(i),h1(vec2(j.x,i.y)),f.x),mix(h1(vec2(i.x,j.y)),h1(j),f.x),f.y); }
float fbm(vec2 p,float P){ float a=0.,w=.5; for(int i=0;i<5;i++){ a+=vn(p+float(i)*17.,P)*w; p*=2.; P*=2.; w*=.5; } return a/.97; }`;

/** One piece of tube, wire or metal: a capsule. Positions are px from the middle of the sign. */
export const PIECE_V = `#version 300 es
layout(location=0) in vec2 q; layout(location=1) in vec4 ab; layout(location=2) in vec4 m; layout(location=3) in vec4 c;
uniform vec4 uS; uniform vec4 uR; uniform vec4 uG; uniform vec4 uL[128];
out vec2 v; flat out float h; flat out float r; out float s; flat out vec4 L; flat out vec4 col; flat out vec2 dir; out vec2 scr;
void main(){
  vec2 a=ab.xy*uR.z,b=ab.zw*uR.z,d=b-a; float l=length(d); d=l>.001?d/l:vec2(1,0); h=l*.5; r=max(m.x*uR.z,uG.z);
  L=uL[int(m.y+.5)]; L.x*=min(1.,m.x*uR.z/uG.z+.0); col=c; float g=r*uG.x+uG.y; vec2 k=(q*2.-1.)*vec2(h+g,g); v=k; s=mix(m.z,m.w,h>.001?clamp(k.x/(2.*h)+.5,0.,1.):.5);
  vec2 p=(a+b)*.5+d*k.x+vec2(-d.y,d.x)*k.y; dir=vec2(d.x*uR.x-d.y*uR.y,d.x*uR.y+d.y*uR.x); p=vec2(p.x*uR.x-p.y*uR.y,p.x*uR.y+p.y*uR.x)+uS.zw; scr=p*uS.xy*.5; gl_Position=vec4(scr.x*2.-1.,1.-scr.y*2.,0,1); }`;

/** What the tubes give off, small: this is spread into the light on the wall. */
export const EMIT_F = `#version 300 es
precision highp float; in vec2 v; flat in float h; flat in float r; in float s; flat in vec4 L; flat in vec4 col; flat in vec2 dir; in vec2 scr; out vec4 o;
void main(){ float d=length(vec2(max(abs(v.x)-h,0.),v.y))/r; float on=L.w*smoothstep(L.y,L.y-.06,s), a=on*smoothstep(1.5,.4,d); if(a<.002) discard; o=vec4(mix(col.rgb,vec3(1),.12*L.z)*a,a); }`;

/** Glass and gas. The nearest piece wins (depth is the distance to its middle), so a bend is one seamless tube; the wall behind comes from uW. */
export const TUBE_F = `#version 300 es
precision highp float; in vec2 v; flat in float h; flat in float r; in float s; flat in vec4 L; flat in vec4 col; flat in vec2 dir; in vec2 scr; uniform sampler2D uN; uniform sampler2D uA; uniform sampler2D uW; uniform vec4 uK; uniform vec4 uG; out vec4 o;
void main(){
  vec2 c=vec2(sign(v.x)*max(abs(v.x)-h,0.),v.y); float x=length(c)/r; if(x>uG.x) discard; gl_FragDepth=x/uG.x; vec2 uv=vec2(scr.x,1.-scr.y); vec4 back=texture(uW,uv); float on=L.x*smoothstep(L.y,L.y-.03,s), hot=clamp(on,0.,2.), body=smoothstep(1.+.6/r,1.-.6/r,x); vec3 g=col.rgb;
  // Colour spilling just outside the glass.
  float f=smoothstep(uG.x,1.,x); vec3 near=texture(uN,uv).rgb, base=back.rgb+(1.-back.rgb)*min(texture(uA,uv).rgb*.42*f*f,vec3(1)); if(body<.004){ o=vec4(base,max(back.a,max(base.r,max(base.g,base.b))*.9)); return; }
  vec3 cc=vec3(0); float X=min(x,1.);
  // Dark glass: milky inside, bright at the rims where it bends the light, with a long highlight that slides as the tablet tilts.
  if(hot<1.2){ vec2 w=vec2(c.x*dir.x-c.y*dir.y,c.x*dir.y+c.y*dir.x)/r; float z=sqrt(max(0.,1.-X*X)), fr=pow(1.-z,2.5); vec3 n=vec3(w,z); float sp=pow(max(dot(n,normalize(vec3(uK.xy*.62,.78))),0.),46.), s2=pow(max(dot(n,normalize(vec3(-uK.xy*.8,.6))),0.),18.), df=.45+.55*max(dot(n,normalize(vec3(uK.xy,.7))),0.);
    vec3 milk=mix(vec3(.5),g,.72); cc=back.rgb*.4+milk*.42*df+near*(milk*.3+.5*fr)+vec3(.05,.055,.065)*fr+sp*(vec3(.34,.36,.4)+near*.8)+s2*(milk*.05+near*.3); cc*=1.-.6*min(hot,1.); }
  // Lit gas: white at the heart, colour towards the glass.
  float core=exp(-X*X*mix(5.2,1.35,clamp(L.z*.75+on*.25,0.,1.))), fill=smoothstep(1.02,.7,x); vec3 lit=mix(g*(.35+.75*hot),mix(g,vec3(1),.93),core*smoothstep(.25,.95,hot))*fill+g*hot*smoothstep(1.03,.9,x)*.45; cc=min(max(cc,lit*smoothstep(0.,.25,hot)),vec3(1)); cc=mix(base,cc,body); o=vec4(cc,max(max(back.a,body*.8),max(cc.r,max(cc.g,cc.b))*.9)); }`;

/** Clamps, end caps and cable: ordinary blending. */
export const METAL_F = `#version 300 es
precision mediump float; in highp vec2 v; flat in highp float h; flat in highp float r; flat in vec4 L; flat in vec4 col; flat in vec2 dir; in vec2 scr; uniform sampler2D uN; uniform vec4 uK; out vec4 o;
void main(){
  highp vec2 c=vec2(sign(v.x)*max(abs(v.x)-h,0.),v.y); highp float x=length(c)/r; float a=smoothstep(1.+.5/r,1.-.5/r,x); if(a<.01) discard; vec3 n=texture(uN,vec2(scr.x,1.-scr.y)).rgb; vec2 w=vec2(c.x*dir.x-c.y*dir.y,c.x*dir.y+c.y*dir.x)/r; float t=smoothstep(.55,.0,abs(dot(w,uK.xy)-.4));
  vec3 k; if(col.a<1.5){ a*=.8; k=vec3(.055,.06,.07)+n*(.5+.6*t)+t*.1*uK.z+col.rgb*L.x*.12; } else if(col.a<2.5){ k=vec3(.012,.012,.015)+n*(.08+.5*t)+t*.022*uK.z; } else { k=vec3(.02,.02,.024)+n*(.12+.6*t)+t*.09*uK.z; }
  o=vec4(k*a,a); }`;

export const DOWN_F = `#version 300 es
precision mediump float; in highp vec2 v; uniform sampler2D uN; uniform highp vec2 uE; out vec4 o; void main(){ o=.25*(texture(uN,v+uE*vec2(-1,-1))+texture(uN,v+uE*vec2(1,-1))+texture(uN,v+uE*vec2(-1,1))+texture(uN,v+uE*vec2(1,1))); }`;
/** This size plus the next smaller one, widened. */
export const UP_F = `#version 300 es
precision mediump float; in highp vec2 v; uniform sampler2D uN; uniform sampler2D uF; uniform highp vec2 uE; uniform vec2 uM; out vec4 o;
void main(){ vec4 a=texture(uF,v)*4.; a+=2.*(texture(uF,v+vec2(uE.x,0))+texture(uF,v-vec2(uE.x,0))+texture(uF,v+vec2(0,uE.y))+texture(uF,v-vec2(0,uE.y))); a+=texture(uF,v+uE)+texture(uF,v-uE)+texture(uF,v+vec2(uE.x,-uE.y))+texture(uF,v+vec2(-uE.x,uE.y)); o=texture(uN,v)*uM.x+a*uM.y/16.; }`;

/** Painted once per context, tileable. kind 0 brick, 1 raw concrete, 2 glazed tiles. xy = slope, z = how light it is, w = shine. */
export const WALLTEX_F = `#version 300 es
precision highp float; in vec2 v; uniform float uKind; out vec4 o; ${HASH}
vec4 bk(vec2 p){ vec2 g=p*vec2(8.,20.); float row=floor(g.y); g.x+=mod(row,2.)*.5+(h1(vec2(row,3.))-.5)*.06; vec2 id=vec2(mod(floor(g.x),8.),row), f=fract(g); vec2 e=min(f,1.-f)*vec2(1.,.40); float wob=(fbm(p*24.,24.)-.5)*.045; float d=min(e.x,e.y)+wob; float up=smoothstep(.022,.06,d); float rnd=h1(id+7.); float rough=fbm(p*40.,40.); return vec4(up*(.8+.25*rnd)+rough*.42*up+fbm(p*64.,64.)*.16, mix(.34+.1*rough,.52+.4*rnd*rnd+.3*(rough-.5),up), .08*up, up); }
vec4 cc(vec2 p){ float a=fbm(p*5.,5.), b=fbm(p*48.,48.); vec2 g=fract(p*vec2(3.,2.)); float seam=min(min(g.x,1.-g.x)/3.,min(g.y,1.-g.y)/2.); vec2 hh=vec2(h1(mod(floor(p*vec2(3.,2.)),vec2(3.,2.))+2.),0.); float s=smoothstep(.0012,.004,seam); vec2 t=abs(g-.5)-vec2(.36,.34); float hole=smoothstep(.012,.022,length(t*vec2(1.,1.5)/1.5)); float pit=smoothstep(.16,.24,fbm(p*30.+9.,30.)); hole=mix(1.,hole,step(.4,hh.x)); float board=vn(vec2(p.x*42.,p.y*2.),42.); return vec4(a*.7+b*.28+pit*.22+s*.6+hole*.7+board*.12,(.4+.42*a+.16*(b-.5))*(.55+.45*s)*(.45+.55*hole)*(.8+.2*pit),.05,s); }
vec4 tl(vec2 p){ vec2 g=p*vec2(10.,20.); float row=floor(g.y); g.x+=mod(row,2.)*.5; vec2 id=vec2(mod(floor(g.x),10.),row),f=fract(g); vec2 e=min(f,1.-f)*vec2(1.,.5); float up=smoothstep(.012,.05,min(e.x,e.y)); vec2 t=vec2(h1(id),h1(id+9.))-.5; return vec4(up*1.1+dot(f-.5,t)*.9*up+(fbm(p*8.,8.)-.5)*.35,mix(.2,.62+.16*h1(id+4.),up),.55*up,up); }
vec4 H(vec2 p){ return uKind<.5?bk(p):uKind<1.5?cc(p):tl(p); }
void main(){ float e=1./1024.; vec4 a=H(v); float x=H(v+vec2(e,0)).x-a.x, y=H(v+vec2(0,e)).x-a.x; o=vec4(clamp(vec2(x,y)*2.6+.5,0.,1.),a.yz); }`;
export const NOISE_F = `#version 300 es
precision highp float; in vec2 v; out vec4 o; ${HASH} void main(){ o=vec4(fbm(v*6.,6.),fbm(v*9.+3.,9.),fbm(v*28.+5.,28.),h1(floor(v*256.))); }`;

/** Folds the spread light once, small, for the wall: how much falls where (square root, for even steps in the dark) … */
export const POOL_F = `#version 300 es
precision mediump float; in highp vec2 v; uniform sampler2D uN; uniform sampler2D uF; out vec4 o; void main(){ vec3 c=texture(uN,v).rgb*.42+texture(uF,v).rgb*1.12; o=vec4(sqrt(c*.25),1); }`;
/** … and which way it comes from. */
export const LEAN_F = `#version 300 es
precision highp float; in vec2 v; uniform sampler2D uF; uniform vec2 uE; out vec4 o; float lu(vec3 c){ return dot(c,vec3(.35,.45,.2)); }
void main(){ float f=lu(texture(uF,v).rgb); vec2 g=vec2(lu(texture(uF,v+vec2(uE.x,0)).rgb)-lu(texture(uF,v-vec2(uE.x,0)).rgb),lu(texture(uF,v-vec2(0,uE.y)).rgb)-lu(texture(uF,v+vec2(0,uE.y)).rgb))*.5/(f+.004); o=vec4(clamp(-g*1.1,-1.,1.)*.5+.5,min(1.,f*4.),1); }`;
/** Light from the sign on the wall. Black (and see-through) where none falls. */
export const WALL_F = `#version 300 es
precision mediump float; in highp vec2 v; uniform sampler2D uN; uniform sampler2D uF; uniform sampler2D uW; uniform highp vec4 uP; uniform highp vec4 uC; uniform vec4 uK; out vec4 o;
void main(){
  highp vec2 px=v*uP.xy; vec2 l=vec2(v.x,1.-v.y)+uC.zw; vec4 w=texture(uW,(px+uC.xy)*uP.z); vec3 L=texture(uN,l).rgb; L*=L*4.; vec3 g=texture(uF,l).rgb;
  float s=dot(w.xy*2.-1.,(g.xy*2.-1.)*2.-vec2(0.,.12)); vec3 c=L*(w.z*max(.12,.82+s*2.1)+w.w*max(0.,s)*1.6); c*=uK.x; c=1.-exp(-c*1.3); c+=L*uK.y; c*=smoothstep(uP.w+.004,uP.w-.012,v.y); o=vec4(c,min(.86,max(c.r,max(c.g,c.b))*1.15)); }`;

/** Wet asphalt: the sign upside down, smeared towards you, sharp in the puddles. */
export const STREET_F = `#version 300 es
precision highp float; in vec2 v; uniform sampler2D uA; uniform sampler2D uN; uniform sampler2D uF; uniform sampler2D uZ; uniform vec4 uP; uniform vec4 uC; uniform vec4 uK; out vec4 o;
void main(){
  float d=(v.y-uP.w)/(1.-uP.w), asp=uP.x/uP.y, z=1./(d*1.5+.32); vec2 g=vec2((v.x-.5)*asp*z*.9+uC.x*uP.z*.5,z*1.1); vec4 a=texture(uZ,g*.42),b=texture(uZ,g*2.1+.3); float wet=smoothstep(.42,.58,a.x+(a.z-.5)*.2);
  vec2 rp=texture(uZ,g*1.4+vec2(uK.w*.013,uK.w*.021)).xy-.5, j=vec2(b.z,b.x)-.5; float rough=mix(1.,.16,wet);
  // Where the mirrored ray meets the sign.
  float y=uP.w-(v.y-uP.w)*uK.z; vec2 q=vec2(v.x,1.-y)+uC.zw+vec2(rp.x*.012+j.x*.03*rough,rp.y*.05*(.4+d)+j.y*.12*rough);
  vec3 sharp=(texture(uA,q).rgb*2.+texture(uA,q+vec2(0,.026)).rgb+texture(uA,q-vec2(0,.026)).rgb)*.25, near=texture(uN,q+vec2(0,.02)).rgb, far=texture(uF,vec2(v.x,1.-uP.w+.12*d)).rgb;
  float gr=mix(.55,1.,smoothstep(.35,.75,b.z)); vec3 c=sharp*wet*.8+near*mix(.5*gr,.66,wet)+far*(.10+.12*gr)*(1.-wet*.6);
  c*=smoothstep(.0,.045,d); c+=far*smoothstep(.05,.0,abs(d-.02))*.3; c*=mix(1.,.3,d*d)*uK.x; c=1.-exp(-c*1.15); o=vec4(c,min(.9,max(c.r,max(c.g,c.b))*1.15)); }`;
/** Wall and street are drawn at half size, a little out of focus behind the glass; a grain finer than one step hides the bands. */
export const BACK_F = `#version 300 es
precision mediump float; in highp vec2 v; uniform sampler2D uN; uniform highp vec4 uP; out vec4 o; void main(){ vec4 c=texture(uN,vec2(v.x,1.-v.y)); highp float n=fract(52.9829189*fract(dot(v*uP.xy,vec2(.06711056,.00583715)))); o=c+(n-.5)*.0045*step(.004,c.a); }`;
