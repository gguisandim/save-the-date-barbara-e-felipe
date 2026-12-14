"use client";

import { useState } from "react";
import type { AdminInvitation } from "@/lib/invitations-repository";
import { normalizeMailingGroups, regroupSelected, type AddressBucket } from "@/lib/mailing-overview";
import { COUNTRY_NAMES } from "@/lib/invitation";
import { removeAddress, saveMailingGroups } from "./household-actions";
import EditAddress from "./EditAddress";
import styles from "./admin.module.css";

const fmt = new Intl.DateTimeFormat("pt-BR", {dateStyle:"short",timeStyle:"short",timeZone:"America/Belem"});
function searchText(value:string) { return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim(); }
function postal(row:AdminInvitation) { return row.country==="BR" ? row.cep.replace(/^(\d{5})(\d{3})$/,"$1-$2") : row.cep; }
function street(row:AdminInvitation) { return row.street+(row.country==="BR"?`, ${row.number}`:""); }
function location(row:AdminInvitation) { return `${row.city}${row.state?`/${row.state}`:""} · ${COUNTRY_NAMES[row.country]}`; }
function AddressCard({bucket,disabled}:{bucket:AddressBucket;disabled:boolean}) {
  const initial=normalizeMailingGroups(bucket.groups.map(g=>g.ids));
  const [groups,setGroups]=useState(initial);
  const [selected,setSelected]=useState<string[]>([]);
  const [editing,setEditing]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const rows=bucket.rows;
  const representative=rows[0];
  const all=rows.map(r=>r.id);
  const byId=new Map(rows.map(r=>[r.id,r]));
  const partition=groups.flatMap(g=>g.map(id=>({id,group:g[0]})));

  const canEdit=!disabled && rows.length>1 && rows.length<=100;
  function toggle(id:string) {setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);setConfirm(false);}
  function regroup(together:boolean) {
    setGroups(regroupSelected(groups,selected,together));
    setSelected([]);setConfirm(false);
  }
  function cancel(){setGroups(initial);setSelected([]);setConfirm(false);setEditing(false);}
  return <article className={styles.addressCard}>
    <header className={styles.addressHeader}><div><p className={styles.eyebrow}>Endereço-base</p><h3>{street(representative)}</h3><p>{representative.country==="BR"&&representative.neighborhood?`${representative.neighborhood} · `:""}{location(representative)}<br/>{representative.country==="BR"?"CEP":representative.country==="CA"?"Postal Code":representative.country==="IE"?"Eircode":"ZIP"} {postal(representative)||"não informado"}</p></div><div className={styles.addressTotals}><strong>{rows.length}</strong> {rows.length===1?"convidado":"convidados"}<br/><strong>{groups.length}</strong> {groups.length===1?"convite estimado":"convites estimados"}</div></header>
    {bucket.variants && <p className={styles.addressNote}>Há diferenças de complemento, bairro ou código postal. Confira o destino de cada convite.</p>}
    {bucket.conflicts && <p role="alert" className={styles.error}>Existem decisões antigas conflitantes. Revise a divisão e salve para resolver.</p>}
    {rows.length>100&&<p className={styles.addressNote}>Este endereço tem mais de 100 cadastros. A edição coletiva foi desativada para evitar uma operação excessiva.</p>}
    <div className={styles.addressControls}>
      {canEdit&&!editing&&<button type="button" className={styles.secondary} onClick={()=>setEditing(true)}>Organizar convites</button>}
      {editing&&<><button type="button" className={styles.secondary} onClick={()=>{setSelected(selected.length===all.length?[]:all);setConfirm(false)}}>{selected.length===all.length?"Desmarcar todos":"Selecionar todos"}</button><span>{selected.length} selecionado(s)</span><button type="button" disabled={selected.length<2} onClick={()=>regroup(true)}>Criar convite em grupo</button><button type="button" className={styles.secondary} disabled={!selected.length} onClick={()=>regroup(false)}>Convites individuais</button></>}
    </div>
    {editing&&<p className={styles.addressNote}>Selecione as pessoas de uma família e crie um convite em grupo. Repita para outras famílias. Os demais continuam nos grupos atuais. Para editar um grupo existente, selecione todos os integrantes desejados.</p>}
    <details className={styles.addressMembers} open={editing||rows.length<=5?true:undefined}><summary>Ver convidados e complementos ({rows.length})</summary>
      {groups.map(group=><section key={group.join(":")} className={group.length>1?styles.inviteGroup:styles.inviteSingle}>
        <div className={styles.groupLabel}>{group.length>1?`Convite em grupo · ${group.length} pessoas`:`Convite individual`}{group.length>1&&editing&&<button type="button" className={styles.secondary} onClick={()=>{setSelected(old=>[...new Set([...old,...group])]);setConfirm(false)}}>Selecionar grupo</button>}</div>
        {group.map(id=>{const row=byId.get(id)!;return <div key={id} className={styles.member}>
          <div className={styles.memberInfo}>{editing&&<input type="checkbox" checked={selected.includes(id)} onChange={()=>toggle(id)} aria-label={`Selecionar ${row.fullName}`}/>}<div><h4>{row.fullName}</h4><small>Cadastro: {fmt.format(new Date(row.createdAt))}</small></div></div>
          <div className={styles.memberAddress}><strong>Complemento:</strong> {row.complement||"Não informado"}{(postal(row)!==postal(representative)||row.neighborhood!==representative.neighborhood||street(row)!==street(representative))&&<><br/>{street(row)} · {row.neighborhood} · {postal(row)}</>}</div>
          {!editing&&!disabled&&<EditAddress key={row.revision} row={row}/>}
          {!editing&&<details className={styles.delete}><summary>Excluir</summary><p>Excluir definitivamente o cadastro de {row.fullName}?</p><form action={removeAddress}><input type="hidden" name="id" value={row.id}/><input type="hidden" name="confirm" value="yes"/><button className={styles.danger}>Confirmar exclusão</button></form></details>}
        </div>})}
      </section>)}
    </details>
    {editing&&<div className={styles.saveArea}><p>Confira a divisão: {groups.length} convite(s) para {rows.length} convidado(s). As decisões anteriores deste endereço serão ajustadas somente ao salvar.</p><label className={styles.confirmLabel}><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Confirmo esta divisão de convites.</label><form action={saveMailingGroups} className={styles.addressControls}><input type="hidden" name="confirm" value={confirm?"yes":"no"}/><input type="hidden" name="partition" value={JSON.stringify(partition)}/><input type="hidden" name="snapshot" value={JSON.stringify(bucket.decisions)}/><button type="submit" disabled={!confirm}>Salvar divisão de convites</button><button type="button" className={styles.secondary} onClick={cancel}>Cancelar</button></form></div>}
  </article>;
}
export default function MailingGroups({buckets,disabled}:{buckets:AddressBucket[];disabled:boolean}) {
  const [query,setQuery]=useState("");
  const term=searchText(query);
  const visible=buckets.filter(b=>!term||b.rows.some(r=>searchText([r.fullName,r.street,r.number,r.complement,r.neighborhood,r.city,r.state,r.cep,COUNTRY_NAMES[r.country]].join(" ")).includes(term)));
  return <><div className={styles.searchBar}><label htmlFor="guest-search">Buscar por nome ou endereço</label><input id="guest-search" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nome, rua, cidade, CEP…"/><small>{visible.length} de {buckets.length} endereço(s)-base</small></div>{!visible.length?<p>{buckets.length?"Nenhum endereço corresponde à busca.":"Nenhum formulário recebido até o momento."}</p>:visible.map(bucket=><AddressCard key={JSON.stringify([bucket.key,bucket.rows.map(r=>[r.id,r.revision]),bucket.decisions])} bucket={bucket} disabled={disabled}/>)}</>;
}
