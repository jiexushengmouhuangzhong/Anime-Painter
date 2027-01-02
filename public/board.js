export function blank(c){c.fillStyle='#ffffff';c.fillRect(0,0,1000,650)}
function fill(c,x,y,color,opacity){
 const img=c.getImageData(0,0,1000,650),buf=img.data,u=new Uint32Array(buf.buffer),start=y*1000+x,old=u[start]
 const rgb=color.match(/../g).slice(-3).map(v=>parseInt(v,16))
 for(let i=0;i<3;i++)buf[start*4+i]=rgb[i]*opacity+buf[start*4+i]*(1-opacity)
 let next=u[start];if(next===old)return
 let queue=[start]
 function add(n){if(u[n]===old){u[n]=next;queue.push(n)}}
 while(queue.length){let n=queue.pop();if(n%1000)add(n-1);if(n%1000<999)add(n+1);add(n-1000);add(n+1000)}
 c.putImageData(img,0,0)
}
export function paint(c,s){
 const {pts:p,color,tool,w,alpha}=s,[x,y]=p,a=p.at(-2),b=p.at(-1)
 if(tool==='clear')return blank(c)
 if(tool==='fill')return fill(c,Math.min(999,x),Math.min(649,y),color.slice(1),alpha)
 c.save();c.lineWidth=w;c.lineCap=c.lineJoin='round';c.globalAlpha=tool==='eraser'?1:alpha;c.strokeStyle=tool==='eraser'?'white':color;c.beginPath()
 if(tool==='circle')c.ellipse((a+x)/2,(b+y)/2,Math.abs(x-a)/2,Math.abs(y-b)/2,0,0,Math.PI*2)
 else if(tool==='rect')c.rect(x,y,a-x,b-y)
 else {c.moveTo(x,y);if(tool!=='line')for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.lineTo(a+.01,b)}
 c.stroke();c.restore()
}
export function board(el,send,canDraw){
 let c=el.getContext('2d',{willReadFrequently:true}),back=document.createElement('canvas')
 back.width=1000;back.height=650;let b=back.getContext('2d',{willReadFrequently:true});blank(b)
 let opt={color:'#2d304b',w:6,alpha:1,tool:'pen'},line=null,last=0
 const show=()=>c.drawImage(back,0,0);show()
 const commit=s=>{paint(b,s);show()}
 function point(e){let r=el.getBoundingClientRect();return [Math.max(0,Math.min(999,Math.round((e.clientX-r.left)*1000/r.width))),Math.max(0,Math.min(649,Math.round((e.clientY-r.top)*650/r.height)))]}
 el.onpointerdown=e=>{if(!canDraw()||line)return;el.setPointerCapture(e.pointerId);line={...opt,pts:point(e)}}
 el.onpointermove=e=>{
 if(!line||!el.hasPointerCapture(e.pointerId)||line.tool==='fill')return
 if(line.pts.length<5998)line.pts.push(...point(e));show();paint(c,line)
 if(Date.now()-last>75){send('preview',{s:line});last=Date.now()}
 }
 el.onpointercancel=()=>{if(line)send('cancelPreview');line=null;show()}
 el.onpointerup=e=>{if(!line)return;const s=line;line=null;if(!canDraw())return show();commit(s);send('stroke',{s})}
 return {opt,commit,cancel(){line=null;show()},preview(s){show();paint(c,s)},reset(a){line=null;blank(b);a.forEach(s=>paint(b,s));show()},clear(){let s={...opt,tool:'clear',pts:[0,0]};commit(s);send('stroke',{s})}}
}
