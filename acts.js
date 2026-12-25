// Seven full-screen changes of scene, drawn over the stage for about a second
// on the first beat of an act. They open fast and clear the lower half, where
// the next record waits, before the second beat.
const {PI,sin,cos,min,max,abs,floor,exp}=Math,TAU=PI*2
const cl=x=>max(0,min(1,x)),out=x=>1-(1-cl(x))**3
const rnd=i=>{const x=sin(i*127.1+11.7)*43758.5453;return x-floor(x)}
export const actSeconds=1.15

export function actEffect(ctx,i,age,level){
 if(!(i>0&&age>=0&&age<actSeconds&&level>0))return
 const t=age/actSeconds,fade=(1-t)**1.5*min(1,.35+level)
 ctx.save();ctx.lineCap='round'
 const wash=(color,k,rate=9)=>{ctx.globalAlpha=min(.8,k*(.4+level)*exp(-rate*age));ctx.fillStyle=color;ctx.fillRect(0,0,720,1280)}
 if(i===1){
  // Velvet curtains fly apart.
  const open=.3+.7*out(age/.42)
  for(const side of [-1,1]){
   for(let j=0;j<7;j++){
    const edge=360+side*(open*430+j*56),w=60
    ctx.globalAlpha=.74*(1-cl((age-.12)/.42));ctx.fillStyle=['#8c1023','#5a0a1c'][j%2]
    ctx.beginPath();ctx.moveTo(edge,0)
    for(let k=1;k<=8;k++)ctx.lineTo(edge+side*(14*sin(k*1.1+j-age*9)-70*open*(k/8)),160*k)
    ctx.lineTo(edge+side*(w+2),1280);ctx.lineTo(edge+side*(w+2),0);ctx.fill()
   }
   ctx.globalAlpha=1-cl((age-.3)/.4);ctx.strokeStyle='#ffd45a';ctx.lineWidth=7
   ctx.beginPath();for(let k=0;k<=8;k++)ctx.lineTo(360+side*(open*430+14*sin(k*1.1-age*9)-70*open*(k/8)),160*k);ctx.stroke()
  }
  wash('#ffd98a',.34)
 }else if(i===2){
  // Neon shutters slice across, then a scan line runs down.
  ctx.globalCompositeOperation='lighter'
  for(let j=0;j<16;j++){
   const side=j%2?1:-1,p=out((age-.012*j)/.42),y=j*80
   ctx.globalAlpha=.62*fade*(1-.5*cl((y-560)/300));ctx.fillStyle=j%3?'#ff2fae':'#22c8ff'
   ctx.fillRect(side<0?-740+1500*p:720-1500*p,y+8+26*rnd(j),740*(1-.6*p),18+40*rnd(j+9))
  }
  const y=1280*out(age/.7);ctx.globalAlpha=.9*(1-t);ctx.fillStyle='#8ff4ff';ctx.fillRect(0,y,720,7)
  wash('#ff4fc0',.3)
 }else if(i===3){
  // One drop falls into still water.
  for(let j=0;j<6;j++){
   const p=(age-.09*j)/.95;if(p<=0||p>=1)continue
   ctx.globalAlpha=.85*(1-p)**1.4;ctx.strokeStyle=j%2?'#dff6ff':'#58b8ff';ctx.lineWidth=2+15*(1-p)
   ctx.beginPath();ctx.ellipse(375,250,1100*out(p),760*out(p),0,0,TAU);ctx.stroke()
  }
  wash('#0b2c66',.46,5)
 }else if(i===4){
  // The air winds itself into a spiral.
  ctx.globalCompositeOperation='lighter';ctx.translate(365,400);ctx.rotate(2.6*out(t))
  for(let j=0;j<9;j++){
   ctx.rotate(TAU/9);ctx.globalAlpha=.7*fade;ctx.strokeStyle=j%3?'#7a6bff':'#7fe9ff'
   ctx.beginPath()
   for(let k=0;k<=22;k++){const r=(30+46*k)*(.25+1.1*out(t)),a=k*.13;ctx.lineTo(r*cos(a),r*sin(a))}
   ctx.lineWidth=5+13*(1-t);ctx.stroke()
  }
  ctx.setTransform(1,0,0,1,0,0)
 }else if(i===5){
  // The drop: white, then everything shoots up.
  wash('#fff6d8',.72,8)
  ctx.globalCompositeOperation='lighter'
  for(let j=0;j<46;j++){
   const x=720*rnd(j),p=cl((age-.16*rnd(j+50))/.7),y=1380-1900*out(p),len=(180+360*rnd(j+99))*(1-p)
   ctx.globalAlpha=.75*(1-p)*(abs(x-300)<150?.45:1);ctx.fillStyle=['#ffd45a','#ff8a3c','#fff3c4'][j%3]
   ctx.beginPath();ctx.moveTo(x-5,y+len);ctx.lineTo(x,y);ctx.lineTo(x+5,y+len);ctx.fill()
  }
  for(let j=0;j<3;j++){
   const p=(age-.08*j)/.6;if(p<=0||p>=1)continue
   ctx.globalAlpha=(1-p)**1.5;ctx.strokeStyle='#fff0b0';ctx.lineWidth=20*(1-p)+2
   ctx.beginPath();ctx.ellipse(300,900,900*out(p),620*out(p),0,0,TAU);ctx.stroke()
  }
 }else if(i===6){
  // The sun opens like a flower.
  ctx.translate(360,330)
  for(let ring=0;ring<3;ring++){
   const p=(age-.07*ring)/.85;if(p<=0||p>=1)continue
   const n=10+4*ring,r=(260+250*ring)*out(p)
   ctx.save();ctx.rotate((ring%2?-1:1)*.9*p);ctx.globalAlpha=.6*(1-p)**1.2;ctx.fillStyle=['#fff1b8','#ffbf4a','#ff8f5a'][ring]
   for(let j=0;j<n;j++){
    ctx.rotate(TAU/n);ctx.beginPath();ctx.moveTo(r*.42,0);ctx.quadraticCurveTo(r*.8,-r*.17,r*1.25,0);ctx.quadraticCurveTo(r*.8,r*.17,r*.42,0);ctx.fill()
   }
   ctx.restore()
  }
  ctx.setTransform(1,0,0,1,0,0);wash('#fff4cc',.42,9)
 }else{
  // Paper falls from the flies.
  for(let j=0;j<70;j++){
   const p=cl((age+.25*rnd(j))/1.35),x=720*rnd(j+7)+46*sin(age*7+j),y=-60+1250*p*(.55+.6*rnd(j+31)),s=9+12*rnd(j+3)
   ctx.save();ctx.translate(x,y);ctx.rotate(age*6*(rnd(j)-.5)+j);ctx.scale(1,cos(age*13+j))
   ctx.globalAlpha=cl((1-t)*3);ctx.fillStyle=['#ffd45a','#fff3cf','#ff5a78','#6fd6ff'][j%4];ctx.fillRect(-s,-s*.45,2*s,s*.9);ctx.restore()
  }
  wash('#ffe7a3',.34)
 }
 ctx.restore()
}

// The end of a frenzy. Everything scales with the number of taps.
export function blast(ctx,x,y,age,count,full,level){
 const life=.95,t=age/life;if(t>=1)return
 const power=min(1,count/12)
 ctx.save()
 if(level>0){
  ctx.globalAlpha=min(.42,(.16+.26*power)*(.5+level)*exp(-13*age));ctx.fillStyle='#dcffec';ctx.fillRect(0,0,720,1280)
  ctx.globalCompositeOperation='lighter';ctx.lineCap='round'
  for(let j=0;j<2+floor(3*power);j++){
   const p=(age-.07*j)/.6;if(p<=0||p>=1)continue
   ctx.globalAlpha=(1-p)**1.5;ctx.strokeStyle=['#eafff2','#2dff8e','#eaff5c'][j%3];ctx.lineWidth=(16+16*power)*(1-p)+2
   ctx.beginPath();ctx.arc(x,y,60+(420+420*power)*out(p),0,TAU);ctx.stroke()
  }
  const n=min(64,12+4*count)
  for(let j=0;j<n;j++){
   const a=TAU*(j+rnd(j))/n,p=out(age/(.45+.4*rnd(j+5))),d=70+(300+520*power)*p*(.45+.55*rnd(j+9)),s=(9+13*rnd(j+3))*(1-t)
   ctx.save();ctx.translate(x+d*cos(a),y+d*sin(a)+170*age*age);ctx.rotate(a);ctx.globalAlpha=(1-t)**1.2
   ctx.fillStyle=['#2dff8e','#eaff5c','#f4fff8','#00c8a0'][j%4];ctx.beginPath();ctx.moveTo(s*2.6,0);ctx.lineTo(0,s*.5);ctx.lineTo(-s*1.6,0);ctx.lineTo(0,-s*.5);ctx.fill();ctx.restore()
  }
 }
 ctx.globalCompositeOperation='source-over'
 const word=count>=14?'雷霆！':count>=10?'炸裂！':count>=6?'爽！':full?'漂亮！':'再多点！',k=1+1.1*exp(-age*16)
 ctx.globalAlpha=min(1,age*20)*min(1,(1-t)*4);ctx.translate(360,470);ctx.rotate(-.08);ctx.transform(1,0,-.16,1,0,0);ctx.scale(k,k)
 ctx.textAlign='center';ctx.lineJoin='round'
 ctx.font='italic 1000 '+(118+50*power)+'px Arial,sans-serif'
 ctx.lineWidth=22;ctx.strokeStyle='#1b0716';ctx.strokeText('×'+count,0,0);ctx.fillStyle='#8dffbe';ctx.fillText('×'+count,0,0)
 ctx.font='700 62px Poster,"Microsoft YaHei",sans-serif';ctx.lineWidth=15;ctx.strokeText(word,0,78);ctx.fillStyle='#fff8e4';ctx.fillText(word,0,78)
 ctx.restore()
}
