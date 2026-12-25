const launch=require('./check/browser.cjs'),assert=require('node:assert/strict'),fs=require('fs')
;(async()=>{
 const {chart,sections,toSec,toBeat,songEnd,lastBeatIndex}=await import('./rhythm/score.js')
 const beats=JSON.parse(fs.readFileSync('rhythm/beats.json'))
 // ---- Chart ----
 const full=chart(),easy=chart({easy:true})
 assert.deepEqual([beats.length,full.length,easy.length],[244,152,102])
 for(const [i,b] of beats.entries())if(i)assert.ok(b.time-beats[i-1].time>.45&&b.time-beats[i-1].time<.475,'Beat spacing at '+i)
 for(const notes of [full,easy])for(const [i,n] of notes.entries()){
  assert.equal(n.s,toSec(n.b));assert.equal(n.end,toSec(n.b+n.len))
  if(i)assert.ok(n.s-notes[i-1].end>.45,'Notes too close at beat '+n.b)
 }
 assert.deepEqual([...new Set(full.filter(n=>n.len).map(n=>n.len))].sort(),[1,2,4])
 assert.ok(full.every(n=>Number.isInteger(n.b)),'Every press falls on a beat')
 for(const b of [16,24,104,168,203,205,207,229,238])assert.ok(!full.some(n=>n.b===b),'Nothing to hear at beat '+b)
 assert.ok(full.filter(n=>n.mash).every(n=>n.need/(n.end-n.s)<4.6),'A frenzy is reachable with one thumb')
 assert.ok(easy.filter(n=>!n.len).length<.65*full.filter(n=>!n.len).length,'Easy is easier')
 // Difficulty rises, breathes and rises again. Taps per second for each act.
 const rate=(notes,from,to=244)=>notes.filter(n=>n.b>=from&&n.b<to).reduce((sum,n)=>sum+(n.need||1),0)/(toSec(to)-toSec(from))
 const curve=sections.map((s,i)=>rate(full,s.b,sections[i+1]?.b))
 for(const [i,want] of [1.07,1.87,1.74,.68,2.01,1.84,1.97,.95].entries())assert.ok(Math.abs(curve[i]-want)<.06,'Density of '+sections[i].name+' '+curve[i])
 assert.ok(rate(full,112,128)<rate(full,128,144)&&rate(full,128,144)<rate(full,144,160),'The climb keeps climbing')
 // Hits follow the tune instead of repeating one pitch.
 assert.ok(full.filter((n,i)=>i&&n.tone===full[i-1].tone).length===0&&new Set(full.map(n=>n.tone)).size===5)
 // From the third act on, no bar repeats the one before it.
 const bar=b=>full.filter(n=>n.b>=b&&n.b<b+4).map(n=>[n.b-b,n.len,n.mash].join()).join(' ')
 for(let b=68;b<228;b+=4)assert.notEqual(bar(b),bar(b-4),'Bar repeats at '+b)
 assert.deepEqual(sections.flatMap((s,i)=>chart({from:s.b,to:sections[i+1]?.b})).map(n=>n.b),full.map(n=>n.b))
 for(let b=-3;b<lastBeatIndex;b+=.37)assert.ok(Math.abs(toBeat(toSec(b))-b)<1e-9)
 const maximum=notes=>notes.reduce((sum,n,i)=>sum+Math.round((n.len?1500:1000)*(1+Math.min(30,i+1)*.01)),0)

 // ---- Game ----
 fs.mkdirSync('check',{recursive:true})
 const br=await launch()
 const p=await br.newPage({viewport:{width:405,height:720},hasTouch:true})
 const errors=[]
 p.on('pageerror',e=>{errors.push(String(e));console.log(String(e).slice(0,350))})
 p.on('console',e=>{if(e.type()==='error'){errors.push(e.text());console.log(e.text().slice(0,420))}})
 await p.addInitScript(()=>{
  window.pulses=[]
  Object.defineProperty(navigator,'vibrate',{value:pattern=>{pulses.push(pattern);return true}})
 })
 await launch.openGame(p)
 await p.waitForSelector('#go:enabled',{timeout:60000})
 const read=()=>p.evaluate(()=>qa.read())
 const waitPlay=()=>p.waitForFunction(()=>window.qa?.read().state==='play',null,{timeout:30000})
 const go=async()=>{await p.evaluate(()=>{pulses.length=0});await p.click('#go');await waitPlay();await p.evaluate(()=>qa.step(qa.read().range[2]))}
 const finish=()=>p.evaluate(()=>qa.seek(qa.read().range[3]+.01))
 const home=async()=>{await p.click('#again');assert.equal((await read()).state,'menu')}
 const play=(ms=0)=>p.evaluate(ms=>{for(const n of qa.notes){if(n.mash){for(let i=0;i<n.need;i++){qa.step(n.s+i*.15);qa.down('a');qa.release('a')}qa.step(n.end+.01);continue}qa.step(n.s+ms/1000);qa.down('a');qa.step(n.end+(n.len?.01:ms/1000));qa.release('a')}},ms)

 assert.equal(await p.textContent('h1'),'胡子爱DJ');assert.match(await p.textContent('h2'),/I really want/)
 await go()
 assert.ok(Math.abs((await read()).audio-songEnd)<.05)
 // A perfect run, sampled for the pose, the target and the lighting.
 const run=await p.evaluate(()=>{
  const ctx=document.querySelector('#fx').getContext('2d'),{moveTo,lineTo,stroke}=ctx
  let xs=[],ys=[],box
  ctx.moveTo=function(x,y){xs=[x];ys=[y];moveTo.call(this,x,y)}
  ctx.lineTo=function(x,y){xs.push(x);ys.push(y);lineTo.call(this,x,y)}
  ctx.stroke=function(){if(this.strokeStyle==='#fffdf0'&&xs.length>20&&this.lineWidth===5)box=[Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)];stroke.call(this)}
  const out={rings:[],contact:[],tiers:[],looks:[],bad:0}
  const visit=t=>{const d=qa.dance(t);if(![d.pose,d.jump].every(Number.isFinite)||d.pose<0||d.pose>=20||d.jump<-1e-9||d.jump>1+1e-9)out.bad++;return d}
  for(const n of qa.notes){
   for(let k=1;k<8;k++)visit(n.s-.03*k)
   box=null;qa.seek(n.s-.09);if(box)out.rings.push([n.b,...box])
   qa.step(n.s);const above=visit(n.s).height
   if(n.mash){
    out.contact.push([n.b,above<1e-6])
    for(let i=0;i<n.need;i++){qa.step(n.s+i*.15);qa.down('a');qa.release('a')}
    for(let k=1;k<16;k++)visit(n.s+(n.end-n.s)*k/16)
    qa.seek(n.end+.001);continue
   }
   // He hangs over the record until it is pressed, and is on it within 46 ms.
   qa.down('a');out.contact.push([n.b,above>.7&&visit(n.s+.046).height<.01])
   if(n.len)for(let k=1;k<8;k++)visit(n.s+(n.end-n.s)*k/8)
   for(let k=1;k<n.len;k++)qa.step(qa.toSec(n.b+k)+.01)
   qa.step(n.end+.001);qa.release('a')
  }
  return out
 })
 assert.equal(run.bad,0,'Pose out of range')
 assert.deepEqual(run.contact.filter(([,ok])=>!ok),[],'Hang until the press, then land')
 assert.equal(run.rings.length,full.length,'Every note shows its ring')
 // During a frenzy the ring only marks the far end; the banner carries the cue.
 const tight=run.rings.filter(([beat,l,r,t,b])=>!full.some(n=>n.mash&&n.b===beat)&&(l<8||r>712||t<130||b>1190))
 assert.deepEqual(tight,[],'Target ring leaves the play area')
 assert.deepEqual(await read().then(r=>[r.score,r.combo,r.streak,r.strays,r.tier]),[maximum(full),152,152,0,3])
 const pulses=await p.evaluate(()=>window.pulses)
 const holds=full.filter(n=>n.len&&!n.mash),charges=full.filter(n=>n.mash)
 assert.equal(pulses.filter(p=>p===19).length,holds.reduce((sum,n)=>sum+n.len-1,0),'One pulse per inner beat')
 assert.equal(pulses.filter(p=>p===18).length,charges.reduce((sum,n)=>sum+n.need*.75,0),'A light pulse per charging tap')
 assert.equal(pulses.filter(p=>p!==19&&p!==18).length,full.length+holds.length+charges.reduce((sum,n)=>sum+n.need/4,0),'One contact per hit and tail')
 await finish()
 assert.equal((await read()).state,'end')
 assert.equal(await p.textContent('h1'),'全完美')
 assert.equal(await p.locator('#plot .perfect').count(),152)
 assert.equal(await p.locator('#acts .full').count(),8)
 assert.match(await p.textContent('#best'),/新纪录/)
 assert.equal(await p.evaluate(()=>localStorage.sfBest6),String(maximum(full)))

 // ---- Lighting follows the arrangement, not the player ----
 await go()
 const lights=await p.evaluate(()=>[1,31.6,32.6,80,100,113,155,162.5,164.6,180,210,236].map(b=>{qa.seek(qa.toSec(b));const {look,dim}=qa.read().backdrop;return [b,qa.read().section,look.map(v=>Math.round(v*100)/100),dim]}))
 const at=b=>lights.find(l=>l[0]===b)
 assert.deepEqual(lights.map(l=>l[1]),[0,0,1,2,3,4,4,4,5,5,6,7])
 assert.ok(at(31.6)[3]<.3&&at(162.5)[3]<.3,'Both rests go dark')
 assert.ok(at(32.6)[3]>.95&&at(164.6)[3]>.95,'The drop restores the lights')
 assert.deepEqual([80,100,113,155,180,210].map(b=>at(b)[2]),[[0,1,0,0],[1,0,0,0],[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]])
 await finish()
 assert.equal(await p.textContent('#trend'),'还没有命中')
 assert.equal((await read()).combo,0)

 // ---- Judging ----
 await go()
 const grades=await p.evaluate(()=>{
  const tap=s=>{qa.step(s);qa.down('a');qa.release('a')},index=b=>qa.notes.findIndex(n=>n.b===b)
  const timed=[18,19,20,21,27,28,29].map(index),offsets=[-.19,-.105,.105,.19,-.106,.106,.191]
  timed.forEach((i,k)=>tap(qa.notes[i].s+offsets[k]))
  return timed.map(k=>qa.notes[k].grade)
 })
 assert.deepEqual(grades,[.65,1,1,.65,.65,.65,0])
 // Release cue and judgement switch together on every bridge.
 for(const early of [true,false]){
  await finish();await go()
  const bridges=await p.evaluate(early=>qa.notes.filter(n=>n.len&&!n.mash).map(n=>{
   qa.step(n.s);qa.down('t');qa.step(n.end-(early?.181:.180));const cue=qa.read().releaseReady
   qa.release('t');qa.step(n.end+.02);return [cue,n.grade,qa.read().holding]}),early)
  assert.deepEqual(bridges,Array(holds.length).fill([!early,early?0:1,false]))
 }
 // Pause inside a four-beat bridge, pick it up again, and keep the note.
 await finish();await go()
 await p.evaluate(()=>{const n=qa.notes.find(n=>n.len===4&&!n.mash);qa.step(n.s);qa.down('a');qa.seek(n.s+.9)})
 await p.keyboard.press('Escape');assert.equal((await read()).state,'pause')
 await p.keyboard.press('Space')
 await p.waitForFunction(()=>document.querySelector('#beats').textContent==='按住')
 await p.keyboard.down('KeyF');assert.equal((await read()).state,'play')
 await p.evaluate(()=>qa.step(qa.notes.find(n=>n.len===4&&!n.mash).end-.1))
 await p.keyboard.up('KeyF');assert.equal((await read()).combo,1)
 // ---- Without a press he never touches the record, and flies on ----
 await finish();await go()
 const missed=await p.evaluate(()=>{const [,a,b]=qa.notes;let low=9;for(let t=a.s-.3;t<b.s;t+=.02){qa.step(t);low=Math.min(low,qa.dance(t).height)}return [a.grade,low>.7]})
 assert.deepEqual(missed,[0,true],'A miss stays in the air')
 // ---- The charge ----
 await finish();await go()
 const moves=await p.evaluate(()=>{
  const at=b=>qa.notes.find(n=>n.b===b),out={}
  const charge=(n,taps,after=0)=>{
   qa.step(n.s-.2);const s=qa.read().strays
   for(let i=0;i<taps;i++){qa.step(n.s-.1+i*.08);qa.down('a');qa.release('a')}
   qa.step(n.end+.01)
   for(let i=0;i<after;i++){qa.step(n.end+.1+i*.1);qa.down('a');qa.release('a')}
   return [n.grade,n.hits,qa.read().strays-s]
  }
  const before=qa.read().score;out.charge=[charge(at(132),3,2),charge(at(156),16),charge(at(200),1),charge(at(216),0)]
  out.bonus=qa.read().score-before
  return out
 })
 assert.deepEqual(moves.charge,[[.65,3,0],[1,16,0],[.65,1,0],[0,0,0]],'Charge')
 assert.ok(moves.bonus>8*80+1500+2*975,'Every extra tap scores')
 // ---- Every accepted press answers at once, whatever its timing ----
 await finish();await go()
 const answers=await p.evaluate(()=>{
  const start=AudioBufferSourceNode.prototype.start,heard=[]
  AudioBufferSourceNode.prototype.start=function(t=0,...a){heard.push(Math.max(0,t-this.context.currentTime));return start.call(this,t,...a)}
  const out=[-.15,-.08,0,.08,.15].map((late,i)=>{
   const n=qa.notes.filter(n=>!n.len)[8+3*i];qa.step(n.s-.2);heard.length=pulses.length=0
   qa.step(n.s+late);qa.down('a');qa.release('a')
   const landed={jump:Math.min(...Array.from({length:61},(_,ms)=>qa.dance(n.s+late+ms/1000).jump))}
   return [heard.length>0&&heard[0]===0,pulses.length,late>0||landed.jump<.02,qa.read().state]
  })
  AudioBufferSourceNode.prototype.start=start
  return out
 })
 assert.deepEqual(answers,Array(5).fill([true,1,true,'play']),'Sound, motor and landing follow the finger')
 // ---- The dancer leaves with the finger, and the choreography never runs backwards ----
 await finish();await go()
 const leaps=await p.evaluate(()=>[[15,-.1,1],[18,0,0],[20,-.06,0],[22,-.06,1],[32,-.12,0],[36,0,1],[54,-.06,0]].map(([b,early,hold])=>{
  const n=qa.notes.find(n=>n.b===b);let t=n.s+early
  if(hold){qa.step(n.s);qa.down('a');t=n.end+early;qa.step(t+.0001)}else{qa.step(t);qa.down('a')}
  qa.release('a')
  let last=qa.dance(t).b,landed=0,off=null,back=0
  for(let k=1;k<400&&off===null;k++){
   const m=qa.dance(t+k/1000)
   if(m.b<last-1e-9)back++
   last=m.b
   if(m.jump<.03)landed=k
   else if(landed&&m.height>.165)off=k
  }
  return [n.grade,off,back]
 }))
 for(const [grade,off,back] of leaps)assert.ok(grade&&off&&off<105&&!back,'Takeoff '+JSON.stringify(leaps))
 // The flight is one curve: no jolt in height, path or pose, even across a miss.
 await finish();await go()
 const flight=await p.evaluate(()=>{
  const at=b=>qa.notes.find(n=>n.b===b).s,out=[]
  for(const [b,next] of [[18,19],[33,34],[69,70],[84,85]]){
   qa.step(at(b));qa.down('a');qa.release('a')
   // Leave the next record alone and follow him past it.
   const t0=at(b)+.09,rows=[];for(let k=0;k<72;k++){const t=t0+k/120;qa.step(t);rows.push(qa.dance(t))}
   let speed=0,pose=0;for(let k=2;k<rows.length;k++){speed=Math.max(speed,Math.abs(rows[k].height-2*rows[k-1].height+rows[k-2].height)*120);pose=Math.max(pose,Math.abs(rows[k].pose-rows[k-1].pose))}
   out.push([b,+speed.toFixed(2),+pose.toFixed(3),qa.notes.find(n=>n.b===next).grade])
  }
  return out
 })
 for(const [,speed,pose] of flight)assert.ok(speed<1.6&&pose<.05,'Flight is smooth '+JSON.stringify(flight))
 // After a miss the next record is always there to be caught, even when the
 // finger is so late that it lands on the bridge behind the missed one.
 await finish();await go()
 const back=await p.evaluate(()=>{
  const out=[],at=b=>qa.notes.find(n=>n.b===b)
  for(const [missed,next,late] of [[35,36,.3],[43,44,.36],[51,52,.28],[64,65,.24],[69,70,.32]]){
   qa.step(at(missed).s+late);qa.down('a');qa.step(at(missed).s+late+.05);qa.release('a')
   const n=at(next);qa.step(n.s);qa.down('a');const h=qa.dance(n.s+.05).height
   qa.step(n.end+.001);qa.release('a');out.push([next,n.grade,h<.02,qa.read().strays])
  }
  return out
 })
 for(const [,grade,down,strays] of back)assert.ok((grade===1?down:grade===.65)&&!strays,'Back in after a miss '+JSON.stringify(back))
 // A consistently late run keeps the combo and proposes an offset.
 await finish();await go();await play(120);await finish()
 assert.equal(await p.textContent('h1'),'全连击')
 assert.equal(await p.textContent('#trend'),'平均晚 120 ms')
 await p.tap('#apply');assert.equal(await p.evaluate(()=>localStorage.sfOffset),'120')
 await p.evaluate(()=>{const i=document.querySelectorAll('#panel input')[1];i.value=0;i.dispatchEvent(new Event('input',{bubbles:true}))})

 // ---- Practice: each section starts just ahead of its first note ----
 const best=await p.evaluate(()=>localStorage.sfBest6)
 await home()
 for(const [i,s] of sections.entries()){
  await p.click('[data-practice]');await p.click('[data-part="'+i+'"]')
  assert.match(await p.textContent('h2'),new RegExp(s.name))
  await go()
  const own=chart({from:s.b,to:sections[i+1]?.b}),{range}=await read()
  assert.deepEqual(await p.evaluate(()=>qa.notes.map(n=>n.b)),own.map(n=>n.b))
  assert.ok(own[0].s-range[2]>1.4&&own[0].s-range[2]<4.2,'Count-in for '+s.name)
  await play();await finish()
  const end=await read();assert.deepEqual([end.state,end.score,end.acc],['end',maximum(own),1])
  await home()
 }
 assert.equal(await p.evaluate(()=>localStorage.sfBest6),best)
 await p.click('[data-practice]');await p.click('[data-part="-1"]')
 // ---- Easy keeps its own record ----
 await p.click('[data-level=easy]');assert.match(await p.textContent('#best'),/000000/)
 await go();await play();await finish()
 assert.equal((await read()).score,maximum(easy))
 assert.equal(await p.evaluate(()=>localStorage.sfBest6Easy),String(maximum(easy)))
 assert.equal(await p.evaluate(()=>localStorage.sfBest6),best)
 // Tapping along between the notes costs a beginner nothing.
 await go();await p.evaluate(()=>{const [a,b]=qa.notes;qa.step(a.s);qa.down('a');qa.release('a');qa.step((a.s+b.s)/2);qa.down('a');qa.release('a')})
 assert.deepEqual(await p.evaluate(()=>[qa.read().combo,qa.read().strays]),[1,0],'Easy forgives strays')
 // ---- Loudness of the hits: chosen up front or while paused, and remembered ----
 const pressed=()=>p.locator('#volume [aria-pressed=true]').allTextContents()
 await p.click('#pause');assert.deepEqual(await pressed(),['中'])
 await p.click('#volume >> text="大"');assert.deepEqual(await pressed(),['大'])
 assert.equal((await read()).state,'pause')
 assert.deepEqual(await p.evaluate(()=>[localStorage.sfHitVolume,document.querySelector('#panel input').value]),['1.8','180'])
 await p.click('#again');await waitPlay();await finish()
 assert.equal(await p.evaluate(()=>{const i=document.querySelector('#panel input');i.value=50;i.dispatchEvent(new Event('input',{bubbles:true}));return localStorage.sfHitVolume}),'0.5')
 // ---- Touch, keyboard, reduced motion ----
 await home();await p.click('[data-level=full]');await go()
 await p.evaluate(()=>qa.seek(qa.notes[0].s));await p.keyboard.press('Space');assert.equal((await read()).combo,1)
 await p.evaluate(()=>qa.seek(qa.notes[1].s));await p.touchscreen.tap(180,420);assert.equal((await read()).combo,2)
 await p.emulateMedia({reducedMotion:'reduce'})
 await p.evaluate(()=>{for(const b of [31.5,100,150,200,240])qa.seek(qa.toSec(b))})
 assert.equal((await read()).handFX,0)
 // ---- Tall phone: the bars outside the 9:16 stage are playable too ----
 const context=await br.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true})
 const phone=await context.newPage()
 phone.on('pageerror',e=>errors.push(String(e)))
 await launch.openGame(phone);await phone.waitForSelector('#go:enabled',{timeout:60000})
 const box=await phone.locator('main').boundingBox()
 assert.ok(box.y>60&&box.y+box.height<790&&Math.abs(box.width-390)<1)
 await phone.tap('#go');await phone.waitForFunction(()=>window.qa?.read().state==='play',null,{timeout:30000})
 for(const [i,y] of [[0,830],[1,14],[2,500]]){
  await phone.evaluate(i=>qa.seek(qa.notes[i].s),i);await phone.touchscreen.tap(200,y)
  assert.equal(await phone.evaluate(()=>qa.read().combo),i+1,'Tap at y='+y)
 }
 assert.equal(await phone.evaluate(()=>matchMedia('(pointer: coarse)').matches&&qa.read().renderWidth<=540),true,'Phones start light')
 await phone.tap('#pause');assert.equal(await phone.evaluate(()=>qa.read().state),'pause')
 // ---- Opening: shown from the front page, one tap skips it ----
 const show=await context.newPage()
 show.on('pageerror',e=>errors.push(String(e)))
 await launch.openGame(show,'','#qa-opening');await show.waitForSelector('#go:enabled',{timeout:60000})
 const state=()=>show.evaluate(()=>({...qa.read(),t:qa.time()}))
 const playing=()=>show.waitForFunction(()=>qa.read().state==='play',null,{timeout:30000})
 await show.tap('#go');await playing();await show.waitForTimeout(900)
 let now=await state();assert.ok(now.opening&&now.t<-3,'Opening runs ahead of the song')
 await show.tap('#pause');now=await state();assert.equal(now.state,'pause')
 await show.tap('#go');await playing();assert.ok((await state()).opening,'Pause keeps the opening')
 await show.touchscreen.tap(200,500);await show.waitForFunction(()=>!qa.read().opening&&qa.read().state==='play')
 now=await state();assert.ok(now.t>-.5&&now.t<2&&now.strays===0&&now.combo===0,'Skip starts the song cleanly')
 // Later frames are identical with and without it: every borrowed bone,
 // light and material is handed back.
 const still=t=>show.evaluate(t=>{qa.render(t);qa.render(t);return [...document.querySelectorAll('canvas')].map(c=>c.toDataURL())},t)
 await show.evaluate(()=>qa.step(0));const plain=[await still(2.6),await still(20)]
 await show.evaluate(()=>qa.opening());await playing();now=await state();assert.ok(now.opening)
 await show.evaluate(()=>{for(let t=-10.9;t<1.4;t+=.23)qa.seek(t)})
 const after=[await still(2.6),await still(20)]
 assert.deepEqual(after.map((x,i)=>x.map((y,j)=>y===plain[i][j])),plain.map(x=>x.map(()=>true)),'Opening leaves the stage untouched')
 await show.emulateMedia({reducedMotion:'reduce'});await show.evaluate(()=>{for(const t of [-10,-6,-3.4,-1,.5])qa.seek(t)})
 await context.close()
 // ---- Sandboxed previews block blob: and network requests ----
 const boxed=await br.newPage({viewport:{width:405,height:720}})
 boxed.on('pageerror',e=>errors.push(String(e)))
 boxed.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,300))})
 await boxed.route('http://localhost/**',r=>r.fulfill({path:'index.html',contentType:'text/html; charset=utf-8',
  headers:{'content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'"}}))
 await boxed.goto('http://localhost/index.html#qa');await boxed.waitForSelector('#go:enabled',{timeout:60000})
 await boxed.click('#go');await boxed.waitForFunction(()=>window.qa?.read().state==='play',null,{timeout:30000})
 assert.deepEqual(errors,[]);console.log('OK')
 await br.close()
})().catch(e=>{console.error(e);process.exit(1)})
