import test from 'node:test'
import assert from 'node:assert/strict'
import {Room} from '../room.js'
const socket=()=>({readyState:1,send(){},close(){}})
function setup(n=3){
 const r=new Room('112233',()=>{})
 const login=i=>r.join(socket(),{name:'玩家'+i,token:String(i).padStart(32,'0'),create:false})
 r.g.host='initial'
 const ids=Array.from({length:n},(_,i)=>login(i))
 const [a,b,c]=ids
 Object.assign(r.g,{host:a,artist:a,phase:'paint',end:Date.now()+90000,paintId:'p',q:{id:7,title:'测试片'},order:ids.slice(1),last:{},redo:[]})
 return {r,g:r.g,a,b,c,login,drop:id=>r.leave(id,r.clients.get(id))}
}
test('手动暂停不会被画手重连解除',async()=>{
 const {r,g,a,drop,login}=setup()
 await r.act(a,{t:'pause'});drop(a);login(0)
 assert(g.paused);assert(!g.offline)
})
test('满员后旧身份不能挤进来，已在线刷新仍可用',()=>{
 const {g,b,drop,login}=setup(2)
 g.c.cap=2;drop(b);login(2)
 assert.throws(()=>login(1),/已满/)
 assert.equal(login(2),Object.values(g.people)[2].id)
})
test('画手独处发提示不能触发全员答对',async()=>{
 const {r,g,a,b,drop}=setup(2)
 drop(b);await r.act(a,{t:'tip',text:'线索'})
 assert.equal(g.phase,'paint')
})
test('唯一未答对者离开后，其余人都已答对则结算',async()=>{
 const {r,g,b,c,drop}=setup()
 await r.act(b,{t:'answer',text:g.q.title});drop(c)
 assert.equal(g.phase,'result')
})
test('离线玩家已提交的待判答案不因其他人答完而丢失',async()=>{
 const {r,g,a,b,c,drop}=setup()
 await r.act(b,{t:'answer',text:g.q.title})
 await r.act(c,{t:'answer',text:'简称'})
 drop(c);await r.act(a,{t:'tip',text:'提示'})
 assert.equal(g.phase,'paint')
 await r.act(a,{t:'judge',seq:1,ok:true})
 assert.equal(g.people[c].score,8)
})
test('作画截止后不能再撤销已画笔画',async()=>{
 const {r,g,a,b}=setup()
 g.strokes=[{pts:[3,4]}]
 await r.act(b,{t:'answer',text:'简称'})
 g.end=Date.now()-1;r.tick()
 await assert.rejects(r.act(a,{t:'undo'}))
 assert.equal(g.strokes.length,1)
})
test('待判数排除已答对玩家的后续重复提交',async()=>{
 const {r,g,a,b,c}=setup()
 for(const id of [b,c,b]){g.last[id]=0;await r.act(id,{t:'answer',text:'答案'+g.answers.length})}
 await r.act(a,{t:'judge',seq:0,ok:true})
 assert.equal(r.view(a).pending,1)
})
test('过期题目的答案不会计入下一题',async()=>{
 const {r,g,b}=setup()
 await assert.rejects(r.act(b,{t:'answer',round:'old',text:g.q.title}))
 assert.equal(g.answers.length,0)
})
test('画手断线时为画手保留原位，重连后继续计时',()=>{
 const {r,g,a,drop,login}=setup(2)
 g.c.cap=2
 drop(a)
 assert.throws(()=>login(2),/已满/)
 assert.equal(login(0),a)
 assert.equal(g.paused,0)
})
test('撤销和重做正确增减画布占用',async()=>{
 const {r,g,a}=setup()
 await r.act(a,{t:'stroke',s:{tool:'pen',w:4,alpha:1,color:'#112233',pts:[1,2,3,4]}})
 assert.equal(g.coords,4)
 await r.act(a,{t:'undo'})
 assert.equal(g.coords,0)
 await r.act(a,{t:'redo'})
 assert.equal(g.coords,4)
})
