import {defaults,draw,key,judge,settle,match} from './rules.js'
import {pool,search,detail,characters,catalog,offlineRoles} from './bgm.js'
const clean=(v,n=50)=>String(v??'').trim().slice(0,n)
const check=(x,msg='当前无法操作')=>{if(!x)throw Error(msg)}
const stats=()=>({score:0,hits:0,first:0,guessed:0,zero:0,ms:0,tries:0})
export class Room {
 constructor(code,archive){
  this.epoch=0;this.code=code;this.archive=archive;this.clients=new Map()
  this.g={phase:'lobby',people:{},c:{...defaults},messages:[],gallery:[],votes:{},round:0,strokes:[],answers:[],known:[],memory:[],history:{},pool:catalog.filter(x=>x.year>=2005).slice(0,1000)}
 }
 send(id,obj){const c=this.clients.get(id);if(c?.readyState===1)c.send(JSON.stringify(obj))}
 log(text,by=''){let a=this.g.messages;a.push({text,by});if(a.length>100)a.shift()}
 online(){return [...this.clients.keys()]}
 join(socket,m){
  const g=this.g,k=clean(m.token,80)
  check(/^[a-f0-9-]{32,64}$/.test(k),'请刷新后重试')
  let p=Object.values(g.people).find(p=>p.token===k)
  check(!p?.removed,'你已被房主踢出房间')
  if(!p||!this.clients.has(p.id)){
   const reserve=g.offline&&p?.id!==g.artist?1:0
   check(this.clients.size+reserve<g.c.cap,'房间已满')
  }
  if(!p){
   if(g.host){
    check(!m.create,'随机房号已被占用，请重新创建')
    if(g.password){
     check(clean(m.password),'这个房间设有密码，请向房主索取后再加入')
     check(g.password===clean(m.password),'房间密码不正确，请重新输入')
    }
   }else check(m.create,'没有找到该房间，请确认房间号和游戏网址')
   check(Object.keys(g.people).length<100,'房间已达到累计加入上限')
   const name=clean(m.name,12);check(name&&!Object.values(g.people).some(x=>!x.removed&&x.name===name),'请换一个昵称')
   p={name,token:k,id:crypto.randomUUID(),...stats()}
   g.people[p.id]=p
   if(!g.host){g.host=p.id;g.password=clean(m.password)}
   this.log(name+' 加入了房间')
  }
  const old=this.clients.get(p.id);this.clients.set(p.id,socket)
  if(old&&old!==socket)old.close(4001,'replaced')
  if(g.offline&&p.id===g.artist){g.offline=0;if(!g.manualPause)this.resume()}
  if(!this.clients.has(g.host)&&!this.recovering)g.host=p.id
  if(p.id===g.host)this.recovering=false
  this.empty=0;this.sync(p.id);this.publish()
  if(p.id===g.artist&&g.phase==='pick'&&!g.loading&&!g.choices?.length)this.candidates()
  return p.id
 }
 leave(id,socket){
  if(this.clients.get(id)!==socket)return
  this.clients.delete(id);const g=this.g
  if(!this.clients.size)this.empty=Date.now()
  if(g.host===id&&this.clients.size)g.host=this.online()[0]
  if(g.artist===id&&['pick','paint','closing'].includes(g.phase)){this.pause();g.offline=Date.now()+60000}
  if(!g.paused&&g.phase==='paint'&&this.allSolved(judge(g)))this.finish()
  this.publish()
 }
 kick(target){
  const g=this.g,id=target.id,socket=this.clients.get(id)
  check(id!==g.host&&!target.removed,'无法踢出该玩家')
  // Remove membership before close so the disconnect handler cannot reserve a seat.
  this.clients.delete(id)
  target.removed=true
  g.order=g.order?.filter(x=>x!==id)??[]
  this.log(target.name+' 已被房主踢出房间')
  if(socket?.readyState===1){
   socket.send(JSON.stringify({kicked:true}))
   socket.close(4003,'removed')
  }
  if(g.artist===id&&g.phase==='pick'){this.next();return}
  if(!['paint','closing'].includes(g.phase))return
  if(g.artist===id){this.finish();return}
  // Keep previous verdicts and ranks. Skip pending guesses without renumbering the queue.
  const head=judge(g).head
  if(head)for(const a of g.answers)if(a.id===id&&a.seq>=head.seq)a.cancelled=true
  const j=judge(g)
  if(!g.paused&&((g.phase==='closing'&&!j.head)||this.allSolved(j)))this.finish()
 }
 allSolved(j){
  const guessers=this.online().filter(id=>id!==this.g.artist)
  return !j.head&&guessers.length>0&&guessers.every(id=>j.wins.some(w=>w.id===id))
 }
 sync(id){this.send(id,{board:this.g.strokes});if(id===this.g.artist&&this.g.reference)this.send(id,{reference:this.g.reference,round:this.g.paintId})}
 pause(){this.g.paused||=Date.now()}
 resume(){const g=this.g;if(g.paused&&g.end)g.end+=Date.now()-g.paused;g.paused=0}
 view(id){
  const g=this.g,artist=g.artist===id,show=['result','over'].includes(g.phase),j=g.q?judge(g):null
  const left=Math.max(0,(g.end||0)-(g.paused||Date.now()))
  return {me:id,room:this.code,host:g.host,c:id===g.host?g.c:{...g.c,sources:''},size:g.pool.length,pastNames:Object.fromEntries(Object.values(g.people).filter(p=>p.removed&&(g.artist===p.id||g.answers.some(a=>a.id===p.id&&!a.cancelled))).map(p=>[p.id,p.name])),people:Object.values(g.people).filter(p=>!p.removed).map(({token,...p})=>({...p,online:this.clients.has(p.id)})),
   locked:!!g.password,phase:g.phase,paintId:g.paintId,artId:show&&g.gallery.at(-1)?.hasRef?g.gallery.at(-1).id:null,artist:g.artist,round:g.round,left,paused:g.paused,offline:g.offline,tip:g.tip,loading:g.loading,
   choices:artist&&g.phase==='pick'?g.choices:null,q:artist||show?g.q:null,
   hint:g.q?.role&&(g.c.hint==='always'||g.c.hint==='half'&&left<=g.c.seconds*500)?g.q.show:null,
   head:artist?j?.head:null,batch:artist&&j?.head?this.batch(j):[],pending:artist&&j?.head?g.answers.slice(j.head.seq).filter(a=>!a.cancelled&&!j.wins.some(w=>w.id===a.id)).length:0,
   wins:j?.wins.map(({id,points,ms})=>({id,points,ms})),wrong:j?.wrong.map(({id,text})=>({id,text})).slice(-100),
   messages:g.messages,total:g.gallery.length}
 }
 batch(j){
  const g=this.g,result=[]
  for(const a of g.answers.slice(j.head.seq)){
   if(a.cancelled||j.wins.some(x=>x.id===a.id))continue
   if(result.length>=6||match(g.q,g.c.match,a.text,j.learned))break
   result.push({seq:a.seq,text:a.text,id:a.id})
  }
  return result
 }
 publish(){this.checkpoint?.();for(let id of this.online())this.send(id,{state:this.view(id)})}
 async candidates(){
  const g=this.g,stamp=++this.epoch
  g.loading=true;this.publish()
  let picks=draw(g.pool,g.history)
  if(g.c.mode==='role'){
   let a=await Promise.allSettled(picks.map(s=>characters(s,g.c.main)))
   let roles=a.flatMap(r=>r.value||[])
   if(!roles.length&&g.c.pop&&!g.c.sources){const ids=new Set(g.pool.map(x=>x.id));roles=offlineRoles(g.c.main).filter(x=>ids.has(x.subject));this.send(g.artist,{error:'使用本地缓存的角色题库'})}
   picks=draw([...new Map(roles.map(x=>[x.id,x])).values()],g.history)
  }
  if(this.epoch!==stamp)return
  g.choices=picks;g.loading=false
  if(!picks.length)this.send(g.artist,{error:'未取得角色，请刷新或搜索作品'})
  this.publish()
 }
 next(){
  const g=this.g;this.epoch=(this.epoch||0)+1
  Object.assign(g,{manualPause:false,paused:0,offline:0,end:0,loading:false,tip:'',answers:[],known:[],q:null,reference:'',paintId:null,strokes:[],redo:[],choices:[],last:{}})
  for(let id of this.online())this.sync(id)
  g.order=g.order.filter(x=>this.clients.has(x))
  if(this.clients.size<2){g.phase='over';g.artist=null;return}
  if(!g.order.length){
   if((g.c.rounds&&g.round>=g.c.rounds)||this.clients.size<2){g.phase='over';g.artist=null;return}
   g.round++;g.order=this.online().sort(()=>Math.random()-.5)
  }
  g.artist=g.order.shift();g.phase='pick';this.candidates()
 }
 finish(stop=false){
  const g=this.g
  if(g.phase==='paint'||g.phase==='closing'){
   const wins=settle(g),item={n:g.gallery.length+1,id:crypto.randomUUID(),title:g.q.title,artist:g.people[g.artist].name,hasRef:!!g.reference,likes:[],wins:wins.map(w=>({name:g.people[w.id].name,ms:w.ms}))}
   for(const x of this.online())this.send(x,{board:g.strokes})
   g.gallery.push(item);this.archive(item.id,g.strokes,g.reference);g.reference=''
  }
  g.phase=stop?'over':'result';g.manualPause=false;g.paused=g.offline=g.end=0
 }
 tick(){
  const g=this.g
  if(this.recovering&&Date.now()>this.recovering&&this.clients.size){this.recovering=false;if(!this.clients.has(g.host))g.host=this.online()[0];this.publish()}
  if(g.offline&&Date.now()>=g.offline){if(g.phase==='pick')this.next();else this.finish();this.publish()}
  if(!g.paused&&g.phase==='paint'&&g.c.hint==='half'&&!g.half&&g.end-Date.now()<=g.c.seconds*500){g.half=true;this.publish()}
  if(!g.paused&&g.phase==='paint'&&Date.now()>=g.end){
   g.phase='closing';if(!judge(g).head)this.finish();this.publish()
  }
 }
 async act(id,m){
  const g=this.g,p=g.people[id];if(!p||!this.clients.has(id))return
  const host=id===g.host,art=g.artist===id,t=m.t,person=Object.hasOwn(g.people,m.id)?g.people[m.id]:null
  if(!['preview','stroke','undo','redo'].includes(t)){const now=Date.now();if(now-(p.actionAt||0)>1000){p.actionAt=now;p.actions=0}check(++p.actions<12,'操作太频繁')}
  check(['chat','transfer','kick','score','like','gallery','pause','stop','skip','reset','settings','start','next','refresh','search','roles','pick','answer','stroke','preview','cancelPreview','undo','redo','ref','tip','end','judge','batch','revoke','unlock'].includes(t))
  this.tick()
  if(m.round!=null&&['answer','tip','judge','revoke','batch','end','stroke','preview','cancelPreview','undo','redo','next'].includes(t))check(m.round===g.paintId,'题目已切换，上一题的操作已忽略')
  if(t==='chat'){let s=clean(m.text,150);if(!s)return;check(!p.chatAt||Date.now()-p.chatAt>450,'发送太快');p.chatAt=Date.now();this.log(s,p.name)}
  else if(t==='unlock'){check(host&&g.password);g.password='';this.log('房主已取消房间密码')}
  else if(t==='transfer'||t==='kick'||t==='score'){
   check(host&&person&&!person.removed,'仅房主可管理当前玩家')
   if(t==='kick')this.kick(person)
   else if(t==='score'){let n=Number(m.n);check(Number.isInteger(n)&&Math.abs(n)<=100);person.score+=n;this.log(p.name+' 调整 '+person.name+' 的积分 '+(n>=0?'+':'')+n)}
   else{check(m.id!==id&&this.clients.has(m.id));g.host=m.id}
  }
  else if(t==='like'){const item=g.gallery.find(x=>x.id===m.id);check(item);if(!item.likes.includes(id))item.likes.push(id)}
  else if(t==='gallery'){this.send(id,{gallery:g.gallery});return}
  else if(t==='pause'){check(host&&!g.offline&&['pick','paint','closing'].includes(g.phase));g.manualPause=!g.paused
   if(g.manualPause)this.pause()
   else{this.resume();if(g.phase==='paint'&&this.allSolved(judge(g)))this.finish()}}
  else if(t==='stop'||t==='skip'){check(host&&g.phase!=='lobby');if(t==='stop')this.finish(true);else if(g.phase==='pick')this.next();else if(['paint','closing'].includes(g.phase))this.finish()}
  else if(t==='reset'){check(host);this.epoch++;this.removeArt?.();Object.assign(g,{phase:'lobby',manualPause:false,round:0,strokes:[],reference:'',paintId:null,order:[],q:null,artist:null,paused:0,offline:0,history:{},memory:[],gallery:[],answers:[],loading:false,tip:''});for(let x of Object.values(g.people)){if(x.removed)delete g.people[x.id];else Object.assign(x,stats())};for(let x of this.online())this.sync(x)}
  else if(t==='settings'){
   check(host&&g.phase==='lobby'&&m.c&&typeof m.c==='object')
   const c=Object.fromEntries(Object.keys(defaults).map(k=>[k,m.c[k]??defaults[k]]))
   for(let [k,min,max] of [['cap',2,40],['seconds',10,600],['rounds',0,50],['limit',1,3000],['min',1900,2100],['max',1900,2100],['status',0,5]])check(Number.isInteger(c[k])&&c[k]>=min&&c[k]<=max,'请检查范围 '+k)
   check(['smart','manual','strict'].includes(c.match)&&['role','anime'].includes(c.mode)&&['never','half','always'].includes(c.hint)&&['or','and'].includes(c.merge)&&typeof c.main==='boolean'&&typeof c.pop==='boolean')
   check(c.cap>=this.clients.size,'人数上限太低');c.sources=clean(c.sources,300)
   let list=await pool(c);check(g.phase==='lobby'&&g.host===id);g.c=c;g.pool=list;this.log('房间设置已更新，共 '+list.length+' 部作品')
  }
  else if(t==='start'){check(host&&g.phase==='lobby'&&this.clients.size>=2,'需要至少两位玩家');g.order=[];this.next()}
  else if(t==='next'){check((host||art)&&g.phase==='result');this.next()}
  else{
   check(!g.paused,'游戏暂停中')
   if(g.phase==='pick'){
    check(art&&!g.loading)
    if(t==='refresh'){check(Date.now()-(g.refreshed||0)>700,'稍等一下再换题');g.refreshed=Date.now();return this.candidates()}
    if(t==='search'){let rows=search(clean(m.text));this.send(id,{rows});return}
    if(t==='roles'){check(Date.now()-(g.roleSearch||0)>800,'请稍后再查询');g.roleSearch=Date.now();const s=catalog.find(x=>x.id===m.id);check(s&&g.c.mode==='role');this.send(id,{rows:await characters(s,g.c.main)});return}
    if(t==='pick'){
     const originalEpoch=this.epoch
     let q=g.choices.find(x=>x.id===m.id)
     if(!q&&g.c.mode==='anime')q=catalog.find(x=>x.id===m.id)
     if(!q&&m.subject&&g.c.mode==='role'){const s=catalog.find(x=>x.id===m.subject);if(s)q=(await characters(s,g.c.main)).find(x=>x.id===m.id)}
     check(originalEpoch===this.epoch&&!g.loading&&g.phase==='pick');check(q&&!!q.role===(g.c.mode==='role'))
     const stamp=this.epoch;g.loading=true;this.publish()
     try{q=await detail(q)}catch{this.send(id,{error:'BGM 详情不可用，使用已缓存题名'})}
     if(g.phase!=='pick'||this.epoch!==stamp)return
     g.q=q;g.paintId=crypto.randomUUID();g.reference='';g.coords=0;g.half=false;g.history[key(q)]=(g.history[key(q)]||0)+1
     g.known=g.memory.filter(x=>x[0]===key(q)).map(x=>x[1])
     g.loading=false;g.phase='paint';g.end=(g.paused||Date.now())+g.c.seconds*1000
    }
   }else{
    check(['paint','closing'].includes(g.phase))
    if(t==='answer'){
     check(!art&&g.phase==='paint'&&!judge(g).wins.some(x=>x.id===id))
     const text=clean(m.text,90);check(text);check(Date.now()-(g.last[id]||0)>=2000,'抢答间隔 2 秒')
     g.last[id]=Date.now();p.tries++;g.answers.push({id,text,seq:g.answers.length,ms:g.c.seconds*1000-(g.end-Date.now())})
    }else{
     check(art)
     if(t==='cancelPreview'){for(const x of this.online())if(x!==id)this.send(x,{cancelPreview:true});return}
     if(t==='stroke'||t==='preview'){
      check(g.phase==='paint')
      const s=m.s;check(Array.isArray(s.pts)&&s.pts.length<=6000&&s.pts.length>=2&&s.pts.length%2===0&&typeof s.color==='string'&&s.pts.every((x,i)=>Number.isInteger(x)&&x>=0&&x<(i%2?650:1000))&&/^#[a-f0-9]{6}$/i.test(s.color)&&s.w>=1&&s.w<=90&&s.alpha>=0&&s.alpha<=1&&['pen','line','circle','rect','fill','clear','eraser'].includes(s.tool))
      const stroke={tool:s.tool,w:+s.w,alpha:+s.alpha,pts:s.pts,color:s.color,ms:g.c.seconds*1000-g.end+Date.now()}
      if(t==='stroke'){check(g.strokes.length<2500&&(g.coords||0)+s.pts.length<=300000,'已达到本题画布容量');g.coords=(g.coords||0)+s.pts.length;g.strokes.push(stroke);g.redo=[]}
      for(let x of this.online())if(x!==id)this.send(x,{[t]:stroke})
      if(t==='stroke')this.checkpoint?.()
      return
     }
     if(t==='undo'||t==='redo'){
      check(g.phase==='paint','作画时间已结束')
      const [from,to]=t==='undo'?[g.strokes,g.redo]:[g.redo,g.strokes]
      if(from.length){
       const line=from.pop();to.push(line)
       g.coords=Math.max(0,(g.coords||0)+(t==='undo'?-1:1)*line.pts.length)
      }
      this.checkpoint?.();for(let x of this.online())this.sync(x);return
     }
     if(t==='ref'){
      check(g.phase==='paint'&&m.round===g.paintId)
      check(typeof m.image==='string'&&m.image.length<=55000&&(!m.image||/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(m.image)),'请选择体积更小的图片')
      g.reference=m.image;this.checkpoint?.();this.send(id,{reference:g.reference,round:g.paintId});return
     }
     if(t==='tip')g.tip=clean(m.text,60)
     if(t==='end')g.phase='closing'
     if(t==='judge'){
      let h=judge(g).head;check(h&&m.seq===h.seq,'队首已更新')
      h.ok=!!m.ok
     }
     if(t==='batch'){
      const j=judge(g);check(j.head&&j.head.seq===m.seq)
      const list=this.batch(j).filter(x=>x.seq<=m.last)
      for(let a of list){g.answers[a.seq].ok=false;g.answers[a.seq].group=m.seq}
     }
     if(t==='revoke'){
      const a=g.answers.findLast(x=>x.ok!==undefined)
      if(a)for(const item of g.answers)if(item===a||(a.group!==undefined&&item.group===a.group)){delete item.ok;delete item.group}
     }
    }
    const j=judge(g)
    if((g.phase==='closing'&&!j.head)||this.allSolved(j))this.finish()
   }
  }
  this.publish()
 }
}
