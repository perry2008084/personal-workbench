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
