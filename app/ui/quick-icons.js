'use strict'
const iconCalls=new Map(),requestedIcons=new Set()
let iconSeq=0
function quickResponse(d){
  iconCalls.get(d.quickAsset)?.(d)
}
function requestIconFile(url){
  return new Promise(resolve=>{
    const request=++iconSeq
    const timer=setTimeout(()=>quickResponse({quickAsset:request}),12000)
    iconCalls.set(request,d=>{clearTimeout(timer);iconCalls.delete(request);resolve(d)})
    send('quickAsset',{origin:url.origin,resource:url.href,request})
  })
}
async function quickRaster(file){
  if(!file.bytes)return
  const allowed=/^image\/(png|gif|webp|jpeg|svg\+xml|x-icon|vnd.microsoft.icon|avif|ico)$/
  const type=allowed.test(file.mime)?file.mime:'image/x-icon'
  const img=new Image()
  img.src='data:'+type+';base64,'+file.bytes
  await img.decode()
  if(!img.naturalWidth||!img.naturalHeight)return
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=32
  canvas.getContext('2d').drawImage(img,0,0,32,32)
  return canvas.toDataURL()
}
async function discoverIcon(origin){
  const root=new URL(origin),host=root.hostname.replace(/^www\./,'')
  const candidates=[new URL('/favicon.ico',root),root],tried=new Set()
  const cdns=new Set(['cdn.prod.website-files.com','assets-global.website-files.com','cdn.discordapp.com','github.githubassets.com','www.gstatic.com','s.ytimg.com','static.figma.com','open.spotifycdn.com','telegram.org'])
  if(host==='youtube.com')candidates.push(new URL('https://s.ytimg.com/yts/img/favicon_48-vflVjB_Qk.png'))
  if(['youtube.com','figma.com','google.com'].includes(host))candidates.unshift(new URL('https://www.'+host+'/favicon.ico'))
  while(candidates.length&&tried.size<6){
    const u=candidates.shift()
    const same=u.hostname.replace(/^www\./,'')===host&&u.port===root.port
    const asset=u.protocol==='https:'&&!u.port&&(cdns.has(u.hostname)||u.hostname.endsWith('.'+host))
    if(tried.has(u.href)||u.username||u.password||u.href.length>4096||
       (!same&&!asset)||
       !(u.protocol===root.protocol||u.protocol==='https:'))continue
    tried.add(u.href)
    const file=await requestIconFile(u)
    if(file.redirect){candidates.unshift(new URL(file.redirect));continue}
    if(!file.bytes){
      if(u.hostname===host&&host.split('.').length===2&&!root.port&&root.protocol==='https:'){
        const alternate=new URL(u);alternate.hostname='www.'+host
        candidates.push(alternate)
      }
      continue
    }
    if(file.mime==='text/html'){
      if(!same)continue
      const html=new TextDecoder().decode(decode(file.bytes)).split(/<\/head\s*>/i)[0]
      // Read link attributes only. Never insert remote markup into the shell.
      const options=[]
      for(const tag of html.match(/<link\b[^>]{1,4096}>/gi)||[]){
        const rel=tag.match(/\srel\s*=\s*["']?([^"'>]+)/i)?.[1]
        const src=tag.match(/\shref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i)
        if(!src||!/(^|\s)(icon|apple-touch-icon)(\s|$)/i.test(rel||''))continue
        try{options.push(new URL((src[1]||src[2]||src[3]).replaceAll('&amp;','&'),u))}catch{}
      }
      candidates.unshift(...options)
    }else{
      const data=await quickRaster(file).catch(()=>null)
      if(validIcon(data))return data
    }
  }
}
function refreshQuickIcons(){
  if(!store.quick||current?.secret)return
  for(const {url} of quickLinks()){
    const origin=new URL(url).origin
    if(artworkCache.has(origin)||requestedIcons.has(origin))continue
    requestedIcons.add(origin)
    discoverIcon(origin).then(data=>{
      if(!data||artworkCache.has(origin)||!quickLinks().some(x=>new URL(x.url).origin===origin))return
      artworkCache.set(origin,data);rememberArtwork()
      paintQuickIcons()
    }).catch(()=>{})
  }
}
function paintQuickIcons(){
  const links=quickLinks()
  document.querySelectorAll('[data-quick],.quickLine button:first-child').forEach(button=>{
    const i=Number(button.dataset.a.split(':')[1])
    if(links[i])button.querySelector('svg,img')?.replaceWith(quickImage(links[i].url))
  })
}
function quickImage(url){
  const tmp=document.createElement('template')
  tmp.innerHTML=quickIcon(url)
  return tmp.content.firstElementChild
}
