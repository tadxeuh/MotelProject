// Read-only, no dependency or network access. The task table is the only index.
import {readFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname,resolve} from 'node:path'
import assert from 'node:assert/strict'
const [, , raw, mode, ...extra]=process.argv
const arg=raw?.toUpperCase()
if(extra.length || (mode && (!/^MT-\d{2}$/.test(arg)||!['--short','--resume','--impact'].includes(mode)))){
 console.error('Dùng MT-xx với --short, --resume hoặc --impact, hay --check riêng.');process.exit(2)
}
const root=dirname(dirname(fileURLToPath(import.meta.url)))
// Share a single snapshot per invocation, including the link checks.
const files=new Map()
function read(f){
 if(!files.has(f))files.set(f,readFileSync(resolve(root,f),'utf8').replaceAll('\r',''))
 return files.get(f)
}
const skills=['plan','implement','review'].map(x=>'.agents/skills/motel-'+x+'/SKILL.md')
skills.push('.agents/skills/ponytail/SKILL.md')
const docs=['README.md','AGENTS.md','PRD.md','architecture.md','architecture-essential.md','security.md','flows.md','log.md','evals.md','ui-ux.md','database.md',...skills]
const map=new Map(),tasks=[],handoff=new Map()
function put(k,v){assert(!map.has(k),'Mã lặp '+k);map.set(k,v)}
const sources=arg&&!mode?['log.md','flows.md','PRD.md','security.md']:['log.md']
for(const f of sources){
 for(const line of read(f).split('\n')){
  const cells=line.split('|').slice(1,-1).map(s=>s.trim())
  const k=cells[0]
  if(/^MT-\d{2}$/.test(k)&&f==='log.md'){
    assert.equal(cells.length,8,'Kiểm tra số cột '+k);tasks.push(cells);put(k,cells[1])
  }
  if(/^(T\d{2}|F\d{2}|R\d+)$/.test(k))put(k,cells.slice(1).join(' → '))
  const m=line.match(/^(?:## (S\d+|Q1)|- (Q[234])) (.+)$/)
  if(m)put(m[1]||m[2],m[3].replace(/^· /,''))
  const h=line.match(/^(MT-\d{2}) \| (.+)$/)
  if(h&&f==='log.md'){assert(!handoff.has(h[1]),'Bàn giao trùng '+h[1]);handoff.set(h[1],h[2])}
 }
}
// Pointers only. The task graph and acceptance cases live in log.md.
const pointers={
 'MT-00':'architecture-essential.md · log.md',
 'MT-01':'PRD.md Q1 · ui-ux.md M01 · dữ liệu giả',
 'MT-02':'database.md Lịch mẫu + §3A · ui-ux.md M07/M08/M10',
 'MT-03':'database.md Lịch mẫu + §5–6 · ui-ux.md M05/M06',
 'MT-04':'database.md Truy vấn lượt ghi + §6 · ui-ux.md R01–R11',
 'MT-05':'architecture.md §3 · ui-ux.md M04/M05/M11',
 'MT-06':'database.md §6 · ui-ux.md M13',
 'MT-07':'database.md §3A · ui-ux.md M09/K01/P01/P02',
 'MT-08':'architecture.md §3 · database.md §3C · sau MVP',
 'MT-09':'database.md §9–10 · architecture.md §4'
}
const entries=s=>s==='-'?[]:s.split(/ +/)
function printContext(arg){
  console.log('Gợi ý:',pointers[arg])
  if(handoff.has(arg))console.log('Bàn giao:',handoff.get(arg))
}
function impact(id){
 const found=new Set([id])
 for(const row of tasks)if(entries(row[2]).some(k=>found.has(k)))found.add(row[0])
 found.delete(id)
 return [...found]
}
if(arg==='--CHECK'){
 const used=new Set(),seen=new Set()
 for(const t of tasks){
  for(const [i,pat] of [[2,/^(MT-\d{2}|Q\d+)$/],[3,/^F\d{2}$/],[4,/^R\d+$/],[5,/^S\d+$/],[6,/^T\d{2}$/]]){
   for(const k of entries(t[i])){
    assert(pat.test(k)&&map.has(k),t[0]+' tham chiếu sai '+k)
    if(k.startsWith('MT-'))assert(seen.has(k),'Phụ thuộc vòng hoặc sai thứ tự '+k)
    used.add(k)
   }
  }
  seen.add(t[0])
 }
 for(const k of map.keys())if(!k.startsWith('MT-'))assert(used.has(k),'Chưa gán '+k)
 for(const k of Object.keys(pointers))assert(seen.has(k),'Gợi ý sai '+k)
 for(const k of seen)assert(pointers[k],'Thiếu gợi ý '+k)
 for(let i=1;i<=36;i++)assert(map.has('T'+String(i).padStart(2,'0')),'Thiếu ca '+i)
 const db=read('database.md')
 const route=[...db.matchAll(/^\| [1-8] \| [^|]+ \| ([^|]+) \| (\d+)–(\d+) \|$/gm)]
 const rooms=[]
 for(const [,list,start,end] of route){
   assert.equal(Number(start),rooms.length+1)
   rooms.push(...list.split(', '))
   assert.equal(Number(end),rooms.length)
 }
 assert.equal(route.length,8)
 assert.equal(rooms.length,50)
 assert.equal(new Set(rooms).size,50)
 assert.deepEqual(rooms.slice(40),['A1','A2','A3','A4','1B','2B','3B','1.1B','1.2B','1.3B'])
 const sample=read('ui-ux.md').split('\n').find(l=>l.startsWith('**1 → '))
 assert(sample,'Thiếu ví dụ tuyến')
 const stops=sample.slice(2,-2).split(' → ')
 assert.equal(stops.length,14)
 assert.deepEqual(rooms.filter(room=>stops.includes(room)),stops)
 const tables=new Set([...db.split('## 3. Từ điển bảng')[1].split('## 4.')[0].matchAll(/^\| ([a-z_]+) \|/gm)].map(m=>m[1]))
 const nodes=new Set([...db.matchAll(/^  (\w+) [|o{}-]+ (\w+) :/gm)].flatMap(m=>m.slice(1)))
 assert.equal(tables.size,21)
 assert.deepEqual(nodes,new Set([...tables,'auth_users']))
 assert.equal((db.match(/^erDiagram$/gm)||[]).length,3)
 for(const k of handoff.keys())assert(seen.has(k),'Bàn giao sai '+k)
 for(const f of docs){
  const content=read(f)
  for(const [,p] of content.matchAll(/\]\(([^)]+\.md)\)/g))if(!/^https?:/.test(p))assert(existsSync(resolve(root,dirname(f),p)),f+' thiếu '+p)
  if(skills.includes(f)){
   assert(content.startsWith('---\nname: '+dirname(f).split(/[\\/]/).pop()+'\ndescription: "'))
   assert(content.includes('\n---\n# '))
  }
 }
 assert(existsSync(resolve(root,'.agents/skills/ponytail/LICENSE')))
 assert(read('.env.example').split('\n').every(l=>!l||l.startsWith('#')||/^VITE_SUPABASE_(URL|PUBLISHABLE_KEY)=$/.test(l)),'Mẫu env phải trống')
 assert(seen.has('MT-00')&&map.has('T20')&&map.has('T24')&&map.has('F07'))
 console.log('OK | '+tasks.length+' việc | '+used.size+' tham chiếu duy nhất | '+skills.length+' skill | chỉ kiểm tra tài liệu')
}else if(!arg){
 for(const [k,title,,,,,,state] of tasks)console.log(k,title,'·',state)
}else{
 const t=tasks.find(t=>t[0]===arg)
 if(!t){console.error('Mã chưa có. Chạy node tools/brief.mjs để xem danh sách.');process.exitCode=2}
 else{
  console.log(arg,t[1],'·',t[7])
  if(mode==='--short'||mode==='--resume'){
   console.log('Cần / Luồng / Quy tắc / Quyền / Thử:',t.slice(2,7).join(' | '))
   if(mode==='--resume')printContext(arg)
  }else if(mode==='--impact'){
   console.log('Cần trước:',t[2])
   console.log('Việc phụ thuộc trực tiếp và gián tiếp:',impact(arg).join(' ')||'—')
   console.log('Theo log.md, không suy ra phụ thuộc source code.')
  }else{
  for(const k of new Set(t.slice(2,7).flatMap(entries))){
   assert(map.has(k),'Thiếu '+k)
   console.log(k,map.get(k))
  }
  printContext(arg)
  console.log('S chỉ là mục lục. Đọc mục tương ứng trong security.md trước khi đổi quyền, tiền hoặc file.')
  }
 }
}
