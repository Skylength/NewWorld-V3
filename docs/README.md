# NewWorld V3 文档目录

2026-12-31 整理。想直接游玩，先看[安装与开局](../README.md#玩家入口)。接手开发时先读[当前状态与代码入口](project/README.md)和[开发流程](project/DEVELOPMENT_SOP.md)。[总 PRD](project/NewWorld_PRD.md)说明长期产品目标，各功能的交付范围见下表。

| 功能 | 需求 | 架构 | 试玩与验收 |
| --- | --- | --- | --- |
| 玩家剧本、世界设定与 ANPC 创作 | [穿越剧本与创作](project/stage1/PRD.md#穿越剧本与-anpc-创作) | [剧本、名额与相遇](project/stage1/ARCHITECTURE.md#newworld-穿越剧本与人物创建) | [两种穿越开局与空白世界](project/stage1/TEST_REPORT.md#穿越剧本与人物创建复核) |
| 模型方案 | [切换与密钥边界](project/stage1/PRD.md#自定义模型) | [启动配置和本机方案](project/stage1/ARCHITECTURE.md#自定义模型) | [实测记录](project/stage1/TEST_REPORT.md#自定义模型实测) |
| 共享 RP 运行逻辑与开发客栈 | [交互与重演](project/stage1/PRD.md#青石客栈-rp) | [主体、事件与回合](project/stage1/ARCHITECTURE.md#五部分如何配合) | [架构复核](project/stage1/TEST_REPORT.md#客栈功能与架构复核) · [试玩](project/stage1/TEST_REPORT.md#青石客栈-rp-试玩) |
| 动态区域探索 | [区域与地图](project/exploration/PRD.md) | [区域执行链](project/exploration/ARCHITECTURE.md) | [区域与 Director 联动](project/exploration/TEST_REPORT.md) |
| 探索中的 NPC Core 与人物形成 | [人物形成与长期交往](project/stage1/PRD.md#游玩中人物形成与长期交往-v01) | [NPC Core](project/stage1/ARCHITECTURE.md#现行-npc-core-实现) · [身份、关注与约定](project/stage1/ARCHITECTURE.md#游玩中人物形成与长期交往-v01) | [人物形成实测](project/stage1/TEST_REPORT.md#区域探索中的人物形成) |

[Stage 1 学习笔记](project/stage1/LEARNING.md)只覆盖早期受控回应。报告保留原始失败与当时的验证条件，指向 `reports/` 的证据只在保留了相应产物的本机可用。[开发约定](../AGENTS.md)列出存档隔离和禁止写测试文件等要求。
