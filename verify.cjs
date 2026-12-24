const launch=require('./check/browser.cjs'),assert=require('node:assert/strict'),fs=require('fs')
;(async()=>{
 fs.mkdirSync('check',{recursive:true})
 const br=await launch()
 const p=await br.newPage({viewport:{width:405,height:720},hasTouch:true})
 const errors=[]
 p.on('pageerror',e=>{errors.push(String(e));console.log(String(e).slice(0,350))})
 p.on('console',e=>{if(e.type()==='log')console.log(e.text());if(e.type()==='error'){errors.push(e.text());console.log(e.text().slice(0,420))}})
 await p.addInitScript(()=>{
  window.pulses=[]
  Object.defineProperty(navigator,'vibrate',{value:pattern=>{pulses.push(pattern);return true}})
 })
 await launch.openGame(p,'?chart=fast')
 const shot=async name=>p.screenshot({path:'check/'+name+'.jpg',quality:93})
 await p.waitForSelector('#go:enabled',{timeout:60000});await p.evaluate(()=>qa.seek(0));await shot('menu')
 await p.tap('#go');await p.waitForFunction(()=>window.qa?.read().state==='play',null,{timeout:15000})
 const read=()=>p.evaluate(()=>qa.read())
 console.log(await read());assert.equal((await read()).audio,16)
 await p.keyboard.press('Escape');assert.equal((await read()).state,'pause');await p.tap('#go')
 const waitPlay=()=>p.waitForFunction(()=>qa.read().state==='play')
 assert.equal((await read()).state,'resume')
 await waitPlay()
 let notes=await p.evaluate(()=>qa.notes)
 let events=notes.flatMap(n=>[[n.s,'down'],[n.end+.01,'up']])
 const run=async t=>{const todo=[];while(events.length&&events[0][0]<=t+1e-6)todo.push(events.shift())
  await p.evaluate(([todo,t])=>{for(let [s,k] of todo){qa.step(s);if(k=='down')qa.down('auto');else qa.release('auto')}qa.seek(t)},[todo,t])}
 for(const [j,t] of [1.3,2.5,2.64,notes[0].s,2.765,2.98,3.13,notes[1].s,3.46,3.88,4.38,5.7,7.95,8.29,8.62,9.18,9.31,11.24,13.11,15.74,16.05].entries()){
  if(j===15)await run(8.802) // middle kick of the first bridge
  if(j===19)await run(14.43) // sample the second bridge before advancing to its tail
  if(j===18){
   for(const fastTime of [11.40,11.55,12.64,12.81,12.97]){
    await run(fastTime);await shot('fast-'+fastTime)
   }
  }
  await run(t);await shot('test'+j)
  if([10,11,12,19].includes(j)){
   assert.equal((await read()).tier,({10:0,11:1,12:2,19:3})[j])
  }
  if(j===3){
   // Only the pose stops on Perfect. It must catch up within a half-beat.
   const phases=await p.evaluate(()=>[0,.034,.12,.15].map(dt=>qa.dance(qa.notes[0].s+dt)))
   assert.ok(Math.abs(phases[0].b-phases[1].b)<1e-8)
   assert.ok(phases[1].compression<0&&phases[2].compression>0)
   assert.ok(Math.abs(phases[3].b-.15/(notes[1].s-notes[0].s))<1e-6)
  }

  if(j===18){
   const fast=await p.evaluate(()=>qa.notes.filter(n=>[18,18.5,21,21.5].includes(n.b)).map(n=>qa.dance(n.s)))
   assert.deepEqual(fast.map(e=>e.contact),[18,18.5,21,21.5])
   assert.ok(fast.every(e=>e.life>0&&e.life<.20))
  }
  if(j===14||j===15)assert.equal((await read()).releaseReady,j===15)
  if(j===11||j===14||j===19){
   const clip=await p.evaluate(t=>Math.floor(qa.dance(t).pose),t)
   assert.equal(clip,({11:11,14:12,19:13})[j])
  }
 }
 console.log(await read());assert.equal((await read()).acc,1);assert.equal((await read()).score,30700)
 assert.equal((await read()).streak,26)
 assert.equal(await p.locator('#plot .perfect').count(),26)
 assert.equal(await p.textContent('h1'),'全完美')
 assert.match(await p.textContent('#best'),/新纪录/)
 const pulses=await p.evaluate(()=>window.pulses)
 assert.deepEqual(pulses[0],[36,20,18])
 assert.ok(pulses.includes(26)&&pulses.includes(17)&&pulses.filter(p=>p===19).length===2)
 assert.deepEqual(pulses.filter(p=>Array.isArray(p)&&p[0]!==36),[[24,16,30],[42,22,29],[24,16,30],[42,22,29]])
 assert.equal((await read()).state,'end')
 await p.tap('#go');await p.waitForFunction(()=>qa.read().state==='play')
 await p.evaluate(()=>qa.seek(qa.notes[0].s))
 await p.keyboard.press('Space');assert.equal((await read()).combo,1)
 await p.evaluate(()=>qa.seek(qa.notes[1].s));await p.touchscreen.tap(180,420);assert.equal((await read()).combo,2)
 await p.evaluate(()=>{const n=qa.notes.find(n=>n.len);qa.seek(n.s);qa.down('a');qa.seek(n.s+.21);qa.release('a');qa.seek(16.01)})
 assert.equal((await read()).acc,2/notes.length)
 assert.equal(await p.locator('#plot .miss').count(),24)
 assert.match(await p.textContent('#tip'),/松早/)
 const retry=async()=>{await p.click('#go');await waitPlay()}
 await p.tap('#settings');await p.tap('#vibrate');await p.tap('#settings')
 const pulseCount=await p.evaluate(()=>pulses.length)
 await retry()
 const grades=await p.evaluate(()=>{
  const tap=s=>{qa.step(s);qa.down('auto');qa.release('auto')}
  const timings=[-.16,-.085,.085,.16,-.086,.086,.161]
  timings.forEach((d,i)=>tap(qa.notes[i].s+d))
  // At 18.0 the earlier note wins a tie. At 21.0 a later press goes to 21.5.
  const i=qa.notes.findIndex(n=>n.b===18),j=qa.notes.findIndex(n=>n.b===21)
  tap((qa.notes[i].s+qa.notes[i+1].s)/2)
  tap((qa.notes[j].s+qa.notes[j+1].s)/2+.001)
  return [...qa.notes.slice(0,7),qa.notes[i],qa.notes[j],qa.notes[j+1]].map(n=>n.grade)
 })
 assert.deepEqual(grades,[.65,1,1,.65,.65,.65,0,.65,0,.65])
 assert.equal((await read()).strays,0)
 assert.equal(await p.evaluate(()=>pulses.length),pulseCount)
 await p.evaluate(()=>qa.seek(16.01));await shot('mixed')
 await retry()
 await p.evaluate(()=>{
  const n=qa.notes.find(n=>n.len)
  qa.step(n.s);qa.down('auto');qa.seek(n.s+.4)
 })
 assert.equal(await p.evaluate(()=>Math.floor(qa.dance(qa.time()).pose)),4)
 await p.keyboard.press('Escape')
 await p.keyboard.press('Space')
 await p.waitForFunction(()=>document.querySelector('#beats').textContent==='按住')
 assert.equal((await read()).state,'resume')
 await shot('regrab')
 await p.keyboard.down('KeyF')
 assert.equal((await read()).state,'play')
 await p.evaluate(()=>qa.step(qa.notes.find(n=>n.len).end-.14))
 await p.keyboard.up('KeyF')
 assert.equal((await read()).combo,1)
 await p.evaluate(()=>qa.step(16.01))
 await retry()
 await p.evaluate(()=>{
  for(const n of qa.notes){qa.step(n.s+.095);qa.down('auto');qa.step(n.end+.095);qa.release('auto')}
  qa.seek(16.01)
 })
 assert.equal((await read()).streak,0)
 assert.deepEqual(await p.evaluate(()=>[5.7,8.62,15.74].map(t=>Math.floor(qa.dance(t).pose))),[10,4,13])
 assert.equal(await p.textContent('h1'),'全连击')
 assert.equal(await p.textContent('#trend'),'平均晚 95 ms')
 assert.match(await p.textContent('#tip'),/95 ms/)
 assert.equal(await p.locator('#plot .good').count(),26)
 await shot('late')
 await p.tap('#apply')
 assert.equal(await p.evaluate(()=>localStorage.sfOffset),'95')
 assert.equal(await p.locator('#panel input').nth(1).inputValue(),'95')
 assert.equal(await p.textContent('#tip'),'下一局判定偏移 +95 ms')
 await retry()
 await p.evaluate(()=>qa.seek(16.01))
 assert.equal(await p.evaluate(()=>Math.floor(qa.dance(15.74).pose)),6)
 assert.equal(await p.textContent('#trend'),'还没有命中')
 assert.equal(await p.locator('#plot .miss').count(),26)
 assert.equal(await p.isVisible('#apply'),false)
 // Both phrases progress through the same continuous four seconds of animation.
 const dances=await p.evaluate(()=>[0,8].map(start=>{
  const times=qa.notes.slice(start,start+4).map(n=>n.s)
  return {
   clips:times.map(t=>Math.floor(qa.dance(t+.26).pose)),
   joins:times.slice(1).map(t=>qa.dance(t+.001).pose-qa.dance(t-.001).pose)
  }
 }))
 for(const d of dances){
  assert.deepEqual(d.clips,[14,15,16,17])
  assert.ok(d.joins.every(delta=>delta>0&&delta<.005))
 }
 // The cue and the actual tail judgement must switch together on both bridges.
 for(const early of [true,false]){
  await retry()
  const bridges=await p.evaluate(early=>{
   const states=[]
   for(const n of qa.notes.filter(note=>note.len)){
    qa.step(n.s);qa.down('test')
    qa.step(n.end-(early?.141:.140))
    const cue=qa.read().releaseReady
    qa.release('test')
    qa.step(n.end+.02)
    states.push([cue,n.grade,qa.read().holding])
   }
   qa.step(16.01)
   return states
  },early)
  assert.deepEqual(bridges,Array(2).fill([!early,early?0:1,false]))
 }
 // Start fresh on the short chart and replay the same landing at five offsets.
 await p.evaluate(()=>{localStorage.removeItem('sfVibrate');localStorage.removeItem('sfOffset')})
 await launch.openGame(p,'?sample=1')
 await p.waitForSelector('#go:enabled',{timeout:60000})
 await p.evaluate(()=>qa.seek(0))
 await shot('sample-menu')
 for(const ms of [-150,-80,0,80,150]){
  await retry()
  const press=await p.evaluate(ms=>{
   pulses.length=0
   const t=qa.notes[0].s+ms/1000
   qa.step(t);qa.down('tap');qa.release('tap');qa.seek(t+.010)
   return {lit:qa.read().impactVisible,grade:qa.notes[0].grade,...qa.dance(t+.010),count:pulses.length}
  },ms)
  assert.equal(press.grade,Math.abs(ms)<=85?1:.65)
  assert.equal(press.count,ms<0?0:1)
  assert.equal(press.lit,ms>=0&&ms<150)
  if(ms<0){
   assert.ok(press.jump>0)
   assert.equal(press.contact,undefined)
   assert.equal(press.compression,0)
  }else assert.equal(press.contact,0)
  await shot('press'+ms)
  if(ms===-80){
   await p.keyboard.press('Escape')
   assert.equal((await read()).state,'pause')
   await p.tap('#go');await waitPlay()
   assert.equal(await p.evaluate(()=>pulses.length),0)
  }
  const contact=await p.evaluate(ms=>{
   const t=qa.notes[0].s+Math.max(0,ms)/1000+.016
   qa.seek(t);qa.step(t+.001)
   return {lit:qa.read().impactVisible,...qa.dance(t),count:pulses.length,combo:qa.read().combo}
  },ms)
  assert.equal(contact.count,1);assert.equal(contact.combo,1)
  assert.equal(contact.contact,0);assert.ok(contact.compression<0)
  assert.equal(contact.departed,ms===150)
  assert.equal(contact.lit,!contact.departed)
  if(ms<=0)assert.ok(contact.jump<1e-6)
  if(ms===-80)await shot('press-contact')
  await p.evaluate(()=>{
   for(const n of qa.notes.slice(1)){qa.step(n.s);qa.down('a');qa.release('a')}
   qa.seek(6.76)
  })
  const end=await read()
  assert.equal(end.state,'end');assert.equal(end.combo,9);assert.equal(end.notes,9)
  assert.equal(await p.evaluate(()=>pulses.length),9)
 }
 assert.equal(await p.evaluate(()=>localStorage.sfDrop),'30700')
 assert.equal(await p.evaluate(()=>localStorage.sfDropSample),'9450')
 // Check the actual projected white cue, including the bridge turn under
 // the contact zoom. A clipped canvas would hide out-of-range vertices.
 await launch.openGame(p,'?look=1')
 await p.waitForSelector('#go:enabled',{timeout:60000})
 await p.evaluate(()=>qa.seek(0))
 assert.match(await p.textContent('h2'),/舞台小样/)
 await retry()
 const chart=await p.evaluate(()=>qa.notes)
 const beats=require('./rhythm/beats.json')
 assert.equal(beats.length,28)
 assert.equal(chart.length,24)
 assert.deepEqual(chart.flatMap(n=>Array.from({length:n.len+1},(_,j)=>n.b+j)),beats.map((_,i)=>i))
 for(const n of chart){
  assert.equal(n.s,beats[n.b].time)
  assert.equal(n.end,beats[n.b+n.len].time)
 }
 const edges=await p.evaluate(()=>{
  const ctx=document.querySelector('#fx').getContext('2d')
  let xs=[],edge,segments
  const {moveTo,lineTo,stroke}=ctx
  ctx.moveTo=function(x,y){xs=[x];moveTo.call(this,x,y)}
  ctx.lineTo=function(x,y){xs.push(x);lineTo.call(this,x,y)}
  ctx.stroke=function(){
   if(this.getLineDash().length)segments=this.strokeStyle
   if(this.strokeStyle==='#fffdf0'&&xs.length>20)
    edge=Math.min(Math.min(...xs),720-Math.max(...xs))-this.lineWidth/2
   stroke.call(this)
  }
  const samples=[]
  for(const n of qa.notes){
   qa.step(n.s);qa.down('a')
   if(n.len||n.b===8||n.b===18){
    for(const dt of n.len?[0,.15,.29,.48,.8]:[0]){
     segments=edge=null
     qa.seek(n.s+dt)
     samples.push({beat:n.b,dt,edge,segments})
    }
   }
   qa.step(n.end+.01);qa.release('a')
  }
  qa.seek(16.01)
  return samples
 })
 console.log('Stage cue margins at 720 px',edges)
 assert.equal(edges.length,12)
 for(const {beat,dt,segments} of edges){
  assert.equal(segments,beat===12||beat===24?(dt===.8?'#ffdd67':'#ff75bc'):null)
 }
 assert.ok(edges.every(s=>s.edge>=720*.04))
 assert.equal((await read()).score,28180)
 assert.equal((await read()).combo,24)
 // Background motion must follow song time, including a paused bridge
 // release and the reduced-motion fallback. Gameplay uses the same chart.
 assert.equal((await read()).concert,undefined)
 await launch.openGame(p,'?concert=1')
 await p.waitForSelector('#go:enabled',{timeout:60000})
 await p.evaluate(()=>qa.seek(0))
 assert.match(await p.textContent('h2'),/共鸣舞台/)
 await retry()
 const concert=await p.evaluate(()=>{
  const cues=[]
  for(const n of qa.notes){
   qa.step(n.s);qa.down('a')
   if(n.b===12){
    qa.seek(n.s+.02);cues.push(qa.read().concert)
    qa.seek(n.end-.08);qa.release('a')
    for(const dt of [-.04,.16,.16,.35]){
     qa.seek(n.end+dt);cues.push(qa.read().concert)
    }
   }else{qa.step(n.end+.01);qa.release('a')}
  }
  return cues
 })
 assert.ok(concert[0].active&&concert[0].drive>0)
 assert.equal(concert[1].rush,0)
 assert.ok(concert[2].rush>.45)
 assert.deepEqual(concert[2],concert[3])
 assert.equal(concert[4].rush,0)
 assert.equal((await read()).score,28180)
 await p.emulateMedia({reducedMotion:'reduce'})
 await p.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
 await p.evaluate(()=>qa.seek(15.55))
 assert.equal((await read()).concert.active,false)
 // Default variation keeps the measured kicks, short holds and triplets.
 await p.emulateMedia({reducedMotion:'no-preference'})
 await launch.openGame(p)
 await p.waitForSelector('#go:enabled',{timeout:60000})
 await p.evaluate(()=>qa.seek(0))
 await retry()
 const remix=await p.evaluate(()=>{
  const stages=[],turns=[],gestures=[],lights=[]
  for(const [i,n] of qa.notes.entries()){
   qa.step(n.s);qa.down('a')
   if(n.len)turns.push(Math.floor(qa.dance(n.s+.14).pose))
   if(n.burst===2)gestures.push([-.001,.001].map(d=>qa.dance(n.s+d).pose))
   qa.step(n.end-.06*(n.len>0));qa.release('a')
   if(i===4){qa.seek(n.end-.02);stages.push(qa.read().stage)}
   if([4,9,19].includes(i)){
    qa.seek(n.end+.2);stages.push(qa.read().stage)
    qa.seek(n.end+.41);stages.push(qa.read().stage);lights.push(qa.read().handFX)
   }
  }
  qa.seek(16.01)
  return {stages,turns,gestures,lights,holds:qa.notes.filter(n=>n.len).map(n=>n.len),
   bursts:qa.notes.filter(n=>n.burst).map(n=>n.burst),score:qa.read().score}
 })
 assert.equal(remix.score,31830)
 assert.deepEqual(remix.turns,[4,12,4,12])
 assert.ok(remix.lights.every(n=>n>0))
 assert.equal(remix.gestures.length,4)
 for(const [i,[a,b]] of remix.gestures.entries()){
  assert.equal(Math.floor(a),18+i%2)
  assert.ok(b>=a&&b-a<.01,'Arm reset on middle tap')
 }
 assert.deepEqual(remix.holds,[1,2,1,2])
 assert.deepEqual(remix.bursts,[1,2,3,1,2,3,1,2,3,1,2,3])
 assert.equal(remix.stages[0],0)
 for(let i=0;i<3;i++){
  assert.ok(remix.stages[2*i+1]>i&&remix.stages[2*i+1]<i+1)
  assert.equal(remix.stages[2*i+2],i+1)
 }
 await retry()
 await p.evaluate(()=>{
  qa.seek(0)
  for(const n of qa.notes.slice(0,5)){
   qa.step(n.s);qa.down('a');qa.step(n.end);qa.release('a')
  }
  qa.seek(qa.notes[5].s+.2)
 })
 assert.equal((await read()).combo,0)
 assert.equal((await read()).tier,0)
 assert.equal((await read()).stage,1)
 assert.equal(await p.evaluate(()=>localStorage.sfRemix),'31830')
 await p.emulateMedia({reducedMotion:'reduce'})
 // The styling preview never starts audio or writes a result.
 const saved=await p.evaluate(()=>localStorage.sfKick)
 await launch.openGame(p,'?ui=1')
 await p.waitForSelector('#switch button',{timeout:60000})
 assert.equal(await p.textContent('h2'),'031830')
 await p.click('#detail')
 assert.ok(await p.isVisible('#chart'))
 await p.click('[data-view=play]')
 for(const [index,tier] of [[0,0],[1,1],[2,2],[3,3]]){
  await p.locator('#levels button').nth(index).click()
  assert.equal((await read()).tier,tier)
  assert.equal((await read()).stage,tier)
  assert.equal((await read()).handFX,0)
 }
 await p.click('[data-view=pause]')
 assert.equal(await p.textContent('h1'),'暂停')
 await p.click('[data-view=menu]')
 assert.equal(await p.textContent('h1'),'司凤升天')
 assert.equal(await p.evaluate(()=>localStorage.sfKick),saved)
 assert.equal((await read()).audio,undefined)
 assert.deepEqual(errors,[]);console.log('OK')
 await br.close()
})().catch(e=>{console.error(e);process.exit(1)})
