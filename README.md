# 个人工作台 Personal Workbench

自托管的个人聚合门户：年度目标、读书、任务习惯、健身、笔记与成就，数据保存在浏览器 localStorage（后续阶段接入滴答清单 Open API 与微信读书同步后改为落库）。

配色：暖米白底 + 鼠尾草绿主色 + 沙色卡片 + 赭金点缀（取自设计参考稿）。

## 开发

```bash
npm ci        # Node 24 / npm 11
npm run dev   # http://localhost:5173
```

## 验证

```bash
npm run typecheck
npm run lint
npm run test:unit
npm run test:integration
npm run build
```

## 结构

- `src/workbench/domain.ts` — 纯逻辑层：目标进度、习惯连续天数、健身汇总、成就规则引擎（无 DOM / 无网络）
- `src/workbench/storage.ts` — localStorage 快照持久化与种子数据
- `src/workbench/WorkbenchView.tsx` — UI 层
- `tests/domain` — 单元测试；`tests/integration` — 组件渲染测试

## 路线

1. ✅ 阶段一：本地骨架（目标 / 习惯 / 健身 / 笔记 / 成就）
2. ⬜ 阶段二：滴答清单官方 Open API（OAuth2，任务与习惯同步）
3. ⬜ 阶段三：微信读书 Web Cookie 同步（书架 / 进度 / 划线）
4. ⬜ 阶段四：Markdown 笔记索引 + 划线转笔记 + 年度回顾页

## 本地生产部署

这是个纯静态应用，生产部署 = `vite build` 出 `dist/` + 任意静态服务器。按场景选一种：

### 方式一：最简单 —— vite preview（本机/局域网速览）

```bash
npm ci
npm run build
npm run serve        # 监听 0.0.0.0:4173，手机/局域网设备可直接访问
```

适合自己用；常驻运行可套一层 PM2：`pm2 start "npm run serve" --name workbench`。

### 方式二：Docker（推荐的"正式"本地生产形态）

仓库自带 `Dockerfile`（node:24 构建 + nginx:alpine 托管静态文件）：

```bash
docker build -t personal-workbench .
docker run -d --name workbench -p 8080:80 --restart unless-stopped personal-workbench
# 访问 http://localhost:8080；局域网设备用 http://<本机IP>:8080
```

`--restart unless-stopped` 让它开机自启、崩溃自动拉起。

### 方式三：Caddy / nginx 反代（要 HTTPS 或自定义域名时）

`Caddyfile` 最简示例：

```
workbench.local {
  root * /path/to/personal-workbench/dist
  file_server
}
```

局域网 HTTPS 需要自签证书或用 Tailscale 的 MagicDNS + Let's Encrypt。

## 数据备份方案

现状：数据在**浏览器 localStorage**（跟着浏览器配置文件走），换浏览器/清缓存即丢失，因此备份分三层：

### 第一层（已实现）：应用内导出/导入

页面右上角「导出备份」会下载 `workbench-backup-YYYY-MM-DD.json`（含全部目标/打卡/健身/笔记数据与导出时间戳），「导入备份」选择该文件即可完整恢复。导入前有严格校验，坏文件会被拒绝而不是污染数据。

建议习惯：每周点一次导出，把 JSON 存进 iCloud Drive / 坚果云等同步盘，天然形成带日期的版本历史。

### 第二层：自动备份（现阶段可做的运维手段）

因为 localStorage 在浏览器配置文件里，最实际的是自动备份浏览器 profile，或定期人工导出。用 macOS launchd/cron 提醒每周导出即可。

### 第三层（阶段二的根治方案）：数据搬到服务端

localStorage 只适合单人单浏览器的过渡形态。接入滴答清单 Open API 时会引入一个小后端（Node + SQLite，单文件数据库），数据落库后：

- 备份 = 复制 `workbench.db` 文件 + 每日定时 `sqlite3 .backup` 快照到备份目录，再配合 Time Machine / 同步盘异地一份；
- 换浏览器/换设备数据天然一致，也为微信读书同步的落库铺路。

在引入后端之前，请把「导出备份」当作唯一的可信备份手段，别依赖浏览器本身。

