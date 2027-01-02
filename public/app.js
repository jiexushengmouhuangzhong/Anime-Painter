import {board,paint,blank} from './board.js'
import {gallery} from './gallery.js'
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const btn=(a,label,v='',cls='')=>'<button type="button" class="'+cls+'" data-a="'+a+'" data-v="'+esc(v)+'">'+label+'</button>'
const html=(id,v)=>{if($(id).innerHTML!==v)$(id).innerHTML=v}
let s,sock,create=true,deadline=0,quit=false,rows=[],noticeTimer,retry,lastTimer,alarm,guessAt=0
let audio,ctx,ref=null
function updateReference(){
 const own=art()&&['paint','closing'].includes(s.phase)
 const src=s.artId?'/art/'+s.artId+':ref?room='+s.room:own&&ref?.round===s.paintId?ref.image:null
 $('refCard').hidden=!src
 $('paper').className=src?(own?'compare':'compare reveal'):''
 $('refCaption').textContent=own?'仅你可见 · 揭晓后全员可见':'画手的参考图'
 $('refCard').querySelector('button').hidden=!canDraw()
 if(src&&$('refImage').getAttribute('src')!==src)$('refImage').src=src
 if(!src)$('refImage').removeAttribute('src')
}
$('refImage').onclick=()=>{dialog('<h2>参考图</h2><img class="reference-large" alt="参考图">');$('content').lastChild.src=$('refImage').src}
$('refFile').onchange=async e=>{
 const file=e.target.files[0],round=s?.paintId;e.target.value=''
 if(!file||!canDraw())return
 try{
 if(file.size>15000000||!['image/png','image/webp','image/jpeg'].includes(file.type))throw Error()
 const pic=await createImageBitmap(file)
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
 for(let size=900;size>=135;size=Math.floor(size*.78)){
 const k=Math.min(1,size/Math.max(pic.width,pic.height))
 canvas.width=Math.max(1,Math.round(pic.width*k));canvas.height=Math.max(1,Math.round(pic.height*k))
 ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(pic,0,0,canvas.width,canvas.height)
 const image=canvas.toDataURL('image/jpeg',.8)
 if(image.length<=55000){pic.close();send('ref',{image,round});return}
 }
 pic.close();throw Error()
 }catch{toast('请选择 15 MB 以内的 JPG、PNG 或 WebP 图片')}
}
const modal=$('modal')
function dialog(str){$('content').innerHTML=str;if(!modal.open)modal.showModal()}
function toast(str){const el=$('toast');(modal.open?modal:document.body).append(el);el.textContent=str;el.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>el.hidden=true,3200)}
modal.onclose=()=>{document.body.append($('toast'))}
function send(t,data={}){if(sock?.readyState===1)sock.send(JSON.stringify({t,round:s?.paintId,...data}));else toast('连接恢复中')}
const isHost=()=>s.me===s.host,art=()=>s.me===s.artist,canDraw=()=>sock?.readyState===1&&s&&art()&&s.phase==='paint'&&!s.paused
const pad=board($('canvas'),send,canDraw)
function passwordFields(){
 const lock=create&&$('lock').checked
 $('pwdbox').hidden=$('pwd').disabled=create&&!lock
 $('pwd').required=lock
 $('pwdhint').textContent=lock?'必填，邀请链接不含密码':'无密码房可留空'
 $('pwd').value=''
}
$('lock').onchange=passwordFields
function mode(x){create=x;$('lockbox').hidden=!x;$('lock').checked=false;passwordFields();$('joinError').hidden=true;$('codebox').hidden=x;$('code').required=!x;$('go').textContent=x?'创建房间　→':'加入房间　→';document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('active',b.dataset.a===(x?'create':'join')))}
$('nick').value=localStorage.nick||''
document.body.classList.toggle('dark',localStorage.theme==='dark')
const room=new URLSearchParams(location.search).get('room')?.trim().match(/^([0-9]{6})(?![0-9])/)?.[1]
if(room){mode(false);$('code').value=room}
function connect(code,first=false,password=''){
 quit=false;clearTimeout(retry);$('joinError').hidden=true
 const token=localStorage['room'+code]||Array.from(crypto.getRandomValues(new Uint8Array(18)),n=>n.toString(16).padStart(2,'0')).join('')
 const socket=new WebSocket(location.origin.replace(/^http/,'ws')+'/ws?room='+code)
 sock=socket
 socket.onopen=()=>{if(sock!==socket||quit)return socket.close();send('join',{code,create:first,name:$('nick').value,password,token})}
 function kicked(){
  localStorage.removeItem('room'+code)
  leave();$('code').value=code
  $('joinError').textContent='你已被房主踢出房间';$('joinError').hidden=false
 }
 socket.onclose=e=>{
 if(socket!==sock||quit)return
 if(e.code===4003)return kicked()
 if(e.code===4001){leave();toast('此身份已在其他页面登录');return}
 $('go').disabled=false
 if(s){$('status').textContent='重连中…';retry=setTimeout(()=>connect(code),1600)}else toast('无法连接，请检查服务')
 }
 socket.onmessage=e=>{
 if(socket!==sock||quit)return
 const m=JSON.parse(e.data)
 if(m.kicked||m.rejected&&m.error==='你已被房主踢出房间')return kicked()
 if(m.rejected){quit=true;socket.close();$('go').disabled=false;$('game').hidden=true;$('home').hidden=false;s=null}
 if(m.error){
 if(m.rejected){$('joinError').textContent=m.error;$('joinError').hidden=false;if(!create&&m.error.includes('密码')){$('pwd').focus();$('pwd').select()}}
 toast(m.error)
 }
 if(m.rows){rows=m.rows;searchRows()}
 if(m.gallery)gallery(m.gallery,s.room,dialog,send,toast)
 if('reference' in m){ref={round:m.round,image:m.reference};if(s)updateReference()}
 if(m.cancelPreview)pad.cancel()
 if(m.board)pad.reset(m.board)
 if(m.stroke)pad.commit(m.stroke)
 if(m.preview)pad.preview(m.preview)
 if(m.state){
 if(!s){localStorage['room'+code]=token;history.replaceState(null,'','?room='+code);$('home').hidden=true;$('game').hidden=false}
 const old=s;s=m.state;if(old?.phase==='paint'&&(s.phase!=='paint'||s.paused))pad.cancel();if(ref?.round!==s.paintId)ref=null
 if(old?.phase!==s.phase){if(modal.open)modal.close();rows=[];$('answer').value='';guessAt=0;alarm=false}
 if(s.phase==='paint'&&s.wins?.length>(old?.wins?.length||0))tone(740)
 deadline=Date.now()+s.left;render()
 }}
}
function leave(){quit=true;clearTimeout(retry);sock?.close();s=null;modal.close();$('home').hidden=false;$('game').hidden=true;$('go').disabled=false;history.replaceState(null,'','/');mode(false)}
$('enter').onsubmit=e=>{e.preventDefault();localStorage.nick=$('nick').value.trim();if(!localStorage.nick)return toast('请输入昵称')
 const code=create?String(Math.floor(100000+Math.random()*900000)):$('code').value.trim()
 if(!/^\d{6}$/.test(code))return toast('请输入六位数字')
 const password=$('pwd').disabled?'':$('pwd').value.trim()
 if(create&&$('lock').checked&&!password)return toast('请设置密码或取消勾选')
 $('go').disabled=true;connect(code,create,password)}
if(room&&localStorage['room'+room])connect(room)
function tone(hz){
 if(!ctx||localStorage.silent==='1')return
 const o=ctx.createOscillator(),v=ctx.createGain();o.frequency.value=hz;v.gain.value=.06;v.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.18);o.connect(v);v.connect(ctx.destination);o.start();o.stop(ctx.currentTime+.2)
}
function clock(){
 if(!s)return
 const left=Math.ceil((s.paused?s.left:deadline-Date.now())/1000)
 $('time').textContent=s.offline?'等待画手 '+Math.max(0,Math.ceil((s.offline-Date.now())/1000))+'s':s.paused?'已暂停':s.phase==='paint'?Math.max(0,left)+'s':''
 if(s.phase==='paint'&&left<=10&&!alarm){tone(520);alarm=true}
 const b=$('guess').querySelector('button'),n=Math.ceil((guessAt-Date.now())/1000)
 b.disabled=n>0||!!s.paused||sock?.readyState!==1;b.textContent=n>0?n+'s':'抢答'
}
setInterval(clock,200)
const name=id=>esc(s.people.find(p=>p.id===id)?.name||s.pastNames?.[id]||'已离开')
function feed(id,body){const e=$(id);if(e.dataset.value!==body){e.dataset.value=body;e.innerHTML=body;e.scrollTop=e.scrollHeight}}
function render(){
 const h=isHost(),a=art(),c=s.c,phase=s.phase,lobby=phase==='lobby',result=phase==='result',over=phase==='over',pick=phase==='pick',live=['paint','closing'].includes(phase),mine=s.wins?.find(w=>w.id===s.me)
 $('invite').textContent=(s.locked?'🔒 有密码 ':'房间 ')+s.room+'　复制邀请'
 $('status').textContent=lobby?'准备大厅':over?'本局结束':'第 '+s.round+' 轮 · '+({pick:'画手选题',paint:'作画中',closing:'判题中',result:'本题揭晓'})[phase]
 html('admin',(s.total?btn('gallery','画廊 '+s.total):'')+(h?btn('manage','管理')+(live||pick?btn('pause',s.paused?'继续':'暂停'):''):''))
 clock()
 $('ranktitle').textContent='玩家 '+s.people.filter(x=>x.online).length+' / '+c.cap
 html('players',[...s.people].sort((x,y)=>y.score-x.score).map(p=>'<div class="row"><span>'+(p.id===s.artist?'✎ ':'')+esc(p.name)+(p.id===s.me?' (我)':'')+(p.id===s.host?' · 房主':'')+(p.online?'':' · 离线')+'</span><b>'+p.score+' 分</b>'+(h&&p.id!==s.me?btn('kick','踢出',p.id,'danger'):'')+'</div>').join(''))
 feed('messages',s.messages.map(m=>'<div>'+(m.by?'<b>'+esc(m.by)+'　</b>':'')+esc(m.text)+'</div>').join(''))
 feed('feed',(s.wrong||[]).map(x=>'<div>'+name(x.id)+' 猜的是 '+esc(x.text)+'</div>').join('')+(s.wins||[]).map(x=>'<div class="ok">✓ '+name(x.id)+' 猜对了！ +'+x.points+'</div>').join(''))
 updateReference();$('draw').hidden=!(live||result);$('tools').hidden=!a||phase!=='paint'||!!s.paused;$('canvas').classList.toggle('ready',canDraw())
 $('guess').hidden=a||!!mine||phase!=='paint'
 const tags='<div class="chips">'+[c.mode==='anime'?'猜作品':'猜角色',c.seconds+' 秒 / 题',c.rounds?c.rounds+' 轮':'无限轮',s.size+' 部动画',{smart:'智能判题',strict:'严格匹配',manual:'人工判题'}[c.match]].map(x=>'<span>'+x+'</span>').join('')+'</div>'
 let notice='',actions='',picks='',judge=''
 if(lobby){
 notice='<div class="welcome"><img src="cat.svg"><p>分享房间号，邀请伙伴入座</p><strong>'+s.room+'</strong></div>'+tags
 actions=h?btn('settings','房间与题库设置')+btn('start','开始游戏 →','','primary'):'等待房主开始…'
 }else if(over){
 const rank=[...s.people].sort((x,y)=>y.score-x.score)
 notice='<h2>本局排行榜</h2>'+rank.map((p,i)=>'<div class="row info"><b>'+ (1+rank.filter(x=>x.score>p.score).length)+'　'+esc(p.name)+'</b><span>答对 '+p.hits+' 题　命中 '+Math.round(p.hits/Math.max(1,p.tries)*100)+'%　平均 '+(p.ms/Math.max(1,p.hits)/1000).toFixed(1)+'s　画中 '+p.guessed+' 人次</span><b>'+p.score+' 分</b></div>').join('')+'<br>'+['guessed','first','hits','zero'].map((k,i)=>{let best=Math.max(...rank.map(x=>x[k]));return best?'<p>'+['灵魂画师','抢答之王','动漫高手','抽象艺术家'][i]+'　'+rank.filter(x=>x[k]===best).map(x=>esc(x.name)).join('、')+'</p>':''}).join('')
 actions=btn('gallery','查看画廊')+(h?btn('reset','再来一局','','primary'):'')
 }else if(pick){
 notice=a?'<h2>选一道你想画的题</h2>确认后开始计时，只有你能看到候选题。':'<div class="welcome"><img src="cat.svg"><h2>'+name(s.artist)+' 正在挑选题目…</h2></div>'
 if(a){picks=s.loading?'正在准备题目…':'<div class="picks">'+(s.choices||[]).map(choice).join('')+'</div>';actions=s.loading?'':btn('refresh','↻ 换一批')+btn('search','搜索指定题目')}
 }else if(result){
 notice='<h2>答案是「'+esc(s.q?.title)+'」</h2>'+name(s.artist)+' 作画　+'+Math.min(10,s.wins.length*2)+' 分　'+s.wins.map((w,i)=>'第 '+(i+1)+' 名 '+name(w.id)+' +'+w.points).join('　')
 actions=btn('gallery','点赞与下载')+((h||a)?btn('next','继续 →','','primary'):'等待下一题')
 }else{
 notice='<div class="row"><b>'+(a?'请画出「'+esc(s.q.title)+'」':name(s.artist)+' 正在画'+(c.mode==='role'?'角色':'作品'))+'</b>'+(s.hint?'所属作品　'+esc(s.hint):'')+(mine?'✓ 已猜对 +'+mine.points:'')+'</div>'+(s.tip?'<div class="info">画手提示　'+esc(s.tip)+'</div>':'')
 if(a){
 judge=(s.head?'<b>待判 '+s.pending+'　'+name(s.head.id)+'：'+esc(s.head.text)+'</b>'+btn('yes','✓ 对 (Y)','','primary')+btn('no','× 错 (N)'):'暂时没有待判答案')+(s.batch?.length>1?btn('batch','批量判错'):'')+btn('revoke','撤销判定')
 actions=(phase==='paint'?btn('uploadRef',ref?.image?'更换参考图':'上传参考图'):'')+btn('tip','给提示')+btn('fullscreen','全屏')+btn('end','结束本题','','danger')
 }else if(phase==='closing')actions='时间到，等待画手判完剩余答案…'
 }
 html('notice',notice);html('actions',actions);html('pick',picks);html('judge',judge)
}
function choice(q){return btn(q.role||s.c.mode==='anime'?'pick':'roles',esc(q.title)+(q.show?'<small>'+esc(q.show)+'</small>':q.year?'<small>'+q.year+'</small>':''),q.id+':'+(q.subject||''))}
function searchRows(){if($('rows'))html('rows',rows.map(choice).join('')||'未找到，试试作品名或条目 ID')}
function settings(){
 const c=s.c
 function field(k,label,options,min,max){return '<label>'+label+(options?'<select name="'+k+'">'+Object.entries(options).map(([v,t])=>'<option value="'+v+'" '+(String(c[k])===v?'selected':'')+'>'+t+'</option>').join('')+'</select>':'<input name="'+k+'" type="number" required min="'+min+'" max="'+max+'" value="'+c[k]+'">')+'</label>'}
 dialog('<h2>房间与题库设置</h2><form id="settings"><div class="fields">'+field('mode','玩法',{anime:'猜作品',role:'猜角色'})+field('match','判题方式',{smart:'智能判题',manual:'全人工',strict:'严格匹配'})+field('cap','人数上限',null,2,40)+field('seconds','作画秒数',null,10,600)+field('rounds','轮数（0 为无限）',null,0,50)+field('main','角色范围',{false:'主角与配角',true:'仅主角'})+field('hint','角色所属作品',{never:'隐藏',always:'开画显示',half:'过半显示'})+field('pop','热门题库',{true:'启用',false:'关闭'})+field('min','起始年份',null,1900,2100)+field('max','结束年份',null,1900,2100)+field('limit','热门数量',null,1,3000)+field('merge','来源组合',{or:'并集',and:'交集'})+field('status','BGM 收藏状态',{0:'全部',1:'想看',2:'看过',3:'在看',4:'搁置',5:'抛弃'})+'</div><label>BGM 来源 · 用空格分隔<input name="sources" placeholder="user:用户名 index:目录编号" value="'+esc(c.sources)+'"></label><button class="primary">应用设置</button></form>')
 $('settings').onsubmit=e=>{e.preventDefault();let data=Object.fromEntries(new FormData(e.target));for(let k in c)if(typeof c[k]==='number')data[k]=+data[k];else if(typeof c[k]==='boolean')data[k]=data[k]==='true';send('settings',{c:data});modal.close()}
}
function manage(){dialog('<h2>房间管理</h2>'+(s.locked?btn('unlock','取消房间密码'):'')+s.people.map(p=>'<div class="row"><b>'+esc(p.name)+'</b><div>'+btn('score','调分',p.id)+(p.online&&p.id!==s.me?btn('transfer','转让',p.id):'')+(p.id!==s.me?btn('kick','踢出',p.id,'danger'):'')+'</div></div>').join('')+'<div class="chips">'+(!['lobby','over'].includes(s.phase)?btn('skip','跳过画手')+btn('stop','提前结算'):'')+btn('reset','重新开始','','danger')+'</div>')}
$('guess').onsubmit=e=>{e.preventDefault();if(s?.paused||sock?.readyState!==1||Date.now()<guessAt||!$('answer').value.trim())return;send('answer',{text:$('answer').value});guessAt=Date.now()+2020;$('answer').value='';$('answer').focus();clock()}
$('chat').onsubmit=e=>{e.preventDefault();send('chat',{text:$('message').value});$('message').value=''}
const tools={pen:'画笔',eraser:'橡皮',line:'直线',circle:'圆形',rect:'矩形',fill:'填色'}
html('tools',Object.entries(tools).map(([k,v])=>btn('tool',v,k,k==='pen'?'active':'')).join('')+btn('undo','↶')+btn('redo','↷')+btn('clear','清空')+'<br>'+['#2d304b','#fa7272','#ffac44','#fdd764','#54b989','#489ce0','#9d78d4'].map(x=>'<button class="dot" style="background:'+x+'" data-a="color" data-v="'+x+'"></button>').join('')+'<input type="color" id="color" value="#2d304b">粗细<input type="range" id="w" min="1" max="65" value="6">透明度<input type="range" id="alpha" min="0.1" max="1" step="0.05" value="1">')
for(let k of ['color','w','alpha'])$(k).oninput=e=>pad.opt[k]=k==='color'?e.target.value:+e.target.value
document.addEventListener('keydown',e=>{if(!s||!art()||s.paused||e.isComposing||e.repeat||modal.open||e.target.matches('input,textarea,select'))return
 if(e.ctrlKey||e.metaKey){if(canDraw()&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();send(e.shiftKey||e.key.toLowerCase()==='y'?'redo':'undo')}return}if(!e.altKey&&s.head&&['y','n'].includes(e.key.toLowerCase()))send('judge',{seq:s.head.seq,ok:e.key.toLowerCase()==='y'})})
document.addEventListener('click',async e=>{
 if(window.AudioContext)ctx??=new AudioContext()
 const b=e.target.closest('[data-a]');if(!b)return
 const {a,v}=b.dataset
 if(a==='close')return modal.close()
 if(a==='theme'){localStorage.theme=document.body.classList.toggle('dark')?'dark':'light';return}
 if(a==='help')return dialog('<h2>怎么玩？</h2><p>至少两人。分享邀请链接，房主选好题库后开局。每轮每人画一次，中途加入立即可猜，下轮开始轮画。</p><p>画手可无限换题，也能搜索指定作品。选中就开始计时。不能写答案、首字母或拼音。</p><p>每 2 秒可猜一次。服务器按收答顺序排队，只自动通过符合规则的队首，其余由画手按 Y 或 N 判定。错答公开，答对只公布昵称。</p><p>前 3 名得 10、8、6 分，其他猜对者各得 4 分。画手每被猜对一人得 2 分，最高 10 分。</p><p>画布支持触控，Ctrl + Z 撤销笔画。聊天框不计抢答。</p>')
 if(a==='sound'){dialog('<h2>声音设置</h2><label><input type="checkbox" id="beep" '+(localStorage.silent==='1'?'':'checked')+'> 猜对和倒计时音效</label><div class="info">内置原创配乐《画室午后》 · 57 秒<br><small>仅本机播放，默认关闭</small></div><label>也可选择本机音乐<input type="file" id="music" accept="audio/*"></label><label>音乐音量<input id="volume" type="range" min="0" max="1" step=".01" value="'+(localStorage.vol||.15)+'"></label>'+btn('toggle',audio&&!audio.paused?'暂停音乐':'播放音乐')+' '+btn('builtin','播放内置曲','','primary'))
 $('beep').onchange=e=>{localStorage.silent=e.target.checked?'0':'1';tone(630)}
 $('music').onchange=e=>{if(e.target.files[0]){audio?.pause();audio=new Audio(URL.createObjectURL(e.target.files[0]));$('content').querySelector('[data-a=toggle]').click()}}
 $('volume').oninput=e=>{localStorage.vol=e.target.value;if(audio)audio.volume=+localStorage.vol};return}
 if(a==='builtin'){audio?.pause();if(audio?.src.startsWith('blob:'))URL.revokeObjectURL(audio.src);audio=new Audio('/theme.mp3');$('content').querySelector('[data-a=toggle]').click();return}
 if(a==='toggle'){audio??=new Audio('/theme.mp3');audio.loop=true;audio.volume=Number(localStorage.vol||.15);if(audio.paused){try{await audio.play();b.textContent='暂停音乐'}catch{toast('播放失败，请检查音频或网络')}}else{audio.pause();b.textContent='播放音乐'}return}
 if(a==='create'||a==='join')return mode(a==='create')
 if(a==='leave'){if(confirm('离开当前房间？'))leave();return}
 if(a==='unlock'){if(confirm('取消密码后，知道房间号的人都可加入。确定取消？')){send('unlock');modal.close()}return}
 if(a==='invite'){
 const link=location.origin+'/?room='+s.room
 const note=s.locked?'（请另发房间密码）':''
 try{await navigator.clipboard.writeText(link);toast('邀请链接已复制'+note)}catch{prompt('复制邀请链接'+note,link)}return
 }
 if(a==='manage')return manage()
 if(a==='settings')return settings()
 if(a==='search'){dialog('<h2>搜索动画标题或编号</h2><form id="find"><input id="term" required><button>查找</button></form><div id="rows" class="picks"></div>');$('find').onsubmit=e=>{e.preventDefault();send('search',{text:$('term').value})};return}
 if(a==='pick'||a==='roles'){let [id,subject]=v.split(':').map(Number);send(a,{id,subject});if(a==='pick')modal.close();return}
 if(a==='tool'){pad.opt.tool=v;document.querySelectorAll('[data-a=tool]').forEach(x=>x.classList.toggle('active',x===b));return}
 if(a==='color'){pad.opt.color=$('color').value=v;return}
 if(a==='uploadRef'){if(confirm('选择你有权使用的参考图。作画时仅你可见，揭晓后会展示给全房间并保存到本局画廊。'))$('refFile').click();return}
 if(a==='removeRef')return send('ref',{image:'',round:s.paintId})
 if(a==='clear'){if(!canDraw())return;if(confirm('清空画布？'))pad.clear();return}
 if(a==='fullscreen'){if(document.fullscreenElement)await document.exitFullscreen();else await $('stage').requestFullscreen();return}
 if(a==='yes'||a==='no')return send('judge',{ok:a==='yes',seq:s.head?.seq})
 if(a==='batch'){const items=s.batch;if(confirm('以下答案全部判错？\n'+items.map(x=>name(x.id)+'：'+x.text).join('\n')))send('batch',{seq:items[0].seq,last:items.at(-1).seq});return}
 if(a==='tip'){let text=prompt('发送文字提示');if(text)send(a,{text});return}
 if(a==='score'){let n=prompt('调整分数（可输入负数）');if(n)send(a,{id:v,n});modal.close();return}
 if(a==='kick'){
  const person=s.people.find(p=>p.id===v)
  if(!isHost()||!person||v===s.me)return
  const note=s.artist===v&&['pick','paint','closing'].includes(s.phase)?'当前画手将被跳过，已判定的得分保留。':''
  if(confirm('确定将「'+person.name+'」踢出房间？'+note)){send('kick',{id:v});modal.close()}
  return
 }
 if(['reset','stop','transfer','skip','end'].includes(a)){if(!confirm('确认'+b.textContent+'？'))return;modal.close()}
 send(a,{id:v})
})
