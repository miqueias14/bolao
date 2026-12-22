// Nunca guarda respostas do banco, fotos ou consultas à Caixa.
const chave="bolao-13";
self.addEventListener("install",e=>e.waitUntil(caches.open(chave).then(c=>c.addAll(["./","./estilo.css?v=13","./app.js?v=13","./painel.js?v=13","./leitor.js?v=13","./dezenas.js?v=13","./archivo.woff2","./icone.svg"]))));
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET"||!e.request.url.startsWith(self.registration.scope))return;
  e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));
});