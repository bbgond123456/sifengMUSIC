import * as T from 'three'
import {weight,sections,lastBeatIndex} from './rhythm/score.js'

// Sample the plate in screen space before rendering the actual staircase.
// All coordinates below are relative to stage0.webp, measured from top left.
export async function concertStage(scene,image,light=false,reel){
 await image.decode()
 // Four beats of the giant DJ behind the last climb, 47 frames on one sheet of
 // 8 by 6. A sheet needs no video decoder, and the beat picks the frame.
 const film=new T.Texture(reel);await reel.decode()
 film.flipY=false;film.generateMipmaps=false;film.minFilter=film.magFilter=T.LinearFilter;film.needsUpdate=true
 const plate=new T.Texture(image)
 plate.needsUpdate=true
 const uniforms={
  look:{value:new T.Vector4()},act:{value:0},shift:{value:1},climb:{value:0},dim:{value:1},plate:{value:plate},film:{value:film},beat:{value:0},drive:{value:0},gain:{value:0},
  rush:{value:0},charge:{value:0},zoom:{value:1},offset:{value:new T.Vector2()}
 }
 const mat=new T.ShaderMaterial({
  uniforms,depthWrite:false,depthTest:false,
  vertexShader:`
   varying vec2 screenUV;
   void main(){
    screenUV=vec2(uv.x,1.-uv.y);
    gl_Position=vec4(position.xy,1.,1.);
   }`,
  fragmentShader:`
   varying vec2 screenUV;
   uniform sampler2D plate,film;
   uniform vec2 offset;
   uniform vec4 look; // night, neon, sunrise, daylight
   uniform float dim,beat,drive,gain,rush,charge,zoom;
   const vec2 aspect=vec2(.5625,1.);
   uniform int act;
   uniform float shift,climb;
   float bell(float x){return exp(-x*x);}
   float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
   }
   float fbm(vec2 p){return .54*noise(p)+.28*noise(p*2.1+3.7)+.18*noise(p*4.3+9.1);}
   // A place of its own for every act, grown from noise and the beat. Light is
   // added behind the stage; nothing here is an image.
   vec3 place(int id,vec2 uv){
    vec2 v=(uv-vec2(.5,.3))*aspect;
    float r=length(v),a=atan(v.y,v.x),kick=drive;
    if(id==0){
     // Inside the ear: soft folds of the canal, pulled inwards.
     float w=r+.055*fbm(vec2(a*1.6,r*5.-beat*.12));
     float fold=pow(.5+.5*sin(w*58.-beat*1.5708),7.);
     return vec3(1.,.52,.16)*fold*(.24+.5*kick)*smoothstep(.05,.22,r);
    }
    if(id==1){
     // Theatre: drapes breathe, a chase of bulbs runs round the frame.
     float drape=sin(uv.x*46.+2.4*sin(uv.y*4.2+beat*.7854));
     vec3 c=vec3(.72,.07,.05)*pow(.5+.5*drape,3.)*smoothstep(.08,.42,abs(uv.x-.5))*(.72+.5*kick);
     vec2 e=min(uv,1.-uv)*vec2(.5625,1.);float side=min(e.x,e.y);
     float along=(e.x<e.y?uv.y:uv.x*.5625)*26.;
     float bulb=bell((side-.034)*62.)*bell((fract(along)-.5)*3.6);
     return c+vec3(1.,.76,.3)*bulb*(.25+1.2*step(.66,fract((floor(along)-floor(beat*4.))/3.)));
    }
    if(id==2){
     // Neon city: a grid rushes past above and below the horizon.
     float h=uv.y-.33,z=.085/max(abs(h),.006);
     vec2 g=vec2((uv.x-.5)*z*7.,z*3.2+beat*(h>0.?1.:.5));
     vec2 q=abs(fract(g)-.5);
     float px=.03+.012*z;
     float line=smoothstep(.5-px,.5,q.x)+smoothstep(.5-px,.5,q.y);
     vec3 c=mix(vec3(.15,.75,1.),vec3(1.,.16,.72),step(0.,h))*line*smoothstep(.02,.3,abs(h))*(.34+.5*kick);
     // The skyline is an equalizer.
     float col=floor(uv.x*22.),top=.05+.17*hash(vec2(col,floor(beat*2.)))*(.55+kick)*smoothstep(.1,.42,abs(uv.x-.5));
     float tower=step(0.,.33-uv.y)*step(.33-uv.y,top)*step(.16,fract(uv.x*22.))*step(.25,fract(uv.y*70.));
     return c+vec3(.9,.3,1.)*tower*.62;
    }
    if(id==3){
     // Under water: caustics drift, bubbles climb.
     vec2 q=uv*vec2(4.2,7.)+vec2(0.,beat*.05);
     q+=.9*vec2(noise(q+beat*.13),noise(q+7.-beat*.11));
     float c1=1.-abs(2.*noise(q*1.5)-1.),c2=1.-abs(2.*noise(q*1.5+4.+beat*.1)-1.);
     float net=pow(c1*c2,5.);
     vec2 b=vec2(uv.x*7.,uv.y*9.+beat*.42);vec2 id2=floor(b),f=fract(b)-.5;
     float k=hash(id2),d=length(f-vec2(.25*sin(beat*.8+k*9.),.0))*1.;
     float bubble=step(.72,k)*(bell((d-.17*k)*34.)+.5*bell((length(f-vec2(-.05,.06)))*26.));
     return vec3(.16,.62,1.)*net*1.15+vec3(.6,.9,1.)*bubble*.5;
    }
    if(id==4){
     // The well: a spiral that tightens and spins up over the whole act.
     float s=a/6.2832*5.+log(r+.03)*(1.6+2.2*climb)-beat*(.18+.42*climb);
     float arm=pow(.5+.5*sin(6.2832*s),4.),fine=pow(.5+.5*sin(6.2832*(s*3.+noise(v*9.))),9.);
     vec3 c=mix(vec3(.12,.5,1.),vec3(.95,.18,.85),climb);
     return c*(arm*.42+fine*.4)*(.45+.7*climb+.7*kick)*smoothstep(.03,.24,r);
    }
    if(id==5){
     // Dawn: we rise through a sea of cloud.
     vec2 q=vec2(uv.x*3.1,uv.y*4.6-beat*.34);
     float c=fbm(q+vec2(.5*noise(q*.8+beat*.06),0.));
     float bank=smoothstep(.46,.78,c);
     float lit2=smoothstep(.46,.78,fbm(q+vec2(.05,-.16)));
     vec3 cloud=mix(vec3(1.,.42,.26),vec3(1.,.83,.52),clamp(bank-lit2+.6,0.,1.));
     float streak=pow(hash(vec2(floor(uv.x*90.),3.)),18.)*smoothstep(.0,.5,fract(uv.y*.7+beat*.9+hash(vec2(floor(uv.x*90.),8.))));
     return cloud*bank*(.42+.2*kick)+vec3(1.,.8,.45)*streak*.9;
    }
    if(id==6){
     // High noon: a mandala of light turns in the open sky.
     float n=12.,k=abs(fract(a/6.2832*n+beat*.03125)-.5)*2.;
     float petal=0.;
     for(int j=0;j<3;j++){
      float f=float(j),m=abs(fract(a/6.2832*(n-2.*f)+(mod(f,2.)*2.-1.)*beat*.045)-.5)*2.;
      petal+=bell((r-.17-.15*f-.075*m*m-.02*kick)*58.);
     }
     float ray=pow(k,9.)*smoothstep(.1,.5,r);
     return vec3(1.,.9,.6)*petal*(.42+.6*kick)+vec3(1.,.72,.3)*ray*(.16+.34*kick);
    }
    // Curtain call: lanterns float away into the night.
    vec3 c=vec3(0.);
    for(int j=0;j<3;j++){
     float f=float(j),sc=5.+3.*f;vec2 q=vec2(uv.x*sc*.72+.2*sin(beat*.2+f),uv.y*sc+beat*(.10+.05*f));
     vec2 i=floor(q);float h=hash(i+f*17.);vec2 o=fract(q)-.5-.24*vec2(sin(h*40.),cos(h*31.));
     c+=mix(vec3(1.,.55,.16),vec3(1.,.86,.5),h)*step(.55,h)*exp(-dot(o,o)*46.)*(.55+.45*sin(beat*1.5708+h*20.));
    }
    return c*.75;
   }
   // The new place opens over the old one, each time in another shape.
   float opening(int id,vec2 uv){
    vec2 v=(uv-vec2(.45,.45))*aspect;float r=length(v),a=atan(v.y,v.x);
    float d=r;
    if(id==1)d=abs(uv.x-.5)*1.1;
    else if(id==2)d=.5*(uv.x+uv.y)*.86+.05*step(.5,fract(uv.y*12.));
    else if(id==3)d=r+.03*sin(a*5.+beat*3.);
    else if(id==4)d=r*.55+.42*fract(a/6.2832+r*1.4);
    else if(id==5)d=(1.-uv.y)*.8+.05*noise(vec2(uv.x*9.,beat));
    else if(id==6)d=r*(.8+.22*cos(a*12.));
    return d;
   }
   vec3 frameOf(float n,vec2 q){
    n=mod(n,47.);
    vec2 cell=vec2(mod(n,8.),floor(n/8.+.001));
    return texture2D(film,(cell+clamp(q,vec2(.003),vec2(.997)))/vec2(8.,6.)).rgb;
   }
   // His hand comes down on the beat.
   vec3 reel(vec2 q){
    float n=beat*11.75+6.5;
    q=vec2(q.x,q.y-.062);
    vec2 inside=vec2(q.x,abs(q.y));
    return mix(frameOf(floor(n),inside),frameOf(floor(n)+1.,inside),fract(n))*smoothstep(-.062,.02,q.y);
   }
   vec3 sampleStage(vec2 p){return texture2D(plate,vec2(p.x,1.-p.y)).rgb;}
   // The two fixtures sit on the upper balcony. Their cones fan out in
   // the haze and fall off behind the landing zone.
   vec3 spot(vec2 p,float side,vec3 tint){
    vec2 source=vec2(.5+.265*side,.184);
    vec2 d=(p-source)*aspect;
    float swing=sin(beat*1.570796+side*.65);
    float slope=.48+.31*swing+.16*charge;
    float width=.004+max(0.,d.y)*(.107+.052*charge);
    float u=(d.x+side*slope*d.y)/width;
    float beam=(.53*bell(u)+.29*bell(u*.5)+.36*bell((u-.57)*7.)+.29*bell((u+.78)*10.));
    float haze=smoothstep(0.,.023,d.y)*(1.-smoothstep(.14,.63,d.y));
    float lamp=bell(length(d)*64.)+.48*bell(d.x*24.)*bell(d.y*280.);
    return tint*(beam*haze*(.82+.38*drive)+lamp);
   }
   void main(){
    vec2 uv=screenUV;
    vec2 pivot=vec2(.52,.22);
    vec2 p=pivot+(uv-pivot-offset)/zoom;
    vec2 speaker=vec2(.496,.378);
    vec2 d=(p-speaker)*aspect;
    float r=length(d);
    float t=fract(beat);
    float x=r-(.047+.57*t*(2.-t));
    float wave=drive*bell(x/.028);
    // Advect the plate on both sides of the pressure front. Only the
    // distant stage refracts, never the timing rings or the dancer.
    p-=d/max(r,.001)/aspect*(wave*.021*sin(x*54.));
    vec2 streak=(p-speaker)*rush;
    p-=streak*.108;
    vec3 src=sampleStage(p);
    if(rush>.001){
     src=(src*2.+sampleStage(p-streak*.026)+sampleStage(p-streak*.055)+sampleStage(p-streak*.09))*.2;
    }
    float ear=1.-smoothstep(.84,1.08,length((p-vec2(.529,.133))/vec2(.15,.109)));
    float tower=1.-smoothstep(.094,.165,abs(p.x-.5));
    float metal=smoothstep(.17,.60,src.g)*smoothstep(.52,.92,src.r);
    float breath=.5+.5*cos(beat*1.570796);
    float sweep=bell((p.y+.16*(p.x-.5)-fract(beat*.25)*1.14+.06)/.064);
    vec3 c=src*(.72+.13*charge+.065*drive);
    c+=vec3(1.,.67,.20)*gain*(ear*(.10+.59*breath)*(.22+metal)+tower*metal*sweep*.78);
    c+=gain*(spot(p,-1.,vec3(1.,.72,.33))+spot(p,1.,vec3(1.,.43,.51)));
    c+=wave*vec3(.66,.32,.13)*(.36+.64*bell(x/.006));
    if(rush>.001){
     float angle=atan(d.y,d.x);
     float rays=pow(.5+.5*cos(71.*angle+4.*sin(13.*angle)),12.);
     c+=vec3(1.,.57,.18)*rush*smoothstep(.11,.42,r)*(.11+.36*rays);
    }
    // Four treatments of the same 2D plate. Re-light the cabinets
    // from luminance while retaining the gold of the ear at the top.
    float relight=look.x+look.y+look.z+look.w;
    if(relight>.001){
     float night=look.x,disco=look.y,dawn=look.z,day=look.w;
     float l=dot(src,vec3(.4,.48,.12));
     float edges=smoothstep(.15,.48,abs(uv.x-.5));
     vec2 v=(uv-vec2(.5,.33))*aspect;
     float radius=length(v);
     float angle=atan(v.y,v.x);
     vec3 cool=vec3(.015,.035,.13)+vec3(.19,.5,1.)*l+vec3(.29,.63,.8)*l*l;
     // Sweeping light in the high balcony, broken into equalizer bars.
     float ring=fract(radius*6.-beat*.125);
     float bars=pow(abs(sin(72.*angle)),3.);
     float halo=bell((ring-.5)*23.)+.42*bars*bell((ring-.5)*5.);
     cool+=vec3(.19,.69,1.)*gain*(halo*(.38+drive)+.46*edges);
     vec3 club=vec3(.065,.012,.12)+vec3(1.,.075,.66)*l+vec3(.65,.33,.18)*l*l;
     // Perspective fan above the horizon, with an open centre for play.
     float ray=abs(sin(11.*angle+1.2*sin(beat*.78)));
     float fan=bell(21.*ray)+.28*bell(3.*ray);
     club+=vec3(.86,.21,.85)*gain*(.25+.9*edges)*fan;
     club+=vec3(.08,.4,1.)*gain*edges*(.52+drive);
     // A striped rising sun and radial golden streaks on the last climb.
     float solar=length((uv-vec2(.5,.26))*aspect);
     float stripes=smoothstep(.04,.13,fract(uv.y*49.+beat*.12));
     float disk=(1.-smoothstep(.196,.199,solar))*mix(1.,stripes,smoothstep(.19,.36,uv.y));
     vec3 sunrise=src*vec3(1.09,.95,.64)+vec3(.12,.034,.004);
     sunrise+=vec3(1.,.48,.085)*disk*(1.-tower*.94)*(.24+gain*.51);
     float speed=pow(.5+.5*cos(63.*angle+6.*sin(7.*angle)),12.);
     sunrise+=vec3(1.,.68,.27)*edges*gain*(.38+speed*(.55+drive));
     // Daylight pours in at the end of the climb: open sky, long rays, and
     // the tower standing in it as warm gold.
     vec3 open=mix(vec3(.05,.42,.86),vec3(1.,.70,.33),smoothstep(.04,.62,uv.y));
     float cloud=.5+.5*sin(uv.x*9.+3.*sin(uv.y*7.+beat*.05)+beat*.09);
     open+=vec3(.20,.17,.10)*cloud*cloud*smoothstep(.62,.2,uv.y);
     float ray2=pow(.5+.5*cos(17.*angle+beat*.2),6.);
     open+=vec3(1.,.83,.5)*gain*(.13+.16*drive)*ray2*smoothstep(.05,.3,radius);
     vec3 light=mix(open*(.84+.62*l),src*vec3(1.02,.88,.62)+vec3(.09,.04,0.),clamp(tower*.86+metal*.2,0.,1.));
     light+=vec3(1.,.80,.42)*disk*(1.-tower)*(.42+.14*drive);
     light+=vec3(1.,.72,.30)*edges*gain*.42*speed;
     vec3 relit=cool*night+club*disco+sunrise*dawn+light*day;
     float mixIn=min(1.,relight);
     c=mix(c,relit/max(.001,mixIn),mixIn*(1.-ear*.86));
     c+=gain*(1.-day)*(spot(p,-1.,vec3(.37,.73,1.))+spot(p,1.,vec3(1.,.48,.71)))*.57;
     c+=vec3(1.,.82,.49)*(wave*.4+rush*.18);
    }
    // Keep the pattern quiet where the dancer moves and the records arrive.
    float quiet=1.-.66*bell(length((uv-vec2(.47,.56))*vec2(2.1,2.9)));
    vec3 here=place(act,uv);
    float old=0.;
    if(shift<1.&&act>0){
     float front=shift*1.12-.04,edge=opening(act,uv)-front;
     old=smoothstep(-.02,.02,edge);
     here=mix(here,place(act-1,uv),smoothstep(-.02,.02,edge));
     here+=mix(vec3(1.,.82,.46),vec3(.6,.85,1.),look.x)*bell(edge*(28.+30.*shift))*(1.-shift)*1.5;
    }
    // The two hottest acts belong to the giant at the decks. First he burns red
    // out of the dark, then the whole house turns to white gold.
    float red=act==5?1.-old:act==6?old:0.,blaze=act==6?1.-old:act==7?old:0.,screen=red+blaze;
    if(screen>.001){
     vec3 f=reel(p);
     float l=dot(f,vec3(.4,.48,.12));
     // Deepen the reds, let the lights run hot.
     vec3 ember=pow(max(f,0.),vec3(.86,1.12,1.3))*vec3(1.30,1.08,.92);
     vec3 gold=mix(vec3(.13,.02,.17)+f*vec3(.95,.72,.95),pow(max(f,0.),vec3(.74,.86,1.02))*vec3(1.24,1.16,1.08),smoothstep(.05,.36,l));
     // Embers rise out of the floor, more of them the higher we get.
     vec2 q=vec2(uv.x*15.,uv.y*13.+beat*1.15);vec2 i=floor(q);float h=hash(i);
     vec2 o=fract(q)-.5-.3*vec2(sin(h*40.+beat*.7),cos(h*31.));
     float spark=step(.80-.16*climb,h)*exp(-dot(o,o)*150.)*(.55+.45*sin(beat*3.1416+h*30.));
     f=(ember*red+gold*blaze)/screen;
     f*=.86+.42*drive+.10*charge+.25*rush;
     f+=vec3(1.,.62,.22)*spark*(.7+.5*drive);
     // The road, the records and the dancer keep the front of the picture.
     f*=1.-.36*smoothstep(.36,.60,uv.y);
     c=mix(c,f+wave*vec3(.5,.26,.1),screen);
     here*=1.-.72*screen;tower*=1.-screen;ear*=1.-screen;
    }
    // On a bright sky the pattern has to colour the light, not add to it.
    c*=1.-look.w*(1.-screen)*quiet*(vec3(.12,.12,.10)+vec3(.05,.42,.8)*min(1.,1.5*here.r));
    c+=here*quiet*(.30+.95*gain)*(1.-.45*tower)*(1.-.75*ear);
    // Preserve contrast behind the score and the playable foreground.
    c*=.64+.36*smoothstep(0.,.17,uv.y);
    c*=1.-.33*smoothstep(.42,.98,uv.y)*(1.-.45*look.w);
    c*=1.-.24*bell(length((uv-vec2(.38,.54))*vec2(3.,4.)));
    // House lights. In a blackout one narrow pool stays on the dancer.
    vec2 pool=(uv-vec2(.40,.50))*vec2(2.7,1.25);
    c=c*dim+vec3(.95,.72,.42)*(1.-dim)*.10*bell(length(pool)*1.25);
    gl_FragColor=vec4(c,1.);
   }`
 })
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat)
 quad.frustumCulled=false
 quad.renderOrder=-1000
 quad.visible=false
 // On phones the soft backdrop is drawn small and stretched. It is by far the
 // longest shader, and it covers every pixel of the screen.
 let target,small,camera
 if(light){
  target=new T.WebGLRenderTarget(270,480,{depthBuffer:false})
  small=new T.Scene();camera=new T.Camera()
  const source=new T.Mesh(quad.geometry,mat);source.frustumCulled=false;small.add(source)
  quad.material=new T.ShaderMaterial({uniforms:{map:{value:target.texture}},depthWrite:false,depthTest:false,
   vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
   fragmentShader:'varying vec2 v;uniform sampler2D map;void main(){gl_FragColor=vec4(texture2D(map,v).rgb,1.);}'})
 }
 function prepare(renderer){
  if(!target)return
  renderer.setRenderTarget(target);renderer.render(small,camera);renderer.setRenderTarget(null)
 }
 scene.add(quad)
 function update(b,cycle,level,hold,releaseAge,view,still=false){
  quad.visible=true
  const beat=Math.floor(b),t=b-beat
  uniforms.look.value.set(...view.w)
  uniforms.dim.value=view.dim
  const act=view.i,from=sections[act].b,to=sections[act+1]?.b??lastBeatIndex
  uniforms.act.value=act
  uniforms.shift.value=still||!act?1:Math.max(0,Math.min(1,(b-from)/1.7))
  uniforms.climb.value=Math.max(0,Math.min(1,(b-from)/(to-from)))
  uniforms.beat.value=still?0:b
  uniforms.gain.value=level
  uniforms.charge.value=hold*level
  uniforms.drive.value=beat<0?0:level*weight(beat)*(1-t)**2*view.dim
  uniforms.rush.value=releaseAge>=0&&releaseAge<.32
   ?level*Math.sin(Math.PI*releaseAge/.32)**2:0
  if(still)cycle=0
  uniforms.offset.value.set(.022*Math.sin(cycle*.28),-.012+.012*Math.cos(cycle*.44))
  uniforms.zoom.value=1.09+.084*Math.sin(.16*cycle)**2+.025*uniforms.drive.value
 }
 return {update,prepare,read:()=>({look:uniforms.look.value.toArray(),dim:uniforms.dim.value,rush:uniforms.rush.value,drive:uniforms.drive.value})}
}
