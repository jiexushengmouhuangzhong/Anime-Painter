import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Room} from '../room.js'
import {RoomStore,attach,localAdapter,artResponse} from '../storage.js'
import {judge} from '../rules.js'

test('重开数据库后恢复身份、画板、待判队列、参考图、结算与画廊',async()=>{
 const file=join(mkdtempSync(join(tmpdir(),'painter-')),'test.db')
 let db
 function open(){
  db=new DatabaseSync(file)
  const store=new RoomStore(localAdapter(db),'123456')
  const room=attach(new Room('123456'),store)
  store.restore(room)
  return room
 }
 function player(r,i){
  return r.join({readyState:1,send(){}},{token:String(i).padStart(32,'0'),name:'小画家'+i,create:i===0})
 }
 let r=open()
 const host=player(r,0),b=player(r,1),c=player(r,2)
 Object.assign(r.g,{phase:'paint',end:Date.now()+89000,artist:host,paintId:'id',last:{},q:{title:'测试动画',id:123},redo:[],order:[b,c]})
 await r.act(host,{t:'ref',round:'id',image:'data:image/jpeg;base64,/9j/2Q=='})
 const stroke={tool:'line',color:'#456789',alpha:1,w:4,pts:[8,19,68,34]}
 await r.act(host,{t:'stroke',s:stroke})
 await r.act(b,{t:'answer',text:'简称'})
 await r.act(c,{t:'answer',text:'测试动画'})
 assert.equal(judge(r.g).wins.length,0)
 db.close()
 r=open()
 assert.equal(player(r,2),c)
 assert.equal(r.g.host,host)
 assert.equal(r.view(c).q,null)
 assert.equal(r.view(c).artId,null)
 assert(!JSON.stringify(r.view(c)).includes('image/jpeg'))
 assert(r.g.paused)
 assert.equal(player(r,0),host);player(r,1)
 assert(!r.g.paused)
 assert.deepEqual(r.g.strokes[0].pts,stroke.pts)
 assert.equal(r.view(host).head.id,b)
 await r.act(host,{t:'judge',seq:0,ok:true})
 assert.equal(r.g.phase,'result')
 const id=r.view(b).artId
 assert(id);db.close()
 r=open()
 assert.equal(r.g.people[host].score,4)
 assert.equal(r.g.people[b].score,10);assert.equal(r.g.people[c].score,8)
 assert.equal(r.g.gallery.length,1)
 assert.equal((await artResponse(r.disk,'/art/'+id).json()).length,1)
 assert.equal((await artResponse(r.disk,'/art/'+id+':ref').arrayBuffer()).byteLength,4)
 player(r,0)
 await r.act(host,{t:'reset'})
 assert.equal(artResponse(r.disk,'/art/'+id).status,404);db.close()
})
test('分块保存长画板和多语言文本，缩短后不保留尾部数据',()=>{
 const db=new DatabaseSync(':memory:')
 const store=new RoomStore(localAdapter(db),'111111')
 const data='画'.repeat(46999)+'🎨'.repeat(52000)
 store.put('long',data);assert.equal(store.read('long'),data)
 store.put('long','短');assert.equal(store.read('long'),'短')
 store.clear();assert.equal(store.read('long'),'');db.close()
})
