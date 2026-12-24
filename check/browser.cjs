const {existsSync}=require('node:fs')
const {chromium}=require('playwright-core')

module.exports=()=>{
 const executablePath=process.env.CHROME_PATH || (process.platform==='linux' &&
  !existsSync('/opt/google/chrome/chrome') && ['/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync))
 return chromium.launch({...(executablePath?{executablePath}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']})
}

// Serve the single-file build in memory on systems that disable file:// navigation.
module.exports.openGame=async (page,query='',hash='#qa')=>{
 const url='http://localhost/index.html'+query
 await page.route(url,route=>route.fulfill({path:require('node:path').resolve(__dirname,'../index.html')}))
 await page.goto(url+hash)
}
