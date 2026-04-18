# プロジェクトルール（zoosan-game-app）

> 全体ルール（`~/.claude/CLAUDE.md`）が最優先。このファイルは zoosan-game-app 固有のルールのみ記載する。

---

## 概要

- ぞうさんのおせろ（6×6オセロ、ボーナスマスあり）のスマホアプリ版
- Webゲーム（zoosan-game）をReact Nativeに移植したもの
- LINEスタンプ「ぞうさんのことば」の象キャラを使用

---

## バージョン情報

| パッケージ | バージョン |
|-----------|----------|
| Expo SDK | 54 |
| React | 19.1.0 |
| React Native | 0.81.5 |
| TypeScript | ~5.9.2 |

※ business-day-card と同じバージョンで統一済み

---

## ゲーム仕様

- **盤面:** 6×6
- **先手:** あおのぞう（プレイヤー2）
- **ボーナスマス:** ×2（4〜5箇所）、×3（2〜3箇所）、×5（1箇所）をランダム配置
- **スコア:** 駒の枚数 × ボーナス倍率で集計
- **CPU難易度:** かんたん（ランダム）／ふつう（greedy）／むずかしい（minimax depth-5）
- **テキスト:** すべてひらがな統一

---

## ファイル構成

```
zoosan-game-app/
├── App.tsx             # メインコンポーネント
├── app.json
├── eas.json
├── assets/
│   ├── elephant1.png   # ピンクの象（プレイヤー1）
│   └── elephant2.png   # あおの象（プレイヤー2）
└── ...
```

---

## ビルド・デプロイ

```bash
cd /Users/yosuke/claude/zoosan-game-app
eas build --platform android --profile preview   # APK
eas build --platform ios --profile production    # App Store
```
