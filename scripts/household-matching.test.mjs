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
