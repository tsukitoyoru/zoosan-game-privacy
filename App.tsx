import React, { useState, useRef, useEffect } from 'react';
import { Animated } from 'react-native';
import { Asset } from 'expo-asset';
import * as SplashScreen from 'expo-splash-screen';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import MobileAds, { BannerAd, BannerAdSize, InterstitialAd, AdEventType } from 'react-native-google-mobile-ads';
import { initConnection, fetchProducts, requestPurchase, purchaseUpdatedListener, finishTransaction, getAvailablePurchases } from 'react-native-iap';
import AsyncStorage from '@react-native-async-storage/async-storage';

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 0 });

const IMG1 = require('./assets/elephant1.png');
const IMG2 = require('./assets/elephant2.png');
const IMG1_SPLASH = require('./assets/elephant1_splash.png');
const IMAGES = [IMG1, IMG2];


// TODO: リリース時に本番IDに戻す
// const BANNER_ID = 'ca-app-pub-6677500513644811/8915839743';
// const INTERSTITIAL_ID = 'ca-app-pub-6677500513644811/1508123014';
const BANNER_ID = 'ca-app-pub-3940256099942544/6300978111';
const INTERSTITIAL_ID = 'ca-app-pub-3940256099942544/1033173712';
const REMOVE_ADS_SKU = 'remove_ads';
const AD_FREE_KEY = '@zoosan_ad_free';
const PRIVACY_POLICY_URL = 'https://tsukitoyoru.github.io/zoosan-game-privacy/privacy-policy.html';

// ─── Game logic ───────────────────────────────────────────────────────────────

const DIRS: [number, number][] = [
  [-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1],
];

const WT: Record<number, number[][]> = {
  4: [
    [100,-20,-20,100],
    [-20,-30,-30,-20],
    [-20,-30,-30,-20],
    [100,-20,-20,100],
  ],
  6: [
    [100,-20,10,10,-20,100],
    [-20,-30, 1, 1,-30,-20],
    [ 10,  1, 5, 5,  1, 10],
    [ 10,  1, 5, 5,  1, 10],
    [-20,-30, 1, 1,-30,-20],
    [100,-20,10,10,-20,100],
  ],
  8: [
    [100,-20,10, 5, 5,10,-20,100],
    [-20,-30, 1, 1, 1, 1,-30,-20],
    [ 10,  1, 5, 2, 2, 5,  1, 10],
    [  5,  1, 2, 0, 0, 2,  1,  5],
    [  5,  1, 2, 0, 0, 2,  1,  5],
    [ 10,  1, 5, 2, 2, 5,  1, 10],
    [-20,-30, 1, 1, 1, 1,-30,-20],
    [100,-20,10, 5, 5,10,-20,100],
  ],
};

type Board = number[][];
type BMap = Map<string, number>;

function getFlips(b: Board, player: number, r: number, c: number, N: number): [number, number][] {
  if (b[r][c] !== 0) return [];
  const opp = 3 - player;
  const result: [number, number][] = [];
  for (const [dr, dc] of DIRS) {
    let nr = r + dr, nc = c + dc;
    const line: [number, number][] = [];
    while (nr >= 0 && nr < N && nc >= 0 && nc < N && b[nr][nc] === opp) {
      line.push([nr, nc]); nr += dr; nc += dc;
    }
    if (line.length && nr >= 0 && nr < N && nc >= 0 && nc < N && b[nr][nc] === player)
      result.push(...line);
  }
  return result;
}

function getMoves(b: Board, player: number, N: number): [number, number][] {
  const out: [number, number][] = [];
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++)
      if (getFlips(b, player, r, c, N).length) out.push([r, c]);
  return out;
}

function applyMove(b: Board, player: number, r: number, c: number, N: number): Board {
  const nb = b.map(row => [...row]);
  getFlips(nb, player, r, c, N).forEach(([fr, fc]) => (nb[fr][fc] = player));
  nb[r][c] = player;
  return nb;
}

function calcScore(b: Board, bmap: BMap, N: number): [number, number] {
  let p1 = 0, p2 = 0;
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      const v = b[r][c];
      const pts = bmap.get(`${r},${c}`) ?? 1;
      if (v === 1) p1 += pts;
      else if (v === 2) p2 += pts;
    }
  return [p1, p2];
}

const SQUARE_MULT: Record<number, number> = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8 };
const SQUARE_ROWS: Record<number, string[]> = {
  4: ['2ます×2ますのぞう→2ばい', '3ます×3ますのぞう→3ばい', '4ます×4ますのぞう→4ばい'],
  6: ['2ます×2ますのぞう→2ばい', '3ます×3ますのぞう→3ばい', '4ます×4ますのぞう→4ばい', '5ます×5ますのぞう→5ばい', '6ます×6ますのぞう→6ばい'],
  8: ['2ます×2ますのぞう→2ばい', '3ます×3ますのぞう→3ばい', '4ます×4ますのぞう→4ばい', '5ます×5ますのぞう→5ばい', '6ます×6ますのぞう→6ばい', '7ます×7ますのぞう→7ばい', '8ます×8ますのぞう→8ばい'],
};

function calcScoreSquare(b: Board, N: number): [number, number] {
  const merges = findMerges(b, N);
  const cellMult = new Map<string, number>();
  for (const { r, c, size } of merges) {
    const mult = SQUARE_MULT[size] ?? size;
    for (let dr = 0; dr < size; dr++)
      for (let dc = 0; dc < size; dc++)
        cellMult.set(`${r+dr},${c+dc}`, mult);
  }
  let p1 = 0, p2 = 0;
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      const v = b[r][c];
      const pts = cellMult.get(`${r},${c}`) ?? 1;
      if (v === 1) p1 += pts;
      else if (v === 2) p2 += pts;
    }
  return [p1, p2];
}

function getScore(b: Board, bmap: BMap, n: number, sm: string): [number, number] {
  if (sm === 'square') return calcScoreSquare(b, n);
  return calcScore(b, bmap, n);
}

function evalBoard(b: Board, N: number): number {
  const wt = WT[N];
  let s = 0;
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      if (b[r][c] === 2) s += wt[r][c];
      else if (b[r][c] === 1) s -= wt[r][c];
    }
  return s;
}

function minimax(b: Board, depth: number, alpha: number, beta: number, max: boolean, N: number): number {
  const player = max ? 2 : 1;
  const moves = getMoves(b, player, N);
  if (!depth) return evalBoard(b, N);
  if (!moves.length) {
    if (!getMoves(b, 3 - player, N).length) return evalBoard(b, N);
    return minimax(b, depth - 1, alpha, beta, !max, N);
  }
  if (max) {
    let val = -Infinity;
    for (const [r, c] of moves) {
      val = Math.max(val, minimax(applyMove(b, 2, r, c, N), depth - 1, alpha, beta, false, N));
      alpha = Math.max(alpha, val);
      if (beta <= alpha) break;
    }
    return val;
  } else {
    let val = Infinity;
    for (const [r, c] of moves) {
      val = Math.min(val, minimax(applyMove(b, 1, r, c, N), depth - 1, alpha, beta, true, N));
      beta = Math.min(beta, val);
      if (beta <= alpha) break;
    }
    return val;
  }
}

function cpuPick(b: Board, cpuP: number, level: number, N: number): [number, number] | null {
  const moves = getMoves(b, cpuP, N);
  if (!moves.length) return null;
  if (level === 1) return moves[Math.floor(Math.random() * moves.length)];
  if (level === 2) {
    const wt = WT[N];
    return moves.reduce<{ m: [number, number]; s: number }>(
      (best, m) => {
        const s = wt[m[0]][m[1]] + getFlips(b, cpuP, m[0], m[1], N).length;
        return s > best.s ? { m, s } : best;
      },
      { m: moves[0], s: -Infinity },
    ).m;
  }
  const depth = N === 8 ? 3 : N === 4 ? 7 : 5;
  const isMax = cpuP === 2;
  let best: [number, number] | null = null, bestVal = isMax ? -Infinity : Infinity;
  for (const [r, c] of moves) {
    const val = minimax(applyMove(b, cpuP, r, c, N), depth, -Infinity, Infinity, !isMax, N);
    if (isMax ? val > bestVal : val < bestVal) { bestVal = val; best = [r, c]; }
  }
  return best;
}

function newBoard(N: number): Board {
  const b = Array.from({ length: N }, () => Array<number>(N).fill(0));
  const m = N / 2 - 1;
  b[m][m] = 1; b[m+1][m+1] = 1; b[m][m+1] = 2; b[m+1][m] = 2;
  return b;
}

function newBonus(N: number): BMap {
  const map = new Map<string, number>();
  const m = N / 2 - 1;
  const skip = new Set([`${m},${m}`, `${m+1},${m+1}`, `${m},${m+1}`, `${m+1},${m}`]);
  const cands: string[] = [];
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++)
      if (!skip.has(`${r},${c}`)) cands.push(`${r},${c}`);
  for (let i = cands.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cands[i], cands[j]] = [cands[j], cands[i]];
  }
  const total = N * N;
  const c2 = Math.round(total * 0.12);
  const c3 = Math.round(total * 0.06);
  let i = 0;
  cands.slice(i, i + c2).forEach(k => map.set(k, 2)); i += c2;
  cands.slice(i, i + c3).forEach(k => map.set(k, 3)); i += c3;
  cands.slice(i, i + 1).forEach(k => map.set(k, 5));
  return map;
}

function findMerges(b: Board, N: number): { r: number; c: number; size: number; player: number }[] {
  const used = Array.from({ length: N }, () => Array(N).fill(false));
  const result: { r: number; c: number; size: number; player: number }[] = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (used[r][c]) continue;
      const p = b[r][c];
      if (!p) continue;
      let maxSize = 1;
      for (let sz = 2; r + sz <= N && c + sz <= N; sz++) {
        let ok = true;
        for (let dr = 0; dr < sz && ok; dr++)
          for (let dc = 0; dc < sz && ok; dc++)
            if (b[r+dr][c+dc] !== p || used[r+dr][c+dc]) ok = false;
        if (ok) maxSize = sz; else break;
      }
      if (maxSize >= 2) {
        result.push({ r, c, size: maxSize, player: p });
        for (let dr = 0; dr < maxSize; dr++)
          for (let dc = 0; dc < maxSize; dc++)
            used[r+dr][c+dc] = true;
      }
    }
  }
  return result;
}

// ─── Layout ──────────────────────────────────────────────────────────────────

const { width: SW } = Dimensions.get('window');
const PHYS_BOARD = Math.min(360, SW - 24);
const BONUS_BG: Record<number, string> = { 2: '#fff3cc', 3: '#ffe0b2', 5: '#fce4ec' };

function PickerRow<T>({
  label, items, value, onChange, disabled,
}: {
  label: string;
  items: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const idx = items.findIndex(i => i.value === value);
  const prev = () => onChange(items[(idx - 1 + items.length) % items.length].value);
  const next = () => onChange(items[(idx + 1) % items.length].value);
  return (
    <View style={pk.row}>
      <Text style={[pk.label, disabled && pk.labelOff]}>{label}</Text>
      <View style={[pk.ctrl, disabled && pk.ctrlOff]}>
        <TouchableOpacity onPress={prev} disabled={disabled} style={pk.arrow}>
          <Text style={[pk.arrowTxt, disabled && pk.arrowOff]}>◀</Text>
        </TouchableOpacity>
        <Text style={[pk.val, disabled && pk.valOff]}>{items[idx]?.label ?? ''}</Text>
        <TouchableOpacity onPress={next} disabled={disabled} style={pk.arrow}>
          <Text style={[pk.arrowTxt, disabled && pk.arrowOff]}>▶</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const pk = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  label: { fontSize: 14, color: '#444', flex: 1 },
  labelOff: { color: '#bbb' },
  ctrl: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ctrlOff: { opacity: 0.4 },
  arrow: { padding: 4 },
  arrowTxt: { fontSize: 13, color: '#888' },
  arrowOff: { color: '#ccc' },
  val: { fontSize: 14, fontWeight: 'bold', color: '#333', minWidth: 110, textAlign: 'center' },
  valOff: { color: '#bbb' },
});

function getCellSize(N: number) {
  // overhead = border(2+2) + padding(1+1) + (N-1)gaps
  return Math.floor((PHYS_BOARD - 4 - 2 - (N - 1)) / N);
}

// ─── Component ───────────────────────────────────────────────────────────────

const T0 = Date.now();
const ts = () => `+${Date.now() - T0}ms`;

export default function App() {
  console.log(`[SPLASH] App render ${ts()}`);
  const [showSplash, setShowSplash] = useState(true);
  const splashOpacity = useRef(new Animated.Value(1)).current;
  const splashStarted = useRef(false);

  useEffect(() => {
    (async () => {
      await Asset.loadAsync(IMG1_SPLASH);
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      // JSのフェード完了後にネイティブスプラッシュを消す（ズームアニメーションを隠すため）
      setTimeout(() => {
        Animated.timing(splashOpacity, {
          toValue: 0,
          duration: 1500,
          useNativeDriver: true,
        }).start(() => {
          setShowSplash(false);
          SplashScreen.hideAsync();
        });
      }, 2000);
    })();
  }, []);

  // メニュー設定
  const [vsMode, setVsMode] = useState<'two' | 'cpu'>('cpu');
  const [difficulty, setDifficulty] = useState(1);
  const [playerOrder, setPlayerOrder] = useState<'first' | 'second' | 'random'>('first');
  const [gridSize, setGridSize] = useState<4 | 6 | 8>(4);
  const [gameMode, setGameMode] = useState<'normal' | 'bonus' | 'square'>('normal');

  // ゲーム状態
  const [inGame, setInGame] = useState(false);
  const [board, setBoard] = useState<Board>(newBoard(6));
  const [bonus, setBonus] = useState<BMap>(new Map());
  const [N, setN] = useState(6);
  const [cur, setCur] = useState(2);
  const [mode, setMode] = useState(2);
  const [level, setLevel] = useState(1);
  const [scoringMode, setScoringMode] = useState<'normal' | 'bonus' | 'square'>('normal');
  const [humanPlayer, setHumanPlayer] = useState<1 | 2>(1);
  const [over, setOver] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [skipMsg, setSkipMsg] = useState('');
  const [skipPlayer, setSkipPlayer] = useState<1 | 2 | null>(null);
  const [result, setResult] = useState('');
  const [resultPlayer, setResultPlayer] = useState<1 | 2 | null>(null);

  const [adFree, setAdFree] = useState(false);
  const [iapPrice, setIapPrice] = useState('250円');
  const [purchasing, setPurchasing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const interstitialRef = useRef<InterstitialAd | null>(null);
  const interstitialLoaded = useRef(false);
  const gameCount = useRef(0);
  const pendingStartAfterAd = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(AD_FREE_KEY).then(v => {
      console.log(`[SPLASH] AsyncStorage done ${ts()} val=${v}`);
      if (v === 'true') setAdFree(true);
    });

    MobileAds().initialize().then(() => {
      console.log(`[SPLASH] MobileAds init done ${ts()}`);
      loadInterstitial();
    });

    initConnection().then(async () => {
      console.log(`[SPLASH] initConnection done ${ts()}`);
      try {
        const prods = await fetchProducts({ skus: [REMOVE_ADS_SKU] });
        console.log(`[SPLASH] fetchProducts done ${ts()}`);
        if (prods && prods.length) setIapPrice((prods[0] as any).localizedPrice ?? '250円');
        const purchases = await getAvailablePurchases();
        console.log(`[SPLASH] getAvailablePurchases done ${ts()}`);
        if (purchases.some(p => p.productId === REMOVE_ADS_SKU)) {
          await AsyncStorage.setItem(AD_FREE_KEY, 'true');
          setAdFree(true);
        }
      } catch (e) { console.log(`[SPLASH] IAP error ${ts()} ${e}`); }
    }).catch((e) => { console.log(`[SPLASH] initConnection error ${ts()} ${e}`); });

    const sub = purchaseUpdatedListener(async (purchase) => {
      if (purchase.transactionId) {
        await finishTransaction({ purchase, isConsumable: false });
        await AsyncStorage.setItem(AD_FREE_KEY, 'true');
        setAdFree(true);
        Alert.alert('', 'こうこくをけしました！');
      }
      setPurchasing(false);
    });

    return () => { sub.remove(); };
  }, []);

  function loadInterstitial() {
    const ad = InterstitialAd.createForAdRequest(INTERSTITIAL_ID);
    ad.addAdEventListener(AdEventType.LOADED, () => { interstitialLoaded.current = true; });
    ad.addAdEventListener(AdEventType.ERROR, () => { interstitialLoaded.current = false; });
    ad.addAdEventListener(AdEventType.CLOSED, () => {
      interstitialLoaded.current = false;
      loadInterstitial();
      if (pendingStartAfterAd.current) {
        pendingStartAfterAd.current = false;
        startGame();
      }
    });
    ad.load();
    interstitialRef.current = ad;
  }

  function handleMoichido() {
    if (!adFree && gameCount.current > 0 && gameCount.current % 2 === 0 && interstitialLoaded.current && interstitialRef.current) {
      pendingStartAfterAd.current = true;
      interstitialRef.current.show();
    } else {
      startGame();
    }
  }

  async function purchaseAdFree() {
    if (purchasing) return;
    setPurchasing(true);
    try {
      await requestPurchase({ request: { google: { skus: [REMOVE_ADS_SKU] } }, type: 'in-app' });
    } catch {
      setPurchasing(false);
    }
  }

  async function restorePurchases() {
    if (restoring) return;
    setRestoring(true);
    try {
      const purchases = await getAvailablePurchases();
      if (purchases.some(p => p.productId === REMOVE_ADS_SKU)) {
        await AsyncStorage.setItem(AD_FREE_KEY, 'true');
        setAdFree(true);
      }
    } finally {
      setRestoring(false);
    }
  }

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gameActive = useRef(false); // ゲーム進行中フラグ（タイマー内の判定用）
  const advRef = useRef<(b: Board, moved: number, md: number, lv: number, bmap: BMap, n: number, hp: number) => void>(undefined);

  function advance(b: Board, moved: number, md: number, lv: number, bmap: BMap, n: number, hp: number) {
    if (!gameActive.current) return;
    const next = 3 - moved;
    const cpuP = 3 - hp;
    const nm = getMoves(b, next, n);
    const cm = getMoves(b, moved, n);
    if (!nm.length && !cm.length) {
      gameActive.current = false;
      if (timer.current) clearTimeout(timer.current);
      const [p1, p2] = getScore(b, bmap, n, scoringMode);
      const humanWins = hp === 1 ? p1 > p2 : p2 > p1;
      setBoard(b); setOver(true); setThinking(false); setSkipMsg('');
      if (p1 === p2) { setResult('ひきわけ！'); setResultPlayer(null); }
      else if (md === 1) { setResult(humanWins ? 'あなたのかち！' : 'あなたのまけ'); setResultPlayer(null); }
      else { setResult('のかち！'); setResultPlayer(p1 > p2 ? 1 : 2); }
      gameCount.current++;
      return;
    }
    if (!nm.length) {
      setBoard(b);
      setSkipMsg('skip');
      setSkipPlayer((3 - moved) as 1 | 2);
      if (md === 1 && moved !== hp) {
        setThinking(true);
        timer.current = setTimeout(() => {
          if (!gameActive.current) return;
          const m = cpuPick(b, cpuP, lv, n);
          if (m) { const nb = applyMove(b, cpuP, m[0], m[1], n); setThinking(false); advRef.current?.(nb, cpuP, md, lv, bmap, n, hp); }
        }, 2000);
      }
      return;
    }
    setBoard(b); setCur(next); setSkipMsg(''); setSkipPlayer(null);
    if (md === 1 && next !== hp) {
      setThinking(true);
      timer.current = setTimeout(() => {
        if (!gameActive.current) return;
        const m = cpuPick(b, cpuP, lv, n);
        if (m) { const nb = applyMove(b, cpuP, m[0], m[1], n); setThinking(false); advRef.current?.(nb, cpuP, md, lv, bmap, n, hp); }
      }, 1200);
    }
  }
  advRef.current = advance;

  function startGame() {
    if (timer.current) clearTimeout(timer.current);
    const md = vsMode === 'cpu' ? 1 : 2;
    const lv = difficulty;
    const n = gridSize;
    const b = newBoard(n);
    const bmap = gameMode === 'bonus' ? newBonus(n) : new Map<string, number>();
    const hp: 1 | 2 = 1;
    const cpuP: 1 | 2 = 2;
    const resolvedOrder = playerOrder === 'random' ? (Math.random() < 0.5 ? 'first' : 'second') : playerOrder;
    const firstCur: 1 | 2 = md === 1 ? (resolvedOrder === 'first' ? 1 : 2) : 1;
    setBoard(b); setBonus(bmap); setN(n);
    setMode(md); setLevel(lv); setScoringMode(gameMode); setHumanPlayer(hp);
    setCur(firstCur); setOver(false); setThinking(false);
    setSkipMsg(''); setSkipPlayer(null); setResult(''); setResultPlayer(null);
    gameActive.current = true;
    setInGame(true);
    if (md === 1 && firstCur === cpuP) {
      setThinking(true);
      timer.current = setTimeout(() => {
        const m = cpuPick(b, cpuP, lv, n);
        if (m) { const nb = applyMove(b, cpuP, m[0], m[1], n); setThinking(false); advRef.current?.(nb, cpuP, md, lv, bmap, n, hp); }
      }, 800);
    }
  }

  const [menuOpen, setMenuOpen] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [topHelpOpen, setTopHelpOpen] = useState(false);

  function openMenu() { setMenuOpen(true); setShowHelp(false); }
  function closeMenu() { setMenuOpen(false); setShowHelp(false); }
  function goToTop() {
    closeMenu();
    if (timer.current) clearTimeout(timer.current);
    gameActive.current = false;
    gameCount.current = 0;
    setInGame(false);
  }

  function onPress(r: number, c: number) {
    if (over || thinking) return;
    if (mode === 1 && cur !== humanPlayer) return;
    if (!getFlips(board, cur, r, c, N).length) return;
    const nb = applyMove(board, cur, r, c, N);
    advance(nb, cur, mode, level, bonus, N, humanPlayer);
  }

  // ── メニュー ──
  if (!inGame) {
    const isCpu = vsMode === 'cpu';
    return (
      <SafeAreaProvider>
      <SafeAreaView style={s.overlay}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={s.menuScroll}>
          <Text style={s.menuTitle}>ぞうさんのおせろ</Text>

          <View style={s.box}>
            <PickerRow
              label="たいせんほうほう"
              items={[{ label: 'ひとり', value: 'cpu' }, { label: 'ふたり', value: 'two' }]}
              value={vsMode}
              onChange={v => setVsMode(v as 'two' | 'cpu')}
            />
            <PickerRow
              label="じゅんばん"
              items={[{ label: 'さき', value: 'first' }, { label: 'あと', value: 'second' }, { label: 'らんだむ', value: 'random' }]}
              value={playerOrder}
              onChange={v => setPlayerOrder(v as 'first' | 'second' | 'random')}
              disabled={!isCpu}
            />
            <PickerRow
              label="なんいど"
              items={[{ label: 'かんたん', value: 1 }, { label: 'ふつう', value: 2 }, { label: 'むずかしい', value: 3 }]}
              value={difficulty}
              onChange={v => setDifficulty(v as number)}
              disabled={!isCpu}
            />
            <PickerRow
              label="ますのかず"
              items={[{ label: '4×4', value: 4 }, { label: '6×6', value: 6 }, { label: '8×8', value: 8 }]}
              value={gridSize}
              onChange={v => setGridSize(v as 4 | 6 | 8)}
            />
            <PickerRow
              label="もーど"
              items={[{ label: 'のーまる', value: 'normal' }, { label: 'とったらふえる', value: 'bonus' }, { label: 'おおきいとつよい', value: 'square' }]}
              value={gameMode}
              onChange={v => setGameMode(v as 'normal' | 'bonus' | 'square')}
            />
            <TouchableOpacity style={s.startBtn} onPress={startGame}>
              <Text style={s.startTxt}>はじめる</Text>
            </TouchableOpacity>
          </View>

          <View style={s.box}>
            <TouchableOpacity style={s.settingsBtn} onPress={() => setSettingsOpen(true)}>
              <Text style={s.settingsTxt}>せってい</Text>
            </TouchableOpacity>
          </View>

        </ScrollView>

        {settingsOpen && (
          <View style={s.dlgOverlay}>
            <View style={s.dlgBox}>
              <TouchableOpacity style={s.dlgClose} onPress={() => setSettingsOpen(false)}>
                <Text style={s.dlgCloseTxt}>×</Text>
              </TouchableOpacity>
              <Text style={s.dlgTitle}>せってい</Text>
              <TouchableOpacity style={s.dlgBtn} onPress={() => { setSettingsOpen(false); setTopHelpOpen(true); }}>
                <Text style={s.dlgBtnTxt}>へるぷ</Text>
              </TouchableOpacity>
              {adFree ? (
                <View style={s.dlgAdfreeLabel}>
                  <Text style={s.dlgAdfreeText}>こうこくかいじょずみ</Text>
                </View>
              ) : (
                <>
                  <TouchableOpacity style={[s.dlgBtn, (purchasing || restoring) && s.dlgBtnOff]} onPress={() => { setSettingsOpen(false); purchaseAdFree(); }} disabled={purchasing || restoring}>
                    {purchasing
                      ? <ActivityIndicator color="#fff" />
                      : <Text style={s.dlgBtnTxt}>こうこくをけす（{iapPrice}）</Text>
                    }
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.dlgBtn, (purchasing || restoring) && s.dlgBtnOff]} onPress={() => { setSettingsOpen(false); restorePurchases(); }} disabled={purchasing || restoring}>
                    {restoring
                      ? <ActivityIndicator color="#fff" />
                      : <Text style={s.dlgBtnTxt}>こうにゅうをふくげんする</Text>
                    }
                  </TouchableOpacity>
                </>
              )}
              <TouchableOpacity style={s.dlgBtn} onPress={() => { setSettingsOpen(false); Linking.openURL(PRIVACY_POLICY_URL); }}>
                <Text style={s.dlgBtnTxt}>ぷらいばしーぽりしー</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {topHelpOpen && (
          <View style={s.dlgOverlay}>
            <View style={s.dlgBox}>
              <TouchableOpacity style={s.dlgClose} onPress={() => setTopHelpOpen(false)}>
                <Text style={s.dlgCloseTxt}>×</Text>
              </TouchableOpacity>
              <Text style={s.dlgTitle}>へるぷ</Text>
              <Text style={s.dlgBody}>{'【あそびかた】\nこうごにぞうをおきます\nあいてのぞうをはさむとじぶんのぞうになります\nおけるばしょがないときはすきっぷします\nどちらもおけなくなったらげーむしゅうりょうです\nとくてんのおおいほうがかちです\n\n【のーまる】\nふつうのおせろです\n\n【とったらふえる】\nいろのついたますをとるととくてんがふえます\n2ばい、3ばい、5ばいのますがあります\n\n【おおきいとつよい】\nおなじいろで正方形をつくると\nおおきいぞうになってとくてんがふえます'}</Text>
            </View>
          </View>
        )}
        <View style={{ minHeight: adFree ? 0 : 60 }}>
          {!adFree && (
            <BannerAd unitId={BANNER_ID} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} />
          )}
        </View>
      </SafeAreaView>
      {showSplash && (
        <Animated.View style={[StyleSheet.absoluteFillObject, { backgroundColor: '#f5f5f0', alignItems: 'center', justifyContent: 'center', opacity: splashOpacity }]}>
          <Image source={IMG1_SPLASH} style={{ width: 280, height: 153, resizeMode: 'contain' }} fadeDuration={0} />
        </Animated.View>
      )}
      </SafeAreaProvider>

    );
  }

  // ── ゲーム ──
  const CSIZE = getCellSize(N);
  const CELL_STEP = CSIZE + 1;
  const BOARD_W = CSIZE * N + (N - 1) + 4 + 2; // cells + gaps + border×2 + padding×2
  const vms = over ? [] : getMoves(board, cur, N).map(([r, c]) => `${r},${c}`);
  const [p1, p2] = getScore(board, bonus, N, scoringMode);
  const merges = scoringMode === 'square' ? findMerges(board, N) : [];
  const mergedCells = new Set(merges.flatMap(({ r, c, size }) => {
    const cells: string[] = [];
    for (let dr = 0; dr < size; dr++)
      for (let dc = 0; dc < size; dc++)
        cells.push(`${r+dr},${c+dc}`);
    return cells;
  }));
  const turnLabel = over ? ''
    : mode === 1 ? (cur !== humanPlayer ? 'あいてのばんです' : 'あなたのばんです')
    : 'のばんです';
  const turnIconSrc = !over ? IMAGES[cur - 1] : null;
  const turnIconFlip = !over && cur === 2;
  const piImgSize = N === 8 ? 44 : 56;

  return (
    <SafeAreaProvider>
    <SafeAreaView style={s.screen}>
      <StatusBar style="dark" />

      <View style={[{ width: BOARD_W }, s.menuRow]}>
        <TouchableOpacity style={s.menuBtn} onPress={openMenu} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={s.menuBtnTxt}>≡</Text>
        </TouchableOpacity>
      </View>

      <View style={[s.scorebar, { width: BOARD_W }]}>
        <View style={[s.pinfo, cur === 1 && !over && s.piActive]}>
          <Image source={IMAGES[0]} style={{ width: piImgSize, height: piImgSize, resizeMode: 'contain' }} />
          <Text style={s.piScore}>{p1}</Text>
        </View>
        <View style={[s.pinfo, cur === 2 && !over && s.piActive]}>
          <Text style={s.piScore}>{p2}</Text>
          <Image source={IMAGES[1]} style={[{ width: piImgSize, height: piImgSize, resizeMode: 'contain' }, s.flipH]} />
        </View>
      </View>

      <View style={[s.board, { width: BOARD_W }]}>
        {Array.from({ length: N }, (_, r) => (
          <View key={r} style={s.boardRow}>
            {Array.from({ length: N }, (_, c) => {
              const key = `${r},${c}`;
              const bv = bonus.get(key);
              const bg = bv ? (BONUS_BG[bv] ?? '#fff') : '#fff';
              const piece = board[r][c];
              const isHint = !over && vms.includes(key) && piece === 0;
              const inMerge = mergedCells.has(key);
              return (
                <TouchableOpacity key={c}
                  style={[s.cell, { width: CSIZE, height: CSIZE, backgroundColor: bg }]}
                  onPress={() => onPress(r, c)} activeOpacity={0.7}>
                  {piece === 1 && !inMerge && <Image source={IMAGES[0]} style={{ width: CSIZE * 0.88, height: CSIZE * 0.88, resizeMode: 'contain' }} />}
                  {piece === 2 && !inMerge && <Image source={IMAGES[1]} style={[{ width: CSIZE * 0.88, height: CSIZE * 0.88, resizeMode: 'contain' }, s.flipH]} />}
                  {isHint && <View style={s.hint} />}
                  {!!bv && <Text style={[s.badge, N === 8 && { fontSize: 9 }]}>{bv}ばい</Text>}
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
        {merges.map(({ r, c, size, player }) => {
          const px = CSIZE * size + (size - 1);
          return (
            <View key={`m${r}${c}`} pointerEvents="none"
              style={{ position: 'absolute', top: 1 + r * CELL_STEP, left: 1 + c * CELL_STEP, width: px, height: px }}>
              <Image source={player === 1 ? IMAGES[0] : IMAGES[1]}
                style={[{ width: px, height: px, resizeMode: 'contain' }, player === 2 && s.flipH]} />
            </View>
          );
        })}
      </View>

      {skipMsg && skipPlayer ? (
        <View style={[s.msgRow, { flexDirection: 'column', gap: 2 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Image source={IMAGES[skipPlayer - 1]} style={[s.turnIcon, skipPlayer === 2 && s.flipH]} />
            <Text style={s.msg}>はおけるばしょがないよ</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Image source={IMAGES[(3 - skipPlayer) - 1]} style={[s.turnIcon, (3 - skipPlayer) === 2 && s.flipH]} />
            <Text style={s.msg}>のばんです</Text>
          </View>
        </View>
      ) : (
        <View style={s.msgRow}>
          {!over && turnIconSrc ? (
            <>
              <Image source={turnIconSrc} style={[s.turnIcon, turnIconFlip && s.flipH]} />
              <Text style={s.msg}>{turnLabel}</Text>
            </>
          ) : null}
        </View>
      )}

      {over && (
        <View style={[s.resultPanel, { width: BOARD_W }]}>
          {resultPlayer ? (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Image source={IMAGES[resultPlayer - 1]} style={[s.resImg, resultPlayer === 2 && s.flipH]} />
              <Text style={s.resultTitle}>{result}</Text>
            </View>
          ) : (
            <Text style={s.resultTitle}>{result}</Text>
          )}
          <View style={s.resultRow}>
            <Image source={IMAGES[0]} style={s.resImg} />
            <Text style={s.resNum}>{p1}</Text>
            <Text style={s.resSep}>-</Text>
            <Text style={s.resNum}>{p2}</Text>
            <Image source={IMAGES[1]} style={[s.resImg, s.flipH]} />
          </View>
          <View style={s.resultBtns}>
            <TouchableOpacity style={s.btn} onPress={handleMoichido}>
              <Text style={s.btnTxt}>もういちど</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.btn} onPress={() => { if (timer.current) clearTimeout(timer.current); gameActive.current = false; gameCount.current = 0; setInGame(false); }}>
              <Text style={s.btnTxt}>とっぷへもどる</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {menuOpen && (
        <View style={s.dlgOverlay}>
          <View style={s.dlgBox}>
            <TouchableOpacity style={s.dlgClose} onPress={closeMenu}>
              <Text style={s.dlgCloseTxt}>×</Text>
            </TouchableOpacity>
            {showHelp ? (
              <>
                <Text style={s.dlgTitle}>へるぷ</Text>
                <Text style={s.dlgBody}>{'【あそびかた】\nこうごにぞうをおきます\nあいてのぞうをはさむとじぶんのぞうになります\nおけるばしょがないときはすきっぷします\nどちらもおけなくなったらげーむしゅうりょうです\nとくてんのおおいほうがかちです'
                  + (scoringMode === 'bonus' ? '\n\n【とったらふえる】\nいろのついたますをとるととくてんがふえます\n2ばい、3ばい、5ばいのますがあります' : '')
                  + (scoringMode === 'square' ? '\n\n【おおきいとつよい】\nおなじいろで正方形をつくると\nおおきいぞうになってとくてんがふえます\n' + (SQUARE_ROWS[N] ?? SQUARE_ROWS[6]).join('\n') : '')}
                </Text>
              </>
            ) : (
              <>
                <Text style={s.dlgTitle}>めにゅー</Text>
                <TouchableOpacity style={s.dlgBtn} onPress={() => setShowHelp(true)}>
                  <Text style={s.dlgBtnTxt}>へるぷ</Text>
                </TouchableOpacity>
                {over ? (
                  <TouchableOpacity style={s.dlgBtn} onPress={goToTop}>
                    <Text style={s.dlgBtnTxt}>とっぷへもどる</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={s.dlgBtn} onPress={() => { closeMenu(); setConfirmQuit(true); }}>
                    <Text style={s.dlgBtnTxt}>とっぷへもどる</Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        </View>
      )}
      {confirmQuit && (
        <View style={s.dlgOverlay}>
          <View style={s.dlgBox}>
            <TouchableOpacity style={s.dlgClose} onPress={() => setConfirmQuit(false)}>
              <Text style={s.dlgCloseTxt}>×</Text>
            </TouchableOpacity>
            <Text style={s.dlgTitle}>やめますか？</Text>
            <TouchableOpacity style={s.dlgBtn} onPress={() => { setConfirmQuit(false); goToTop(); }}>
              <Text style={s.dlgBtnTxt}>やめる</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </SafeAreaView>
    {showSplash && (
      <Animated.View style={[StyleSheet.absoluteFillObject, { backgroundColor: '#f5f5f0', alignItems: 'center', justifyContent: 'center', opacity: splashOpacity }]}>
        <Image source={IMG1} style={{ width: 280, height: 153, resizeMode: 'contain' }} />
      </Animated.View>
    )}
    </SafeAreaProvider>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#f5f5f0', alignItems: 'center', justifyContent: 'center' },
  menuScroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  menuTitle: { fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginBottom: 16 },
  box: { backgroundColor: '#fff', borderRadius: 20, padding: 24, width: Math.min(340, SW - 32), gap: 6, marginBottom: 12 },
  boxTitle: { fontSize: 22, fontWeight: 'bold', textAlign: 'center', marginBottom: 8 },
  modeDesc: { fontSize: 12, color: '#888', marginTop: 4, lineHeight: 18 },
  squareDescBox: { marginTop: 6, alignItems: 'center', gap: 2 },
  squareDesc: { fontSize: 12, color: '#888', textAlign: 'center' },
  startBtn: { marginTop: 16, backgroundColor: '#333', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  startTxt: { fontSize: 17, color: '#fff' },
  settingsBtn: { backgroundColor: '#333', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  settingsTxt: { fontSize: 16, color: '#fff' },

  screen: { flex: 1, backgroundColor: '#f5f5f0', alignItems: 'center', paddingTop: 8 },
  menuRow: { alignItems: 'flex-end', marginBottom: 4, paddingRight: 12 },
  scorebar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  pinfo: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6, paddingHorizontal: 8 },
  piActive: {},
  piScore: { fontSize: 26, fontWeight: 'bold' },
  flipH: { transform: [{ scaleX: -1 }] },

  board: { backgroundColor: '#1b5e20', borderWidth: 2, borderColor: '#145214', borderRadius: 6, padding: 1, gap: 1 },
  boardRow: { flexDirection: 'row', gap: 1 },
  cell: { backgroundColor: '#388e3c', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  hint: { width: '32%', height: '32%', borderRadius: 100, backgroundColor: 'rgba(0,0,0,0.15)' },
  badge: { position: 'absolute', bottom: 1, right: 2, fontSize: 11, fontWeight: 'bold', color: '#d4700a' },

  msg: { fontSize: 22, fontWeight: 'bold', color: '#444', textAlign: 'center', lineHeight: 30 },
  msgRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 52, marginTop: 8 },
  turnIcon: { width: 48, height: 48, resizeMode: 'contain', marginRight: 8 },
  menuBtn: { paddingVertical: 8, paddingHorizontal: 16, backgroundColor: '#333', borderRadius: 12, borderWidth: 1, borderColor: '#333' },
  menuBtnTxt: { fontSize: 22, color: '#fff' },
  dlgOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center' },
  dlgBox: { backgroundColor: '#fff', borderRadius: 20, padding: 28, width: Math.min(300, SW - 48), gap: 12 },
  dlgClose: { position: 'absolute', top: 14, right: 14, width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: '#bbb', alignItems: 'center', justifyContent: 'center' },
  dlgCloseTxt: { fontSize: 16, color: '#888', lineHeight: 20 },
  dlgTitle: { fontSize: 18, fontWeight: 'bold', textAlign: 'center', marginBottom: 4, marginTop: 8 },
  dlgBody: { fontSize: 14, color: '#555', lineHeight: 24 },
  dlgBtn: { backgroundColor: '#333', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  dlgBtnDanger: { backgroundColor: '#333' },
  dlgBtnOff: { backgroundColor: '#aaa' },
  dlgBtnTxt: { fontSize: 16, color: '#fff' },

  dlgAdfreeLabel: { borderRadius: 12, paddingVertical: 13, alignItems: 'center', backgroundColor: '#f5f5f0' },
  dlgAdfreeText: { fontSize: 16, color: '#2e7d32', fontWeight: 'bold' },
  resultPanel: { backgroundColor: '#fff', borderRadius: 16, padding: 18, paddingHorizontal: 24, alignItems: 'center', marginTop: 12, gap: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 6, elevation: 3 },
  resultTitle: { fontSize: 26, fontWeight: 'bold' },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  resImg: { width: 56, height: 56, resizeMode: 'contain' },
  resNum: { fontSize: 40, fontWeight: 'bold' },
  resSep: { fontSize: 30, color: '#aaa' },
  resultBtns: { flexDirection: 'row', gap: 8 },
  btn: { flex: 1, paddingVertical: 11, paddingHorizontal: 12, backgroundColor: '#333', borderRadius: 12, alignItems: 'center' },
  btnTxt: { fontSize: 16, color: '#fff' },
});
