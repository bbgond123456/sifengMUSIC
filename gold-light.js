// Decorative light sprites. All paths are sampled against the song clock,
// so a paused frame, a seek and a slow phone produce the same arrangement.
const {PI,sin,cos,floor,min,max,hypot}=Math
const clamp=x=>max(0,min(1,x))
const fract=x=>x-floor(x)
function sprite(paint){
 const a=document.createElement('canvas')
 a.width=a.height=96
 const c=a.getContext('2d')
 c.translate(48,48)
 paint(c)
 return a
}
function halo(c,soft){
 const g=c.createRadialGradient(0,0,0,0,0,48)
 g.addColorStop(0,'#ffffdf')
 g.addColorStop(soft?.29:.095,'#fff29de8')
 g.addColorStop(soft?.43:.28,'#ffbd3e85')
 g.addColorStop(.69,'#ff800e20')
 g.addColorStop(1,'#ff720000')
 c.fillStyle=g
 c.fillRect(-48,-48,96,96)
}
function sparkle(c){
 halo(c,false)
 c.fillStyle='#fffee4'
 for(let j=0;j<4;j++){
  c.rotate(PI/2)
  c.beginPath()
  c.moveTo(-6,0);c.lineTo(0,j%2?32:46);c.lineTo(6,0);c.fill()
 }
}
// Single and paired gold eighth-note icons, independent of installed fonts.
function glyph(c,double){
 const g=c.createLinearGradient(-20,-31,10,33)
 g.addColorStop(0,'#ffab1c');g.addColorStop(.44,'#fffcdc');g.addColorStop(1,'#ffbc2b')
 c.shadowColor='#ff8700';c.shadowBlur=8
 c.fillStyle=c.strokeStyle=g;c.lineWidth=6
 const stem=(x,y)=>{
  c.beginPath();c.ellipse(x,y,12,8,-.46,0,2*PI);c.fill()
  c.fillRect(x+5,y-48,6,47)
 }
 if(double){
  stem(-21,27);stem(13,18)
  c.beginPath();c.moveTo(-16,-21);c.lineTo(24,-31);c.lineTo(24,-19);c.lineTo(-16,-9);c.fill()
 }else{
  stem(-8,22)
  c.beginPath();c.moveTo(0,-26);c.bezierCurveTo(1,-12,24,-13,14,5)
  c.bezierCurveTo(16,-7,0,-4,0,-11);c.fill()
 }
}

export function goldLight(ctx){
 const glow=sprite(c=>halo(c,false)),orb=sprite(c=>halo(c,true)),star=sprite(sparkle)
 const notes=[sprite(c=>glyph(c,false)),sprite(c=>glyph(c,true))]
 let count=0
 function put(img,x,y,size,opacity,rotation=0){
  if(opacity<.02||size<1||x< -size||x>720+size||y<0||y>1280)return
  ctx.globalAlpha=min(1,opacity)
  if(rotation){
   ctx.save();ctx.translate(x,y);ctx.rotate(rotation)
   ctx.drawImage(img,-size/2,-size/2,size,size);ctx.restore()
  }else ctx.drawImage(img,x-size/2,y-size/2,size,size)
 }
 // Soft foreground bokeh stays on the periphery. Small pinpoints in
 // a second layer travel faster, giving the climb some parallax.
 function dust(sec,level,energy,push,posterHeight,mask){
  const height=posterHeight||1080
  for(let i=0;i<96;i++){
   const side=i%2?1:-1
   const t=fract(i*.75488+sec*(i%4?.083:.042))
   const depth=fract(i*.3236)
   const y=(posterHeight?160:125)+t*height
   const x=360+side*(356-172*depth**2+18*sin(sec*1.4+i)+push*41)
   const twinkle=.64+.36*sin(sec*(2+depth*4)+19*i)
   const size=i%8===3||i%8===4?42+48*depth:i%5?6+15*depth:19+19*twinkle
   const alpha=(mask?mask(x,y):1)*sin(t*PI)*twinkle*level*(.68+.27*energy+.44*push)
   put(i%8===3||i%8===4?orb:i%5?glow:star,x,y,size,alpha*(size>40?.57:1))
  }
 }
 function poster(t,flash,end){
  ctx.save()
  ctx.globalCompositeOperation='lighter'
  dust(t,flash*1.45,0,0,end?535:665)
  ctx.restore()
 }
 // A pair of curved staves fans out from the golden ear on a stage
 // unlock. Let the tail pass through the edge instead of flashing white.
 function fan(b,age,level){
  if(age>=1.08)return
  const t=age/1.08,a=level*clamp(t*7)*clamp((1-t)*2.3)
  const y=(u,side)=>side<0
   ?181+93*sin(u*PI*1.5-t*.78)*u+42*u
   :181+u*(137+78*t)+84*sin(u*PI*1.65-t*2.3+.47)*u
  const center=380+15*sin(.28*b)
  put(glow,center,181,198,a)
  put(star,center,181,98,a,t*.75)
  for(const side of [-1,1]){
   ctx.save()
   ctx.strokeStyle='#ffd45a'
   for(let j=-2;j<=2;j++){
    ctx.beginPath()
    for(let i=0;i<=36;i++){
     const u=i/36
     ctx.lineTo(center+side*410*u,y(u,side)+j*11*u)
    }
    ctx.globalAlpha=.57*a;ctx.lineWidth=j?1.7:3;ctx.stroke()
   }
   for(let j=0;j<5;j++){
    const u=fract(t*1.17+j*.2)
    const alpha=a*clamp(u*7)*clamp((1-u)*7)*(side<0?clamp((.67-u)*9):1)
    const x=center+side*410*u,py=y(u,side)
    put(notes[j%2],x,py-10,29+36*u,alpha,side*.32)
    put(star,x+22,py+16,20,alpha)
   }
   ctx.restore()
  }
 }
 function play({sec,b,face,cue,energy,flash,hit,charge,elapsed,hands}){
  count=0
  ctx.save()
  ctx.globalCompositeOperation='lighter'
  const level=min(1.35,flash*1.65)
  const push=hit*hit*.62+charge*.44
  // Attenuate sprites as they approach the face or the next timing ring.
  function clear(x,y){
   const head=clamp((hypot(x-face[0],y-face[1])-36)/23)
   const pad=cue?clamp((hypot(x-cue[0],(y-cue[1])*1.65)-105)/45):1
   return head*pad*clamp((y-140)/80)
  }
  dust(sec,level,energy,push,0,clear)
  fan(b,elapsed,level)
  const [left,right]=hands.map(h=>h.points[0])
  const together=clamp(1-hypot(left[0]-right[0],left[1]-right[1])/72)
  // In high fifth the hands converge. Use one plume, not two stacked
  // flares, and let it rise out of the dancer's silhouette.
  if(together>0){
   const x=(left[0]+right[0])/2,y=(left[1]+right[1])/2
   for(let i=0;i<19;i++){
    const t=fract(sec*1.87+i*.618)
    const px=x+sin(i*2.4+t*3)*t*(50+20*charge),py=y-t*(65+i%4*12)
    put(i%5?orb:star,px,py,i%5?8+i%8:24,together*level*clear(px,py)*sin(PI*t))
   }
  }
  for(const [side,{points,gain}] of hands.entries()){
   const [x,y]=points[0]
   const power=min(1,level*(.33+.27*energy+.48*push)+.55*gain)
   const opacity=clear(x,y)*power*(1-.77*together)
   const radius=34+14*energy+18*push
   put(glow,x,y,2*radius,.80*opacity)
   put(star,x,y,radius,opacity,sec*1.7+side)
   if(opacity>.05)count++
   // Interpolate along the projected joints. Motes peel away with age,
   // instead of spawning a different cloud every time the scene draws.
   for(let i=0;i<28;i++){
    const t=fract(i*.618034+sec*3.8+side*.43)
    const u=t*(points.length-1),k=floor(u),w=u-k
    const spread=(6+41*t)*(1+.25*push)
    const dx=cos(i*43.2+side)*spread,dy=sin(i*43.2+side)*spread-46*t*t
    const px=points[k][0]*(1-w)+points[k+1][0]*w+dx
    const py=points[k][1]*(1-w)+points[k+1][1]*w+dy
    const intensity=clear(px,py)*(1-together*.54)*min(1,level*.36+gain)*clamp(t*10)*(1-t)**.76
    put(i%6?orb:star,px,py,(i%6?7+i%9:30)*(1+.35*energy),intensity)
   }
   for(let i=0;i<2;i++){
    const t=fract(sec*1.72+side*.36+i*.5)
    const k=t*(points.length-1),j=floor(k),w=k-j
    const px=points[j][0]*(1-w)+points[j+1][0]*w+(side?-1:1)*t*37
    const py=points[j][1]*(1-w)+points[j+1][1]*w-16-50*t
    const a=clear(px,py)*(1-together*.64)*sin(t*PI)*min(1,gain+.36*push*level)
    put(notes[(i+side)%2],px,py,39+10*energy,a,.29*sin(t*6+side))
   }
  }
  ctx.restore()
 }
 return {play,poster,reset:()=>{count=0},read:()=>count}
}
