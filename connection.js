import {Room} from './room.js'
export function connect(socket,getRoom){
 let id,room,spent=0,at=Date.now()
 socket.addEventListener('message',async e=>{
 try{
 if(Date.now()-at>1000){spent=0;at=Date.now()}
 if(++spent>70||typeof e.data!=='string'||e.data.length>60000)return
 let m=JSON.parse(e.data)
 if(!id){
 if(socket.tried)throw Error('请重新连接');socket.tried=true
 if(m.t!=='join'||!/^\d{6}$/.test(m.code))throw Error('房间号为六位数字')
 room=getRoom(m);id=room.join(socket,m)
 }else if(room.clients.get(id)===socket)await room.act(id,m)
 }catch(err){if(socket.readyState===1)socket.send(JSON.stringify({error:err.message,rejected:!id}))}
 })
 socket.addEventListener('close',()=>{if(id)room.leave(id,socket)})
}
export {Room}
