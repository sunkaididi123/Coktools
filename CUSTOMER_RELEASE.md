# Coktools 客户版

基于 [Cockpit Tools](https://github.com/jlcodes99/cockpit-tools) v1.5.5（`247e22e0b5d8f49ba74ff9b88573fd56182701bd`）。原项目作者、许可证和第三方署名保留在仓库中。

## 客户安装

从 [Releases](https://github.com/sunkaididi123/Coktools/releases/latest) 下载 `Coktools_版本号_x64-setup.exe`，适用于 Windows x64。

顶部推广组件及设置中的显示开关已删除。后端推广接口固定返回空内容，即使已有配置曾打开顶部推广，也不会恢复显示。其他功能仍基于原项目。

软件只通过本仓库的 `releases/latest/download/latest.json` 检查更新。更新包必须由本发行版的私钥签名，客户端使用内置公钥验证。Tauri 更新签名与 Windows Authenticode 代码签名是不同机制；当前构建未配置 Authenticode 证书。

## 自动跟进官方更新（已启用）

GitHub Actions 工作流 `Coktools Windows release` 每小时第 17 分钟检查一次官方最新正式版。GitHub 排队可能造成延迟；发现更新后还需要完成编译，通常不会在官方发布的瞬间就到达客户。

自动流程：检查 `jlcodes99/cockpit-tools` 的最新正式 Release → 按该标签的固定提交合并源码增量 → 保留客户版无顶部广告、无广告开关、独立更新地址和原签名公钥 → 运行检查并构建 Windows 安装包 → 检查编译后的界面 → 上传完整草稿 Release → 正式发布到本仓库。

客户端保持“启动及每小时自动检查、提醒后由客户点击安装”的方式。默认不开启自动下载安装，不会为此次仓库自动化强制修改已有客户的设置。现有 1.5.5 客户版的更新地址已经指向本仓库，无需为了启用这项云端自动同步而重装。

遇到源码合并冲突、顶部广告或开关重新出现、签名公钥变化、官方标签被重写、版本回退、构建失败时，工作流会失败并停止发布。客户继续使用上一份已验证的版本。原作者大幅调整结构时，需要维护者处理失败记录，不能保证所有未来版本都能无人工干预合并。

当前基线记录在 `.github/customer-upstream.json`，固定发行配置在 `.github/customer-policy.json`。自动同步不引入上游发布工作流，也不会覆盖已经正式发布的同版本安装包。发布中断留下的草稿可在下一次任务中恢复；只有源码和安装包检查通过，才会更新客户分支和公开 Release。

GitHub 对公开仓库有“60 天无仓库活动自动禁用定时工作流”的规则。如果官方长期没有更新、仓库也无其他活动，需要在 Actions 页面重新启用工作流。[GitHub 定时工作流说明](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## 手动维护与发布

不要把官方安装包直接当作客户版更新包。上游发布后，先合并需要的代码，保留推广移除和本仓库更新配置，再递增版本并构建发布。

1. 同步修改 `package.json`、`package-lock.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 的应用版本，并更新 `Cargo.lock` 中对应应用包的版本。
2. 保留 `com.sunkaididi123.coktools` 标识、更新地址和现有更新公钥。更换签名私钥会导致已安装客户端拒绝更新。
3. 运行 `npm ci`、`npm run build`、`node scripts/customer-verify.cjs`，以及相关功能测试。
4. 使用同一签名私钥构建：`npm run tauri -- build --bundles nsis -- --locked`。构建前通过环境变量提供 `TAURI_SIGNING_PRIVATE_KEY`（内容或文件路径）和 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。
5. 运行 `node scripts/customer-release.cjs target/release/bundle/nsis customer-release`。将生成的安装包、`.sig`、`latest.json`、`SHA256SUMS.txt` 一起上传到对应 `v版本号` 的 GitHub Release，并设为 latest。
6. 检查公开更新地址可访问、安装包可下载。旧版本客户端检查更新后应看到新版本。使用同版本号发布不会触发升级。

## GitHub Actions 配置

`.github/workflows/customer-release.yml` 支持每小时自动运行、手动运行和 `v*` 标签。定时任务发现新版本后会自动发布。手动运行默认勾选 `sync_upstream` 检查并合并官方正式版，但默认不发布；勾选 `publish` 才发布。取消 `sync_upstream` 可直接构建当前分支，用于人工维护后的验证或发布。官方版本已经发布成客户版时，自动检查会正常结束，不重复打包。

首次使用前，在仓库 Settings → Secrets and variables → Actions 中配置：

- `TAURI_SIGNING_PRIVATE_KEY`：现有客户版签名私钥文件的完整内容。
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：该私钥的密码。

私钥和密码已经配置到本仓库的加密 Secrets；它们不能提交到仓库、上传到 Release 或发送给客户。请安全备份同一套密钥。v1.5.5 已通过完整云端构建、签名和发布；后续同步逻辑另有连续升级、广告回归、冲突和发布中断的自动化测试。

## 许可证

原项目使用 CC BY-NC-SA 4.0。修改版应保留归属和相同许可要求；原项目说明商业使用需要另行取得作者书面授权。面向客户的商业分发应先确认已有相应授权。本仓库未改变原项目的许可条件。
