export const defaults={cap:16,seconds:90,rounds:1,mode:'anime',main:false,hint:'never',match:'smart',pop:true,min:2005,max:2026,limit:1000,merge:'or',sources:'',status:2}
export const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'')
export function base(s){
 return norm(s).replace(/(?:第[一二三四五六七八九十0-9]+[季期]|最终季|最終季|season\d+|thefinalseason|part\d+)+$/i,'')
}
export const key=q=>q.role?'c'+q.id:'a'+(base(q.title)||q.id)
export function draw(pool,history,n=6){
 return pool.map(x=>[Math.log(Math.random()||0.00001)/([100,20,4][history[key(x)]||0]||1),x]).sort((a,b)=>b[0]-a[0]).slice(0,n).map(x=>x[1])
}
export function match(q,mode,text,learned){
 if(mode==='manual')return false
 if(mode==='strict')return q.title===text
 const t=norm(text)
 return !!t&&(learned.includes(t)||[q.title,...q.aliases||[]].some(x=>norm(x)===t||(!q.role&&base(x)&&base(x)===base(text))))
}
// Rebuild from immutable arrival order after undo, including any dependent automatic verdicts.
export function judge(g){
 const wins=[],wrong=[],learned=[...g.known]
 let head=null
 for(const a of g.answers){
 if(a.cancelled||wins.some(x=>x.id===a.id))continue
 const auto=match(g.q,g.c.match,a.text,learned)
 if(!auto&&a.ok===undefined){head=a;break}
 if(auto||a.ok){
 wins.push({...a,points:[10,8,6][wins.length]||4})
 if(!auto&&a.text.length<=50&&!learned.includes(norm(a.text))){learned.push(norm(a.text));if(learned.length>10)learned.shift()}
 }else wrong.push(a)
 }
 return {wins,wrong,head,learned}
}
export function settle(g){
 const {wins,learned}=judge(g)
 for(let w of wins){
 const p=g.people[w.id];p.score+=w.points;p.hits++;p.ms+=w.ms;if(w.points===10)p.first++
 }
 const p=g.people[g.artist]
 p.score+=Math.min(10,wins.length*2);p.guessed+=wins.length;if(!wins.length)p.zero++
 g.memory=g.memory.filter(x=>x[0]!==key(g.q)).concat(learned.map(x=>[key(g.q),x])).slice(-500)
 return wins
}
