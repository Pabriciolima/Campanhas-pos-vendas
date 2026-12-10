import {cargoTipo,normalizar,ativoImportacaoPix,centavos} from './pix-importacao-core.js?v=20261210-naobonificado';
import {diasSalvosPix} from './pix-importacao-diaria-core.js?v=20261204-data18';
const assinatura=v=>JSON.stringify(ordenar(v));
function ordenar(v){return Array.isArray(v)?v.map(ordenar):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordenar(v[k])])):v;}
const casa=v=>normalizar(v).replace(/ /g,'');
const dependentes=new Set(['supervisor-tecnico','supervisor-balcao','supervisor-posvendas','orcamentista','gerente','coordenador']);
const setores=t=>['gerente','coordenador','supervisor-posvendas'].includes(t)?['tecnico','balcao']:t==='supervisor-balcao'?['balcao']:['tecnico'];
const chave=r=>r.competencia+'|'+Number(r.semana);
const dedup=refs=>[...new Map(refs.filter(Boolean).map(r=>[r.caminho||JSON.stringify(r),r])).values()];
const informou=(r,c,f)=>r[f]!==false&&r[f]!=='false'&&r[c]!=null&&String(r[c]).trim()!==''&&Number.isFinite(Number(r[c]));
function indicador(r,dia,campo){const d=r.diasCalendario?.[dia]?.indicadoresImportacao;if(d&&Object.hasOwn(d,campo))return Number(d[campo]);for(const h of r.historicoImportacao||[])if(h.origemAnterior?.data===dia&&Number.isFinite(h.semanaisAnteriores?.[campo]))return h.semanaisAnteriores[campo];return informou(r,campo,campo==='margem'?'margemInformada':'ticketMedioInformado')?Number(r[campo]):null;}
export function reprocessarEquipePix(participantes,registros,nucleos=[],{periodos=null,excluidos=[],agora=new Date().toISOString(),preservarManuais=true}={}){
 const ativos=participantes.filter(ativoImportacaoPix),porId=new Map(participantes.map(p=>[String(p.id),p])),rs=registros.map(r=>r.dados?{...r.dados,id:r.id,__versaoBanco:r.updated_at}:r);
 const fontes=rs.filter(r=>{return ['tecnico','balcao'].includes(cargoTipo(r.cargo))&&r.competencia>='2026-11'&&[1,2,3,4].includes(Number(r.semana))&&Object.keys(r.diasCalendario||{}).length;}).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 const periodosAtivos=[...new Set(fontes.map(chave))].filter(k=>!periodos||periodos.includes(k)),lote=[],auditoria=[],avisos=[],vistos=new Set();
 for(const periodo of periodosAtivos){const [competencia,semanaTexto]=periodo.split('|'),semana=Number(semanaTexto);const fontesPeriodo=fontes.filter(r=>chave(r)===periodo);
 for(const p of ativos){const tipo=cargoTipo(p.cargo);if(!dependentes.has(tipo)||excluidos.map(String).includes(String(p.id)))continue;
 const nucleo=tipo==='gerente'?nucleos.find(n=>normalizar(n.nome)===normalizar(p.nome)&&n.filiais.some(f=>casa(f)===casa(p.filial))):null;
 const unidades=nucleo?.filiais?.length?nucleo.filiais:[p.filial],ident=nucleo?normalizar(p.nome)+'|'+unidades.map(casa).sort().join(','):String(p.id);
 if(vistos.has(periodo+'|'+ident))continue;vistos.add(periodo+'|'+ident);
 const gestores=nucleo?ativos.filter(g=>cargoTipo(g.cargo)==='gerente'&&normalizar(g.nome)===normalizar(p.nome)&&unidades.some(f=>casa(f)===casa(g.filial))):[p];
 const candidato=gestores.find(g=>casa(g.filial)===casa(unidades[0]))||p;
 const anteriores=rs.filter(r=>chave(r)===periodo&&gestores.some(g=>String(g.id)===String(r.funcionarioId)));
 if(anteriores.length>1){avisos.push({nome:p.nome,competencia,semana,motivo:'Mais de um lançamento do mesmo gestor/núcleo; requer conferência.'});continue;}
 const anterior=anteriores[0];if(anterior&&preservarManuais&&!anterior.consolidacaoEquipe&&anterior.importacaoPdf?.origem!=='Consolidado'&&anterior.importacaoSemanal?.financeiro?.origem!=='Consolidado'){avisos.push({nome:p.nome,filial:p.filial,competencia,semana,motivo:'Lançamento manual preservado.'});continue;}
 const gestor=gestores.find(g=>String(g.id)===String(anterior?.funcionarioId))||candidato;
 const tipos=setores(tipo),fontesEquipe=fontesPeriodo.filter(r=>unidades.some(f=>casa(f)===casa(r.filial))&&tipos.includes(cargoTipo(r.cargo)));
 if(!fontesEquipe.length)continue;
 const repetidas=new Set();let duplicada=false;for(const f of fontesEquipe){const k=String(f.funcionarioId);if(repetidas.has(k))duplicada=true;repetidas.add(k);}if(duplicada){avisos.push({nome:p.nome,competencia,semana,motivo:'Fonte individual duplicada; requer conferência.'});continue;}
 const datas=[...new Set(fontesEquipe.flatMap(r=>Object.keys(r.diasCalendario||{})))].sort(),dias={},faltantes=[],origens={},refsDiarias={};
 for(const data of datas){const linhas=fontesEquipe.filter(r=>Object.hasOwn(r.diasCalendario||{},data));
 for(const r of fontesPeriodo)for(const pend of r.pendenciasEquipePorDia?.[data]||[])if(!pend.filiais?.length||pend.filiais.some(f=>unidades.some(u=>casa(u)===casa(f))))faltantes.push({data,filial:gestor.filial,setor:'vinculo:'+pend.nome});
 for(const u of unidades)for(const t of tipos){const existe=linhas.some(r=>casa(r.filial)===casa(u)&&cargoTipo(r.cargo)===t)||fontesPeriodo.some(r=>(r.coberturaEquipePorDia?.[data]||[]).some(c=>casa(c.filial)===casa(u)&&c.tipo===t));if(!existe)faltantes.push({data,filial:u,setor:t});}
 const dados=linhas.map(r=>({r,d:diasSalvosPix(r)[data]}));if(dados.some(x=>!x.d||x.d.realizado==null||String(x.d.realizado).trim()===''||!Number.isFinite(Number(x.d.realizado)))){faltantes.push({data,filial:gestor.filial,setor:'valor-diario'});continue;}
 const remunerados=linhas.filter(r=>!normalizar(r.cargo).startsWith('NAO BONIFICADO'));const tecnicos=remunerados.filter(r=>cargoTipo(r.cargo)==='tecnico'),balcoes=remunerados.filter(r=>cargoTipo(r.cargo)==='balcao');
 const ts=tecnicos.map(r=>indicador(r,data,'ticketMedio')),ms=balcoes.map(r=>indicador(r,data,'margem'));
 const ticket=ts.length&&ts.every(v=>v!==null)?centavos(ts.reduce((s,n)=>s+n,0)/(['supervisor-tecnico','supervisor-posvendas'].includes(tipo)?ts.length:1)):null;
 const margem=ms.length&&ms.every(v=>v!==null)?centavos(ms.reduce((s,n)=>s+n,0)/ms.length):null;
 dias[data]={...(anterior?.diasCalendario?.[data]||{}),meta:centavos(dados.reduce((s,x)=>s+x.d.meta,0)),realizado:centavos(dados.reduce((s,x)=>s+Number(x.d.realizado),0)),indicadoresImportacao:{...(anterior?.diasCalendario?.[data]?.indicadoresImportacao||{}),...(ticket!==null?{ticketMedio:ticket}:{}),...(margem!==null?{margem}:{} )}};
 origens[data]=linhas.map(r=>({id:r.id,funcionarioId:r.funcionarioId,nome:r.nome||porId.get(String(r.funcionarioId))?.nome||'Cadastro histórico',filial:r.filial}));refsDiarias[data]=dedup(linhas.flatMap(r=>r.evidenciasImportacao?.diarias?.[data]||[]));
 }
 // Nunca apagar datas do gestor para as quais não há fontes suficientes recuperáveis.
 const anterioresSemFonte=Object.keys(anterior?.diasCalendario||{}).filter(d=>!datas.includes(d));if(anterioresSemFonte.length){avisos.push({nome:p.nome,competencia,semana,motivo:'Há datas do gestor sem fontes individuais recuperáveis; registro preservado.',datas:anterioresSemFonte});continue;}
 const datasValidas=Object.keys(dias).sort();if(!datasValidas.length)continue;const ultima=datasValidas.at(-1),indicadores=dias[ultima].indicadoresImportacao;
 const pendencias=[...new Set(faltantes.map(f=>`${f.filial} / ${f.setor==='balcao'?'Balcão':f.setor==='tecnico'?'Técnicos':f.setor.startsWith('vinculo:')?'Vínculo de '+f.setor.slice(8):'valores diários'} · ${f.data}`))];
 const anteriorMetadados=anterior?.consolidacaoEquipe;const financeiro={metaSemanal:centavos(Object.values(dias).reduce((s,d)=>s+d.meta,0)),realizadoSemanal:centavos(Object.values(dias).reduce((s,d)=>s+d.realizado,0)),ticketMedio:indicadores.ticketMedio??0,ticketMedioInformado:indicadores.ticketMedio!=null,margem:indicadores.margem??0,margemInformada:indicadores.margem!=null,datasAvaliadas:datasValidas,diasCalendario:dias};
 const evidenciaAnt=anterior?.evidenciasImportacao||{},evidenciasImportacao={...evidenciaAnt,diarias:{...evidenciaAnt.diarias,...refsDiarias},semanais:{...evidenciaAnt.semanais,financeiro:refsDiarias[ultima]}};
 const escopo={versao:1,pendente:pendencias.length>0,pendencias,unidades,origens};
 const comparavel={...financeiro,consolidacaoEquipe:escopo,evidenciasImportacao};
 const igual=anterior&&assinatura(comparavel)===assinatura(Object.fromEntries(Object.keys(comparavel).map(k=>[k,anterior[k]])));if(igual)continue;
 const id=anterior?.id||`pix_imp_${competencia}_${semana}_${gestor.id}`;const dados={...(anterior||{}),...financeiro,consolidacaoEquipe:escopo,evidenciasImportacao,funcionarioId:gestor.id,nome:gestor.nome,cargo:gestor.cargo,filial:nucleo?unidades[0]:gestor.filial,dn:gestor.dn||'',competencia,semana,nucleoFiliais:nucleo?unidades:[],criadoEm:anterior?.criadoEm||agora,atualizadoEm:agora};
 delete dados.id;delete dados.__versaoBanco;
 lote.push({id,competencia,semana:String(semana),filial:dados.filial,colaborador:gestor.nome,dados,updated_at:agora});auditoria.push({id,nome:gestor.nome,cargo:gestor.cargo,filial:gestor.filial,competencia,semana,acao:anterior?'atualizado':'criado',parcial:escopo.pendente,pendencias,meta:financeiro.metaSemanal,realizado:financeiro.realizadoSemanal,versaoAnterior:anterior?.__versaoBanco||null});
 }}return{lote,auditoria,avisos};
}
