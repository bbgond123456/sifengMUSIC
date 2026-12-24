// Adapted from bb497ef (test/input-order). Cover both the kick chart and the optional half-beats.
// 输入延迟与处理顺序回归（PRIORITIES 1A）。直接测试发布用的 index.html，不改游戏代码。
// 用法：node check/input-order.cjs          列出全部差异，有差异时退出码为 1
//      node check/input-order.cjs --json   额外输出每个用例的原始结果
//
// qa.step 会让 inputTime() 跳过延迟补偿，所以这里不用它，而是接管 performance.now、
// AudioContext.currentTime 和 requestAnimationFrame，再把按键事件送进真实的处理函数。
// 每个用例模拟一次主线程卡顿：按键在卡顿中产生，卡顿结束后，分别先处理按键或先处理画面帧。
// Chrome 实测：键盘先于画面帧，触摸会排在约 3 帧之后。延迟 60 ms 以上的用例因此先跑 3 帧。
const launch=require('./browser.cjs')

function virtualClock(){
 const V=window.V={now:1000,ct:10,running:false,raf:[],pulses:0}
 Performance.prototype.now=()=>V.now
 window.requestAnimationFrame=f=>V.raf.push(f)
 Object.defineProperty(BaseAudioContext.prototype,'currentTime',{get:()=>V.ct})
 Object.defineProperty(AudioContext.prototype,'baseLatency',{get:()=>0})
 Object.defineProperty(AudioContext.prototype,'outputLatency',{get:()=>0})
 AudioContext.prototype.resume=async()=>{V.running=true}
 AudioContext.prototype.suspend=async()=>{V.running=false}
 Element.prototype.setPointerCapture=()=>{}
 Object.defineProperty(navigator,'vibrate',{value:()=>{V.pulses++;return true}})
 // 只测判定，跳过 GPU 绘制
 for(const k of ['drawElements','drawArrays','drawElementsInstanced'])WebGL2RenderingContext.prototype[k]=()=>{}
 V.pass=ms=>{V.now+=ms;if(V.running)V.ct+=ms/1000}
 V.to=s=>V.pass((s-qa.time())*1000)            // 前进到谱面时间 s（秒）
 V.tick=()=>{const q=V.raf;V.raf=[];for(const f of q)f(V.now)}
 // at：事件产生时的谱面时间。处理时刻就是当前虚拟时间。
 V.fire=(type,at,code='KeyF')=>{
  const pointer=type.startsWith('pointer')
  const e=pointer?new PointerEvent(type,{pointerId:7,bubbles:true}):new KeyboardEvent(type,{code,bubbles:true})
  Object.defineProperty(e,'timeStamp',{value:V.now-(qa.time()-at)*1000})
  ;(pointer?document.querySelector('main'):window).dispatchEvent(e)
 }
 V.start=async()=>{
  const st=()=>qa.read().state
  if(st()==='pause')document.querySelector('#again').click()
  else{
   if(st()==='play'){V.to(20);for(let i=0;i<4&&st()==='play';i++){V.tick();V.pass(16)}}
   document.querySelector('#go').click()
  }
  for(let i=0;i<2000&&!(st()==='play'&&qa.time()<0);i++)await new Promise(r=>setTimeout(r,1))
  if(st()!=='play'||qa.time()>=0)throw Error('没有开局：'+st())
  V.pulses=0
 }
 // 卡顿结束后先跑 frames 帧，最后一帧正好落在 wake
 V.queue=(wake,frames)=>{
  if(!frames)return V.to(wake)
  for(let i=frames-1;i>=0;i--){V.to(wake-i*.016);V.tick()}
 }
 // 到达 until 后继续以 60 fps 跑 0.2 秒，等延后的结算完成
 V.settle=until=>{V.to(until);for(let i=0;i<13;i++){V.tick();V.pass(16)}}
 // events：[类型, 产生时刻, 键]，按产生顺序排队，在 wake 时刻一起处理
 V.run=async({events,wake,frames,focus,from,until})=>{
  await V.start()
  V.to(from);V.tick()
  const base={strays:qa.read().strays,pulses:V.pulses}
  V.queue(wake,frames)
  for(const [type,at,code] of events)V.fire(type,at,code)
  if(!frames)V.tick()
  const states=[qa.read().state]
  if(states[0]==='play'){V.settle(until)}
  const r=qa.read()
  return {grades:focus.map(i=>qa.notes[i].grade??null),errs:focus.map(i=>qa.notes[i].err==null?null:Math.round(qa.notes[i].err*1000)),
   strays:r.strays-base.strays,state:states[0],hits:V.pulses-base.pulses}
 }
}

const name=g=>g===1?'Perfect':g===.65?'Good':g===0?'Miss':'未判'
const PRESS=(at,up=.03)=>[['keydown',at],['keyup',at+up]]
const expected=ms=>Math.abs(ms)<=85?1:Math.abs(ms)<=160?.65:0

function cases(notes){
 const list=[],i=b=>notes.findIndex(n=>n.b===b)
 const put=(group,label,want,c)=>list.push({group,label,want,...c})
 const single=(group,b,ms,delay,touch)=>{
  const k=i(b),n=notes[k],at=n.s+ms/1000
  const ev=touch?[['pointerdown',at],['pointerup',at+.001]]:PRESS(at,.001)
  put(group,`第 ${b} 拍 ${ms>=0?'+':''}${ms} ms，延迟 ${delay} ms${touch?'（触屏）':''}`,{grades:[expected(ms)]},
   {events:ev,wake:at+delay/1000,focus:[k],from:n.s-.2,until:n.s+.33+Math.max(0,ms+delay-160)/1000})
 }
 // 1 普通拍：窗口边界 × 延迟
 for(const ms of [-150,-80,0,80,85,86,150,160,161])for(const d of [8,60,100,150])single('普通拍',4,ms,d)
 single('普通拍',4,80,150,true);single('普通拍',4,150,60,true)
 // 2 半拍：前一拍稍晚，后一拍准点。前一拍的按键不能算到后一拍头上
 for(const b of notes.filter(n=>n.b%1).map(n=>Math.floor(n.b))){
  const k=i(b),[n,m]=[notes[k],notes[k+1]]
  for(const [ms,d] of [[80,100],[80,150],[110,100]]){
   const at=n.s+ms/1000
   put('半拍',`${b} 与 ${b}.5 拍，前拍 +${ms} ms 延迟 ${d} ms，后拍准点`,{grades:[expected(ms),1]},
    {events:PRESS(at,.02),late:PRESS(m.s,.02),wake:at+d/1000,focus:[k,k+1],from:n.s-.2,until:m.s+.33})
  }
 }
 // 3 粉桥：起拍、桥尾松手
 for(const b of notes.filter(n=>n.len).map(n=>n.b)){
  const k=i(b),n=notes[k]
  for(const [ms,d] of [[80,60],[80,150],[150,60]]){
   const at=n.s+ms/1000
   put('粉桥起拍',`第 ${b} 拍 +${ms} ms，延迟 ${d} ms，按到桥尾`,{grades:[expected(ms)]},
    {events:[['keydown',at]],wake:at+d/1000,focus:[k],from:n.s-.2,until:n.end+.02})
  }
  for(const [early,d] of [[141,60],[141,150],[150,155],[140,150],[100,150]]){
   const at=n.end-early/1000
   put('粉桥松手',`第 ${b} 拍桥尾前 ${early} ms 松手，延迟 ${d} ms`,{grades:[early>140?0:1]},
    {hold:n.s,events:[['keyup',at]],wake:at+d/1000,focus:[k],from:n.s-.2,until:n.end+.3})
  }
 }
 // 4 暂停：按键后紧接着按 Esc，两者一起排队
 {
  const k=i(4),n=notes[k]
  for(const [ms,d] of [[80,60],[80,120],[150,40]]){
   const at=n.s+ms/1000
   put('暂停',`第 4 拍 +${ms} ms 后立刻按 Esc，延迟 ${d} ms`,{grades:[expected(ms)],state:'pause'},
    {events:[...PRESS(at,.004),['keydown',at+.01,'Escape']],wake:at+d/1000,focus:[k],from:n.s-.2,until:n.s})
  }
 }
 return list
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)

;(async()=>{
 const br=await launch(),p=await br.newPage({viewport:{width:405,height:720}}),errors=[]
 p.on('pageerror',e=>errors.push(String(e)))
 await p.addInitScript(virtualClock)
 const run=(c,frames)=>p.evaluate(async([c,frames])=>{
  if(!c.hold&&!c.late)return V.run({...c,frames})
  // 粉桥松手：先准点按住。半拍：后一拍正常按下。
  await V.start();V.to(c.from);V.tick()
  const base={strays:qa.read().strays,pulses:V.pulses}
  if(c.hold){V.to(c.hold);V.fire('keydown',c.hold);V.tick();V.to(c.events[0][1]-.02);V.tick()}
  V.queue(c.wake,frames)
  for(const [t,at,code] of c.events)V.fire(t,at,code)
  if(!frames)V.tick()
  for(const [t,at,code] of c.late||[]){if(at>qa.time())V.to(at);V.fire(t,at,code);V.tick()}
  const state=qa.read().state;V.settle(c.until)
  return {grades:c.focus.map(i=>qa.notes[i].grade??null),errs:c.focus.map(i=>qa.notes[i].err==null?null:Math.round(qa.notes[i].err*1000)),strays:qa.read().strays-base.strays,state,hits:V.pulses-base.pulses}
 },[c,frames])
 const boot=async q=>{
  await launch.openGame(p,q)
  for(let i=0;i<600&&!await p.evaluate(()=>{V.tick();return !!window.qa&&!document.querySelector('#go').disabled});i++)await p.waitForTimeout(50)
  await p.evaluate(()=>V.start());return p.evaluate(()=>qa.notes.map(({b,s,len,end})=>({b,s,len,end})))
 }
 const list=cases(await boot('?chart=classic')).filter(c=>c.group!=='半拍'),rows=[]
 const go=async c=>{
  const first=await run(c,0),frame=await run(c,Math.round((c.wake-c.events[0][1])*1000)>=60?3:1)
  const ok=r=>same(r.grades,c.want.grades)&&!r.strays&&(!c.want.state||r.state===c.want.state)
  // +161 ms 之类的超窗按键本来就会另记空按，只比较评级
  const loose=r=>c.want.grades.every(g=>g===0)?same(r.grades,c.want.grades):ok(r)
  rows.push({...c,first,frame,okFirst:loose(first),okFrame:loose(frame)})
 }
 for(const c of list)await go(c)
 for(const c of cases(await boot('?chart=fast')).filter(c=>c.group==='半拍'))await go(c)
 // 变奏谱额外覆盖四个三连点和两座单拍桥
 for(const c of cases(await boot('')).filter(c=>c.group==='半拍'||c.group.startsWith('粉桥')))await go(c)
 // 5 小样最后一拍离结算只有 298 ms，卡顿可能让结算抢先
 const s=await boot('?sample=1'),z=s.at(-1),at=z.s+.15
 await go({group:'小样尾拍',label:'第 8 拍 +150 ms，延迟 150 ms',want:{grades:[.65]},events:PRESS(at,.001),wake:at+.15,focus:[s.length-1],from:z.s-.2,until:7})
 await br.close()

 const show=r=>r.grades.map(name).join(' / ')+(r.strays?`，空按 ${r.strays}`:'')
 let group
 for(const r of rows){
  if(r.okFirst&&r.okFrame)continue
  if(group!==r.group)console.log('\n['+(group=r.group)+']')
  console.log(`✗ ${r.label}\n    应为 ${r.want.grades.map(name).join(' / ')}｜先按键 ${show(r.first)}｜先画面帧 ${show(r.frame)}`)
 }
 console.log('\n分组        用例  先按键通过  先画面帧通过')
 for(const g of new Set(rows.map(r=>r.group))){
  const a=rows.filter(r=>r.group===g);console.log(g.padEnd(8,'　'),String(a.length).padStart(4),String(a.filter(r=>r.okFirst).length).padStart(8),String(a.filter(r=>r.okFrame).length).padStart(12))
 }
 if(process.argv.includes('--json'))console.log(JSON.stringify(rows))
 if(errors.length)console.log('页面错误',errors)
 process.exit(errors.length||rows.some(r=>!r.okFirst||!r.okFrame)?1:0)
})().catch(e=>{console.error(e);process.exit(2)})
