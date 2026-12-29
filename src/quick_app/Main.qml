import QtQuick
import QtQuick.Layouts
import QtQuick.Effects
import QtQuick.Controls.Basic
import QtQuick.Controls.impl
import QtMultimedia

import AppHelper 1.0

import "qml/"

ApplicationWindow {
    id: window;
    width: 1050;
    height: 690;
    minimumWidth: 1050;
    minimumHeight: 690;
    color: Define.nocolor;
    visible: false;
    title: qsTr(Define.initTitle);
    flags: Qt.Window | Qt.FramelessWindowHint;
    /* 画中画窗口的开关状态: 由窗口持有, 顶栏与歌词页两处操控栏副本共用同一个值, 保持状态链可被各处引用;
     * 画中画窗口本身尚未实现, 当前只用于副本之间的状态同步 */
    property bool flowCardShowed: false;
    /* 由窗口操控栏自己按下的最小化: 置位后最小化保持到任务栏,
     * 未置位时的最小化由可见性钩子改判为收起到托盘 */

    /* 音频输出的音量百分比: 由播放栏的音量滑块与快捷键驱动, 音频输出绑定它;
     * 这里是普通属性而不是对存储的绑定: 拖动与快捷键都会给它赋值, 绑定一旦被赋值打断
     * 就再也不会跟随存储; 初值在启动链里从存储读入 */
    property real outputVolume: 100;
    /* 下载并发上限: 批量下载时同时在途的音频请求数, 超出的任务排队等名额;
     * 与在线拉取的 8 路并发同一口径, 只服务本文件的下载队列, 因此不放进 Define.qml */
    readonly property int downloadConcurrencyLimit: 3;

    /* 内存枢纽: 只存内存的临时状态, 不落盘; 由主界面持有并注入给各页。
     * 声明在页面之前, 保证页面构建时它已存在 */
    QtObject {
        id: memStorage;
        /* 音频元数据缓存: 标准化路径 -> {duration:秒, title:曲名, artist:歌手} */
        property var metaCache: ({});
        /* 加载进度: 供各模块共用的加载反馈, 同一时刻只服务一个使用者 */
        property var loadingState:
        ({
            using: false,
            value: 0,
            finishedTip: "",
            usedByWho: ""
        });
        /* 写入音频元数据 */
        function setMeta(absfpath,meta) {
            metaCache[absfpath]=meta;
        }
        /* 读取音频元数据: 未探测返回 null */
        function metaOf(absfpath) {
            var m=metaCache[absfpath];
            return (m===undefined? null:m);
        }
        /* 判断路径是否已探测过元数据 */
        function hasMeta(absfpath) {
            return (metaCache[absfpath]!==undefined);
        }
        /* 开始加载: 已在加载中时不打断当前使用者, 返回是否成功占用 */
        function startLoading(finishedTip,usedByWho) {
            if(loadingState.using) {
                return false;
            }
            loadingState=({"using":true,"value":0,"finishedTip":finishedTip,"usedByWho":usedByWho});
            return true;
        }
        /* 更新加载进度: 只接受当前使用者的更新, 返回是否被采纳 */
        function updateLoading(value,usedByWho) {
            if(loadingState.using===false || loadingState.usedByWho!==usedByWho) {
                return false;
            }
            loadingState=({"using":true,
                           "value":value,
                           "finishedTip":loadingState.finishedTip,
                           "usedByWho":usedByWho});
            return true;
        }
        /* 结束加载: 传使用者标识时只有匹配才结束 */
        function stopLoading(usedByWho) {
            if(loadingState.using===false) {
                return false;
            }
            if(usedByWho!==undefined && usedByWho!==loadingState.usedByWho) {
                return false;
            }
            loadingState=({"using":false,"value":0,"finishedTip":"","usedByWho":""});
            return true;
        }
        /* 在线音乐下载队列: 只存内存, 下载完成后写入存储的下载记录;
         * 首页推荐与本地和下载页共用同一份队列, 因此由内存枢纽持有 */
        property var downloadTasks: ([]);
        /* 按在线标识取下载任务, 没有该项时返回 null */
        function downloadTaskOf(onlineId) {
            var l=downloadTasks.length;
            for(var i=0;i<l;i++) {
                if(downloadTasks[i]["onlineId"]===onlineId) {
                    return downloadTasks[i];
                }
            }
            return null;
        }
        /* 某个本地路径已被哪个在线标识占用, 未占用返回空字符串 */
        function downloadedOwnerOf(path) {
            var v=GlobalFileStorage.downloads;
            var l=v.length;
            for(var i=0;i<l;i++) {
                if(v[i]["absfpath"]===path) {
                    return v[i]["onlineId"];
                }
            }
            return "";
        }
        /* 下载目标路径: 按命名模板拼主文件名, 重名时追加序号;
         * 扩展名沿用在线文件的扩展名, 保证音频格式不变;
         * 只对新建文件生效, 换挡不给已经下载好的文件改名, 记录按在线标识取路径, 因此文件名格式
         * 不参与曲目映射, 链接, 分类与标记 */
        function downloadDstOf(one) {
            var dir=GlobalFileStorage.downloadsDir();
            if(dir==="") {
                return "";
            }
            var id=String(one["onlineId"]);
            var name=Assist.composeDownloadName(GlobalFileStorage.downloadNameTemplate(),
                                                one["songname"],one["singer"],id);
            var dot=name.lastIndexOf(".");
            var base=(dot>0? name.substring(0,dot):name);
            var ext=(dot>0? name.substring(dot):"");
            var p=dir+"/"+name;
            var n=1;
            while(AppFileHelper.existsFile(p)===true && memStorage.downloadedOwnerOf(p)!==id) {
                n=n+1;
                p=dir+"/"+base+" ("+n+")"+ext;
            }
            return p;
        }
        /* 开始下载: 只接受在线条目, 已下载或已在队列中时直接返回 false */
        function startDownload(one) {
            if(one===undefined || one===null || one["online"]!==true) {
                return false;
            }
            var id=one["onlineId"];
            if(id===undefined || id==="") {
                Assist.dwarn("下载","缺少在线标识, 无法下载");
                return false;
            }
            if(GlobalFileStorage.downloadedPathOf(id)!=="") {
                Assist.dlog("下载","已下载, 跳过: ",id);
                return false;
            }
            if(memStorage.downloadTaskOf(id)!==null) {
                return false;
            }
            var dst=memStorage.downloadDstOf(one);
            if(dst==="") {
                Assist.derror("下载","下载目录不可用, 无法下载");
                return false;
            }
            /* 音频缓存里已有整曲时直接复制过去, 不再从数据根重下一遍 */
            var cachedAudio=Server.audioCachePathOf(id);
            if(cachedAudio!=="") {
                if(AppFileHelper.copyFile(cachedAudio,dst)===true) {
                    Server.touchAudioCache(id);
                    Assist.dlog("下载","复用音频缓存: ",id," -> ",dst);
                    memStorage.finishDownloadTask({"onlineId":id,
                                                   "songname":one["songname"],
                                                   "singer":one["singer"],
                                                   "cover":(one["cover"]===undefined? "":one["cover"]),
                                                   "lyrics":(one["lyrics"]===undefined? "":one["lyrics"])},dst);
                    return true;
                }
                Assist.dwarn("下载","音频缓存复制失败, 改为重新下载: ",id);
            }
            /* 实际取用的地址按数据根健康度挑选: 在线标识不变, 只影响这次请求打到哪个根 */
            var url=Server.mediaUrlOf(id,"");
            if(url==="") {
                Assist.derror("下载","在线地址不可用, 无法下载");
                return false;
            }
            /* 入队后交给并发调度拉起: 在途数未到上限时立刻开始, 否则排队等名额 */
            var task=({"onlineId":id,
                       "songname":one["songname"],
                       "singer":one["singer"],
                       "cover":(one["cover"]===undefined? "":one["cover"]),
                       "lyrics":(one["lyrics"]===undefined? "":one["lyrics"]),
                       "url":url,
                       "dst":dst,
                       "state":"waiting",
                       "progress":0,
                       "received":0,
                       "total":-1});
            var v=downloadTasks.slice();
            v.push(task);
            downloadTasks=v;
            Assist.dlog("下载","入队下载: ",id," -> ",dst);
            /* 顺带把这首曲目的封面与歌词一并取回: 已缓存或已放弃的请求会直接返回 */
            Server.requestCover((one["cover"]===undefined? "":String(one["cover"])));
            Server.requestLyrics((one["lyrics"]===undefined? "":String(one["lyrics"])));
            memStorage.pumpDownloadQueue();
            return true;
        }
        /* 队列里第一个排队中的任务: 没有时返回 null */
        function nextWaitingDownload() {
            var l=downloadTasks.length;
            for(var i=0;i<l;i++) {
                if(downloadTasks[i]["state"]==="waiting") {
                    return downloadTasks[i];
                }
            }
            return null;
        }
        /* 在途下载数: 只数已经发起请求的任务, 排队中的不占名额 */
        function runningDownloadCount() {
            var n=0;
            var l=downloadTasks.length;
            for(var i=0;i<l;i++) {
                if(downloadTasks[i]["state"]==="running") {
                    n=n+1;
                }
            }
            return n;
        }
        /* 拉起排队中的下载: 在途数未到上限时按入队顺序逐个发起;
         * 完成, 失败与取消之后都调它补位, 因此队列里的任务不会因名额释放而搁置 */
        function pumpDownloadQueue() {
            var limit=window.downloadConcurrencyLimit;
            while(memStorage.runningDownloadCount()<limit) {
                var t=memStorage.nextWaitingDownload();
                if(t===null) {
                    return;
                }
                /* 排队期间数据根可能已经换过: 发起前按当前健康度重取一次地址 */
                var url=Server.mediaUrlOf(t["onlineId"],"");
                if(url==="") {
                    url=String(t["url"]);
                }
                if(url==="") {
                    memStorage.removeDownloadTask(t["onlineId"]);
                    Assist.derror("下载","在线地址不可用, 无法下载: ",t["onlineId"]);
                    memStorage.showDownloadTip("下载失败: "+t["songname"]);
                    continue;
                }
                t["url"]=url;
                t["state"]="running";
                downloadTasks=downloadTasks.slice();
                Assist.dlog("下载","开始下载: ",t["onlineId"]," -> ",t["dst"]);
                AppNetHelper.downloadAudio(url,t["dst"],t["onlineId"]);
            }
        }
        /* 取消下载: 先移出队列以立刻释放并发名额, 再中止请求;
         * 随后的"已取消"失败回调找不到任务会直接返回, 由补位逻辑拉起下一个 */
        function cancelDownload(taskKey) {
            if(taskKey===undefined || taskKey==="") {
                return false;
            }
            Assist.dlog("下载","取消下载: ",taskKey);
            memStorage.removeDownloadTask(taskKey);
            AppNetHelper.cancelDownload(taskKey);
            memStorage.pumpDownloadQueue();
            return true;
        }
        /* 从下载队列移除一个任务 */
        function removeDownloadTask(taskKey) {
            var v=[];
            var l=downloadTasks.length;
            for(var i=0;i<l;i++) {
                if(downloadTasks[i]["onlineId"]!==taskKey) {
                    v.push(downloadTasks[i]);
                }
            }
            downloadTasks=v;
        }
        /* 下载进度: 百分比变化时才整体替换队列, 避免逐块刷新界面 */
        function onDownloadProgress(taskKey,received,total) {
            var t=memStorage.downloadTaskOf(taskKey);
            if(t===null) {
                return;
            }
            var pct=(total>0? Math.floor(received*100/total):0);
            var changed=(t["progress"]!==pct);
            t["progress"]=pct;
            t["received"]=received;
            t["total"]=total;
            if(changed===true) {
                downloadTasks=downloadTasks.slice();
            }
        }
        /* 下载收尾: 写入下载记录, 体检资产并提示; 正常下载与复用音频缓存共用这一份 */
        function finishDownloadTask(t,localPath) {
            if(t===null || t===undefined) {
                return false;
            }
            GlobalFileStorage.addDownloaded({"onlineId":t["onlineId"],
                                             "absfpath":localPath,
                                             "songname":t["songname"],
                                             "singer":t["singer"],
                                             "cover":t["cover"],
                                             "lyrics":t["lyrics"],
                                             "coverPath":Server.coverPathOf(t["cover"]),
                                             "size":AppFileHelper.fileSize(localPath),
                                             "duration":0});
            /* 记录写好后立刻体检一次资产: 缺的进补全队列, 由补全节拍静默重试 */
            Server.ensureDownloadedAssets();
            Assist.dlog("下载","下载完成: ",t["onlineId"]);
            memStorage.showDownloadTip("已下载: "+t["songname"]);
            return true;
        }
        /* 下载完成: 取出任务并收尾 */
        function onDownloadFinished(taskKey,localPath) {
            var t=memStorage.downloadTaskOf(taskKey);
            memStorage.removeDownloadTask(taskKey);
            memStorage.finishDownloadTask(t,localPath);
            memStorage.pumpDownloadQueue();
        }
        /* 下载失败后换数据根重试: 判掉当前根并换到下一个候选, 进度与文件从头再来;
         * 没有可换的候选时返回 false, 由调用方收尾
         */
        function retryDownloadOnNextRoot(t) {
            if(t===null || t===undefined) {
                return false;
            }
            var from=String(t["url"]);
            Server.markMediaDead(from);
            var next=Server.mediaUrlAfter(t["onlineId"],from);
            if(next==="") {
                return false;
            }
            t["url"]=next;
            t["progress"]=0;
            t["received"]=0;
            t["total"]=-1;
            downloadTasks=downloadTasks.slice();
            Assist.dwarn("下载","换数据根重试下载: ",t["onlineId"]," -> ",next);
            AppNetHelper.downloadAudio(next,t["dst"],t["onlineId"]);
            return true;
        }
        /* 下载失败或取消: 失败先换数据根再试一次, 取消与候选用尽才移除任务并提示 */
        function onDownloadFailed(taskKey,reason) {
            var t=memStorage.downloadTaskOf(taskKey);
            if(t===null) {
                return;
            }
            if(reason==="已取消") {
                memStorage.removeDownloadTask(taskKey);
                Assist.dlog("下载","已取消: ",t["onlineId"]);
                memStorage.pumpDownloadQueue();
                return;
            }
            /* 本地写盘问题与数据根无关: 换根重试没有意义, 直接按失败收尾 */
            if(reason==="目标文件无法写入" || reason==="目标路径无效" || reason==="参数不完整") {
                memStorage.removeDownloadTask(taskKey);
                Assist.derror("下载","下载失败: ",t["songname"],", ",reason);
                memStorage.showDownloadTip("下载失败: "+t["songname"]);
                memStorage.pumpDownloadQueue();
                return;
            }
            if(memStorage.retryDownloadOnNextRoot(t)===true) {
                return;
            }
            memStorage.removeDownloadTask(taskKey);
            Assist.dwarn("下载","下载失败: ",t["songname"],", ",reason);
            memStorage.showDownloadTip("下载失败: "+t["songname"]);
            memStorage.pumpDownloadQueue();
        }
        /* 播放策略: 边播放边下载时, 把正在播放且尚未下载的在线曲目顺带入队;
         * 不下载策略与本地曲目都直接跳过 */
        function followPlayStrategy(one) {
            if(one===undefined || one===null || one["online"]!==true) {
                return false;
            }
            if(GlobalFileStorage.onlinePlayStrategy()!=="downloadwhileplaying") {
                return false;
            }
            return memStorage.startDownload(one);
        }
        /* 下载结果的浮窗提示: 复用底部加载进度条 */
        function showDownloadTip(text) {
            if(memStorage.startLoading(text,"download")===false) {
                return false;
            }
            memStorage.updateLoading(100,"download");
            return true;
        }
    }

    /* 播放器: 队列, 播放顺序与播放命令都由它持有, 播放栏与各页面只经注入引用它 */
    MediaPlayer {
        id: fakePlayer;
        source: "";
    }
    MediaPlayer {
        id: player;
        audioOutput: AudioOutput {
            id: audioOutputer;
            volume: window.outputVolume/100;
        }
        source: "";
        onErrorOccurred: (error, errorString)=>{
            Assist.derror("播放","音频播放错误:",error,errorString);
            /* 解码失败与数据根无关: 只有取不到数据才换根 */
            if(error===MediaPlayer.FormatError) {
                return;
            }
            if(followMediaRootFailover()===true) {
                return;
            }
            /* 换根也救不回来: 数据根全部不可用, 回退到暂停并提示,
              * 能用整曲缓存就改播缓存, 播放栏不再停在播放中 */
            handleOnlinePlayFailure();
        }
        onMediaStatusChanged: {
            if(mediaStatus===MediaPlayer.LoadedMedia && pendingRestore===true) {
                /* 断点恢复: 音频加载完成后回到上次的播放进度, 但不自动播放 */
                pendingRestore=false;
                position=(GlobalFileStorage.playState.playingPosition===undefined? 0:GlobalFileStorage.playState.playingPosition);
                Assist.dlog("播放","断点恢复: ",source," 进度 ",position);
            }
            /* 数据真的到位(加载完成或已缓冲)之后才写已播放元数据: 源刚设上、加载失败或解码失败都不写 */
            if(mediaStatus===MediaPlayer.LoadedMedia || mediaStatus===MediaPlayer.BufferedMedia) {
                cachePlayingMeta();
            }
            if(mediaStatus===MediaPlayer.EndOfMedia) {
                Assist.dlog("播放","播放结束: ",source);
                /* 拖到末尾后停住的那一次结束不再推进; 正常播完继续按播放顺序走 */
                if(parkedAtEnd===true) {
                    parkedAtEnd=false;
                    return;
                }
                player.playNext(true);
            }
        }
        property var id2obj: new Map();
        property var songobjs: ([]);
        /* 播放目标: 在线条目已下载到本地或已有整曲缓存时复用本地文件, 否则按数据根健康度取实际地址流式播放;
         * 条目标识仍然是在线标识, 换根只影响本次请求打到哪个数据根
         */
        function playbackTarget(one) {
            if(one===undefined || one===null) {
                return "";
            }
            if(one["online"]===true) {
                var p=GlobalFileStorage.downloadedPathOf(one["onlineId"]);
                if(p!=="") {
                    return p;
                }
                /* 已缓存过整曲时直接播缓存文件, 不再走网络 */
                var c=Server.audioCachePathOf(one["onlineId"]);
                if(c!=="") {
                    Server.touchAudioCache(one["onlineId"]);
                    return c;
                }
                var u=Server.mediaUrlOf(one["onlineId"],"");
                /* 没缓存就边播边缓存: 缓存走后台, 播放仍按实际取用地址拉流 */
                Server.enqueueAudioCache(one["onlineId"],u);
                return u;
            }
            return (one["absfpath"]===undefined? "":one["absfpath"]);
        }
        /* 在线清单刷新后重新解析当前在线歌曲的取用地址: 只在未在播放且地址确实变了时改源,
         * 避免打断正在播放的音频 */
        function recheckOnlineSource() {
            if(Server.isOnlineKey(playingWhich)===false) {
                return false;
            }
            if(playbackState===MediaPlayer.PlayingState) {
                return false;
            }
            var one=playingEntry();
            if(one===null) {
                return false;
            }
            var t=playbackTarget(one);
            if(t==="" || t===String(source)) {
                return false;
            }
            Assist.dlog("播放","在线清单更新, 重新解析播放地址: ",playingWhich," -> ",t);
            source=t;
            return true;
        }
        /* 在线曲目的媒体地址失败时换数据根重试一次: 判掉当前根后取下一个候选,
         * 队列里的条目与在线标识都不动; 已下载回退到本地文件与本地曲目不换源
         */
        function followMediaRootFailover() {
            if(Server.isOnlineKey(playingWhich)===false) {
                return false;
            }
            var from=String(source);
            if(from.indexOf("http")!==0) {
                return false;
            }
            Server.markMediaDead(from);
            var next=Server.mediaUrlAfter(playingWhich,from);
            if(next==="") {
                Assist.derror("播放","在线地址已没有可换的数据根: ",playingWhich);
                return false;
            }
            var pos=Math.max(0,Math.floor(position));
            Assist.dwarn("播放","换数据根重试在线播放: ",from," -> ",next,", 进度 ",pos);
            if(pos>0) {
                /* 已经播过一段: 换根后按上次进度续播 */
                GlobalFileStorage.setPlayPosition(pos);
                pendingRestore=true;
            }
            source=next;
            player.play();
            return true;
        }
        /* 在线播放彻底失败: 数据根全部不可用, 界面不能停在播放中;
          * 有整曲缓存或本地文件就改播缓存并按上次进度续播, 什么都没有就回退到暂停;
          * 两种结局都用完成提示浮层告知, 提示文案只在在线条目上出现 */
        function handleOnlinePlayFailure() {
            if(Server.isOnlineKey(playingWhich)===false) {
                return false;
            }
            var pos=Math.max(0,Math.floor(position));
            var key=cacheKeyOfPlaying();
            var cached=(key===""? "":Server.audioCachePathOf(key));
            if(cached!=="") {
                Assist.dwarn("播放","在线取用彻底失败, 改播整曲缓存: ",key,", 进度 ",pos);
                if(pos>0) {
                    GlobalFileStorage.setPlayPosition(pos);
                    pendingRestore=true;
                }
                source=cached;
                Server.touchAudioCache(key);
                player.play();
                loadingTip.showTip("在线取用失败, 已切换到本地缓存播放");
                return true;
            }
            /* 缓存也没有: 停止播放, 进度保留, 数据根冷却到期前不再自动重试 */
            Assist.dwarn("播放","在线取用彻底失败且无缓存可用, 回退到暂停: ",playingWhich);
            pause();
            loadingTip.showTip("在线取用失败, 暂时无法播放");
            return false;
        }
        /* 播放前置校验: 在线条目无法离线校验, 交给播放器在失败时报告 */
        function playbackOk(one) {
            if(one===undefined || one===null || one["absfpath"]===undefined || one["absfpath"]==="") {
                return false;
            }
            if(one["online"]===true) {
                return true;
            }
            return AppFileHelper.existsFile(one["absfpath"]);
        }
        /* 当前播放项在队列中的条目, 找不到时返回 null */
        function playingEntry() {
            var l=sortlist.length;
            for(var i=0;i<l;i++) {
                if(sortlist[i]["absfpath"]===playingWhich) {
                    return sortlist[i];
                }
            }
            return null;
        }
        /* 当前播放项的在线标识: 在线条目直接用条目字段; 已下载到本地再播放时
         * playingWhich 是本地路径, 因此不能只认它 */
        function cacheKeyOfPlaying() {
            var one=playingEntry();
            if(one!==null && one["online"]===true) {
                var raw=(one["onlineId"]===undefined || one["onlineId"]===null? "":String(one["onlineId"]));
                if(raw!=="") {
                    return raw;
                }
            }
            return (Server.isOnlineKey(playingWhich)===true? playingWhich:"");
        }
        /* 当前播放项的数据真正取到之后写缓存: 播的是本地文件时直接取文件大小,
         * 流式播放到这时才发起远端字节数探测; 时长同样在这一步记下, 列表在元数据就绪前就能显示 */
        function cachePlayingMeta() {
            var key=cacheKeyOfPlaying();
            if(key==="") {
                return false;
            }
            var src=String(source);
            if(src.indexOf("http")!==0) {
                Server.rememberSizeFromFile(key,src);
            } else {
                Server.ensureSize(key,src);
            }
            Server.rememberDuration(key,Math.floor(duration/1000));
            return true;
        }
        /* 时长变化时补记一次: 只在数据已经到位时写, 不提前落盘 */
        function rememberOnlineDuration() {
            if(mediaStatus!==MediaPlayer.LoadedMedia && mediaStatus!==MediaPlayer.BufferedMedia
               && mediaStatus!==MediaPlayer.BufferingMedia) {
                return false;
            }
            var key=cacheKeyOfPlaying();
            if(key==="") {
                return false;
            }
            return Server.rememberDuration(key,Math.floor(duration/1000));
        }
        /* 播放状态: 本模块自己持有, 每次改动后同步到存储枢纽 */
        property string playingWhich: "";
        property int playingIndex: -1;
        property var sortlist: ([]);
        /* 播放顺序: 0 随机播放, 1 顺序播放, 2 单曲循环, 3 列表循环 */
        property int playMode: 1;
        /* 断点恢复中: 待音频加载完成后把播放进度恢复到上次的位置 */
        property bool pendingRestore: false;
        /* 用户把进度拖到末尾而停在末尾: 这一次的 EndOfMedia 不再推进下一首;
         * 一旦重新进入播放态就清掉, 避免吞掉之后正常播放结束的那一次推进 */
        property bool parkedAtEnd: false;
        onPlaybackStateChanged: {
            if(playbackState===MediaPlayer.PlayingState) {
                parkedAtEnd=false;
            }
        }
        /* 播放栏显示的曲名与歌手: 由 syncPlayingInfo 从当前播放项刷新, 空字符串表示未在播放 */
        property string playingTitle: "";
        property string playingSinger: "";
        function jump2play(which) {
            if(playbackOk(which)===false) {
                Assist.derror("播放","跳转错误: ",which);
                return false;
            }
            sortlist=insertAfterPlaying(which);
            playingWhich=which.absfpath;
            syncPlayingIndex();
            syncPlayState();
            /* 换歌即把播放进度归零, 避免断点恢复落到上一首的位置 */
            GlobalFileStorage.setPlayPosition(0);
            source=playbackTarget(which);
            GlobalFileStorage.addRecent(playingWhich);
            player.play();
            /* 播放策略: 边播放边下载时顺带把该曲加入下载队列 */
            memStorage.followPlayStrategy(which);
            Assist.dlog("播放","跳转成功: ",which);
            return true;
        }
        function insertNext(which) {
            if(which===undefined || which.absfpath===undefined) {
                Assist.derror("播放","插入错误: ",which);
                return false;
            }
            /* 常规播放器里对正在播放的那一首点下一首播放不会有任何变化: 直接忽略,
             * 否则去重逻辑会把它从队列里摘出来再追加到末尾 */
            if(playingWhich!==undefined && playingWhich!=="" && which.absfpath===playingWhich) {
                Assist.dlog("播放","插入下一首: 目标即当前播放项, 忽略");
                return false;
            }
            sortlist=insertAfterPlaying(which);
            syncPlayingIndex();
            syncPlayState();
            Assist.dlog("播放","插入下一首: ",which);
            return true;
        }
        /* 去重后插到当前播放项之后, 当前无播放项时追加到末尾 */
        function insertAfterPlaying(which) {
            var asl=[];
            var l=sortlist.length;
            for(var i=0;i<l;i++) {
                if(sortlist[i].absfpath!==which.absfpath) {
                    asl.push(sortlist[i]);
                }
            }
            var res=[];
            var n=asl.length;
            var done=false;
            for(var j=0;j<n;j++) {
                res.push(asl[j]);
                if(done===false && asl[j].absfpath===playingWhich) {
                    res.push(which);
                    done=true;
                }
            }
            if(done===false) {
                res.push(which);
            }
            return res;
        }
        /* 以整份列表构造播放队列并开始播放 */
        function playAll(list,which) {
            if(list===undefined || list.length<=0) {
                Assist.derror("播放","播放失败: 列表为空");
                return false;
            }
            var one=(which===undefined? list[0]:which);
            if(playbackOk(one)===false) {
                Assist.derror("播放","播放错误: ",one);
                return false;
            }
            sortlist=list.slice();
            if(playMode===0) {
                /* 随机播放: 换列表时同样先打乱 */
                sortlist=shuffleList(sortlist);
            }
            playingWhich=one.absfpath;
            syncPlayingIndex();
            syncPlayState();
            /* 换歌即把播放进度归零, 避免断点恢复落到上一首的位置 */
            GlobalFileStorage.setPlayPosition(0);
            source=playbackTarget(one);
            GlobalFileStorage.addRecent(playingWhich);
            player.play();
            memStorage.followPlayStrategy(one);
            Assist.dlog("播放","播放列表: ",sortlist.length);
            return true;
        }
        /* 直接切到队列中的某一项播放, 不改动队列顺序 */
        function playItem(which) {
            if(playbackOk(which)===false) {
                Assist.derror("播放","跳转错误: ",which);
                return false;
            }
            playingWhich=which.absfpath;
            syncPlayingIndex();
            syncPlayState();
            /* 换歌即把播放进度归零, 避免断点恢复落到上一首的位置 */
            GlobalFileStorage.setPlayPosition(0);
            source=playbackTarget(which);
            GlobalFileStorage.addRecent(playingWhich);
            player.play();
            memStorage.followPlayStrategy(which);
            return true;
        }
        /* 播放队列中指定下标的项 */
        function playIndex(idx) {
            var l=sortlist.length;
            if(idx<0 || idx>=l) {
                return false;
            }
            playingIndex=idx;
            playingWhich=sortlist[idx].absfpath;
            syncPlayState();
            /* 换歌即把播放进度归零, 避免断点恢复落到上一首的位置 */
            GlobalFileStorage.setPlayPosition(0);
            source=playbackTarget(sortlist[idx]);
            GlobalFileStorage.addRecent(playingWhich);
            player.play();
            memStorage.followPlayStrategy(sortlist[idx]);
            return true;
        }
        /* 下一曲: auto 为 true 表示播放结束后的自动切换 */
        function playNext(auto) {
            var l=sortlist.length;
            if(l<=0) {
                return false;
            }
            if(auto===true && playMode===2) {
                /* 单曲循环: 重播当前项 */
                position=0;
                play();
                return true;
            }
            var next=playingIndex+1;
            if(next<l) {
                return playIndex(next);
            }
            if(playMode===1) {
                /* 顺序播放: 自动切换时停止 */
                if(auto===true) {
                    stop();
                    Assist.dlog("播放","顺序播放结束");
                }
                return false;
            }
            if(playMode===0) {
                /* 随机播放: 重新打乱后从头播放 */
                sortlist=shuffleList(sortlist);
            }
            return playIndex(0);
        }
        /* 上一曲 */
        function playPrev() {
            var l=sortlist.length;
            if(l<=0) {
                return false;
            }
            var prev=playingIndex-1;
            if(prev<0) {
                if(playMode===1) {
                    return false;
                }
                prev=l-1;
            }
            return playIndex(prev);
        }
        /* 停止播放: 进入停止态并把进度归零, 队列与当前播放项保留;
         * 与暂停的区别是暂停记住进度, 停止回到开头 */
        function stopPlayback() {
            if(playingWhich==="") {
                return false;
            }
            GlobalFileStorage.setPlayPosition(0);
            position=0;
            stop();
            Assist.dlog("播放","停止播放: ",playingWhich);
            return true;
        }
        /* 切换播放顺序: 切到随机时立即打乱当前队列 */
        function setPlayMode(mode) {
            Assist.dlog("播放","切换播放顺序: ",mode);
            playMode=mode;
            if(mode===0) {
                sortlist=shuffleList(sortlist);
                syncPlayingIndex();
            }
            syncPlayState();
            Assist.dlog("播放","播放顺序: ",mode);
        }
        /* 打乱列表顺序 */
        function shuffleList(v) {
            var res=v.slice();
            for(var i=res.length-1;i>0;i--) {
                var j=Math.floor(Math.random()*(i+1));
                var tmp=res[i];
                res[i]=res[j];
                res[j]=tmp;
            }
            return res;
        }
        /* 当前播放项在队列中的下标, 未找到返回 -1 */
        function indexOfPlaying() {
            var l=sortlist.length;
            for(var i=0;i<l;i++) {
                if(sortlist[i].absfpath===playingWhich) {
                    return i;
                }
            }
            return -1;
        }
        /* 同步当前播放项下标 */
        function syncPlayingIndex() {
            playingIndex=indexOfPlaying();
            return playingIndex;
        }
        /* 从播放队列中移除单项 */
        function removeItem(which) {
            Assist.dlog("队列","从队列移除: ",which.absfpath);
            var asl=[];
            var l=sortlist.length;
            for(var i=0;i<l;i++) {
                if(sortlist[i].absfpath!==which.absfpath) {
                    asl.push(sortlist[i]);
                }
            }
            sortlist=asl;
            syncPlayingIndex();
            syncPlayState();
        }
        /* 清空播放队列, 保留当前正在播放的项 */
        function clearList() {
            Assist.dlog("队列","清空队列: 清空 ",sortlist.length," 项, 保留当前播放项");
            var keep=[];
            var l=sortlist.length;
            for(var i=0;i<l;i++) {
                if(sortlist[i].absfpath===playingWhich) {
                    keep.push(sortlist[i]);
                }
            }
            sortlist=keep;
            syncPlayingIndex();
            syncPlayState();
        }
        /* 把本模块的播放状态推到枢纽, 供其它模块读取 */
        function syncPlayState() {
            GlobalFileStorage.setPlayState(sortlist,playingWhich,playingIndex,playMode);
            syncPlayingInfo();
        }
        /* 刷新播放栏显示的曲名与歌手: 取当前播放项, 找不到时清空 */
        function syncPlayingInfo() {
            var idx=indexOfPlaying();
            if(idx<0) {
                playingTitle="";
                playingSinger="";
                return false;
            }
            var one=sortlist[idx];
            playingTitle=(one["songname"]===undefined? "":one["songname"]);
            playingSinger=(one["singer"]===undefined? "":one["singer"]);
            return true;
        }
        /* 把播放进度推到枢纽: 落盘与断点恢复都从枢纽取 */
        function syncPlayPosition(ms) {
            GlobalFileStorage.setPlayPosition(ms);
        }
        /* 断点恢复: 校验队列与当前播放项后加载音频, 不自动播放;
         * 在线条目只要地址仍在就恢复, 真正的可用性交给播放器报错 */
        function restoreFromState() {
            var st=GlobalFileStorage.playState;
            sortlist=st.sortlist;
            playingWhich=st.playingWhich;
            playingIndex=st.playingIndex;
            playMode=st.playMode;
            var one=playingEntry();
            var usable=false;
            if(playingWhich!=="") {
                if(one!==null) {
                    usable=playbackOk(one);
                } else {
                    usable=AppFileHelper.existsFile(playingWhich);
                }
            }
            if(usable===false) {
                /* 上次的音频已不存在: 清掉当前播放项, 队列保留 */
                Assist.dwarn("播放","断点恢复失败: 上次的音频不可用, 已清掉当前播放项, 队列保留");
                playingWhich="";
                playingIndex=-1;
                syncPlayState();
                return false;
            }
            Assist.dlog("播放","断点恢复: 队列 ",sortlist.length," 项, 当前 ",playingWhich);
            pendingRestore=true;
            syncPlayingInfo();
            source=(one!==null? playbackTarget(one):playingWhich);
            return true;
        }
        /* 在线清单就绪后校正队列里的在线条目: 曲名与歌手一律以清单为准,
         * 因此清单就绪前按地址末段显示的临时名称会被改回清单值;
         * 下载到本地再播的条目 absfpath 是本地路径, 按条目的在线标识查,
         * 同时补齐清单与已播放缓存里的大小与时长, 列表与面板据此显示 */
        function refreshOnlineTitles() {
            var l=sortlist.length;
            var res=sortlist.slice();
            var changed=false;
            for(var i=0;i<l;i++) {
                var one=res[i];
                if(one===undefined || one===null || one["online"]!==true) {
                    continue;
                }
                var e=(Server.isOnlineKey(one["absfpath"])===true
                       ? Server.onlineEntryOfKey(one["absfpath"])
                       : Server.onlineEntryOfId(one["onlineId"]));
                if(e===null) {
                    continue;
                }
                if(one["songname"]!==e["songname"] || one["singer"]!==e["singer"]) {
                    one["songname"]=e["songname"];
                    one["singer"]=e["singer"];
                    changed=true;
                }
                if(e["cover"]!=="" && one["cover"]!==e["cover"]) {
                    one["cover"]=e["cover"];
                    changed=true;
                }
                if(!(one["duration"]>0) && e["duration"]>0) {
                    one["duration"]=e["duration"];
                    changed=true;
                }
                if(!(one["size"]>0) && e["size"]>0) {
                    one["size"]=e["size"];
                    changed=true;
                }
            }
            if(changed===true) {
                sortlist=res;
                /* 推回枢纽让面板与落盘拿到校正后的条目 */
                syncPlayState();
                Assist.dlog("在线","按清单校正队列里的在线条目");
            }
            return changed;
        }
        /* 从枢纽取回播放状态: 值不同才覆盖, 避免与推送动作形成回环 */
        function updateFromPlayState() {
            var st=GlobalFileStorage.playState;
            if(st.sortlist!==sortlist) {
                sortlist=st.sortlist;
            }
            if(st.playingWhich!==playingWhich) {
                playingWhich=st.playingWhich;
            }
            if(st.playingIndex!==playingIndex) {
                playingIndex=st.playingIndex;
            }
            if(st.playMode!==playMode) {
                playMode=st.playMode;
            }
            syncPlayingInfo();
        }
    }

    /* 系统托盘: 由 C++ 侧的 SystemTrayHelper 承载, 图标与菜单都在那边构建;
     * 这里接住菜单发出的各个意图, 并把播放状态, 桌面歌词与窗口可见性推回去 */
    Connections {
        target: SystemTray;
        function onToggleRequested() {
            window.toggleShown();
        }
        function onPlayPauseRequested() {
            if(player.playing) {
                player.pause();
            } else {
                player.play();
            }
        }
        function onPreviousRequested() {
            player.playPrev();
        }
        function onNextRequested() {
            player.playNext(false);
        }
        function onPlayModeRequested(mode) {
            player.setPlayMode(mode);
        }
        function onLikeRequested() {
            window.toggleTrayLike();
        }
        function onDesktopLyricsRequested() {
            window.toggleDesktopLyrics();
        }
        /* 托盘里的锁定开关: 锁上后悬浮窗鼠标穿透, 只能从这里或设置页解锁 */
        function onDesktopLyricsLockRequested() {
            window.setDesktopLyricsLocked(GlobalFileStorage.desktopLyricsLocked()!==true);
        }
        /* 静音: 零音量与静音前音量之间切换, 音频输出经播放条的滑块绑定自动跟随 */
        function onMuteRequested() {
            window.toggleMute();
        }
        /* 托盘里直接打开常用页面: 窗口收起时先把它叫回来, 再跳页 */
        function onLyricsPageRequested() {
            window.revealForPage();
            lyricsSubTab.tshow();
        }
        function onSettingsRequested() {
            window.revealForPage();
            mainArea.jump2(mainArea_SettingsPage);
        }
        function onThemeRequested() {
            window.revealForPage();
            mainArea.jump2(mainArea_ThemePage);
        }
        function onAboutRequested() {
            window.revealForPage();
            mainArea.jump2(mainArea_SettingsPage);
            mainArea_SettingsPage.setTab("about");
        }
        function onQuitRequested() {
            /* 托盘退出不走窗口关闭, 还挂着的桌面歌词位置先补写一次再结束进程 */
            if(desktopLyricsPosTimer.running===true) {
                desktopLyricsPosTimer.stop();
                window.saveDesktopLyricsPos();
            }
            Qt.exit(0);
        }
    }
    /* 托盘菜单的动态文案: 曲目与歌手, 播放状态, 是否有当前项, 是否已喜欢,
     * 当前播放顺序, 桌面歌词是否在显示与窗口可见性; 只推状态, 判定都在 C++ 侧做 */
    function syncTrayMenu() {
        var title=String(player.playingTitle);
        var singer=String(player.playingSinger);
        var info="";
        if(title!=="") {
            info=(singer===""? title:title+" - "+singer);
        }
        var hasTrack=(player.playingWhich!==undefined && player.playingWhich!=="");
        var liked=(hasTrack && GlobalFileStorage.isLiked(player.playingWhich)===true);
        SystemTray.syncMenu(info,(player.playing===true),hasTrack,liked,
                            (player.playMode===undefined? 1:player.playMode),
                            (window.visible===true),(desktopLyrics.visible===true),
                            (GlobalFileStorage.desktopLyricsLocked()===true),
                            Math.round(Number(window.outputVolume)));
    }
    /* 托盘里的喜欢开关: 与播放栏走同一个存储入口, 取反后立即回推菜单 */
    function toggleTrayLike() {
        if(player.playingWhich===undefined || player.playingWhich==="") {
            return;
        }
        var next=(GlobalFileStorage.isLiked(player.playingWhich)!==true);
        GlobalFileStorage.setLiked(player.playingWhich,next);
        window.syncTrayMenu();
    }
    /* 播放状态一变就回推一次, 托盘菜单因此在打开前就已是最新 */
    Connections {
        target: player;
        function onPlayingChanged() {
            window.syncTrayMenu();
        }
        function onPlayingTitleChanged() {
            window.syncTrayMenu();
        }
        function onPlayingSingerChanged() {
            window.syncTrayMenu();
        }
        function onPlayModeChanged() {
            window.syncTrayMenu();
        }
    }
    /* 喜欢可能在播放栏, 各页面或托盘里被改: 存储里的喜欢清单一变就回推一次,
     * 否则在播放栏点过喜欢之后, 托盘菜单仍写着"喜欢" */
    Connections {
        target: GlobalFileStorage;
        function onLikedFilesChanged() {
            window.syncTrayMenu();
        }
    }
    /* 桌面并集: 所有屏幕的外接矩形. 夹取按它算, 因此窗口可以跨相邻显示器拖动,
     * 但任何一条边都不会越过桌面的最外沿 (上, 下, 左, 右) */
    function desktopBounds() {
        var list=Qt.application.screens;
        if(list===undefined || list===null || list.length<=0) {
            return null;
        }
        /* Qt 6 的屏幕信息只有 virtualX/virtualY, 没有 x/y; 逐块取有效坐标, 避免 NaN 进入夹取 */
        var left=NaN;
        var top=NaN;
        var right=NaN;
        var bottom=NaN;
        for(var i=0;i<list.length;i++) {
            var s=list[i];
            var sx=(s.virtualX!==undefined? s.virtualX:s.x);
            var sy=(s.virtualY!==undefined? s.virtualY:s.y);
            if(!Number.isFinite(sx) || !Number.isFinite(sy)
               || !Number.isFinite(s.width) || !Number.isFinite(s.height)) {
                continue;
            }
            var sr=sx+s.width;
            var sb=sy+s.height;
            if(!Number.isFinite(left) || sx<left) { left=sx; }
            if(!Number.isFinite(top) || sy<top) { top=sy; }
            if(!Number.isFinite(right) || sr>right) { right=sr; }
            if(!Number.isFinite(bottom) || sb>bottom) { bottom=sb; }
        }
        if(!Number.isFinite(left) || !Number.isFinite(top)
           || !Number.isFinite(right) || !Number.isFinite(bottom)) {
            return null;
        }
        return ({"x":left,"y":top,"w":right-left,"h":bottom-top});
    }
    /* 窗口边界夹取: 主窗口与悬浮歌词共用; 最大化与全屏交给窗口管理器, 不夹.
     * 夹取本身会改 x/y, 用 clamping 标记挡住由此触发的再次夹取, 避免递归 */
    property bool clampingMainWindow: false;
    function clampMainWindowToScreen() {
        if(window.visible!==true || window.clampingMainWindow===true) {
            return false;
        }
        if(window.visibility===Window.Maximized || window.visibility===Window.FullScreen) {
            return false;
        }
        var b=window.desktopBounds();
        if(b===null) {
            Assist.dlog("界面","主窗口夹取跳过: desktopBounds 为空");
            return false;
        }
        if(!Number.isFinite(b.x) || !Number.isFinite(b.y)
           || !Number.isFinite(b.w) || !Number.isFinite(b.h)) {
            return false;
        }
        /* 桌面比窗口还小时, 右下边界会小于左上边界, 下界先夹一次, 保证不翻到桌面外 */
        var maxX=b.x+Math.max(0,b.w-window.width);
        var maxY=b.y+Math.max(0,b.h-window.height);
        var x=Math.min(Math.max(window.x,b.x),maxX);
        var y=Math.min(Math.max(window.y,b.y),maxY);
        if(!Number.isFinite(x) || !Number.isFinite(y)) {
            return false;
        }
        if(x===window.x && y===window.y) {
            return false;
        }
        window.clampingMainWindow=true;
        window.x=x;
        window.y=y;
        window.clampingMainWindow=false;
        Assist.dlog("界面","主窗口夹取: 从 ",window.x,",",window.y," 到 ",x,",",y,
                     ", 桌面 ",b.x,",",b.y,",",b.w,"x",b.h,", 窗口 ",window.width,"x",window.height);
        return true;
    }
    /* 窗口级过渡: 只动内容层的 opacity 与 scale, 不改窗口几何, 避免与系统的
     * 最小化/最大化动画互相打架; 总开关关闭时一律瞬时, 行为与没有过渡时一致 */
    function enterWindowMotion() {
        if(Motion.active!==true) {
            window.contentItem.opacity=1;
            window.contentItem.scale=1;
            return;
        }
        window.contentItem.opacity=0;
        window.contentItem.scale=0.94;
        windowEnterAnim.restart();
        Assist.dlog("界面","窗口进场过渡");
    }
    /* 最大化/还原/全屏/从最小化恢复: 做一次轻微的放大进场, 不重新淡入整页 */
    function popWindowMotion() {
        if(Motion.active!==true) {
            window.contentItem.scale=1;
            return;
        }
        windowPopAnim.restart();
        Assist.dlog("界面","窗口状态切换过渡");
    }
    /* 托盘里跳到某个页面: 窗口收起或最小化时先把主窗口叫回来 */
    function revealForPage() {
        if(window.visible!==true) {
            window.show();
            window.enterWindowMotion();
        } else if(window.visibility===Window.Minimized) {
            window.showNormal();
            window.popWindowMotion();
        }
        window.raise();
        window.requestActivate();
        window.syncTrayMenu();
    }
    /* 静音切换: 只改存储音量, 播放条滑块与音频输出都跟着这条链走 */
    function toggleMute() {
        var cur=Math.round(Number(window.outputVolume));
        if(cur<=0) {
            var back=Math.round(Number(GlobalFileStorage.lastVolume()));
            GlobalFileStorage.setVolume(back>0? back:50);
            Assist.dlog("播放","取消静音, 恢复音量: ",(back>0? back:50));
        } else {
            GlobalFileStorage.setLastVolume(cur);
            GlobalFileStorage.setVolume(0);
            Assist.dlog("播放","静音, 静音前音量: ",cur);
        }
        window.syncTrayMenu();
    }
    /* 自行发起的最小化: 先做一次收缩动画再交给系统, 过渡关闭时直接最小化 */
    function minimizeAnimated() {
        if(Motion.active!==true) {
            window.showMinimized();
            return;
        }
        windowShrinkAnim.restart();
    }
    function exitWindowMotion(done) {
        if(Motion.active!==true) {
            window.contentItem.opacity=1;
            window.contentItem.scale=1;
            done();
            return;
        }
        windowExitAnim.targetDone=done;
        windowExitAnim.restart();
    }
    /* 收起与展开的唯一开关: 托盘图标走这一条路径;
     * 任务栏按钮交给系统自己最小化与还原, 不再在这里劫持 */
    function toggleShown() {
        if(window.visible===true && window.visibility!==Window.Minimized) {
            /* 收进托盘也走退出动画, 与关闭按钮保持一致 */
            window.exitWindowMotion(function() { window.hide(); });
            return;
        }
        if(window.visibility===Window.Maximized) {
            window.showMaximized();
        } else if(window.visibility===Window.Minimized) {
            window.showNormal();
        } else {
            window.show();
        }
        window.enterWindowMotion();
        window.raise();
        window.requestActivate();
    }
    /* 任务栏按钮交给系统: 按下即最小化到任务栏, 再按恢复, 与普通应用一致;
     * 收进托盘只经托盘图标、关闭按钮与托盘菜单, 不在系统最小化上做劫持 */
    onVisibilityChanged: (visibility)=> {
        /* 进场动画正在跑时不再叠一次放大: 两者都改 scale, 会互相打断 */
        if(windowEnterAnim.running===true) {
            return;
        }
        /* 最大化, 还原与全屏之间的切换做一次轻微放大; 最小化交给系统动画 */
        if(visibility===Window.Maximized || visibility===Window.FullScreen
           || (visibility===Window.Windowed && window.visible===true)) {
            window.popWindowMotion();
        }
        /* 从最大化或全屏还原时窗口尺寸变了, 位置可能落在屏外, 等这一帧几何落定再夹 */
        if(visibility===Window.Windowed && window.visible===true) {
            Qt.callLater(function() {
                window.clampMainWindowToScreen();
            });
        }
    }
    onClosing: (close)=> {
        /* 有托盘可收时才把关闭改成隐藏, 否则按正常退出处理 */
        if (SystemTray.visible()===true) {
            close.accepted=false;
            window.exitWindowMotion(function() { window.hide(); });
        }
    }
    /* 窗口显隐与音量一变就回推托盘菜单的文案(静音项与窗口项都跟着变) */
    onVisibleChanged: {
        window.syncTrayMenu();
    }
    onOutputVolumeChanged: {
        window.syncTrayMenu();
    }

    /* 窗口级动画本体: 只读写内容层, 不触碰窗口几何 */
    ParallelAnimation {
        id: windowEnterAnim;
        NumberAnimation {
            target: window.contentItem;
            property: "opacity";
            from: 0;
            to: 1;
            duration: Motion.slow;
            easing.type: Motion.easeEnter;
        }
        NumberAnimation {
            target: window.contentItem;
            property: "scale";
            from: 0.94;
            to: 1;
            duration: Motion.slow;
            easing.type: Motion.easeEnter;
        }
    }
    ParallelAnimation {
        id: windowExitAnim;
        /* 退出动画结束后要执行的动作: 由调用方给出, 通常是把窗口隐藏 */
        property var targetDone: null;
        NumberAnimation {
            target: window.contentItem;
            property: "opacity";
            from: 1;
            to: 0;
            duration: Motion.fast;
            easing.type: Motion.easeExit;
        }
        NumberAnimation {
            target: window.contentItem;
            property: "scale";
            from: 1;
            to: 0.94;
            duration: Motion.fast;
            easing.type: Motion.easeExit;
        }
        onFinished: {
            var done=windowExitAnim.targetDone;
            windowExitAnim.targetDone=null;
            window.contentItem.opacity=1;
            window.contentItem.scale=1;
            if(typeof done==="function") {
                done();
            }
        }
    }
    NumberAnimation {
        id: windowPopAnim;
        target: window.contentItem;
        property: "scale";
        from: 0.96;
        to: 1;
        duration: Motion.base;
        easing.type: Motion.easeEnter;
    }
    SequentialAnimation {
        id: windowShrinkAnim;
        NumberAnimation {
            target: window.contentItem;
            property: "opacity";
            from: 1;
            to: 0;
            duration: Motion.fast;
            easing.type: Motion.easeExit;
        }
        ScriptAction {
            script: {
                window.showMinimized();
                window.contentItem.opacity=1;
            }
        }
    }
    /* 移动或缩放停手后夹一次: 系统拖动过程中不夹, 否则会与窗口管理器抢位置而抖动 */
    Timer {
        id: windowClampDebounce;
        interval: 150;
        repeat: false;
        onTriggered: {
            Assist.dlog("界面","主窗口停手夹取计时触发: ",window.x,",",window.y);
            window.clampMainWindowToScreen();
        }
    }
    /* 兜底: 显示器热插拔或布局变化后, 半秒内把主窗口拉回屏内 */
    Timer {
        id: windowClampTick;
        interval: 500;
        repeat: true;
        running: (window.visible===true);
        onTriggered: {
            window.clampMainWindowToScreen();
        }
    }
    onXChanged: {
        if(window.clampingMainWindow!==true && window.visible===true) {
            Assist.dlog("界面","主窗口 x 变化: ",window.x,",",window.y);
            windowClampDebounce.restart();
        }
    }
    onYChanged: {
        if(window.clampingMainWindow!==true && window.visible===true) {
            Assist.dlog("界面","主窗口 y 变化: ",window.x,",",window.y);
            windowClampDebounce.restart();
        }
    }
    onWidthChanged: {
        if(window.clampingMainWindow!==true && window.visible===true) {
            windowClampDebounce.restart();
        }
    }
    onHeightChanged: {
        if(window.clampingMainWindow!==true && window.visible===true) {
            windowClampDebounce.restart();
        }
    }
    /* 窗口边框拖拽 */
    MouseArea {
        anchors {left:parent.left; right:parent.right; top: parent.top;}
        height: Define.edgeMouseAreaD;
        cursorShape: Qt.SizeVerCursor;
        onPressed: window.startSystemResize(Qt.TopEdge);
    }
    MouseArea {
        anchors {left:parent.left; right:parent.right; bottom:parent.bottom;}
        height: Define.edgeMouseAreaD;
        cursorShape: Qt.SizeVerCursor;
        onPressed: window.startSystemResize(Qt.BottomEdge);
    }
    MouseArea {
        anchors {left:parent.left; top:parent.top; bottom:parent.bottom;}
        width: Define.edgeMouseAreaD;
        cursorShape: Qt.SizeHorCursor;
        onPressed: window.startSystemResize(Qt.LeftEdge);
    }
    MouseArea {
        anchors {right:parent.right; top:parent.top; bottom:parent.bottom;}
        width: Define.edgeMouseAreaD;
        cursorShape: Qt.SizeHorCursor;
        onPressed: window.startSystemResize(Qt.RightEdge);
    }
    MouseArea {
        anchors {left:parent.left; top:parent.top;}
        width: Define.cornerMouseAreaD;
        height: Define.cornerMouseAreaD;
        cursorShape: Qt.SizeFDiagCursor;
        onPressed: window.startSystemResize(Qt.LeftEdge | Qt.TopEdge);
    }
    MouseArea {
        anchors {right:parent.right; top:parent.top;}
        width: Define.cornerMouseAreaD;
        height: Define.cornerMouseAreaD;
        cursorShape: Qt.SizeBDiagCursor;
        onPressed: window.startSystemResize(Qt.RightEdge | Qt.TopEdge);
    }
    MouseArea {
        anchors {left:parent.left; bottom:parent.bottom;}
        width: Define.cornerMouseAreaD;
        height: Define.cornerMouseAreaD;
        cursorShape: Qt.SizeBDiagCursor;
        onPressed: window.startSystemResize(Qt.LeftEdge | Qt.BottomEdge);
    }
    MouseArea {
        anchors {right:parent.right; bottom:parent.bottom;}
        width: Define.cornerMouseAreaD;
        height: Define.cornerMouseAreaD;
        cursorShape: Qt.SizeFDiagCursor;
        onPressed: window.startSystemResize(Qt.RightEdge | Qt.BottomEdge);
    }

    /* 主页面容器 */
    Rectangle {
        id: canvas;
        anchors.fill: parent;
        topLeftRadius: Define.windowRadius;
        topRightRadius: Define.windowRadius;
        bottomLeftRadius: Define.windowRadius;
        bottomRightRadius: Define.windowRadius;
        border.width: 0.5;
        border.color: Define.windowBorderColor;
        color: Define.canvasColor;
        /* 拖动窗口 */
        MouseArea {
            id: canvasDrag;
            anchors.fill: parent;
            anchors.margins: Define.edgeMouseAreaD;
            acceptedButtons: Qt.LeftButton;
            onPressed: (mouse)=> {
                var mx=mouse.x;
                var my=mouse.y;
                var d=Define.windowPadding-Define.edgeMouseAreaD;
                if(mx<d || my<d || mx>(leftSidebar.width+mainArea.width+d) || my>(leftSidebar.height+d)) {
                    Assist.dlog("界面","画布边缘发起系统移动: ",window.x,",",window.y);
                    window.startSystemMove();
                }
            }
        }
        Rectangle {
            id: leftSidebar;
            anchors {left:parent.left; top:parent.top; bottom:parent.bottom;}
            anchors.leftMargin: Define.windowPadding;
            anchors.topMargin: Define.windowPadding;
            anchors.bottomMargin: Define.windowPadding;
            topLeftRadius: Define.mainAreaRaduis;
            topRightRadius: Define.mainAreaRaduis;
            bottomLeftRadius: Define.mainAreaRaduis;
            bottomRightRadius: Define.mainAreaRaduis;
            clip: true;
            property int bigWidth: 220;
            property int smallWidth: 75;
            /* 展开状态取自存储单例的界面状态, 改动只经存储接口写回, 因此重启后保持上次的状态 */
            property bool spreaded: GlobalFileStorage.uiState.leftSidebarSpreaded;
            width: (spreaded? bigWidth: smallWidth);
            color: Define.leftSidebarColor;
            function spread(b=true) {
                if(b===spreaded) {
                    return;
                }
                Assist.dlog("界面","左侧栏展开状态: ",b);
                GlobalFileStorage.setLeftSidebarSpreaded(b);
            }
            /* 左侧栏的右边框拖拽 */
            MouseArea {
                anchors {right:parent.right; top:parent.top; bottom:parent.bottom;}
                width: 5;
                cursorShape: Qt.SizeHorCursor;
                property int dragStartX: 0;
                property int dragEndX: 0;
                onPressed: (mouse)=> {
                    dragStartX=mouse.x;
                }
                onPositionChanged: (mouse)=> {
                    dragEndX=mouse.x;
                }
                onReleased: {
                    if(dragEndX<dragStartX && parent.spreaded) {
                        parent.spread(false);
                    } else if(dragEndX>dragStartX && !parent.spreaded) {
                        parent.spread(true);
                    }
                }
            }
            property var svg2obj: ({
                "profile" : mainArea_ProfilePage,
                "home" : mainArea_HomePage,
                "likedlist" : mainArea_LikedPage,
                "recentlist" : mainArea_RecentPage,
                "locallist" : mainArea_LocalPage,
                "settings" : mainArea_SettingsPage,
                "theme" : mainArea_ThemePage
            });
            Rectangle {
                id: leftSidebarHeader;
                anchors {left:parent.left; right:parent.right; top:parent.top;}
                height: 65;
                topLeftRadius: Define.mainAreaRaduis;
                topRightRadius: Define.mainAreaRaduis;
                bottomLeftRadius: Define.mainAreaRaduis;
                bottomRightRadius: Define.mainAreaRaduis;
                color: Define.leftSidebarHeaderColor;
                Row {
                    anchors {top:parent.top; bottom:parent.bottom;}
                    x: (leftSidebar.spreaded? Define.windowPadding*2:(leftSidebarHeader.width-width)/2);
                    /* 展开与折叠过渡: 只动 x, 宽度与内边距保持原样不参与动画 */
                    Behavior on x {
                        NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
                    }
                    topPadding: 10;
                    spacing: 10;
                    CustomButtonA {
                        height: 50;
                        width: height;
                        transEnabled: false;
                        onClicked: {
                            mainArea.jump2(leftSidebar.svg2obj["profile"]);
                        }
                        background: Item {
                            anchors.fill: parent;
                            /* 未登录: 亮灰底圆加未登录字样, 不再借用应用图标 */
                            Rectangle {
                                anchors.fill: parent;
                                radius: height/2;
                                color: Define.hoverDarkColor;
                                border.color: Define.subGrey;
                                border.width: 0.5;
                                visible: (Account.loggedIn!==true);
                                Text {
                                    anchors.centerIn: parent;
                                    text: "未登录";
                                    font.pixelSize: 10;
                                    color: Define.btnIconColor;
                                }
                            }
                            /* 已登录: 缓存的 QQ 头像小图, 非纯数字 QQ 邮箱时回退应用图标 */
                            Image {
                                anchors.fill: parent;
                                id: userAvatar;
                                visible: (Account.loggedIn===true);
                                source: (Account.avatarSource(Define.avatarSpecSmall)===""
                                         ? "qrc:/favicon.png":Account.avatarSource(Define.avatarSpecSmall));
                                fillMode: Image.PreserveAspectCrop;
                                layer.enabled: true;
                                layer.effect: MultiEffect {
                                    maskEnabled: true;
                                    maskSource: userAvatarMasker;
                                }
                                Item {
                                    id: userAvatarMasker;
                                    anchors.fill: parent;
                                    visible: false;
                                    layer.enabled: true;
                                    Rectangle {
                                        anchors.fill: parent;
                                        radius: height/2;
                                        border.color: Define.subGrey;
                                        border.width: 0.5;
                                    }
                                }
                            }
                        }
                    }
                    Column {
                        anchors {top:parent.top; bottom:parent.bottom;}
                        anchors.topMargin: 15;
                        spacing: 5;
                        visible: leftSidebar.spreaded;
                        Text {
                            color: Define.textColor;
                            id: userName;
                            /* 登录后直接显示邮箱地址, 未登录显示未登录; 过长时右侧省略 */
                            text: (Account.loggedIn===true? Account.email:"未登录");
                            font.pixelSize: 13;
                            width: 130;
                            elide: Text.ElideRight;
                        }
                        /* 等级徽标与等级文本并排: 徽标按累计听歌时长换算的等级取档,
                          * 未登录时按最低档显示, 即 vip1 徽标与 Lv.0 文案 */
                        Row {
                            spacing: 4;
                            CustomButtonA {
                                id: userVIP;
                                icon.source: (Account.loggedIn===true
                                              ? Account.levelIconOf(Account.levelOf(Account.totalListenSeconds))
                                              :"qrc:/assets/iconfont/vip/vip1.svg");
                                icon.color: Define.vipRed;
                                transEnabled: false;
                                hoverHandlerEnabled: false;
                            }
                            Text {
                                color: Define.textColor;
                                id: userLevel;
                                /* 登录后按累计听歌时长换算的等级, 未登录显示最低档 */
                                text: "Lv."+String(Account.loggedIn===true
                                                   ? Account.levelOf(Account.totalListenSeconds)
                                                   :0);
                                anchors.verticalCenter: parent.verticalCenter;
                                font.pixelSize: 13;
                            }
                        }
                    }
                }
            }
            Rectangle {
                id: leftSidebarBody;
                anchors {top:leftSidebarHeader.bottom; bottom:leftSidebarFoot.top; left:parent.left; right:parent.right;}
                color: Define.canvasColor;
                property var svg2obj: parent.svg2obj;
                Column {
                    anchors.fill: parent;
                    anchors.topMargin: 10;
                    anchors.rightMargin: Define.windowPadding;
                    spacing: 1;
                    Repeater {
                        model: ListModel {
                            ListElement {svgname:"home"; title:"首页推荐"}
                            ListElement {svgname:"likedlist"; title:"我的喜欢"}
                            ListElement {svgname:"recentlist"; title:"最近播放"}
                            ListElement {svgname:"locallist"; title:"本地和下载"}
                        }
                        delegate: CustomButtonA {
                            height: 50;
                            x: (leftSidebar.spreaded? Define.windowRadius:(parent.width-width)/2);
                            /* 展开与折叠过渡: 图标行只滑动位置, 按钮宽度直接切到新档 */
                            Behavior on x {
                                NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
                            }
                            width: (leftSidebar.spreaded? (parent.width-Define.windowRadius*2):height);
                            property var obj2: leftSidebar.svg2obj[svgname];
                            transEnabled: false;
                            background: Rectangle {
                                anchors.fill: parent;
                                color: (obj3.visible? (Define.choseDarkColor):(hovered? Define.hoverDarkColor:Define.canvasColor));
                                radius: 10;
                                property var obj3: parent.obj2;
                                Row {
                                    anchors.verticalCenter: parent.verticalCenter;
                                    x: (leftSidebar.spreaded? Define.windowRadius*2:(parent.width-width)/2);
                                    Behavior on x {
                                        NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
                                    }
                                    spacing: 8;
                                    property var obj4: parent.obj3;
                                    ColorImage  {
                                        anchors.verticalCenter: parent.verticalCenter;
                                        width: 25;
                                        height: 25;
                                        source: `qrc:/assets/iconfont/leftsidebar/${svgname}`+(parent.obj4.visible? "_ed":"")+".svg";
                                        color: Define.btnIconColor;
                                    }
                                    Text {
                                        color: Define.textColor;
                                        anchors.verticalCenter: parent.verticalCenter;
                                        text: title;
                                        font.pixelSize: 14;
                                        visible: leftSidebar.spreaded;
                                    }
                                }
                            }
                            onClicked: {
                                mainArea.jump2(obj2);
                            }
                        }
                    }
                }
            }
            Rectangle {
                id: leftSidebarFoot;
                anchors {bottom:parent.bottom; left:parent.left;}
                anchors.bottomMargin: Define.windowPadding;
                width: (parent.width-Define.windowPadding);
                height: 25;
                color: Define.canvasColor;
                Row {
                    anchors.verticalCenter: parent.verticalCenter;
                    anchors.leftMargin: Define.windowPadding;
                    x: (leftSidebar.spreaded? (Define.windowPadding*2):(parent.width-width)/2);
                    Behavior on x {
                        NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
                    }
                    spacing: 20;
                    CustomButtonA {
                        icon.source: `qrc:/assets/iconfont/leftsidebar/spread${leftSidebar.spreaded? "ed":""}.svg`;
                        onClicked: {
                            leftSidebar.spread(!leftSidebar.spreaded);
                        }
                    }
                    CustomButtonA {
                        icon.source: "qrc:/assets/iconfont/leftsidebar/settings.svg";
                        visible: leftSidebar.spreaded;
                        onClicked: {
                            mainArea.jump2(leftSidebar.svg2obj["settings"]);
                        }
                    }
                    CustomButtonA {
                        icon.source: "qrc:/assets/iconfont/leftsidebar/theme.svg";
                        visible: leftSidebar.spreaded;
                        onClicked: {
                            mainArea.jump2(leftSidebar.svg2obj["theme"]);
                        }
                    }
                }
            }
        }
        Rectangle {
            id: topNavBar;
            anchors {left:leftSidebar.right;right:parent.right; top:parent.top;}
            anchors.topMargin: Define.windowPadding;
            anchors.rightMargin: Define.windowPadding;
            height: 65;
            topLeftRadius: Define.mainAreaRaduis;
            topRightRadius: Define.mainAreaRaduis;
            bottomLeftRadius: Define.mainAreaRaduis;
            bottomRightRadius: Define.mainAreaRaduis;
            color: Define.topNavBarColor;
            /* 拖动窗口 */
            MouseArea {
                id: topNavBarDrag;
                anchors.fill: parent;
                acceptedButtons: Qt.LeftButton;
                property bool isDragging: false;
                onPressed: {
                    isDragging=false;
                }
                onPositionChanged: {
                    if (pressed && (!isDragging)) {
                        isDragging=true;
                        Assist.dlog("界面","顶栏发起系统移动: ",window.x,",",window.y);
                        window.startSystemMove();
                    }
                }
                onDoubleClicked: {
                    if (!isDragging) {
                        if (window.visibility !== Window.Maximized) {
                            window.showMaximized();
                        } else {
                            window.showNormal();
                        }
                    }
                }
            }
            property int rowsTopMargin: 10;
            property int rowsHeight: 30;
            Row {
                id: hisButtons;
                anchors {top:parent.top; left:parent.left;}
                anchors.topMargin: parent.rowsTopMargin;
                leftPadding: 30;
                height: parent.rowsHeight;
                spacing: Define.btnSpacing;
                TopNavBarButton {
                    id: backwardBtn;
                    icon.source: "qrc:/assets/iconfont/topnavbar/backward.svg";
                    icon.color: (mainArea.uhis.length<=0? Define.forbdDarkColor:(hovered&&hoverColorEnabled? Define.btnHoverColor:Define.btnIconColor));
                    transEnabled: mainArea.uhis.length>0;
                    hoverHandlerEnabled: transEnabled;
                    onClicked: {
                        mainArea.undo();
                    }
                }
                TopNavBarButton {
                    id: forwardBtn;
                    icon.source: "qrc:/assets/iconfont/topnavbar/forward.svg";
                    icon.color: (mainArea.rhis.length<=0? Define.forbdDarkColor:(hovered&&hoverColorEnabled? Define.btnHoverColor:Define.btnIconColor));
                    transEnabled: mainArea.rhis.length>0;
                    hoverHandlerEnabled: transEnabled;
                    onClicked: {
                        mainArea.redo();
                    }
                }
                TopNavBarButton {
                    id: refreshBtn;
                    icon.source: "qrc:/assets/iconfont/topnavbar/refresh.svg";
                    onClicked: {
                        mainArea.refresh();
                    }
                }
            }
            Row {
                id: searchArea;
                anchors {top: parent.top; left:hisButtons.right;}
                anchors.topMargin: parent.rowsTopMargin;
                anchors.verticalCenter: parent.verticalCenter;
                leftPadding: 30;
                height: parent.rowsHeight;
                TextField {
                    id: searchInput;
                    width: 200;
                    height: 30;
                    background: Rectangle {
                        color: Define.forbdDarkColor;
                        topLeftRadius: 8;
                        bottomLeftRadius: 8;
                        anchors.fill: parent;
                    }
                    placeholderText: "搜索音乐";
                    /* 回车即搜索当前页面的列表 */
                    onAccepted: {
                        window.doSearch();
                    }
                }
                TopNavBarButton {
                    id: searchBtn;
                    icon.source: "qrc:/assets/iconfont/topnavbar/search.svg";
                    anchors.verticalCenter: searchInput.verticalCenter;
                    transEnabled: false;
                    onClicked: {
                        window.doSearch();
                    }
                    background: Rectangle {
                        color: Define.forbdDarkColor;
                        width: 25;
                        height: 30;
                        topRightRadius: 8;
                        bottomRightRadius: 8;
                        anchors.verticalCenter: parent.verticalCenter;
                    }
                }
            }
            /* 右上角窗口操控栏: 与歌词页共用同一份实现, 两处副本操控同一个窗口 */
            WindowControlBar {
                id: sysButtons;
                theWindow: window;
                anchors {top:parent.top; right:parent.right;}
                anchors.topMargin: parent.rowsTopMargin;
            }
        }
        Rectangle {
            id: mainArea;
            anchors {left:leftSidebar.right; right:parent.right; top:topNavBar.bottom; bottom:playerBar.top;}
            anchors.rightMargin: Define.windowPadding;
            anchors.bottomMargin: Define.windowPadding;
            bottomLeftRadius: Define.mainAreaRaduis;
            bottomRightRadius: Define.mainAreaRaduis;
            color: Define.mainAreaColor;
            clip: true;
            property var uhis: [];
            property var rhis: [];
            property var curr: mainArea_HomePage;
            /* 按当前页反查路由键: 路由表由左侧栏持有, 这里只做反查, 用于把导航位置落盘 */
            function routeKeyOf(which) {
                var t=leftSidebar.svg2obj;
                for(var k in t) {
                    if(t[k]===which) {
                        return k;
                    }
                }
                return "";
            }
            /* 换页: dir 为 1 表示前进, -1 表示后退, 0 表示不区分方向;
             * 过渡只动不透明度与横向位移, 关闭过渡时两者直接取终值 */
            function _show(which,dir) {
                if(curr===which) {
                    return;
                }
                Assist.dlog("界面","换页: ",routeKeyOf(which));
                /* 上一页立即复位: 不留上一次过渡的中间位移与半透明 */
                curr.visible=false;
                curr.motionShift=0;
                curr.opacity=1;
                curr=which;
                curr.visible=true;
                if(Motion.active!==true) {
                    curr.motionShift=0;
                    curr.opacity=1;
                } else {
                    var d=(typeof dir==="number"? dir:0);
                    curr.opacity=0;
                    curr.motionShift=Motion.pageEnterShift(d);
                    pageFadeIn.target=curr;
                    pageSlideIn.target=curr;
                    pageFadeIn.restart();
                    pageSlideIn.restart();
                }
                /* 每次真正换页都把当前页写进界面状态, 供下次启动停在同一页;
                 * 搜索结果页没有路由键, 不进界面状态, 重启后回到发起搜索前的页面 */
                var key=routeKeyOf(which);
                if(key!=="") {
                    GlobalFileStorage.setMainAreaPage(key);
                }
            }
            /* 按存储里的界面状态恢复上次停留的页面: 只换页, 不进历史栈;
             * 启动时不恢复到设置页, 统一回到首页并把存储同步为首页, 避免下次启动又停在设置页 */
            function applyStoredPage() {
                var obj=leftSidebar.svg2obj[GlobalFileStorage.uiState.mainAreaPage];
                if(obj===undefined || obj===null) {
                    Assist.dwarn("界面","恢复页面失败: 存储里的页面键无效: ",GlobalFileStorage.uiState.mainAreaPage);
                    return false;
                }
                if(obj===mainArea_SettingsPage) {
                    Assist.dlog("界面","启动时的页面为设置页, 改为停留首页");
                    GlobalFileStorage.setMainAreaPage("home");
                    obj=mainArea_HomePage;
                }
                _show(obj,0);
                return true;
            }
            function undo() {
                if(uhis.length<=0) {
                    return;
                }
                Assist.dlog("界面","后退");
                var utop=uhis[uhis.length-1];
                var uarr=uhis.slice();
                uarr.pop();
                uhis=uarr;
                var rarr=rhis.slice();
                rarr.push(curr);
                rhis=rarr;
                _show(utop,-1);
            }
            function redo() {
                if(rhis.length<=0) {
                    return;
                }
                Assist.dlog("界面","前进");
                var rtop=rhis[rhis.length-1];
                var rarr=rhis.slice();
                rarr.pop();
                rhis=rarr;
                var uarr=uhis.slice();
                uarr.push(curr);
                uhis=uarr;
                _show(rtop,1);
            }
            function jump2(which) {
                if(curr===which) {
                    return;
                }
                Assist.dlog("界面","页面跳转: ",routeKeyOf(which));
                var uarr=uhis.slice();
                uarr.push(curr);
                uhis=uarr;
                rhis=[];
                _show(which,1);
            }
            function refresh() {
                if(curr!==undefined && curr.refresh) {
                    curr.refresh();
                }
            }
            /* 换页过渡: 只动不透明度与横向位移, 时长与曲线取过渡单例 */
            NumberAnimation {
                id: pageFadeIn;
                property: "opacity";
                to: 1;
                duration: Motion.slow;
                easing.type: Motion.easeEnter;
            }
            NumberAnimation {
                id: pageSlideIn;
                property: "motionShift";
                to: 0;
                duration: Motion.slow;
                easing.type: Motion.easeEnter;
            }
            /* 关闭过渡时把换页可能留下的中间状态复位 */
            Connections {
                target: Motion;
                function onActiveChanged() {
                    if(Motion.active===true) {
                        return;
                    }
                    pageFadeIn.stop();
                    pageSlideIn.stop();
                    curr.opacity=1;
                    curr.motionShift=0;
                }
            }
            MainAreaProfilePage {
                id: mainArea_ProfilePage;
                anchors.fill: parent;
            }
            MainAreaHomePage {
                id: mainArea_HomePage;
                thePlayer: player;
                theMemStorage: memStorage;
                anchors.fill: parent;
                visible: true;
            }
            MainAreaLikedPage {
                id: mainArea_LikedPage;
                thePlayer: player;
                theMemStorage: memStorage;
                anchors.fill: parent;
            }
            MainAreaRecentPage {
                id: mainArea_RecentPage;
                thePlayer: player;
                theMemStorage: memStorage;
                anchors.fill: parent;
            }
            MainAreaLocalPage {
                id: mainArea_LocalPage;
                thePlayer: player;
                theProber: fakePlayer;
                theMemStorage: memStorage;
                anchors.fill: parent;
            }
            MainAreaSettingsPage {
                id: mainArea_SettingsPage;
                /* 桌面歌词分类要调用窗口的锁定, 位置复位与开关 */
                theWindow: window;
                anchors.fill: parent;
            }
            MainAreaThemePage {
                id: mainArea_ThemePage;
                anchors.fill: parent;
            }
            MainAreaResultPage {
                id: mainArea_ResultPage;
                thePlayer: player;
                theMemStorage: memStorage;
                anchors.fill: parent;
                /* 结果页请求回到来源页定位: 先切回来源页, 再让它滚动到该条并高亮 */
                onLocateRequested: (one)=>{
                    var page=mainArea_ResultPage.originPage;
                    if(page===null || page===undefined) {
                        return;
                    }
                    mainArea.undo();
                    page.locateSong(one);
                }
            }
        }
        /* 播放栏 */
        /* 播放栏: 与歌词页共用同一份实现, 卡片式与透明式由 cardStyle 区分 */
        PlayerBar {
            id: playerBar;
            thePlayer: player;
            theProber: fakePlayer;
            theMemStorage: memStorage;
            sidebarSpreaded: leftSidebar.spreaded;
            ownsPlayerSideEffects: true;
            /* 歌词卡片按钮对应桌面悬浮歌词, 点亮状态跟随悬浮窗的真实可见性 */
            lyricsOpened: desktopLyrics.visible;
            anchors {left:leftSidebar.right; right:parent.right; bottom:parent.bottom;}
            anchors.rightMargin: Define.windowPadding;
            anchors.bottomMargin: Define.windowPadding;
            onLyricsOpenerClicked: lyricsSubTab.tshow();
            onDesktopLyricsRequested: window.toggleDesktopLyrics();
            onVolumeMoved: (value)=> {
                window.outputVolume=value;
            }
        }

        /* 播放列表面板: 由播放栏的播放列表按钮呼出 */
        Rectangle {
            id: playingListArea;
            anchors {top:canvas.top; bottom:mainArea.bottom; right: canvas.right;}
            anchors.rightMargin: Define.windowPadding;
            anchors.topMargin: Define.windowPadding;
            topLeftRadius: Define.mainAreaRaduis;
            topRightRadius: Define.mainAreaRaduis;
            bottomLeftRadius: Define.mainAreaRaduis;
            bottomRightRadius: Define.mainAreaRaduis;
            color: Define.mainAreaColor;
            width: 450;
            border.color: Define.subGrey;
            border.width: 1;
            /* 展开与收起过渡: 只动不透明度与横向位移, 宽度不参与动画, 避免布局重算;
             * 收起动画走完才真正不可见, 此后不再接管点击 */
            opacity: (playerBar.listVisible? 1:0);
            visible: (playerBar.listVisible || opacity>0.01);
            Behavior on opacity {
                NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
            }
            transform: Translate {
                id: playingListShift;
                x: (playerBar.listVisible? 0:28);
                Behavior on x {
                    NumberAnimation { duration: Motion.base; easing.type: Motion.easeStandard; }
                }
            }
            /* 收起时复位清空按钮的确认态: 可见性切换发生在这层外壳上, 子项自身恒可见 */
            onVisibleChanged: {
                if(visible!==true) {
                    playingListPanel.resetClearButton();
                }
            }
            PlayingListViewArea {
                id: playingListPanel;
                anchors.fill: parent;
                thePlayer: player;
                theMemStorage: memStorage;
            }
        }
    }
    LyricsSubTab {
        /* 与 canvas 平级的整窗覆盖层: 层级由声明顺序决定, 加载进度条与完成提示仍声明在它之后;
         * 窗口与播放栏从这里注入, 由歌词页自己去操控, 互相之间不引用对方的控件 */
        id: lyricsSubTab;
        theWindow: window;
        thePlayer: player;
        thePlayerBar: playerBar;
        theMemStorage: memStorage;
        theSidebarSpreaded: leftSidebar.spreaded;
        /* 悬浮窗打开时, 本页隐藏也要推进逐字进度 */
        desktopLyricsShown: window.desktopLyricsVisible;
        anchors.fill: parent;
        visible: false;
    }
    /* 加载进度条: 状态由内存枢纽的加载状态驱动 */
    Rectangle {
        id: loadingRate;
        anchors {bottom:parent.bottom; left:parent.left; right:parent.right;}
        height: 5;
        color: Define.subGrey;
        bottomLeftRadius: Define.windowRadius;
        bottomRightRadius: Define.windowRadius;
        visible: memStorage.loadingState.using;
        /* 本次加载是否已提示过完成, 避免重复弹出 */
        property bool tipShown: false;
        /* 进度填充: 宽度按枢纽里的百分比换算 */
        Rectangle {
            anchors {left:parent.left; top:parent.top; bottom:parent.bottom;}
            width: parent.width*memStorage.loadingState.value/100;
            color: Define.choseCyanColor;
            bottomLeftRadius: parent.bottomLeftRadius;
            bottomRightRadius: parent.bottomRightRadius;
        }
        /* 进度满时弹一次完成提示, 并让枢纽结束本次加载 */
        Connections {
            target: memStorage;
            function onLoadingStateChanged() {
                var st=memStorage.loadingState;
                if(st.using===false) {
                    loadingRate.tipShown=false;
                    return;
                }
                Assist.dlog("进度条","加载进度: ",st.value,"% (",st.usedByWho,")");
                if(st.value>=100 && loadingRate.tipShown===false) {
                    loadingRate.tipShown=true;
                    Assist.dlog("进度条","加载完成: ",st.finishedTip);
                    loadingTip.showTip(st.finishedTip);
                    memStorage.stopLoading(st.usedByWho);
                }
            }
        }
    }
    /* 完成提示浮层: 独立于进度条, 因此进度条收起后仍短暂可见 */
    Rectangle {
        id: loadingTip;
        /* 画面位置: 下边界贴主播放条上边界再上移 5. 按窗口默认高度 690, 播放条高 80 与 windowPadding 10
         * 算出: 播放条上沿 600, 提示下沿 595, 提示高 26, 因此 y 取 569; 元素树位置不变, 不再用锚点串起来.
         * 水平方向以主播放条为准居中: 左侧栏展开与折叠时播放条不在窗口正中, 跟着窗口居中会偏 */
        y: 569
        x: (playerBar.x+(playerBar.width-width)/2);
        width: loadingTipText.width+24;
        height: 26;
        radius: 5;
        color: Define.mainAreaColor;
        border.color: Define.subGrey;
        border.width: 1;
        visible: false;
        property string tipText: "";
        function showTip(t) {
            tipText=t;
            visible=true;
            loadingTipTimer.restart();
        }
        Text {
            color: Define.textColor;
            id: loadingTipText;
            anchors.centerIn: parent;
            text: loadingTip.tipText;
            font.pixelSize: 13;
            font.weight: 400;
        }
        Timer {
            id: loadingTipTimer;
            interval: 2000;
            onTriggered: {
                loadingTip.visible=false;
                loadingTip.tipText="";
            }
        }
    }
    /* 是否文本输入类控件: 同时具备 text 与 cursorPosition 的是 TextInput/TextEdit 一族,
     * 按钮等只有 text 的控件不参与判定, 避免点过按钮后快捷键被误判为失效 */
    function isTextInputItem(it) {
        return (it!==null && it!==undefined
                && it.text!==undefined && it.cursorPosition!==undefined);
    }
    /* 清掉文本输入焦点: 点空白处不会自然转移焦点, 用过搜索框后焦点一直挂着,
     * 全局快捷键会长期失效; 只清文本输入类控件, 按钮等焦点保持原样 */
    function clearInputFocus() {
        var it=window.activeFocusItem;
        var cleared=false;
        while(it!==null && it!==undefined) {
            if(window.isTextInputItem(it)===true) {
                it.focus=false;
                cleared=true;
            }
            it=it.parent;
        }
        return cleared;
    }
    /* 按下时清焦点: 落点还在焦点链上的文本输入控件(含其外层控件的内边距)里时保留,
     * 其余位置一律清掉, 点空白处与列表行都不会自己转移焦点 */
    function clearInputFocusUnlessHit(scenePos) {
        var it=window.activeFocusItem;
        var hasInput=false;
        while(it!==null && it!==undefined) {
            if(window.isTextInputItem(it)===true) {
                hasInput=true;
                if(Assist.hitItem(it,scenePos)===true) {
                    return false;
                }
            }
            it=it.parent;
        }
        return (hasInput===true? window.clearInputFocus():false);
    }
    /* 快捷键的生效条件: 焦点链上存在文本输入类控件时不响应, 避免吞掉打字用的空格与方向键;
     * 设置页正在录制新键位时整组让位, 否则按下的组合会同时触发播放动作 */
    function shortcutAllowed() {
        if(mainArea_SettingsPage.capturingAction!=="") {
            return false;
        }
        var it=window.activeFocusItem;
        while(it!==null && it!==undefined) {
            if(window.isTextInputItem(it)===true) {
                return false;
            }
            it=it.parent;
        }
        return true;
    }
    /* 音量快捷键: 按步长增减并夹在 0 到 100 之间, 变化立即落盘 */
    function changeVolume(delta) {
        var v=Math.round(window.outputVolume+delta);
        if(v<0) {
            v=0;
        }
        if(v>100) {
            v=100;
        }
        if(v===Math.round(window.outputVolume)) {
            return;
        }
        window.outputVolume=v;
        GlobalFileStorage.setVolume(v);
        Assist.dlog("播放","音量: ",v);
    }
    /* 全局键盘快捷键: 六组动作全部交给 ShortcutHelper, 默认键位在 Define.shortcutKeys,
     * 用户改过的键位存在界面状态里, 由设置页的按键绑定编辑;
     * 输入焦点在输入框里或设置页正在录制按键时统一不响应, 由 shortcutAllowed 判定 */
    ShortcutHelper {
        thePlayer: player;
        theWindow: window;
        guard: window.shortcutAllowed;
    }
    /* 窗口失去激活: 用户的点击落到应用窗口之外, 此时把全部子面板收起;
     * 传一个不可能命中任何控件的坐标, 让 subsHide 走"落点在所有子面板之外"这一条 */
    onActiveChanged: {
        if(active!==true) {
            window.subsHide(Qt.point(-1,-1));
        }
    }
    function subsHide(scenePos) {
        /* 歌词页盖住画布时, 它自己的菜单与播放条子面板也要按同一次点击收起 */
        if(lyricsSubTab.visible===true) {
            lyricsSubTab.subsHide(scenePos);
        }
        /* 播放栏自己的子面板由它自己判断与收起; 播放列表面板在画布层, 落点判断留在主界面 */
        playerBar.subsHide(scenePos);
        if(!Assist.hitItem(playingListArea, scenePos) && !playerBar.hitsListOpener(scenePos)) {
            playerBar.sub_hideList();
        }
        mainArea.curr.subsHide(scenePos);
    }
    /* 搜索: 交给当前页面过滤它自己的列表, 结果送进搜索结果页, 并只由搜索触发换页;
     * 已经在搜索结果页时向发起搜索的页面重新取结果, 不重复入历史栈 */
    function doSearch() {
        var kw=String(searchInput.text).trim();
        if(kw==="") {
            Assist.dwarn("界面","搜索关键字为空, 忽略");
            return false;
        }
        var page=mainArea.curr;
        if(page===undefined || page===null) {
            Assist.derror("界面","搜索失败: 当前页面不存在");
            return false;
        }
        var origin=(page===mainArea_ResultPage? mainArea_ResultPage.originPage:page);
        if(origin===null || origin===undefined) {
            Assist.derror("界面","搜索失败: 找不到发起搜索的页面");
            return false;
        }
        var list=(typeof origin.search==="function"? origin.search(kw):[]);
        Assist.dlog("界面","搜索: 页面 ",mainArea.routeKeyOf(origin),", 关键字 ",kw,", 命中 ",list.length," 条");
        mainArea_ResultPage.showResult(kw,list,origin);
        mainArea.jump2(mainArea_ResultPage);
        return true;
    }
    /* 下载结果: 队列与提示都由内存枢纽统一处理, 供首页推荐与本地和下载页共用 */
    Connections {
        target: AppNetHelper;
        function onDownloadProgress(taskKey,received,total) {
            memStorage.onDownloadProgress(taskKey,received,total);
        }
        function onDownloadFinished(taskKey,localPath) {
            memStorage.onDownloadFinished(taskKey,localPath);
        }
        function onDownloadFailed(taskKey,reason) {
            memStorage.onDownloadFailed(taskKey,reason);
        }
    }
    Connections {
        target: AppClickHelper;
        function onMousePressed(scenePos) {
            window.subsHide(scenePos);
            /* 点到输入框以外的地方就交还键盘焦点, 空白处与列表行都不会自己转移焦点 */
            window.clearInputFocusUnlessHit(scenePos);
        }
    }
    /* 元信息或清单刷新后, 让播放模块重新解析当前在线歌曲的取用地址 */
    Connections {
        target: Server;
        function onManifestUpdated() {
            player.recheckOnlineSource();
        }
    }
    /* 听歌时长上报: 登录后音频处于播放状态时每隔一段时间上报一次,
      * 计入的秒数按 Define.listenChunkSeconds 计, 一天最多累计 5 小时, 由服务端截断;
      * 上报走 Account, 失败时段落暂存为待补报, 服务端恢复后自动补上 */
    Timer {
        id: listenReportTimer;
        interval: Define.listenReportIntervalMs;
        repeat: true;
        running: (Account.loggedIn===true && player.playbackState===MediaPlayer.PlayingState);
        onTriggered: {
            Account.reportListenSeconds(Define.listenChunkSeconds);
        }
    }
    /* 登录刚成立时拉一次用户资料: 累计听歌秒数与等级随后可用 */
    Connections {
        target: Account;
        function onLoggedInChanged() {
            if(Account.loggedIn===true) {
                Account.requestProfile();
            }
        }
    }
    Component.onCompleted: {
        Assist.dlog("界面","UI 加载成功, 开始读取程序储存");
        /* 音量初值从存储读入: outputVolume 是普通属性, 声明处不对存储做绑定 */
        window.outputVolume=(GlobalFileStorage.playState.volume===undefined
                             ? 100:GlobalFileStorage.playState.volume);
        /* 托盘先就位: 窗口隐藏到托盘后从它恢复, 因此要在读盘与显示之前建好;
         * 菜单内容先推一次, 免得第一次右键看到的是初始文案 */
        SystemTray.show(qsTr("泣水音乐"));
        window.syncTrayMenu();
        /* 先确定存储目录, 再读取落盘数据; 子项先于本处理器完成构建, 因此列表需在读盘后重建一次 */
        GlobalFileStorage.verifyStorageDir();
        GlobalFileStorage.load();
        /* 登录记录跟着读盘一起复核: 签名不符或已过保留期的一律在窗口显示前清掉 */
        Assist.dlog("用户","启动时复核登录记录: ",Account.refresh());
        /* 按界面偏好恢复预设主题: 只把选定主题的配色写进设计常量的内存值, 主题数据本身不改;
         * 必须在窗口显示前完成, 避免先按默认配色闪一帧 */
        Assist.dlog("界面","恢复预设主题: ",GlobalFileStorage.themeId(),", 结果 ",
                   Define.applyTheme(GlobalFileStorage.themeId()));
        /* 恢复字体偏好: 三项各自独立, 空串表示跟随系统; 界面字体由窗口的 font 属性向下传,
         * 歌词页与悬浮歌词各自显式取自己那一项 */
        Define.uiFontFamily=GlobalFileStorage.uiFontFamily();
        Define.lyricsFontFamily=GlobalFileStorage.lyricsFontFamily();
        Define.desktopLyricsFontFamily=GlobalFileStorage.desktopLyricsFontFamily();
        Assist.dlog("界面","恢复字体偏好: ",Define.uiFontFamilyResolved,", ",
                    Define.lyricsFontFamilyResolved,", ",Define.desktopLyricsFontFamilyResolved);
        /* 界面字体在窗口显示前落到应用字体并刷新已建好的文本, 此后新建的文本自动跟随 */
        AppFontHelper.applyUiFamily(Define.uiFontFamilyResolved);
        /* 在线曲库先用磁盘缓存立即可用, 再在后台静默刷新, 这一过程不改界面加载状态 */
        Assist.dlog("在线","启动时恢复在线曲库缓存: ",Server.bootstrap());
        Assist.dlog("界面","恢复上次停留的页面: ",mainArea.applyStoredPage());
        mainArea_LocalPage.refresh();
        mainArea_HomePage.refresh();
        Assist.dlog("播放","恢复上次的播放状态: ",player.restoreFromState());
        /* GPU 硬件加速: 开关打开时只在窗口显示前指定渲染设备, 优先独显;
         * 设备不支持或没有独显时用完成提示浮层给一句面向产品用户的提示, 不暴露实现细节 */
        if(GlobalFileStorage.gpuAcceleration()===true) {
            var accel=AppGpuHelper.requestHardwareAcceleration(window,true);
            Assist.dlog("图形","硬件加速: 请求结果 ",accel,
                       ", 后端 ",AppGpuHelper.rendererBackend(),
                       ", 适配器 ",AppGpuHelper.adapterNames().join(" / "));
            if(accel!==true) {
                loadingTip.showTip(AppGpuHelper.hardwareAccelerationSupported()===true
                                   ? "未检测到独立显卡, 已改用默认渲染方式"
                                   : "当前设备暂不支持硬件加速, 已改用兼容渲染方式");
            }
        }
        /* 过渡开启时先把内容层压到透明与略小, 再显示, 避免先闪一帧完整画面 */
        if(Motion.active===true) {
            window.contentItem.opacity=0;
            window.contentItem.scale=0.97;
        }
        window.visible=true;
        window.enterWindowMotion();
        Assist.dlog("界面","窗口已显示");
    }
    /* 桌面悬浮歌词: 独立窗口, 无边框置顶且不进任务栏, 由播放栏的歌词卡片按钮开关.
     * 歌词解析与当前行判定直接复用歌词页那一份状态, 因此打开时不必另起一套解析,
     * 换歌, 调偏移与切歌词档位都会跟着同步.
     * 不接管焦点: 点本窗拖动时主窗口不失活, 主窗口的全局快捷键与已展开的弹层都不被打断 */
    Window {
        id: desktopLyrics;
        width: Define.desktopLyricsWidth;
        /* 高度按内容自适应: 大字号与双行会超过单行基准高度, 由歌词栈决定下限是设计常量 */
        height: Math.max(Define.desktopLyricsHeight,Math.round(lyricStack.implicitHeight)+48);
        visible: false;
        color: "transparent";
        /* 锁定时加鼠标穿透: 悬停与点击都落到下层窗口, 只剩观看;
         * 解锁入口在托盘菜单与设置页, 因此锁上之后本窗不必再接收输入 */
        flags: Qt.Window | Qt.FramelessWindowHint | Qt.Tool | Qt.WindowStaysOnTopHint
               | Qt.WindowDoesNotAcceptFocus
               | (desktopLyrics.locked===true? Qt.WindowTransparentForInput:0);
        title: "桌面歌词";
        /* 不与主窗口建立 transient 关系: 声明在另一个窗口里的 Window 默认会成为它的
         * transient 子窗, 主窗口收起或最小化时子窗会被一并收走, 主窗口不显示时子窗
         * 即便 visible 为真也不会出现; 悬浮歌词要独立于主窗口的显隐, 这里显式置空 */
        transientParent: null;
        /* 位置在每次打开时从界面偏好恢复, 拖动后写回; posTracking 置位前不写盘,
         * 避免初始化与恢复过程反复落盘 */
        property bool posTracking: false;
        /* 正在夹取位置: 挡住由夹取自身触发的再次夹取 */
        property bool clamping: false;
        /* 锁定状态: 与落盘偏好同源, flags 绑定它, 切换时由 setDesktopLyricsLocked 负责重建窗口 */
        property bool locked: (GlobalFileStorage.desktopLyricsLocked()===true);
        /* 显示偏好: 字号倍率, 行数, 颜色与底色都取自界面偏好, 设置页改动即时生效 */
        readonly property int linesShown: GlobalFileStorage.desktopLyricsLines();
        readonly property int bgPercent: GlobalFileStorage.desktopLyricsBgPercent();
        readonly property color bgColor: Qt.rgba(0,0,0,Math.max(0,Math.min(100,bgPercent))/100);
        /* 字号跟随歌词页基准字号: 取基准字号乘用户选定的倍率 */
        readonly property int fontSizeNow: Math.max(12,Math.round(lyricsSubTab.baseFontSize
                                                                  * GlobalFileStorage.desktopLyricsFontScale()));
        /* 颜色: 用户选过固定色就用它, 未选色时跟随歌词页当前行颜色;
         * 歌词页首档(未选色)是跟随主题图标色, 落在本窗的深色底上对比度不足, 这时改用白色 */
        readonly property color lineColor: (GlobalFileStorage.desktopLyricsColor()!==""
                                            ? GlobalFileStorage.desktopLyricsColor()
                                            :(GlobalFileStorage.lyricsTextColor()===""
                                              ? "#FFFFFF":lyricsSubTab.currentLineColor));
        /* 双行模式下要预告的那一行: 首行歌词开始之前预告第 0 行, 其余情况预告当前行的下一行;
         * 没有当前行(暂无歌词)时不预告, 只做整行显示, 不参与逐字进度 */
        readonly property int nextLineIndex: (lyricsSubTab.currentLine<0? -1
                                              :(beforeFirstLine===true? 0:lyricsSubTab.currentLine+1));
        readonly property var nextLineNow: ((linesShown===2
                                             && nextLineIndex>=0
                                             && nextLineIndex<lyricsSubTab.lyricLines.length)
                                            ? lyricsSubTab.lyricLines[nextLineIndex]:null);
        /* 只显示当前这一行: 行数组直接取歌词页解析出来的那一份 */
        readonly property var lineNow: ((lyricsSubTab.currentLine>=0
                                         && lyricsSubTab.currentLine<lyricsSubTab.lyricLines.length)
                                        ? lyricsSubTab.lyricLines[lyricsSubTab.currentLine]:null);
        /* 第一行歌词开始之前: 窗口显示 歌名-歌手 而不是提前顶着第一句.
         * 无时间戳的普通文本与"暂无歌词"占位没有"第一行之前"这一时段, 照常显示文本,
         * 否则这类歌词会一直停在歌名上; 有带时间戳的行时歌词页把无时间戳的行排在末尾 */
        readonly property bool beforeFirstLine: (lyricsSubTab.beforeFirstLine===true
                                                 && lyricsSubTab.lyricLines.length>0
                                                 && Number(lyricsSubTab.lyricLines[0]["t"])>=0);
        function openingText() {
            var song=String(lyricsSubTab.playingSongName);
            var singer=String(lyricsSubTab.playingSingerName);
            if(song==="") {
                return (singer===""? "暂无歌词":singer);
            }
            return (singer===""? song:song+" - "+singer);
        }

        Rectangle {
            anchors.fill: parent;
            radius: 12;
            /* 底色不透明度由偏好决定, 0 为全透明, 只剩文字与描边 */
            color: desktopLyrics.bgColor;
            border.color: "#26FFFFFF";
            border.width: 1;
            /* 歌词竖排: 当前行在上, 双行模式下补一行下一行做预告 */
            Column {
                id: lyricStack;
                anchors.centerIn: parent;
                width: parent.width-88;
                spacing: Define.desktopLyricsLineGap;
                /* 单行歌词视口: 文本不换行, 超出宽度时按进度水平滚动, 超出部分由这里裁掉 */
                Item {
                    id: lyricViewport;
                    width: lyricStack.width;
                    height: Math.max(desktopLyrics.fontSizeNow*1.6,26);
                    clip: true;
                    /* 水平偏移: 0 为行首, 负值向左滚 */
                    property real scrollX: 0;
                    /* 可滚动余量: 文本实际宽度减去视口宽度 */
                    readonly property real overflowPx: Math.max(0,lyricLine.contentWidth-width);
                    /* 上一次告警的行号: 同一行只记一次 */
                    property int _maskWarnLine: -2;
                    LyricsSungText {
                        id: lyricLine;
                        x: lyricViewport.scrollX;
                        y: (parent.height-height)/2;
                        width: lyricViewport.width;
                        /* 单行显示: 不换行, 宽度不足时靠滚动跟上 */
                        wrapMode: Text.NoWrap;
                        /* 第一行歌词开始之前显示 歌名-歌手, 让悬浮窗不至于提前顶着第一句歌词 */
                        text: (desktopLyrics.beforeFirstLine===true
                               ? desktopLyrics.openingText()
                               :(desktopLyrics.lineNow===null? "暂无歌词"
                                                             :String(desktopLyrics.lineNow["text"])));
                        pixelSize: desktopLyrics.fontSizeNow;
                        family: Define.desktopLyricsFontFamilyResolved;
                        bold: true;
                        baseColor: (desktopLyrics.lineNow===null? "#99FFFFFF":desktopLyrics.lineColor);
                        sungColor: Define.choseCyanColor;
                        progressEnabled: (desktopLyrics.lineNow!==null && desktopLyrics.beforeFirstLine!==true);
                        /* 断行与遮罩由组件自己算, 这里只注入数据与进度 */
                        measurer: lyricsSubTab;
                        lineData: desktopLyrics.lineNow;
                        isCurrent: (desktopLyrics.lineNow!==null);
                        currentWord: lyricsSubTab.currentWord;
                        wordProgress: lyricsSubTab.wordProgress;
                        /* 换行与换歌时把水平偏移复位: 上一行滚出的位移不能带到新的一行 */
                        onTextChanged: {
                            lyricViewport.scrollX=0;
                        }
                    }
                    /* 滚动推进用节拍而不是绑定: 逐字测量会写共享度量对象, 绑定里推进会互相触发;
                     * 文本已经不需要滚动时也推一拍, 把残留的水平位移清掉 */
                    Timer {
                        /* 约 60 帧: 25 帧在滚动跟随时看得出顿挫, 这里只推一个数值, 开销可以忽略 */
                        interval: 16;
                        repeat: true;
                        running: (desktopLyrics.visible===true
                                  && (lyricViewport.overflowPx>0 || lyricViewport.scrollX!==0));
                        onTriggered: {
                            lyricViewport.updateScroll();
                        }
                    }
                    /* 增强歌词按已唱到的像素位置跟随, 普通歌词按这一行的时间进度平滑推进 */
                    function updateScroll() {
                        var overflow=overflowPx;
                        if(overflow<=0) {
                            scrollX=0;
                            return;
                        }
                        var target=0;
                        var mask=(lyricLine.maskGeom===null? null:lyricLine.maskGeom);
                        if(lyricsSubTab.enhancedOn===true && mask!==null && mask["ready"]===true) {
                            target=Number(mask["width"])-width*0.45;
                        } else {
                            /* 长行滚动却拿不到遮罩: 说明这一行的逐字几何没算出来, 记一条便于定位 */
                            if(lyricsSubTab.enhancedOn===true && lyricViewport._maskWarnLine!==lyricsSubTab.currentLine) {
                                lyricViewport._maskWarnLine=lyricsSubTab.currentLine;
                                Assist.dlog("界面","悬浮歌词: 溢出滚动时逐字遮罩未就绪, 行 ",
                                            lyricsSubTab.currentLine,", 文本宽 ",lyricLine.contentWidth,
                                            ", 视口宽 ",width);
                            }
                            var t0=(desktopLyrics.lineNow===null? -1:Number(desktopLyrics.lineNow["t"]));
                            var idx=lyricsSubTab.currentLine;
                            var t1=t0+1;
                            if(idx>=0 && idx+1<lyricsSubTab.lyricLines.length) {
                                t1=Number(lyricsSubTab.lyricLines[idx+1]["t"]);
                            }
                            var sec=0;
                            if(lyricsSubTab.thePlayerBar!==null && lyricsSubTab.thePlayerBar!==undefined) {
                                /* 行判定用的是加过偏移的时间, 这里必须同一口径, 否则调过偏移后
                                 * 水平滚动与高亮的行会错开 */
                                sec=Number(lyricsSubTab.thePlayerBar.positionSec)
                                    +lyricsSubTab.lyricsOffsetMs/1000;
                            }
                            var f=(t0>=0 && t1>t0? (sec-t0)/(t1-t0):0);
                            if(!(f>=0)) {
                                f=0;
                            }
                            if(f>1) {
                                f=1;
                            }
                            target=overflow*f;
                        }
                        if(!(target>=0)) {
                            target=0;
                        }
                        if(target>overflow) {
                            target=overflow;
                        }
                        scrollX=-target;
                    }
                }
                /* 下一行预告: 双行模式才有, 只做整行显示, 不参与逐字进度与水平滚动 */
                Text {
                id: nextLineText;
                width: lyricStack.width;
                visible: (desktopLyrics.nextLineNow!==null);
                text: (desktopLyrics.nextLineNow===null? "":String(desktopLyrics.nextLineNow["text"]));
                horizontalAlignment: Text.AlignHCenter;
                elide: Text.ElideRight;
                wrapMode: Text.NoWrap;
                color: Qt.rgba(desktopLyrics.lineColor.r,desktopLyrics.lineColor.g,
                               desktopLyrics.lineColor.b,0.55);
                font.pixelSize: Math.max(10,Math.round(desktopLyrics.fontSizeNow
                                                       * Define.desktopLyricsNextLineScale));
                font.family: Define.desktopLyricsFontFamilyResolved;
                font.bold: true;
            }
            }
        }
        /* 自绘拖动: 系统移动无法在拖动过程中夹取位置, 这里按"全局指针位移"移动窗口,
         * 每次移动都先夹进屏幕, 因此窗口在拖动途中也不会离开屏幕.
         * 全局指针取 窗口左上角 + 指针在窗口内的坐标, 窗口移动时这个值不变, 不会产生反馈 */
        MouseArea {
            id: desktopLyricsDrag;
            anchors.fill: parent;
            /* 左键拖动, 右键打开桌面歌词的设置分类; 锁定时本窗不再接收输入 */
            acceptedButtons: (Qt.LeftButton | Qt.RightButton);
            /* 整块可拖动: 指针给移动光标, 用户不必猜哪里能拖 */
            cursorShape: Qt.SizeAllCursor;
            onClicked: (mouse)=> {
                if(mouse.button===Qt.RightButton) {
                    window.openDesktopLyricsSettings();
                }
            }
            property real grabGlobalX: 0;
            property real grabGlobalY: 0;
            property real startX: 0;
            property real startY: 0;
            /* 只让左键带出拖动: 右键用于打开设置, 不应该顺带把窗口挪走 */
            property int dragButton: Qt.NoButton;
            /* 系统移动已接管时不再手算位置, 否则两套位移会互相打架 */
            property bool systemMoving: false;
            onPressed: (mouse)=> {
                desktopLyricsDrag.dragButton=mouse.button;
                desktopLyricsDrag.grabGlobalX=desktopLyrics.x+mouse.x;
                desktopLyricsDrag.grabGlobalY=desktopLyrics.y+mouse.y;
                desktopLyricsDrag.startX=desktopLyrics.x;
                desktopLyricsDrag.startY=desktopLyrics.y;
                /* 左键优先交给系统移动: 本窗不接管焦点(WS_EX_NOACTIVATE),
                 * 自绘位移在部分 Windows 环境下收不到按下事件, 系统移动由窗口管理器接管,
                 * 与窗口是否激活无关; 返回 false 时回落到下面的手算位移 */
                if(mouse.button===Qt.LeftButton) {
                    if(desktopLyrics.startSystemMove()===true) {
                        desktopLyricsDrag.systemMoving=true;
                        Assist.dlog("界面","悬浮歌词发起系统移动: ",desktopLyrics.x,",",desktopLyrics.y);
                    }
                }
            }
            onReleased: {
                desktopLyricsDrag.dragButton=Qt.NoButton;
                if(desktopLyricsDrag.systemMoving===true) {
                    desktopLyricsDrag.systemMoving=false;
                    /* 系统移动结束后夹回屏内并补写位置 */
                    window.clampDesktopLyricsToScreen();
                    Assist.dlog("界面","悬浮歌词系统移动松开后夹取: ",desktopLyrics.x,",",desktopLyrics.y);
                    if(desktopLyrics.posTracking===true) {
                        desktopLyricsPosTimer.restart();
                    }
                }
            }
            onPositionChanged: (mouse)=> {
                if(pressed!==true || desktopLyricsDrag.dragButton!==Qt.LeftButton
                   || desktopLyricsDrag.systemMoving===true) {
                    return;
                }
                var gx=desktopLyrics.x+mouse.x;
                var gy=desktopLyrics.y+mouse.y;
                window.moveDesktopLyrics(desktopLyricsDrag.startX+(gx-desktopLyricsDrag.grabGlobalX),
                                         desktopLyricsDrag.startY+(gy-desktopLyricsDrag.grabGlobalY));
            }
        }
        /* 兜底: 显示器布局变化或外部改动后, 半秒内把窗口拉回屏幕 */
        Timer {
            interval: 500;
            repeat: true;
            running: (desktopLyrics.visible===true);
            onTriggered: {
                window.clampDesktopLyricsToScreen();
            }
        }
        /* 拖动只改 x/y, 停手后延时落盘一次, 拖动过程中不逐像素写盘 */
        Timer {
            id: desktopLyricsPosTimer;
            interval: Define.desktopLyricsPosSaveDelayMs;
            repeat: false;
            onTriggered: {
                window.saveDesktopLyricsPos();
            }
        }
        /* 行数或字号变化会让窗口变高, 贴着屏幕底部时先夹回屏内再谈落盘 */
        onHeightChanged: {
            if(desktopLyrics.visible===true) {
                window.clampDesktopLyricsToScreen();
            }
        }
        /* 位置一变就延时夹一次: 系统拖动过程中每一帧都在变, 计时不断被重置,
         * 只有停手后才真正夹回屏内, 因此不会与窗口管理器抢位置 */
        Timer {
            id: desktopLyricsClampDebounce;
            interval: 120;
            repeat: false;
            onTriggered: {
                Assist.dlog("界面","悬浮歌词停手夹取计时触发: ",desktopLyrics.x,",",desktopLyrics.y);
                window.clampDesktopLyricsToScreen();
            }
        }
        onXChanged: {
            if(desktopLyrics.posTracking===true) {
                desktopLyricsPosTimer.restart();
                if(desktopLyrics.clamping!==true) {
                    Assist.dlog("界面","悬浮歌词 x 变化: ",desktopLyrics.x,",",desktopLyrics.y);
                    desktopLyricsClampDebounce.restart();
                }
            }
        }
        onYChanged: {
            if(desktopLyrics.posTracking===true) {
                desktopLyricsPosTimer.restart();
                if(desktopLyrics.clamping!==true) {
                    Assist.dlog("界面","悬浮歌词 y 变化: ",desktopLyrics.x,",",desktopLyrics.y);
                    desktopLyricsClampDebounce.restart();
                }
            }
        }
    }
    /* 桌面歌词的开关状态: 供歌词页里的播放栏副本点亮按钮 */
    readonly property bool desktopLyricsVisible: desktopLyrics.visible;
    /* 悬浮歌词的默认位置: 所在屏幕底部居中, 距底 desktopLyricsBottomGap;
     * 多屏时 x/y 必须带上屏幕原点, 与屏外回退的绝对坐标口径一致, 否则会落回主屏 */
    function placeDesktopLyrics() {
        var s=desktopLyrics.screen;
        /* 窗口尚未显示过时不一定拿得到所在屏幕, 退回第一块屏幕,
         * 否则设置页的位置复位在窗口关闭时无处可落 */
        if(s===null || s===undefined) {
            var list=Qt.application.screens;
            s=(list===undefined || list===null || list.length<=0? null:list[0]);
        }
        if(s===null) {
            return false;
        }
        var sx=(s.virtualX!==undefined? s.virtualX:s.x);
        var sy=(s.virtualY!==undefined? s.virtualY:s.y);
        if(!Number.isFinite(sx) || !Number.isFinite(sy)
           || !Number.isFinite(s.width) || !Number.isFinite(s.height)) {
            return false;
        }
        desktopLyrics.x=Math.round(sx+(s.width-desktopLyrics.width)/2);
        desktopLyrics.y=Math.round(sy+s.height-desktopLyrics.height-Define.desktopLyricsBottomGap);
        /* 屏幕比窗口还窄或还矮时上面的默认位置会落到屏外, 先夹一次再交给调用方落盘 */
        window.clampDesktopLyricsToScreen();
        return true;
    }
    /* 该点是否落在某块屏幕内: 显示器拔出后旧位置会落到屏外, 需要回退默认位置 */
    function pointOnSomeScreen(px,py) {
        var list=Qt.application.screens;
        if(list===undefined || list===null) {
            return false;
        }
        for(var i=0;i<list.length;i++) {
            var s=list[i];
            var sx=(s.virtualX!==undefined? s.virtualX:s.x);
            var sy=(s.virtualY!==undefined? s.virtualY:s.y);
            if(Number.isFinite(sx) && Number.isFinite(sy)
               && px>=sx && px<(sx+s.width) && py>=sy && py<(sy+s.height)) {
                return true;
            }
        }
        return false;
    }
    /* 悬浮歌词所在屏幕: 取该点所在的屏幕, 不在任何屏幕时取离它最近的屏幕 */
    function desktopLyricsScreenOf(px,py) {
        var list=Qt.application.screens;
        if(list===undefined || list===null || list.length<=0) {
            return null;
        }
        for(var i=0;i<list.length;i++) {
            var s=list[i];
            var sx=(s.virtualX!==undefined? s.virtualX:s.x);
            var sy=(s.virtualY!==undefined? s.virtualY:s.y);
            if(!Number.isFinite(sx) || !Number.isFinite(sy)
               || !Number.isFinite(s.width) || !Number.isFinite(s.height)) {
                continue;
            }
            if(px>=sx && px<(sx+s.width) && py>=sy && py<(sy+s.height)) {
                return s;
            }
        }
        var best=null;
        var bestD=1e18;
        for(var j=0;j<list.length;j++) {
            var t=list[j];
            var tx=(t.virtualX!==undefined? t.virtualX:t.x);
            var ty=(t.virtualY!==undefined? t.virtualY:t.y);
            if(!Number.isFinite(tx) || !Number.isFinite(ty)
               || !Number.isFinite(t.width) || !Number.isFinite(t.height)) {
                continue;
            }
            var dx=px-Math.max(tx,Math.min(px,tx+t.width));
            var dy=py-Math.max(ty,Math.min(py,ty+t.height));
            var d=dx*dx+dy*dy;
            if(d<bestD) {
                bestD=d;
                best=t;
            }
        }
        return best;
    }
    /* 移动悬浮歌词: 先把目标位置夹进屏幕再赋值, 因此窗口任何时刻都不会离开屏幕 */
    function moveDesktopLyrics(nx,ny) {
        var b=window.desktopBounds();
        if(b===null) {
            Assist.dlog("界面","悬浮歌词夹取跳过: desktopBounds 为空");
            return false;
        }
        if(!Number.isFinite(b.x) || !Number.isFinite(b.y)
           || !Number.isFinite(b.w) || !Number.isFinite(b.h)
           || !Number.isFinite(nx) || !Number.isFinite(ny)) {
            return false;
        }
        /* 与主窗口同一口径: 按桌面并集夹取, 跨度可以跨屏, 但不出桌面外沿;
         * 桌面比窗口还小时右下边界会小于左上边界, 下界先夹一次, 保证不翻出去 */
        var maxX=b.x+Math.max(0,b.w-desktopLyrics.width);
        var maxY=b.y+Math.max(0,b.h-desktopLyrics.height);
        var x=Math.min(Math.max(nx,b.x),maxX);
        var y=Math.min(Math.max(ny,b.y),maxY);
        if(x===desktopLyrics.x && y===desktopLyrics.y) {
            return false;
        }
        /* 标记夹取中: 由夹取引起的 x/y 变化不再触发延时夹取, 也不会被当成一次拖动 */
        desktopLyrics.clamping=true;
        desktopLyrics.x=x;
        desktopLyrics.y=y;
        desktopLyrics.clamping=false;
        Assist.dlog("界面","悬浮歌词夹取: 从 ",desktopLyrics.x,",",desktopLyrics.y," 到 ",x,",",y,
                     ", 目标 ",nx,",",ny,", 桌面 ",b.x,",",b.y,",",b.w,"x",b.h);
        return true;
    }
    /* 把悬浮歌词夹回屏幕内: 以当前位置为目标再走一次夹取 */
    function clampDesktopLyricsToScreen() {
        return window.moveDesktopLyrics(desktopLyrics.x,desktopLyrics.y);
    }
    /* 打开时恢复位置: 存储里有记录且该点仍在某块屏幕上就用它, 否则落默认位置并立即保存一次;
     * 写存储不反写 x/y, 因此恢复与落盘不会互相触发 */
    function restoreDesktopLyricsPos() {
        var p=GlobalFileStorage.desktopLyricsPos();
        if(p!==null && window.pointOnSomeScreen(p["x"]+desktopLyrics.width/2,
                                                p["y"]+desktopLyrics.height/2)===true) {
            desktopLyrics.x=p["x"];
            desktopLyrics.y=p["y"];
            window.clampDesktopLyricsToScreen();
            return true;
        }
        if(window.placeDesktopLyrics()===true) {
            GlobalFileStorage.setDesktopLyricsPos(Math.round(desktopLyrics.x),
                                                  Math.round(desktopLyrics.y));
        }
        return false;
    }
    /* 保存当前位置: 只在打开且已开始跟踪时写, 关闭状态下的 x/y 变化不落盘 */
    function saveDesktopLyricsPos() {
        if(desktopLyrics.posTracking!==true) {
            return false;
        }
        /* 落盘前先夹回屏幕内: 拖到屏外松手后窗口会自己回来, 存下来的坐标也一定是可见位置 */
        window.clampDesktopLyricsToScreen();
        return GlobalFileStorage.setDesktopLyricsPos(Math.round(desktopLyrics.x),
                                                     Math.round(desktopLyrics.y));
    }
    /* 桌面悬浮歌词的开关: 播放栏的歌词卡片按钮, 歌词页里的副本与托盘菜单都走这里 */
    function toggleDesktopLyrics() {
        desktopLyrics.visible=!desktopLyrics.visible;
        if(desktopLyrics.visible===true) {
            window.restoreDesktopLyricsPos();
            desktopLyrics.posTracking=true;
        } else {
            /* 关闭前把还挂着的防抖落盘补上, 再停止跟踪 */
            if(desktopLyricsPosTimer.running===true) {
                desktopLyricsPosTimer.stop();
                window.saveDesktopLyricsPos();
            }
            desktopLyrics.posTracking=false;
        }
        Assist.dlog("界面","桌面歌词: ",(desktopLyrics.visible? "开":"关"));
        window.syncTrayMenu();
    }
    /* 桌面悬浮歌词锁定: 锁上即鼠标穿透, 本窗不再接收输入, 解锁入口在托盘菜单与设置页。
     * 改 flags 会让 Qt 重建原生窗口, 因此先隐藏并记住位置, 重建后再重新显示 */
    function setDesktopLyricsLocked(on) {
        var locked=(on===true);
        if(desktopLyrics.locked===locked) {
            return true;
        }
        var shown=(desktopLyrics.visible===true);
        var oldX=desktopLyrics.x;
        var oldY=desktopLyrics.y;
        if(shown===true) {
            if(desktopLyricsPosTimer.running===true) {
                desktopLyricsPosTimer.stop();
            }
            window.saveDesktopLyricsPos();
            desktopLyrics.visible=false;
        }
        /* 写存储即可: locked 是绑定, 存储变化会带动 flags 重建窗口, 这里不要直接赋值 */
        GlobalFileStorage.setDesktopLyricsLocked(locked);
        if(shown===true) {
            /* 重建后补一次显示: 位置按重建前的坐标回填, 再夹一次保证在屏内 */
            Qt.callLater(function() {
                desktopLyrics.x=oldX;
                desktopLyrics.y=oldY;
                desktopLyrics.show();
                window.clampDesktopLyricsToScreen();
            });
        }
        Assist.dlog("界面","桌面歌词锁定: ",locked);
        window.syncTrayMenu();
        return true;
    }
    /* 桌面悬浮歌词位置复位: 回到当前屏幕底部居中并立即落盘 */
    function resetDesktopLyricsPos() {
        if(window.placeDesktopLyrics()!==true) {
            return false;
        }
        if(desktopLyrics.visible===true) {
            desktopLyrics.posTracking=true;
        }
        /* 窗口关着时 saveDesktopLyricsPos 会因未开始跟踪而直接返回, 位置复位就白做了;
         * 这里先夹回桌面内再直接写存储, 打开与关闭两种状态都能生效 */
        window.clampDesktopLyricsToScreen();
        return GlobalFileStorage.setDesktopLyricsPos(Math.round(desktopLyrics.x),
                                                     Math.round(desktopLyrics.y));
    }
    /* 打开设置页的桌面歌词分类: 悬浮窗右键的快捷入口 */
    function openDesktopLyricsSettings() {
        if(mainArea_SettingsPage===null || mainArea_SettingsPage===undefined) {
            return false;
        }
        mainArea.jump2(mainArea_SettingsPage);
        mainArea_SettingsPage.setTab("desktopLyrics");
        if(window.visible!==true) {
            window.visible=true;
            window.raise();
            window.requestActivate();
        }
        return true;
    }
    Component.onDestruction: {
        /* 退出前把当前播放进度与全部数据落盘 */
        Assist.dlog("界面","窗口销毁, 退出前保存进度与全部数据");
        /* 桌面歌词位置还挂在防抖计时器上时先补一次落盘, 否则拖动后立刻退出会丢新位置 */
        if(desktopLyricsPosTimer.running===true) {
            desktopLyricsPosTimer.stop();
            window.saveDesktopLyricsPos();
        }
        player.syncPlayPosition(Math.floor(player.position));
        GlobalFileStorage.save();
    }
}
