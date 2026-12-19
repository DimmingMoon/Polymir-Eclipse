'use strict'
// Only the trusted shell requests assets. Never send page paths, credentials or cookies.
module.exports=async function asset({origin,resource,request},send){
  const result={quickAsset:request,bytes:'',mime:''}
  try{
    const url=new URL(resource)
    if(!['http:','https:'].includes(url.protocol)||url.origin!==origin||url.username||url.password)return
    const icons=require('electron').session.fromPartition('quick-icons',{cache:false})
    const response=await icons.fetch(url.href,{signal:AbortSignal.timeout(6000),redirect:'manual',credentials:'omit'})
    if(response.status>=300&&response.status<400&&response.headers.has('location')){
      result.redirect=new URL(response.headers.get('location'),url).href
      await response.body?.cancel()
      return
    }
    const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()
    const html=mime==='text/html'
    if(!response.ok||(!html&&!mime.startsWith('image/')&&mime!=='application/octet-stream')){
      await response.body?.cancel();return
    }
    const parts=[],limit=html?98304:524288
    let size=0
    for await(const part of response.body){
      const chunk=part.subarray(0,limit-size)
      parts.push(chunk);size+=chunk.length
      if(size>=limit)break
    }
    result.mime=mime
    result.bytes=Buffer.concat(parts).toString('base64')
  }catch{}finally{send(result)}
}
