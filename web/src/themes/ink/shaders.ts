/** Shaders for Ink: the eddies every word unfolds through, the words themselves, ripples, and the drifting dye. */

/** Tileable eddies: xy and zw are two unrelated currents without sources or drains. */
export const EDDY_F = `#version 300 es
precision highp float; in vec2 v; uniform float uPack; out vec4 o;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p,float P){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); vec2 j=mod(i+1.,P); i=mod(i,P); return mix(mix(h1(i),h1(vec2(j.x,i.y)),f.x),mix(h1(vec2(i.x,j.y)),h1(j),f.x),f.y); }
float a(vec2 p){ return vn(p*4.,4.)+vn(p*7.+5.3,7.)*.4+vn(p*15.+9.1,15.)*.09; } float b(vec2 p){ return vn(p*5.+31.7,5.)+vn(p*9.+11.2,9.)*.4+vn(p*19.+3.4,19.)*.09; }
void main(){ float e=1./512.; vec4 c=vec4(a(v+vec2(0,e))-a(v-vec2(0,e)),a(v-vec2(e,0))-a(v+vec2(e,0)),b(v+vec2(0,e))-b(v-vec2(0,e)),b(v-vec2(e,0))-b(v+vec2(e,0)))*32.; o=uPack>.5?clamp(c*.33+.5,0.,1.):c; }`;

/** A word on a sheet with wide margins. `p` is in em from the left end of the baseline, y down; `m` = where its fold map lies. */
export const WORD_V = `#version 300 es
layout(location=0) in vec2 q; uniform vec4 uR; uniform vec4 uP; uniform vec2 uS; uniform vec4 uA; out vec2 p; out vec2 scr; out vec2 m; void main(){ p=mix(uR.xy,uR.zw,q); vec2 s=(uP.xy+p*uP.z)*uS; scr=s; m=mix(uA.xy,uA.zw,q); gl_Position=vec4(s.x*2.-1.,1.-s.y*2.,0,1); }`;
/** The same rectangle, small, in the sheet of fold maps. */
export const FOLD_V = `#version 300 es
layout(location=0) in vec2 q; uniform vec4 uR; uniform vec4 uA; out vec2 p; void main(){ p=mix(uR.xy,uR.zw,q); gl_Position=vec4(mix(uA.xy,uA.zw,q)*2.-1.,0,1); }`;
/** Where each bit of ink belongs, worked out by following the water back in time: xy = the way home, z = distance to the edge of the spreading drops (negative inside). Coarse is enough, it is smooth. */
export const FOLD_F = `#version 300 es
precision highp float; in vec2 p; uniform sampler2D uN; uniform vec4 uW; uniform vec4 uQ[3]; uniform vec4 uG; uniform float uPack; out vec4 o;
vec4 eddy(vec2 x){ vec4 c=texture(uN,x); return uPack>.5?(c-.5)*3.:c; }
void main(){ vec2 x=p-uG.xy,h=x; float s=uW.x/6.; for(int i=0;i<6;i++){ vec2 u=eddy(h*uW.y+uW.zw).xy+eddy(h*uW.y*1.9+uW.wz+.37).zw*.4; h-=u*s; }
  float d=9.; vec2 e=mix(x,h,.6); for(int i=0;i<3;i++) if(uQ[i].z>0.) d=min(d,length((e-uQ[i].xy)*vec2(1.,.82))-uQ[i].z); d+=eddy(x*.9+uW.wz).x*.1; o=uPack>.5?vec4((h-x)*.25+.5,clamp(d*.25+.5,0.,1.),1):vec4(h-x,d,1); }`;

const HEAD = `
precision highp float; in vec2 p; in vec2 scr; in vec2 m; uniform sampler2D uM; uniform sampler2D uN; uniform sampler2D uD; uniform sampler2D uX; uniform vec4 uT; uniform vec4 uW; uniform vec4 uF; uniform vec4 uG; uniform float uPack; uniform float uL; out vec4 o;
vec4 eddy(vec2 x){ vec4 c=texture(uN,x); return uPack>.5?(c-.5)*3.:c; }
vec3 fold(){ vec3 f=texture(uX,m).xyz; return uPack>.5?(f-.5)*4.:f; }
/** Blur levels are meant for letters of ordinary size on the page; uL corrects for the real one. */
float ink(vec2 x,float l){ return textureLod(uM,x*uT.xy+uT.zw,l>.01?max(0.,l+uL):0.).r; }`;
/** uF: blur level, strength, softness of the edge (0 = all there), glow of the edge. uG: drift x/y, how far the pigments part, halo. */
export const WORD_F = `#version 300 es${HEAD}
uniform vec3 c0; uniform vec3 c1; uniform vec3 c2; uniform vec4 uH;
void main(){
  vec2 x=p-uG.xy, h=x, w=vec2(0); float cover=1., rim=0.;
  if(uW.x>.0005||uF.z>0.){ vec3 f=fold(); w=f.xy; if(uF.z>0.){ cover=smoothstep(uF.z,-uF.z,f.z); rim=exp(-f.z*f.z/(uF.z*uF.z*.5))*uF.w; if(cover<.003) discard; } }
  if(uH.x>0.){ vec2 sh=texture(uD,vec2(scr.x,1.-scr.y)).xy*uH.x; x-=vec2(sh.x,-sh.y); } h=x+w;
  // Three veils of pigment that travel at slightly different speeds; laid over each other they make the full colour. Most of the rectangle is empty water.
  vec2 v=w*uG.z, q=vec2(uH.y,uH.z); float far=ink(h+v*1.6,4.7); if(far<.002&&(uW.x<.0005||ink(h-v*.6,5.6)<.0025)) discard;
  float l=uF.x, a=ink(h,l), b=ink(h+v+q,l+.3), c=ink(h-v*.8-q,l+.3), wide=ink(h+v*.5,3.4);
  vec4 g=eddy(x*.38+uW.zw*.5);
  // Ink thins where the water stretches it, gathers along its edges and is never quite even.
  float thin=uW.x>.0005?1./(1.+.35*max(0.,length(vec4(dFdx(h),dFdy(h)))/length(vec4(dFdx(x),dFdy(x))+1e-6)-1.)):1., pool=clamp(1.18-wide*.44+g.y*.08,.5,1.15), hue=clamp(.5+g.x*.48,0.,1.);
  vec3 k=(c0*a+mix(c1,c2,hue*.5)*1.15*b+mix(c2,c1,hue*.5)*1.15*c)*cover*thin*pool; k+=(c1*b+c2*c)*rim*1.2;
  // A breath of colour in the water around the strokes, uneven like wet paper.
  vec3 halo=(c1*wide*.55+c2*far*.8)*clamp(g.z*.6+.55,.08,1.5)*uG.w*cover; k=(k+halo*(1.-a*.85))*uF.y; k=min(k,vec3(1)); o=vec4(k,min(1.,max(k.r,max(k.g,k.b))*.94)); }`;
/** The same ink, small and soft, soaking into the dye. */
export const SOAK_F = `#version 300 es${HEAD}
uniform vec3 c1; uniform vec3 c2; void main(){ vec2 h=p-uG.xy; float cover=1.; if(uW.x>.0005||uF.z>0.){ vec3 f=fold(); h+=f.xy; if(uF.z>0.) cover=smoothstep(uF.z,-uF.z,f.z); } float a=ink(h,uF.x)*cover; if(a<.004) discard; o=vec4(mix(c1,c2,clamp(.5+eddy(p*.4+uW.zw).x*.5,0.,1.))*a*uF.y,0); }`;

/** A whole settled line coming apart at once. uM = that line as it stood, uX = its fold map. uK: how far gone 0..1, strength, blur, pigment spread. uG: drift in stage units, letter size in stage units */
export const PART_F = `#version 300 es
precision highp float; in vec2 v; uniform sampler2D uM; uniform sampler2D uX; uniform vec4 uK; uniform vec4 uG; uniform vec3 c1; uniform vec3 c2; uniform float uPack; uniform float uSoak; out vec4 o;
void main(){ vec2 y=vec2(v.x,1.-v.y),f=texture(uX,y).xy; if(uPack>.5) f=(f-.5)*4.; vec2 w=vec2(f.x,-f.y)*uG.zw, h=y-uG.xy+w, d=w*uK.w; float l=max(0.,uK.z-1.); if(textureLod(uM,h,4.5).a<.002){ o=vec4(0); return; } vec4 b=textureLod(uM,h+d,l+.3),c=textureLod(uM,h-d*.8,l+.3);
  if(uSoak>0.){ o=vec4((c1*b.a+c2*c.a)*uSoak,0); return; } vec4 a=textureLod(uM,h,l); if(max(a.a,max(b.a,c.a))<.004){ o=vec4(0); return; }
  float thin=1./(1.+.3*max(0.,length(vec4(dFdx(h),dFdy(h)))/length(vec4(dFdx(y),dFdy(y))+1e-6)-1.)), go=pow(1.-uK.x,4.); vec3 k=(a.rgb*(go+.3*(1.-go))+(c1*b.a+c2*c.a)*(1.-go))*thin*uK.y; o=vec4(k,min(1.,max(k.r,max(k.g,k.b))*.94)); }`;

/** Rings where a drop has met the water. */
export const RING_V = `#version 300 es
layout(location=0) in vec2 q; uniform vec4 uP; uniform vec2 uS; out vec2 v; void main(){ v=q*2.-1.; vec2 s=(uP.xy+v*uP.zw)*uS; gl_Position=vec4(s.x*2.-1.,1.-s.y*2.,0,1); }`;
export const RING_F = `#version 300 es
precision highp float; in vec2 v; uniform vec4 uK; uniform vec3 c0; uniform vec3 c1; out vec4 o;
void main(){ float r=length(v), w=uK.y; float a=exp(-pow((r-uK.x)/w,2.))+.45*exp(-pow((r-uK.x*.62)/w,2.)); a*=(.35+.65*smoothstep(-.9,.7,-v.y+v.x*.4))*uK.z; float d=exp(-r*r/(uK.w*uK.w))*step(.0001,uK.w); vec3 k=mix(c0,c1,smoothstep(-.7,.7,v.x))*a+c0*d*.9; k*=smoothstep(1.,.9,r); o=vec4(k,max(k.r,max(k.g,k.b))*.6); }`;

/** The dye, lit from one side so that its folds show; drawn at half size, with the words that are still on the move over it. uK: light direction, strength. uH: shift */
export const DYE_F = `#version 300 es
precision highp float; in vec2 v; uniform sampler2D uX; uniform vec4 uK; uniform vec4 uH; out vec4 o;
void main(){ vec2 q=v+uH.zw; vec3 c=texture(uX,q).rgb; float m=max(c.r,max(c.g,c.b)); if(m<.0015){ o=vec4(0); return; } vec3 e=texture(uX,q+uK.xy).rgb; float n=max(e.r,max(e.g,e.b)), s=clamp((m-n)*3.2/(m+.05),-1.,1.); c*=uK.z*(1.+.75*s); c=1.-exp(-c*1.6); o=vec4(c,max(c.r,max(c.g,c.b))*.8); }`;
/** All of that on the page, and over it the words that have come to rest. uK: brightness of those, push scale x/y */
export const PAGE_F = `#version 300 es
precision mediump float; in highp vec2 v; uniform sampler2D uX; uniform sampler2D uM; uniform sampler2D uD; uniform highp vec4 uK; out vec4 o;
void main(){ highp vec2 u=vec2(v.x,1.-v.y); vec4 b=texture(uX,u); highp float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); b.rgb=max(b.rgb+(n-.5)*.004*step(.003,b.a),0.); if(uK.x>0.){ highp vec2 d=uK.y>0.?texture(uD,u).xy*uK.yz:vec2(0); vec4 r=texture(uM,u-d); r.rgb=min(r.rgb*uK.x,vec3(1)); b=r+b*(1.-r.a); } o=b; }`;
