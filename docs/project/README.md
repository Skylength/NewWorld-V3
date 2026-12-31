# 项目入口

2026-12-31，`feat/director-core`。当前玩家版支持《问雪台》《雁回驿》和自创世界，已完成有限开发试玩，待用户体验验收。每局有两处地点、最多 10 个核心人物名额，预留也占名额。十人长期同场、长人物卡的秘密划分和数百轮连续游玩仍缺充分验证。详见[试玩与限制](stage1/TEST_REPORT.md#穿越剧本与人物创建复核)。

## 从哪里读代码

| 入口 | 调用顺序与数据边界 |
| --- | --- |
| [玩家版](../../README.md#玩家入口)与开发客栈 | [服务入口](../../examples/inn.ts)选择模式和目录 → [会话服务](../../src/inn/service.ts)校验操作 → [世界](../../src/inn/world.ts)投递机会 → [回合](../../src/inn/runner.ts)按需调用人物、天意或创作 → [存档](../../src/inn/save.ts)提交选定进度。两种模式分开保存旅程和模型方案。 |
| [自定义模型](../../README.md#模型设置) | [启动配置](../../src/agent/routing.ts)提供默认值，[本机方案](../../src/agent/profiles.ts)选择人物、天意和创作模型，[Pi 循环](../../src/agent/loop.ts)执行请求和工具。 |
| [区域探索](../../README.md#动态区域探索) | [探索服务](../../src/exploration/service.ts)单独编排 Director、[NPC Runtime](../../src/npc/runtime.ts)和正文。主聊天整轮提交，人物面板按检查点保存。 |
| 受控回应演示 | [单次回应](../../src/actors/run-reply.ts)只使用给定材料和记忆，不写入上述世界。 |

玩家版和客栈的普通交谈可以直接交给人物。阅读实现时先看[五部分如何配合](stage1/ARCHITECTURE.md#五部分如何配合)，再看[剧本与人物创建](stage1/ARCHITECTURE.md#newworld-穿越剧本与人物创建)。动态区域的执行顺序和调用上限见[区域架构](exploration/ARCHITECTURE.md)，人物档案、摘要与约定见[人物形成](stage1/ARCHITECTURE.md#游玩中人物形成与长期交往-v01)。

## 开发与验收

- 运行方式与隔离目录见[本地运行](../../README.md#本地运行)。开发验证不得写入玩家目录，每个目录只允许一个写服务。
- `npm run check` 只检查类型。按[开发约定](../../AGENTS.md)使用已有入口和人工试玩验证，禁止写测试文件。历次验证和用户验收状态分别保留在 [Stage 1 报告](stage1/TEST_REPORT.md)与[区域报告](exploration/TEST_REPORT.md)中。
- [总 PRD](NewWorld_PRD.md)说明产品方向。[文档目录](../README.md)按功能连接需求、架构和验证记录。[开发流程](DEVELOPMENT_SOP.md)说明方案确认、交付、验收和学习顺序。[学习笔记](stage1/LEARNING.md)仅覆盖早期受控回应。
