# Coktools 客户版

基于 [Cockpit Tools](https://github.com/jlcodes99/cockpit-tools) v1.5.5（`247e22e0b5d8f49ba74ff9b88573fd56182701bd`）。原项目作者、许可证和第三方署名保留在仓库中。

## 客户安装

从 [Releases](https://github.com/sunkaididi123/Coktools/releases/latest) 下载 `Coktools_版本号_x64-setup.exe`，适用于 Windows x64。

顶部推广组件及设置中的显示开关已删除。后端推广接口固定返回空内容，即使已有配置曾打开顶部推广，也不会恢复显示。其他功能仍基于原项目。

软件只通过本仓库的 `releases/latest/download/latest.json` 检查更新。更新包必须由本发行版的私钥签名，客户端使用内置公钥验证。Tauri 更新签名与 Windows Authenticode 代码签名是不同机制；当前构建未配置 Authenticode 证书。

## 后续发布

不要把官方安装包直接当作客户版更新包。上游发布后，先合并需要的代码，保留推广移除和本仓库更新配置，再递增版本并构建发布。

1. 同步修改 `package.json`、`package-lock.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 的应用版本，并更新 `Cargo.lock` 中对应应用包的版本。
2. 保留 `com.sunkaididi123.coktools` 标识、更新地址和现有更新公钥。更换签名私钥会导致已安装客户端拒绝更新。
3. 运行 `npm ci`、`npm run build`、`node scripts/customer-verify.cjs`，以及相关功能测试。
4. 使用同一签名私钥构建：`npm run tauri -- build --bundles nsis -- --locked`。构建前通过环境变量提供 `TAURI_SIGNING_PRIVATE_KEY`（内容或文件路径）和 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。
5. 运行 `node scripts/customer-release.cjs target/release/bundle/nsis customer-release`。将生成的安装包、`.sig`、`latest.json`、`SHA256SUMS.txt` 一起上传到对应 `v版本号` 的 GitHub Release，并设为 latest。
6. 检查公开更新地址可访问、安装包可下载。旧版本客户端检查更新后应看到新版本。使用同版本号发布不会触发升级。

## GitHub Actions（配置签名 Secrets 后可用）

`.github/workflows/customer-release.yml` 支持手动运行和 `v*` 标签。手动运行默认只生成构建产物，勾选 publish 才发布 Release。

首次使用前，在仓库 Settings → Secrets and variables → Actions 中配置：

- `TAURI_SIGNING_PRIVATE_KEY`：现有客户版签名私钥文件的完整内容。
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：该私钥的密码。

私钥和密码不能提交到仓库、上传到 Release 或发送给客户。安全备份同一套密钥。云端构建配置与首次本地构建分别验证，不能仅凭工作流文件存在就认为云端构建已可用。

## 许可证

原项目使用 CC BY-NC-SA 4.0。修改版应保留归属和相同许可要求；原项目说明商业使用需要另行取得作者书面授权。面向客户的商业分发应先确认已有相应授权。本仓库未改变原项目的许可条件。
