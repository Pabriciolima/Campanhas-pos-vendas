import {normalizar} from './pix-importacao-core.js?v=20261202-cuiaba9';
import {lerPrintRelatorioPix} from './pix-importacao-relatorio-imagem.js?v=20261202-pdf-visual10';
export function paginaPrecisaLeituraVisualPix(pagina){
 return !pagina.items?.some(i=>normalizar(i.str)==='VENDEDOR');
}
export async function extrairTextoOuVisualPix(paginas,extrairTexto,extrairVisual){
 if(paginas.some(paginaPrecisaLeituraVisualPix))return extrairVisual();
 try{return extrairTexto();}catch{return extrairVisual();}
}
export function combinarPaginasVisuaisPix(documentos,arquivo){
 if(!documentos.length)throw Error('Nenhuma página legível foi encontrada no PDF.');
 const primeiro=documentos[0],r=primeiro.revisaoImagem;
 if(documentos.some(d=>d.tipo!==primeiro.tipo||d.inicio!==primeiro.inicio||d.fim!==primeiro.fim))throw Error('As páginas do PDF têm formatos ou períodos diferentes. Importe um relatório por período.');
 const rows=[],sugestoes=[],paginasOrigem=[];
 for(const d of documentos){const a=d.revisaoImagem;for(let n=0;n<a.rows.length;n++){const row=[a.rows[n][0]],sug=[];r.indices.forEach((c,k)=>{row[c]=a.rows[n][a.indices[k]];sug[c]=a.sugestoes?.[n]?.[a.indices[k]]||[];});rows.push(row);sugestoes.push(sug);paginasOrigem.push(d.paginaOrigem);}}
 return {...primeiro,arquivo,linhas:documentos.flatMap(d=>d.linhas.map(l=>({...l,arquivo,pagina:d.paginaOrigem,formatoFonte:'pdf-visual'}))),formatoFonte:'pdf-visual',leituraPendente:documentos.some(d=>d.leituraPendente),revisaoImagem:{...r,rows,sugestoes,paginasOrigem}};
}
export async function lerPdfVisualPix(pdf,arquivo,informar=()=>{},continuar=()=>true){
 const documentos=[];
 for(let n=1;n<=pdf.numPages;n++){
  if(!continuar())throw Object.assign(Error("Leitura cancelada."),{name:"AbortError"});
  const pagina=await pdf.getPage(n);let leitura,ultimoErro;
  for(const giro of [0,90,270,180]){
   if(!continuar())throw Object.assign(Error("Leitura cancelada."),{name:"AbortError"});
   informar(`Lendo PDF visual · página ${n}/${pdf.numPages} · orientação ${giro}°…`);
   const rotation=((pagina.rotate||0)+giro)%360,base=pagina.getViewport({scale:1,rotation}),scale=Math.min(6,4000/Math.max(base.width,base.height));
   const viewport=pagina.getViewport({scale,rotation}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   try{
    await pagina.render({canvasContext:canvas.getContext('2d'),canvas,viewport}).promise;
    const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Não foi possível preparar a página do PDF.')),'image/png'));
    const file=new File([blob],`pagina-${n}.png`,{type:'image/png'});
    leitura=await lerPrintRelatorioPix(file,t=>informar(`PDF · página ${n} · ${t}`));
    leitura.paginaOrigem=n;if(n===1)leitura.preview=canvas.toDataURL('image/png');break;
   }catch(e){if(e.name==='AbortError')throw e;ultimoErro=e;}finally{canvas.width=canvas.height=1;}
  }
  if(!leitura)throw Error(`${arquivo}: não foi possível ler visualmente a página ${n}. ${ultimoErro?.message||''}`);
  documentos.push(leitura);
 }
 return combinarPaginasVisuaisPix(documentos,arquivo);
}
