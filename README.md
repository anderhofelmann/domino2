# Dominó2

Simulador de **dominó em dupla** para treinar, no navegador (celular em paisagem, tablet e computador). Cada jogador só vê as próprias peças e deduz o resto pelas jogadas e passes, como numa mesa de verdade.

## Regras
- 28 peças (duplo-seis), 4 jogadores em duas duplas, 7 peças cada. Sentido anti-horário.
- Na 1ª rodada abre quem tem a maior carroça; depois abre sempre o jogador imediatamente à direita.
- Pontuação só pela **soma das peças**, sem multiplicadores: quem bate ganha a soma das mãos adversárias; em jogo trancado vence a dupla com menos pontos (empate: perde quem fechou).
- A partida vai até **100 pontos**; depois começa outra.

## Recursos
- **IA com informação oculta** (`js/ai.js`): cada assento recebe só a própria mão e o registro público; amostra mãos possíveis coerentes com os passes e simula o resto da rodada (determinização + rollouts), com cálculo exato no final. Quatro níveis.
- **Raciocínio de dupla**: papéis *mão* (menos peças) e *pé* (parceiro), e postura agressiva quando os adversários estão à frente.
- **Treinador** ligável/desligável (modo prova): melhores jogadas com o motivo, painel de deduções e revisão de cada rodada.
- **Conversa dos NPCs** (`js/chat.js`): comentários sobre fatos públicos da mesa, sem dar dicas.
- **Caderno de aprendizado** e **sugestões "discordo do treinador"** (só para o administrador).
- Tema escuro, paisagem primeiro, contas (nome, e-mail, senha), partida salva e ranking de precisão sem ajuda.

## Atualizar na hospedagem
Abra `https://seu-site/domino2/atualizador.php` e clique em **Atualizar agora**. Ele baixa a versão mais recente deste repositório no GitHub e substitui os arquivos do jogo, sem substituir nada na pasta `data/` (nela só cria o que falta, como a proteção `data/.htaccess`) (contas, partidas, sessões, ranking, caderno de aprendizado e `config.json`), e só cria o `.htaccess` da raiz se ele ainda não existir. Nada é apagado; o registro fica em `data/atualizador.log`. Precisa da extensão `zip` do PHP (normalmente já ativa).

## Estrutura
- `js/core.js` regras · `js/ai.js` IA · `js/worker.js` IA em Web Worker · `js/chat.js` falas · `js/app.js` interface
- `api/` PHP (sessão, CSRF, dados em arquivos JSON por jogador)
- `aprendizado.html` caderno dos NPCs e moderação (restrito)
- `tools/torneio.html` torneio automático entre versões da IA

## Como rodar
Requer PHP 8+:

```bash
php -S localhost:8097
```

Abra http://localhost:8097/ e crie uma conta. A pasta `data/` precisa ser gravável.

### Administrador
Para acessar `aprendizado.html`, crie `data/config.json` (não versionado):

```json
{"admin_email": "seu-email@exemplo.com"}
```

## Torneio de IAs
Abra `/tools/torneio.html?n=300`. Em testes com milhares de rodadas, a IA em dupla vence a versão "cada um por si" e as de nível mais baixo; os pesos de mão/pé não mudam a força medida.

## Licença
MIT
