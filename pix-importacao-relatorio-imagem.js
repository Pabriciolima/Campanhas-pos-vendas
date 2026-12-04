import {linhaRevisaoExcluidaPix} from './pix-importacao-revisao-core.js?v=20261204-revisao20';
import {analisarPaginas,normalizar,numeroBR,tipoTituloRelatorioPix} from './pix-importacao-core.js?v=20261204-revisao20';
import {carregarLeitorOcrPix} from './pix-importacao-nps-imagem.js?v=20261202-print6';
export function tipoRelatorioPix(file){
 if(file.size>15*1024*1024)throw Error('Selecione PDF ou print de até 15 MB por arquivo.');
 if(/\.pdf$/i.test(file.name))return 'pdf';
 if(/^image\/(png|jpeg|webp)$/.test(file.type)&&/\.(png|jpe?g|webp)$/i.test(file.name))return 'imagem';
 throw Error('Use PDF ou print em PNG, JPG ou WebP.');
}
// Essas colunas do Apollo são impressas sempre com duas casas decimais.
export function moedaOcrRelatorioPix(texto){
 const s=String(texto||'').replace(/[−–—]/g,'-').replace(/\s|%/g,'').replace(/^(-?)R[$Ss]/,'$1');
 if(numeroBR(s)!==null)return s;
 if(/^-?\d{1,3}(?:[.,]\d{3})+[.,]\d{2}$/.test(s)){const sinal=s.startsWith('-')?'-':'',digitos=s.replace(/[^0-9]/g,'');return sinal+digitos.slice(0,-2)+','+digitos.slice(-2);}
 if(/^-?\d+\.\d{2}$/.test(s))return s.replace('.',',');
 if(/^-?[\d.]+$/.test(s)){const sinal=s.startsWith('-')?'-':'',digitos=s.replace(/[^0-9]/g,'');if(digitos.length>=3)return sinal+digitos.slice(0,-2)+','+digitos.slice(-2);}
 return null;
}
export function selecionarValorOcrPrint(leituras){
 const grupos=new Map();for(const l of leituras){if(!Number.isFinite(l.numero))continue;const g=grupos.get(l.numero)||[];g.push(l);grupos.set(l.numero,g);}
 const candidatos=[...grupos.values()].filter(g=>g.length>=2&&g.some(l=>l.confianca>=60)).sort((a,b)=>b.length-a.length);
 if(!candidatos.length||(candidatos[1]&&candidatos[1].length===candidatos[0].length))return '';
 return candidatos[0].sort((a,b)=>b.confianca-a.confianca)[0].valor;
}
const grupos=xs=>{const a=[];for(const x of xs){const r=a.at(-1);if(r&&x-r.at(-1)<=2)r.push(x);else a.push([x]);}return a.map(r=>Math.round(r.reduce((s,n)=>s+n,0)/r.length));};
export function localizarGradeRelatorioPix(data,w,h){
 const cinza=(x,y)=>{const i=(y*w+x)*4,a=data[i],b=data[i+1],c=data[i+2];return Math.max(a,b,c)-Math.min(a,b,c)<20&&(a+b+c)/3<210;};
 const ys=[];for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x++)if(cinza(x,y))n++;if(n>w*.65)ys.push(y);}
 const linhas=grupos(ys);if(linhas.length<3)throw Error('Não identifiquei a grade do relatório. Envie o print completo, nítido e sem cortar as colunas.');
 // A borda pontilhada da página e a faixa "Grade" não são o cabeçalho.
 // Procura a primeira sequência com divisões verticais reais da tabela.
 for(let inicio=0;inicio<Math.min(linhas.length-2,12);inicio++){
  const top=linhas[inicio],bottom=linhas.at(-1),pontos=[];
  for(let x=0;x<w;x++)if(cinza(x,top))pontos.push(x);
  if(!pontos.length)continue;
  const left=pontos[0],right=pontos.at(-1),xs=[];
  for(let x=left;x<=right;x++){let n=0;for(let y=top;y<=bottom;y++)if(cinza(x,y))n++;if(n>(bottom-top)*.6)xs.push(x);}
  const colunas=grupos(xs),minimo=Math.max(10,w*.012);
  while(colunas.length>2&&colunas[1]-colunas[0]<minimo)colunas.shift();
  while(colunas.length>2&&colunas.at(-1)-colunas.at(-2)<minimo)colunas.pop();
  if(colunas.length>=5&&colunas.length<=45)return {linhas:linhas.slice(inicio),colunas};
 }
 throw Error('Não identifiquei as divisões da tabela no print. Inclua o cabeçalho e as colunas completas.');
}
function distancia(a,b){const d=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let ant=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const velho=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,ant+(a[i-1]===b[j-1]?0:1));ant=velho;}}return d[b.length];}
export function colunasFinanceirasPrint(cabecalhos,tipo){
 const labels=tipo==='tecnico'?['VLR TOTAL','TICKET MEDIO','OBJETIVO M O','OBJETIVO PECAS']:['VALOR VENDA','OBJETIVO','RENT'];
 let anterior=0;return labels.map(label=>{
  if(label==='RENT'){const porcentagem=cabecalhos.findIndex((h,i)=>i>anterior&&/%/.test(h)&&normalizar(h).replace(/^PERC RENT$/,'RENT')==='RENT');if(porcentagem>=0){anterior=porcentagem;return porcentagem;}const duplas=cabecalhos.map((h,i)=>({i,n:normalizar(h)})).filter(h=>h.i>anterior&&h.n==='RENT');if(duplas.length===2&&duplas[1].i===duplas[0].i+1){anterior=duplas[1].i;return anterior;}throw Error('Não identifiquei a coluna percentual % Rent. no print. O valor Rent. em reais não é margem.');}
  const alvo=label.replace(/ /g,''),max=label==='VLR TOTAL'?2:Math.ceil(alvo.length*.35);
  const i=cabecalhos.findIndex((h,i)=>i>anterior&&distancia(normalizar(h).replace(/^VI[ER] /,'VLR ').replace(/^PERC RENT$/,'RENT').replace(/ /g,''),alvo)<=max);
  if(i<0)throw Error('Cabeçalhos financeiros ilegíveis no print. Envie uma imagem mais nítida, sem cortar a tabela.');
  anterior=i;return i;
 });
}
export function paginasRelatorioImagemPix(titulo,cabecalhos,rows,grade){
 const item=(str,x,y,width)=>({str,width,transform:[2,0,0,2,x,y]});
 const headers=cabecalhos.map(normalizar);const tipo=normalizar(titulo).includes('CONSULTOR TECNICO')?'tecnico':'balcao';
 const labels=tipo==='tecnico'?['VLR TOTAL','TICKET MEDIO','OBJETIVO M O','OBJETIVO PECAS']:['VALOR VENDA','OBJETIVO','RENT'];
 const indices=colunasFinanceirasPrint(cabecalhos,tipo);
 const items=[item(titulo.replace(/\b0\s*\.\s*S\s*\./gi,'O.S.'),0,100,100),item('Vendedor',grade.colunas[0],0,grade.colunas[1]-grade.colunas[0])];
 for(let i=1;i<headers.length;i++){const c=indices.indexOf(i);items.push(item(c>=0?(labels[c]==='RENT'?'%Rent.':labels[c]):'COLUNA '+i,grade.colunas[i],0,grade.colunas[i+1]-grade.colunas[i]));}
 for(let r=0;r<rows.length;r++){const cells=rows[r];items.push(item(cells[0],grade.colunas[0],-(r+1)*10,grade.colunas[1]-grade.colunas[0]));for(const i of indices){if(cells[i]===undefined)continue;items.push(item(cells[i],grade.colunas[i]+3,-(r+1)*10,Math.max(1,grade.colunas[i+1]-grade.colunas[i]-6)));}}
 return [{items}];
}
export async function lerPrintRelatorioPix(file,informar=()=>{}){
 if(tipoRelatorioPix(file)!=='imagem')throw Error('Selecione um print do relatório.');
 const image=await createImageBitmap(file);let worker;
 try{
  if(image.width<900||image.width*image.height>16000000)throw Error('Use um print nítido, com pelo menos 900 pixels de largura, até 16 megapixels.');
  const original=document.createElement('canvas');original.width=image.width;original.height=image.height;const oc=original.getContext('2d',{willReadFrequently:true});oc.drawImage(image,0,0);
  const grade=localizarGradeRelatorioPix(oc.getImageData(0,0,image.width,image.height).data,image.width,image.height);
  if(grade.linhas.length>65)throw Error('Use até 60 linhas por print.');
  const engine=await carregarLeitorOcrPix();worker=await engine.createWorker('eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0'});
  const escala=Math.min(5,6500/image.width);
  async function lerCelula(x,y,w,h,{numero=false,bloco=false}={}){
   const variantes=numero?[[3,180],[4,150],[6,180]]:[[escala,null]];
   const leituras=[];
   for(const [fator,limiar] of variantes){
    // Borda branca e interpolação preservam vírgulas e hastes finas dos algarismos.
    const pad=bloco?0:20,c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*fator))+pad*2;c.height=Math.max(1,Math.round(h*fator))+pad*2;
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.imageSmoothingEnabled=true;ctx.drawImage(original,x,y,w,h,pad,pad,c.width-pad*2,c.height-pad*2);
    if(limiar){const pixels=ctx.getImageData(0,0,c.width,c.height);for(let i=0;i<pixels.data.length;i+=4){const v=pixels.data[i]*.299+pixels.data[i+1]*.587+pixels.data[i+2]*.114;pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v<limiar?0:255;}ctx.putImageData(pixels,0,0);}
    // PSM 13 e whitelist numérica alteravam os caracteres do relatório; PSM 7 lê a linha da célula.
    await worker.setParameters({tessedit_pageseg_mode:bloco?'6':'7',tessedit_char_whitelist:'',preserve_interword_spaces:'1'});
    const {data}=await worker.recognize(c,{}, {text:true});const texto=data.text.trim().replace(/\s+/g,' ');
    if(!numero)return texto;
    const valor=moedaOcrRelatorioPix(texto);if(valor!==null)leituras.push({valor,numero:numeroBR(valor),confianca:data.confidence||0});
    const consenso=selecionarValorOcrPrint(leituras);if(consenso)return {valor:consenso,sugestoes:[...new Set(leituras.map(l=>l.valor))]};
   }
   return {valor:'',sugestoes:[...new Set(leituras.map(l=>l.valor))]};
  }
  informar('Lendo título e período do print…');const titulo=await lerCelula(0,0,image.width,grade.linhas[0],{bloco:true});
  const tipo=tipoTituloRelatorioPix(titulo);if(!tipo)throw Error('Não identifiquei o título do relatório. Inclua Venda de Peças por Vendedor ou Consultor Técnico / O.S. Faturadas.');
  const tecnico=tipo==='tecnico',labels=tecnico?['VLR TOTAL','TICKET MEDIO','OBJETIVO M O','OBJETIVO PECAS']:['VALOR VENDA','OBJETIVO','RENT'];
  let hs,indices,headerIndex=-1,erroCabecalho;
  for(let linha=0;linha<Math.min(4,grade.linhas.length-1);linha++){
   const y=grade.linhas[linha]+1,h=grade.linhas[linha+1]-grade.linhas[linha]-2;if(h<6)continue;
   const primeiro=await lerCelula(grade.colunas[0]+1,y,grade.colunas[1]-grade.colunas[0]-2,h);
   if(!primeiro||normalizar(primeiro)==='GRADE')continue;
   const cabecalhos=[primeiro];for(let i=1;i<grade.colunas.length-1;i++)cabecalhos.push(await lerCelula(grade.colunas[i]+1,y,grade.colunas[i+1]-grade.colunas[i]-2,h));
   try{indices=colunasFinanceirasPrint(cabecalhos,tecnico?'tecnico':'balcao');hs=cabecalhos;headerIndex=linha;break;}catch(e){erroCabecalho=e;}
  }
  if(headerIndex<0)throw erroCabecalho||Error('Não identifiquei o cabeçalho Vendedor e suas colunas financeiras no print.');
  const rows=[],sugestoes=[];for(let j=headerIndex+1;j<grade.linhas.length-1;j++){
   const y=grade.linhas[j]+1,h=grade.linhas[j+1]-grade.linhas[j]-2;if(h<6)continue;
   const nome=await lerCelula(grade.colunas[0]+1,y,grade.colunas[1]-grade.colunas[0]-2,h);if(!/[A-Za-zÀ-ÿ]{3}/.test(nome)||/^TOTAL\b/i.test(nome))continue;
   informar('Lendo valores de '+nome+'…');const cells=[nome],sug=[];for(const i of indices){const r=await lerCelula(grade.colunas[i]+1,y,grade.colunas[i+1]-grade.colunas[i]-2,h,{numero:true});cells[i]=r.valor;sug[i]=r.sugestoes;}
   rows.push(cells);sugestoes.push(sug);
  }
  if(!rows.length)throw Error('Nenhum colaborador foi identificado no print. Envie uma imagem mais nítida.');
  const periodo=titulo.match(/Data\s*Ref\.?\s*:\s*(\d{2}\/\d{2}\/\d{4})\s*a\s*(\d{2}\/\d{2}\/\d{4})/i);
  if(!periodo)throw Error('Não identifiquei o período do relatório no print. Inclua o título e a Data Ref.');
  const iso=v=>v.split('/').reverse().join('-');
  const d={arquivo:file.name,tipo:tecnico?'tecnico':'balcao',inicio:iso(periodo[1]),fim:iso(periodo[2]),linhas:[],formatoFonte:'imagem',revisaoImagem:{titulo,cabecalhos:hs,rows,sugestoes,grade,indices,labels}};
  return concluirRevisaoPrintPix(d);

 }finally{image.close();if(worker)await worker.terminate();}
}

export function concluirRevisaoPrintPix(doc){
 const r=doc.revisaoImagem;if(!r)return doc;
 const ativas=r.rows.map((row,index)=>({row,index})).filter(v=>!linhaRevisaoExcluidaPix(r,v.index));
 const pendente=ativas.some(({row})=>r.indices.some(i=>numeroBR(row[i])===null));
 doc.leituraPendente=pendente;
 if(pendente){doc.linhas=[];return doc;}
 if(!ativas.length){doc.linhas=[];return doc;}
 const resultado=analisarPaginas(paginasRelatorioImagemPix(r.titulo,r.cabecalhos,ativas.map(v=>v.row),r.grade),doc.arquivo);
 const formato=doc.formatoFonte;Object.assign(doc,resultado,{formatoFonte:formato==='pdf-visual'?'pdf-visual':'imagem'});doc.linhas.forEach((l,i)=>{l.indiceRevisao=ativas[i].index;l.formatoFonte=doc.formatoFonte==='pdf-visual'?'pdf-visual':'imagem';if(r.paginasOrigem)l.pagina=r.paginasOrigem[ativas[i].index];});return doc;
}




