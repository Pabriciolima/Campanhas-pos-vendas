import {cargoTipo,ativoImportacaoPix} from './pix-importacao-core.js?v=20261204-vinculo23';
const informou=(r,c,f)=>r?.[f]??(r?.[c]!=null&&String(r[c]).trim()!=='');
const assinatura=r=>JSON.stringify([r.metaNps,r.realizadoNps,informou(r,'metaNps','metaNpsInformada'),informou(r,'realizadoNps','realizadoNpsInformado')]);
export function prepararNpsIndependentePix(linhas,participantes,registros,{competencia,semana,resolucoes={},exigirConferencia=true,renovarEvidencia=false,agora=new Date().toISOString()}={}){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)||competencia<'2026-11'||![1,2,3,4].includes(Number(semana)))throw Error('Selecione a competência e a semana do NPS.');
 if(!linhas?.length)throw Error('Nenhum NPS individual apto para salvar.');
 const lote=[],conflitos=[],evidencias={},vistos=new Set();let mantidos=0;
 for(const l of linhas){const p=participantes.find(p=>String(p.id)===String(l.funcionarioId)&&ativoImportacaoPix(p));if(!p||!l.vinculado||!p.usaNps||cargoTipo(p.cargo)!=='tecnico'||l.geral||l.total||l.erro)throw Error('Confira o vínculo e o cargo do NPS de '+(l.nome||'cada colaborador')+'.');
 if([l.meta,l.realizado].some(n=>typeof n!=='number'||!Number.isFinite(n)||n< -100||n>100))throw Error('Informe os percentuais de NPS entre -100 e 100.');
 const idPessoa=String(p.id);if(vistos.has(idPessoa))throw Error('NPS repetido para '+p.nome+' na mesma semana.');vistos.add(idPessoa);
 const rs=registros.filter(r=>String(r.funcionarioId)===idPessoa&&r.competencia===competencia&&Number(r.semana)===Number(semana));if(rs.length>1)throw Error('Há apurações duplicadas para '+p.nome+'. Confira antes de salvar.');const anterior=rs[0],escolha=resolucoes[idPessoa];
 const tem=anterior&&informou(anterior,'metaNps','metaNpsInformada')&&informou(anterior,'realizadoNps','realizadoNpsInformado');
 const mudou=anterior&&((informou(anterior,'metaNps','metaNpsInformada')&&Number(anterior.metaNps)!==l.meta)||(informou(anterior,'realizadoNps','realizadoNpsInformado')&&Number(anterior.realizadoNps)!==l.realizado));
 if(tem&&!mudou&&!renovarEvidencia){mantidos++;continue;}
 if(mudou){const sig=assinatura(anterior);conflitos.push({id:idPessoa,nome:p.nome,filial:p.filial,anterior:{meta:anterior.metaNps,realizado:anterior.realizadoNps},novo:{meta:l.meta,realizado:l.realizado},assinatura:sig});if(escolha&&escolha.assinatura!==sig)throw Error('O NPS foi alterado após a conferência. Compare novamente.');if(exigirConferencia&&!['manter','importar'].includes(escolha?.acao))throw Error('Compare o NPS já salvo de '+p.nome+'.');if(escolha?.acao==='manter'){mantidos++;continue;}}
 const id=anterior?.id||`pix_imp_${competencia}_${semana}_${idPessoa}`,dados={...(anterior||{}),funcionarioId:p.id,nome:p.nome,cargo:p.cargo,filial:p.filial,dn:p.dn||'',competencia,semana:Number(semana),metaNps:l.meta,realizadoNps:l.realizado,metaNpsInformada:true,realizadoNpsInformado:true,criadoEm:anterior?.criadoEm||agora,atualizadoEm:agora};
 const fonte={competencia,semana:Number(semana),meta:l.meta,realizado:l.realizado,origem:'nps-independente',arquivos:l.arquivos||[l.arquivo].filter(Boolean),conferidaEm:agora};dados.importacaoSemanal={...(anterior?.importacaoSemanal||{}),nps:fonte};delete dados.id;delete dados.__versaoBanco;
 lote.push({id,competencia,semana:String(semana),filial:p.filial,colaborador:p.nome,dados,updated_at:agora});evidencias[id]={data:'',diario:null,financeiro:null,nps:l.arquivosDetalhes||[]};
 }
 return {lote,conflitos,evidencias,mantidos};
}
export function escolherNpsIndependentePix(conflitos){if(!conflitos.length)return Promise.resolve({});return new Promise(resolve=>{
 const d=document.createElement('dialog');d.className='pin-preference-dialog';d.setAttribute('aria-label','Comparar NPS já salvo');const h=document.createElement('h2');h.textContent='Confira o NPS que já está salvo';d.append(h);const escolhas={};
 for(const c of conflitos){const l=document.createElement('label'),t=document.createElement('strong');t.textContent=c.nome+' · '+c.filial;const info=document.createElement('p');info.textContent=`Salvo: meta ${c.anterior.meta}% / realizado ${c.anterior.realizado}%. Novo: meta ${c.novo.meta}% / realizado ${c.novo.realizado}%.`;const s=document.createElement('select');s.add(new Option('Escolha a versão…',''));s.add(new Option('Manter o NPS salvo','manter'));s.add(new Option('Usar o NPS da importação','importar'));s.onchange=()=>{escolhas[c.id]={acao:s.value,assinatura:c.assinatura};confirmar.disabled=conflitos.some(c=>!escolhas[c.id]?.acao);};l.append(t,info,s);d.append(l);}
 const a=document.createElement('div');a.className='pin-preference-actions';const fim=v=>{d.close();d.remove();resolve(v);};const cancelar=document.createElement('button');cancelar.textContent='Cancelar';cancelar.type='button';cancelar.onclick=()=>fim(null);const confirmar=document.createElement('button');confirmar.textContent='Confirmar versões';confirmar.type='button';confirmar.disabled=true;confirmar.onclick=()=>fim(escolhas);a.append(cancelar,confirmar);d.append(a);d.addEventListener('cancel',e=>{e.preventDefault();fim(null);});document.body.append(d);d.showModal();
});}
