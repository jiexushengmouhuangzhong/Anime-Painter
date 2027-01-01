import backup from './roles.json' with {type:'json'}
import raw from './catalog.json' with {type:'json'}
export const catalog=raw.map(([id,title,year])=>({id,title,year}))
const cache=new Map()
let localRead
export function setLocalReader(fn){localRead=fn}
export function offlineRoles(main){
 return catalog.filter(x=>backup[x.id]).flatMap(s=>backup[s.id].filter(x=>!main||x.relation==='主角').map(x=>({id:x.id,title:x.name,show:s.title,subject:s.id,role:true})))
}
async function get(path){
 const hit=cache.get(path)
 if(hit&&hit.until>Date.now())return hit.value
 let value
 if(localRead)value=await localRead(path)
 else {
 const res=await fetch('https://api.bgm.tv/v0/'+path,{headers:{'User-Agent':'AnimePainter/1.0 (drawing party game)'},signal:AbortSignal.timeout(4500)})
 if(!res.ok)throw Error('BGM 请求失败 '+res.status)
 value=await res.json()
 }
 if(cache.size>=160)cache.delete(cache.keys().next().value)
 cache.set(path,{value,until:Date.now()+1800000})
 return value
}
const title=x=>x.name_cn||x.name
export async function source(key,status){
 const [kind,id]=key.split(':')
 if(!id||!['user','index'].includes(kind)||!/^[-\w]+$/.test(id))throw Error('来源格式请用 user:用户名 或 index:目录编号')
 let out=[]
 for(let i=0;i<3000;i+=50){
 const url=kind==='user'?'users/'+id+'/collections?subject_type=2'+(status?'&type='+status:''):'indices/'+id+'/subjects?type=2'
 const r=await get(url+'&limit=50&offset='+i)
 for(let item of r.data){const x=item.subject||item;if(x.type===2&&x.id&&title(x))out.push({id:x.id,title:title(x)})}
 if(i+50>=r.total||!r.data.length)break
 }
 return out
}
export async function pool(c){
 const all=c.pop?[catalog.filter(x=>x.year>=c.min&&x.year<=c.max).slice(0,c.limit)]:[]
 for(let k of c.sources.trim().split(/[，,\s]+/).filter(Boolean).slice(0,8))all.push(await source(k,c.status))
 const data=new Map(all.flat().map(x=>[x.id,x]))
 if(c.merge==='and')for(let list of all){let ids=new Set(list.map(x=>x.id));for(let id of data.keys())if(!ids.has(id))data.delete(id)}
 if(!data.size)throw Error('题库为空，请扩大范围')
 return [...data.values()]
}
export async function characters(s,main){
 let list=backup[s.id]||await get('subjects/'+s.id+'/characters')
 return list.filter(x=>main?x.relation==='主角':['主角','配角'].includes(x.relation)).map(x=>({id:x.id,title:x.name,show:s.title,subject:s.id,role:true}))
}
export async function detail(q){
 const data=await get((q.role?'characters/':'subjects/')+q.id)
 if(!q.role&&data.type!==2)throw Error('请选择动画')
 let aliases=[data.name,data.name_cn,q.title]
 for(let a of data.infobox||[])if(['别名','简体中文名'].includes(a.key)){
 if(typeof a.value==='string')aliases.push(a.value)
 else if(Array.isArray(a.value))aliases.push(...a.value.map(v=>v.v))
 if(a.key==='简体中文名'&&typeof a.value==='string')q={...q,title:a.value}
 }
 return {...q,title:data.name_cn||q.title||data.name,aliases:aliases.filter(x=>typeof x==='string'&&x.trim())}
}
export function search(q){
 const key=q.toLowerCase().trim()
 return catalog.filter(x=>x.title.toLowerCase().includes(key)||String(x.id)===key).slice(0,40)
}
