pragma Singleton
import QtQuick

/* 过渡动画单例: 全应用统一的时长档位与缓动曲线, 所有过渡都从这里取值, 不散落魔法数字.
 * 总开关关闭时时长一律取 0, 过渡退化为瞬时切换, 行为与没有过渡时一致;
 * 过渡只动 x / y / opacity / scale / color 这类不引发布局重算的属性 */
Item {
    visible: false;
    /* 总开关: 跟随界面偏好, 设置页切换后立即生效 */
    readonly property bool active: (GlobalFileStorage.uiState.motionEnabled===true);
    /* 时长档位(毫秒): 快档用于控件反馈, 中档用于面板与列表, 慢档用于整页切换与歌词页 */
    readonly property int fast: (active? 120:0);
    readonly property int base: (active? 180:0);
    readonly property int slow: (active? 240:0);
    /* 缓动曲线: 进场用减速, 出场用加速, 位移与缩放共用标准曲线 */
    readonly property int easeEnter: Easing.OutCubic;
    readonly property int easeExit: Easing.InCubic;
    readonly property int easeStandard: Easing.InOutCubic;
    /* 整页切换的水平位移(像素): 前进与后退共用同一距离, 方向由调用方给正负 */
    readonly property int pageShift: 24;
    /* 常用进场封装: 整页按方向从一侧滑入, 方向为 0 时只淡入不位移 */
    function pageEnterShift(dir) {
        var d=Number(dir);
        if(d===1 || d===-1) {
            return d*pageShift;
        }
        return 0;
    }
}
