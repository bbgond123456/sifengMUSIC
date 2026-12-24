const launch=require('./check/browser.cjs'),assert=require('node:assert/strict'),fs=require('fs')
;(async()=>{
 const {chart,sections,toSec,toBeat,songEnd,lastBeatIndex}=await import('./rhythm/score.js')
 const beats=JSON.parse(fs.readFileSync('rhythm/beats.json'))
 // ---- Chart ----
 const full=chart(),easy=chart({easy:true})
 assert.deepEqual([beats.length,full.length,easy.length],[244,195,165])
 for(const [i,b] of beats.entries())if(i)assert.ok(b.time-beats[i-1].time>.45&&b.time-beats[i-1].time<.475,'Beat spacing at '+i)
 for(const notes of [full,easy])for(const [i,n] of notes.entries()){
  assert.equal(n.s,toSec(n.b));assert.equal(n.end,toSec(n.b+n.len))
  if(i)assert.ok(n.s-notes[i-1].end>.22,'Notes too close at beat '+n.b)
 }
 assert.deepEqual([...new Set(full.filter(n=>n.len).map(n=>n.len))].sort(),[1,2,4])
 assert.ok(Math.max(...full.map(n=>n.run||0))<=6)
 // Difficulty rises, breathes and rises again. Taps per second for each act.
 const rate=(notes,from,to=244)=>notes.filter(n=>n.b>=from&&n.b<to).reduce((sum,n)=>sum+(n.need||1),0)/(toSec(to)-toSec(from))
 const curve=sections.map((s,i)=>rate(full,s.b,sections[i+1]?.b))
 for(const [i,want] of [1.2,1.9,1.8,.95,2.25,2.05,2.65,1.1].entries())assert.ok(Math.abs(curve[i]-want)<.06,'Density of '+sections[i].name+' '+curve[i])
 assert.ok(rate(full,112,128)<1.7&&rate(full,128,144)>2.2&&rate(full,144,160)>3,'The climb keeps climbing')
 // From the third act on, no bar repeats the one before it.
 const bar=b=>full.filter(n=>n.b>=b&&n.b<b+4).map(n=>[n.b-b,n.len,n.flick,n.echo,n.mash].join()).join(' ')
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

 assert.match(await p.textContent('h2'),/全曲/)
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
   qa.step(n.s);out.contact.push(visit(n.s).jump)
   if(n.mash){
    for(let i=0;i<n.need;i++){qa.step(n.s+i*.15);qa.down('a');qa.release('a')}
    for(let k=1;k<16;k++)visit(n.s+(n.end-n.s)*k/16)
    qa.seek(n.end+.001);continue
   }
   qa.down('a')
   if(n.len)for(let k=1;k<8;k++)visit(n.s+(n.end-n.s)*k/8)
   for(let k=1;k<n.len;k++)qa.step(qa.toSec(n.b+k)+.01)
   qa.step(n.end+.001);qa.release('a')
  }
  return out
 })
 assert.equal(run.bad,0,'Pose out of range')
 assert.ok(run.contact.every(j=>Math.abs(j)<1e-6),'Dancer airborne on a beat')
 assert.equal(run.rings.length,full.filter(n=>!n.echo).length,'Every note but the echoes shows its ring')
 const tight=run.rings.filter(([,l,r,t,b])=>l<8||r>712||t<130||b>1190)
 assert.deepEqual(tight,[],'Target ring leaves the play area')
 assert.deepEqual(await read().then(r=>[r.score,r.combo,r.streak,r.strays,r.tier]),[maximum(full),195,195,0,3])
 const pulses=await p.evaluate(()=>window.pulses)
 const holds=full.filter(n=>n.len&&!n.mash),charges=full.filter(n=>n.mash)
 assert.equal(pulses.filter(p=>p===19).length,holds.reduce((sum,n)=>sum+n.len-1,0),'One pulse per inner beat')
 assert.equal(pulses.filter(p=>p===12).length,charges.reduce((sum,n)=>sum+n.need-1,0),'A light pulse per charging tap')
 assert.equal(pulses.filter(p=>p!==19&&p!==12).length,full.length+holds.length+charges.length,'One contact per hit and tail')
 await finish()
 assert.equal((await read()).state,'end')
 assert.equal(await p.textContent('h1'),'全完美')
 assert.equal(await p.locator('#plot .perfect').count(),195)
 assert.equal(await p.locator('#acts .full').count(),8)
 assert.match(await p.textContent('#best'),/新纪录/)
 assert.equal(await p.evaluate(()=>localStorage.sfMoves),String(maximum(full)))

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
  const timed=[18,19,20,21,22,27,28].map(index),offsets=[-.16,-.085,.085,.16,-.086,.086,.161]
  timed.forEach((i,k)=>tap(qa.notes[i].s+offsets[k]))
  // Midway between two half beats the earlier note wins, just after it the later.
  const i=index(38),j=index(48);tap((qa.notes[i].s+qa.notes[i+1].s)/2);tap((qa.notes[j].s+qa.notes[j+1].s)/2+.001)
  return [...timed,i,j,j+1].map(k=>qa.notes[k].grade)
 })
 assert.deepEqual(grades,[.65,1,1,.65,.65,.65,0,.65,0,.65])
 // Release cue and judgement switch together on every bridge.
 for(const early of [true,false]){
  await finish();await go()
  const bridges=await p.evaluate(early=>qa.notes.filter(n=>n.len&&!n.mash).map(n=>{
   qa.step(n.s);qa.down('t');qa.step(n.end-(early?.141:.140));const cue=qa.read().releaseReady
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
 // ---- The three moves ----
 await finish();await go()
 const moves=await p.evaluate(()=>{
  const at=b=>qa.notes.find(n=>n.b===b),out={}
  const touch=(type,y=500)=>({type,clientX:200,clientY:y})
  const swipe=(n,late,...moves)=>{
   const before=qa.read();qa.step(n.s+late);qa.down('p1',touch('pointerdown'))
   for(const [t,y] of moves){qa.step(n.s+late+t);qa.slide('p1',touch('pointermove',y))}
   qa.step(n.s+late+.4);qa.release('p1',touch('pointerup',moves.at(-1)?.[1]??500))
   return [n.grade,!!n.flicked,qa.read().strays-before.strays]
  }
  out.leap=[
   swipe(at(66),0,[.05,440]),swipe(at(74),0),swipe(at(78),0,[.05,497]),swipe(at(80),0,[.35,400]),swipe(at(82),.12,[.05,440])]
  // Tapping along with the lesson is free. Before it, a stray still counts.
  const quiet=qa.read()
  for(const b of [96,97,98,99]){qa.step(qa.toSec(b)+.01);qa.down('a');qa.release('a')}
  out.listen=[qa.read().strays-quiet.strays]
  for(const b of [100,101,102]){qa.step(at(b).s);qa.down('a');qa.release('a')}
  out.echo=[100,101,102].map(b=>at(b).grade)
  qa.step(qa.toSec(103)+.1);qa.down('a');qa.release('a');out.late=qa.read().strays-quiet.strays
  const charge=(n,taps,after=0)=>{
   qa.step(n.s-.2);const s=qa.read().strays
   for(let i=0;i<taps;i++){qa.step(n.s-.1+i*.08);qa.down('a');qa.release('a')}
   qa.step(n.end+.01)
   for(let i=0;i<after;i++){qa.step(n.end+.1+i*.1);qa.down('a');qa.release('a')}
   return [n.grade,n.hits,qa.read().strays-s]
  }
  out.charge=[charge(at(132),3,2),charge(at(156),16),charge(at(216),2)]
  return out
 })
 assert.deepEqual(moves.leap,[[1,true,0],[.65,false,0],[.65,false,0],[.65,false,0],[.65,true,0]],'Swipe')
 assert.deepEqual([moves.listen,moves.echo,moves.late],[[0],[1,1,1],1],'Listen and answer')
 assert.deepEqual(moves.charge,[[.65,3,0],[1,16,0],[0,2,0]],'Charge')
 // A consistently late run keeps the combo and proposes an offset.
 await finish();await go();await play(95);await finish()
 assert.equal(await p.textContent('h1'),'全连击')
 assert.equal(await p.textContent('#trend'),'平均晚 95 ms')
 await p.tap('#apply');assert.equal(await p.evaluate(()=>localStorage.sfOffset),'95')
 await p.evaluate(()=>{const i=document.querySelectorAll('#panel input')[1];i.value=0;i.dispatchEvent(new Event('input',{bubbles:true}))})

 // ---- Practice: each section starts just ahead of its first note ----
 const best=await p.evaluate(()=>localStorage.sfMoves)
 await home()
 for(const [i,s] of sections.entries()){
  await p.click('[data-practice]');await p.click('[data-part="'+i+'"]')
  assert.match(await p.textContent('h2'),new RegExp(s.name))
  await go()
  const own=chart({from:s.b,to:sections[i+1]?.b}),{range}=await read()
  assert.deepEqual(await p.evaluate(()=>qa.notes.map(n=>n.b)),own.map(n=>n.b))
  assert.ok(own[0].s-range[2]>1.4&&own[0].s-range[2]<(own[0].echo?6.2:4.2),'Count-in for '+s.name)
  await play();await finish()
  const end=await read();assert.deepEqual([end.state,end.score,end.acc],['end',maximum(own),1])
  await home()
 }
 assert.equal(await p.evaluate(()=>localStorage.sfMoves),best)
 await p.click('[data-practice]');await p.click('[data-part="-1"]')
 // ---- Easy keeps its own record ----
 await p.click('[data-level=easy]');assert.match(await p.textContent('#best'),/000000/)
 await go();await play();await finish()
 assert.equal((await read()).score,maximum(easy))
 assert.equal(await p.evaluate(()=>localStorage.sfMovesEasy),String(maximum(easy)))
 assert.equal(await p.evaluate(()=>localStorage.sfMoves),best)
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
 // A real finger: press, swipe up, lift.
 const cdp=await context.newCDPSession(phone),finger=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:200,y}]})
 await phone.evaluate(()=>qa.seek(qa.notes.find(n=>n.flick).s))
 await finger('touchStart',600);await finger('touchMove',560);await finger('touchMove',500);await finger('touchEnd')
 assert.deepEqual(await phone.evaluate(()=>{const n=qa.notes.find(n=>n.flick);return [n.grade,n.flicked]}),[1,true],'Finger swipe')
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
