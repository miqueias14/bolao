# Bolão da Virada

Site privado de conferência dos jogos. Não registra valores, pagamentos, cotas ou divisão financeira.

## Atualização

1. Guarde uma cópia do banco atual. Execute todo o arquivo `banco/banco.sql` no SQL Editor do Supabase. Ele mantém cadastros e jogos, deixa uma eventual coluna antiga de valores intocada e retira os campos financeiros das funções públicas. A versão anterior do site não é compatível com as novas funções.
2. Publique a pasta `docs` completa no GitHub Pages, incluindo `ocr`. Mantenha a configuração do projeto em `docs/config.js` com a chave pública. Em banco novo, crie a conta principal antes de divulgar o endereço.
3. Em Resultado, o principal define concurso e data. O horário inicial é 31/12/2026 às 20h de Brasília, um padrão configurável que precisa ser conferido pelo organizador. O sistema usa UTC−03 na entrada. O banco bloqueia jogos e fotos no horário escolhido, ao encerrar manualmente ou ao registrar um resultado. Corrigir ou excluir o resultado não destrava a edição. Revise os bilhetes antes do encerramento.
4. Em Membros, use Exigir convite se quiser restringir novos cadastros. Renovar o link invalida o anterior. O convite é compartilhável e continua exigindo aprovação. Sem convite ativado o cadastro permanece aberto. A contagem considera todas as contas aprovadas, incluindo administradores.
5. No topo do site, abra Minha conta e gere um código de recuperação. Guarde em local seguro. Para usá-lo, abra Esqueci minha senha. Cada código funciona uma vez e a troca encerra as sessões anteriores. Se o participante não tiver o código, o administrador pode trocar a senha.

## Operação

- Importe uma linha de dezenas por jogo em CSV sem cabeçalho ou TXT. O JSON exportado também permite reimportar as dezenas. A leitura de imagem usa Tesseract no navegador e pode omitir ou confundir números. Compare com o original. Só Salvar jogos envia a lista.
- Em Resultado, os membros veem os números sorteados, se o bolão acertou e o valor do prêmio. O adm informa as dezenas e o prêmio de cada aposta ganhadora da sena, quina e quadra, ou usa Consultar Caixa para preencher. Os valores podem ser completados depois.
- "Ler bilhete ou prints" aceita várias imagens de uma vez, inclusive prints do carrinho do app da Caixa, pula jogos repetidos e deixa de fora os cortados na borda. A leitura é feita no próprio aparelho. Confira sempre a lista antes de salvar.
- Ao enviar comprovantes separadamente, cubra códigos e informações sensíveis. Informe os números dos jogos separados por vírgulas para associar a imagem. Fotos são visíveis aos aprovados.
- A consulta usa a API da Caixa na abertura de Resultado após o horário configurado ou ao tocar em Consultar Caixa. Sem número de concurso ela consulta o último. A data deve coincidir. Se o serviço estiver indisponível, houver bloqueio do navegador ou adiamento, confira na Caixa e digite manualmente. Um administrador publica o resultado. A tela de jogos consulta mudanças a cada 30 segundos quando visível e sem detalhes abertos.
- Imprimir / PDF abre a impressão do navegador. O CSV abre em planilhas. A cópia JSON da edição inclui jogos, fotos e resultado. Guarde em local privado. Não substitui o backup do Supabase. Para recuperar jogos, importe o JSON em edição aberta. As fotos e o resultado exigem reposição manual.
- O principal pode consultar o histórico, baixar arquivos de edições antigas e iniciar nova edição após registrar o resultado. Os participantes e o convite permanecem. A lista ativa começa vazia.
- Para instalar, use o menu do navegador em HTTPS. A aplicação precisa de internet para autenticar e consultar os dados.

## Desenvolvimento

Use Node 22 e Chrome. Execute `npm ci` e `npm test`. Defina CHROME se o executável estiver fora do caminho padrão. Os testes usam PostgreSQL local via PGlite e o navegador em largura de celular. Não acessam o banco publicado.

Ao mudar arquivos do site atualize as versões no HTML, nos imports e em sw.js. A fonte Archivo e as bibliotecas OCR têm licenças em docs/archivo-licenca.txt e docs/ocr. Para atualizar OCR, copie de node_modules os arquivos tesseract.js/dist/{tesseract.min.js,worker.min.js} e respectivas licenças, tesseract.js-core/tesseract-core-lstm.wasm.js, LICENSE e @tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz.
