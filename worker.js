import {Room,connect} from './connection.js'
import {RoomStore,attach,artResponse} from './storage.js'
export default {fetch(req,env){
 const url=new URL(req.url)
 if(url.pathname!=='/ws'&&!url.pathname.startsWith('/art/'))return new Response(null,{status:404})
 const code=url.searchParams.get('room')
 if(!/^\d{6}$/.test(code))return new Response(null,{status:400})
 if(req.headers.has('Origin')&&req.headers.get('Origin')!==url.origin)return new Response(null,{status:403})
 return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req)
}}
export class PaintRoom{
 constructor(ctx,env){
  this.ctx=ctx
  const storage=ctx.storage
  this.db={
   exec:(sql,...args)=>storage.sql.exec(sql,...args).toArray(),
   transaction:fn=>storage.transactionSync(fn)
  }
 }
 schedule(){
  this.alarmAt=Date.now()+1800000
  this.ctx.waitUntil(this.ctx.storage.setAlarm(this.alarmAt))
 }
 async fetch(req){
  const url=new URL(req.url),code=url.searchParams.get('room')
  if(url.pathname.startsWith('/art/')){
   if(!this.store&&!this.ctx.storage.sql.databaseSize)return new Response(null,{status:404})
   return artResponse(this.store??new RoomStore(this.db,code),url.pathname)
  }
  if(req.headers.get('Upgrade')!=='websocket')return new Response(null,{status:426})
  if(url.pathname!=='/ws')return new Response(null,{status:404})
  const [client,server]=Object.values(new WebSocketPair());server.accept()
  const idle=setTimeout(()=>{if(!server.tried)server.close(4000,'timeout')},10000)
  connect(server,m=>{
   if(code!==m.code)throw Error('房间号不符')
   if(!this.room){
    const store=this.store??=new RoomStore(this.db,code)
    const room=attach(new Room(code),store)
    if(!store.restore(room)&&!m.create)throw Error('没有找到这个房间。请确认房号和网址，或请房主重新发送邀请')
    this.room=room
    this.timer=setInterval(()=>{
     if(room.clients.size)room.tick()
     if(room.clients.size&&Date.now()-store.saved>60000)room.checkpoint()
    },500)
    this.schedule()
   }
   return this.room})
  server.addEventListener('close',()=>{clearTimeout(idle);if(this.room&&!this.room.clients.size)this.schedule()})
  return new Response(null,{status:101,webSocket:client})
 }
 async alarm(){
  if(this.room?.clients.size){this.schedule();return}
  clearInterval(this.timer);this.room=null;this.store=null;await this.ctx.storage.deleteAll()
 }
}
