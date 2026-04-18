import React, { useState, useRef, useEffect } from 'react';
import { Asset } from 'expo-asset';
import {
  Dimensions,
  Image,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

const IMG1 = require('./assets/elephant1.png');
const IMG2 = require('./assets/elephant2.png');
const IMAGES = [IMG1, IMG2];

// ─── Game logic ───────────────────────────────────────────────────────────────

const DIRS: [number, number][] = [
  [-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1],
];

const WT: Record<number, number[][]> = {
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

function cpuPick(b: Board, level: number, N: number): [number, number] | null {
  const moves = getMoves(b, 2, N);
  if (!moves.length) return null;
  if (level === 1) return moves[Math.floor(Math.random() * moves.length)];
  if (level === 2) {
    const wt = WT[N];
    return moves.reduce<{ m: [number, number]; s: number }>(
      (best, m) => {
        const s = wt[m[0]][m[1]] + getFlips(b, 2, m[0], m[1], N).length;
        return s > best.s ? { m, s } : best;
      },
      { m: moves[0], s: -Infinity },
    ).m;
  }
  const depth = N === 8 ? 3 : 5;
  let best: [number, number] | null = null, bestVal = -Infinity;
  for (const [r, c] of moves) {
    const val = minimax(applyMove(b, 2, r, c, N), depth, -Infinity, Infinity, false, N);
    if (val > bestVal) { bestVal = val; best = [r, c]; }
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
const PHYS_BOARD = Math.min(360, SW - 24); // 物理的な盤面サイズ（固定）
const BONUS_BG: Record<number, string> = { 2: '#fff3cc', 3: '#ffe0b2', 5: '#fce4ec' };

function getCellSize(N: number) {
  // overhead = border(2+2) + padding(1+1) + (N-1)gaps
  return Math.floor((PHYS_BOARD - 4 - 2 - (N - 1)) / N);
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => { Asset.loadAsync([IMG1, IMG2]).then(() => setReady(true)); }, []);

  // メニュー設定
  const [vsMode, setVsMode] = useState<'two' | 'cpu'>('two');
  const [difficulty, setDifficulty] = useState(2);
  const [gridSize, setGridSize] = useState<6 | 8>(6);
  const [bonusOn, setBonusOn] = useState(true);

  // ゲーム状態
  const [inGame, setInGame] = useState(false);
  const [board, setBoard] = useState<Board>(newBoard(6));
  const [bonus, setBonus] = useState<BMap>(new Map());
  const [N, setN] = useState(6);
  const [cur, setCur] = useState(2);
  const [mode, setMode] = useState(2);
  const [level, setLevel] = useState(1);
  const [over, setOver] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [lastCpu, setLastCpu] = useState<[number, number] | null>(null);
  const [skipMsg, setSkipMsg] = useState('');
  const [result, setResult] = useState('');

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gameActive = useRef(false); // ゲーム進行中フラグ（タイマー内の判定用）
  const advRef = useRef<(b: Board, moved: number, md: number, lv: number, bmap: BMap, n: number) => void>();

  function advance(b: Board, moved: number, md: number, lv: number, bmap: BMap, n: number) {
    if (!gameActive.current) return;
    const next = 3 - moved;
    const nm = getMoves(b, next, n);
    const cm = getMoves(b, moved, n);
    if (!nm.length && !cm.length) {
      gameActive.current = false;
      if (timer.current) clearTimeout(timer.current);
      const [p1, p2] = calcScore(b, bmap, n);
      setBoard(b); setOver(true); setThinking(false);
      setResult(
        p1 === p2 ? 'ひきわけ！'
          : md === 1 ? (p1 > p2 ? 'あなたのかち！' : 'CPUのかち！')
          : (p1 > p2 ? 'ぴんくのぞうのかち！' : 'あおのぞうのかち！')
      );
      return;
    }
    if (!nm.length) {
      const name = next === 1 ? 'ぴんくのぞう' : 'あおのぞう';
      setBoard(b);
      setSkipMsg(`${name}はおけるばしょがないのですきっぷ`);
      if (md === 1 && moved === 2) {
        setThinking(true);
        timer.current = setTimeout(() => {
          if (!gameActive.current) return;
          const m = cpuPick(b, lv, n);
          if (m) { const nb = applyMove(b, 2, m[0], m[1], n); setLastCpu(m); setThinking(false); advRef.current?.(nb, 2, md, lv, bmap, n); }
        }, 900);
      }
      return;
    }
    setBoard(b); setCur(next); setSkipMsg('');
    if (md === 1 && next === 2) {
      setThinking(true);
      timer.current = setTimeout(() => {
        if (!gameActive.current) return;
        const m = cpuPick(b, lv, n);
        if (m) { const nb = applyMove(b, 2, m[0], m[1], n); setLastCpu(m); setThinking(false); advRef.current?.(nb, 2, md, lv, bmap, n); }
      }, 700);
    }
  }
  advRef.current = advance;

  function startGame() {
    if (timer.current) clearTimeout(timer.current);
    const md = vsMode === 'cpu' ? 1 : 2;
    const lv = difficulty;
    const n = gridSize;
    const b = newBoard(n);
    const bmap = bonusOn ? newBonus(n) : new Map<string, number>();
    setBoard(b); setBonus(bmap); setN(n);
    setMode(md); setLevel(lv);
    setCur(2); setOver(false); setThinking(false);
    setLastCpu(null); setSkipMsg(''); setResult('');
    gameActive.current = true;
    setInGame(true);
    if (md === 1) {
      setThinking(true);
      timer.current = setTimeout(() => {
        const m = cpuPick(b, lv, n);
        if (m) { const nb = applyMove(b, 2, m[0], m[1], n); setLastCpu(m); setThinking(false); advRef.current?.(nb, 2, md, lv, bmap, n); }
      }, 800);
    }
  }

  function onPress(r: number, c: number) {
    if (over || thinking) return;
    if (mode === 1 && cur === 2) return;
    if (!getFlips(board, cur, r, c, N).length) return;
    const nb = applyMove(board, cur, r, c, N);
    if (cur !== 2) setLastCpu(null);
    advance(nb, cur, mode, level, bonus, N);
  }

  if (!ready) return <View style={s.overlay} />;

  // ── メニュー ──
  if (!inGame) {
    const isCpu = vsMode === 'cpu';
    return (
      <View style={s.overlay}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={s.menuScroll}>
          <View style={s.box}>
            <Text style={s.boxTitle}>🐘 ぞうさんのおせろ</Text>

            <Text style={s.sectionLabel}>たいせんほうほう</Text>
            <View style={s.btnRow}>
              {(['two', 'cpu'] as const).map(v => (
                <TouchableOpacity key={v} style={[s.selBtn, vsMode === v && s.selBtnOn]} onPress={() => setVsMode(v)}>
                  <Text style={[s.selTxt, vsMode === v && s.selTxtOn]}>{v === 'two' ? 'ふたり' : 'CPU'}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[s.sectionLabel, !isCpu && s.labelDisabled]}>なんいど</Text>
            <View style={s.btnRow}>
              {([['かんたん', 1], ['ふつう', 2], ['むずかしい', 3]] as const).map(([label, v]) => (
                <TouchableOpacity key={v}
                  style={[s.selBtn, difficulty === v && isCpu && s.selBtnOn, !isCpu && s.selBtnDisabled]}
                  onPress={() => isCpu && setDifficulty(v)} activeOpacity={isCpu ? 0.7 : 1}>
                  <Text style={[s.selTxt, difficulty === v && isCpu && s.selTxtOn, !isCpu && s.selTxtDisabled]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={s.sectionLabel}>ますのかず</Text>
            <View style={s.btnRow}>
              {([['ちいさい（6×6）', 6], ['おおきい（8×8）', 8]] as const).map(([label, v]) => (
                <TouchableOpacity key={v} style={[s.selBtn, gridSize === v && s.selBtnOn]} onPress={() => setGridSize(v)}>
                  <Text style={[s.selTxt, gridSize === v && s.selTxtOn]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={s.sectionLabel}>ばいりつます</Text>
            <View style={s.btnRow}>
              {([['なし', false], ['あり', true]] as const).map(([label, v]) => (
                <TouchableOpacity key={String(v)} style={[s.selBtn, bonusOn === v && s.selBtnOn]} onPress={() => setBonusOn(v)}>
                  <Text style={[s.selTxt, bonusOn === v && s.selTxtOn]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={s.startBtn} onPress={startGame}>
              <Text style={s.startTxt}>はじめる</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  }

  // ── ゲーム ──
  const CSIZE = getCellSize(N);
  const CELL_STEP = CSIZE + 1;
  const vms = over ? [] : getMoves(board, cur, N).map(([r, c]) => `${r},${c}`);
  const [p1, p2] = calcScore(board, bonus, N);
  const merges = findMerges(board, N);
  const mergedCells = new Set(merges.flatMap(({ r, c, size }) => {
    const cells: string[] = [];
    for (let dr = 0; dr < size; dr++)
      for (let dc = 0; dc < size; dc++)
        cells.push(`${r+dr},${c+dc}`);
    return cells;
  }));
  const turnLabel = over ? ''
    : mode === 1 ? (cur === 2 ? 'CPUのばん' : 'あなたのばん')
    : (cur === 1 ? 'ぴんくのぞうのばん' : 'あおのぞうのばん');
  const piImgSize = N === 6 ? 52 : 40;

  return (
    <SafeAreaView style={s.screen}>
      <StatusBar style="dark" />

      <View style={[s.scorebar, { width: PHYS_BOARD }]}>
        <View style={[s.pinfo, cur === 1 && !over && s.piActive]}>
          <Image source={IMAGES[0]} style={{ width: piImgSize, height: piImgSize, resizeMode: 'contain' }} />
          <Text style={s.piScore}>{p1}</Text>
        </View>
        <Text style={s.turnLbl}>{turnLabel}</Text>
        <View style={[s.pinfo, cur === 2 && !over && s.piActive]}>
          <Text style={s.piScore}>{p2}</Text>
          <Image source={IMAGES[1]} style={[{ width: piImgSize, height: piImgSize, resizeMode: 'contain' }, s.flipH]} />
        </View>
      </View>

      <View style={[s.board, { width: PHYS_BOARD }]}>
        {Array.from({ length: N }, (_, r) => (
          <View key={r} style={s.boardRow}>
            {Array.from({ length: N }, (_, c) => {
              const key = `${r},${c}`;
              const bv = bonus.get(key);
              const isLastCpu = lastCpu?.[0] === r && lastCpu?.[1] === c;
              const bg = isLastCpu ? '#fff3cc' : bv ? (BONUS_BG[bv] ?? '#fff') : '#fff';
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
                  {!!bv && <Text style={[s.badge, N === 8 && { fontSize: 9 }]}>×{bv}</Text>}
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

      <Text style={s.msg}>{skipMsg}</Text>

      <TouchableOpacity onPress={() => { if (timer.current) clearTimeout(timer.current); gameActive.current = false; setInGame(false); }}>
        <Text style={s.backLink}>← メニューにもどる</Text>
      </TouchableOpacity>

      {over && (
        <View style={[s.resultPanel, { width: PHYS_BOARD }]}>
          <Text style={s.resultTitle}>{result}</Text>
          <View style={s.resultRow}>
            <Image source={IMAGES[0]} style={s.resImg} />
            <Text style={s.resNum}>{p1}</Text>
            <Text style={s.resSep}>-</Text>
            <Text style={s.resNum}>{p2}</Text>
            <Image source={IMAGES[1]} style={[s.resImg, s.flipH]} />
          </View>
          <TouchableOpacity style={s.btn} onPress={() => { if (timer.current) clearTimeout(timer.current); gameActive.current = false; setInGame(false); }}>
            <Text style={s.btnTxt}>もどる</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#f5f5f0', alignItems: 'center', justifyContent: 'center' },
  menuScroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  box: { backgroundColor: '#fff', borderRadius: 20, padding: 24, width: Math.min(340, SW - 32), gap: 6 },
  boxTitle: { fontSize: 22, fontWeight: 'bold', textAlign: 'center', marginBottom: 8 },
  sectionLabel: { fontSize: 13, color: '#555', marginTop: 10 },
  labelDisabled: { color: '#bbb' },
  btnRow: { flexDirection: 'row', gap: 8 },
  selBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1.5, borderColor: '#ddd', backgroundColor: '#fff', alignItems: 'center' },
  selBtnOn: { backgroundColor: '#333', borderColor: '#333' },
  selBtnDisabled: { backgroundColor: '#f5f5f5', borderColor: '#eee' },
  selTxt: { fontSize: 13, color: '#333', textAlign: 'center' },
  selTxtOn: { color: '#fff' },
  selTxtDisabled: { color: '#bbb' },
  startBtn: { marginTop: 16, backgroundColor: '#333', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  startTxt: { fontSize: 17, color: '#fff', fontWeight: 'bold' },

  screen: { flex: 1, backgroundColor: '#f5f5f0', alignItems: 'center', paddingTop: 8 },
  scorebar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  pinfo: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6, paddingHorizontal: 8, borderRadius: 10, borderWidth: 2, borderColor: 'transparent' },
  piActive: { borderColor: '#f0a500', backgroundColor: '#fffbee' },
  piScore: { fontSize: 20, fontWeight: 'bold' },
  turnLbl: { fontSize: 13, color: '#777', textAlign: 'center', flex: 1 },
  flipH: { transform: [{ scaleX: -1 }] },

  board: { backgroundColor: '#ccc', borderWidth: 2, borderColor: '#bbb', borderRadius: 6, padding: 1, gap: 1 },
  boardRow: { flexDirection: 'row', gap: 1 },
  cell: { backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  hint: { width: '32%', height: '32%', borderRadius: 100, backgroundColor: 'rgba(0,0,0,0.15)' },
  badge: { position: 'absolute', bottom: 1, right: 2, fontSize: 11, fontWeight: 'bold', color: '#d4700a' },

  msg: { fontSize: 14, color: '#666', minHeight: 20, textAlign: 'center', marginTop: 8 },
  backLink: { marginTop: 6, fontSize: 14, color: '#aaa', textAlign: 'center' },
  resultPanel: { backgroundColor: '#fff', borderRadius: 16, padding: 18, paddingHorizontal: 24, alignItems: 'center', marginTop: 12, gap: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 6, elevation: 3 },
  resultTitle: { fontSize: 20, fontWeight: 'bold' },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  resImg: { width: 40, height: 40, resizeMode: 'contain' },
  resNum: { fontSize: 28, fontWeight: 'bold' },
  resSep: { fontSize: 20, color: '#aaa' },
  btn: { paddingVertical: 11, paddingHorizontal: 30, backgroundColor: '#555', borderRadius: 10 },
  btnTxt: { fontSize: 16, color: '#fff' },
});
