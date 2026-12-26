if(window.Android)icons.logo="<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"logo\" viewBox=\"0 0 128 128\" fill=\"none\">\n <defs>\n  <linearGradient id=\"sun\" x1=\"25%\" x2=\"95%\" y1=\"100%\" y2=\"10%\"><stop stop-color=\"#ff5200\"/><stop offset=\"1\" stop-color=\"#ff960b\"/></linearGradient>\n  <linearGradient id=\"flare\" x1=\"0%\" x2=\"85%\" y1=\"100%\" y2=\"0%\"><stop stop-color=\"#ff3619\"/><stop offset=\".7\" stop-color=\"#ff6054\"/><stop offset=\"1\" stop-color=\"#fe3e39\"/></linearGradient>\n </defs>\n <path fill=\"url(#sun)\" d=\"M17 37 34 4H86L111 29V59L85 85H42L87 53 53 37Z\"/>\n <path fill=\"url(#flare)\" d=\"M17 65 53 37V77L42 85V107L17 124Z\"/>\n</svg>\r\n"
const paths={
logo:'<path fill="currentColor" stroke="none" d="M1 21 9 3h5L6 21zm7 0 8-18h4a5 5 0 0 1 4 7l-2 4H15l-3 7z"/>',
youtube:'<rect x="1" y="5" width="22" height="14" rx="4" fill="white"/><path d="M10 9v6l5-3z" fill="black" stroke="none"/>',
figma:'<path d="M12 2H9a3.33 3.33 0 0 0 0 6.66h6A3.33 3.33 0 1 0 15 2zm0 0v16.65A3.33 3.33 0 1 1 9 15.32h3M9 8.66a3.33 3.33 0 0 0 0 6.66"/><circle cx="15.33" cy="12" r="3.33"/>',
spotify:'<circle cx="12" cy="12" r="10" fill="white"/><path stroke="black" d="M5 9q7-2.5 14 1M6 12.5q6-2 12 1M7 16q5-1.6 10 .8"/>',
telegram:'<path fill="white" stroke="none" d="M2 11 21 3q2-1 1 3l-3 14q-.4 2-3 0l-7-5 9-9-11 8-5-1q-2-1 0-2"/>'
}
function artwork(canvas,level){
const w=canvas.width=Math.min(1700,Math.round(canvas.clientWidth*1.5)),h=canvas.height=Math.round(w*canvas.clientHeight/canvas.clientWidth),c=canvas.getContext('2d')
let seed=18
const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const im=c.createImageData(w,h),r=document.querySelector("#orbit").offsetWidth*.46*w/canvas.clientWidth,cy=h*(mobile?.31:.30)

for(let y=0;y<h;y++){
const depth=Math.max(0,y-h*.565),offset=(rnd()-.5)*depth*.65
for(let x=0;x<w;x++){
const dx=x-w/2,dy=y-cy,d=Math.sqrt(dx*dx+dy*dy)-r
let light=5
if(depth){
const wave=(rnd()*.5+.5)*(.5+.5*Math.sin(.11*x+offset+Math.sin(.034*x+y)*3))
light+=Math.exp(-depth/135)*(12+175*Math.exp(-Math.abs(dx+offset)/(55+depth*.58))*wave)
}else{
const a=Math.atan2(dy,dx),hot=Math.pow((1+Math.cos(a+.68))/2,24)
if(d>=0){
const ray=1+.09*Math.sin(37*a)+.06*Math.sin(93*a)+.04*Math.sin(243*a)
light+=(1+hot*2.7)*(182*Math.exp(-d/6)+97*Math.exp(-d/36)+ray*50*Math.exp(-d/132))
if(rnd()<.0012)light+=rnd()*150
}else light+=Math.exp(d/3)*130+Math.exp(d/24)*(8+hot*16)
light+=(65+110*Math.exp(-Math.abs(dx)/180))*Math.exp((y-h*.565)/42)
}
const k=(y*w+x)*4,v=light*level+(rnd()-.5)*(6+light*.15)
im.data[k]=im.data[k+1]=im.data[k+2]=v;im.data[k+3]=255
}}
c.putImageData(im,0,0)
}
