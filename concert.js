import * as T from 'three'
import {weight} from './rhythm/score.js'

// Sample the plate in screen space before rendering the actual staircase.
// All coordinates below are relative to stage0.webp, measured from top left.
export async function concertStage(scene,image,physical=false){
 await image.decode()
 const plate=new T.Texture(image)
 plate.needsUpdate=true
 const uniforms={
  plate:{value:plate},beat:{value:0},drive:{value:0},gain:{value:0},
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
   uniform float beat,drive,gain,rush,charge,zoom;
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
    float ear=${physical?"0.":"1."}*(1.-smoothstep(.84,1.08,length((p-vec2(.529,.133))/vec2(.15,.109))));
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
    // Preserve contrast behind the score and the playable foreground.
    c*=.64+.36*smoothstep(0.,.17,uv.y);
    c*=1.-.33*smoothstep(.42,.98,uv.y);
    c*=1.-.24*bell(length((uv-vec2(.38,.54))*vec2(3.,4.)));
    gl_FragColor=vec4(c,1.);
   }`
 })
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat)
 quad.frustumCulled=false
 quad.renderOrder=-1000
 quad.visible=false
 scene.add(quad)
 function update(b,cycle,level,hold,releaseAge,last){
  quad.visible=b>=0&&level>0
  if(!quad.visible)return
  const beat=Math.floor(b),t=b-beat
  uniforms.beat.value=b
  uniforms.gain.value=level
  uniforms.charge.value=hold*level
  uniforms.drive.value=beat>last?0:level*weight(beat)*(1-t)**2
  uniforms.rush.value=releaseAge>=0&&releaseAge<.32
   ?level*Math.sin(Math.PI*releaseAge/.32)**2:0
  uniforms.offset.value.set(.022*Math.sin(cycle*.28),-.012+.012*Math.cos(cycle*.44))
  uniforms.zoom.value=1.09+.084*Math.sin(.16*cycle)**2+.025*uniforms.drive.value
 }
 return {update,read:()=>({active:quad.visible,rush:quad.visible?uniforms.rush.value:0,drive:quad.visible?uniforms.drive.value:0})}
}
