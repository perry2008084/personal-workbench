# 个人工作台 Personal Workbench

自托管的个人聚合门户：年度目标、读书、任务习惯、健身、笔记与成就。阶段二已引入零依赖 Node 后端（`server/server.mjs`）：数据落 SQLite、多设备同库、自动 JSON 备份；连不上后端时自动退回浏览器 localStorage 本地模式。

配色：暖米白底 + 鼠尾草绿主色 + 沙色卡片 + 赭金点缀（取自设计参考稿）。

## 开发

```bash
npm ci        # Node 24 / npm 11
npm start     # 后端 http://localhost:8080（API + dist 静态托管）
npm run dev   # 前端热更新 http://localhost:5173（/api 已代理到 8080）
```

前后端一起开发时先 `npm start` 再 `npm run dev`。

## 验证

```bash
npm run typecheck
npm run lint
npm run test:unit          # 领域逻辑单元测试
npm run test:integration   # 组件渲染 + 服务端同步模式测试
npm run test:server        # 后端 API / SQLite / 备份测试（node:test）
npm run build
```

## 结构

- `server/server.mjs` — 零依赖后端：node:sqlite 落库、`/api/snapshot`（GET/PUT）、`/api/health`、JSON 备份轮转、托管 `dist/`、可选 Bearer 鉴权
- `src/workbench/domain.ts` — 纯逻辑层：目标进度、习惯连续天数、健身汇总、成就规则引擎、备份序列化/校验
- `src/workbench/api.ts` — 服务端同步客户端（可达→SQLite 为真源；不可达→本地模式）
- `src/workbench/storage.ts` — localStorage 快照持久化与种子数据（现充当离线缓存）
- `src/workbench/WorkbenchView.tsx` — UI 层
- `tests/domain`、`tests/integration`、`tests/server` — 三层测试

## 本地生产部署

推荐用自带后端跑生产：一个 Node 进程同时托管页面和 API，多设备数据同库。

```bash
npm ci
npm run build
npm start            # http://0.0.0.0:8080
```

环境变量：

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` / `HOST` | `8080` / `0.0.0.0` | 监听地址 |
| `DB_DIR` / `DB_PATH` | `./data` / `data/workbench.db` | SQLite 位置 |
| `WORKBENCH_TOKEN` | 空 | 设置后 `/api` 需 `Authorization: Bearer <token>`；不设则仅限内网使用 |
| `KEEP_BACKUPS` | `30` | JSON 备份保留份数 |

浏览器端如需带 token，在页面控制台执行一次 `localStorage.setItem('workbench-api-token', '<token>')`（或构建时设 `VITE_API_TOKEN`）。

### 跨设备访问（Tailscale）

服务监听 `0.0.0.0`，同 tailnet 设备直接访问 `http://perrymac-mini:8080`（或 Tailscale IP / MagicDNS 名）；要 HTTPS 执行 `tailscale serve --bg 8080`。数据在服务端 SQLite，任何设备打开都是同一份——页面顶部会显示「☁ 已同步服务端」。

### Docker（推荐的常驻形态）

```bash
docker build -t personal-workbench .
docker run -d --name workbench -p 8080:8080 \
  -v workbench-data:/app/data \
  -e WORKBENCH_TOKEN=<一个随机口令> \
  --restart unless-stopped personal-workbench
```

`-v workbench-data:/app/data` 把 SQLite 和备份挂到卷里，重建容器数据不丢；`--restart unless-stopped` 开机自启、崩溃自动拉起。

### 纯静态模式（不需要多设备同步时）

`npm run build` 后 `npm run serve`（监听 0.0.0.0:4173）或任意静态服务器托管 `dist/`；此时页面回到 localStorage 本地模式（顶部显示「本地模式」）。要 HTTPS/域名时用 Caddy 反代：`reverse_proxy 127.0.0.1:8080`。

## 数据备份方案（阶段二后的现状）

数据真源已搬到服务端 SQLite（`data/workbench.db`），备份分三层：

1. **自动 JSON 备份（已实现）**：后端每次写入都会在 `data/backups/` 落一份带时间戳的快照，自动保留最近 30 份（`KEEP_BACKUPS` 可调）。整目录可放进 Time Machine / 同步盘。
2. **SQLite 文件备份**：日常复制 `data/workbench.db` 即可；或 `sqlite3 data/workbench.db ".backup '/备份路径/wb.db'"` 做一致性快照。
3. **应用内导出/导入（保留）**：页面右上角「导出备份」仍可用，作为迁移/异地一份的便携手段；导入有严格校验，坏文件会被拒绝。

Tailscale 网内其它设备访问的就是这同一份 SQLite 数据，天然多端一致。

## 路线

1. ✅ 阶段一：本地骨架（目标 / 习惯 / 健身 / 笔记 / 成就）
2. ✅ 阶段二：后端落库（Node + node:sqlite、多设备同步、自动备份、鉴权、Docker 常驻）
3. ⬜ 阶段三：滴答清单官方 Open API（OAuth2，任务与习惯同步，写入 SQLite）
4. ⬜ 阶段四：微信读书 Web Cookie 同步（书架 / 进度 / 划线）
5. ⬜ 阶段五：Markdown 笔记索引 + 划线转笔记 + 年度回顾页
