# YouTube Vocabulary Helper

一个 Chrome 扩展插件，帮助您在观看 YouTube 视频时轻松收集生词并导入 Anki。

## 功能特性

- **智能字幕捕获**: 暂停视频时自动获取当前字幕
- **上下文展示**: 显示当前句子及前后各2句作为语境
- **点击选词**: 点击单词即可选中加入生词本
- **批量导出**: 一键导出为 CSV/TSV 格式，可直接导入 Anki
- **本地存储**: 生词保存在浏览器本地，不丢失
- **多视频统计**: 统计收集的单词数量和来源视频数

## 安装方法

1. 下载/克隆本项目到本地
2. 打开 Chrome，访问 `chrome://extensions/`
3. 开启右上角的「开发者模式」
4. 点击「加载已解压的扩展程序」
5. 选择项目文件夹 `anki-youtube-helper`

## 使用方法

1. 打开 YouTube 视频（确保视频有字幕）
2. 播放视频，想暂停时按下暂停键
3. 屏幕右下角会弹出词汇面板
4. 点击想要学习的单词（会高亮显示）
5. 点击 "Export to Anki" 导出到剪贴板
6. 打开 Anki，导入 CSV/TSV 文件

## 导入 Anki

导出的文件格式为 TSV，包含以下字段：

| 字段 | 说明 |
|------|------|
| word | 单词 |
| sentence | 当前句子 |
| context | 上下文（前后句子） |
| source | 视频来源 |

在 Anki 中导入时，选择分隔符为 Tab。

## 项目结构

```
anki-youtube-helper/
├── manifest.json    # 扩展配置文件
├── content.js       # 内容脚本（字幕捕获、UI 面板）
├── style.css        # 面板样式
├── popup.html       # 扩展弹出页面
├── popup.js         # 弹出页面逻辑
├── popup.css        # 弹出页面样式
├── background.js    # 后台服务脚本
├── utils.js         # 工具函数
└── README.md        # 说明文档
```

## 工作原理

1. **字幕获取**: 通过解析 YouTube 页面中的 JavaScript 获取字幕 XML 地址
2. **时间同步**: 根据视频当前播放时间找到对应字幕
3. **词汇选择**: 点击单词添加到待导出列表
4. **数据存储**: 使用 chrome.storage.local 保存数据
5. **导出功能**: 生成 TSV 格式，支持 Anki 直接导入

## 注意事项

- 需要视频开启字幕功能
- 仅支持 YouTube 自动生成的字幕或用户上传的字幕
- 首次使用可能需要等待几秒加载字幕
- 导出后生词会清空，请及时导入 Anki

## License

MIT
