const {chromium}=require('playwright-core'),path=require('path')
;(async()=>{
 const br=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
 const p=await br.newPage({viewport:{width:390,height:844},hasTouch:true})
 p.on('pageerror',e=>console.log('err',e.message))
 await p.goto(require('url').pathToFileURL(path.resolve('index.html')).href+'#qa')
 await p.waitForSelector('#go:enabled')
 await p.keyboard.press('Space');await p.waitForFunction(()=>window.qa?.read().state==='play')
 let result=await p.evaluate(()=>new Promise(resolve=>{
 let events=qa.notes.flatMap(n=>[[n.s,'keydown'],[n.end+.036,'keyup']]),frames=0,maxLate=0
 function step(){
 frames++
 while(events.length&&events[0][0]<=qa.time()){
 let [s,type]=events.shift()
 maxLate=Math.max(maxLate,qa.time()-s)
 window.dispatchEvent(new KeyboardEvent(type,{code:'Space'}))
 }
 if(qa.read().state=='end')resolve({result:qa.read(),frames,maxLate})
 else requestAnimationFrame(step)
 }
 step()
 }))
 console.log(result)
 await br.close()
})().catch(e=>{console.log(e.message);process.exit(1)})
