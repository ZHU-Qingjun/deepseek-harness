# Agent Note: 团队角色是持久实体，`role-<id>` 是由它派生的 preset

Status: implemented

[English](2026-12-18-team-roles-derived-presets.md) | 中文

## 问题

团队助理需要可以派发工作的专家：一个界定请求范围，一个设计方案，一个实现，另一个产出验证证据。此前 Session 从随包发布的 preset 中选择一个，而 preset 是随 profile 安装的 YAML 声明。以下三点使 preset 成为角色的错误载体。

- **角色在部署运行期间被编辑。** preset 是 bundle 补丁：修改它意味着改写 profile 文件并重新安装。想在两个团队之间调整角色说明的部署，无法在运行中的 Host 上做到这一点，两次并发编辑也没有 compare-and-set。
- **preset id 是被记录的标识。** 每个 Session 日志都记录它运行时所处的 preset id。让 id 依赖可编辑的内容——名称、说明——意味着一次重命名就会使已记录的 Session 失效，恢复时会拒绝一个再也找不到的 preset。
- **角色不是 preset。** 同一个角色需要随着时间到达许多 agent，每个都从当时当前的修订开始；而角色记录的是 agent 可以触碰什么（文件系统、shell、web、skill），而不只是运行哪些插件。preset 没有承载这些数据的位置，也没有任何东西派生它们。

preset 不能充当持久记录还有一个原因：preset 注册表对一条声明只审计并挂载一次，因此角色编辑要么必须就地修改已挂载的树，要么接管 [preset 注册表](../../../../packages/preset/agent-preset-registry/README.zh.md)已经拥有的修订保留。

## 决策

团队角色是一条存储记录，其 agent 所运行的 preset 在每次挂载时由该记录编译而来。

- **一个域。** [`team-roles` 包](../../../../packages/team/team-roles/README.zh.md)拥有 `team_roles` 域（版本 1，一张以角色 id 为键的 `roles` 表）和 `ctx.teamRoles` 服务。记录包含 `id`、`revision`、`name`、`description`、`instructions`，以及能力开关 `filesystem`、`bash`、`web`、`skills` 与 `model`。严格 schema 在打开域时拒绝未知字段或非法的能力词，因此按更新形状写下的记录不会作为一个被静默截断的角色被加载。
- **四个内置角色。** `requirements`、`designer`、`developer`、`tester` 在启动时写入空表。种子只在其记录缺失时写入，因此编辑能在之后每次启动后存活；`reset` 在同样的 compare-and-set 规则下写回种子内容。
- **编辑先 compare-and-set，再重挂载。** `update` 与 `reset` 接收调用方读到的 `expectedRevision`。存储的修订不同时，在写入任何内容之前以 `TEAM_ROLE_STALE_REVISION` 失败。已提交的记录先写入，之后才编译，因此记录是提交点，preset 永远不会超前于它。
- **每个角色一个串行槽。** 记录写入与重挂载在该角色的槽内运行，因此两次并发编辑只接受一次，下一次编辑看到的是已提交的修订。角色之间不共享锁：编辑一个角色从不等待另一个角色。
- **preset 是派生的且是内部的。** `compileRolePreset` 是从记录到 `PresetDefinition` 的纯函数：角色说明作为 persona 前缀，加上 agent instructions、时间上下文、压缩、待办跟踪、subagent 控制，以及能力开关所选择的文件系统、shell、web 与 skill 行。id 固定为 `role-<id>`，定义带有 `internal: true`，因此 Session 的 preset 名册会省略它，而 `resolve`、`read` 与 `mount` 仍可访问它。
- **运行中的 agent 保留其修订。** 重挂载替换的是之后挂载所用的 preset；只要有 Agent 绑定在旧修订上，preset 注册表就保留该修订，因此已经启动的 agent 会在它加入时的说明下完成工作。
- **挂载失败被容纳，而不是回滚。** 如果编译出的 preset 无法注册，或激活时仍有一行处于等待状态，已提交的记录保持不变，失败在该角色的视图上报告为 `broken`，`retryPreset` 再次挂载当前记录。`ready(presetId)` 等待进行中的重挂载并报告该 preset 是否可用，派发方因此在编辑落定后挂载，而不是与之竞争。
- **编译出的行是本包的依赖。** Loader 从声明该行的服务所在位置解析 preset 行，因此编译器指名的每个插件包都是 `team-roles` 的依赖。另一种做法——从 profile 的 manifest 解析行——会让每个部署负责一份由编译器拥有的清单。

模型读到一段固定的 `team:roles` 提示词节：角色是什么、存在哪些内置角色，以及 agent 会保留它启动时的定义。该节不包含任何记录内容，因此一次编辑改变的是下一个 agent 的 persona 与工具，而不是会与记录产生漂移的面向模型的文字。

## 考虑过的替代方案

**在运行时用 bundle 补丁编辑 preset 声明。** 部署会改写 profile 文件并重新安装，不需要新的持久格式。它没有 compare-and-set，因此两个编辑者会静默互相覆盖；它在运行中的 Host 中无法只针对一个角色执行；而且它把每次角色变更都变成运行中的 Session 无法加入的 profile 变更。

**把角色字段放在 Agent 上而不是域里。** 每个队友携带自己的副本，不需要共享记录。同一角色的两个队友可能对角色的说明产生分歧，重启会丢失定义，而人无法编辑“角色”——只能编辑某个 agent 的副本。

**用角色名称或说明命名 preset。** id 在配置文件中更可读。它也会在每次重命名时改变，而 Session 日志记录的是 id，因此重命名角色会让每个在其下运行过的已记录 Session 失去归属；固定的 `role-<id>` 让重命名只是展示变更。

**把角色 preset 作为可选普通 preset 挂载。** 人可以直接以 `developer` 开启 Session。它提供了成为角色 agent 的第二条路径，绕开了派发时记录的修订，并在一个本用于整 Session 组合的选择器中为每个角色增加一个选项。`internal` 标记只保留一扇门。

**当 preset 挂载失败时回滚记录。** 挂载失败时保留上一条记录生效。挂载失败通常是暂时的组合问题（缺少服务、id 重复），回滚会丢弃调用方已被告知被接受的编辑，在已持有该修订的调用方眼下改变修订号，并把失败藏在一个没有变化的角色后面。

**一把全局编辑锁。** 它不需要按角色的记录。它把无关角色串行化，因此编辑 `tester` 要排在编辑 `developer` 及其失败之后。

**现在就允许模型编辑角色。** 一个 `role_update` 工具会随读取路径一起交付写入路径。派发到角色的工具集尚不存在，因此编辑工具会成为到达一个任何 Session 都无法使用的机制的唯一途径；服务 API 是那个工具将要调用的接缝。

## 影响

只有按当前修订提交，编辑才会被接受；运行中的队友在完成之前保留它加入时的说明与工具；[角色测试](../../../../packages/team/team-roles/tests/roles.spec.ts)固定了种子写入、重启、并发 compare-and-set、非法能力词、id 与键矛盾、挂载失败及其恢复、重置和提示词节，[agent 修订测试](../../../../packages/team/team-roles/tests/agent-revision.spec.ts)在 `role-developer` 下挂载真实 Agent、编辑该角色，并展示运行中的 Agent 保留旧的 persona 而之后的 Agent 读到新的 persona。编译出的行由[编译器测试](../../../../packages/team/team-roles/tests/compiler.spec.ts)表驱动覆盖。

名册规则现在属于 preset 注册表：`internal` 是唯一能把定义从名册中隐藏的字段，而且除了名册它不隐藏任何东西。[preset 注册表测试](../../../../packages/preset/agent-preset-registry/tests/registry.spec.ts)固定了内部 preset 仍可解析、读取和挂载。

部署新增了一个存储域和一段模型可见的提示词节。挂载 `team-roles` 的 Session 会读到一段固定文字，其可复用的请求前缀与不含该包的组合不再相同；[升级指南](../../../../docs/upgrade-guide/v0.3.0-rc.4/agent-team-roles-task-status/guide.zh.md)记录了这一点，以及 base bundle 挂载的那一行。

有意的缺口：角色无法删除（没有随包发布记录移除操作，私有删除路径在等待拥有该操作的特性），`capabilities.model` 被存储但不生成任何行，目前也还没有任何东西把角色分配给任务——这些属于派发工作，[任务 v3 提案](../../proposed/architecture/2026-12-18-team-task-v3-checkpoint-format.zh.md)以之作为前提。
