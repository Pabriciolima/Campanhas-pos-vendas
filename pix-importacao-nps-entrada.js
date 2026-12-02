const MIME=new Set(['image/png','image/jpeg','image/webp']);
export function imagensEntradaNps(transferencia){
 if(!transferencia)return [];
 const arquivos=Array.from(transferencia.files||[]);
 if(arquivos.length)return arquivos;
 return Array.from(transferencia.items||[]).filter(i=>i.kind==='file').map(i=>i.getAsFile()).filter(Boolean);
}
let sequencia=0;
export function nomeImagemColadaNps(file,agora=Date.now()){
 const extensao=file.type==='image/jpeg'?'jpg':file.type==='image/webp'?'webp':'png';
 return `nps-colado-${agora}-${++sequencia}.${extensao}`;
}
export function instalarEntradaNpsPix({area,individual,geral,aberto=()=>!area.hidden,podeReceber=()=>true,receber,avisar=()=>{},criarArquivo=(f,n)=>new File([f],n,{type:f.type,lastModified:Date.now()})}){
 if(area.dataset.pinNpsEntrada)return;
 area.dataset.pinNpsEntrada='1';
 const doc=area.ownerDocument,zonas=[individual,geral].filter(Boolean);let destino=individual;
 if(!doc.getElementById('pin-nps-entrada-estilo')){const style=doc.createElement('style');style.id='pin-nps-entrada-estilo';style.textContent='.pin-nps-input-hint{display:block;margin:8px 0;color:#89d9c2!important}.pin-nps-drop-target{outline:1px solid #42cba46b;outline-offset:6px;border-radius:10px}.pin-nps-drag-over{outline:2px dashed #4de2b6!important;background:#20a98014!important}.pin-nps-drop-target:focus-visible{outline:2px solid #4de2b6}';doc.head.append(style);}
 const disponivel=z=>z&&!z.hidden&&aberto();
 function selecionar(z){if(!disponivel(z))return;destino=z;zonas.forEach(a=>a.classList.toggle('pin-nps-drop-target',a===z));}
 async function importar(files,z,colado=false){
  const ehGeral=z===geral;
  if(!podeReceber()){avisar('Aguarde a leitura ou finalize o lote atual antes de adicionar outra imagem.',ehGeral);return;}
  if(files.some(f=>!MIME.has(f.type))){avisar('Arraste ou cole apenas prints em PNG, JPG ou WebP.',ehGeral);return;}
  if(!files.length)return;
  if(files.length>12){avisar('Adicione até 12 imagens por vez.',ehGeral);return;}
  const imagens=colado?files.map(f=>criarArquivo(f,nomeImagemColadaNps(f))):files;
  try{await receber(imagens,ehGeral);}catch(e){avisar(e.message||'Não foi possível adicionar a imagem.',ehGeral);}
 }
 for(const z of zonas){let entradas=0;
  z.addEventListener('pointerdown',()=>selecionar(z));z.addEventListener('focusin',()=>selecionar(z));
  z.addEventListener('dragenter',e=>{if(!disponivel(z))return;e.preventDefault();entradas++;selecionar(z);z.classList.add('pin-nps-drag-over');});
  z.addEventListener('dragover',e=>{if(!disponivel(z))return;e.preventDefault();e.stopPropagation();if(e.dataTransfer)e.dataTransfer.dropEffect=podeReceber()?'copy':'none';});
  z.addEventListener('dragleave',()=>{entradas=Math.max(0,entradas-1);if(!entradas)z.classList.remove('pin-nps-drag-over');});
  z.addEventListener('drop',e=>{if(!disponivel(z))return;e.preventDefault();e.stopPropagation();entradas=0;z.classList.remove('pin-nps-drag-over');selecionar(z);void importar(imagensEntradaNps(e.dataTransfer),z);});
 }
 doc.addEventListener('paste',e=>{
  if(!aberto())return;
  const files=imagensEntradaNps(e.clipboardData);if(!files.length)return;
  const foco=zonas.find(z=>z.contains(doc.activeElement));const z=disponivel(foco)?foco:disponivel(destino)?destino:individual;
  if(!disponivel(z))return;
  e.preventDefault();selecionar(z);void importar(files,z,true);
 });
 return {selecionar};
}
