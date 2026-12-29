import express from "express";
import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from "tiktok-live-connector";

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const PORT = process.env.PORT || 10000;
const USERNAME = (process.env.TIKTOK_USERNAME || "lucasarcanjo128").replace(/^@/, "");

const rounds = [
  { answer: "FUTEBOL", emoji: "⚽", hint: "Esporte jogado com os pés, 11 contra 11." },
  { answer: "PRAIA", emoji: "🏖️", hint: "Lugar de areia, mar e ondas." },
  { answer: "CELULAR", emoji: "📱", hint: "Aparelho usado para ligar, filmar e acessar a internet." },
  { answer: "AVIAO", emoji: "✈️", hint: "Meio de transporte que voa." },
  { answer: "GIRASSOL", emoji: "🌻", hint: "Flor grande que acompanha a luz do sol." }
];

let roundIndex = 0;
let hintShown = false;
let solved = false;
let tiktokStatus = "Aguardando conexão com a LIVE";
let scores = new Map();
let recent = [];
let nextRoundTimer = null;

const normalize = value => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-zA-Z0-9]/g, "").toUpperCase();

function state() {
  const r = rounds[roundIndex];
  return {
    username: USERNAME,
    status: tiktokStatus,
    round: roundIndex + 1,
    totalRounds: rounds.length,
    emoji: hintShown ? r.emoji : "❓",
    hint: hintShown ? r.hint : "Adivinhe a palavra! Envie seu palpite nos comentários da LIVE.",
    solved,
    scores: [...scores.entries()]
      .map(([name, points]) => ({ name, points }))
      .sort((a,b) => b.points - a.points)
      .slice(0, 10),
    recent: recent.slice(-6).reverse()
  };
}
function broadcast() {
  const message = JSON.stringify({ type: "state", data: state() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) client.send(message);
  }
}
function logEvent(message) {
  recent.push(message);
  if (recent.length > 12) recent.shift();
  broadcast();
}
function nextRound() {
  roundIndex = (roundIndex + 1) % rounds.length;
  hintShown = false;
  solved = false;
  nextRoundTimer = null;
  broadcast();
}

app.use(express.static("public"));
app.get("/health", (_req, res) => res.json({ ok: true, tiktokStatus, username: USERNAME }));
wss.on("connection", ws => {
  ws.send(JSON.stringify({ type: "state", data: state() }));
  ws.on("message", raw => {
    // Heartbeat do navegador: mantém a sessão de teste ativa.
    if (raw.toString() === "ping") ws.send("pong");
  });
});

const client = new TikTokLiveConnection(USERNAME);
client.on(WebcastEvent.CHAT, event => {
  const nickname = event.user?.displayId || event.user?.nickname || "espectador";
  const comment = event.content || "";
  logEvent(`${nickname}: ${comment}`);
  if (solved || normalize(comment) !== normalize(rounds[roundIndex].answer)) return;

  solved = true;
  scores.set(nickname, (scores.get(nickname) || 0) + 100);
  logEvent(`🏆 ${nickname} acertou primeiro! +100 pontos`);
  broadcast();
  if (nextRoundTimer) clearTimeout(nextRoundTimer);
  nextRoundTimer = setTimeout(nextRound, 8000);
});
client.on(WebcastEvent.GIFT, event => {
  const nickname = event.user?.displayId || "espectador";
  hintShown = true;
  logEvent(`🎁 Presente recebido de ${nickname}: dica revelada`);
});
client.on(ControlEvent.ERROR, ({ info, exception }) => {
  tiktokStatus = `Erro na conexão: ${info || exception?.message || "verifique se a LIVE está ativa"}`;
  broadcast();
});

async function startTikTok() {
  try {
    tiktokStatus = `Conectando a @${USERNAME}...`;
    broadcast();
    await client.connect();
    tiktokStatus = `Conectado à LIVE de @${USERNAME}`;
    broadcast();
  } catch (error) {
    tiktokStatus = `Não conectou: ${error?.message || "a conta pode não estar ao vivo"}`;
    broadcast();
    console.error(error);
    setTimeout(startTikTok, 30000);
  }
}

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Adivinha LIVE rodando na porta ${PORT}`);
  startTikTok();
});
