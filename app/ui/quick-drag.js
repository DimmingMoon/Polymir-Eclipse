'use strict'
let quickDrag
function bindQuickDrag(container,list=false){
  container.onpointerdown=e=>{
    if(e.button!==0||e.pointerType!=='mouse'||quickDrag)return
    const handle=e.target.closest(list?'.quickLine button:first-child':'[data-quick]')
    if(!handle)return
    const node=list?handle.closest('.quickLine'):handle
    const nodes=[...container.querySelectorAll(list?'.quickLine':'[data-quick]')]
    const from=nodes.indexOf(node)
    quickDrag={container,nodes,node,from,to:from,x:e.clientX,y:e.clientY,id:e.pointerId,
      rects:nodes.map(n=>n.getBoundingClientRect()),scroll:container.scrollTop,list}
    handle.setPointerCapture(e.pointerId)
  }
  container.ondragstart=e=>e.preventDefault()
  container.onpointermove=e=>{
    const d=quickDrag
    if(!d||d.id!==e.pointerId||d.container!==container)return
    const dx=e.clientX-d.x,dy=e.clientY-d.y
    if(!d.moved&&Math.hypot(dx,dy)<6)return
    d.moved=true
    const bounds=container.getBoundingClientRect()
    if(!list&&container.scrollHeight>container.clientHeight){
      if(e.clientY<bounds.top+16)container.scrollTop-=12
      if(e.clientY>bounds.bottom-16)container.scrollTop+=12
    }
    const offset=container.scrollTop-d.scroll
    let best=Infinity
    d.rects.forEach((r,i)=>{
      const dist=Math.hypot(list?0:e.clientX-r.left-r.width/2,e.clientY+offset-r.top-r.height/2)
      if(dist<best){best=dist;d.to=i}
    })
    d.node.classList.add('quickMoving')
    d.nodes.forEach((n,i)=>{
      const j=i>d.from&&i<=d.to?i-1:i<d.from&&i>=d.to?i+1:i
      const x=d.rects[j].left-d.rects[i].left,y=d.rects[j].top-d.rects[i].top
      n.style.transform=n===d.node?'translate('+dx+'px,'+(dy+offset)+'px) scale(1.06)':'translate('+x+'px,'+y+'px)'
    })
  }
  container.onpointerup=e=>{
    if(quickDrag?.id!==e.pointerId)return
    const r=container.getBoundingClientRect()
    finishQuickDrag(e.clientX>=r.left-10&&e.clientX<=r.right+10&&e.clientY>=r.top-10&&e.clientY<=r.bottom+10)
  }
  container.onlostpointercapture=container.onpointercancel=()=>finishQuickDrag(false)
}
function finishQuickDrag(commit){
  const d=quickDrag
  quickDrag=null
  if(!d?.moved)return
  d.node.classList.remove('quickMoving')
  d.nodes.forEach(n=>n.style.removeProperty('transform'))
  const block=e=>{e.preventDefault();e.stopImmediatePropagation()}
  document.addEventListener('click',block,true)
  setTimeout(()=>document.removeEventListener('click',block,true),0)
  if(!commit||d.from===d.to||!d.container.isConnected)return
  const next=quickLinks().slice()
  next.splice(d.to,0,next.splice(d.from,1)[0])
  if(commitQuick(next)){
    if(d.list)quickManager()
    else $('#quickGrid').scrollTop=d.container.scrollTop
  }
}
window.addEventListener('blur',()=>finishQuickDrag(false))
