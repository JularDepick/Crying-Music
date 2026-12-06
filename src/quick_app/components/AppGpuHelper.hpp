#pragma once

#include <QDebug>
#include <QObject>
#include <QPointer>
#include <QQuickGraphicsDevice>
#include <QQuickWindow>
#include <QString>
#include <QStringList>
#include <QVariantList>
#include <QVariantMap>
#include <QVector>
#include <QWindow>

#if defined(Q_OS_WIN)
/* 只取适配器枚举需要的部分: 轻量包含并屏蔽 min/max 宏, 避免污染其它头文件 */
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <dxgi.h>
#endif

#include "./AppDebugHelper.hpp"

/* 图形设备探测与硬件加速开关.
 * 探测部分只读: 枚举可用图形适配器, 判断其中有无独立显卡, 报告当前渲染后端.
 * Qt 6.11 里给窗口指定渲染设备只有 QQuickGraphicsDevice 一条公开路径, 并且只能在窗口的
 * 渲染场景图首次初始化之前设置, 因此"请求硬件加速并优先独显"由 QML 在窗口显示前调用,
 * 设备用 QQuickGraphicsDevice::fromAdapter 按适配器 LUID 指定.
 * 适配器枚举走 Windows 自带的 DXGI(项目只发布 Windows 版), 不写注册表, 不需要管理员权限;
 * 开关关闭时不改动任何渲染设置 */
class AppGpuHelper : public QObject
{
    Q_OBJECT
public:
    explicit AppGpuHelper(QObject *parent = nullptr) : QObject(parent) {}

    /* 当前渲染后端: 场景图已初始化时取实际图形 API, 否则取请求值, 都没指定时按平台默认给名 */
    Q_INVOKABLE QString rendererBackend() const
    {
        QSGRendererInterface::GraphicsApi api = QQuickWindow::graphicsApi();
        const QQuickWindow *win = m_window.data();
        if (win != nullptr && win->isSceneGraphInitialized() && win->rendererInterface() != nullptr) {
            api = win->rendererInterface()->graphicsApi();
        }
        return apiName(api);
    }
    /* 可用图形适配器清单: 每项含名称, 类型与是否独显, 供调试与界面取值 */
    Q_INVOKABLE QVariantList adapters()
    {
        QVariantList list;
        const QVector<AdapterInfo> &found = adapterPool();
        for (const AdapterInfo &one : found) {
            QVariantMap m;
            m.insert(QStringLiteral("name"), one.name);
            m.insert(QStringLiteral("type"), adapterTypeName(one));
            m.insert(QStringLiteral("discrete"), one.discrete);
            m.insert(QStringLiteral("software"), one.software);
            m.insert(QStringLiteral("vendorId"), QVariant::fromValue<qulonglong>(one.vendorId));
            m.insert(QStringLiteral("deviceId"), QVariant::fromValue<qulonglong>(one.deviceId));
            list.append(m);
        }
        return list;
    }
    /* 可用适配器名称: 调试输出与日志用 */
    Q_INVOKABLE QStringList adapterNames()
    {
        QStringList names;
        const QVector<AdapterInfo> &found = adapterPool();
        for (const AdapterInfo &one : found) {
            names.append(one.name);
        }
        return names;
    }
    /* 是否存在独立显卡 */
    Q_INVOKABLE bool hasDiscreteGpu()
    {
        const QVector<AdapterInfo> &found = adapterPool();
        for (const AdapterInfo &one : found) {
            if (one.discrete) {
                return true;
            }
        }
        return false;
    }
    /* 是否具备硬件加速能力: 能枚举到非软件适配器即为具备 */
    Q_INVOKABLE bool hardwareAccelerationSupported()
    {
        const QVector<AdapterInfo> &found = adapterPool();
        for (const AdapterInfo &one : found) {
            if (!one.software) {
                return true;
            }
        }
        return false;
    }
    /* 请求硬件加速并优先独显: 只能在窗口显示前调用, 成功指定渲染设备时返回真.
     * 没有独显时保持默认渲染设备不动, 由调用方按返回假给出提示 */
    Q_INVOKABLE bool requestHardwareAcceleration(QObject *windowObject, bool enabled)
    {
        if (!enabled) {
            logLine(QStringLiteral("硬件加速: 开关关闭, 保持默认渲染设置"));
            return false;
        }
        auto *win = qobject_cast<QQuickWindow *>(windowObject);
        if (win == nullptr) {
            logLine(QStringLiteral("硬件加速: 未拿到窗口对象, 放弃设置"));
            return false;
        }
        m_window = win;
        if (!backendCanTakeAdapter()) {
            logLine(QStringLiteral("硬件加速: 当前渲染后端不是 Direct3D, 不改设备"));
            return false;
        }
        const QVector<AdapterInfo> &found = adapterPool();
        if (found.isEmpty()) {
            logLine(QStringLiteral("硬件加速: 没有可用适配器"));
            return false;
        }
        const AdapterInfo *chosen = nullptr;
        for (const AdapterInfo &one : found) {
            if (one.discrete) {
                chosen = &one;
                break;
            }
        }
        if (chosen == nullptr) {
            logLine(QStringLiteral("硬件加速: 未找到独立显卡, 保持默认适配器"));
            return false;
        }
        if (win->isSceneGraphInitialized()) {
            logLine(QStringLiteral("硬件加速: 场景图已初始化, 设备设置不再生效"));
            return false;
        }
        win->setGraphicsDevice(QQuickGraphicsDevice::fromAdapter(chosen->luidLow, chosen->luidHigh));
        logLine(QStringLiteral("硬件加速: 已指定独立显卡 ") + chosen->name);
        return true;
    }

private:
    /* 一个图形适配器的探测结果 */
    struct AdapterInfo {
        QString name;
        quint64 vendorId = 0;
        quint64 deviceId = 0;
        quint64 dedicatedVram = 0;
        /* 软件渲染适配器: 不计入硬件加速能力 */
        bool software = false;
        /* 独显: 非软件适配器且专用显存达到阈值 */
        bool discrete = false;
        quint32 luidLow = 0;
        qint32 luidHigh = 0;
    };
    /* 独显判定的专用显存阈值(512 MB): 集显的专用显存通常为 0 或 128 MB 的系统预留,
     * 独显按自身显存上报, 因此判据取阈值而非是否为零 */
    static constexpr quint64 kDiscreteVramMinBytes = 512ull * 1024ull * 1024ull;
    /* 枚举适配器: 只做一次, 结果缓存在本类里 */
    const QVector<AdapterInfo> &adapterPool()
    {
        if (m_pooled) {
            return m_adapters;
        }
        m_pooled = true;
        m_adapters.clear();
#if defined(Q_OS_WIN)
        IDXGIFactory1 *factory = nullptr;
        if (FAILED(CreateDXGIFactory1(IID_IDXGIFactory1, reinterpret_cast<void **>(&factory)))
                || factory == nullptr) {
            logLine(QStringLiteral("探测图形适配器: 创建 DXGI 工厂失败"));
            return m_adapters;
        }
        for (UINT i = 0; ; ++i) {
            IDXGIAdapter1 *adapter = nullptr;
            const HRESULT hr = factory->EnumAdapters1(i, &adapter);
            if (hr == DXGI_ERROR_NOT_FOUND || adapter == nullptr) {
                break;
            }
            if (SUCCEEDED(hr)) {
                DXGI_ADAPTER_DESC1 desc;
                if (SUCCEEDED(adapter->GetDesc1(&desc))) {
                    AdapterInfo info;
                    info.name = QString::fromWCharArray(desc.Description);
                    info.vendorId = desc.VendorId;
                    info.deviceId = desc.DeviceId;
                    info.dedicatedVram = static_cast<quint64>(desc.DedicatedVideoMemory);
                    info.software = ((desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE) != 0);
                    info.discrete = (!info.software && info.dedicatedVram >= kDiscreteVramMinBytes);
                    info.luidLow = static_cast<quint32>(desc.AdapterLuid.LowPart);
                    info.luidHigh = static_cast<qint32>(desc.AdapterLuid.HighPart);
                    m_adapters.append(info);
                }
                adapter->Release();
            }
        }
        factory->Release();
#endif
        QStringList names;
        for (const AdapterInfo &one : m_adapters) {
            names.append(one.name + QStringLiteral("(") + adapterTypeName(one) + QStringLiteral(")"));
        }
        logLine(QStringLiteral("探测图形适配器: ") + (names.isEmpty()
                                                     ? QStringLiteral("无")
                                                     : names.join(QStringLiteral(", "))));
        return m_adapters;
    }
    /* 当前渲染后端能否接受 Direct3D 适配器: 未显式指定或指定为 Direct3D 时才行,
     * 命令行环境变量把后端换成 OpenGL 或 Vulkan 时不动设备 */
    static bool backendCanTakeAdapter()
    {
        const QSGRendererInterface::GraphicsApi api = QQuickWindow::graphicsApi();
        if (api == QSGRendererInterface::Unknown
                || api == QSGRendererInterface::Direct3D11
                || api == QSGRendererInterface::Direct3D12) {
            const QByteArray env = qgetenv("QSG_RHI_BACKEND");
            if (env.isEmpty()) {
                return true;
            }
            const QByteArray low = env.toLower();
            return (low.startsWith("d3d") || low.startsWith("direct3d"));
        }
        return false;
    }
    /* 适配器类型的显示名 */
    static QString adapterTypeName(const AdapterInfo &one)
    {
        if (one.software) {
            return QStringLiteral("software");
        }
        return (one.discrete? QStringLiteral("discrete"):QStringLiteral("integrated"));
    }
    /* 图形 API 的显示名 */
    static QString apiName(QSGRendererInterface::GraphicsApi api)
    {
        switch (api) {
        case QSGRendererInterface::Software:
            return QStringLiteral("software");
        case QSGRendererInterface::OpenGL:
            return QStringLiteral("opengl");
        case QSGRendererInterface::Direct3D11:
            return QStringLiteral("d3d11");
        case QSGRendererInterface::Direct3D12:
            return QStringLiteral("d3d12");
        case QSGRendererInterface::Vulkan:
            return QStringLiteral("vulkan");
        case QSGRendererInterface::Metal:
            return QStringLiteral("metal");
        default:
            break;
        }
#if defined(Q_OS_WIN)
        return QStringLiteral("d3d11");
#else
        return QStringLiteral("default");
#endif
    }
    /* 调试日志: 只在 --debug 时输出 */
    static void logLine(const QString &text)
    {
        if (!AppDebug::enabled()) {
            return;
        }
        qInfo().noquote() << QStringLiteral("[图形]") + text;
    }

    QVector<AdapterInfo> m_adapters;
    bool m_pooled = false;
    QPointer<QQuickWindow> m_window;
};
