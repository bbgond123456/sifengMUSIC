const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict'),fs=require('fs')
;(async()=>{
 fs.mkdirSync('check',{recursive:true})
 const br=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 const p=await br.newPage({viewport:{width:405,height:720},hasTouch:true})
 const errors=[]
 p.on('pageerror',e=>{errors.push(String(e));console.log(String(e).slice(0,350))})
 p.on('console',e=>{if(e.type()==='log')console.log(e.text());if(e.type()==='error'){errors.push(e.text());console.log(e.text().slice(0,420))}})
 await p.goto(require('url').pathToFileURL(path.resolve('index.html')).href+'#qa')
 const shot=async name=>p.screenshot({path:'check/'+name+'.jpg',quality:93})
 await p.waitForSelector('#go:enabled',{timeout:6000});await p.waitForTimeout(400);await shot('menu')
 await p.tap('#go');await p.waitForFunction(()=>window.qa?.read().state==='play',null,{timeout:4000})
 const read=()=>p.evaluate(()=>qa.read())
 console.log(await read());assert.equal((await read()).audio,16)
 await p.keyboard.press('Escape');assert.equal((await read()).state,'pause');await p.tap('#go')
 let notes=await p.evaluate(()=>qa.notes)
 let events=notes.flatMap(n=>[[n.s,'down'],[n.end+.01,'up']])
 const run=async t=>{const todo=[];while(events.length&&events[0][0]<=t+1e-6)todo.push(events.shift())
  await p.evaluate(([todo,t])=>{for(let [s,k] of todo){qa.seek(s);if(k=='down')qa.down('auto');else qa.release('auto')}qa.seek(t)},[todo,t])}
 for(const [j,t] of [1.3,2.5,2.64,2.705,2.765,2.98,3.13,3.177,3.46,3.88,4.38,5.7,7.95,8.29,8.62,9.18,9.31,11.24,13.11,15.74,16.05].entries()){
  await run(t);await shot('test'+j)
 }
 console.log(await read());assert.equal((await read()).acc,1);assert.equal((await read()).state,'end')
 await p.tap('#go');await p.waitForFunction(()=>qa.read().state==='play')
 await p.evaluate(()=>qa.seek(qa.notes[0].s))
 await p.keyboard.press('Space');assert.equal((await read()).combo,1)
 await p.evaluate(()=>qa.seek(qa.notes[1].s));await p.touchscreen.tap(180,420);assert.equal((await read()).combo,2)
 await p.evaluate(()=>{const n=qa.notes.find(n=>n.len);qa.seek(n.s);qa.down('a');qa.seek(n.s+.21);qa.release('a');qa.seek(16.01)})
 assert.equal((await read()).acc,2/notes.length)
 assert.deepEqual(errors,[]);console.log('OK')
 await br.close()
})().catch(e=>{console.error(e);process.exit(1)})




