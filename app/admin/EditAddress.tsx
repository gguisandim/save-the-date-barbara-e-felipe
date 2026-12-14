"use client";

import { useState, type FormEvent } from "react";
import { useFormStatus } from "react-dom";
import type { AdminInvitation } from "@/lib/invitations-repository";
import { BRAZILIAN_STATES, CANADIAN_PROVINCES, US_STATES, IRISH_COUNTIES, COUNTRIES, COUNTRY_NAMES, INVITATION_FIELD_LIMITS, isCountry, validateInvitationAddress, type InvitationAddress } from "@/lib/invitation";
import { editAddress } from "./household-actions";
import styles from "./admin.module.css";

function Submit({ confirmed }: { confirmed: boolean }) {
  const { pending }=useFormStatus();
  return <button type="submit" disabled={!confirmed || pending}>{pending?"Salvando…":"Salvar endereço"}</button>;
}

export default function EditAddress({ row }: { row: AdminInvitation }) {
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState<InvitationAddress>(row);
  const [confirmed,setConfirmed]=useState(false);
  const [errors,setErrors]=useState<Partial<Record<keyof InvitationAddress,string>>>({});
  const br=draft.country==="BR", ie=draft.country==="IE", ca=draft.country==="CA";
  const regionOptions=br?BRAZILIAN_STATES.map(v=>[v,v]):ie?IRISH_COUNTIES.map(v=>[v.toUpperCase(),v]):Object.entries(ca?CANADIAN_PROVINCES:US_STATES);
  function change(key: keyof InvitationAddress,value: string) {
    setConfirmed(false); setErrors({});
    if(key==="country") {
      if(isCountry(value)) setDraft(old=>({...old,country:value,cep:"",street:"",number:"",complement:"",neighborhood:"",city:"",state:""}));
    } else setDraft(old=>({...old,[key]:value}));
  }
  function field(key: Exclude<keyof InvitationAddress,"country"|"fullName">,label:string,required=true) {
    return <label className={styles.editField}><span>{label}</span><input name={key} value={draft[key]} onChange={e=>change(key,e.target.value)} maxLength={INVITATION_FIELD_LIMITS[key]} required={required} aria-invalid={Boolean(errors[key])}/>{errors[key]&&<small role="alert">{errors[key]}</small>}</label>;
  }
  function reset() {setDraft(row);setErrors({});setConfirmed(false);setOpen(false);}
  function validate(event:FormEvent<HTMLFormElement>) {
    const result=validateInvitationAddress(draft);
    if(!confirmed || !result.success) {
      event.preventDefault();
      if(!result.success) setErrors(result.errors);
    }
  }
  if(!row.revision) return null;
  if(!open) return <button type="button" className={styles.secondary} onClick={()=>setOpen(true)}>Editar endereço</button>;
  return <form action={editAddress} onSubmit={validate} className={styles.editAddress}>
    <h4>Editar endereço de {row.fullName}</h4>
    <p>Confira os dados antes de salvar. Se o endereço mudar de grupo, revise os convites. O nome e a data do cadastro serão preservados.</p>
    <input type="hidden" name="id" value={row.id}/><input type="hidden" name="revision" value={row.revision}/><input type="hidden" name="confirm" value={confirmed?"yes":"no"}/>
    <div className={styles.editGrid}>
      <label className={styles.editField}><span>País</span><select name="country" value={draft.country} onChange={e=>change("country",e.target.value)}>{COUNTRIES.map(c=><option key={c} value={c}>{COUNTRY_NAMES[c]}</option>)}</select></label>
      {field("cep",br?"CEP":ie?"Eircode (opcional)":ca?"Postal Code":"ZIP Code",!ie)}
      {field("street",br?"Rua ou avenida":ie?"Endereço — linha 1":"Street address")}
      {br?field("number","Número"):<input type="hidden" name="number" value=""/>}
      {field("complement",ie?"Endereço — linha 2 (opcional)":"Complemento / unidade (opcional)",false)}
      {br?field("neighborhood","Bairro"):<input type="hidden" name="neighborhood" value=""/>}
      {field("city",ie?"Cidade / Post Town":"Cidade")}
      <label className={styles.editField}><span>{br?"Estado":ie?"Condado (opcional)":ca?"Província":"Estado"}</span><select name="state" value={draft.state} onChange={e=>change("state",e.target.value)} required={!ie} aria-invalid={Boolean(errors.state)}><option value="">Selecione</option>{regionOptions.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select>{errors.state&&<small role="alert">{errors.state}</small>}</label>
    </div>
    {errors.fullName&&<p role="alert" className={styles.error}>{errors.fullName}</p>}
    <label className={styles.confirmLabel}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo a correção deste endereço.</label>
    <div className={styles.addressControls}><Submit confirmed={confirmed}/><button type="button" className={styles.secondary} onClick={reset}>Cancelar</button></div>
  </form>;
}
