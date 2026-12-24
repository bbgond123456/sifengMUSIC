import * as T from 'three'
import {weight} from './rhythm/score.js'

// Sample the plate in screen space before rendering the actual staircase.
// All coordinates below are relative to stage0.webp, measured from top left.
export async function concertStage(scene,image,light=false){
 await image.decode()
 const plate=new T.Texture(image)
 plate.needsUpdate=true
 const uniforms={
  look:{value:new T.Vector4()},dim:{value:1},plate:{value:plate},beat:{value:0},drive:{value:0},gain:{value:0},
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
   uniform sampler2D plate;
   uniform vec2 offset;
   uniform vec4 look; // night, neon, sunrise, daylight
   uniform float dim,beat,drive,gain,rush,charge,zoom;
   const vec2 aspect=vec2(.5625,1.);
   float bell(float x){return exp(-x*x);}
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
    float act=look.x+look.y+look.z+look.w;
    if(act>.001){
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
     float mixIn=min(1.,act);
     c=mix(c,relit/max(.001,mixIn),mixIn*(1.-ear*.86));
     c+=gain*(1.-day)*(spot(p,-1.,vec3(.37,.73,1.))+spot(p,1.,vec3(1.,.48,.71)))*.57;
     c+=vec3(1.,.82,.49)*(wave*.4+rush*.18);
    }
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
