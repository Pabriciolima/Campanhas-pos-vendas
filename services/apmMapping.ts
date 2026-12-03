import {registroFinanceiro,centavos} from '../diretoria/core.mjs';
export interface ApmBeneficiario {nome:string|null;cargo:'APM'|'Vendedor'|'Gerente';valor:number}
export interface ApmResumoRow {
 beneficiarios?:unknown;
 competencia:string;apm:string;apm_nome:string;filial_id:string;filial_nome:string;
 uf:string;contratos:number;valor_apm:number|string;valor_vendedor:number|string;valor_gerente:number|string;data_inicio:string;atualizado_em:string;
}
export interface ApmBiRecord {
 campanha:'apms';id:string;chave:string;competencia:string;ciclo:string;apurado:number;pago:number;
 confirmado:boolean;inicio:string;atualizado:string;origem:string;
 apmResumo:{beneficiarios?:ApmBeneficiario[];apm:string;nome:string;filialId:string;filial:string;uf:string;contratos:number;ganhoApm:number;ganhoVendedor:number;ganhoGerente:number};
}
export function mapApmCampanhaToBi(row:ApmResumoRow):ApmBiRecord {
 const competencia=String(row.competencia||'').slice(0,7);
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)||!row.apm?.trim()||!row.apm_nome?.trim()||!row.filial_id||!Number.isInteger(row.contratos)||row.contratos<0)throw Error('Resumo APMs incompatível.');
 const parcelas=[row.valor_apm,row.valor_vendedor,row.valor_gerente].map(v=>{if(!['number','string'].includes(typeof v)||!/^\d+(\.\d+)?$/.test(String(v)))throw Error('Parcela da campanha APMs inválida.');const c=centavos(v);if(c===null||!Number.isSafeInteger(c))throw Error('Parcela da campanha APMs inválida.');return c;});
 let beneficiarios:ApmBeneficiario[]|undefined;
 if(row.beneficiarios!==undefined&&row.beneficiarios!==null){
  if(!Array.isArray(row.beneficiarios))throw Error('Identificação APMs inválida.');
  if(row.beneficiarios.length){
   beneficiarios=row.beneficiarios.map((b:any)=>{if(!b||!['APM','Vendedor','Gerente'].includes(b.cargo)||(b.nome!==null&&typeof b.nome!=='string')||!['number','string'].includes(typeof b.valor)||!/^\d+(\.\d+)?$/.test(String(b.valor)))throw Error('Beneficiário APMs inválido.');const valor=centavos(b.valor);if(valor===null||!Number.isSafeInteger(valor))throw Error('Valor por beneficiário inválido.');return {nome:b.nome?.trim()||null,cargo:b.cargo,valor};});
   if(['APM','Vendedor','Gerente'].some((cargo,i)=>beneficiarios!.filter(b=>b.cargo===cargo).reduce((s,b)=>s+b.valor,0)!==parcelas[i]))throw Error('Ganhos dos beneficiários não conferem com o resumo APMs.');
  }
 }
 const valor=parcelas.reduce((s,v)=>s+v,0);
 const id=competencia+'|'+row.apm+'|'+row.filial_id;
 const base=registroFinanceiro('apms',{id,competencia,criadoEm:row.data_inicio,atualizadoEm:row.atualizado_em,origem:'Sistema APMs · APM + vendedor + gerente'},valor/100);
 if(!base)throw Error('Resumo APMs inválido.');
 return {...base,campanha:'apms',apmResumo:{beneficiarios,apm:row.apm,nome:row.apm_nome,filialId:row.filial_id,filial:row.filial_nome||'Filial não identificada',uf:row.uf||'',contratos:row.contratos,ganhoApm:parcelas[0],ganhoVendedor:parcelas[1],ganhoGerente:parcelas[2]}};
}
export function resumirApms(registros:ApmBiRecord[],{ano='',mes='',filial='',apm='',base='apurado'}={}){
 const unicos=new Map<string,ApmBiRecord>();for(const r of registros){if(!r.apmResumo)continue;const v=unicos.get(r.chave);if(!v||r.atualizado>v.atualizado)unicos.set(r.chave,r);}
 const periodo=[...unicos.values()].filter(r=>(!ano||r.competencia.startsWith(ano+'-'))&&(!mes||r.competencia.slice(5)===mes));
 const dados=periodo.filter(r=>(!filial||r.apmResumo.filialId===filial)&&(!apm||r.apmResumo.apm===apm));
 const valor=(r:ApmBiRecord)=>base==='pago'?r.pago:r.apurado;
 const parcelas={apm:dados.reduce((s,r)=>s+(base==='pago'?0:r.apmResumo.ganhoApm),0),vendedor:dados.reduce((s,r)=>s+(base==='pago'?0:r.apmResumo.ganhoVendedor),0),gerente:dados.reduce((s,r)=>s+(base==='pago'?0:r.apmResumo.ganhoGerente),0)};
 const total=dados.reduce((s,r)=>s+valor(r),0),pessoas=new Set(dados.filter(r=>valor(r)>0).map(r=>r.apmResumo.apm)).size;
 const meses=[...new Set(dados.map(r=>r.competencia))].sort();
 const evolucao=meses.map(competencia=>{const rs=dados.filter(r=>r.competencia===competencia),valorCentavos=rs.reduce((s,r)=>s+valor(r),0);const pessoas=new Set(rs.filter(r=>valor(r)>0).map(r=>r.apmResumo.apm)).size;return {competencia,valorCentavos,pessoas,ganhoApm:rs.reduce((s,r)=>s+(base==='pago'?0:r.apmResumo.ganhoApm),0),ganhoVendedor:rs.reduce((s,r)=>s+(base==='pago'?0:r.apmResumo.ganhoVendedor),0),ganhoGerente:rs.reduce((s,r)=>s+(base==='pago'?0:r.apmResumo.ganhoGerente),0),media:pessoas?Math.round(valorCentavos/pessoas):0};});
 const filiais=[...new Set(periodo.map(r=>r.apmResumo.filialId))].map(id=>{const rs=periodo.filter(r=>r.apmResumo.filialId===id);return {id,nome:rs[0].apmResumo.filial,valorCentavos:rs.reduce((s,r)=>s+valor(r),0)};});
 const apms=[...new Set(periodo.filter(r=>!filial||r.apmResumo.filialId===filial).map(r=>r.apmResumo.apm))].map(id=>{const rs=periodo.filter(r=>r.apmResumo.apm===id&&(!filial||r.apmResumo.filialId===filial)),total=rs.reduce((s,r)=>s+valor(r),0),meses=new Set(rs.map(r=>r.competencia)).size;return {id,nome:rs[0].apmResumo.nome,total,ganhoApm:rs.reduce((s,r)=>s+(base==='pago'?0:r.apmResumo.ganhoApm),0),ganhoVendedor:rs.reduce((s,r)=>s+(base==='pago'?0:r.apmResumo.ganhoVendedor),0),ganhoGerente:rs.reduce((s,r)=>s+(base==='pago'?0:r.apmResumo.ganhoGerente),0),meses,filiais:new Set(rs.map(r=>r.apmResumo.filialId)).size,media:meses?Math.round(total/meses):0};}).sort((a,b)=>b.total-a.total);
 return {total,parcelas,pessoas,media:pessoas?Math.round(total/pessoas):0,evolucao,filiais,apms,registros:dados};
}
export function demonstracaoApms():ApmBiRecord[]{
 const nomes=['Caroliny','Renan','Luana','Daniela'],rows:ApmBiRecord[]=[];
 for(let m=6;m<=11;m++)for(let i=0;i<4;i++)rows.push(mapApmCampanhaToBi({competencia:`2026-${String(m).padStart(2,'0')}-01`,apm:nomes[i].toUpperCase(),apm_nome:nomes[i],filial_id:['4700','4738','4731','4730'][i],filial_nome:['Ananindeua','Cuiabá','São Luís','Teresina'][i],uf:['PA','MT','MA','PI'][i],contratos:m+i,valor_apm:(m+i)*200,valor_vendedor:Math.floor((m+i)/2)*200,valor_gerente:(m+i)*90,data_inicio:'2026-06-01',atualizado_em:'2026-11-27T12:00:00Z'}));return rows;
}
