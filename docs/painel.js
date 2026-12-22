import { lerDezenas } from "./dezenas.js?v=10";
const zona = "America/Sao_Paulo";
export function dataBR(data) {
  return new Date(data).toLocaleString("pt-BR", {timeZone:zona,dateStyle:"short",timeStyle:"short"});
}
export function relogio(data) {
  let n = Math.ceil((Date.parse(data)-Date.now())/1000);
  if (n<=0) return "Aguardando resultado";
  const tempo = [3600,60,1].map((d,i)=>String(Math.floor(n/d)%(i?60:24)).padStart(2,"0"));
  return Math.floor(n/86400)+"d "+tempo.join(":");
}
function combinar(n,k) {
  if(k<0 || k>n) return 0;
  let r=1;
  for(let i=1;i<=k;i++) r=r*(n-i+1)/i;
  return r;
}
export function faixas(jogos,resultado) {
  return [6,5,4].map(k=>jogos.reduce((s,j)=>{
    const a=j.dezenas.filter(n=>resultado.includes(n)).length;
    return s+combinar(a,k)*combinar(j.dezenas.length-a,6-k);
  },0));
}
export async function consultar(edicao) {
  const r=await fetch("https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/"+(edicao.concurso||""),{signal:AbortSignal.timeout(12000)});
  if(!r.ok) throw Error();
  const d=await r.json();
  const {dezenas}=lerDezenas(d.listaDezenas,6,6);
  if(!dezenas || d.dataApuracao!==dataBR(edicao.data).slice(0,10) || (edicao.concurso && d.numero!==edicao.concurso)) throw Error();
  return dezenas;
}
export function baixar(nome,dados,tipo="application/json") {
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([dados],{type:tipo}));
  a.download=nome;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export function csv(jogos) {
  baixar("jogos.csv","\ufeff"+jogos.map(j=>j.dezenas.join(";")).join("\r\n"),"text/csv;charset=utf-8");
}
export async function lerFoto(file) {
  if (!window.Tesseract) await new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="./ocr/tesseract.min.js";
    script.onload=resolve;
    script.onerror=reject;
    document.head.append(script);
  });
  const base=new URL("./ocr/",location.href).href;
  const worker=await Tesseract.createWorker("eng",1,{
    workerPath:base+"worker.min.js",corePath:base+"tesseract-core-lstm.wasm.js",
    langPath:base,workerBlobURL:false,cacheMethod:"none"
  });
  try {
    await worker.setParameters({tessedit_pageseg_mode:"6"});
    const bitmap=await createImageBitmap(file);
    const escala=Math.min(2200/Math.max(bitmap.width,bitmap.height),0.8);
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(bitmap.width*escala));
    canvas.height=Math.max(1,Math.round(bitmap.height*escala));
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="white";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.imageSmoothingQuality="high";
    ctx.filter="grayscale(1) contrast(130%)";
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    bitmap.close();
    const {data}=await worker.recognize(canvas);
    return data.text.split("\n").filter(l=>(l.match(/\d+/g)||[]).length>=6).join("\n");
  } finally { await worker.terminate(); }
}
