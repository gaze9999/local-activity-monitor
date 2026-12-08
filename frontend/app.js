"use strict";
function createPageMetrics(){
  const values={ttfb:null,fcp:null,lcp:null,cls:null,longTasks:null,maxTask:null,interaction:null,firstData:null};let firstShift=0,lastShift=0,session=0;
  return {support(type){if(type==="layout-shift")values.cls=0;if(type==="longtask"){values.longTasks=0;values.maxTask=0;}},consume(type,entries,firstHidden=Infinity){for(const entry of entries){
    if(type==="navigation")values.ttfb=entry.responseStart;
    if(type==="paint"&&entry.name==="first-contentful-paint"&&entry.startTime<firstHidden)values.fcp=entry.startTime;
    if(type==="largest-contentful-paint"&&entry.startTime<firstHidden)values.lcp=entry.startTime;
    if(type==="layout-shift"&&!entry.hadRecentInput){if(entry.startTime-lastShift<1000&&entry.startTime-firstShift<5000)session+=entry.value;else{session=entry.value;firstShift=entry.startTime;}lastShift=entry.startTime;values.cls=Math.max(values.cls??0,session);}
    if(type==="longtask"){values.longTasks=(values.longTasks??0)+1;values.maxTask=Math.max(values.maxTask??0,entry.duration);}
    if(type==="event"&&entry.interactionId>0)values.interaction=Math.max(values.interaction??0,entry.duration);
  }},firstData(time){values.firstData??=time;},snapshot(){return {...values};}};
}
const pageMetrics=createPageMetrics(),pageMetricObservers=[];
let firstHiddenAt=document.visibilityState==="hidden"?0:Infinity;
function updatePageMetrics(){for(const el of document.querySelectorAll("[data-page-metric]")){const key=el.dataset.pageMetric,value=pageMetrics.snapshot()[key];updateText(el,value==null?ui("尚無樣本或瀏覽器不支援"):key==="cls"?fmt(Math.round(value*10000)/10000):key==="longTasks"?fmt(value):measure(value,"ms"));}}
if(typeof PerformanceObserver==="function")for(const type of ["navigation","paint","largest-contentful-paint","layout-shift","longtask","event"]){
  if(!(PerformanceObserver.supportedEntryTypes||[]).includes(type))continue;
  try{const observer=new PerformanceObserver(list=>{pageMetrics.consume(type,list.getEntries(),firstHiddenAt);updatePageMetrics();});observer.observe(type==="event"?{type,buffered:true,durationThreshold:16}:{type,buffered:true});pageMetrics.support(type);pageMetricObservers.push([type,observer]);}catch{}
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&firstHiddenAt===Infinity){firstHiddenAt=performance.now();for(const [type,observer]of pageMetricObservers)pageMetrics.consume(type,observer.takeRecords(),firstHiddenAt);}});
function pagePerformanceRows(){const help=ui("目前頁面載入後的本機樣本, 重新載入後重算, 不送至伺服器"),rows=[];for(const [key,label]of [["ttfb","TTFB"],["fcp","FCP"],["lcp","LCP"],["cls","CLS"],["firstData","首次資料呈現"],["longTasks","長任務數"],["maxTask","最長主執行緒任務"],["interaction","最慢互動 (Event Timing)"]]){const value=node("span");value.dataset.pageMetric=key;rows.push([ui(label),value,key==="interaction"?ui("瀏覽器已回報互動中的最大延遲, 不是 INP 分數"):help]);}return rows;}
const preferenceKey="local-activity-monitor.preferences.v1";
let dragEnabled=false;
let preferences={};try{preferences=JSON.parse(localStorage.getItem(preferenceKey)||"{}");if(!preferences||typeof preferences!=="object"||Array.isArray(preferences))preferences={};}catch{}
preferences.contentMasking=typeof preferences.contentMasking==="boolean"?preferences.contentMasking:preferences.sqlMasking!==false;preferences.sqlMasking=preferences.contentMasking;
const pointerActions={back:"返回",forward:"前進",refresh:"重新整理",copy:"複製",selectAll:"全選"};
const presentationDefaults={numberNotation:"standard",tagGroups:false,tagOutline:true,badgeGroups:false,badgeOutline:true,virtualScroll:false,notificationPosition:"bottom-end",notificationHistory:100,notificationBell:false,inputEnabled:false,contextMenu:true,virtualGamepad:"auto",virtualGamepadPosition:"right"};
function validPresentationOption(key,value){if(typeof presentationDefaults[key]==="boolean")return typeof value==="boolean";if(key==="numberNotation")return ["standard","compact","scientific","engineering"].includes(value);if(key==="notificationPosition")return /^(top|middle|bottom)-(start|center|end)$/.test(value);if(key==="notificationHistory")return Number.isInteger(value)&&value>=0&&value<=1000;if(key==="virtualGamepad")return ["auto","on","off"].includes(value);if(key==="virtualGamepadPosition")return ["left","right"].includes(value);if(key==="contextMenuOrder"||key==="contextMenuHidden")return Array.isArray(value)&&value.length<=5&&value.every(item=>Object.hasOwn(pointerActions,item))&&new Set(value).size===value.length;if(key==="mouseBindings")return value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).every(item=>["middle","back","forward"].includes(item))&&Object.values(value).every(item=>item===null||Object.hasOwn(pointerActions,item));return ["keyboardBindings","gamepadBindings"].includes(key)&&validInputBindings(key,value);}
let presentation={...presentationDefaults};for(const [key,value]of Object.entries(preferences.presentation||{}))if(validPresentationOption(key,value))presentation[key]=value;
function validInputBindings(type,value){
  const defaults=type==="keyboardBindings"?{up:"Alt+ArrowUp",down:"Alt+ArrowDown",left:"Alt+ArrowLeft",right:"Alt+ArrowRight",confirm:"Alt+Enter",back:"Alt+Escape"}:{up:12,down:13,left:14,right:15,confirm:0,back:1};
  if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(key=>!Object.hasOwn(defaults,key)))return false;
  const values=Object.values({...defaults,...value});if(type==="gamepadBindings")return values.every(item=>Number.isInteger(item)&&item>=0&&item<=31)&&new Set(values).size===values.length;
  if(values.some(item=>typeof item!=="string"||item.length>60||!/^(?:(?:Control|Alt|Shift|Meta)\+)*[A-Z][A-Za-z0-9]+$/.test(item)||new Set(item.split("+")).size!==item.split("+").length))return false;
  const normalized=values.map(item=>{const parts=item.split("+"),code=parts.pop();return [...["Control","Alt","Shift","Meta"].filter(modifier=>parts.includes(modifier)),code].join("+");});return new Set(normalized).size===values.length;
}

preferences.presentation=presentation;
let inputNavigation,contextMenuInput,mouseInput,virtualInput;
function disposeInputBindings(){inputNavigation?.destroy();contextMenuInput?.destroy();mouseInput?.destroy();virtualInput?.destroy();inputNavigation=contextMenuInput=mouseInput=virtualInput=null;}
async function pointerAction(action,target){
  const modal=target?.closest('dialog[open]')||document.activeElement?.closest('dialog[open]')||[...document.querySelectorAll('dialog[open]')].at(-1);
  if(action==="back"){if(modal){if(modal.id==="detail-dialog"&&!$("detail-back").disabled)$("detail-back").click();else if(modal.dispatchEvent(new Event("cancel",{cancelable:true})))modal.close();}else history.back();}
  else if(action==="forward")history.forward();
  else if(action==="refresh"){refresh();if(!$("view-logs").hidden)loadLogs();}
  else if(action==="copy"){const selection=getSelection()?.toString(),text=selection||target?.closest('.payload,.wb-output,.metadata-field,td,th,.highlight-card')?.textContent||target?.textContent||"";try{await navigator.clipboard.writeText(text.slice(0,1000000));feedback("settings-message",ui("已複製"));}catch{feedback("settings-message",ui("複製失敗"),"error");}}
  else if(action==="selectAll"){const area=modal?.querySelector('.modal-content,.settings-content')||modal||document.querySelector('main'),range=document.createRange();range.selectNodeContents(area);getSelection().removeAllRanges();getSelection().addRange(range);}
}
function applyInputBindings(){
  disposeInputBindings();const context=WorkbenchUI.createContext({locale});inputNavigation=WorkbenchUI.bindGamepad?.(document.body,{enabled:presentation.inputEnabled,keyboardBindings:presentation.keyboardBindings||{},gamepadBindings:presentation.gamepadBindings||{},context});
  const order=[...(presentation.contextMenuOrder||[]),...Object.keys(pointerActions)].filter((key,index,items)=>items.indexOf(key)===index);
  contextMenuInput=WorkbenchUI.bindContextMenu?.(document.body,{enabled:presentation.contextMenu,label:ui("右鍵選單"),context,items:target=>order.filter(key=>!presentation.contextMenuHidden?.includes(key)).map(key=>({label:ui(pointerActions[key]),action:()=>pointerAction(key,target)}))});
  mouseInput=WorkbenchUI.bindMouse?.(document.body,{bindings:presentation.mouseBindings||{},onAction:pointerAction,context});
  if(inputNavigation?.dispatch)virtualInput=WorkbenchUI.createVirtualGamepad?.(document.body,{mode:presentation.virtualGamepad,position:presentation.virtualGamepadPosition,label:ui("觸控手把"),labels:Object.fromEntries(Object.entries({up:"向上",down:"向下",left:"向左",right:"向右",confirm:"確認",back:"返回"}).map(([key,label])=>[key,ui(label)])),onAction:action=>inputNavigation.dispatch(action),context});
}
let contentMaskVersion=0;
function contentMasked(){return preferences.contentMasking!==false;}
function editableCopy(value){return typeof value==="string"&&value===value.trim()&&value.length>=2&&value.length<=400&&/[A-Za-z\u3400-\u9fff]/.test(value)&&!/^(?:ms|px|bytes|tokens|分鐘|小時|秒鐘|\d+\s*(?:筆|項|秒|分鐘|小時|天))$/i.test(value);}
preferences.copy=Object.fromEntries(Object.entries(preferences.copy||{}).filter(([key,value])=>editableCopy(key)&&typeof value==="string"&&value.length<=400).slice(0,500));
const readableCopyKeys={"程式版本":"LAM 版本","程序位元數":"執行架構"," · 觀察來源":" · 資料來源"," 觀察開關":" 檢查開關","Git 觀察已關閉":"Git 檢查已關閉","Log 觀察已停用":"Log 檢查已停用","Log 觀察與程式事件保存":"Log 檢查與程式事件保存","SQL 操作觀察已停用":"SQL 操作檢查已停用","技能文件觀察已關閉":"技能文件檢查已關閉","介面偏好保存在此瀏覽器, 工具用途由觀察設定管理":"介面偏好保存在此瀏覽器, 工具用途由檢查設定管理","保存外觀, 觀察開關, 顯示數量, 圖表, 表格, Tab 順序與介面文字":"保存外觀, 檢查開關, 顯示數量, 圖表, 表格, Tab 順序與介面文字","啟用或停用此觀察項目, 不會修改來源紀錄":"啟用或停用此檢查項目, 不會修改來源紀錄","啟用的觀察項目":"啟用的檢查項目","將套用外觀, 觀察開關, 顯示數量, 圖表, 表格與介面文字. Jev 紀錄將設為 ":"將套用外觀, 檢查開關, 顯示數量, 圖表, 表格與介面文字. Jev 紀錄將設為 ","對話與工具錯誤觀察已停用":"對話與工具錯誤檢查已停用","工作觀察台":"工作檢查台","工具紀錄超過每個 session 或整體保留上限時, 移除舊資料的累計筆數. 重新建立 Codex 觀察後重新累積":"工具紀錄超過每個 session 或整體保留上限時, 移除舊資料的累計筆數. 重新建立 Codex 檢查後重新累積","已觀察到開始與結束的工作時間加總. 尚在執行的工作持續計時, 缺少起始紀錄時顯示 --":"已取得開始與結束的工作時間加總. 尚在執行的工作持續計時, 缺少起始紀錄時顯示 --","本機觀察統計":"本機活動統計","查看診斷與觀察程式事件":"查看診斷與監測程式事件","此頁使用目前已載入的觀測資料":"此頁使用目前已載入的檢查資料","此項觀察已關閉":"此項檢查已關閉","目前 Codex 觀察累計讀取的 session 位元組數, 包含初次尾端, 增量與狀態回查. 重新建立 Codex 觀察後重新累積":"目前 Codex 檢查累計讀取的 session 位元組數, 包含初次尾端, 增量與狀態回查. 重新建立 Codex 檢查後重新累積","統計觀察已關閉":"統計檢查已關閉","觀察來源":"資料來源","觀察來源與讀取狀態":"資料來源與讀取狀態","觀察分類":"檢查分類","觀察已關閉":"檢查已關閉","觀察程式":"監測程式","觀察設定已套用":"檢查設定已套用","觀察設定或介面文字格式無效":"檢查設定或介面文字格式無效","觀察開關":"檢查開關","觀察項目":"檢查項目","MCP 觀察":"MCP 檢查","資料觀察":"資料檢查","啟用需要的觀察項目, 停用後會停止對應資料的讀取與辨識":"啟用需要的檢查項目, 停用後會停止對應資料的讀取與辨識","這裡控制來源是否產生紀錄. 與本程式的資料觀察開關分開設定":"這裡控制來源是否產生紀錄. 與本程式的資料檢查開關分開設定","已觀測":"已檢查","最後觀測":"最後檢查","來源回報的額度使用百分比, 保留原始視窗長度與觀測時間":"來源回報的額度使用百分比, 保留原始視窗長度與最近檢查時間","已觀察到開始與結束的工作時間加總. 尚在執行的工作持續計時":"已取得開始與結束的工作時間加總. 尚在執行的工作持續計時","只觀察可辨識的工具 SQL 操作與來源提供的 SQL 診斷. 0 表示目前載入範圍沒有紀錄":"只檢查可辨識的工具 SQL 操作與來源提供的 SQL 診斷. 0 表示目前載入範圍沒有紀錄","外觀, 語言, 顯示數量, 所有排序, 圖表, 表格, 介面文字與觀察設定都會還原. Jev 紀錄會停用, 已有觀察紀錄保留":"外觀, 語言, 顯示數量, 所有排序, 圖表, 表格, 介面文字與檢查設定都會還原. Jev 紀錄會停用, 已有檢查紀錄保留","依來源名稱與已觀察到的工具名稱分類":"依來源名稱與已取得的工具名稱分類","第 1 百分位數, 約有 1% 樣本不超過此值. 使用線性內插, 搭配平均值與 P99 觀察分布":"第 1 百分位數, 約有 1% 樣本不超過此值. 使用線性內插, 搭配平均值與 P99 檢查分布","外觀, 語言, 顯示數量, 所有排序, 圖表, 表格, 介面文字與觀察設定都會還原. Jev 紀錄會啟用, 已有觀察紀錄保留":"外觀, 語言, 顯示數量, 所有排序, 圖表, 表格, 介面文字與檢查設定都會還原. Jev 紀錄會啟用, 已有檢查紀錄保留","外觀, 語言, 顯示數量, 排序, 圖表, 表格, 介面文字與觀察設定都會還原":"外觀, 語言, 顯示數量, 排序, 圖表, 表格, 介面文字與檢查設定都會還原","將套用外觀, 觀察開關, 顯示數量, 圖表, 表格與介面文字":"將套用外觀, 檢查開關, 顯示數量, 圖表, 表格與介面文字","已載入的觀測資料":"已載入的檢查資料","觀察停用":"檢查停用","觀察摘要":"活動摘要","從目前 MCP 設定取得啟用的來源名稱與用途, 再合併已觀察到的呼叫來源. 只選取顯示需要的欄位, 不顯示啟動參數與憑證":"從目前 MCP 設定取得啟用的來源名稱與用途, 再合併已取得的呼叫來源. 只選取顯示需要的欄位, 不顯示啟動參數與憑證","來源已載入的觀測資料. 下方列出可取得的欄位, 讀取結果與上限":"來源已載入的檢查資料. 下方列出可取得的欄位, 讀取結果與上限","本機觀察":"本機檢查","觀察已暫停":"檢查已暫停","依本機紀錄觀察 Codex 連線, 最近 5 分鐘有模型回報時顯示最近有回應":"最近 5 分鐘有模型用量回報時顯示已連線, 閒置或缺少紀錄時保留對應狀態","觀測時間":"最近檢查時間"};
Object.assign(readableCopyKeys,{"瀏覽器已回報互動中的最大延遲, 不是 INP 分數":"瀏覽器已回報互動的最大延遲 (Event Timing)","啟用或停用此觀察項目, 不會修改來源紀錄":"啟用或停用此檢查項目","啟用或停用此檢查項目, 不會修改來源紀錄":"啟用或停用此檢查項目","額度取自最後讀取的來源紀錄, 不會隨時間推估用量. 到達重設時間後等待新的來源回報":"額度採來源最近紀錄, 重設後由來源更新","啟用或停用指定資料的讀取與辨識, 不會修改來源紀錄":"設定指定資料的讀取與辨識","技能文件讀取的觀察時間, 工具回傳時間另列, 不代表技能執行完成":"技能文件的讀取時間, 工具回傳時間另列","依已記錄的工具與排程資訊顯示, 不代表目前模式或 Goal 狀態":"依歷史工具呼叫與排程紀錄辨識的對話用途","讀取既有模型 API 診斷 metadata, 不修改來源紀錄設定":"讀取既有模型 API 診斷資訊","套用到訊息, 工具執行回覆, SQL, 錯誤與 Context 的按需明細, 不修改來源或歷史快照":"設定訊息、工具回覆、SQL、錯誤與 Context 明細的遮蔽顯示"});
Object.assign(readableCopyKeys,{" · Tab 設定":" · 設定","此 Tab 的表格":"表格","依資料庫保存範圍分頁查詢, 不受目前畫面工作集合筆數限制":"依資料庫保存範圍分頁查詢"});
Object.assign(readableCopyKeys,{"本地文件與設定":"本機文件與設定","本地文件":"本機文件","還原圖表配置":"還原圖表布局","程序累計 CPU (ms)":"LAM 累計 CPU (ms)","程序記憶體 (bytes)":"LAM 記憶體 (bytes)","程序記憶體":"LAM 記憶體","程序記憶體峰值":"LAM 記憶體峰值","LAM 歷史資料庫、日誌與診斷記錄檔的總大小":"LAM 歷史資料庫與記錄檔的總大小","程序結束時回報的 exit code":"工具結束時回報的 exit code"});
function currentCopyKey(value){if(typeof value==="string")value=readableCopyKeys[value]||value;return typeof value==="string"?value.replace(/\b(?:Subagents?|Skills?|Provider|Sandbox)\b/g,term=>({Subagent:"子代理程式",Subagents:"子代理程式",Skill:"技能",Skills:"技能",Provider:"供應商",Sandbox:"沙盒"})[term]).replace(/([\u3400-\u9fff]) 技能/g,"$1技能").replace(/技能 ([\u3400-\u9fff])/g,"技能$1").replace("沙盒 模式","沙盒模式").replace("Cache write input","快取寫入 Token").replace("查看 Global AGENTS.md","查看全域 AGENTS.md").replace("查看 Project AGENTS.md","查看專案 AGENTS.md").replace("Global AGENTS.md","全域 AGENTS.md"):value;}
for(const [key,value]of Object.entries(preferences.copy)){const current=currentCopyKey(key);if(current!==key){if(!Object.hasOwn(preferences.copy,current))preferences.copy[current]=value;delete preferences.copy[key];}}
function validDisplay(value){return value&&["mainSummary","subSummary"].every(key=>value[key]==null||Number.isInteger(value[key])&&value[key]>=(key==="subSummary"?0:1)&&value[key]<=8)&&(value.lines==null||[3,5,10].includes(value.lines))&&(value.heatmap==null||typeof value.heatmap==="boolean")&&Array.isArray(value.options)&&value.options.length>=1&&value.options.length<=8&&value.options.every(n=>Number.isInteger(n)&&n>=1&&n<=200)&&new Set(value.options).size===value.options.length&&[...value.options,"all"].includes(value.ranking)&&[...value.options,"all"].includes(value.table);}
const displayDefaults={options:[5,10,20],ranking:5,table:10,lines:3,mainSummary:4,subSummary:0};
const summaryLibrary=new Map();
let display=validDisplay(preferences.display)?preferences.display:{...displayDefaults,options:[...displayDefaults.options]};
const copyCatalog=new Set(),copyTargets=[];
let locale=["zh-TW","en","ja"].includes(preferences.locale)?preferences.locale:"zh-TW",translations={},translatedValues=new Set(),tagIdentities=new Map();
const defaultCopy={"資料保留與讀取":"監測資料與保存狀況","工作檢查台":"工作監測台","對話, 工具與專案操作":"對話與工具活動監測","程式狀態":"監測程式","Log 紀錄":"來源 Log","工具使用情況":"工具活動","Log 檢查與程式事件保存":"來源 Log 讀取與歷史回補","整理狀態":"資料更新狀態","本輪整理耗時":"本次資料更新耗時","每輪讀取上限":"每次讀取上限","保留效能樣本":"效能樣本數","保留狀態事件":"執行事件數","待完成的紀錄片段 (bytes)":"待解析資料 (bytes)","片段保留上限 (bytes)":"資料暫存上限 (bytes)","累計移除的舊工具紀錄":"已清理工具紀錄","累計 session 讀取量 (bytes)":"累計讀取量 (bytes)","損壞紀錄 (行)":"無法解析的紀錄 (行)","上次資料大小 (bytes)":"最近回應大小 (bytes)","上次傳輸大小 (bytes)":"最近傳輸大小 (bytes)","Model":"模型","Model 設定更新時間":"模型設定時間","Model 分布":"模型分布","Model Token 分布":"模型 Token 分布","Model 用量分析":"模型用量分析","Reasoning 等級":"推理等級","Input":"輸入 Token","Cached input":"快取輸入 Token","Output":"輸出 Token","Reasoning output":"推理輸出 Token","Total":"Token 合計","手動對話":"一般對話","exec 辨識":"程式碼辨識","exec 內辨識到的工具":"程式碼中辨識到的工具","原始文案":"預設文字","顯示文字":"自訂文字","用途說明":"工具用途","位置":"執行位置","過長紀錄 (行)":"超過長度上限 (行)","工具回傳狀態":"紀錄狀態","Session 讀取量 (bytes)":"檔案讀取量 (bytes)","Session 讀取量趨勢":"檔案讀取量趨勢"};
function preset(value){value=readableCopyKeys[value]||value;const base=defaultCopy[value]||value;return translations[locale]?.[base]||translations[locale]?.[value]||base;}
function ui(value){if(editableCopy(value)&&!translatedValues.has(value))copyCatalog.add(value);const current=readableCopyKeys[value]||value;return Object.hasOwn(preferences.copy,current)?preferences.copy[current]:Object.hasOwn(preferences.copy,value)?preferences.copy[value]:preset(value);}
const fieldDescriptions={"來源耗時 (ms)":"來源回報的 API 階段耗時, WebSocket 送出耗時不等於模型完整回應耗時","Input Token":"來源提供的單次 API 呼叫輸入 Token","Output Token":"來源提供的單次 API 呼叫輸出 Token","紀錄類型":"區分模型呼叫, 連線與重試事件","傳輸方式":"來源回報的 HTTP 或 WebSocket 傳輸方式","快取命中率 (%)":"對話最新累計快取輸入除以輸入 Token","參考次數":"每次工具操作對同一網址計一次, 同次操作的重複網址合併","讀取量 (bytes)":"讀取量以來源提供的 bytes_read 計算","寫入量 (bytes)":"寫入量以來源提供的 bytes_written 計算","送出文字大小 (UTF-8 bytes)":"送出文字以 UTF-8 計算大小","目前檔案大小 (bytes)":"讀取檔案頁面或點擊檢查時取得目前檔案容量","最後更新時間":"本機檔案目前的最後修改時間, 依作業系統資料顯示","資料狀態":"額度取自最後讀取的來源紀錄, 不會隨時間推估用量. 到達重設時間後等待新的來源回報","統計範圍":"平均值與 P99 使用的資料範圍, 同時列出實際參與統計的樣本數","Credits 餘額":"來源最近回報的 credits 餘額","已使用":"來源回報的額度使用百分比, 保留原始視窗長度與最近檢查時間","剩餘比例":"以 100 減去來源回報的使用百分比, 快照超過重設時間後需等來源更新","重設時間":"來源提供的額度視窗重設時間, 依目前語系與本機時區顯示","快取命中比例 (%)":"已載入對話的快取輸入除以輸入 Token","來源檔案":"可用來對照原始紀錄的檔名, 搭配時間與紀錄 ID 追查","Request ID":"來源提供的請求識別碼, 用來對照相同請求的診斷事件","Trace ID":"來源提供的追蹤或關聯識別碼, 用來查找同一操作的事件","Model":"目前來源提供的模型名稱","Reasoning 等級":"來源提供的推理強度設定","Input":"對話最新累計輸入 Token, 包含來源計入的快取輸入","Cached input":"已包含在輸入 Token 中的快取部分, 不再額外加總","Output":"來源提供的累計輸出 Token","Reasoning output":"來源提供的推理輸出 Token, 是否包含在輸出量中依來源定義","Total":"來源提供的最新累計 Token, 不加總歷次更新數值","狀態":"本機紀錄提供的最新對話狀態","工作總耗時 (秒)":"已取得開始與結束的工作時間加總. 尚在執行的工作持續計時","SQL 耗時 (ms)":"只顯示 SQL 診斷來源提供的個別操作耗時. 不以外層工具時間代替","影響列數":"SQL 診斷來源提供的 rows_affected. 不從查詢內容推算","回傳列數":"SQL 診斷來源提供的 rows_returned","工具整次耗時 (ms)":"整次工具呼叫的執行時間","工具回傳狀態":"工具紀錄顯示整次呼叫的回傳狀態, 診斷紀錄顯示來源回報的錯誤","紀錄方式":"顯示直接工具呼叫或程式碼中的操作位置","CPU 時間":"此監測程式更新資料時使用的 CPU 時間","平均值":"目前統計範圍內有效樣本的算術平均","P99":"第 99 百分位數, 約 99% 的樣本不超過此值","樣本數":"目前統計區間內參與計算的樣本數","資料庫位置":"紀錄中能確認的 SQLite 檔案位置","SQL 操作":"從工具參數或 literal 程式碼辨識的 SQL 指令, 點開操作明細可查看來源記錄的內容","Log 等級":"沿用來源提供的 error, warn, info, debug, trace 等等級. 未知的新等級保留原值","已讀取 (bytes)":"此來源自啟動至今累計讀取的位元組數, 包含歷史回補","未辨識 (行)":"來源格式與目前解析方式不相符的行數, 可用來判斷是否需要更新解析器","歷史回補":"分批讀取程式啟動前的來源紀錄, 補上最近 24 小時可取得的錯誤摘要","資料來源與讀取範圍":"列出此頁使用的實際來源位置, 讀取方式與涵蓋範圍","每頁筆數":"每頁顯示的資料列數. 修改後立即套用並保存在此瀏覽器","檢查項目":"啟用或停用指定資料的讀取與辨識, 不會修改來源紀錄"};
for(const [key,text]of Object.entries(fieldDescriptions)){ui(key);ui(text);}
Object.assign(fieldDescriptions,{"平均值": "目前統計範圍內有效樣本的算術平均", "P99": "第 99 百分位數, 約 99% 的樣本不超過此值", "樣本數": "目前統計區間內參與計算的樣本數", "統計範圍": "平均值與 P99 使用的有效樣本數", "版本": "來源回報的元件版本", "供應商": "外掛 manifest 或安裝來源提供的供應商", "設定狀態": "Codex 設定中的外掛啟用狀態", "技能數": "此外掛已取得的技能數量", "MCP 來源": "此外掛 manifest 中宣告的 MCP server 名稱或數量", "檢查狀態": "最近一次讀取此來源的結果", "工作樹總數": "最近成功取得的 Git 工作樹數量", "管理目錄狀態": "Codex 工作樹管理目錄的讀取結果", "最近檢查時間": "最近一次完成來源讀取的時間", "來源紀錄": "MCP 來源回報的記錄開關狀態", "本機檢查": "LAM 是否讀取此 MCP 的本機紀錄", "工具 Call ID": "用來對照工具呼叫與回覆的識別碼", "工作目錄名稱": "此操作所屬工作目錄的名稱", "呼叫時間": "來源記錄此操作開始呼叫的時間", "工具回傳時間": "來源記錄此操作回覆的時間", "工具耗時 (ms)": "從工具呼叫到對應回覆的時間差", "狀態": "此項目最近取得的狀態", "Thread ID": "對照同一段對話記錄的識別碼", "Call ID": "對照同一次工具呼叫與回覆的識別碼", "HTTP status": "來源回報的 HTTP 回應狀態碼", "SHA-256": "本次讀取檔案內容的 SHA-256 雜湊值", "時間": "來源記錄此事件發生的時間", "更新時間": "來源資料最近一次更新的時間", "最近活動": "此項目最近一次已取得的活動時間", "最近活動時間": "此項目最近一次已取得的活動時間", "對話建立時間": "來源記錄對話建立的時間", "最近執行": "排程來源記錄的最近執行時間", "下次執行": "排程來源提供的下次執行時間", "執行位置": "來源記錄的本機、遠端或雲端執行環境", "工具呼叫": "目前範圍內已觀察的工具呼叫次數", "程式碼辨識": "從 exec 程式碼辨識出的內層工具呼叫次數", "工具種類": "目前範圍內不同工具名稱的數量", "有回傳時間": "已取得對應回覆時間的工具呼叫次數", "工具已回傳": "來源已記錄對應回覆的工具呼叫次數", "已提供結果": "來源有提供可辨識結果的操作次數", "結果": "來源提供的操作結果或整次工具呼叫狀態", "exec 整次耗時 (ms)": "包含此操作的整次 exec 工具執行時間", "平均耗時 (ms)": "目前範圍內有起訖時間的工具呼叫平均耗時", "耗時 (ms)": "來源記錄或起訖時間計算的操作耗時", "操作類型": "從來源指令辨識出的操作分類", "操作次數": "目前範圍內已觀察的操作數量", "來源": "提供此項目資料的來源", "資料來源": "提供此項目資料的來源", "來源模組": "來源記錄的模組或元件名稱", "模組": "來源記錄的模組或元件名稱", "代碼": "來源提供的錯誤或診斷代碼", "命令回傳代碼": "命令程序結束時回報的 exit code", "紀錄 ID": "來源資料表或記錄檔中的紀錄識別碼", "工作目錄": "來源記錄此操作執行時所在的資料夾", "工作樹位置": "已觀察 Git 工作樹的完整資料夾位置", "分支": "Git 工作樹目前回報的分支名稱", "檔案位置": "此項目已取得的完整檔案路徑", "技能位置": "此次技能讀取可取得的本機根目錄", "大小 (bytes)": "目前取得的檔案大小, 單位為位元組", "讀取大小 (bytes)": "本次按需讀取的檔案內容位元組數", "讀寫範圍": "來源可辨識的檔案起點、長度或行號範圍", "紀錄中的路徑": "保留來源操作所記錄的原始路徑", "狀態來源": "提供目前狀態的事件或資料來源", "狀態確認時間": "目前狀態最近一次取得來源證據的時間", "Token 更新時間": "來源最近一次回報此對話累計 Token 的時間", "Model 設定更新時間": "來源最近一次記錄模型設定更新的時間", "Token 合計": "已載入對話各自最新累計 Token 的合計", "帳戶 Token 合計": "帳戶來源最近回報的 Token 統計總量", "額度視窗": "來源提供的額度計算期間與最近快照", "方案": "帳戶來源提供的方案名稱", "目前整理階段": "LAM 收集工作目前正在執行的階段", "最長階段 CPU 時間": "最近完成的一輪中使用最多程序 CPU 時間的整理階段", "本輪整理耗時": "最近一輪收集與資料投影的經過時間", "工作狀態待回補 (bytes)": "已選來源尚待讀取的工作狀態紀錄位元組數", "錯誤待回補 (bytes)": "已選來源尚待讀取的錯誤紀錄位元組數", "上次資料大小 (bytes)": "最近一次快照回應壓縮前的位元組數", "上次傳輸大小 (bytes)": "最近一次快照回應實際傳送的位元組數", "每輪讀取上限": "此來源每輪收集可讀取的最大位元組數", "已讀取 (行)": "目前來源累計讀取的紀錄行數", "已辨識 (行)": "目前來源已成功辨識的紀錄行數", "損壞紀錄 (行)": "來源內容無法依記錄格式解析的行數", "過長紀錄 (行)": "因超過單行讀取上限而略過的紀錄行數", "待完成的紀錄片段 (bytes)": "等待來源完成寫入的最後一段紀錄大小", "讀取方式": "唯讀來源或有上限的 metadata 保存方式", "顯示時間範圍": "此頁面列表與活動統計目前套用的全域時間範圍", "來源保留範圍": "來源紀錄或本機 metadata 可取得的保存時間範圍", "LAM 版本": "目前監測服務執行的 LAM 版本", "Python 版本": "目前監測服務使用的 Python runtime 版本", "Python 實作": "目前監測服務使用的 Python 實作名稱", "CPU 使用率": "LAM 程序在取樣區間內使用的 CPU 比例", "已使用記憶體": "目前 LAM 程序已使用的記憶體容量", "實體記憶體": "作業系統回報的實體記憶體總容量", "可用邏輯核心": "目前執行環境可取得的邏輯處理器數量", "處理器": "作業系統回報的處理器型號", "處理器架構": "作業系統回報的 CPU 架構", "執行架構": "目前 Python 程序的位元數與架構", "GPU 型號": "作業系統可取得的顯示卡型號", "GPU 專用記憶體": "作業系統回報的 GPU 專用記憶體容量", "GPU 共享記憶體上限": "作業系統回報的 GPU 可共享記憶體上限", "GPU 驅動版本": "作業系統回報的顯示卡驅動版本", "GPU 記憶體架構": "來源可取得的顯示記憶體組成方式", "瀏覽器": "目前開啟此頁面的瀏覽器或 WebView 回報名稱", "瀏覽器語言": "目前瀏覽器回報的偏好語言", "時區": "目前瀏覽器使用的時區"});
Object.assign(fieldDescriptions,{
  "讀取時間":"技能文件讀取操作的記錄時間",
  "工具回傳時間":"整次工具呼叫的回傳時間",
  "Call ID":"來源提供的工具呼叫識別碼, 用來關聯送出、回傳及操作明細",
  "時間":"這筆操作或事件在來源中記錄的時間, 依目前語系與本機時區顯示",
  "技能":"讀取的技能文件名稱",
  "對話":"這筆紀錄所屬的對話, 名稱來自本機對話目錄或已載入資料",
  "專案":"所屬專案, 依專案資訊與工作目錄辨識",
  "工具":"來源記錄的直接工具呼叫或程式碼中辨識的工具名稱",
  "來源":"提供這筆紀錄的服務或本機記錄來源",
  "錯誤說明":"錯誤摘要, 詳細原因與紀錄內容可在明細中查看",
  "類型":"依來源事件與操作欄位分類, 保留無法辨識或未提供的值",
  "代碼":"錯誤識別碼",
  "未知":"尚無對應欄位資料"
});
Object.assign(fieldDescriptions,{"傳送者":"傳送訊息的代理名稱或識別碼","接收者":"工具參數或訊息標頭中的接收目標","子工作名稱":"建立子代理程式時的工作名稱","方向":"依已記錄的工具送出或訊息標頭區分傳送與接收","Context 狀態":"來源是否記錄可取得的 Context, 回補未完成時保留等待狀態","內容遮蔽":"明細中敏感欄位的遮蔽設定"});
Object.assign(fieldDescriptions,{"平均 Token / 秒":"對話最新累計 Token / 已記錄工作秒數, 工作時間包含工具執行與等待"});
Object.assign(fieldDescriptions,{"最後回應":"最近一次已記錄的回傳完成時間"});
function fieldDescription(label){const entry=Object.entries(fieldDescriptions).find(([key])=>key===label||ui(key)===label);return entry?ui(entry[1]):null;}
function editableLabels(values){return Object.defineProperties({},Object.fromEntries(Object.entries(values).map(([key,text])=>{ui(text);return [key,{enumerable:true,get:()=>ui(text)}];})));}
function discoverCopy(){
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let text;
  while(text=walker.nextNode()){if(text.parentElement.closest("script,style,[data-copy=ignore]"))continue;const original=text.textContent,base=original.trim();if(!editableCopy(base)&&!/^[\u3400-\u9fff]$/.test(base))continue;const start=original.indexOf(base);copyTargets.push({text,base,before:original.slice(0,start),after:original.slice(start+base.length)});ui(base);if(/^(?:H[1-4]|TH)$/.test(text.parentElement.tagName))text.parentElement.dataset.copyBase=base;}
  for(const el of document.querySelectorAll("[placeholder],[aria-label],[title]"))for(const attribute of ["placeholder","aria-label","title"]){const base=el.getAttribute(attribute);if(!el.closest("[data-copy=ignore]")&&editableCopy(base)){copyTargets.push({el,attribute,base});ui(base);}}
}
function applyCopy(){for(const target of copyTargets)if(target.text)target.text.textContent=target.before+ui(target.base)+target.after;else target.el.setAttribute(target.attribute,ui(target.base));}
async function loadLocales(){try{const response=await request("/locales.json",{cache:"no-store"});if(!response.ok||!response.data?.en||!response.data?.ja)throw new Error();translations=response.data;translatedValues=new Set(Object.values(translations).flatMap(Object.values));}catch{locale="zh-TW";$("action-message").textContent="語言檔無法讀取, 使用繁體中文";}}
function applyLanguage(){tagIdentities=new Map(Object.entries(translations[locale]||{}).map(([key,value])=>[value,defaultCopy[key]||key]));for(const [key,value]of Object.entries(preferences.copy||{}))tagIdentities.set(value,defaultCopy[key]||key);preferences.locale=locale;document.documentElement.lang=locale;numberFormat=new Intl.NumberFormat(locale);applyCopy();applyAppearance();applyActionIcons();syncDisplayPause();document.querySelector(".settings-layout>.modal-tabs")?.setAttribute("aria-label",ui("設定分類"));$("language-select").value=locale;for(const input of document.querySelectorAll(".pagination input"))input.setAttribute("aria-label",ui(" 頁碼").trim());for(const tab of document.querySelectorAll(".modal-tabs button[data-copy-base]"))tab.textContent=ui(tab.dataset.copyBase);if(data)render(data);syncSourceWindow();windowOptions($("source-window-global"));$("source-window-global").value=sourceWindows.global;setupTabDescriptions();for(const el of document.querySelectorAll("[data-help-key]"))el.dataset.help=ui(el.dataset.helpKey);syncHelp();applyInputBindings();}
const $ = id => document.getElementById(id);
let numberFormat=new Intl.NumberFormat(locale);
const fmt = value => value == null ? "--" : presentation.numberNotation==="standard"||!Number.isFinite(Number(value))?numberFormat.format(value):WorkbenchUI.formatNumber?WorkbenchUI.formatNumber(Number(value),{locale,notation:presentation.numberNotation,maximumFractionDigits:3}):new Intl.NumberFormat(locale,{notation:presentation.numberNotation,maximumFractionDigits:3}).format(value);
function when(value){return value?window.WorkbenchUI.formatTimestamp(value,locale,ui("未知")):"--";}
const labels = {
  status:editableLabels({ok:"完成",success:"完成",ready:"就緒",passed:"通過",failed:"失敗",error:"錯誤",timeout:"逾時",cancelled:"已取消",canceled:"已取消",partial:"部分完成",extracted:"已取得內容",written:"已寫入",preview:"預覽",unchanged:"未變更",fallback:"備用結果",skipped:"略過",dry_run:"試跑",running:"執行中",completed:"已完成",observed:"未知",pending:"等待中",queued:"排隊中",missing_dependencies:"缺少相依",used:"已執行",not_needed:"無需執行",disabled:"已停用"}),
  type:editableLabels({codex:"Codex",work:"ChatGPT Work",chat:"ChatGPT 對話",unknown:"未知"}),
  environment:editableLabels({local:"本機",cloud:"雲端",remote:"遠端",unknown:"未知"}),
  trigger:editableLabels({user:"手動對話",dot:"Dot",orbit:"Dot",schedule:"排程",automation:"排程",heartbeat:"Heartbeat",subagent:"子代理程式",guardian_review:"自動審查",unknown:"未知"})
};
const tokenLabels = editableLabels({input_tokens:"Input",cached_input_tokens:"Cached input",output_tokens:"Output",reasoning_output_tokens:"Reasoning output",total_tokens:"Total"});
const observationLabels = editableLabels({codex:"對話紀錄",jev:"Jev 用量",metadata:"對話名稱與分類",usage:"用量與額度快照",codex_account:"官方帳戶查詢",codex_cloud:"Codex 雲端對話",public_openai:"OpenAI 服務狀態",public_codex:"Codex 正式版本",git:"Git 操作",worktrees:"工作樹監測",jev_calls:"Jev 送出與回傳內容",skills:"技能讀取",checks:"test / build / lint 操作",tool_events:"工具呼叫明細",mcp:"MCP 操作與結果",web:"網路工具與參考網址",files:"檔案讀寫紀錄",errors:"對話與工具錯誤",logs:"Log 檢查與程式事件保存",model_api:"模型 API 呼叫監測",sqlite:"SQL / SQLite 操作"});
const actionLabels=editableLabels({read:"讀取",write:"寫入",change:"變更",deployment:"部署",operation:"操作"}),fileLabels=editableLabels({added:"新增",modified:"修改",deleted:"刪除",moved:"移動",write:"寫入",read:"讀取"});
const activityWindows=["1h","24h","7d","all"];
const windowPreference=preferences.sourceWindows||{};
const sourceWindows={global:activityWindows.includes(windowPreference.global)?windowPreference.global:activityWindows.includes(preferences.inputs?.window)?preferences.inputs.window:"24h",tabs:{}};
preferences.sourceWindows=sourceWindows;
function sourceWindowKey(name){return ({git:"workflow:git",checks:"workflow:checks","project-list":"codex:projects"})[name]||name;}
function pageParent(name){return ["tool-activity","mcp","skills","plugins","jev"].includes(name)?"tools":["web","files","sqlite"].includes(name)?"data":["workflow","git","checks","project-list","worktrees"].includes(name)?"projects":name.startsWith("codex:")?"codex":name.startsWith("errors:")||name==="logs"?"errors":name;}
function activePage(name){return name==="tools"?toolSource:name==="data"?dataSource:name==="projects"?projectSource:name==="codex"?"codex:"+conversationSource:name==="errors"?"errors:"+diagnosticSource:name;}
function sourceWindowFor(name){return sourceWindows.global;}
function activeSourceWindow(){return sourceWindowFor(activePage(document.querySelector('[data-tab][aria-selected="true"]')?.dataset.tab||"overview"));}
function windowOptions(select,inherit=false){select.replaceChildren(...(inherit?["inherit",...activityWindows]:activityWindows).map(value=>{const option=node("option",value==="inherit"?ui("沿用全域設定"):sourceWindowLabels[value]);option.value=value;return option;}));}
function pageLabel(name){const ids={"tool-activity":"tools-activity","project-list":"project-list-tab",git:"tab-git",checks:"tab-checks"},id=ids[name]||(name.startsWith("codex:")?name.replace(":","-"):name.startsWith("errors:")?name==="errors:logs"?"tab-logs":name==="errors:model-api"?"tab-model-api":"diagnostic-errors":"tab-"+name),tab=$(id);return tab?[...tab.childNodes].filter(child=>!(child instanceof Element&&child.classList.contains("wb-tab-badge"))).map(child=>child.textContent).join(""):ui("Tab 設定");}
function syncSourceWindow(){
  const select=$("source-window-global");if(select){windowOptions(select);select.value=sourceWindows.global;select.setAttribute("aria-label",ui("來源紀錄範圍"));}
  for(const root of document.querySelectorAll(".section-actions,.subpage-actions")){const gear=root.querySelector(".tab-settings-button");if(gear){const name=root.closest(".subpage-toolbar")?activePage(root.closest(".subpage-toolbar").dataset.parent):root.closest("[id^=view-]")?.id.slice(5);gear.dataset.scope=name;gear.setAttribute("aria-label",pageLabel(name)+ui(" Tab 設定"));}}
}
function applySourceWindow(){version++;syncSourceWindow();logData=null;saveView();refresh();if(data&&!$("view-logs").hidden)loadLogs();}
function setupSourceWindowSettings(){
  const select=node("select",null,"source-range-select");select.id="source-window-global";windowOptions(select);select.value=sourceWindows.global;select.setAttribute("aria-label",ui("來源紀錄範圍"));bindHelp(select,ui("列表與操作統計使用的全域時間範圍"));$("snapshot-pause").before(select);select.addEventListener("change",()=>{sourceWindows.global=select.value;applySourceWindow();});syncSourceWindow();
}
const viewInputs=["thread-search","filter-type","filter-environment","filter-project","filter-trigger","filter-status","filter-reasoning","filter-model","page-size","filter-git","window","filter-mcp-category","filter-mcp-server","filter-mcp-result","file-search","filter-file-operation","filter-file-method","filter-file-project","filter-file-tool"];
const defaultInputValues=Object.fromEntries(viewInputs.map(id=>[id,$(id).value]));
let pendingStatus=preferences.inputs?.["filter-status"];
let pendingFileProject=preferences.inputs?.["filter-file-project"],pendingFileTool=preferences.inputs?.["filter-file-tool"];
let loadedRevision=null,loadedFrontendRevision=null,loadedBackendRevision=null,pendingRevision=null,preferencesApplied=false,pendingProject=preferences.inputs?.["filter-project"],pendingGit=preferences.inputs?.["filter-git"],pendingReasoning=preferences.inputs?.["filter-reasoning"],pendingModel=preferences.inputs?.["filter-model"];
let threadIndex=new Map();
let logData=null,logBusy=false,logQueued=false,renderedLogs=null,renderedLogLocale=null;
let data = null, page = 1, pageCount = 1, displayPaused=false;
let connectionLost=false;
const fileSnapshots=new Map(),fileSnapshotRequests=new Set(),fileSnapshotAttempts=new Map();let fileSummaryBusy=false;
let busy = false, settingsBusy = false, version = 0, detail = null;
let lazyLimit=50,mcpPage=1,docsPage=1,docTools=[],chartSelection=null;
const docDrafts=new Map();
const chartViews=new Map(),systemDark=matchMedia("(prefers-color-scheme: dark)");
let appearance={mode:"auto",theme:"sand",accent:"theme",accentColor:"#66c0f4",font:15,fontFamily:"",codeFont:null,codeFontFamily:"",reduceMotion:false,...preferences.appearance};
if(preferences.themeVersion!==2){if(!preferences.appearance)Object.assign(appearance,{mode:"auto",theme:"sand",accent:"theme"});preferences.themeVersion=2;}

function node(tag,text,cls){const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;}
function button(text,action,cls,options){const el=WorkbenchUI.button(text,null,cls||"",options);el._action=action;el.addEventListener("click",()=>el._action?.());const names=[["上一頁","previous"],["下一頁","next"],["關閉","close"],["編輯","edit"],["立即更新","refresh"],["清除","clear"]];const icon=names.find(([label])=>ui(label)===text)?.[1];if(icon)WorkbenchUI.setButtonIcon(el,icon,text);return el;}
function cell(row,text,cls){const el=node("td",text==null?null:text===ui("未知")||text===ui("--")?"--":text,cls);if(typeof text==="string"&&/\n\d{2}:\d{2}:\d{2}/.test(text))el.classList.add("date-time");el.dataset.valueType=text==null||text==="--"?"":typeof text;el.dataset.columnIndex=row.children.length;row.append(el);return el;}
function valueCell(row,value,cls){const el=cell(row,value==null?"--":fmt(value),cls);if(Number.isFinite(value))el.dataset.heatValue=String(value);el.dataset.valueType=value==null?"":typeof value;el.dataset.sortValue=value==null?"":String(value);return el;}
function cacheHit(tokens){const input=tokens?.input_tokens,cached=tokens?.cached_input_tokens;return Number.isFinite(input)&&input>0&&Number.isFinite(cached)&&cached>=0&&cached<=input?Math.round(cached/input*10000)/100:null;}
function tokenRate(thread){const tokens=thread.tokens?.total_tokens,elapsed=thread.task_duration_ms;return Number.isFinite(tokens)&&tokens>=0&&Number.isFinite(elapsed)&&elapsed>0?Math.round(tokens*100000/elapsed)/100:null;}
function tag(text,cls="",tone=null){
  if(text==null||text==="--"||text===ui("未知"))return node("span",ui("未提供"),"missing-value");
  const value=text,el=node("span",value,"badge "+cls),key=tagIdentities.get(value)||value;
  const success=["完成","已完成","通過","已設定","已啟用","就緒","有紀錄","正常","最近有回應"],failure=["錯誤","失敗","逾時","連線錯誤","無法存取","設定無效","讀取失敗"],pending=["等待中","排隊中","回補中","部分完成","等待讀取","未找到","尚未設定","格式未支援","超過讀取上限","部分無法存取"],inactive=["--","已停用","已暫停","已關閉","未提供結果"];
  let hash=0;for(const char of String(key))hash=(Math.imul(hash,31)+char.codePointAt(0))>>>0;
  el.dataset.tagTone=tone|| (success.includes(key)?"success":failure.includes(key)?"error":pending.includes(key)?"warning":inactive.includes(key)?"neutral":"category");
  el.dataset.outlined=String(presentation.tagOutline);el.dataset.group=el.dataset.tagTone;el.style.setProperty("--badge-hue",String(({success:155,error:0,warning:38})[el.dataset.tagTone]??[210,275,165,35,325,135][hash%6]));return el;
}
function setTabBadge(target,count,label){const tab=typeof target==="string"?$(target):target;if(!tab)return;const badge=window.WorkbenchUI.setTabBadge(tab,count,{locale,label,outlined:presentation.badgeOutline,group:presentation.badgeGroups?ui("錯誤紀錄"):""});badge.textContent=fmt(count);badge.classList.add("tab-badge");badge.dataset.outlined=String(presentation.badgeOutline);badge.dataset.copy="ignore";bindHelp(badge,ui("依事件時間統計最近 24 小時的錯誤紀錄, 點選分頁查看明細")+" · "+numberFormat.format(count));}
function sourceUpdated(value){const time=node("time",value?ui("更新時間")+": "+when(value):"","card-updated");time.hidden=!value;if(value&&Number.isFinite(Date.parse(value)))time.dateTime=value;return time;}
function clickableRow(row,action,label){row._rowAction=action;row.classList.add("clickable-row");row.title=label||ui("開啟明細");row.tabIndex=0;row.addEventListener("click",event=>{if(!event.target.closest("button,a,input,select"))row._rowAction();});row.addEventListener("keydown",event=>{if(event.target===row&&["Enter"," "].includes(event.key)){event.preventDefault();row._rowAction();}});return row;}
let notices,noticeLocale;
function hideNotice(){notices?.clear();}
function feedback(id,text,state="success"){
  const field=$(id);if(field){field.textContent="";field.dataset.state=state;}if(!text){hideNotice();return;}
  if(notices&&noticeLocale!==locale&&notices.setContext){notices.setContext(WorkbenchUI.createContext({locale}));noticeLocale=locale;}if(!notices||noticeLocale!==locale){notices?.destroy();noticeLocale=locale;notices=WorkbenchUI.createToast(document.body,{context:WorkbenchUI.createContext({locale}),position:WorkbenchUI.createTagGroup?presentation.notificationPosition:presentation.notificationPosition.replace("middle-","bottom-"),historyLimit:presentation.notificationHistory,historyButton:presentation.notificationBell});notices.element.id="setting-notification";notices.element.dataset.position=presentation.notificationPosition;}
  notices.notify({id:"settings",message:text,level:["success","warning","error","info","debug","log"].includes(state)?state:"info",duration:state==="error"?8000:state==="pending"?12000:3600});
}
function setPageIcon(control,name,label=control.getAttribute("aria-label")||control.textContent){control.classList.add("wb-button");try{WorkbenchUI.setButtonIcon(control,name,label);}catch(error){if(!["first","last"].includes(name)||!(error instanceof TypeError)||error.message!=="Unknown icon")throw error;WorkbenchUI.setButtonIcon(control,name==="first"?"previous":"next",label);}if(["first","last","previous","next"].includes(name))control.dataset.pageIcon=name;return control;}
function applyActionIcons(){
  for(const el of document.querySelectorAll('button')){
    const glyph=el.textContent.trim(),name=el.dataset.pageIcon||el.dataset.wbIcon||({"⚙":"settings","◐":"theme","×":"close","✎":"edit","←":"previous","→":"next","⇤":"first","⇥":"last"}[glyph])||(/-close$/.test(el.id)?"close":/-first$/.test(el.id)?"first":/-last$/.test(el.id)?"last":/-prev$/.test(el.id)?"previous":/-next$/.test(el.id)?"next":null);
    if(name)setPageIcon(el,name,el.getAttribute("aria-label")||el.title||(/^(first|last|previous|next)$/.test(name)?ui({first:"第一頁",last:"最後一頁",previous:"上一頁",next:"下一頁"}[name]):null)||ui(name==="settings"?"設定":name==="close"?"關閉":"立即更新"));
  }
}
function roundNumber(input){if(input.type!=="number"||input.step==="any"||!input.value.trim())return false;const value=Number(input.value);if(!Number.isFinite(value))return false;const rounded=Math.max(input.min===""?-Infinity:Number(input.min),Math.min(Math.round(value),input.max===""?Infinity:Number(input.max)));input.value=String(rounded);return true;}
const integerInputPattern=/^\d*$/;
function configureIntegerInput(input){input.inputMode="numeric";input.dataset.inputRule="integer";}
function integerInput(event){const input=event.target;return input instanceof HTMLInputElement&&input.dataset.inputRule==="integer"?input:null;}
document.querySelectorAll('input[type="number"]').forEach(configureIntegerInput);
document.addEventListener("beforeinput",event=>{if(integerInput(event)&&event.data!=null&&!integerInputPattern.test(event.data))event.preventDefault();});
document.addEventListener("keydown",event=>{if(integerInput(event)&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&event.key.length===1&&!integerInputPattern.test(event.key))event.preventDefault();});
document.addEventListener("paste",event=>{if(integerInput(event)&&!integerInputPattern.test(event.clipboardData?.getData("text")||""))event.preventDefault();});
document.addEventListener("drop",event=>{if(integerInput(event)&&!integerInputPattern.test(event.dataTransfer?.getData("text")||""))event.preventDefault();});
document.addEventListener("change",event=>{if(event.target instanceof HTMLInputElement)roundNumber(event.target);},true);
document.addEventListener("focusout",event=>{const input=event.target;if(!(input instanceof HTMLInputElement)||input.type!=="number")return;const before=input.value;if(roundNumber(input)&&input.value!==before)input.dispatchEvent(new Event("change",{bubbles:true}));});
function pageInput(input,change){
  const apply=()=>{const value=Number(input.value);input.value=Math.max(1,Math.min(Number.isFinite(value)?Math.round(value):1,Number(input.max)||1));change();};
  input.addEventListener("change",apply);input.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();apply();}});input.title=ui("輸入頁碼後按 Enter 套用");
}
function syncPageInput(input,value,max){input.max=max;if(document.activeElement!==input)input.value=value;}
const cardLayouts=new Map();
function childMotion(root){return !appearance.reduceMotion&&displayWindowFocused&&!document.hidden&&!!WorkbenchUI.cancelChildMotion&&root.isConnected&&root.getClientRects().length>0&&getComputedStyle(root).display!=="none";}
function updateCardLayout(root,items){
  const layout=cardLayouts.get(root);
  if(layout)layout.update(items);
  else cardLayouts.set(root,WorkbenchUI.createCardLayout(root,{items,flow:"compact",equalHeight:root.id==="overview-highlights"||!!root.closest('#overview-highlights'),fullWidth:card=>card.dataset.fullWidth==="true"}));
}
function arrangeOverview(){
  const grid=document.querySelector(".overview-panels");updateCardLayout(grid,[...grid.children].filter(panel=>!panel.hidden&&!panel.classList.contains("layout-hidden")&&!panel.classList.contains("empty-statistics")));
}
let contentPanelFrame=0;
function arrangeContentPanels(immediate=false){
  if(contentPanelFrame&&!immediate)return;const arrange=()=>{contentPanelFrame=0;
    for(const [root,layout]of cardLayouts)if(!root.isConnected){layout.destroy();cardLayouts.delete(root);}
    for(const grid of document.querySelectorAll("main .panels:not(.overview-panels)")){
      if(grid.closest("dialog"))continue;const panels=[...grid.children].filter(panel=>panel.matches(".panel")&&!panel.hidden&&!panel.classList.contains("layout-hidden")&&!panel.classList.contains("empty-statistics"));grid.style.setProperty("--panel-columns",Math.min(3,Math.max(1,panels.filter(panel=>panel.dataset.fullWidth!=="true").length)));updateCardLayout(grid,panels);cardLayouts.get(grid).flush();
    }
    for(const [grid,layout]of cardLayouts)if(!grid.isConnected||getComputedStyle(grid).display==="contents"){layout.destroy();cardLayouts.delete(grid);}
  };if(immediate){cancelAnimationFrame(contentPanelFrame);arrange();}else contentPanelFrame=requestAnimationFrame(arrange);
}
addEventListener("pagehide",()=>{cancelAnimationFrame(contentPanelFrame);contentPanelFrame=0;cancelAnimationFrame(chartVisibilityFrame);resetChartQueue();notices?.destroy();disposeInputBindings();for(const view of tableViews.values())view.virtualScroll?.destroy({restore:false});for(const layout of cardLayouts.values())layout.destroy();cardLayouts.clear();});
function summaryOrder(id,size){const usage=data?.codex?.usage,limits=[...(usage?.limits||[])].sort((a,b)=>(a.window_minutes??Infinity)-(b.window_minutes??Infinity)),known=id==="usage-cards"?[Number.isFinite(limits[0]?.remaining_percent)&&4,Number.isFinite(limits[1]?.remaining_percent)&&5,usage?.credits?.balance!=null&&1,usage?.plan_type&&0,Number.isFinite(data?.codex?.account?.account_usage?.summary?.lifetimeTokens)&&6,2,usage?.updated_at&&3].filter(value=>value!==false&&value!=null):[],priority=known;return [...new Set(priority.concat(Array.from({length:size},(_,index)=>index)))].filter(index=>index<size);}
function summaryObservations(id){
  if(!data)return {};const c=data.codex,threads=c.threads||[],pairs=[],counts=(label,value,unit)=>ui(label)+" "+fmt(value)+ui(unit),events=threads.flatMap(thread=>thread.tool_events||[]);
  if(id==="tool-cards")pairs.push(["工具呼叫",counts("工具種類",Object.keys(c.tools||{}).length," 種")],["工具種類",counts("MCP 呼叫",data.mcp?.servers?.reduce((sum,server)=>sum+server.calls,0)," 次")],["有回傳時間",counts("尚無回覆紀錄",events.filter(event=>!event.completed_at).length," 次")]);
  if(id==="skill-cards"){const skills=c.skills||{};pairs.push(["技能數",counts("讀取次數",Object.values(skills.counts||{}).reduce((sum,count)=>sum+count,0)," 次")],["讀取次數",counts("涉及對話",new Set((skills.events||[]).map(event=>event.thread_id)).size," 個")],["涉及對話",counts("技能數",Object.keys(skills.counts||{}).length," 個")],["最近讀取",counts("讀取次數",Object.values(skills.counts||{}).reduce((sum,count)=>sum+count,0)," 次")]);}
  if(id==="web-cards"){const web=(data.mcp?.events||[]).filter(event=>event.server==="web");pairs.push(["參考網址",counts("網路工具呼叫",web.filter(event=>!event.nested).length," 次")],["涉及對話",counts("參考網址",new Set(references(web).map(event=>event.url)).size," 個")]);}
  if(id==="usage-cards"){const usage=c.usage;pairs.push(["Credits 餘額",ui(usage?.credits?.unlimited?"不限額":usage?.credits?.has_credits?"可用 Credits":"可用 Credits")],["Token 合計",counts("有 Token 紀錄的對話",threads.filter(thread=>Number.isFinite(thread.tokens?.total_tokens)).length," 個")],["最後檢查",ui("額度更新時間")]);}
  const explanations={"工具種類":"不同工具名稱數","符合篩選的對話":"目前篩選範圍的對話","符合篩選的紀錄":"目前篩選範圍的操作紀錄","最近活動":"來源最近記錄的活動時間","最近讀取":"來源最近記錄的技能讀取時間","涉及對話":"有此類活動的對話數量","工具已回傳":"已有回覆紀錄的工具操作","不同檔案位置":"操作紀錄中的不同檔案位置","不同專案":"已載入對話關聯的專案","有專案資訊的對話":"來源提供專案資訊的對話","子代理程式":"已載入且可關聯上層對話的子代理程式","執行中":"來源最近回報為執行中的對話","已完成":"來源最近回報為已完成的對話","最近 24 小時錯誤":"最近一天來源回報的錯誤","目前載入的錯誤":"目前保留的錯誤紀錄","讀取次數":"來源記錄的技能讀取次數","驗證操作":"已辨識的測試, 建置與檢查操作","已提供結果":"來源已有回傳結果的操作","工具呼叫":"來源記錄的工具呼叫次數","技能數":"已辨識的不同技能數量"};
  return {secondary:Object.fromEntries(pairs.map(([label,text])=>[ui(label),text])),explanations:Object.fromEntries(Object.entries(explanations).map(([label,text])=>[ui(label),ui(text)]))};
}
function cards(id,items){
  const root=typeof id==="string"?$(id):id,observations=summaryObservations(root.id);items=items.map(([label,value,info],index)=>[label,value,observations.secondary?.[label]||info||observations.explanations?.[label]||fieldDescription(label)||ui("目前範圍的記錄值"),index]);
  if(root.id&&!root.closest("dialog")){summaryLibrary.set(root.id,{root,items});const selected=preferences.summaries?.[root.id]||{},available=new Map(items.map((item,index)=>[String(index),selected.sources?.[index]?metricValue(selected.sources[index],selected.titles?.[index]):[selected.titles?.[index]||item[0],...item.slice(1)]]));for(const item of selected.custom||[])available.set(item.id,metricValue(item.source,item.title));const order=[...new Set((selected.order||[]).map(String).filter(key=>available.has(key)).concat(summaryOrder(root.id,items.length).map(String),(selected.custom||[]).map(item=>item.id)))],hidden=(selected.hidden||[]).map(String),count=selected.count??(root.dataset.childSummary?display.subSummary??0:display.mainSummary??4);root.style.setProperty("--summary-columns",Math.max(1,Math.min(count,order.filter(key=>!hidden.includes(key)).length)));items=order.filter(key=>!hidden.includes(key)).slice(0,count).map(key=>[...available.get(key).slice(0,3),key]);root.hidden=!items.length;}
  const existing=new Map([...root.children].map(card=>[String(card.dataset.summaryKey),card])),next=items.map(([label,value,info,index])=>{
    let el=existing.get(String(index));if(!el){el=node("div",null,"card");el.dataset.summaryKey=index;el.append(node("div",null,"label"),node("div",null,"value"),node("div",null,"detail"));}
    const amount=el.querySelector(".value"),caption=el.querySelector(".label"),detail=el.querySelector(".detail"),help=fieldDescription(label),parts=typeof value==="string"?value.match(/^([\d,.]+)\s+(.+)$/):null,numeric=typeof value==="string"&&/^[\d,.]+$/.test(value)?Number(value.replaceAll(",","")):null;
    if(caption.textContent!==String(label??""))caption.textContent=label;caption.title=help||"";caption.tabIndex=help?0:-1;
    const formatted=Number.isFinite(numeric)&&numeric>=1e9?new Intl.NumberFormat(locale,{notation:numeric>=1e15?"scientific":"compact",maximumFractionDigits:2}).format(numeric):String(value??"");
    if(amount.dataset.value!==formatted||amount.dataset.unit!==String(!!parts)){amount.dataset.value=formatted;amount.dataset.unit=String(!!parts);if(parts)amount.replaceChildren(document.createTextNode(parts[1]+" "),node("span",parts[2],"value-unit"));else amount.textContent=formatted;}
    if(Number.isFinite(numeric)&&numeric>=1e9){bindHelp(amount,value);amount.tabIndex=0;}else{if(amount.dataset.helpBound)bindHelp(amount,"",{enabled:false});amount.tabIndex=-1;}
    if(detail.textContent!==String(info??""))detail.textContent=info;return el;
  });
  if(WorkbenchUI.reconcileChildren)WorkbenchUI.reconcileChildren(root,next,{motion:root.children.length>0&&childMotion(root)});else root.replaceChildren(...next);
}


function countBy(items,key){const counts=Object.create(null);for(const item of items){const value=item[key]||"unknown";counts[value]=(counts[value]||0)+1;}return counts;}
function sorted(counts){return Object.entries(counts||{}).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));}
function saveView(){try{preferences={...preferences,tab:document.querySelector('[data-tab][aria-selected="true"]').dataset.tab,inputs:Object.fromEntries(viewInputs.map(id=>[id,$(id).value])),page,appearance,display,charts:Object.fromEntries([...chartViews].map(([id,view])=>[id,view.settings])),settings:data?.settings||preferences.settings};localStorage.setItem(preferenceKey,JSON.stringify(preferences));}catch{}}
function toolCounts(threads,key="tools"){const counts=Object.create(null);for(const t of threads)for(const [name,count]of Object.entries(t[key]||{}))counts[name]=(counts[name]||0)+count;return counts;}
function title(t){return t.thread_name||ui("未命名對話");}
function svgNode(tag,attrs,text){const el=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [key,value]of Object.entries(attrs||{}))el.setAttribute(key,value);if(text!=null)el.textContent=text;return el;}
const chartTip=node("div",null,"chart-tooltip");chartTip.hidden=true;chartTip.id="chart-tooltip";chartTip.setAttribute("role","tooltip");document.body.append(chartTip);
const helpCatalog=new Set(Object.values(fieldDescriptions)),helpBindings=new Map();
function showTip(tip){tip.hidden=false;if(typeof tip.showPopover==="function"){tip.setAttribute("popover","manual");if(!tip.matches(":popover-open"))tip.showPopover();}}
function hideTip(tip){if(typeof tip.hidePopover==="function"&&tip.matches(":popover-open"))tip.hidePopover();tip.hidden=true;}
function hideHelp(){for(const binding of helpBindings.values()){if(binding.controller.hide)binding.controller.hide();else hideTip(binding.controller.element);}}
function placeTooltip(tip,x,y,target){const rect=target?.closest("dialog")?.getBoundingClientRect(),left=rect?rect.left+8:8,right=rect?rect.right-8:innerWidth-8,top=rect?rect.top+8:8,bottom=rect?rect.bottom-8:innerHeight-8;tip.style.maxWidth=Math.min(420,right-left)+"px";tip.style.left=left+"px";tip.style.top=top+"px";tip.style.left=Math.max(left,Math.min(x+14+tip.offsetWidth>right?x-tip.offsetWidth-14:x+14,right-tip.offsetWidth))+"px";tip.style.top=Math.max(top,Math.min(y+14+tip.offsetHeight>bottom?y-tip.offsetHeight-14:y+14,bottom-tip.offsetHeight))+"px";}
function dragAllowed(handle){return !handle.closest("dialog")&&dragEnabled;}
function createDragPreview(source){
  const preview=node("div",null,"column-drag-preview"),copy=source.cloneNode(true),originals=[source,...source.querySelectorAll("*")],copies=[copy,...copy.querySelectorAll("*")],rect=source.getBoundingClientRect(),prefix="drag-"+crypto.randomUUID(),ids=new Map(originals.filter(original=>original.id).map((original,index)=>[original.id,prefix+"-"+index])),reference=value=>value.replace(/url\((['"]?)[^)]*#([^'"\)]+)\1\)/g,(match,quote,id)=>ids.has(id)?'url("#'+ids.get(id)+'")':match);
  for(const [index,original]of originals.entries()){
    const clone=copies[index],style=getComputedStyle(original);for(const property of style)clone.style.setProperty(property,reference(style.getPropertyValue(property)));
    for(const attribute of [...clone.attributes])if(attribute.name==="id"||attribute.name==="name"||attribute.name==="for"||attribute.name==="tabindex"||attribute.name.startsWith("data-")||attribute.name.startsWith("aria-"))clone.removeAttribute(attribute.name);
    if(original instanceof SVGElement){if(original.id)clone.id=ids.get(original.id);for(const attribute of [...clone.attributes]){const value=attribute.value.startsWith("#")&&ids.has(attribute.value.substring(1))?"#"+ids.get(attribute.value.substring(1)):reference(attribute.value);if(value!==attribute.value)clone.setAttribute(attribute.name,value);}}
    clone.style.setProperty("animation","none","important");clone.style.setProperty("transition","none","important");clone.style.setProperty("pointer-events","none","important");
    if(original instanceof HTMLInputElement){clone.value=original.value;clone.checked=original.checked;}else if(original instanceof HTMLTextAreaElement)clone.value=original.value;else if(original instanceof HTMLSelectElement)clone.selectedIndex=original.selectedIndex;else if(original instanceof HTMLCanvasElement)clone.getContext("2d")?.drawImage(original,0,0);
  }
  const scale=Math.min(1,Math.max(1,innerWidth-32)/rect.width,Math.max(1,innerHeight*.6)/rect.height);
  Object.assign(copy.style,{position:"absolute",inset:"0 auto auto 0",margin:"0",width:rect.width+"px",height:rect.height+"px",minWidth:"0",maxWidth:"none",minHeight:"0",maxHeight:"none",transform:"scale("+scale+")",transformOrigin:"top left",opacity:"1"});
  Object.assign(preview.style,{width:rect.width*scale+"px",height:rect.height*scale+"px"});preview.setAttribute("aria-hidden","true");preview.inert=true;preview.append(copy);(source.closest("dialog")||document.body).append(preview);return preview;
}
function positionDragPreview(preview,event){preview.style.left=Math.max(8,Math.min(event.clientX+18,innerWidth-preview.offsetWidth-8))+"px";preview.style.top=Math.max(8,Math.min(event.clientY+18,innerHeight-preview.offsetHeight-8))+"px";}

function openDialog(dialog){hideHelp();hideChartTip();dialog.showModal();syncHelp();}
function bindHelp(el,text,{enabled=true,allowSameText=false}={}){
  const label=(el.getAttribute("aria-label")||el.textContent||"").trim();text=String(text??"");if(!allowSameText&&text.trim()===label)text=fieldDescription(label)||"";
  const base=[...copyCatalog].find(key=>key===text||ui(key)===text)||text;if(copyCatalog.has(base)&&editableCopy(base)&&base.length>30)helpCatalog.add(base);
  el.dataset.help=text;el.dataset.helpSameText=String(allowSameText);el.dataset.helpEnabled=String(enabled&&!!text);if(copyCatalog.has(base))el.dataset.helpKey=base;else delete el.dataset.helpKey;el.removeAttribute("title");
  const binding=helpBindings.get(el),value=[text,dragAllowed(el)&&el.dataset.dragHelp?ui(el.dataset.dragHelp):""].filter(Boolean).join(". ");
  if(!enabled||!value){binding?.controller.destroy();helpBindings.delete(el);return;}
  if(binding?.text===value)return;
  if(binding?.controller.setText){binding.controller.setText(value);binding.text=value;return;}
  binding?.controller.destroy();helpBindings.set(el,{text:value,controller:WorkbenchUI.bindTooltip(el,{text:value,delay:0})});
}
function bindDragHelp(el,key){el.dataset.dragHelp=key;bindHelp(el,el.dataset.helpKey?ui(el.dataset.helpKey):el.dataset.help||"");}
function syncHelp(scope=document){
  for(const [el,binding]of helpBindings)if(!el.isConnected){binding.controller.destroy();helpBindings.delete(el);}
  for(const el of scope.querySelectorAll("[title]")){if(el.closest(".wb-tree-view"))continue;bindHelp(el,el.getAttribute("title"),{enabled:el.dataset.tooltipEnabled==="true"||!el.matches("button,input,select")});}
  for(const el of scope.querySelectorAll('[data-help-enabled="true"]')){const label=(el.getAttribute("aria-label")||el.textContent||"").trim();bindHelp(el,el.dataset.helpSameText!=="true"&&el.dataset.help?.trim()===label?fieldDescription(label)||"":el.dataset.helpKey?ui(el.dataset.helpKey):el.dataset.help,{allowSameText:el.dataset.helpSameText==="true"});}
  for(const title of scope.querySelectorAll("svg title"))title.remove();
}
document.addEventListener("pointerdown",hideChartTip,true);addEventListener("scroll",hideChartTip,true);addEventListener("blur",hideChartTip);
document.addEventListener("wb-tooltip-show",hideChartTip);
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!chartTip.hidden){event.preventDefault();event.stopPropagation();hideChartTip();}},true);
for(const dialog of document.querySelectorAll("dialog"))dialog.addEventListener("close",()=>{hideHelp();hideChartTip();});
function hideChartTip(){hideTip(chartTip);}
function showChartTip(heading,value,event,target){
  hideHelp();
  const host=target.closest("dialog")||document.body;if(chartTip.parentNode!==host)host.append(chartTip);
  chartTip.replaceChildren(node("div",heading),...(Array.isArray(value)?value:[node("strong",value)]));showTip(chartTip);
  const rect=target.getBoundingClientRect(),x=event?.clientX??rect.left+rect.width/2,y=event?.clientY??rect.top;
  placeTooltip(chartTip,x,y,target);
}
addEventListener("scroll",hideChartTip,true);addEventListener("blur",hideChartTip);
function bounds(id,items=[]){const s=chartViews.get(id)?.settings||{},end=s.range==="custom"?new Date(s.end).getTime():Date.now(),start=s.range==="all"?Math.min(...items.map(e=>new Date(e.timestamp||e.time||e.updated_at).getTime()).filter(Number.isFinite),end-86400000):s.range==="custom"?new Date(s.start).getTime():end-s.length*s.unit;return {start,end};}
function ranged(id,items){const {start,end}=bounds(id,items);return items.filter(item=>{const time=new Date(item.timestamp||item.time||item.updated_at).getTime();return Number.isFinite(time)&&time>=start&&time<=end;});}
function niceMax(value){if(value<=4)return Math.max(4,Math.ceil(value));const power=10**Math.floor(Math.log10(value/4)),step=Math.ceil(value/4/power)*power;return step*4;}
function statistics(values){const samples=values.filter(Number.isFinite).sort((a,b)=>a-b),size=samples.length;if(!size)return null;const percentile=ratio=>{const position=(size-1)*ratio,lower=Math.floor(position);return samples[lower]+(samples[Math.ceil(position)]-samples[lower])*(position-lower);};const total=samples.reduce((sum,value)=>sum+value,0);return {size,total,mean:total/size,p99:percentile(.99),p1:percentile(.01)};}
function measure(value,unit){if(unit==="bytes"){const scale=value>=1024**3?1024**3:value>=1024**2?1024**2:value>=1024?1024:1;return fmt(Math.round(value/scale*100)/100)+" "+({1:"B",1024:"KiB",1048576:"MiB",1073741824:"GiB"}[scale]);}return fmt(Math.round(value*100)/100)+" "+unit;}
function statisticLabels(stats,unit,basis,includeTotal=true){
  includeTotal=includeTotal&&unit!=="%";
  const count=includeTotal?(unit==="bytes"?["樣本數",fmt(stats?.size)]:["總數",Number.isFinite(stats?.total)?measure(stats.total,unit):"--"]):null,scope=fmt(stats?.size??0)+ui(" 個樣本");
  const pairs=[["平均值",Number.isFinite(stats?.mean)?measure(stats.mean,unit):"--"],["P99",stats?measure(stats.p99,unit):"--"],...(includeTotal?[count]:[]),["統計範圍",scope]],view=WorkbenchUI.createStatistics(node("div"),{items:pairs.map(([label,value],i)=>({label:ui(label),value,emphasis:i===1}))});
  view.element.classList.add("chart-statistics");for(const [i,item]of [...view.element.children].entries()){item.dataset.statisticSlot=String(includeTotal?i:[0,1,3][i]);const help=pairs[i][0]==="統計範圍"?basis:fieldDescription(pairs[i][0]);if(help){bindHelp(item,help);item.tabIndex=0;}}
  return view.element;
}
function chartEmpty(root){root.replaceChildren(node("p",ui("此範圍尚無活動紀錄"),"empty chart-empty"));}
function durationHistogram(id,events){
  bars(id,()=>{const samples=ranged(id,events).filter(event=>Number.isFinite(event.duration_ms)&&event.duration_ms>=0);if(!samples.length)return {};const peak=Math.max(...samples.map(event=>event.duration_ms),0),step=peak?niceMax(peak)/5:1,buckets=Array.from({length:peak?5:1},()=>[]);for(const event of samples)buckets[Math.min(buckets.length-1,Math.floor(event.duration_ms/step))].push(event);const labels=buckets.map((_,index)=>peak?fmt(index*step)+" - "+fmt((index+1)*step)+" ms":"0 ms");return Object.fromEntries(buckets.map((items,index)=>[labels[index],items.length]));},null,label=>{const samples=ranged(id,events).filter(event=>Number.isFinite(event.duration_ms)&&event.duration_ms>=0),peak=Math.max(...samples.map(event=>event.duration_ms),0),step=peak?niceMax(peak)/5:1,labels=Array.from({length:peak?5:1},(_,index)=>peak?fmt(index*step)+" - "+fmt((index+1)*step)+" ms":"0 ms"),index=labels.indexOf(label);openDetail({kind:"tool-duration-range",label,events:samples.filter(event=>Math.min(labels.length-1,Math.floor(event.duration_ms/step))===index)});});
}
let chartDrawing=false,chartTimer=null,chartObserver=null;
const chartJobs=new Map(),chartReady=new Set();
function resetChartQueue(){clearTimeout(chartTimer);chartTimer=null;chartObserver?.disconnect();chartJobs.clear();chartReady.clear();}
function drawNextChart(){
  chartTimer=null;
  const id=chartReady.values().next().value;if(id==null)return;
  chartReady.delete(id);const draw=chartJobs.get(id);chartJobs.delete(id);
  if(draw&&chartTarget(id)){chartDrawing=true;try{draw();settleChartState(id);}catch(error){console.error("LAM chart failed: "+error.name);settleChartState(id,error);}finally{chartDrawing=false;arrangeContentPanels(true);arrangeOverview();}}
  if(chartReady.size)chartTimer=setTimeout(drawNextChart,16);
}
function chartTarget(id){if(panelNeeded(id))return $(id).closest(".chart-data-region")||$(id);if(panelNeeded(id+"-statistics")){const panel=$(id+"-statistics");panel.classList.remove("empty-statistics");return panel;}return null;}
function deferChart(id,draw,projection){
  if(chartDrawing)return false;
  let target=chartTarget(id);if(!target)return true;
  const root=$(id),signature=projection===undefined?null:JSON.stringify([locale,display,chartViews.get(id)?.settings,root.clientWidth,getComputedStyle(root).fontSize,projection]);
  if(signature!==null&&root.chartSignature===signature)return true;
  chartJobs.set(id,()=>{draw();if(signature!==null)root.chartSignature=signature;});
  for(const panel of [$(id)?.closest(".panel"),$(id+"-statistics")])if(panel){const entry=panelDataState(panel);setPanelDataState(panel,entry.loaded?"refreshing":"loading");}
  target=chartTarget(id);
  if(typeof IntersectionObserver!=="function"){chartReady.add(id);if(chartTimer==null)chartTimer=setTimeout(drawNextChart,16);return true;}
  chartObserver??=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){chartObserver.unobserve(entry.target);chartReady.add(entry.target.dataset.lazyChart);}if(chartTimer==null&&chartReady.size)chartTimer=setTimeout(drawNextChart,16);},{rootMargin:"200px"});
  target.dataset.lazyChart=id;chartObserver.observe(target);return true;
}
let chartVisibilityFrame=0;
function scheduleVisibleCharts(){
  if(chartVisibilityFrame)return;
  chartVisibilityFrame=requestAnimationFrame(()=>{chartVisibilityFrame=0;for(const id of chartJobs.keys()){const target=chartTarget(id);if(!target)continue;const box=target.getBoundingClientRect();if(box.width&&box.height&&box.bottom>=-200&&box.top<=innerHeight+200){chartReady.add(id);chartObserver?.unobserve(target);}}if(chartReady.size&&chartTimer==null)chartTimer=setTimeout(drawNextChart,16);});
}
addEventListener("scroll",scheduleVisibleCharts,{passive:true});
function bars(id,counts,names,onClick,unit=ui("次"),segments){
  const view=chartViews.get(id);if(view)view.renderData={kind:"bars",args:[counts,names,onClick,unit,segments]};if(!chartDrawing&&!chartTarget(id))return;const values=typeof counts==="function"?counts(id):counts;if(deferChart(id,()=>bars(id,counts,names,onClick,unit,segments),[values,names,unit,segments,!!onClick]))return;counts=values;
  const s=chartViews.get(id)?.settings||{},entries=(id==="tool-duration-distribution"?Object.entries(counts):sorted(counts)).slice(0,rankingSize(s.top??display.ranking)),peak=Math.max(...entries.map(item=>item[1]),1),max=s.maximum||peak;
  if(["column","stacked"].includes(s.shape)){columnChart(id,entries,names,onClick,unit,s,segments);return;}
  if(["donut","pie"].includes(s.shape)){shareChart(id,counts,entries,names,onClick,unit,s.shape);return;}
  $(id).replaceChildren(...entries.map(([key,value],index)=>{
    const row=node("div",null,"bar-row"),label=names?.[key]||key;
    row.append(onClick?button(label,()=>{hideChartTip();onClick(key);},"bar-label chart-label-action"):node("span",label,"bar-label"),node("b",fmt(value)));
    const svg=svgNode("svg",{viewBox:"0 0 640 10",preserveAspectRatio:"none",role:"img","aria-label":label+" "+fmt(value)+" "+unit});
    svg.append(svgNode("rect",{width:640,height:10,rx:5,class:"bar-track"}),svgNode("rect",{width:640*Math.min(value,max)/max,height:10,rx:5,class:"bar-fill palette-"+index%8}));
    const text=fmt(value)+" "+unit;row.tabIndex=onClick?-1:0;row.setAttribute("aria-label",label+": "+text);
    for(const event of ["pointerenter","pointermove","focusin"])row.addEventListener(event,e=>showChartTip(rankTitle(id,key,label),text,e.type==="focusin"?null:e,row));
    for(const event of ["pointerleave","focusout"])row.addEventListener(event,hideChartTip);
    row.append(svg);return row;
  }));
  $(id).append(node("p",unit+(peak>max?ui(" · 超過上限的長條已截短"):""),"chart-unit"));
  if(s.statistics!==0&&entries.length)$(id).append(statisticLabels(statistics(entries.map(item=>item[1])),unit,ui("目前顯示項目")));
  if(!entries.length)chartEmpty($(id));
}
function columnChart(id,entries,names,onClick,unit,settings,series){
  const root=$(id);root.replaceChildren();if(!entries.length){chartEmpty(root);return;}
  const font=Math.max(Math.min(15,appearance.font),parseFloat(getComputedStyle(root).fontSize)*.857),textSize=text=>[...text].reduce((sum,char)=>sum+(/[\u2e80-\u9fff]/.test(char)?font:font*.58),0);
  const max=settings.maximum||niceMax(Math.max(...entries.map(item=>item[1]),1)),width=root.clientWidth||640,compact=new Intl.NumberFormat(locale,{notation:"compact",maximumFractionDigits:1}),axisValue=value=>textSize(fmt(max))>width*.27?compact.format(value):fmt(value),left=Math.max(40,Math.max(textSize(unit),textSize(axisValue(max)))+24),height=350,unitY=Math.max(18,font+4),plotTop=Math.max(52,unitY+font+12),plotHeight=240-plotTop,plotWidth=Math.max(1,width-left-16),slot=plotWidth/entries.length,wrap=node("div",null,"column-chart-scroll"),svg=svgNode("svg",{viewBox:"0 0 "+width+" "+height,role:"img","aria-label":ui(settings.shape==="stacked"?"堆疊直條圖":"直條圖"),class:"column-chart"});
  svg.style.setProperty("--column-font-size",font+"px");const slant=entries.some(([key])=>textSize(names?.[key]||key)>slot-8),labelStep=Math.max(1,Math.ceil((slant?font*1.6:font*2.5)/slot)),categories=[...new Set(entries.flatMap(([key,value])=>(series?.[key]||[["未分類",value]]).map(([name])=>name)))],colors=new Map(categories.map((name,index)=>[name,name==="未分類"?7:index%7]));
  for(let index=0;index<=4;index++){const y=240-index*plotHeight/4;svg.append(svgNode("line",{x1:left,x2:width-16,y1:y,y2:y,class:"grid-line"}),svgNode("text",{x:left-10,y:y+4,"text-anchor":"end"},axisValue(max*index/4)));}
  svg.append(svgNode("text",{x:left-10,y:unitY,class:"chart-axis-unit"},unit),svgNode("line",{x1:left,x2:left,y1:plotTop,y2:240,class:"axis-line"}),svgNode("line",{x1:left,x2:width-20,y1:240,y2:240,class:"axis-line"}));
  let labelBottom=270+font;
  for(const [index,[key,value]]of entries.entries()){const label=names?.[key]||key,x=left+index*slot+slot*.2,segments=settings.shape==="stacked"?series?.[key]||[["未分類",value]]:[[label,value]];let offset=0;
    for(const [part,[name,amount]]of segments.entries()){if(!Number.isFinite(amount))continue;const shown=Math.min(amount,Math.max(0,max-offset)),rect=svgNode("rect",{x,y:240-(offset+shown)/max*plotHeight,width:slot*.6,height:shown/max*plotHeight,rx:2,class:"column-segment palette-"+(settings.shape==="stacked"?colors.get(name):index)%8});const text=(settings.shape==="stacked"?ui(name)+": ":"")+fmt(amount)+" "+unit;rect.tabIndex=0;rect.setAttribute("role",onClick?"button":"img");rect.setAttribute("aria-label",label+": "+text);for(const event of ["pointerenter","pointermove","focusin"])rect.addEventListener(event,e=>showChartTip(rankTitle(id,key,label),text,e.type==="focusin"?null:e,rect));for(const event of ["pointerleave","focusout"])rect.addEventListener(event,hideChartTip);if(onClick){rect.addEventListener("click",()=>onClick(key));rect.addEventListener("keydown",event=>{if(["Enter"," "].includes(event.key)){event.preventDefault();onClick(key);}});}svg.append(rect);offset+=amount;}
    const size=textSize,center=x+slot*.3,limit=slant?Math.min(100,(center-8)/.82):slot-8;let caption=label;while(caption.length>1&&size(caption+(caption===label?"":"…"))>limit)caption=caption.slice(0,-1);if(caption!==label)caption+="…";const tick=svgNode("text",{x:center,y:slant?260:270,"text-anchor":slant?"end":"middle",...(slant?{transform:"rotate(-35 "+center+" 260)"}:{}),class:"column-label"},caption);tick.tabIndex=0;tick.setAttribute("aria-label",label);for(const event of ["pointerenter","pointermove","focusin"])tick.addEventListener(event,e=>showChartTip(rankTitle(id,key,label),fmt(value)+" "+unit,e.type==="focusin"?null:e,tick));for(const event of ["pointerleave","focusout"])tick.addEventListener(event,hideChartTip);svg.append(svgNode("line",{x1:center,x2:center,y1:240,y2:245,class:"axis-line"}));if(index%labelStep===0){svg.append(tick);const valueText=textSize(fmt(value))<=slot-4?fmt(value):compact.format(value);if(textSize(valueText)<=slot*labelStep-4)svg.append(svgNode("text",{x:center,y:240-Math.min(value,max)/max*plotHeight-8,"text-anchor":"middle",class:"column-value"},valueText));}
  }
  for(const tick of svg.querySelectorAll(".column-label"))if(slant)labelBottom=Math.max(labelBottom,260+textSize(tick.textContent)*Math.sin(35*Math.PI/180)+font);
  const fittedHeight=Math.ceil(labelBottom+12);svg.setAttribute("viewBox","0 0 "+width+" "+fittedHeight);svg.style.height=fittedHeight+"px";
  wrap.append(svg);root.append(wrap);if(settings.shape==="stacked"){const legend=node("div",null,"column-legend");for(const label of categories){const item=node("span");if(label.length>40){bindHelp(item,ui(label));item.tabIndex=0;}item.append(node("span",null,"pie-swatch palette-"+colors.get(label)),node("span",ui(label)));if(label==="未分類")bindHelp(item,ui("來源未提供完整分類, 或分類合計與總量不一致, 此項顯示已回報的總量"));legend.append(item);}root.append(legend);}
  if(settings.statistics!==0)root.append(statisticLabels(statistics(entries.map(item=>item[1])),unit,ui("目前顯示項目")));
}

function shareChart(id,counts,visible,names,onClick,unit,shape){
  const entries=visible.map(([key,value])=>({key,value,label:names?.[key]||key})),total=Object.values(counts).reduce((sum,value)=>sum+value,0),remaining=total-entries.reduce((sum,item)=>sum+item.value,0);
  if(remaining>0)entries.push({key:null,value:remaining,label:ui("其他項目")});
  const root=$(id);root.replaceChildren();if(!total){chartEmpty(root);return;}
  const layout=node("div",null,"pie-layout"),svg=svgNode("svg",{viewBox:"0 0 240 240",role:"img","aria-label":ui("分布圖"),class:"pie-figure"}),legend=node("div",null,"pie-legend");let angle=-Math.PI/2;
  for(const [index,item]of entries.entries()){
    const share=item.value/total,end=angle+share*Math.PI*2,x1=120+96*Math.cos(angle),y1=120+96*Math.sin(angle),x2=120+96*Math.cos(end),y2=120+96*Math.sin(end),color="palette-"+index%8;
    const segment=share===1?svgNode("circle",{cx:120,cy:120,r:96,class:"pie-segment "+color}):svgNode("path",{d:`M 120 120 L ${x1} ${y1} A 96 96 0 ${share>.5?1:0} 1 ${x2} ${y2} Z`,class:"pie-segment "+color});
    const info=fmt(item.value)+" "+unit+" · "+fmt(Math.round(share*1000)/10)+"%";segment.tabIndex=0;segment.setAttribute("aria-label",item.label+": "+info);segment.setAttribute("role",onClick&&item.key?"button":"img");
    for(const event of ["pointerenter","pointermove","focusin"])segment.addEventListener(event,e=>showChartTip(rankTitle(id,item.key,item.label),info,e.type==="focusin"?null:e,segment));for(const event of ["pointerleave","focusout"])segment.addEventListener(event,hideChartTip);
    if(onClick&&item.key){segment.addEventListener("click",()=>onClick(item.key));segment.addEventListener("keydown",event=>{if(["Enter"," "].includes(event.key)){event.preventDefault();onClick(item.key);}});}
    svg.append(segment);angle=end;const row=node("div",null,"pie-legend-row"),swatch=node("span",null,"pie-swatch "+color);row.append(swatch,onClick&&item.key?button(item.label,()=>onClick(item.key),"link"):node("span",item.label),node("b",info));legend.append(row);
  }
  if(shape==="donut"){svg.append(svgNode("circle",{cx:120,cy:120,r:58,class:"pie-hole","pointer-events":"none"}),svgNode("text",{x:120,y:125,"text-anchor":"middle",class:"pie-unit","pointer-events":"none"},unit));}
  layout.append(svg,legend);root.append(layout,node("p",ui("合計 ")+fmt(total)+" "+unit,"chart-unit"));if(chartViews.get(id)?.settings.statistics!==0)root.append(statisticLabels(statistics(visible.map(item=>item[1])),unit,ui("目前顯示項目")));
}
function timeline(id,noteId,series,unit=ui("次"),average=false,lanes=[{key:"calls"}],includeTotal=true){
  const recipe=chartViews.get(id);if(recipe&&!recipe.projecting)recipe.renderData={kind:"timeline",args:[series,unit,average,lanes,includeTotal]};
  if(!chartDrawing&&!chartTarget(id))return;
  if(deferChart(id,()=>timeline(id,noteId,series,unit,average,lanes,includeTotal),[ranged(id,series||[]),unit,average,lanes,includeTotal,Math.floor(Date.now()/60000)]))return;
  const svg=$(id),view=chartViews.get(id),note=$(noteId);note.dataset.chartFor=id;view?.statisticsRoot?.replaceChildren();view?.statisticsPanel?.classList.add("empty-statistics");svg.replaceChildren();svg.onpointermove=svg.onpointerleave=svg.onkeydown=svg.onfocus=svg.onblur=null;
  const empty=()=>{svg.classList.add("chart-is-empty");svg.removeAttribute("tabindex");$(noteId).classList.add("chart-empty");$(noteId).textContent=ui("此範圍尚無活動紀錄");};
  svg.classList.remove("chart-is-empty");$(noteId).classList.remove("chart-empty");if(!series?.length){empty();return;}
  const s=chartViews.get(id)?.settings||{};lanes=[...lanes.filter(lane=>!lane.total).slice(0,s.lines??display.lines??displayDefaults.lines),...lanes.filter(lane=>lane.total)];const range=bounds(id,series),end=range.end;
  let interval=Math.max(60000,s.interval||3600000);while((end-range.start)/interval>240)interval*=2;
  const start=Math.floor(range.start/interval)*interval,slots=Math.max(1,Math.ceil((end-start)/interval)),values=Array.from({length:slots},(_,i)=>({time:start+interval*i,totals:lanes.map(()=>0),samples:lanes.map(()=>0)})),samples=lanes.map(()=>[]);
  for(const item of series){const time=new Date(item.time).getTime(),index=Math.min(slots-1,Math.floor((time-start)/interval));if(!Number.isFinite(time)||time<range.start||time>end||index<0)continue;for(const [lane,{key}]of lanes.entries())if(Number.isFinite(item[key])){values[index].totals[lane]+=item[key];values[index].samples[lane]++;samples[lane].push(item[key]);}}
  if(!samples.some(lane=>lane.length)){empty();return;}
  for(const item of values)item.calls=item.totals.map((value,lane)=>average?item.samples[lane]?Math.round(value/item.samples[lane]*100)/100:null:value);
  const stats=lanes.map((_,lane)=>statistics(average?samples[lane]:values.map(item=>item.calls[lane]))),multi=lanes.length>1;
  const peak=Math.max(...values.flatMap(item=>item.calls).filter(Number.isFinite),s.statistics===0?0:Math.max(...stats.map(stat=>stat?.p99||0)),1),max=s.maximum||niceMax(peak),scale=740/(svg.clientWidth||740),labelSize=Math.max(Math.min(15,appearance.font),parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--font-size"))*.75||15),compact=new Intl.NumberFormat(locale,{notation:"compact",maximumFractionDigits:1}),axisValue=value=>unit==="bytes"?measure(value,unit):Math.abs(value)>=10000?compact.format(value):fmt(value),left=Math.min(300,Math.max(58,(Math.max(axisValue(max).length,unit.length)*labelSize*.66+24)*scale)),unitY=labelSize*scale+4,plotTop=Math.max(38,unitY+labelSize*scale+12*scale),viewHeight=Math.max(240,(svg.clientHeight||220)*scale),plotBottom=viewHeight-labelSize*scale*3,plotHeight=plotBottom-plotTop,plotWidth=710-left,width=plotWidth/slots;
  svg.style.setProperty("--chart-label-size",labelSize*scale+"px");svg.setAttribute("viewBox","0 0 740 "+viewHeight);
  for(let i=0;i<=4;i++){const y=plotBottom-i*plotHeight/4;svg.append(svgNode("line",{x1:left,x2:710,y1:y,y2:y,class:"grid-line"}),svgNode("text",{x:left-10,y:y+4,"text-anchor":"end"},axisValue(max*i/4)));}
  svg.append(svgNode("text",{x:left-10,y:unitY,class:"chart-axis-unit"},unit),svgNode("line",{x1:left,x2:left,y1:plotTop,y2:plotBottom,class:"axis-line"}),svgNode("line",{x1:left,x2:710,y1:plotBottom,y2:plotBottom,class:"axis-line"}));
  for(const [lane]of lanes.entries()){
    const points=[];values.forEach((item,i)=>{const value=item.calls[lane];if(value===null){points.push(null);return;}const height=Math.min(value,max)/max*plotHeight,x=left+i*width;points.push((x+width/2)+","+(plotBottom-height));if(!["line","area"].includes(s.shape)){const barWidth=width/lanes.length;svg.append(svgNode("rect",{x:x+lane*barWidth,y:plotBottom-height,width:Math.max(.5,barWidth-1),height,rx:2,...multi?{class:"column-segment palette-"+lane%8}:{}}));}});
    if(["line","area"].includes(s.shape)){let segment=[];const draw=()=>{const color=multi?" palette-"+lane%8:"";if(s.shape==="area"&&segment.length>1){const first=segment[0].split(",")[0],last=segment.at(-1).split(",")[0];svg.append(svgNode("polygon",{points:first+","+plotBottom+" "+segment.join(" ")+" "+last+","+plotBottom,class:"trend-area"+color}));}if(segment.length>1)svg.append(svgNode("polyline",{points:segment.join(" "),class:"trend-line"+color,fill:"none",...multi&&lane%3?{"stroke-dasharray":lane%3===1?"7 3":"2 3"}:{}}));else if(segment.length){const [cx,cy]=segment[0].split(",");svg.append(svgNode("circle",{cx,cy,r:3,class:"trend-dot"+color}));}segment=[];};for(const point of points)if(point===null)draw();else segment.push(point);draw();}
  }
  if(!multi&&stats[0]&&s.statistics!==0)for(const [label,value,cls]of [["平均值",stats[0].mean,"mean-line"],["P99",stats[0].p99,"p99-line"]]){const y=plotBottom-Math.min(value,max)/max*plotHeight;svg.append(svgNode("line",{x1:left,x2:710,y1:y,y2:y,class:"statistic-line "+cls}));}
  const cursor=svgNode("g",{class:"chart-cursor",visibility:"hidden","pointer-events":"none"}),guide=svgNode("line",{y1:plotTop,y2:plotBottom}),dots=lanes.map((_,lane)=>svgNode("circle",{r:5,...multi?{class:"trend-dot palette-"+lane%8}:{}}));cursor.append(guide,...dots);svg.append(cursor);svg.tabIndex=0;
  let selected=0;
  function showPoint(index,event){
    selected=Math.max(0,Math.min(index,values.length-1));const item=values[selected],x=left+(selected+.5)*width;
    guide.setAttribute("x1",x);guide.setAttribute("x2",x);for(const [lane,dot]of dots.entries()){const value=item.calls[lane];dot.setAttribute("cx",x);dot.setAttribute("cy",plotBottom-Math.min(value,max)/max*plotHeight);dot.setAttribute("visibility",value===null?"hidden":"visible");}cursor.setAttribute("visibility","visible");
    const heading=when(new Date(Math.max(item.time,range.start)).toISOString())+" - "+when(new Date(Math.min(item.time+interval,end)).toISOString()),readings=lanes.map(({label},lane)=>(label?ui(label)+": ":"")+(item.calls[lane]===null?"--":measure(item.calls[lane],unit))),text=readings.join(" · ");showChartTip(heading,multi?readings.map((value,lane)=>node("strong",value,"chart-tooltip-row palette-"+lane%8)):text,event,svg);
    svg.setAttribute("aria-label",ui(chartViews.get(id)?.title||"活動趨勢")+" · "+heading+": "+text);
  }
  svg.onpointermove=event=>{const matrix=svg.getScreenCTM();if(!matrix)return;const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;const local=point.matrixTransform(matrix.inverse());if(local.x<left||local.x>710||local.y<plotTop||local.y>plotBottom){cursor.setAttribute("visibility","hidden");hideChartTip();return;}showPoint(Math.floor((local.x-left)/width),event);};
  svg.onfocus=()=>showPoint(selected);svg.onkeydown=event=>{if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;event.preventDefault();showPoint(event.key==="Home"?0:event.key==="End"?values.length-1:selected+(event.key==="ArrowRight"?1:-1));};
  svg.onpointerleave=svg.onblur=()=>{cursor.setAttribute("visibility","hidden");hideChartTip();};
  const ticks=Math.max(1,Math.min(4,Math.floor(plotWidth/scale/(labelSize*10))));for(let i=0;i<=ticks;i++){const time=start+(end-start)*i/ticks,x=left+plotWidth*i/ticks,label=new Date(time).toLocaleString(locale,{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});svg.append(svgNode("line",{x1:x,x2:x,y1:plotBottom,y2:plotBottom+6}),svgNode("text",{x,y:plotBottom+labelSize*scale+12,"text-anchor":i===0?"start":i===ticks?"end":"middle"},label));}
  const summary=node("span",ui("每 ")+fmt(interval/60000)+ui(" 分鐘 · 最高 ")+measure(Math.max(...values.flatMap(v=>v.calls).filter(Number.isFinite),0),unit)+(average?ui(" · 區間平均"):"")+(peak>max?ui(" · 超過上限的數值已截短"):""),"chart-note-summary");bindHelp(summary,summary.textContent);$(noteId).replaceChildren(summary);
  if(lanes.some(lane=>lane.label)){const legend=node("span",null,"trend-legend");for(const [lane,{label,key,title}]of lanes.entries()){const item=node("span"),text=ui(label||key);if(title||text.length>40){bindHelp(item,title||text,{allowSameText:true});item.tabIndex=0;}item.append(node("span",null,"pie-swatch palette-"+lane%8),node("span",text));legend.append(item);}$(noteId).prepend(legend);}
  if(s.statistics!==0)for(const [lane,stat]of stats.entries())if(stat){const group=node("span",null,"trend-statistic-group wb-statistic-group");if(multi){const heading=node("b"),label=ui(lanes[lane].label||lanes[lane].key);bindHelp(heading,lanes[lane].title||label);heading.textContent=label;heading.tabIndex=0;group.append(heading);}group.append(statisticLabels(stat,unit,ui(average?"區間內更新樣本":"每個時間區間計為 1 個樣本, 包含沒有活動的區間"),includeTotal));if(view?.statisticsRoot)view.statisticsRoot.append(group);}
  if(view?.statisticsPanel)view.statisticsPanel.classList.toggle("empty-statistics",!view.statisticsRoot.childElementCount);
}
function categoryTimeline(id,noteId,events,key,names=null,weight=null){
  const view=chartViews.get(id);if(view)view.renderData={kind:"category",args:[events,key,names,weight]};
  if(!chartDrawing&&!chartTarget(id))return;
  if(deferChart(id,()=>categoryTimeline(id,noteId,events,key,names,weight),[ranged(id,events),key,names,weight,Math.floor(Date.now()/60000)]))return;
  const selected=ranged(id,events),totals=new Map();for(const event of selected){const category=event[key]||ui("未知"),count=weight?event[weight]:1;if(Number.isFinite(count)&&count>=0)totals.set(category,(totals.get(category)||0)+count);}
  const settings=chartViews.get(id)?.settings||{},categories=[...totals].sort(([a,x],[b,y])=>y-x||sortCollator.compare(a,b)).slice(0,settings.lines??display.lines??displayDefaults.lines),lanes=categories.map(([category],index)=>({key:"series"+index,label:names?.[category]||category,title:category})),indexes=new Map(categories.map(([category],index)=>[category,index]));
  if(settings.total)lanes.push({key:"total",label:ui("合計"),total:true});
  const samples=selected.map(event=>{const index=indexes.get(event[key]||ui("未知")),sample={time:event.timestamp||event.time||event.updated_at},count=weight?event[weight]:1;if(index!=null)sample["series"+index]=count;if(settings.total&&Number.isFinite(count)&&count>=0)sample.total=count;return sample;});if(view)view.projecting=true;try{timeline(id,noteId,lanes.length?samples:[],ui("次"),false,lanes);}finally{if(view)view.projecting=false;}
}
function hourly(events){return events.filter(event=>event.timestamp).map(event=>({time:event.timestamp,calls:1}));}
function activeThreadsTimeline(id,noteId,events){
  const view=chartViews.get(id);if(view)view.renderData={kind:"threads",args:[events]};
  if(!chartDrawing&&!chartTarget(id))return;
  if(deferChart(id,()=>activeThreadsTimeline(id,noteId,events),[ranged(id,events),Math.floor(Date.now()/60000)]))return;
  const {start,end}=bounds(id,events),s=chartViews.get(id)?.settings||{};let interval=Math.max(60000,s.interval||3600000);while((end-start)/interval>240)interval*=2;
  const first=Math.floor(start/interval)*interval,slots=Math.max(1,Math.ceil((end-first)/interval)),groups=new Map();
  for(const event of ranged(id,events)){if(!event.thread_id)continue;const time=new Date(event.timestamp||event.time).getTime(),slot=Math.min(slots-1,Math.floor((time-first)/interval));if(!Number.isFinite(time)||slot<0)continue;if(!groups.has(slot))groups.set(slot,new Set());groups.get(slot).add(event.thread_id);}
  if(view)view.projecting=true;try{timeline(id,noteId,[...groups].map(([slot,threads])=>({time:new Date(Math.max(start,first+slot*interval)).toISOString(),calls:threads.size})),ui("對話數"));}finally{if(view)view.projecting=false;}
}
const overviewShapes={"monitor-read-chart":["line","折線圖"],"sqlite-retained-chart":["line","折線圖"],"web-retained-chart":["line","折線圖"],"mcp-retained-chart":["line","折線圖"],"skill-time-chart":["line","折線圖"],"tool-time-chart":["line","折線圖"],"check-time-chart":["line","折線圖"],"overview-account-card":["bar","橫條圖"],"overview-account-quota":["bar","橫條圖"],"activity-chart":["line","折線圖"],"source-chart":["bar","橫條圖"],"model-chart":["column","直條圖"],"environment-chart":["bar","橫條圖"],"trigger-chart":["bar","橫條圖"],"overview-tools-chart":["bar","橫條圖"],"overview-token-chart":["bar","橫條圖"],"overview-error-chart":["bar","橫條圖"],"overview-file-chart":["column","直條圖"],"overview-sql-chart":["column","直條圖"],"overview-cpu-chart":["line","折線圖"],"overview-source-column":["column","直條圖"],"overview-model-ring":["donut","環圈圖"],"overview-model-pie":["pie","圓餅圖"],"overview-token-stack":["stacked","堆疊直條圖"],"overview-web-chart":["line","折線圖"],"overview-error-time-chart":["line","折線圖"],"overview-refresh-chart":["line","折線圖"],"overview-read-chart":["line","折線圖"],"overview-git-chart":["bar","橫條圖"],"overview-skill-chart":["bar","橫條圖"],"overview-check-chart":["bar","橫條圖"],"overview-quota-chart":["bar","橫條圖"],"overview-dot-chart":["bar","橫條圖"]};
function rankingSize(value){return value===0||value==="all"?undefined:Number.isInteger(value)&&value>0?value:displayDefaults.ranking;}
const cardLibrary=new Map(),overviewCopies=new Map(),defaultElementOrders=new Map();
function chartControls(id,trend=false,series=false,baseId=id){
  const controls=node("div",null,"chart-options"),form=node("div",null,"chart-controls");const saved=preferences.charts?.[id]||(id.endsWith("-retained-chart")?preferences.charts?.["monitor-retained-chart"]:null)||{},sampled=baseId.startsWith("monitor-")||baseId.endsWith("-retained-chart");
  const localDate=time=>new Date(time-new Date(time).getTimezoneOffset()*60000).toISOString().slice(0,16);
  const settings={range:trend?"recent":"all",length:sampled?60:24,unit:sampled?60000:3600000,interval:sampled?60000:3600000,top:display.ranking==="all"?0:display.ranking,lines:display.lines??displayDefaults.lines,maximum:0,statistics:trend?1:0,shape:trend?"line":id==="tool-duration-distribution"?"column":"bar",start:localDate(Date.now()-86400000),end:localDate(Date.now())};
  const fields={};
  const types=baseId!==id?cardLibrary.get(baseId).types:trend?[["line","折線圖"],["area","面積圖"],["bar","長條圖"]]:[["bar","橫條圖"],["column","直條圖"],...(["usage-model-chart","overview-token-chart","overview-token-stack"].includes(id)?[["stacked","堆疊直條圖"]]:[]),["donut","環圈圖"],["pie","圓餅圖"]],shape=saved.shape;
  if(overviewShapes[id])settings.shape=overviewShapes[id][0];
  const defaults={...settings,...trend&&series&&!sampled?{total:false}:{}};
  if(types.some(([key])=>key===shape))settings.shape=shape;
  const choices={range:["all","recent","custom"],unit:[60000,3600000,86400000],interval:[60000,300000,900000,3600000,21600000,86400000],lines:[3,5,10],statistics:[0,1]},limits={length:[1,365],maximum:[0,1000000000],top:[0,1000000000]};
  for(const [key,value]of Object.entries(saved))if(Object.hasOwn(settings,key)){const normalized=typeof settings[key]==="number"?Number(value):value;if(choices[key]?.includes(normalized)||limits[key]&&Number.isFinite(normalized)&&normalized>=limits[key][0]&&normalized<=limits[key][1])settings[key]=normalized;else if(["start","end"].includes(key)&&typeof value==="string")settings[key]=value;}
  if(trend&&series&&!sampled)settings.total=saved.total===true;
  if(id.endsWith("-retained-chart"))settings.statistics=0;
  let initialized=false;
  function ensureControls(){if(initialized)return;initialized=true;

  function copyNode(tag,text){const el=node(tag,ui(text));if(editableCopy(text))copyTargets.push({text:el.firstChild,base:text,before:"",after:""});return el;}
  function select(key,label,items){const el=node("select");for(const [value,text]of items){const option=copyNode("option",text);option.value=value;el.append(option);}fields[key]=el;const wrap=node("label",null,"setting-row");wrap.append(copyNode("span",label),el);form.append(wrap);}
  function input(key,label,type,min,max){const el=node("input");el.type=type;if(type==="number")configureIntegerInput(el);if(min!=null)el.min=min;if(max!=null)el.max=max;fields[key]=el;const wrap=node("label",null,"setting-row");wrap.append(copyNode("span",label),el);form.append(wrap);}
  select("range","時間範圍",[["all","全部紀錄"],["recent","最近一段時間"],["custom","指定起訖"]]);
  input("length","最近","number",1,365);select("unit","時間單位",[[60000,"分鐘"],[3600000,"小時"],[86400000,"天"]]);
  input("start","開始時間","datetime-local");input("end","結束時間","datetime-local");
  if(trend)select("interval","時間間隔",[[60000,"1 分鐘"],[300000,"5 分鐘"],[900000,"15 分鐘"],[3600000,"1 小時"],[21600000,"6 小時"],[86400000,"1 天"]]);
  if(!trend){select("top","顯示項目",[]);fillDisplayOptions(fields.top,settings.top,true);form.prepend(fields.top.parentElement);}if(series)select("lines","顯示線數",[[3,"3 條"],[5,"5 條"],[10,"10 條"]]);
  select("shape","呈現方式",types);form.prepend(fields.shape.parentElement);
  input("maximum",trend?"Y 軸上限 (0 = 自動)":"數值上限 (0 = 自動)","number",0,1000000000);
  if(trend&&!id.endsWith("-retained-chart"))select("statistics","統計指標",[[1,"顯示平均值與百分位數"],[0,"隱藏統計指標"]]);
  if(trend&&series&&!sampled){const row=node("div",null,"setting-row"),toggle=node("input");toggle.type="checkbox";toggle.className="switch";toggle.setAttribute("role","switch");toggle.setAttribute("aria-label",ui("顯示合計線"));toggle.checked=settings.total;row.append(copyNode("span","顯示合計線"),toggle);bindHelp(row,ui("合計包含所有項目, 不占顯示線數"));toggle.addEventListener("change",()=>{settings.total=toggle.checked;saveView();if(data)renderCharts();feedback("chart-settings-message",ui("圖表已更新"));});form.append(row);}
  for(const [key,el]of Object.entries(fields)){const value=settings[key];if(el.tagName==="SELECT"?[...el.options].some(o=>o.value===String(value)):el.type==="number"?Number.isFinite(Number(value))&&Number(value)>=Number(el.min)&&Number(value)<=Number(el.max):typeof value==="string")settings[key]=["length","unit","interval","top","lines","maximum","statistics"].includes(key)?Number(value):value;el.value=settings[key];}
  if(id.endsWith("-retained-chart"))settings.statistics=0;
  function showFields(){fields.maximum.parentElement.hidden=!trend&&["donut","pie"].includes(settings.shape);for(const key of ["length","unit"])fields[key].parentElement.hidden=settings.range!=="recent";for(const key of ["start","end"])fields[key].parentElement.hidden=settings.range!=="custom";}
  form.addEventListener("change",event=>{const key=Object.entries(fields).find(([,el])=>el===event.target)?.[0];if(!key)return;if(key==="length")roundNumber(event.target);const next={...settings,[key]:["length","unit","interval","top","lines","maximum","statistics"].includes(key)?Number(event.target.value):event.target.value};if(!event.target.checkValidity()||next.range==="custom"&&(!next.start||!next.end||new Date(next.start)>=new Date(next.end))){event.target.setAttribute("aria-invalid","true");feedback("chart-settings-message",ui("請檢查時間起訖或數值"),"error");return;}event.target.removeAttribute("aria-invalid");Object.assign(settings,next);showFields();saveView();if(data)renderCharts();feedback("chart-settings-message",ui("圖表已更新"));});
  showFields();controls.append(form);applyCopy();
  }
  controls.hidden=true;const heading=$(id).previousElementSibling,head=node("div",null,"panel-head chart-head"),actions=node("div",null,"chart-actions"),open=button("⚙",()=>openChartSettings(id),"icon-button chart-setting-button");
  function updateType(){if(fields.shape)fields.shape.value=settings.shape;}
  updateType();open.setAttribute("aria-label",heading.textContent+ui(" 圖表設定"));heading.replaceWith(head);actions.append(open);head.append(heading,actions);$(id).before(controls);const title=heading.dataset.copyBase||heading.textContent;let statisticsRoot,statisticsPanel;
  if(trend&&!id.endsWith("-retained-chart")){statisticsPanel=node("section",null,"panel chart-statistics-panel empty-statistics");statisticsPanel.id=id+"-statistics";statisticsPanel.dataset.visibilityKey=statisticsPanel.id;statisticsPanel.dataset.cardKey=statisticsPanel.id;statisticsPanel.dataset.chartStatistics=id;const caption=ui(title);statisticsRoot=node("div",null,$(id).closest(".overview-panels")?"bar-chart":"statistics-content");statisticsRoot.id=id+"-statistics-content";statisticsPanel.append(node("h3",caption),statisticsRoot);$(id).closest(".panel").after(statisticsPanel);}
  chartViews.set(id,{settings,defaults,fields,controls,title,updateType,statisticsRoot,statisticsPanel,ensureControls,trend,series});
  const owner=baseId!==id?cardLibrary.get(baseId).owner:cardOwner($(id)),kind=trend?series?"比較":"趨勢":/排行/.test(title)?"排行":"分布";cardLibrary.set(id,{id,baseId,owner,title,kind,types,trend,series});
  if(statisticsPanel)cardLibrary.set(statisticsPanel.id,{id:statisticsPanel.id,baseId,owner,title,kind:"統計",types:[],chartId:id});
  if(statisticsPanel&&$(id).closest(".overview-panels")){const key=statisticsPanel.id;statisticsPanel.dataset.tabOrder=key;statisticsPanel.classList.add("tab-order-row");overviewPanels.set(key,statisticsPanel);overviewDefault.push(key);overviewDefaultHidden.push(key);overviewOrder.push(key);if(!preferences.overview?.order?.includes(key)||preferences.overview.hidden?.includes(key))overviewHidden.add(key);}
}
function openChartSettings(id){$("chart-settings-message").textContent="";chartSelection=id;const view=chartViews.get(id);view.ensureControls();$("chart-settings-title").textContent=ui(view.title)+ui(" · 圖表設定");view.controls.hidden=false;$("chart-settings-content").replaceChildren(view.controls);if(!$("chart-dialog").open)openDialog($("chart-dialog"));}
$("chart-settings-close").addEventListener("click",()=>$("chart-dialog").close());$("chart-dialog").addEventListener("close",()=>{if(chartSelection){const view=chartViews.get(chartSelection);view.controls.hidden=true;$(chartSelection).before(view.controls);chartSelection=null;}});
function pathNames(paths){
  const parts=[...new Set(paths)].map(path=>({path,parts:path.replace(/\\/g,"/").split("/").filter(Boolean)})),names=Object.create(null);
  for(const item of parts){let size=1,label=item.parts.slice(-size).join("/");while(size<item.parts.length&&parts.some(other=>other!==item&&other.parts.slice(-size).join("/")===label))label=item.parts.slice(-++size).join("/");names[item.path]=label||item.path;}
  return names;
}
function rankTitle(id,key,label){return /^(?:file|folder)-(?:count|read|write|size|read-count|write-count)-rank$/.test(cardLibrary.get(id)?.baseId||id)?key:label;}
function renderRankingCard(id,kind,field=null,folder=false,operation=null){
  const recipe=chartViews.get(id);if(recipe)recipe.renderData={kind:"rank",args:[kind,field,folder,operation]};if(!chartDrawing&&!chartTarget(id))return;const projection=kind==="url"||kind==="site"?ranged(id,(data.mcp?.events||[]).filter(event=>event.server==="web")):ranged(id,filteredFiles());if(deferChart(id,()=>renderRankingCard(id,kind,field,folder,operation),[kind,field,folder,operation,projection,kind==="size"?fileSnapshots.get(activeSourceWindow()):null]))return;
  const groups=new Map();if(kind==="size"){const files=filteredFiles(),snapshot=fileSnapshots.get(activeSourceWindow()),locations=new Set(files.map(fileLocation)),sizes=new Map((snapshot?.files||[]).filter(file=>locations.has(fileLocation(file))&&Number.isFinite(file.bytes)).map(file=>[fileLocation(file),file]));bars(id,Object.fromEntries([...sizes].map(([path,file])=>[path,file.bytes])),pathNames([...sizes.keys()]),path=>openDetail({kind:"file",event:sizes.get(path),fileMetadata:sizes.get(path)}),"bytes");
  }else if(kind==="url"||kind==="site"){for(const item of references(ranged(id,(data.mcp?.events||[]).filter(event=>event.server==="web")))){const key=kind==="url"?item.url:new URL(item.url).hostname;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}bars(id,Object.fromEntries([...groups].map(([key,items])=>[key,items.length])),null,key=>openDetail({kind:"web-reference",key,items:groups.get(key)}));
  }else{for(const item of ranged(id,filteredFiles())){if(operation==="read"&&item.operation!=="read"||operation==="change"&&item.operation==="read"||field&&!Number.isFinite(item[field]))continue;const path=fileLocation(item),key=folder?path.replace(/[\\/][^\\/]*$/,""):path;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}bars(id,Object.fromEntries([...groups].map(([key,items])=>[key,field?items.reduce((total,item)=>total+item[field],0):items.length])),pathNames([...groups.keys()]),path=>openDetail({kind:"file-group",path,items:groups.get(path)}),field?"bytes":ui("次"));if(field&&!groups.size)$(id).querySelector(".empty").textContent=ui(field==="read_bytes"?"來源未提供讀取量":"來源未提供寫入量");}
  const view=chartViews.get(id);if(view)view.renderData={kind:"rank",args:[kind,field,folder,operation]};
}
function renderActivityRankings(){
  for(const [id,kind]of [["web-url-rank","url"],["web-site-rank","site"]])renderRankingCard(id,kind);
  for(const [id,field,folder,operation]of [["file-count-rank",null,false],["folder-count-rank",null,true],["file-read-count-rank",null,false,"read"],["file-write-count-rank",null,false,"change"],["file-read-rank","read_bytes",false],["file-write-rank","write_bytes",false]])renderRankingCard(id,"file",field,folder,operation);
  renderRankingCard("file-size-rank","size");
}

function renderCharts(){
  if(!data)return;resetChartQueue();applyOverview();applyContentVisibility();for(const view of chartViews.values())view.updateType();renderActivityRankings();const c=data.codex,threads=c.threads||[],events=data.mcp?.events||[];
  bars("usage-model-chart",usageModelCounts,{unknown:"--"},model=>openDetail({kind:"usage-model",model}),"tokens",usageModelSegments);
  timeline("activity-chart","activity-chart-note",c.activity_series||[]);
  bars("top-tools",cardId=>ranged(cardId,c.tool_series||[]).reduce((out,e)=>(out[e.tool]=(out[e.tool]||0)+e.calls,out),Object.create(null)),null,tool=>openDetail({kind:"tool",tool}));
  bars("overview-source-column",cardId=>countBy(ranged(cardId,events),"server"));bars("overview-model-ring",cardId=>countBy(ranged(cardId,threads),"model"),{unknown:"--"},null,ui("對話數"));bars("overview-model-pie",cardId=>countBy(ranged(cardId,threads),"model"),{unknown:"--"},null,ui("對話數"));bars("overview-token-stack",usageModelCounts,{unknown:"--"},null,"tokens",usageModelSegments);
  bars("source-chart",cardId=>countBy(ranged(cardId,events),"server"),null,server=>{if(server==="web"){navigateToTab("web");return;}navigateToMcpSource(server);});
  bars("model-chart",cardId=>countBy(ranged(cardId,threads),"model"),{unknown:ui("未知")},null,ui("對話數"));
  bars("environment-chart",cardId=>countBy(ranged(cardId,threads),"environment"),labels.environment,null,ui("對話數"));
  bars("trigger-chart",cardId=>countBy(ranged(cardId,threads),"trigger"),labels.trigger,null,ui("對話數"));
  bars("mcp-source-chart",cardId=>({...Object.fromEntries((data.mcp?.servers||[]).filter(source=>source.server!=="web").map(source=>[source.server,0])),...countBy(ranged(cardId,events.filter(event=>event.server!=="web")),"server")}),null,navigateToMcpSource);
  bars("mcp-action-chart",cardId=>countBy(ranged(cardId,events.filter(e=>e.server!=="web"&&(mcpSource==="all"||e.server===mcpSource))),"action"),actionLabels);
  bars("sqlite-operation-chart",cardId=>countBy(ranged(cardId,c.sqlite?.events||[]),"operation"),sqlLabels);
  const git=(c.git?.events||[]).filter(e=>$("filter-git").value==="all"||e.operation===$("filter-git").value);
  bars("git-chart",cardId=>countBy(ranged(cardId,git),"operation"),null,key=>{$("filter-git").value=key;renderGit();renderCharts();});
  timeline("git-time-chart","git-chart-note",hourly(git));categoryTimeline("git-breakdown-chart","git-breakdown-note",git,"operation");
  bars("skill-chart",cardId=>countBy(ranged(cardId,c.skills?.events||[]),"skill"),null,skill=>openDetail({kind:"skill",skill}));
  bars("check-chart",cardId=>countBy(ranged(cardId,c.checks||[]),"operation"));
  timeline("web-time-chart","web-chart-note",hourly(events.filter(e=>e.server==="web")));
  const files=filteredFiles();bars("file-operation-chart",cardId=>countBy(ranged(cardId,files),"operation"),fileLabels);timeline("file-time-chart","file-chart-note",hourly(files));categoryTimeline("file-breakdown-chart","file-breakdown-note",files,"operation",fileLabels);
  const conversationThreads=filteredThreads();timeline("conversation-time-chart","conversation-time-note",hourly(conversationThreads.flatMap(thread=>thread.tool_events||[])));
  bars("conversation-model-chart",cardId=>countBy(ranged(cardId,conversationThreads),"model"),{unknown:ui("未知")},null,ui("對話數"));bars("conversation-environment-chart",cardId=>countBy(ranged(cardId,conversationThreads),"environment"),labels.environment,null,ui("對話數"));
  const errors=data.errors?.events||[],logs=logData?.entries||[];
  timeline("log-time-chart","log-time-note",hourly(logs));categoryTimeline("log-level-chart","log-level-note",logs,"severity");bars("log-source-chart",cardId=>countBy(ranged(cardId,logs),"source"),Object.fromEntries((logData?.sources||[]).map(source=>[source.source,logSource(source.source)])));
  bars("error-source-chart",cardId=>countBy(ranged(cardId,errors),"category"),errorCategories);
  timeline("error-time-chart","error-chart-note",errors.map(e=>({time:e.timestamp,calls:1})),"次");
  for(const [id,key,unit,average]of [["refresh","refresh_ms","ms",true],["cpu","cpu_ms","ms",true]])timeline("monitor-"+id+"-chart","monitor-"+id+"-note",(data.monitor?.history||[]).map(sample=>({time:sample.time,calls:sample[key]})),unit,average,undefined,false);
  timeline("monitor-read-chart","monitor-read-note",data.monitor?.history,"bytes",true,[{key:"read_bytes",label:"本輪讀取量"},{key:"activity_cache_bytes",label:"活動快取大小"},{key:"snapshot_bytes",label:"上次資料大小"},{key:"transfer_bytes",label:"上次傳輸大小"}]);
  for(const [id,key]of [["sqlite","sql_records"],["web","web_records"],["mcp","mcp_records"]])timeline(id+"-retained-chart",id+"-retained-note",(data.monitor?.history||[]).map(sample=>({time:sample.time,calls:sample[key]})),ui("筆"),true);
  function historyChart(id,noteId,aggregate,working,key=null,names=null,selectedSource=null){
    const owner=chartViews.get(id);if(owner)owner.historyRecipe={render:historyChart,args:[aggregate,working,key,names,selectedSource]};
    if(deferChart(id,()=>historyChart(id,noteId,aggregate,working,key,names,selectedSource)))return;
    const view=chartViews.get(id),settings=view?.settings||{},hours={"1h":1,"24h":24,"7d":168},covers=settings.range==="all"||settings.range==="recent"&&aggregate?.window!=="all"&&settings.length*settings.unit>=(hours[aggregate?.window]||Infinity)*3600000;
    const complete=aggregate?.scope==="retained_database"&&covers&&(!key&&!selectedSource||!aggregate.classification_series_truncated),scope=complete?"retained_database":"working_set";
    let samples=working;
    if(complete){samples=key?aggregate.series.flatMap(sample=>Object.entries(sample[key==="server"?"servers":"operations"]||{}).filter(([name])=>!selectedSource||selectedSource==="all"||name===selectedSource).map(([name,value])=>({time:sample.time,[key]:name,calls:typeof value==="number"?value:value.total}))):aggregate.series.map(sample=>{const scoped=selectedSource&&selectedSource!=="all"?sample.servers?.[selectedSource]:sample;return {...sample,calls:scoped?.total??scoped?.calls??0,direct:scoped?.direct??0,nested:scoped?.nested??0};});
      // The DB already filtered the global range. Keep its first partial bucket
      // inside the card instead of dropping counts at a rounded bucket boundary.
      if(settings.range==="recent"){const range=bounds(id,samples);samples=samples.map(sample=>({...sample,time:new Date(Math.max(range.start+1,Math.min(range.end,Date.parse(sample.time)))).toISOString()}));}
    }
    const previousInterval=settings.interval;if(complete)settings.interval=Math.max(settings.interval||60000,aggregate.bucket_seconds*1000);
    try{if(key)categoryTimeline(id,noteId,samples,key,names,complete?"calls":null);else if(complete&&selectedSource)timeline(id,noteId,samples,ui("次"),false,[{key:"direct",label:ui("工具呼叫")},{key:"nested",label:ui("exec 辨識")}]);else timeline(id,noteId,complete?samples:hourly(samples));}finally{settings.interval=previousInterval;}
    $(id).dataset.historyScope=scope;if(!$(noteId).classList.contains("chart-empty"))$(noteId).append(node("span",ui(complete?" · SQLite 保存範圍統計":" · 目前工作集合統計, 指定範圍使用已載入紀錄"),"chart-note-summary"));
    if(complete&&aggregate.bucket_seconds>60)$(noteId).append(node("span",ui(" · 資料庫分桶 (分鐘): ")+fmt(aggregate.bucket_seconds/60),"chart-note-summary"));
  }
  timeline("skill-time-chart","skill-time-note",hourly(c.skills?.events||[]));timeline("tool-time-chart","tool-time-note",(c.tool_series||[]).map(event=>({time:event.timestamp||event.time,calls:event.calls})));timeline("check-time-chart","check-time-note",hourly(c.checks||[]));historyChart("sqlite-time-chart","sqlite-time-note",c.sqlite?.aggregate,c.sqlite?.events||[]);
  categoryTimeline("skill-breakdown-chart","skill-breakdown-note",c.skills?.events||[],"skill");categoryTimeline("tool-breakdown-chart","tool-breakdown-note",c.tool_series||[],"tool",null,"calls");categoryTimeline("check-breakdown-chart","check-breakdown-note",c.checks||[],"operation");historyChart("sqlite-breakdown-chart","sqlite-breakdown-note",c.sqlite?.aggregate,c.sqlite?.events||[],"operation",sqlLabels);
  const calls=events.filter(event=>event.server!=="web"&&(mcpSource==="all"||event.server===mcpSource));historyChart("mcp-time-chart","mcp-time-note",data.mcp?.history_aggregate,calls,null,null,mcpSource);historyChart("mcp-breakdown-chart","mcp-breakdown-note",data.mcp?.history_aggregate,calls,"server",null,mcpSource);
  const urls=references(events.filter(event=>event.server==="web")).map(item=>({...item,site:new URL(item.url).hostname}));categoryTimeline("web-url-time-chart","web-url-time-note",urls,"url");categoryTimeline("web-site-time-chart","web-site-time-note",urls,"site");
  const toolEvents=threads.flatMap(thread=>(thread.tool_events||[]).map(event=>({...event,thread_id:thread.thread_id})));timeline("tool-duration-chart","tool-duration-note",toolEvents.map(event=>({time:event.timestamp,calls:event.duration_ms})),"ms",true);
  durationHistogram("tool-duration-distribution",toolEvents);
  activeThreadsTimeline("skill-thread-chart","skill-thread-note",c.skills?.events||[]);activeThreadsTimeline("git-thread-chart","git-thread-note",git);activeThreadsTimeline("check-thread-chart","check-thread-note",c.checks||[]);categoryTimeline("error-category-chart","error-category-note",errors,"category",errorCategories);categoryTimeline("error-level-chart","error-level-note",errors,"severity",logLevelLabels);
  const paths=files.map(event=>({...event,location:fileLocation(event),folder:fileLocation(event).replace(/[\\/][^\\/]*$/,"")}));categoryTimeline("file-path-time-chart","file-path-time-note",paths,"location",pathNames(paths.map(event=>event.location)));categoryTimeline("file-folder-time-chart","file-folder-time-note",paths,"folder",pathNames(paths.map(event=>event.folder)));
  bars("overview-tools-chart",cardId=>ranged(cardId,c.tool_series||[]).reduce((out,e)=>(out[e.tool]=(out[e.tool]||0)+e.calls,out),Object.create(null)));bars("overview-token-chart",usageModelCounts,{unknown:"--"},null,"tokens",usageModelSegments);bars("overview-error-chart",cardId=>countBy(ranged(cardId,errors),"category"),errorCategories);bars("overview-file-chart",cardId=>countBy(ranged(cardId,c.file_activity?.events||[]),"operation"),fileLabels);bars("overview-sql-chart",cardId=>countBy(ranged(cardId,c.sqlite?.events||[]),"operation"),sqlLabels);timeline("overview-cpu-chart","overview-cpu-note",(data.monitor?.history||[]).map(sample=>({time:sample.time,calls:sample.cpu_ms})),"ms",true,undefined,false);bars("overview-git-chart",cardId=>countBy(ranged(cardId,c.git?.events||[]),"operation"),null,()=>{switchTab("workflow");selectSubPage("workflow","git","activity-tabs",activityPages);scrollToSection("view-workflow");});
  bars("overview-skill-chart",cardId=>countBy(ranged(cardId,c.skills?.events||[]),"skill"));bars("overview-check-chart",cardId=>countBy(ranged(cardId,c.checks||[]),"operation"));
  timeline("overview-web-chart","overview-web-note",hourly(events.filter(event=>event.server==="web")));timeline("overview-error-time-chart","overview-error-time-note",errors.map(event=>({time:event.timestamp,calls:1})),"次");
  for(const [id,key,unit,average]of [["refresh","refresh_ms","ms",true],["read","read_bytes","bytes",false]])timeline("overview-"+id+"-chart","overview-"+id+"-note",(data.monitor?.history||[]).map(sample=>({time:sample.time,calls:sample[key]})),unit,average,undefined,!average);
  renderAllowance("overview-quota-chart",c.usage);renderAllowance("overview-account-quota",c.usage);
  bars("overview-dot-chart",cardId=>countBy(ranged(cardId,c.dots?.events||[]),"artifact_type"),null,null,ui("項"));
  renderOverviewCopies();applyOverview();for(const view of tableViews.values())adaptTable(view);arrangeOverview();
  applyContentVisibility();arrangeContentCards();syncHelp();scheduleVisibleCharts();
}
function applyAppearance(){
  if(!["auto","light","dark"].includes(appearance.mode))appearance.mode="dark";
  if(["steam","slate"].includes(appearance.theme))appearance.theme="workbench";
  if(!["workbench","sand","neutral"].includes(appearance.theme))appearance.theme="sand";
  if(!["theme","green","blue","orange","custom"].includes(appearance.accent))appearance.accent="theme";
  try{if(!appearance.accentColor)throw new Error();WorkbenchUI.validateSettings({version:1,appearance:{accent:appearance.accentColor,fontFamily:appearance.fontFamily}});}catch{appearance.accentColor="#66c0f4";appearance.fontFamily="";}
  appearance.font=Math.min(24,Math.max(12,Number.isInteger(appearance.font)?appearance.font:15));
  const mode=appearance.mode==="auto"?(systemDark.matches?"dark":"light"):appearance.mode,root=document.documentElement;
  root.dataset.mode=mode;root.dataset.theme=appearance.theme;root.dataset.accent=appearance.accent;root.dataset.font=appearance.font;
  WorkbenchUI.setAppearance(root,{mode,theme:appearance.theme,fontSize:appearance.font,accent:appearance.accent==="custom"?appearance.accentColor:"",fontFamily:appearance.fontFamily});
  for(const key of ["--accent","--accent-soft","--accent-border"])root.style.removeProperty(key);
  if(appearance.accent==="custom"){const rgb=appearance.accentColor.slice(1).match(/../g).map(value=>parseInt(value,16)).join(",");root.style.setProperty("--accent",appearance.accentColor);root.style.setProperty("--accent-soft","rgba("+rgb+",.15)");root.style.setProperty("--accent-border","rgba("+rgb+",.6)");}
  const accent=appearance.accent==="custom"?appearance.accentColor:getComputedStyle(root).getPropertyValue("--accent").trim();$("accent-color").value=accent;$("accent-hex").value=accent;
  for(const [id,key]of [["font-family","fontFamily"],["code-font-family","codeFontFamily"]]){selectOptions(id,[["",ui("系統預設")],...(data?.monitor?.fonts||[]).map(value=>[value,value]),...appearance[key]&&!data?.monitor?.fonts?.includes(appearance[key])?[[appearance[key],appearance[key]]]:[]]);$(id).value=appearance[key]||"";}
  try{WorkbenchUI.validateSettings({version:1,appearance:{fontFamily:appearance.codeFontFamily||""}});}catch{appearance.codeFontFamily="";}
  if(appearance.codeFontFamily)root.style.setProperty("--code-font-family",appearance.codeFontFamily);else root.style.removeProperty("--code-font-family");
  appearance.codeFont=Number.isInteger(appearance.codeFont)&&appearance.codeFont>=12&&appearance.codeFont<=24?appearance.codeFont:null;root.style.setProperty("--code-font-size",appearance.codeFont==null?"calc(var(--font-size)*0.7857)":appearance.codeFont+"px");$("code-font-size").value=appearance.codeFont??"";
  appearance.reduceMotion=appearance.reduceMotion===true;syncDisplayMotion();$("reduce-motion").checked=appearance.reduceMotion;
  $("dark-toggle").removeAttribute("aria-pressed");WorkbenchUI.setButtonIcon($("dark-toggle"),(typeof WorkbenchUI.createStore==="function"?(mode==="dark"?"sun":"moon"):"theme"),mode==="dark"?ui("切換淺色模式"):ui("切換深色模式"));$("dark-toggle").title=mode==="dark"?ui("切換淺色模式"):ui("切換深色模式");$("dark-toggle").setAttribute("aria-label",$("dark-toggle").title);
  for(const el of document.querySelectorAll("#mode-options [data-mode]"))el.setAttribute("aria-pressed",String(el.dataset.mode===appearance.mode));
  $("theme-select").value=appearance.theme;$("accent-select").value=appearance.accent;$("font-size").value=appearance.font;if(data)for(const view of tableViews.values())adaptTable(view);syncHelp();
}
let diagnosticSource=preferences.tab==="logs"?"logs":preferences.diagnosticSource||"errors",activitySource=["git","worktrees","checks"].includes(preferences.tab)?preferences.tab:["git","worktrees","checks"].includes(preferences.activitySource)?preferences.activitySource:"git";
let toolSource=["tool-activity","mcp","skills","plugins"].includes(preferences.toolSource)?preferences.toolSource:"tool-activity",dataSource=["web","files","sqlite"].includes(preferences.dataSource)?preferences.dataSource:"web",projectSource=["project-list","git","worktrees","checks"].includes(preferences.projectSource)?preferences.projectSource:"project-list";
const diagnosticPages=[["errors","diagnostic-errors","error-content"],["logs","tab-logs","view-logs"],["model-api","tab-model-api","view-model-api"]],activityPages=[["project-list","project-list-tab","projects-content"],["git","tab-git","view-git"],["worktrees","tab-worktrees","view-worktrees"],["checks","tab-checks","view-checks"]],toolPages=[["tool-activity","tools-activity","tool-content"],["mcp","tab-mcp","view-mcp"],["skills","tab-skills","view-skills"],["plugins","tab-plugins","view-plugins"]],dataPages=[["web","tab-web","view-web"],["files","tab-files","view-files"],["sqlite","tab-sqlite","view-sqlite"]];
function selectSubPage(parent,key,navId,entries,renderPage=true){
  hideChartTip();hideHelp();
  if(parent==="workflow")parent="projects";
  for(const [value,tabId,panelId]of entries){const active=value===key;$(tabId).setAttribute("aria-selected",String(active));$(tabId).tabIndex=active?0:-1;$(panelId).hidden=!active;}
  if(parent==="errors"){diagnosticSource=key;preferences.diagnosticSource=key;}else if(parent==="projects"){projectSource=key;preferences.projectSource=key;if(key!=="project-list"){activitySource=key;preferences.activitySource=key;}}else if(parent==="tools"){toolSource=key;preferences.toolSource=key;}else{dataSource=key;preferences.dataSource=key;}
  if(data&&renderPage&&parent==="errors"&&key==="logs"&&!$("view-errors").hidden)loadLogs();
  if(data&&renderPage){syncSourceWindow();renderVisibleContent();renderCharts();renderSources();attachTables(true);saveView();if(data.codex?.activity_scope?.window!==activeSourceWindow()){version++;logData=null;refresh();}else if(parent==="data"&&key==="files"&&!$("view-data").hidden&&!fileSnapshots.has(activeSourceWindow())&&!fileSnapshotRequests.has(activeSourceWindow())&&!fileSummaryBusy)loadFileSizes();}
}
function bindSubPages(parent,navId,entries,selected){for(const [index,[key,tabId]]of entries.entries()){$(tabId).addEventListener("click",()=>selectSubPage(parent,key,navId,entries));$(tabId).addEventListener("keydown",event=>{if(event.altKey||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(event.key))return;event.preventDefault();const tabs=[...$(navId).children].filter(tab=>!tab.hidden),position=tabs.indexOf($(tabId)),next=event.key==="Home"?0:event.key==="End"?tabs.length-1:(position+(["ArrowRight","ArrowDown"].includes(event.key)?1:tabs.length-1))%tabs.length;tabs[next].click();tabs[next].focus();});}selectSubPage(parent,selected,navId,entries);dragSubTabs($(navId),parent==="projects"?"activity":parent,tab=>tab.id);}
function switchTab(name){
  hideChartTip();hideHelp();
  if(name==="jev"){name="mcp";mcpSource="jev";if(data)renderMcp();}
  if(["mcp","skills","plugins","tool-activity"].includes(name)){selectSubPage("tools",name,"tools-tabs",toolPages,false);name="tools";}
  if(["web","files","sqlite"].includes(name)){selectSubPage("data",name,"data-tabs",dataPages,false);name="data";}
  if(["git","checks","workflow","project-list","worktrees"].includes(name)){selectSubPage("projects",name==="workflow"?activitySource:name,"activity-tabs",activityPages,false);name="projects";}
  if(["errors","logs","model-api"].includes(name)){selectSubPage("errors",name==="errors"?diagnosticSource:name,"diagnostic-tabs",diagnosticPages,false);name="errors";}
  if(!$("tab-"+name)?.hasAttribute("data-tab"))name="overview";
  for(const tab of document.querySelectorAll("[data-tab]")){const active=tab.dataset.tab===name;tab.setAttribute("aria-selected",String(active));tab.tabIndex=active?0:-1;$("view-"+tab.dataset.tab).hidden=!active;}
  if(data){const previousWindow=data.codex?.activity_scope?.window;syncSourceWindow();renderVisibleContent();renderCharts();renderSources();attachTables(true);saveView();if(name==="data"&&dataSource==="files"&&previousWindow===activeSourceWindow()&&!fileSnapshots.has(activeSourceWindow())&&!fileSnapshotRequests.has(activeSourceWindow())&&!fileSummaryBusy)loadFileSizes();if(previousWindow!==activeSourceWindow()){version++;logData=null;refresh();}}
  if(data&&(name==="errors"&&diagnosticSource==="logs"||name==="overview"&&overviewNeeds("view-logs")))loadLogs();if(data&&name==="overview"&&overviewNeeds("view-files")&&!fileSnapshots.has(activeSourceWindow())&&!fileSnapshotRequests.has(activeSourceWindow())&&!fileSummaryBusy)loadFileSizes();
}
function scrollToSection(id){requestAnimationFrame(()=>{const target=$(id);if(target&&!target.hidden)target.scrollIntoView({block:"start",behavior:"instant"});else window.scrollTo({top:0,behavior:"instant"});});}
function navigateToTab(name,anchor){switchTab(name);scrollToSection(anchor||"view-"+({jev:"mcp",logs:"errors",git:"workflow",checks:"workflow"}[name]||name));}
function navigateToMcpSource(source){switchTab("mcp");selectMcpSource(source);scrollToSection("view-mcp");}

function setupCollapsibleSections(){
  for(const section of document.querySelectorAll("details[data-collapsible]")){
    const key=section.id;section.open=preferences.sectionCollapsed?.[key]===false;
    section.addEventListener("toggle",()=>{if((preferences.sectionCollapsed?.[key]!==false)===!section.open)return;preferences.sectionCollapsed={...preferences.sectionCollapsed,[key]:!section.open};saveView();});
  }
}
function filteredThreads(){
  const query=$("thread-search").value.trim().toLocaleLowerCase(),filters=[["filter-type","activity_type"],["filter-environment","environment"],["filter-status","status"],["filter-reasoning","reasoning_effort"],["filter-model","model"]];
  return (data?.codex.threads||[]).filter(t=>{
    if(query&&!(title(t)+" "+t.thread_id).toLocaleLowerCase().includes(query))return false;
    if(filters.some(([id,key])=>$(id).value!=="all"&&$(id).value!==(t[key]||"unknown")))return false;
    const project=$("filter-project").value,trigger=$("filter-trigger").value;
    if(project!=="all"&&project!==(t.project_scope||"unknown")&&project!=="id:"+t.project_id)return false;
    const source=t.trigger==="orbit"?"dot":t.trigger==="automation"?"schedule":t.trigger||"unknown";
    return trigger==="all"||trigger===source||trigger==="schedule"&&t.has_schedule;
  });
}
function reasoningBadge(value){const level=["none","minimal","low","medium","high","xhigh","max","ultra"].includes(value)?value:"unknown";return tag(value||"--","reasoning-level effort-"+level);}
function threadPurposes(thread){
  const names=[...Object.keys(thread.tools||{}),...Object.keys(thread.nested_tools||{})].map(name=>name.split(".").at(-1)),purposes=[];
  if(names.some(name=>["create_goal","get_goal","update_goal"].includes(name)))purposes.push(ui("Goal 紀錄"));
  if(names.some(name=>name==="update_plan"))purposes.push(ui("Plan 紀錄"));
  if(thread.execution?.parent_thread_id)purposes.push(ui("子代理程式"));
  if(thread.has_schedule)purposes.push(ui("排程"));
  return purposes;
}
function threadLink(t,text){const el=button(text||title(t),()=>openDetail({kind:"thread",id:t.thread_id,thread:t}),text?"thread-open-button":"link");el.dataset.sortTime=t.updated_at||t.created_at||"";return el;}
function toolButton(tool,action,count){const match=tool.match(/^mcp__(.+)__(.+)$/),server=match?.[1]||(/^web[._]/.test(tool)?"web":null),label=match?server+"."+match[2]:server==="web"?"web.run":tool,el=button("",action,"tool");el.append(node("span",label,"tool-name mono"));if(server)el.append(node("span",server==="web"?"Web":"MCP","tool-provider"));if(count!=null)el.append(node("b",fmt(count)));el.title=tool;el.setAttribute("aria-label",tool);return el;}
function eventProject(event){const thread=threadIndex.get(event.thread_id)||event;return thread.project_name||thread.project_id||(thread.project_scope==="none"?ui("無專案"):null);}
function projectCell(row,event){return cell(row,eventProject(event)||"--");}
function eventThreadCell(row,event){const t=threadIndex.get(event.thread_id)||{...event,metadata_only:true,event_only:true};cell(row).append(threadLink(t));}
function updateProjects(){
  const select=$("filter-project"),selected=select.value,projects=new Map();
  for(const t of data.codex.threads||[])if(t.project_id)projects.set(t.project_id,t.project_name||t.project_id);
  const base=[["all",ui("全部專案")],["project",ui("專案內")],["none",ui("無專案")],["unknown",ui("未知")]];
  selectOptions("filter-project",base.concat([...projects].map(([id,name])=>["id:"+id,name])));
  if([...select.options].some(option=>option.value===selected))select.value=selected;
  if(pendingProject){if([...select.options].some(option=>option.value===pendingProject))select.value=pendingProject;pendingProject=null;}
}
function statusBadge(thread){const status=thread.status,backfill=status==="observed"&&thread.status_backfill_pending,tone=backfill?"backfill":["running","active","in_progress"].includes(status)?"running":["completed","success","ok"].includes(status)?"completed":["error","failed","timeout"].includes(status)?"error":["pending","queued"].includes(status)?"waiting":"neutral",badge=tag(backfill?ui("回補中"):labels.status[status]||status||"--","thread-status status-"+tone);bindHelp(badge,ui("狀態確認時間")+": "+when(thread.status_updated_at)+(thread.status_source==="cached_lifecycle"?" · "+ui("沿用最近確認的工作事件"):"")+(thread.status_backfill_pending?" · "+ui("正在回補工作起訖紀錄"):""));return badge;}
function subagentHeaders(){return [ui("時間"),ui("對話"),ui("子代理程式"),ui("角色"),ui("狀態"),ui("模型"),ui("推理等級"),ui("工具呼叫"),ui("最近活動"),ui("父對話")];}
function subagentRows(threads){return threads.map(thread=>{const row=node("tr"),parent=(data.codex.threads||[]).find(item=>item.thread_id===thread.execution.parent_thread_id);cell(row,when(thread.created_at));cell(row).append(threadLink(thread));cell(row,thread.execution.agent_path||thread.execution.agent_nickname||ui("尚未提供"));cell(row,thread.execution.agent_role||thread.execution.agent_nickname||ui("尚未提供"));cell(row).append(statusBadge(thread));cell(row,thread.model||"--","mono");cell(row).append(reasoningBadge(thread.reasoning_effort));valueCell(row,thread.tool_calls);cell(row,when(thread.updated_at));if(parent)cell(row).append(threadLink(parent));else cell(row,thread.execution.parent_thread_id,"mono");return clickableRow(row,()=>openDetail({kind:"thread",id:thread.thread_id,thread}));});}
function projectIdentity(project){const label=node("span",null,"project-identity");if(project.icon&&typeof project.icon==="string"&&!/[<>\/]/.test(project.icon)&&project.icon.length<=8)label.append(node("span",project.icon,"project-icon"));label.append(node("span",project.name||project.id));return label;}
function projectRows(){const projects=new Map((data.codex.projects||[]).map(project=>[project.id,project]));for(const thread of data.codex.threads||[])if(thread.project_id&&!projects.has(thread.project_id))projects.set(thread.project_id,{id:thread.project_id,name:thread.project_name||thread.project_id,kind:thread.project_kind});return [...projects.values()];}
function projectKind(project){return labels.type[project.kind]||({local:ui("本機"),cloud:ui("雲端")})[project.kind]||project.kind||ui("來源未提供");}
function worktreeHealth(value){return ui(({ok:"正常",waiting:"等待檢查",disabled:"檢查停用",missing:"目錄未建立",unavailable:"無法讀取",partly_unavailable:"部分資料無法讀取",rejected:"目錄不允許讀取",missing_git:"尚未安裝 Git"})[value]||"來源未提供");}
function worktreeStatus(item){const states=[];if(item.locked)states.push(ui("已鎖定"));if(item.prunable)states.push(ui("可清理"));if(!item.available)states.push(ui("目錄不存在"));if(item.detached)states.push("Detached HEAD");return states.join(" · ")||ui("正常");}
function projectNames(projects){const seen=new Set();return projects.map(project=>project.name||project.id).filter(name=>{const key=name.trim().toLocaleLowerCase().replace(/[-_\s]+/g," ");if(seen.has(key))return false;seen.add(key);return true;});}
function renderWorktrees(){
  const source=data.codex.worktrees||{},items=source.items||[],projects=projectRows(),root=$("worktree-state");
  setMetadata(root,[[ui("檢查狀態"),worktreeHealth(source.health)],[ui("Codex 管理目錄"),source.managed_root||"--"],[ui("管理目錄狀態"),worktreeHealth(source.managed_health)],[ui(source.count_complete===false?"已取得工作樹":"工作樹總數"),fmt(source.total??source.observed_total),ui(source.count_complete===false?"本輪成功取得的工作樹數量, 部分來源尚未完成":"最近成功取得的 Git 工作樹數量")],[ui("最近檢查時間"),when(source.checked_at).replaceAll("\n"," ")]]);
  replaceRows("worktree-rows",...items.map(item=>{const row=node("tr");cell(row,item.name);const names=projectNames((item.project_ids||[]).map(id=>projects.find(project=>project.id===id)||{id})),projectCell=cell(row,names.join(" · ")||"--");bindHelp(projectCell,(item.project_ids||[]).join(" · "));cell(row,item.branch||(item.detached?"Detached HEAD":"--"),"mono");cell(row,item.commit?.slice(0,12)||"--","mono").title=item.commit||"";cell(row).append(tag(worktreeStatus(item),"",!item.available?"error":item.locked||item.prunable?"warning":item.detached?"neutral":"success"));cell(row).append(tag(ui(item.managed?"Codex 管理":"Git 登錄")));valueCell(row,item.thread_count);cell(row,when(item.checked_at));return clickableRow(row,()=>openDetail({kind:"worktree",worktree:item}));}));
  $("worktree-empty").textContent=items.length?source.limited?ui("已達工作樹讀取上限, 目前顯示已取得的資料"):"":source.health==="ok"?ui("目前載入範圍沒有 Git 工作樹"):worktreeHealth(source.health);
}
async function loadWorktreeContent(value){
  const signal=detailSignal(value);value.worktreeLoading=true;
  try{const response=await request("/api/codex/worktree?"+new URLSearchParams({id:value.worktree.id}),{cache:"no-store",signal});if(signal.aborted)return;if(!response.ok)throw new Error();value.worktreeContent=response.data;value.worktreeLoaded=true;}catch{if(!signal.aborted)value.worktreeError=ui("工作樹資料無法讀取, 請重新開啟明細");}finally{if(!signal.aborted){value.worktreeLoading=false;if(detail===value)renderDetail();}}
}
function renderProjects(){const projects=projectRows();replaceRows("project-rows",...projects.map(project=>{const row=node("tr"),threads=(data.codex.threads||[]).filter(thread=>thread.project_id===project.id),recent=threads.map(thread=>thread.updated_at).filter(Boolean).sort().at(-1)||project.updated_at;cell(row).append(projectIdentity(project));cell(row).append(tag(projectKind(project)));valueCell(row,threads.length);cell(row,when(recent));return clickableRow(row,()=>openDetail({kind:"project",project}));}));$("project-empty").textContent=projects.length?ui("對話數與關聯只涵蓋目前已載入的對話"):ui("目前載入範圍沒有專案資料");let buttonRoot=$("global-instructions");if(!buttonRoot){buttonRoot=button(ui("查看全域 AGENTS.md"),()=>openDetail({kind:"instructions",scope:"global"}));buttonRoot.id="global-instructions";$("project-cards").append(buttonRoot);}}
function renderNavigationSummaries(){
  const c=data.codex,threads=c.threads||[],projects=projectRows(),files=c.file_activity?.events||[],sql=c.sqlite?.events||[],web=(data.mcp?.events||[]).filter(event=>event.server==="web"),related=new Set([...web,...files,...sql].map(event=>event.thread_id).filter(Boolean));
  const tools=c.tools||{},nested=c.nested_tools||{};
  cards("tool-cards",[[ui("工具呼叫"),fmt(data.initial_sections?null:c.observed_tool_calls??0),""],[ui("工具種類"),fmt(Object.keys(tools).length),""],[ui("exec 辨識"),fmt(Object.values(nested).reduce((n,value)=>n+value,0)),ui("內層工具 ")+fmt(Object.keys(nested).length)+ui(" 種")],[ui("有回傳時間"),fmt(threads.flatMap(t=>t.tool_events||[]).filter(e=>e.completed_at).length),""]]);
  if(conversationSource!=="conversations")cards("codex-cards",[[ui("對話"),fmt(threads.length),ui("已載入對話")],[ui("執行中"),fmt(threads.filter(thread=>thread.status==="running").length),""],[ui("工具呼叫"),fmt(data.initial_sections?null:c.observed_tool_calls??0),""],[ui("最近活動"),when(threads.map(thread=>thread.updated_at).filter(Boolean).sort().at(-1)),""]]);
  cards("projects-cards",[[ui("專案"),fmt(projects.length),ui("本機 ")+fmt(projects.filter(project=>project.kind==="local").length)+" · "+ui("雲端 ")+fmt(projects.filter(project=>project.kind==="cloud").length)],[ui("有專案資訊的對話"),fmt(threads.filter(thread=>thread.project_id).length),ui("已載入對話")],[ui("Git 操作"),fmt(c.git?.events?.length||0),ui("來源記錄的版本控制操作")],[ui("驗證操作"),fmt(c.checks?.length||0),ui("測試, 建置與檢查操作")]]);
  cards("data-cards",[[ui("網路操作"),fmt(web.length),ui("參考網址 ")+fmt(new Set(references(web).map(event=>event.url)).size)],[ui("檔案操作"),fmt(c.file_activity?.total??files.length),ui("明細 ")+fmt(files.length)+ui(" 筆")+" · "+ui("不同檔案位置 ")+fmt(new Set(files.map(fileLocation)).size)],[ui("SQL 操作"),fmt(sql.length),ui("來源記錄的資料庫操作")],[ui("涉及對話"),fmt(related.size),ui("有資料操作紀錄的對話")]]);
}
function pluginStatus(item){return ui(item.config_present?item.enabled===false?"已停用":item.enabled===true?"已啟用":"已設定":"已快取");}
function renderPlugins(){const plugins=data.codex.plugins,items=plugins?.items||[];replaceRows("plugin-rows",...items.map(item=>{const row=node("tr");cell(row,item.name||item.id);cell(row,item.provider||ui("未知"));cell(row,item.version||ui("尚未提供"));const status=window.WorkbenchUI?.tag(pluginStatus(item),item.enabled===false?"neutral":item.enabled===true?"success":"category")||tag(pluginStatus(item));cell(row).append(status);valueCell(row,item.skills_count);valueCell(row,item.mcp_count);return clickableRow(row,()=>openDetail({kind:"plugin",plugin:item}));}));$("plugin-empty").textContent=items.length?"":ui(plugins?.health==="unavailable"?"目前無法讀取 Plugins 資料":"目前沒有可取得的 Plugins 資料");}
function renderSubagents(){const threads=(data.codex.threads||[]).filter(thread=>thread.execution?.parent_thread_id);replaceRows("subagent-rows",...subagentRows(threads));$("subagent-empty").textContent=threads.length?ui("顯示已載入且有上層 Thread ID 的子代理程式, 狀態取自來源最近紀錄"):ui("目前載入範圍沒有可關聯的子代理程式紀錄");}
function renderCodex(previousPage){if(Number.isInteger(previousPage))tablePageMoves.set("codex-rows",previousPage);
  const c=data.codex;if(panelNeeded("subagents-content"))renderSubagents();if(panelNeeded("context-content"))renderContexts();if(panelNeeded("projects-content"))renderProjects();if(panelNeeded("view-worktrees"))renderWorktrees();if(panelNeeded("view-plugins"))renderPlugins();if(!panelNeeded("conversation-content"))return;
  selectOptions("filter-status",[["all",ui("全部狀態")],...[...new Set(["running","completed","observed",...(c.threads||[]).map(t=>t.status).filter(Boolean)])].map(value=>[value,labels.status[value]||value])]);
  if(pendingStatus){if([...$("filter-status").options].some(option=>option.value===pendingStatus))$("filter-status").value=pendingStatus;pendingStatus=null;}
  selectOptions("filter-reasoning",[["all",ui("全部等級")],...[...new Set((c.threads||[]).map(t=>t.reasoning_effort).filter(Boolean))].sort().map(value=>[value,value]),["unknown",ui("未知")]]);
  if(pendingReasoning){if([...$("filter-reasoning").options].some(option=>option.value===pendingReasoning))$("filter-reasoning").value=pendingReasoning;pendingReasoning=null;}
  selectOptions("filter-model",[["all",ui("全部模型")],...[...new Set((c.threads||[]).map(t=>t.model).filter(value=>value&&value!=="unknown"))].sort().map(value=>[value,value]),["unknown",ui("未知")]]);
  if(pendingModel){if([...$("filter-model").options].some(option=>option.value===pendingModel))$("filter-model").value=pendingModel;pendingModel=null;}
  const threads=sortRecords("codex-rows",filteredThreads(),[title,t=>t.thread_id,t=>t.project_name||t.project_id,t=>labels.type[t.activity_type],t=>labels.environment[t.environment],t=>labels.trigger[t.trigger],t=>t.model,t=>labels.status[t.status]||t.status,t=>t.reasoning_effort,...Object.keys(tokenLabels).map(key=>t=>t.tokens?.[key]),t=>cacheHit(t.tokens),t=>t.tool_calls,t=>t.task_duration_ms,t=>tokenRate(t),t=>t.updated_at,t=>threadPurposes(t).join(" ")],t=>t.updated_at),tools=toolCounts(threads),all=$("page-size").value==="all";
  const size=all?Math.max(threads.length,1):Number($("page-size").value);
  pageCount=Math.max(1,Math.ceil(threads.length/size));page=Math.min(Math.max(page,1),pageCount);
  const start=(page-1)*size,visible=threads.slice(start,start+(all?lazyLimit:size));
  $("codex-scope").textContent=c.health==="disabled"?ui("檢查已關閉"):ui("追蹤 ")+fmt(c.files||0)+ui(" 個 session 檔案 · ")+fmt(c.threads?.length||0)+ui(" 個對話");
  syncSessionTracking();
  cards("codex-cards",[[ui("符合篩選的對話"),fmt(threads.length),threads.length!==(c.threads?.length||0)?ui("全部 ")+fmt(c.threads?.length||0)+ui(" 個"):""],[ui("執行中"),fmt(threads.filter(t=>t.status==="running").length),ui("已完成 ")+fmt(threads.filter(t=>t.status==="completed").length)+ui(" 個")],[ui("工具呼叫"),fmt(Object.values(tools).reduce((sum,count)=>sum+count,0)),ui("工具種類 ")+fmt(Object.keys(tools).length)],[ui("累計讀取量"),fmt(Math.round((c.bytes_read||0)/1024))+" KiB",ui("損壞紀錄 ")+fmt(c.malformed_lines||0)+ui(" 行")]]);
  replaceRows("codex-rows",...visible.map(t=>{
    const row=node("tr"),identity=cell(row,null,"thread-cell");
    row.dataset.recordKey=t.thread_id;
    identity.append(node("span",title(t),"thread-name"));
    cell(row,t.thread_id,"mono thread-id");cell(row,t.project_name||t.project_id||(t.project_scope==="none"?ui("無專案"):"--"));
    for(const value of [labels.type[t.activity_type],labels.environment[t.environment],labels.trigger[t.trigger]])cell(row).append(tag(value||"--"));
    cell(row,t.model||"--","mono");cell(row).append(statusBadge(t));
    cell(row).append(reasoningBadge(t.reasoning_effort));
    for(const key of Object.keys(tokenLabels))valueCell(row,t.tokens?.[key]);
    const rate=cacheHit(t.tokens),cache=valueCell(row,rate);if(rate!=null)cache.textContent=fmt(rate)+"%";
    valueCell(row,t.tool_calls);valueCell(row,t.task_duration_ms==null?null:Math.round(t.task_duration_ms/100)/10);valueCell(row,tokenRate(t));cell(row,when(t.updated_at));const purposes=threadPurposes(t),purpose=cell(row);if(purposes.length){const list=node("div",null,"tag-line");for(const value of purposes)list.append(tag(value));purpose.append(list);}else purpose.textContent="--";
    return clickableRow(row,()=>openDetail({kind:"thread",id:t.thread_id,thread:t}),ui("開啟對話與工具明細"));
  }));
  $("codex-empty").textContent=threads.length?"":ui("沒有符合條件的對話");
  $("page-summary").textContent=threads.length?ui("第 ")+fmt(start+1)+" - "+fmt(Math.min(start+(all?lazyLimit:size),threads.length))+ui(" 筆, 共 ")+fmt(threads.length)+ui(" 筆"):ui("共 0 筆");
  $("load-more").hidden=!all||lazyLimit>=threads.length;$("load-more").textContent=ui("載入更多對話 (已顯示 ")+visible.length+" / "+threads.length+")";
  syncPageInput($("page-number"),page,pageCount);$("page-total").textContent="/ "+pageCount;
  for(const id of ["page-first","page-prev"])$(id).disabled=page===1;
  for(const id of ["page-next","page-last"])$(id).disabled=page===pageCount;
}
function selectOptions(id,items){const el=$(id),previous=el.value||preferences.inputs?.[id],options=new Map([...el.options].map(option=>[option.value,option]));WorkbenchUI.reconcileChildren(el,items.map(([value,text])=>{let option=options.get(String(value));if(!option){option=node("option");option.value=value;}updateText(option,text);return option;}),{motion:false});if([...el.options].some(o=>o.value===previous))el.value=previous;}
function references(events){return events.flatMap(event=>[...new Set([...(event.metadata?.references||[]),...(event.result?.references||[])])].filter(url=>{if(typeof url!=="string")return false;try{const parsed=new URL(url);return ["http:","https:"].includes(parsed.protocol)&&!parsed.username&&!parsed.password;}catch{return false;}}).map(url=>({...event,url,reference_source:event.result?.references?.includes(url)?ui("工具回傳"):ui("開啟頁面")})));}
function referenceLink(url){const link=node("a",url,"reference-link");try{const parsed=new URL(url);if(!["https:","http:"].includes(parsed.protocol)||parsed.username||parsed.password)return node("span","--");link.href=parsed.href;}catch{return node("span","--");}link.target="_blank";link.rel="noopener noreferrer";return link;}
let toolPreviewFrame;
function limitToolPreview(){
  cancelAnimationFrame(toolPreviewFrame);toolPreviewFrame=requestAnimationFrame(()=>{const root=$("nested-tools"),items=[...root.querySelectorAll(":scope>button")];if(!root.getBoundingClientRect().width)return;for(const item of items)item.hidden=false;const positions=items.map(item=>item.offsetTop),rows=[...new Set(positions)],last=rows[4];let extra=0;for(const [index,item]of items.entries())if(last!=null&&positions[index]>last){item.hidden=true;extra++;}let more=$("nested-tools-preview");if(!more){more=button("",()=>openDetail({kind:"nested-tools"}),"tool-preview-button");more.id="nested-tools-preview";root.after(more);}more.hidden=!extra;more.textContent=ui("查看全部工具")+" ("+fmt(items.length)+")";if(extra)bindHelp(more,ui("預覽顯示前 5 行, 開啟明細查看全部工具"));arrangeContentPanels();});
}
let toolPreviewWidth=0;new ResizeObserver(entries=>{const width=entries[0].contentRect.width;if(width!==toolPreviewWidth){toolPreviewWidth=width;limitToolPreview();}}).observe($("nested-tools"));
async function loadUsageWeek(){
  const panel=$("usage-week"), button=$("usage-reload"), freshness=$("usage-freshness");
  if(!panel.open || button.disabled)return;
  button.disabled=true;
  try{
    const response=await fetch("/api/tool-usage",{cache:"no-store"});
    if(!response.ok)throw new Error();
    const summary=await response.json(), states={unobserved:"尚無觀察紀錄",stale:"來源已過期",observed:"已觀察"};
    freshness.textContent=when(summary.start)+" – "+when(summary.end)+" · "+Object.entries(summary.sources).map(([source,entry])=>
      [source,ui(states[entry.state]),entry.latest?when(new Date(entry.latest).toISOString()):""].filter(Boolean).join(" ")).join(" · ");
    const backfillLabels={missing:"找不到工作階段來源",partial:"部分紀錄未能回補",empty:"回補期間沒有紀錄",read:"回補完成"};
    if(summary.backfill){
      freshness.textContent+=" · "+ui(backfillLabels[summary.backfill.health])+" ("+when(summary.backfill.start)+" – "+when(summary.backfill.end)+")";
      freshness.textContent+=" · "+ui("回補檔案數")+" "+fmt(summary.backfill.files)+" · "+ui("略過紀錄數")+" "+fmt(summary.backfill.skipped);
    }else{freshness.textContent+=" · "+ui("尚未回補");}
    const groups={total:"總計",plugin:"Plugin",skill:"技能",tool:"工具"};
    replaceRows("usage-week-rows",...summary.rows.map(item=>{
      const row=node("tr");
      cell(row,ui(groups[item.group]));
      cell(row,item.group==="total"?ui("總計"):[item.name||ui("歸屬未知"),item.plugin,item.owned?ui("自有 Plugin"):null].filter(Boolean).join(" · "));
      for(const key of ["confirmed","success","failure","unknown","references","skill_reads","native_activations"])valueCell(row,item[key]);
      return row;
    }));
    $("usage-workflows").textContent=summary.workflows.length?summary.workflows.map(item=>
      [item.project,item.category,ui("符合任務數")+" "+fmt(item.opportunities),...Object.entries(item.tools).map(([tool,n])=>tool+" "+fmt(n))].join(" · ")).join(" / "):ui("尚無可核對的專案任務類別");
  }catch{
    freshness.textContent=ui("無法讀取七日摘要");
    replaceRows("usage-week-rows");
    $("usage-workflows").textContent="";
  }finally{button.disabled=false;}
}

function renderTools(){
  const usagePanel=$("usage-week");
  usagePanel.hidden=!data.tool_usage_enabled;
  usagePanel.ontoggle=loadUsageWeek;
  $("usage-reload").onclick=loadUsageWeek;
  const c=data.codex,threads=c.threads||[],tools=c.tools||{},nested=c.nested_tools||{},m=data.mcp||{servers:[],events:[],categories:{}};
  const servers=m.servers.filter(s=>s.enabled),direct=servers.reduce((n,s)=>n+s.calls,0),errors=servers.reduce((n,s)=>n+s.errors,0),known=servers.reduce((n,s)=>n+s.known_status,0);
  $("tools-scope").textContent=fmt(Object.keys(tools).length)+ui(" 種工具 · ")+fmt(data.initial_sections?null:c.observed_tool_calls??0)+ui(" 次呼叫");
  const toolRoot=$("nested-tools"),oldTools=new Map([...toolRoot.children].map(item=>[item.dataset.tool,item]));WorkbenchUI.reconcileChildren(toolRoot,sorted(nested).map(([tool,count])=>{let item=oldTools.get(tool);if(!item){item=toolButton(tool,()=>openDetail({kind:"nested-tool",tool}),count);item.dataset.tool=tool;}else updateText(item.querySelector("b"),fmt(count));return item;}),{motion:false});
  if(!Object.keys(nested).length)$("nested-tools").append(node("p",ui("尚無工具紀錄"),"empty"));
  limitToolPreview();
  const statistics=c.tool_statistics||[...Object.entries(c.tools||{}).map(([tool,calls])=>({tool,calls,nested:false})),...Object.entries(c.nested_tools||{}).map(([tool,calls])=>({tool,calls,nested:true}))];
  replaceRows("tool-stat-rows",...statistics.map(item=>{const row=node("tr");cell(row,item.tool,"mono");cell(row,ui(item.nested?"程式碼辨識":"直接呼叫"));for(const key of ["calls","thread_count","returned","known_duration_count","average_ms","p99_ms"])valueCell(row,item[key]);cell(row,when(item.last_at));cell(row,when(item.last_response_at));return clickableRow(row,()=>openDetail({kind:item.nested?"nested-tool":"tool",tool:item.tool}));}));
  $("tool-stat-empty").textContent=statistics.length?"":ui("尚無工具紀錄");
  attachTables();
}
let mcpSection="activity";const mcpFileLists=new Map();
let mcpSource=typeof preferences.mcpSource==="string"?preferences.mcpSource:preferences.tab==="jev"?"jev":"all";
function selectMcpSource(source){
  mcpSource=source;preferences.mcpSource=source;mcpPage=1;$("filter-mcp-server").value=source;$("filter-mcp-category").value="all";$("filter-mcp-result").value="all";
  if(data){renderMcp();renderCharts();attachTables();renderSources();saveView();}if($("mcp-source-picker")?.tagName==="DETAILS"&&!dragEnabled)$("mcp-source-picker").open=false;
}

function dragSubTabs(nav,key,identity){
  if(nav.closest("dialog"))return;
  const tabs=[...nav.children],saved=Array.isArray(preferences.subOrders?.[key])?preferences.subOrders[key]:[],order=[...new Set(saved.filter(id=>tabs.some(tab=>identity(tab)===id)).concat(tabs.map(identity)))];
  if(!defaultElementOrders.has(nav))defaultElementOrders.set(nav,tabs);
  for(const id of order)nav.append(tabs.find(tab=>identity(tab)===id));
  const config={root:nav,horizontal:true,order:()=>[...nav.children].map(tab=>tab.dataset.tabOrder),label:id=>[...nav.children].find(tab=>tab.dataset.tabOrder===id)?.textContent||id,move:(id,target,after)=>{const order=config.order().filter(key=>key!==id),index=order.indexOf(target);if(index<0||id===target)return;order.splice(index+(after?1:0),0,id);for(const key of order)nav.append([...nav.children].find(tab=>tab.dataset.tabOrder===key));preferences.subOrders={...preferences.subOrders,[key]:order};saveView();}};
  for(const tab of nav.children){tab.classList.add("tab-order-row");tab.dataset.tabOrder=identity(tab);if(tab.dataset.dragWired)return;tab.dataset.dragWired="true";dragTab(tab,tab.dataset.tabOrder,config);tab.addEventListener("keydown",event=>{if(event.altKey||!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;event.preventDefault();event.stopImmediatePropagation();const tabs=[...nav.children].filter(tab=>!tab.hidden),index=tabs.indexOf(tab),next=event.key==="Home"?0:event.key==="End"?tabs.length-1:(index+(event.key==="ArrowRight"?1:tabs.length-1))%tabs.length;tabs[next].click();tabs[next].focus();},true);}
}
function arrangeHighlights(){
  const root=$("overview-highlights"),cards=[...root.querySelectorAll(".highlight-card")],saved=preferences.highlightOrder||[],order=[...new Set(saved.filter(id=>cards.some(card=>card.dataset.tabOrder===id)).concat(cards.map(card=>card.dataset.tabOrder)))];
  if(!defaultElementOrders.has(root))defaultElementOrders.set(root,cards);
  for(const id of order){const card=cards.find(card=>card.dataset.tabOrder===id);card.parentElement.append(card);}
  const config={root,grid:true,order:()=>[...root.querySelectorAll(".highlight-card")].map(card=>card.dataset.tabOrder),label:id=>cards.find(card=>card.dataset.tabOrder===id)?.querySelector("h3")?.textContent||id,move:(id,target,after)=>{preferences.highlightOrder=moveSettingKey(config.order(),id,target,after);if(preferences.cardLayouts?.highlights)preferences.cardLayouts.highlights.order=preferences.highlightOrder;arrangeHighlights();applyCardLayout("highlights");saveView();}};
  for(const card of cards)if(!card.dataset.highlightDragWired){card.dataset.highlightDragWired="true";dragTab(card,card.dataset.tabOrder,config);}
}


function dragCardGroup(root,key,identity){const cards=[...root.children].filter(card=>card.matches(".panel,.source-card"));if(cards.length<2)return;if(!defaultElementOrders.has(root))defaultElementOrders.set(root,cards);const saved=Array.isArray(preferences.cardOrders?.[key])?preferences.cardOrders[key]:[],order=[...new Set(saved.filter(id=>cards.some(card=>identity(card)===id)).concat(cards.map(identity)))];WorkbenchUI.reconcileChildren(root,[...order.map(id=>cards.find(card=>identity(card)===id)),...[...root.children].filter(card=>!cards.includes(card))],{motion:false});const config={root,grid:true,order:()=>[...root.children].filter(card=>!card.hidden&&!card.classList.contains("layout-hidden")).map(identity),label:id=>cards.find(card=>identity(card)===id)?.querySelector("h3,.source-name,.table-disclosure>summary")?.textContent||id,move:(id,target,after)=>{const order=[...root.children].map(identity).filter(key=>key!==id),index=order.indexOf(target);if(index<0||id===target)return;order.splice(index+(after?1:0),0,id);WorkbenchUI.reconcileChildren(root,order.map(key=>cards.find(card=>identity(card)===key)),{motion:false});preferences.cardOrders={...preferences.cardOrders,[key]:order};saveView();}};for(const card of cards){card.classList.add("tab-order-row");card.dataset.tabOrder=identity(card);const handle=card.tagName==="BUTTON"?card:card.querySelector("h3,.table-disclosure>summary");if(!handle||handle.dataset.cardDragWired)continue;handle.dataset.cardDragWired="true";if(handle.tagName!=="BUTTON"){handle.tabIndex=0;handle.classList.add("direct-drag");}dragTab(handle,identity(card),config);}}
function arrangeContentCards(){
  const isChart=card=>card.matches("section.panel")&&!card.matches(".table-panel,.source-reference,.source-disclosure,.mcp-source-picker,#mcp-purpose-panel,#mcp-files-content")&&!card.querySelector("table")&&!card.closest(".overview-panels")&&!card.parentElement.closest(".panel");
  for(const [index,root]of [...document.querySelectorAll("main .panels:not(.overview-panels)")].entries())root.dataset.cardGroup||="panels-"+index;
  for(const panel of document.querySelectorAll("main .panel"))if(isChart(panel)&&!panel.parentElement.matches(".panels")){const root=node("div",null,"panels");root.dataset.cardGroup="charts-"+(panel.querySelector(".chart,.bar-chart,[id]")?.id||panel.dataset.cardKey||panel.id);panel.before(root);root.append(panel);}
  const grids=[...document.querySelectorAll("main .panels:not(.overview-panels)")],charts=root=>root?.matches(".panels")&&root.children.length&&[...root.children].every(isChart);
  for(const [index,root]of grids.entries())root.dataset.cardGroup||="panels-"+index;
  // ID-bearing grids are persistent render targets, including dynamic MCP cards.
  for(const root of grids){const previous=root.previousElementSibling;if(!root.id&&!previous?.id&&charts(root)&&charts(previous)){previous.append(...root.children);root.remove();}}
  for(const root of document.querySelectorAll("main .panels:not(.overview-panels)")){for(const [position,card]of [...root.children].entries())card.dataset.cardKey||=card.querySelector(".chart,.bar-chart,[id]")?.id||card.id||"card-"+position;if(root.dataset.cardGroup==="monitor-panels"&&!preferences.cardOrders?.["monitor-panels"]){const ids=new Set([...root.children].map(card=>card.dataset.cardKey)),saved=Object.values(preferences.cardOrders||{}).filter(Array.isArray).flat().filter(id=>ids.has(id));if(saved.length)preferences.cardOrders={...preferences.cardOrders,"monitor-panels":[...new Set(saved)]};}dragCardGroup(root,root.dataset.cardGroup,card=>card.dataset.cardKey);}dragCardGroup($("mcp-source-cards"),"mcp-sources",card=>card.dataset.sourceKey);arrangeContentPanels();
}

function renderMcpTabs(servers){
  const choices=[["all",ui("全部來源")],...servers.map(source=>[source.server,source.server])];
  for(const server of Object.keys(data.mcp?.telemetry||{}))if(!choices.some(([key])=>key===server))choices.push([server,server]);
  if(!choices.some(([key])=>key===mcpSource)){mcpSource="all";preferences.mcpSource="all";}
  const nav=$("mcp-source-tabs"),signature=JSON.stringify(choices);
  if(nav.dataset.signature!==signature){nav.dataset.signature=signature;nav.replaceChildren(...choices.map(([key,label],index)=>{const tab=button(label,()=>selectMcpSource(key));tab.id=key==="all"?"mcp-source-all":"mcp-source-"+index;tab.dataset.mcpSource=key;tab.setAttribute("role","tab");tab.setAttribute("aria-controls","mcp-source-content");tab.addEventListener("keydown",event=>{if(event.altKey)return;if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;event.preventDefault();const next=event.key==="Home"?0:event.key==="End"?choices.length-1:(index+(event.key==="ArrowRight"?1:choices.length-1))%choices.length;selectMcpSource(choices[next][0]);nav.children[next].focus();});return tab;}));}
  dragSubTabs(nav,"mcp",tab=>tab.dataset.mcpSource);
  for(const tab of nav.children){const active=tab.dataset.mcpSource===mcpSource;tab.setAttribute("aria-selected",String(active));tab.tabIndex=active?0:-1;}
  const selected=[...nav.children].find(tab=>tab.dataset.mcpSource===mcpSource);$("mcp-source-content").setAttribute("aria-labelledby",selected?.id||"mcp-source-all");
  $("mcp-cards").hidden=false;
  const sourcePanel=$("mcp-catalog-panel");sourcePanel.hidden=mcpSource!=="all";
  $("filter-mcp-server").closest("label").hidden=mcpSource!=="all";
}
const mcpFields=editableLabels({written:"已寫入",truncated:"內容截斷",content_chars:"文字長度 (字元)",ocr_status:"OCR 結果",ocr_eligible_items:"待處理 OCR 項目",ocr_processed_items:"已處理 OCR 項目",ocr_omitted_items:"省略 OCR 項目",ocr_errors:"OCR 錯誤數",changed_files:"差異檔案數",only_in_source_files:"只在來源的檔案數",only_in_target_files:"只在目標的檔案數",evidence_runs:"驗證紀錄數",checks_passed:"檢查通過數",checks_failed:"檢查失敗數",checks_skipped:"略過檢查數",findings:"發現項目數",retries:"重試次數",http_attempts:"HTTP 嘗試次數",input_tokens:"輸入 Token",output_tokens:"輸出 Token"});
function metricLabel(key){const credits={credits:"Credits",credits_balance:"Credits 餘額",credits_used:"已使用 credits",credits_remaining:"剩餘 credits",credits_limit:"Credits 上限",credits_total:"Credits 總量",credits_has_credits:"Credits 可用",credits_unlimited:"Credits 無上限"};const base=key.startsWith("usage_")?key.slice(6):key;const common={plan_type:"方案",has_credits:"Credits 可用",unlimited:"無上限",calls:"操作次數",timestamp:"時間",time:"時間",operation:"操作",source:"來源",model:"Model",status:"結果",latency_ms:"耗時 (ms)",average_latency_ms:"平均耗時 (ms)",http_status:"HTTP status",request_bytes:"送出大小 (bytes)",response_bytes:"回傳大小 (bytes)",known_response_bytes:"已知回傳大小 (bytes)",request_body_bytes:"送出大小 (bytes)",since:"最早紀錄",attempts:"HTTP 嘗試",input_known_calls:"輸入 Token 有值",output_known_calls:"輸出 Token 有值",input_unknown_calls:"輸入 Token 缺值",output_unknown_calls:"輸出 Token 缺值",response_unknown_attempts:"回傳大小缺值",statuses:"結果分布"};return mcpFields[key]||mcpFields[base]||ui(credits[base]||common[base]||key.replaceAll("_"," "));}
function metricUnit(key){return /(?:^|_)credits(?:_|$)/.test(key)?"credits":/(?:^|_)tokens(?:_|$)/.test(key)?"tokens":key.endsWith("_ms")?"ms":key.endsWith("_bytes")?"bytes":key.endsWith("_percent")?"%":key.endsWith("_ratio")?ui("比例"):key.endsWith("_seconds")?"s":key.endsWith("_chars")?ui("字元"):key.endsWith("_pages")?ui("頁"):key.endsWith("_files")?ui("檔案"):/(?:_attempts|_retries|_hits|_misses)$/.test(key)?ui("次"):/(?:_items|_errors|_passed|_failed|_skipped)$/.test(key)?ui("項"):/(?:_count|_nodes)$/.test(key)?ui("個"):"--";}
function mcpBrief(event){return Object.entries(event.result||{}).filter(([key,value])=>key!=="status"&&["boolean","number"].includes(typeof value)).slice(0,8).map(([key,value])=>metricLabel(key)+": "+(typeof value==="boolean"?ui(value?"是":"否"):fmt(value))).join(" · ")||"--";}
function mcpMetrics(events,key,container=node("div",null,"mcp-metric-groups")){
  const values=new Map();for(const event of events)for(const [name,value]of Object.entries(event.result||{}))if(typeof value==="boolean"||typeof value==="number"&&Number.isFinite(value)){const id=event.server+":"+name,time=event.completed_at||event.timestamp;if(!values.has(id))values.set(id,{server:event.server,key:name,latest:value,timestamp:time,values:[]});const metric=values.get(id);if(typeof value==="number")metric.values.push(value);if((time||"")>(metric.timestamp||"")){metric.latest=value;metric.timestamp=time;}}
  if(!values.size)return null;const groups=new Map(),sections=[];for(const metric of [...values.values()].slice(0,160)){const group=/(?:credits?|balance|cost|price|billing)/.test(metric.key)?"Credits 與費用":/(?:tokens?|usage|quota|limit)/.test(metric.key)?"用量":/_(?:ms|seconds)$/.test(metric.key)?"耗時":/(?:saved|saving|compress|reduction)/.test(metric.key)?"節省與壓縮":/(?:browser|page|node|locator|request)/.test(metric.key)?"瀏覽器與頁面":/(?:checks|tests|passed|failed|skipped)/.test(metric.key)?"驗證結果":"執行結果";if(!groups.has(group))groups.set(group,[]);groups.get(group).push(metric);}
  for(const [name,metrics]of groups){
    let section=[...container.children].find(item=>item.dataset.metricGroup===name);if(!section){section=node("section");section.dataset.metricGroup=name;section.append(node("h4"),node("div",null,"metric-table-content"));}const timing=name==="耗時",columns=[ui("來源"),ui("指標"),ui("最新值"),ui("單位"),ui("最近更新時間")];updateProjectionHeading(section,ui(name));
    if(timing)columns.push(ui("樣本數"),ui("平均值"),"P99");
    projectionTable(section.querySelector(".metric-table-content"),columns,metrics.map(metric=>{const row=node("tr");row.dataset.recordKey=metric.server+":"+metric.key;cell(row,metric.server,"mono");cell(row,metricLabel(metric.key));if(typeof metric.latest==="boolean")cell(row,ui(metric.latest?"是":"否"));else valueCell(row,metric.latest);cell(row,typeof metric.latest==="boolean"?"--":metricUnit(metric.key));cell(row,when(metric.timestamp));if(timing){const stats=statistics(metric.values);valueCell(row,stats?.size);valueCell(row,stats?.mean);valueCell(row,stats?.p99);}return row;}),ui(name),key+":"+name);sections.push(section);
  }WorkbenchUI.reconcileChildren(container,sections,{motion:false});return container;
}
function appendThreadMcp(content,thread){
  const events=(data.mcp?.events||[]).filter(event=>event.thread_id===thread.thread_id),servers=[...new Set(events.map(event=>event.server).concat(thread.jev_calls?.length?["jev"]:[]))].sort();
  if(!servers.length)return;
  const container=node("div",null,"thread-mcp-content"),groups=[];content.append(node("h4",ui("MCP 檢查")),container);
  for(const server of servers){const panel=node("section"),records=events.filter(event=>event.server===server);groups.push([server,server,panel]);
    panel.append(metadataList([[ui("工具呼叫"),fmt(records.filter(event=>!event.nested).length)],[ui("exec 辨識"),fmt(records.filter(event=>event.nested).length)],[ui("已提供結果"),fmt(records.filter(event=>event.result?.status).length)]]));
    const durations=records.filter(event=>Number.isFinite(event.duration_ms)).map(event=>event.duration_ms);if(durations.length)panel.append(statisticLabels(statistics(durations),"ms",ui("有獨立耗時的工具呼叫")));
    const metrics=mcpMetrics(records,"detail:thread:"+server+":metrics");if(metrics)panel.append(node("h4",ui("來源提供的指標")),metrics);
    if(server==="jev")appendJevCalls(panel,thread);
    if(records.length)panel.append(node("h4",ui("操作紀錄")),table([ui("時間"),ui("工具"),ui("操作類型"),ui("結果"),ui("耗時 (ms)"),ui("操作摘要")],records.slice(0,100).map(event=>{const row=node("tr");cell(row,when(event.timestamp));cell(row,event.tool,"mono");cell(row,actionLabels[event.action]||event.action);cell(row).append(tag(labels.status[event.result?.status]||event.result?.status||"--"));valueCell(row,event.duration_ms);cell(row,mcpBrief(event));return clickableRow(row,()=>openDetail({kind:"mcp",event}));}),ui("操作紀錄"),"detail:thread:"+server+":operations"));
  }
  modalTabs(container,groups,"thread-mcp",detail.mcpSource||groups[0][0],source=>detail.mcpSource=source);
}


function telemetryFields(record){return Object.entries(record||{}).filter(([,value])=>value==null||["number","boolean","string"].includes(typeof value));}
function telemetryValue(value){return value==null?"--":typeof value==="boolean"?ui(value?"是":"否"):typeof value==="number"?fmt(value):/^\d{4}-\d\d-\d\dT/.test(value)?when(value):labels.status[value]||value;}
function metricPriority(key){return /(?:credits?|balance|remaining|quota|cost)/.test(key)?100:/(?:tokens?|saved|saving|reduction|compress)/.test(key)?80:/(?:errors?|failed|latency|_ms$)/.test(key)?70:/(?:calls|operations|attempts|retries)/.test(key)?60:50;}
function mcpSummaryPanel(server,key,updated,groups){
  let panel=$("view-mcp").querySelector('.mcp-summary-card[data-card-key="'+CSS.escape(key)+'"]');
  if(!panel){panel=node("section",null,"panel mcp-summary-card "+(key.startsWith("telemetry:")?"source-telemetry":"source-observation"));panel.dataset.cardKey=key;panel.dataset.cardOwner="mcp-activity-summary";panel.id="mcp-summary-"+(key.startsWith("telemetry:")?"telemetry-":"calls-")+server;const head=node("div",null,"panel-head device-usage-head"),heading=node("h3");heading.append(button("",()=>openDetail({kind:"mcp-source",server}),"link"));head.append(heading,sourceUpdated(updated));panel.append(head,node("div",null,"mcp-summary-body"));}
  const caption=server+" · "+ui("活動摘要"),title=panel.querySelector("h3 button"),time=panel.querySelector(".card-updated");if(title.textContent!==caption)title.textContent=caption;
  const stamp=updated?ui("更新時間")+": "+when(updated):"";if(time.textContent!==stamp)time.textContent=stamp;time.hidden=!updated;if(updated&&Number.isFinite(Date.parse(updated)))time.dateTime=updated;else time.removeAttribute("datetime");
  const body=panel.querySelector(".mcp-summary-body");
  for(const [index,[label,rows]]of groups.entries()){
    let group=body.children[index];if(!group){group=node("div",null,"mcp-summary-group");group.id=panel.id+"-fields-"+index;group.append(node("h4"),metadataList(rows));body.append(group);}
    const heading=group.querySelector("h4");heading.hidden=!label;updateText(heading,label);metadataList(rows,group.querySelector(".metadata-grid"));
  }
  while(body.children.length>groups.length)body.lastElementChild.remove();return panel;
}
function telemetryPanel(server,report,section="all"){
  if(section==="records")return telemetryRecordsPanel(server,report);
  const panel=node("section",null,"panel source-telemetry");panel.dataset.cardKey="telemetry:"+server;
  const heading=node("h3"),caption=server+" · "+ui(section==="summary"?"活動摘要":"來源紀錄");heading.append(section==="summary"?button(caption,()=>openDetail({kind:"mcp-source",server}),"link"):document.createTextNode(caption));const head=node("div",null,"panel-head device-usage-head");head.append(heading,sourceUpdated(report.updated_at||report.observed_at));panel.append(head);
  if(section!=="records"){
    const status=[[ui("狀態"),logHealthLabels[report.health]||report.health],[ui("開始紀錄"),when(report.enabled_at)]];
    const metrics=telemetryFields(report.summary).filter(([,value])=>value!=null).map(([key,value])=>[key,telemetryValue(value)]);
    for(const [key,value]of Object.entries(report.summary||{}))if(value&&typeof value==="object"&&!Array.isArray(value))for(const [name,count]of telemetryFields(value))metrics.push([key+" · "+name,telemetryValue(count)]);
    const selected=section==="summary"?[...metrics].sort((a,b)=>metricPriority(b[0])-metricPriority(a[0])).slice(0,8):metrics;
    if(section==="summary")return mcpSummaryPanel(server,"telemetry:"+server,report.updated_at||report.observed_at,[["",status],...selected.length?[[ui("用量摘要"),selected.map(([key,value])=>[metricLabel(key),value])]]:[]]);
    panel.append(metadataList(status));
    if(selected.length)panel.append(node("h4",ui("用量摘要")),metadataList(selected.map(([key,value])=>[metricLabel(key),value])));
  }
  if(section!=="summary"){
    const recent=report.recent||[];if(recent.length){const fields=[...new Set(recent.flatMap(record=>telemetryFields(record).map(([key])=>key)))];panel.append(node("h4",ui("操作紀錄")),table(fields.map(metricLabel),recent.map(record=>{const row=node("tr");for(const key of fields)cell(row,telemetryValue(record[key]));return clickableRow(row,()=>openDetail({kind:"source-record",server,record}));}),ui("來源紀錄"),"source:"+server+":recent"));}
    if(report.series?.length){const fields=[...new Set(report.series.flatMap(record=>telemetryFields(record).map(([key])=>key)))];panel.append(node("h4",ui("活動紀錄")),table(fields.map(metricLabel),report.series.map(record=>{const row=node("tr");for(const key of fields)cell(row,telemetryValue(record[key]));return row;}),ui("活動紀錄"),"source:"+server+":series"));}
  }return panel;
}
function connectionBadge(source){const connection=source.connection||{},names={response:"已連線",pending:"等待回應",error:"連線錯誤",paused:"檢查停用"};if(!names[connection.state])return document.createDocumentFragment();const badge=tag(ui(names[connection.state]),"connection-status connection-"+connection.state);bindHelp(badge,ui("依本機呼叫, 回傳與診斷紀錄判斷")+(connection.observed_at?" · "+when(connection.observed_at):""));return badge;}
function mcpObservationPanel(source,events){
  if(!events.length&&!source.calls&&!source.recognized&&!Object.keys(source.latest_metrics||{}).length)return null;
  const recent=[...events].sort((a,b)=>(b.completed_at||b.timestamp||"").localeCompare(a.completed_at||a.timestamp||"")),summary=[[ui("工具呼叫"),fmt(source.calls)],[ui("exec 辨識"),fmt(source.recognized)],[ui("工具已回傳"),fmt(source.returned)]];
  const values=new Map(Object.entries(source.latest_metrics||{}).map(([key,item])=>[key,item.value]));for(const event of recent)for(const [key,value]of Object.entries(event.result||{}))if(!values.has(key)&&(typeof value==="boolean"||typeof value==="number"&&Number.isFinite(value)))values.set(key,value);
  const selected=[...values].sort((a,b)=>metricPriority(b[0])-metricPriority(a[0])).slice(0,8);
  return mcpSummaryPanel(source.server,"mcp:"+source.server,source.last_at,[["",summary],...selected.length?[[ui("主要指標"),selected.map(([key,value])=>[metricLabel(key),telemetryValue(value)])]]:[]]);
}
function telemetryRecordsPanel(server,report){
  let panel=$("view-mcp").querySelector('.source-telemetry:not(.mcp-summary-card)[data-card-key="records:'+CSS.escape(server)+'"]');
  if(!panel){panel=node("section",null,"panel source-telemetry");panel.dataset.cardKey="records:"+server;const head=node("div",null,"panel-head device-usage-head");head.append(node("h3",server+" · "+ui("來源紀錄")),sourceUpdated(report.updated_at||report.observed_at));panel.append(head,node("div",null,"source-record-groups"));}
  updateSourceTime(panel.querySelector(".card-updated"),report.updated_at||report.observed_at);const root=panel.querySelector(".source-record-groups"),groups=[];
  for(const [type,label]of [["recent","操作紀錄"],["series","活動紀錄"]]){
    const records=report[type]||[];if(!records.length)continue;let group=[...root.children].find(item=>item.dataset.recordType===type);if(!group){group=node("section");group.dataset.recordType=type;group.append(node("h4"),node("div",null,"source-record-table"));}updateProjectionHeading(group,ui(label));
    const fields=[...new Set(records.flatMap(record=>telemetryFields(record).map(([key])=>key)))];projectionTable(group.querySelector(".source-record-table"),fields.map(metricLabel),records.map(record=>{const row=node("tr");const identity=record.id||record.record_id||record.call_id||record.timestamp||record.time;if(identity!=null)row.dataset.recordKey=String(identity);for(const key of fields)if(typeof record[key]==="number")valueCell(row,record[key]);else cell(row,telemetryValue(record[key]));return type==="recent"?clickableRow(row,()=>openDetail({kind:"source-record",server,record})):row;}),ui(label),"source:"+server+":"+type);groups.push(group);
  }WorkbenchUI.reconcileChildren(root,groups,{motion:false});return panel;
}
function mcpTags(source,events){
  if(Array.isArray(source.tags)&&source.tags.length)return source.tags.map(label=>tag(label,"category"));
  const tools=[...new Set(events.filter(event=>event.server===source.server).map(event=>event.tool))],words=(source.server.replace(/([a-z])([A-Z])/g,"$1 $2")+" "+tools.join(" ")+" "+(source.description||"")+" "+events.filter(event=>event.server===source.server).flatMap(event=>Object.keys(event.result||{})).join(" ")).toLowerCase(),rules=[[/(?:saved_tokens|saving|compress|reduction)/,"Token 節省"],[/(?:docs?|documentation|wiki|manual|context)/,"文件查詢"],[/(?:search|find)/,"搜尋"],[/(?:sqlite|sql|database|query)/,"資料庫"],[/(?:ocr|extract|document|pdf)/,"文件處理"],[/(?:browser|navigate|screenshot)/,"瀏覽器"],[/(?:test|check|validate|verify)/,"驗證"],[/(?:^|[\s_.:-])(?:create|write|update|edit)(?:[\s_.:-]|$)/,"寫入"],[/(?:^|[\s_.:-])(?:read|get|list)(?:[\s_.:-]|$)/,"讀取"],[/(?:rank|evaluate|summari)/,"分析"]],tags=[];
  if(source.category!=="other")tags.push(ui(data.mcp.categories[source.category])||source.category);
  for(const [pattern,label]of rules)if(pattern.test(words)&&!tags.includes(ui(label)))tags.push(ui(label));
  return (tags.length?tags:[ui("其他 MCP")]).slice(0,2).map(label=>{const badge=tag(label,"category");bindHelp(badge,ui("依來源用途, 工具名稱與回傳指標分類"));return badge;});
}
function selectMcpSection(value){mcpSection=value;renderMcp();attachTables();}
const mcpLocalQueries=new Map();
function mcpSourceCard(source,events){
  let card=[...$("mcp-source-cards").children].find(item=>item.dataset.sourceKey===source.server);
  if(!card){card=node("article",null,"mcp-source-card");card.dataset.sourceKey=source.server;const head=node("div",null,"mcp-source-card-head"),actions=node("div",null,"mcp-observation-actions");head.append(button(source.server,()=>openDetail({kind:"mcp-source",server:source.server}),"link source-name mono"),sourceUpdated(source.last_at));actions.append(button(ui("查看活動"),()=>navigateToMcpSource(source.server)));card.append(head,node("p",null,"source-description"),node("div",null,"tag-line"),metadataList([]),actions);}
  updateSourceTime(card.querySelector(".card-updated"),source.last_at);const description=card.querySelector(".source-description");updateText(description,source.description);description.hidden=!source.description;updateText(card.querySelector(".mcp-observation-actions>button"),ui("查看活動"));
  const tags=card.querySelector(".tag-line"),badges=[...mcpTags(source,events),connectionBadge(source),tag(source.enabled?source.origin==="configured"?ui("已設定"):ui("有紀錄"):ui("已關閉"))];renderProjection(tags,[presentation.tagGroups,...badges.map(badge=>badge.outerHTML)],()=>{tags.replaceChildren();if(presentation.tagGroups&&WorkbenchUI.createTagGroup)WorkbenchUI.createTagGroup(tags,{outlined:presentation.tagOutline,items:badges.map((badge,index)=>({id:String(index),label:badge.textContent,tone:badge.dataset.tagTone||"neutral",group:ui(badge.dataset.tagTone==="category"?"分類":"狀態")}))});else tags.append(...badges);});
  const actions=card.querySelector('.mcp-observation-actions');let query=actions.querySelector('.mcp-local-query');if(source.origin==='configured'&&source.enabled){if(!query){query=node('div',null,'mcp-local-query api-query-actions');const status=node('span',null,'query-status'),control=button(ui("查詢"),async()=>{control.disabled=true;setQueryStatus(status,ui("查詢中"),"pending");try{const result=await request('/api/mcp/files?'+new URLSearchParams({server:source.server}));if(!result.ok||!Array.isArray(result.data?.files))throw new Error();mcpLocalQueries.set(source.server,{health:'ok',count:result.data.files.length,checked_at:new Date().toISOString()});setQueryStatus(status,ui("本機文件")+" "+fmt(result.data.files.length),"success");}catch{const checked_at=new Date().toISOString();mcpLocalQueries.set(source.server,{health:'error',checked_at});setQueryStatus(status,ui("查詢失敗"),"error",checked_at);}finally{control.disabled=false;}});query.append(control,status);actions.prepend(query);bindHelp(control,ui("查詢此 MCP 已允許的本機文件清單"));}query.querySelector('button').textContent=ui("查詢");const result=mcpLocalQueries.get(source.server);setQueryStatus(query.querySelector('.query-status'),ui(result?.health==='error'?"查詢失敗":result?"本機文件":"")+(result?.health==='ok'?" "+fmt(result.count):""),result?.health==='error'?"error":result?'success':'neutral',result?.checked_at);}else query?.remove();
  metadataList([[ui("工具呼叫"),fmt(source.calls),ui("直接呼叫此 MCP 的工具紀錄數")],[ui("程式碼辨識"),fmt(source.recognized),ui("exec 程式碼中辨識到的 MCP 呼叫位置數")],[ui("工具已回傳"),fmt(source.returned),ui("已有對應回覆的工具紀錄數")],...source.known_status?[[ui("錯誤"),fmt(source.errors),ui("來源回報失敗或逾時的操作數")]]:[]],card.querySelector(".metadata-grid"));return card;
}
function reconcileMcpPanels(root,panels){
  const selector=root.id==="mcp-observations"?".mcp-summary-card":".source-telemetry:not(.mcp-summary-card)",kept=new Set(panels);
  for(const panel of $("view-mcp").querySelectorAll(selector))if(!kept.has(panel)){clearPayloadObservers(panel);panel.remove();}
  WorkbenchUI.reconcileChildren(root,panels,{motion:false});
}
function renderMcp(previousPage){if(Number.isInteger(previousPage))tablePageMoves.set("mcp-rows",previousPage);
  const source=data.mcp||{servers:[],events:[],categories:{}},m={...source,servers:source.servers.filter(s=>s.server!=="web"),events:source.events.filter(e=>e.server!=="web")};
  renderMcpTabs(m.servers);const servers=m.servers.filter(s=>s.enabled&&(mcpSource==="all"||s.server===mcpSource)),selectedEvents=m.events.filter(e=>mcpSource==="all"||e.server===mcpSource);
  $("mcp-scope").textContent=(mcpSource==="all"?fmt(m.servers.length)+ui(" 個來源 · "):"")+fmt(selectedEvents.length)+ui(" 筆操作紀錄");
  cards("mcp-cards",[[ui("MCP 呼叫"),fmt(servers.reduce((n,s)=>n+s.calls,0)),mcpSource==="all"?ui("來源 ")+fmt(servers.length)+ui(" 個"):""],[ui("exec 辨識"),fmt(servers.reduce((n,s)=>n+s.recognized,0)),ui("程式碼中的呼叫位置")],[ui("已提供結果"),fmt(servers.reduce((n,s)=>n+s.known_status,0)),""],[ui("錯誤"),fmt(servers.reduce((n,s)=>n+s.errors,0)),ui("包含失敗與逾時")]]);
  $("mcp-panel").hidden=!m.servers.length;$("mcp-chart-panel").hidden=!m.servers.length;$("mcp-chart-panel").dataset.fullWidth="false";
  selectOptions("filter-mcp-category",[["all",ui("全部分類")],...[...new Set(m.servers.map(s=>s.category).concat(m.events.map(e=>e.category)))].map(key=>[key,ui(m.categories[key])||key])]);
  selectOptions("filter-mcp-server",[["all",ui("全部來源")],...m.servers.map(s=>[s.server,s.server])]);
  WorkbenchUI.reconcileChildren($("mcp-source-cards"),m.servers.map(source=>mcpSourceCard(source,m.events)),{motion:false});
  const selectedSource=m.servers.find(source=>source.server===mcpSource);$("mcp-purpose-panel").hidden=mcpSource==="all"||!selectedSource;updateText($("mcp-purpose"),selectedSource?.description||ui("來源尚未提供說明"));$("mcp-purpose").hidden=false;$("mcp-purpose-panel").querySelector("h3").hidden=false;renderProjection($("mcp-purpose-origin"),[selectedSource?.connection,selectedSource?.description_source],()=>$("mcp-purpose-origin").replaceChildren(...selectedSource?[connectionBadge(selectedSource),...selectedSource.description_source?[node("span",ui("說明來源")+": "+(selectedSource.description_source==="config"?ui("Codex 設定"):selectedSource.description_source))]:[]]:[]));

  $("mcp-section-tabs").hidden=mcpSource==="all";const filesActive=mcpSource!=="all"&&mcpSection==="files";$("mcp-activity-content").hidden=filesActive;$("mcp-files-content").hidden=!filesActive;
  for(const [id,active]of [["mcp-activity-tab",!filesActive],["mcp-files-tab",filesActive]]){$(id).setAttribute("aria-selected",String(active));$(id).tabIndex=active?0:-1;}
  if(filesActive){let selected=mcpFileLists.get(mcpSource);if(!selected){selected={server:mcpSource};mcpFileLists.set(mcpSource,selected);}renderProjection($("mcp-files"),[selected.server,selected.mcpFiles,selected.mcpFilesError],()=>{$("mcp-files").replaceChildren();appendMcpFiles($("mcp-files"),selected);});if(!selected.mcpFiles&&!selected.mcpFilesError&&!selected.mcpFilesLoading)loadMcpFiles(selected);}

  if(mcpSource!=="all")$("filter-mcp-server").value=mcpSource;
  $("source-record-range").hidden=!Object.keys(data.mcp?.telemetry||{}).some(server=>mcpSource==="all"||server===mcpSource);reconcileMcpPanels($("mcp-telemetry"),Object.entries(data.mcp?.telemetry||{}).filter(([server,report])=>(mcpSource==="all"||server===mcpSource)&&(report.recent?.length||report.series?.length)).map(([server,report])=>telemetryPanel(server,report,"records")),{motion:false});
  const metrics=mcpSource==="all"?null:mcpMetrics(selectedEvents,"mcp-metric-rows",$("mcp-metrics").querySelector(".mcp-metric-groups")||undefined);$("mcp-metrics-panel").hidden=!metrics;if(metrics&&metrics.parentElement!==$("mcp-metrics"))$("mcp-metrics").replaceChildren(metrics);
  $("mcp-ranking-panel").hidden=mcpSource!=="all"||!m.servers.length;$("mcp-retained-panel").hidden=mcpSource!=="all";
  const observations=[...Object.entries(data.mcp?.telemetry||{}).filter(([server])=>mcpSource==="all"||server===mcpSource).map(([server,report])=>telemetryPanel(server,report,"summary")),...(mcpSource==="all"?m.servers:[]).filter(source=>!data.mcp?.telemetry?.[source.server]).map(source=>mcpObservationPanel(source,m.events.filter(event=>event.server===source.server))).filter(Boolean)];
  reconcileMcpPanels($("mcp-observations"),observations,{motion:false});
  const filtered=m.events.filter(e=>(mcpSource==="all"||e.server===mcpSource)&&($("filter-mcp-category").value==="all"||e.category===$("filter-mcp-category").value)&&($("filter-mcp-server").value==="all"||e.server===$("filter-mcp-server").value)&&($("filter-mcp-result").value==="all"||$("filter-mcp-result").value==="error"&&["error","failed","timeout","cancelled","canceled","missing_dependencies"].includes(e.result?.status)||$("filter-mcp-result").value==="known"&&e.result?.status||$("filter-mcp-result").value==="unknown"&&!e.result?.status));
  $("mcp-rows").dataset.recordCount=filtered.length;
  const rows=sortRecords("mcp-rows",filtered,[e=>e.timestamp,e=>e.thread_name||e.thread_id,eventProject,e=>e.server,e=>data.mcp.categories[e.category]||e.category,e=>e.tool,e=>actionLabels[e.action],e=>e.nested?ui("exec 辨識"):ui("工具呼叫"),e=>e.result?.status,e=>e.duration_ms,mcpBrief],e=>e.timestamp),size=tableSize("mcp-rows"),pages=Math.max(1,Math.ceil(rows.length/size));mcpPage=Math.max(1,Math.min(mcpPage,pages));
  replaceRows("mcp-rows",...mcpEventRows(rows.slice((mcpPage-1)*size,mcpPage*size)));
  $("mcp-empty").textContent=rows.length?"":ui("沒有符合條件的操作");$("mcp-page-summary").textContent=ui("第 ")+mcpPage+" / "+pages+ui(" 頁 · ")+fmt(rows.length)+ui(" 筆");$("mcp-first").disabled=$("mcp-prev").disabled=mcpPage===1;$("mcp-last").disabled=$("mcp-next").disabled=mcpPage===pages;syncPageInput($("mcp-page-number"),mcpPage,pages);
  attachTables();

}
function renderWeb(){
  const events=(data.mcp?.events||[]).filter(e=>e.server==="web"),refs=references(events),urls=new Set(refs.map(e=>e.url));
  $("web-scope").textContent=ui("查看網路工具操作與參考頁面");
  cards("web-cards",[[ui("網路工具呼叫"),fmt(events.filter(e=>!e.nested).length),ui("exec 辨識 ")+fmt(events.filter(e=>e.nested).length)+ui(" 處")],[ui("參考網址"),fmt(urls.size),""],[ui("涉及對話"),fmt(new Set(events.map(e=>e.thread_id)).size),""],[ui("已提供結果"),fmt(events.filter(e=>e.result?.status).length),ui("錯誤 ")+fmt(events.filter(e=>["error","failed","timeout"].includes(e.result?.status)).length)+ui(" 次")]]);
  replaceRows("web-event-rows",...webEventRows(events));
  $("web-event-empty").textContent=events.length?"":ui("無");
  const ranked=new Map(),sites=new Map();for(const ref of refs){const host=new URL(ref.url).hostname;for(const [map,key]of [[ranked,ref.url],[sites,host]]){if(!map.has(key))map.set(key,[]);map.get(key).push(ref);}}
  const rankRows=map=>[...map].map(([key,items])=>{const row=node("tr");cell(row,key,"path-cell mono");valueCell(row,items.length);valueCell(row,new Set(items.map(item=>item.thread_id)).size);valueCell(row,new Set(items.map(item=>item.url)).size);return clickableRow(row,()=>openDetail({kind:"web-reference",key,items}));});
  replaceRows("web-reference-rows",...rankRows(ranked));replaceRows("web-domain-rows",...rankRows(sites));

}
function fileLocation(event){return event.workdir&&!/^(?:[A-Za-z]:[\\/]|[\\/])/.test(event.path)?event.workdir.replace(/[\\/]$/u,"")+(event.workdir.includes("\\")?"\\":"/")+event.path:event.path;}
function fileProjectKey(event){const thread=threadIndex.get(event.thread_id)||{};return thread.project_id?"project:"+thread.project_id:thread.project_name?"name:"+thread.project_name:thread.project_scope==="none"?"none":"unknown";}
function filteredFiles(){const query=$("file-search").value.trim().toLowerCase(),operation=$("filter-file-operation").value,method=$("filter-file-method").value,project=$("filter-file-project").value,tool=$("filter-file-tool").value;return (data.codex.file_activity?.events||[]).filter(e=>(!query||fileLocation(e).toLowerCase().includes(query))&&(operation==="all"||operation===e.operation)&&(method==="all"||e.nested===(method==="nested"))&&(project==="all"||fileProjectKey(e)===project)&&(tool==="all"||e.tool===tool));}
function fileRows(events,includeThread=true){return events.map(e=>{const row=node("tr");cell(row,when(e.timestamp));if(includeThread){eventThreadCell(row,e);projectCell(row,e);}cell(row).append(tag(fileLabels[e.operation]||e.operation));cell(row,fileLocation(e),"mono path-cell");const tool=cell(row,null,"operation-cell");tool.append(toolButton(e.tool||"apply_patch",()=>openDetail({kind:e.nested?"nested-tool":"tool",tool:e.tool||"apply_patch",ids:[e.thread_id]})));cell(row).append(tag(e.nested?ui("exec 辨識"):ui("工具呼叫")));cell(row,when(e.completed_at));valueCell(row,e.duration_ms);return clickableRow(row,()=>openDetail({kind:"file",event:e}));});}
function renderFiles(){
  const selected=activeSourceWindow(),checked=fileSnapshotAttempts.get(selected)||0;
  if(!document.hidden&&!$("view-files").closest("[hidden]")&&data.codex?.activity_scope?.window===selected&&Date.now()-checked>=(pageIdle()?300000:60000)&&!fileSummaryBusy)loadFileSizes();
  const records=data.codex.file_activity||{events:[],total:0},projects=new Map();for(const event of records.events){const key=fileProjectKey(event);if(!["none","unknown"].includes(key))projects.set(key,eventProject(event)||key);}
  selectOptions("filter-file-project",[["all",ui("全部專案")],["none",ui("無專案")],["unknown",ui("未知")],...[...projects].sort((a,b)=>a[1].localeCompare(b[1]))]);selectOptions("filter-file-tool",[["all",ui("全部工具")],...[...new Set(records.events.map(event=>event.tool).filter(Boolean))].sort().map(tool=>[tool,tool])]);
  for(const [id,value]of [["filter-file-project",pendingFileProject],["filter-file-tool",pendingFileTool]])if(value&&[...$(id).options].some(option=>option.value===value))$(id).value=value;pendingFileProject=pendingFileTool=null;
  const events=filteredFiles();$("files-scope").textContent=ui("從工具參數辨識檔案讀寫操作")+" · "+fmt(records.total)+ui(" 筆操作");
  cards("file-cards",[[ui("符合篩選的紀錄"),fmt(events.length),events.length!==records.total?ui("全部 ")+fmt(records.total)+ui(" 筆"):""],[ui("讀取"),fmt(events.filter(e=>e.operation==="read").length),ui("有指定檔案位置")],[ui("寫入與變更"),fmt(events.filter(e=>e.operation!=="read").length),ui("新增 / 修改 / 刪除 / 移動")],[ui("不同檔案位置"),fmt(new Set(events.map(fileLocation)).size),""]]);
  replaceRows("file-rows",...fileRows(events));$("file-empty").textContent=events.length?"":ui("無");
  const files=new Map(),folders=new Map();for(const event of events){const path=fileLocation(event),folder=path.replace(/[\\/][^\\/]*$/,"");for(const [map,key]of [[files,path],[folders,folder===path?event.workdir||"--":folder]]){if(!map.has(key))map.set(key,[]);map.get(key).push(event);}}
  const rows=map=>[...map].map(([path,items])=>{const row=node("tr");cell(row,path,"mono path-cell");valueCell(row,items.length);valueCell(row,items.filter(item=>item.operation==="read").length);valueCell(row,items.filter(item=>item.operation!=="read").length);for(const key of ["read_bytes","write_bytes","submitted_utf8_bytes"]){const known=items.map(item=>item[key]).filter(Number.isFinite);valueCell(row,known.length?known.reduce((a,b)=>a+b,0):null);}return clickableRow(row,()=>openDetail({kind:"file-group",path,items}));});
  replaceRows("file-rank-rows",...rows(files));replaceRows("folder-rank-rows",...rows(folders));
  const snapshot=fileSnapshots.get(activeSourceWindow()),paths=new Set(events.map(fileLocation));replaceRows("file-size-rows",...(snapshot?.files||[]).filter(file=>paths.has(fileLocation(file))).map(file=>{const row=node("tr");cell(row,fileLocation(file),"mono path-cell");valueCell(row,file.bytes);cell(row,when(file.modified_at));cell(row,logHealthLabels[file.health]||file.health);return clickableRow(row,()=>openDetail({kind:"file",event:file,fileMetadata:file}));}));
  $("file-size-note").textContent=snapshot?ui("檢查時間")+": "+when(snapshot.checked_at)+" · "+fmt(snapshot.files.length)+" / "+fmt(snapshot.total):ui("檢查目前檔案大小後顯示排行");

}
function renderGit(){
  const git=data.codex.git||{events:[],operations:{},total:0},select=$("filter-git"),selected=select.value;
  selectOptions("filter-git",[["all",ui("全部操作")],...sorted(git.operations).map(([key,count])=>[key,key+" ("+fmt(count)+")"])]);
  if([...select.options].some(option=>option.value===selected))select.value=selected;
  if(pendingGit){if([...select.options].some(option=>option.value===pendingGit))select.value=pendingGit;pendingGit=null;}
  const events=git.events.filter(event=>select.value==="all"||event.operation===select.value);
  $("git-scope").textContent=ui("Git 檢查已關閉");$("git-scope").hidden=data.settings?.observations.git!==false;
  cards("git-cards",[[ui("Git 操作"),fmt(git.total),ui("操作種類 ")+fmt(Object.keys(git.operations).length)],[ui("涉及對話"),fmt(new Set(git.events.map(e=>e.thread_id)).size),""],[ui("工具已回傳"),fmt(git.events.filter(e=>e.completed_at).length),""],[ui("工作目錄"),fmt(new Set(git.events.map(e=>e.repository).filter(Boolean)).size),ui("已辨識的目錄名稱")]]);
  replaceRows("git-rows",...events.map(event=>{const row=node("tr");cell(row,when(event.timestamp));eventThreadCell(row,event);cell(row,event.operation,"mono");cell(row,event.repository||ui("未知"));cell(row,when(event.completed_at));cell(row,fmt(event.duration_ms));return clickableRow(row,()=>openDetail({kind:"operation",event}));}));
  $("git-empty").textContent=events.length?"":ui("無");
}
function renderWorkflow(){
  const skills=data.codex.skills||{events:[],counts:{}},checks=data.codex.checks||[];
  cards("skill-cards",[[ui("技能數"),fmt(Object.keys(skills.counts).length),""],[ui("讀取次數"),fmt(Object.values(skills.counts).reduce((sum,count)=>sum+count,0)),""],[ui("涉及對話"),fmt(new Set(skills.events.map(event=>event.thread_id)).size),""],[ui("最近讀取"),when(skills.events.map(event=>event.timestamp).filter(Boolean).sort().at(-1)),""]]);
  replaceRows("skill-rows",...skillEventRows(skills.events));
  $("skill-empty").textContent=skills.events.length?"":ui("無");
  cards("check-cards",[[ui("驗證操作"),fmt(checks.length),""],[ui("操作種類"),fmt(new Set(checks.map(e=>e.operation)).size),ui("test / build / lint")],[ui("涉及對話"),fmt(new Set(checks.map(e=>e.thread_id)).size),""],[ui("工具已回傳"),fmt(checks.filter(e=>e.completed_at).length),""]]);
  replaceRows("check-rows",...checks.map(event=>{const row=node("tr");cell(row,when(event.timestamp));eventThreadCell(row,event);cell(row,event.operation,"mono");cell(row,when(event.completed_at));cell(row,fmt(event.duration_ms));return clickableRow(row,()=>openDetail({kind:"operation",event}));}));
  $("check-empty").textContent=checks.length?"":ui("無");
}

let uptimeSample=null;
function renderUptime(){if(!uptimeSample||document.hidden||displayPaused)return;const elapsed=Math.max(0,Math.floor(uptimeSample.seconds+(performance.now()-uptimeSample.received)/1000)),days=Math.floor(elapsed/86400),clock=[Math.floor(elapsed/3600)%24,Math.floor(elapsed/60)%60,elapsed%60].map(value=>String(value).padStart(2,"0")).join(":");$("program-uptime").textContent=ui("已執行 ")+(days?fmt(days)+ui(" 天")+" ":"")+clock;}
let chromeTimer=0,lastInteraction=performance.now(),connectionDeadline=null;
function pageIdle(){return !document.hasFocus()||performance.now()-lastInteraction>=60000;}
function scheduleChrome(){
  clearTimeout(chromeTimer);chromeTimer=0;if(document.hidden)return;
  if(displayPaused&&connectionDeadline==null)return;
  const delay=pageIdle()||displayPaused?15000:1000,deadline=connectionDeadline==null?delay:Math.max(1,connectionDeadline-Date.now()+1);
  chromeTimer=setTimeout(()=>{renderUptime();if(connectionDeadline!=null&&Date.now()>connectionDeadline)renderConnectionStatus();scheduleChrome();},Math.min(delay,deadline));
}
function noteInteraction(){const idle=pageIdle();lastInteraction=performance.now();if(idle)scheduleChrome();}
for(const event of ["pointermove","pointerdown","keydown","wheel"])document.addEventListener(event,noteInteraction,{passive:true});
let displayWindowFocused=document.hasFocus();
function syncDisplayMotion(){const root=document.documentElement;WorkbenchUI.setMotion?.(root,!appearance.reduceMotion);if(root.dataset.displayActive==="false"||!displayWindowFocused||document.hidden)for(const animation of root.getAnimations({subtree:true}))if(animation.animationName==="wb-appear"&&Number.isFinite(animation.effect?.getComputedTiming().endTime))animation.finish();root.dataset.displayActive=String(displayWindowFocused&&!document.hidden);}
addEventListener("blur",()=>{displayWindowFocused=false;syncDisplayMotion();scheduleChrome();});
addEventListener("focus",()=>{displayWindowFocused=true;syncDisplayMotion();lastInteraction=performance.now();renderUptime();renderConnectionStatus();scheduleChrome();});
scheduleChrome();

function panelNeeded(id){const root=$(id);return !!root&&!root.closest("[hidden],.layout-hidden");}
function renderVisibleContent(){
  updateProjects();
  for(const [id,draw]of [["view-model-api",renderModelApi],["view-monitor",renderMonitor],["view-logs",renderLogSummary],["view-sqlite",renderSQLite],["view-codex",renderCodex],["view-projects",renderCodex],["view-plugins",renderPlugins],["view-usage",renderUsage],["schedules-content",renderSchedules],["dots-content",renderDots],["cloud-content",renderCloudActivity],["view-git",renderGit],["view-checks",renderWorkflow],["tool-content",renderTools],["view-skills",renderWorkflow],["view-mcp",renderMcp],["view-web",renderWeb],["view-files",renderFiles]])if(panelNeeded(id))draw();
  if(panelNeeded("overview-account-card"))renderBilling();
  if(snapshotDisplayState==="ready"||data.initial_sections)setSnapshotState(snapshotDisplayState);
}
let partialRetention=null;
function selectSourceStatus(value){const read=value.codex?.read_state||{},sources=sourceRows(value.logs?.sources||[],value.sources||{}).filter(source=>source.enabled!==false&&source.health!=="disabled");return [value.settings?.activity_retention_days??partialRetention,read.file_count||0,read.pending_files??read.initial_pending_files??0,value.locale,sources.filter(source=>source.health==="ok").length,sources.length];}
function renderSourceStatus(value){
  const [days,total,pending]=value;
  $("source-retention").textContent=days==null?"--":days?ui("活動紀錄 ")+fmt(days)+ui(" 天"):ui("不自動刪除");
  $("source-backfill").textContent=pending?ui("回補 ")+fmt(total-pending)+" / "+fmt(total):"";
  $("source-backfill").hidden=!total||!pending;
  let availability=$("source-availability");if(!availability){availability=node("span");availability.id="source-availability";$("source-retention").before(availability);}availability.textContent=ui("資料來源 ")+fmt(value[4])+" / "+fmt(value[5]);availability.title=ui("最近檢查成功 / 已啟用資料來源, 對應來源 Log 的檢查列");availability.tabIndex=0;
}
const snapshotStore=WorkbenchUI.createStore?.({});
snapshotStore?.subscribe({select:selectSourceStatus,equals:(a,b)=>a.every((value,index)=>value===b[index]),immediate:false},renderSourceStatus);
function render(next){
  data=next;if(snapshotStore)snapshotStore.set({...next,locale});else renderSourceStatus(selectSourceStatus({...next,locale}));threadIndex=new Map((data.codex.threads||[]).map(thread=>[thread.thread_id,thread]));const c=data.codex,j=data.jev,threads=c.threads||[];
  if($("font-family").options.length<2&&data.monitor?.fonts?.length)applyAppearance();
  usageProjection=projectUsage(threads);usageModelCounts=usageProjection.counts;usageModelSegments=usageProjection.segments;
  $("program-version").textContent=data.monitor?.version?"v"+data.monitor.version:"--";document.documentElement.dataset.revision=data.revision||"";$("program-started").textContent=ui("啟動 ")+when(data.started_at);$("program-started").dateTime=data.started_at||"";$("program-started").title=ui("此監測程式的啟動時間");$("program-uptime").title=ui("此監測程式持續執行的時間")+"\n"+ui("啟動 ")+when(data.started_at);if(Number.isFinite(data.monitor?.uptime_seconds))uptimeSample={seconds:data.monitor.uptime_seconds,received:performance.now()};renderUptime();
  renderConnectionStatus();
  renderHeaderQuota(c.usage);
  $("live").textContent=ui(data.activity?.watch_health==="unavailable"?"來源監聽失敗, 請重新啟動服務":data.monitor?.health==="error"?data.updated_at?"資料整理失敗, 顯示上次結果":"資料整理失敗, 等待重試":data.updated_at?"已連線":data.initial_sections?"載入活動中":"正在整理資料");
  const duration=threads.filter(t=>t.task_duration_ms!=null).reduce((n,t)=>n+t.task_duration_ms,0);
  cards("overview-cards",[[ui("對話"),fmt(threads.length),ui("執行中 ")+fmt(threads.filter(t=>t.status==="running").length)+ui(" 個")],[ui("工具呼叫"),fmt(data.initial_sections?null:c.observed_tool_calls??0),ui("工具種類 ")+fmt(Object.keys(c.tools||{}).length)],[ui("工作累計時間"),data.initial_sections?"--":fmt(Math.round(duration/60000))+ui(" 分鐘"),ui("已取得時間的對話 ")+fmt(threads.filter(t=>t.task_duration_ms!=null).length)+ui(" 個")],[ui("資料來源"),fmt(data.mcp?.servers?.length||0),ui("檔案修改 ")+fmt(threads.reduce((n,t)=>n+(t.file_changes?.length||0),0))+ui(" 筆")]]);

  renderNavigationSummaries();renderErrors();renderVisibleContent();renderSources();if(!$("view-errors").hidden&&!$("view-logs").hidden||overviewNeeds("view-logs"))loadLogs();
  renderCharts();if(!$("view-overview").hidden)renderHighlights();syncMetricSources();redrawSummaries();for(const scope of Object.keys(preferences.cardLayouts||{}))applyCardLayout(scope);
  $("updated").textContent=data.updated_at?ui("更新 ")+new Date(data.updated_at).toLocaleTimeString(locale,{hour12:false}):ui("尚未更新");$("updated").title=when(data.updated_at)+"\n"+ui("啟動 ")+when(data.started_at);$("updated").dateTime=data.updated_at||"";
  if(!settingsBusy&&data.settings){syncRetentionSettings();$("debug-mode").checked=!!data.settings.debug_mode;$("monitor-debug-panel").hidden=!data.settings.debug_mode;}
  attachTables(true);
  setSnapshotState(next.updated_at?"ready":"loading");
  if(next.updated_at&&pageMetrics.snapshot().firstData==null)requestAnimationFrame(()=>{pageMetrics.firstData(performance.now());updatePageMetrics();});
}
const errorCategories=editableLabels({conversation:"對話",mcp:"MCP",tool:"工具",codex:"Codex",monitor:"監測程式"});
const errorSources=editableLabels({codex_desktop:"Codex App",codex_core:"Codex Core",session:"對話紀錄",tool_result:"工具回傳",jev_telemetry:"Jev 紀錄",monitor:"監測程式"});
const errorReasons=editableLabels({message_submit_failed:"對話送出失敗",stream_interrupted:"回應連線中斷 / 重試",mcp_diagnostic:"MCP 診斷事件",tool_diagnostic:"工具診斷事件",codex_diagnostic:"Codex 診斷事件",process_exit:"命令回傳非零代碼",file_not_found:"找不到檔案",http_error:"HTTP 請求失敗",network_unavailable:"網路無法連線",invalid_response:"回傳格式無法辨識",response_too_large:"回傳內容過大",tool_error:"工具回報錯誤",refresh_failed:"資料整理失敗",http_response_error:"HTTP 回應錯誤",error:"對話回報錯誤",turn_failed:"對話執行失敗",turn_aborted:"對話中止"});
function errorReason(e){return errorReasons[e.reason||e.code]||labels.status[e.code]||ui("來源回報錯誤");}
function errorRows(events){return events.map(e=>{const row=node("tr");cell(row,when(e.timestamp));cell(row).append(severityTag(e.severity));cell(row).append(tag(errorCategories[e.category]||e.category));if(e.thread_id)eventThreadCell(row,e);else cell(row,"--");projectCell(row,e);cell(row,errorSources[e.source]||e.source);if(e.tool)cell(row).append(toolButton(e.server?"mcp__"+e.server+"__"+e.tool:e.tool,()=>openDetail({kind:"tool",tool:e.server?"mcp__"+e.server+"__"+e.tool:e.tool})));else cell(row,"--");cell(row).append(tag(errorReason(e),"",e.severity==="error"?"error":"warning"));cell(row).append(tag(e.code||"--"));return clickableRow(row,()=>openDetail({kind:"error",event:e}));});}
function renderErrors(){
  const errors=data.errors||{},events=errors.events||[],failed=events.filter(e=>e.severity==="error"),warnings=events.filter(e=>e.severity==="warning"),recent=failed.filter(e=>{const time=new Date(e.timestamp).getTime();return time>=Date.now()-86400000&&time<=Date.now()+60000;});
  setTabBadge("diagnostic-errors",recent.length,ui("最近 24 小時 · ")+fmt(recent.length)+ui(" 筆錯誤"));

  const health=errors.diagnostics?.health||{},names={ok:ui("正常"),missing:ui("未找到"),unsupported:ui("格式未支援"),unavailable:ui("無法讀取"),partly_unavailable:ui("部分無法讀取"),disabled:ui("未啟用"),waiting:ui("等待中")};
  $("error-scope").textContent=(errors.enabled?ui("診斷紀錄: App ")+(names[health.desktop]||ui("未知"))+" · Core "+(names[health.core]||ui("未知")):ui("對話與工具錯誤檢查已停用"))+ui(" · 保留最近 ")+fmt(errors.limit||1000)+ui(" 筆事件")+ui(" · 保存最近 24 小時錯誤摘要")+(errors.history?.health==="unavailable"?ui(" · 摘要保存失敗, 目前顯示記憶體資料"):"");
  cards("error-cards",[[ui("最近 24 小時錯誤"),fmt(recent.length),""],[ui("目前載入的錯誤"),fmt(failed.length),""],[ui("警告"),fmt(warnings.length),ui("包含連線重試與診斷警告")],[ui("涉及對話"),fmt(new Set(events.map(e=>e.thread_id).filter(Boolean)).size),ui("可點整列查看明細")]]);
  if(!panelNeeded("error-content"))return;
  replaceRows("error-rows",...errorRows(events));$("error-empty").textContent=events.length?"":ui("無");
}
const monitorEventLabels=editableLabels({started:"程式啟動",heartbeat:"程式運作中",stopped:"程式停止",restart_requested:"重新啟動服務",launcher_closed:"啟動視窗已關閉",frontend_error:"畫面執行錯誤",settings_applied:"設定已套用",recording_enabled:"Jev 紀錄已啟用",recording_disabled:"Jev 紀錄已停用",refresh_failed:"資料整理失敗",recovered:"資料整理恢復",http_response_error:"HTTP 回應錯誤"});
const logHealthLabels=editableLabels({missing_git:"尚未安裝 Git",rejected:"目錄不允許讀取",ok:"正常",ready:"就緒",enabled:"已啟用",missing:"未找到",config_missing:"尚未設定",waiting:"等待讀取",not_recorded:"尚無已記錄操作",disabled:"已停用",paused:"已暫停",memory:"記憶體保存",unsupported:"格式未支援",oversized:"超過讀取上限",unavailable:"無法存取",partly_unavailable:"部分無法存取",invalid_config:"設定無效",error:"讀取失敗"});
const logLevelLabels={error:"error",warning:"warn",warn:"warn",info:"info",debug:"debug",trace:"trace",fatal:"fatal",critical:"critical"};
function logSource(source){return errorSources[source]||source;}
function severityTag(level){const name=String(level||"unknown").toLowerCase(),kind=["error","fatal","critical"].includes(name)?"error":["warning","warn"].includes(name)?"warning":["info","debug","trace"].includes(name)?name:"unknown";return tag(logLevelLabels[name]||level||"--","log-level level-"+kind);}
function logMessage(event){return monitorEventLabels[event.kind]||(event.reason==="codex_diagnostic"&&!['error','warning'].includes(event.severity)?ui("一般診斷事件"):event.reason?errorReason(event):event.code||ui("來源事件"));}
function sourceRows(sources,registeredSources){
  const registry=Object.entries(registeredSources);
  if(registry.length){
    const rows=[],represented=new Set();
    for(const [key,registered]of registry){
      const readers=registered.readers?.length?registered.readers:[null];
      for(const reader of readers){
        const identity=reader?.source||(key==="session"?"session":key==="monitor"?"monitor":key==="telemetry:jev"?"jev_telemetry":key),observed=sources.find(source=>source.source===identity)||{},limits=registered.limits||{},source={...observed,...reader,source:identity,registryKey:key,registrySource:registered};represented.add(identity);
        source.name=reader?registered.name+" · "+(reader.name||logSource(reader.source)||reader.location||ui("讀取器")):registered.name;
        source.health=reader?.health??registered.health??observed.health;
        source.enabled=reader?.enabled??registered.enabled??observed.enabled;
        source.checked_at=reader?.checked_at??registered.checked_at??observed.checked_at;
        source.file_count=reader?.file_count??reader?.files?.length??observed.file_count??(key==="session"?limits.file_count:registered.locations?.length);
        source.read_bytes=reader?.read_bytes??observed.read_bytes??limits.read_bytes;
        source.unsupported_lines=reader?.unsupported_lines??observed.unsupported_lines??limits.unsupported_lines;
        rows.push(source);
      }
    }
    sources=[...rows,...sources.filter(source=>!represented.has(source.source))];
  }
  return sources;
}
function renderLogSources(sources){
  replaceRows("log-source-rows",...sourceRows(sources,data.sources||{}).map(source=>{const row=node("tr");cell(row,source.name||logSource(source.source));cell(row).append(tag(logHealthLabels[source.health]||source.health||ui("未知")));cell(row,when(source.checked_at));valueCell(row,source.file_count??source.files?.length);valueCell(row,source.read_bytes??source.bytes);valueCell(row,source.read_lines);valueCell(row,source.unsupported_lines);valueCell(row,source.oversized_lines);cell(row,source.error_type||"--","mono");return clickableRow(row,()=>openDetail({kind:"log-source",source}));}));
}
const sqlLabels=editableLabels({open:"連線",close:"關閉連線",read:"查詢",write:"資料寫入",schema:"結構變更",pragma:"資料庫設定",maintenance:"維護",transaction:"交易",attach:"附加資料庫",operation:"其他操作",diagnostic:"資料庫診斷"});
const sqlResults=editableLabels({returned:"工具已回傳",failed:"工具失敗",unknown:"尚無回傳",log_recorded:"來源已記錄",log_error:"來源回報錯誤"});
function sqlMethod(event){return ui(event.recognition==="mcp_call"?"工具呼叫":event.recognition==="diagnostic_log"?"SQL 診斷紀錄":"程式碼辨識");}
function sqlLocation(event){return !event.database?null:event.database===":memory:"||event.database.startsWith("file:")?event.database:fileLocation({path:event.database,workdir:event.workdir});}
function renderSQLite(){
  const sql=data.codex.sqlite||{},events=sql.events||[];
  const aggregate=sql.aggregate?.scope==="retained_database"?sql.aggregate:null;
  $("sqlite-scope").textContent=data.settings?.observations?.sqlite===false?ui("SQL 操作檢查已停用"):ui("從工具呼叫與 SQL 診斷辨識操作類型")+" · "+fmt(aggregate?.total??events.length)+ui(" 筆操作")+(aggregate?ui(" · SQLite 保存範圍統計"):"");
  cards("sqlite-cards",[[ui("SQL 操作"),fmt(events.length),ui("最近保留的操作紀錄")],[ui("資料庫"),fmt(new Set(events.map(sqlLocation).filter(Boolean)).size),ui("可確認的檔案與記憶體資料庫")],[ui("SQL 診斷紀錄"),fmt(events.filter(e=>e.recognition==="diagnostic_log").length),ui("來源實際提供的 SQL metadata")],[ui("工具失敗"),fmt(new Set(events.filter(e=>e.result==="failed").map(e=>e.thread_id+":"+e.call_id)).size),ui("整次工具呼叫的回傳狀態")]]);
  replaceRows("sqlite-rows",...sqlEventRows(events));
  $("sqlite-empty").textContent=events.length?"":ui("目前時間範圍沒有 SQL 紀錄");
  const measured=events.filter(event=>Number.isFinite(event.duration_ms));renderProjection($("sqlite-measured"),statistics(measured.map(event=>event.duration_ms)),()=>$("sqlite-measured").replaceChildren(node("h4",ui("SQL 耗時統計")),measured.length?statisticLabels(statistics(measured.map(event=>event.duration_ms)),"ms",ui("僅統計來源有提供耗時的 SQL 紀錄")):node("p","--","muted")));
}
const sourceScopes=editableLabels({loaded_project_roots_and_codex_managed_worktrees:"唯讀檢查已載入專案與 Codex 管理目錄的 Git 工作樹",retained_activity_metadata:"SQL, 網路與 MCP 活動摘要保存至 SQLite, 預設 90 天, 設定 0 時不自動刪除. 筆數與容量上限只限制記憶體工作集合",
  recent_tail_and_incremental_metadata:"依讀取預算分批讀取各 session, 後續差異讀取新增紀錄. 工作起訖與錯誤依預算回補, 表格使用有界工作集合, 活動歷史另存 SQLite",
  titles_classification_and_local_thread_metadata:"從實際可讀取的 catalog, session index 與 app state 補充對話名稱, 專案, 模型與執行設定. 下方列出各檔案的讀取結果與選取欄位",
  recent_metadata_and_24h_error_backfill:"差異讀取診斷檔案與資料庫, 選取 Log, 錯誤與 SQL 操作的 metadata. 各讀取器的預算, 已讀取數量與回補進度分別列出, SQL 文字在點開明細時讀取",
  completed_operations_in_local_database:"已記錄的完成操作, 摘要依目前時間範圍計算",
  runtime_samples_and_bounded_event_metadata:"收集此監測程式的效能樣本與執行事件. 效能樣本存於有界記憶體工作集合, 程式 journal 依容量輪替, 錯誤摘要另存 SQLite, 預設 90 天, 0 表示不自動刪除",
  confirmed_lifecycle_and_skill_checkpoints:"保存已確認的工作起訖與技能讀取識別資料, 依穩定識別碼去重. Skills 活動預設保存 90 天, 0 表示不自動刪除, 最新 lifecycle checkpoint 屬來源恢復狀態, 工作集合上限不刪除 SQLite 歷史",
  configured_sources_and_purposes:"從目前 MCP 設定取得啟用的來源名稱與用途, 再合併已取得的呼叫來源. 只選取顯示需要的欄位, 不顯示啟動參數與憑證",
  reported_telemetry:"來源已載入的檢查資料. 下方列出可取得的欄位, 讀取結果與上限"
});
const sourceLimitLabels=editableLabels({root_limit:"工作樹根目錄上限",item_limit:"工作樹筆數上限",cache_seconds:"快取間隔 (秒)",queries:"Git 查詢次數",failed_queries:"Git 查詢失敗",limited:"已達讀取上限",managed_directories:"Codex 管理目錄數",retention_days:"保留天數",sql_limit:"SQL 紀錄上限",web_limit:"網路紀錄上限",mcp_limit:"MCP 紀錄上限",sql_records:"SQL 保留筆數",web_records:"網路保留筆數",mcp_records:"MCP 保留筆數",file_limit:"追蹤檔案上限",sql_event_limit:"SQL 明細上限",git_event_limit:"Git 明細上限",check_event_limit:"驗證明細上限",file_event_limit:"檔案明細上限",skill_event_limit:"技能明細上限",tool_limit:"每個 MCP 的工具摘要上限",file_count:"已追蹤檔案",read_limit:"每次讀取上限",tail_bytes:"首次尾端讀取 (bytes)",scan_seconds:"檔案盤點間隔 (秒)",call_limit:"工具紀錄上限",buffer_limit:"片段暫存上限 (bytes)",history_pending_files:"待回補檔案",listed_file_limit:"列出來源檔案上限",read_bytes:"累計讀取量 (bytes)",unsupported_lines:"無法解析的紀錄 (行)",retained:"保留紀錄",skills:"技能紀錄",entry_limit:"Checkpoint 紀錄上限",skill_limit:"技能紀錄上限",byte_limit:"保存上限 (bytes)",row_limit:"讀取列數上限",rows_read:"已讀取列數",selected_threads:"查詢對話數",matched_threads:"符合的對話數",event_limit:"事件上限",configured_sources:"設定的來源數",loaded_sources:"已載入來源數",loaded_records:"已載入明細",series_points:"趨勢資料點",record_limit:"明細讀取上限",series_limit:"趨勢資料點上限",history_limit:"效能樣本上限",retained_samples:"保留效能樣本",retained_events:"保留執行事件",error_history_limit:"錯誤摘要上限",error_history_byte_limit:"錯誤摘要容量 (bytes)",history_hours:"錯誤回補範圍 (小時)",backfill_pending:"待回補資料",read_lines:"已讀取 (行)",parsed_lines:"已辨識 (行)",oversized_lines:"超過長度上限 (行)"});
function sourceMetrics(values){return Object.entries(values||{}).filter(([,value])=>value!=null&&["number","boolean"].includes(typeof value)).map(([key,value])=>[sourceLimitLabels[key]||metricLabel(key),typeof value==="boolean"?ui(value?"是":"否"):fmt(value)+(key==="read_limit"?" "+(values.read_unit||"bytes"):"")]);}
function sourceFeature(tab){const id=tab.id.slice(5),key=activePage(id);return id==="codex"?(conversationSource==="dots"?"dots":"codex"):id==="errors"?diagnosticSource:id==="projects"?(projectSource==="project-list"?"codex":projectSource):key==="tool-activity"?"tools":key;}
const sourceWindowLabels=editableLabels({"1h":"最近 1 小時","24h":"最近 24 小時","7d":"最近 7 天",all:"全部本機紀錄"});
const sourceReaderNames=editableLabels({"Checkpoint load":"Checkpoint 載入","Checkpoint save":"Checkpoint 保存"});
function sourceReader(reader,group=node("section",null,"source-reader")){
  if(!group.childElementCount)group.append(node("h4"),metadataList([]),node("div",null,"source-fields"),node("div",null,"source-reader-children"));
  const head=group.querySelector(":scope>h4"),name=sourceReaderNames[reader.name]||reader.name||logSource(reader.source)||reader.source;renderProjection(head,[name,reader.health],()=>{head.replaceChildren(document.createTextNode(name));if(reader.health)head.append(document.createTextNode(" "),tag(logHealthLabels[reader.health]||reader.health));});
  metadataList(sourceMetrics(reader),group.querySelector(":scope>.metadata-grid"));const fields=group.querySelector(":scope>.source-fields");fields.hidden=!reader.fields?.length;renderProjection(fields,reader.fields,()=>fields.replaceChildren(...(reader.fields||[]).map(field=>tag(field))));
  const queries=group.querySelector(".source-reader-children");WorkbenchUI.reconcileChildren(queries,(reader.queries||[]).map((query,index)=>sourceReader(query,queries.children[index])),{motion:false});
  return group;
}
function sourceDetails(key,source,item=node("details")){
  if(!item.childElementCount){item.dataset.source=key;item.append(node("summary"),node("p",null,"source-description"),metadataList([]));for(const name of ["locations","observations","fields"]){const group=node("div",null,"source-"+name);group.append(node("h4"),node("div",null,"source-field-content"));item.append(group);}item.append(node("div",null,"source-reader-list"));}
  const summary=item.querySelector(":scope>summary");renderProjection(summary,[source.name,source.health],()=>{summary.replaceChildren(document.createTextNode(source.name));if(source.health)summary.append(tag(logHealthLabels[source.health]||source.health));});updateText(item.querySelector(".source-description"),sourceScopes[source.scope]||source.scope||"--");
  const modes=editableLabels({read_only:"唯讀",bounded_metadata_cache:"循環保存"});metadataList([[ui("讀取方式"),modes[source.mode]||source.mode],...(source.display_window?[[ui("顯示時間範圍"),sourceWindowLabels[source.display_window]||source.display_window]]:[]),...(source.window?[[ui("來源保留範圍"),sourceWindowLabels[source.window]||source.window]]:[]),...sourceMetrics(source.limits)],item.querySelector(":scope>.metadata-grid"));
  for(const [name,label]of [["locations","來源位置"],["observations","檢查項目"],["fields","選取欄位"]]){const group=item.querySelector(":scope>.source-"+name),values=source[name]||[];group.hidden=!values.length;updateProjectionHeading(group,ui(label));const fields=group.querySelector(".source-field-content");renderProjection(fields,values,()=>fields.replaceChildren(...values.map(value=>name==="locations"?node("p",value,"mono source-location"):tag(name==="observations"?observationLabels[value]||metricLabel(value):value))));}
  const readers=item.querySelector(".source-reader-list");WorkbenchUI.reconcileChildren(readers,(source.readers||[]).map((reader,index)=>sourceReader(reader,readers.children[index])),{motion:false});
  return item;
}
function renderSources(){
  for(const footer of document.querySelectorAll("main .source-reference[data-source-tab]")){const tab=$("view-"+footer.dataset.sourceTab);if(tab&&footer.parentElement!==tab){const old=footer.parentElement;tab.append(footer);if(old.matches(".panels")&&!old.childElementCount)old.remove();}}
  for(const tab of document.querySelectorAll('main>section[role="tabpanel"]')){
    const id=tab.id.slice(5),feature=sourceFeature(tab),sources=Object.entries(data.sources||{}).filter(([key,source])=>(id==="overview"||source.features?.includes(feature))&&(id!=="mcp"||mcpSource==="all"||!key.startsWith("telemetry:")||key==="telemetry:"+mcpSource));let footer=tab.querySelector(":scope>.source-reference");
    if(!footer){footer=node("details",null,"panel source-reference");footer.dataset.sourceTab=id;footer.open=preferences.sectionCollapsed?.["source:"+id]===false;tab.append(footer);footer.addEventListener("toggle",event=>{if(event.target!==footer)return;preferences.sectionCollapsed={...preferences.sectionCollapsed,["source:"+id]:!footer.open};if(footer.open)populateSourceReference(footer);saveView();});}
    footer.dataset.fullWidth="true";for(const extra of tab.querySelectorAll(":scope>.source-reference"))if(extra!==footer)extra.remove();footer.sourceItems=sources;let summary=footer.querySelector(":scope>summary");if(!summary){summary=node("summary");const meta=node("span",null,"source-summary-meta");meta.append(node("span"),node("time"),node("span",null,"source-count"));summary.append(node("span"),meta);footer.prepend(summary);}updateText(summary.firstElementChild,ui("資料來源與讀取範圍"));const meta=summary.querySelector(".source-summary-meta"),updated=meta.querySelector("time");updateText(meta.firstElementChild,ui("最近更新時間")+": ");updateText(updated,when(data.updated_at));if(data.updated_at)updated.dateTime=data.updated_at;else updated.removeAttribute("datetime");updateText(meta.querySelector(".source-count"),fmt(sources.length)+ui(" 個來源"));
    if(footer.open&&!tab.hidden)populateSourceReference(footer);
  }
}
function populateSourceReference(footer){
  let content=footer.querySelector(":scope>.source-reference-content");if(!content){content=node("div",null,"source-reference-content");content.append(node("p",null,"source-description"),node("div",null,"source-read-grid"));footer.append(content);}updateText(content.querySelector(":scope>.source-description"),ui("下方列出此頁讀取器的實際設定與載入結果. 列表與操作統計依來源紀錄範圍篩選, 圖表與表格條件可再縮小範圍. 未知時間紀錄只在全部範圍顯示"));
  const grid=content.querySelector(".source-read-grid"),previous=new Map([...grid.children].map(item=>[item.dataset.source,item]));WorkbenchUI.reconcileChildren(grid,footer.sourceItems.map(([key,source])=>sourceDetails(key,source,previous.get(key))),{motion:false});
}

const modelApiKinds={request:"模型呼叫",connection:"連線事件",retry:"重試事件"},modelApiStatuses={unknown:"未知",sent:"已送出",returned:"已回傳",failed:"失敗",retrying:"重試中",connecting:"連線中",connected:"已連線"};
function renderModelApi(){
  const api=data.model_api||{},events=api.events||[];
  const apiTable=tableViews.get("model-api-rows");if(apiTable){apiTable.title=ui("模型 API 紀錄");const summary=apiTable.table.closest(".table-disclosure")?.querySelector(":scope>summary");if(summary?.firstChild?.nodeType===Node.TEXT_NODE)summary.firstChild.textContent=apiTable.title;}
  cards("model-api-cards",[[ui("呼叫紀錄"),fmt(api.requests),ui("已觀察的 HTTP 請求或 WebSocket 送出紀錄")],[ui("失敗呼叫"),fmt(api.failed_requests),ui("來源明確回報失敗的呼叫")],[ui("連線事件"),fmt(api.connections),ui("連線建立與結果事件, 不計入呼叫數")],[ui("重試事件"),fmt(api.retry_events),ui("來源回報的串流重試事件")]]);
  replaceRows("model-api-rows",...events.map(event=>{const row=node("tr");cell(row,when(event.timestamp));cell(row,ui(modelApiKinds[event.event_kind]||"未知"));cell(row,ui(modelApiStatuses[event.status]||"未知"));cell(row,event.model||"--","mono");if(event.thread_id)eventThreadCell(row,event);else cell(row,"--");cell(row,event.transport||"--","mono");valueCell(row,event.http_status);valueCell(row,event.duration_ms);valueCell(row,event.input_tokens);valueCell(row,event.output_tokens);cell(row,event.request_id||"--","mono");return clickableRow(row,()=>openDetail({kind:"model-api",event}));}));
  $("model-api-message").textContent=ui(api.enabled===false?"模型 API 監測已停用":events.length?"呼叫、連線與重試事件分開列出":"尚無模型 API 紀錄");
}
function renderLogSummary(){
  const logs=data.logs||{},sources=logData?.sources||logs.sources||[],problems=sources.filter(source=>["missing","config_missing","unsupported","unavailable","partly_unavailable","invalid_config","error"].includes(source.health));

  $("log-scope").textContent=logs.enabled===false?ui("Log 檢查已停用"):ui("來源 Log 與最近 24 小時錯誤回補");
  if(logs.enabled===false){logData=null;replaceRows("log-rows");$("log-message").textContent=ui("Log 檢查已停用");renderLogSources(logs.sources||[]);}else renderProjection($("log-source-rows"),[sources,data.sources],()=>renderLogSources(sources));
}
async function loadLogs(){
  if(logData&&renderedLogs===logData&&renderedLogLocale===locale&&!$("view-logs").hidden)return;
  if(logBusy){logQueued=true;return;}logBusy=true;
  for(const panel of $("view-logs").querySelectorAll(".panel"))setPanelDataState(panel,logData?"refreshing":"loading");
  if(!logData)$("log-message").textContent=ui("正在讀取 Log 紀錄");
  try{
    if(!logData)await refresh();if(!logData)throw new Error();
    if(!data)return;if($("view-logs").hidden){if(overviewNeeds("view-logs"))renderCharts();return;}
    renderLogSummary();
    replaceRows("log-rows",...(logData?.entries||[]).map(event=>{const row=node("tr");cell(row,when(event.timestamp));cell(row).append(severityTag(event.severity));cell(row,logSource(event.source));cell(row,event.module||"--","mono");cell(row,logMessage(event));cell(row,event.code||"--","mono");if(event.thread_id)eventThreadCell(row,event);else cell(row,"--");projectCell(row,event);cell(row,event.method||event.tool||"--","mono");cell(row,event.error_type||"--","mono");cell(row,event.file||"--","mono");valueCell(row,event.record_id);return clickableRow(row,()=>openDetail({kind:"log",event}));}));
    $("log-message").textContent=logData?.entries?.length?ui("保留最近 ")+fmt(logData.entries.length)+ui(" 筆. 紀錄明細依來源可取得的欄位顯示"):ui(logData?.enabled===false?"Log 檢查已停用":"無");renderedLogs=logData;renderedLogLocale=locale;renderCharts();attachTables(false,$("view-logs"));for(const panel of $("view-logs").querySelectorAll(".panel")){const waiting=[...chartJobs.keys()].some(id=>panel.contains($(id))||panel.id===id+"-statistics");setPanelDataState(panel,waiting?panelDataState(panel).loaded?"refreshing":"loading":"ready");}
  }catch{$("log-message").textContent=ui(logData?"Log 讀取失敗, 顯示上次取得的紀錄. 將自動重試":"Log 讀取失敗, 將自動重試");for(const panel of $("view-logs").querySelectorAll(".panel"))setPanelDataState(panel,"error",ui("Log 讀取失敗, 請重試"));}finally{logBusy=false;if(logQueued){logQueued=false;if(!$("view-logs").hidden||overviewNeeds("view-logs"))loadLogs();}}
}
function storageSize(value){return Number.isFinite(value)?fmt(Math.round(value/1024**2*100)/100)+" MiB":"--";}
function monitorUsageRows(m){const usage=m.process_usage||{};return [[ui("LAM 記憶體用量"),storageSize(usage.rss_bytes),ui("LAM 後端目前駐留在實體記憶體的用量")],[ui("LAM 記憶體峰值"),storageSize(usage.peak_rss_bytes)],[ui("保存資料大小"),storageSize(usage.disk_bytes),ui("LAM 歷史資料庫、日誌與診斷記錄檔的總大小")],[ui("保存檔案數"),fmt(usage.storage_files)],["PID",fmt(usage.pid??m.pid)]];}
function monitorServiceRows(m){return [["PID",fmt(m.process_usage?.pid??m.pid)],[ui("啟用的檢查項目"),fmt(Object.values(data.settings?.observations||{}).filter(Boolean).length)],[ui("HTTP 請求"),fmt(m.requests||0)],[ui("HTTP 錯誤回應"),fmt(m.http_errors||0)],[ui("上次整理錯誤"),m.last_error_at?when(m.last_error_at):ui("無")],[ui("目前錯誤類型"),m.error_type||ui("無")],...monitorUsageRows(m).slice(0,4)];}
function memorySize(value){return Number.isFinite(value)?fmt(Math.round(value/1024**3*100)/100)+" GiB":"--";}
function usageMeter(percent,label){
  if(!Number.isFinite(percent)||percent<0)return "--";percent=Math.min(100,percent);const meter=node("div",null,"memory-meter"),bar=node("progress"),text=label+" ("+fmt(percent)+"%)";meter.dataset.level=percent>=85?"low":"normal";bar.max=100;bar.value=percent;bar.setAttribute("aria-label",label);bar.setAttribute("aria-valuetext",text);meter.append(node("span",text),bar);return meter;
}
let browserDetails=null,browserVersionRequested=false;
function browserEnvironment(){
  if(!browserVersionRequested&&navigator.userAgentData?.getHighEntropyValues){browserVersionRequested=true;Promise.resolve().then(()=>navigator.userAgentData.getHighEntropyValues(["fullVersionList","architecture","bitness","platformVersion"])).then(value=>{browserDetails=value;if(!$('view-monitor').hidden)renderMonitor();}).catch(()=>{});}
  const agent=navigator.userAgent||"",brands=navigator.userAgentData?.brands||[],brand=["Microsoft Edge","Google Chrome","Opera","Brave","Chromium"].map(name=>brands.find(item=>item.brand===name)).find(Boolean),match=["Edg","OPR","Firefox","Chrome","Version"].map(token=>agent.match(new RegExp("("+token+")/([\\d.]+)"))).find(Boolean),names={Edg:"Microsoft Edge",OPR:"Opera",Firefox:"Firefox",Chrome:"Google Chrome",Version:"Safari"};
  const versions=Array.isArray(browserDetails?.fullVersionList)?browserDetails.fullVersionList:[];
  return {browser:brand?.brand??(match?names[match[1]]:null),version:versions.find(item=>item.brand===brand?.brand)?.version??match?.[2]??brand?.version??null,chromium:versions.find(item=>item.brand==="Chromium")?.version??agent.match(/Chrome\/([\d.]+)/)?.[1]??null,platform:browserDetails?.platform??navigator.userAgentData?.platform??navigator.platform??null,platformVersion:browserDetails?.platformVersion,architecture:browserDetails?.architecture,bitness:browserDetails?.bitness,language:navigator.language||null,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||null};
}
function recordedValues(versions,label=ui("其他項目"),heading=label){if(!versions.length)return "--";const list=node("div",null,"version-list");for(const version of versions.slice(0,5))list.append(node("div",version,"mono"));if(versions.length>5)list.append(button(label+" ("+fmt(versions.length-5)+")",()=>openDetail({kind:"recorded-values",heading,values:versions}),"link"));return list;}
function collectionPhase(phase){if(phase==="idle"){const state=data?.codex?.read_state,values=[state?.history_pending_bytes,state?.error_pending_bytes,state?.initial_pending_files];return ui(values.some(value=>Number.isFinite(value)&&value>0)?"等待下一輪回補":values.every(Number.isFinite)?"監測來源變更":"等待來源更新");}return ui(({waiting:"等待整理",sessions:"對話紀錄",projections:"統計投影",worktrees:"工作樹",account:"帳戶資料",diagnostics:"診斷紀錄",history:"歷史回補",mcp:"MCP 來源",jev:"Jev 紀錄",hardware:"硬體資訊",complete:"完成整理",idle:"等待更新",stopped:"已停止",error:"整理失敗"})[phase]||"等待整理");}
function debugKind(kind){return ui(({enabled:"已啟用",disabled:"已停用",collection:"資料整理",stream_open:"串流連線",stream_frame:"快照推送",stream_close:"串流關閉",stream_error:"串流錯誤",heartbeat:"連線心跳"})[kind]||kind);}
function renderMonitorDebug(){
  const value=data.monitor?.debug||{},records=value.records||[],latest=records[0],control=$("debug-mode");
  if(!settingsBusy)control.checked=!!data.settings?.debug_mode;
  $("monitor-debug-panel").hidden=!data.settings?.debug_mode;
  if(!data.settings?.debug_mode)return;
  setMetadata($("monitor-debug-data"),[[ui("檔案位置"),value.path||ui("未寫入檔案")],[ui("記錄狀態"),ui(value.health==="unavailable"?"寫入失敗":value.enabled?"記錄中":"已停用"),value.error_type||""],[ui("SSE 連線數"),fmt(value.active_streams)],[ui("記錄檔容量"),fmt(value.bytes)+" B / "+(Number.isFinite(value.byte_limit)?measure(value.byte_limit,"bytes"):"--")],[ui("最近記錄"),when(latest?.timestamp)],[ui("程序記憶體"),Number.isFinite(latest?.rss_bytes)?measure(latest.rss_bytes,"bytes"):"--"],[ui("程序累計 CPU (ms)"),fmt(latest?.process_cpu_ms)]]);
  replaceRows("debug-rows",...records.map(record=>{const row=node("tr");cell(row,when(record.timestamp));cell(row,debugKind(record.kind));valueCell(row,record.refresh_ms??(record.serialization_ms!=null?record.serialization_ms+(record.write_ms||0):null));for(const key of ["cpu_ms","process_cpu_ms","rss_bytes","read_bytes","transfer_bytes"])valueCell(row,record[key]);return clickableRow(row,()=>openDetail({kind:"performance",record}));}));
  $("debug-empty").textContent=records.length?ui("點開紀錄可查看階段耗時與緩衝區資訊"):ui("開啟 Debug 模式後開始記錄");
}
$("debug-mode").addEventListener("change",async event=>{const control=event.target,enabled=control.checked;control.disabled=true;try{await changeSettings({debug_mode:enabled});}catch{control.checked=!enabled;}finally{control.disabled=false;}});
function renderMonitor(){
  renderMonitorDebug();
  renderPublicApiInformation();
  const m=data.monitor||{},c=data.codex;
  cards("monitor-cards",[[ui("整理狀態"),ui(m.health==="error"?"整理失敗":m.health==="ok"?"正常":"啟動中"),ui("累計錯誤 ")+fmt(m.errors||0)+ui(" 次")],[ui("執行時間"),fmt(Math.floor((m.uptime_seconds||0)/60))+ui(" 分鐘"),ui("已整理 ")+fmt(m.refreshes||0)+ui(" 次")],[ui("本輪整理耗時"),fmt(m.refresh_ms)+" ms",ui("CPU 時間 ")+fmt(m.cpu_ms)+" ms"],[ui("保留工具紀錄"),fmt(m.retained_calls||0),ui("上限 ")+fmt(m.call_limit)+ui(" 筆")]]);
  const threads=c.threads||[],values=read=>[...new Set(threads.map(read).filter(Boolean))],cliVersions=values(thread=>thread.execution?.cli_version);
  const browser=browserEnvironment();
  setMetadata($("monitor-runtime"),[[ui("LAM 版本"),m.version||ui("未知")],[ui("Python 版本"),m.python||ui("未知")],[ui("Python 實作"),m.python_implementation],...pagePerformanceRows()]);updatePageMetrics();
  setMetadata($("monitor-browser"),[[ui("瀏覽器"),browser.browser],[ui("瀏覽器版本"),browser.version,ui("目前頁面的瀏覽器或 WebView 回報的名稱與版本")],[ui("Chromium 版本"),browser.chromium],[ui("平台"),browser.platform],[ui("平台版本"),browser.platformVersion,ui("瀏覽器回報的平台版本代號")],[ui("執行架構"),[browser.architecture,browser.bitness?browser.bitness+ui(" 位元"):null].filter(Boolean).join(" · ")],[ui("瀏覽器語言"),browser.language],[ui("時區"),browser.timeZone]]);
  const versionTags=node("div",null,"version-list wb-tag-group");for(const version of cliVersions.slice(0,3))versionTags.append(WorkbenchUI.tag(version,"neutral"));if(cliVersions.length>3)versionTags.append(button(ui("其他版本")+" ("+fmt(cliVersions.length-3)+")",()=>openDetail({kind:"recorded-values",heading:ui("Codex 版本"),values:cliVersions.slice(3)}),"link"));setMetadata($("monitor-codex"),[[ui("Codex 版本"),cliVersions.length?versionTags:"--",ui("已載入對話紀錄中使用過的 Codex CLI 版本")],[ui("執行程式"),recordedValues(values(thread=>thread.execution?.originator),ui("其他項目"),ui("執行程式"))]]);
  setMetadata($("monitor-system"),[[ui("系統"),m.platform||ui("未知")],[ui("系統版本"),m.system_release],[ui("系統組建"),m.system_version],[ui("執行架構"),m.process_bits?fmt(m.process_bits)+ui(" 位元"):null]]);
  setMetadata($("monitor-hardware"),[[ui("處理器"),m.processor],[ui("處理器架構"),m.architecture||ui("未知")],[ui("可用邏輯核心"),fmt(m.logical_cpus)],[ui("實體記憶體"),memorySize(m.physical_memory_bytes),ui("作業系統可使用的實體記憶體總量, 以 GiB 顯示")]]);
  const updated=$("monitor-device-updated");updated.hidden=!m.process_usage?.checked_at;updated.textContent=ui("取樣時間")+": "+when(m.process_usage?.checked_at);if(m.process_usage?.checked_at)updated.dateTime=m.process_usage.checked_at;else updated.removeAttribute("datetime");
  const gpus=m.gpus?.length?m.gpus:[{}],environment=$("monitor-environment");
  for(const panel of environment.querySelectorAll(".monitor-gpu-panel"))if(Number(panel.dataset.gpuIndex)>=gpus.length)panel.remove();
  for(const [index,gpu]of gpus.entries()){
    let panel=$("monitor-gpu-panel-"+index);
    if(!panel){panel=node("section",null,"panel monitor-gpu-panel");panel.id="monitor-gpu-panel-"+index;panel.dataset.cardKey="monitor-gpu-"+index;panel.dataset.gpuIndex=index;const body=node("div");body.id="monitor-gpu-data-"+index;panel.append(node("h3"),body);const previous=$("monitor-gpu-panel-"+(index-1));if(previous)previous.after(panel);else environment.insertBefore(panel,$("monitor-storage").closest(".panel"));}
    updateText(panel.querySelector("h3"),ui("GPU")+(gpus.length>1?" "+fmt(index+1):""));
    setMetadata($("monitor-gpu-data-"+index),[[ui("GPU 型號"),gpu.name||"--",ui("依平台與驅動提供的本機資料顯示, 無法取得時顯示 --")],[ui("GPU 專用記憶體"),Number.isFinite(gpu.dedicated_memory_bytes)&&gpu.dedicated_memory_bytes<1024**3?fmt(Math.round(gpu.dedicated_memory_bytes/1024**2))+" MiB":memorySize(gpu.dedicated_memory_bytes),ui("GPU 專用視訊記憶體容量")],[ui("GPU 共享記憶體上限"),memorySize(gpu.shared_memory_bytes),ui("GPU 可使用的系統共享記憶體容量上限")],[ui("GPU 驅動版本"),gpu.driver_version||"--",ui("啟動時取得的驅動版本, 部分平台不提供獨立版本, 更新驅動後需重新啟動 LAM")],...(gpu.memory_type==="unified"?[[ui("GPU 記憶體架構"),ui("統一記憶體"),ui("CPU 與 GPU 共用實體記憶體")]]:[])]);
  }
  setMetadata($("monitor-service"),monitorServiceRows(m));
  setMetadata($("monitor-storage"),[
    [ui("目前整理階段"),collectionPhase(m.collection?.phase)],
    [ui("檔案位置"),m.log_path||ui("未寫入檔案")],
    [ui("最長階段 CPU 時間"),measure(m.max_phase_cpu_ms,"ms")],
    [ui("工作狀態待回補 (bytes)"),fmt(c.read_state?.history_pending_bytes)],
    [ui("錯誤待回補 (bytes)"),fmt(c.read_state?.error_pending_bytes)],
    [ui("尚待首次讀取的檔案"),fmt(c.read_state?.initial_pending_files)],
    [ui("追蹤 session 檔案"),fmt(c.files||0)+" / "+fmt(m.file_limit),ui("目前追蹤的 session 檔案數 / 程式上限. 一個對話可能有多個檔案, 所以不等於對話數")],
    [ui("保留效能樣本"),fmt(m.history?.length||0)+" / "+fmt(m.history_limit),ui("每次資料整理完成會保存一筆耗時, CPU 與讀取量, 供效能圖表使用. 顯示目前筆數 / 上限, 超過上限移除最舊樣本, 重啟後清空")],
    [ui("保留狀態事件"),fmt(m.events?.length||0)+" / "+fmt(m.event_limit),ui("程式啟動, 設定變更, 整理錯誤與恢復等事件的目前筆數 / 上限. 保存在記憶體, 超過上限移除最舊事件, 重啟後清空")],
    [ui("待完成的紀錄片段 (bytes)"),fmt(m.buffer_bytes),ui("session 最後一行尚未寫完時, 暫存等待下次讀取的內容大小")],
    [ui("片段保留上限 (bytes)"),fmt(m.buffer_limit),ui("所有 session 未完成行的暫存總上限. 超過時移除片段, 避免記憶體持續增加")],
    [ui("累計移除的舊工具紀錄"),fmt(m.trimmed_calls||0),ui("工具紀錄超過每個 session 或整體保留上限時, 移除舊資料的累計筆數. 重新建立 Codex 檢查後重新累積")],
    [ui("累計 session 讀取量 (bytes)"),fmt(c.bytes_read),ui("目前 Codex 檢查累計讀取的 session 位元組數, 包含初次尾端, 增量與狀態回查. 重新建立 Codex 檢查後重新累積")],
    [ui("損壞紀錄 (行)"),fmt(c.malformed_lines),ui("讀到無法解析為 JSON 的完整行數. 未寫完的最後一行會先暫存等待, 不直接算成損壞")],
    [ui("上次資料大小 (bytes)"),fmt(m.snapshot_bytes),ui("最近一次資料回應的 JSON 大小, 尚未壓縮")],
    [ui("上次傳輸大小 (bytes)"),fmt(m.transfer_bytes),ui("最近一次資料回應或 SSE 快照事件的內容大小, 不包含 HTTP header 與 Debug 事件")]
  ]);
  $("monitor-retention").textContent="";$("monitor-retention").hidden=true;
  const names=monitorEventLabels;
  replaceRows("monitor-event-rows",...(m.events||[]).map(event=>{const row=node("tr");cell(row,when(event.timestamp));cell(row,names[event.kind]||event.kind);cell(row,event.error_type||"--","mono");return row;}));
}
function renderConnectionStatus(stale=connectionLost){
  const current=displayPaused&&pausedSnapshot?.value.snapshot||data,value=current?.codex?.connection||{},names={response:"已連線",error:"連線錯誤",paused:"檢查停用",idle:"閒置",unknown:"待確認"},status=$("codex-live"),state=stale?"unknown":current?.settings?.observations?.codex===false?"paused":Date.now()-Date.parse(value.observed_at)>(value.recent_seconds||300)*1000?"unknown":value.state||"unknown";
  const source=current?.codex||{},fallback=source.health==="missing"?"未找到來源":source.health==="unavailable"||source.health==="partly_unavailable"?"來源讀取異常":source.health==="ok"?(source.files>0||source.threads?.length?"來源可讀取":"等待活動"):"待確認";status.textContent=ui(stale?"資料未更新":state==="unknown"?fallback:names[state]||fallback);$("codex-connection").dataset.state=state;$("lam-connection").dataset.state=stale||current?.activity?.watch_health==="unavailable"||current?.monitor?.health==="error"?"error":"response";
  connectionDeadline=!stale&&["response","error"].includes(state)&&Number.isFinite(Date.parse(value.observed_at))?Date.parse(value.observed_at)+(value.recent_seconds||300)*1000:null;scheduleChrome();
  const evidence={model_usage:"模型用量回報",connection_error:"連線錯誤紀錄"},parts=[ui("最近 5 分鐘有模型用量更新時顯示已連線"),ui("最後回應")+": "+when(value.last_response_at),ui("狀態依據時間")+": "+when(value.observed_at)];if(value.evidence)parts.push(ui("依據")+": "+ui(evidence[value.evidence]||value.evidence));bindHelp($("codex-connection"),parts.join(". "));
}
const highlightDescriptions={tools:"查看已載入紀錄中的工具呼叫次數與工具種類",git:"查看目前來源範圍內的 Git 操作與所屬對話",skills:"查看技能文件讀取次數與關聯對話",checks:"查看 test, build, lint 與型別檢查操作",files:"查看目前來源範圍內的檔案讀寫與修改紀錄",web:"查看網路工具操作與參考網址",errors:"查看來源範圍內的錯誤與警告紀錄",logs:"查看來源 Log 的執行紀錄與讀取狀態",sqlite:"查看已辨識的 SQL 操作與診斷紀錄"};
function renderHighlights(){
  const c=data.codex,m=data.mcp||{events:[],categories:{}};
  const items=[[ui("工具"),"tools",fmt(data.initial_sections?null:c.observed_tool_calls??0)+ui(" 次呼叫"),fmt(Object.keys(c.tools||{}).length)+ui(" 種工具")],[ui("Git 操作"),"git",fmt(c.git?.total||0)+ui(" 筆"),Object.entries(c.git?.operations||{}).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([key,n])=>key+" "+n).join(" · ")],[ui("技能"),"skills",fmt(Object.keys(c.skills?.counts||{}).length)+ui(" 個技能"),fmt(c.skills?.events?.length||0)+ui(" 筆讀取紀錄")],[ui("驗證"),"checks",fmt(c.checks?.length||0)+ui(" 筆"),ui("test / build / lint")],[ui("檔案"),"files",fmt(c.file_activity?.total||0)+ui(" 筆"),ui("讀取 ")+fmt(c.file_activity?.operations?.read||0)+ui(" 次")],[ui("網路"),"web",fmt(m.events.filter(e=>e.server==="web").length)+ui(" 筆"),ui("參考網址 ")+fmt(new Set(references(m.events).map(e=>e.url)).size)+ui(" 個")]];
  items.push([ui("錯誤紀錄"),"errors",fmt(data.errors?.severities?.error||0)+ui(" 筆錯誤"),fmt(data.errors?.severities?.warning||0)+ui(" 筆警告")]);
  items.push([ui("Log 紀錄"),"logs",fmt(data.logs?.retained||0)+ui(" 筆事件"),ui("來源健康狀態與執行紀錄")]);
  items.push([ui("SQL / SQLite"),"sqlite",fmt(c.sqlite?.total||0)+ui(" 筆操作"),ui("工具紀錄與 SQL 診斷")]);

  for(const source of data.mcp?.servers||[]){if(!source.enabled||source.server==="web")continue;const latest=m.events.filter(event=>event.server===source.server).sort((a,b)=>(b.completed_at||b.timestamp||"").localeCompare(a.completed_at||a.timestamp||""))[0],report=data.mcp.telemetry?.[source.server],info=report?telemetryFields(report.summary).slice(0,3).map(([key,value])=>metricLabel(key)+": "+telemetryValue(value)).join(" · "):latest?mcpBrief(latest):source.description||ui(data.mcp.categories[source.category]||"MCP 工具");items.push([source.server,"mcp",fmt(source.calls)+ui(" 次呼叫 · ")+fmt(source.recognized)+ui(" 處 exec 辨識"),info,source.server]);}
  const highlightOrder=["usage","files","sqlite","git","checks","skills","tools","web","mcp","errors","logs"],usage=c.usage,known=(c.threads||[]).map(thread=>thread.tokens?.total_tokens).filter(Number.isFinite);items.unshift([ui("用量與額度"),"usage",known.length?fmt(known.reduce((sum,value)=>sum+value,0))+" tokens":"--",usage?.plan_type||"--"]);items.sort((a,b)=>highlightOrder.indexOf(a[1])-highlightOrder.indexOf(b[1]));
  const root=$("overview-highlights"),previous=new Map([...root.querySelectorAll(".highlight-card")].map(item=>[item.dataset.tabOrder,item]));WorkbenchUI.reconcileChildren(root,items.map(([name,tab,value,info,category])=>{const key=category?"mcp:"+category:tab;let el=previous.get(key);if(!el){el=button(null,()=>{if(category&&tab==="mcp"){openDetail({kind:"mcp-source",server:category});return;}if(tab==="jev"){openDetail({kind:"mcp-source",server:"jev"});return;}navigateToTab(tab);},"highlight-card tab-order-row wb-action-card",{wrap:true});el.dataset.tabOrder=key;el.append(node("h3"),node("div",null,"highlight-value"),node("p",null,"muted"));}updateText(el.querySelector("h3"),name);updateText(el.querySelector(".highlight-value"),value);updateText(el.querySelector("p"),info);bindHelp(el,[ui(highlightDescriptions[tab]||"查看來源的活動統計與操作明細"),value,info].filter(Boolean).join(". "));return el;}),{motion:false});arrangeHighlights();applyCardLayout("highlights");
}
function updateText(target,value){const text=String(value??""),anchor=target.querySelector(":scope>.wb-status-anchor");if(anchor){const labels=[...target.childNodes].filter(child=>child!==anchor);if(labels.map(child=>child.textContent).join("")!==text){for(const child of labels)child.remove();target.prepend(document.createTextNode(text));}}else if(target.textContent!==text)target.textContent=text;}
function updateProjectionHeading(section,label){const heading=section.querySelector("h4");if(heading){updateText(heading,label);return;}const summary=section.querySelector(".table-disclosure>summary"),text=summary?.firstChild;if(text?.nodeType===Node.TEXT_NODE&&text.textContent!==label)text.textContent=label;}
function updateSourceTime(time,value){updateText(time,value?ui("更新時間")+": "+when(value):"");time.hidden=!value;if(value&&Number.isFinite(Date.parse(value)))time.dateTime=value;else time.removeAttribute("datetime");}
function metadataList(items,list=node("dl",null,"metadata-grid")){
  const previous=new Map(),children=[];for(const term of list.querySelectorAll(":scope>dt")){const label=term.textContent;if(!previous.has(label))previous.set(label,[]);previous.get(label).push([term,term.nextElementSibling]);}
  for(const [label,value,description]of items){
    const help=description||fieldDescription(label);
    const retained=previous.get(String(label))?.shift(),term=retained?.[0]||node("dt",label),entry=retained?.[1]||node("dd");
    if(help){if(!term.classList.contains("metadata-help")){term.classList.add("metadata-help");term.tabIndex=0;term.setAttribute("aria-label",label);term.replaceChildren(node("span",label,"help-label"));}bindHelp(term,help);}else{term.classList.remove("metadata-help");term.removeAttribute("tabindex");term.removeAttribute("aria-label");bindHelp(term,"");}
    if(value instanceof Node){
      const signature=value.outerHTML||value.textContent,meter=entry.querySelector(":scope>.memory-meter");
      if(meter&&value.matches?.(".memory-meter")){updateText(meter.querySelector("span"),value.querySelector("span").textContent);meter.dataset.level=value.dataset.level;const bar=meter.querySelector("progress"),next=value.querySelector("progress");bar.value=next.value;for(const name of ["aria-label","aria-valuetext"])bar.setAttribute(name,next.getAttribute(name));}
      else if(entry.metadataSignature!==signature)entry.replaceChildren(value);
      entry.metadataSignature=signature;
    }else{updateText(entry,value==null||value===""?"--":value);delete entry.metadataSignature;}
    children.push(term,entry);
  }
  children.push(...list.querySelectorAll(":scope>.wb-data-state"));WorkbenchUI.reconcileChildren(list,children,{motion:false});
  return list;
}
function setMetadata(target,items){if(typeof target==="string")target=$(target);delete target.projectionSignature;const list=target.querySelector(":scope>.metadata-grid");if(list)metadataList(items,list);else target.replaceChildren(metadataList(items),...target.querySelectorAll(":scope>.wb-data-state"));}
function renderProjection(target,value,draw){const signature=JSON.stringify([locale,value]);if(target.projectionSignature===signature)return;draw();target.projectionSignature=signature;}
function table(headers,rows,title,key){const wrap=node("div",null,"table-wrap"),el=node("table"),head=node("thead"),tr=node("tr"),body=node("tbody");el.dataset.tableKey=key||"detail:"+detail.kind+":"+headers.join("|");if(key)body.id=key;if(title)el.dataset.tableTitle=title;for(const label of headers)tr.append(node("th",label));head.append(tr);body.append(...rows);el.append(head,body);wrap.append(el);return wrap;}
function projectionTable(container,headers,rows,title,key){
  const current=container.querySelector("table"),signature=JSON.stringify(headers),view=tableViews.get(key);
  if(current?.dataset.projectionHeaders===signature){replaceRows(key,...rows);return;}
  if(backgroundSnapshot&&current&&tableInteracting(view)){view.pendingUpdate=true;return;}
  const wrap=table(headers,rows,title,key);wrap.querySelector("table").dataset.projectionHeaders=signature;container.replaceChildren(wrap);
}

function toolEventRows(events){return events.slice(0,100).map(event=>{const row=node("tr");cell(row,when(event.timestamp));const outer=cell(row,null,"tool-column");outer.append(toolButton(event.tool,()=>openDetail({kind:"tool",tool:event.tool})));const inner=cell(row,null,"nested-tool-column"),list=node("div",null,"tools");for(const [tool,count]of sorted(event.nested_tools))list.append(toolButton(tool,()=>openDetail({kind:"nested-tool",tool}),count));inner.append(list.childElementCount?list:node("span","--"));cell(row,when(event.completed_at));valueCell(row,event.duration_ms);return clickableRow(row,()=>openDetail({kind:"tool-call",event}),ui("查看執行內容"));});}
const toolPurposes={exec:"執行 JavaScript, 可在一次操作中呼叫其他工具並整理回傳結果",exec_command:"執行終端機命令, 例如讀取檔案, Git 操作或測試",write_stdin:"向已啟動的命令送入資料, 或取得後續執行結果",apply_patch:"依 patch 新增, 修改或刪除檔案",web__run:"搜尋網路, 開啟參考頁面, 或取得天氣與其他網路資料",view_image:"檢視本機圖片",js:"在持續存在的 JavaScript runtime 中執行操作",js_reset:"重設 JavaScript runtime 與其中的變數",document_status:"檢查文件處理套件與 OCR 是否就緒",extract_document:"取得文件文字與位置資訊, 必要時執行 OCR, 可預覽或寫出 Markdown",inspect_markdown:"讀取 Markdown 的標題, 指定段落與 SHA-256",locate_markdown_extracts:"尋找與原始文件相符的 Markdown 抽出檔",update_markdown:"檢查目前 hash 後, 預覽或寫入 Markdown 更新",workspace_status:"查看環境檢查工具的版本與可讀取範圍",compare_environment:"比對兩個目錄的檔案與 SHA-256, 找出環境差異",validation_evidence:"整理既有驗證紀錄與結果",jev_rank:"依問題將候選內容排序, 決定優先閱讀順序",jev_evaluate:"依明確的評分項目評估指定內容",jev_status:"檢查 Jev 設定, 可選擇測試 API 連線",pull_requests_checks:"讀取 PR / MR 的 CI 檢查結果",create_worktree:"建立供目前工作使用的 Git worktree",archive_worktree:"保存 worktree 的工作快照並封存",restore_worktree:"還原已封存的 worktree",fork_thread:"從既有對話建立保留脈絡的分支",handoff_thread:"移轉工作與 Git 狀態",automation_update:"建立或調整排程工作",read_thread:"讀取指定工作的狀態與摘要",list_threads:"列出目前工作與對話",open_in_codex:"在 Codex 面板開啟檔案, 頁面或其他成果"};
function defaultPurpose(tool){const match=tool.match(/^mcp__(.+)__(.+)$/);if(match)return data?.mcp?.servers?.find(source=>source.server===match[1])?.description||"--";const suffix=tool.split("__").at(-1).split(".").at(-1);return ui(toolPurposes[tool]||toolPurposes[suffix]||"--");}
function purpose(tool){return data?.settings?.tool_descriptions?.[tool]||defaultPurpose(tool);}
function fitPurposeEditor(input){
  const context=document.createElement("canvas").getContext("2d"),style=getComputedStyle(input);context.font=style.font;
  input.style.width=Math.ceil(Math.max(96,...input.value.split("\n").map(line=>context.measureText(line).width))+24)+"px";
  input.style.height="auto";input.style.height=input.scrollHeight+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth)+"px";
}
function purposeBlock(content,tool){
  const section=node("div",null,"purpose-block"),text=node("p",purpose(tool),"tool-purpose"),edit=button("✎",start,"purpose-edit");edit.setAttribute("aria-label",ui("編輯工具說明"));section.append(text,edit);content.append(section);
  function start(){
    const editor=node("div",null,"purpose-editor"),input=node("textarea"),status=node("span",null,"muted");input.value=data.settings.tool_descriptions?.[tool]??(purpose(tool)==="--"?"":purpose(tool));input.maxLength=400;input.rows=1;input.setAttribute("aria-label",ui("工具說明"));status.setAttribute("role","status");const cancel=button(ui("取消"),()=>{editor.remove();text.hidden=edit.hidden=false;if(pendingDetailRender===detail){renderDetail();$("detail-dialog").querySelector(".purpose-edit")?.focus({preventScroll:true});}else edit.focus({preventScroll:true});}),save=button(ui("儲存"),async()=>{save.disabled=cancel.disabled=input.disabled=true;try{await changeSettings({tool_descriptions:{[tool]:input.value.trim()}});text.textContent=purpose(tool);editor.remove();text.hidden=edit.hidden=false;if(pendingDetailRender===detail){renderDetail();$("detail-dialog").querySelector(".purpose-edit")?.focus({preventScroll:true});}else edit.focus({preventScroll:true});}catch(error){status.textContent=error.message;save.disabled=cancel.disabled=input.disabled=false;}});editor.append(input,save,cancel,status);text.hidden=edit.hidden=true;section.append(editor);fitPurposeEditor(input);input.addEventListener("input",()=>fitPurposeEditor(input));input.focus({preventScroll:true});
  }
}
function appendJevCalls(content,t){if(!data.availability?.jev&&!t.jev_calls?.length)return;content.append(node("h4",ui("Jev 呼叫")));if(!t.jev_calls?.length){content.append(node("p","--","empty"));return;}for(const call of t.jev_calls){const row=node("div",null,"detail-row");row.append(node("span",when(call.timestamp)),button(call.operation+ui(" · 送出 / 回傳"),()=>openJev(call,t),"link"));content.append(row);}}
const detailHistory=[];let renderedDetail=null,pendingDetailRender=null;
let skillTree=null;
function saveSkillTree(){
  if(!skillTree)return;
  const {owner,controller}=skillTree,expanded=new Set(owner.fileTreeState?.expanded||[]);
  for(const row of controller.element.querySelectorAll("[aria-expanded]")){if(row.getAttribute("aria-expanded")==="true")expanded.add(row.dataset.treeId);else expanded.delete(row.dataset.treeId);}
  owner.fileTreeState={expanded:[...expanded],selected:controller.element.querySelector('[aria-selected="true"]')?.dataset.treeId};
}
function clearSkillTree(){if(skillTree){saveSkillTree();skillTree.controller.destroy();skillTree=null;}}
function projectThreadTree(content,owner,threads){
  if(!WorkbenchUI.createTree||threads.length>450)return false;
  const byId=new Map(threads.map(thread=>[thread.thread_id,thread])),nodes=new Map(threads.map(thread=>[thread.thread_id,{id:thread.thread_id,label:title(thread),icon:"text",description:agentRole(thread)+" · "+when(thread.updated_at)}])),roots=[];
  for(const thread of threads){const parent=thread.execution?.parent_thread_id;let ancestor=parent,seen=new Set([thread.thread_id]),cycle=false;while(ancestor&&byId.has(ancestor)){if(seen.has(ancestor)){cycle=true;break;}seen.add(ancestor);ancestor=byId.get(ancestor).execution?.parent_thread_id;}const node=nodes.get(thread.thread_id);if(parent&&nodes.has(parent)&&!cycle){const folder=nodes.get(parent);folder.children??=[];folder.icon="folder";folder.children.push(node);}else roots.push(node);}
  for(const thread of threads){const group=nodes.get(thread.thread_id);if(group.children?.length)group.children.unshift({id:"record:"+thread.thread_id,label:ui("對話細節"),icon:"text"});let depth=1,current=thread,seen=new Set();while(current?.execution?.parent_thread_id&&!seen.has(current.thread_id)){seen.add(current.thread_id);if(++depth>30)return false;current=byId.get(current.execution.parent_thread_id);}}
  const root=node("div",null,"skill-file-tree"),save=()=>{owner.projectTreeExpanded=[...root.querySelectorAll('[aria-expanded="true"]')].map(item=>item.dataset.treeId);},controller=WorkbenchUI.createTree(root,{nodes:[{id:"project:"+owner.project.id,label:owner.project.name||owner.project.id,icon:"folder",children:roots}],expanded:owner.projectTreeExpanded??(roots.length?["project:"+owner.project.id]:[]),label:ui("所屬對話"),context:WorkbenchUI.createContext({locale}),onActivate:item=>{save();const thread=byId.get(item.id.replace(/^record:/,""));if(thread)openDetail({kind:"thread",id:thread.thread_id,thread});}});root.addEventListener("click",save);root.addEventListener("keydown",save);payloadViews.set(root,controller);content.append(root);return true;
}
function skillFileTree(content,owner,activate){
  if(typeof window.WorkbenchUI.createTree!=="function")return false;
  const nodes=[],folders=new Map(),files=new Map();let count=0;
  for(const file of owner.files){
    const parts=String(file.relative_path||"").replaceAll("\\","/").split("/");
    if(parts.length>32||parts.some(part=>!part||part==="."||part===".."))return false;
    let children=nodes,path="";
    for(const [index,part]of parts.entries()){
      path+=`${path?"/":""}${part}`;const leaf=index===parts.length-1,id=(leaf?"file:":"folder:")+path;
      if(leaf){if(files.has(id)||++count>1000)return false;files.set(id,file);children.push({id,label:part,icon:/^(json|jsonl|yaml|yml|toml|csv|tsv|xml)$/.test(file.format)?"data":/^(py|python|js|ts|javascript|typescript|rust|rs|sh|shell|ps1)$/.test(file.format)?"code":/^(md|markdown|txt|text)$/.test(file.format)?"text":"file",description:[file.relative_path,file.bytes==null?null:measure(file.bytes,"bytes"),file.modified_at?when(file.modified_at):null].filter(value=>value!=null).join(" · ")});}
      else{let folder=folders.get(id);if(!folder){if(++count>1000)return false;folder={id,label:part,icon:"folder",children:[]};folders.set(id,folder);children.push(folder);}children=folder.children;}
    }
  }
  const root=node("div",null,"skill-file-tree"),controller=window.WorkbenchUI.createTree(root,{nodes,label:ui("技能檔案"),context:window.WorkbenchUI.createContext({locale}),expanded:owner.fileTreeState?.expanded??nodes.filter(item=>item.children?.length).map(item=>item.id),onActivate:item=>activate(files.get(item.id))});
  skillTree={owner,controller};root.addEventListener("click",saveSkillTree);root.addEventListener("keydown",saveSkillTree);
  if(owner.fileTreeState?.selected)controller.select(owner.fileTreeState.selected);
  content.append(root);return true;
}
function rememberDetail(){if(detail&&$("detail-dialog").open){detailHistory.push({view:detail,scroll:$("detail-content").scrollTop});if(detailHistory.length>20)detailHistory.shift();}}
function clearDetailTabs(){const nav=$("detail-content").previousElementSibling;if(nav?.classList.contains("modal-tabs"))nav.remove();}
function updateDetailBack(){$("detail-back").disabled=!detailHistory.length;}
function mcpEventRows(events){return events.map(e=>{const row=node("tr");cell(row,when(e.timestamp));eventThreadCell(row,e);projectCell(row,e);cell(row,e.server,"mono");cell(row).append(tag(ui(data.mcp.categories[e.category])||e.category));cell(row,e.tool,"operation-cell mono");cell(row).append(tag(actionLabels[e.action]||e.action));cell(row).append(tag(e.nested?ui("exec 辨識"):ui("工具呼叫")));cell(row).append(tag(labels.status[e.result?.status]||e.result?.status||"--",e.result?.status||""));valueCell(row,e.duration_ms);cell(row,mcpBrief(e));return clickableRow(row,()=>openDetail({kind:"mcp",event:e}));});}
function webEventRows(events){return events.map(e=>{const row=node("tr"),links=references([e]),tool=node("span",null,"tool-identity");tool.append(node("span","web.run","tool-name mono"),tag("Web"));cell(row,when(e.timestamp));eventThreadCell(row,e);projectCell(row,e);cell(row).append(tool);cell(row).append(tag(labels.status[e.result?.status]||e.result?.status||"--"));valueCell(row,links.length);cell(row).append(tag(e.nested?ui("exec 辨識"):ui("工具呼叫")));valueCell(row,e.duration_ms);return clickableRow(row,()=>openDetail({kind:"mcp",event:e}));});}
function sqlEventRows(events){return events.map(event=>{const row=node("tr");cell(row,when(event.timestamp));cell(row,event.statement,"mono");cell(row,sqlLabels[event.operation]||event.operation);cell(row,event.engine);cell(row,sqlLocation(event)||"--","path-cell mono");cell(row).append(tag(sqlResults[event.result]||event.result));if(event.thread_id)eventThreadCell(row,event);else cell(row,"--");projectCell(row,event);cell(row,sqlMethod(event));cell(row,event.tool||"--","mono");valueCell(row,event.container_duration_ms);cell(row,event.call_id||"--","mono");cell(row,event.source?logSource(event.source):ui("對話紀錄"));valueCell(row,event.duration_ms);valueCell(row,event.rows_affected);valueCell(row,event.rows_returned);return clickableRow(row,()=>openDetail({kind:"sqlite",event}));});}
function skillEventRows(events){return events.map(event=>{const row=node("tr"),thread=(data.codex.threads||[]).find(item=>item.thread_id===event.thread_id),tool=event.tool||(thread?.tool_events||[]).find(item=>item.call_id===event.call_id)?.tool;cell(row,event.skill);eventThreadCell(row,event);cell(row,when(event.timestamp)).title=ui("技能文件讀取的觀察時間, 工具回傳時間另列, 不代表技能執行完成");projectCell(row,event);cell(row,tool||"--","mono");cell(row).append(tag(tool?ui(tool==="exec"?"exec 辨識":"工具參數辨識"):"--"));cell(row,when(event.completed_at));valueCell(row,event.duration_ms);cell(row,event.call_id||"--","mono");return clickableRow(row,()=>openDetail({kind:"skill",skill:event.skill,event}));});}
const historySections={"sqlite-rows":["activity","sql"],"web-event-rows":["activity","web"],"mcp-rows":["activity","mcp"],"error-rows":["errors","events"],"skill-rows":["threads","skills"]};
const inlineHistories=new Map();
function setupLogHistory(){
  for(const [key,[namespace,section]]of Object.entries(historySections)){
    const body=$(key),panel=body.closest('.panel'),actions=node('div',null,'wb-action-group history-actions'),state={key,namespace,section,index:0,cursors:[null],rows:null};
    state.recent=button(ui('近期紀錄'),()=>selectInlineHistory(state,false));state.archive=button(ui('歷史紀錄'),()=>selectInlineHistory(state,true));state.archive.dataset.historySection=section;state.recent.setAttribute('aria-pressed','true');state.archive.setAttribute('aria-pressed','false');actions.append(state.recent,state.archive);panel.insertBefore(actions,body.closest('.table-wrap'));
    state.empty=panel.querySelector('p.empty:not(.table-empty)');state.footer=node('div',null,'pagination inline-history-pagination');state.footer.hidden=true;body.closest('.table-wrap').after(state.footer);inlineHistories.set(key,state);
  }
}
function selectInlineHistory(state,enabled){
  state.request?.abort();state.enabled=enabled;state.recent.setAttribute('aria-pressed',String(!enabled));state.archive.setAttribute('aria-pressed',String(enabled));
  const view=tableViews.get(state.key),pager=state.key==='mcp-rows'?$('mcp-page-summary').closest('.pagination'):view?.summary?.closest('.pagination');if(pager)pager.hidden=enabled;
  state.footer.hidden=!enabled;if(state.empty)state.empty.hidden=enabled;
  if(enabled){state.index=0;state.cursors=[null];state.page=null;state.rows=[];loadInlineHistory(state);}else{state.rows=null;view&&(view.first=null,view.sourceChanged=true);renderVisibleContent();attachTables();}
}
function historyEventRows(key,events){return key==='mcp-rows'?mcpEventRows(events):key==='web-event-rows'?webEventRows(events):key==='sqlite-rows'?sqlEventRows(events):key==='skill-rows'?skillEventRows(events):errorRows(events);}
async function loadInlineHistory(state,index=state.index){
  state.request?.abort();const control=new AbortController();state.request=control;state.loading=true;state.error=null;renderInlineHistory(state);
  const limit=Math.min(200,tableSize(state.key)),query=new URLSearchParams({namespace:state.namespace,section:state.section,limit}),cursor=state.cursors[index];if(cursor)query.set('cursor',cursor);else if(index)query.set('offset',index*limit);
  try{const response=await request('/api/history?'+query,{cache:'no-store',signal:control.signal});if(!response.ok)throw Error(ui('歷史紀錄暫時無法讀取'));if(control.signal.aborted||!state.enabled)return;state.page=response.data;state.index=index;state.limit=limit;state.rows=historyEventRows(state.key,state.page.items);}
  catch(error){if(!control.signal.aborted)state.error=ui('歷史紀錄暫時無法讀取');}
  finally{if(state.request===control&&state.enabled){state.loading=false;renderInlineHistory(state);}}
}
function renderInlineHistory(state){
  if(!state.enabled)return;const body=$(state.key),view=tableViews.get(state.key);if(state.empty)state.empty.hidden=true;if(state.rows){const visible=view?sortRows(state.key,view,matchingRows(state.key,state.rows)):state.rows;updateTableChildren(body,visible);if(view){view.rows=state.rows;view.first=state.rows[0];renderTableFilters(state.key);applyTableColumns(state.key);updateTableSortHeaders(view,state.key);syncTableEmpty(view);updateTableFoldSummary(view,state.key);adaptTable(view);const empty=view.table.closest('.table-wrap').querySelector('.table-empty');if(empty&&state.loading&&!state.rows.length)empty.hidden=true;}body.closest('table').querySelector('thead').hidden=!visible.length;}
  state.footer.replaceChildren();state.footer.setAttribute('aria-busy',String(state.loading));const note=node('span',state.error||(state.page?ui('第 ')+(state.index+1)+' / '+Math.max(1,Math.ceil(state.page.total/state.limit))+ui(' 頁 · ')+fmt(state.page.total)+ui(' 筆'):ui('讀取內容中')));state.footer.append(note);
  const controls=node('div'),last=Math.max(0,Math.ceil((state.page?.total||0)/(state.limit||10))-1);for(const [label,icon,index,disabled]of [['第一頁','first',0,state.index===0],['上一頁','previous',state.index-1,state.index===0],['下一頁','next',state.index+1,!state.page?.next_cursor],['最後一頁','last',last,state.index===last||last*(state.limit||10)>1000000]]){const action=button(ui(label),()=>{hideHelp();if(index===state.index+1)state.cursors[index]=state.page.next_cursor;loadInlineHistory(state,index);});setPageIcon(action,icon);action.disabled=state.loading||disabled;controls.append(action);}controls.append(button(ui('重新整理'),()=>loadInlineHistory(state)));state.footer.append(controls);syncHelp(body.closest('.panel'));
}
function openHistory(namespace,section){const selected={kind:"history",namespace,section,historyCursors:[null],historyIndex:0,historyLimit:Number.isInteger(display.table)&&display.table>0?Math.min(200,display.table):50};openDetail(selected);loadHistory(selected);}
async function loadHistory(selected,index=selected.historyIndex){
  selected.historyFocus=$("detail-content").contains(document.activeElement)?(document.activeElement.dataset.pageIcon||document.activeElement.dataset.wbIcon):selected.historyFocus;selected.historyRequest?.abort();const control=new AbortController();selected.historyRequest=control;selected.historyLoading=true;selected.historyError=null;renderDetail();
  const query=new URLSearchParams({namespace:selected.namespace,section:selected.section,limit:selected.historyLimit}),cursor=selected.historyCursors[index];if(cursor)query.set("cursor",cursor);else if(index)query.set("offset",index*selected.historyLimit);
  try{const response=await request("/api/history?"+query,{cache:"no-store",signal:control.signal});if(!response.ok)throw new Error(ui("歷史紀錄暫時無法讀取"));if(control.signal.aborted)return;selected.historyDirection=Math.sign(index-selected.historyIndex);selected.historyPage=response.data;selected.historyIndex=index;}
  catch(error){if(!control.signal.aborted)selected.historyError=error.message||ui("歷史紀錄暫時無法讀取");}
  finally{if(selected.historyRequest===control){selected.historyLoading=false;if(detail===selected)renderDetail();}}
}
function renderHistory(content,selected){
  $("detail-title").textContent=ui("歷史紀錄");bindHelp($("detail-title"),ui("依資料庫保存範圍分頁查詢, 不受目前畫面工作集合筆數限制"));
  if(selected.historyError)content.append(node("p",selected.historyError,"empty"));
  const pageData=selected.historyPage;if(!pageData){if(selected.historyLoading)content.append(loadingContent(ui("歷史紀錄")));else content.append(button(ui("重新整理"),()=>loadHistory(selected)));return;}
  const rows=pageData.items.map(event=>{const row=node("tr");cell(row,event.skill||event.statement||event.operation||event.reason||event.tool||"--");if(event.thread_id)eventThreadCell(row,event);else cell(row,"--");cell(row,when(event.timestamp));projectCell(row,event);cell(row,event.tool||"--","mono");cell(row,event.server||event.source||"--");cell(row).append(tag(typeof event.result==="string"?sqlResults[event.result]||event.result:event.result?.status||event.severity||"--"));cell(row,event.call_id||"--","mono");return clickableRow(row,()=>openDetail(selected.section==="skills"?{kind:"skill",skill:event.skill,event}:{kind:selected.section==="sql"?"sqlite":selected.section==="events"?"error":"mcp",event}));});
  const wrap=table([ui(selected.section==="skills"?"技能":"操作"),ui("對話"),ui(selected.section==="skills"?"讀取時間":selected.section==="events"?"事件時間":"呼叫時間"),ui("專案"),ui("工具"),ui("來源"),ui("狀態"),"Call ID"],rows,ui("歷史紀錄")),el=wrap.querySelector("table");delete el.dataset.tableKey;el.classList.add("wb-table");wrap.classList.add("wb-table-wrap");wrap.tabIndex=0;wrap.setAttribute("role","region");wrap.setAttribute("aria-label",ui("歷史紀錄"));for(const th of el.querySelectorAll("th")){th.scope="col";bindHelp(th,fieldDescription(th.textContent)||"");}el.querySelector('thead').hidden=!rows.length;content.append(wrap);if(!rows.length)content.append(node('p',ui('沒有資料'),'empty'));
  const footer=node("div",null,"pagination"),controls=node("div"),lastIndex=Math.max(0,Math.ceil(pageData.total/selected.historyLimit)-1),first=button(ui("第一頁"),()=>loadHistory(selected,0)),last=button(ui("最後一頁"),()=>loadHistory(selected,lastIndex)),previous=button(ui("上一頁"),()=>loadHistory(selected,selected.historyIndex-1)),next=button(ui("下一頁"),()=>{selected.historyCursors[selected.historyIndex+1]=selected.historyPage.next_cursor;loadHistory(selected,selected.historyIndex+1);}),retry=button(ui("重新整理"),()=>loadHistory(selected));first.disabled=previous.disabled=selected.historyLoading||selected.historyIndex===0;next.disabled=selected.historyLoading||!pageData.next_cursor;last.disabled=selected.historyLoading||selected.historyIndex===lastIndex||lastIndex*selected.historyLimit>1000000;retry.disabled=selected.historyLoading;for(const [control,icon]of [[first,"first"],[previous,"previous"],[next,"next"],[last,"last"]])setPageIcon(control,icon);controls.append(first,previous,node("span",ui("第 ")+fmt(selected.historyIndex+1)+ui(" 頁 ")+"/ "+fmt(lastIndex+1)),next,last,retry);footer.append(node("span",ui("共 ")+fmt(pageData.total)+ui(" 筆")),controls);content.append(footer);
}
function openDetail(value,remember=true){if(detail!==value){cancelDetailRequests(detail);}hideChartTip();hideHelp();if(remember)rememberDetail();detail=value;renderDetail();$("detail-content").scrollTop=0;updateDetailBack();if(!$("detail-dialog").open)openDialog($("detail-dialog"));if(value.kind==="skill-file"&&value.fileInfo?.readable&&!value.documents?.some(file=>file.relative_path===value.documentPath))loadSkillDocuments(value,value.documentPath);if(value.kind==="mcp-file"&&!value.documentContent&&!value.documentLoading)loadMcpDocument(value);if(["error","log"].includes(value.kind)&&value.event.content_id&&!value.errorLoaded&&!value.errorLoading)loadErrorContent(value);if(value.kind==="tool-call"&&!value.toolLoaded&&!value.toolLoading&&!value.toolError)loadToolContent(value);if(value.kind==="mcp"&&!value.mcpLoaded&&!value.mcpLoading&&!value.mcpError)loadMcpContent(value);if(value.kind==="file"&&!value.fileMetadata&&!value.fileMetadataLoading&&!value.fileMetadataError)loadFileMetadata(value);if(value.kind==="worktree"&&!value.worktreeLoaded&&!value.worktreeLoading)loadWorktreeContent(value);if(value.kind==="project"&&!value.projectLoaded&&!value.projectLoading)loadProjectContent(value);if(value.kind==="instructions"&&!value.instructionsLoaded&&!value.instructionsLoading)loadInstructions(value);if(value.kind==="sqlite"&&!value.sqlLoaded&&!value.sqlLoading)loadSqlContent(value);if(value.kind==="operation"&&(data.codex.git?.events||[]).some(event=>event.thread_id===value.event.thread_id&&event.call_id===value.event.call_id&&event.operation===value.event.operation)&&!value.gitLoaded&&!value.gitLoading)loadGitContent(value);if(value.kind==="operation"&&(data.codex.checks||[]).some(event=>event.thread_id===value.event.thread_id&&event.call_id===value.event.call_id&&event.operation===value.event.operation)&&!value.checkLoaded&&!value.checkLoading)loadCheckContent(value);}
function parseDisplayData(text){const parsed=window.WorkbenchUI?.parseData?.(text);if(parsed)return {ok:true,value:parsed.value};try{return {ok:true,value:JSON.parse(text)};}catch{return {ok:false};}}
const payloadObservers=new Map();
const payloadViews=new Map();
function loadingContent(label,kind="text"){const region=node("div",null,"detail-loading"),view=WorkbenchUI.createDataState(region,{kind,context:WorkbenchUI.createContext({locale,accessibility:true})});region.dataset.payloadLabel=label;view.setState("loading",ui("讀取內容中"));payloadViews.set(region,view);return region;}
const detailPayloadObserver=new MutationObserver(records=>{for(const record of records)for(const removed of record.removedNodes)if(removed.nodeType===1&&!removed.isConnected)clearPayloadObservers(removed);});
detailPayloadObserver.observe($("detail-content"),{childList:true,subtree:true});
function clearPayloadObservers(scope){for(const [pre,observer]of payloadObservers)if(scope.contains(pre)){observer.disconnect();payloadObservers.delete(pre);}for(const [element,view]of payloadViews)if(scope.contains(element)){view.destroy();payloadViews.delete(element);}}
function documentPayload(value,format="text"){
  const text=value?.content_page?value.text:String(value??"--"),kind=format!=="text"?format:value?.format||format,markdown=/^(?:md|markdown)$/i.test(kind)||kind==="text"&&/(?:^|\n)#{1,6}\s+|(?:^|\n)```(?:markdown|md)?\s*\n/.test(text);if(!markdown)return codePayload(value,kind);
  const root=node("section",null,"document-preview"),modes=node("div",null,"document-modes"),body=node("div"),preview=button(ui("預覽"),()=>show(true)),raw=button(ui("原文"),()=>show(false));modes.setAttribute("role","group");modes.setAttribute("aria-label",ui("文件顯示模式"));modes.append(preview,raw);root.append(modes,body);
  function show(selected){clearPayloadObservers(body);body.replaceChildren(codePayload(value,"markdown",selected));preview.setAttribute("aria-pressed",String(selected));raw.setAttribute("aria-pressed",String(!selected));}show(true);return root;
}

function codePayload(value,format="text",preview=false){
  const kind=format!=="text"?format:value?.format||format;if(!preview&&/^(?:sql|yaml|yml)$/i.test(kind)&&WorkbenchUI.createOutput)return outputPayload(value,kind);
  const page=value?.content_page?value:null,pre=node("pre",null,"payload syntax-payload"),code=node(preview?"div":"code",null,preview?"markdown-preview":""),more=node("span",null,"wb-load-sentinel"),state=node("span",null,"payload-progress");let text=page?.text??String(value??"--"),offset=0,busy=false,failed=false,observer;
  pre.append(code,more,state);const codeBlock=preview?null:WorkbenchUI.bindCodeBlock(pre,{content:code,text:()=>text,context:WorkbenchUI.createContext({locale})});const renderer=window.WorkbenchUI?.createCodeRenderer?.(code,{format:format==="text"?page?.format||format:format,preview});if(renderer||codeBlock)payloadViews.set(pre,{destroy(){codeBlock?.destroy();renderer?.destroy();}});if(preview)pre.classList.add("markdown-payload");
  function draw(){const end=Math.min(offset+32768,text.length);if(renderer)renderer.append(text.slice(offset,end),end===text.length&&page?.next==null);else code.append(document.createTextNode(text.slice(offset,end)));offset=end;more.hidden=offset>=text.length&&page?.next==null;state.textContent=more.hidden?"":ui("已載入")+" "+fmt(offset)+" / "+fmt(page?.total??text.length)+" "+ui("字元");if(more.hidden){observer?.disconnect();payloadObservers.delete(pre);}}
  async function load(){if(busy||failed)return;busy=true;more.disabled=true;try{if(offset>=text.length&&page?.next!=null){if(!page.load)throw new Error(ui("內容讀取失敗"));const next=await page.load();page.text+=next.text;page.next=next.next;text=page.text;}draw();}catch(error){failed=true;observer?.disconnect();state.textContent=error.message||ui("內容讀取失敗");more.hidden=true;}finally{busy=false;more.disabled=false;}}
  draw();if(!more.hidden&&typeof IntersectionObserver!=="undefined"){observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))load();},{root:pre,rootMargin:"100px"});observer.observe(more);payloadObservers.set(pre,observer);}return pre;
}
function jsonPayload(value){const text=JSON.stringify(value,null,2)??"null";if(text.length>32768||!window.WorkbenchUI)return codePayload(text,"json");const pre=node("pre",null,"payload syntax-payload");const code=node("code");pre.append(code);window.WorkbenchUI.renderJson(code,value);const view=WorkbenchUI.bindCodeBlock(pre,{content:code,text:()=>text,context:WorkbenchUI.createContext({locale})});payloadViews.set(pre,view);return pre;}
function outputPayload(value,format="auto",label=ui("內容預覽")){
  const page=value?.content_page?value:null,root=node("section",null,"document-preview"),kind=format.toLowerCase(),view=WorkbenchUI.createOutput(root,{value:page?.text??value,format:kind==="text"?"auto":kind,label,context:WorkbenchUI.createContext({locale}),complete:page?.next==null,loadMore:page?async({signal})=>{if(!page.load)throw new Error(ui("內容讀取失敗"));const next=await page.load({signal});page.text+=next.text;page.next=next.next;return {text:next.text,complete:next.next==null};}:void 0});
  payloadViews.set(view.element,view);return root;
}
function structuredPayload(label,value,format="auto"){
  const fold=node("details",null,"structured-payload"),body=node("div",null,"structured-payload-body");fold.dataset.payloadLabel=label;fold.append(node("summary",label),body);let initialized=false;
  function render(target,item,depth=0){
    if(item?.content_page){target.append(documentPayload(item));return;}
    if(depth>64){target.append(codePayload(String(item)));return;}
    if(typeof item==="string"){const text=item.trim(),parsed=/^[\[{]/.test(text)?parseDisplayData(text):{ok:false};if(parsed.ok)return render(target,parsed.value,depth+1);target.append(documentPayload(item||"--"));return;}
    if(Array.isArray(item)&&item.every(value=>value&&typeof value.text==="string")){let offset=0;const more=node("span",null,"wb-load-sentinel");function append(){for(const entry of item.slice(offset,offset+25))render(target,entry.text,depth+1);offset+=25;more.hidden=offset>=item.length;target.append(more);}append();if(!more.hidden){const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){append();if(more.hidden)observer.disconnect();}},{rootMargin:"400px"});observer.observe(more);payloadObservers.set(more,observer);}return;}
    target.append(jsonPayload(item));
    if(item&&typeof item==="object")for(const [key,value]of Object.entries(item))if(typeof value==="string"&&(value.includes("\n")||/^[\[{]/.test(value.trim())))target.append(structuredPayload(metricLabel(key),value));
  }
  function initialize(){if(!initialized){initialized=true;
    const page=value?.content_page?value:null,text=page?.text??value,kind=format!=="auto"?format:page?.format||"auto",markdown=/^(?:md|markdown)$/i.test(kind)||typeof text==="string"&&["auto","text"].includes(kind)&&/(?:^|\n)#{1,6}\s+|(?:^|\n)```(?:markdown|md)?\s*\n/.test(text);
    if(window.WorkbenchUI?.createOutput&&!markdown){
      body.append(outputPayload(value,kind,label));
    }else render(body,value);
  }}fold.open=true;initialize();if(WorkbenchUI.bindDisclosure){const view=WorkbenchUI.bindDisclosure(fold,{content:body});payloadViews.set(fold,view);}fold.addEventListener("toggle",()=>{if(fold.open)initialize();});return fold;
}
async function lazyContent(path,values,{signal}={}){
  const modeVersion=contentMaskVersion,query=new URLSearchParams({...values,lazy:"1",mask:contentMasked()?"1":"0"}),response=await request(path+"?"+query,{cache:"no-store",signal});if(modeVersion!==contentMaskVersion)throw new Error(ui("內容遮蔽設定已變更, 請重新讀取明細"));if(!response.ok)throw new Error(ui("內容讀取失敗"));
  for(const [field,page]of Object.entries(response.data))if(page?.content_page)page.load=async({signal}={})=>{if(modeVersion!==contentMaskVersion)throw new Error(ui("內容遮蔽設定已變更, 請重新讀取明細"));const nextQuery=new URLSearchParams(query);nextQuery.set("field",field);nextQuery.set("offset",page.next);nextQuery.set("revision",page.revision);const result=await request(path+"?"+nextQuery,{cache:"no-store",signal});if(modeVersion!==contentMaskVersion)throw new Error(ui("內容遮蔽設定已變更, 請重新讀取明細"));if(!result.ok)throw new Error(ui(result.status===409?"來源內容已更新, 請重新開啟明細":"內容讀取失敗"));return result.data;};return response.data;
}
function detailFoldKeys(content){const counts=new Map();return [...content.querySelectorAll("details")].map(element=>{const base=element.dataset.tableDisclosure?"table:"+element.dataset.tableDisclosure:"payload:"+(element.dataset.payloadLabel??element.querySelector(":scope>summary")?.textContent),index=counts.get(base)||0;counts.set(base,index+1);return [base+":"+index,element];});}
function agentAction(action){return ui(({send_message:"傳送訊息",spawn_agent:"建立子代理程式",followup_task:"追加子工作",receive_message:"接收訊息"})[action]||action||"未知");}
function agentRole(thread){return ui(thread.execution?.parent_thread_id?"子代理":(data.codex.threads||[]).some(item=>item.execution?.parent_thread_id===thread.thread_id)?"父代理":"主代理");}
function agentMessageRows(messages,thread){return messages.map(event=>{const row=node("tr");cell(row,when(event.timestamp||event.time));cell(row).append(tag(agentAction(event.action)));cell(row,event.sender||"--","mono");cell(row,event.target||"--","mono");cell(row,event.task_name||"--");cell(row,ui(event.direction==="incoming"?"接收":event.direction==="outgoing"?"傳送":"未知"));cell(row,ui(event.recognition==="recorded_message_header"?"已記錄訊息標頭":event.nested?"程式碼辨識":"直接呼叫"));return clickableRow(row,()=>openDetail(event.call_id?{kind:"agent-message",thread,event}:{kind:"context",thread,incoming:true}));});}
const communicationDisplays=new WeakMap();
function communicationPayload(label,value,selected){
  const fold=node('section',null,'structured-payload payload-section'),body=node('div',null,'structured-payload-body communication-output'),modes=node('div',null,'wb-output-modes'),viewport=node('div',null,'communication-records'),list=node('div');
  fold.dataset.payloadLabel=label;fold.append(node('h4',label),body);viewport.tabIndex=0;viewport.setAttribute('role','region');viewport.setAttribute('aria-label',label);viewport.append(list);body.append(modes,viewport);
  let current=value,raw=false,parts=new Map();const feedback=node('p',null,'muted');feedback.setAttribute('role','status');body.append(feedback);
  const context=WorkbenchUI.createContext({locale}),parsed=button(ui('解析'),()=>mode(false)),plain=button(ui('原文'),()=>mode(true)),copy=WorkbenchUI.bindCodeBlock(body,{content:list,text:()=>JSON.stringify(current,null,2),context});modes.append(parsed,plain,copy.element);
  function update(next){
    current=next;const values=Array.isArray(next)?next:[next],counts=new Map(),nodes=[],fresh=new Map(),top=viewport.scrollTop,left=viewport.scrollLeft,outer=$('detail-content').scrollTop,rect=viewport.getBoundingClientRect();
    const anchor=[...list.children].find(part=>part.getBoundingClientRect().bottom>rect.top),anchorKey=anchor?.dataset.contextKey,anchorTop=anchor?.getBoundingClientRect().top;
    for(const item of values){const base=String(item?.record_offset??[item?.timestamp,item?.type,item?.role,item?.channel].join('|')),count=counts.get(base)||0;counts.set(base,count+1);const key=base+':'+count,signature=JSON.stringify(item),old=parts.get(key);let part=old;
      if(!part||part.signature!==signature){const element=node('section',null,'communication-record');element.dataset.contextKey=key;const visible=item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).filter(([key])=>key!=='record_offset')):item,view=WorkbenchUI.createOutput(element,{value:visible,context,label});if(raw)view.setMode('raw');view.element.querySelector('.wb-output-body').removeAttribute('tabindex');part={element,view,signature};}
      nodes.push(part.element);fresh.set(key,part);
    }
    WorkbenchUI.reconcileChildren(list,nodes);for(const [key,part]of parts)if(fresh.get(key)!==part)part.view.destroy();parts=fresh;
    const retained=parts.get(anchorKey)?.element;viewport.scrollTop=retained&&anchorTop!=null?top+retained.getBoundingClientRect().top-anchorTop:top;viewport.scrollLeft=left;$('detail-content').scrollTop=outer;parsed.setAttribute('aria-pressed',String(!raw));plain.setAttribute('aria-pressed',String(raw));
  }
  function mode(next){if(next===raw)return;raw=next;for(const part of parts.values())part.view.destroy();parts.clear();update(current);}
  const progress=WorkbenchUI.createDataState(viewport,{kind:"text",context});const view={element:fold,update,state(){feedback.textContent=selected.contextError||"";progress.setState(selected.contextLoading?'refreshing':'ready',"",true);},destroy(){copy.destroy();progress.destroy();for(const part of parts.values())part.view.destroy();parts.clear();if(communicationDisplays.get(selected)===view)communicationDisplays.delete(selected);}};
  payloadViews.set(fold,view);communicationDisplays.set(selected,view);update(value);view.state();return fold;
}
function agentRelations(content,thread){
  const parentId=thread.execution?.parent_thread_id,parent=threadIndex.get(parentId);
  if(parentId)content.append(metadataList([[ui('父對話'),parent?threadLink(parent):parentId]]));
  const children=(data.codex.threads||[]).filter(item=>item.execution?.parent_thread_id===thread.thread_id);
  if(children.length){const count=button(fmt(children.length),()=>{const tab=detail?.kind==='thread'&&detail.thread.thread_id===thread.thread_id&&$('detail-dialog').querySelector('[data-modal-key="subagents"]');if(tab){tab.click();tab.focus();}else openDetail({kind:'thread',id:thread.thread_id,thread,section:'subagents'});},'link');count.setAttribute('aria-label',ui('子代理程式')+' ('+fmt(children.length)+')');bindHelp(count,ui('查看子代理程式'));content.append(metadataList([[ui('子代理程式'),count]]));}
}
function renderCommunicationDetail(content,selected){
  const context=selected.kind!=="agent-message",prefix=context?"context":"agent",thread=selected.thread||{},event=selected.event||{},result=selected[prefix+"Content"],error=selected[prefix+"Error"];
  if(selected.kind!=="thread")$("detail-title").textContent=ui(context?"Context":"代理訊息")+" · "+agentRole(thread)+" · "+title(thread);
  content.append(metadataList([[ui("代理角色"),agentRole(thread)],[ui("目前對話"),threadLink(thread)],["Thread ID",thread.thread_id]]));
  agentRelations(content,thread);
  bindHelp($("detail-title"),ui(selected.incoming?"目前對話的近期 Context":"目前對話的訊息、代理傳送內容與思考摘要"));
  if(!context)content.append(metadataList([[ui("操作"),agentAction(event.action)],[ui("傳送者"),event.sender||"--"],[ui("接收者"),event.target||"--"],[ui("子工作名稱"),event.task_name||"--"],["Call ID",event.call_id||"--"]]));
  if(error){content.append(node("p",error,"empty"),button(ui("重新讀取"),()=>{delete selected[prefix+"Error"];selected[prefix+"Loaded"]=false;renderDetail();}));}
  else if(!selected[prefix+"Loaded"]){content.append(loadingContent(ui(context?"Context 內容":"傳送內容")));if(!selected[prefix+"Loading"])loadCommunicationContent(selected);}
  else{
    content.append(metadataList([[ui("Context 狀態"),ui(result?.context_state==="pending"?"來源仍在回補":result?.context_state==="recorded"?"已記錄":result?.context_state==="not_recorded"?"來源未記錄":"未知")],[ui("內容遮蔽"),ui(result?.masked===false?"已關閉":result?.masked===true?"已啟用":"未知")]]));
    if(result?.context_state==="pending")content.append(node("p",ui("來源仍在回補, 完成後可重新讀取"),"muted"));
    if(result?.truncated)content.append(node("p",ui("已顯示最近 32 筆訊息, 讀取範圍 1 MiB"),"muted"));
    if(context)content.append(communicationPayload(ui("Context 內容"),result?.text??ui("來源未記錄可取得的 Context"),selected));
    else content.append(structuredPayload(ui("傳送內容"),result?.request??ui("來源未記錄傳送內容")),structuredPayload(ui("回傳內容"),result?.response??ui("來源未記錄回傳內容")),structuredPayload(ui("呼叫前的 Context"),result?.text?.text??ui("來源未記錄可取得的 Context")));
    content.append(button(ui("重新讀取"),()=>{delete selected[prefix+"Error"];loadCommunicationContent(selected);}));
  }
  if(thread.thread_id&&selected.kind!=="thread")content.append(threadLink(thread,ui("查看對話")));
}
async function loadCommunicationContent(selected){
  const context=selected.kind!=="agent-message",prefix=context?"context":"agent",query=new URLSearchParams({thread_id:selected.thread.thread_id,mask:contentMasked()?"1":"0"}),modeVersion=contentMaskVersion;
  if(context&&selected.call_id)query.set("call_id",selected.call_id);if(!context){query.set("call_id",selected.event.call_id);query.set("index",selected.event.index??0);}selected[prefix+"Loading"]=true;delete selected[prefix+"Error"];communicationDisplays.get(selected)?.state();
  selected.communicationRequest?.abort();const control=new AbortController();selected.communicationRequest=control;
  try{const result=await request((context?"/api/codex/context":"/api/codex/agent-message")+"?"+query,{cache:"no-store",signal:control.signal});if(control.signal.aborted||modeVersion!==contentMaskVersion)return;if(!result.ok)throw new Error(ui(context?"Context 無法讀取":"代理訊息無法讀取"));selected[prefix+"Content"]=result.data;}
  catch(error){if(!control.signal.aborted&&modeVersion===contentMaskVersion)selected[prefix+"Error"]=error.message||ui("內容讀取失敗");}
  finally{if(selected.communicationRequest!==control)return;selected[prefix+"Loading"]=false;selected[prefix+"Loaded"]=!control.signal.aborted&&modeVersion===contentMaskVersion;if(detail===selected&&!control.signal.aborted){const view=context&&communicationDisplays.get(selected);if(view?.element?.isConnected){if(!selected[prefix+"Error"])view.update(selected[prefix+"Content"].text);view.state();}else renderDetail();}}
}
function invalidateContentDetails(){
  cancelDetailRequests(detail);
  const clean=selected=>{if(!selected)return selected;const fresh={...selected};for(const prefix of ["sql","error","tool","mcp","git","check","context","agent"])for(const suffix of ["Content","Error","Loaded","Loading","LoadToken","ContentError"])delete fresh[prefix+suffix];return fresh;};
  for(const entry of detailHistory)entry.view=clean(entry.view);detail=clean(detail);clearPayloadObservers($("detail-content"));
  if(detail&&$("detail-dialog").open){const scroll=$("detail-content").scrollTop;if(detail.kind==="jev")openJev(detail.call,detail.thread,false,scroll);else{openDetail(detail,false);$("detail-content").scrollTop=scroll;}}
}
function setContentMasking(enabled){preferences.contentMasking=enabled;preferences.sqlMasking=enabled;contentMaskVersion++;for(const id of ["content-masking","sql-masking"])if($(id))$(id).checked=enabled;saveView();invalidateContentDetails();}
function renderDetail(){
  if(detail===renderedDetail&&$("detail-dialog").querySelector(".purpose-editor textarea")){pendingDetailRender=detail;return;}pendingDetailRender=null;
  clearDetailTabs();
  if(!detail||!data)return;
  bindHelp($("detail-title"),"");
  const content=$("detail-content"),restore=renderedDetail===detail,sections=restore?detailFoldKeys(content):[],folds=new Map(sections.map(([key,el])=>[key,el.open])),scroll=content.scrollTop,payloadScroll=restore?[...content.querySelectorAll(".payload,.table-wrap,.wb-output-body,.communication-records")].map(el=>[el.scrollTop,el.scrollLeft]):null,focus=sections.find(([,el])=>el.querySelector(":scope>summary")===document.activeElement)?.[0];renderedDetail=detail;clearSkillTree();clearPayloadObservers(content);for(const body of content.querySelectorAll("tbody"))WorkbenchUI.cancelChildMotion?.(body);content.replaceChildren();
  if(detail.kind==="recorded-values"){
    $("detail-title").textContent=detail.heading;content.append(table([detail.heading],detail.values.map(value=>{const row=node("tr");cell(row,value,"mono");return row;}),detail.heading));
  }else if(detail.kind==="cloud-tasks"){
    $("detail-title").textContent=ui("Codex 雲端對話");const value=detail.cloud;
    content.append(table([ui("最近活動"),ui("對話"),ui("狀態"),ui("環境"),"Task ID"],(value.items||[]).map(item=>{const row=node("tr");cell(row,when(item.updated_at));cell(row,item.title||item.id);cell(row,labels.status[item.status]||item.status||"--");cell(row,item.environment_label||"--");cell(row,item.id,"mono");return row;}),ui("Codex 雲端對話")));
    if(!(value.items||[]).length)content.append(node("p",ui("目前沒有雲端對話"),"empty"));
    if(detail.cloudError)content.append(node("p",ui("查詢失敗"),"error"));
    const actions=node("div",null,"settings-actions"),newer=button(ui("較新紀錄"),()=>loadCloudTasks(detail,detail.cloudPage-1)),older=button(ui("較早紀錄"),()=>loadCloudTasks(detail,detail.cloudPage+1)),reload=button(ui("重新查詢"),()=>loadCloudTasks(detail,detail.cloudPage));newer.disabled=detail.toolLoading||!detail.cloudPage;older.disabled=detail.toolLoading||!value.cursor;reload.disabled=!!detail.toolLoading;actions.append(newer,older,reload);content.append(actions);
  }else if(detail.kind==="performance"){
    const record=detail.record;$("detail-title").textContent=ui("效能診斷")+" · "+debugKind(record.kind);
    content.append(metadataList([[ui("檔案位置"),data.monitor?.debug?.path||ui("未寫入檔案")],[ui("程序累計 CPU (ms)"),fmt(record.process_cpu_ms)],[ui("程序記憶體"),memorySize(record.rss_bytes)],[ui("程序記憶體峰值"),memorySize(record.peak_rss_bytes)],[ui("序列化耗時 (ms)"),fmt(record.serialization_ms)],[ui("寫入耗時 (ms)"),fmt(record.write_ms)],[ui("保留工具紀錄"),fmt(record.retained_calls)],[ui("緩衝區 (bytes)"),fmt(record.buffer_bytes)],[ui("超出上限移除 (筆)"),fmt(record.trimmed_calls)],[ui("SSE 傳輸量 (bytes)"),fmt(record.transfer_bytes)],[ui("執行時間 (ms)"),fmt(record.uptime_ms)],[ui("工作階段"),record.session||"--"],[ui("版本"),record.revision||"--"]]));
    const phases=Object.entries(record.phase_metrics||{});if(phases.length)content.append(table([ui("階段"),ui("耗時 (ms)"),ui("CPU 時間 (ms)")],phases.map(([phase,metrics])=>{const row=node("tr");cell(row,collectionPhase(phase));valueCell(row,metrics.elapsed_ms);valueCell(row,metrics.cpu_ms);return row;})));
  }else if(detail.kind==="plugin"){
    const item=detail.plugin;$("detail-title").textContent=item.name||item.id;content.append(metadataList([["Plugins",item.name],[ui("供應商"),item.provider],[ui("版本"),item.version||ui("尚未提供")],[ui("設定狀態"),pluginStatus(item)],[ui("技能數"),fmt(item.skills_count)],[ui("MCP 來源"),fmt(item.mcp_count)]]),structuredPayload(ui("技能"),item.skills??ui("來源未提供技能清單")),structuredPayload(ui("MCP 來源"),item.mcp_servers??ui("來源未提供 MCP 清單")),structuredPayload(ui("外掛資料"),item));
  }else if(detail.kind==="schedule"){
    const item=detail.schedule,thread=scheduleThread(item),project=scheduleProject(item);$("detail-title").textContent=item.name||item.id;content.append(metadataList([[ui("狀態"),scheduleStatus(item.status)],[ui("類型"),item.kind||ui("未知")],[ui("下次執行"),item.next_run_at?when(item.next_run_at):ui("尚未提供")],[ui("最近執行"),item.last_run_at?when(item.last_run_at):ui("尚未執行")],[ui("執行位置"),labels.environment[item.execution_environment]||item.execution_environment||ui("未知")],["Model",item.model||ui("尚未提供")],[ui("Reasoning 等級"),item.reasoning_effort||ui("尚未提供")],[ui("最近執行狀態"),labels.status[item.last_run_status?.toLowerCase()]||item.last_run_status||ui("尚未執行")]]));if(thread)content.append(node("h4",ui("關聯對話")),threadLink(thread));else if(item.target_thread_id||item.last_thread_id)content.append(metadataList([["Thread ID",item.target_thread_id||item.last_thread_id]]));if(project)content.append(node("h4",ui("專案")),button(project.name||project.id,()=>openDetail({kind:"project",project}),"link"));content.append(structuredPayload(ui("排程設定"),{id:item.id,rrule:item.rrule||null,created_at:item.created_at,updated_at:item.updated_at}));
  }else if(detail.kind==="tool-duration-range"){
    $("detail-title").textContent=ui("工具耗時分布")+" · "+detail.label;content.append(node("p",ui("共 ")+fmt(detail.events.length)+ui(" 次"),"detail-total"),table([ui("呼叫時間"),ui("工具"),ui("內層工具"),ui("回傳時間"),ui("耗時 (ms)")],toolEventRows(detail.events),ui("工具呼叫紀錄")));
  }else if(detail.kind==="nested-tools"){
    $("detail-title").textContent=ui("exec 內辨識到的工具");const items=sorted(data.codex.nested_tools||{}),list=node("div",null,"tools");content.append(node("p",ui("工具種類")+" "+fmt(items.length)+" · "+ui("exec 辨識")+" "+fmt(items.reduce((sum,[,count])=>sum+count,0)),"detail-total"));list.append(...items.map(([tool,count])=>toolButton(tool,()=>openDetail({kind:"nested-tool",tool}),count)));content.append(list);
  }else if(detail.kind==="thread"||detail.kind==="thread-tools"){
    const t=data.codex.threads.find(item=>item.thread_id===detail.id)||detail.thread;detail.thread=t;
    $("detail-title").textContent=(detail.kind==="thread-tools"?ui("工具明細 · "):"")+title(t);
    if(detail.kind==="thread"){
      const purposes=threadPurposes(t);if(purposes.length)content.append(metadataList([[ui("已觀察用途"),purposes.join(" · "),ui("依已記錄的工具與排程資訊顯示, 不代表目前模式或 Goal 狀態")]]));
      content.append(metadataList([["Thread ID",t.thread_id],[ui("對話建立時間"),when(t.created_at)],[ui("Token 更新時間"),when(t.token_updated_at)],[ui("類型"),labels.type[t.activity_type]||ui("未知")],[ui("執行位置"),labels.environment[t.environment]||ui("未知")],[ui("專案"),t.project_name||t.project_id||(t.project_scope==="none"?ui("無專案"):ui("未知"))],[ui("活動來源"),labels.trigger[t.trigger]||ui("未知")],[ui("排程綁定"),t.has_schedule==null?ui("未知"):ui(t.has_schedule?"有":"無")],[ui("狀態"),statusBadge(t)],[ui("Model"),t.model||"--"],[ui("Reasoning 等級"),reasoningBadge(t.reasoning_effort)],[ui("Model 設定更新時間"),when(t.context_updated_at)]]));
      content.append(metadataList([[ui("狀態確認時間"),when(t.status_updated_at)],[ui("資料來源"),t.event_only?ui("操作或診斷紀錄中的對話 ID"):t.metadata_only?ui("本機對話目錄"):ui("Codex session 與本機目錄")],[ui("狀態來源"),t.status_source==="session_lifecycle"?ui("工作開始 / 完成事件"):t.status_source==="catalog_status"?ui("本機目錄狀態"):t.status_source==="cached_lifecycle"?ui("最近確認的工作事件"):t.status_backfill_pending?ui("正在回查較早的工作事件"):ui("來源未提供狀態")]]));
      const project=projectRows().find(item=>item.id===t.project_id);if(project)content.append(button(ui("查看專案")+" · "+(project.name||project.id),()=>openDetail({kind:"project",project})));
      if(t.metadata_only)content.append(node("p",ui(t.event_only?"目前只取得紀錄中的對話 ID, 尚未載入對應的對話資訊":t.activity_type==="chat"?"這筆雲端對話的資料來自本機目錄. 可取得的欄位依本機目錄資料":"目前只取得對話目錄資料, 尚未載入對應的 session"),"muted"));
      const executionLabels={model_provider:"供應商",cli_version:ui("Codex 版本"),originator:ui("執行程式"),history_mode:ui("歷史紀錄模式"),approval_policy:ui("操作審核模式"),sandbox_mode:ui("沙盒模式"),collaboration_mode:ui("協作模式"),context_window:ui("Context window (tokens)"),git_branch:ui("紀錄時的 Git 分支"),git_commit:ui("紀錄時的 Git commit"),parent_thread_id:ui("上層 Thread ID"),agent_nickname:ui("Agent 名稱"),agent_role:ui("Agent 角色"),service_tier:ui("服務等級"),reasoning_summary:ui("Reasoning 摘要模式"),approvals_reviewer:ui("操作審核來源")},execution=Object.entries(t.execution||{}).map(([key,value])=>[executionLabels[key]||key,typeof value==="number"?fmt(value):value]);
      if(execution.length)content.append(node("h4",ui("執行設定")),metadataList(execution));
      content.append(metadataList([[ui("工作總耗時 (秒)"),fmt(t.task_duration_ms==null?null:Math.round(t.task_duration_ms/100)/10)],[ui("已取得起訖的工作次數"),fmt(t.task_runs)]]));
      content.append(node("h4",ui("Token 用量 (tokens)")),metadataList(Object.entries({...tokenLabels,cache_write_input_tokens:ui("快取寫入 Token")}).map(([key,label])=>[label,fmt(t.tokens?.[key])])),node("h4",ui("工具使用 (次)")));
    }else content.append(threadLink(t,ui("查看對話細節")));
    const counts=node("div",null,"tools");
    for(const [tool,count]of sorted(t.tools)){const el=toolButton(tool,()=>openDetail({kind:"tool",tool,ids:[t.thread_id]}),count);counts.append(el);}
    content.append(counts,node("p",ui("工具種類 ")+fmt(Object.keys(t.tools||{}).length),"muted"));
    if(Object.keys(t.nested_tools||{}).length){const nested=node("div",null,"tools");for(const [tool,count]of sorted(t.nested_tools)){const el=toolButton(tool,()=>openDetail({kind:"nested-tool",tool,ids:[t.thread_id]}),count);nested.append(el);}content.append(node("h4",ui("exec 內辨識到的工具")),nested);}
    if(t.tool_events?.length)content.append(node("h4",ui("工具呼叫紀錄")),table([ui("呼叫時間"),ui("工具"),ui("內層工具"),ui("回傳時間"),ui("耗時 (ms)")],toolEventRows(t.tool_events.map(event=>({...event,thread_id:t.thread_id})))));
    content.append(node("h4",ui("檔案讀寫紀錄")));const files=[...(t.file_reads||[]),...(t.file_changes||[])];
    if(files.length)content.append(table([ui("時間"),ui("操作"),ui("檔案位置"),ui("工具"),ui("紀錄方式"),ui("工具回傳時間"),ui("耗時 (ms)")],fileRows(files,false)));else content.append(node("p",ui("無"),"empty"));
    const threadErrors=(data.errors?.events||[]).filter(e=>e.thread_id===t.thread_id);if(threadErrors.length)content.append(node("h4",ui("錯誤與警告")),table([ui("時間"),ui("等級"),ui("類型"),ui("對話"),ui("專案"),ui("來源"),ui("工具"),ui("錯誤說明"),ui("代碼")],errorRows(threadErrors)));
    appendThreadMcp(content,t);
    if(detail.kind==="thread"){
      content.append(node("h4","Context"),node("section",ui("目前對話的訊息、代理傳送內容與思考摘要"),"thread-context"),node("h4",ui("代理訊息")),node("p",agentRole(t)+" · "+title(t),"muted"));
      agentRelations(content,t);const messages=t.agent_messages||[];if(messages.length)content.append(table([ui("時間"),ui("操作"),ui("傳送者"),ui("接收者"),ui("子工作名稱"),ui("方向"),ui("紀錄方式")],agentMessageRows(messages,t),ui("代理訊息")));else content.append(node("p",ui(t.status_backfill_pending?"代理訊息仍在整理中":"目前範圍沒有代理訊息紀錄"),"empty"));
    }
  }else if(detail.kind==="context"||detail.kind==="agent-message"){
    renderCommunicationDetail(content,detail);
  }else if(detail.kind==="dot"){
    const event=detail.event,thread=threadIndex.get(event.thread_id);$("detail-title").textContent="Dots · "+ui(event.activity_type==="dot"?"活動明細":"產出明細");content.append(metadataList([[ui("活動時間"),when(event.timestamp)],[ui("執行位置"),event.environment==="cloud"||thread?.environment==="cloud"?ui("雲端"):computerName(event.host_id)],[ui("產出類型"),event.artifact_type||ui(event.activity_type==="dot"?"Dot 活動":"產出")],["Thread ID",event.thread_id||"--"]]));if(thread)content.append(threadLink(thread,ui("查看對話細節")));
  }else if(detail.kind==="dot-computer"){
    const item=detail.computer;$("detail-title").textContent="Dots · "+computerName(item.host_id);content.append(metadataList([[ui("最近活動"),when(item.last_activity_at)],[ui("對話數"),fmt(item.thread_count)],[ui("連線狀態"),ui(item.connection_status==="connected"?"已連線":"尚無連線紀錄")],["Host ID",item.host_id]]));const items=(data.codex.dots?.activity||[]).filter(event=>event.host_id===item.host_id);content.append(table([ui("活動時間"),ui("對話"),ui("類型")],items.map(event=>{const row=node("tr");cell(row,when(event.timestamp));eventThreadCell(row,event);cell(row,ui(event.activity_type==="output"?"產出":"Dot 活動"));return clickableRow(row,()=>openDetail({kind:"dot",event}));}),ui("近期活動")));
  }else if(detail.kind==="cli-versions"){
    $("detail-title").textContent=ui("Codex CLI (紀錄)");const list=node("div",null,"version-list");for(const version of detail.versions)list.append(node("div",version,"mono"));content.append(node("p",ui("已載入對話紀錄中使用過的 Codex CLI 版本"),"muted"),list);
  }else if(detail.kind==="worktree"){
    const item=detail.worktreeContent||detail.worktree,threads=(data.codex.threads||[]).filter(thread=>(item.thread_ids||[]).includes(thread.thread_id));$("detail-title").textContent=item.name;content.append(node("p",ui("工作樹資訊以最近檢查為準, 不套用活動時間範圍. 關聯對話依已載入的工作目錄辨識"),"muted"),metadataList([[ui("工作樹位置"),item.path||ui(detail.worktreeError?"無法讀取":"讀取中")],[ui("分支"),item.branch||(item.detached?"Detached HEAD":"--")],["HEAD",item.commit||"--"],[ui("狀態"),worktreeStatus(item)],[ui("來源"),ui(item.managed?"Codex 管理":"Git 登錄")],[ui("最近檢查時間"),when(item.checked_at).replaceAll("\n"," ")]]));if(detail.worktreeError)content.append(node("p",detail.worktreeError,"empty"));const projects=projectRows().filter(project=>(item.project_ids||[]).includes(project.id));if(projects.length){const links=node("div",null,"project-related-links");for(const project of projects){const name=project.name||project.id,duplicates=projects.filter(value=>(value.name||value.id)===name),duplicate=duplicates.length>1;let length=Math.min(8,project.id.length);while(length<project.id.length&&duplicates.some(value=>value.id!==project.id&&value.id.slice(0,length)===project.id.slice(0,length)))length++;const link=button(name+(duplicate?" · "+project.id.slice(0,length):""),()=>openDetail({kind:"project",project}),"link");bindHelp(link,project.id);links.append(link);}content.append(metadataList([[ui("專案"),links]]));}content.append(node("h4",ui("關聯對話")));if(threads.length)content.append(table([ui("對話"),ui("狀態"),ui("模型"),ui("最近活動")],threads.map(thread=>{const row=node("tr");cell(row).append(threadLink(thread));cell(row).append(statusBadge(thread));cell(row,thread.model||"--");cell(row,when(thread.updated_at));return row;})));else content.append(node("p",ui("目前載入範圍沒有可辨識的關聯對話"),"empty"));
  }else if(detail.kind==="project"){
    const project=detail.project,threads=(data.codex.threads||[]).filter(thread=>thread.project_id===project.id);$("detail-title").replaceChildren(projectIdentity(project));content.append(metadataList([["Project ID",project.id],[ui("類型"),projectKind(detail.projectContent||project)],[ui("已載入對話"),fmt(threads.length)]]));if(detail.projectError)content.append(node("p",detail.projectError,"empty"));else if(!detail.projectLoaded)content.append(loadingContent(ui("專案設定")));else{const folders=detail.projectContent?.folders||[];if(folders.length){const list=node("ul",null,"project-folders");for(const folder of folders)list.append(node("li",typeof folder==="string"?folder:folder.path||folder.name,"mono path-cell"));content.append(node("h4",ui("可使用的資料夾")),list);}else content.append(node("p",ui("來源未提供資料夾設定"),"muted"));}content.append(projectInstructions(detail),node("h4",ui("所屬對話")));if(threads.length&&projectThreadTree(content,detail,threads)){}else if(threads.length)content.append(table([ui("對話"),ui("狀態"),ui("模型"),ui("最近活動")],threads.map(thread=>{const row=node("tr");cell(row).append(threadLink(thread));cell(row).append(statusBadge(thread));cell(row,thread.model||"--");cell(row,when(thread.updated_at));return row;})));else content.append(node("p",ui("目前載入範圍沒有所屬對話"),"empty"));
  }else if(detail.kind==="instructions"){
    $("detail-title").textContent=detail.scope==="global"?ui("全域 AGENTS.md"):(detail.project.name||detail.project.id)+" · AGENTS.md";renderInstructions(content,detail);
  }else if(detail.kind==="tool"||detail.kind==="nested-tool"){
    const nested=detail.kind==="nested-tool",key=nested?"nested_tools":"tools",threads=(data.codex.threads||[]).filter(t=>(!detail.ids||detail.ids.includes(t.thread_id))&&t[key]?.[detail.tool]);
    $("detail-title").textContent=(nested?ui("exec 內層工具 · "):ui("工具明細 · "))+detail.tool;
    purposeBlock(content,detail.tool);
    content.append(node("p",ui("共 ")+fmt(threads.reduce((sum,t)=>sum+t[key][detail.tool],0))+(nested?ui(" 處辨識紀錄"):ui(" 次"))+" · "+fmt(threads.length)+ui(" 個對話"),"detail-total"));
    content.append(table([ui("對話"),nested?ui("辨識數量"):ui("使用次數")],threads.map(t=>{const row=node("tr");cell(row).append(threadLink(t));cell(row,fmt(t[key][detail.tool]));return row;}),ui("相關對話")));
    const events=threads.flatMap(t=>(t.tool_events||[]).filter(e=>nested?e.nested_tools?.[detail.tool]:e.tool===detail.tool).map(event=>({...event,thread_id:t.thread_id}))).sort((a,b)=>(b.timestamp||"").localeCompare(a.timestamp||""));
    if(events.length)content.append(table([ui("呼叫時間"),ui("工具"),ui("內層工具"),ui("回傳時間"),ui("耗時 (ms)")],toolEventRows(events),ui("工具呼叫紀錄")));
  }else if(detail.kind==="tool-call"){
    const event=detail.event;$("detail-title").textContent=event.tool+" · "+ui("執行內容");
    content.append(toolExecutionSection(detail));
    const info=node("tr");cell(info,when(event.timestamp));cell(info,when(event.completed_at));valueCell(info,event.duration_ms);cell(info,event.call_id,"mono");content.append(table([ui("呼叫時間"),ui("工具回傳時間"),ui("工具耗時 (ms)"),"Call ID"],[info],ui("執行資訊"),"detail:tool-call:info"));
    const files=(data.codex.file_activity?.events||[]).filter(file=>file.thread_id===event.thread_id&&file.call_id===event.call_id);if(files.length)content.append(table([ui("操作"),ui("檔案位置"),ui("工具回傳時間"),ui("耗時 (ms)")],files.map(file=>{const row=node("tr");cell(row).append(tag(fileLabels[file.operation]||file.operation));cell(row,fileLocation(file),"mono path-cell");cell(row,when(file.completed_at));valueCell(row,file.duration_ms);return clickableRow(row,()=>openDetail({kind:"file",event:file}));}),ui("相關檔案"),"detail:tool-call:files"));
  }else if(detail.kind==="operation"){
    const event=detail.event;$("detail-title").textContent=event.operation;
    content.append(metadataList([[ui("呼叫時間"),when(event.timestamp)],[ui("工具回傳時間"),when(event.completed_at)],[ui("工具耗時 (ms)"),fmt(event.duration_ms)],[ui("工作目錄名稱"),event.repository||ui("未知")],[ui("工具 Call ID"),event.call_id]]));
    if((data.codex.git?.events||[]).some(item=>item.thread_id===event.thread_id&&item.call_id===event.call_id&&item.operation===event.operation)){
      content.append(node("h4",ui("Git 指令")),!detail.gitLoaded&&!detail.gitError?loadingContent(ui("Git 指令")):codePayload(detail.gitError||(!detail.gitLoaded?ui("讀取內容中"):(detail.gitContent?.commands||[]).join("\n")||"--"),"shell"));
      content.append(structuredPayload(ui(detail.gitContent?.output_scope==="outer_scope"?"外層工具回覆":"Git 回覆"),detail.gitError||(!detail.gitLoaded?ui("讀取內容中"):detail.gitContent?.output??"--")));
      if(detail.gitContent?.output_scope==="outer_scope")content.append(node("p",ui("整次工具呼叫的合併輸出"),"muted"));
      if(detail.gitContent?.truncated)content.append(node("p",ui("顯示前 32,768 字元"),"muted"));
    }
    if((data.codex.checks||[]).some(item=>item.thread_id===event.thread_id&&item.call_id===event.call_id&&item.operation===event.operation)){
      content.append(node("h4",ui("驗證指令")),!detail.checkLoaded&&!detail.checkError?loadingContent(ui("驗證指令")):codePayload(detail.checkError||(!detail.checkLoaded?ui("讀取內容中"):(detail.checkContent?.commands||[]).join("\n")||ui("來源未記錄驗證指令")),"shell"));
      content.append(structuredPayload(ui("送出內容"),detail.checkContent?.request??ui(detail.checkLoaded?"來源未記錄送出內容":"讀取內容中")),structuredPayload(ui(detail.checkContent?.output_scope==="outer_scope"?"外層工具回覆":"驗證回覆"),detail.checkError||detail.checkContent?.output||detail.checkContent?.response||ui(detail.checkLoaded?"來源未記錄回傳內容":"讀取內容中")));
    }
    const t=data.codex.threads.find(item=>item.thread_id===event.thread_id);if(t)content.append(threadLink(t,ui("查看對話 · ")+title(t)));
  }else if(detail.kind==="file"){
    const e=detail.event;if(detail.fileMetadataError)content.append(node("p",detail.fileMetadataError,"muted"));else if(detail.fileMetadata?.health&&detail.fileMetadata.health!=="ok")content.append(node("p",ui(detail.fileMetadata.health==="missing"?"檔案已不存在":detail.fileMetadata.health==="rejected"?"此檔案不提供本機資訊":"無法讀取檔案資訊"),"muted"));$("detail-title").textContent=ui("檔案操作 · ")+(fileLabels[e.operation]||e.operation);
    content.append(metadataList([[ui("檔案位置"),fileLocation(e)],[ui("目前檔案大小 (bytes)"),fmt(detail.fileMetadata?.bytes)],[ui("讀取量 (bytes)"),fmt(e.read_bytes)],[ui("寫入量 (bytes)"),fmt(e.write_bytes)],[ui("送出文字大小 (UTF-8 bytes)"),fmt(e.submitted_utf8_bytes)],[ui("讀寫範圍"),Object.entries(e.range||{}).map(([key,value])=>key+": "+value).join(", ")||"--"],[ui("紀錄中的路徑"),e.path],[ui("工作目錄"),e.workdir||"--"],[ui("紀錄方式"),e.nested?ui("exec 程式碼中的呼叫位置"):ui("工具呼叫")],[ui("呼叫時間"),when(e.timestamp)],[ui("工具回傳時間"),when(e.completed_at)],[ui("最後更新時間"),when(detail.fileMetadata?.modified_at)],[ui("耗時 (ms)"),fmt(e.duration_ms)],[ui("exec 整次耗時 (ms)"),fmt(e.container_duration_ms)],["Call ID",e.call_id]]));
    if(e.thread_id&&e.call_id)content.append(toolExecutionSection(detail));
    content.append(node("h4",ui("工具用途")));purposeBlock(content,e.tool);const t=data.codex.threads.find(t=>t.thread_id===e.thread_id);if(t)content.append(threadLink(t,ui("查看對話 · ")+title(t)));
  }else if(detail.kind==="skill"){
    $("detail-title").textContent=ui("技能讀取 · ")+detail.skill;
    const events=(data.codex.skills?.events||[]).filter(event=>event.skill===detail.skill);
    if(detail.event)content.append(metadataList([[ui("讀取時間"),when(detail.event.timestamp)],["Thread ID",detail.event.thread_id],["Call ID",detail.event.call_id]]));
    content.append(node("p",fmt(data.codex.skills?.counts?.[detail.skill]||0)+ui(" 次讀取"),"detail-total"));
    content.append(node("h4",ui("技能檔案")));
    if(!detail.event)content.append(node("p",ui("選擇讀取紀錄以查看文件"),"muted"));
    else if(!detail.documents){content.append(node("p",detail.documentError||ui("讀取文件中"),"empty"));if(!detail.documentError&&!detail.documentLoading)loadSkillDocuments(detail);}
    else if(!detail.files?.length)content.append(node("p",ui("找不到這個技能的本機文件"),"empty"));
    else{
      if(detail.root)content.append(metadataList([[ui("技能位置"),detail.root]]));
      const kinds={document:ui("文件"),python:ui("Python 腳本"),file:ui("其他檔案")};
      const openFile=file=>openDetail({kind:"skill-file",skill:detail.skill,event:detail.event,fileInfo:file,files:detail.files,root:detail.root,documents:detail.documents,documentPath:file.relative_path});
      if(!skillFileTree(content,detail,openFile))content.append(table([ui("更新時間"),ui("檔案"),ui("檔案位置"),ui("類型"),ui("大小 (bytes)")],detail.files.map(file=>{const row=node("tr");cell(row,when(file.modified_at));cell(row,null,"path-cell").append(button(file.relative_path,()=>openFile(file),"link mono"));cell(row,file.path,"path-cell mono");cell(row).append(tag(kinds[file.kind]||file.kind),file.format?tag(file.format.toUpperCase()):node("span"));valueCell(row,file.bytes);return row;}),ui("技能檔案")));
      if(detail.filesTruncated)content.append(node("p",ui("檔案較多, 清單顯示目前掃描到的項目"),"muted"));

    }
    content.append(node("h4",ui("近期讀取紀錄")),table([ui("讀取時間"),ui("對話"),ui("專案"),ui("工具"),"Call ID"],events.map(event=>{const row=node("tr"),tool=event.tool||(threadIndex.get(event.thread_id)?.tool_events||[]).find(item=>item.call_id===event.call_id)?.tool;cell(row,when(event.timestamp));eventThreadCell(row,event);projectCell(row,event);cell(row,tool||"--","mono");cell(row,event.call_id||"--","mono");return clickableRow(row,()=>openDetail({kind:"skill",skill:event.skill,event}));})));

  }else if(detail.kind==="skill-file"){
    const file=detail.fileInfo,selected=detail.documents?.find(item=>item.relative_path===detail.documentPath);$("detail-title").textContent=detail.skill+" · "+file.relative_path;
    content.append(metadataList([[ui("檔案位置"),file.path],[ui("最後更新時間"),when(selected?.modified_at||file.modified_at)],[ui("大小 (bytes)"),fmt(file.bytes)],[ui("讀取大小 (bytes)"),fmt(selected?.read_bytes)],["SHA-256",selected?.sha256||"--"]]));
    if(detail.documentLoading)content.append(node("p",ui("讀取文件中"),"empty"));else if(detail.documentError)content.append(node("p",detail.documentError,"empty"));else if(selected){content.append(documentPayload(selected.text,file.format));if(selected.truncated)content.append(node("p",ui("文件較長, 顯示前段內容"),"muted"));}else content.append(node("p",ui("此檔案提供位置與大小資訊"),"muted"));
  }else if(detail.kind==="usage-model"){
    const threads=(data.codex.threads||[]).filter(thread=>(thread.model||"unknown")===detail.model);$("detail-title").textContent=ui("模型用量分析")+" · "+(detail.model==="unknown"?ui("未知"):detail.model);
    content.append(metadataList([[ui("對話數"),fmt(threads.length)],[ui("有 Token 資料的對話"),fmt(threads.filter(thread=>Object.values(thread.tokens||{}).some(Number.isFinite)).length)]]));
    content.append(table([ui("最近活動時間"),ui("對話"),ui("專案"),...Object.values(tokenLabels)],threads.map(thread=>{const row=node("tr");cell(row,when(thread.updated_at));cell(row).append(threadLink(thread));projectCell(row,thread);for(const key of Object.keys(tokenLabels))valueCell(row,thread.tokens?.[key]);return clickableRow(row,()=>openDetail({kind:"thread",id:thread.thread_id,thread}));}),ui("對話用量"),"detail:usage:"+detail.model));
  }else if(detail.kind==="file-group"){
    $("detail-title").textContent=ui("檔案讀寫明細");content.append(metadataList([[ui("檔案位置"),detail.path],[ui("操作次數"),fmt(detail.items.length)]]),table([ui("時間"),ui("對話"),ui("專案"),ui("操作"),ui("檔案位置"),ui("工具"),ui("紀錄方式"),ui("工具回傳時間"),ui("耗時 (ms)")],fileRows(detail.items),ui("檔案操作紀錄"),"detail:file-group"));
  }else if(detail.kind==="web-reference"){
    $("detail-title").textContent=ui("網路參考明細");const items=detail.items;
    content.append(metadataList([[ui("網址或網站"),detail.key],[ui("參考次數"),fmt(items.length)],[ui("涉及對話"),fmt(new Set(items.map(item=>item.thread_id)).size)],[ui("首次參考"),when(items.map(item=>item.timestamp).sort()[0])],[ui("最近參考"),when(items.map(item=>item.timestamp).sort().at(-1))]]));
    content.append(table([ui("時間"),ui("對話"),ui("參考網址"),ui("來源"),ui("操作")],items.map(item=>{const row=node("tr");cell(row,when(item.timestamp));eventThreadCell(row,item);const link=node("a",item.url,"mono");link.href=item.url;link.target="_blank";link.rel="noopener noreferrer";cell(row,null,"path-cell").append(link);cell(row,item.reference_source);cell(row,(item.metadata?.operations||[]).join(", ")||item.tool);return clickableRow(row,()=>openDetail({kind:"mcp",event:item}));}),ui("網路活動紀錄"),"detail:web-reference"));
  }else if(detail.kind==="error"){
    const e=detail.event;$("detail-title").textContent=errorReason(e);
    content.append(metadataList([[ui("時間"),when(e.timestamp)],[ui("等級"),severityTag(e.severity)],[ui("類型"),errorCategories[e.category]||e.category],[ui("來源"),errorSources[e.source]||e.source],[ui("代碼"),e.code||"--"],[ui("錯誤類型"),e.error_type||"--"],[ui("來源模組"),e.module||"--"],[ui("操作"),e.method||"--"],["HTTP status",fmt(e.http_status)],[ui("命令回傳代碼"),fmt(e.exit_code)],["Thread ID",e.thread_id||"--"],["Call ID",e.call_id||"--"]]));
    if(e.content_id){content.append(node("h4",ui("錯誤內容")),structuredPayload(ui("紀錄內容"),detail.errorContent?.text??detail.errorContentError??ui(detail.errorLoaded?"來源內容已無法取得":"讀取內容中")));}
    const causeNames=editableLabels({rate_limit:"請求超過速率限制",quota_exceeded:"額度不足",authentication_failed:"認證失敗",permission_denied:"權限不足",connection_refused:"連線遭拒",timeout:"請求逾時",stream_interrupted:"回應串流中斷",invalid_response:"回應格式無效"});
    content.append(node("h4",ui("錯誤內容與追蹤")),metadataList([[ui("失敗原因"),causeNames[e.cause]||errorReason(e)],[ui("來源檔案"),e.file||"--"],[ui("紀錄 ID"),fmt(e.record_id)],["Request ID",e.request_id||"--"],["Trace ID",e.trace_id||"--"],[ui("重試次數"),fmt(e.attempt)],[ui("紀錄保留方式"),ui("最近 24 小時摘要")]]));
    const trace=Object.fromEntries(Object.entries(e).filter(([key])=>!["thread_name","project_name"].includes(key))),copy=button(ui("複製追蹤資料"),async()=>{try{await navigator.clipboard.writeText(JSON.stringify(trace,null,2));feedback("action-message",ui("追蹤資料已複製"));}catch{feedback("action-message",ui("剪貼簿無法寫入"),"error");}});content.append(copy);
    const logSource=(data.logs?.sources||[]).find(source=>source.source===e.source);if(logSource)content.append(button(ui("查看來源狀態"),()=>openDetail({kind:"log-source",source:logSource})));
    if(e.tool){const full=e.server?"mcp__"+e.server+"__"+e.tool:e.tool;content.append(node("h4",ui("工具用途")));purposeBlock(content,full);}
    const t=threadIndex.get(e.thread_id);if(t)content.append(threadLink(t,ui("查看對話 · ")+title(t)));
    const mcp=(data.mcp?.events||[]).find(item=>item.thread_id===e.thread_id&&item.call_id===e.call_id&&item.server===e.server);if(mcp)content.append(button(ui("查看 MCP 操作"),()=>openDetail({kind:"mcp",event:mcp})));
  }else if(detail.kind==="mcp-source"){
    const source=(data.mcp?.servers||[]).find(item=>item.server===detail.server),events=(data.mcp?.events||[]).filter(event=>event.server===detail.server);$("detail-title").textContent=detail.server;
    if(source){
      const head=node("div",null,"source-detail-head"),tags=node("div",null,"tag-line");tags.append(...mcpTags(source,events),connectionBadge(source),tag(source.enabled?source.origin==="configured"?ui("已設定"):ui("有紀錄"):ui("已關閉"),source.enabled?"configured":"disabled"));
      head.append(tags,button(ui("本地文件與設定"),()=>{const server=detail.server;$("detail-dialog").close();mcpSection="files";navigateToMcpSource(server);},"link"),button(ui("查看來源頁面"),()=>{const server=detail.server;$("detail-dialog").close();navigateToMcpSource(server);},"source-open"));
      content.append(node("p",source.description||ui("來源尚未提供說明"),"tool-purpose"));content.append(metadataList([[ui("設定檔位置"),data.mcp.configuration?.location||"--"],[ui("說明檔案位置"),source.description_file||"--"]]));if(source.description_source)content.append(metadataList([[ui("說明來源"),source.description_source==="config"?ui("Codex 設定"):source.description_source]]));
      content.append(metadataList([[ui("工具呼叫"),fmt(source.calls)],[ui("exec 辨識"),fmt(source.recognized)],[ui("已提供結果"),fmt(source.known_status)],...source.known_status?[[ui("錯誤"),fmt(source.errors)]]:[]]),head);
      const times=[];if(source.connection?.last_response_at)times.push([ui("最後回應"),when(source.connection.last_response_at)]);if(source.connection?.pending_calls)times.push([ui("等待回應"),fmt(source.connection.pending_calls)]);if(times.length)content.append(metadataList(times));
    }
    if(data.mcp?.telemetry?.[detail.server])content.append(telemetryPanel(detail.server,data.mcp.telemetry[detail.server]));
    const metrics=mcpMetrics(events,"detail:source:"+detail.server);if(metrics)content.append(metrics);if(events.length)content.append(node("h4",ui("操作紀錄")),table([ui("時間"),ui("工具"),ui("結果"),ui("耗時 (ms)"),ui("操作摘要")],events.map(event=>{const row=node("tr");cell(row,when(event.timestamp));cell(row,event.tool,"mono");cell(row,labels.status[event.result?.status]||event.result?.status||"--");valueCell(row,event.duration_ms);cell(row,mcpBrief(event));return clickableRow(row,()=>openDetail({kind:"mcp",event}));}),ui("操作紀錄"),"detail:source:"+detail.server+":events"));
  }else if(detail.kind==="mcp-file"){
    renderMcpDocument(content,detail);
  }else if(detail.kind==="mcp"){
    const e=detail.event,full=e.server==="web"?"web__run":"mcp__"+e.server+"__"+e.tool;
    $("detail-title").textContent=e.server+" · "+e.tool;purposeBlock(content,full);
    content.append(metadataList([[ui("來源"),e.server],[ui("分類"),ui(data.mcp.categories[e.category])||e.category],[ui("紀錄方式"),e.nested?ui("exec 程式碼中的呼叫位置"):ui("工具呼叫")],[ui("時間"),when(e.timestamp)],[ui("回傳時間"),when(e.completed_at)],[ui("耗時 (ms)"),fmt(e.duration_ms)],[ui("exec 整次耗時 (ms)"),fmt(e.container_duration_ms)],[ui("結果"),labels.status[e.result?.status]||e.result?.status||ui("未知")],["Call ID",e.call_id]]));
    const source=(data.mcp?.servers||[]).find(item=>item.server===e.server);if(source){content.append(node("h4",ui("來源使用摘要")),metadataList([[ui("工具呼叫"),fmt(source.calls)],[ui("exec 辨識"),fmt(source.recognized)],[ui("工具已回傳"),fmt(source.returned)],[ui("已提供結果"),fmt(source.known_status)],...source.known_status?[[ui("錯誤"),fmt(source.errors)]]:[],...Number.isFinite(source.average_ms)?[[ui("平均耗時 (ms)"),fmt(source.average_ms)]]:[],...Number.isFinite(source.p99_ms)?[["P99 (ms)",fmt(source.p99_ms)]]:[],[ui("最近活動"),when(source.last_at)]]));const report=data.mcp.telemetry?.[e.server];if(report)content.append(telemetryPanel(e.server,report,"summary"));}
    const names={format:ui("文件格式"),ocr_mode:ui("OCR 模式"),write:ui("寫入設定"),write_output:ui("寫出文件"),max_files:ui("檔案數量上限"),written:ui("已寫入"),truncated:ui("內容截斷"),content_chars:ui("文字長度 (字元)"),ocr_status:ui("OCR 結果"),ocr_eligible_items:ui("待處理 OCR 項目"),ocr_processed_items:ui("已處理 OCR 項目"),ocr_omitted_items:ui("省略 OCR 項目"),ocr_errors:ui("OCR 錯誤數"),changed_files:ui("差異檔案數"),only_in_source_files:ui("只在來源的檔案數"),only_in_target_files:ui("只在目標的檔案數"),evidence_runs:ui("驗證紀錄數"),checks_passed:ui("檢查通過數"),checks_failed:ui("檢查失敗數"),checks_skipped:ui("略過檢查數"),findings:ui("發現項目數"),findings_critical:"Critical",findings_high:"High",findings_medium:"Medium",findings_low:"Low",retries:ui("重試次數"),http_attempts:ui("HTTP 嘗試次數"),input_tokens:"Input tokens",output_tokens:"Output tokens"};
    const selected={...e.metadata,...e.result},items=Object.entries(selected).filter(([key,v])=>!["references","resources","status"].includes(key)&&["string","boolean","number"].includes(typeof v)).map(([key,v])=>[names[key]||key,typeof v==="boolean"?(v?ui("是"):ui("否")):typeof v==="number"?fmt(v):labels.status[v]||v]);
    content.append(node("h4",ui("輸入與輸出")));if(detail.mcpError)content.append(node("p",detail.mcpError,"empty"));else if(!detail.mcpLoaded)content.append(loadingContent(ui("輸入與輸出")));else{content.append(structuredPayload(ui(detail.mcpContent?.request_source==="recorded_expression"?"記錄的呼叫程式碼":"送出內容"),detail.mcpContent?.request??ui(detail.mcpContent?.content_status==="pending"?"正在回補較早的工具明細, 稍後可重新開啟":"本機紀錄未提供可解析的輸入")),structuredPayload(ui(detail.mcpContent?.response_scope==="containing_tool_call"?"外層工具回覆":"MCP 回傳"),detail.mcpContent?.response??ui(detail.mcpContent?.content_status==="pending"?"正在回補較早的工具明細, 稍後可重新開啟":"本機紀錄未提供回傳內容")));if(detail.mcpContent?.request_source==="recorded_expression")content.append(node("p",ui("參數包含動態值, 顯示來源程式碼, 實際送出值未記錄"),"muted"));if(detail.mcpContent?.response_scope==="containing_tool_call")content.append(node("p",ui("整次工具呼叫的合併輸出"),"muted"));if(detail.mcpContent?.truncated)content.append(node("p",ui("顯示內容已達長度上限"),"muted"));}
    if(items.length)content.append(node("h4",ui("操作摘要")),metadataList(items));
    const ids=Object.entries(e.metadata?.resources||{});if(ids.length)content.append(node("h4",ui("資源 ID")),metadataList(ids));
    const t=data.codex.threads.find(t=>t.thread_id===e.thread_id);if(t)content.append(threadLink(t,ui("查看對話 · ")+title(t)));
    const urls=[...new Set([...(e.metadata?.references||[]),...(e.result?.references||[])])];if(urls.length)content.append(window.WorkbenchUI.disclosureList(ui("參考網址")+" ("+fmt(urls.length)+ui(" 個")+")",urls.map(referenceLink)));
  }
  if(detail.kind==="source-record"){const {server,record}=detail;$("detail-title").textContent=server+" · "+ui("來源紀錄");content.append(metadataList(telemetryFields(record).map(([key,value])=>[metricLabel(key),telemetryValue(value)])));for(const [key,value]of Object.entries(record))if(Array.isArray(value)&&value.length){const fields=[...new Set(value.flatMap(item=>telemetryFields(item).map(([key])=>key)))];content.append(node("h4",metricLabel(key)),table(fields.map(metricLabel),value.map(item=>{const row=node("tr");for(const field of fields)cell(row,telemetryValue(item[field]));return row;}),metricLabel(key),"source:"+server+":"+key));}}
  if(detail.kind==="model-api"){
    const e=detail.event;$("detail-title").textContent=ui("模型 API 紀錄");
    content.append(metadataList([[ui("時間"),when(e.timestamp)],[ui("紀錄類型"),ui(modelApiKinds[e.event_kind]||"未知")],[ui("狀態"),ui(modelApiStatuses[e.status]||"未知")],["Model",e.model||"--"],[ui("供應商"),e.provider||"--"],[ui("傳輸方式"),e.transport||"--"],[ui("API 路徑"),e.endpoint||"--"],["Request ID",e.request_id||"--"],["Trace ID",e.trace_id||"--"],["Turn ID",e.turn_id||"--"],["HTTP status",fmt(e.http_status)],[ui("來源耗時 (ms)"),fmt(e.duration_ms)],["Input Token",fmt(e.input_tokens)],["Output Token",fmt(e.output_tokens)],["Total Token",fmt(e.total_tokens)],[ui("來源重試次數"),fmt(e.retries)],[ui("來源"),logSource(e.source)],[ui("模組"),e.module||"--"],[ui("檔案"),e.file||"--"],[ui("紀錄 ID"),fmt(e.record_id)]]));
    if(e.thread_id)content.append(threadLink(threadIndex.get(e.thread_id)||{...e,metadata_only:true,event_only:true},ui("查看對話")));
    content.append(node("p",ui("HTTP 耗時與 WebSocket 傳送時間分開列出, 單次用量使用呼叫紀錄中的 Token"),"muted"));
  }
  if(detail.kind==="log"){
    const e=detail.event;$("detail-title").textContent=logMessage(e);
    content.append(metadataList([[ui("時間"),when(e.timestamp)],[ui("等級"),severityTag(e.severity)],[ui("來源"),logSource(e.source)],[ui("模組"),e.module||"--"],[ui("代碼"),e.code||"--"],[ui("操作"),e.method||e.tool||ui("未知")],[ui("錯誤類型"),e.error_type||"--"],[ui("檔案"),e.file||"--"],[ui("紀錄 ID"),fmt(e.record_id)],["Thread ID",e.thread_id||"--"],["HTTP status",fmt(e.http_status)]]));
    if(e.thread_id)content.append(threadLink(threadIndex.get(e.thread_id)||{...e,metadata_only:true,event_only:true},ui("查看對話")));
    if(e.content_id)content.append(node("h4",ui("紀錄內容")),structuredPayload(ui("紀錄內容"),detail.errorContent?.text??detail.errorContentError??ui(detail.errorLoaded?"來源內容已無法取得":"讀取內容中")));content.append(structuredPayload(ui("紀錄欄位"),e));
  }
  if(detail.kind==="sqlite"){
    const e=detail.event;$("detail-title").textContent=ui("SQL 操作")+" · "+e.statement;
    content.append(metadataList([[ui("時間"),when(e.timestamp)],[ui("SQL 操作"),e.statement],[ui("操作類型"),sqlLabels[e.operation]||e.operation],[ui("資料庫引擎"),e.engine],[ui("資料庫位置"),sqlLocation(e)||ui("未知")],[ui("工作目錄"),e.workdir||"--"],[ui("紀錄方式"),sqlMethod(e)],[ui("工具"),e.tool||ui("未知")],[ui("工具回傳狀態"),sqlResults[e.result]||e.result],[ui("工具整次耗時 (ms)"),fmt(e.container_duration_ms)],[ui("SQL 耗時 (ms)"),fmt(e.duration_ms)],[ui("影響列數"),fmt(e.rows_affected)],[ui("回傳列數"),fmt(e.rows_returned)],[ui("來源"),e.source?logSource(e.source):ui("對話紀錄")],[ui("模組"),e.module||"--"],["Call ID",e.call_id||"--"]]),node("h4",ui("SQL 內容")),codePayload(detail.sqlError||(!detail.sqlLoaded?ui("讀取內容中"):detail.sqlContent?.sql??ui(detail.sqlContent?.content_status==="pending"?"正在回補較早的 SQL 明細, 稍後可重新開啟":"來源未記錄可取得的 SQL 內容")),"sql"));if(detail.sqlContent?.truncated)content.append(node("p",ui("顯示前 32,768 字元"),"muted"));
    content.append(structuredPayload(ui("外層工具回覆"),detail.sqlError||(!detail.sqlLoaded?ui("讀取內容中"):detail.sqlContent?.response??ui("來源未記錄回傳內容"))));
    if(detail.sqlContent?.response_scope==="containing_tool_call")content.append(node("p",ui("整次工具呼叫的合併輸出"),"muted"));
    if(e.thread_id)content.append(threadLink(threadIndex.get(e.thread_id)||{...e,event_only:true,metadata_only:true},ui("查看對話")));
  }
  if(detail.kind==="history")renderHistory(content,detail);
  if(detail.kind==="log-source"){
    const s=detail.source.registrySource?detail.source:(logData?.sources||data.logs?.sources||[]).find(source=>source.source===detail.source.source)||detail.source;$("detail-title").textContent=(s.name||logSource(s.source))+ui(" · 資料來源");
    const hints=editableLabels({missing:"目前未找到來源檔案, 來源產生紀錄後會自動讀取",config_missing:"尚未設定此來源, 請先確認來源紀錄已啟用",unsupported:"來源資料格式與目前可讀取的欄位不相符",unavailable:"目前無法存取來源, 請檢查檔案權限或資料庫使用狀態",partly_unavailable:"部分來源無法讀取, 其餘可讀取的紀錄會繼續更新",disabled:"此來源已停用, 可從 Tab 或總體設定啟用"});
    content.append(node("p",hints[s.health]||ui("來源已取得的欄位與目前讀取範圍如下")),metadataList([[ui("狀態"),logHealthLabels[s.health]||s.health],[ui("最近檢查"),when(s.checked_at)],[ui("錯誤類型"),s.error_type||ui("無")],[ui("已讀取 (行)"),fmt(s.read_lines)],[ui("已辨識 (行)"),fmt(s.parsed_lines)],[ui("未辨識 (行)"),fmt(s.unsupported_lines)],[ui("過長紀錄 (行)"),fmt(s.oversized_lines)],[ui("歷史回補"),s.backfill_pending==null?ui("不適用"):s.backfill_pending?ui("分批回補中"):ui("已完成目前來源回補")],[ui("每輪讀取上限"),s.read_limit==null?ui("未知"):fmt(s.read_limit)+" "+s.read_unit],[ui("保存大小 (bytes)"),fmt(s.bytes)],[ui("保存上限 (bytes)"),fmt(s.byte_limit)]]));
    if(s.files?.length)content.append(table([ui("檔案"),ui("已讀取位置 (bytes)"),ui("待完成片段 (bytes)"),ui("紀錄 ID")],s.files.map(file=>{const row=node("tr");cell(row,file.name,"mono");valueCell(row,file.offset);valueCell(row,file.pending_bytes);valueCell(row,file.record_id);return row;}),ui("Log 來源檔案")));
    if(s.source==="monitor")content.append(node("p",ui("程式事件保存於 CODEX_HOME/monitoring/local-activity-monitor.jsonl, 最多保留目前與上一份檔案. 效能樣本與本輪狀態事件仍保存在記憶體"),"muted"));
    if(s.source==="session"||s.source==="jev_telemetry")content.append(button(ui("查看完整操作紀錄"),()=>{$("detail-dialog").close();navigateToTab(s.source==="session"?"codex":"jev",s.source==="session"?"view-codex":"mcp-telemetry");},"link"));
    if(s.registrySource)content.append(sourceDetails(s.registryKey,s.registrySource));
  }
  if(detail.kind==="tool-call"&&detail.event.thread_id){const thread=threadIndex.get(detail.event.thread_id);if(thread)content.append(threadLink(thread,ui("查看對話")));content.append(button(ui("查看 Context"),()=>openDetail({kind:"context",thread:thread||{thread_id:detail.event.thread_id},call_id:detail.event.call_id})));}
  const timestamp=detail.kind==="cloud-tasks"?detail.cloud.checked_at:detail.kind==="worktree"?detail.worktree.checked_at:detail.kind==="mcp-source"?(data.mcp?.servers||[]).find(source=>source.server===detail.server)?.last_at:detail.event?.timestamp||detail.operation?.timestamp||detail.thread?.updated_at||detail.record?.timestamp||detail.schedule?.updated_at||detail.project?.updated_at;
  syncDetailHeader(content,timestamp,detail.kind==="mcp-source"||detail.kind==="thread"?"最近活動":"時間");
  if(detail.kind==="thread"){const children=(data.codex.threads||[]).filter(thread=>thread.execution?.parent_thread_id===detail.thread.thread_id);if(children.length)content.append(node("h4",ui("子代理程式")),table(subagentHeaders(),subagentRows(children),ui("子代理程式")));groupThreadDetails(content);}else groupDetailSections(content);
  attachTables(false,content);
  if(detail.kind==="history"){const body=content.querySelector("tbody");if(body&&detail.historyDirection)WorkbenchUI.reconcileChildren(body,[...body.children],{motion:childMotion(body),pageDirection:detail.historyDirection});delete detail.historyDirection;if(!detail.historyLoading&&detail.historyFocus){const control=content.querySelector(`.pagination [data-page-icon="${detail.historyFocus}"]`);if(control&&!control.disabled)control.focus({preventScroll:true});}}
  if(!restore)for(const fold of content.querySelectorAll("details:not(.project-instructions)"))fold.open=true;
  if(restore){for(const [key,el]of detailFoldKeys(content)){if(folds.has(key)){const view=payloadViews.get(el)||tableViews.get(el.dataset.tableDisclosure)?.disclosure;if(view?.setOpen)view.setOpen(folds.get(key));else el.open=folds.get(key);}if(key===focus)el.querySelector(":scope>summary")?.focus({preventScroll:true});}[...content.querySelectorAll(".payload,.table-wrap,.wb-output-body,.communication-records")].forEach((el,index)=>{if(payloadScroll[index]){el.scrollTop=payloadScroll[index][0];el.scrollLeft=payloadScroll[index][1];}});content.scrollTop=scroll;}
}
function toolExecutionSection(selected){
  const section=node("section");section.dataset.detailSection="execution";
  if(selected.toolError)section.append(node("p",selected.toolError,"empty"),button(ui("重新讀取"),()=>{delete selected.toolError;loadToolContent(selected);renderDetail();}));
  else if(!selected.toolLoaded)section.append(selected.toolLoading?loadingContent(ui("執行內容")):node("p",ui("查看執行內容"),"muted"));
  else{section.append(structuredPayload(ui("送出內容"),selected.toolContent?.request??"--"),structuredPayload(ui("工具回覆"),selected.toolContent?.response??"--"));if(selected.toolContent?.truncated)section.append(node("p",ui("顯示內容已達長度上限"),"muted"));}
  return section;
}
function detailSignal(selected){if(!selected.detailRequest||selected.detailRequest.signal.aborted)selected.detailRequest=new AbortController();return selected.detailRequest.signal;}
function cancelDetailRequests(selected){if(!selected)return;for(const key of ["historyRequest","communicationRequest","detailRequest","documentRequest"]){selected[key]?.abort();selected[key]=null;}cancelToolContent(selected);for(const prefix of ["history","context","agent","worktree","error","project","fileMetadata","instructions","mcp","document","sql","git","check"])if(Object.hasOwn(selected,prefix+"Loading"))selected[prefix+"Loading"]=false;}
function cancelToolContent(selected){if(!selected)return;selected.toolRequest?.abort();selected.toolRequest=null;selected.toolLoading=false;}
function syncDetailHeader(content,timestamp,label="時間"){
  for(const time of $("detail-dialog").querySelectorAll(".detail-time"))time.remove();
  if(timestamp){const time=node("time",ui(label)+": "+when(timestamp).replaceAll("\n"," "),"detail-time");time.dateTime=timestamp;$("detail-header-time").replaceChildren(time);}else $("detail-header-time").replaceChildren();
  const headerDescription=$("detail-header-description"),headerActions=$("detail-header-actions"),descriptions=[...content.querySelectorAll(":scope>.tool-purpose,:scope>.purpose-block")];
  for(const description of descriptions)if(description.matches(".purpose-block")&&description.previousElementSibling?.matches("h4")&&description.previousElementSibling.textContent===ui("工具用途"))description.previousElementSibling.remove();
  headerDescription.replaceChildren(...descriptions);headerDescription.hidden=!descriptions.length;
  const actions=[...content.querySelectorAll(":scope>button,:scope>a:not(.reference-link),:scope>.detail-actions>button,:scope>.source-detail-head>button")];
  const primary=actions.find(action=>action.matches(".thread-open-button"))||actions.find(action=>action.matches(".source-open"));
  if(primary){const heading=primary.previousElementSibling;if(heading?.matches("h4")&&[ui("關聯對話"),ui("專案")].includes(heading.textContent))heading.remove();primary.classList.remove("button-link");primary.classList.add("link");}headerActions.replaceChildren(...(primary?[primary]:[]));headerActions.hidden=!primary;
  for(const row of content.querySelectorAll(":scope>.detail-actions"))if(!row.childElementCount)row.remove();
}
async function loadErrorContent(selected){const signal=detailSignal(selected);selected.errorLoading=true;try{const result=await lazyContent("/api/codex/error",{id:selected.event.content_id},{signal});if(signal.aborted)return;selected.errorContent=result;}catch{if(!signal.aborted)selected.errorContentError=ui("錯誤內容讀取失敗");}finally{if(!signal.aborted){selected.errorLoading=false;selected.errorLoaded=true;if(detail===selected)renderDetail();}}}
async function loadProjectContent(selected){const signal=detailSignal(selected);selected.projectLoading=true;try{const result=await request("/api/codex/project?project_id="+encodeURIComponent(selected.project.id),{cache:"no-store",signal});if(signal.aborted)return;if(!result.ok)throw new Error();selected.projectContent=result.data;}catch{if(!signal.aborted)selected.projectError=ui("專案設定讀取失敗");}finally{if(!signal.aborted){selected.projectLoading=false;selected.projectLoaded=true;if(detail===selected)renderDetail();}}}
async function loadFileMetadata(selected){const signal=detailSignal(selected);selected.fileMetadataLoading=true;try{const query=new URLSearchParams({thread_id:selected.event.thread_id,call_id:selected.event.call_id,path:selected.event.path}),result=await request("/api/codex/file?"+query,{signal});if(signal.aborted)return;if(!result.ok)throw new Error();selected.fileMetadata=result.data;}catch{if(!signal.aborted)selected.fileMetadataError=ui("無法讀取檔案資訊");}finally{if(!signal.aborted){selected.fileMetadataLoading=false;if(detail===selected)renderDetail();}}}
function renderInstructions(content,selected){
  clearPayloadObservers(content);content.replaceChildren();
  if(selected.instructionsError){content.append(node("p",selected.instructionsError,"empty"));return;}
  if(!selected.instructionsLoaded){content.append(loadingContent(ui("文件")));return;}
  const documents=selected.instructionsContent?.documents||[];
  if(!documents.length)content.append(node("p",ui("目前來源沒有可讀取的 AGENTS.md"),"empty"));
  for(const document of documents){content.append(node("h4",document.file||"AGENTS.md"),metadataList([[ui("最後更新時間"),when(document.modified_at)],[ui("讀取大小 (bytes)"),fmt(document.read_bytes)]]),documentPayload(document.text||"--","markdown"));if(document.truncated)content.append(node("p",ui("文件較長, 顯示前段內容"),"muted"));}
}
function projectInstructions(selected){
  const fold=node("details",null,"structured-payload project-instructions"),body=node("div",null,"structured-payload-body");fold.dataset.detailSection="summary";fold.open=!!selected.instructionsExpanded;fold.append(node("summary","AGENTS.md"),body);
  const draw=()=>{if(detail!==selected)return;renderInstructions(body,selected);if(selected.instructionsError)body.append(button(ui("重新讀取"),()=>{delete selected.instructionsError;selected.instructionsLoaded=false;load();}));},load=()=>{if(selected.instructionsLoading)return;draw();loadInstructions(selected,()=>{if(body.isConnected)draw();});};
  if(selected.instructionsLoaded)draw();
  fold.addEventListener("toggle",()=>{selected.instructionsExpanded=fold.open;if(fold.open){if(selected.instructionsLoaded){if(!body.childElementCount)draw();}else load();}});
  if(WorkbenchUI.bindDisclosure)payloadViews.set(fold,WorkbenchUI.bindDisclosure(fold,{content:body}));return fold;
}
async function loadInstructions(selected,onLoaded){const signal=detailSignal(selected);selected.instructionsLoading=true;try{const query=new URLSearchParams({scope:selected.scope||"project"});if(selected.project)query.set("project_id",selected.project.id);const result=await request("/api/codex/instructions?"+query,{cache:"no-store",signal});if(signal.aborted)return;if(!result.ok)throw new Error();selected.instructionsContent=result.data;}catch{if(!signal.aborted)selected.instructionsError=ui("指示文件讀取失敗");}finally{if(!signal.aborted){selected.instructionsLoading=false;selected.instructionsLoaded=true;if(detail===selected){if(onLoaded)onLoaded();else renderDetail();}}}}
async function loadSqlContent(selected){
  selected.sqlLoading=true;const mask=contentMasked(),token={},signal=detailSignal(selected);selected.sqlLoadToken=token;
  try{const result=await lazyContent("/api/codex/sql",{id:selected.event.id,mask:mask?"1":"0"},{signal});if(signal.aborted||selected.sqlLoadToken!==token)return;selected.sqlContent=result;selected.sqlLoaded=true;}
  catch(error){if(!signal.aborted&&selected.sqlLoadToken===token)selected.sqlError=error.message||ui("SQL 內容無法讀取");}
  finally{if(!signal.aborted&&selected.sqlLoadToken===token){selected.sqlLoading=false;if(detail===selected){const scroll=$("detail-content").scrollTop;renderDetail();$("detail-content").scrollTop=scroll;}}}
}
const mcpDocumentDrafts=new Map();
async function loadMcpContent(selected){const signal=detailSignal(selected);selected.mcpLoading=true;try{const event=selected.event,result=await lazyContent("/api/codex/mcp",{thread_id:event.thread_id,call_id:event.call_id,index:event.index??0},{signal});if(signal.aborted)return;selected.mcpContent=result;selected.mcpLoaded=true;}catch{if(!signal.aborted)selected.mcpError=ui("MCP 輸入與輸出無法讀取");}finally{if(!signal.aborted){selected.mcpLoading=false;if(detail===selected){const scroll=$("detail-content").scrollTop;renderDetail();$("detail-content").scrollTop=scroll;}}}}
async function loadMcpFiles(selected){selected.mcpFilesLoading=true;try{const response=await request("/api/mcp/files?"+new URLSearchParams({server:selected.server}),{cache:"no-store"});if(!response.ok)throw new Error();selected.mcpFiles=response.data.files;}catch{selected.mcpFilesError=ui("來源沒有可讀取的本地文件");}finally{selected.mcpFilesLoading=false;if(detail===selected)renderDetail();else if(mcpSource===selected.server&&mcpSection==="files")renderMcp();}}
function appendMcpFiles(content,selected){
  const list=node("div",null,"mcp-file-list");content.append(list);
  if(selected.mcpFilesError||!selected.mcpFiles){list.append(selected.mcpFilesError?node("p",selected.mcpFilesError,"muted"):loadingContent(ui("本機文件")));return;}
  if(!selected.mcpFiles.length){list.append(node("p",ui("來源沒有可讀取的本地文件"),"muted"));return;}
  const head=node("div",null,"mcp-file-head");head.append(node("span",ui("檔案")),node("span",ui("最後更新時間")),node("span",ui("權限")));list.append(head);
  for(const file of selected.mcpFiles){const row=node("div",null,"detail-row"),time=node("time",when(file.modified_at));time.dateTime=file.modified_at;const label=node("div"),location=node("p",file.path,"mcp-file-path mono");bindHelp(location,file.path);label.append(button(file.name,()=>openDetail({kind:"mcp-file",server:selected.server,file}),"link"),location);row.append(label,time,tag(ui(file.editable?"可編輯":"唯讀"),file.editable?"configured":"observed"));list.append(row);}
}
async function loadMcpDocument(selected,discard=false){const signal=detailSignal(selected);selected.documentLoading=true;selected.documentError=null;try{const response=await request("/api/mcp/files?"+new URLSearchParams({server:selected.server,document:selected.file.id}),{cache:"no-store",signal});if(signal.aborted)return;if(!response.ok||!response.data||response.data.health==="unavailable")throw new Error();selected.documentContent=response.data;const key=selected.server+":"+selected.file.id;selected.draft=discard?response.data.text:mcpDocumentDrafts.get(key)??response.data.text;if(discard)mcpDocumentDrafts.delete(key);}catch{if(!signal.aborted)selected.documentError=ui("文件讀取失敗");}finally{if(!signal.aborted){selected.documentLoading=false;if(detail===selected)renderDetail();}}}
function renderMcpDocument(content,selected){
  $("detail-title").textContent=selected.server+" · "+selected.file.name;const file=selected.documentContent;
  if(selected.documentError||!file){content.append(selected.documentError?node("p",selected.documentError,"empty"):loadingContent(ui("文件內容")));return;}
  content.append(metadataList([[ui("檔案位置"),file.path],[ui("最後更新時間"),when(file.modified_at)],[ui("讀取大小 (bytes)"),fmt(file.bytes)]]));
  if(file.parsed_format){content.append(structuredPayload(ui("結構化預覽")+" · "+file.parsed_format,file.parsed));if(file.parsed_truncated)content.append(node("p",ui("顯示內容已達長度上限"),"muted"));}
  if(file.validation==="basic")content.append(node("p",ui("此環境未提供 YAML 解析器, 儲存時檢查基本縮排"),"muted"));
  if(!file.editable){content.append(documentPayload(file.text||"--",file.format));if(file.masked)content.append(node("p",ui("含有敏感欄位, 已遮蔽並以唯讀顯示"),"muted"));if(file.truncated)content.append(node("p",ui("顯示內容已達長度上限"),"muted"));return;}
  const editor=node("textarea",null,"mcp-document-editor"),actions=node("div",null,"settings-actions"),message=node("p"),preview=node("details",null,"structured-payload"),previewBody=node("div",null,"structured-payload-body");editor.value=selected.draft??file.text;editor.readOnly=!selected.documentEditing;editor.maxLength=32768;editor.spellcheck=false;preview.append(node("summary",ui("內容預覽")),previewBody);let previewTimer=0;const renderPreview=()=>{clearTimeout(previewTimer);if(!previewBody.isConnected)return;clearPayloadObservers(previewBody);previewBody.replaceChildren(documentPayload(editor.value,file.format));};preview.addEventListener("toggle",()=>{if(preview.open)renderPreview();});editor.addEventListener("input",()=>{clearTimeout(previewTimer);previewTimer=setTimeout(renderPreview,200);});queueMicrotask(renderPreview);editor.setAttribute("aria-label",ui("檔案內容"));message.setAttribute("role","status");message.setAttribute("aria-live","polite");
  const save=button(ui("儲存修改"),async()=>{save.disabled=true;reload.disabled=true;try{const result=await post("/api/mcp/file",{server:selected.server,document:file.id,sha256:file.sha256,text:editor.value});selected.documentContent=result;selected.draft=result.text;mcpDocumentDrafts.delete(selected.server+":"+file.id);if(detail===selected)renderDetail();feedback("action-message",ui("檔案已儲存"));}catch(error){message.textContent=error.message;}finally{save.disabled=false;reload.disabled=false;}}),reload=button(ui("重新讀取"),()=>{const load=()=>loadMcpDocument(selected,true);if(editor.value!==file.text)confirmChange("重新讀取文件?","尚未儲存的修改會由檔案目前內容取代",load,ui("重新讀取"));else load();});
  editor.addEventListener("input",()=>{selected.draft=editor.value;mcpDocumentDrafts.set(selected.server+":"+file.id,editor.value);if(mcpDocumentDrafts.size>20)mcpDocumentDrafts.delete(mcpDocumentDrafts.keys().next().value);save.hidden=save.disabled=editor.value===file.text;message.textContent=editor.value===file.text?"":ui("有未儲存的修改");});save.hidden=save.disabled=!selected.documentEditing||editor.value===file.text;const edit=button(ui("編輯"),()=>{selected.documentEditing=true;editor.readOnly=false;edit.hidden=true;cancel.hidden=false;save.hidden=save.disabled=editor.value===file.text;editor.focus();}),cancel=button(ui("取消編輯"),()=>{selected.documentEditing=false;selected.draft=file.text;mcpDocumentDrafts.delete(selected.server+":"+file.id);renderDetail();});edit.hidden=!!selected.documentEditing;cancel.hidden=!selected.documentEditing;actions.append(edit,cancel,save,reload);content.append(preview,editor,actions,message,node("p",ui("設定生效方式依來源 MCP, 部分來源需重新啟動"),"muted"));
}

async function loadCheckContent(selected){
  const signal=detailSignal(selected);selected.checkLoading=true;if(detail===selected)renderDetail();
  try{const event=selected.event,result=await lazyContent("/api/codex/check",{thread_id:event.thread_id,call_id:event.call_id,operation:event.operation},{signal});if(signal.aborted)return;selected.checkContent=result;selected.checkLoaded=true;}catch(error){if(!signal.aborted)selected.checkError=error.message||ui("驗證明細無法讀取");}finally{if(!signal.aborted){selected.checkLoading=false;if(detail===selected)renderDetail();}}
}
async function loadGitContent(selected){
  const signal=detailSignal(selected);selected.gitLoading=true;if(detail===selected)renderDetail();
  try{const event=selected.event,result=await lazyContent("/api/codex/git",{thread_id:event.thread_id,call_id:event.call_id,operation:event.operation},{signal});if(signal.aborted)return;selected.gitContent=result;selected.gitLoaded=true;}
  catch(error){if(!signal.aborted)selected.gitError=error.message||ui("Git 明細無法讀取");}
  finally{if(!signal.aborted){selected.gitLoading=false;if(detail===selected){const scroll=$("detail-content").scrollTop;renderDetail();$("detail-content").scrollTop=scroll;}}}
}
async function loadSkillDocuments(selected,path){
  selected.documentRequest?.abort();const token=new AbortController();selected.documentRequest=token;selected.documentLoading=true;selected.documentError=null;if(path)selected.documentPath=path;if(detail===selected)renderDetail();
  try{
    const response=await request("/api/codex/skill?"+new URLSearchParams({skill:selected.skill,...selected.event?{thread_id:selected.event.thread_id,call_id:selected.event.call_id}:{},...path?{file:path}:{}}),{cache:"no-store",signal:token.signal});if(token.signal.aborted||selected.documentRequest!==token)return;if(!response.ok)throw new Error(ui("技能文件檢查已關閉"));
    selected.files=response.data.files;selected.root=response.data.root;selected.filesTruncated=response.data.files_truncated;
    const documents=response.data.documents;selected.documents=path?[...(selected.documents||[]).filter(file=>file.relative_path!==path),...documents]:documents;
    if(!path)selected.documentPath=(documents.find(file=>file.name.toLowerCase()==="readme.md")||documents[0])?.relative_path;
    if(path&&!documents.length)selected.documentError=ui("文件已移動或無法讀取, 請重新開啟技能");
  }catch(error){if(!token.signal.aborted&&selected.documentRequest===token)selected.documentError=error.message||ui("文件讀取失敗");}finally{if(!token.signal.aborted&&selected.documentRequest===token){selected.documentLoading=false;if(detail===selected)renderDetail();}}
}
async function openJev(call,thread,remember=true,scroll=0){
  cancelDetailRequests(detail);if(remember)rememberDetail();clearSkillTree();clearDetailTabs();updateDetailBack();
  const selected={kind:"jev",call,thread},signal=detailSignal(selected);detail=selected;$("detail-title").textContent="Jev "+call.operation+ui(" · 送出 / 回傳");$("detail-content").replaceChildren(loadingContent(ui("執行內容")));
  syncDetailHeader($("detail-content"),call.timestamp);
  if(!$("detail-dialog").open)openDialog($("detail-dialog"));
  try{
    const query=new URLSearchParams({thread:call.thread_id,call:call.call_id,index:call.index});
    const result=await lazyContent("/api/codex/jev",Object.fromEntries(query),{signal});if(signal.aborted||detail!==selected)return;
    const content=$("detail-content");content.replaceChildren();
    const t=thread||data.codex.threads.find(item=>item.thread_id===call.thread_id);if(t){const actions=node("div",null,"detail-actions");actions.append(threadLink(t,ui("返回對話 · ")+title(t)));content.append(actions);}
    content.append(metadataList([[ui("呼叫時間"),when(call.timestamp)],[ui("回傳時間"),when(call.completed_at)],[ui("工具 Call ID"),call.call_id]]));
    content.append(structuredPayload(ui("送出至 Jev"),result.request==null?ui("本機紀錄未提供獨立的 Jev request"):result.request));
    content.append(structuredPayload(result.response_scope==="containing_tool_call"?ui("包含 Jev 的工具呼叫回傳"):ui("Jev 回傳"),result.response==null?ui("本機紀錄未提供回傳內容"):result.response));
  }catch(error){if(!signal.aborted&&detail===selected)$("detail-content").replaceChildren(node("p",error.message||ui("內容讀取失敗"),"empty"));}
  finally{if(!signal.aborted&&detail===selected){syncDetailHeader($("detail-content"),call.timestamp);groupDetailSections($("detail-content"));$("detail-content").scrollTop=scroll;}}
}
let eventStream=null,eventStreamReady=false,eventVersion=null,queuedSnapshot=null,queuedDebug=null,backgroundSnapshot=false,snapshotFrame=0,pausedSnapshot=null;
function syncDisplayPause(){const control=$("snapshot-pause");control.hidden=!WorkbenchUI.bindUpdateGuard;if(control.hidden)return;const label=ui(displayPaused?"恢復顯示更新":"暫停顯示更新");WorkbenchUI.setButtonIcon(control,displayPaused?"play":"pause",label);control.title=label;control.setAttribute("aria-label",ui("暫停顯示更新"));control.setAttribute("aria-pressed",String(displayPaused));$("snapshot-paused").hidden=!displayPaused;$("snapshot-paused").textContent=ui("顯示已暫停");bindHelp(control,ui("只暫停顯示, 來源仍持續收集. 恢復時直接套用最新資料"));}
$("snapshot-pause").addEventListener("click",()=>{displayPaused=!displayPaused;syncDisplayPause();renderUptime();scheduleChrome();if(!displayPaused&&pausedSnapshot){queuedSnapshot=pausedSnapshot;pausedSnapshot=null;drainSnapshots();}});
function renderSnapshot(next){backgroundSnapshot=true;try{render(next);}finally{backgroundSnapshot=false;}}
const snapshotWaiters=[];
function settleSnapshot(){for(const resolve of snapshotWaiters.splice(0))resolve();}
function stopEventStream(){eventStream?.close();eventStream=null;eventStreamReady=false;eventVersion=null;queuedSnapshot=queuedDebug=pausedSnapshot=null;cancelAnimationFrame(snapshotFrame);snapshotFrame=0;}
function startEventStream(restart=false){
  if(restart)stopEventStream();
  if(eventStream||document.hidden)return;
  if(typeof EventSource!=="function"){queueReconnect(true);settleSnapshot();return;}
  const stream=new EventSource("/api/events?window="+encodeURIComponent(activeSourceWindow()));eventStream=stream;
  stream.onopen=()=>{if(eventStream===stream){eventStreamReady=true;eventVersion=null;}};
  stream.addEventListener("snapshot",event=>{
    if(eventStream!==stream)return;
    let value;try{value=JSON.parse(event.data);}catch{queueReconnect();return;}
    if(!Number.isSafeInteger(value.version)||value.version<0||!value.snapshot?.codex){queueReconnect();return;}
    if(value.window!==activeSourceWindow()||eventVersion!==null&&value.version<=eventVersion)return;
    eventVersion=value.version;queuedDebug=null;queuedSnapshot={stream,value};drainSnapshots();
  });
  stream.addEventListener("debug",event=>{
    if(eventStream!==stream||!data)return;
    let value;try{value=JSON.parse(event.data);}catch{return;}
    if(!Array.isArray(value.records)||value.records.length>150||typeof value.enabled!=="boolean")return;
    queuedDebug={stream,value};drainSnapshots();
  });
  stream.onerror=()=>{if(eventStream===stream){eventStreamReady=false;queueReconnect(stream.readyState===EventSource.CLOSED);settleSnapshot();}};
}
function drainSnapshots(){
  if(busy||(!queuedSnapshot&&!queuedDebug)||snapshotFrame)return;
  if(queuedSnapshot&&data?.updated_at&&!displayPaused&&snapshotDisplayState!=="refreshing")setSnapshotState("refreshing");
  snapshotFrame=requestAnimationFrame(async()=>{
    snapshotFrame=0;if(busy||(!queuedSnapshot&&!queuedDebug))return;
    const selected=queuedSnapshot,diagnostic=queuedDebug;queuedSnapshot=queuedDebug=null;
    if(selected){if(diagnostic?.stream===selected.stream&&selected.value.snapshot.monitor)selected.value.snapshot.monitor.debug=diagnostic.value;await acceptSnapshot(selected);}
    else if(!displayPaused&&diagnostic?.stream===eventStream&&data?.monitor){data.monitor.debug=diagnostic.value;if(!$("view-monitor").hidden){backgroundSnapshot=true;try{renderMonitorDebug();attachTables(true);}finally{backgroundSnapshot=false;}}}
    if(queuedSnapshot||queuedDebug)drainSnapshots();
  });
}
document.addEventListener("visibilitychange",()=>{displayWindowFocused=document.hasFocus();syncDisplayMotion();if(document.hidden){clearTimeout(chromeTimer);chromeTimer=0;stopEventStream();settleSnapshot();}else{renderUptime();renderConnectionStatus();scheduleChrome();refresh();}});
addEventListener("pagehide",()=>{clearTimeout(chromeTimer);chromeTimer=0;stopEventStream();settleSnapshot();cancelDetailRequests(detail);for(const state of inlineHistories.values()){state.request?.abort();state.loading=false;}clearPayloadObservers($("detail-content"));clearSkillTree();$("detail-dialog").close();});
addEventListener("online",()=>{if(connectionLost)refresh();});
function syncSessionTracking(){}
function syncRetentionSettings(){if(document.activeElement!==$("activity-retention-days"))$("activity-retention-days").value=data?.settings?.activity_retention_days??90;}
$("apply-activity-retention").addEventListener("click",async()=>{
  const input=$("activity-retention-days");
  if(!input.checkValidity()) { input.reportValidity(); return; }
  const button=$("apply-activity-retention");
  button.disabled=true;
  try{
    if(data.settings){
      await changeSettings({activity_retention_days:Number(input.value)});
      syncRetentionSettings();
    }else{
      const result=await post("/api/settings",{activity_retention_days:Number(input.value)});
      input.value=result.activity_retention_days;
      partialRetention=result.activity_retention_days;
      renderSourceStatus(selectSourceStatus({...data,locale}));
      feedback("settings-message",ui("設定已套用"));
    }
  }catch(error){
    if(!data.settings){
      try{
        const current=await request("/api/settings");
        if(current.ok&&Number.isInteger(current.data?.activity_retention_days)){
          partialRetention=current.data.activity_retention_days;
          renderSourceStatus(selectSourceStatus({...data,locale}));
        }
      }catch{}
    }
    feedback("settings-message",error.message,"error");
  }
  finally{button.disabled=false;}
});
function connectionRecovered(){connectionLost=false;}
function queueReconnect(closed=false){connectionLost=true;$("live").textContent=ui(closed?"連線中斷, 請重新整理頁面":"連線中斷, 自動重試中");setSnapshotState("error");renderConnectionStatus(true);}
function refresh(){
  if(document.hidden)return Promise.resolve();
  if(displayPaused&&data?.codex?.activity_scope?.window!==activeSourceWindow()){displayPaused=false;pausedSnapshot=null;syncDisplayPause();renderUptime();scheduleChrome();}
  if(!displayPaused)setSnapshotState(data?.updated_at?"refreshing":"loading");
  return new Promise(resolve=>{snapshotWaiters.push(resolve);startEventStream(true);});
}
async function request(url,options){const control=new AbortController(),timer=setTimeout(()=>control.abort(),15000),signal=options?.signal,abort=()=>control.abort();if(signal?.aborted)abort();else signal?.addEventListener("abort",abort,{once:true});try{const response=await fetch(url,{...options,signal:control.signal}),body=await response.text();return {ok:response.ok,status:response.status,data:response.headers.get("Content-Type")?.includes("application/json")?JSON.parse(body):body};}finally{clearTimeout(timer);signal?.removeEventListener("abort",abort);}}
function compatibleSettings(saved,current,categories){
  const next={};for(const [key,min,max]of [["activity_retention_days",0,3650],["max_files",1,5000]])if(Number.isInteger(saved[key])&&saved[key]>=min&&saved[key]<=max)next[key]=saved[key];if(typeof saved.track_all==="boolean")next.track_all=saved.track_all;if(typeof saved.debug_mode==="boolean")next.debug_mode=saved.debug_mode;
  const intervals=Object.fromEntries(Object.entries(saved.api_intervals||{}).filter(([key,value])=>Object.hasOwn(current.api_intervals||{},key)&&Number.isInteger(value)&&value>=60&&value<=86400));if(Object.keys(intervals).length)next.api_intervals=intervals;
  const observations=Object.fromEntries(Object.entries(saved.observations||{}).filter(([key,value])=>Object.hasOwn(current.observations,key)&&typeof value==="boolean"));if(Object.keys(observations).length)next.observations=observations;
  for(const key of ["mcp_sources","mcp_categories","tool_descriptions","mcp_descriptions","mcp_tags"]){const entries=Object.entries(saved[key]||{}).filter(([name,value])=>["tool_descriptions","mcp_descriptions"].includes(key)?/^[a-zA-Z0-9_.:-]{1,160}$/.test(name)&&typeof value==="string"&&value.length<=400:/^[a-zA-Z0-9_.-]{1,80}$/.test(name)&&(key==="mcp_sources"?typeof value==="boolean":key==="mcp_tags"?Array.isArray(value)&&value.length<=4&&value.every(text=>typeof text==="string"&&text.trim().length<=40&&text.trim()):typeof value==="string"&&Object.hasOwn(categories,value))).slice(0,64);if(entries.length)next[key]=Object.fromEntries(entries);}
  return next;
}
const frontendDiagnostics=new Map();
function reportFrontendError(error,phase){
  const errorType=/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(error?.name)?error.name:"Error",frames=[];
  for(const line of String(error?.stack||"").split("\n").slice(1,9)){
    const match=line.match(/(?:at\s+([^\s(]+)\s+\()?((?:https?:\/\/)[^\s)]+):(\d+):(\d+)\)?$/);if(!match)continue;
    try{const url=new URL(match[2]),file=url.pathname==="/"?"index.html":url.pathname.slice(1),symbol=typeof match[1]==="string"&&/^[A-Za-z0-9_.$<>]{1,80}$/.test(match[1])?match[1]:"anonymous";if(url.origin!==location.origin||url.search||url.hash||!["index.html","app.js","workbench-ui.js"].includes(file))continue;frames.push({file,function:symbol,line:Number(match[3]),column:Number(match[4])});}catch{}
  }
  const value={phase,error_type:errorType,frames,frontend_revision:loadedFrontendRevision||null},key=JSON.stringify(value),current=performance.now();
  if(current-(frontendDiagnostics.get(key)??-Infinity)<60000)return;
  frontendDiagnostics.set(key,current);if(frontendDiagnostics.size>20)frontendDiagnostics.delete(frontendDiagnostics.keys().next().value);
  console.error("LAM "+phase+" failed: "+errorType,value);
  request("/api/diagnostics",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(value)}).catch(()=>{});
}
window.addEventListener("error",event=>{if(event.error)reportFrontendError(event.error,"script");});
window.addEventListener("unhandledrejection",event=>reportFrontendError(event.reason,"promise"));
async function acceptSnapshot({stream,value}){
  if(displayPaused&&data?.updated_at){pausedSnapshot={stream,value};connectionRecovered();renderConnectionStatus();setSnapshotState("ready");settleSnapshot();return;}
  busy=true;const current=version;
  try{
    let next=value.snapshot;
    const frontendRevision=next.frontend_revision||next.revision?.split("-").at(-1),backendRevision=next.backend_revision||next.activity?.code_revision;
    if(loadedBackendRevision&&backendRevision&&loadedBackendRevision!==backendRevision){preferencesApplied=false;partialRetention=null;}
    loadedBackendRevision=backendRevision||loadedBackendRevision;
    if(loadedFrontendRevision&&frontendRevision&&loadedFrontendRevision!==frontendRevision&&!document.querySelector("dialog[open]")){
      pendingRevision=frontendRevision;const ready=await request("/",{cache:"no-store"});if(!ready.ok)throw new Error();
      saveView();location.reload();return;
    }
    loadedFrontendRevision??=frontendRevision;
    if(!loadedRevision||!document.querySelector("dialog[open]"))loadedRevision=next.revision||loadedRevision;
    if(!preferencesApplied&&next.settings){
      preferencesApplied=true;
      if(preferences.settings){const saved=Object.fromEntries(Object.entries(compatibleSettings(preferences.settings,next.settings,next.mcp?.categories||{})).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(next.settings[key])));if(Object.keys(saved).length){try{await post("/api/settings",saved);return;}catch(error){if(![400,409].includes(error.status))throw error;preferences.settings=null;}}}
    }
    if(current===version&&eventStream===stream&&value.window===activeSourceWindow()){
      logData=value.logs;connectionRecovered();
      try{renderSnapshot(next);}catch(error){reportFrontendError(error,"render");$("live").textContent=ui("畫面更新失敗");setSnapshotState("error",ui("畫面更新失敗"));renderConnectionStatus();}
      settleSnapshot();
    }
  }catch{queueReconnect();settleSnapshot();}finally{busy=false;}
}
async function post(url,value){let response;try{response=await request(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(value)});}catch{throw new Error(ui("設定格式無效或連線中斷"));}if(!response.ok){const error=new Error(ui(response.data?.error||"設定更新失敗"));error.status=response.status;throw error;}return response.data;}
async function changeSettings(value){
  if(settingsBusy)throw new Error(ui("設定更新中"));
  settingsBusy=true;version++;feedback("settings-message",ui("正在套用設定"),"pending");
  try{const next=await post("/api/settings",value);data.settings=next;for(const actions of document.querySelectorAll(".api-query-actions[data-api-key]"))syncApiActions(actions);syncSessionTracking();saveView();feedback("settings-message",value.max_files!=null?ui("追蹤數量已套用: ")+next.max_files:ui("設定已套用"));}
  catch(error){feedback("settings-message",error.message,"error");throw error;}
  finally{settingsBusy=false;await refresh();}
}
const publicQueries=new Map();
const pendingApiQueries=new Set();
const queryStatuses=new WeakMap();
function setQueryStatus(field,message,tone="neutral",timestamp=""){
  if(pendingApiQueries.has(field.closest(".api-query-actions")?.dataset.apiKey)){message=ui("查詢中");tone="pending";timestamp="";}
  let status=queryStatuses.get(field);if(!status){const content=node("span",null,"query-status-content"),time=node("time",null,"query-status-time");field.replaceChildren(content,time);if(WorkbenchUI.createStatus)status=WorkbenchUI.createStatus(content);else{const text=WorkbenchUI.tag(""),icon=node("span",null,"query-status-icon"),label=node("span");icon.setAttribute("aria-hidden","true");text.replaceChildren(icon,label);text.classList.add("query-status-fallback");text.setAttribute("role","status");text.setAttribute("aria-live","polite");content.append(text);status={update(value){const {message,tone}=value;updateText(label,message);updateText(icon,{success:"✓",warning:"⚠",error:"×",pending:"…",info:"ⓘ",neutral:""}[tone]);text.hidden=!message;text.dataset.tone=tone;}};}status.time=time;queryStatuses.set(field,status);}
  status.update({message,tone});updateText(status.time,timestamp?ui("查詢時間")+": "+when(timestamp):"");status.time.hidden=!timestamp;field.hidden=!message&&!timestamp;field.classList.add("query-status");
}
const apiQueriesVisible=false;
const apiCatalog={codex_account:["官方帳戶查詢","/api/codex/account"],codex_cloud:["Codex 雲端對話","/api/codex/cloud"],public_openai:["OpenAI 服務狀態","/api/public-query?source=openai"],public_codex:["Codex 正式版本","/api/public-query?source=codex"],platform_models:["模型清單","/api/openai-platform?source=models"],platform_usage:["文字模型用量","/api/openai-platform?source=usage"],platform_decisions:["Decisions 用量","/api/openai-platform?source=decisions"],platform_costs:["組織費用","/api/openai-platform?source=costs"]};
function apiMode(key){return data.settings.observations[key]?fmt(data.settings.api_intervals?.[key]||300)+" "+ui("秒"):"";}
function apiValue(key){return data.api_queries?.[key]||publicQueries.get(key);}
async function queryApi(key){pendingApiQueries.add(key);let value;try{const result=await request(apiCatalog[key][1]);value=result.ok?result.data:{health:result.status===404?"unsupported":"error",checked_at:new Date().toISOString()};}catch{value={health:"error",checked_at:new Date().toISOString()};}finally{pendingApiQueries.delete(key);}publicQueries.set(key,value);(data.api_queries??={})[key]=value;return value;}
function apiActions(root,key,draw,statusField){
  let toolbar=root.querySelector(".table-toolbar");if(!toolbar){toolbar=node("div",null,"table-toolbar api-toolbar");const content=root.querySelector(".official-account-content,.public-query-result");if(content)content.before(toolbar);else root.prepend(toolbar);}
  let actions=toolbar.querySelector('.api-query-actions[data-api-key="'+key+'"]');if(!actions){actions=node("div",null,"api-query-actions");actions.dataset.apiKey=key;const mode=node("span",null,"muted"),query=button(ui("查詢"),async()=>{query.disabled=true;if(statusField)setQueryStatus(statusField,ui("查詢中"),"pending");try{await queryApi(key);draw();}finally{query.disabled=false;}});actions.append(query,mode);toolbar.prepend(actions);}
  if(statusField)actions.append(statusField);syncApiActions(actions);
}
function syncApiActions(actions){const key=actions.dataset.apiKey,[query,mode]=actions.children,automatic=!!data.settings.observations[key];updateText(mode,apiMode(key));mode.hidden=!automatic;bindHelp(mode,ui("自動查詢"));query.textContent=ui("查詢");query.hidden=automatic;}
const cloudView={cloudPage:0,cloudCursors:[null],cloud:null};
async function loadCloudTasks(selected,page){
  const draw=()=>selected===cloudView?renderCloudActivity():renderDetail(),cursor=page>selected.cloudPage?selected.cloud.cursor:selected.cloudCursors[page],control=new AbortController();selected.toolRequest?.abort();selected.toolRequest=control;selected.toolLoading=true;delete selected.cloudError;draw();
  try{const result=await request("/api/codex/cloud"+(cursor?"?"+new URLSearchParams({cursor}):""),{signal:control.signal});if(!result.ok||result.data.health!=="ok")throw new Error();if(control.signal.aborted)return;selected.cloud=result.data;selected.cloudPage=page;selected.cloudCursors[page]=cursor||null;selected.cloudCursors.length=page+1;if(!page)(data.api_queries??={}).codex_cloud=result.data;}
  catch{if(!control.signal.aborted){selected.cloudError=true;selected.cloudCheckedAt=new Date().toISOString();}}
  finally{if(selected.toolRequest===control){selected.toolLoading=false;selected.toolRequest=null;if((selected===cloudView||detail===selected)&&!control.signal.aborted)draw();}}
}
function renderApiSettings(root){
  if(!apiQueriesVisible)return;
  for(const [title,keys]of [["帳戶活動",["codex_account","codex_cloud"]],["公開 API",["public_openai","public_codex"]],["OpenAI Platform",["platform_models","platform_usage","platform_decisions","platform_costs"]]]){
    const group=node("section",null,"public-query-group");group.append(node("h4",ui(title)));
    for(const key of keys){const row=node("div",null,"api-setting-row"),label=node("span",ui(apiCatalog[key][0])),controls=node("div",null,"api-setting-controls"),toggle=node("input"),interval=node("input"),field=node("label",ui("查詢間隔 (秒)"));toggle.type="checkbox";toggle.className="switch";toggle.name=key;toggle.setAttribute("role","switch");toggle.setAttribute("aria-label",ui(apiCatalog[key][0]));toggle.checked=!!data.settings.observations[key];interval.type="number";interval.min="60";interval.max="86400";interval.step="1";interval.value=data.settings.api_intervals?.[key]||300;interval.name=key+"_interval";field.append(interval);bindHelp(label,ui("開啟自動查詢, 關閉後可在對應頁面手動查詢, 快取 60 秒"));
      const sync=()=>{field.hidden=!toggle.checked;};
      toggle.addEventListener("change",async()=>{const enabled=toggle.checked;sync();toggle.disabled=true;try{await changeSettings({observations:{[key]:enabled}});}catch{toggle.checked=!enabled;}finally{toggle.disabled=false;sync();}});
      interval.addEventListener("change",async()=>{roundNumber(interval);if(!interval.checkValidity()){interval.setAttribute("aria-invalid","true");return;}interval.removeAttribute("aria-invalid");interval.disabled=true;try{await changeSettings({api_intervals:{[key]:Number(interval.value)}});}catch{interval.value=data.settings.api_intervals?.[key]||300;}finally{interval.disabled=false;}});
      controls.append(field,toggle);row.append(label,controls);group.append(row);sync();
    }root.append(group);
  }
}
function renderCloudActivity(){
  if(!apiQueriesVisible)return;
  const root=$("cloud-content");if(!root)return;const incoming=apiValue("codex_cloud");if(!cloudView.cloudPage&&!cloudView.toolLoading&&incoming?.health==="ok")cloudView.cloud=incoming;
  const value=cloudView.cloud,body=$("cloud-task-rows");replaceRows(body.id,...(value?.items||[]).map(item=>{const row=node("tr");cell(row,when(item.updated_at));cell(row,item.title||item.id);cell(row,labels.status[item.status]||item.status||"--");cell(row,item.environment_label||"--");cell(row,item.id,"mono");return row;}));
  apiActions(root,"codex_cloud",()=>{if(apiValue("codex_cloud")?.health==="ok"){delete cloudView.cloudError;cloudView.cloudPage=0;cloudView.cloudCursors=[null];cloudView.cloud=null;}renderCloudActivity();},$("cloud-query-status"));
  const note=$("cloud-query-status");const message=ui(cloudView.cloudError||incoming?.health==="error"?"查詢失敗":incoming?.health==="unsupported"?"服務尚未更新, 請重新啟動 LAM":incoming?.health==="unavailable"?"找不到 Codex CLI":!value?"":!value.items.length?"目前沒有雲端對話":"查詢成功");setQueryStatus(note,message,cloudView.cloudError||incoming?.health==="error"?"error":["unavailable","unsupported"].includes(incoming?.health)?"warning":value?"success":"neutral",cloudView.cloudError?cloudView.cloudCheckedAt:incoming?.checked_at||value?.checked_at);
  const pager=$("cloud-query-pages");pager.replaceChildren();if(value){const newer=button(ui("較新紀錄"),()=>loadCloudTasks(cloudView,cloudView.cloudPage-1)),older=button(ui("較早紀錄"),()=>loadCloudTasks(cloudView,cloudView.cloudPage+1));newer.disabled=cloudView.toolLoading||!cloudView.cloudPage;older.disabled=cloudView.toolLoading||!value.cursor;pager.append(newer,older);}attachTables(false,root);
}
function renderPublicApiInformation(){
  if(!apiQueriesVisible)return;
  const parent=$("monitor-environment");let group=$("public-api-information");if(!group){group=node("section",null,"panel");group.id="public-api-information";group.append(node("h3",ui("公開 API")));parent.append(group);}
  const states={none:"正常",minor:"部分服務異常",major:"服務中斷",critical:"重大服務中斷"};
  for(const key of ["public_openai","public_codex"]){let row=group.querySelector('[data-api="'+key+'"]');if(!row){row=node("section",null,"api-information-row");row.dataset.api=key;row.append(node("h4"),node("p",null,"public-query-result"));group.append(row);}updateText(row.querySelector("h4"),ui(apiCatalog[key][0]));const value=apiValue(key),result=row.querySelector("p");setQueryStatus(result,value?.health==="ok"?value.version||ui(states[value.indicator]||"未知"):ui(value?.health==="unsupported"?"服務尚未更新, 請重新啟動 LAM":value?.health==="error"?"查詢失敗":""),value?.health==="error"?"error":value?.health==="unsupported"?"warning":value?.health==="ok"?value.indicator&&value.indicator!=="none"?"warning":"success":"neutral",value?.checked_at);if(value?.checked_at)bindHelp(result,ui("查詢時間")+": "+when(value.checked_at)+(value.updated_at?" · "+ui("來源更新時間")+": "+when(value.updated_at):""),{allowSameText:true});apiActions(row,key,renderPublicApiInformation,result);}
  renderPlatformInformation("models",parent);
}
function renderPlatformMode(){
  const parent=$("view-usage");let panel=$("platform-mode");if(!panel){panel=node("section",null,"panel");panel.id="platform-mode";panel.append(node("h3",ui("OpenAI Platform")),node("p",null,"platform-mode-status"),node("p",null,"muted"));parent.append(panel);}
  const mode=data.platform_credentials?.mode;updateText(panel.querySelector("h3"),ui("OpenAI Platform"));updateText(panel.querySelector(".platform-mode-status"),ui(mode==="with_key"?"有 key 模式: 已載入 Admin key, 查詢後確認權限":mode==="no_key"?"無 key 模式: 本機監測可用, Platform 查詢未啟用":"服務尚未更新, 請重新啟動 LAM"));updateText(panel.querySelector(".muted"),ui("設定 OPENAI_ADMIN_KEY 並重新啟動 LAM, 金鑰只由後端讀取"));
}
function renderPlatformInformation(source,parent){
  if(!apiQueriesVisible&&!["decisions","costs"].includes(source))return;
  const key="platform_"+source,id="platform-"+source;let panel=$(id);if(!panel){panel=node("section",null,"panel");panel.id=id;panel.append(node("h3",ui("OpenAI Platform")+" · "+ui(apiCatalog[key][0])),node("p",null,"muted"),node("div",null,"platform-table"));parent.append(panel);}
  const value=apiValue(key),note=panel.querySelector("p"),health={unsupported:"服務尚未更新, 請重新啟動 LAM",missing_credentials:"未設定金鑰",unauthorized:"金鑰權限不足",rate_limited:"已達查詢速率限制",error:"查詢失敗"};setQueryStatus(note,ui(!value?"":value.health==="ok"?value.has_more?"目前頁面資料":"查詢成功":health[value.health]||"查詢失敗"),value?.health==="ok"?"success":value?.health==="missing_credentials"?"neutral":["rate_limited","unsupported"].includes(value?.health)?"warning":value?"error":"neutral",value?.checked_at);bindHelp(note,source==="models"?"OPENAI_API_KEY":ui("最近 7 個 UTC 日期")+" · OPENAI_ADMIN_KEY",{allowSameText:true});
  const captions=source==="models"?["模型","建立時間","提供者"]:["usage","decisions"].includes(source)?["日期","輸入 Token","快取輸入 Token","輸出 Token","模型請求數"]:["日期","費用"],rows=(value?.items||[]).map(item=>{const row=node("tr");if(source==="models"){cell(row,item.id,"mono");cell(row,when(item.created_at));cell(row,item.owned_by||"--");}else{cell(row,when(item.start_time));if(["usage","decisions"].includes(source))for(const field of ["input_tokens","input_cached_tokens","output_tokens","num_model_requests"])valueCell(row,item[field]);else cell(row,Object.entries(item.amounts||{}).map(([currency,amount])=>amount+" "+currency.toUpperCase()).join(" · ")||"--");}return row;});const host=panel.querySelector(".platform-table");renderProjection(host,[locale,value,presentation.numberNotation],()=>{host.replaceChildren(table(captions,rows,"",id+"-rows"));attachTables(false,host);});apiActions(panel,key,()=>renderPlatformInformation(source,parent),note);
  updateText(panel.querySelector("h3"),ui("OpenAI Platform")+" · "+ui(apiCatalog[key][0]));
  let scope=panel.querySelector(".platform-scope");if(!scope){scope=node("p",null,"muted platform-scope");panel.append(scope);}updateText(scope,ui(source==="costs"?"組織費用, 依官方帳務資料彙總":source==="decisions"?"Decisions 組織用量, 每次 API 呼叫計為一筆請求":"最近 7 個 UTC 日期")+" · "+ui("最近 7 個 UTC 日期"));
  if(source==="costs"&&!panel.querySelector(".platform-billing")){const link=node("a","OpenAI Billing","platform-billing");link.href="https://platform.openai.com/settings/organization/billing/overview";link.target="_blank";link.rel="noopener noreferrer";panel.append(link);}
  const available=data.platform_credentials?.available?.[source];panel.querySelector(".api-query-actions button").disabled=available!==true||pendingApiQueries.has(key);if(available===false)setQueryStatus(note,ui("未設定金鑰"),"neutral");
}
function renderObservationSettings(){
  const api=$("observation-api"),monitoring=$("observation-data"),mcp=$("observation-mcp"),recording=$("observation-recording");api?.replaceChildren();monitoring.replaceChildren();mcp.replaceChildren();recording.replaceChildren();
  const purposes={model_api:"讀取既有模型 API 診斷 metadata, 不修改來源紀錄設定",codex:"讀取對話狀態與 Token 紀錄",metadata:"補充對話名稱, 專案與執行設定",usage:"讀取帳戶額度與 Credits 快照",codex_account:"透過已登入的 Codex CLI 查詢官方帳戶額度與 Token 統計, 至少快取 60 秒",tool_events:"辨識工具呼叫與回傳時間",web:"整理網路操作與參考頁面",files:"辨識檔案讀寫操作",git:"辨識 Git 操作",worktrees:"唯讀檢查已載入專案與 Codex 管理目錄的 Git 工作樹",skills:"保存技能讀取紀錄",checks:"辨識 test, build 與 lint 操作",sqlite:"辨識 SQL 操作與 SQLite 診斷",errors:"整理錯誤明細與最近 24 小時紀錄",logs:"讀取來源 Log 與執行紀錄",mcp:"辨識 MCP 操作與結果",jev:"讀取 Jev 用量與耗時",jev_calls:"讀取指定 Jev 呼叫的送出與回傳內容"};
  function observation(key,parent){if(data.settings.observations[key]==null||(key.startsWith("jev")&&!data.availability?.jev))return;const row=node("div",null,"setting-row"),input=node("input"),name=node("span",observationLabels[key]||key);input.setAttribute("aria-label",name.textContent);input.type="checkbox";input.className="switch";input.setAttribute("role","switch");input.checked=!!data.settings.observations[key];input.name=key;bindHelp(name,ui(purposes[key]));row.append(name,input);input.addEventListener("change",async()=>{const requested=input.checked;input.disabled=true;try{await changeSettings({observations:{[key]:requested}});}catch{input.checked=!requested;}finally{input.disabled=false;}});parent.append(row);}
  const groups=node("div",null,"observation-groups");for(const [title,keys]of [["對話與用量",["codex","metadata","usage","tool_events"]],["專案活動",["files","git","worktrees","skills","checks","web"]],["診斷紀錄",["errors","logs","sqlite","model_api"]]]){const card=node("section",null,"observation-group");card.append(node("h4",ui(title)));for(const key of keys)observation(key,card);groups.append(card);}monitoring.append(groups);
  renderApiSettings(api);
  for(const key of ["mcp"])observation(key,mcp);
  const searchLabel=node("label",ui("搜尋 MCP"),"document-label"),search=node("input"),sources=node("div",null,"source-settings-grid");search.type="search";search.placeholder=ui("來源名稱或標籤");searchLabel.append(search);mcp.append(searchLabel,sources);
  for(const source of data.mcp?.servers||[]){
    const card=node("section",null,"source-setting-card"),head=node("div",null,"setting-row"),input=node("input");input.type="checkbox";input.className="switch";input.setAttribute("role","switch");input.checked=source.enabled;input.setAttribute("aria-label",source.server+ui(" 檢查開關"));head.append(node("strong",source.server,"mono"),input);card.append(head);input.addEventListener("change",async()=>{const requested=input.checked;input.disabled=true;try{await changeSettings({mcp_sources:{[source.server]:requested}});}catch{input.checked=!requested;}finally{input.disabled=false;}});
    const row=node("label",ui("分類"),"setting-row"),select=node("select");select.setAttribute("aria-label",source.server+ui(" 分類"));for(const [key,text]of Object.entries(data.mcp.categories)){const option=node("option",ui(text));option.value=key;select.append(option);}select.value=source.category;row.append(select);card.append(row);select.addEventListener("change",async()=>{select.disabled=true;try{await changeSettings({mcp_categories:{[source.server]:select.value}});}catch{select.value=source.category;}finally{select.disabled=false;}});
    const labels=node("label",ui("用途標籤"),"document-label"),tags=node("input"),defaultTags=mcpTags({...source,tags:null},data.mcp.events||[]).map(tag=>tag.textContent);tags.type="text";tags.maxLength=180;tags.value=(source.tags||defaultTags).join(", ");tags.setAttribute("aria-label",source.server+ui(" 用途標籤"));bindHelp(labels,ui("最多 4 個標籤, 每個 40 字, 以逗號分開"));labels.append(tags);card.append(labels);
    const description=node("textarea"),descriptionLabel=node("label",ui("用途說明"),"document-label");description.rows=3;description.maxLength=400;description.value=source.description||"";description.setAttribute("aria-label",source.server+ui(" 用途說明"));descriptionLabel.append(description);
    const actions=node("div",null,"settings-actions"),save=button(ui("儲存"),async()=>{const list=[...new Set(tags.value.split(/[,，]/).map(text=>text.trim()).filter(Boolean))];if(list.length>4||list.some(text=>text.length>40)){feedback("settings-message",ui("最多 4 個標籤, 每個 40 字, 以逗號分開"),"error");return;}save.disabled=true;try{await changeSettings({mcp_descriptions:{[source.server]:description.value.trim()===source.default_description?"":description.value.trim()},mcp_tags:{[source.server]:JSON.stringify(list)===JSON.stringify(defaultTags)?[]:list}});feedback("settings-message",ui("MCP 設定已儲存"));renderObservationSettings();}catch{}finally{save.disabled=false;}}),reset=button(ui("還原預設"),async()=>{try{await changeSettings({mcp_descriptions:{[source.server]:""},mcp_tags:{[source.server]:[]},mcp_categories:{[source.server]:source.default_category}});renderObservationSettings();}catch{}});reset.hidden=!["mcp_descriptions","mcp_tags","mcp_categories"].some(key=>Object.hasOwn(data.settings[key]||{},source.server));actions.append(save,reset);card.append(descriptionLabel,actions);const tagValues=()=>JSON.stringify([...new Set(tags.value.split(/[,\uFF0C]/).map(text=>text.trim()).filter(Boolean))]),initialDescription=description.value.trim(),initialTags=tagValues(),syncSave=()=>save.hidden=description.value.trim()===initialDescription&&tagValues()===initialTags;description.addEventListener("input",syncSave);tags.addEventListener("input",syncSave);syncSave();card.dataset.sourceSearch=(source.server+" "+(source.tags||defaultTags).join(" ")).toLowerCase();sources.append(card);
  }
  search.addEventListener("input",()=>{const query=search.value.trim().toLowerCase();for(const card of sources.children)card.hidden=!card.dataset.sourceSearch.includes(query);});
  recording.append(node("p",ui("紀錄設定由各 MCP 來源管理"),"muted"));
  const recordingCards=node("div",null,"recording-cards");recording.append(recordingCards);
  for(const source of data.mcp?.servers||[]){
    if(source.server==="web")continue;
    const state=data.mcp.recording_status?.[source.server],report=data.mcp.telemetry?.[source.server],card=node("article",null,"recording-card"),head=node("header"),items=[],flags=Object.entries(state?.flags||{});
    head.append(node("strong",source.server,"mono"),tag(ui(data.mcp.categories[source.category])||source.category));card.append(head);
    if(flags.length)for(const [key,flag]of flags){const label=flags.length===1?ui("來源紀錄"):/telemetry/i.test(key)?ui("Telemetry 開關"):/recording/i.test(key)?ui("紀錄開關"):metricLabel(key);items.push([label,tag(ui(flag.enabled?"已啟用":"已停用"),flag.enabled?"enabled":"disabled"),ui("來源回報的紀錄或 Telemetry 開關")+". "+key]);}
    else items.push([ui("來源紀錄"),tag(state?.enabled==null?ui("未回報開關"):ui(state.enabled?"已啟用":"已停用"),state?.enabled==null?"unknown":state.enabled?"enabled":"disabled"),ui("來源回報的紀錄或 Telemetry 開關")]);
    const observed=source.calls>0||source.recognized>0||(report?.summary?.calls||0)>0||(report?.recent?.length||0)>0,active=source.enabled&&data.settings.observations.mcp&&(data.settings.observations.codex||report&&report.health!=="paused");
    items.push([ui("本機檢查"),tag(ui(!active?"檢查已暫停":observed?"已取得紀錄":"等待紀錄"),!active?"paused":observed?"observed":"waiting")]);card.append(metadataList(items));
    const meta=node("div",null,"recording-meta");if(state?.health)meta.append(tag(labels.status[state.health]||logHealthLabels[state.health]||state.health));meta.append(sourceUpdated(state?.observed_at||report?.updated_at||source.last_at));card.append(meta);recordingCards.append(card);
  }
  if(!recordingCards.childElementCount)recording.append(node("p","--","empty"));syncHelp();
}
let settingsNavigation,settingsSections;
async function openSettings(){
  $("language-select").value=locale;
  $("display-options").value=display.options.join(", ");fillDisplayOptions($("default-ranking"),display.ranking);fillDisplayOptions($("default-table"),display.table);$("default-lines").value=display.lines??displayDefaults.lines;for(const [id,key]of [["default-main-summary","mainSummary"],["default-sub-summary","subSummary"]])$(id).value=display[key]??displayDefaults[key];
  if(!data)return;applyAppearance();syncSessionTracking();syncRetentionSettings();
  let retention=null;
  if(!data.settings){
    try{const response=await request("/api/settings");if(response.ok&&Number.isInteger(response.data?.activity_retention_days)){retention=response.data.activity_retention_days;partialRetention=retention;renderSourceStatus(selectSourceStatus({...data,locale}));}}catch{}
  }
  settingsNavigation.setAvailable(data.settings?settingsSections:retention===null?["外觀","顯示"]:["外觀","顯示","更新與追蹤"],"外觀");
  $("debug-mode").closest(".setting-row").hidden=!data.settings;
  $("debug-help").hidden=!data.settings;
  if(!data.settings){
    if(retention!==null)$("activity-retention-days").value=retention;
    if(!$("settings-dialog").open)openDialog($("settings-dialog"));
    if(retention===null)feedback("settings-message",ui("資料暫時無法讀取"),"error");
    return;
  }
  renderObservationSettings();
  docTools=[...new Set([...docTools,...Object.keys(data.codex.tools||{}),...Object.keys(data.codex.nested_tools||{}),...Object.keys(data.settings.tool_descriptions||{})])].sort();renderToolDocs();
  $("settings-message").textContent="";if(!$("settings-dialog").open)openDialog($("settings-dialog"));
}

const tableViews=new Map(),specialTables=new Set(["codex-rows","mcp-rows","docs-rows"]);
const tableStates=Object.fromEntries(Object.entries(preferences.tables||{}).filter(([key,value])=>key.length<=400&&value&&(value.size==="all"||Number.isInteger(value.size)&&value.size>=1&&value.size<=200)&&Number.isInteger(value.page)&&value.page>0).slice(0,500));
for(const state of Object.values(tableStates)){for(const key of ["columns","hidden"])if(Array.isArray(state[key]))state[key]=state[key].map(currentCopyKey);if(typeof state.sort?.header==="string")state.sort.header=currentCopyKey(state.sort.header);if(state.filters)state.filters=Object.fromEntries(Object.entries(state.filters).map(([key,value])=>[currentCopyKey(key),value]));}
if((preferences.tableSchema||1)<2&&tableStates["codex-rows"]?.sort?.column>=3)tableStates["codex-rows"].sort.column++;
if((preferences.tableSchema||1)<3){
  const mappings={"codex-rows":[0,3,6,8,9,10,11,12,13,14,15],"mcp-rows":[0,1,2,4,7,8],"file-rows":[0,1,2,3,4,6,7],"jev-rows":[0,1,3,4,5,7,8]};
  for(const [key,mapping]of Object.entries(mappings))if(tableStates[key]?.sort?.column>=0)tableStates[key].sort.column=mapping[tableStates[key].sort.column]??-1;
}
if((preferences.tableSchema||1)<4)for(const key of ["mcp-rows","file-rows","web-event-rows"])if(tableStates[key]?.sort?.column>=2)tableStates[key].sort.column++;
if((preferences.tableSchema||1)<5&&tableStates["web-event-rows"]?.sort?.column>=5)tableStates["web-event-rows"].sort.column=tableStates["web-event-rows"].sort.column===5?6:8;
if((preferences.tableSchema||1)<6){const state=tableStates["web-event-rows"];if(state?.sort){if(state.sort.header==="參考網址"){state.sort.column=-1;delete state.sort.header;}else if(state.sort.column>=6)state.sort.column--;}if(state?.hidden)state.hidden=state.hidden.filter(label=>!["參考網址","參考網址 (個)"].includes(label));}
if((preferences.tableSchema||1)<7&&tableStates["codex-rows"]?.sort?.column>=14)tableStates["codex-rows"].sort.column++;
if((preferences.tableSchema||1)<8&&tableStates["skill-rows"]){const state=tableStates["skill-rows"];for(const key of ["columns","hidden"])if(state[key])state[key]=state[key].map(label=>label==="時間"?"讀取時間":label);if(state.sort?.column>=0)state.sort.column=[2,1,0][state.sort.column]??state.sort.column;}
if((preferences.tableSchema||1)<9&&tableStates["codex-rows"]?.sort?.column>=17&&!tableStates["codex-rows"].sort.header)tableStates["codex-rows"].sort.column++;
const timeHeaderNames={"model-api-rows":"呼叫時間","context-rows":"Context 更新時間","dot-rows":"產出時間","dot-activity-rows":"活動時間","check-rows":"執行時間","git-rows":"執行時間","file-rows":"操作時間","sqlite-rows":"呼叫時間","mcp-rows":"呼叫時間","web-event-rows":"呼叫時間","error-rows":"事件時間","log-rows":"記錄時間","subagent-rows":"建立時間"};
if((preferences.tableSchema||1)<10)for(const [key,label]of Object.entries(timeHeaderNames)){const state=tableStates[key];if(!state)continue;for(const field of ["columns","hidden"])if(state[field])state[field]=state[field].map(value=>value==="時間"?label:value);if(state.sort?.header==="時間")state.sort.header=label;if(state.filters?.時間){state.filters[label]=state.filters.時間;delete state.filters.時間;}}
preferences.tableSchema=10;
const defaultHiddenColumns={"sqlite-rows":["操作類型","資料庫引擎","紀錄方式","工具整次耗時 (ms)","Call ID","影響列數","回傳列數"],"log-rows":["專案","操作","錯誤類型","檔案","紀錄 ID"],"log-source-rows":["已讀取 (bytes)","已讀取 (行)","過長紀錄 (行)"],"error-rows":["專案","工具"],"codex-rows":["Thread ID","專案","類型","位置","活動來源","Reasoning 等級","Input","Cached input","Output","Reasoning output","快取命中率 (%)","工具 (次)","工作總耗時 (秒)"],"mcp-rows":["專案","分類","紀錄方式","操作摘要"],"file-rows":["紀錄方式","工具回傳時間","讀取量 (bytes)","寫入量 (bytes)","送出文字大小 (UTF-8 bytes)","Call ID"],"jev-rows":["HTTP 結果"],"web-event-rows":["專案","紀錄方式"]};
let tableSettingsKey=null;

const sortCollator=new Intl.Collator("zh-TW",{numeric:true,sensitivity:"base"});
function comparable(value){if(value==null||value===""||value==="--"||value===ui("未知")||value===ui("--"))return null;if(typeof value==="number")return value;const text=String(value).trim();if(/^-?[\d,]+(?:\.\d+)?$/.test(text))return Number(text.replaceAll(",",""));const date=text.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);if(date)return new Date(Number(date[1]),Number(date[2])-1,Number(date[3]),Number(date[4]),Number(date[5]),Number(date[6]||0)).getTime();return text;}
function compareValues(a,b,descending){a=comparable(a);b=comparable(b);if(a===null)return b===null?0:1;if(b===null)return -1;const result=typeof a==="number"&&typeof b==="number"?a-b:sortCollator.compare(String(a),String(b));return descending?-result:result;}
function sortableColumn(label){return !/^(?:操作|操作摘要|用途說明|工具用途|顯示文字|actions?|purpose|description|表示文字|用途説明)$/i.test(label);}
function recentActivityColumn(view){const rows=view.rows?.length?view.rows:targetTableRows(view.body);for(const header of ["最近活動時間","最近活動"]){const index=view.headers.indexOf(header);if(index>=0&&rows.some(row=>comparable(rowValue(row,index))!==null))return index;}return -1;}
function tableSort(key){
  const saved=tableStates[key]?.sort,view=tableViews.get(key);if(saved&&(saved.column>=0||saved.header&&view?.headers.includes(saved.header))&&(!view||sortableColumn(view.headers[saved.header?view.headers.indexOf(saved.header):saved.column]||"")))return saved;if(!view)return {column:-1,descending:true};
  const timed=label=>/時間|日期|最近活動|最近檢查|time|date|last activity|最終|日時|更新/i.test(label)&&!/耗時|duration|latency|実行時間|処理時間/i.test(label),measured=label=>/次|數|量|大小|bytes|token|P\d+|平均|呼叫|count|calls|reads|size|total|input|output|耗時|duration|latency|件数|回数|サイズ|容量/i.test(label);let column=recentActivityColumn(view),descending=true;if(column<0)column=view.headers.findIndex(label=>sortableColumn(label)&&timed(label));
  if(column<0)column=view.headers.findIndex(label=>sortableColumn(label)&&measured(label));if(column<0){column=view.headers.findIndex(sortableColumn);descending=false;}return {column,descending};
}
function sortColumn(key,sort){const view=tableViews.get(key);return sort.header&&view?.headers.includes(sort.header)?view.headers.indexOf(sort.header):sort.column;}
function tableInteracting(view){return view?.updateGuard?view.updateGuard.held:view&&(view.hovered||view.interactionRoot?.contains(document.activeElement));}
function deferTable(view){view.pendingUpdate=true;view.table.dataset.pendingUpdate="true";if(view.disclosureSummary)view.disclosureSummary.title=ui("操作期間保留列順序, 離開後套用最新列表");}
function resumeTable(view){if(!view.pendingUpdate||tableInteracting(view)||!view.table.isConnected)return;renderSnapshot(data);}
const tableRecords=new Map();
function uniqueRecords(items,key){const result=new Map();for(const item of items){const id=key(item);if(id)result.set(id,result.has(id)?null:item);}return result;}
function sortRecords(key,items,columns,time){const view=tableViews.get(key);if(backgroundSnapshot&&tableInteracting(view)&&tableRecords.has(key)){deferTable(view);const previous=tableRecords.get(key);if(view.updateGuard?.contentHeld!==false)return previous;const identity=item=>item.call_id||item.thread_id||item.id,current=uniqueRecords(items,identity),old=uniqueRecords(previous,identity);const rows=previous.map(item=>old.get(identity(item))&&current.get(identity(item))||item);tableRecords.set(key,rows);return rows;}const sort=tableSort(key),index=sortColumn(key,sort),get=index<0?time:columns[index]||time,rows=[...items].sort((a,b)=>compareValues(get(a),get(b),sort.descending));tableRecords.set(key,rows);return rows;}
function sortRows(key,view,rows=view.rows){const sort=tableSort(key),column=sortColumn(key,sort),index=column<0?view.headers.findIndex(label=>/時間|日期/.test(label)&&!label.includes("耗時")):column;const get=row=>index<0?row.querySelector("[data-sort-time]")?.dataset.sortTime:rowCells(row)[index]?.dataset.sortValue??rowValue(row,index);return [...rows].sort((a,b)=>compareValues(get(a),get(b),sort.descending));}
function changeTableSort(key,sort){if(sort.column>=0)sort.header=tableViews.get(key)?.headers[sort.column];const size=key==="codex-rows"?$("page-size").value:tableStates[key]?.size||display.table;tableStates[key]={...tableStates[key],size:size==="all"?"all":Number(size),page:1,sort};if(inlineHistories.get(key)?.enabled){renderInlineHistory(inlineHistories.get(key));persistTables();return;}if(key==="codex-rows"){page=1;lazyLimit=50;renderCodex();}else if(key==="mcp-rows"){mcpPage=1;renderMcp();}else if(key==="docs-rows"){docsPage=1;renderToolDocs();}else paginateTable(key);persistTables();attachTables();if($("table-dialog").open)renderTableSort(key);}
function renderTableSort(key){const view=tableViews.get(key),sort=tableSort(key);$("table-sort-column").replaceChildren(...[[-1,ui("自動排序 (預設)")],...view.headers.map((label,index)=>[index,ui(label)]).filter(([,label])=>sortableColumn(label))].map(([value,label])=>{const option=node("option",label);option.value=value;return option;}));$("table-sort-column").value=String(sortColumn(key,sort));$("table-sort-direction").value=sort.descending?"desc":"asc";}
$("table-sort-column").addEventListener("change",()=>{changeTableSort(tableSettingsKey,{column:Number($("table-sort-column").value),descending:$("table-sort-direction").value==="desc"});feedback("table-settings-message",ui("排序已更新"));});
$("table-sort-direction").addEventListener("change",()=>{changeTableSort(tableSettingsKey,{column:Number($("table-sort-column").value),descending:$("table-sort-direction").value==="desc"});feedback("table-settings-message",ui("排序已更新"));});


const originalCells=new WeakMap();
function rowCells(row){let cells=originalCells.get(row);if(!cells){cells=[...row.children].sort((a,b)=>Number(a.dataset.columnIndex)-Number(b.dataset.columnIndex));originalCells.set(row,cells);}return cells;}
function rowValue(row,index){const cell=rowCells(row)[index];return cell?.querySelector(".tool")?.getAttribute("aria-label")||cell?.textContent.trim()||"--";}
function matchingRows(key,rows){const view=tableViews.get(key),filters=tableStates[key]?.filters||{},query=(filters.search||"").toLowerCase();return rows.filter(row=>(!query||rowCells(row).map(cell=>cell.textContent).join(" ").toLowerCase().includes(query))&&view.headers.every((header,index)=>!filters[header]||filters[header]===rowValue(row,index)));}
function updateFilterSummary(section){const controls=section.querySelector(".filters"),summary=section.querySelector("summary"),active=[...controls.querySelectorAll("input,select")].filter(control=>!control.disabled&&!control.closest("label")?.hidden&&String(control.value).trim()!==(control.dataset.filterDefault||""));summary.textContent=ui("篩選")+(active.length?" · "+ui("已套用 ")+fmt(active.length)+ui(" 項"):"");}
function attachFilterSections(scope=document){
  const editor=scope.querySelector(".document-toolbar");if(editor&&!editor.querySelector(".filters")){const controls=node("div",null,"filters compact-filters");for(const label of editor.querySelectorAll(":scope>label"))controls.append(label);editor.prepend(controls);}
  for(const controls of scope.querySelectorAll(".filters")){
    for(const input of controls.querySelectorAll("input,select"))if(input.dataset.filterDefault==null)input.dataset.filterDefault=input.tagName==="SELECT"?([...input.options].find(option=>option.defaultSelected)||input.options[0])?.value||"":input.defaultValue||"";
    let section=controls.parentElement;
    if(!section.classList.contains("filter-section")){
      const key=controls.dataset.filterKey||controls.querySelector("[id]")?.id;if(!key)continue;
      section=node("details",null,"filter-section");section.dataset.filterKey=key;section.open=!!controls.closest("dialog")||preferences.filterCollapsed?.[key]===false;const summary=node("summary",ui("篩選"));bindHelp(summary,ui("收合只隱藏篩選區, 已套用的條件仍會保留"));controls.before(section);section.append(summary,controls);
      section.addEventListener("toggle",()=>{if((preferences.filterCollapsed?.[key]!==false)===!section.open)return;preferences.filterCollapsed={...preferences.filterCollapsed,[key]:!section.open};saveView();});for(const event of ["input","change"])controls.addEventListener(event,()=>updateFilterSummary(section));
    }
    updateFilterSummary(section);
  }
}
function renderTableFilters(key){
  const view=tableViews.get(key);if(view.table.closest("dialog")||specialTables.has(key)||key==="file-rows")return;
  if(!view.filters){
    const wrap=view.table.closest(".table-wrap"),panel=wrap.closest(".panel"),existingControls=panel?.querySelectorAll("table").length===1?panel.querySelector(".filters"):null,controls=existingControls||node("div",null,"filters table-filters"),fields=new Map(),existing=[...controls.querySelectorAll("label")].map(label=>label.firstChild?.textContent.trim());
    const search=node("input"),label=node("label",ui("搜尋紀錄"));search.type="search";search.value=tableStates[key]?.filters?.search||"";label.append(search);controls.append(label);search.addEventListener("input",()=>update("search",search.value));
    for(const [index,header]of view.headers.entries())if(/對話|專案|來源|工具$|操作$|結果$|Skill$|類型$|等級$|事件$|Model$|紀錄方式|目錄名稱/.test(header)&&!existing.includes(ui(header))){const select=node("select"),label=node("label",ui(header));select.setAttribute("aria-label",view.title+" · "+ui(header));select.addEventListener("change",()=>update(header,select.value));fields.set(header,{index,select});label.append(select);controls.append(label);}
    function update(header,value){tableStates[key]={...tableStates[key],page:1,filters:{...tableStates[key]?.filters,[header]:value}};paginateTable(key);syncMetricSources();redrawSummaries();for(const scope of Object.keys(preferences.cardLayouts||{}))applyCardLayout(scope);persistTables();}
    controls.dataset.filterKey=key;if(!existingControls)wrap.before(controls);view.filters={controls,fields,search};
  }
  for(const [header,{index,select}]of view.filters.fields){const values=[...new Set(view.rows.map(row=>rowValue(row,index)))].sort(sortCollator.compare),signature=JSON.stringify(values),selected=tableStates[key]?.filters?.[header]||"";if(select.dataset.signature!==signature){select.replaceChildren(...["",...values].map(value=>{const option=node("option",value||ui("全部"));option.value=value;return option;}));select.dataset.signature=signature;}if(!values.includes(selected)&&selected){tableStates[key].filters[header]="";select.value="";}else select.value=selected;}
}
function adaptTable(view){
  if(view.table.closest("[hidden]")||view.table.closest("dialog")&&!view.table.closest("dialog").open)return;
  const wrap=view.table.closest(".table-wrap"),width=wrap.clientWidth,visible=view.visibleColumns?.length??view.headerCells.filter(cell=>!cell.hidden).length,font=Number(document.documentElement.dataset.font)||14,stacked=width<760,minimum=visible*110*font/14;
  view.table.classList.add("table-fluid");view.table.classList.toggle("table-stacked",stacked);view.table.style.minWidth=!stacked&&minimum>width?minimum+"px":"";const scroll=!stacked&&(minimum>width||view.table.offsetWidth>width+1);wrap.classList.toggle("table-scroll",scroll);wrap.tabIndex=scroll?0:-1;
  if(scroll){wrap.setAttribute("role","region");wrap.setAttribute("aria-label",view.title+ui(" · 左右捲動查看欄位"));}else{wrap.removeAttribute("role");wrap.removeAttribute("aria-label");}
  for(const th of view.headerCells)if(th.querySelector("button"))th.querySelector("button").tabIndex=stacked?-1:0;
  syncTableHead(view);
}
function syncTableEmpty(view){
  const empty=!targetTableRows(view.body).length,wrap=view.table.closest(".table-wrap"),message=wrap.parentElement.querySelector(":scope>.empty:not(.table-empty)");view.table.tHead.hidden=empty;let note=wrap.querySelector(":scope>.table-empty");if(!note){note=node("p",null,"empty table-empty");note.setAttribute("role","status");wrap.append(note);}note.hidden=!empty||!!(message&&!message.hidden&&message.textContent.trim());note.textContent=ui(view.rows.length?"沒有符合條件的紀錄":"目前沒有資料");
}
function syncTableHead(view){if(view.table.tHead)view.table.tHead.style.transform="";}
const defaultColumnHeaders=["平均 Token / 秒","最近活動時間","時間","呼叫時間","對話名稱","對話","專案","技能","操作","SQL 操作","檔案位置","資料庫位置","工具","來源","Model","Reasoning 等級","狀態","結果","工具回傳狀態","錯誤說明","等級","操作類型","資料庫引擎","類型","位置","活動來源","Input","Cached input","Output","Reasoning output","Total","工具 (次)","工作總耗時 (秒)","耗時 (ms)","工具耗時 (ms)","工具整次耗時 (ms)","工具回傳時間","紀錄方式","代碼","Thread ID","Call ID"];
function columnOrder(key){const view=tableViews.get(key),saved=tableStates[key]?.columns,recent=recentActivityColumn(view),defaults=(recent>=0?[view.headers[recent]]:[]).concat(key==="codex-rows"?["對話名稱","狀態","Model","Total","平均 Token / 秒","最近活動時間"].concat(view.headers):key==="docs-rows"?view.headers:defaultColumnHeaders.filter(header=>view.headers.includes(header)).concat(view.headers));return [...new Set((Array.isArray(saved)?saved:[]).filter(header=>view.headers.includes(header)).concat(defaults))].map(header=>view.headers.indexOf(header));}
function setGlobalHeatmap(enabled){const previous=display.heatmap===true;display={...display,heatmap:enabled};for(const [key,state]of Object.entries(tableStates)){if(state.heatmapCustom!==true&&state.heatmap===previous)delete state.heatmap;if(tableViews.has(key))applyTableHeatmap(key);}for(const key of tableViews.keys())if(!tableStates[key])applyTableHeatmap(key);}
function applyTableHeatmap(key){
  const view=tableViews.get(key),enabled=(tableStates[key]?.heatmap??display.heatmap)===true;if(!enabled&&!view.heatmapActive)return;view.heatmapActive=enabled;const rows=targetTableRows(view.body),maximum=[];
  for(const row of rows)for(const [index,cell]of rowCells(row).entries())if(cell.dataset.heatValue!=null)maximum[index]=Math.max(maximum[index]||0,Number(cell.dataset.heatValue));
  for(const row of specialTables.has(key)?rows:view.rows)for(const [index,cell]of rowCells(row).entries()){const value=Number(cell.dataset.heatValue),active=enabled&&cell.dataset.heatValue!=null&&maximum[index]>0&&value>0;cell.classList.toggle("heat-cell",active);if(active)cell.style.setProperty("--heat-opacity",String(.04+.2*Math.min(1,value/maximum[index])));else cell.style.removeProperty("--heat-opacity");}
}
function applyTableColumns(key){
  const view=tableViews.get(key);if(!view)return;const hidden=Array.isArray(tableStates[key]?.hidden)?tableStates[key].hidden:defaultHiddenColumns[key]||[],order=columnOrder(key).filter(index=>!hidden.includes(view.headers[index])),signature=order.join(","),motion=childMotion(view.table);
  view.visibleColumns=order;view.headerRow??=view.table.tHead?.rows[0]||view.headerCells.find(cell=>cell.parentElement)?.parentElement;
  for(const th of view.headerCells)th.hidden=false;
  if(view.orderSignature!==signature){const cells=order.map(index=>view.headerCells[index]);if(WorkbenchUI.reconcileChildren)WorkbenchUI.reconcileChildren(view.headerRow,cells,{motion:!!view.orderSignature&&motion});else view.headerRow.replaceChildren(...cells);view.orderSignature=signature;}
  for(const row of specialTables.has(key)?targetTableRows(view.body):view.rows){const cells=rowCells(row);for(const [index,td]of cells.entries()){td.hidden=false;td.dataset.label=ui(view.headers[index]||"");}if(row.dataset.columnOrder!==signature){const visible=order.map(index=>cells[index]).filter(Boolean);if(WorkbenchUI.reconcileChildren)WorkbenchUI.reconcileChildren(row,visible,{motion:!!row.dataset.columnOrder&&motion&&row.isConnected});else row.replaceChildren(...visible);row.dataset.columnOrder=signature;}}
  applyTableHeatmap(key);const alignments=order.map(index=>tableStates[key]?.alignments?.[view.headers[index]]).map(value=>["auto","start","end","center"].includes(value)?value:"auto");WorkbenchUI.setTableAlignment?.(view.table,alignments);adaptTable(view);
}
function moveColumn(key,header,target,after=false){
  if(header===target)return;const view=tableViews.get(key),columns=columnOrder(key).map(index=>view.headers[index]).filter(name=>name!==header),index=columns.indexOf(target);if(index<0)return;columns.splice(index+(after?1:0),0,header);tableStates[key]={...tableStates[key],columns};applyTableColumns(key);persistTables();if($("table-dialog").open&&tableSettingsKey===key){const scroller=$("table-columns").closest(".settings-content"),top=scroller.scrollTop,focused=document.activeElement.closest(".column-option")?.dataset.columnKey;renderTableColumns(key);if(focused)[...$("table-columns").children].find(el=>el.dataset.columnKey===focused)?.focus({preventScroll:true});scroller.scrollTop=top;feedback("table-settings-message",ui("欄位順序已更新"));}feedback("action-message",ui("欄位順序已更新"));
}
function edgeScroll(container,position,horizontal,changed){
  let frame;function tick(){const point=position();if(!point)return;const rect=container.getBoundingClientRect(),coordinate=horizontal?point.clientX:point.clientY,start=horizontal?rect.left:rect.top,end=horizontal?rect.right:rect.bottom,speed=coordinate<start+40?-12:coordinate>end-40?12:0,before=horizontal?container.scrollLeft:container.scrollTop;if(speed)container.scrollBy(horizontal?speed:0,horizontal?0:speed);if((horizontal?container.scrollLeft:container.scrollTop)!==before)changed();frame=requestAnimationFrame(tick);}frame=requestAnimationFrame(tick);return ()=>cancelAnimationFrame(frame);
}
function dragColumn(handle,key,header,isHeader=false){
  if(isHeader&&handle.closest("dialog"))return;
  if(isHeader)bindDragHelp(handle,"拖曳調整順序, 或用 Alt + 方向鍵移動");
  let drag=null,ghost=null,stopScroll=()=>{},clickTimer;const scope=isHeader?tableViews.get(key).table.querySelector("thead"):$("table-columns"),dialog=scope.closest("dialog"),allowed=()=>handle.isConnected&&(!dialog||dialog.open)&&(!isHeader||dragAllowed(handle)),clear=()=>{for(const el of scope.querySelectorAll("[data-column-key]"))el.classList.remove("column-dragging","column-drop-before","column-drop-after");};
  function clearClick(){clearTimeout(clickTimer);window.removeEventListener("click",blockClick,true);window.removeEventListener("pointerup",endClick);window.removeEventListener("pointerdown",clearClick);}
  function blockClick(event){event.preventDefault();event.stopImmediatePropagation();clearClick();}
  function endClick(){clickTimer=setTimeout(clearClick,0);}
  const stop=pointer=>{stopScroll();ghost?.remove();ghost=null;window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",finish);window.removeEventListener("pointercancel",cancel);window.removeEventListener("keydown",escape,true);window.removeEventListener("blur",cancel);dialog?.removeEventListener("close",cancel);if(handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer);};
  function cancel(event){if(!drag)return;const current=drag;drag=null;clear();stop(current.pointer);if(event?.type==="pointercancel"||event?.type==="blur"||event?.type==="close")clearClick();}
  function escape(event){if(event.key!=="Escape")return;event.preventDefault();event.stopImmediatePropagation();cancel();}
  function move(event){if(!drag||drag.pointer!==event.pointerId)return;if(!allowed()){cancel();return;}drag.event=event;if(!drag.moved&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;if(!drag.moved){drag.moved=true;handle.setPointerCapture(event.pointerId);window.addEventListener("click",blockClick,true);window.addEventListener("pointerup",endClick);window.addEventListener("pointerdown",clearClick);ghost=createDragPreview(handle);const container=isHeader?scope.closest(".table-wrap"):scope.closest(".settings-content");stopScroll=edgeScroll(container,()=>drag?.event,isHeader,()=>move(drag.event));}event.preventDefault();clear();handle.classList.add("column-dragging");const el=document.elementFromPoint(event.clientX,event.clientY)?.closest("[data-column-key]");drag.target=el&&scope.contains(el)&&el.dataset.columnKey!==header?el.dataset.columnKey:null;if(drag.target){const rect=el.getBoundingClientRect();drag.after=isHeader?event.clientX>rect.left+rect.width/2:event.clientY>rect.top+rect.height/2;el.classList.add(drag.after?"column-drop-after":"column-drop-before");}positionDragPreview(ghost,event);}
  function finish(event){if(!drag||drag.pointer!==event.pointerId)return;const current=drag;drag=null;clear();stop(current.pointer);if(allowed()&&current.moved&&current.target)moveColumn(key,header,current.target,current.after);}
  handle.addEventListener("pointerdown",event=>{if(!allowed()||event.button!==0||event.target.closest("input,select,textarea"))return;clearClick();drag={pointer:event.pointerId,x:event.clientX,y:event.clientY,moved:false,target:null,after:false};window.addEventListener("pointermove",move);window.addEventListener("pointerup",finish);window.addEventListener("pointercancel",cancel);window.addEventListener("keydown",escape,true);window.addEventListener("blur",cancel);dialog?.addEventListener("close",cancel);});
  handle.addEventListener("lostpointercapture",cancel);
  handle.addEventListener("keydown",event=>{if(!allowed()||event.target.closest("input,select,textarea")||isHeader&&!event.altKey||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(event.key))return;event.preventDefault();const view=tableViews.get(key),columns=columnOrder(key).map(index=>view.headers[index]).filter(name=>!isHeader||view.visibleColumns.includes(view.headers.indexOf(name))),index=columns.indexOf(header),after=["ArrowRight","ArrowDown","End"].includes(event.key),target=event.key==="Home"?columns[0]:event.key==="End"?columns.at(-1):columns[index+(after?1:-1)];if(target){moveColumn(key,header,target,after);if(isHeader)view.headerCells[view.headers.indexOf(header)].querySelector("button").focus();else [...$("table-columns").querySelectorAll("[data-column-key]")].find(el=>el.dataset.columnKey===header)?.focus();}});
}
function renderTableColumns(key){
  const view=tableViews.get(key),hidden=Array.isArray(tableStates[key]?.hidden)?tableStates[key].hidden:defaultHiddenColumns[key]||[];
  $("table-columns").replaceChildren(...columnOrder(key).map(index=>{const header=view.headers[index],option=node("div",null,"column-option"),label=node("label"),input=node("input");option.dataset.columnKey=header;option.tabIndex=0;option.setAttribute("aria-keyshortcuts","ArrowUp ArrowDown Home End");input.type="checkbox";input.checked=!hidden.includes(header);input.addEventListener("change",()=>{const next=new Set(tableStates[key]?.hidden||defaultHiddenColumns[key]||[]);if(input.checked)next.delete(header);else next.add(header);if(view.headers.every(name=>next.has(name))){input.checked=true;feedback("table-settings-message",ui("至少保留一個欄位"),"error");return;}tableStates[key]={...tableStates[key],hidden:[...next]};applyTableColumns(key);persistTables();feedback("table-settings-message",ui("顯示欄位已更新"));});label.append(input,node("span",ui(header)));const alignment=node("select");alignment.setAttribute("aria-label",ui(header)+" · "+ui("欄位對齊"));for(const [value,caption]of [["auto","自動"],["start","靠左"],["end","靠右"],["center","置中"]]){const item=node("option",ui(caption));item.value=value;alignment.append(item);}alignment.disabled=!WorkbenchUI.setTableAlignment;const saved=tableStates[key]?.alignments?.[header];alignment.value=["auto","start","end","center"].includes(saved)?saved:"auto";alignment.addEventListener("change",()=>{tableStates[key]={...tableStates[key],alignments:{...tableStates[key]?.alignments,[header]:alignment.value}};applyTableColumns(key);persistTables();});option.append(label,alignment,sortingHandle());dragColumn(option,key,header);return option;}));
}
function tableSize(key,fallback=display.table){const size=tableStates[key]?.size??fallback;return size==="all"?Number.MAX_SAFE_INTEGER:size;}
const tableRowStores=new WeakMap(),tablePageDirections=new WeakMap(),tablePageMoves=new Map();
function updateHoveredRows(view,rows){
  view.metricRevision=(view.metricRevision||0)+1;
  const identity=row=>row.dataset.recordKey||rowCells(row)[view.headers.indexOf("Call ID")]?.textContent.trim().replace(/^--$/,"");
  const current=uniqueRecords(rows,identity),previous=uniqueRecords(view.rows,identity);
  for(const row of targetTableRows(view.body)){
    const key=identity(row),next=previous.get(key)&&current.get(key);if(!next)continue;
    const cells=rowCells(row),values=rowCells(next);
    for(const [index,cell]of cells.entries()){
      const value=values[index];if(!value||cell.querySelector("button,a,input,select")||value.querySelector("button,a,input,select")||cell.dataset.heatValue==null&&value.dataset.heatValue==null)continue;
      updateText(cell,value.textContent);for(const field of ["heatValue","sortValue"])if(value.dataset[field]==null)delete cell.dataset[field];else cell.dataset[field]=value.dataset[field];cell.title=value.title;
    }
    row._rowAction=next._rowAction;
  }
  applyTableHeatmap(view.body.id||view.table.dataset.tableKey);
}
const virtualTableRows=new WeakMap();
function targetTableRows(body){return virtualTableRows.get(body)||tableRowStores.get(body)?.get()||[...body.children];}
function updateTableChildren(body,rows,pageDirection=0){if(!WorkbenchUI.createStore||!WorkbenchUI.reconcileChildren){body.replaceChildren(...rows);return;}let store=tableRowStores.get(body);const previous=store?.get();if(previous?.length===rows.length&&previous.every((row,index)=>row===rows[index])&&body.children.length===rows.length&&rows.every((row,index)=>body.children[index]===row))return;if(!store){store=WorkbenchUI.createStore([]);store.subscribe({immediate:false},items=>WorkbenchUI.reconcileChildren(body,items,{motion:body.children.length>0&&childMotion(body),pageDirection:tablePageDirections.get(body)||0}));tableRowStores.set(body,store);}tablePageDirections.set(body,pageDirection);store.set(rows);}
function replaceRows(id,...rows){
  const archive=inlineHistories.get(id);if(archive?.enabled){if(archive.rows)renderInlineHistory(archive);return;}
  const body=$(id);let view=tableViews.get(id);
  if(!view&&!specialTables.has(id)&&body.isConnected&&!body.closest("dialog:not([open])")){attachTables(false,body.closest(".panel")||body.parentElement);view=tableViews.get(id);}
  const previous=view?.rows||[...body.children];
  if(backgroundSnapshot&&tableInteracting(view)){if(view.updateGuard?.contentHeld===false)updateHoveredRows(view,rows);deferTable(view);return;}
  if(view){view.pendingUpdate=false;delete view.table.dataset.pendingUpdate;if(view.disclosureSummary)view.disclosureSummary.title="";}
  const helpText=el=>{const text=el.title||el.dataset.help||"",label=(el.getAttribute("aria-label")||el.textContent||"").trim();return el.dataset.helpSameText!=="true"&&text.trim()===label?fieldDescription(label)||"":text;};
  const signature=row=>JSON.stringify(rowCells(row).map(cell=>[cell.textContent,[...cell.classList].filter(name=>name!=="heat-cell").join(" "),helpText(cell),cell.dataset.sortValue,cell.dataset.heatValue,[...cell.querySelectorAll("button,a")].map(el=>[el.textContent,helpText(el),el.getAttribute("href")])]));
  const retained=new Map();for(const row of previous){const key=signature(row);if(!retained.has(key))retained.set(key,[]);retained.get(key).push(row);}
  rows=rows.map(row=>{const old=retained.get(signature(row))?.shift();if(!old)return row;old._rowAction=row._rowAction;const controls=rowCells(row).flatMap(cell=>[...cell.querySelectorAll("button")]);for(const [index,control]of rowCells(old).flatMap(cell=>[...cell.querySelectorAll("button")]).entries())control._action=controls[index]?._action;return old;});
  if(view){view.rows=rows;view.metricRevision=(view.metricRevision||0)+1;view.sourceChanged=false;collapseTable(view,id);applyTableColumns(id);if(!specialTables.has(id)){paginateTable(id);return;}}
  const previousPage=tablePageMoves.get(id),currentPage=id==="codex-rows"?page:id==="mcp-rows"?mcpPage:docsPage;tablePageMoves.delete(id);
  if(!view||!virtualizeTable(view,rows))updateTableChildren(body,rows,previousPage==null?0:Math.sign(currentPage-previousPage));
}
function collapseTable(view,key){
  if(Math.max(view.rows.length,targetTableRows(view.body).length)<=20)return;
  const wrap=view.table.closest(".table-wrap"),dialog=wrap.closest("dialog"),section=wrap.closest("[role=tabpanel]")||dialog;
  if(dialog&&[...section.querySelectorAll("table[data-table-key],table:has(tbody[id])")].at(-1)===view.table)return;
  if(wrap.closest(".table-disclosure"))return;
  const disclosure=node("details",null,"table-disclosure"),summary=node("summary",view.title,"wb-disclosure-summary"),panel=wrap.closest(".panel"),heading=panel?.querySelector(":scope>h3,:scope>h4,:scope>.panel-head"),whole=panel&&panel.querySelectorAll("table").length===1&&heading;
  disclosure.open=tableStates[key]?.open!==false;disclosure.dataset.tableDisclosure=key;
  if(panel){panel.dataset.fullWidth="true";panel.classList.add("table-panel");}
  if(whole){const content=[...panel.children].slice([...panel.children].indexOf(heading)+1);heading.before(disclosure);if(heading.classList.contains("panel-head")){heading.querySelector("h3,h4")?.remove();summary.append(...heading.childNodes);}heading.remove();disclosure.append(summary,...content);}else{const toolbar=wrap.previousElementSibling;let previous=toolbar.previousElementSibling;const description=[];while(previous&&!previous.matches("h3,h4,details,.table-wrap")){description.unshift(previous);previous=previous.previousElementSibling;}toolbar.before(disclosure);if(previous?.matches("h3,h4")&&previous.textContent.trim()===view.title){previous.remove();disclosure.append(...description);}disclosure.prepend(summary);disclosure.append(toolbar,wrap);if(view.footer)disclosure.append(view.footer);}
  for(const title of disclosure.querySelectorAll("h3,h4"))if(title.textContent.trim()===view.title)title.remove();
  const toolbar=disclosure.querySelector(".table-toolbar");if(toolbar){toolbar.classList.add("wb-action-group");summary.append(toolbar);for(const control of toolbar.querySelectorAll("button"))control.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();});}
  if(WorkbenchUI.bindDisclosure)view.disclosure=WorkbenchUI.bindDisclosure(disclosure);
  view.disclosureSummary=node("span",null,"table-fold-summary");summary.append(view.disclosureSummary);
  disclosure.addEventListener("toggle",()=>{if(tableStates[key]?.open===disclosure.open)return;tableStates[key]={...tableStates[key],size:tableStates[key]?.size||display.table,page:tableStates[key]?.page||1,open:disclosure.open};persistTables();if(disclosure.open)adaptTable(view);arrangeContentPanels();});
}
function updateTableSortHeaders(view,key){const sort=tableSort(key),column=sortColumn(key,sort),active=column<0?view.headers.findIndex(label=>/時間|日期/.test(label)&&!label.includes("耗時")):column;
    for(const [index,th]of view.headerCells.entries()){if(!sortableColumn(view.headers[index])){th.replaceChildren(document.createTextNode(ui(view.headers[index])));th.removeAttribute("aria-sort");continue;}th.setAttribute("aria-sort",index===active?sort.descending?"descending":"ascending":"none");if(!th.querySelector("button")){const control=button("",()=>{const current=tableSort(key),selected=sortColumn(key,current),column=selected<0?view.headers.findIndex(label=>/時間|日期/.test(label)&&!label.includes("耗時")):selected;changeTableSort(key,{column:index,descending:column===index?!current.descending:false});},"sort-header");th.replaceChildren(control);th.dataset.columnKey=view.headers[index];bindHelp(th,fieldDescription(view.headers[index])||"");dragColumn(th,key,view.headers[index],true);}th.querySelector("button").textContent=ui(view.headers[index])+(index===active?sort.descending?" ↓":" ↑":" ↕");}
}
function attachTables(skipOpenDialogs=false,scope=document){
  for(const el of scope.querySelectorAll("table")){
    if(el.closest("[hidden],.layout-hidden,dialog:not([open])")&&scope===document)continue;
    if(skipOpenDialogs&&el.closest("dialog[open]"))continue;
    const body=el.querySelector("tbody"),key=el.dataset.tableKey||body?.id;if(!body||!key)continue;
    if(inlineHistories.get(key)?.enabled){renderInlineHistory(inlineHistories.get(key));continue;}
    let view=tableViews.get(key);
    if(!view||view.table!==el){
      view?.updateGuard?.destroy();view?.disclosure?.destroy();view?.virtualScroll?.destroy({restore:false});if(view)virtualTableRows.delete(view.body);
      const wrap=el.closest(".table-wrap"),previous=wrap.previousElementSibling,caption=el.dataset.tableTitle||(/^H[1-4]$/.test(previous?.tagName)?previous.textContent:previous?.querySelector("h3,h4")?.textContent||wrap.closest(".panel,dialog")?.querySelector("h3,h4")?.textContent||ui("表格")),toolbar=node("div",null,"table-toolbar"),gear=button("⚙",()=>openTableSettings(key),"chart-setting-button");gear.setAttribute("aria-label",caption.trim()+ui(" 表格設定"));gear.title=ui("表格設定");toolbar.append(gear);wrap.before(toolbar);
      const headerCells=[...el.querySelectorAll("th")];view={table:el,body,rows:[],first:null,title:caption.trim(),headerCells,headers:headerCells.map(th=>th.dataset.copyBase||th.textContent)};tableViews.set(key,view);
      if(!specialTables.has(key)){const footer=node("div",null,"pagination table-pagination"),summary=node("span"),controls=node("div"),prev=button("←",()=>moveTablePage(key,-1)),next=button("→",()=>moveTablePage(key,1)),label=node("label",ui("第 ")),input=node("input"),total=node("span");prev.setAttribute("aria-label",ui("上一頁"));next.setAttribute("aria-label",ui("下一頁"));input.type="number";configureIntegerInput(input);input.min=1;input.className="table-page-input";input.setAttribute("aria-label",view.title+ui(" 頁碼"));pageInput(input,()=>{const previousPage=tableStates[key]?.page||1;tableStates[key]={...tableStates[key],size:tableStates[key]?.size||display.table,page:Number(input.value)};paginateTable(key,previousPage);persistTables();});label.append(input,node("span",ui(" 頁 ")));const first=button("⇤",()=>moveTablePage(key,-Number.MAX_SAFE_INTEGER)),last=button("⇥",()=>moveTablePage(key,Number.MAX_SAFE_INTEGER));first.setAttribute("aria-label",ui("第一頁"));last.setAttribute("aria-label",ui("最後一頁"));for(const [control,icon]of [[first,"first"],[prev,"previous"],[next,"next"],[last,"last"]])setPageIcon(control,icon);controls.append(first,prev,label,total,next,last);footer.append(summary,controls);wrap.after(footer);Object.assign(view,{footer,summary,firstPage:first,lastPage:last,prev,next,input,total,label});}
    }
    collapseTable(view,key);
    if(!view.interactionRoot){view.interactionRoot=view.table.closest(".table-disclosure")||view.table;if(WorkbenchUI.bindUpdateGuard)view.updateGuard=WorkbenchUI.bindUpdateGuard(view.interactionRoot,{onResume:()=>resumeTable(view)});else{view.interactionRoot.addEventListener("pointerenter",()=>view.hovered=true);view.interactionRoot.addEventListener("pointerleave",()=>{view.hovered=false;resumeTable(view);});view.interactionRoot.addEventListener("focusout",()=>queueMicrotask(()=>resumeTable(view)));}}
    if(backgroundSnapshot&&tableInteracting(view))continue;
    if(!specialTables.has(key)){if(view.sourceChanged||targetTableRows(body)[0]!==view.first){view.rows=targetTableRows(body);view.sourceChanged=false;}renderTableFilters(key);paginateTable(key);}
    applyTableColumns(key);
    updateTableSortHeaders(view,key);
    if(specialTables.has(key)){const rows=targetTableRows(body);if(!virtualizeTable(view,rows))updateTableChildren(body,rows);updateTableFoldSummary(view,key);}syncTableEmpty(view);applyTableColumns(key);adaptTable(view);

  }
  attachFilterSections(scope);syncHelp(scope);
}
function paginateTable(key,previousPage){
  const view=tableViews.get(key);if(!view)return;if(inlineHistories.get(key)?.enabled){renderInlineHistory(inlineHistories.get(key));return;}const state=tableStates[key]||{size:display.table,page:1},size=tableSize(key),rows=matchingRows(key,view.rows),pages=Math.max(1,Math.ceil(rows.length/size));state.page=Math.max(1,Math.min(state.page,pages));tableStates[key]=state;
  view.prev.setAttribute("aria-label",ui("上一頁"));view.next.setAttribute("aria-label",ui("下一頁"));view.input.setAttribute("aria-label",ui(view.title)+ui(" 頁碼"));view.input.title=ui("輸入頁碼後按 Enter 套用");view.label.firstChild.textContent=ui("第 ");view.label.lastChild.textContent=ui(" 頁 ");const start=(state.page-1)*size;const visible=sortRows(key,view,rows).slice(start,start+size);if(!virtualizeTable(view,visible))updateTableChildren(view.body,visible,previousPage==null?0:Math.sign(state.page-previousPage));view.first=visible[0];syncPageInput(view.input,state.page,pages);view.total.textContent="/ "+pages;view.summary.textContent=ui("共 ")+fmt(rows.length)+ui(" 筆")+(rows.length!==view.rows.length?ui(" · 全部 ")+fmt(view.rows.length)+ui(" 筆"):"");view.firstPage.disabled=view.prev.disabled=state.page===1;view.lastPage.disabled=view.next.disabled=state.page===pages;view.firstPage.setAttribute("aria-label",ui("第一頁"));view.lastPage.setAttribute("aria-label",ui("最後一頁"));view.footer.hidden=!view.rows.length;applyTableColumns(key);updateTableFoldSummary(view,key,rows);syncTableEmpty(view);
}
function virtualizeTable(view,rows){const wrap=view.table.closest(".table-wrap");if(!presentation.virtualScroll||!WorkbenchUI.bindVirtualScroll||rows.length<=200){view.virtualScroll?.destroy({restore:false});view.virtualScroll=null;virtualTableRows.delete(view.body);wrap.classList.remove("virtual-table-scroll");return false;}virtualTableRows.set(view.body,rows);wrap.classList.add("virtual-table-scroll");if(view.virtualScroll)view.virtualScroll.update(rows);else view.virtualScroll=WorkbenchUI.bindVirtualScroll(wrap,{content:view.body,items:rows,estimateSize:48,overscan:5});return true;}
function updateTableFoldSummary(view,key,selected){
  if(!view.disclosureSummary)return;
  const rows=selected||(specialTables.has(key)?targetTableRows(view.body):matchingRows(key,view.rows)),filtered=key==="codex-rows"?filteredThreads().length:key==="mcp-rows"?Number(view.body.dataset.recordCount||0):key==="docs-rows"?visibleDocTools().length:rows.length;
  const archive=inlineHistories.get(key);view.disclosureSummary.textContent=ui("共 ")+fmt(archive?.enabled?archive.page?.total:filtered)+ui(" 筆");
  if(specialTables.has(key))return;
  const columns=view.headers.flatMap((label,index)=>/時間|日期|最近|time|date/i.test(label)?[index]:[]),dates=rows.flatMap(row=>{const cells=rowCells(row);return columns.flatMap(index=>{const value=cells[index]?.textContent.trim()||"",time=Date.parse(value);return /(?:^|\D)\d{4}(?:\D|$)/.test(value)&&Number.isFinite(time)?[{value,time}]:[];});}).sort((a,b)=>a.time-b.time);
  if(dates.length)view.disclosureSummary.textContent+=ui(" · 最近 ")+dates.at(-1).value;
}
function persistTables(){preferences.tables=tableStates;saveView();}
function moveTablePage(key,delta){const state=tableStates[key]||{size:display.table,page:1};const previousPage=state.page;state.page+=delta;tableStates[key]=state;paginateTable(key,previousPage);persistTables();}
function openTableSettings(key){tableSettingsKey=key;const view=tableViews.get(key);$("table-settings-title").textContent=(view?.title||ui("表格"))+ui(" · 表格設定");$("table-size").value=key==="codex-rows"?$("page-size").value:String(tableStates[key]?.size||display.table);$("table-settings-message").textContent="";$("table-heatmap").checked=(tableStates[key]?.heatmap??display.heatmap)===true;$("table-heatmap").disabled=!Array.from(view.body.querySelectorAll("[data-heat-value]")).length;fillDisplayOptions($("table-size"),$("table-size").value);renderTableSort(key);renderTableColumns(key);if(!$("table-dialog").open)openDialog($("table-dialog"));}
$("table-size").addEventListener("change",()=>{const key=tableSettingsKey,value=$("table-size").value;tableStates[key]={...tableStates[key],size:value==="all"?"all":Number(value),page:1};if(inlineHistories.get(key)?.enabled){const archive=inlineHistories.get(key);archive.cursors=[null];loadInlineHistory(archive,0);persistTables();return;}if(key==="codex-rows"){$("page-size").value=value;page=1;lazyLimit=50;renderCodex();}else if(key==="mcp-rows"){mcpPage=1;renderMcp();}else if(key==="docs-rows"){docsPage=1;renderToolDocs();}else paginateTable(key);persistTables();feedback("table-settings-message",ui("顯示數量已更新"));});
$("table-heatmap").addEventListener("change",()=>{const key=tableSettingsKey;tableStates[key]={...tableStates[key],heatmap:$("table-heatmap").checked,heatmapCustom:true};applyTableHeatmap(key);persistTables();feedback("table-settings-message",ui("數值熱度已更新"));});
$("table-settings-close").addEventListener("click",()=>$("table-dialog").close());

let docsMode="tools",docsBusy=false,confirmAction=null;
function openToolDocs(tool){
  if(!data)return;docsMode=tool?"tools":docsMode;docTools=[...new Set([tool,...Object.keys(data.codex.tools||{}),...Object.keys(data.codex.nested_tools||{}),...Object.keys(data.settings.tool_descriptions||{})].filter(Boolean))].sort();
  $("docs-search").value=tool||"";docsPage=1;renderToolDocs();$("docs-message").textContent="";
  if($("detail-dialog").open)$("detail-dialog").close();openSettings();document.querySelector('[data-modal-key="介面與說明"]').click();
}
function docGroup(key){if(docsMode==="tools"){const match=key.match(/^mcp__(.+)__/);return match?"MCP · "+match[1]:key.split(/[._]/)[0];}if(docsMode==="help"){if(/Token|快取|模型|推理/.test(key))return ui("模型與 Token");if(/CPU|平均|百分位|樣本|耗時/.test(key))return ui("效能與統計");if(/來源|紀錄|session|回補|讀取|資料庫/.test(key))return ui("來源與紀錄");return ui("操作與設定");}const target=copyTargets.find(item=>item.base===key),tag=target?.text?.parentElement?.tagName;if(/^(?:H[1-4]|TH)$/.test(tag))return ui("標題與欄位");if(target?.attribute||["BUTTON","LABEL","OPTION"].includes(tag))return ui("操作與設定");return ui("狀態與提示");}
function visibleDocTools(){
  const query=$("docs-search").value.trim().toLowerCase(),items=docsMode==="tools"?docTools:docsMode==="help"?[...helpCatalog]:[...copyCatalog].filter(key=>!helpCatalog.has(key)),select=$("docs-filter"),selected=select.value,groups=[...new Set(items.map(docGroup))].sort(),signature=docsMode+groups.join("|");
  if(select.dataset.signature!==signature){select.replaceChildren(...["all",...groups].map(value=>{const option=node("option",value==="all"?ui("全部分類"):value);option.value=value;return option;}));select.value=groups.includes(selected)?selected:"all";select.dataset.signature=signature;}
  const times=new Map();if(docsMode==="tools")for(const thread of data.codex.threads||[])for(const event of thread.tool_events||[])for(const tool of [event.tool,...Object.keys(event.nested_tools||{})])if(event.timestamp>(times.get(tool)||""))times.set(tool,event.timestamp);
  const filtered=items.filter(key=>(key+" "+(docsMode!=="tools"?ui(key):purpose(key))).toLowerCase().includes(query)&&(select.value==="all"||docGroup(key)===select.value));return sortRecords("docs-rows",filtered,[key=>key,key=>docsMode!=="tools"?ui(key):purpose(key)],key=>times.get(key));
}
function docKey(key){return docsMode+":"+key;}
function hasDocOverride(key){return docsMode==="tools"?Object.hasOwn(data.settings.tool_descriptions||{},key)&&data.settings.tool_descriptions[key]!==defaultPurpose(key):Object.hasOwn(preferences.copy,key)&&preferences.copy[key]!==preset(key);}
function updateDocsReset(){$("docs-reset-all").hidden=!Object.entries(data.settings.tool_descriptions||{}).some(([key,value])=>value!==defaultPurpose(key))&&!Object.entries(preferences.copy).some(([key,value])=>value!==preset(key))&&![...docDrafts].some(([key,value])=>value!==(key.startsWith("tools:")?defaultPurpose(key.slice(6)):preset(key.slice(key.indexOf(":")+1))));}
function updateDocsSavePage(){const size=tableSize("docs-rows");$("docs-save-page").hidden=!visibleDocTools().slice((docsPage-1)*size,docsPage*size).some(key=>docDrafts.has(docKey(key)));}
function renderToolDocs(previousPage){if(Number.isInteger(previousPage))tablePageMoves.set("docs-rows",previousPage);
  updateDocsReset();
  const tools=visibleDocTools(),size=tableSize("docs-rows"),pages=Math.max(1,Math.ceil(tools.length/size));docsPage=Math.max(1,Math.min(docsPage,pages));
  for(const [mode,id]of [["tools","docs-tools-mode"],["copy","docs-copy-mode"],["help","docs-help-mode"]]){const selected=docsMode===mode;$(id).setAttribute("aria-selected",String(selected));$(id).tabIndex=selected?0:-1;}$("docs-panel").setAttribute("aria-labelledby","docs-"+(docsMode==="tools"?"tools":docsMode==="help"?"help":"copy")+"-mode");
  $("docs-column-key").textContent=ui(docsMode==="tools"?"工具":"原始文案");$("docs-column-text").textContent=ui(docsMode==="tools"?"用途說明":"顯示文字");$("docs-search").placeholder=ui(docsMode==="tools"?"工具名稱":"原始文案或顯示文字");
  $("docs-column-key").dataset.copyBase=docsMode==="tools"?"工具":"原始文案";$("docs-column-text").dataset.copyBase=docsMode==="tools"?"用途說明":"顯示文字";const view=tableViews.get("docs-rows");if(view){view.headers[0]=$("docs-column-key").dataset.copyBase;view.headers[1]=$("docs-column-text").dataset.copyBase;}
  replaceRows("docs-rows",...tools.slice((docsPage-1)*size,docsPage*size).map(key=>{
    const row=node("tr");cell(row,docsMode!=="tools"?preset(key):key,"path-cell"+(docsMode==="tools"?" mono":""));
    const input=node("textarea"),draft=docKey(key),current=docsMode==="tools"?purpose(key):ui(key);input.rows=3;input.maxLength=400;input.value=docDrafts.has(draft)?docDrafts.get(draft):current;input.setAttribute("aria-label",key+ui(docsMode==="tools"?" 用途說明":" 顯示文字"));
    const save=button(ui("儲存"),()=>saveDocuments({[key]:input.value.trim()})),reset=button(ui("還原預設"),()=>{docDrafts.delete(draft);saveDocuments({[key]:""});},"link"),base=docsMode==="tools"?defaultPurpose(key):preset(key);
    save.hidden=input.value.trim()===current;if(save.hidden)docDrafts.delete(draft);reset.hidden=input.value===base&&!hasDocOverride(key);
    input.addEventListener("input",()=>{save.hidden=input.value.trim()===current;if(save.hidden)docDrafts.delete(draft);else docDrafts.set(draft,input.value);reset.hidden=input.value!==base?false:!hasDocOverride(key);updateDocsReset();updateDocsSavePage();});
    cell(row).append(input);cell(row,null,"doc-actions").append(save,reset);return row;
  }));
  updateDocsSavePage();
  $("docs-page-summary").textContent=ui("第 ")+docsPage+" / "+pages+ui(" 頁 · ")+tools.length+(docsMode==="tools"?" 個工具":" 項介面文字");$("docs-first").disabled=$("docs-prev").disabled=docsPage===1;$("docs-last").disabled=$("docs-next").disabled=docsPage===pages;syncPageInput($("docs-page-number"),docsPage,pages);attachTables();const current=tableViews.get("docs-rows"),caption=ui(docsMode==="tools"?"工具說明":docsMode==="help"?"指標說明":"介面設定");if(!current)return;current.title=caption;const summary=current.table.closest(".table-disclosure")?.querySelector(":scope>summary");if(!summary)return;summary.firstChild.textContent=caption;summary.querySelector(".chart-setting-button")?.setAttribute("aria-label",caption+ui(" 表格設定"));
}
function setDocsBusy(value){docsBusy=value;for(const el of $("view-interface").querySelectorAll("button,input,textarea"))el.disabled=value;}
async function saveDocuments(changes){
  if(docsBusy)return;changes=Object.fromEntries(Object.entries(changes).map(([key,value])=>[key,value===(docsMode==="tools"?defaultPurpose(key):preset(key))?"":value]));setDocsBusy(true);feedback("docs-message",ui("正在儲存"),"pending");const mode=docsMode;
  try{
    if(mode==="tools")await changeSettings({tool_descriptions:changes});
    else{const next={...preferences.copy,...changes};for(const [key,value]of Object.entries(next))if(!value.trim())delete next[key];if(Object.keys(next).length>500)throw new Error(ui("自訂文案最多 500 項"));preferences.copy=next;saveView();applyCopy();render(data);if($("settings-dialog").open)openSettings();}
    for(const key of Object.keys(changes))docDrafts.delete(mode+":"+key);feedback("docs-message",ui(mode==="tools"?"工具說明已儲存":"介面設定已儲存"));
  }catch(error){feedback("docs-message",error.message,"error");}finally{setDocsBusy(false);renderToolDocs();}
}
function confirmChange(title,text,action,accept=ui("確認還原")){
  $("confirm-accept").textContent=accept;$("confirm-title").textContent=ui(title);$("confirm-description").textContent=ui(text);confirmAction=action;openDialog($("confirm-dialog"));}
async function resetDocuments(){
  if(docsBusy)return;setDocsBusy(true);feedback("docs-message",ui("正在還原預設"),"pending");
  try{const changes=Object.fromEntries(Object.keys(data.settings.tool_descriptions||{}).map(key=>[key,""]));if(Object.keys(changes).length)await changeSettings({tool_descriptions:changes});preferences.copy={};docDrafts.clear();saveView();applyCopy();render(data);if($("settings-dialog").open)openSettings();feedback("docs-message",ui("介面文字與工具說明已全部還原預設"));}
  catch(error){feedback("docs-message",error.message,"error");}finally{setDocsBusy(false);renderToolDocs();}
}
$("docs-reset-all").addEventListener("click",()=>confirmChange("還原全部預設?","所有自訂介面文字與工具說明都會還原, 尚未儲存的修改也會清除",resetDocuments));
$("confirm-accept").addEventListener("click",()=>{const action=confirmAction;$("confirm-dialog").close();if(action)action();});for(const id of ["confirm-cancel","confirm-close"])$(id).addEventListener("click",()=>$("confirm-dialog").close());$("confirm-dialog").addEventListener("close",()=>{confirmAction=null;});
$("docs-filter").addEventListener("change",()=>{docsPage=1;renderToolDocs();});$("docs-search").addEventListener("input",()=>{docsPage=1;renderToolDocs();});$("docs-save-page").addEventListener("click",()=>{const size=tableSize("docs-rows"),tools=visibleDocTools().slice((docsPage-1)*size,docsPage*size),changes=Object.fromEntries(tools.filter(key=>docDrafts.has(docKey(key))).map(key=>[key,docDrafts.get(docKey(key)).trim()]));if(Object.keys(changes).length)saveDocuments(changes);else feedback("docs-message",ui("本頁沒有修改"));});
for(const [mode,id]of [["tools","docs-tools-mode"],["copy","docs-copy-mode"],["help","docs-help-mode"]]){$(id).addEventListener("click",()=>{docsMode=mode;docsPage=1;$("docs-search").value="";$("docs-filter").value="all";$("docs-message").textContent="";renderToolDocs();});$(id).addEventListener("keydown",event=>{if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;event.preventDefault();const modes=["docs-tools-mode","docs-copy-mode","docs-help-mode"],index=modes.indexOf(id),next=event.key==="Home"?modes[0]:event.key==="End"?modes.at(-1):modes[(index+(event.key==="ArrowRight"?1:2))%3];$(next).click();$(next).focus();});}
for(const [id,delta]of [["docs-first",-Number.MAX_SAFE_INTEGER],["docs-prev",-1],["docs-next",1],["docs-last",Number.MAX_SAFE_INTEGER]])$(id).addEventListener("click",()=>{const previousPage=docsPage;docsPage+=delta;renderToolDocs(previousPage);});

function fillDisplayOptions(select,value,ranking=false){
  const current=value==="all"||String(value)==="0"?"all":String(value),values=[...display.options.map(String),"all"];
  if(!values.includes(current)&&/^\d+$/.test(current))values.splice(-1,0,current);
  select.replaceChildren(...values.map(item=>{const option=node("option",item==="all"?ui("全部"):item+(ranking?ui(" 項"):ui(" 筆")));option.value=ranking&&item==="all"?"0":item;return option;}));select.value=ranking&&current==="all"?"0":current;
}
function redrawTable(key){const archive=inlineHistories.get(key);if(archive?.enabled){archive.cursors=[null];loadInlineHistory(archive,0);return;}if(key==="codex-rows"){page=1;lazyLimit=50;renderCodex();}else if(key==="mcp-rows"){mcpPage=1;renderMcp();}else if(key==="docs-rows"){docsPage=1;renderToolDocs();}else paginateTable(key);}
$("display-options").addEventListener("change",()=>{const options=[...new Set($("display-options").value.split(/[,\s]+/).filter(Boolean).map(value=>Math.round(Number(value))))];if(options.length&&options.length<=8&&options.every(n=>Number.isInteger(n)&&n>=1&&n<=200)&&new Set(options).size===options.length){for(const id of ["default-ranking","default-table"]){const previous=$(id).value;$(id).replaceChildren(...[...options,"all"].map(value=>{const option=node("option",value==="all"?ui("全部"):String(value));option.value=value;return option;}));$(id).value=[...options,"all"].map(String).includes(previous)?previous:String(options[0]);}}});
$("apply-display").addEventListener("click",()=>{
  const options=[...new Set($("display-options").value.split(/[,\s]+/).filter(Boolean).map(value=>Math.round(Number(value))))],ranking=$("default-ranking").value,table=$("default-table").value,next={options,ranking:ranking==="all"?"all":Number(ranking),table:table==="all"?"all":Number(table),heatmap:$("global-table-heatmap").checked,lines:Number($("default-lines").value),mainSummary:Number($("default-main-summary").value),subSummary:Number($("default-sub-summary").value)};
  if(!validDisplay(next)){feedback("display-message",ui("請輸入 1 到 200 的整數, 最多 8 個選項, 以逗號分開"),"error");return;}
  const charts=[...chartViews.values()].filter(view=>(!view.trend&&view.settings.top!==(display.ranking==="all"?0:display.ranking)&&view.settings.top!==(next.ranking==="all"?0:next.ranking)||view.series&&view.settings.lines!==(display.lines??3)&&view.settings.lines!==next.lines)),tables=[...new Set([...tableViews.keys(),...Object.keys(tableStates)])].filter(key=>{const state=tableStates[key]||{};return state.size!=null&&state.size!==display.table&&state.size!==next.table||state.heatmap!=null&&state.heatmap!==display.heatmap&&state.heatmap!==next.heatmap;});
  const apply=()=>{display=next;redrawSummaries();$("global-table-heatmap").checked=!!display.heatmap;$("display-options").value=options.join(", ");for(const view of chartViews.values()){if(!view.trend){view.settings.top=display.ranking==="all"?0:display.ranking;if(view.fields.top)fillDisplayOptions(view.fields.top,display.ranking,true);}if(view.series){view.settings.lines=display.lines;if(view.fields.lines)view.fields.lines.value=display.lines;}}fillDisplayOptions($("page-size"),display.table);for(const key of new Set([...tableViews.keys(),...Object.keys(tableStates)])){tableStates[key]={...tableStates[key],size:display.table,page:1};delete tableStates[key].heatmap;delete tableStates[key].heatmapCustom;if(tableViews.has(key))redrawTable(key);}persistTables();renderCharts();attachTables();feedback("display-message",ui("顯示數量已套用到所有排行榜與表格"));};
  if(charts.length||tables.length)confirmChange("覆蓋個別設定?",ui("將覆蓋個別設定")+": "+ui("圖表")+" "+fmt(charts.length)+", "+ui("表格")+" "+fmt(tables.length)+". "+ui("其他排序與顯示欄位保留"),apply,ui("確認覆蓋"));else apply();
});

const tabDescriptions=editableLabels({"tools-activity":"查看工具呼叫與耗時",archived:"查看已封存對話與活動紀錄",web:"查看網路查詢與參考連結",sqlite:"查看資料庫操作與 SQL 診斷",skills:"查看讀取紀錄與技能文件",schedules:"查看排程設定, 執行時間與關聯對話",summary:"查看對話活動與執行狀態",tools:"查看工具呼叫與耗時",files:"查看檔案讀寫操作",mcp:"查看 MCP 來源與操作",errors:"查看錯誤與來源 Log",subagents:"顯示已載入且有上層 Thread ID 的子代理程式, 狀態取自來源最近紀錄",projects:"查看專案與所屬對話",dots:"查看 Dots 產出與對話",logs:"查看錯誤與來源 Log",git:"查看 Git 操作與活動趨勢",worktrees:"查看已載入專案與 Codex 管理目錄的工作樹",checks:"查看版本控制與驗證操作"});
function setupTabDescriptions(){for(const tab of document.querySelectorAll('[role="tab"]:not([data-tab])')){const panel=$(tab.getAttribute("aria-controls")),description=panel?.querySelector(".tab-description");if(description)bindHelp(tab,description.textContent);else{const key=tab.dataset.modalKey||tab.id.replace(/^(?:codex-|tab-|diagnostic-)/,"");bindHelp(tab,tabDescriptions[key]||ui("查看此分類的資料與設定"));}}}
function modalTabs(container,groups,id,selected,onSelect,descriptionsFirst=true){
  const nav=node("div",null,"document-modes modal-tabs"),entries=[];nav.setAttribute("role","tablist");nav.setAttribute("aria-label",ui("明細分類"));
  for(const [index,[key,label,panel]]of groups.entries()){const tab=button(label,()=>select(key)),tabId=id+"-tab-"+index,panelId=panel.id||id+"-panel-"+index;tab.id=tabId;tab.dataset.modalKey=key;tab.dataset.copyBase=label;tab.setAttribute("role","tab");bindHelp(tab,tabDescriptions[key]||ui("查看此分類的資料與設定"));tab.setAttribute("aria-controls",panelId);panel.id=panelId;panel.classList.add("modal-tab-content");const descriptions=descriptionsFirst?[...panel.children].filter(child=>child.matches("p:not([role=status]),.tool-purpose,.purpose-block")):[];for(const description of [...descriptions].reverse())panel.prepend(description);panel.setAttribute("role","tabpanel");panel.setAttribute("aria-labelledby",tabId);if(container.closest("#detail-dialog")&&!panel.querySelector("tbody tr,dl dd,details,button,a,svg,.tool")&&![...panel.children].some(child=>!child.matches("h4,p.empty,.empty")&&child.textContent.trim())){tab.disabled=true;bindHelp(tab,ui("此分類目前沒有資料"));}entries.push({key,tab,panel});nav.append(tab);}
  function select(key){hideHelp();hideChartTip();const selected=entries.find(entry=>entry.key===key&&!entry.tab.hidden&&!entry.tab.disabled)||entries.find(entry=>!entry.tab.hidden&&!entry.tab.disabled);if(!selected)return;key=selected.key;container.scrollTop=0;const dialog=container.closest("dialog");if(dialog)dialog.scrollTop=0;const scroller=container.closest(".settings-content,#detail-content");if(scroller)scroller.scrollTop=0;for(const entry of entries){const active=entry.key===key;entry.tab.setAttribute("aria-selected",String(active));entry.tab.tabIndex=active?0:-1;entry.panel.hidden=!active;}onSelect?.(key);}
  for(const entry of entries)entry.tab.addEventListener("keydown",event=>{if(event.altKey||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(event.key))return;event.preventDefault();const available=entries.filter(item=>!item.tab.hidden&&!item.tab.disabled),index=available.indexOf(entry),next=event.key==="Home"?0:event.key==="End"?available.length-1:(index+(["ArrowRight","ArrowDown"].includes(event.key)?1:available.length-1))%available.length;select(available[next].key);available[next].tab.focus();});
  const previous=container.previousElementSibling;if(previous?.classList.contains("modal-tabs"))previous.remove();container.before(nav);container.replaceChildren(...entries.map(entry=>entry.panel));select(entries.some(entry=>entry.key===selected)?selected:entries[0].key);
  return {setAvailable(keys,selected){const available=new Set(keys);for(const entry of entries)entry.tab.hidden=!available.has(entry.key);select(selected);}};
}
function settingsLayout(content,groups,id,selected,status,onSelect){
  status.remove();const navigation=modalTabs(content,groups,id,selected,onSelect,false),nav=content.previousElementSibling,layout=node("div",null,"settings-layout"),narrow=matchMedia("(max-width:760px)"),orientation=()=>nav.setAttribute("aria-orientation",narrow.matches?"horizontal":"vertical");nav.classList.add("settings-navigation");nav.setAttribute("aria-label",ui("設定分類"));orientation();narrow.addEventListener("change",orientation);content.before(layout);layout.append(nav,content);status.className="settings-feedback";layout.before(status);return navigation;
}
function groupThreadDetails(content){
  const groups=new Map(),headingGroup=new Map([["Context","context"],[ui("工具使用 (次)"),"tools"],[ui("exec 內辨識到的工具"),"tools"],[ui("工具呼叫紀錄"),"tools"],[ui("MCP 檢查"),"mcp"],[ui("檔案讀寫紀錄"),"files"],[ui("MCP / Web 操作"),"mcp"],[ui("子代理程式"),"subagents"],[ui("代理訊息"),"agent-messages"],[ui("網路參考"),"mcp"],[ui("錯誤與警告"),"errors"]]),names={summary:ui("概要"),context:"Context",tools:ui("工具"),files:ui("檔案"),mcp:"MCP",subagents:ui("子代理程式"),"agent-messages":ui("代理訊息"),errors:ui("錯誤紀錄")};let key="summary";
  for(const child of [...content.children]){if(child.tagName==="H4"&&headingGroup.has(child.textContent))key=headingGroup.get(child.textContent);if(!groups.has(key))groups.set(key,node("section"));groups.get(key).append(child);}
  const panels=[...groups],contextIndex=panels.findIndex(([id])=>id==="context");if(contextIndex>1)panels.splice(1,0,...panels.splice(contextIndex,1));
  for(const [id,panel]of panels){const heading=panel.firstElementChild;if(heading?.tagName==="H4"&&heading.textContent===names[id])heading.remove();}
  modalTabs(content,panels.map(([id,panel])=>[id,names[id]||id,panel]),"thread-detail",detail.section,key=>{detail.section=key;const panel=content.querySelector(".thread-context");if(key==="context"&&panel&&!panel.dataset.rendered){panel.dataset.rendered="true";panel.replaceChildren();renderCommunicationDetail(panel,detail);}});
}
function unfoldModalPayloads(panel){for(const fold of panel.querySelectorAll(':scope>details.structured-payload:not(.project-instructions)')){const heading=fold.querySelector(':scope>summary'),section=node('section',null,'structured-payload payload-section');payloadViews.get(fold)?.destroy();payloadViews.delete(fold);if(fold.dataset.payloadLabel!=null)section.dataset.payloadLabel=fold.dataset.payloadLabel;section.append(node('h4',heading.textContent),...[...fold.children].filter(child=>child!==heading));fold.replaceWith(section);}}
function groupDetailSections(content){
  if(detail.kind==="instructions"){detail.modalSection="documents";content.previousElementSibling?.matches(".modal-tabs")&&content.previousElementSibling.remove();return;}
  const selected=detail,kind=selected.kind,groups=new Map([["summary",node("section")]]),names={summary:"概要",execution:"執行內容",content:"內容預覽",files:"檔案",documents:"文件",conversations:"相關對話",records:"紀錄",settings:"設定",tracking:"錯誤內容與追蹤",skills:"技能",mcp:"MCP 來源",raw:"外掛資料",context:"Context"};
  const headings={operation:{"Git 指令":"execution","驗證指令":"execution"},skill:{"技能檔案":"files","近期讀取紀錄":"records"},project:{"可使用的資料夾":"summary","所屬對話":"conversations"},worktree:{"關聯對話":"conversations"},error:{"錯誤內容":"content","錯誤內容與追蹤":"tracking"},mcp:{"來源使用摘要":"summary","輸入與輸出":"execution","操作摘要":"summary","資源 ID":"summary"},sqlite:{"SQL 內容":"execution"},log:{"紀錄內容":"content"},"mcp-source":{"操作紀錄":"records"}}[kind]||{};
  const payloads={plugin:{"技能":"skills","MCP 來源":"mcp","外掛資料":"raw"},schedule:{"排程設定":"settings"},context:{"Context 內容":"content"},"agent-message":{"傳送內容":"execution","回傳內容":"execution","呼叫前的 Context":"context"},log:{"紀錄欄位":"content"}}[kind]||{};
  const tables={"tool-call":{"detail:tool-call:info":"summary","detail:tool-call:files":"files"},tool:{"相關對話":"conversations","工具呼叫紀錄":"records"},"nested-tool":{"相關對話":"conversations","工具呼叫紀錄":"records"},"dot-computer":{"近期活動":"records"},"file-group":{"檔案操作紀錄":"records"},"web-reference":{"網路活動紀錄":"records"},"tool-duration-range":{"工具呼叫紀錄":"records"}}[kind]||{};
  const headingMap=new Map(Object.entries(headings).map(([label,key])=>[ui(label),key])),payloadMap=new Map(Object.entries(payloads).map(([label,key])=>[ui(label),key])),tableMap=new Map(Object.entries(tables).map(([label,key])=>[ui(label),key]));let key="summary",metadataSeen=false;
  for(const child of [...content.children]){
    if(child.matches("h4")){if(headingMap.has(child.textContent))key=headingMap.get(child.textContent);else if(kind==="source-record")key="records";}
    const payloadKey=payloadMap.get(child.dataset.payloadLabel),table=child.querySelector("table"),tableKey=table&&(tableMap.get(table.dataset.tableKey)||tableMap.get(table.dataset.tableTitle));
    if(["skill-file","mcp-file"].includes(kind)&&metadataSeen)key="content";
    if(child.matches(".metadata-grid"))metadataSeen=true;
    const target=child.dataset.detailSection||payloadKey||tableKey||(kind==="jev"&&child.dataset.payloadLabel?"execution":key);
    if(!groups.has(target))groups.set(target,node("section"));groups.get(target).append(child);
    if(payloadKey)key=payloadKey;
  }
  for(const panel of groups.values())unfoldModalPayloads(panel);
  if(groups.size===1){selected.modalSection=[...groups.keys()][0];content.replaceChildren(...groups.values());return;}
  modalTabs(content,[...groups].map(([id,panel])=>[id,ui(names[id]||id),panel]),"activity-detail",selected.modalSection,key=>{selected.modalSection=key;if(kind==="file"&&key==="execution"&&!selected.toolLoaded&&!selected.toolLoading&&!selected.toolError){loadToolContent(selected);content.querySelector('[data-detail-section="execution"]').replaceChildren(loadingContent(ui("執行內容")));}},false);
}
function setupPresentationSettings(panel){
  const old=$("presentation-settings");old?.remove();const section=node("section",null,"presentation-settings");section.id="presentation-settings";section.append(node("h4",ui("顯示與操作")));
  function apply(){preferences.presentation={...presentation};saveView();if(presentation.notificationBell&&!notices){noticeLocale=locale;notices=WorkbenchUI.createToast(document.body,{context:WorkbenchUI.createContext({locale}),position:WorkbenchUI.createTagGroup?presentation.notificationPosition:presentation.notificationPosition.replace("middle-","bottom-"),historyLimit:presentation.notificationHistory,historyButton:true});notices.element.id="setting-notification";notices.element.dataset.position=presentation.notificationPosition;}if(notices?.setPosition)notices.setPosition(presentation.notificationPosition);else if(notices)notices.element.dataset.position=presentation.notificationPosition;notices?.setHistoryLimit?.(presentation.notificationHistory);notices?.setHistoryButton?.(presentation.notificationBell);applyInputBindings();if(data)render(data);}
  function field(key,label,options){const row=node("label",null,"setting-row"),input=node(options?"select":"input");input.id="presentation-"+key;const capability={tagGroups:"createTagGroup",badgeGroups:"createTagGroup",virtualScroll:"bindVirtualScroll",notificationBell:"createStatus",notificationHistory:"createStatus",inputEnabled:"bindGamepad"}[key];if(capability&&!WorkbenchUI[capability]){input.disabled=true;input.title=ui("更新共用介面後可用");}input.setAttribute("aria-label",ui(label));row.append(node("span",ui(label)),input);if(options){for(const [value,text]of options){const option=node("option",ui(text));option.value=value;input.append(option);}input.value=presentation[key];}else if(typeof presentation[key]==="boolean"){input.type="checkbox";input.className="switch";input.setAttribute("role","switch");input.checked=presentation[key];}else{input.type="number";input.min=0;input.max=1000;input.step=1;input.value=presentation[key];}
    input.addEventListener("change",()=>{if(input.type==="number"){roundNumber(input);if(!input.checkValidity())return;}presentation[key]=input.type==="checkbox"?input.checked:input.type==="number"?Number(input.value):input.value;apply();});section.append(row);return input;}
  field("numberNotation","數值格式",[["standard","完整數值"],["compact","概略數值"],["scientific","科學記號"],["engineering","工程記號"]]);
  for(const [key,label]of [["tagGroups","標籤分群"],["tagOutline","標籤外框"],["badgeGroups","徽章分群"],["badgeOutline","徽章外框"],["virtualScroll","虛擬捲動"],["notificationBell","通知鈴鐺"],["inputEnabled","鍵盤與手把操作"]])field(key,label);
  field("notificationPosition","通知位置",["top","middle","bottom"].flatMap((side,y)=>["start","center","end"].map((align,x)=>[side+"-"+align,[["左上","上方","右上"],["左側","中央","右側"],["左下","下方","右下"]][y][x]])));field("notificationHistory","通知歷史上限");
  const bindings=node("details"),controls=node("div");bindings.append(node("summary",ui("按鍵設定")),controls);const keys={up:"Alt+ArrowUp",down:"Alt+ArrowDown",left:"Alt+ArrowLeft",right:"Alt+ArrowRight",confirm:"Alt+Enter",back:"Alt+Escape"},pads={up:12,down:13,left:14,right:15,confirm:0,back:1},names={up:"向上",down:"向下",left:"向左",right:"向右",confirm:"確認",back:"返回"};
  for(const action of Object.keys(keys)){const row=node("label",null,"binding-setting-row"),keyboard=node("input"),gamepad=node("input");keyboard.value=presentation.keyboardBindings?.[action]??keys[action];keyboard.maxLength=60;keyboard.setAttribute("aria-label",ui(names[action])+" · "+ui("鍵盤"));gamepad.type="number";gamepad.min=0;gamepad.max=31;gamepad.value=presentation.gamepadBindings?.[action]??pads[action];gamepad.setAttribute("aria-label",ui(names[action])+" · "+ui("手把"));row.append(node("span",ui(names[action])),keyboard,gamepad);controls.append(row);for(const [input,type]of [[keyboard,"keyboardBindings"],[gamepad,"gamepadBindings"]])input.addEventListener("change",()=>{const next={...(presentation[type]||{}),[action]:input.type==="number"?Number(input.value):input.value.trim()};try{if(!validInputBindings(type,next))throw new Error("Invalid bindings");inputNavigation?.setBindings?.({keyboard:type==="keyboardBindings"?next:presentation.keyboardBindings||{},gamepad:type==="gamepadBindings"?next:presentation.gamepadBindings||{}});presentation[type]=next;input.removeAttribute("aria-invalid");preferences.presentation={...presentation};saveView();}catch{input.setAttribute("aria-invalid","true");}});}
  if(!WorkbenchUI.bindGamepad){for(const input of controls.querySelectorAll("input"))input.disabled=true;bindings.title=ui("更新共用介面後可用");}section.append(bindings);
  field("contextMenu","右鍵選單");field("virtualGamepad","觸控手把",[["auto","觸控時顯示"],["on","顯示"],["off","隱藏"]]);field("virtualGamepadPosition","手把位置",[["left","左側"],["right","右側"]]);
  const menuSettings=node("details"),menuRows=node("div");menuSettings.append(node("summary",ui("選單項目與順序")),menuRows);
  function menuOrder(){return [...(presentation.contextMenuOrder||[]),...Object.keys(pointerActions)].filter((key,index,items)=>items.indexOf(key)===index);}
  function renderMenuItems(){menuRows.replaceChildren(...menuOrder().map(key=>{const row=node("div",null,"setting-row"),label=node("label"),toggle=node("input");toggle.type="checkbox";toggle.checked=!presentation.contextMenuHidden?.includes(key);label.append(toggle,node("span",ui(pointerActions[key])));toggle.addEventListener("change",()=>{const hidden=new Set(presentation.contextMenuHidden||[]);if(toggle.checked)hidden.delete(key);else hidden.add(key);presentation.contextMenuHidden=[...hidden];apply();});row.append(label);bindSettingRow(row,key,menuRows,menuOrder,(id,target,after)=>{const order=menuOrder().filter(item=>item!==id),index=order.indexOf(target);order.splice(index+(after?1:0),0,id);presentation.contextMenuOrder=order;apply();renderMenuItems();});return row;}));}renderMenuItems();section.append(menuSettings);
  for(const [key,label]of [["middle","滑鼠中鍵"],["back","滑鼠返回鍵"],["forward","滑鼠前進鍵"]]){const row=node("label",null,"setting-row"),select=node("select");select.id="mouse-binding-"+key;select.setAttribute("aria-label",ui(label));for(const [value,text]of [["","系統預設"],...Object.entries(pointerActions)]){const option=node("option",ui(text));option.value=value;select.append(option);}select.value=presentation.mouseBindings?.[key]||"";select.addEventListener("change",()=>{presentation.mouseBindings={...presentation.mouseBindings,[key]:select.value||null};apply();});row.append(node("span",ui(label)),select);section.append(row);}
  for(const [id,api]of [["contextMenu","bindContextMenu"],["virtualGamepad","createVirtualGamepad"],["virtualGamepadPosition","createVirtualGamepad"]])if(!WorkbenchUI[api])$("presentation-"+id).disabled=true;for(const select of section.querySelectorAll('[id^="mouse-binding-"]'))select.disabled=!WorkbenchUI.bindMouse;
  panel.append(section);apply();
}
function groupSettings(){
  const content=$("settings-dialog").querySelector(".settings-content"),status=$("settings-message"),groups=[];status.remove();let panel;
  for(const child of [...content.children]){if(child.dataset.modalSection){if(child.dataset.modalSection==="資料來源"){panel=null;continue;}panel=node("section");groups.push([child.dataset.modalSection,ui(child.dataset.modalSection),panel]);}panel?.append(child);}
  const position=groups.findIndex(([key])=>key==="設定檔");for(const [index,[key,id]]of [["監測項目","observation-data"],["API 查詢","observation-api"],["MCP 來源","observation-mcp"],["來源紀錄","observation-recording"]].filter(([key])=>apiQueriesVisible||key!=="API 查詢").entries()){const section=node("section");section.append(node("h4",ui(key)));const target=node("div");target.id=id;section.append(target);groups.splice(position+index,0,[key,ui(key),section]);}
  const privacy=node("section"),maskRow=node("label",null,"setting-row"),maskControl=node("input");maskControl.id="content-masking";maskControl.type="checkbox";maskControl.className="switch";maskControl.setAttribute("role","switch");maskControl.setAttribute("aria-label",ui("遮蔽明細中的敏感資料"));maskControl.checked=contentMasked();maskControl.addEventListener("change",()=>setContentMasking(maskControl.checked));maskRow.append(node("span",ui("遮蔽敏感資料")),maskControl);privacy.append(node("h4",ui("內容與隱私")),maskRow,node("p",ui("套用到訊息, 工具執行回覆, SQL, 錯誤與 Context 的按需明細, 不修改來源或歷史快照"),"muted"));bindHelp(maskControl,ui("關閉後顯示來源原有內容, 設定套用到所有支援遮蔽的按需明細"));groups.splice(groups.findIndex(([key])=>key==="設定檔"),0,["內容與隱私",ui("內容與隱私"),privacy]);
  setupPresentationSettings(groups.find(([key])=>key==="顯示")[2]);settingsSections=groups.map(([key])=>key);settingsNavigation=settingsLayout(content,groups,"settings-sections","外觀",status);
  $("workbench-version").textContent="WBUI "+(window.WorkbenchUI.version?"v"+window.WorkbenchUI.version:ui("尚未提供"));
}
function groupTabSettings(){
  const content=$("tab-dialog").querySelector(".settings-content"),summaries=node("section"),summaryRows=node("div"),general=node("section"),observations=node("section");summaries.id="tab-summary-controls";summaryRows.id="tab-summary-rows";summaries.append(summaryRows);general.append($("sql-masking-controls"));observations.append($("tab-observations-heading"),$("tab-observations"));
  const groups=[["卡片庫",$("overview-layout-controls")],["摘要卡",summaries],["表格",$("tab-table-controls")],["一般",general],["監測項目",observations]];
  tabSettingsNavigation=settingsLayout(content,groups.map(([key,panel])=>[key,ui(key),panel]),"tab-settings-sections",tabSettingsSection,$("tab-settings-message"),key=>tabSettingsSection=key);
  const help={"卡片庫":"選擇顯示的卡片, 以齒輪調整個別圖表","摘要卡":"設定摘要卡的顯示數量, 名稱與順序","表格":"套用此分頁表格的每頁筆數","一般":"設定此分頁的內容顯示","監測項目":"啟用或停用此檢查項目, 不會修改來源紀錄"};for(const tab of $("tab-dialog").querySelectorAll('[role="tab"]'))bindHelp(tab,ui(help[tab.dataset.modalKey]));
}
function setupNavigation(){
  const apiTab=button(ui("模型 API"),()=>{});apiTab.id="tab-model-api";apiTab.setAttribute("role","tab");apiTab.setAttribute("aria-selected","false");apiTab.setAttribute("aria-controls","view-model-api");apiTab.tabIndex=-1;$("diagnostic-tabs").append(apiTab);
  function toolbar(parent,nav){const row=node("div",null,"subpage-toolbar"),actions=node("div",null,"section-actions subpage-actions");row.dataset.parent=parent;nav.before(row);row.append(nav,actions);}
  function makeTabs(id,label,entries){const nav=node("div",null,"document-modes source-tabs");nav.id=id;nav.setAttribute("role","tablist");nav.setAttribute("aria-label",ui(label));for(const [key,tabId,panelId]of entries){const tab=button(ui(key==="tool-activity"?"呼叫與耗時":key==="sqlite"?"SQL":key==="web"?"網路":key==="files"?"檔案":key==="skills"?"技能":key==="plugins"?"外掛程式":"MCP"),()=>{});tab.id=tabId;tab.setAttribute("role","tab");tab.setAttribute("aria-controls",panelId);nav.append(tab);$(panelId).setAttribute("aria-labelledby",tabId);}return nav;}
  const plugins=node("section"),pluginPanel=node("section",null,"panel"),pluginDescription=node("p",ui("查看外掛設定, 快取版本與提供的技能及 MCP"),"tab-description"),pluginWrap=node("div",null,"table-wrap"),pluginTable=node("table"),pluginHead=node("thead"),pluginHeader=node("tr"),pluginBody=node("tbody"),pluginEmpty=node("p",null,"empty");plugins.id="view-plugins";plugins.hidden=true;pluginDescription.hidden=true;pluginBody.id="plugin-rows";pluginEmpty.id="plugin-empty";for(const caption of ["外掛程式","供應商","版本","設定狀態","技能數","MCP 來源"] )pluginHeader.append(node("th",ui(caption)));pluginHead.append(pluginHeader);pluginTable.append(pluginHead,pluginBody);pluginWrap.append(pluginTable);pluginPanel.append(node("h3",ui("外掛程式")),pluginDescription,pluginWrap,pluginEmpty);plugins.append(pluginPanel);$("view-tools").append(plugins);
  const tools=$("view-tools"),toolContent=node("section"),toolHead=tools.querySelector(".section-head");toolContent.id="tool-content";toolContent.setAttribute("role","tabpanel");toolContent.append(...[...tools.children].filter(child=>child!==toolHead&&child.id!=="tool-cards"&&child!==plugins));tools.append(toolContent);const toolsNav=makeTabs("tools-tabs","工具分類",toolPages);toolContent.before(toolsNav);tools.append($("view-mcp"),$("view-skills"),plugins);toolHead.querySelector("h2").textContent=ui("工具");$("tools-description").textContent=ui("查看工具呼叫, MCP, 技能與外掛程式");
  const projects=$("view-projects"),projectNav=$("activity-tabs"),projectTab=button(ui("專案列表"),()=>{});projectTab.id="project-list-tab";projectTab.setAttribute("role","tab");projectTab.setAttribute("aria-controls","projects-content");projectNav.prepend(projectTab);$("projects-content").setAttribute("aria-labelledby",projectTab.id);projectNav.after($("projects-content"));$("codex-projects").remove();const alias=node("span");alias.id="view-workflow";projects.prepend(alias);
  const root=node("section"),head=node("div",null,"section-head"),heading=node("div"),summary=node("div",null,"cards");root.id="view-data";root.hidden=true;root.setAttribute("role","tabpanel");root.setAttribute("aria-labelledby","tab-data");heading.append(node("h2",ui("資料操作")),node("p",ui("查看網路, 檔案與資料庫操作"),"view-description"));head.append(heading);summary.id="data-cards";root.append(head,summary);$("view-web").before(root);root.append($("view-web"),$("view-files"),$("view-sqlite"));const dataNav=makeTabs("data-tabs","資料操作分類",dataPages);summary.after(dataNav);
  for(const id of ["mcp-cards","skill-cards","web-cards","file-cards","sqlite-cards","git-cards","check-cards","model-api-cards"]){if($(id)){$(id).dataset.childSummary="true";$(id).hidden=true;}}
  for(const id of ["mcp","skills","web","files","sqlite"])$("view-"+id).querySelector(".section-head").hidden=true;
  for(const [parent,nav]of [["tools",toolsNav],["data",dataNav],["projects",projectNav],["codex",$("conversation-tabs")],["errors",$("diagnostic-tabs")]])toolbar(parent,nav);
}
setupNavigation();
$("conversation-tabs").closest(".subpage-toolbar").before($("codex-cards"));
if(preferences.tab==="codex"&&preferences.conversationSource==="usage")preferences.tab="usage";
if(preferences.tab==="codex"&&preferences.conversationSource==="projects"){preferences.tab="projects";preferences.conversationSource="conversations";}
const cloudPanel=node("section"),cloudTab=button(ui("雲端對話"),()=>{}),cloudCard=node("section",null,"panel");cloudPanel.id="cloud-content";cloudPanel.hidden=true;cloudPanel.setAttribute("role","tabpanel");cloudTab.id="codex-cloud";cloudTab.setAttribute("role","tab");cloudTab.setAttribute("aria-controls",cloudPanel.id);cloudPanel.setAttribute("aria-labelledby",cloudTab.id);cloudCard.append(node("h3",ui("雲端對話")),table(["最近活動","對話","狀態","執行位置","Task ID"],[],"", "cloud-tasks"));cloudCard.querySelector("tbody").id="cloud-task-rows";const cloudNote=node("p",null,"muted"),cloudPager=node("div",null,"settings-actions");cloudNote.id="cloud-query-status";cloudPager.id="cloud-query-pages";cloudPanel.append(cloudCard,cloudNote,cloudPager);if(apiQueriesVisible)$("conversation-tabs").append(cloudTab);$("view-codex").append(cloudPanel);
const conversationPages=["conversations","context","subagents","cloud"].filter(key=>apiQueriesVisible||key!=="cloud");
let conversationSource=conversationPages.includes(preferences.conversationSource)?preferences.conversationSource:"conversations";
function selectConversationSource(key){hideChartTip();hideHelp();conversationSource=conversationPages.includes(key)?key:"conversations";preferences.conversationSource=conversationSource;for(const item of conversationPages){const selected=item===conversationSource,tab=$("codex-"+item);tab.setAttribute("aria-selected",String(selected));tab.tabIndex=selected?0:-1;if(item!=="conversations")$(item+"-content").hidden=!selected;}$("conversation-content").hidden=conversationSource!=="conversations";$("conversation-content").setAttribute("aria-labelledby","codex-"+conversationSource);page=1;if(data){renderCodex();if(conversationSource==="cloud")renderCloudActivity();if(conversationSource==="dots")renderDots();if(conversationSource==="schedules")renderSchedules();attachTables();syncSourceWindow();renderCharts();renderSources();saveView();if(data.codex?.activity_scope?.window!==activeSourceWindow()){version++;refresh();}}}
for(const [index,key]of conversationPages.entries()){const tab=$("codex-"+key);tab.addEventListener("click",()=>selectConversationSource(key));tab.addEventListener("keydown",event=>{if(event.altKey||!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;event.preventDefault();const tabs=[...$("conversation-tabs").children].filter(tab=>!tab.hidden&&!tab.disabled),position=tabs.indexOf(tab),next=event.key==="Home"?0:event.key==="End"?tabs.length-1:(position+(event.key==="ArrowRight"?1:tabs.length-1))%tabs.length;tabs[next].click();tabs[next].focus();});}selectConversationSource(conversationSource);dragSubTabs($("conversation-tabs"),"codex",tab=>tab.id);
function usageWindow(minutes){return minutes==null?"--":minutes%1440===0?fmt(minutes/1440)+ui(" 天"):minutes%60===0?fmt(minutes/60)+ui(" 小時"):fmt(minutes)+ui(" 分鐘");}
function quotaResetTime(value){const time=new Date(value);return Number.isFinite(time.getTime())?time.toLocaleString(locale,{...(time.getFullYear()!==new Date().getFullYear()?{year:"numeric"}:{}),month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}):ui("尚未提供");}
function renderHeaderQuota(usage){
  const target=$("header-quota"),limits=[...(usage?.limits||[])].sort((a,b)=>(b.window_minutes??-Infinity)-(a.window_minutes??-Infinity));target.setAttribute("aria-label",ui("額度剩餘比例"));
  if(!target.querySelector(".header-quota-label"))target.append(node("span",null,"header-quota-label"),node("div",null,"header-quota-values"));updateText(target.querySelector(".header-quota-label"),ui("額度剩餘"));
  const values=target.querySelector(".header-quota-values"),previous=new Map([...values.children].map(block=>[block.dataset.quotaKey,block])),blocks=limits.map((item,index)=>{
    const key=String(item.window_minutes)+":"+index;let block=previous.get(key);
    if(!block){block=node("div",null,"header-quota-window");block.dataset.quotaKey=key;const reset=node("time",null,"header-quota-reset"),separator=node("span","·"),amount=node("div",null,"header-quota-amount");separator.setAttribute("aria-hidden","true");reset.append(node("span",null,"header-quota-reset-label"),node("span"));amount.append(node("span"),node("strong"));block.append(reset,separator,amount);}
    const amount=block.querySelector(".header-quota-amount"),known=Number.isFinite(item.remaining_percent)&&item.remaining_percent>=0&&item.remaining_percent<=100,reset=block.querySelector("time");amount.querySelector("span").hidden=item.window_minutes==null;updateText(amount.querySelector("span"),usageWindow(item.window_minutes));updateText(amount.querySelector("strong"),known?fmt(item.remaining_percent)+"%":ui("尚未取得"));
    updateText(reset.firstElementChild,ui("重設 "));updateText(reset.lastElementChild,item.resets_at?quotaResetTime(item.resets_at):ui("尚未提供"));reset.setAttribute("aria-label",ui("重設時間")+": "+(item.resets_at?when(item.resets_at):ui("尚未提供")));if(item.resets_at)reset.dateTime=item.resets_at;else reset.removeAttribute("datetime");bindHelp(block,[fieldDescription("剩餘比例"),usage.updated_at?ui("最近更新")+": "+when(usage.updated_at):"",item.resets_at&&Date.parse(item.resets_at)<=Date.now()?ui("等待來源更新"):""].filter(Boolean).join("\n"));bindHelp(reset,reset.getAttribute("aria-label"));return block;
  });if(!blocks.length){const empty=values.querySelector(":scope>span")||node("span");updateText(empty,ui("尚未取得"));blocks.push(empty);}WorkbenchUI.reconcileChildren(values,blocks,{motion:false});
}
// 共用 WBUI 資料狀態, 容器與卡片模式只改呈現範圍, 不接管資料或卡片狀態
function createLoadingScope(root,{scope="container"}={}){
  const preserve=[...root.children].filter(node=>node.matches('.section-head,.subpage-toolbar,[role=tablist],.tab-description'));const view=WorkbenchUI.createDataState(root,{kind:"content",preserve,context:WorkbenchUI.createContext({locale,accessibility:true})});
  let current;
  function setScope(value){
    if(!["container","cards"].includes(value))throw new TypeError("Invalid loading scope");
    current=value;root.dataset.loadingScope=value;
    if(value==="cards")view.setState("idle");
  }
  setScope(scope);
  return {setScope,setState(state,message="",hasData=false){if(current==="container")view.setState(state,message,hasData);},destroy(){view.destroy();delete root.dataset.loadingScope;}};
}
const panelDataStates=new Map(),snapshotLoadingScopes=new Map();let snapshotDisplayState="loading",snapshotLoadingScope="container",snapshotInitialComplete=false;
function setLoadingScope(scope){
  if(!["container","cards"].includes(scope))throw new TypeError("Invalid loading scope");
  snapshotLoadingScope=scope;setSnapshotState(snapshotDisplayState);
}
function panelDataState(panel){
  let entry=panelDataStates.get(panel),loaded=entry?.loaded||false,stale=entry?.stale||false;if(entry&&(!entry.view.element.isConnected||entry.statusTarget&&!entry.statusTarget.isConnected)){entry.view.destroy();panelDataStates.delete(panel);entry=null;}
  if(!entry){
    const owned=selector=>[...panel.querySelectorAll(selector)].find(item=>item.closest(".panel")===panel),graph=owned(".chart,.bar-chart"),chart=graph&&(graph.matches("svg")||chartViews.has(graph.id));
    let boundary=owned(".chart-data-region,.panel-data-region"),statusTarget;
    if(!boundary&&graph){boundary=node("div",null,"chart-data-region"+(chart?" wb-chart-plot":""));graph.before(boundary);boundary.append(graph);}
    boundary??=owned(".table-wrap,.chart-statistics,.source-cards,.metadata-grid,.wb-card-body");
    if(!boundary){boundary=node("div",null,"panel-data-region");const heading=panel.querySelector(":scope>h3,:scope>h4,:scope>.panel-head,:scope>summary,:scope>.table-disclosure>summary");const container=heading?.parentElement||panel;let child=heading?.nextElementSibling;while(child){const next=child.nextElementSibling;boundary.append(child);child=next;}container.append(boundary);}
    if(!chart){const heading=owned("h3,h4")||owned(".panel-head,.table-disclosure>summary,summary");if(heading){statusTarget=node("span",null,"wb-status-anchor");heading.append(statusTarget);}}
    const view=WorkbenchUI.createDataState(boundary,{kind:chart?"chart":boundary.matches(".table-wrap")?"table":"content",statusTarget,context:WorkbenchUI.createContext({locale,accessibility:true})}),failureStatus=owned(".panel-update-status")||node("span",null,"wb-sr-only panel-update-status");failureStatus.setAttribute("role","status");failureStatus.setAttribute("aria-live","polite");panel.append(failureStatus);entry={view,boundary,statusTarget,failureStatus,loaded,stale};panelDataStates.set(panel,entry);
  }return entry;
}
function setPanelDataState(panel,state,message=""){
  const entry=panelDataState(panel);panel.classList.remove("wb-initial-host");if(state==="ready"){entry.loaded=true;entry.stale=false;}else if(state==="error")entry.stale=entry.loaded;panel.classList.toggle("panel-update-failed",entry.stale);updateText(entry.failureStatus,entry.stale?message||ui("更新失敗, 顯示上次取得的資料"):"");
  const busy=["loading","refreshing"].includes(state),graph=entry.boundary.querySelector(".chart,.bar-chart"),note=graph?.id?[...panel.querySelectorAll("p")].find(item=>item.dataset.chartFor===graph.id||item.id===graph.id.replace(/-chart$/,"")+"-note"||item.id===graph.id+"-note"):null;
  if(note?.classList.contains("chart-empty")&&!entry.boundary.contains(note))entry.boundary.append(note);if(note)note.hidden=false;
  const empty=!!entry.boundary.querySelector(".chart-empty");entry.view.element.dataset.empty=String(empty);entry.boundary.dataset.wbLoading=String(busy);
  const container=panel.closest('[data-loading-scope="container"]');
  entry.view.setState(container?"idle":state==="error"&&entry.loaded?"ready":state,state==="error"&&entry.loaded?"":message||(state==="error"?ui("連線中斷"):""),entry.loaded);
}
function setSnapshotState(state,message=""){
  snapshotDisplayState=state;const pending=[...chartJobs.keys()];
  if(data?.updated_at&&!snapshotInitialComplete){snapshotInitialComplete=true;snapshotLoadingScope="cards";}
  for(const root of document.querySelectorAll('main>[id^="view-"]')){
    if(root.hidden||root.id==="view-logs")continue;
    let loading=snapshotLoadingScopes.get(root);if(!loading){loading=createLoadingScope(root);snapshotLoadingScopes.set(root,loading);}
    const catalog=data?.initial_sections?.includes("catalog")&&["view-codex","view-projects","view-plugins"].includes(root.id);
    loading.setScope(catalog?"cards":snapshotLoadingScope);loading.setState(state,message||(state==="error"?ui("連線中斷"):""),!!data?.updated_at);
  }
  for(const [panel,entry]of panelDataStates)if(!panel.isConnected){entry.view.destroy();panelDataStates.delete(panel);}
  for(const panel of document.querySelectorAll("main .panel")){
    if(panel.closest("[hidden],.layout-hidden,#view-logs,dialog")||panel.matches(".source-reference")||[...panel.querySelectorAll(".panel")].length)continue;
    const entry=panelDataState(panel),waiting=pending.some(id=>panel.contains($(id))||panel.id===id+"-statistics");
    const preloaded=data?.initial_sections?.includes("catalog")&&(panel.closest("#conversation-content,#context-content,#subagents-content,#projects-content,#schedules-content,#dots-content,#view-plugins")||panel.closest("#monitor-environment")&&!panel.querySelector(".chart,.bar-chart")&&!panel.querySelector("#device-usage,#gpu-usage")),effective=state==="loading"&&preloaded?"ready":state;
    const visible=!panel.closest("[hidden],.layout-hidden"),next=effective==="ready"&&(!visible&&!entry.loaded||waiting)?entry.loaded?"refreshing":"loading":effective;
    setPanelDataState(panel,next,message);
  }
}
function settleChartState(id,error){
  const logChart=id.startsWith("log-")||id.startsWith("overview-copy-log-"),state=error?"error":logChart&&!logData?"loading":snapshotDisplayState==="refreshing"||snapshotDisplayState==="error"?snapshotDisplayState:data?.updated_at?"ready":"loading";
  for(const panel of [$(id)?.closest(".panel"),$(id+"-statistics")])if(panel)setPanelDataState(panel,state,error?ui("圖表無法顯示, 等待來源更新"):"");
}
let usageModelCounts={},usageModelSegments={},usageProjection={groups:new Map(),counts:{},segments:{}};
function projectUsage(threads){
  const groups=new Map();
  for(const thread of threads){const model=thread.model||"unknown";if(!groups.has(model))groups.set(model,{model,threads:0,known:0,complete:true,tokens:{}});const group=groups.get(model);group.threads++;const t=thread.tokens||{};group.complete&&=[t.input_tokens,t.cached_input_tokens,t.output_tokens,t.total_tokens].every(Number.isFinite)&&t.input_tokens>=t.cached_input_tokens&&t.input_tokens+t.output_tokens===t.total_tokens;if(Object.values(t).some(Number.isFinite))group.known++;for(const [key,value]of Object.entries(t))if(Number.isFinite(value))group.tokens[key]=(group.tokens[key]||0)+value;}
  const counts=Object.fromEntries([...groups.values()].filter(group=>group.tokens.total_tokens!=null).map(group=>[group.model,group.tokens.total_tokens])),segments=Object.fromEntries([...groups.values()].map(group=>{const t=group.tokens,complete=group.complete&&[t.input_tokens,t.cached_input_tokens,t.output_tokens,t.total_tokens].every(Number.isFinite)&&t.input_tokens>=t.cached_input_tokens&&t.input_tokens+t.output_tokens===t.total_tokens;return [group.model,complete?[["一般輸入",t.input_tokens-t.cached_input_tokens],["快取輸入",t.cached_input_tokens],["輸出",t.output_tokens]]:[["未分類",t.total_tokens]]];}));
  return {groups,counts,segments};
}
function renderBilling(){
  const usage=data.codex.usage,account=telemetryFields({plan_type:usage?.plan_type,credits_balance:usage?.credits?.balance,has_credits:usage?.credits?.has_credits,unlimited:usage?.credits?.unlimited}).filter(([,value])=>value!=null);for(const id of ["overview-billing","overview-account-card"])if(panelNeeded(id)){if(account.length)setMetadata(id,account.map(([key,value])=>[metricLabel(key),telemetryValue(value)]));else renderProjection($(id),[],()=>$(id).replaceChildren(node("p",ui("尚未取得帳戶用量資料"),"empty")));}
}
function renderAllowance(id,usage){
  if(deferChart(id,()=>renderAllowance(id,usage)))return;
  const target=$(id),previous=new Map([...target.querySelectorAll(":scope>.allowance-window")].map(panel=>[panel.dataset.quotaKey,panel])),panels=(usage?.limits||[]).map((item,index)=>{const key=String(item.window_minutes)+":"+index;let panel=previous.get(key);if(!panel){panel=node("section",null,"allowance-window");panel.dataset.quotaKey=key;const status=node("p",null,"snapshot-at allowance-status");status.append(node("span"),node("time"));panel.append(node("h4"),metadataList([]),node("progress"),status);}updateText(panel.querySelector("h4"),usageWindow(item.window_minutes));metadataList([[ui("剩餘比例"),item.remaining_percent==null?"--":fmt(item.remaining_percent)+"%"],[ui("已使用"),item.used_percent==null?"--":fmt(item.used_percent)+"%"],[ui("重設時間"),item.resets_at?when(item.resets_at):ui("尚未提供")]],panel.querySelector(".metadata-grid"));const progress=panel.querySelector("progress"),status=panel.querySelector(".allowance-status");progress.hidden=item.remaining_percent==null;progress.max=100;if(item.remaining_percent!=null)progress.value=item.remaining_percent;progress.setAttribute("aria-label",ui("剩餘比例")+" "+fmt(item.remaining_percent)+"%");updateText(status.querySelector("span"),ui(item.resets_at&&Date.parse(item.resets_at)<Date.now()?"等待來源更新":"最近更新"));updateText(status.querySelector("time"),when(usage.updated_at));bindHelp(status,fieldDescription("資料狀態"));return panel;});if(!panels.length){const empty=target.querySelector(":scope>.empty")||node("p",null,"empty");updateText(empty,ui("尚未取得額度資料"));panels.push(empty);}panels.push(...target.querySelectorAll(":scope>.wb-data-state"));WorkbenchUI.reconcileChildren(target,panels,{motion:false});
}
function renderUsage(){
  const usage=data.codex.usage,threads=data.codex.threads||[],groups=usageProjection.groups;
  $("usage-observed").hidden=true;
  const knownTokens=threads.map(thread=>thread.tokens?.total_tokens).filter(Number.isFinite);
  const limits=[...(usage?.limits||[])].sort((a,b)=>(a.window_minutes??Infinity)-(b.window_minutes??Infinity)),quota=slot=>{const item=limits[slot],expired=item?.resets_at&&new Date(item.resets_at)<new Date(),note=expired?ui("等待來源更新"):item?.resets_at?ui("重設時間")+" "+when(item.resets_at):item?.used_percent!=null?ui("已使用")+" "+fmt(item.used_percent)+"%":ui("來源未提供重設時間");return [item?.window_minutes!=null?usageWindow(item.window_minutes)+ui(" 額度剩餘"):ui("額度剩餘"),item?.remaining_percent==null?ui("尚未取得"):fmt(item.remaining_percent)+"%",item?usageWindow(item.window_minutes)+" · "+note:ui("等待額度資料")];};
  cards("usage-cards",[[ui("方案"),usage?.plan_type||ui("尚未取得"),usage?.limit_id||""],[ui("Credits 餘額"),fmt(usage?.credits?.balance),""],[ui("Token 合計"),fmt(knownTokens.length?knownTokens.reduce((sum,value)=>sum+value,0):null),ui("已載入對話")],[ui("最後檢查"),when(usage?.updated_at),""],quota(0),quota(1),[ui("帳戶 Token 合計"),fmt(data.codex.account?.account_usage?.summary?.lifetimeTokens),ui("官方帳戶統計")]]);
  replaceRows("usage-model-rows",...[...groups.values()].map(group=>{const row=node("tr");cell(row,group.model==="unknown"?"--":group.model,"mono");valueCell(row,group.threads);valueCell(row,group.known);for(const key of ["input_tokens","cached_input_tokens","output_tokens","reasoning_output_tokens","total_tokens"])valueCell(row,group.tokens[key]);valueCell(row,group.tokens.input_tokens>0&&group.tokens.cached_input_tokens!=null&&group.tokens.cached_input_tokens<=group.tokens.input_tokens?Math.round(group.tokens.cached_input_tokens/group.tokens.input_tokens*10000)/100:null);return clickableRow(row,()=>openDetail({kind:"usage-model",model:group.model}));}));
  renderBilling();

  renderAccountUsage();renderPlatformMode();renderPlatformInformation("decisions",$("view-usage"));renderPlatformInformation("usage",$("view-usage"));renderPlatformInformation("costs",$("view-usage"));
  $("usage-note").textContent=ui("依模型分析對話 Token 用量與快取比例");
}
function renderAccountUsage(){
  if(!apiQueriesVisible)return;
  let panel=$("account-usage-panel");if(!panel){panel=node("section",null,"panel");panel.id="account-usage-panel";$("usage-cards").after(panel);}
  const account=apiValue("codex_account")||data.codex.account,summary=account?.account_usage?.summary;panel.hidden=false;
  const names={lifetimeTokens:"帳戶 Token 合計",peakDailyTokens:"最高單日 Token",longestRunningTurnSec:"最長工作時間 (秒)",currentStreakDays:"目前連續使用 (天)",longestStreakDays:"最長連續使用 (天)"},items=Object.entries(names).filter(([key])=>Number.isFinite(summary?.[key])).map(([key,label])=>[ui(label),fmt(summary[key])]);
  if(!panel.querySelector(".official-account-content")){const body=node("div",null,"official-account-content");body.append(node("p",null,"muted official-account-status"),node("div",null,"official-account-summary"),node("div",null,"official-quota-buckets"));panel.append(node("h3"),body);}updateText(panel.querySelector("h3"),ui("官方帳戶統計"));const note=panel.querySelector(".official-account-status"),message=ui(account?.health==="unsupported"?"服務尚未更新, 請重新啟動 LAM":account?.health==="error"?"查詢失敗":account?.health==="unavailable"?"找不到 Codex CLI":["ok","partial"].includes(account?.health)?"查詢成功":"");setQueryStatus(note,message,account?.health==="error"?"error":["unsupported","unavailable","partial"].includes(account?.health)?"warning":message?"success":"neutral",account?.checked_at||account?.updated_at);apiActions(panel,"codex_account",renderAccountUsage,note);const summaryRoot=panel.querySelector(".official-account-summary");if(items.length)setMetadata(summaryRoot,items);else renderProjection(summaryRoot,[locale,account?.health],()=>summaryRoot.replaceChildren());
  const buckets=account?.limits||{},limits=panel.querySelector(".official-quota-buckets"),previous=new Map([...limits.children].map(section=>[section.dataset.quotaKey,section])),sections=[];for(const [key,bucket]of Object.entries(buckets)){let section=previous.get(key);if(!section){section=node("section",null,"allowance-window");section.dataset.quotaKey=key;section.append(node("h4"));}updateText(section.querySelector("h4"),bucket.limit_name||key);const lists=[section.querySelector("h4")];for(const [index,window]of [bucket.primary,bucket.secondary].filter(Boolean).entries())lists.push(metadataList([[ui("額度視窗"),usageWindow(window.window_minutes)],[ui("剩餘比例"),window.remaining_percent==null?ui("尚未提供"):fmt(window.remaining_percent)+"%"],[ui("重設時間"),window.resets_at?when(window.resets_at):ui("尚未提供")]],section.querySelectorAll(":scope>.metadata-grid")[index]));WorkbenchUI.reconcileChildren(section,lists,{motion:false});sections.push(section);}limits.hidden=!sections.length;WorkbenchUI.reconcileChildren(limits,sections,{motion:false});
}
function renderContexts(){
  const threads=data.codex.threads||[];
  replaceRows("context-rows",...threads.filter(thread=>!thread.metadata_only||thread.execution?.parent_thread_id||thread.agent_messages?.length).map(thread=>{
    const row=node("tr"),parent=threadIndex.get(thread.execution?.parent_thread_id);
    cell(row).append(threadLink(thread));cell(row,agentRole(thread));
    if(parent)cell(row).append(threadLink(parent));else cell(row,thread.execution?.parent_thread_id||"--");
    cell(row,when(thread.context_updated_at));valueCell(row,thread.agent_messages?.length??0);cell(row,when(thread.updated_at));
    const actions=node("div",null,"wb-action-group");
    actions.append(button(ui("代理訊息"),()=>openDetail({kind:"thread",id:thread.thread_id,thread,section:"agent-messages"})));
    cell(row).append(actions);return clickableRow(row,()=>openDetail({kind:"context",thread}));
  }));$("context-empty").textContent=$("context-rows").children.length?"":ui("尚無 Context 紀錄");
}
function computerName(host){const named=data?.codex?.dots?.computers?.find(item=>item.host_id===host)?.name;if(named)return named;return host==="durable"||host?.startsWith("chatgpt:")?ui("雲端"):host==="local"?ui("本機"):host?.replace(/^remote-control:/,"")||"--";}
function renderDots(){const dots=data.codex.dots||{},events=dots.events||[];replaceRows("dot-rows",...events.map(event=>{const row=node("tr");cell(row,when(event.timestamp));eventThreadCell(row,event);cell(row,event.artifact_type||"--");cell(row,event.thread_id,"mono");return clickableRow(row,()=>openDetail({kind:"dot",event}));}));replaceRows("dot-computer-rows",...(dots.computers||[]).map(item=>{const row=node("tr");cell(row,computerName(item.host_id));cell(row,when(item.last_activity_at));valueCell(row,item.thread_count);cell(row,ui(item.connection_status==="connected"?"已連線":"尚無連線紀錄"));return clickableRow(row,()=>openDetail({kind:"dot-computer",computer:item}));}));replaceRows("dot-activity-rows",...(dots.activity||[]).map(item=>{const row=node("tr");cell(row,when(item.timestamp));eventThreadCell(row,item);cell(row,item.environment==="cloud"?ui("雲端"):computerName(item.host_id));cell(row,ui(item.activity_type==="output"?"產出":"Dot 活動"));return clickableRow(row,()=>openDetail({kind:"dot",event:item}));}));$("dot-note").textContent="";attachTables(false,$("dots-content"));}
let currentTabSettings=null,tabSettingsNavigation,tabSettingsSection="卡片庫";
function scheduleStatus(value){return ui(value==="ACTIVE"?"啟用":value==="PAUSED"?"已暫停":"未知");}
function scheduleThread(item){return (data.codex.threads||[]).find(thread=>thread.thread_id===(item.target_thread_id||item.last_thread_id));}
function scheduleProject(item){return (data.codex.projects||[]).find(project=>project.id===item.project_id);}
function cloudSourceNote(target,key){let note=target.querySelector(":scope>.cloud-source-note");if(!key){note?.remove();return;}if(!note){note=node("p",null,"cloud-source-note muted");target.prepend(note);}note.textContent=ui(key);}
function renderSchedules(){
  cloudSourceNote($("schedules-content"),"");
  const schedules=data.codex.schedules,items=schedules?.items||[];replaceRows("schedule-rows",...items.map(item=>{const row=node("tr"),thread=scheduleThread(item),project=scheduleProject(item);cell(row,item.name||item.id);cell(row).append(tag(scheduleStatus(item.status)));cell(row,item.kind==="heartbeat"?"Heartbeat":item.kind==="cron"?ui("定期排程"):item.kind||ui("未知"));cell(row,item.status==="PAUSED"?ui("已暫停"):item.next_run_at?when(item.next_run_at):ui("尚未提供"));cell(row,item.last_run_at?when(item.last_run_at):ui("尚未執行"));if(thread)cell(row).append(threadLink(thread));else cell(row,item.target_thread_id||item.last_thread_id||ui("未關聯"),"mono");if(project){cell(row).append(projectIdentity(project));}else cell(row,item.project_id||ui("未關聯"));return clickableRow(row,()=>openDetail({kind:"schedule",schedule:item}));}));
  const remote=schedules?.remote_activities||[];replaceRows("remote-schedule-rows",...remote.map(item=>{const row=node("tr");cell(row,when(item.last_run_at));eventThreadCell(row,item);cell(row,item.environment==="cloud"?ui("雲端"):computerName(item.host_id));cell(row,labels.trigger[item.kind]||item.kind);cell(row,labels.status[item.status]||item.status||"--");return row;}));$("remote-schedule-empty").textContent=remote.length?"":ui("目前沒有雲端或遠端排程活動");
  $("schedule-empty").textContent=items.length?"":ui(schedules?.health==="disabled"?"排程監測已停用":schedules?.health==="ok"?"目前沒有本機排程":schedules?.health==="unavailable"?"目前無法讀取本機排程資料":"此來源未提供排程資料");
}
function contentCards(scope){
  return [...scope.querySelectorAll(".panel")].filter(panel=>!panel.closest(".overview-panels")&&!panel.matches(".source-reference")&&!panel.parentElement.closest(".panel")).map(panel=>{
    const heading=panel.querySelector("h3,h4,.table-disclosure>summary"),key=panel.dataset.visibilityKey||panel.dataset.cardKey||panel.querySelector(".chart,.bar-chart,tbody[id]")?.id||panel.id||panel.querySelector("[id]")?.id;if(!heading||!key)return null;panel.dataset.visibilityKey=key;const label=heading.dataset.copyBase||heading.childNodes[0]?.textContent||heading.textContent;return {panel,key,label,ranking:/排行|ranking|ランキング/i.test(label)};
  }).filter(Boolean);
}
const defaultContentCharts=new Set(["tool-time-chart","tool-breakdown-chart","tool-duration-chart","tool-duration-distribution","skill-time-chart","skill-breakdown-chart","skill-thread-chart","check-time-chart","check-breakdown-chart","check-thread-chart","git-time-chart","git-breakdown-chart","git-thread-chart","web-time-chart","web-url-time-chart","web-site-time-chart","file-time-chart","file-path-time-chart","file-folder-time-chart","mcp-time-chart","mcp-breakdown-chart","mcp-retained-chart","sqlite-time-chart","sqlite-breakdown-chart","sqlite-retained-chart","error-time-chart","error-source-chart","error-level-chart","log-time-chart","log-level-chart","log-source-chart","conversation-time-chart","conversation-model-chart","conversation-environment-chart","usage-model-chart","monitor-refresh-chart","monitor-cpu-chart","monitor-read-chart"]);
function defaultCardVisible({key,ranking}){return key.endsWith("-statistics")?defaultContentCharts.has(key.slice(0,-11)):chartViews.has(key)?defaultContentCharts.has(key):!ranking;}
function applyContentVisibility(){for(const item of contentCards(document.querySelector("main")))item.panel.classList.toggle("layout-hidden",!(preferences.cardVisibility?.[item.key]??defaultCardVisible(item)));}

function redrawSummaries(){for(const {root,items}of [...summaryLibrary.values()])cards(root,items);}
// Source definitions read the current snapshot, including confirmed zero values.
const metricSources=new Map([
  ["monitor.cpu",["監測程式","CPU 時間",()=>data?.monitor?.cpu_ms,"ms"]],
  ["monitor.refresh",["監測程式","本次資料更新耗時",()=>data?.monitor?.refresh_ms,"ms"]],
  ["monitor.uptime",["監測程式","執行時間",()=>data?.monitor?.uptime_seconds,"秒"]],
  ["monitor.calls",["監測程式","保留工具紀錄",()=>data?.monitor?.retained_calls,""]],
  ["codex.threads",["對話","對話",()=>data?.codex?.threads?.length,""]],
  ["codex.running",["對話","執行中",()=>data?.codex?.threads?.filter(thread=>thread.status==="running").length,""]],
  ["codex.tokens",["對話","Token 合計",()=>{const values=data?.codex?.threads?.map(thread=>thread.tokens?.total_tokens).filter(Number.isFinite);return values?.length?values.reduce((a,b)=>a+b,0):null;},"Token"]],
  ["tools.calls",["工具","工具呼叫",()=>data?.initial_sections?null:data?.codex?.observed_tool_calls,""]],
  ["tools.types",["工具","工具種類",()=>data?.codex?.tools?Object.keys(data.codex.tools).length:null,""]],
  ["skills.reads",["技能","讀取次數",()=>data?.codex?.skills?.events?.length,""]],
  ["files.total",["檔案","檔案操作",()=>data?.codex?.file_activity?.total,""]],
  ["sql.total",["SQL / SQLite","SQL 操作",()=>data?.codex?.sqlite?.total,""]],
  ["git.total",["Git","Git 操作",()=>data?.codex?.git?.total,""]],
  ["checks.total",["驗證","驗證操作",()=>data?.codex?.checks?.length,""]],
  ["logs.total",["來源 Log","Log 紀錄",()=>data?.logs?.retained,""]],
  ["errors.total",["錯誤紀錄","錯誤紀錄",()=>data?.errors?.severities?.error,""]],
  ["usage.credits",["用量與額度","Credits 餘額",()=>data?.codex?.usage?.credits?.balance,""]]
]);
const tableMetricCache=new WeakMap();
function tableMetrics(id){
  const view=tableViews.get(id);if(!view)return [];
  const signature=JSON.stringify([tableStates[id]?.filters,locale]),cached=tableMetricCache.get(view);
  if(cached?.rows===view.rows&&cached.revision===view.metricRevision&&cached.signature===signature)return cached.values;
  const rows=matchingRows(id,view.rows),timeColumns=view.headers.map((label,index)=>/活動時間|最近活動|更新時間|呼叫時間|執行時間|事件時間|記錄時間|Activity|Updated|Call time|Event time|記録時間|更新時間/.test(label)?index:-1).filter(index=>index>=0);
  let latest=null,latestAt=-Infinity;
  for(const row of rows){const cells=rowCells(row);for(const index of timeColumns){const value=comparable((cells[index]?.dataset.sortValue||cells[index]?.textContent||"").replaceAll("\n"," "));if(typeof value==="number"&&value>latestAt){latestAt=value;latest=row;}if(typeof value==="number")break;}}
  latest??=rows[0];
  const values=view.headers.map((label,index)=>{
    if(/(?:^|\s)ID$|Thread ID|Call ID|紀錄 ID/i.test(label))return null;
    const number=cell=>{const value=cell?.dataset.heatValue??cell?.textContent?.trim();if(typeof value!=="string"||!/^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*%?$/.test(value))return null;const n=Number(value.replaceAll(",","").replace("%","").trim());return Number.isFinite(n)?n:null;};
    let total=0,count=0;for(const row of rows){const value=number(rowCells(row)[index]);if(value!=null){total+=value;count++;}}
    const additive=id!=="debug-rows"&&!/程序累計|程序記憶體|平均|P\d{2}|比例|使用率|百分比|資料整理耗時|整理 CPU 時間|已使用記憶體|\/\s*(?:秒|s)|%/i.test(label)&&!rows.some(row=>rowCells(row)[index]?.textContent?.trim().endsWith("%"));
    return count?{...(additive?{sum:total}:{}),mean:total/count,latest:number(rowCells(latest)[index]),count}:null;
  });tableMetricCache.set(view,{rows:view.rows,revision:view.metricRevision,signature,values});return values;
}
function visibleMetricText(value){return typeof value==="string"&&value.trim()?value.trim():"--";}
function syncMetricSources(){
  for(const key of metricSources.keys())if(/^(?:summary|field|stat|table):/.test(key))metricSources.delete(key);
  const register=(id,owner,label,read)=>{if(metricSources.size<5000||metricSources.has(id))metricSources.set(id,[owner,label,read,""]);};
  for(const [id,{root,items}]of summaryLibrary)for(const [index,item]of items.entries())register("summary:"+id+":"+index,cardOwnerLabel(cardOwner(root)),item[0],()=>summaryLibrary.get(id)?.items[index]?.[1]??null);
  for(const host of document.querySelectorAll('main [id]:has(>.metadata-grid)')){
    const hostId=host.id,terms=[...host.querySelectorAll(':scope>.metadata-grid>dt')],heading=host.closest('.panel')?.querySelector('h3')?.textContent||ui("資料");
    for(const [index,term]of terms.entries())register("field:"+host.id+":"+index,cardOwnerLabel(cardOwner(host)),heading+" · "+term.textContent,()=>$(hostId)?.querySelectorAll(':scope>.metadata-grid>dd')[index]?.innerText??null);
  }
  for(const [id,view]of chartViews){const chart=$(id);if(!chart)continue;const owner=cardOwnerLabel(cardOwner(chart)),name=view.title||id,root=view.statisticsRoot||chart,items=[...root.querySelectorAll('.chart-statistics>*')],groups=[...root.querySelectorAll('.chart-statistics')],includeTotal=view.renderData?.kind!=="timeline"||view.renderData.args[4]!==false,count=items.length||(includeTotal?4:3);
    for(let index=0;index<Math.min(count,128);index++){const item=items[index],slot=item?.dataset.statisticSlot!=null?Math.max(0,groups.indexOf(item.parentElement))*4+Number(item.dataset.statisticSlot):includeTotal?index:Math.floor(index/3)*4+[0,1,3][index%3],label=item?.querySelector('.wb-statistic-label,.statistic-label')?.textContent||ui(["平均值","P99","總數","統計範圍"][slot%4]),lane=item?.closest('.trend-statistic-group')?.querySelector(':scope>b')?.textContent;register("stat:"+id+":"+slot,owner,name+" · "+(lane?lane+" · ":"")+label,()=>{const job=chartJobs.get(id);if(job){chartJobs.delete(id);chartReady.delete(id);const before=chartDrawing;chartDrawing=true;try{job();}finally{chartDrawing=before;}}const cell=(view.statisticsRoot||$(id))?.querySelectorAll('.chart-statistics>*')[index];return cell?.querySelector('.wb-statistic-value,.statistic-value')?.textContent??cell?.lastElementChild?.textContent??null;});}
  }
  for(const [id,view]of tableViews){if(view.table.closest('dialog'))continue;const values=tableMetrics(id),owner=cardOwnerLabel(cardOwner(view.table));
    for(const [index,label]of view.headers.entries())if(values[index])for(const [kind,title]of [["sum","總和"],["mean","平均值"],["latest","最新值"]])if(Object.hasOwn(values[index],kind))register("table:"+id+":"+index+":"+kind,owner,view.title+" · "+label+" · "+ui(title),()=>tableMetrics(id)[index]?.[kind]??null);
  }
}
function validMetricSource(key){return typeof key==="string"&&(metricSources.has(key)||key.length<=180&&/^(?:summary|field|stat|table):[a-zA-Z][a-zA-Z0-9_.:-]*:\d{1,3}(?::(?:sum|mean|latest))?$/.test(key));}
function metricValue(key,title){const source=metricSources.get(key);if(!source)return [title||ui("自訂卡片"),"--",ui("來源尚未提供資料")];const value=source[2]();return [title||ui(source[1]),typeof value==="number"?fmt(value)+(source[3]?" "+ui(source[3]):""):visibleMetricText(value),ui(source[0])+" · "+ui(source[1])];}
function metricOptions(select,value,includeDefault=false){syncMetricSources();select.replaceChildren();if(includeDefault){const option=node("option",ui("原有來源"));option.value="";select.append(option);}const groups=new Map();for(const [id,[owner,label]]of metricSources){let group=groups.get(owner);if(!group){group=node("optgroup");group.label=ui(owner);groups.set(owner,group);select.append(group);}const option=node("option",ui(label));option.value=id;group.append(option);}if(value&&!metricSources.has(value)){const option=node("option",ui("來源尚未提供資料"));option.value=value;select.append(option);}select.value=value||"";}
function moveSettingKey(order,id,target,after){const next=order.filter(key=>key!==id),index=next.indexOf(target);if(index<0||id===target)return order;next.splice(index+(after?1:0),0,id);return next;}
function settingTable(){const table=node("table",null,"setting-sort-table"),body=node("tbody",null,"setting-sort-list");table.append(body);return {table,body};}
function settingCell(row,content){const cell=node("td");cell.append(content);row.append(cell);return cell;}
function sortingHandle(label){const control=button(null,()=>{},"settings-drag-handle");WorkbenchUI.setButtonIcon(control,"move",label||ui("調整順序"));return control;}
function bindSettingRow(row,key,root,order,move){row.classList.add("tab-order-row");row.dataset.tabOrder=String(key);row.tabIndex=0;const handle=sortingHandle(),config={root,settings:true,order:()=>order().map(String),label:id=>root.querySelector('[data-tab-order="'+CSS.escape(id)+'"]')?.querySelector("input[type=text],.card-library-title")?.value||root.querySelector('[data-tab-order="'+CSS.escape(id)+'"]')?.textContent||id,move:(id,target,after)=>move(id,target,after)};if(row.matches("tr"))settingCell(row,handle);else row.append(handle);dragTab(row,String(key),config);dragTab(handle,String(key),config);}
function renderSummarySettings(scope,child=false){
  const list=$("tab-summary-rows");list.replaceChildren();if(!scope)return;
  for(const {root,items}of [...summaryLibrary.values()].filter(({root})=>scope.contains(root)&&!!root.dataset.childSummary===child)){
    const section=node("section",null,"card-library-group summary-library"),state=preferences.summaries?.[root.id]||{},custom=state.custom||[],keys=items.map((_,index)=>String(index)).concat(custom.map(item=>item.id)),order=[...new Set((state.order||[]).map(String).filter(key=>keys.includes(key)).concat(summaryOrder(root.id,items.length).map(String),custom.map(item=>item.id)))],header=node("div",null,"setting-row"),size=node("select"),inherited=child?display.subSummary??0:display.mainSummary??4;
    for(const value of ["inherit",...(child?[0]:[]),1,2,3,4,5,6,7,8]){const option=node("option",value==="inherit"?ui("沿用全域")+" ("+(inherited||ui("不顯示"))+")":value===0?ui("不顯示"):String(value));option.value=value;size.append(option);}size.value=state.count??"inherit";size.setAttribute("aria-label",ui("摘要卡數量"));header.append(node("h4",ui("摘要卡")),size);section.append(header);
    const save=next=>{preferences.summaries={...preferences.summaries,[root.id]:next};cards(root,summaryLibrary.get(root.id).items);saveView();},redraw=()=>renderSummarySettings(scope,child);
    size.addEventListener("change",()=>{const next={...preferences.summaries?.[root.id]};if(size.value==="inherit")delete next.count;else next.count=Number(size.value);save(next);});
    const {table,body:rows}=settingTable();section.append(table);
    for(const key of order){const item=custom.find(item=>item.id===key),index=Number(key),label=item?.title||state.titles?.[key]||items[index]?.[0]||ui("自訂卡片"),row=node("tr",null,"summary-editor-row"),shown=node("input"),title=node("input"),source=node("select");shown.type="checkbox";shown.checked=!(state.hidden||[]).map(String).includes(key);shown.setAttribute("aria-label",ui("顯示")+" "+label);title.type="text";title.value=label;title.maxLength=80;title.setAttribute("aria-label",ui("摘要卡名稱"));source.setAttribute("aria-label",ui("資料來源"));metricOptions(source,item?.source||state.sources?.[key],!item);
      shown.addEventListener("change",()=>{const next={...preferences.summaries?.[root.id]},hidden=new Set((next.hidden||[]).map(String));shown.checked?hidden.delete(key):hidden.add(key);save({...next,hidden:[...hidden]});});
      const edit=patch=>{const next={...preferences.summaries?.[root.id]};if(item)next.custom=next.custom.map(value=>value.id===key?{...value,...patch}:value);else {if(patch.source!==undefined)next.sources={...next.sources,[key]:patch.source};if(patch.title!==undefined)next.titles={...next.titles,[key]:patch.title};}save(next);};title.addEventListener("change",()=>edit({title:title.value.trim()}));source.addEventListener("change",()=>edit({source:source.value}));for(const field of [shown,title,source])settingCell(row,field);
      if(item)settingCell(row,button(ui("移除"),()=>{const next={...preferences.summaries?.[root.id]};next.custom=next.custom.filter(value=>value.id!==key);next.order=(next.order||[]).filter(value=>String(value)!==key);next.hidden=(next.hidden||[]).filter(value=>String(value)!==key);save(next);redraw();}));
      rows.append(row);bindSettingRow(row,key,rows,()=>order,(id,target,after)=>{save({...preferences.summaries?.[root.id],order:moveSettingKey(order,id,target,after)});redraw();$("tab-summary-rows").querySelector('[data-tab-order="'+CSS.escape(id)+'"]')?.focus();});
    }
    const add=button(ui("新增摘要卡"),()=>{const next={...preferences.summaries?.[root.id]},id="custom-"+crypto.randomUUID();next.custom=[...(next.custom||[]),{id,title:ui("自訂卡片"),source:"monitor.cpu"}];save(next);redraw();});add.disabled=custom.length>=16;section.append(add);list.append(section);
  }
}

const cardHomes=new WeakMap(),customCardNodes=new Map();
function cardLayoutState(scope){return preferences.cardLayouts?.[scope]||{};}
function saveCardLayout(scope,next){preferences.cardLayouts={...preferences.cardLayouts,[scope]:next};applyCardLayout(scope);saveView();}
function applyCardLayout(scope){
  const state=cardLayoutState(scope),area=scope==="highlights"?$("overview-highlights"):scope==="overview"?overviewGrid:tabScope(scope);if(!area)return;
  let customRoot=area.querySelector(':scope>.custom-card-grid');if(!customRoot){customRoot=node("div",null,"custom-card-grid panels");customRoot.dataset.fullWidth="true";area.append(customRoot);}
  const prior=customCardNodes.get(scope)||new Map(),next=[];customCardNodes.set(scope,prior);
  for(const item of state.custom||[]){let card=prior.get(item.id);if(!card){card=node("section",null,"panel custom-metric-card");prior.set(item.id,card);card.dataset.customCard=item.id;card.dataset.visibilityKey=item.id;card.append(node("h3"),node("div",null,"value"),node("p",null,"muted"));}const [title,value,info]=metricValue(item.source,item.title);updateText(card.querySelector("h3"),title);updateText(card.querySelector(".value"),value);updateText(card.querySelector("p"),info);card.hidden=state.hidden?.includes(item.id)||false;next.push(card);}for(const key of [...prior.keys()])if(!(state.custom||[]).some(item=>item.id===key)){prior.get(key).remove();prior.delete(key);}WorkbenchUI.reconcileChildren(customRoot,next,{motion:false});customRoot.hidden=!next.length;
  const originals=scope==="highlights"?[...area.querySelectorAll(".highlight-card")]:scope==="overview"?[...overviewPanels.values()]:contentCards(area).filter(item=>!item.panel.dataset.customCard).map(item=>item.panel),cards=originals.concat(next),key=card=>card.dataset.customCard||card.dataset.tabOrder||card.dataset.visibilityKey,order=state.order||[];
  for(const card of cards)if(!cardHomes.has(card))cardHomes.set(card,card.parentElement);
  for(const card of cards)if(!state.groups?.some(group=>group.id===state.assignments?.[key(card)])){const home=cardHomes.get(card);if(home&&card.parentElement!==home)home.append(card);}
  // A single group owner moves original nodes, preserving tables, charts and listeners.
  const groups=new Map((state.groups||[]).map(group=>[group.id,group])),wrappers=new Map([...area.querySelectorAll(':scope>.configured-card-group')].map(group=>[group.dataset.groupId,group]));
  for(const [id,group]of groups){let wrapper=wrappers.get(id);if(!wrapper){wrapper=node("section",null,"configured-card-group");wrapper.dataset.groupId=id;wrapper.dataset.fullWidth="true";wrapper.append(node("h3"),node("div",null,scope==="highlights"?"highlight-grid":"panels"));area.append(wrapper);}updateText(wrapper.querySelector("h3"),group.title);const body=wrapper.lastElementChild,members=cards.filter(card=>state.assignments?.[key(card)]===id).sort((a,b)=>(order.indexOf(key(a))<0?1e6:order.indexOf(key(a)))-(order.indexOf(key(b))<0?1e6:order.indexOf(key(b))));WorkbenchUI.reconcileChildren(body,members,{motion:false});wrapper.hidden=!members.some(card=>!card.hidden&&!card.classList.contains("layout-hidden"));area.append(wrapper);wrappers.delete(id);}
  for(const wrapper of wrappers.values()){for(const card of [...wrapper.lastElementChild.children])(cardHomes.get(card)||area).append(card);wrapper.remove();}
  if(scope==="highlights"){for(const card of originals)card.hidden=state.hidden?.includes(key(card))||false;for(const grid of [area,...area.querySelectorAll('.configured-card-group>.highlight-grid')]){updateCardLayout(grid,[...grid.children].filter(card=>!card.hidden));cardLayouts.get(grid).flush();}}customRoot.hidden=!customRoot.childElementCount;if(scope==="overview")arrangeOverview();arrangeContentPanels();
}
function renderCardLibrary(list,items,scope=currentTabSettings){
  items=items.filter(item=>!item.panel?.dataset.customCard);
  clearPayloadObservers(list);list.replaceChildren();if(!cardLayoutState(scope).groups){const owners=[...new Set(items.map(item=>cardLibrary.get(item.id)?.owner||cardOwner(item.panel)))];preferences.cardLayouts={...preferences.cardLayouts,[scope]:{...cardLayoutState(scope),groups:owners.map(id=>({id,title:cardOwnerLabel(id)})),assignments:Object.fromEntries(items.map(item=>[item.id,cardLibrary.get(item.id)?.owner||cardOwner(item.panel)]))}};}const state=cardLayoutState(scope),custom=state.custom||[],ordered=[...items,...custom.map(item=>({id:item.id,label:item.title,checked:!state.hidden?.includes(item.id),custom:item,change:shown=>{const hidden=new Set(cardLayoutState(scope).hidden||[]);shown?hidden.delete(item.id):hidden.add(item.id);saveCardLayout(scope,{...cardLayoutState(scope),hidden:[...hidden]});}}))],rank=state.order||[];ordered.sort((a,b)=>(rank.indexOf(a.id)<0?1e6:rank.indexOf(a.id))-(rank.indexOf(b.id)<0?1e6:rank.indexOf(b.id)));
  const groups=state.groups||[...new Set(items.map(item=>cardLibrary.get(item.id)?.owner||cardOwner(item.panel)))].map(owner=>({id:owner,title:cardOwnerLabel(owner)})),save=next=>saveCardLayout(scope,next),redraw=()=>scope==="highlights"?renderHighlightSettings():scope==="overview"?renderOverviewSettings():renderContentSettings(scope),controls=node("div",null,"card-library-controls"),groupName=node("input");groupName.type="text";groupName.maxLength=80;groupName.setAttribute("aria-label",ui("群組名稱"));groupName.placeholder=ui("群組名稱");controls.append(groupName,button(ui("新增群組"),()=>{const title=groupName.value.trim();if(!title||groups.length>=32)return;save({...cardLayoutState(scope),groups:[...groups,{id:"group-"+crypto.randomUUID(),title}]});redraw();}),button(ui("新增卡片"),()=>{if(custom.length>=32)return;save({...cardLayoutState(scope),custom:[...custom,{id:"custom-"+crypto.randomUUID(),title:ui("自訂卡片"),source:"monitor.cpu"}]});redraw();}));list.append(controls);
  const sections=new Map();for(const group of groups.concat([{id:"",title:ui("未分組")}])){
    const section=node("details",null,"card-library-group"),heading=node("summary",null,"card-group-heading"),title=node("input"),{table,body:rows}=settingTable();section.open=group.collapsed!==true;title.type="text";title.value=group.title;title.maxLength=80;title.setAttribute("aria-label",ui("群組名稱"));title.disabled=!group.id;heading.append(title);
    if(group.id){
      title.addEventListener("change",()=>{if(!title.value.trim())return;const current=cardLayoutState(scope);save({...current,groups:current.groups.map(value=>value.id===group.id?{...value,title:title.value.trim()}:value)});});
      heading.append(button(ui("移除群組"),()=>{const current=cardLayoutState(scope),assignments={...current.assignments};for(const key of Object.keys(assignments))if(assignments[key]===group.id)delete assignments[key];save({...current,groups:current.groups.filter(value=>value.id!==group.id),assignments});redraw();}));
      const handle=sortingHandle(ui("群組順序"));heading.append(handle);section.classList.add("tab-order-row");section.dataset.tabOrder=group.id;
      dragTab(handle,group.id,{root:list,settings:true,order:()=>cardLayoutState(scope).groups.map(value=>value.id),move:(id,target,after)=>{const current=cardLayoutState(scope),order=moveSettingKey(current.groups.map(value=>value.id),id,target,after);save({...current,groups:order.map(key=>current.groups.find(value=>value.id===key))});redraw();list.querySelector('[data-tab-order="'+CSS.escape(id)+'"] .card-group-heading .settings-drag-handle')?.focus();}});
      section.addEventListener("toggle",()=>{const current=cardLayoutState(scope),entry=current.groups?.find(value=>value.id===group.id);if(!entry||!!entry.collapsed===!section.open)return;preferences.cardLayouts={...preferences.cardLayouts,[scope]:{...current,groups:current.groups.map(value=>value.id===group.id?{...value,collapsed:!section.open}:value)}};saveView();});
    }
    section.append(heading,table);if(WorkbenchUI.bindDisclosure)payloadViews.set(section,WorkbenchUI.bindDisclosure(section,{content:table}));sections.set(group.id,{section,rows});list.append(section);
  }
  for(const item of ordered){const owner=cardLibrary.get(item.id)?.owner||item.panel&&cardOwner(item.panel)||"",assigned=state.assignments?.[item.id]??(state.groups?"":owner),target=sections.get(assigned)||sections.get(""),row=cardSettingRow(item.id,item.label,item.checked,item.change),group=node("select");group.setAttribute("aria-label",ui("群組"));for(const value of [{id:"",title:ui("未分組")},...groups]){const option=node("option",value.title);option.value=value.id;group.append(option);}group.value=assigned;group.addEventListener("change",()=>{save({...cardLayoutState(scope),groups,assignments:{...cardLayoutState(scope).assignments,[item.id]:group.value}});redraw();});const groupCell=node("td");groupCell.append(group);row.insertBefore(groupCell,row.children[1]||null);
    if(item.custom){const title=node("input"),source=node("select");title.type="text";title.value=item.custom.title;title.maxLength=80;title.setAttribute("aria-label",ui("卡片名稱"));metricOptions(source,item.custom.source);source.setAttribute("aria-label",ui("資料來源"));const edit=patch=>save({...cardLayoutState(scope),custom:cardLayoutState(scope).custom.map(value=>value.id===item.id?{...value,...patch}:value)});title.addEventListener("change",()=>edit({title:title.value.trim()}));source.addEventListener("change",()=>edit({source:source.value}));settingCell(row,title);settingCell(row,source);settingCell(row,button(ui("移除"),()=>{save({...cardLayoutState(scope),custom:cardLayoutState(scope).custom.filter(value=>value.id!==item.id)});redraw();}));}
    target.rows.append(row);bindSettingRow(row,item.id,list,()=>ordered.map(item=>item.id),(id,target,after)=>{const order=moveSettingKey(ordered.map(item=>item.id),id,target,after);save({...cardLayoutState(scope),order});if(scope==="overview"){overviewOrder=order.filter(key=>overviewPanels.has(key));applyOverview();}else if(scope==="highlights"){preferences.highlightOrder=order;arrangeHighlights();}else{for(const root of tabScope(scope).querySelectorAll('[data-card-group]')){preferences.cardOrders={...preferences.cardOrders,[root.dataset.cardGroup]:order};}arrangeContentCards();}saveView();redraw();list.querySelector('[data-tab-order="'+CSS.escape(id)+'"]')?.focus();});
  }
  for(const {section,rows}of sections.values())section.hidden=!rows.children.length&&section===sections.get("")?.section;
}
function renderHighlightSettings(){const root=$("overview-highlights"),items=[...root.querySelectorAll('.highlight-card')].map(panel=>({id:panel.dataset.tabOrder,panel,label:panel.querySelector("h3").textContent,checked:!cardLayoutState("highlights").hidden?.includes(panel.dataset.tabOrder),change:shown=>{const hidden=new Set(cardLayoutState("highlights").hidden||[]);shown?hidden.delete(panel.dataset.tabOrder):hidden.add(panel.dataset.tabOrder);saveCardLayout("highlights",{...cardLayoutState("highlights"),hidden:[...hidden]});}}));renderCardLibrary($("overview-layout-rows"),items,"highlights");$("tab-summary-rows").replaceChildren();}

for(const [id,key]of [["default-main-summary","mainSummary"],["default-sub-summary","subSummary"]])$(id).addEventListener("change",()=>{display={...display,[key]:Number($(id).value)};redrawSummaries();saveView();feedback("display-message",ui("摘要卡預設已更新"));});

function renderContentSettings(name){renderCardLibrary($("overview-layout-rows"),contentCards(tabScope(name)).map(({panel,key,label,ranking})=>({id:key,panel,label,checked:preferences.cardVisibility?.[key]??defaultCardVisible({key,ranking}),change:shown=>{preferences.cardVisibility={...preferences.cardVisibility,[key]:shown};applyContentVisibility();if(data)renderCharts();saveView();feedback("tab-settings-message",ui("卡片顯示已更新"));}})));const child=pageParent(name)!==name;renderSummarySettings(child?tabScope(name):$("view-"+name),child);}

function tabScope(name){if(["tools","data","projects","codex","errors"].includes(name))name=activePage(name);return name==="workflow"?$("view-"+activitySource):name==="tool-activity"?$("tool-content"):name==="project-list"?$("projects-content"):name.startsWith("errors:")?$(name==="errors:logs"?"view-logs":name==="errors:model-api"?"view-model-api":"error-content"):name.startsWith("codex:")?$(name==="codex:conversations"||name==="codex:archived"?"conversation-content":name.slice(6)+"-content"):$("view-"+name);}
function visibleInScope(scope,element){return scope.contains(element)&&!element.closest("[hidden],.layout-hidden");}
function openTabSettings(name){
  currentTabSettings=name;$("overview-layout-controls").hidden=false;if(name==="highlights")renderHighlightSettings();else if(name==="overview")renderOverviewSettings();else renderContentSettings(name);$("overview-layout-controls").querySelector("h4").textContent=ui("卡片庫");$("overview-layout-controls").querySelector("p").hidden=true;$("overview-layout-controls").querySelector("h4").hidden=true;$("overview-layout-reset").textContent=ui(name==="overview"?"還原圖表配置":"還原卡片顯示");const scope=name==="highlights"?$("overview-highlights"):tabScope(name),charts=[...chartViews].filter(([id])=>visibleInScope(scope,$(id))),tables=[...tableViews].filter(([,view])=>visibleInScope(scope,view.table));
  $("sql-masking-controls").hidden=name!=="sqlite"&&activePage(name)!=="sqlite";$("sql-masking").checked=contentMasked();
  $("tab-settings-title").textContent=(name==="highlights"?ui("活動摘要"):pageLabel(name))+ui(" · Tab 設定");$("tab-table-controls").hidden=!tables.length;fillDisplayOptions($("tab-table-size"),display.table);$("tab-settings-message").textContent="";
  const keys={projects:["metadata","git","worktrees","checks"],data:["web","files","sqlite"],"codex:conversations":["codex","metadata"],"codex:archived":["codex","metadata"],"codex:subagents":["codex","metadata"],"codex:schedules":["metadata"],"codex:dots":["metadata"],"project-list":["metadata"],"tool-activity":["tool_events"],"errors:errors":["errors"],"errors:logs":["logs"],"errors:model-api":["model_api","codex"],overview:[],usage:["usage"],codex:["codex","metadata"],tools:["tool_events"],mcp:["mcp"],web:["web"],files:["files"],sqlite:["sqlite"],jev:["jev","jev_calls"],git:["git"],worktrees:["worktrees"],workflow:["git","checks"],skills:["skills"],checks:["checks"],monitor:[],errors:["errors","logs","model_api"],logs:["logs","codex"]}[name]||[];
  $("tab-observations").replaceChildren(...keys.filter(key=>data.settings.observations[key]!=null).map(key=>{const row=node("div",null,"setting-row"),input=node("input");input.setAttribute("aria-label",observationLabels[key]||key);input.type="checkbox";input.className="switch";input.setAttribute("role","switch");input.checked=data.settings.observations[key];input.addEventListener("change",async()=>{const requested=input.checked;input.disabled=true;try{await changeSettings({observations:{[key]:requested}});feedback("tab-settings-message",ui("檢查設定已套用"));}catch(error){input.checked=!requested;feedback("tab-settings-message",error.message,"error");}finally{input.disabled=false;}});row.title=ui("啟用或停用此檢查項目, 不會修改來源紀錄");row.append(node("span",observationLabels[key]||key),input);return row;}));
  const hasObservations=!!$("tab-observations").children.length;$("tab-observations-heading").hidden=!hasObservations;tabSettingsNavigation.setAvailable(["卡片庫",...($("sql-masking-controls").hidden?[]:["一般"]),...($("tab-summary-rows").children.length?["摘要卡"]:[]),...(tables.length?["表格"]:[]),...(hasObservations?["監測項目"]:[])],tabSettingsSection);if(!$("tab-dialog").open)openDialog($("tab-dialog"));
}
$("apply-tab-tables").addEventListener("click",()=>{const scope=tabScope(currentTabSettings),value=$("tab-table-size").value;for(const [key,view]of tableViews)if(visibleInScope(scope,view.table)){tableStates[key]={...tableStates[key],size:value==="all"?"all":Number(value),page:1};if(key==="codex-rows")fillDisplayOptions($("page-size"),value);redrawTable(key);}persistTables();attachTables();feedback("tab-settings-message",ui("每頁筆數已套用到此 Tab 的表格"));});
$("sql-masking").addEventListener("change",()=>setContentMasking($("sql-masking").checked));
$("tab-settings-close").addEventListener("click",()=>$("tab-dialog").close());
$("tab-dialog").addEventListener("close",()=>{for(const id of ["overview-layout-rows","tab-card-rows","tab-summary-rows"])if($(id))clearPayloadObservers($(id));});
function addTabSettings(){for(const tab of document.querySelectorAll("[data-tab]")){const head=$("view-"+tab.dataset.tab).querySelector(":scope>.section-head"),actions=head.querySelector(".section-actions")||node("div",null,"section-actions");if(!actions.parentElement)head.append(actions);const gear=button("⚙",()=>openTabSettings(tab.dataset.tab),"chart-setting-button tab-settings-button");gear.dataset.scope=tab.dataset.tab;actions.append(gear);}for(const root of document.querySelectorAll(".subpage-toolbar")){const gear=button("⚙",()=>openTabSettings(activePage(root.dataset.parent)),"chart-setting-button tab-settings-button");root.querySelector(".subpage-actions").append(gear);}syncSourceWindow();}


function configuration(){
  saveView();preferences.tables=tableStates;preferences.tabOrder=tabOrder;const keys=["tab","inputs","page","appearance","display","charts","tables","tableSchema","tabOrder","copy","settings","locale","mcpSource","overview","highlightOrder","subOrders","cardOrders","diagnosticSource","activitySource","conversationSource","toolSource","dataSource","projectSource","themeVersion","filterCollapsed","sectionCollapsed","chartDefaultsVersion","sourceWindows","cardVisibility","contentMasking","sqlMasking","summaries","cardLayouts","presentation"];
  return {application:"local-activity-monitor",kind:"settings",version:1,exported_at:new Date().toISOString(),preferences:Object.fromEntries(keys.filter(key=>preferences[key]!=null).map(key=>[key,preferences[key]]))};
}
function diagnosticConfiguration(){
  const numeric=(value,keys)=>Object.fromEntries(keys.filter(key=>typeof value?.[key]==="boolean"||Number.isFinite(value?.[key])).map(key=>[key,value[key]]));
  const selected=(value,allowed)=>allowed.includes(value)?value:undefined;
  const a=appearance,d=display;
  return {application:"local-activity-monitor",kind:"diagnostic-settings",version:1,preferences:{
    appearance:{mode:selected(a.mode,["auto","dark","light"]),theme:selected(a.theme,["sand","workbench","neutral","steam","slate"]),accent:selected(a.accent,["theme","blue","green","orange","custom"]),font:Number.isFinite(a.font)?a.font:undefined,codeFont:Number.isFinite(a.codeFont)?a.codeFont:undefined,reduceMotion:!!a.reduceMotion},
    presentation:{...numeric(presentation,Object.keys(presentationDefaults)),numberNotation:presentation.numberNotation,notificationPosition:presentation.notificationPosition},
    display:{...numeric(d,Object.keys(displayDefaults)),options:d.options?.filter(Number.isFinite)},
    tables:Object.values(tableStates).map(state=>({...numeric(state,["size","page","heatmap","heatmapCustom","open"]),...state.size==="all"?{size:"all"}:{}})),charts:Object.values(preferences.charts||{}).map(state=>({...numeric(state,["length","unit","interval","top","maximum","lines","statistics","total"]),range:selected(state.range,["all","recent","custom"]),shape:selected(state.shape,["bar","line","area","pie","donut","column","stacked"])})),
    summaries:Object.values(preferences.summaries||{}).map(state=>({count:Number.isFinite(state.count)?state.count:undefined,hidden:state.hidden?.length||0,order:state.order?.length||0,sources:Object.values(state.sources||{}).filter(key=>metricSources.has(key)),custom:(state.custom||[]).map(item=>({source:validMetricSource(item.source)?item.source:undefined}))})),
    cards:Object.values(preferences.cardLayouts||{}).map(state=>({groups:state.groups?.length||0,hidden:state.hidden?.length||0,assignments:Object.keys(state.assignments||{}).length,custom:(state.custom||[]).map(item=>({source:validMetricSource(item.source)?item.source:undefined}))})),
    settings:numeric(data?.settings,["interval","max_files","track_all","idle_minutes","activity_retention_days","debug_mode"]),locale:selected(locale,["zh-TW","en","ja"])
  }};
}
async function diagnosticSettingsFile(){
  const plain=new Blob([JSON.stringify(diagnosticConfiguration())],{type:"application/json"});
  if(typeof CompressionStream!=="function")return {blob:plain,name:"lam-diagnostic-settings.json"};
  const blob=await new Response(plain.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  return {blob,name:"lam-diagnostic-settings.json.gz"};
}
$("export-diagnostic-configuration").addEventListener("click",async()=>{
  const control=$("export-diagnostic-configuration");control.disabled=true;
  try{const {blob,name}=await diagnosticSettingsFile(),url=URL.createObjectURL(blob),link=node("a");link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);feedback("configuration-message",ui("診斷設定已匯出"));}
  catch{feedback("configuration-message",ui("診斷設定匯出失敗"),"error");}
  finally{control.disabled=false;}
});

function readConfiguration(value){
  const object=item=>item&&typeof item==="object"&&!Array.isArray(item),bounded=(items,max,check)=>object(items)&&Object.keys(items).length<=max&&Object.entries(items).every(([key,item])=>key.length<=400&&!["__proto__","constructor","prototype"].includes(key)&&check(item,key));
  if(!object(value)||value.application!=="local-activity-monitor"||value.kind!=="settings"||value.version!==1||!object(value.preferences)||(value.recording!=null&&typeof value.recording!=="boolean"))throw new Error(ui("設定檔格式或版本不支援"));
  const p=value.preferences,a=p.appearance,s=p.settings;
  if(p.presentation!=null&&(!object(p.presentation)||Object.entries(p.presentation).some(([key,item])=>!validPresentationOption(key,item))))throw new Error(ui("設定檔格式或版本不支援"));
  if(s?.api_intervals!=null&&!bounded(s.api_intervals,Object.keys(apiCatalog).length,(item,key)=>Object.hasOwn(apiCatalog,key)&&Number.isInteger(item)&&item>=60&&item<=86400))throw new Error(ui("設定檔格式或版本不支援"));
  if(p.sourceWindows!=null&&(!object(p.sourceWindows)||!activityWindows.includes(p.sourceWindows.global)||!bounded(p.sourceWindows.tabs||{},64,(item,key)=>/^[a-z][a-z:-]{0,79}$/.test(key)&&activityWindows.includes(item))))throw new Error(ui("來源紀錄範圍設定格式無效"));
  if(p.locale!=null&&!["zh-TW","en","ja"].includes(p.locale))throw new Error(ui("設定檔格式或版本不支援"));
  if(!object(a)||!["auto","light","dark"].includes(a.mode)||!["workbench","sand","steam","slate","neutral"].includes(a.theme)||!["theme","green","blue","orange","custom"].includes(a.accent)||!Number.isInteger(a.font)||a.font<12||a.font>24||a.reduceMotion!=null&&typeof a.reduceMotion!=="boolean"||a.codeFont!=null&&(!Number.isInteger(a.codeFont)||a.codeFont<12||a.codeFont>24)||a.accent==="custom"&&!a.accentColor||!validDisplay(p.display)||!object(s)||s.debug_mode!=null&&typeof s.debug_mode!=="boolean"||s.interval!=null&&(!Number.isInteger(s.interval)||s.interval<1||s.interval>3600)||!Number.isInteger(s.max_files)||s.max_files<1||s.max_files>5000||typeof s.track_all!=="boolean"||s.idle_minutes!=null&&(!Number.isInteger(s.idle_minutes)||s.idle_minutes<0||s.idle_minutes>1440)||s.activity_retention_days!=null&&(!Number.isInteger(s.activity_retention_days)||s.activity_retention_days<0||s.activity_retention_days>3650))throw new Error(ui("外觀或顯示數量不在可用範圍"));
  try{WorkbenchUI.validateSettings({version:1,appearance:{...a.accentColor!=null?{accent:a.accentColor}:{},...a.fontFamily!=null?{fontFamily:a.fontFamily}:{}}});if(a.codeFontFamily!=null)WorkbenchUI.validateSettings({version:1,appearance:{fontFamily:a.codeFontFamily}});}catch{throw new Error(ui("自訂強調色或字型格式無效"));}
  if(!bounded(s.observations,64,item=>typeof item==="boolean")||!bounded(s.mcp_sources||{},64,item=>typeof item==="boolean")||!bounded(s.mcp_categories||{},64,item=>typeof item==="string"&&item.length<=80)||!bounded(s.tool_descriptions||{},64,item=>typeof item==="string"&&item.length<=400)||!bounded(s.mcp_descriptions||{},64,item=>typeof item==="string"&&item.length<=400)||!bounded(s.mcp_tags||{},64,item=>Array.isArray(item)&&item.length<=4&&item.every(text=>typeof text==="string"&&text.trim()&&text.length<=40))||!bounded(p.copy||{},500,item=>typeof item==="string"&&item.length<=400)||!bounded(p.inputs||{},100,item=>typeof item==="string"&&item.length<=2000))throw new Error(ui("檢查設定或介面文字格式無效"));
  if(!bounded(p.charts||{},256,item=>object(item)&&["all","recent","custom"].includes(item.range)&&Number.isInteger(item.length)&&item.length>=1&&item.length<=365&&[60000,3600000,86400000].includes(item.unit)&&[60000,300000,900000,3600000,21600000,86400000].includes(item.interval)&&Number.isInteger(item.top)&&item.top>=0&&item.top<=200&&Number.isFinite(item.maximum)&&item.maximum>=0&&item.maximum<=1e9&&(item.lines==null||[3,5,10].includes(item.lines))&&(item.statistics==null||[0,1].includes(item.statistics))&&(item.total==null||typeof item.total==="boolean")&&["bar","line","area","pie","donut","column","stacked"].includes(item.shape)&&typeof item.start==="string"&&typeof item.end==="string"&&Number.isFinite(new Date(item.start).getTime())&&Number.isFinite(new Date(item.end).getTime())&&(item.range!=="custom"||new Date(item.start)<new Date(item.end)))||!bounded(p.tables||{},500,item=>object(item)&&(item.size==="all"||Number.isInteger(item.size)&&item.size>=1&&item.size<=200)&&Number.isInteger(item.page)&&item.page>=1&&(item.heatmap==null||typeof item.heatmap==="boolean")&&(item.heatmapCustom==null||typeof item.heatmapCustom==="boolean")&&(item.open==null||typeof item.open==="boolean")&&(!item.hidden||Array.isArray(item.hidden)&&item.hidden.length<=100&&item.hidden.every(label=>typeof label==="string"&&label.length<=400))&&(!item.columns||Array.isArray(item.columns)&&item.columns.length<=100&&item.columns.every(label=>typeof label==="string"&&label.length<=400))&&(item.alignments==null||bounded(item.alignments,100,(value,key)=>key.length<=400&&["auto","start","end","center"].includes(value)))&&(!item.filters||bounded(item.filters,100,value=>typeof value==="string"&&value.length<=2000))&&(!item.sort||object(item.sort)&&Number.isInteger(item.sort.column)&&item.sort.column>=-1&&item.sort.column<=100&&typeof item.sort.descending==="boolean")))throw new Error(ui("圖表或表格設定格式無效"));
  if(typeof p.tab!=="string"||p.tab.length>80||!Number.isInteger(p.page)||p.page<1||!Array.isArray(p.tabOrder)||p.tabOrder.length>100||!p.tabOrder.every(key=>typeof key==="string"&&key.length<=80)||!Number.isInteger(p.tableSchema||1)||(p.tableSchema||1)>10)throw new Error(ui("Tab 或頁碼設定格式無效"));
  if(p.diagnosticSource!=null&&!["errors","logs","model-api"].includes(p.diagnosticSource)||p.activitySource!=null&&!["git","skills","worktrees","checks"].includes(p.activitySource))throw new Error(ui("Tab 或頁碼設定格式無效"));
  if(p.mcpSource!=null&&(typeof p.mcpSource!=="string"||!/^[a-zA-Z0-9_.-]{1,80}$/.test(p.mcpSource)))throw new Error(ui("MCP 來源設定格式無效"));
  for(const [key,values]of [["toolSource",["tool-activity","mcp","skills","plugins"]],["dataSource",["web","files","sqlite"]],["projectSource",["project-list","git","worktrees","checks"]]])if(p[key]!=null&&!values.includes(p[key]))throw new Error(ui("Tab 或頁碼設定格式無效"));
  if(p.conversationSource!=null&&!["conversations","subagents","projects","archived","context","schedules","dots"].includes(p.conversationSource))throw new Error(ui("Tab 或頁碼設定格式無效"));
  if(p.highlightOrder!=null&&(!Array.isArray(p.highlightOrder)||p.highlightOrder.length>100||!p.highlightOrder.every(id=>typeof id==="string"&&id.length<=80))||p.subOrders!=null&&!bounded(p.subOrders,100,items=>Array.isArray(items)&&items.length<=100&&items.every(id=>typeof id==="string"&&id.length<=80)))throw new Error(ui("Tab 或頁碼設定格式無效"));
  if(p.sqlMasking!=null&&typeof p.sqlMasking!=="boolean")throw new Error(ui("SQL 遮蔽設定格式無效"));
  if(p.contentMasking!=null&&typeof p.contentMasking!=="boolean")throw new Error(ui("內容遮蔽設定格式無效"));p.contentMasking=typeof p.contentMasking==="boolean"?p.contentMasking:p.sqlMasking!==false;p.sqlMasking=p.contentMasking;
  const cardKey=value=>typeof value==="string"&&/^[a-zA-Z0-9_.:-]{1,100}$/.test(value),summaryKey=value=>Number.isInteger(value)&&value>=0&&value<32||typeof value==="string"&&(/^(?:[0-9]|[12][0-9]|3[01])$/.test(value)||/^custom-[a-f0-9-]{36}$/.test(value)),customCards=(items,limit)=>Array.isArray(items)&&items.length<=limit&&new Set(items.map(item=>item?.id)).size===items.length&&items.every(item=>object(item)&&/^custom-[a-f0-9-]{36}$/.test(item.id)&&typeof item.title==="string"&&item.title.length<=80&&validMetricSource(item.source));
  if(p.summaries!=null&&!bounded(p.summaries,100,(item,key)=>object(item)&&(item.count==null||Number.isInteger(item.count)&&item.count>=($(key)?.dataset.childSummary?0:1)&&item.count<=8)&&["order","hidden"].every(key=>item[key]==null||Array.isArray(item[key])&&item[key].length<=48&&new Set(item[key].map(String)).size===item[key].length&&item[key].every(summaryKey))&&(item.titles==null||bounded(item.titles,48,title=>typeof title==="string"&&title.length<=80))&&(item.sources==null||bounded(item.sources,48,value=>value===""||validMetricSource(value)))&&(item.custom==null||customCards(item.custom,16))))throw new Error(ui("摘要卡設定格式無效"));
  if(p.cardLayouts!=null&&!bounded(p.cardLayouts,100,(item,scope)=>cardKey(scope)&&object(item)&&(item.custom==null||customCards(item.custom,32))&&(item.groups==null||Array.isArray(item.groups)&&item.groups.length<=32&&new Set(item.groups.map(group=>group?.id)).size===item.groups.length&&item.groups.every(group=>object(group)&&cardKey(group.id)&&typeof group.title==="string"&&group.title.trim()&&group.title.length<=80&&(group.collapsed==null||typeof group.collapsed==="boolean")))&&(item.assignments==null||bounded(item.assignments,500,(value,key)=>cardKey(key)&&(value===""||item.groups?.some(group=>group.id===value))))&&["order","hidden"].every(key=>item[key]==null||Array.isArray(item[key])&&item[key].length<=500&&new Set(item[key]).size===item[key].length&&item[key].every(cardKey))))throw new Error(ui("卡片設定格式無效"));
  if(p.cardVisibility!=null&&!bounded(p.cardVisibility,500,item=>typeof item==="boolean"))throw new Error(ui("卡片顯示設定格式無效"));
  if(p.cardOrders!=null&&!bounded(p.cardOrders,100,items=>Array.isArray(items)&&items.length<=100&&items.every(id=>typeof id==="string"&&id.length<=80)))throw new Error(ui("Tab 或頁碼設定格式無效"));
  if(p.filterCollapsed!=null&&!bounded(p.filterCollapsed,500,item=>typeof item==="boolean"))throw new Error(ui("篩選設定格式無效"));
  if(p.sectionCollapsed!=null&&!bounded(p.sectionCollapsed,100,item=>typeof item==="boolean"))throw new Error(ui("設定檔格式或版本不支援"));
  if(p.chartDefaultsVersion!=null&&p.chartDefaultsVersion!==1)throw new Error(ui("設定檔格式或版本不支援"));
  if(p.overview!=null&&(!object(p.overview)||!["order","hidden"].every(key=>Array.isArray(p.overview[key])&&p.overview[key].length<=500&&p.overview[key].every(id=>typeof id==="string"&&id.length<=80))))throw new Error(ui("總覽圖表設定格式無效"));
  const backend=compatibleSettings(s,data.settings,data.mcp?.categories||{});backend.mcp_sources??={};backend.mcp_categories??={};backend.tool_descriptions??={};backend.mcp_descriptions??={};backend.mcp_tags??={};backend.replace_customizations=true;
  return {preferences:{...JSON.parse(JSON.stringify(p)),themeVersion:1},backend,recording:value.recording};
}
$("export-configuration").addEventListener("click",()=>{
  if(!data)return;const text=JSON.stringify(configuration(),null,2)+"\n";$("configuration-text").value=text;const url=URL.createObjectURL(new Blob([text],{type:"application/json"})),link=node("a");link.href=url;link.download="local-activity-monitor-settings-"+new Date().toISOString().slice(0,10)+".json";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);feedback("configuration-message",ui("設定檔已準備下載, 下方也可複製 JSON 內容"));
});
$("configuration-file").addEventListener("change",async()=>{
  const file=$("configuration-file").files[0];if(!file)return;
  if(file.size>2097152){feedback("configuration-message",ui("設定檔上限 2 MiB"),"error");return;}
  try{$("configuration-text").value=await file.text();feedback("configuration-message",ui("設定檔已讀取, 請預覽並確認匯入"));}catch{feedback("configuration-message",ui("設定檔無法讀取"),"error");}
});
$("import-configuration").addEventListener("click",()=>{
  try{const text=$("configuration-text").value;if(new TextEncoder().encode(text).length>2097152)throw new Error(ui("設定檔上限 2 MiB"));const imported=readConfiguration(JSON.parse(text)),p=imported.preferences;
    confirmChange("匯入設定?",ui("將套用外觀, 檢查開關, 顯示數量, 圖表, 表格與介面文字")+" · "+Object.keys(p.charts||{}).length+ui(" 個圖表 · ")+Object.keys(p.tables||{}).length+ui(" 個表格"),async()=>{
      const control=$("import-configuration");control.disabled=true;feedback("configuration-message",ui("正在匯入設定"),"pending");
      try{await post("/api/settings",imported.backend);const preferencesText=JSON.stringify(imported.preferences);localStorage.setItem(preferenceKey,preferencesText);feedback("configuration-message",ui("設定已匯入, 正在重新載入"));location.reload();}
      catch(error){feedback("configuration-message",error.message,"error");}finally{control.disabled=false;}
    },ui("確認匯入"));
  }catch(error){feedback("configuration-message",error instanceof SyntaxError?ui("設定內容不是有效的 JSON"):error.message,"error");}
});


const overviewGrid=document.querySelector(".overview-panels"),overviewPanels=new Map([...overviewGrid.children].map(panel=>{const chart=panel.querySelector(".chart,.bar-chart");panel.dataset.tabOrder=panel.dataset.cardKey||chart.id;panel.classList.add("tab-order-row");return [panel.dataset.tabOrder,panel];})),overviewPriority=["overview-account-card","overview-account-quota","overview-token-stack","model-chart","activity-chart","overview-tools-chart","source-chart","overview-web-chart","overview-file-chart","overview-sql-chart","overview-git-chart","overview-check-chart","overview-skill-chart","overview-dot-chart","overview-error-chart","overview-error-time-chart","overview-cpu-chart","overview-refresh-chart","overview-read-chart","environment-chart","trigger-chart","overview-source-column","overview-model-ring","overview-model-pie","overview-token-chart"],overviewDefault=[...new Set(overviewPriority.filter(id=>overviewPanels.has(id)).concat([...overviewPanels.keys()]))],overviewDefaultVisible=new Set(["overview-account-card","overview-account-quota","activity-chart","model-chart","overview-token-stack"]),priorOverviewDefaultHidden=overviewDefault.filter(id=>!overviewPriority.slice(0,16).includes(id)),overviewDefaultHidden=overviewDefault.filter(id=>!overviewDefaultVisible.has(id)||/排行/.test(overviewPanels.get(id).querySelector("h3").textContent)),overviewLabel=id=>ui(chartViews.get(id)?.title||overviewPanels.get(id)?.querySelector("h3")?.textContent||id);
const legacyOverviewPriority=["activity-chart","overview-billing","overview-quota-chart","overview-token-stack","overview-error-chart","source-chart","overview-tools-chart","model-chart","overview-file-chart","overview-git-chart","overview-check-chart","overview-skill-chart","overview-sql-chart","overview-cpu-chart","overview-refresh-chart","overview-read-chart","overview-web-chart","overview-dot-chart","environment-chart","trigger-chart","overview-error-time-chart","overview-source-column","overview-model-ring","overview-model-pie","overview-token-chart"],legacyOverviewDefault=legacyOverviewPriority.filter(id=>overviewPanels.has(id)),legacyOverviewHidden=legacyOverviewDefault.filter(id=>!legacyOverviewPriority.slice(0,12).includes(id)),sameOrder=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((id,index)=>id===b[index]);
if(sameOrder(preferences.overview?.order,legacyOverviewDefault))preferences.overview.order=overviewDefault;
if(sameOrder(preferences.overview?.hidden,priorOverviewDefaultHidden)||sameOrder(preferences.overview?.hidden,overviewDefault.filter(id=>!overviewPriority.slice(0,16).includes(id)||/(?:error|cpu|refresh|read|environment|trigger)/.test(id)))||sameOrder(preferences.overview?.hidden,legacyOverviewHidden)||sameOrder(preferences.overview?.hidden,overviewDefault.filter(id=>!["overview-account-card","overview-account-quota","activity-chart"].includes(id))))preferences.overview.hidden=overviewDefaultHidden;
let overviewOrder=[...new Set((Array.isArray(preferences.overview?.order)?preferences.overview.order:[]).filter(id=>overviewPanels.has(id)).concat(overviewDefault))],overviewHidden=new Set((Array.isArray(preferences.overview?.hidden)?preferences.overview.hidden:overviewDefaultHidden).concat(overviewDefault.filter(id=>id.endsWith("-statistics")&&!preferences.overview?.order?.includes(id))).filter(id=>overviewPanels.has(id)));
function overviewNeeds(owner){return !$("view-overview")?.hidden&&overviewOrder.some(id=>!overviewHidden.has(id)&&cardLibrary.get(id)?.owner===owner);}
function applyOverview(){const panels=overviewOrder.map(id=>{const panel=overviewPanels.get(id);panel.hidden=overviewHidden.has(id);return panel;});WorkbenchUI.reconcileChildren(overviewGrid,panels,{motion:false});preferences.overview={order:overviewOrder,hidden:[...overviewHidden]};arrangeOverview();applyCardLayout("overview");}
function moveOverview(id,target,after=false){if(id===target)return;const next=overviewOrder.filter(key=>key!==id),index=next.indexOf(target);if(index<0)return;next.splice(index+(after?1:0),0,id);overviewOrder=next;applyOverview();saveView();renderOverviewSettings();feedback("tab-settings-message",ui("總覽圖表順序已更新"));}

function cardOwner(element){return element?.closest("[data-card-owner]")?.dataset.cardOwner||element?.closest("#conversation-content,#projects-content,#subagents-content,#error-content,[id^='view-']")?.id||"view-overview";}
function cardOwnerLabel(owner){const names={"mcp-activity-summary":"活動摘要","conversation-content":"對話","projects-content":"專案","subagents-content":"子代理程式","error-content":"錯誤紀錄","view-logs":"來源 Log","view-git":"Git","view-checks":"驗證操作"};return ui(names[owner]||$("tab-"+owner.replace(/^view-/,""))?.textContent||owner);}
function setupOverviewCopies(){
  const meterId="overview-copy-device-usage",meter=node("section",null,"panel"),body=node("div"),head=node("div",null,"panel-head device-usage-head"),updated=node("span",null,"card-updated");body.id=meterId;updated.id=meterId+"-updated";head.append(node("h3",ui("LAM 服務狀態")),updated);meter.dataset.tabOrder=meterId;meter.classList.add("tab-order-row");meter.append(head,body);overviewGrid.append(meter);overviewPanels.set(meterId,meter);overviewDefault.push(meterId);overviewDefaultHidden.push(meterId);overviewOrder.push(meterId);if(!preferences.overview?.order?.includes(meterId)||preferences.overview?.hidden?.includes(meterId))overviewHidden.add(meterId);cardLibrary.set(meterId,{id:meterId,baseId:meterId,owner:"view-monitor",title:"LAM 服務狀態",kind:"使用量",types:[],meter:true});

  for(const [sourceId,source]of [...cardLibrary]){
    if(source.owner==="view-overview"||source.chartId||source.meter)continue;
    const id="overview-copy-"+sourceId,panel=node("section",null,"panel"),heading=node("h3",ui(source.title)),graph=source.trend?svgNode("svg",{viewBox:"0 0 740 240",role:"img","aria-label":ui(source.title),class:"chart"}):node("div",null,"bar-chart");graph.id=id;panel.dataset.tabOrder=id;panel.classList.add("tab-order-row");panel.append(heading,graph);if(source.trend){const note=node("p",null,"muted");note.id=id+"-note";panel.append(note);}overviewGrid.append(panel);overviewPanels.set(id,panel);overviewDefault.push(id);overviewOrder.push(id);overviewCopies.set(id,sourceId);
    const visible=["conversation-content","error-content","view-usage"].includes(source.owner)&&source.kind!=="排行";if(!visible)overviewDefaultHidden.push(id);if(preferences.overview?.hidden?.includes(id)||!preferences.overview?.order?.includes(id)&&!visible)overviewHidden.add(id);
    chartControls(id,source.trend,source.series,sourceId);
  }
}
function renderOverviewCopies(){
  const meter=$("overview-copy-device-usage"),m=data.monitor||{};$("overview-copy-device-usage-updated").hidden=true;setMetadata(meter,monitorServiceRows(m));

  for(const [id,sourceId]of overviewCopies){if(overviewHidden.has(id)&&(!overviewPanels.has(id+"-statistics")||overviewHidden.has(id+"-statistics")))continue;const source=chartViews.get(sourceId),note=id+"-note";if(source?.historyRecipe){source.historyRecipe.render(id,note,...source.historyRecipe.args);continue;}const recipe=source?.renderData;if(!recipe)continue;const args=recipe.args;
    if(recipe.kind==="rank")renderRankingCard(id,...args);else if(recipe.kind==="bars")bars(id,...args);else if(recipe.kind==="timeline")timeline(id,note,...args);else if(recipe.kind==="category")categoryTimeline(id,note,...args);else if(recipe.kind==="threads")activeThreadsTimeline(id,note,...args);
  }
}
function cardSettingRow(id,label,checked,change){
  const row=node("tr",null,"card-library-row wb-settings-row"),field=node("div",null,"card-library-field"),copy=node("div",null,"card-library-copy"),check=node("input"),caption=node("span",ui(label),"card-library-title");check.type="checkbox";check.checked=checked;check.setAttribute("aria-label",ui(label));check.addEventListener("change",()=>change(check.checked));copy.append(caption);field.append(check,copy);settingCell(row,field);const card=cardLibrary.get(id);const settingsCell=settingCell(row,node("span"));if(card){const tags=node("div",null,"card-library-meta");tags.append(node("span",ui(card.kind),"tag card-kind-tag"),...card.types.map(([,label])=>node("span",ui(label),"tag card-type-tag")));copy.append(tags);if(!card.meter){const gear=button("⚙",()=>openChartSettings(card.chartId||id),"chart-setting-button card-library-settings");gear.setAttribute("aria-label",ui(label)+" · "+ui("圖表設定"));bindHelp(gear,ui("圖表設定"));settingsCell.replaceChildren(gear);}}return row;
}

function renderOverviewSettings(){renderCardLibrary($("overview-layout-rows"),overviewOrder.map(id=>({id,panel:overviewPanels.get(id),label:overviewLabel(id),checked:!overviewHidden.has(id),change:shown=>{if(shown)overviewHidden.delete(id);else overviewHidden.add(id);applyOverview();if(data){renderCharts();if(overviewNeeds("view-logs")&&!logBusy)loadLogs();if(overviewNeeds("view-files")&&!fileSnapshots.has(activeSourceWindow())&&!fileSnapshotRequests.has(activeSourceWindow())&&!fileSummaryBusy)loadFileSizes();}saveView();feedback("tab-settings-message",ui("總覽圖表顯示已更新"));}})));renderSummarySettings($("view-overview"));}

function setupOverview(){const heading=$("overview-highlights").previousElementSibling,gear=button("⚙",()=>openTabSettings("highlights"),"chart-setting-button");gear.setAttribute("aria-label",ui("活動摘要設定"));heading.classList.add("panel-head");heading.append(gear);for(const heading of document.querySelectorAll(".overview-group-title")){heading.tabIndex=0;bindHelp(heading,ui(heading.textContent==="活動圖表"?"依來源範圍呈現活動趨勢與分布, 各圖表可個別設定":"彙整目前載入的活動數量, 點選卡片可查看相關紀錄"));}for(const [id,panel]of overviewPanels){const heading=panel.querySelector("h3");heading.tabIndex=0;heading.classList.add("direct-drag");heading.setAttribute("aria-label",overviewLabel(id));bindHelp(heading,ui("查看活動隨時間的變化或不同類型的分布"));dragTab(heading,id,{root:overviewGrid,order:()=>overviewOrder.filter(key=>!overviewHidden.has(key)),label:overviewLabel,move:moveOverview});}applyOverview();}
$("overview-layout-reset").addEventListener("click",()=>{if(currentTabSettings==="highlights"){delete preferences.cardLayouts?.highlights;delete preferences.highlightOrder;renderHighlights();renderHighlightSettings();saveView();return;}if(currentTabSettings!=="overview"){confirmChange("還原卡片顯示?","此分頁的卡片將回到預設顯示",()=>{delete preferences.cardLayouts?.[currentTabSettings];applyCardLayout(currentTabSettings);for(const {key}of contentCards(tabScope(currentTabSettings)))delete preferences.cardVisibility?.[key];for(const {root}of summaryLibrary.values())if((pageParent(currentTabSettings)===currentTabSettings?$("view-"+currentTabSettings):tabScope(currentTabSettings)).contains(root))delete preferences.summaries?.[root.id];redrawSummaries();applyContentVisibility();renderContentSettings(currentTabSettings);if(data)renderCharts();saveView();feedback("tab-settings-message",ui("卡片顯示已更新"));});return;}confirmChange("還原總覽圖表?","圖表的顯示項目與順序將回到預設",()=>{delete preferences.cardLayouts?.overview;applyCardLayout("overview");overviewOrder=[...overviewDefault];overviewHidden=new Set(overviewDefaultHidden);delete preferences.summaries?.["overview-cards"];redrawSummaries();applyOverview();if(data)renderCharts();saveView();renderOverviewSettings();});});

const defaultTabOrder=[...document.querySelectorAll("[data-tab]")].map(tab=>tab.dataset.tab);
if(Array.isArray(preferences.tabOrder))preferences.tabOrder=preferences.tabOrder.join(",")==="overview,usage,codex,errors,tools,mcp,web,files,sqlite,skills,workflow,monitor"?[...defaultTabOrder]:[...new Set(preferences.tabOrder.map(pageParent))];
let tabOrder=[...new Set((Array.isArray(preferences.tabOrder)?preferences.tabOrder:[]).filter(id=>defaultTabOrder.includes(id)).concat(defaultTabOrder))];
function applyTabOrder(){const nav=document.querySelector(".tabs");for(const id of tabOrder)nav.append($("tab-"+id));}
function moveTab(id,target,after=false){
  if(id===target)return;const next=tabOrder.filter(key=>key!==id),index=next.indexOf(target);if(index<0)return;next.splice(index+(after?1:0),0,id);tabOrder=next;preferences.tabOrder=tabOrder;applyTabOrder();saveView();feedback("settings-message",ui("Tab 順序已更新"));
}
function dragTab(handle,id,config){
  if(!config.settings&&(handle.closest("dialog")||config.root.closest("dialog")))return;
  if(!config.settings)bindDragHelp(handle,config.horizontal?"拖曳調整順序, 或用 Alt + 方向鍵移動":"拖曳調整順序, 或用方向鍵上下移動");
  let drag=null,blockClick=false,ghost=null,stopScroll=()=>{};const abort=new AbortController(),listen=(type,action,capture=false)=>handle.addEventListener(type,action,{signal:abort.signal,capture});

  const clear=()=>{for(const row of config.root.querySelectorAll(".tab-order-row"))row.classList.remove("dragging","drop-before","drop-after");};
  const stop=()=>{stopScroll();ghost?.remove();ghost=null;};
  const cancel=()=>{const pointer=drag?.pointer;drag=null;blockClick=false;clear();stop();if(pointer!=null&&handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer);};
  const dialog=handle.closest("dialog");dialog?.addEventListener("close",cancel,{signal:abort.signal});window.addEventListener("blur",cancel,{signal:abort.signal});const handles=dragTab.handles??=new Set();handles.add(handle);if(!dragTab.pruning){dragTab.pruning=true;queueMicrotask(()=>{dragTab.pruning=false;for(const old of handles)if(!old.isConnected){payloadViews.get(old)?.destroy();payloadViews.delete(old);handles.delete(old);delete old.dataset.dragWired;delete old.dataset.cardDragWired;}});}payloadViews.set(handle,{destroy:()=>{cancel();abort.abort();}});
  listen("keydown",event=>{if(event.key!=="Escape")return;if(drag||config.root.dataset.movePicked){event.preventDefault();event.stopPropagation();drag=null;delete config.root.dataset.movePicked;for(const row of config.root.querySelectorAll(".move-picked"))row.classList.remove("move-picked");clear();stop();}});
  function move(event){
    if(!drag||drag.pointer!==event.pointerId)return;if(!(config.settings||dragAllowed(handle))){drag=null;clear();stop();return;}drag.event=event;if(!drag.moved&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;
    if(!drag.moved){drag.moved=true;ghost=createDragPreview(handle.closest(".tab-order-row"));stopScroll=edgeScroll(config.horizontal?config.root:handle.closest(".settings-content")||document.scrollingElement,()=>drag?.event,!!config.horizontal,()=>move(drag.event));}
    event.preventDefault();clear();handle.closest(".tab-order-row").classList.add("dragging");let row=document.elementFromPoint(event.clientX,event.clientY)?.closest(".tab-order-row");const allowed=config.order();while(row&&!allowed.includes(row.dataset.tabOrder))row=row.parentElement?.closest(".tab-order-row");drag.target=row&&config.root.contains(row)&&row.dataset.tabOrder!==id?row.dataset.tabOrder:null;
    if(drag.target){const rect=row.getBoundingClientRect();drag.after=config.grid&&Math.abs(event.clientY-rect.top-rect.height/2)<rect.height*.25?event.clientX>rect.left+rect.width/2:config.horizontal?event.clientX>rect.left+rect.width/2:event.clientY>rect.top+rect.height/2;row.classList.add(drag.after?"drop-after":"drop-before");}
    positionDragPreview(ghost,event);
  }
  listen("pointerdown",event=>{if(!(config.settings||dragAllowed(handle))||event.button!==0)return;const control=event.target.closest("button,a,input,select,textarea,[role=button]");if(control&&control!==handle)return;drag={pointer:event.pointerId,x:event.clientX,y:event.clientY,target:null,after:false,moved:false};handle.setPointerCapture(event.pointerId);handle.focus();});
  listen("pointermove",move);
  listen("pointerup",event=>{if(!drag||drag.pointer!==event.pointerId)return;const current=drag;drag=null;clear();stop();blockClick=current.moved;if((config.settings||dragAllowed(handle))&&current.moved&&current.target)config.move(id,current.target,current.after);});
  for(const event of ["pointercancel","lostpointercapture"])listen(event,()=>{drag=null;clear();stop();});
  listen("click",event=>{if(blockClick){event.preventDefault();event.stopPropagation();blockClick=false;}},true);
  listen("keydown",event=>{if(!(config.settings||dragAllowed(handle))||event.target!==handle||config.horizontal&&!event.altKey||!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;event.preventDefault();const visible=config.order(),index=visible.indexOf(id),target=event.key==="Home"?visible[0]:event.key==="End"?visible.at(-1):visible[index+(["ArrowUp","ArrowLeft"].includes(event.key)?-1:1)];if(target){config.move(id,target,["ArrowDown","ArrowRight","End"].includes(event.key));const row=config.root.querySelector('[data-tab-order="'+CSS.escape(id)+'"]');if(!row)return;(row.tagName==="BUTTON"?row:row.querySelector("h3")||row).focus();}});
}

$("layout-drag-toggle").addEventListener("change",()=>{dragEnabled=$("layout-drag-toggle").checked;document.documentElement.dataset.layoutEdit=String(dragEnabled);hideHelp();hideChartTip();});document.documentElement.dataset.layoutEdit="false";
async function resetFrontendSettings(settings){
  version++;presentation={...presentationDefaults};preferences={copy:{},settings,tableSchema:10,contentMasking:true,sqlMasking:true,presentation};notices?.destroy();notices=null;inputNavigation?.destroy();inputNavigation=null;setupPresentationSettings($("presentation-settings").parentElement);preferencesApplied=true;contentMaskVersion++;if($("content-masking"))$("content-masking").checked=true;if($("sql-masking"))$("sql-masking").checked=true;invalidateContentDetails();
  data={...data,settings};locale="zh-TW";appearance={mode:"auto",theme:"sand",accent:"theme",accentColor:"#66c0f4",font:15,fontFamily:"",codeFont:null,codeFontFamily:"",reduceMotion:false};display={...displayDefaults,options:[...displayDefaults.options]};
  sourceWindows.global="24h";sourceWindows.tabs={};preferences.sourceWindows=sourceWindows;
  for(const key of Object.keys(tableStates))delete tableStates[key];
  for(const [id,view]of chartViews){Object.assign(view.settings,view.defaults);for(const [key,field]of Object.entries(view.fields))if(Object.hasOwn(view.settings,key))field.value=view.settings[key];view.updateType();}
  for(const id of overviewCopies.keys())for(const key of [id,id+"-statistics"]){overviewPanels.get(key)?.remove();overviewPanels.delete(key);chartViews.get(key)?.controls.remove();chartViews.delete(key);cardLibrary.delete(key);for(const list of [overviewDefault,overviewDefaultHidden]){const index=list.indexOf(key);if(index>=0)list.splice(index,1);}}
  overviewCopies.clear();overviewOrder=[...overviewDefault];overviewHidden=new Set(overviewDefaultHidden);tabOrder=[...defaultTabOrder];
  for(const [root,items]of defaultElementOrders)if(root.isConnected)for(const item of items)if(item.parentNode===root)root.append(item);
  for(const id of viewInputs){const input=$(id);input.value=defaultInputValues[id];if(input instanceof HTMLSelectElement&&!input.value)input.selectedIndex=0;}
  pendingStatus=pendingFileProject=pendingFileTool=pendingProject=pendingGit=pendingReasoning=pendingModel=null;page=mcpPage=docsPage=1;lazyLimit=50;
  dragEnabled=false;$("layout-drag-toggle").checked=false;document.documentElement.dataset.layoutEdit="false";
  docDrafts.clear();applyTabOrder();applyOverview();redrawSummaries();applyLanguage();applyContentVisibility();syncSourceWindow();saveView();
  if($("settings-dialog").open)openSettings();await refresh();feedback("configuration-message",ui("設定已還原預設"));
}
$("reset-all-configuration").addEventListener("click",()=>confirmChange("全部設定還原預設?","外觀, 語言, 顯示數量, 排序, 圖表, 表格, 介面文字與檢查設定都會還原",async()=>{const control=$("reset-all-configuration");control.disabled=true;try{const defaults=data.default_settings;if(!defaults)throw new Error(ui("無法取得預設設定, 請重新啟動程式"));const settings=await post("/api/settings",{...defaults,replace_customizations:true});await resetFrontendSettings(settings);}catch(error){feedback("configuration-message",error.message,"error");}finally{control.disabled=false;}},ui("確認還原")));

$("observation-settings").addEventListener("click",openSettings);
$("language-select").addEventListener("change",()=>{if(!["zh-TW","en","ja"].includes($("language-select").value))return;locale=$("language-select").value;applyLanguage();saveView();if($("settings-dialog").open)openSettings();feedback("settings-message",ui("語言已切換"));});
$("settings-close").addEventListener("click",()=>$("settings-dialog").close());
$("dark-toggle").addEventListener("click",()=>{appearance.mode=document.documentElement.dataset.mode==="dark"?"light":"dark";applyAppearance();saveView();});
for(const el of document.querySelectorAll("#mode-options [data-mode]"))el.addEventListener("click",()=>{appearance.mode=el.dataset.mode;applyAppearance();saveView();});
for(const [id,key]of [["theme-select","theme"],["accent-select","accent"]])$(id).addEventListener("change",()=>{appearance[key]=$(id).value;applyAppearance();saveView();feedback("settings-message",ui("外觀已更新"));});
$("font-size").addEventListener("change",()=>{appearance.font=Number($("font-size").value);applyAppearance();saveView();feedback("settings-message",ui("字體大小已套用: ")+appearance.font+" px");});
function saveCustomAppearance(event){
  const accent=$("accent-hex").value.trim().toLowerCase(),fontFamily=$("font-family").value.trim(),codeFontFamily=$("code-font-family").value.trim();
  try{if(!accent)throw new Error();WorkbenchUI.validateSettings({version:1,appearance:{accent,fontFamily}});WorkbenchUI.validateSettings({version:1,appearance:{fontFamily:codeFontFamily}});}catch{feedback("settings-message",ui("自訂強調色或字型格式無效"),"error");return;}
  if(!event||event.target.id.startsWith("accent-")){appearance.accentColor=accent;appearance.accent="custom";}
  appearance.fontFamily=fontFamily;appearance.codeFontFamily=codeFontFamily;applyAppearance();saveView();feedback("settings-message",ui("外觀已更新"));
}
$("accent-color").addEventListener("change",event=>{$("accent-hex").value=$("accent-color").value;saveCustomAppearance(event);});
for(const id of ["accent-hex","font-family","code-font-family"])$(id).addEventListener("change",saveCustomAppearance);
$("code-font-size").addEventListener("change",()=>{appearance.codeFont=$("code-font-size").value===""?null:Number($("code-font-size").value);applyAppearance();saveView();feedback("settings-message",ui("外觀已更新"));});
$("reduce-motion").addEventListener("change",()=>{appearance.reduceMotion=$("reduce-motion").checked;applyAppearance();saveView();feedback("settings-message",ui("外觀已更新"));});
systemDark.addEventListener("change",applyAppearance);
$("detail-close").addEventListener("click",()=>$("detail-dialog").close());
$("detail-dialog").addEventListener("close",()=>{if($("detail-dialog").open)return;cancelDetailRequests(detail);clearSkillTree();detail=null;detailHistory.length=0;const nav=$("detail-content").previousElementSibling;if(nav?.classList.contains("modal-tabs"))nav.remove();clearPayloadObservers($("detail-content"));for(const body of $("detail-content").querySelectorAll("tbody"))WorkbenchUI.cancelChildMotion?.(body);$("detail-content").replaceChildren();$("detail-content").scrollTop=$("detail-content").scrollLeft=0;for(const [key,view]of tableViews)if(key.startsWith("detail:")){view.virtualScroll?.destroy({restore:false});virtualTableRows.delete(view.body);view.disclosure?.destroy();view.updateGuard?.destroy();tableViews.delete(key);}updateDetailBack();});
$("detail-back").addEventListener("click",async()=>{const previous=detailHistory.pop();if(!previous)return;if(previous.view.kind==="jev")await openJev(previous.view.call,previous.view.thread,false,previous.scroll);else{openDetail(previous.view,false);$("detail-content").scrollTop=previous.scroll;}updateDetailBack();});
for(const dialog of document.querySelectorAll("dialog"))dialog.addEventListener("click",event=>{if(event.target!==dialog)return;const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();});
for(const tab of document.querySelectorAll("[data-tab]")){
  tab.classList.add("tab-order-row");tab.dataset.tabOrder=tab.dataset.tab;dragTab(tab,tab.dataset.tab,{root:document.querySelector(".tabs"),order:()=>tabOrder.filter(key=>!$("tab-"+key).hidden),label:key=>$("tab-"+key).textContent,move:moveTab,horizontal:true});
  tab.addEventListener("click",()=>switchTab(tab.dataset.tab));
  tab.addEventListener("keydown",event=>{if(event.altKey)return;if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;event.preventDefault();const tabs=[...document.querySelectorAll("[data-tab]")].filter(t=>!t.hidden),index=tabs.indexOf(tab),next=event.key==="Home"?0:event.key==="End"?tabs.length-1:(index+(event.key==="ArrowRight"?1:tabs.length-1))%tabs.length;switchTab(tabs[next].dataset.tab);tabs[next].focus();});
}
for(const id of ["filter-type","filter-environment","filter-project","filter-trigger","filter-status","filter-reasoning","filter-model","page-size"])$(id).addEventListener("change",()=>{page=1;lazyLimit=50;if(data){renderCodex();attachTables();}saveView();});
$("thread-search").addEventListener("input",()=>{page=1;lazyLimit=50;if(data){renderCodex();attachTables();}saveView();});
$("filter-git").addEventListener("change",()=>{if(data){renderGit();renderCharts();attachTables();}saveView();});
for(const id of ["filter-file-operation","filter-file-method","filter-file-project","filter-file-tool"])$(id).addEventListener("change",()=>{if(data){renderFiles();renderCharts();attachTables();}saveView();});
$("file-search").addEventListener("input",()=>{if(data){renderFiles();renderCharts();attachTables();}saveView();});
for(const id of ["filter-mcp-category","filter-mcp-server","filter-mcp-result"])$(id).addEventListener("change",()=>{mcpPage=1;if(id==="filter-mcp-server"){mcpSource=$(id).value;preferences.mcpSource=mcpSource;}if(data){renderMcp();renderCharts();}attachTables();saveView();});
for(const [id,change]of [["mcp-first",-Number.MAX_SAFE_INTEGER],["mcp-prev",-1],["mcp-next",1],["mcp-last",Number.MAX_SAFE_INTEGER]])$(id).addEventListener("click",()=>{const previousPage=mcpPage;mcpPage+=change;renderMcp(previousPage);});
function loadMore(){if(!data||$("load-more").hidden)return;lazyLimit+=50;renderCodex();}
$("load-more").addEventListener("click",loadMore);
const lazyObserver=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))loadMore();},{rootMargin:"150px"});lazyObserver.observe($("load-more"));
pageInput($("page-number"),()=>{const previousPage=page;page=Number($("page-number").value);if(data){renderCodex(previousPage);attachTables();}saveView();});
for(const [id,action]of [["page-first",()=>1],["page-prev",()=>page-1],["page-next",()=>page+1],["page-last",()=>pageCount]])$(id).addEventListener("click",()=>{const previousPage=page;page=action();renderCodex(previousPage);saveView();});

for(const id of viewInputs){const value=preferences.inputs?.[id],input=$(id);if(typeof value==="string"&&!['filter-project','filter-git'].includes(id)&&(input.tagName!=="SELECT"||[...input.options].some(option=>option.value===value)))input.value=value;}
page=Number.isInteger(preferences.page)?preferences.page:1;
if(preferences.tab==="jev")preferences.tab="mcp";if(preferences.tab==="logs")preferences.tab="errors";if(["git","worktrees","checks"].includes(preferences.tab))preferences.tab="workflow";
dragSubTabs($("diagnostic-tabs"),"diagnostics",tab=>tab.id);
bindSubPages("errors","diagnostic-tabs",diagnosticPages,diagnosticSource);bindSubPages("projects","activity-tabs",activityPages,["git","worktrees","checks","workflow"].includes(preferences.tab)?activitySource:projectSource);bindSubPages("tools","tools-tabs",toolPages,toolSource);bindSubPages("data","data-tabs",dataPages,dataSource);
switchTab(preferences.tab||"overview");
discoverCopy();applyCopy();applyTabOrder();groupSettings();setupLogHistory();setupSourceWindowSettings();setupTabDescriptions();groupTabSettings();setupCollapsibleSections();fillDisplayOptions($("page-size"),preferences.inputs?.["page-size"]||display.table);
chartControls("tool-duration-distribution");
for(const id of ["activity-chart","git-time-chart","web-time-chart","file-time-chart","monitor-refresh-chart","monitor-cpu-chart","monitor-read-chart","sqlite-retained-chart","web-retained-chart","mcp-retained-chart","error-time-chart","skill-time-chart","tool-time-chart","check-time-chart","mcp-time-chart","sqlite-time-chart","tool-duration-chart","skill-thread-chart","git-thread-chart","check-thread-chart","log-time-chart","conversation-time-chart"])chartControls(id,true,id==="monitor-read-chart");
for(const id of ["top-tools","source-chart","model-chart","environment-chart","trigger-chart","mcp-action-chart","mcp-source-chart","git-chart","skill-chart","check-chart","file-operation-chart","error-source-chart","web-url-rank","web-site-rank","file-count-rank","folder-count-rank","file-read-count-rank","file-write-count-rank","file-read-rank","file-write-rank","file-size-rank"])chartControls(id);
for(const id of ["tool-breakdown-chart","skill-breakdown-chart","check-breakdown-chart","file-breakdown-chart","mcp-breakdown-chart","git-breakdown-chart","sqlite-breakdown-chart","web-url-time-chart","web-site-time-chart","file-path-time-chart","file-folder-time-chart","error-category-chart","error-level-chart","log-level-chart"])chartControls(id,true,true);
chartControls("conversation-model-chart");chartControls("conversation-environment-chart");chartControls("log-source-chart");chartControls("sqlite-operation-chart");chartControls("usage-model-chart");for(const id of ["overview-tools-chart","overview-token-chart","overview-error-chart","overview-file-chart","overview-sql-chart","overview-source-column","overview-model-ring","overview-model-pie","overview-token-stack"])chartControls(id);chartControls("overview-cpu-chart",true);for(const id of ["overview-git-chart","overview-skill-chart","overview-check-chart" ,"overview-dot-chart"])chartControls(id);for(const id of ["overview-web-chart","overview-error-time-chart","overview-refresh-chart","overview-read-chart"])chartControls(id,true);setupOverviewCopies();setupOverview();
pageInput($("mcp-page-number"),()=>{const previousPage=mcpPage;mcpPage=Number($("mcp-page-number").value);renderMcp(previousPage);});
pageInput($("docs-page-number"),()=>{const previousPage=docsPage;docsPage=Number($("docs-page-number").value);renderToolDocs(previousPage);});
addTabSettings();
applyAppearance();applyActionIcons();setSnapshotState("loading");loadLocales().then(()=>{applyLanguage();refresh();});
addEventListener("pageshow",event=>{if(event.persisted){arrangeOverview();arrangeContentPanels();}});
let chartResizeTimer;addEventListener("resize",()=>{clearTimeout(chartResizeTimer);chartResizeTimer=setTimeout(()=>{document.querySelectorAll(".purpose-editor textarea").forEach(fitPurposeEditor);if(data)renderCharts();},150);});

for(const [id,value]of [["mcp-activity-tab","activity"],["mcp-files-tab","files"]]){$(id).addEventListener("click",()=>selectMcpSection(value));$(id).addEventListener("keydown",event=>{if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;event.preventDefault();const next=event.key==="Home"?"mcp-activity-tab":event.key==="End"?"mcp-files-tab":id==="mcp-files-tab"?"mcp-activity-tab":"mcp-files-tab";$(next).click();$(next).focus();});}
$("mcp-files-reload").addEventListener("click",()=>{const selected=mcpFileLists.get(mcpSource);if(selected&&!selected.mcpFilesLoading){selected.mcpFiles=null;selected.mcpFilesError=null;loadMcpFiles(selected);renderMcp();}});

async function loadToolContent(selected){
  selected.toolRequest?.abort();const control=new AbortController(),modeVersion=contentMaskVersion;selected.toolRequest=control;selected.toolLoading=true;
  try{const event=selected.event,result=await lazyContent("/api/codex/tool",{thread_id:event.thread_id,call_id:event.call_id},{signal:control.signal});if(control.signal.aborted||selected.toolRequest!==control||modeVersion!==contentMaskVersion)return;selected.toolContent=result;selected.toolLoaded=true;}
  catch{if(!control.signal.aborted&&selected.toolRequest===control&&modeVersion===contentMaskVersion)selected.toolError=ui("工具執行內容無法讀取");}
  finally{if(selected.toolRequest===control){selected.toolLoading=false;if(detail===selected&&!control.signal.aborted)renderDetail();}}
}

$("global-table-heatmap").checked=!!display.heatmap;
$("global-table-heatmap").addEventListener("change",()=>{setGlobalHeatmap($("global-table-heatmap").checked);persistTables();feedback("display-message",ui("數值熱度已更新"));});

async function loadFileSizes(){if(fileSummaryBusy)return;const selected=activeSourceWindow();fileSnapshotRequests.add(selected);fileSnapshotAttempts.set(selected,Date.now());fileSummaryBusy=true;$("load-file-sizes").disabled=true;const panel=$("file-size-rows").closest(".panel");setPanelDataState(panel,fileSnapshots.has(selected)?"refreshing":"loading");try{const response=await request("/api/codex/file-summary?"+new URLSearchParams({window:selected}),{cache:"no-store"});if(!response.ok)throw new Error();fileSnapshots.set(selected,response.data);renderFiles();renderCharts();attachTables();setPanelDataState(panel,"ready");}catch{setPanelDataState(panel,"error",ui("無法讀取檔案資訊"));}finally{fileSummaryBusy=false;$("load-file-sizes").disabled=false;}}
$("load-file-sizes").addEventListener("click",loadFileSizes);
