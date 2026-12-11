import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareAddresses,buildHouseholds} from '../lib/household-matching.ts';
const guest=(id,extra={})=>({id,createdAt:'2027-01-01T00:00:00Z',fullName:`Fictício ${id}`,country:'BR',street:'Rua das Flores',number:'100',complement:'',neighborhood:'Centro',city:'Belém',state:'PA',cep:'66000000',...extra});
test('exact normalized BR address and formatting',()=>{assert.equal(compareAddresses(guest('a'),guest('b',{street:'R. das Flores',city:'Belem',cep:'66000-000'})).kind,'exact')});
test('different apartments and postal codes need review',()=>{assert.equal(compareAddresses(guest('a',{complement:'Apt 2'}),guest('b',{complement:'Apto 3'})).kind,'possible');assert.equal(compareAddresses(guest('a'),guest('b',{cep:'66000001'})).kind,'possible')});
test('different numbers, cities, and countries are not merged',()=>{for(const extra of [{number:'101'},{city:'Santarém'},{country:'CA'}])assert.equal(compareAddresses(guest('a'),guest('b',extra)).kind,'none')});
test('legacy ViaCEP range is not a real unit',()=>assert.equal(compareAddresses(guest('a'),guest('b',{complement:'de 1908/1909 a 2058/2059'})).kind,'exact'));
test('USA normalization preserves unit differences',()=>{const a=guest('a',{country:'US',street:'123 Main Street',city:'Boston',state:'MA',cep:'02108',number:'',neighborhood:'',complement:'Apt 2'});assert.equal(compareAddresses(a,{...a,id:'b',street:'123 Main St.',complement:'Unit 2'}).kind,'exact');assert.equal(compareAddresses(a,{...a,id:'b',complement:'Unit 3'}).kind,'possible')});
test('Canada normalizes postal spacing',()=>{const a=guest('a',{country:'CA',street:'123 Main Street',city:'Toronto',state:'ON',cep:'K1A 0B1',number:'',neighborhood:''});assert.equal(compareAddresses(a,{...a,id:'b',cep:'k1a0b1'}).kind,'exact')});
test('matching street typo with same postal needs review',()=>assert.equal(compareAddresses(guest('a'),guest('b',{street:'Rua das Florez'})).kind,'possible'));
test('same address groups automatically',()=>assert.equal(buildHouseholds([guest('a'),guest('b')],[]).groups.length,1));
test('manual separation blocks exact match and transitive merge',()=>{const r=buildHouseholds([guest('a'),guest('b'),guest('c')],[{a:'a',b:'c',together:false}]);assert.equal(r.groups.length,2);assert.ok(!r.groups.some(g=>g.rows.some(x=>x.id==='a')&&g.rows.some(x=>x.id==='c')))});
test('manual agreement persists even for differing addresses',()=>assert.equal(buildHouseholds([guest('a'),guest('b',{number:'200'})],[{a:'a',b:'b',together:true}]).groups.length,1));
test('contradictory decisions visible, separation wins',()=>{const r=buildHouseholds([guest('a'),guest('b'),guest('c')],[{a:'a',b:'b',together:true},{a:'b',b:'c',together:true},{a:'a',b:'c',together:false}]);assert.equal(r.conflicts.length,1);assert.equal(r.groups.length,2)});
test('deleted records are ignored',()=>assert.equal(buildHouseholds([guest('a')],[{a:'a',b:'b',together:true}]).decisions.length,0));

test('unknown house number is not automatically grouped',()=>assert.equal(compareAddresses(guest('a',{number:'s/n'}),guest('b',{number:'s/n'})).kind,'none'));

import {buildMailingOverview,explicitGroups,validPartition,regroupSelected} from '../lib/mailing-overview.ts';
const decisionsFor=groups=>groups.flatMap(g=>g.flatMap((a,i)=>g.slice(i+1).map(b=>({a,b,together:true}))));
test('five individual registrations at two normalized base addresses count as five guests and two addresses',()=>{
  const rows=[guest('a'),guest('b',{complement:'Portão branco'}),guest('c',{complement:'Dois andares'}),guest('d',{street:'R. das Flores',complement:'Apto 2'}),guest('e',{number:'200'})];
  const overview=buildMailingOverview(rows,decisionsFor([['a','b','c','d']]));
  assert.equal(overview.guestCount,5);assert.equal(overview.addressCount,2);assert.equal(overview.invitationCount,2);
  assert.equal(overview.buckets[0].rows.length,4);assert.equal(overview.buckets[0].variants,true);
});
test('same address never automatically merges invitations, even when identical',()=>{
  const overview=buildMailingOverview([guest('a'),guest('b'),guest('c',{complement:'Apto 2'})],[]);
  assert.equal(overview.addressCount,1);assert.equal(overview.invitationCount,3);
});
test('seventeen guests with three family groups and two singles produce five invitations',()=>{
  const ids=Array.from({length:17},(_,i)=>`p${String(i).padStart(2,'0')}`);
  let groups=ids.map(id=>[id]);
  for(const selection of [ids.slice(0,6),ids.slice(6,11),ids.slice(11,15)])groups=regroupSelected(groups,selection,true);
  assert.equal(groups.length,5);
  const assignments=groups.flatMap(g=>g.map(id=>({id,group:g[0]})));
  assert.ok(validPartition(assignments,ids));
  const overview=buildMailingOverview(ids.map(id=>guest(id)),decisionsFor(groups));
  assert.equal(overview.addressCount,1);assert.equal(overview.guestCount,17);assert.equal(overview.invitationCount,5);
});
test('partial selection moves only selected guests and preserves unselected groups',()=>{
  const groups=regroupSelected([['a','b','c'],['d','e'],['f']],['b','d'],true);
  assert.deepEqual(groups,[['a','c'],['b','d'],['e'],['f']]);
  assert.deepEqual(regroupSelected(groups,['b','d'],false),[['a','c'],['b'],['d'],['e'],['f']]);
});
test('complete partition rejects missing, repeated and foreign IDs and invalid group representative',()=>{
  assert.ok(validPartition([{id:'a',group:'a'},{id:'b',group:'a'}],['a','b']));
  for(const invalid of [[{id:'a',group:'a'}],[{id:'a',group:'a'},{id:'a',group:'a'}],[{id:'a',group:'a'},{id:'b',group:'x'}],[{id:'a',group:'b'},{id:'b',group:'a'}]])assert.equal(validPartition(invalid,['a','b']),false);
});
test('explicit separations win over contradictory legacy positive links',()=>{
  const groups=explicitGroups(['a','b','c'],[{a:'a',b:'b',together:true},{a:'b',b:'c',together:true},{a:'a',b:'c',together:false}]);
  assert.ok(groups.some(g=>g.conflict));assert.equal(groups.length,2);assert.ok(!groups.some(g=>g.ids.includes('a')&&g.ids.includes('c')));
});
test('cross-address historical links stay visible for review, not counted as one invitation',()=>{
  const overview=buildMailingOverview([guest('a'),guest('b',{number:'200'})],[{a:'a',b:'b',together:true}]);
  assert.equal(overview.addressCount,2);assert.equal(overview.invitationCount,2);assert.equal(overview.cross.length,1);
});
test('Canadian and US base addresses normalize street types but preserve country and house number',()=>{
  const usa={country:'US',street:'123 Main Street',city:'Boston',state:'MA',cep:'02108',number:'',neighborhood:''};
  const ca={country:'CA',street:'123 Main St',city:'Toronto',state:'ON',cep:'M5V 1A1',number:'',neighborhood:''};
  const overview=buildMailingOverview([guest('a',usa),guest('b',{...usa,street:'123 Main St.',complement:'Unit 3'}),guest('c',ca),guest('d',{...ca,street:'124 Main St'})],[]);
  assert.equal(overview.addressCount,3);assert.equal(overview.invitationCount,4);
});
test('near street typo is a suggestion, not a silent merge of address counts',()=>{
  const overview=buildMailingOverview([guest('a'),guest('b',{street:'Rua das Florez'})],[]);
  assert.equal(overview.addressCount,2);assert.equal(overview.similar.length,1);
});
test('100 guests can be selected and repartitioned without duplicate membership',()=>{
  const ids=Array.from({length:100},(_,i)=>`p${String(i).padStart(3,'0')}`);
  const groups=regroupSelected(ids.map(id=>[id]),ids,true);
  assert.equal(groups.length,1);assert.equal(groups[0].length,100);
  assert.ok(validPartition(groups.flatMap(g=>g.map(id=>({id,group:g[0]}))),ids));
  assert.equal(buildMailingOverview(ids.map(id=>guest(id)),decisionsFor(groups)).invitationCount,1);
});
