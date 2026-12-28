import { test } from 'node:test'
import assert from 'node:assert/strict'
import { preflight } from './mt09-preflight.mjs'
const catalog=Array.from({length:50},(_,i)=>'Synthetic-'+(i+1))
const active={source_key:'synthetic-lease-1',room:catalog[0],status:'active',start_on:'2026-01-10',end_on:null,opening_debt:200000,opening_credit:0,deposit_held:2500000,balances_verified:true,first_billing_month:'2027-01-01',rent_covered_until:'2027-01-10',rates:{rent:2500000,electric_price:4000,water_price:15000,internet_unit_price:80000,internet_lines:1,fixed_fee:0},anchors:{electricity:{value:0,read_on:'2026-12-10',actual:true,source_key:'synthetic-electric'},water:{value:328,read_on:'2026-11-10',actual:true,source_key:'synthetic-water'}},provisional_water:[{source_key:'synthetic-issued-estimate',quantity:9,unit_price:15000,issued_on:'2026-12-10',issued:true,anchor_key:'synthetic-water'}]}
const closed={source_key:'synthetic-closed',room:catalog[0],status:'closed',start_on:'2025-01-10',end_on:'2025-12-10',opening_debt:100000,opening_credit:0,deposit_held:0,balances_verified:true,historical_verified:true}
const batch=()=>({cutoff:'2026-12-28',catalog:[...catalog],leases:[structuredClone(active),structuredClone(closed)]})
test('T32 dry-run: opening debt, credit and deposits remain separate; stable fingerprint; zero meter valid',()=>{
 const x=batch(),a=preflight(x),b=preflight({...x,leases:[...x.leases].reverse(),catalog:[...x.catalog].reverse()})
 assert.equal(a.ready,true);assert.deepEqual(a.totals,{active:1,closed:1,opening_debt:300000,opening_credit:0,deposit_held:2500000,provisional_water:9});assert.equal(a.fingerprint,b.fingerprint)
})
test('T36: duplicates, debt/credit ambiguity and unverified meter block totals',()=>{
 const x=batch();x.leases[0].opening_credit=100;delete x.leases[0].anchors.electricity;x.leases.push(structuredClone(x.leases[0]))
 const out=preflight(x);assert.equal(out.ready,false);assert.equal(out.totals,null);assert.equal(out.fingerprint,null)
 for(const code of ['mixed_debt_credit_review','duplicate_active_room','duplicate_source_key','unverified_electricity_anchor']) assert(out.errors.some(e=>e.code===code))
})
test('T36: unverified historical debt and billed estimate cannot silently pass',()=>{
 const x=batch();x.leases[1].historical_verified=false;x.leases[0].provisional_water[0].issued=false
 const out=preflight(x);assert.equal(out.ready,false);assert(out.errors.some(e=>e.code==='closed_lease_review'));assert(out.errors.some(e=>e.code==='unverified_water_estimate'))
})
test('invalid date or string amount stays invalid; no implicit zero/coercion',()=>{
 const x=batch();x.cutoff='2026-02-30';x.leases[0].opening_debt='200000';delete x.leases[0].deposit_held
 const out=preflight(x);assert(out.errors.some(e=>e.code==='invalid_cutoff'));assert(out.errors.some(e=>e.code==='invalid_opening_debt'));assert(out.errors.some(e=>e.code==='invalid_deposit_held'))
})

test('same-day turnover requires review and closed water history cannot enter active calculation',()=>{
 const x=batch();x.leases[1].end_on=x.leases[0].start_on;x.leases[1].provisional_water=[{quantity:9}]
 const out=preflight(x);assert.equal(out.ready,false);assert(out.errors.some(e=>e.code==='lease_overlap_or_same_day_review'));assert(out.errors.some(e=>e.code==='closed_water_history_review'))
})
