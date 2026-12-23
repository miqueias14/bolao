// Nunca guarda respostas do banco, fotos ou consultas à Caixa.
const chave="bolao-15";
self.addEventListener("install",e=>e.waitUntil(caches.open(chave).then(c=>c.addAll(["./","./estilo.css?v=15","./app.js?v=15","./painel.js?v=15","./leitor.js?v=15","./dezenas.js?v=15","./archivo.woff2","./icone.svg"]))));
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET"||!e.request.url.startsWith(self.registration.scope))return;
  e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));
});