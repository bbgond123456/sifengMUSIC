import * as T from 'three'

// The opening. A dead-serious close-up hears the clip, the ears turn to
// gold and grow, and the last echo throws the dancer onto the first record.
// Every cue below is an attack measured in assets/opening.mp3, in seconds.
export const openingLength=11
const {PI,sin,cos,abs,min,max,floor,exp}=Math,TAU=PI*2
const cl=x=>max(0,min(1,x)),smooth=x=>cl(x)**2*(3-2*cl(x)),mix=(a,b,t)=>a+(b-a)*t
const rnd=i=>{const x=sin(i*127.1+11.7)*43758.5453;return x-floor(x)}
const hits=[.3,.53],echoes=[.74,.97,1.19,1.41,1.85,2.28,2.72,2.93]
const tick=.1094,rush=4.45,pop=6.22,strike=9.72,second=10.35
// One camera and one pose per sung syllable. pose is a time in the dance clip.
const cuts=[
 {t:7.31,pose:.42, dist:4.3,yaw:.5, pitch:-.32,roll:.10, look:1.0, c:['#ff8a1f','#5a0f12']},
 {t:7.53,pose:8.5, dist:3.5,yaw:-.7,pitch:.10, roll:-.14,look:1.0, c:['#19b7ff','#07163f']},
 {t:7.74,pose:18.4,dist:1.7,yaw:.35,pitch:.02, roll:.08, look:1.62,c:['#ffd23c','#7a2b00']},
 {t:7.86,pose:19.4,dist:1.7,yaw:-.35,pitch:.02,roll:-.08,look:1.62,c:['#ffd23c','#7a2b00']},
 {t:8.09,pose:2.55,dist:4.2,yaw:-.5,pitch:.24, roll:.12, look:1.0, c:['#ff3fae','#35083f']},
 {t:8.29,pose:4.4, dist:3.6,yaw:.2, pitch:-.34,roll:-.05,look:1.0, c:['#54e6d0','#06323a'],spin:9},
 {t:8.41,pose:12.4,dist:2.3,yaw:-.3,pitch:-.2, roll:.12, look:1.6, c:['#54e6d0','#06323a'],spin:16},
 {t:8.62,pose:10.45,dist:4.2,yaw:-.25,pitch:-.36,roll:-.12,look:1.0,c:['#ff5a2a','#3d0716']},
 {t:8.84,pose:9.5, dist:3.8,yaw:.75,pitch:.15,roll:.1,  look:1.0, c:['#b06bff','#1a0a45']},
 {t:8.96,pose:3.5, dist:3.8,yaw:-.75,pitch:.15,roll:-.1,look:1.0, c:['#b06bff','#1a0a45']},
 {t:9.28,pose:7.45,dist:1.05,yaw:.12,pitch:.0,roll:0,   look:1.66,c:['#fff0b8','#a34700']},
 {t:9.51,pose:7.45,dist:.62,yaw:-.1,pitch:.0,roll:.06,  look:1.68,c:['#fff0b8','#a34700']}
]

export function createOpening({R,ctx,actor,mixer,skull,ear,text}){
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,9/16,.05,60)
 scene.fog=new T.Fog(0x160706,20,50)
 // Same light set as the playable scene, so no shader is compiled twice.
 const hemi=new T.HemisphereLight(0xffeedb,0xd6a1d9,1)
 const lamps=[[0xffe8d2,2.6,3,4,5],[0xffb550,5,-4,3,-3],[0xc9ddff,1.5,-3,1,3],[0xffda77,4.5,4,2,-2]].map(([c,k,x,y,z])=>{const l=new T.DirectionalLight(c,k);l.position.set(x,y,z);l.power0=k;scene.add(l);return l})
 const glow=new T.PointLight(0xffc154,0,4);scene.add(hemi,glow)
 const ears=[-1,1].map(side=>{const e=new T.Mesh(ear.geometry,ear.material);e.side=side;scene.add(e);return e})
 const u={a:{value:new T.Color()},b:{value:new T.Color()},gold:{value:0},lines:{value:0},t:{value:0},seed:{value:0},focus:{value:new T.Vector2(.5,.5)}}
 const wall=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
  fragmentShader:`varying vec2 v;uniform vec3 a,b;uniform vec2 focus;uniform float gold,lines,t,seed;
   float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   void main(){
    vec2 d=(v-focus)*vec2(.5625,1.);float r=length(d),g=atan(d.y,d.x);
    vec3 c=mix(a,b,smoothstep(.03,.62,r));
    // Hand-drawn speed lines, redrawn a dozen times a second.
    float k=floor(g*36./6.2832*2.+h(vec2(seed,floor(t*12.)))*7.),s=h(vec2(k,seed+floor(t*12.)));
    float f=fract(g*36./6.2832*2.+h(vec2(seed,floor(t*12.)))*7.);
    c+=lines*(.25+.75*s)*step(.58,s)*smoothstep(.5,.0,abs(f-.5))*smoothstep(.16+.2*s,.62,r)*vec3(1.,.93,.76);
    // Gold dust that fills the air once the ears start to hear.
    vec2 q=vec2(g*5.,log(r+.02)*4.-t*1.9);vec2 id=floor(q*2.6);vec2 w=fract(q*2.6)-.5;
    float p=h(id);c+=gold*step(.52,p)*smoothstep(.30*p,.0,length(w))*vec3(1.,.72,.2)*(.5+.5*sin(t*9.+p*40.));
    c+=gold*vec3(1.,.58,.13)*.5*exp(-r*4.2);
    gl_FragColor=vec4(c,1.);
   }`}))
 wall.frustumCulled=false;wall.renderOrder=-10;scene.add(wall)
 const V=(...a)=>new T.Vector3(...a),Q=()=>new T.Quaternion(),up=V(0,1,0)
 const rest=skull.quaternion.clone();let touched=false
 // The mixer skips bones whose sampled value did not change, so undo our
 // own head turn before every sample.
 function release(){if(touched){skull.quaternion.copy(rest);touched=false}}
 function turnHead(yaw,tilt,nod){
  rest.copy(skull.quaternion);touched=true
  const parent=skull.parent.getWorldQuaternion(Q()),body=actor.getWorldQuaternion(Q())
  const world=body.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(nod,yaw,tilt,'YXZ'))).multiply(body.clone().invert())
  skull.quaternion.premultiply(parent.clone().invert().multiply(world).multiply(parent))
  skull.updateMatrixWorld(true)
  return body.multiply(new T.Quaternion().setFromEuler(new T.Euler(nod,yaw,tilt,'YXZ')))
 }
 const spot=p=>{const q=p.clone().project(cam);return [360*(1+q.x),640*(1-q.y)]}
 function star(x,y,r,alpha){
  if(alpha<=0)return
  ctx.save();ctx.globalAlpha=min(1,alpha);ctx.translate(x,y);ctx.globalCompositeOperation='lighter'
  const g=ctx.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,'#fffbe0');g.addColorStop(.2,'#ffd76aa0');g.addColorStop(1,'#ff9a1f00')
  ctx.fillStyle=g;ctx.fillRect(-r,-r,2*r,2*r);ctx.fillStyle='#fffdf0'
  for(let i=0;i<4;i++){ctx.rotate(PI/2);ctx.beginPath();ctx.moveTo(-r*.035,0);ctx.lineTo(0,r*(i%2?1.25:.9));ctx.lineTo(r*.035,0);ctx.fill()}
  ctx.restore()
 }
 // Five gold staff lines pour from an ear to the edge of the screen.
 function staff([x,y],side,reach,t,level){
  if(reach<=0||level<=0)return
  const end=side<0?-40:760,len=(end-x)*reach,tame=min(1,abs(len)/210),wide=(230+70*sin(t*1.3))*tame
  ctx.save();ctx.globalCompositeOperation='lighter';ctx.lineCap='round'
  const at=(u,k)=>[x+len*u,y+(k-2)*wide*.25*u**.8+(sin(u*5-t*5+side)*36*u-46*u*side*sin(t*.9))*tame]
  const beam=ctx.createLinearGradient(x,0,x+len,0);beam.addColorStop(0,'#ffe9a0');beam.addColorStop(.25,'#ffbe3c70');beam.addColorStop(1,'#ff9a1f10')
  ctx.globalAlpha=.5*level;ctx.fillStyle=beam;ctx.beginPath()
  for(let i=0;i<=16;i++)ctx.lineTo(...at(i/16,-.35));for(let i=16;i>=0;i--)ctx.lineTo(...at(i/16,4.35));ctx.fill()
  ctx.globalAlpha=level;ctx.strokeStyle='#ffe08a'
  for(let k=0;k<5;k++){ctx.lineWidth=2.6;ctx.beginPath();for(let i=0;i<=20;i++)ctx.lineTo(...at(i/20,k));ctx.stroke()}
  ctx.fillStyle='#fff3c4';ctx.strokeStyle='#fff3c4'
  if(tame>.55)for(let i=0;i<5;i++){
   const f=(t*.62+i/5+(side>0?.1:0))%1;if(f<.1)continue
   const [nx,ny]=at(f,i%5),s=(7+17*f)
   ctx.globalAlpha=level*sin(PI*f)
   ctx.beginPath();ctx.ellipse(nx,ny,s*.72,s*.5,-.4,0,TAU);ctx.fill()
   ctx.lineWidth=s*.2;ctx.beginPath();ctx.moveTo(nx+s*.62,ny-s*.1);ctx.lineTo(nx+s*.62,ny-s*2.7);ctx.quadraticCurveTo(nx+s*1.7,ny-s*2,nx+s*1.5,ny-s*1.1);ctx.stroke()
  }
  ctx.restore()
 }
 function bolt(x0,y0,x1,y1,seed,alpha,width=9){
  if(alpha<=0)return
  const n=14,p=[];for(let i=0;i<=n;i++){const u=i/n,j=(i&&i<n)?(rnd(seed+i)-.5)*150:0;p.push([mix(x0,x1,u)+j,mix(y0,y1,u)])}
  ctx.save();ctx.globalAlpha=min(1,alpha);ctx.lineJoin='miter';ctx.globalCompositeOperation='lighter'
  for(const [w,c] of [[width*4,'#ff9a1f50'],[width*1.8,'#ffd45a'],[width*.7,'#fffef2']]){
   ctx.lineWidth=w;ctx.strokeStyle=c;ctx.beginPath();p.forEach(q=>ctx.lineTo(...q));ctx.stroke()
   for(const k of [4,8,11]){const dir=rnd(seed+k*7)>.5?1:-1;ctx.lineWidth=w*.5;ctx.beginPath();ctx.moveTo(...p[k]);ctx.lineTo(p[k][0]+dir*70,p[k][1]+60);ctx.lineTo(p[k][0]+dir*96,p[k][1]+150);ctx.stroke()}
  }
  ctx.restore()
 }
 function slam(word,x,y,size,age,tilt){
  if(age<0)return
  const k=1+1.5*exp(-age*17)
  ctx.save();ctx.translate(x,y);ctx.rotate(tilt);ctx.transform(1,0,-.18,1,0,0);ctx.scale(k,k);ctx.globalAlpha=cl(age*22)
  ctx.font='700 '+size+'px Poster,"Microsoft YaHei",sans-serif';ctx.textAlign='center';ctx.lineJoin='round'
  ctx.fillStyle='#fd304a';ctx.fillText(word,-12,17);ctx.strokeStyle='#110916';ctx.lineWidth=18;ctx.strokeText(word,0,0)
  ctx.fillStyle=y<900?'#fff8e4':'#ffe041';ctx.fillText(word,0,0);ctx.restore()
 }
 function draw(t,level,still){
  if(actor.parent!==scene)scene.add(actor)
  ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.clearRect(0,0,720,1280)
  release()
  const cut=t>=pop+1.05&&t<strike?cuts.findLast(c=>t>=c.t):null
  const shake=still?0:1
  let pose=5.02,body=0,yaw=0,tilt=0,nod=0,size=0,dist,look=1.66,camYaw=0,pitch=0,roll=0,height=0,gold=cl((t-.9)/3.2),lines=0
  let lit=t<hits[0]?0:1,a='#4a1a0c',b='#0b0406'
  if(cut){
   // Rapid cuts: keep one backdrop when flashes are off or motion is reduced.
   const age=t-cut.t;({pose,dist,yaw:camYaw,pitch,roll,look}=cut)
   pose+=min(.12,age*.45);dist*=1-.05*exp(-age*16)+.12*age;body=(cut.spin||0)*age
   size=1.15;lines=.85;gold=.55;[a,b]=still||!level?['#7a3510','#1b0908']:cut.c
  }else if(t>=strike){
   // Hang in the split under the lightning, both ears spread like wings.
   const age=t-strike,leave=smooth((t-10.72)/.28)
   pose=16.3+.27*smooth(age/.3)+.02*sin(age*5);dist=5.8-.4*smooth(age/1.2);look=.75;pitch=-.22;camYaw=-.12;height=.25*smooth(age/.6)+7*leave**2
   size=1.75+.12*sin(age*9)*exp(-age*2);a='#ffb52e';b='#2c0a2f';lines=.6;gold=.9
  }else if(t>=pop-.02){
   const age=t-pop,spring=1+.55*exp(-6.5*age)*cos(age*26)
   pose=18.36+.03*sin(age*6);dist=2.12+.1*smooth(age);look=1.60;size=2.15*spring;tilt=-.08+.03*sin(age*38)*exp(-age*2.4);gold=1.1;a='#b85a10';b='#260b08';lines=.35
  }else if(t>=rush){
   // Each tick shakes the head further and pumps the ears one step up.
   const k=(t-rush)/tick,n=floor(k),f=smooth((k-n)*1.6),w=min(1,n/13)
   const pose0=i=>(i%2?1:-1)*(.16+.62*min(1,i/13))
   yaw=mix(pose0(n),pose0(n+1),f);tilt=.10*sin(k*PI)*w
   size=.16*(n+f)**.86*.62;dist=1.5+.35*w;gold=.8+.3*w;a='#7a3510';lines=.2*w
   body=TAU*smooth((t-5.12)/.56);look=1.62
  }else{
   const slow=smooth((t-1)/3.3),listen=smooth((t-3)/1.1)
   dist=.74+.62*slow;look=1.665-.02*slow;tilt=-.24*listen;yaw=.16*listen;nod=.05*listen
   for(const h of [...hits,...echoes]){const age=t-h;if(age>=0)dist*=1-(h<.6?.13:.035)*exp(-age*15)}
   a=t<.9?'#2b1220':'#4a1a0c'
  }
  mixer.setTime(pose)
  actor.scale.setScalar(1);actor.position.set(0,height,0);actor.rotation.set(0,body,0);actor.updateMatrixWorld(true)
  const facing=turnHead(yaw,tilt,nod),head=skull.getWorldPosition(V())
  // Ears sit on the skull. Unfold them towards the lens as they grow.
  const s=size*.17
  for(const e of ears){
   e.visible=size>.03&&lit>0
   // The source is a right ear with its bowl along +x. Mirror the other.
   e.scale.set(e.side*max(.001,s),max(.001,s),max(.001,s))
   e.position.copy(V(e.side*(.078+.40*s),.105+.10*s,-.01)).applyQuaternion(facing).add(head)
   e.quaternion.copy(facing).multiply(new T.Quaternion().setFromEuler(new T.Euler(0,-e.side*(.78+.14*min(1,size)),-e.side*.16)))
  }
  const jolt=shake*(cut?.012:.0)*sin(t*90)
  const from=V(sin(camYaw)*cos(pitch),sin(pitch),cos(camYaw)*cos(pitch)).multiplyScalar(dist)
  const aim=V(0,cut||t>=strike?look:head.y+look-1.66+.075,0)
  if(cut&&look>1.5){aim.copy(head);aim.y+=.07}
  cam.position.copy(aim).add(from);cam.up.copy(up);cam.lookAt(aim);cam.rotateZ(roll+jolt);cam.updateMatrixWorld()
  hemi.intensity=lit*(cut||t>=strike?1.35:.35+.75*gold)
  for(const l of lamps)l.intensity=lit*l.power0*(cut||t>=strike?1:.42+.5*min(1,gold))
  glow.position.copy(head).add(V(.4,.1,.5));glow.intensity=lit*gold*1.5
  u.a.value.set(a).multiplyScalar(lit);u.b.value.set(b).multiplyScalar(lit);u.gold.value=gold*lit*level*1.6;u.lines.value=still?0:lines*(.4+level);u.t.value=still?0:t;u.seed.value=cut?cut.t:3
  R.render(scene,cam)
  if(!lit)return
  // ---- light, music and lettering on the overlay ----
  const at=ears.map(e=>spot(e.visible?e.position:V(e.side*.085,.10,.03).applyQuaternion(facing).add(head)))
  const reach=smooth((t-.97)/1.9)
  if(t<pop+1.09)for(const [i,p] of at.entries()){
   const side=p[0]<360?-1:1
   staff(p,side,reach,still?0:t,min(1,.35+gold)*(t>=5.12&&t<5.7?.35:1))
   let flare=0;for(const h of [...hits.slice(1),...echoes]){const age=t-h;if(age>=0)flare=max(flare,exp(-age*7))}
   star(...p,90+190*flare,(i?1:.8)*(t<.9?flare:.5+.5*flare)*(t<.53?0:1))
  }
  const lens=V(.034,.095,.115).applyQuaternion(facing).add(head)
  for(const h of [.53,6.72]){const age=t-h;if(age>=0&&age<.42)star(...spot(lens),210,1.1*sin(PI*age/.42))}
  if(t>=strike){
   const age=t-strike
   for(const [h,x] of [[strike,150],[strike+.09,600],[second,420],[second+.08,60]]){const q=t-h;if(q>=0)bolt(x,-30,x+(rnd(h*9)-.5)*260,1290,floor(h*50)+floor(q*24),still?0:exp(-q*6.5)*1.3)}
   slam('胡子',250,1010,210,age,-.09);slam('爱DJ',428,1200,188,t-second,-.09)
   for(const p of at)star(...p,150,.6)
  }
  const blast=[...hits,pop,...cuts.map(c=>c.t),strike,second].reduce((m,h)=>t>=h?max(m,exp(-(t-h)*(h===strike||h===pop?9:20))*(h===strike?.9:h===pop?.7:h<1?.34:.07)):m,0)
  if(level>0&&blast>.01){ctx.globalAlpha=min(.85,blast*(.4+level));ctx.fillStyle='#fff3cf';ctx.fillRect(0,0,720,1280);ctx.globalAlpha=1}
  if(t>.9&&t<strike){ctx.globalAlpha=.55*smooth((t-.9)/.4);text('点一下跳过',360,1236,25,'#fff6dd');ctx.globalAlpha=1}
 }
 return {draw,release,bolt}
}
