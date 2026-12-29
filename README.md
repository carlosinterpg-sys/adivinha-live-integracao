# Adivinha LIVE — integração de teste

Projeto Node.js para receber comentários e presentes de uma LIVE pública do TikTok e atualizar um jogo via WebSocket.

## Configuração no Render

1. Crie um repositório **privado** no GitHub e envie todos os arquivos desta pasta.
2. No Render, crie um **New > Web Service** e conecte o repositório.
3. Use:
   - Runtime: Node
   - Build command: `npm install`
   - Start command: `npm start`
   - Instance: Free para teste
4. Em Environment, adicione:
   - `TIKTOK_USERNAME` = `lucasarcanjo128`
5. Faça o deploy. Abra a URL `onrender.com` gerada pelo Render.

## Como testar

- A conta precisa estar transmitindo uma LIVE pública.
- Abra o endereço do Render em outro navegador/dispositivo ou em uma aba separada.
- A página mostra o estado da conexão, comentários recentes e ranking.
- Comente a resposta correta na LIVE: o primeiro comentário correto da rodada recebe 100 pontos.
- O recebimento de um presente revela a dica.

## Limitações

- O conector `tiktok-live-connector` é comunitário e não oficial. O TikTok pode mudar o protocolo, limitar conexões ou deixar eventos indisponíveis.
- Não exige senha nem cookie do TikTok para salas públicas, segundo a documentação do projeto.
- O plano gratuito do Render é apenas para teste: pode reiniciar ou dormir por inatividade. Para uso contínuo em lives, pode ser necessário um serviço pago.
- Pontuação e rodada ficam na memória do processo e reiniciam quando o serviço reinicia.
- Esta é uma primeira versão técnica: não inclui autenticação administrativa, persistência de ranking, moderação ou configuração visual avançada.
