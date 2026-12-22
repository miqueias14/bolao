// Nunca guarda respostas do banco, fotos ou consultas à Caixa.
const chave="bolao-11";
self.addEventListener("install",e=>e.waitUntil(caches.open(chave).then(c=>c.addAll(["./","./estilo.css?v=11","./app.js?v=11","./painel.js?v=11","./leitor.js?v=11","./dezenas.js?v=11","./archivo.woff2","./icone.svg"]))));
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET"||!e.request.url.startsWith(self.registration.scope))return;
  e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));
});