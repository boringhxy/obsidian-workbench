# Obsidian 工作台

一个直接在 Obsidian 中操作的个人工作台，把**方向、项目和具体任务**连在一起，通过独立的 [Remindian](https://github.com/Santofer/Remindian) 应用连接 Apple 提醒事项。

当前插件版本 **3.3.0**。这是项目源码与接入设计，不是 Obsidian 官方插件，也未申报社区插件市场。仓库使用合成示例，不包含个人知识库、真实任务、同步账号配置或提醒事项索引。

## 3.3 使用说明

- 在侧栏切换首页、日程、项目、学习、书房、专注、知识积累和设置。科研项目可管理文献、史料、章节、研究问题、反馈和日志。
- 微信读书需要 Obsidian 1.11.4 或以上版本的密钥库。在阅读书房选择「连接微信读书」，从[官方授权页](https://weread.qq.com/r/weread-skills)获取密钥后在弹窗验证。请勿提交密钥和 data.json。
- 「同步全部」读取整个电子书架（包括私密书籍，不含有声专辑），更新进度并补充新划线和想法。支持停止。只想添加指定书籍时，请使用连接弹窗。
- 从工作台设置恢复已归档或删除的项目。删除任务可能经 Remindian 同步到提醒事项。
- TiTi 计时控制需要 macOS 辅助程序。在仓库根目录运行 `swiftc TiTiClock.swift -o TiTiClock`，把生成的 TiTiClock 复制到插件目录并按需授权辅助功能。基础安装包不含该程序。实际控制效果取决于 TiTi 界面与系统权限。

## 2.0 使用说明（历史版本）

- 在「专注与日志」开始自由计时，或点击待办下的「计时」。结束后按日、周、30 天或 90 天查看实际用时。在「时长与补记」设置计划分钟数。
- TiTi 采用本地快照。在「更新快照」按行填写 `[ ] 任务` 或 `[x] 任务`，保存会替换快照。可手动补记 TiTi 时段。没有实时读取、回写或自动导入历史日志。
- 详情中可确认删除待办。删除保留计时历史，Remindian 可能将删除同步到苹果设备。
- 韩语打卡使用已有的专用计划笔记，日期和格式见架构说明。升级时保留自己的 data.json。请勿提交该文件或私人笔记。

## 能做什么

- **今日任务**：按日期查看，添加、编辑和勾选；支持具体时间与优先级。
- **各方向推进**：默认学术研究、语言学习、个人管理、实习与发展；允许自建方向。
- **项目与学习进度**：记录当前阶段、开始日期、目标完成日期、下一步完成日期与时间；卡片显示剩余天数，可将下一步带入任务表单。
- **近期计划**：集中查看已过期及未来7天的项目目标与下一步安排。
- **同一份任务**：首页与项目共用一条 Markdown 任务，完成数量自动汇总。
- **打开即见**：插件加载后打开首页，也可从侧栏图标或命令面板进入。
- **白天／黑夜**：独立配色跟随 Obsidian 外观，以 `#B4513F`、`#D9B2A7`、`#2D2B2A` 为基础，搭配宋体标题与轻微纸感。
- **后台启动同步工具**：保存或勾选任务后检查Remindian，未运行时后台启动；可在工作台设置关闭此行为。启动失败不影响任务保存。
- **提醒事项接入**：通过 Remindian 同步，显示最近同步记录；编号不会进入提醒标题，内部标签不写进提醒备注。

任务复选框保存于 `工具/个人工作台/待办收件箱.md`；项目进度保存于插件 `data.json`。长期目标属于项目，具体可以做完的一件事属于任务。“下一步”文字不会自动变成提醒。

## 安装到 Obsidian

需要 Obsidian 1.5.0 或更新版本。Apple 提醒事项与 TiTi 控制需要 macOS；其他系统可使用工作台主体，macOS专属按钮不可用。

1. 下载仓库，在 Obsidian 中关闭应用。
2. 使用 Python 3.10+运行安装检查；把示例路径换成自己的现有知识库：

```sh
python3 scripts/install.py --vault "/path/to/your/vault" --dry-run
python3 scripts/install.py --vault "/path/to/your/vault"
```

3. 重新打开 Obsidian，允许本地社区插件加载。命令面板中搜索“打开我的工作台”。

安装器会备份被修改的文件，只复制 `main.js`、`styles.css`、`manifest.json`，增加启用项，并在任务源不存在时创建空笔记。**已有任务和插件进度不会被覆盖。**安装前的快照在 `.obsidian/yu-workbench-backups/` 中。

也可以手动把这三个文件放入 `<vault>/.obsidian/plugins/yu-workbench/`，再在社区插件设置中启用。

## 接入 Apple 提醒事项

先阅读 [接入与排错说明](docs/reminders.md)，在 Remindian 中选择自己的知识库并完成系统授权。安装器不能代替系统访问授权。

配置好单独的“工作台”清单、文件夹范围和正式同步配置后，可选择让安装器启用时间、闹钟、自动同步，并迁移旧格式编号：

```sh
python3 scripts/install.py --vault "/path/to/your/vault" --enable-reminders --profile-name "工作台" --dry-run
python3 scripts/install.py --vault "/path/to/your/vault" --enable-reminders --profile-name "工作台"
```

实际写入前应退出 Obsidian 和 Remindian。重新打开两个应用，手动点一次 Remindian 主窗口右上角的 **Sync Now**，再核对一条真实任务。

**已在参考部署中验证：**Obsidian任务进入提醒事项、完成状态写回真实笔记、简洁标题同步。具体时间解析已测试；各种日期／优先级回写、系统通知准点响起和原生备注显示仍需按自己的环境验收。工作台备注目前只承诺保存在工作台；提醒事项端新建任务导入默认关闭。

## 预览与开发

```sh
python3 scripts/build.py
npm test
```

构建输出位于 `dist/`：插件安装ZIP、白天预览与黑夜预览。直接打开预览HTML即可体验；**预览只写浏览器本地存储，不连接真实Obsidian或提醒事项**。

测试仅使用仓库中的合成示例和临时目录，不需要个人知识库、GitHub令牌或Remindian权限。Node.js 20+及Python 3.10+即可，无需安装第三方运行依赖。

## 设计与维护文档

- [架构与数据设计](docs/architecture.md)
- [提醒事项配置、同步边界与排错](docs/reminders.md)
- [版本更新日志](CHANGELOG.md)
- [贡献与维护约定](CONTRIBUTING.md)
- [隐私与发布检查](docs/privacy.md)
- [误同步残留的事故记录与清理工具](docs/incident-reminder-import.md)

Remindian 是独立项目，本仓库不打包其程序、源码、账号配置或运行索引。仓库暂未指定开源许可证；上传到GitHub不等于授予开放使用许可。

## 上传到自己的GitHub

仓库已初始化为Git。完成GitHub CLI登录后执行：

```sh
gh auth login --hostname github.com --web
sh scripts/publish.sh
```

脚本默认在当前登录账号下创建私有的`obsidian-workbench`仓库并推送main及版本标签；不强制覆盖远端历史。已有origin指向其他仓库时会停止。也可传入其他仓库名称。
