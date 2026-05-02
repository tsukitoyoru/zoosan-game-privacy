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

## 広告・課金

| 項目 | 値 |
|------|---|
| AdMob アプリID（Android） | `ca-app-pub-6677500513644811~9370287859` |
| バナー広告ユニットID（Android） | `ca-app-pub-6677500513644811/8915839743` |
| インタースティシャル広告ユニットID（Android） | `ca-app-pub-6677500513644811/1508123014` |
| 広告解除プロダクトID | `remove_ads`（Google Play Console で作成予定） |
| 広告解除価格 | 250円（買い切り） |

---

## ビルド・デプロイ

```bash
cd /Users/yosuke/claude/zoosan-game-app
eas build --platform android --profile preview   # APK
eas build --platform ios --profile production    # App Store
```
