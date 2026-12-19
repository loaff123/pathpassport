# PathPassport 简体中文说明

PathPassport 是一个只读的跨平台文件名与 ZIP 名称冲突检查工具。适合在发布压缩包、迁移目录或让 Windows 同事克隆项目之前，先确认命名风险。

这是 0.1.0 开源版，采用 MIT 许可。尚未发布到 npm 注册表。

**[在线检查文件名与 ZIP 路径](https://loaff123.github.io/pathpassport/)** · [English](../README.md)

## 使用

需要 Node.js 22 或更新版本。在源码目录运行 `npm ci`、`npm test`、`npm run check`、`npm run build`。构建后，CLI 不需要第三方运行时依赖。

- `node dist/cli.js demo`：运行内置合成示例
- `node dist/cli.js manifest examples/demo-paths.json --format json`：检查 JSON 路径清单
- `node dist/cli.js zip release.zip --profile portable --format html`：检查 ZIP 名称元数据
- `node dist/cli.js directory ./project`：只读枚举目录，不读取文件内容
- `node dist/cli.js git ./repository`：检查 Git 索引里的路径，不包含未跟踪文件

浏览器可打开 `site-dist/PathPassport-Offline.html`。应用无需账号、服务器或联网；浏览器需允许本地 HTML 脚本运行。托管演示可公开访问。

结果写入标准输出。退出码 0 表示没有发现已建模的问题；1 表示存在错误或警告；2 表示检查不完整或输入错误。示例有意返回 1。

## 清单与命名

输入为 JSON 字符串数组，例如 `["src/main.ts", "README.md"]`；也支持 `{"paths": [...]}` 或包含 `path` 和可选 `kind` 的对象。`kind` 可为 `file`、`directory`、`symlink`。路径内的换行需要 JSON 转义，不会按行拆分。

会检查 Windows 禁用字符、保留设备名、末尾空格/点、ASCII 大小写冲突、隐含父目录、精确重复条目、文件/目录冲突、绝对路径、路径穿越、NUL 以及 Unicode 风险。Portable 模式额外检查常见的 UTF-8 字节长度预算。可选目标根目录用于提示旧式路径长度风险，绝不是“所有 Windows 路径最多 260 字符”。

## 重要限制

- 不解压、不提取、不改名、不删除，不跟随符号链接
- ZIP 只支持经典单磁盘格式、存储或 deflate 方法，以及 ASCII 或明确标记为 UTF-8 的名称
- ZIP64、加密、未知编码、替代 Unicode 路径字段、损坏元数据或超出限额均显示“检查不完整”，不会显示通过
- 128 MiB ZIP、8 MiB 清单/元数据、20,000 条目、每条路径 4,096 UTF-16 单元、256 层路径组件、50,000 组发现
- 界面最多展示 200 组发现和 200 条路径；导出包含全部已检查结果
- Unicode 大小写和 NFC 等价是“潜在风险”提示，并不模拟 NTFS/APFS。Windows 不会自动规范化文件名
- 不检查压缩内容、CRC 校验和、恶意软件、权限或符号链接目标。名称元数据完整不代表压缩包有效
- 目录扫描不是原子快照；请扫描稳定的目录树

应用本身没有后端、上传、遥测、外部字体或默认持久化。处理在当前浏览器内存中完成。导出的 JSON/HTML 含文件名及可选根目录，分享前请审阅；清空界面不等同于安全擦除内存。

`pre-commit-hooks` 与 `CrossRename` 已提供相邻能力。此项目的价值是完整目录/压缩包的只读解释型检查和便携报告，而非声称发明文件名校验算法。英文 README 含对应项目及微软官方规则链接。

实际验证范围见 QA.md；跨平台 CI 已配置，但不能视为已经在 Windows 运行通过。
