# ESJ Helper 2.8.0 — OneDrive 兼容性实验 v0.1.2

**这是独立诊断包，不替换正式 ESJ Helper，不需要自建服务器。** 适用于 Android Via 与 iPadOS Safari + Userscripts；浏览器直开 Pages 也能测试核心 OAuth 和文件传输。先在两端各跑一次，导出 JSON 发回，暂不开发生产版同步模块。

## 1. 注册免费个人应用

1. 在电脑打开 https://entra.microsoft.com/ ，使用自己的微软账号。
2. 如果能进入 Entra ID → App registrations，直接进行；否则尝试 https://azure.microsoft.com/free/ 建立普通免费 Azure 账号/默认目录。官方注册前提包括可用 Azure 订阅、Entra 租户与应用注册权限。普通注册可能要求手机和银行卡验证，不必使用学生认证。不要为了本实验开通虚拟机或付费服务；如果门户强制要求付费升级/无法建立目录，请暂停并提供错误截图（遮挡账号、支付信息）。
3. Entra ID → App registrations → New registration：
   - Name: ESJ Helper Lab
   - Supported account types: Personal Microsoft accounts only
   - Redirect URI: 此时留空，后面添加。
4. 记下 Overview 中的 Application (client) ID（UUID）。它是公开应用标识，不是密钥。
5. API permissions → Add a permission → Microsoft Graph → Delegated permissions → 添加 Files.ReadWrite.AppFolder 和 offline_access。后者如果界面中无法找到，授权请求仍会显式申请它。若已有默认 User.Read，可保留或删除；本测试仅请求 AppFolder+offline_access。不需要创建 Client Secret、证书、应用权限或扩大为 Files.ReadWrite.All，不需要点击组织管理员授权。
6. AppFolder 委托权限目前仍为预览：如果列表没有该权限或实际调用被拒绝，请保留报错；不要用全网盘读写权限兜底。

## 2. 部署静态授权页（仅一次）

GitHub 登录后新建公开仓库，仓库名必须为：

```text
esj-onedrive-lab
```

可选择 Add a README file。将本包 `pages/` **里面的 index.html 和 lab.js 两个文件直接上传至仓库根目录**，不是上传整个 pages 文件夹。可一并上传 ESJ-OneDrive-Lab.user.js 便于移动端安装（不影响网页）。所有文件只有程序代码，没有密钥；不要提交令牌、测试 JSON 或私有数据。

仓库 Settings → Pages → Build and deployment：
- Source: Deploy from a branch
- Branch: main
- Folder: /(root)
- Save

等待 GitHub Pages 显示已部署。打开它给出的 HTTPS 地址，例如：

```text
https://mr-233333.github.io/esj-onedrive-lab/
```

以上为示例，使用你自己仓库的真实地址。末尾斜杠不能丢。不要使用 raw.githubusercontent.com 或 github.com 仓库浏览地址。如果使用其他 GitHub 用户名，入口脚本可直接填写对应 URL。

## 3. 把 Pages 地址填入微软应用

回到 Entra 的 ESJ Helper Lab 应用 → Authentication（Authentication (Preview) 也可能出现）→ Add platform / Add redirect URI → **Single-page application (SPA)**。

重定向 URI 填实际部署地址，例如：

```text
https://mr-233333.github.io/esj-onedrive-lab/
```

复制静态页上显示的“本页重定向 URI”即可，须与浏览器实际地址完全一致。不要选 Web 或 Mobile/Desktop，不用启用 implicit grant 的 Access tokens/ID tokens 选项，也不需要开启 public client device flow。

保存，等待设置生效。

## 4. Via / Safari 各跑一次

1. 解压 ZIP；在 Via 或 Safari Userscripts 中导入 ESJ-OneDrive-Lab.user.js。如果 Via 不能直接导入文件，可复制整个内容并新增脚本；也可以从你上传到自己 GitHub 仓库的 raw 文件获取。Safari Userscripts 按平时方式放入脚本目录，并允许在 ESJZone 上执行。
2. 打开任意 ESJZone 页面，左下角出现蓝色 **OneDrive 测试**按钮。点击展开，确认 GitHub Pages 地址，点启动。脚本先并行发起 6 秒以内的 iframe 非敏感探针与无有效凭据的 Graph CORS 探针，再自动同标签页跳转。不会请求其他章节。
3. 在 Pages 测试页输入客户端 ID（不是密码）；可选 64 MiB ZIP、隔天保留本标签页凭据。
4. 点 **连接 OneDrive 并开始全自动测试**，在微软官方登录页登录并授权必要权限。随后不要手动刷新/关页，测试会自动跨页和刷新一次，再执行下面的测试。
5. 页面出现测试结束后，点导出 JSON。两台设备各一份；不要发送 OAuth 回调 URL、登录页面截图里的敏感数据或浏览器存储内容。
6. 若入口按钮未出现，直接打开你部署的 Pages URL，页面也能运行完整 OAuth/文件测试；报告会标记 ESJ iframe 探针未测，不会伪造通过。
7. 如果屏幕常亮失败，手动延长系统自动锁屏时间。Wake Lock 在浏览器导航时会释放；本页续跑后会重新申请，可能被系统拒绝。

默认合成文件包括 JSON 两个修订、UTF-8 TXT、有效 EPUB、256 KiB ZIP（XHR 对照）、16 MiB ZIP（fetch），可额外选择 64 MiB ZIP。大文件上传和下载都可能需要较长时间；不保证测试耗时，勿在实际小说下载过程中运行。每个网络操作都有超时。

## 5. 自动执行的测试

| 项目 | 实际行为 |
|---|---|
| ESJ 页面 → 授权页 | iframe postMessage 来源/窗口/随机标记，测试 iframe storage 与顶层 storage 是否相通；另用明确无效的合成 bearer 测 ESJ→Graph CORS（看到 401 仅代表 HTTP 响应能返回） |
| 初次授权 | OAuth Authorization Code + PKCE S256、state 验证、真实 Microsoft token endpoint 交换 |
| 应用文件夹 | 只用委托 AppFolder 权限访问 /me/drive/special/approot |
| 页面重载 | 自动刷新一次，检查当前标签页的 sessionStorage 事务状态是否恢复；若 OAuth 回调已发生上下文切换，则跳过强制刷新，继续令牌刷新和文件测试 |
| 刷新令牌 | 连续两次**真实** refresh_token grant 请求，各自通过 Graph 读取验证 |
| JSON | 创建、下载、校验 SHA-256，再同名覆盖、再次下载，验证同个 item |
| TXT/EPUB/ZIP | 真实文件格式；原生 fetch/XHR，真实 OneDrive PUT，下载回读并比较大小和 SHA-256 |
| 清理 | 仅删除本次随机生成名的实验文件，记录失败数量 |
| 顶层 SSO | 自动再次走授权码流程，prompt=none，不伪造令牌失效；成功则验证新令牌能够调用 Graph |

Graph 单请求上传文档上限为 250 MB；本实验不做分片、断点续传、真实书籍上传或压力测试。文件下载通过 Graph 提供的临时下载地址执行，不携带 Graph bearer，也不记录该地址。v0.1.2 将上传响应与 SHA-256 回读分开计分；依次尝试官方 select（无 $）、完整 item 元数据、生成文件的路径元数据，只在缺少独立读取链接时尝试上传响应自带的链接，并标记该方式不代表跨端同步可读。报告仅包含方式、字段状态和 HTTP 状态，不含签名链接或 item ID。

### 真实 24 小时后复测（可选）

默认的两次刷新检测的是**现在的真实刷新能力**；顶层 prompt=none 检测的是无交互重新认证能力。它们并不等同于实际 24 小时后刷新令牌过期。

若要实测：一开始勾选“完成后仅在本标签页保留测试凭据”，测试结束后让该标签页留在后台，至少 24 小时后回到本页点“续期复测 / 恢复授权”。脚本记录距上次新授权的时长、实际刷新响应，再尝试顶层 prompt=none。如果标签会话被系统清除，则只能测新会话重新认证，无法证明原刷新令牌过期行为。测试完点击“清除测试凭据”。勿篡改系统时间模拟真实过期。

## 6. 安全界限与结果解读

- 测试所用 client ID 可以公开。OAuth access token、refresh token 只在你控制的 Pages 页的内存/当前标签页 sessionStorage 内处理；v0.1.1 为 Via 回调丢失 sessionStorage 增加了临时 PKCE 事务备份（仅事务、随机 verifier 和脱敏进度，不含令牌）。备份按随机 state 定位，30 分钟内有效，回调时消费并删除，过期项在下次访问时清理；没有传给 ESJ 页面，不放入 URL fragment、日志、报告或仓库。OAuth 标准的短时授权码仅走 callback query，并立即移除 query。不使用 Client Secret，不依赖第三方 CDN。
- Pages 同一用户的不同仓库可能共享 origin；只在自己控制且可信的 Pages 域名部署实验，不要把未知项目或第三方脚本混入网页。默认结束时清除令牌；可撤销微软账户中该实验应用的授权。
- ESJ 脚本不持有真实令牌。ESJ→Graph 的无效 bearer 探针、iframe 的非敏感 storage/message 探针、Pages 上真实传输是**不同的测试**。即便全部 PASS，仍不能宣称已验证在 Via/Safari ESJ 原站中安全持有真实令牌或后台无感同步；这正是后续正式接入需要依据报告决定的部分。
- 原生 fetch/XHR 是本轮选择；未在 ESJ 页用 GM_xmlhttpRequest 携带真实 token，以免沙箱不可靠时暴露令牌。本实验不假设 Via 或 Safari 拥有可靠的跨域安全 GM 存储。
- 失败会记录 HTTP 状态、有限的错误类别，不记录原始响应、私人账号、drive/item ID、下载签名 URL、client ID、文件内容。报告含浏览器 UA、测试时间、生成的合成数据 SHA-256。已通过的用例不会因另一个用例失败而变成 PASS。
- 仅会写入自己新建的实验应用目录，合成文件名字以 esj-lab- 开头。关闭标签页/网断等可能导致遗留；如果清理失败，可在 OneDrive 的 Apps/ESJ Helper Lab 检查本次产生的合成文件并自行删除，不要删除其他用户文件。
- 如果认证过程中中断，重新打开测试页并重新开始即可。若跨页会话丢失，先尝试一次性临时事务恢复；报告仍显式记录原会话失败，不把恢复当成原生存储成功。
- STOP 会中止本轮可中止的请求，并尽力清理；下载或清理系统异常时可能留下合成文件。
- 错误 AADSTS50011：重定向 URI 不匹配；若看到跨域/SPA 类型错误，核对 Authentication 平台为 SPA；invalid_scope/403：检查委托 AppFolder 权限，不扩大授权。
- 这只是 v0.1.2 的真机实验包。已用 Node 模拟真实流程、Via 式会话丢失及错误分支，未在真实微软账号或 Via / Safari 上跑完。后续以报告为准。

## 官方参考
- https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app
- https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri
- https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow
- https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens
- https://learn.microsoft.com/en-us/graph/permissions-reference#filesreadwriteappfolder
- https://learn.microsoft.com/en-us/graph/onedrive-sharepoint-appfolder
- https://learn.microsoft.com/en-us/graph/api/driveitem-put-content
- https://learn.microsoft.com/en-us/graph/api/driveitem-get-content
- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
