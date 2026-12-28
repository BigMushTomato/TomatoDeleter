# 🍅 TomatoDeleter

Too many ChatGPT conversations cluttering your sidebar? Let Tomato help you archive or delete unwanted chats in batches while keeping the ones that matter.

[Download v1.0.0](https://github.com/BigMushTomato/TomatoDeleter/releases/download/v1.0.0/TomatoDeleter-v1.0.0.zip) · [中文说明](#中文说明) · [Privacy](PRIVACY.md) · [MIT License](LICENSE)

## Install in Chrome

1. Download the ZIP above and extract it to a folder you plan to keep.
2. Open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**.
3. Choose the extracted folder containing `manifest.json`. Chrome lists the extension as **TomatoChatDeleter**.
4. Refresh [ChatGPT](https://chatgpt.com/) and open the sidebar. Drag the panel by its header. Click **−** to fold it into a draggable tomato. Click the tomato to reopen it.

## Clean up your sidebar

1. Scroll to load the chats you want. Tomato can only find conversations the sidebar has loaded. Choose **All chats**, **Pinned**, **Projects** or **Recents**.
2. Click **Clear** to start fresh. Search by title, then check individual rows or click **Select Filtered**. **Invert** reverses the selection in the current view.
3. Check the selected count before confirming **Archive** or **Delete**. Changing the search can hide previously selected chats without deselecting them. Changing the group clears the selection.

**Deletion is permanent.** Try archiving first if unsure. Delete handles up to 100 chats per batch. **Stop** interrupts processing but cannot undo completed actions. Keep the tab open and avoid using chat menus while a batch runs. Check the panel log for failures.

This independent extension uses ChatGPT's visible menus. Site changes can break those interactions. It is unaffiliated with OpenAI.

## 中文说明

聊天记录太多？用小番茄按标题筛选，批量归档或删除选中的对话。

### 安装

1. [下载 v1.0.0 安装包](https://github.com/BigMushTomato/TomatoDeleter/releases/download/v1.0.0/TomatoDeleter-v1.0.0.zip)，解压到准备长期保留的文件夹。
2. 打开 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的文件夹。扩展显示名为 TomatoChatDeleter。
3. 刷新 [ChatGPT](https://chatgpt.com/)，展开侧边栏。拖动标题栏可移动面板，点击 **−** 可折叠成小番茄。小番茄也可以拖动，单击即可展开。

### 使用

1. 滚动侧边栏加载目标对话。插件只能识别侧边栏已加载的聊天。可按全部、置顶、项目或最近对话分组。
2. 点击 **Clear** 清空勾选，搜索标题后逐条勾选，或用 **Select Filtered** 选中筛选结果。**Invert** 可反选。
3. 修改搜索词可能隐藏已选中的对话，切换分组会清空选择。确认选中数量后，再点击 **Archive** 归档或 **Delete** 删除。

**删除无法撤销，每批最多删除 100 条。** 拿不准时建议先归档。处理期间请保持页面打开，避免同时操作聊天菜单。**Stop** 可中止后续处理，已完成的操作无法撤回。请查看面板日志确认结果。

本项目由独立开发者维护，与 OpenAI 无隶属关系。ChatGPT 网页改版可能影响菜单操作。

## Development

With Node.js and Google Chrome installed, run the following from the repository root. The browser test uses a simulated sidebar and does not access your account.

```sh
npm install --no-save --package-lock=false playwright
node --test tests/*.test.js
```

Please remove chat titles, account details and private links before [reporting a bug](https://github.com/BigMushTomato/TomatoDeleter/issues).
