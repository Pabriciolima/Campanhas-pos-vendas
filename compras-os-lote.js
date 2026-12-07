import {analisarOsCompras,escopoOsCompras} from './compras-os.js?v=20261030-fiat';
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
export function montarLoteOs(planilhas){
 if(!planilhas.length)throw Error('Selecione ao menos uma planilha de O.S.');
 const matriz=[],fontes=new Map();
 for(const p of planilhas){
  const resultado=analisarOsCompras(p.matriz);
  const inicio=p.matriz.findIndex(r=>norm(r[0])==='EMPRESA'&&norm(r[2])==='NRO OS'&&['JUSTIFICATIVA','DES JUSTIFICATIVA'].includes(norm(r[9])));
  if(!matriz.length)matriz.push(p.matriz[inicio]);
  matriz.push(...p.matriz.slice(inicio+1));
  for(const r of resultado.registros){const k=norm(r.unidade),fs=fontes.get(k)||[];fs.push({arquivo:p.nome,aba:p.aba});fontes.set(k,fs);}
 }
 const resultado=analisarOsCompras(matriz);
 resultado.registros=resultado.registros.map(r=>{const origem=fontes.get(norm(r.unidade));return {...r,arquivoOrigem:[...new Set(origem.map(f=>f.arquivo))].join(' + '),abaOrigem:[...new Set(origem.map(f=>f.aba))].join(' + '),fontesOs:origem,escopoOs:escopoOsCompras([r])};});
 return {...resultado,matriz,arquivos:planilhas.map(p=>({nome:p.nome,aba:p.aba}))};
}
// O histórico é organizado por rede; cada registro conserva o arquivo de origem.
export function historicosLoteOs(importacoes,registros,competencia,chave){
 const casas=new Set(registros.map(chave));
 const anteriores=importacoes.filter(i=>i.competencia===competencia&&(i.tipoEfetivo||i.tipo)==='os');
 const restantes=anteriores.flatMap(i=>i.registros||[]).filter(r=>!casas.has(chave(r)));
 const unicos=new Map([...restantes,...registros].map(r=>[chave(r),r]));
 const grupos=new Map();for(const r of unicos.values()){const escopo=escopoOsCompras([r]),rs=grupos.get(escopo)||[];rs.push(r);grupos.set(escopo,rs);}
 return {excluir:anteriores.map(i=>i.id),historicos:[...grupos].map(([escopo,rs])=>{const arquivos=[...new Set(rs.flatMap(r=>r.fontesOs?.map(f=>f.arquivo)||[r.arquivoOrigem]).filter(Boolean))];return {id:[competencia,'os',escopo].join('__'),competencia,tipo:'os',tipoEfetivo:'os',escopoOs:escopo,arquivo:arquivos.join(' + '),arquivos:arquivos.map(nome=>({nome})),aba:[...new Set(rs.map(r=>r.abaOrigem).filter(Boolean))].join(' + '),registros:rs,quantidade:rs.length,substituiImportacaoAnterior:true};})};
}
