import {candidatosNomeImportacaoPix,ativoImportacaoPix} from './pix-importacao-core.js?v=20261204-revisao20';
export function atualizarInativosRevisaoPix(doc,participantes=[]){
 const r=doc.revisaoImagem;if(!r)return;
 r.inativosImportacao=r.rows.flatMap((row,i)=>{const {candidatos}=candidatosNomeImportacaoPix({nome:row[0],tipo:doc.tipo},participantes);return candidatos.length&&candidatos.every(p=>!ativoImportacaoPix(p))?[i]:[];});
}
export function linhaRevisaoExcluidaPix(revisao,index){return (revisao.excluidosImportacao||[]).includes(index)||(revisao.inativosImportacao||[]).includes(index);}
export function removerLinhaRevisaoPix(doc,index,remover=true){const r=doc?.revisaoImagem;if(!r||!Number.isInteger(index)||!r.rows[index])throw Error('Linha da conferência não encontrada.');const ids=new Set(r.excluidosImportacao||[]);if(remover)ids.add(index);else ids.delete(index);r.excluidosImportacao=[...ids];}
