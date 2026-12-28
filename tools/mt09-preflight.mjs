// MT-09, normalized synthetic/staging contract from database.md §9.
// This function has no network or database access and never writes files.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const isoDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
 Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v
const nonnegative = v => Number.isSafeInteger(v) && v >= 0
const key = v => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 160
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
 ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v

export function preflight(batch) {
 const errors = []
 const flag = (row, code) => errors.push({ row, code })
 if (!batch || typeof batch !== 'object' || !isoDate(batch.cutoff)) flag(null,'invalid_cutoff')
 const catalog = Array.isArray(batch?.catalog) ? batch.catalog : []
 if (catalog.length !== 50 || !catalog.every(key) || new Set(catalog).size !== catalog.length) flag(null,'invalid_catalog')
 if (!Array.isArray(batch?.leases)) flag(null,'invalid_leases')
 const leases = Array.isArray(batch?.leases) ? batch.leases : []
 const keys = new Set(), activeRooms = new Set(), timelines = new Map()
 for (const [i, l] of leases.entries()) {
  const row = i+1
  if (!l || typeof l !== 'object') { flag(row,'invalid_lease'); continue }
  if (!key(l.source_key)) flag(row,'missing_source_key')
  else if (keys.has(l.source_key)) flag(row,'duplicate_source_key')
  else keys.add(l.source_key)
  if (!catalog.includes(l.room)) flag(row,'unknown_room')
  if (!['active','closed'].includes(l.status)) flag(row,'invalid_status')
  if (!isoDate(l.start_on) || l.start_on > batch.cutoff) flag(row,'invalid_start')
  if (l.status==='active') {
   if (l.end_on != null) flag(row,'active_has_end')
   if (activeRooms.has(l.room)) flag(row,'duplicate_active_room')
   activeRooms.add(l.room)
  } else if (l.status==='closed') {
   if (!isoDate(l.end_on) || l.end_on < l.start_on || l.end_on > batch.cutoff) flag(row,'invalid_end')
   if (l.deposit_held>0) flag(row,'closed_deposit_review')
   // Historical debt is deliberately quarantined until the owner verifies its lease.
   if (l.historical_verified !== true) flag(row,'closed_lease_review')
   if (l.provisional_water != null && (!Array.isArray(l.provisional_water) || l.provisional_water.length)) flag(row,'closed_water_history_review')
  }
  for (const field of ['opening_debt','opening_credit','deposit_held']) if (!nonnegative(l[field])) flag(row,'invalid_'+field)
  if (l.opening_debt>0 && l.opening_credit>0) flag(row,'mixed_debt_credit_review')
  if (l.balances_verified !== true) flag(row,'unverified_balances')
  if (l.status==='active') {
   if (!isoDate(l.first_billing_month) || !l.first_billing_month.endsWith('-01') || (isoDate(batch.cutoff) && l.first_billing_month<batch.cutoff.slice(0,7)+'-01')) flag(row,'invalid_first_billing_month')
   if (!isoDate(l.rent_covered_until) || l.rent_covered_until<l.start_on) flag(row,'invalid_rent_coverage')
   for (const field of ['rent','electric_price','water_price','internet_unit_price','internet_lines','fixed_fee']) if (!nonnegative(l.rates?.[field])) flag(row,'invalid_rate_'+field)
   for (const kind of ['electricity','water']) {
    const a=l.anchors?.[kind]
    if (!a || !nonnegative(a.value) || !isoDate(a.read_on) || a.read_on>batch.cutoff || a.read_on<l.start_on || a.actual!==true || !key(a.source_key)) flag(row,'unverified_'+kind+'_anchor')
   }
   if (!Array.isArray(l.provisional_water)) flag(row,'missing_provisional_history')
   const estimates=new Set()
   for (const e of Array.isArray(l.provisional_water)?l.provisional_water:[]) {
    if (!e || !key(e.source_key) || estimates.has(e.source_key) || !nonnegative(e.quantity) || !nonnegative(e.unit_price) || !isoDate(e.issued_on) || e.issued_on>batch.cutoff || e.issued_on<l.anchors?.water?.read_on || e.issued!==true || e.anchor_key!==l.anchors?.water?.source_key) flag(row,'unverified_water_estimate')
    else estimates.add(e.source_key)
   }
  }
  if (isoDate(l.start_on) && ['active','closed'].includes(l.status)) {
   if (!timelines.has(l.room)) timelines.set(l.room,[])
   timelines.get(l.room).push({row,start:l.start_on,end:l.status==='closed'?l.end_on:'9999-12-31'})
  }
 }
 for (const list of timelines.values()) {
  list.sort((a,b)=>a.start.localeCompare(b.start))
  for (let i=1;i<list.length;i++) if (list[i-1].end>=list[i].start) flag(list[i].row,'lease_overlap_or_same_day_review')
 }
 if (errors.length) return {ready:false, errors, totals:null, fingerprint:null}
 const sorted={...batch,catalog:[...catalog].sort(),leases:[...leases].sort((a,b)=>a.source_key.localeCompare(b.source_key))}
 const total={active:activeRooms.size,closed:leases.filter(l=>l.status==='closed').length,opening_debt:0,opening_credit:0,deposit_held:0,provisional_water:0}
 for (const l of leases) {
  for (const field of ['opening_debt','opening_credit','deposit_held']) total[field]+=l[field]
  total.provisional_water+=(l.provisional_water??[]).reduce((sum,e)=>sum+e.quantity,0)
 }
 if (!Object.values(total).every(nonnegative)) return {ready:false,errors:[{row:null,code:'aggregate_overflow'}],totals:null,fingerprint:null}
 return {ready:true,errors:[],totals:total,fingerprint:createHash('sha256').update(JSON.stringify(canonical(sorted))).digest('hex')}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 try {
  if (process.argv.length!==3) throw Error('usage')
  const result=preflight(JSON.parse(readFileSync(process.argv[2],'utf8')))
  console.log(JSON.stringify(result,null,2))
  process.exitCode=result.ready?0:2
 } catch {
  console.error('Cần cung cấp một tệp JSON chuẩn hóa hợp lệ. Không có dữ liệu nào được ghi.')
  process.exitCode=2
 }
}
