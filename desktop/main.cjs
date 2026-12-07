const { app, BrowserWindow, Menu } = require("electron");
const { spawn } = require("child_process");
const path = require("path");

let server;
let win;

function wwwDir() {
  if (app.isPackaged) return path.join(process.resourcesPath, "www");
  return path.join(__dirname, "www");
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, "server.mjs"), wwwDir()], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let buf = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("server did not start"));
    }, 15000);
    child.stdout.on("data", (chunk) => {
      buf += chunk.toString();
      const match = buf.match(/READY (\d+)/);
      if (!match || settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ child, port: Number(match[1]) });
    });
    child.stderr.on("data", (chunk) => process.stderr.write(chunk));
    child.on("exit", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`server exited ${code}`));
      }
    });
  });
}

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  server = await startServer();
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: "Still Life",
    backgroundColor: "#14120e",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.webContents.on("context-menu", (event) => event.preventDefault());
  await win.loadURL(`http://127.0.0.1:${server.port}/`);
});

app.on("window-all-closed", () => {
  if (server?.child) server.child.kill();
  app.quit();
});

app.on("before-quit", () => {
  if (server?.child) server.child.kill();
});
