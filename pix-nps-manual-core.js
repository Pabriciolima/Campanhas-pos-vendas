import {cargoTipo,ativoImportacaoPix} from './pix-importacao-core.js?v=20261204-vinculo23';
import {percentualNpsImportacao} from './pix-importacao-nps-core.js?v=20261204-npsocr28';
export function linhasNpsManualPix(valores,participantes,{filial,arquivo}){
 const linhas=[];
 for(const v of valores){if(String(v.meta??'').trim()===''&&String(v.realizado??'').trim()==='')continue;
 const p=participantes.find(p=>String(p.id)===String(v.id)&&p.filial===filial&&ativoImportacaoPix(p)&&cargoTipo(p.cargo)==='tecnico');if(!p)throw Error('Selecione um consultor técnico ativo desta filial.');
 const meta=percentualNpsImportacao(v.meta),realizado=percentualNpsImportacao(v.realizado);if(meta===null||realizado===null)throw Error('Preencha meta e realizado entre -100 e 100 para '+p.nome+'.');
 linhas.push({funcionarioId:p.id,nome:p.nome,filial:p.filial,vinculado:true,elegivel:true,meta,realizado,arquivo,arquivos:[arquivo],arquivosDetalhes:[{nome:arquivo,tipo:'nps',pagina:1}]});
 }if(!linhas.length)throw Error('Preencha meta e realizado de pelo menos um consultor.');return linhas;
}
export function validarEvidenciaNpsManualPix(file){if(!file||!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>12*1024*1024)throw Error('Anexe a evidência em PNG, JPG ou WebP, até 12 MB.');return file;}
