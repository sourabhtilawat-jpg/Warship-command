// Electron shell for WARSHIP COMMAND: loads the self-contained solo / room-code bundle (the real server code runs inside the window).
const { app, BrowserWindow, Menu, session, shell } = require('electron');
const path = require('path');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
function create() {
  const win = new BrowserWindow({ width: 1280, height: 720, minWidth: 800, minHeight: 480, backgroundColor: '#06121c', title: 'WARSHIP COMMAND', autoHideMenuBar: true, fullscreen: true, fullscreenable: true, icon: path.join(__dirname, 'build', 'icon.png'), webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'fullscreen', 'pointerLock', 'clipboard-sanitized-write'].includes(perm))); // microphone for push-to-talk
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && (i.key === 'F11' || (i.key === 'Escape' && win.isFullScreen() && i.shift))) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
}
app.whenReady().then(create); app.on('window-all-closed', () => app.quit());
