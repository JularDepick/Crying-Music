import QtQuick
import QtQuick.Controls
import "./"

Button {
    width: Define.btnSize;
    height: Define.btnSize;
    display: Button.IconOnly;
    padding: 0;
    topPadding: 0;
    bottomPadding: 0;
    leftPadding: 0;
    rightPadding: 0;
    spacing: 0;
    icon.width: width;
    icon.height: height;
    background: Item {}
    /* 悬停是否变色: 关闭后由使用方自定义颜色策略 */
    property bool hoverColorEnabled: true;
    /* 图标色单独取一个颜色属性承载过渡, 再喂给图标色;
     * 时长取过渡单例的档位, 关闭过渡时为 0, 与直接切换一致 */
    property color iconColor: (hovered&&hoverColorEnabled? Define.btnHoverColor:Define.btnIconColor);
    Behavior on iconColor {
        ColorAnimation { duration: Motion.fast; easing.type: Motion.easeStandard; }
    }
    icon.color: iconColor;
    /* 按下是否产生位移动效 */
    property bool transEnabled: true;
    transform: Translate {
        x: ((pressed&&transEnabled)? 0.5:0);
        y: ((pressed&&transEnabled)? 0.5:0);
    }
    /* 是否启用指针手型光标 */
    property bool hoverHandlerEnabled: true;
    HoverHandler {
        enabled: (parent.enabled && hoverHandlerEnabled);
        cursorShape: Qt.PointingHandCursor;
    }
}
