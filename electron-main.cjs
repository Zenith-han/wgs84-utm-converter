const { app, BrowserWindow, Menu, dialog } = require("electron");
const path = require("node:path");

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1180,
    minHeight: 760,
    title: "坐标转换工具",
    backgroundColor: "#f5f7fa",
    icon: path.join(__dirname, "assets", "app-icon.ico"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  Menu.setApplicationMenu(null);
  win.on("close", (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: "question",
      title: "确认退出",
      message: "确定要关闭坐标转换工具吗？",
      detail: "未导出的结果和当前导入配置将不会保留。",
      buttons: ["取消", "退出"],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });
    if (choice !== 1) event.preventDefault();
  });
  win.loadFile(path.join(__dirname, "index.html"));
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
