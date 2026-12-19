'use strict'
// Decode inside the sandboxed site renderer. Only a small raster reaches the shell.
async function raster(urls){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=32
  const ctx=canvas.getContext('2d')
  for(const src of urls){
    try{
      const u=new URL(src,location.href)
      if(!['http:','https:','data:','blob:'].includes(u.protocol)||u.username||u.password)continue
      if(u.protocol==='data:'&&!u.href.startsWith('data:image/'))continue
      const im=new Image()
      im.crossOrigin='anonymous'
      im.referrerPolicy='no-referrer'
      await new Promise((ok,fail)=>{im.onload=ok;im.onerror=fail;im.src=u.href;setTimeout(fail,2500)})
      if(!im.naturalWidth||!im.naturalHeight)continue
      ctx.clearRect(0,0,32,32)
      ctx.drawImage(im,0,0,32,32)
      return canvas.toDataURL()
    }catch{}
  }
}
module.exports=function attach(c,deliver){
  let timer,revision=0,links=[]
  function schedule(){
    const n=++revision
    clearTimeout(timer)
    timer=setTimeout(async()=>{
      if(c.isDestroyed())return
      const url=c.getURL()
      if(!/^https?:/.test(url))return
      const list=[...new Set([...links.filter(x=>x.length<180000).slice(0,4),new URL('/favicon.ico',url).href])]
      try{
        const data=await c.executeJavaScriptInIsolatedWorld(1002,[{code:'('+raster.toString()+')('+JSON.stringify(list)+')'}])
        if(data&&revision===n&&!c.isDestroyed()&&c.getURL()===url)deliver(url,data)
      }catch{}
    },150)
  }
  c.on('did-navigate',()=>{revision++;links=[];clearTimeout(timer);deliver(c.getURL(),'')})
  c.on('page-favicon-updated',(_,icons)=>{links=icons;schedule()})
  c.on('did-finish-load',schedule)
  c.on('destroyed',()=>clearTimeout(timer))
}
