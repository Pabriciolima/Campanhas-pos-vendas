import {normalizar,centavos,cargoTipo} from './pix-importacao-core.js?v=20261204-equipe31';
import {dataImportacaoPix,diasSalvosPix,preverImportacaoDiariaPix} from './pix-importacao-diaria-core.js?v=20261204-data18';
const informado=(r,c,f)=>r?.[f]??Boolean(r&&r[c]!=null&&String(r[c]).trim()!=='');
export function assinaturaRegistroPix(r){const ord=v=>Array.isArray(v)?v.map(ord):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ord(v[k])])):v;return JSON.stringify(ord(r));}
function encontrar(l,semana,registros){return registros.filter(r=>r.competencia===dataImportacaoPix(l).slice(0,7)&&Number(r.semana)===Number(semana)&&(String(r.funcionarioId)===String(l.funcionarioId)||(l.nucleoFiliais?.length&&normalizar(r.nome)===normalizar(l.nome))));}
export function localizarConflitosPix(linhas,semana,registros){return linhas.flatMap(l=>{const rs=encontrar(l,semana,registros);if(rs.length>1)throw Error(`Há lançamentos duplicados para ${l.nome}. Revise antes de importar.`);if(!rs.length)return [];const previa=preverImportacaoDiariaPix(l,rs[0]);return previa.conflitoDia||previa.conflitosSemanais.length?[{chave:new Set(linhas.map(dataImportacaoPix)).size>1?String(l.funcionarioId)+'|'+dataImportacaoPix(l):String(l.funcionarioId),salvo:rs[0],importacao:l,assinatura:assinaturaRegistroPix(rs[0]),semana:Number(semana),competencia:dataImportacaoPix(l).slice(0,7),previa}]:[];});}
function prepararDiaPix(linhas,semana,participantes,registros,{atualizar=false,resolucoes={},exigirConferencia=false,agora=new Date().toISOString()}={}){
 if(![1,2,3,4].includes(Number(semana)))throw Error('Selecione a semana da campanha.');
 if(!linhas?.length)throw Error('Não há colaboradores aptos para importar.');
 if(new Set(linhas.map(l=>dataImportacaoPix(l))).size!==1)throw Error('Escolha uma única data de importação para o lote.');
 const vistos=new Set(),nucleos=new Set(),lote=[],evidencias={};let novos=0,atualizados=0,mantidos=0;
 for(const l of linhas){
  if(!l.completo)throw Error(`Há pendências para ${l.nome}.`);
  if(l.inicio!==l.fim)throw Error('Use relatórios de um único dia para o preenchimento diário.');
  const data=dataImportacaoPix(l);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(data)||Number.isNaN(Date.parse(data+'T12:00:00Z'))||new Date(data+'T12:00:00Z').toISOString().slice(0,10)!==data)throw Error('Data de importação inválida.');
  if(new Date(data+'T12:00:00Z').getUTCDay()===0)throw Error('Domingos não são dias de avaliação.');
  if(data.slice(0,7)!==l.inicio.slice(0,7))throw Error('A data de importação deve pertencer ao mesmo mês dos relatórios.');
  const competencia=data.slice(0,7),p=participantes.find(p=>String(p.id)===String(l.funcionarioId)&&p.ativo!==false&&p.ativo!=='false');
  if(!p||normalizar(p.nome)!==normalizar(l.nome)||normalizar(p.cargo)!==normalizar(l.cargo))throw Error(`O cadastro de ${l.nome} mudou. Leia os documentos novamente.`);
  if(!Number.isFinite(l.meta)||!Number.isFinite(l.realizado)||[l.ticket,l.margem].some(v=>v!=null&&!Number.isFinite(v)))throw Error(`Valores inválidos para ${p.nome}.`);
  const ident=String(p.id),nucleo=l.nucleoFiliais?.length?l.nucleoFiliais:null;
  if(vistos.has(ident))throw Error(`Colaborador repetido: ${p.nome}.`);vistos.add(ident);
  if(!nucleo&&normalizar(p.filial)!==normalizar(l.filial))throw Error(`A filial de ${p.nome} mudou.`);
  if(nucleo){if(nucleos.has(normalizar(p.nome)))throw Error('O gerente deve ter um único lançamento por núcleo.');nucleos.add(normalizar(p.nome));}
  const existentes=encontrar(l,semana,registros);if(existentes.length>1)throw Error(`Há lançamentos duplicados para ${p.nome}.`);
  const anterior=existentes[0],escolha=resolucoes[ident];
  if(l.osAbertaPercentual!=null&&(Number(semana)!==4||cargoTipo(p.cargo)!=='tecnico'||!Number.isFinite(l.osAbertaPercentual)||l.osAbertaPercentual<0||l.osAbertaPercentual>100))throw Error('O.S. em aberto deve ser um percentual de 0 a 100, somente para consultor técnico na Semana 4.');
  if(Number(semana)===4&&cargoTipo(p.cargo)==='tecnico'&&l.osAbertaPercentual==null&&(!informado(anterior,'osAbertaPercentual','osAbertaInformada')||anterior?.osAbertaPercentual==null||String(anterior.osAbertaPercentual).trim()===''||!Number.isFinite(Number(anterior.osAbertaPercentual))||Number(anterior.osAbertaPercentual)<0||Number(anterior.osAbertaPercentual)>100))throw Error('Informe O.S. em aberto (%) de '+p.nome+' para o fechamento da Semana 4.');
  if(escolha&&(!anterior||escolha.registroId!==anterior.id||escolha.assinatura!==assinaturaRegistroPix(anterior)))throw Error(`O lançamento de ${p.nome} mudou após a comparação. Compare novamente.`);
  if(escolha?.acao==='manter'){mantidos++;continue;}
  const previa=preverImportacaoDiariaPix(l,anterior);
  const diaEscolhido=escolha?.dia||escolha?.acao,semanaEscolhida=escolha?.semanais||escolha?.acao;
  if(previa.conflitoDia&&exigirConferencia&&!['manter','importar'].includes(diaEscolhido))throw Error(`Compare os valores já salvos de ${p.nome} no dia ${data}.`);
  if(previa.conflitosSemanais.length&&exigirConferencia&&!['manter','importar'].includes(semanaEscolhida))throw Error(`Compare os indicadores semanais de ${p.nome}.`);
  if(anterior&&!exigirConferencia&&!atualizar&&!escolha&&(previa.conflitoDia||previa.conflitosSemanais.length))throw Error(`Compare o lançamento de ${p.nome} antes de atualizar.`);
  if(registros.some(r=>r.competencia===competencia&&Number(r.semana)!==Number(semana)&&(String(r.funcionarioId)===ident||(nucleo&&normalizar(r.nome)===normalizar(p.nome)))&&((r.datasAvaliadas||[]).includes(data)||Object.hasOwn(r.diasCalendario||{},data))))throw Error(`A data de ${p.nome} já pertence a outra semana.`);
  const dias=previa.dias;
  if(anterior){
   const conhecidos=Object.values(dias).reduce((s,d)=>s+Number(d.realizado||0),0);
   if((!Object.keys(dias).length&&(Number(anterior.realizadoSemanal)||Number(anterior.metaSemanal)))||Math.abs(conhecidos-Number(anterior.realizadoSemanal??conhecidos))>.02)throw Object.assign(Error(`${p.nome} tem um registro antigo sem detalhamento diário consistente. Complete as datas existentes antes de importar.`),{code:'PIX_DIARIO_INCONSISTENTE',colaborador:p.nome,competencia,semana:Number(semana)});
  }
  // Preserva indicadores legados na data de origem quando ela é conhecida.
  for(const grupo of ['financeiro','nps']){
   const fonte=anterior?.importacaoSemanal?.[grupo]||(grupo==='financeiro'?anterior?.importacaoPdf:null);
   const origem=fonte?.data;
   if(!origem||!dias[origem])continue;
   const campos=grupo==='financeiro'?['ticketMedio','margem','osAbertaPercentual']:['metaNps','realizadoNps'];
   const snapshot={...(dias[origem].indicadoresImportacao||{})};
   for(const campo of campos)if(!Object.hasOwn(snapshot,campo)&&informado(anterior,campo,({margem:'margemInformada',osAbertaPercentual:'osAbertaInformada',metaNps:'metaNpsInformada',realizadoNps:'realizadoNpsInformado'})[campo]||campo+'Informado')&&Number.isFinite(anterior[campo]))snapshot[campo]=anterior[campo];
   if(Object.keys(snapshot).length)dias[origem]={...dias[origem],indicadoresImportacao:snapshot};
  }
  const importarDia=diaEscolhido!=='manter'&&(!previa.temDia||previa.conflitoDia);
  if(importarDia)dias[data]={...(dias[data]||{}),meta:centavos(l.meta),realizado:centavos(l.realizado)};
  const importarSemanais=semanaEscolhida!=='manter',mudancas=importarSemanais?previa.alterados:[];
  const mudouVinculo=l.pendenciasEquipe&&JSON.stringify(anterior?.pendenciasEquipePorDia?.[data]||[])!==JSON.stringify(l.pendenciasEquipe);
  const mudouCobertura=l.coberturaEquipe&&JSON.stringify(anterior?.coberturaEquipePorDia?.[data]||[])!==JSON.stringify(l.coberturaEquipe);
  if(!importarDia&&!mudancas.length&&!mudouCobertura&&!mudouVinculo){mantidos++;continue;}
  if(importarSemanais){
   const snapshot={...(dias[data]?.indicadoresImportacao||{})};
   for(const c of previa.semanais)snapshot[c.campo]=c.valor;
   if(Object.keys(snapshot).length)dias[data]={...dias[data],indicadoresImportacao:snapshot};
  }
  const id=anterior?.id||`pix_imp_${competencia}_${semana}_${ident}`;
  const dados={...(anterior||{}),pendenciasEquipePorDia:{...(anterior?.pendenciasEquipePorDia||{}),...(l.pendenciasEquipe?{[data]:l.pendenciasEquipe}:{})},coberturaEquipePorDia:{...(anterior?.coberturaEquipePorDia||{}),...(l.coberturaEquipe?{[data]:l.coberturaEquipe}:{})},funcionarioId:p.id,nome:p.nome,cargo:p.cargo,filial:nucleo?nucleo[0]:p.filial,dn:p.dn||'',competencia,semana:Number(semana),datasAvaliadas:Object.keys(dias).sort(),diasCalendario:dias,
   metaSemanal:centavos(Object.values(dias).reduce((s,d)=>s+Number(d.meta||0),0)),realizadoSemanal:centavos(Object.values(dias).reduce((s,d)=>s+Number(d.realizado||0),0)),
   ticketMedio:anterior?.ticketMedio??0,ticketMedioInformado:informado(anterior,'ticketMedio','ticketMedioInformado'),margem:anterior?.margem??0,margemInformada:informado(anterior,'margem','margemInformada'),
   metaNps:anterior?.metaNps??0,metaNpsInformada:informado(anterior,'metaNps','metaNpsInformada'),realizadoNps:anterior?.realizadoNps??0,realizadoNpsInformado:informado(anterior,'realizadoNps','realizadoNpsInformado'),osAbertaPercentual:anterior?.osAbertaPercentual??0,osAbertaInformada:informado(anterior,'osAbertaPercentual','osAbertaInformada'),criadoEm:anterior?.criadoEm||agora,atualizadoEm:agora};
  for(const c of mudancas){dados[c.campo]=c.valor;dados[c.flag]=true;}
  // Os indicadores da apuração são a projeção da última data informada por campo.
  // Reimportar um dia anterior nunca regride a informação de uma data posterior.
  for(const dia of Object.keys(dias).sort())for(const [campo,valor] of Object.entries(dias[dia].indicadoresImportacao||{})){
   const flag={ticketMedio:'ticketMedioInformado',margem:'margemInformada',metaNps:'metaNpsInformada',realizadoNps:'realizadoNpsInformado',osAbertaPercentual:'osAbertaInformada'}[campo];
   if(flag){dados[campo]=valor;dados[flag]=true;}
  }
  const projetadoMudou=c=>dados[c.campo]!==anterior?.[c.campo]||!informado(anterior,c.campo,c.flag);
  const mudouFinanceiro=mudancas.some(c=>['ticketMedio','margem','osAbertaPercentual'].includes(c.campo)&&projetadoMudou(c)),mudouNps=mudancas.some(c=>['metaNps','realizadoNps'].includes(c.campo)&&projetadoMudou(c));
  if(mudouNps){const n=l.npsImportado;if(!p.usaNps||n.competencia!==competencia||[n.meta,n.realizado].some(v=>!Number.isFinite(v)||v< -100||v>100))throw Error(`NPS inválido ou não permitido para ${p.nome}.`);if(n.escopo!=='individual'&&(Number(semana)!==4||n.origem!=='painel-unidade'))throw Error('NPS geral só pode ser aplicado na S4, a partir do painel por unidade.');if(n.filiais)dados.npsFiliais={...n.filiais};}
  if(mudancas.some(c=>c.campo==='osAbertaPercentual'))dados.importacaoOsAberta={valor:dados.osAbertaPercentual,origem:'informado-na-importacao',conferidaEm:agora};
  const fonte={data,dataRelatorio:l.inicio,semana:Number(semana),origem:l.origem,arquivos:l.arquivos?.length?[...l.arquivos]:l.arquivo?[l.arquivo]:[],fontes:[...(l.fontes||[])],conferidaEm:agora};
  dados.importacoesPorDia={...(anterior?.importacoesPorDia||{})};if(importarDia||mudancas.length)dados.importacoesPorDia[data]=fonte;
  dados.importacaoSemanal={...(anterior?.importacaoSemanal||{})};if(mudouFinanceiro)dados.importacaoSemanal.financeiro=fonte;if(mudouNps)dados.importacaoSemanal.nps={...l.npsImportado,conferidaEm:agora};
  dados.importacaoPdf={...(anterior?.importacaoPdf||{}),...((importarDia||mudouFinanceiro)?fonte:{}),...(mudouNps?{nps:l.npsImportado}:{})};
  if(anterior&&(previa.conflitoDia&&importarDia||previa.conflitosSemanais.length&&mudancas.length))dados.historicoImportacao=[...(anterior.historicoImportacao||[]),{alteradoEm:agora,data,diaAnterior:previa.dia||null,semanaisAnteriores:{ticketMedio:anterior.ticketMedio,margem:anterior.margem,metaNps:anterior.metaNps,realizadoNps:anterior.realizadoNps,osAbertaPercentual:anterior.osAbertaPercentual,osAbertaInformada:anterior.osAbertaInformada},origemAnterior:anterior.importacoesPorDia?.[data]||anterior.importacaoPdf||null}];
  delete dados.id;delete dados.__versaoBanco;
  if(nucleo){dados.nucleoFiliais=[...nucleo];dados.metaConsolidada=true;dados.realizadoConsolidado=true;}
  evidencias[id]={data,diario:importarDia||mudancas.length?(l.arquivosDetalhes||[]):null,financeiro: mudouFinanceiro?(l.arquivosDetalhes||[]):null,nps:mudouNps?(l.npsImportado.arquivosDetalhes||[]):null};
  lote.push({id,competencia,semana:String(semana),filial:dados.filial,colaborador:p.nome,dados,updated_at:agora});
  if(anterior)atualizados++;else novos++;
 }
 return {lote,novos,atualizados,mantidos,evidencias};
}
// Prepara tudo antes de gravar. Cada data enxerga o resultado da anterior no lote.
export function prepararLotePix(linhas,semana,participantes,registros,opcoes={}){
 const datas=[...new Set((linhas||[]).map(dataImportacaoPix))].sort();
 if(datas.length<=1)return prepararDiaPix(linhas,semana,participantes,registros,opcoes);
 if(new Set(datas.map(d=>d.slice(0,7))).size!==1)throw Error('Importe dias da mesma competência e semana da campanha.');
 const porId=new Map(),evidencias={},virtuais=registros.map(r=>({...r})),iniciais=new Map(registros.map(r=>[r.id,r]));let mantidos=0;
 for(const data of datas){
  const dia=linhas.filter(l=>dataImportacaoPix(l)===data),resolucoes={};
  for(const l of dia){const escolha=opcoes.resolucoes?.[String(l.funcionarioId)+'|'+data];if(!escolha)continue;const original=iniciais.get(escolha.registroId);if(!original||escolha.assinatura!==assinaturaRegistroPix(original))throw Error('O lançamento mudou após a comparação. Compare novamente.');const atual=virtuais.find(r=>r.id===original.id);resolucoes[l.funcionarioId]={...escolha,assinatura:assinaturaRegistroPix(atual)};}
  const p=prepararDiaPix(dia,semana,participantes,virtuais,{...opcoes,resolucoes});mantidos+=p.mantidos;
  for(const item of p.lote){porId.set(item.id,item);const idx=virtuais.findIndex(r=>r.id===item.id),r={...item.dados,id:item.id};if(idx<0)virtuais.push(r);else virtuais[idx]=r;(evidencias[item.id]||=[]).push(p.evidencias[item.id]);}
 }
 const lote=[...porId.values()],novos=lote.filter(r=>!iniciais.has(r.id)).length;
 return {lote,evidencias,novos,atualizados:lote.length-novos,mantidos,diasImportados:datas.length};
}
export function criarConfirmadorPix({carregar,gravar,bloqueado,atualizarTela,prepararEvidencias,limparEvidencias,recalcularEquipe}){
 let executando=false;
 return async(linhas,semana,opcoes={})=>{
  if(executando)throw Error('Uma importação já está em andamento.');if(bloqueado())throw Error('Os lançamentos estão bloqueados pelo diretor.');executando=true;
  try{
   const {participantes,registros}=await carregar(linhas),p=prepararLotePix(linhas,semana,participantes,registros,opcoes);
   if(bloqueado())throw Error('Os lançamentos foram bloqueados. A importação não foi gravada.');
   if(prepararEvidencias&&p.lote.length)p.lote=await prepararEvidencias(p.lote,p.evidencias,opcoes);
   if(recalcularEquipe)Object.assign(p,await recalcularEquipe(p,{participantes,registros,linhas,semana,opcoes}));
   if(bloqueado())throw Error('Os lançamentos foram bloqueados. A importação não foi gravada.');
   const ids=p.lote.length?await gravar(p.lote):[];if(!Array.isArray(ids)||ids.length!==p.lote.length)throw Error('Não foi possível confirmar todos os registros. Atualize a lista antes de tentar novamente.');
   const avisos=[];try{await atualizarTela();}catch{avisos.push('A lista não atualizou. Recarregue a página; os registros foram salvos e preservados.');}
   if(limparEvidencias&&p.lote.length)try{await limparEvidencias();}catch{avisos.push('A limpeza de anexos pendentes será tentada na próxima importação.');}
   return {quantidade:p.lote.length,novos:p.novos,atualizados:p.atualizados,mantidos:p.mantidos,aviso:avisos.join(' ')};
  }finally{executando=false;}
 };
}

