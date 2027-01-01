import test from 'node:test'
import assert from 'node:assert/strict'
import {judge,match,draw,defaults,settle} from '../rules.js'
import {Room} from '../room.js'
import {pool,offlineRoles} from '../bgm.js'
const q={title:'作品 第二季',id:1,aliases:['Example Season 2']}
test('季度、英文空格、数字、角色、严格与人工',()=>{
 for(let x of ['作品','作品 第一季','example','ExAMPle Season 5'])assert(match(q,'smart',x,[]))
 for(let x of ['作品外传','作','作品3'])assert(!match(q,'smart',x,[]))
 assert(!match({...q,role:true},'smart','作品',[]))
 assert(!match(q,'strict','作品',[]));assert(!match(q,'manual',q.title,[]))
})
test('别名卡队首，撤销恢复顺序，重复提交只算一次',()=>{
 let g={q,c:defaults,known:[],answers:['简称','作品','简称','作品'].map((text,i)=>({id:i%3,text,seq:i}))}
 assert.equal(judge(g).wins.length,0);g.answers[0].ok=true
 assert.deepEqual(judge(g).wins.map(x=>x.points),[10,8,6])
 delete g.answers[0].ok;assert.equal(judge(g).wins.length,0)
 g.answers[0].ok=false;assert.equal(judge(g).head.seq,2)
})
test('15 人同房、保密、重连、批量判错与撤销、自动得分',async()=>{
 const r=new Room('123456',()=>{}),ids=[]
 for(let i=0;i<15;i++)ids.push(r.join({readyState:1,send(){}},{token:String(i).padStart(32,'0'),name:'玩家'+i,create:i===0}))
 let g=r.g;await r.act(ids[0],{t:'start'})
 assert.equal(g.choices.length,6)
 let art=g.artist,players=ids.filter(id=>id!==art)
 Object.assign(g,{phase:'paint',end:Date.now()+90000,q})
 assert.equal(r.view(players[0]).q,null)
 for(let [i,id] of players.entries())await r.act(id,{t:'answer',text:i<2?'旧答案':'作品'})
 assert.equal(r.view(art).batch.length,2);assert.equal(r.view(players[0]).head,null)
 await r.act(art,{t:'batch',seq:0,last:10});assert.equal(judge(g).wrong.length,2)
 await r.act(art,{t:'revoke'});assert.equal(judge(g).head.seq,0)
 r.leave(art,r.clients.get(art));assert(g.paused)
 r.join({readyState:1,send(){}},{token:g.people[art].token})
 assert(!g.paused)
 await r.act(art,{t:'judge',ok:true,seq:0})
 assert.equal(g.phase,'result');assert.equal(g.people[art].score,10)
 assert.equal(g.people[players[0]].score,10);assert.equal(g.people[players[1]].score,8)
 assert.equal(g.people[players[13]].score,4)
})
test('本地题库与抽取不重复',async()=>{
 let list=await pool(defaults);assert.equal(list.length,1000)
 assert(offlineRoles(true).length>10);assert.equal(new Set(draw(list,{})).size,6)
})
test('无限局内的别名缓存上限',()=>{
 const g={c:defaults,known:[],memory:[],artist:'a',people:{a:{},b:{}},answers:[{id:'b',text:'简称',ok:true}]}
 for(let i=0;i<510;i++){g.q={title:'作品'+i};settle(g)}
 assert.equal(g.memory.length,500)
})

test('免密邀请忽略自动填充值，密码房必须验证，仅房主能解锁',async()=>{
 const room=new Room('123456',()=>{})
 const join=(i,password)=>room.join({readyState:1,send(){}},{token:String(i).padStart(32,'0'),name:'玩家'+i,create:i===0,password})
 const host=join(0,'word')
 assert.throws(()=>join(1,''),/设有密码/)
 assert.throws(()=>join(1,'bad'),/不正确/)
 const peer=join(1,'word')
 assert.equal(room.view(peer).locked,true)
 assert.equal(room.view(peer).password,undefined)
 await assert.rejects(room.act(peer,{t:'unlock'}))
 await room.act(host,{t:'unlock'})
 assert.equal(room.view(peer).locked,false)
 join(2,'浏览器自动填充')
 assert.equal(room.clients.size,3)
})
