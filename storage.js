// Keep volatile sockets out of snapshots. One SQLite transaction per accepted change.
// Split the board into chunks so a new stroke doesn't rewrite earlier chunks.
const CHUNK=47000
const TTL=30*60*1000
export const initialize=db=>db.exec('CREATE TABLE IF NOT EXISTS painter (room TEXT, section TEXT, part INTEGER, value TEXT NOT NULL, PRIMARY KEY(room,section,part))')
export class RoomStore {
 constructor(db,code){
  this.db=db
  this.code=code
  this.blocks=new Map()
  this.pool=null
  initialize(db)
 }
 read(section){
  return this.db.exec('SELECT value FROM painter WHERE room=? AND section=? ORDER BY part',this.code,section).map(r=>r.value).join('')
 }
 put(section,value){
  const last=this.blocks.get(section)||[]
  const blocks=[]
  let i=0
  while(i<value.length){
   let end=Math.min(value.length,i+CHUNK)
   if(/[\uD800-\uDBFF]/.test(value[end-1]))end--
   const chunk=value.slice(i,end),n=blocks.length
   if(last[n]!==chunk)this.db.exec('INSERT OR REPLACE INTO painter VALUES (?,?,?,?)',this.code,section,n,chunk)
   blocks.push(chunk);i=end
  }
  if(!this.blocks.has(section)||last.length>blocks.length)this.db.exec('DELETE FROM painter WHERE room=? AND section=? AND part>=?',this.code,section,blocks.length)
  if(!section.startsWith('art:'))this.blocks.set(section,blocks)
 }
 save(room){
  const {pool,strokes,redo,gallery,...state}=room.g
  const now=Date.now()
  try{
   this.db.transaction(()=>{
    this.put('state',JSON.stringify(state))
    if(pool!==this.pool)this.put('pool',JSON.stringify(pool))
    this.put('board',JSON.stringify(strokes))
    this.put('redo',JSON.stringify(redo||[]))
    this.put('gallery',JSON.stringify(gallery))
    this.put('time',String(now))
   })
   this.pool=pool
   this.saved=now
  }catch(err){this.blocks.clear();this.pool=null;throw err}
 }
 restore(room){
  const time=Number(this.read('time'))
  if(!time)return false
  if(Date.now()-time>TTL){this.clear();return false}
  const g=JSON.parse(this.read('state'))
  if(!g.host)return false
  for(const k of ['pool','gallery','redo','strokes'])g[k]=JSON.parse(this.read(k==='strokes'?'board':k))
  g.loading=false
  if(['paint','pick','closing'].includes(g.phase)){
   if(!g.paused)g.paused=time
   g.offline=Date.now()+60000
  }
  room.g=g;room.recovering=Date.now()+10000;room.empty=time;this.saved=time
  return true
 }
 clear(){
  this.db.exec('DELETE FROM painter WHERE room=?',this.code)
  this.blocks.clear();this.pool=null
 }
 archive(id,strokes,ref){
  this.db.transaction(()=>{
   this.put('art:'+id,JSON.stringify(strokes))
   if(ref)this.put('art:'+id+':ref',ref)
  })
 }
}
export function attach(room,store){
 room.checkpoint=()=>store.save(room)
 room.archive=(id,strokes,ref)=>store.archive(id,strokes,ref)
 room.readArchive=(id)=>store.read('art:'+id)
 room.removeArt=()=>store.db.exec("DELETE FROM painter WHERE room=? AND section LIKE 'art:%'",room.code)
 room.disk=store
 return room
}
export function localAdapter(db){
 return {
  exec(sql,...args){const stmt=db.prepare(sql);return /^SELECT/.test(sql)?stmt.all(...args):stmt.run(...args)},
  transaction(fn){db.exec('BEGIN IMMEDIATE');try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}
 }
}
export function artResponse(store,path){
 const id=path.slice(5)
 if(!/^[a-f0-9-]{36}(:ref)?$/.test(id))return new Response(null,{status:404})
 const data=store.read('art:'+id)
 if(!data)return new Response(null,{status:404})
 const ref=id.endsWith(':ref')
 return new Response(ref?Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0)):data,{headers:{
 'Content-Type':ref?'image/jpeg':'application/json',
 'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'
 }})
}
