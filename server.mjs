import express from "express";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";
import { TikTokLiveConnection, WebcastEvent, ControlEvent, RoomIdRouteConfig } from "tiktok-live-connector";

if (RoomIdRouteConfig) RoomIdRouteConfig.skipFetchRoomIdFromEulerRoute = true;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const PORT = process.env.PORT || 10000;
const USERNAME = (process.env.TIKTOK_USERNAME || "lucasarcanjo128").replace(/^@/, "");
const SIMULATE_ENABLED = process.env.ALLOW_SIMULATION !== "false";
const RETRY_MS = Number(process.env.TIKTOK_RETRY_MS || 60000);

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
let lastError = null;
const scores = new Map();
let recent = [];
let nextRoundTimer = null;
let retryTimer = null;

const normalize = value => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-zA-Z0-9]/g, "").toUpperCase();

function state() {
  const r = rounds[roundIndex];
  return {
    username: USERNAME,
    status: tiktokStatus,
    lastError,
    simulationEnabled: SIMULATE_ENABLED,
    round: roundIndex + 1,
    totalRounds: rounds.length,
    emoji: hintShown ? r.emoji : "❓",
    hint: hintShown ? r.hint : "Adivinhe a palavra! Envie seu palpite nos comentários da LIVE.",
    solved,
    scores: [...scores.entries()]
      .map(([name, points]) => ({ name, points }))
      .sort((a, b) => b.points - a.points)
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

function handleChat(nickname, comment) {
  const cleanName = String(nickname || "espectador").trim() || "espectador";
  const text = String(comment || "");
  logEvent(`${cleanName}: ${text}`);
  if (solved || normalize(text) !== normalize(rounds[roundIndex].answer)) return;

  solved = true;
  scores.set(cleanName, (scores.get(cleanName) || 0) + 100);
  logEvent(`🏆 ${cleanName} acertou primeiro! +100 pontos`);
  broadcast();
  if (nextRoundTimer) clearTimeout(nextRoundTimer);
  nextRoundTimer = setTimeout(nextRound, 8000);
}

function handleGift(nickname, giftName = "presente") {
  const cleanName = String(nickname || "espectador").trim() || "espectador";
  hintShown = true;
  logEvent(`🎁 Presente (${giftName}) de ${cleanName}: dica revelada`);
}

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (_req, res) => {
  res.json({ ok: true, tiktokStatus, username: USERNAME, lastError });
});

app.post("/api/sim/chat", (req, res) => {
  if (!SIMULATE_ENABLED) return res.status(403).json({ ok: false, error: "Simulação desativada" });
  const { nickname, comment } = req.body || {};
  handleChat(nickname, comment);
  res.json({ ok: true, state: state() });
});

app.post("/api/sim/gift", (req, res) => {
  if (!SIMULATE_ENABLED) return res.status(403).json({ ok: false, error: "Simulação desativada" });
  const { nickname, giftName } = req.body || {};
  handleGift(nickname, giftName);
  res.json({ ok: true, state: state() });
});

app.post("/api/sim/next-round", (_req, res) => {
  if (!SIMULATE_ENABLED) return res.status(403).json({ ok: false, error: "Simulação desativada" });
  if (nextRoundTimer) clearTimeout(nextRoundTimer);
  nextRound();
  res.json({ ok: true, state: state() });
});

wss.on("connection", ws => {
  ws.send(JSON.stringify({ type: "state", data: state() }));
  ws.on("message", raw => {
    if (raw.toString() === "ping") ws.send("pong");
  });
});

function createTikTokClient(username) {
  try {
    return new TikTokLiveConnection(username, {
      enableEulerStream: false,
      disableEulerFallback: true
    });
  } catch {
    return new TikTokLiveConnection(username);
  }
}

const client = createTikTokClient(USERNAME);

client.on(WebcastEvent.CHAT, event => {
  const nickname = event.user?.displayId || event.user?.nickname || "espectador";
  handleChat(nickname, event.content || "");
});

client.on(WebcastEvent.GIFT, event => {
  const nickname = event.user?.displayId || "espectador";
  handleGift(nickname, event.giftName || "presente");
});

client.on(ControlEvent.ERROR, ({ info, exception }) => {
  const msg = info || exception?.message || "verifique se a LIVE está ativa";
  lastError = msg;
  tiktokStatus = `Erro na conexão: ${msg}`;
  broadcast();
});

async function startTikTok() {
  if (retryTimer) clearTimeout(retryTimer);
  try {
    tiktokStatus = `Conectando a @${USERNAME}...`;
    broadcast();
    await client.connect();
    lastError = null;
    tiktokStatus = `Conectado à LIVE de @${USERNAME}`;
    broadcast();
  } catch (error) {
    const msg = error?.message || "a conta pode não estar ao vivo";
    lastError = msg;
    tiktokStatus = `Modo simulação disponível — TikTok indisponível: ${msg}`;
    broadcast();
    console.error("[TikTok]", msg);
    retryTimer = setTimeout(startTikTok, RETRY_MS);
  }
}

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Adivinha LIVE rodando na porta ${PORT}`);
  startTikTok();
});
