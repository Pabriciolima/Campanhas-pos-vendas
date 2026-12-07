import {CAMPOS_METRICAS_COMPRAS,prepararSubstituicaoMetrica} from './compras-obsolescencia.js?v=20261207-prevencao5';
export const limitarPrevencao=v=>Number.isFinite(Number(v))?Math.min(300,Math.max(0,Math.round(Number(v)*100)/100)):0;
// Exclui somente as medições atribuíveis ao arquivo escolhido; jamais apaga outra competência.
export function planejarExclusaoImportacao(importacao,indicadores,normalizar=v=>String(v||'').trim().toUpperCase()){
 if(!importacao?.id||!/^\d{4}-\d{2}$/.test(importacao.competencia))throw Error('Importação sem identificação ou competência válida.');
 const tipo=importacao.tipoEfetivo||importacao.tipo;
 const tipos=tipo==='consolidado'?Object.entries(CAMPOS_METRICAS_COMPRAS).filter(([,campos])=>(importacao.registros||[]).some(r=>campos.some(c=>r[c]!=null))).map(([t])=>t):CAMPOS_METRICAS_COMPRAS[tipo]?[tipo]:[];
 if(!tipos.length)throw Error('Não foi possível identificar o indicador deste arquivo. Nenhum dado foi excluído.');
 const casas=new Set((importacao.registros||[]).map(r=>normalizar(r.unidade)).filter(Boolean));
 const alteracoes=new Map();
 for(const metrica of tipos){
  const atuais=indicadores.map(r=>alteracoes.has(r.id)?alteracoes.get(r.id).restante:r).filter(Boolean);
  for(const op of prepararSubstituicaoMetrica(atuais,importacao.competencia,metrica,r=>{
   if(casas.size&&!casas.has(normalizar(r.unidade)))return false;
   const origens=new Set([importacao.arquivo,...(importacao.arquivos||[]).map(a=>a.nome)]);
   if(r.arquivoOrigem&&importacao.arquivo&&!origens.has(r.arquivoOrigem)&&!(r.fontesOs?.length&&r.fontesOs.every(f=>origens.has(f.arquivo))))return false;
   if(metrica==='os'&&importacao.escopoOs&&importacao.escopoOs!=='misto'&&r.escopoOs&&r.escopoOs!==importacao.escopoOs)return false;
   return true;
  }))alteracoes.set(op.id,op);
 }
 return {competencia:importacao.competencia,tipos,alteracoes:[...alteracoes.values()]};
}
