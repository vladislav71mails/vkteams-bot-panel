'use strict';
const {app,BrowserWindow,dialog,shell}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const http=require('node:http');
app.setName('VK Teams Bot Panel');
if(!app.requestSingleInstanceLock()){app.quit();process.exit(0);}
let mainWindow=null,server=null,quitting=false;
const PORT=18765,HOST='127.0.0.1',URL='http://'+HOST+':'+PORT;
function waitForHealth(timeoutMs=20000){
 const started=Date.now();
 return new Promise((resolve,reject)=>{
  const attempt=()=>{
   const req=http.get(URL+'/api/health',res=>{
    let raw='';res.setEncoding('utf8');res.on('data',c=>raw+=c);res.on('end',()=>{
     try{const data=JSON.parse(raw);if(data.ok&&data.storageWritable)return resolve(data);reject(new Error(data.storageError||'Хранилище недоступно'));}catch(e){if(Date.now()-started>timeoutMs)return reject(e);setTimeout(attempt,300);}
    });
   });
   req.setTimeout(1200,()=>req.destroy());
   req.on('error',()=>{if(Date.now()-started>timeoutMs)return reject(new Error('Локальный сервер не запустился. Возможно, порт '+PORT+' уже занят.'));setTimeout(attempt,300);});
  };attempt();
 });
}
function createWindow(){
 mainWindow=new BrowserWindow({width:1440,height:940,minWidth:980,minHeight:680,show:false,backgroundColor:'#f4f6fb',title:'VK Teams Bot Panel',autoHideMenuBar:true,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});
 mainWindow.webContents.setWindowOpenHandler(({url})=>{if(/^https?:\/\//i.test(url))shell.openExternal(url);return {action:'deny'};});
 mainWindow.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith(URL+'/')&&url!==URL+'/')event.preventDefault();});
 mainWindow.once('ready-to-show',()=>mainWindow.show());
 mainWindow.on('closed',()=>{mainWindow=null;});
 mainWindow.loadURL(URL);
}
app.on('second-instance',()=>{if(mainWindow){if(mainWindow.isMinimized())mainWindow.restore();mainWindow.focus();}});
app.whenReady().then(async()=>{
 try{
  const dataDir=path.join(app.getPath('appData'),'VK Teams Bot Panel','data');
  fs.mkdirSync(dataDir,{recursive:true});
  process.env.VKTEAMS_DATA_DIR=dataDir;process.env.HOST=HOST;process.env.PORT=String(PORT);
  server=require('./server.js');
  server.on('error',err=>{if(!quitting)dialog.showErrorBox('Не удалось запустить панель',err.code==='EADDRINUSE'?'Порт '+PORT+' уже занят. Закройте другую программу, использующую этот порт, и запустите панель снова.':err.message);});
  const health=await waitForHealth();
  console.log('Data directory:',health.storagePath);
  createWindow();
 }catch(err){dialog.showErrorBox('VK Teams Bot Panel',err.message||String(err));app.quit();}
});
app.on('before-quit',()=>{quitting=true;if(server&&server.listening){server.closeAllConnections?.();server.close();}});
app.on('window-all-closed',()=>app.quit());
app.on('activate',()=>{if(mainWindow===null&&server?.listening)createWindow();});
