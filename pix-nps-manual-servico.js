import {percentualNpsImportacao} from './pix-importacao-nps-core.js?v=20261204-npsocr28';
import {chaveNpsUnidade} from './pix-nps-unidade-core.js?v=20261204-noturno26';
import {validarEvidenciaNpsManualPix} from './pix-nps-manual-core.js?v=20261204-npsmanual29';
export function criarNpsGeralManualPix({supabase,filiais,bloqueado,atualizar}){
 let ocupado=false;
 const validar=c=>{if(!filiais().includes(c.filial)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(c.competencia)||c.competencia<'2026-11')throw Error('Escolha competência e filial válidas.');};
 async function consultar(c){validar(c);const {data,error}=await supabase.from('campanhas_configuracoes').select('id,dados,updated_at').eq('id',chaveNpsUnidade(c.filial,c.competencia));if(error)throw error;return data?.[0]||null;}
 async function salvar(c,file){if(ocupado)throw Error('O NPS está sendo salvo.');if(bloqueado())throw Error('Os lançamentos estão bloqueados pelo diretor.');validar(c);if(Number(c.semana)!==4)throw Error('O NPS geral é lançado somente na Semana 4.');const meta=percentualNpsImportacao(c.meta),realizado=percentualNpsImportacao(c.realizado);if(meta===null||realizado===null)throw Error('Informe meta e realizado entre -100 e 100.');validarEvidenciaNpsManualPix(file);ocupado=true;
 try{const anterior=await consultar(c);if(!!anterior!==!!c.existia||anterior&&anterior.updated_at!==c.versao)throw Error('O NPS foi alterado por outra pessoa. Selecione a filial novamente para conferir.');if(anterior&&c.senha!=='123321')throw Error('Informe a senha administrativa para alterar o NPS geral salvo.');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join(''),ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';const bucket=supabase.storage.from('evidencias-produtivos'),caminho=`pix-nps-geral-v1/${hash}.${ext}`;
 const {error:uploadError}=await bucket.upload(caminho,file,{contentType:file.type,upsert:false});if(uploadError&&!['409','Duplicate'].includes(String(uploadError.statusCode))&&!/already exists|duplicate/i.test(uploadError.message||''))throw uploadError;
 if(bloqueado())throw Error('Os lançamentos foram bloqueados. O NPS não foi alterado.');
 const id=chaveNpsUnidade(c.filial,c.competencia),payload={id,updated_at:new Date().toISOString(),dados:{...(anterior?.dados||{}),tipo:'pix_nps_filial',competencia:c.competencia,semana:4,filial:c.filial,meta,realizado,evidenciaNps:{caminho,nome:file.name,url:bucket.getPublicUrl(caminho).data.publicUrl}}};
 let q=anterior?supabase.from('campanhas_configuracoes').update(payload).eq('id',id):supabase.from('campanhas_configuracoes').insert(payload);if(anterior)q=c.versao?q.eq('updated_at',c.versao):q.is('updated_at',null);const {data,error}=await q.select('id');if(error)throw error;if(!data?.length)throw Error('O NPS foi alterado por outra pessoa. Confira antes de tentar novamente.');let aviso='';try{await atualizar();}catch{aviso='NPS e evidência salvos. Recarregue a página para atualizar a apuração.';}return{salvo:true,aviso};
 }finally{ocupado=false;}}
 return{consultar,salvar};
}
