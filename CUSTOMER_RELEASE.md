# Coktools 客户版

基于 [Cockpit Tools](https://github.com/jlcodes99/cockpit-tools) v1.5.5（`247e22e0b5d8f49ba74ff9b88573fd56182701bd`）。原项目作者、许可证和第三方署名保留在仓库中。

## 客户安装

从 [Releases](https://github.com/sunkaididi123/Coktools/releases/latest) 下载对应安装包：

- Windows x64：`Coktools_版本号_x64-setup.exe`。
- Mac M 系列芯片：`Coktools_版本号_aarch64.dmg`。
- Mac Intel 芯片：`Coktools_版本号_x64.dmg`。

Mac 安装时打开 DMG，把 Coktools 拖到“应用程序”。当前 Mac 客户版使用临时代码签名，未经 Apple Developer ID 签名和公证；首次打开可能需要在“系统设置 → 隐私与安全性”确认“仍要打开”。仅对确认来自本仓库且未被修改的安装包这样操作，不需要关闭整个系统的安全检查。安装说明随发布提供，详见 `scripts/customer-Mac-install.txt` 和 [Apple 说明](https://support.apple.com/zh-cn/102445)。

顶部推广组件及设置中的显示开关已删除。后端推广接口固定返回空内容，即使已有配置曾打开顶部推广，也不会恢复显示。其他功能仍基于原项目。

客户版 1.5.6 起，“关于”页面移除主作者、开源仓库、赞助支持和意见反馈四个卡片，保留版本号、检查更新、更新记录。自动同步和构建时会检查这四个卡片没有恢复。

客户版 1.5.7 起，删除“中转站”模块页面及专用组件，同时移除侧边栏、更多菜单、仪表盘、启动页选项和平台布局里的入口及显示开关。旧版保存的中转站页面不再恢复，旧启动页偏好回退为“上次页面”；无可恢复页面时进入仪表盘。已有账户的通用 API 接入功能及已保存数据保留。后续同步不引入已删除的模块文件，源码和打包产物检查会阻止中转站入口重新出现。

软件只通过本仓库的 `releases/latest/download/latest.json` 检查更新。更新包必须由本发行版的私钥签名，客户端使用内置公钥验证。Tauri 更新签名与 Windows Authenticode 代码签名是不同机制；当前构建未配置 Authenticode 证书。

## 自动跟进官方更新（已启用）

本仓库已于 2026-12-02 解除 GitHub Fork 关系，作为独立仓库维护。同步脚本通过 `.github/customer-policy.json` 中的官方仓库地址直接获取正式版，不依赖 GitHub 的 Fork 网络或网页上的 Sync fork 按钮。仓库名、客户更新地址和更新签名公钥保持不变，已安装的客户版无需重装。

GitHub Actions 工作流 `Coktools customer release` 每小时第 11 分钟检查一次官方最新正式版。GitHub 排队可能造成延迟；发现更新后还需要完成编译，通常不会在官方发布的瞬间就到达客户。

自动流程：检查 `jlcodes99/cockpit-tools` 的最新正式 Release → 按该标签的固定提交合并源码增量 → 保留客户版无顶部广告、无广告开关、独立更新地址和原签名公钥 → 从同一个候选提交分别构建 Windows x64、Mac ARM64 和 Mac Intel → 检查界面、Mac 原生架构与代码签名、更新签名及校验和 → 三个平台全部成功后上传完整草稿 Release → 正式发布到本仓库。

首次补充 Mac 版本时，复用已发布的同版本 Windows 安装包并校验 GitHub 摘要与更新签名，禁止改变现有 Windows 下载地址、签名或任何安装包字节。新增 Mac 文件全部上传成功后，才扩充 `latest.json` 中的 Mac 平台信息。后续新版本统一等待三个平台成功后发布。Mac 和 Windows 共用一个更新地址，但分别下载适合各自系统和架构的更新包。

客户端保持“启动及每小时自动检查、提醒后由客户点击安装”的方式。默认不开启自动下载安装，不会为此次仓库自动化强制修改已有客户的设置。现有 1.5.5 客户版的更新地址已经指向本仓库，无需为了启用这项云端自动同步而重装。

遇到源码合并冲突、顶部广告或开关重新出现、签名公钥变化、官方标签被重写、版本回退、构建失败时，工作流会失败并停止发布。客户继续使用上一份已验证的版本。原作者大幅调整结构时，需要维护者处理失败记录，不能保证所有未来版本都能无人工干预合并。

当前基线记录在 `.github/customer-upstream.json`，固定发行配置在 `.github/customer-policy.json`。自动同步不引入上游发布工作流，也不会覆盖已经正式发布的同版本安装包。Mac 名称、临时签名和 Info.plist 覆盖配置位于受保护的 `scripts/customer-*` 文件中。发布中断留下的草稿可在下一次任务中恢复；只有源码和三个平台安装包检查通过，才会更新客户分支和公开 Release。

客户版可独立递增版本，不要求与官方版本号相同。例如本次客户版 1.5.6 仍跟踪官方 v1.5.5；官方 v1.5.6 发布时，合并后客户版递增为 1.5.7。同步按记录的官方基线判断是否有更新，再选择高于当前客户版的版本号；官方没有更新时保留当前客户版版本，避免回退或重复打包。合并前仅将应用版本字段归一到官方基线，合并后恢复新的客户版版本，依赖版本正常跟进上游。

GitHub 对公开仓库有“60 天无仓库活动自动禁用定时工作流”的规则。如果官方长期没有更新、仓库也无其他活动，需要在 Actions 页面重新启用工作流。[GitHub 定时工作流说明](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## 手动维护与发布

不要把官方安装包直接当作客户版更新包。上游发布后，先合并需要的代码，保留推广移除和本仓库更新配置，再递增版本并构建发布。

1. 同步修改 `package.json`、`package-lock.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 的应用版本，并更新 `Cargo.lock` 中对应应用包的版本。
2. 保留 `com.sunkaididi123.coktools` 标识、更新地址和现有更新公钥。更换签名私钥会导致已安装客户端拒绝更新。
3. 运行 `npm ci`、`npm run build`、`node scripts/customer-verify.cjs`，以及相关功能测试。
4. 将维护后的源码提交到 `customer` 分支，在 Actions 中手动运行 `Coktools customer release`。检查并同步官方版本时保留 `sync_upstream`；仅构建当前分支时取消它。需要正式发布时勾选 `publish`。
5. 工作流使用现有签名 Secrets 构建 Windows、Mac M 系列和 Mac Intel 安装包，三个平台全部通过后才发布完整更新清单。不要用早期仅支持 Windows 的 `customer-release.cjs` 覆盖三平台的 `latest.json`。
6. 检查公开更新地址可访问、安装包可下载。旧版本客户端检查更新后应看到新版本。使用同版本号发布不会触发升级。

## GitHub Actions 配置

`.github/workflows/customer-release.yml` 支持每小时自动运行、手动运行、`v*` 标签，以及客户自动化文件变更时运行。定时和 push 触发会自动发布通过检查的完整安装包。手动运行默认勾选 `sync_upstream` 检查并合并官方正式版，但默认不发布；勾选 `publish` 才发布。取消 `sync_upstream` 可直接构建当前分支，用于人工维护后的验证或发布。官方版本已经完整发布为三个平台的客户版时，自动检查会正常结束，不重复打包。

手动维护跨平台发布时，优先使用上述工作流。脚本 `customer-artifacts.cjs stage` 为各平台整理文件，`merge` 合并三平台清单，`customer-check-artifacts.cjs --complete` 验证签名和完整性。早期 `customer-release.cjs` 仅用于 Windows 包，不能单独覆盖当前三平台的公开 `latest.json`。

首次使用前，在仓库 Settings → Secrets and variables → Actions 中配置：

- `TAURI_SIGNING_PRIVATE_KEY`：现有客户版签名私钥文件的完整内容。
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：该私钥的密码。

私钥和密码已经配置到本仓库的加密 Secrets；它们不能提交到仓库、上传到 Release 或发送给客户。请安全备份同一套密钥。v1.5.5 已通过完整云端构建、签名和发布；后续同步逻辑另有连续升级、广告回归、冲突和发布中断的自动化测试。

## 许可证

原项目使用 CC BY-NC-SA 4.0。修改版应保留归属和相同许可要求；原项目说明商业使用需要另行取得作者书面授权。面向客户的商业分发应先确认已有相应授权。本仓库未改变原项目的许可条件。

## 1.5.8：同步官方 1.5.7

2026-12-04 的定时任务在合并官方 1.5.7 时检测到导航与布局代码冲突，并因官方清理了客户版仍在使用的测试文件而停止。已人工合并 App、侧边栏和布局设置的冲突，保留官方经典侧边栏等变化，同时继续移除推广、中转站和 About 四卡片。客户版导航回归测试及其测试辅助文件加入同步保留清单；合并冲突仍然停止发布，错误日志只突出需要处理的文件。客户版本独立递增到 1.5.8，签名密钥和更新地址保持一致。

官方同时删除了 Windows sandbox recovery 工作流及其专用测试脚本。客户仓库完成审核后也移除这条已失效的独立工作流，避免继续执行不存在的测试脚本；客户版三平台构建和签名验证工作流继续保留。
