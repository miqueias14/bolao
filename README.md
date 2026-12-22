# Bolão da Virada

Site para o grupo ver os números jogados na Mega da Virada. Não tem pagamento nem aposta aqui.

- `docs/`: o site, publicado pelo GitHub Pages.
- A letra Archivo vem com a licença dela em `docs/archivo-licenca.txt`.
- `docs/config.js`: endereço do banco e chave pública do Supabase.
- `banco/banco.sql`: cria o banco no Supabase. Pode rodar de novo sem perder nada.
- `npm install && npm test`: roda os testes (precisa do Chrome).

A primeira conta criada no site vira o adm principal. As outras esperam aprovação. O principal pode tornar um membro adm; esse adm faz tudo, mas não vê nem altera o principal, e não nomeia outros.

Ao mudar algo em `docs/`, aumente o `?v=` no `index.html` e no começo do `app.js`, para os celulares não usarem a versão antiga guardada.
