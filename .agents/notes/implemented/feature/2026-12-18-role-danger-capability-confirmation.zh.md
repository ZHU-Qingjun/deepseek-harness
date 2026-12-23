# Agent Note: 扩大危险能力的角色编辑需要人的确认

Status: implemented

[English](2026-12-18-role-danger-capability-confirmation.md) | 中文

## 问题

角色的能力开关决定其 agent 可以触碰什么：`filesystem: 'readwrite'` 写文件，`bash: true` 运行 shell 命令，`web: true` 访问网络。提高其中任何一项都会扩大该角色之后每个 agent 在每个 Session 中可以做的事，而不经过另一次评审。记录通过服务方法编辑，因此扩大可能来自 Host 调用方、测试、将来的模型工具或客户端中的人——而没有任何东西区分“这是人的本意”与“某个调用方改了一个字段”。

反方向没有这种风险：降低能力收窄范围且可以撤销，因此要求确认只会训练人们不读就批准每一次编辑。

## 决策

确认是变更的属性而不是操作的属性，并且由服务——而不是客户端——决定是否需要确认。

**服务比较两条记录。** 在角色的串行槽内、写入任何内容之前，`update` 与 `reset` 计算存储记录与本次写入将要提交的记录的危险能力。危险集合为 `filesystem: 'readwrite'`、`bash: true` 与 `web: true`；`skills` 与 `model` 不在其中，因为读取技能目录不授予任何变更、模型选择也不改变可达范围。集合由 `teamRoleDangerousCapabilities` 计算，差值由 `addedDangerousCapabilities` 计算，两者都从 `packages/team/team-roles/src/types.ts` 导出。当提交记录的集合变大时，请求必须携带 `confirmAddedCapabilities` 并恰好指明新增的能力。不匹配——缺失列表、多写一个名字、重复的名字或过期对话框的列表——以 `team-roles/confirmation-required` 失败且不写入任何内容，存储记录及其 `revision` 保持不变。降低或保持集合、或只改 `name`、`description`、`instructions`，无需确认。

**拒绝以 `RemoteError` 过网。** 该错误码声明在请求类型旁的 `RemoteErrorDetailsMap` 中，details 为 `{ added, confirmed }`；导出的常量 `TEAM_ROLE_CONFIRMATION_REQUIRED` 为调用方和测试命名这个 wire code。只有 `RemoteError` 能到达客户端：Gateway 会把其他异常折叠为 `gateway/internal`，因此其余角色失败（`TEAM_ROLE_NOT_FOUND`、`TEAM_ROLE_STALE_REVISION`、`TEAM_ROLE_RECORD_INVALID`）保留各自的本地 `TeamRoleError` 错误码，此处不再重新归类。

**该规则覆盖 `reset`。** 恢复 `developer` 或 `tester` 的种子会授予 `bash` 和可写文件系统，因此重置也能像编辑一样扩大范围。重置按存储记录计算新增集合，并要求同样的确认。

**客户端拥有措辞，服务拥有规则。** `packages/client/ui-settings-team-roles` 中的角色编辑器用本地化文案为每项新增能力说明其后果，并显示 `RiskConfirmation` 对话框。扩大范围的编辑只需确认一次：卡片从它读到的角色得知本地草稿的新增集合，把已确认的清单随同一次保存一起提交，并把 Host 的拒绝当作后盾——按拒绝报告的能力打开对话框。重置无法得知种子的能力——它们属于 Host——因此它先尝试重置，收到带有新增集合的 `team-roles/confirmation-required` 后打开同一对话框，再重发已确认的重置。控制器把该拒绝呈现为 `{ next: 'confirm', added }` 结果，因此客户端无法因遗漏该步骤而扩大范围，也无需持有内置能力的副本。

**确认不是持久数据。** 角色记录是部署配置而不是 Session 状态，因此确认是调用方声明的前置条件而非记录字段。编辑本身仍是持久事实。

## 考虑过的替代方案

**仅在客户端确认。** 对话框会守住正式发布的 UI，而其他每个调用方——插件、脚本、将来的工具——都会绕过它。把规则放在服务中使得扩大范围无法跳过（除非谎报能力，而精确匹配会抓住这一点）。

**每次编辑都确认。** 一条规则，无需比较能力。人会不读就批准，确认不再意味着“这次扩大了范围”，而那唯一重要的编辑会埋在无害的编辑之中。

**禁止团队角色拥有危险能力。** 如果没有角色可以运行 shell 就不需要确认。它移除了这项功能存在的意义所在——`developer` 与 `tester` 都需要 shell——并会把部署推向一个根本没有记录的 preset。

**通过 `approval/request` 询问。** 审批机制已经会询问人并在某个 Session 日志中记录结果。角色编辑发生在任何 Session 之外，把配置决定记录到某个 Session 的日志里，要么需要凭空造一个 Session，要么把决定留在一份审计角色时没人会看的日志中。

**通过单独的 `confirmRoleChange` 调用要求确认。** 客户端在调用 `update` 之前先解决一个挑战。它为一个本可由同一请求携带的检查增加了第二个 remote 方法和令牌生命周期，而调用方仍可以让两次调用竞争，使挑战授权的是与提交时不同的记录修订。

**像其余角色失败那样用 `TeamRoleError` 错误码失败。** 该错误码永远无法离开 Host，因为 Gateway 只提升 `RemoteError`，于是没有客户端能按报告的能力打开对话框。

## 后果

扩大范围的角色写入现在除非调用方恰好指明新增的能力，否则失败。扩大流程是两次往返——拒绝和随后的已确认写入——而收窄或只改文字的编辑仍是一次。

拒绝的 details 让客户端不依赖 Host 的种子内容：恢复无需客户端持有内置能力的副本，以后加入危险集合的能力也会被抓住而无需改客户端。

确认疲劳是该检查的代价：把危险集合限制为三个开关正是让它保持意义的原因，以后新增第四个能力需要与此处排除项相同的论证。总是提交所有危险名称的工具满足了规则却谁也没问；该规则保护正式发布的 UI 和诚实的调用方，而不是说谎的调用方，精确匹配只防止低报变更。没有持久审计：编辑之后记录显示能力但不显示谁确认了它们——记录该历史将扩展 `team_roles` 域，本决策有意不含它。对话框的措辞属于客户端，因此新增能力必须在同一次变更中补充文案，否则对话框会指明一个它无法描述其影响的开关。

## 测试

`packages/team/team-roles/tests/roles.spec.ts` 覆盖拒绝及其 details、精确匹配的成功、部分、多余或重复的清单、降低与保持集合、只改文字的编辑，以及重置的情形。`packages/client/ui-settings-team-roles/tests/apply.client.spec.ts` 覆盖控制器的确认结果以及已确认清单仅在确认时进入请求；`page.client.spec.tsx` 覆盖扩大范围的编辑与扩大范围的恢复上的对话框。`scripts/generate-typert.ts` 按新的请求字段重新生成了 `team-roles` 的 Typert 产物，`gen-cordis-catalog` 刷新了 `docs/subsystems/agent-team.md` 的生成区段。本笔记的格式由 `verify-agent-note-format` 检查，其配对由 `verify-translation-pairing` 检查。
