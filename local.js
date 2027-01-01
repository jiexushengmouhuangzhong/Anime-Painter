import {networkInterfaces} from 'node:os'
import {createServer} from 'node:http'
import {WebSocketServer} from 'ws'
import {readFile} from 'node:fs/promises'
import {Room,connect} from './connection.js'
import {setLocalReader} from './bgm.js'
import {execFile} from 'node:child_process'
import {fileURLToPath} from 'node:url'
if(process.platform==='win32'&&process.env.BGM_POWERSHELL==='1'){
 setLocalReader(path=>new Promise((resolve,reject)=>{
  if(!/^(subjects|indices|users|characters)\/[a-zA-Z0-9_?&=/.-]+$/.test(path)||path.includes('..'))return reject(Error('来源无效'))
  execFile('pwsh.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('./bgm-read.ps1',import.meta.url)),path],{windowsHide:true,timeout:16000,maxBuffer:6e6},(err,data)=>{
   try{resolve(JSON.parse(data))}catch{reject(Error('BGM 暂时不可用，请重试'))}
  })
 }))
}
import {initialize,RoomStore,attach,artResponse,localAdapter} from './storage.js'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
const dir=new URL('./private/',import.meta.url)
mkdirSync(dir,{recursive:true})
const db=localAdapter(new DatabaseSync(fileURLToPath(new URL('rooms.sqlite',dir))))
initialize(db)
const rooms=new Map()
const prune=()=>{
 for(const {room} of db.exec("SELECT room FROM painter WHERE section='time' AND CAST(value AS INTEGER) < ?",Date.now()-1800000)){
  if(!rooms.has(room))new RoomStore(db,room).clear()
 }
}
prune();setInterval(prune,60000)
const server=createServer(async(req,res)=>{
 try{
 const url=new URL(req.url,'http://local'),path=url.pathname
 if(path.startsWith('/art/')){
 const code=url.searchParams.get('room')
 if(!/^\d{6}$/.test(code))throw Error()
 const a=artResponse(new RoomStore(db,code),path)
 res.writeHead(a.status,Object.fromEntries(a.headers));res.end(Buffer.from(await a.arrayBuffer()));return}
 const file=path==='/'?'index.html':path.slice(1)
 if(!/^[a-z0-9.-]+$/.test(file))throw Error()
 const data=await readFile(new URL('./public/'+file,import.meta.url))
 res.setHeader('Content-Type',({html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',svg:'image/svg+xml',mp3:'audio/mpeg',wav:'audio/wav'})[file.split('.').pop()]||'application/octet-stream')
 res.end(data)
 }catch{res.writeHead(404);res.end()}
})
const wss=new WebSocketServer({server,path:'/ws',maxPayload:65536})
wss.on('connection',s=>connect(s,m=>{
 if(!rooms.has(m.code)){
 const store=new RoomStore(db,m.code),room=attach(new Room(m.code),store)
 if(!store.restore(room)&&!m.create)throw Error('房间不存在或已关闭')
 rooms.set(m.code,room)}
 return rooms.get(m.code)
}))
setInterval(()=>{for(let [k,r] of rooms){
 if(r.clients.size)r.tick()
 if(r.clients.size&&Date.now()-r.disk.saved>60000)r.checkpoint()
 if(r.empty&&Date.now()-r.empty>1800000){rooms.delete(k);r.disk.clear()}
}},500)
if(process.env.HOST==='0.0.0.0')for(let row of Object.values(networkInterfaces()).flat())if(row.family==='IPv4'&&!row.internal)console.log('局域网入口 http://'+row.address+':'+process.env.PORT+'/')
server.listen(Number(process.env.PORT||8789),process.env.HOST||'127.0.0.1',()=>console.log('灵魂画师  http://localhost:'+server.address().port))
