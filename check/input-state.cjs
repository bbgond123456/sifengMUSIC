// 分数、连击、重复结算与暂停后过期输入的回归。补充 input-order.cjs，同样直接测试 index.html。
// 用法：node check/input-state.cjs [index.html 路径]   有差异时退出码为 1
//
// 整局按 60 fps 推进，并在按键附近插入约 110 ms 的卡顿。卡顿中产生的输入，在卡顿结束后
// 立即送达（先输入），或排在 3 帧之后（先画面帧，触屏实测顺序）。延迟始终在 160 ms 补偿范围内。
// 期望值只由按下时刻推出：评级按窗口计算，分数和连击再按评级逐个累计，不取自游戏本身。
const path=require('node:path'),launch=require('./browser.cjs')
const {virtualClock,expected,name}=require('./input-order.cjs')
const file=path.resolve(process.argv[2]||path.join(__dirname,'../index.html'))

function extend(){
 for(const k of ['fill','stroke','fillRect','fillText','clip'])CanvasRenderingContext2D.prototype[k]=()=>{}
 for(const k of ['clear','bufferData','bufferSubData','uniformMatrix4fv','uniformMatrix3fv','uniform3fv','uniform4fv','uniform1f','uniform1i','useProgram','bindVertexArray','bindTexture'])WebGL2RenderingContext.prototype[k]=()=>{}
 // 倒数三拍不必真的等待
 const wait=window.setTimeout;window.setTimeout=(f,ms,...a)=>wait(f,Math.min(ms||0,2),...a)
 const state=()=>qa.read().state
 // ts 为事件产生时的页面时间（毫秒）
 V.emit=(type,ts=V.now,id=7)=>{
  const pointer=type.startsWith('pointer')
  const e=pointer?new PointerEvent(type,{pointerId:id,bubbles:true,clientX:200,clientY:type==='pointerdown'?500:420}):new KeyboardEvent(type,{code:id===7?'KeyF':id,bubbles:true})
  Object.defineProperty(e,'timeStamp',{value:ts});(pointer?document.querySelector('main'):window).dispatchEvent(e)
 }
 V.begin=async()=>{
  await V.start();V.patterns=[]
  V.sets=qa.notes.map(()=>0)
  qa.notes.forEach((n,i)=>{let v;Object.defineProperty(n,'grade',{get:()=>v,set:x=>{v=x;V.sets[i]++},enumerable:true})})
 }
 V.report=()=>{
  const {score,combo,streak,strays,state,earned}=qa.read()
  return {score,combo,streak,strays,state,earned:Math.round(earned*1000)/1000,grades:qa.notes.map(n=>n.grade??null),sets:V.sets,
   contacts:V.patterns.filter(p=>p!==19).length,best:Number(document.querySelector('#stats div:nth-child(2) strong')?.textContent)}
 }
 // events：[类型, 谱面时刻, 指针]；stalls：[开始, 结束]
 V.song=async({events,stalls,lag,until})=>{
  await V.begin()
  const todo=[...events].sort((a,b)=>a[1]-b[1]),queue=[],holds=[...stalls].sort((a,b)=>a[0]-b[0])
  const flush=()=>{for(const [type,at,id] of queue.splice(0)){V.late=Math.max(V.late||0,(qa.time()-at)*1000);V.emit(type,V.now-(qa.time()-at)*1000,id)}}
  let next=qa.time()+.016,wait=0
  while(state()==='play'&&qa.time()<until){
   const stall=holds[0]&&holds[0][0]<=next?holds.shift():null
   if(stall){
    while(todo[0]&&todo[0][1]<=stall[1])queue.push(todo.shift())
    V.to(stall[1]);if(!lag)flush();V.tick();wait=lag-1;if(wait<=0)flush();next=stall[1]+.016;continue
   }
   while(todo[0]&&todo[0][1]<=next){
    const e=todo.shift();if(wait>0){queue.push(e);continue}
    V.to(e[1]);V.emit(e[0],V.now,e[2])
   }
   if(state()!=='play')break
   V.to(next);V.tick();if(wait>0&&--wait===0)flush();next+=.016
  }
  flush();return V.report()
 }
 V.pauseAt=s=>{V.to(s);V.tick();document.querySelector('#pause').click();V.pass(800)}
 V.resume=async(click=true)=>{
  if(click)document.querySelector('#go').click()
  for(let i=0;i<500&&state()!=='play';i++)await new Promise(r=>wait(r,1))
  if(state()!=='play')throw Error('没有恢复：'+state())
 }
 V.play=s=>{while(qa.time()+.016<s&&state()==='play'){V.pass(16);V.tick()}if(state()==='play'){V.to(s);V.tick()}}
}

// 由评级独立累计
function tally(grades,lens){
 let score=0,combo=0,best=0,streak=0,earned=0
 grades.forEach((g,i)=>{combo=g?combo+1:0;streak=g===1?streak+1:0;best=Math.max(best,combo);earned+=g;score+=Math.round(g*(lens[i]?1500:1000)*(1+Math.min(30,combo)*.01))})
 return {score,combo,best,streak,earned:Math.round(earned*1000)/1000}
}
// 每个谱点的偏差（毫秒，null 为不按）→ 输入、卡顿和期望
function song(notes,errors,stalled){
 const events=[],stalls=[]
 notes.forEach((n,i)=>{
  if(errors[i]==null)return
  const at=n.s+errors[i]/1000
  if(n.mash)for(let k=0;k<n.need;k++){const t=at+(n.end-.12-at)*k/n.need;events.push(['pointerdown',t],['pointerup',t+.03])}
  else if(n.flick)events.push(['pointerdown',at],['pointermove',at+.03],['pointerup',at+.05])
  else events.push(['pointerdown',at],['pointerup',n.len?n.end-.06:at+.002])
  if(!stalled(i))return
  stalls.push([at-.008,at+.1])
  if(n.len&&!n.mash)stalls.push([n.end-.066,n.end+.04])
 })
 const grades=errors.map((e,i)=>e==null?0:notes[i].mash?1:expected(e))
 return {events,stalls,want:{grades,...tally(grades,notes.map(n=>n.len)),strays:0}}
}
const random=seed=>()=>{seed=seed*48271%2147483647;return seed/2147483647}

if(require.main===module)(async()=>{
 const br=await launch(),p=await br.newPage({viewport:{width:405,height:720}}),errors=[],rows=[]
 p.on('pageerror',e=>errors.push(String(e)))
 await p.addInitScript(virtualClock);await p.addInitScript(extend)
 await p.route('http://localhost/**',r=>r.fulfill({path:file}))
 const boot=async query=>{
  await p.goto('http://localhost/index.html'+query+'#qa')
  for(let i=0;i<600&&!await p.evaluate(()=>{V.tick();return !!window.qa&&!document.querySelector('#go').disabled});i++)await p.waitForTimeout(50)
  await p.evaluate(()=>V.start());return p.evaluate(()=>qa.notes.map(({b,s,len,end,mash,need,flick})=>({b,s,len,end,mash,need,flick})))
 }
 const check=(group,label,got,want,extra=[])=>{
  const bad=[...extra]
  for(const k of Object.keys(want)){
   if(k==='grades'){
    want.grades.forEach((g,i)=>{if(g!==undefined&&got.grades[i]!==g)bad.push(`第 ${i+1} 点应为 ${name(g)}，实为 ${name(got.grades[i])}`)})
   }else if(got[k]!==want[k])bad.push(`${({score:'分数',combo:'连击',best:'最高连击',streak:'连续 Perfect',earned:'准确率累计',strays:'空按',state:'状态',contacts:'踩盘振动'})[k]||k} 应为 ${want[k]}，实为 ${got[k]}`)
  }
  // 大跳先按时机记 Good，上滑后再补成 Perfect，所以最多写两次
  got.sets?.forEach((n,i)=>{if(n>(notes[i].flick?2:1))bad.push(`第 ${i+1} 点结算了 ${n} 次`)})
  rows.push({group,label,bad})
 }
 const whole=async(group,label,notes,errs,stalled,until)=>{
  const {events,stalls,want}=song(notes,errs,stalled)
  for(const [order,lag] of [['先输入',0],['先画面帧',3]]){
   const got=await p.evaluate(c=>V.song(c),{events,stalls,lag,until}),extra=[]
   // 过期的踩盘振动可以省略，但不能多，也不能为 Miss 振动
   const most=want.grades.reduce((sum,g,i)=>sum+(g?notes[i].mash?notes[i].need+1:notes[i].len||notes[i].flick?2:1:0),0)
   if(got.contacts>most)extra.push(`踩盘振动最多 ${most} 次，实为 ${got.contacts} 次`)
   check(group,`${label}｜${order}`,got,{...want,state:'end'},extra)
  }
 }

 let notes=await boot('')
 const all=v=>notes.map(()=>v),every=()=>true
 // 1 整局计分
 await whole('整局计分','无卡顿，全部准点',notes,all(0),()=>false,118)
 await whole('整局计分','每拍卡顿，全部 +60 ms（满分）',notes,all(60),every,118)
 await whole('整局计分','每拍卡顿，全部 +105 ms（全 Good）',notes,all(105),every,118)
 await whole('整局计分','每拍卡顿，隔五拍漏一拍',notes,notes.map((_,i)=>i%5===4?null:60),every,118)
 for(let seed=1;seed<=2;seed++){
  const r=random(seed*7919),fast=i=>notes.some((n,j)=>Math.abs(j-i)===1&&Math.abs(n.s-notes[i].s)<.3)
  const errs=notes.map((n,i)=>r()<.1?null:Math.round((r()*2-1)*(fast(i)?30:150))).map(e=>e!=null&&Math.abs(Math.abs(e)-85)<2?80:e),on=notes.map(()=>r()<.6)
  await whole('整局计分',`随机局 ${seed}`,notes,errs,i=>on[i],118)
 }
 // 2 重复结算
 const at=b=>notes.findIndex(n=>n.b===b)
 const only=(i,g)=>notes.map((_,j)=>j===i?g:0)
 const one=async(label,i,c,g,strays=0)=>{
  for(const [order,lag] of [['先输入',0],['先画面帧',3]]){
   const got=await p.evaluate(c=>V.song(c),{...c,lag,until:notes[i].end+1.2}),grades=only(i,g)
   check('重复结算',`${label}｜${order}`,got,{grades:grades.map((x,j)=>j>i?undefined:x),...tally(grades,notes.map(n=>n.len)),best:got.best,strays,state:'play'})
  }
 }
 {
  const i=at(20),s=notes[i].s,tap=(t,id)=>[['pointerdown',t,id],['pointerup',t+.002,id]],stalls=[[s+.04,s+.14]]
  await one('两根手指相隔 30 ms 按同一拍',i,{events:[...tap(s+.05,7),...tap(s+.08,8)],stalls},1)
  await one('Miss 后立刻补按（+170 ms）只记一次漏拍',i,{events:tap(s+.17,7),stalls:[[s+.15,s+.25]]},0)
  const k=at(24),n=notes[k]
  await one('粉桥自动结算后才松手',k,{events:[['pointerdown',n.s],['pointerup',n.end+.01]],stalls:[[n.end-.03,n.end+.07]]},1)
  await one('粉桥尾两根手指先后松开',k,{events:[['pointerdown',n.s,7],['pointerdown',n.s+.03,8],['pointerup',n.end-.05,8],['pointerup',n.end-.04,7]],stalls:[[n.end-.06,n.end+.04]]},1)
 }
 // 3 暂停与恢复。时间均相对第 20 拍（粉桥为第 24 拍）
 const pause=(label,want,fn,arg)=>p.evaluate(`(${fn})(${JSON.stringify(arg)})`).then(got=>check('暂停恢复',label,got,want))
 const base={i:at(20),s:notes[at(20)].s,j:at(24),t:notes[at(24)].s,e:notes[at(24)].end}
 const pick=(i,g)=>notes.map((_,j)=>j===i?g:undefined)
 // 倒数时的点按还在排队，恢复后才送达。应忽略，随后的真实按键照常判定。
 for(const [label,id] of [['触屏','pointer'],['键盘','key']])await pause(`倒数时点按，恢复 40 ms 后送达，再准点按（${label}）`,{grades:pick(base.i,1),strays:0,combo:1,err:0},async a=>{
  await V.begin();V.play(a.s-.3);V.pauseAt(a.s-.05);const ts=V.now-50;await V.resume();V.pass(40)
  V.emit(a.k+'down',ts);V.emit(a.k+'up',ts+2);V.play(a.s);V.emit(a.k+'down');V.emit(a.k+'up');const err=Math.round(qa.notes[a.i].err*1000);V.play(a.s+.05);return {...V.report(),err}
 },{...base,k:id})
 await pause('倒数时点按，恢复时离下一拍还有 350 ms，不应记空按或断连',{strays:0,combo:1},async a=>{
  await V.begin();V.play(a.p);V.emit('pointerdown');V.emit('pointerup');V.play(a.p+.1);V.pauseAt(a.s-.35);const ts=V.now-50;await V.resume();V.pass(40)
  V.emit('pointerdown',ts);V.emit('pointerup',ts+2);V.play(a.s-.2);return V.report()
 },{...base,p:notes[base.i-1].s})
 await pause('暂停前的点按恢复后才送达，不应按送达时刻判成 +50 ms',{grades:pick(base.i,1),strays:0,combo:1,err:60},async a=>{
  await V.begin();V.play(a.s-.3);V.to(a.s-.02);const ts=V.now;V.pauseAt(a.s+.02);await V.resume();V.pass(30)
  V.emit('pointerdown',ts);V.emit('pointerup',ts+2);V.to(a.s+.06);V.emit('pointerdown');V.emit('pointerup');const err=Math.round(qa.notes[a.i].err*1000);V.play(a.s+.1);return {...V.report(),err}
 },base)
 await pause('恢复后的新点按延迟 100 ms，仍按实际时刻判定',{grades:pick(base.i,1),strays:0,combo:1,err:-25},async a=>{
  await V.begin();V.play(a.s-.3);V.pauseAt(a.s-.03);await V.resume();V.pass(5);const ts=V.now;V.pass(100)
  V.emit('pointerdown',ts);V.emit('pointerup',ts+2);const err=Math.round(qa.notes[a.i].err*1000);V.play(a.s+.2);return {...V.report(),err}
 },base)
 await pause('命中后暂停两次，不重复计分、连击和振动',{grades:pick(base.i,1),score:1010,combo:1,contacts:1},async a=>{
  await V.begin();V.play(a.s-.3);V.to(a.s);V.emit('pointerdown');V.emit('pointerup');V.play(a.s+.02)
  V.pauseAt(a.s+.03);await V.resume();V.play(a.s+.06);V.pauseAt(a.s+.07);await V.resume();V.play(a.s+.2);return V.report()
 },base)
 await pause('卡顿后立刻暂停，漏拍只结算一次',{grades:pick(base.i,0),strays:0,combo:0},async a=>{
  await V.begin();V.play(a.s+.05);V.to(a.s+.2);V.tick();V.pauseAt(a.s+.22);await V.resume();V.play(a.s+.42);return V.report()
 },base)
 await pause('粉桥暂停后换手指按住，旧手指的松手迟到，不应判早松',{grades:pick(base.j,1),strays:0,combo:1,score:1515},async a=>{
  await V.begin();V.play(a.t-.2);V.to(a.t);V.emit('pointerdown',V.now,7);V.play(a.t+.3);const ts=V.now;V.pauseAt(a.t+.31)
  document.querySelector('#go').click();V.emit('pointerdown',V.now,8);await V.resume(false);V.pass(20);V.emit('pointerup',ts,7);V.play(a.e+.05);V.emit('pointerup',V.now,8);V.play(a.e+.25);return V.report()
 },base)
 await pause('重新开局时，上一局排队的点按迟到',{strays:0,combo:0,score:0},async a=>{
  await V.begin();V.play(a.s);const ts=V.now-30;V.pauseAt(a.s+.01);await V.begin();V.pass(20);V.emit('pointerdown',ts);V.emit('pointerup',ts+2);V.play(.5);return V.report()
 },base)
 // 4 轻松难度
 await p.evaluate(()=>{V.to(200);for(let i=0;i<4;i++){V.tick();V.pass(16)}document.querySelector('#again').click();document.querySelector('[data-level=easy]').click()})
 await p.evaluate(()=>V.start());notes=await p.evaluate(()=>qa.notes.map(({b,s,len,end,mash,need,flick})=>({b,s,len,end,mash,need,flick})))
 await whole('轻松难度','每拍卡顿，全部 +60 ms（满分）',notes,all(60),every,118)
 const await0=await p.evaluate(()=>V.late);await br.close()

 for(const r of rows)if(r.bad.length)console.log(`✗ [${r.group}] ${r.label}\n    ${r.bad.slice(0,5).join('；')}${r.bad.length>5?`；另有 ${r.bad.length-5} 处`:''}`)
 console.log('\n分组        用例  通过')
 for(const g of new Set(rows.map(r=>r.group))){const a=rows.filter(r=>r.group===g);console.log(g.padEnd(8,'　'),String(a.length).padStart(4),String(a.filter(r=>!r.bad.length).length).padStart(5))}
 console.log('最长送达延迟',Math.round(await0),'ms')
 if(errors.length)console.log('页面错误',errors)
 process.exit(errors.length||rows.some(r=>r.bad.length)?1:0)
})().catch(e=>{console.error(e);process.exit(2)})
