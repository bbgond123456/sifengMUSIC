const {existsSync}=require('node:fs')
const {chromium}=require('playwright-core')

module.exports=()=>{
 const executablePath=process.env.CHROME_PATH || (process.platform==='linux' &&
  !existsSync('/opt/google/chrome/chrome') && ['/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync))
 return chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']})
}

// A flawless player: [time, press or release] for a list of notes.
module.exports.perfect=notes=>notes.flatMap(n=>n.mash?
 Array.from({length:n.need},(_,i)=>n.s+(n.end-n.s-.12)*i/n.need).flatMap(t=>[[t,1],[t+.04,0]]):
 [[n.s,1],[n.end+(n.len?.001:.03),0]]).sort((a,b)=>a[0]-b[0])

// Serve the single-file build in memory on systems that disable file:// navigation.
module.exports.openGame=async (page,query='',hash='#qa')=>{
 const url='http://localhost/index.html'+query
 await page.addInitScript('window.perfect='+module.exports.perfect)
 await page.route(url,route=>route.fulfill({path:require('node:path').resolve(__dirname,'../index.html')}))
 await page.goto(url+hash)
}
