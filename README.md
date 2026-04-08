# Mobile Test Automation MCP

Appium を MCP 経由で操作し、ホストに接続された  
Android / iOS 端末のテストを行うサーバです。

## セットアップ

### 1 依存関係のインストール

```bash
npm install
```

### 2 Appium ドライバのインストール

Appium 3 はドライバを別途インストールする必要があります。

```bash
# Android
npx appium driver install uiautomator2

# iOS
npx appium driver install xcuitest
```

### 3 ANDROID_HOME の設定

Android SDK のパスを`~/.zprofile`の`ANDROID_HOME` に設定し、`platform-tools` に `adb` がある状態にしてください。

```
if [ -d $HOME/Library/Android/sdk ]; then
    export ANDROID_HOME=$HOME/Library/Android/sdk
    export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/tools:$PATH"
fi
```

### 4 iOS WebDriverAgentの設定
WebDriverAgentのプロジェクトを開く
```bash
npx appium driver run xcuitest open-wda
```
手動で開く場合  
`<path/to/xcuitest/driver>/node_modules/appium-webdriveragent/WebDriverAgent.xcodeproj`

#### プロビジョニングプロファイル設定する
`WebDriverAgent`->`TARGETS`->`WebDriverAgentRunner`->`Signing&Capabilities`  

- Bundle Identifierを変更する
- Teamを変更する
- Xcode上部からSchemeをWebDriverAgentRunnerに変更
- `メニューバー`->`Product`->`Test`でインストールの確認

#### 端末の設定
`設定`->`ディベロッパー`->`UIオートメーションを有効`をONにする

## 起動方法

### MCP + Appium 同時起動（デフォルト）

```bash
npm run dev -- --port 3000 --appium-port 4723
```

- MCP は `http://localhost:3000/mcp` で待ち受けます
- Appium は `http://localhost:4723` で起動します
- Appium / MCP のログは `./logs/` に出力されます

### Appium を別で起動する場合

```bash
npm run dev -- --port 3000 --appium-port 4723 --no-start-appium
```

## CodeXの設定
CodeXの`comfig.toml`の設定
```
[mcp_servers.mobile-test]
url = "http://localhost:3100/mcp"
```
