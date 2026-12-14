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

import {mailingExportTables, mailingWorkbook, mailingCsv} from '../lib/mailing-export.ts';
import {inflateRawSync} from 'node:zlib';
function exportZipEntries(buffer) {
  const files=new Map();
  for(let offset=0; buffer.readUInt32LE(offset)===0x04034b50;) {
    const size=buffer.readUInt32LE(offset+18), n=buffer.readUInt16LE(offset+26), e=buffer.readUInt16LE(offset+28);
    const name=buffer.subarray(offset+30,offset+30+n).toString();
    const start=offset+30+n+e;
    files.set(name,inflateRawSync(buffer.subarray(start,start+size)).toString('utf8'));
    offset=start+size;
  }
  return files;
}
test('mailing exports match dashboard for five guests, two addresses and three invitations',()=>{
  const rows=[guest('a'),guest('b'),guest('c'),guest('d'),guest('e',{number:'200'})];
  const decisions=decisionsFor([['a','b','c']]);
  const tables=mailingExportTables(rows,decisions), overview=buildMailingOverview(rows,decisions);
  const totals=Object.fromEntries(tables.summary.slice(1));
  assert.equal(totals['Convidados cadastrados'],overview.guestCount);
  assert.equal(totals['Endereços-base distintos'],2);
  assert.equal(totals['Convites estimados'],3);
  assert.equal(tables.guestRows.length,6);assert.equal(tables.groupRows.length,4);
  assert.equal(tables.groupRows.slice(1).reduce((n,r)=>n+r[3],0),5);
  const counts=new Map();for(const r of tables.guestRows.slice(1))counts.set(r[9],(counts.get(r[9])||0)+1);
  for(const r of tables.groupRows.slice(1))assert.equal(counts.get(r[0]),r[3]);
});
test('export respects saved partition of seventeen people and never groups unconfirmed guests',()=>{
  const rows=Array.from({length:17},(_,i)=>guest(`p${String(i).padStart(2,'0')}`));
  const ids=rows.map(r=>r.id), decisions=decisionsFor([ids.slice(0,6),ids.slice(6,11),ids.slice(11,15)]);
  const tables=mailingExportTables(rows,decisions);
  assert.deepEqual(tables.groupRows.slice(1).map(r=>r[3]).sort((a,b)=>a-b),[1,1,4,5,6]);
  assert.equal(mailingExportTables(rows,[]).groupRows.length,18);
});
test('export reflects deletion and subsequent changes in saved grouping',()=>{
  const rows=[guest('a'),guest('b'),guest('c')], decisions=decisionsFor([['a','b','c']]);
  assert.equal(mailingExportTables(rows,decisions).groupRows.length,2);
  const deleted=mailingExportTables(rows.slice(1),decisions);
  assert.equal(deleted.groupRows[1][3],2);assert.ok(!mailingCsv(deleted,'guests').includes('Fictício a'));
  assert.equal(mailingExportTables(rows,[{a:'a',b:'b',together:false}]).groupRows.length,4);
});
test('export flags conflicting address and legacy group decisions instead of silently choosing a verified destination',()=>{
  const rows=[guest('a',{complement:'Apt 2'}),guest('b',{complement:'Apt 3',cep:'66000001'}),guest('c')];
  const tables=mailingExportTables(rows,[{a:'a',b:'b',together:true},{a:'b',b:'c',together:true},{a:'a',b:'c',together:false}]);
  assert.equal(tables.groupRows.length,3);
  assert.ok(tables.groupRows.slice(1).some(r=>/REVISAR:.*diferenças no endereço/.test(r[1])));
  assert.ok(tables.groupRows.slice(1).some(r=>/decisões conflitantes/.test(r[1])));
  assert.ok(tables.guestRows.some(r=>r.includes('Apt 3')));
});
test('cross-address links are review flags and do not reduce invitation counts',()=>{
  const tables=mailingExportTables([guest('a'),guest('b',{street:'Rua das Florez'})],[{a:'a',b:'b',together:true}]);
  assert.equal(tables.groupRows.length,3);
  for(const row of tables.groupRows.slice(1))assert.match(row[1],/REVISAR:/);
});
test('new workbook has three linked sheets and literal postal codes and formula-like names',()=>{
  const rows=[guest('a',{country:'US',street:'123 Main Street',city:'Boston',state:'MA',cep:'02108',number:'',neighborhood:'',fullName:' =HYPERLINK("example")'}),guest('b',{country:'CA',street:'123 Main Street',city:'Ottawa',state:'ON',cep:'K1A 0B1',number:'',neighborhood:'',fullName:'Zoë & <Chen>'}),guest('c')];
  const tables=mailingExportTables(rows,[]), files=exportZipEntries(mailingWorkbook(tables));
  assert.match(files.get('xl/workbook.xml'),/name="Resumo".*name="Convidados".*name="Convites para envio"/);
  assert.match(files.get('[Content_Types].xml'),/sheet3\.xml/);
  assert.match(files.get('xl/_rels/workbook.xml.rels'),/worksheets\/sheet3\.xml/);
  for(const index of [1,2,3])assert.doesNotMatch(files.get(`xl/worksheets/sheet${index}.xml`),/<f[ >]/);
  for(const index of [2,3]){
    const sheet=files.get(`xl/worksheets/sheet${index}.xml`);
    assert.match(sheet,/>02108</);assert.match(sheet,/>K1A 0B1</);assert.match(sheet,/Zoë &amp; &lt;Chen&gt;/);assert.match(sheet,/t="inlineStr"/);
  }
  assert.match(files.get('xl/worksheets/sheet1.xml'),/t="n"><v>3<\/v>/);
  for(const mode of ['guests','groups']){
    const csv=mailingCsv(tables,mode);assert.match(csv,/"'02108"/);assert.match(csv,/"' =HYPERLINK/);assert.doesNotMatch(csv,/encrypted_payload|auth_tag|token_hash|created_at/i);
  }
});
test('empty export retains all three sheets, headers and zero counts',()=>{
  const tables=mailingExportTables([],[]);
  assert.equal(tables.guestRows.length,1);assert.equal(tables.groupRows.length,1);
  assert.equal(Object.fromEntries(tables.summary.slice(1))['Convites estimados'],0);
  assert.equal(exportZipEntries(mailingWorkbook(tables)).has('xl/worksheets/sheet3.xml'),true);
});

const irish = {country:'IE',street:'Example House',city:'Dublin',state:'DUBLIN',cep:'D6W P993',number:'',neighborhood:'',complement:''};
test('Irish named properties with matching Eircode share an address, not an automatic invitation',()=>{
  const rows=[guest('a',irish),guest('b',{...irish,complement:'Apt 2'})];
  const overview=buildMailingOverview(rows,[]);
  assert.equal(overview.addressCount,1);assert.equal(overview.invitationCount,2);assert.equal(overview.buckets[0].variants,true);
  assert.equal(buildMailingOverview(rows,[{a:'a',b:'b',together:true}]).invitationCount,1);
  assert.equal(buildMailingOverview([rows[0],guest('b',{...irish,cep:'D6W P994'})],[]).addressCount,2);
});
test('Irish named properties without Eircode remain separate and exports flag missing code',()=>{
  const rows=[guest('a',{...irish,cep:''}),guest('b',{...irish,cep:''})];
  assert.equal(buildMailingOverview(rows,[]).addressCount,2);
  const tables=mailingExportTables(rows,[]);
  assert.match(tables.groupRows[1][1],/Eircode não informado/);
});
test('Irish exports include Eircode and county in both CSVs and Excel',()=>{
  const tables=mailingExportTables([guest('a',irish)],[]);
  for(const mode of ['guests','groups']) {const csv=mailingCsv(tables,mode);assert.match(csv,/Irlanda/);assert.match(csv,/D6W P993/);assert.match(csv,/DUBLIN/);assert.match(csv,/Eircode/);assert.doesNotMatch(csv,/revision|token_hash|auth_tag/i);}
  const files=exportZipEntries(mailingWorkbook(tables));
  for(const index of [2,3])assert.match(files.get(`xl/worksheets/sheet${index}.xml`),/D6W P993/);
});
test('address correction updates overview and exports without losing explicit decisions',()=>{
  const a=guest('a'),b=guest('b',{street:'Rua das Florez'}),d=[{a:'a',b:'b',together:true}];
  assert.equal(buildMailingOverview([a,b],d).addressCount,2);
  const corrected={...b,street:a.street};
  assert.equal(buildMailingOverview([a,corrected],d).addressCount,1);
  const tables=mailingExportTables([a,corrected],d);
  assert.equal(tables.groupRows.length,2);
  assert.doesNotMatch(mailingCsv(tables,'guests'),/Rua das Florez/);
});
