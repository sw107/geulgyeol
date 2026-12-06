// Executes production main.cjs and preload with in-memory Electron/asset-server
// adapters. No app, socket, OS clipboard, document file or GUI is opened.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {EventEmitter}=require('node:events');
const desktop=path.resolve(__dirname,'..');
async function boot() {
  const origin='http://127.0.0.1:39877',listeners=new Map();
  let win,preload,reads=0,resolveReady,rejectReady;
  const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
  const unavailable=()=>{throw Error('native OS operation is outside this contract');};
  const app={setPath(){},getPath:()=>'/not-used-by-asset-server-adapter',
    requestSingleInstanceLock:()=>true,on(){},quit(){},whenReady:()=>Promise.resolve(),
    getVersion:()=> 'test-only',setAboutPanelOptions(){}};
  class Window extends EventEmitter {
    constructor(options) {
      super();win=this;this.destroyed=false;
      assert.equal(options.webPreferences.nodeIntegration,false);
      assert.equal(options.webPreferences.contextIsolation,true);
      preload=options.webPreferences.preload;
      assert.equal(typeof preload,'string');
      assert(path.isAbsolute(preload),'Electron preload path is absolute');
      this.webContents=new EventEmitter();
      Object.assign(this.webContents,{mainFrame:{url:'about:blank',frames:[]},
        send(){},setWindowOpenHandler(){}});
    }
    isDestroyed(){return this.destroyed;}
    async loadURL(url) {
      assert.equal(url,origin+'/');
      assert.equal(typeof listeners.get('baram:clipboard-text'),'function',
        'production startup installs the text reader before loading the window');
      const beforeNavigation={sender:this.webContents,senderFrame:this.webContents.mainFrame};
      listeners.get('baram:clipboard-text')(beforeNavigation);
      assert.equal(beforeNavigation.returnValue,null);
      this.webContents.mainFrame.url=url;
    }
    show(){resolveReady();}
    setDocumentEdited(){}
  }
  const electron={app,BrowserWindow:Window,
    clipboard:{readText(){reads++;return '붙이기🙂\n둘째';}},
    ipcMain:{on:(channel,handler)=>listeners.set(channel,handler),handle(){}},
    dialog:{showSaveDialog:unavailable,showOpenDialog:unavailable,showMessageBox:unavailable,
      showErrorBox:(_title,message)=>rejectReady(Error(message))},
    Menu:{buildFromTemplate:template=>template,setApplicationMenu(){}},
    session:{defaultSession:{webRequest:{onBeforeRequest(){}},
      setPermissionRequestHandler(){},setPermissionCheckHandler(){},on(){}}}};
  vm.runInNewContext(fs.readFileSync(path.join(desktop,'main.cjs'),'utf8'),{
    __dirname:desktop,process:{platform:'darwin',env:{}},Buffer,Uint8Array,URL,
    require:name=>name==='electron'?electron:name==='./profile-server.cjs'
      ?{startProfileServer:async()=>({origin,server:{close(){}}})}
      :name.startsWith('./')?require(path.join(desktop,name)):require(name),
  },{filename:path.join(desktop,'main.cjs')});
  await ready;
  let api;
  const event=()=>({sender:win.webContents,senderFrame:win.webContents.mainFrame});
  vm.runInNewContext(fs.readFileSync(preload,'utf8'),{
    require:name=>{assert.equal(name,'electron');return {
      contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'baram');api=value;}},
      ipcRenderer:{sendSync:channel=>{
        const handler=listeners.get(channel);assert.equal(typeof handler,'function');
        const request=event();handler(request);return request.returnValue;
      }},
    };},
  });
  return {api,win,listeners,event,reads:()=>reads,origin};
}
test('real host startup installs text clipboard IPC before window load and serves the production preload',async()=>{
  const host=await boot();
  assert.equal(host.reads(),0);
  assert.equal(host.api.clipboardText(),'붙이기🙂\n둘째');
  assert.equal(host.reads(),1);
});
test('startup-installed reader rejects other frames, navigation and destroyed windows before native reads',async()=>{
  const host=await boot(),read=host.listeners.get('baram:clipboard-text');
  for(const event of [{sender:{},senderFrame:host.win.webContents.mainFrame},
    {sender:host.win.webContents,senderFrame:{url:host.origin+'/'}}]) {
    read(event);assert.equal(event.returnValue,null);
  }
  host.win.webContents.mainFrame.url=host.origin+'/studio/';
  const navigated=host.event();read(navigated);assert.equal(navigated.returnValue,null);
  host.win.webContents.mainFrame.url=host.origin+'/';host.win.destroyed=true;
  const destroyed=host.event();read(destroyed);assert.equal(destroyed.returnValue,null);
  assert.equal(host.reads(),0);
});
