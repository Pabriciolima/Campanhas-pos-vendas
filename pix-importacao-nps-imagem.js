import {interpretarOcrNps,interpretarOcrNpsGeral,percentualNpsImportacao,selecionarGeradoCabecalhoNpsGeral} from './pix-importacao-nps-core.js?v=20261204-npsocr28';
import {normalizar} from './pix-importacao-core.js?v=20261116-confirmar2';
let biblioteca;
async function engine(){if(window.Tesseract?.createWorker)return window.Tesseract;if(!biblioteca)biblioteca=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';s.crossOrigin='anonymous';const timer=setTimeout(()=>{biblioteca=null;s.remove();reject(Error('O leitor de NPS demorou para carregar. Tente novamente.'));},30000);s.onload=()=>{clearTimeout(timer);resolve(window.Tesseract);};s.onerror=()=>{clearTimeout(timer);biblioteca=null;reject(Error('Não foi possível carregar a leitura de NPS.'));};document.head.append(s);});return biblioteca;}
function palavras(data){if(data.words)return data.words;return (data.blocks||[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>(p.lines||[]).flatMap(l=>l.words||[])));}
export function localizarFaixaCabecalho(data,w,h){
 let inicio=-1;
 for(let y=0;y<h;y++){
  let n=0;for(let x=0;x<w;x++){const i=(y*w+x)*4,r=data[i],g=data[i+1],b=data[i+2];if((r+g+b)/3<190&&Math.max(r,g,b)-Math.min(r,g,b)>35)n++;}
  if(n>w*.5){if(inicio<0)inicio=y;}else if(inicio>=0){if(y-inicio>=8)return {top:inicio,bottom:y};inicio=-1;}
 }
 throw Error('Não identifiquei o cabeçalho colorido da tabela. Envie o print completo, com os nomes das colunas.');
}
export async function lerImagemNps(file,competencia,informar=()=>{}){
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12*1024*1024)throw Error('Envie o NPS em JPG, PNG ou WebP, até 12 MB.');
 const image=await createImageBitmap(file);let worker;
 try{
  if(image.width<900||image.width*image.height>16000000)throw Error('Use uma imagem nítida, com largura mínima de 900 pixels.');
  const origem=document.createElement('canvas');origem.width=image.width;origem.height=image.height;const ctx=origem.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
  const faixa=localizarFaixaCabecalho(ctx.getImageData(0,0,image.width,image.height).data,image.width,image.height);
  const escala=Math.min(3,4500/image.width,Math.sqrt(24000000/(image.width*image.height))),canvas=document.createElement('canvas');canvas.width=Math.round(image.width*escala);canvas.height=Math.round(image.height*escala);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
  const header=document.createElement('canvas');header.width=canvas.width;header.height=Math.round((faixa.bottom-faixa.top+2)*escala);const hc=header.getContext('2d',{willReadFrequently:true});hc.drawImage(image,0,faixa.top,image.width,faixa.bottom-faixa.top+2,0,0,header.width,header.height);
  const pixels=hc.getImageData(0,0,header.width,header.height);prepararPixelsCabecalhoNps(pixels.data);hc.putImageData(pixels,0,0);
  informar('Carregando leitor de NPS…');const T=await engine();worker=await T.createWorker('eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',logger:m=>{if(m.status==='recognizing text')informar('Lendo NPS · '+Math.round(m.progress*100)+'%');}});
  await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
  const body=await worker.recognize(canvas,{}, {blocks:true,text:true});
  // Uma linha de títulos: preservar os meios-tons evita apagar letras brancas pequenas.
  await worker.setParameters({tessedit_pageseg_mode:'7'});
  let falha;
  for(const limiar of [null,200]){
   if(limiar!==null){hc.drawImage(image,0,faixa.top,image.width,faixa.bottom-faixa.top+2,0,0,header.width,header.height);const d=hc.getImageData(0,0,header.width,header.height);prepararPixelsCabecalhoNps(d.data,limiar);hc.putImageData(d,0,0);}
   informar('Identificando as colunas de meta e resultado do NPS…');
   const head=await worker.recognize(header,{}, {blocks:true,text:true});
   const words=palavras(head.data).map(w=>({...w,bbox:{...w.bbox,y0:w.bbox.y0+faixa.top*escala,y1:w.bbox.y1+faixa.top*escala}}));
   try{return interpretarOcrNps(words,palavras(body.data),competencia,file.name);}catch(e){falha=e;}
  }
  throw falha;
 }finally{image.close();if(worker)await worker.terminate();}
}


export async function lerImagemNpsGeral(file,competencia,semana,informar=()=>{}) {
 if(Number(semana)!==4)throw Error('O NPS geral das filiais só pode ser importado na Semana 4.');
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12*1024*1024)throw Error('Envie o painel de NPS em JPG, PNG ou WebP, até 12 MB.');
 const image=await createImageBitmap(file);let worker;
 try{
  if(image.width<900||image.width*image.height>16000000)throw Error('Envie uma imagem nítida com largura mínima de 900 pixels.');
  const escala=Math.min(3,4500/image.width,Math.sqrt(24000000/(image.width*image.height)));
  const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*escala);canvas.height=Math.round(image.height*escala);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  prepararPixelsNpsGeral(pixels.data);ctx.putImageData(pixels,0,0);
  informar('Lendo painel de NPS geral da Semana 4…');const T=await engine();worker=await T.createWorker('eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',logger:m=>{if(m.status==='recognizing text')informar('Lendo painel S4 · '+Math.round(m.progress*100)+'%');}});
  await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
  const body=await worker.recognize(canvas,{}, {blocks:true,text:true}),bodyWords=palavras(body.data);
  const anchor=bodyWords.find(w=>normalizar(w.text)==='CONCESSIONARIA');
  if(!anchor)throw Error('Envie o painel NPS POR UNIDADE completo, incluindo o cabeçalho CONCESSIONÁRIA.');
  const gerado=selecionarGeradoCabecalhoNpsGeral(anchor,bodyWords);
  if(!gerado)throw Error('O cabeçalho do painel está incompleto. Inclua as colunas de NPS e GERADO.');
  const {left,right,top,bottom}=recorteCabecalhoNpsGeral(anchor,gerado,canvas.width,canvas.height,bodyWords);
  const header=document.createElement('canvas');header.width=right-left;header.height=bottom-top;header.getContext('2d').drawImage(canvas,left,top,right-left,bottom-top,0,0,header.width,header.height);
  const head=await worker.recognize(header,{}, {blocks:true,text:true});
  const hs=[anchor,gerado,...palavras(head.data).map(w=>({...w,bbox:{...w.bbox,x0:w.bbox.x0+left,x1:w.bbox.x1+left,y0:w.bbox.y0+top,y1:w.bbox.y1+top}}))];
  const resultado=interpretarOcrNpsGeral(hs,bodyWords,competencia,file.name);
  // Uma célula com dígitos ilegíveis é relida isoladamente; traços sem pesquisa não são números.
  await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:''});
  for(const linha of resultado.linhas){
   for(const campo of ['meta','realizado']){
    const rect=linha.recortes?.[campo];if(linha[campo]!==null||!rect)continue;
    const pad=Math.max(5,Math.ceil((rect.y1-rect.y0)*.3)),x=Math.max(0,rect.x0-pad),y=Math.max(0,rect.y0-pad);
    const cell=document.createElement('canvas');cell.width=Math.min(canvas.width-x,rect.x1-rect.x0+pad*2);cell.height=Math.min(canvas.height-y,rect.y1-rect.y0+pad*2);
    const cc=cell.getContext('2d');cc.drawImage(canvas,x,y,cell.width,cell.height,0,0,cell.width,cell.height);
    const leituras=[];
    for(const limiar of [null,160]){
     if(limiar){const d=cc.getImageData(0,0,cell.width,cell.height);for(let i=0;i<d.data.length;i+=4)d.data[i]=d.data[i+1]=d.data[i+2]=d.data[i]>limiar?255:0;cc.putImageData(d,0,0);}
     const r=await worker.recognize(cell,{}, {text:true});leituras.push(percentualNpsImportacao(r.data.text));
    }
    let consenso=consensoPercentualNpsGeral(leituras);
    // Caixas pequenas do painel podem perder a vírgula (91,4 -> 914).
    // Relê o recorte ampliado com margem branca; nunca insere uma vírgula por suposição.
    if(consenso===null){
     for(const [fator,limiar] of [[3,null],[3,160],[2,140],[2,160],[2,170]]){
      const borda=20,c=document.createElement('canvas');c.width=cell.width*fator+borda*2;c.height=cell.height*fator+borda*2;
      const cx=c.getContext('2d');cx.fillStyle='white';cx.fillRect(0,0,c.width,c.height);cx.drawImage(canvas,x,y,cell.width,cell.height,borda,borda,cell.width*fator,cell.height*fator);
      if(limiar){const d=cx.getImageData(0,0,c.width,c.height);for(let i=0;i<d.data.length;i+=4)d.data[i]=d.data[i+1]=d.data[i+2]=d.data[i]>limiar?255:0;cx.putImageData(d,0,0);}
      const r=await worker.recognize(c,{}, {text:true});leituras.push(percentualNpsImportacao(r.data.text));
      if(consensoPercentualNpsGeral(leituras)!==null)break;
     }
     consenso=consensoPercentualNpsGeral(leituras);
    }
    if(consenso!==null)linha[campo]=consenso;
   }
   delete linha.recortes;
   linha.erro=linha.meta===null?'Confira a meta do painel.':linha.realizado===null?'Sem resultado de NPS: o cofrinho permanece aguardando. Não substitua ausência de pesquisa por zero.':'';
  }
  return resultado;
 }finally{image.close();if(worker)await worker.terminate();}
}



export function consensoPercentualNpsGeral(leituras){
 const frequencias=new Map();for(const v of leituras)if(Number.isFinite(v)&&v>=-100&&v<=100)frequencias.set(v,(frequencias.get(v)||0)+1);
 const grupos=[...frequencias].sort((a,b)=>b[1]-a[1]);return grupos[0]?.[1]>=2&&(!grupos[1]||grupos[0][1]>grupos[1][1])?grupos[0][0]:null;
}
// O painel escuro usa meios-tons: um corte binário apaga linhas e números coloridos.
export function prepararPixelsNpsGeral(data) {
 for(let i=0;i<data.length;i+=4){const v=255-Math.round(data[i]*.299+data[i+1]*.587+data[i+2]*.114);data[i]=data[i+1]=data[i+2]=v;}
 return data;
}
export function recorteCabecalhoNpsGeral(anchor,gerado,w,h,words=[]) {
 const altura=anchor.bbox.y1-anchor.bbox.y0;
 // META/REALIZ ficam abaixo de CONCESSIONÁRIA; o recorte começa após a coluna de nomes.
 const left=Math.max(0,Math.floor(anchor.bbox.x1)),right=Math.min(w,Math.ceil(gerado.bbox.x0));
 const primeiraLinha=words.filter(w=>/\bDN\b/.test(w.text)&&w.bbox.y0>anchor.bbox.y1).map(w=>w.bbox.y0).sort((a,b)=>a-b)[0];
 const top=Math.max(0,Math.floor(anchor.bbox.y0-altura*2)),bottom=Math.min(h,Math.ceil(anchor.bbox.y1+altura*4),primeiraLinha?Math.floor(primeiraLinha-altura*.8):h);
 if(right<=left||bottom<=top)throw Error('Não foi possível delimitar o cabeçalho NPS. Envie o painel completo.');
 return {left,right,top,bottom};
}



export {engine as carregarLeitorOcrPix};

// Inversão em cinza preserva o texto antialiasado de cabeçalhos azul/laranja.
export function prepararPixelsCabecalhoNps(data,limiar=null){
 for(let i=0;i<data.length;i+=4){const cinza=data[i]*.299+data[i+1]*.587+data[i+2]*.114;const v=limiar===null?255-Math.round(cinza):cinza>limiar?0:255;data[i]=data[i+1]=data[i+2]=v;}
 return data;
}
