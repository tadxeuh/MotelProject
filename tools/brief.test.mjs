import test from 'node:test'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const cli=fileURLToPath(new URL('./brief.mjs',import.meta.url))
function run(...args){
 const r=spawnSync(process.execPath,[cli,...args],{encoding:'utf8'})
 if(r.error)throw r.error
 return r
}
function ok(...args){
 const r=run(...args)
 assert.equal(r.status,0,r.stderr)
 return r.stdout
}
test('Kiểm tra tài liệu và 4 skill',()=>assert.match(ok('--check'),/4 skill/))
test('Tất cả việc có brief, bản ngắn và tác động',()=>{
 const log=readFileSync(new URL('../log.md',import.meta.url),'utf8').split(/\r?\n/)
 const ids=ok().match(/^MT-\d+/gm)
 assert(ids.length>=10)
 for(let i=1;i<=9;i++)assert(ids.includes('MT-0'+i))
 for(const id of ids){
  const full=ok(id),short=ok(id,'--short')
  assert(full.startsWith(id)&&short.startsWith(id)&&short.length<full.length)
  const resume=ok(id,'--resume')
  assert(resume.startsWith(short))
  assert.match(resume,/^Gợi ý: .+/m)
  assert.doesNotMatch(resume,/^(?:T|F|R|Q|S)\d+ /m)
  const row=log.find(line=>line.startsWith('| '+id+' |'))
  const refs=row.split('|').slice(3,8).map(cell=>cell.trim())
  assert(short.trimEnd().endsWith(refs.join(' | ')))
  const lines=full.split('\n')
  for(const key of refs.join(' ').split(/\s+/)){
   if(key!=='-')assert(lines.some(line=>line.startsWith(key+' ')),id+' thiếu '+key)
  }
  const note=log.find(line=>line.startsWith(id+' | '))
  assert.deepEqual(resume.split('\n').filter(line=>line.startsWith('Bàn giao:')),
   note?['Bàn giao: '+note.slice(id.length+3)]:[])
  assert(ok(id,'--impact').includes('log.md'))
 }
})
test('Thu tiền giữ kiểm tra lặp và hoàn tác',()=>{
 const s=ok('MT-03')
 for(const k of ['R5','S4','T06','T16'])assert(s.includes(k))
})
test('Nước lấy đúng bộ thử, không kèm test gửi Zalo',()=>{
 const s=ok('mt-04')
 for(const k of ['T07','T08','T19'])assert(s.includes(k))
 assert(!s.includes('T13'))
})
test('Tác động chuyển tiếp và nhánh độc lập',()=>{
 const s=ok('MT-04','--impact')
 for(const k of ['MT-05','MT-06','MT-08','MT-09'])assert(s.includes(k))
 assert(!ok('MT-07','--impact').includes('MT-09'))
})
test('Sai tham số phải báo lỗi',()=>{
 for(const args of [['MT-99'],['MT-01','--typo'],['MT-01','--short','--impact']])assert.equal(run(...args).status,2)
})

test('Phạm vi thu và di chuyển dữ liệu tách riêng',()=>{
 const pay=ok('MT-03'), transfer=ok('MT-09')
 for(const k of ['T25','T27','T29','T30','T34'])assert(pay.includes(k))
 for(const k of ['T32','T36','§9–10'])assert(transfer.includes(k))
 assert(!pay.includes('T32'))
 assert(!transfer.includes('T29'))
})
test('Quyền ghi tiền khi nhận phòng và chỉ mục đọc gọn',()=>{
 const lease=ok('MT-02')
 assert(lease.includes('S4')&&lease.includes('M10')&&lease.includes('T25'))
 assert(!ok('MT-02','--short').includes('Gợi ý:'))
 assert(!ok('MT-08','--impact').includes('MT-09'))
})

test('Phục hồi đúng việc, không lấy bàn giao của việc khác',()=>{
 const resume=ok('mt-01','--resume')
 assert.match(resume,/^Bàn giao: .+/m)
 assert(ok('MT-01').includes(resume.split('Bàn giao: ')[1].trim()))
 for(const args of [['--check','--resume'],['MT-99','--resume'],['MT-01','--resume','--short']]){
  assert.equal(run(...args).status,2)
 }
})
