import {blank,paint} from './board.js'
const crcTable=Array.from({length:256},(_,n)=>{for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n})
// ZIP store mode: PNG data is already compressed.
function pack(files){
 const parts=[],index=[]
 let offset=0
 const words=(...fields)=>{const out=[];for(let [n,size] of fields)for(let i=0;i<size;i++)out.push(n>>>(i*8)&255);return new Uint8Array(out)}
 for(let [i,data] of files.entries()){
 const name=new TextEncoder().encode('painting-'+(i+1)+'.png')
 let crc=-1;for(let x of data)crc=crcTable[(crc^x)&255]^(crc>>>8)
 const meta=words([20,2],[0,2],[0,2],[0,2],[33,2],[~crc,4],[data.length,4],[data.length,4],[name.length,2],[0,2])
 parts.push(words([0x04034b50,4]),meta,name,data)
 index.push(words([0x02014b50,4],[20,2]),meta,new Uint8Array(10),words([offset,4]),name)
 offset+=30+name.length+data.length
 }
 return new Blob([...parts,...index,words([0x06054b50,4],[0,4],[files.length,2],[files.length,2],[index.reduce((n,x)=>n+x.length,0),4],[offset,4],[0,2])],{type:'application/zip'})
}
function save(blob,name){let a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)}
const png=el=>new Promise(r=>el.toBlob(r))
export function gallery(items,code,dialog,send,toast){
 dialog('<h2>画作展览　'+items.length+'</h2><button id="zip">打包下载</button> <span id="best"></span><div class="gallery" id="art"></div><button id="more">加载更多</button>')
 const $=id=>document.getElementById(id),list=$('art')
 if(items.length){const best=items.reduce((a,b)=>a.likes.length>=b.likes.length?a:b);if(best.likes.length)$('best').textContent='最受欢迎 · '+best.title}
 async function load(x){
 let res=await fetch('/art/'+x.id+'?room='+code)
 if(!res.ok)throw Error('资源暂不可用')
 return res.json()
 }
 function render(c,data){c.width=1000;c.height=650;const ctx=c.getContext('2d');blank(ctx);for(const s of data)paint(ctx,s)}
 let n=0
 function more(){
 for(const x of items.slice().reverse().slice(n,n+8)){
 let card=document.createElement('div')
 card.innerHTML='<canvas></canvas><p></p><button>♡ '+x.likes.length+'</button> <button>下载</button> <button>回放</button> <select><option>1</option><option>2</option><option>4</option></select> ×<small></small>'
 card.querySelector('p').textContent=x.n+'. '+x.title+' / '+x.artist
 let c=card.firstChild,[like,dl,replay]=card.querySelectorAll('button')
 if(x.hasRef){const photo=document.createElement('img');photo.alt='参考图';photo.className='reference-thumbnail';photo.loading='lazy';photo.src='/art/'+x.id+':ref?room='+code;c.after(photo)}
 list.append(card)
 like.onclick=()=>{send('like',{id:x.id});like.disabled=true;like.textContent='已点赞'}
 load(x).then(data=>{
 render(c,data)
 dl.onclick=async()=>{let tmp=document.createElement('canvas');render(tmp,data);save(await png(tmp),x.n+'-'+x.title+'.png')}
 replay.onclick=()=>{
 const start=performance.now(),speed=Number(card.querySelector('select').value),ctx=c.getContext('2d')
 replay.disabled=true;blank(ctx);let i=0
 function frame(){
 if(!card.isConnected)return
 let ms=(performance.now()-start)*speed
 while(i<data.length&&data[i].ms<=ms)paint(ctx,data[i++])
 card.lastChild.textContent=' '+x.wins.filter(w=>w.ms<=ms).map(w=>w.name+'✓').join(' ')
 if(i<data.length||x.wins.some(w=>w.ms>ms))requestAnimationFrame(frame);else replay.disabled=false
 }
 frame()
 }
 }).catch(()=>card.lastChild.textContent='载入失败，请重开画廊')
 }
 n+=8;$('more').hidden=n>=items.length
 }
 $('more').onclick=more;more()
 $('zip').onclick=async e=>{
 let b=e.target;b.disabled=true
 try{let files=[],c=document.createElement('canvas')
 for(const x of items){b.textContent='打包中 '+(files.length+1)+'/'+items.length;render(c,await load(x));files.push(new Uint8Array(await (await png(c)).arrayBuffer()))}
 save(pack(files),'灵魂画师-'+code+'.zip')
 }catch{toast('下载失败，请稍后再试')}finally{b.disabled=false;b.textContent='打包下载'}
 }
}
