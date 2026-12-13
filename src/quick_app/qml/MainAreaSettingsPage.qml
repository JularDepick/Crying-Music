import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Basic
import QtQuick.Dialogs

import AppHelper 1.0

import "./"

/* 设置页: 顶部按分类 tab 分成播放与下载, 歌词与缓存, 桌面歌词, 按键绑定, 关于与许可五组子页;
 * 每个子页的正文放在可滚动区域里, 窗口变矮时由右侧细滚动条与滚轮承接;
 * 偏好都写成界面状态, 重启后保持; 换挡统一用 CustomChoose, 开关统一用 CustomSwitch */
MainAreaFatherPage {
    id: mainArea_SettingsPage;
    visible: false;
    /* 当前分类: play 为播放与下载, cache 为歌词与缓存, desktopLyrics 为桌面歌词,
     * keys 为按键绑定, about 为关于与许可; 打开设置页时恢复上次停留的分类 */
    property string tabId: GlobalFileStorage.settingsTab();
    /* 分类候选 */
    property var tabOptions: [
        {"id":"play","label":"播放与下载"},
        {"id":"cache","label":"歌词与缓存"},
        {"id":"desktopLyrics","label":"桌面歌词"},
        {"id":"keys","label":"按键绑定"},
        {"id":"about","label":"关于与许可"}
    ];
    /* 宿主窗口: 桌面歌词分类要调用窗口的锁定, 复位位置与开关动作 */
    property var theWindow: null;
    /* 缓存统计的刷新序号: 进页与每次清理后自增, 统计文本的绑定读它才会重算 */
    property int cacheStatsRev: 0;
    function refreshCacheStats() {
        cacheStatsRev=cacheStatsRev+1;
    }
    function coverCacheText() {
        var s=Server.coverCacheStats();
        return "已缓存 "+s["cached"]+" 首, 清单共 "+s["total"]+" 首";
    }
    function lyricsCacheText() {
        var s=Server.lyricsCacheStats();
        return "已缓存 "+s["cached"]+" 首, 清单共 "+s["total"]+" 首";
    }
    function audioCacheText() {
        var s=Server.audioCacheStats();
        var mb=Math.round(Number(s["bytes"])/1048576*10)/10;
        return "已缓存 "+s["cached"]+" 份, 占用 "+mb+" MB, 上限 "+Math.round(Number(s["cap"])/1048576)+" MB";
    }
    /* 悬浮歌词字号倍率候选: 值即倍率, 文案带折算后的像素数, 便于直接判断大小 */
    /* 候选文案里带折算像素, 必须在歌词页字号变化时重算, 否则会与下方提示对不上 */
    property var desktopLyricsScaleOptions: {
        var base=GlobalFileStorage.lyricsFontSize();
        return buildDesktopLyricsScaleOptions(base);
    }
    function buildDesktopLyricsScaleOptions(basePx) {
        var baseSeed=Number(basePx);
        var res=[];
        var opts=Define.desktopLyricsFontScaleOptions;
        var base=(isFinite(baseSeed) && baseSeed>0? baseSeed:GlobalFileStorage.lyricsFontSize());
        for(var i=0;i<opts.length;i++) {
            var scale=Number(opts[i]);
            res.push({"label":String(scale)+" 倍 / "+Math.round(base*scale)+" 像素","value":scale});
        }
        return res;
    }
    /* 悬浮歌词底色不透明度候选: 值即百分比 */
    property var desktopLyricsBgOptions: buildDesktopLyricsBgOptions();
    function buildDesktopLyricsBgOptions() {
        var res=[];
        var opts=Define.desktopLyricsBgPercentOptions;
        for(var i=0;i<opts.length;i++) {
            var p=Number(opts[i]);
            res.push({"label":(p===0? "全透明":String(p)+"%"),"value":p});
        }
        return res;
    }
    /* 悬浮歌词行数候选: 值即行数 */
    property var desktopLyricsLineOptions: buildDesktopLyricsLineOptions();
    function buildDesktopLyricsLineOptions() {
        var res=[];
        var opts=Define.desktopLyricsLineOptions;
        for(var i=0;i<opts.length;i++) {
            var n=Number(opts[i]);
            res.push({"label":(n===2? "双行":"单行"),"value":n});
        }
        return res;
    }
    /* 封面缓存生命周期候选: 值即天数, 档位来自设计常量 */
    property var ttlOptions: buildTtlOptions();
    function buildTtlOptions() {
        var src=Define.coverCacheTtlDayOptions;
        var res=[];
        for(var i=0;i<src.length;i++) {
            res.push({"label":String(src[i])+" 天","value":src[i]});
        }
        return res;
    }
    /* 音频缓存上限候选: 值即 MB, 档位来自设计常量 */
    property var audioCapOptions: buildAudioCapOptions();
    /* 字体候选: 首项是跟随系统, 其余取 Qt 向系统枚举到的字体族 */
    property var fontOptions: buildFontOptions();
    function buildFontOptions() {
        var res=[{"label":"跟随系统","value":""}];
        var fams=Qt.fontFamilies();
        for(var i=0;i<fams.length;i++) {
            res.push({"label":String(fams[i]),"value":String(fams[i])});
        }
        return res;
    }
    function buildAudioCapOptions() {
        var src=Define.audioCacheCapMbOptions;
        var res=[];
        for(var i=0;i<src.length;i++) {
            var mb=src[i];
            var text=(mb>=1024? String(mb/1024)+" GB":String(mb)+" MB");
            res.push({"label":text,"value":mb});
        }
        return res;
    }
    /* 播放策略候选 */
    property var playOptions: [
        {"label":"不下载","value":Define.playStrategyNoDownload},
        {"label":"边播放边下载","value":Define.playStrategyDownloadWhilePlaying}
    ];
    /* 下载文件命名候选: 值就是落盘的命名模板; 换挡只影响之后下载的文件, 已有的文件不改名 */
    property var nameOptions: [
        {"label":"歌名-歌手","value":Define.downloadNameTemplates[0]},
        {"label":"歌手-歌名","value":Define.downloadNameTemplates[1]}
    ];
    /* 关于与许可的许可文本区固定高度与内边距走设计常量 Define.licenseTextAreaHeight
     * 与 Define.licenseTextAreaPadding: 文本区不随文本长度撑开, 超出的部分交给它自己的细滚动条 */
    /* 许可文本的切换候选: 文件名与界面简称一一对应, 文件名与 GlobalFileStorage.licenseFileNames 同源 */
    property var licenseOptions: [
        {"label":"AGPL-3.0","value":"LICENSE"},
        {"label":"Qt LGPLv3","value":"LICENSE.Qt"},
        {"label":"FDL","value":"LICENSE.FDL"},
        {"label":"版权声明","value":"COPYRIGHT"}
    ];
    /* 当前选中的许可文件名与它的全文: 全文为空字符串表示读取失败 */
    property string licenseFileId: "LICENSE";
    property string licenseText: "";
    /* 版权行: 取 COPYRIGHT 的首个非空行, 取不到时用中性文案 */
    property string copyrightLine: "";
    /* 取不到许可文本时文本区显示的中性提示 */
    property string licenseEmptyTip: "该文件不存在或无法读取";
    /* 许可文本所在目录: 存储目录未确定时返回空字符串 */
    function licensesPath() {
        var d=String(GlobalFileStorage.storageDirPath);
        return (d===""? "":d+"/"+GlobalFileStorage.licensesDirName);
    }
    /* 读一份许可文本: 许可文本是 UTF-8, 必须显式指定编码, 读取失败返回空字符串 */
    function readLicenseText(name) {
        var dir=licensesPath();
        if(dir==="") {
            return "";
        }
        var txt=AppFileHelper.readFile(dir+"/"+String(name),"UTF-8");
        return (txt===undefined || txt===null? "":String(txt));
    }
    /* 版权行: 取 COPYRIGHT 的首个非空行, 取不到返回空字符串 */
    function readCopyrightLine() {
        var lines=readLicenseText("COPYRIGHT").split("\n");
        var n=lines.length;
        for(var i=0;i<n;i++) {
            var one=String(lines[i]).trim();
            if(one!=="") {
                return one;
            }
        }
        return "";
    }
    /* 刷新关于与许可: 版权行与当前许可全文都按当前存储目录重读 */
    function refreshAbout() {
        copyrightLine=readCopyrightLine();
        licenseText=readLicenseText(licenseFileId);
        Assist.dlog("界面","关于与许可: ",licenseFileId," 字数 ",licenseText.length);
    }
    /* 切换许可文本: 换挡后重读选中项, 文本区回到顶部 */
    function setLicenseFile(id) {
        licenseFileId=String(id===undefined? "":id);
        licenseText=readLicenseText(licenseFileId);
        if(licenseFlick!==null) {
            licenseFlick.contentY=0;
        }
        Assist.dlog("界面","关于与许可: 选中 ",licenseFileId," 字数 ",licenseText.length);
    }
    /* 按键绑定: 正在录制的动作 id, 空串表示没有在录制; 录制中只有实时预览, 不出提示也不弹浮层 */
    property string capturingAction: "";
    property string capturePreview: "";
    /* 某一行显示的组合文本: 录制中显示实时预览, 其余显示已保存的组合 */
    function comboTextOf(actionId) {
        var id=String(actionId===undefined || actionId===null? "":actionId);
        if(id!=="" && id===capturingAction) {
            return (capturePreview!==""? capturePreview:"按下组合键");
        }
        return GlobalFileStorage.shortcutKeyOf(id);
    }
    /* 开始录制: 点组合文本即进入, 焦点交给收键项, 界面上只有这一行的文本跟着变 */
    function startCapture(actionId) {
        var id=String(actionId===undefined || actionId===null? "":actionId);
        if(id==="" || id===capturingAction) {
            return false;
        }
        capturingAction=id;
        capturePreview="";
        if(captureKeys!==null && captureKeys!==undefined) {
            captureKeys.forceActiveFocus();
        }
        Assist.dlog("界面","按键绑定: 开始录制 ",capturingAction);
        return true;
    }
    /* 取消录制: 切分类, 离开页面, 焦点移走与 Esc 都走这里, 不弹任何提示 */
    function cancelCapture() {
        if(capturingAction==="") {
            return false;
        }
        Assist.dlog("界面","按键绑定: 取消录制 ",capturingAction);
        capturingAction="";
        capturePreview="";
        return true;
    }
    /* 按键码转按键序列里的写法: 只认常用的键, 认不出的直接拒绝 */
    function keyNameOf(code) {
        var map={0x20:"Space",0x2C:",",0x2E:".",0x2D:"-",0x3D:"=",0x2F:"/",
                 0x3B:";",0x27:"'",0x5B:"[",0x5D:"]",0x5C:"\\",0x60:"`",
                 0x01000001:"Tab",0x01000003:"Backspace",0x01000004:"Return",
                 0x01000005:"Enter",0x01000007:"Delete",
                 /* 方向键与翻页键都是 Qt 的扩展键码: 少写 0x01000000 前缀会让它们录不进来,
                   * 也会把 Down 与 PageUp 串位 */
                 0x01000012:"Left",0x01000013:"Up",0x01000014:"Right",0x01000015:"Down",
                 0x01000010:"Home",0x01000011:"End",0x01000016:"PageUp",0x01000017:"PageDown"};
        if(map[code]!==undefined) {
            return map[code];
        }
        if(code>=0x41 && code<=0x5A) {
            return String.fromCharCode(code);
        }
        if(code>=0x30 && code<=0x39) {
            return String.fromCharCode(code);
        }
        if(code>=0x01000030 && code<=0x0100003B) {
            return "F"+String(code-0x01000030+1);
        }
        return "";
    }
    /* 按键事件转序列: 修饰键按 Ctrl, Alt, Shift, Meta 的顺序拼; 只按修饰键时返回空串 */
    function sequenceOfEvent(event) {
        var name=keyNameOf(event.key);
        if(name==="") {
            return "";
        }
        var parts=[];
        var m=event.modifiers;
        if(m & 0x04000000) {
            parts.push("Ctrl");
        }
        if(m & 0x08000000) {
            parts.push("Alt");
        }
        if(m & 0x02000000) {
            parts.push("Shift");
        }
        if(m & 0x10000000) {
            parts.push("Meta");
        }
        parts.push(name);
        return parts.join("+");
    }
    /* 只按修饰键时的预览: 让界面立刻显示已经按下的修饰键 */
    function modifiersPreviewOf(event) {
        var parts=[];
        var m=event.modifiers;
        if(m & 0x04000000) {
            parts.push("Ctrl");
        }
        if(m & 0x08000000) {
            parts.push("Alt");
        }
        if(m & 0x02000000) {
            parts.push("Shift");
        }
        if(m & 0x10000000) {
            parts.push("Meta");
        }
        return (parts.length>0? parts.join("+")+"+":"");
    }
    /* 录制中的一个按键: Esc 退出, 只按修饰键时更新预览, 组合被占用或写入失败都直接回退 */
    function handleCapture(event) {
        if(event.key===0x01000000) {
            cancelCapture();
            return true;
        }
        var seq=sequenceOfEvent(event);
        if(seq==="") {
            capturePreview=modifiersPreviewOf(event);
            return false;
        }
        capturePreview=seq;
        var owner=GlobalFileStorage.shortcutOwnerOf(seq);
        if(owner!=="" && owner!==capturingAction) {
            Assist.dlog("界面","按键绑定: 组合已被占用, 回退 ",seq);
            if(mainArea_SettingsPage.theWindow!==null
               && typeof mainArea_SettingsPage.theWindow.showTip==="function") {
                mainArea_SettingsPage.theWindow.showTip("该组合已被其他动作占用");
            }
            cancelCapture();
            return false;
        }
        var ok=GlobalFileStorage.setShortcutKey(capturingAction,seq);
        if(ok!==true) {
            Assist.dwarn("界面","按键绑定写入失败, 已回退: ",capturingAction," -> ",seq);
            cancelCapture();
            return false;
        }
        Assist.dlog("界面","按键绑定: ",capturingAction," -> ",seq);
        cancelCapture();
        return true;
    }
    /* 单个动作恢复默认键位: 默认键位被别的动作占用时给出提示, 不只写日志 */
    function resetShortcut(actionId) {
        var ok=GlobalFileStorage.resetShortcutKey(actionId);
        Assist.dlog("界面","按键绑定恢复默认: ",actionId," 结果 ",ok);
        if(ok!==true && mainArea_SettingsPage.theWindow!==null
           && typeof mainArea_SettingsPage.theWindow.showTip==="function") {
            mainArea_SettingsPage.theWindow.showTip("默认键位已被其他动作占用");
        }
        return ok;
    }
    /* 切换分类: 同时把滚动位置复位, 新的一页从顶部开始 */
    function setTab(id) {
        var next=String(id===undefined? "":id);
        if(next===tabId) {
            return false;
        }
        cancelCapture();
        tabId=next;
        /* 分类是界面偏好: 写盘后重新打开设置页仍停在原分类 */
        GlobalFileStorage.setSettingsTab(next);
        settingsFlick.contentY=0;
        /* 缓存规模可能在别的页面变过, 进页重取一次统计 */
        if(tabId==="cache") {
            mainArea_SettingsPage.refreshCacheStats();
        }
        if(tabId==="about") {
            refreshAbout();
            if(licenseFlick!==null) {
                licenseFlick.contentY=0;
            }
        }
        Assist.dlog("界面","设置分类: ",tabId);
        return true;
    }
    /* 落盘的命名模板不在候选里时(例如更早版本手填过)回到默认候选 */
    function normalizeNameTemplate() {
        var cur=GlobalFileStorage.downloadNameTemplate();
        var n=nameOptions.length;
        for(var i=0;i<n;i++) {
            if(String(nameOptions[i]["value"])===cur) {
                return true;
            }
        }
        Assist.dlog("界面","命名模板不在换挡候选内, 回到默认: ",cur);
        return (GlobalFileStorage.setDownloadNameTemplate(Define.downloadNameTemplate)===true);
    }
    /* 下载目录的本地路径文本: 存储目录未确定时给出提示 */
    function downloadsDirText() {
        var d=GlobalFileStorage.downloadsDir();
        return (d===""? "(存储目录未确定)":AppFileHelper.clearPath(d));
    }
    /* 下载目录是否有用户指定 */
    function downloadsDirIsCustom() {
        return (GlobalFileStorage.downloadsDirOverride()!=="");
    }
    /* 立即清理封面缓存: 只删封面文件, 不动歌词与任何偏好 */
    function clearCoverCache() {
        var ok=(Server.clearCoverCache()===true);
        Assist.dlog("界面","清理封面缓存: ",ok);
        mainArea_SettingsPage.refreshCacheStats();
    }
    /* 立即清理歌词缓存: 会连歌词偏移索引一起清空, 因此由独立按钮触发 */
    function clearLyricsCache() {
        var ok=(Server.clearLyricsCache()===true);
        Assist.dlog("界面","清理歌词缓存: ",ok);
        mainArea_SettingsPage.refreshCacheStats();
    }
    /* 立即清理音频缓存: 只删本地缓存文件, 不动下载记录与播放数据 */
    function clearAudioCache() {
        var ok=(Server.clearAudioCache()===true);
        Assist.dlog("界面","清理音频缓存: ",ok);
        mainArea_SettingsPage.refreshCacheStats();
    }
    /* 选择下载目录: 走系统文件夹选择框, 不允许直接改路径文本 */
    function chooseDownloadsDir() {
        downloadDirDialog.open();
    }
    /* 复制下载目录到剪贴板: 显示用的是正斜杠, 复制出去按 Windows 习惯换成反斜杠 */
    function copyDownloadsDir() {
        var d=GlobalFileStorage.downloadsDir();
        if(d==="") {
            return false;
        }
        clipboardHelper.text=String(d).replace(/\//g,"\\");
        clipboardHelper.selectAll();
        clipboardHelper.copy();
        Assist.dlog("界面","复制下载目录: ",clipboardHelper.text);
        return true;
    }
    /* 恢复默认下载目录 */
    function resetDownloadsDir() {
        var ok=GlobalFileStorage.resetDownloadsDir();
        Assist.dlog("界面","恢复默认下载目录: ",ok);
    }
    /* 页头: 标题与分类 tab, 固定不随正文滚动; 内边距与子 tab 沿用兄弟页面的列表页写法 */
    Column {
        id: pageHeader;
        anchors {left:parent.left; right:parent.right; top:parent.top;}
        leftPadding: 40;
        rightPadding: 40;
        bottomPadding: 10;
        Text {
            color: Define.textColor;
            text: "设置";
            font.pixelSize: 32;
            font.weight: 700;
        }
        Row {
            id: tabBar;
            topPadding: 5;
            spacing: 0;
            Repeater {
                id: tabRepeater;
                model: mainArea_SettingsPage.tabOptions;
                delegate: CustomButtonA {
                    height: 24;
                    width: 96;
                    transEnabled: false;
                    property bool selected: (mainArea_SettingsPage.tabId===modelData["id"]);
                    onClicked: {
                        mainArea_SettingsPage.setTab(modelData["id"]);
                    }
                    background: Rectangle {
                        anchors.fill: parent;
                        color: Define.nocolor;
                        property bool selected: parent.selected;
                        Text {
                            anchors.centerIn: parent;
                            text: (modelData===undefined || modelData===null? "":String(modelData["label"]));
                            font.pixelSize: 14;
                            color: (parent.selected||parent.parent.hovered? Define.choseCyanColor:Define.textColor);
                            Behavior on color {
                                ColorAnimation { duration: Motion.fast; easing.type: Motion.easeStandard; }
                            }
                            transform: Translate {
                                x: (parent.pressed? 2:0);
                                y: (parent.pressed? 2:0);
                            }
                        }
                    }
                    Rectangle {
                        anchors.top: parent.bottom;
                        anchors.topMargin: 5;
                        anchors.horizontalCenter: parent.horizontalCenter;
                        height: 2;
                        width: 25;
                        radius: 1;
                        color: (parent.selected? Define.choseCyanColor:Define.nocolor);
                        Behavior on color {
                            ColorAnimation { duration: Motion.fast; easing.type: Motion.easeStandard; }
                        }
                    }
                }
            }
        }
    }
    /* 正文: 可滚动区域, 两组子页各自一列, 同一时刻只显示当前分类那一列 */
    Flickable {
        id: settingsFlick;
        anchors {left:parent.left; right:parent.right; top:pageHeader.bottom; bottom:parent.bottom;}
        anchors.topMargin: 5;
        clip: true;
        boundsBehavior: Flickable.StopAtBounds;
        contentWidth: width;
        contentHeight: ((mainArea_SettingsPage.tabId==="play"? playTab.height
                        :(mainArea_SettingsPage.tabId==="cache"? cacheTab.height
                          :(mainArea_SettingsPage.tabId==="desktopLyrics"? desktopLyricsTab.height
                            :(mainArea_SettingsPage.tabId==="keys"? keysTab.height:aboutTab.height))))+48);
        /* 播放与下载 */
        Column {
            id: playTab;
            visible: (mainArea_SettingsPage.tabId==="play");
            x: 40;
            width: settingsFlick.width-80;
            spacing: 10;
            /* 分类切换过渡: 只动不透明度与横向位移, 不在宽度上做动画 */
            opacity: (visible? 1:0);
            Behavior on opacity {
                NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
            }
            transform: Translate {
                x: (playTab.visible? 0:12);
                Behavior on x {
                    NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
                }
            }
            /* 在线播放策略 */
            Text {
                color: Define.textColor;
                text: "在线播放策略";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomChoose {
                id: playChoose;
                options: mainArea_SettingsPage.playOptions;
                currentValue: GlobalFileStorage.onlinePlayStrategy();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setOnlinePlayStrategy(value);
                    Assist.dlog("界面","在线播放策略: ",value);
                }
            }
            /* 下载文件命名 */
            Text {
                color: Define.textColor;
                text: "下载文件命名";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomChoose {
                id: nameChoose;
                options: mainArea_SettingsPage.nameOptions;
                currentValue: GlobalFileStorage.downloadNameTemplate();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setDownloadNameTemplate(value);
                    Assist.dlog("界面","下载文件命名: ",value);
                }
            }
            /* 下载目录 */
            Text {
                color: Define.textColor;
                text: "下载目录";
                font.pixelSize: 15;
                font.weight: 400;
            }
            /* 下载目录: 路径单行显示并限制在可用宽度内, 超出即截断, 悬停用提示展示完整路径 */
            Row {
                id: dirTextRow;
                width: parent.width;
                spacing: 8;
                Text {
                    id: dirPathText;
                    width: Math.min(implicitWidth,
                                    Math.min(Define.settingsPathMaxWidth,
                                             Math.max(0,dirTextRow.width-dirTagText.implicitWidth-dirTextRow.spacing)));
                    text: mainArea_SettingsPage.downloadsDirText();
                    font.pixelSize: 13;
                    color: Define.btnIconColor;
                    elide: Text.ElideRight;
                    wrapMode: Text.NoWrap;
                    HoverHandler {
                        id: dirPathHh;
                    }
                    ToolTip.visible: dirPathHh.hovered&&truncated;
                    ToolTip.text: text;
                    ToolTip.delay: 500;
                    /* 点路径即复制: 不放提示文本, 只用指针形状提示可点 */
                    TapHandler {
                        cursorShape: Qt.PointingHandCursor;
                        onSingleTapped: {
                            mainArea_SettingsPage.copyDownloadsDir();
                        }
                    }
                }
                Text {
                    id: dirTagText;
                    anchors.verticalCenter: dirPathText.verticalCenter;
                    text: (mainArea_SettingsPage.downloadsDirIsCustom()? "(自定义)":"(默认)");
                    font.pixelSize: 13;
                    color: Define.btnIconColor;
                }
            }
            Row {
                id: dirButtons;
                spacing: 10;
                CustomButtonA {
                    id: chooseDirBtn;
                    width: 100;
                    height: 30;
                    transEnabled: false;
                    background: Rectangle {
                        anchors.fill: parent;
                        radius: 15;
                        color: (parent.hovered? Define.choseDarkColor:Define.hoverDarkColor);
                        Text {
                            color: Define.textColor;
                            anchors.centerIn: parent;
                            text: "选择目录";
                        }
                    }
                    onClicked: {
                        mainArea_SettingsPage.chooseDownloadsDir();
                    }
                }
                CustomButtonA {
                    id: resetDirBtn;
                    width: 100;
                    height: 30;
                    transEnabled: false;
                    enabled: mainArea_SettingsPage.downloadsDirIsCustom();
                    /* 禁用时整体降透明, 底色与字色不另换一套, 与兄弟页面的按钮一致 */
                    opacity: (enabled? 1:0.5);
                    background: Rectangle {
                        anchors.fill: parent;
                        radius: 15;
                        color: (parent.hovered? Define.choseDarkColor:Define.hoverDarkColor);
                        Text {
                            anchors.centerIn: parent;
                            text: "恢复默认";
                            color: Define.textColor;
                        }
                    }
                    onClicked: {
                        mainArea_SettingsPage.resetDownloadsDir();
                    }
                }
            }
            /* 界面字体: 窗口内所有文本按这一项取字体族, 歌词页与悬浮歌词各用自己那一项 */
            Text {
                color: Define.textColor;
                text: "界面字体";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomSelect {
                id: uiFontSelect;
                options: mainArea_SettingsPage.fontOptions;
                currentValue: GlobalFileStorage.uiFontFamily();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setUiFontFamily(value);
                    Define.uiFontFamily=GlobalFileStorage.uiFontFamily();
                    AppFontHelper.applyUiFamily(Define.uiFontFamilyResolved);
                    Assist.dlog("界面","界面字体: ",Define.uiFontFamilyResolved);
                }
            }
            /* 过渡动画: 关闭时界面切换与控件反馈都不加过渡 */
            Text {
                color: Define.textColor;
                text: "过渡动画";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomSwitch {
                id: motionSwitch;
                accessibleName: "过渡动画";
                checked: GlobalFileStorage.motionEnabled();
                onToggled: (on)=> {
                    GlobalFileStorage.setMotionEnabled(on);
                    Assist.dlog("界面","过渡动画: ",on);
                }
            }
            /* GPU 硬件加速: 重启后生效, 按项目口径不另加说明与即时提示 */
            Text {
                color: Define.textColor;
                text: "GPU 硬件加速";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomSwitch {
                id: gpuSwitch;
                accessibleName: "GPU 硬件加速";
                checked: GlobalFileStorage.gpuAcceleration();
                onToggled: (on)=> {
                    GlobalFileStorage.setGpuAcceleration(on);
                    Assist.dlog("界面","GPU 硬件加速: ",on,", 重启后生效");
                }
            }
        }
        /* 歌词与缓存 */
        Column {
            id: cacheTab;
            visible: (mainArea_SettingsPage.tabId==="cache");
            x: 40;
            width: settingsFlick.width-80;
            spacing: 10;
            /* 分类切换过渡: 只动不透明度与横向位移, 不在宽度上做动画 */
            opacity: (visible? 1:0);
            Behavior on opacity {
                NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
            }
            transform: Translate {
                x: (cacheTab.visible? 0:12);
                Behavior on x {
                    NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
                }
            }
            /* 歌词增强 */
            Text {
                color: Define.textColor;
                text: "歌词增强";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomSwitch {
                id: lyricsEnhancedSwitch;
                accessibleName: "歌词增强";
                checked: GlobalFileStorage.lyricsEnhanced();
                onToggled: (on)=> {
                    GlobalFileStorage.setLyricsEnhanced(on);
                    Assist.dlog("界面","歌词增强: ",on);
                }
            }
            /* 歌词页歌词字体: 只作用于歌词页里的歌词行, 不影响界面与悬浮歌词 */
            Text {
                color: Define.textColor;
                text: "歌词页歌词字体";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomSelect {
                id: lyricsFontSelect;
                accessibleName: "歌词页歌词字体";
                options: mainArea_SettingsPage.fontOptions;
                currentValue: GlobalFileStorage.lyricsFontFamily();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setLyricsFontFamily(value);
                    Define.lyricsFontFamily=GlobalFileStorage.lyricsFontFamily();
                    Assist.dlog("界面","歌词字体: ",Define.lyricsFontFamilyResolved);
                }
            }
            /* 封面缓存 */
            Text {
                color: Define.textColor;
                text: "封面缓存";
                font.pixelSize: 15;
                font.weight: 400;
            }
            Text {
                color: Define.forbdDarkColor;
                text: (mainArea_SettingsPage.cacheStatsRev, mainArea_SettingsPage.coverCacheText())
                font.pixelSize: 13;
                font.weight: 400;
            }
            CustomChoose {
                id: ttlChoose;
                options: mainArea_SettingsPage.ttlOptions;
                currentValue: GlobalFileStorage.coverCacheTtlDays();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setCoverCacheTtlDays(value);
                    Assist.dlog("界面","封面缓存生命周期: ",value," 天");
                }
            }
            Row {
                spacing: 10;
                /* 二次确认落在按钮上: 首击进入确认态, 三秒内再击才清理, 超时回归 */
                ConfirmButton {
                    id: clearCacheBtn;
                    accessibleName: "清理封面缓存";
                    width: 100;
                    height: 30;
                    label: "立即清理";
                    confirmLabel: "确认清理";
                    onConfirmed: {
                        mainArea_SettingsPage.clearCoverCache();
                        clearCacheBtn.reset();
                    }
                }
            }
            /* 歌词缓存: 与封面分开清理; 会连每首歌手动调过的歌词偏移一起清掉, 二次确认里写明 */
            Text {
                color: Define.textColor;
                text: "歌词缓存";
                font.pixelSize: 15;
                font.weight: 400;
            }
            Text {
                color: Define.forbdDarkColor;
                text: (mainArea_SettingsPage.cacheStatsRev, mainArea_SettingsPage.lyricsCacheText())
                font.pixelSize: 13;
                font.weight: 400;
            }
            Text {
                color: Define.forbdDarkColor;
                text: "清理后全部歌词需要重新下载, 手动调过的歌词偏移也会一并清空";
                font.pixelSize: 13;
                font.weight: 400;
                width: parent.width;
                wrapMode: Text.WordWrap;
            }
            Row {
                spacing: 10;
                ConfirmButton {
                    id: lyricsClearBtn;
                    accessibleName: "清理歌词缓存";
                    width: 100;
                    height: 30;
                    label: "立即清理";
                    confirmLabel: "确认清理";
                    onConfirmed: {
                        mainArea_SettingsPage.clearLyricsCache();
                        lyricsClearBtn.reset();
                    }
                }
            }
            /* 音频缓存: 播放时后台落盘, 超出上限按最近使用时间淘汰 */
            Text {
                color: Define.textColor;
                text: "音频缓存上限";
                font.pixelSize: 15;
                font.weight: 400;
            }
            Text {
                color: Define.forbdDarkColor;
                text: (mainArea_SettingsPage.cacheStatsRev, mainArea_SettingsPage.audioCacheText())
                font.pixelSize: 13;
                font.weight: 400;
            }
            CustomChoose {
                id: audioCapChoose;
                options: mainArea_SettingsPage.audioCapOptions;
                currentValue: GlobalFileStorage.audioCacheCapMb();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setAudioCacheCapMb(value);
                    Server.trimAudioCache();
                    Assist.dlog("界面","音频缓存上限: ",value," MB");
                }
            }
            Row {
                spacing: 10;
                /* 二次确认落在按钮上: 首击进入确认态, 三秒内再击才清理, 超时回归 */
                ConfirmButton {
                    id: audioClearBtn;
                    accessibleName: "清理音频缓存";
                    width: 100;
                    height: 30;
                    label: "立即清理";
                    confirmLabel: "确认清理";
                    onConfirmed: {
                        mainArea_SettingsPage.clearAudioCache();
                        audioClearBtn.reset();
                    }
                }
            }
        }
        /* 桌面歌词: 行数, 字体, 字号, 颜色, 底色不透明度, 锁定与位置复位 */
        Column {
            id: desktopLyricsTab;
            visible: (mainArea_SettingsPage.tabId==="desktopLyrics");
            x: 40;
            width: settingsFlick.width-80;
            spacing: 10;
            /* 分类切换过渡: 只动不透明度与横向位移, 不在宽度上做动画 */
            opacity: (visible? 1:0);
            Behavior on opacity {
                NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
            }
            transform: Translate {
                x: (desktopLyricsTab.visible? 0:12);
                Behavior on x {
                    NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
                }
            }
            /* 显示行数 */
            Text {
                color: Define.textColor;
                text: "显示行数";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomChoose {
                id: desktopLyricsLineChoose;
                options: mainArea_SettingsPage.desktopLyricsLineOptions;
                currentValue: GlobalFileStorage.desktopLyricsLines();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setDesktopLyricsLines(value);
                    Assist.dlog("界面","悬浮歌词行数: ",value);
                }
            }
            /* 悬浮歌词字体 */
            Text {
                color: Define.textColor;
                text: "悬浮歌词字体";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomSelect {
                id: desktopLyricsFontSelect;
                accessibleName: "悬浮歌词字体";
                options: mainArea_SettingsPage.fontOptions;
                currentValue: GlobalFileStorage.desktopLyricsFontFamily();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setDesktopLyricsFontFamily(value);
                    Define.desktopLyricsFontFamily=GlobalFileStorage.desktopLyricsFontFamily();
                    Assist.dlog("界面","悬浮歌词字体: ",Define.desktopLyricsFontFamilyResolved);
                }
            }
            /* 字号: 以歌词页基准字号为基数乘倍率, 因此歌词页改字号时这里跟着变 */
            Text {
                color: Define.textColor;
                text: "悬浮歌词字号";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomChoose {
                id: desktopLyricsScaleChoose;
                options: mainArea_SettingsPage.desktopLyricsScaleOptions;
                currentValue: GlobalFileStorage.desktopLyricsFontScale();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setDesktopLyricsFontScale(value);
                    Assist.dlog("界面","悬浮歌词字号倍率: ",value);
                }
            }
            Text {
                color: Define.forbdDarkColor;
                /* 基准与档位都实时取自偏好, 改歌词页字号后这段提示跟着变 */
                text: "基准字号取自歌词页, 当前基准 "+GlobalFileStorage.lyricsFontSize()+" 像素, "
                      +"选中的倍率折算为 "+Math.round(GlobalFileStorage.lyricsFontSize()
                                                     *GlobalFileStorage.desktopLyricsFontScale())+" 像素";
                font.pixelSize: 13;
                font.weight: 400;
                width: parent.width;
                wrapMode: Text.WordWrap;
            }
            /* 颜色 */
            Text {
                color: Define.textColor;
                text: "歌词颜色";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomChoose {
                id: desktopLyricsColorChoose;
                options: Define.desktopLyricsColorOptions;
                currentValue: GlobalFileStorage.desktopLyricsColor();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setDesktopLyricsColor(value);
                    Assist.dlog("界面","悬浮歌词颜色: ",(value===""? "跟随歌词页":value));
                }
            }
            /* 自定义颜色: 预设档位不够用时自行取色, 取到的色值同样落盘 */
            Row {
                spacing: 10;
                CustomButtonA {
                    id: desktopLyricsColorBtn;
                    width: 120;
                    height: 30;
                    transEnabled: false;
                    background: Rectangle {
                        anchors.fill: parent;
                        radius: 15;
                        color: (parent.hovered? Define.choseDarkColor:Define.hoverDarkColor);
                        Text {
                            color: Define.textColor;
                            anchors.centerIn: parent;
                            text: "自定义颜色";
                        }
                    }
                    onClicked: {
                        desktopLyricsColorDialog.open();
                    }
                }
                /* 当前色预览: 框内即实际颜色, 文字给出色值 */
                Rectangle {
                    width: 30;
                    height: 30;
                    radius: 6;
                    border.color: Define.forbdDarkColor;
                    border.width: 1;
                    color: (GlobalFileStorage.desktopLyricsColor()===""
                            ? Define.hoverDarkColor:GlobalFileStorage.desktopLyricsColor());
                    Text {
                        anchors.centerIn: parent;
                        color: Define.textColor;
                        font.pixelSize: 12;
                        text: (GlobalFileStorage.desktopLyricsColor()===""? "自动":"");
                    }
                }
                Text {
                    anchors.verticalCenter: parent.verticalCenter;
                    color: Define.forbdDarkColor;
                    font.pixelSize: 13;
                    text: (GlobalFileStorage.desktopLyricsColor()===""
                           ? "当前跟随歌词页":"当前 "+GlobalFileStorage.desktopLyricsColor());
                }
            }
            /* 底色不透明度 */
            Text {
                color: Define.textColor;
                text: "底色不透明度";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomChoose {
                id: desktopLyricsBgChoose;
                options: mainArea_SettingsPage.desktopLyricsBgOptions;
                currentValue: GlobalFileStorage.desktopLyricsBgPercent();
                onChosen: (value, index)=> {
                    GlobalFileStorage.setDesktopLyricsBgPercent(value);
                    Assist.dlog("界面","悬浮歌词底色不透明度: ",value,"%");
                }
            }
            /* 锁定: 锁上后窗口鼠标穿透, 只能用托盘菜单或本开关解锁 */
            Text {
                color: Define.textColor;
                text: "锁定鼠标穿透";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomSwitch {
                id: desktopLyricsLockSwitch;
                accessibleName: "锁定鼠标穿透";
                checked: GlobalFileStorage.desktopLyricsLocked();
                /* 只写存储与窗口: checked 保持绑定, 由存储变化回推, 不在这里改写 */
                onToggled: (on)=> {
                    if(mainArea_SettingsPage.theWindow!==null) {
                        mainArea_SettingsPage.theWindow.setDesktopLyricsLocked(on);
                    } else {
                        GlobalFileStorage.setDesktopLyricsLocked(on);
                    }
                }
            }
            Text {
                color: Define.forbdDarkColor;
                text: "锁定后桌面歌词不再响应鼠标, 从托盘菜单的 锁定桌面歌词 项或本开关解除";
                font.pixelSize: 13;
                font.weight: 400;
                width: parent.width;
                wrapMode: Text.WordWrap;
            }
            /* 位置: 拖动悬浮窗即可移动, 这里把它送回当前屏幕底部居中 */
            Text {
                color: Define.textColor;
                text: "悬浮歌词位置";
                font.pixelSize: 15;
                font.weight: 400;
            }
            Row {
                spacing: 10;
                CustomButtonA {
                    id: desktopLyricsResetPosBtn;
                    width: 120;
                    height: 30;
                    transEnabled: false;
                    background: Rectangle {
                        anchors.fill: parent;
                        radius: 15;
                        color: (parent.hovered? Define.choseDarkColor:Define.hoverDarkColor);
                        Text {
                            color: Define.textColor;
                            anchors.centerIn: parent;
                            text: "回到默认位置";
                        }
                    }
                    onClicked: {
                        if(mainArea_SettingsPage.theWindow!==null) {
                            mainArea_SettingsPage.theWindow.resetDesktopLyricsPos();
                        }
                    }
                }
                CustomButtonA {
                    id: desktopLyricsToggleBtn;
                    width: 100;
                    height: 30;
                    transEnabled: false;
                    background: Rectangle {
                        anchors.fill: parent;
                        radius: 15;
                        color: (parent.hovered? Define.choseDarkColor:Define.hoverDarkColor);
                        Text {
                            color: Define.textColor;
                            anchors.centerIn: parent;
                            /* 文案跟随真实状态: 窗口开着时这一下是关 */
                            text: ((mainArea_SettingsPage.theWindow!==null
                                    && mainArea_SettingsPage.theWindow.desktopLyricsVisible===true)
                                   ? "隐藏悬浮窗":"显示悬浮窗");
                        }
                    }
                    onClicked: {
                        if(mainArea_SettingsPage.theWindow!==null) {
                            mainArea_SettingsPage.theWindow.toggleDesktopLyrics();
                        }
                    }
                }
            }
        }
        /* 关于与许可: 应用名, 版本号, 版权行, 以及四份随包许可文本的全文 */
        Column {
            id: aboutTab;
            visible: (mainArea_SettingsPage.tabId==="about");
            x: 40;
            width: settingsFlick.width-80;
            spacing: 10;
            /* 分类切换过渡: 只动不透明度与横向位移, 不在宽度上做动画 */
            opacity: (visible? 1:0);
            Behavior on opacity {
                NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
            }
            transform: Translate {
                x: (aboutTab.visible? 0:12);
                Behavior on x {
                    NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
                }
            }
            /* 应用名与版本号: 版本号取自 main.cpp 的 setApplicationVersion */
            Text {
                color: Define.textColor;
                text: Define.initTitle;
                font.pixelSize: 20;
                font.weight: 600;
            }
            Text {
                color: Define.btnIconColor;
                text: ("版本 "+Qt.application.version);
                font.pixelSize: 13;
            }
            /* 版权行: 取许可目录下 COPYRIGHT 的首个非空行 */
            Text {
                color: Define.btnIconColor;
                text: (mainArea_SettingsPage.copyrightLine===""? "版权信息见随包许可文本"
                                                              :mainArea_SettingsPage.copyrightLine);
                font.pixelSize: 13;
            }
            /* 许可文本的切换入口与只读全文 */
            Text {
                color: Define.textColor;
                text: "许可文本";
                font.pixelSize: 15;
                font.weight: 400;
            }
            CustomChoose {
                id: licenseChoose;
                options: mainArea_SettingsPage.licenseOptions;
                currentValue: mainArea_SettingsPage.licenseFileId;
                onChosen: (value, index)=> {
                    mainArea_SettingsPage.setLicenseFile(value);
                }
            }
            Text {
                color: Define.btnIconColor;
                text: ("licenses/"+mainArea_SettingsPage.licenseFileId);
                font.pixelSize: 13;
            }
            /* 文本区: 固定高度, 只读, 超出部分由它自己的细滚动条与滚轮承接 */
            Rectangle {
                id: licenseTextArea;
                width: parent.width;
                height: Define.licenseTextAreaHeight;
                radius: 4;
                color: Define.canvasColor;
                border.width: 1;
                border.color: Define.subGrey;
                clip: true;
                Flickable {
                    id: licenseFlick;
                    anchors {left:parent.left; right:parent.right; top:parent.top; bottom:parent.bottom;}
                    anchors.leftMargin: Define.licenseTextAreaPadding;
                    anchors.topMargin: Define.licenseTextAreaPadding;
                    anchors.bottomMargin: Define.licenseTextAreaPadding;
                    anchors.rightMargin: (Define.licenseTextAreaPadding+10);
                    clip: true;
                    boundsBehavior: Flickable.StopAtBounds;
                    contentWidth: width;
                    contentHeight: licenseBodyText.height;
                    Text {
                        id: licenseBodyText;
                        width: licenseFlick.width;
                        text: (mainArea_SettingsPage.licenseText===""? mainArea_SettingsPage.licenseEmptyTip
                                                                    :mainArea_SettingsPage.licenseText);
                        color: Define.textColor;
                        font.pixelSize: 13;
                        wrapMode: Text.Wrap;
                    }
                }
                CustomSliderC {
                    id: licenseScrollBar;
                    anchors {top:licenseFlick.top; bottom:licenseFlick.bottom; right:licenseTextArea.right;}
                    anchors.rightMargin: 4;
                    width: 4;
                    visible: (licenseFlick.contentHeight>licenseFlick.height);
                    handleRatio: Math.max(0.1,licenseFlick.height/Math.max(1,licenseFlick.contentHeight));
                    hoverHandlerEnabled: false;
                    value: from*(licenseFlick.contentY/Math.max(1,licenseFlick.contentHeight-licenseFlick.height));
                    onMoved: {
                        licenseFlick.contentY=(value/from)*Math.max(0,licenseFlick.contentHeight-licenseFlick.height);
                        value=Qt.binding(function() {
                            return from*(licenseFlick.contentY/Math.max(1,licenseFlick.contentHeight-licenseFlick.height));
                        });
                    }
                }
            }
            /* 其余第三方组件的许可只在随包文件里给出, 界面只做指引, 不在此处塞入全文 */
            Text {
                width: parent.width;
                color: Define.btnIconColor;
                text: "其余第三方组件的许可见随包 THIRD-PARTY-NOTICES.md 与 LICENSE.FFmpeg";
                font.pixelSize: 13;
                wrapMode: Text.Wrap;
            }
        }
        /* 按键绑定: 每个动作一行, 组合文本即修改入口, 录制中该行直接显示实时预览 */
        Column {
            id: keysTab;
            visible: (mainArea_SettingsPage.tabId==="keys");
            x: 40;
            width: settingsFlick.width-80;
            spacing: 10;
            /* 分类切换过渡: 只动不透明度与横向位移, 不在宽度上做动画 */
            opacity: (visible? 1:0);
            Behavior on opacity {
                NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
            }
            transform: Translate {
                x: (keysTab.visible? 0:12);
                Behavior on x {
                    NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
                }
            }
            Text {
                color: Define.textColor;
                text: "按键绑定";
                font.pixelSize: 15;
                font.weight: 400;
            }
            Repeater {
                model: Define.shortcutActions;
                delegate: Row {
                    width: keysTab.width;
                    spacing: 10;
                    Text {
                        anchors.verticalCenter: parent.verticalCenter;
                        width: 120;
                        text: String(modelData["label"]);
                        font.pixelSize: 14;
                        color: Define.textColor;
                    }
                    /* 组合文本本身就是修改入口: 点它进入录制, 录制中这一行直接显示实时预览 */
                    Item {
                        anchors.verticalCenter: parent.verticalCenter;
                        width: 170;
                        height: 30;
                        Text {
                            anchors.verticalCenter: parent.verticalCenter;
                            width: parent.width;
                            text: mainArea_SettingsPage.comboTextOf(modelData["id"]);
                            font.pixelSize: 13;
                            color: ((mainArea_SettingsPage.capturingAction===modelData["id"]
                                     || GlobalFileStorage.shortcutIsCustom(modelData["id"]))
                                    ? Define.choseCyanColor:Define.btnIconColor);
                            elide: Text.ElideRight;
                            wrapMode: Text.NoWrap;
                        }
                        HoverHandler {
                            cursorShape: Qt.PointingHandCursor;
                        }
                        TapHandler {
                            onSingleTapped: {
                                mainArea_SettingsPage.startCapture(modelData["id"]);
                            }
                        }
                    }
                    CustomButtonA {
                        width: 100;
                        height: 30;
                        transEnabled: false;
                        enabled: GlobalFileStorage.shortcutIsCustom(modelData["id"]);
                        opacity: (enabled? 1:0.5);
                        background: Rectangle {
                            anchors.fill: parent;
                            radius: 15;
                            color: (parent.hovered? Define.choseDarkColor:Define.hoverDarkColor);
                            Text {
                                anchors.centerIn: parent;
                                text: "恢复默认";
                                color: Define.textColor;
                            }
                        }
                        onClicked: {
                            mainArea_SettingsPage.resetShortcut(modelData["id"]);
                        }
                    }
                }
            }
        }
    }
    /* 正文的细滚动条: 与其它列表共用同一个组件, 内容不超出时自动隐藏 */
    CustomSliderC {
        id: settingsScrollBar;
        anchors {top:settingsFlick.top; bottom:settingsFlick.bottom; right:settingsFlick.right;}
        width: 4;
        visible: (settingsFlick.contentHeight>settingsFlick.height);
        handleRatio: Math.max(0.1,settingsFlick.height/Math.max(1,settingsFlick.contentHeight));
        hoverHandlerEnabled: false;
        value: from*(settingsFlick.contentY/Math.max(1,settingsFlick.contentHeight-settingsFlick.height));
        onMoved: {
            settingsFlick.contentY=(value/from)*Math.max(0,settingsFlick.contentHeight-settingsFlick.height);
            value=Qt.binding(function() {
                return from*(settingsFlick.contentY/Math.max(1,settingsFlick.contentHeight-settingsFlick.height));
            });
        }
    }
    /* 按键收键项: 不遮挡界面也不弹浮层, 只在录制时抢焦点; 焦点被别的控件拿走即退出录制 */
    Item {
        id: captureKeys;
        width: 0;
        height: 0;
        focus: (mainArea_SettingsPage.capturingAction!=="");
        Keys.onPressed: (event)=> {
            mainArea_SettingsPage.handleCapture(event);
            event.accepted=true;
        }
        Keys.onReleased: (event)=> {
            event.accepted=true;
        }
        /* 焦点被别的控件拿走就退出录制, 不留一个收不到键的录制态 */
        onActiveFocusChanged: {
            if(activeFocus!==true && mainArea_SettingsPage.capturingAction!=="") {
                mainArea_SettingsPage.cancelCapture();
            }
        }
    }
    /* 剪贴板载体: QML 没有直接的剪贴板接口, 用隐藏的 TextEdit 选中后复制 */
    TextEdit {
        id: clipboardHelper;
        visible: false;
        width: 0;
        height: 0;
    }
    /* 系统文件夹选择框: 选中后写入界面状态, 目录不可写时保留原值 */
    /* 悬浮歌词自定义颜色 */
    ColorDialog {
        id: desktopLyricsColorDialog;
        title: "选择悬浮歌词颜色";
        selectedColor: (GlobalFileStorage.desktopLyricsColor()===""
                        ? "#ffffff":GlobalFileStorage.desktopLyricsColor());
        onAccepted: {
            var c=String(selectedColor);
            GlobalFileStorage.setDesktopLyricsColor(c);
            Assist.dlog("界面","悬浮歌词自定义颜色: ",c);
        }
        onRejected: {
            Assist.dlog("界面","取消悬浮歌词自定义颜色");
        }
    }
    FolderDialog {
        id: downloadDirDialog;
        title: "选择下载目录";
        currentFolder: (GlobalFileStorage.downloadsDir()===""? "":GlobalFileStorage.downloadsDir());
        onAccepted: {
            var p=AppFileHelper.formatPath(String(selectedFolder));
            var ok=GlobalFileStorage.setDownloadsDir(p);
            Assist.dlog("界面","选择下载目录: ",p,", 结果 ",ok);
        }
        onRejected: {
            Assist.dlog("界面","取消选择下载目录");
        }
    }
    function refresh() {
        normalizeNameTemplate();
    }
    /* 页面隐藏时收掉录制层, 免得回来时还在等按键 */
    onVisibleChanged: {
        if(visible!==true) {
            cancelCapture();
        }
    }
    Component.onCompleted: {
        normalizeNameTemplate();
        refreshAbout();
    }
}
