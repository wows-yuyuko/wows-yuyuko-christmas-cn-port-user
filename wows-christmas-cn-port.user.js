// ==UserScript==
// @name         战舰世界国服船池提交
// @namespace    https://wows.shinoaki.com/
// @version      3.0.0
// @updateURL    https://cdn.jsdelivr.net/gh/wows-yuyuko/wows-yuyuko-christmas-cn-port-user@main/wows-christmas-cn-port.user.js
// @downloadURL  https://cdn.jsdelivr.net/gh/wows-yuyuko/wows-yuyuko-christmas-cn-port-user@main/wows-christmas-cn-port.user.js
// @description  主动请求 armory/logbook 的 vortex inventory 接口，把账号ID与战舰ID提交到 wows.shinoaki.com（支持国服/亚服/美服/欧服）
// @author       Xun
// @match        https://armory.wowsgame.cn/*
// @match        https://logbook.wowsgame.cn/*
// @match        https://armory.worldofwarships.asia/*
// @match        https://logbook.worldofwarships.asia/*
// @match        https://armory.worldofwarships.com/*
// @match        https://logbook.worldofwarships.com/*
// @match        https://armory.worldofwarships.eu/*
// @match        https://logbook.worldofwarships.eu/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      armory.wowsgame.cn
// @connect      vortex.wowsgame.cn
// @connect      armory.worldofwarships.asia
// @connect      vortex.worldofwarships.asia
// @connect      armory.worldofwarships.com
// @connect      vortex.worldofwarships.com
// @connect      armory.worldofwarships.eu
// @connect      vortex.worldofwarships.eu
// @connect      v3-api.wows.shinoaki.com
// @noframes
// ==/UserScript==

(function () {
    'use strict';

    // ============ 配置 ============
    const API_BASE = 'https://v3-api.wows.shinoaki.com';
    const API_PATH = '/public/wows/christmas/ship/port';
    const INVENTORY_BODY = JSON.stringify({
        query: '{ inventory { vehicles } }',
        variables: null,
        operationName: null
    });
    // key 与后端 WowsServer 枚举一致
    const REGIONS = [
        {key: 'cn', name: '国服', armory: 'armory.wowsgame.cn', logbook: 'logbook.wowsgame.cn', vortex: 'vortex.wowsgame.cn', lang: 'zh-cn'},
        {key: 'asia', name: '亚服', armory: 'armory.worldofwarships.asia', logbook: 'logbook.worldofwarships.asia', vortex: 'vortex.worldofwarships.asia', lang: 'zh-sg'},
        {key: 'na', name: '美服', armory: 'armory.worldofwarships.com', logbook: 'logbook.worldofwarships.com', vortex: 'vortex.worldofwarships.com', lang: 'zh-sg'},
        {key: 'eu', name: '欧服', armory: 'armory.worldofwarships.eu', logbook: 'logbook.worldofwarships.eu', vortex: 'vortex.worldofwarships.eu', lang: 'zh-sg'}
    ];
    // ==============================

    const STORE_PREFIX = 'wows_port_v2_';
    const UI_KEY = 'wows_port_ui_v1';
    const PANEL_ID = 'wows-port-panel';
    const LAUNCHER_ID = 'wows-port-launcher';
    const SHIP_ID_RE = /^\d{1,19}$/;
    const LANG_RE = /^\/([a-z]{2}(?:-[a-z]{2})?)(?:\/|$)/;

    const SITE = detectSite();
    const STORE_KEY = STORE_PREFIX + (SITE ? SITE.region.key : 'unknown');
    const state = {
        accountId: null,
        vehicles: [],
        capturedAt: 0,
        busy: false,
        message: '点击「获取我的数据」开始',
        messageType: 'info'
    };

    /**
     * 军械库与指挥官日志同区共用一个 vortex；日志站没有账号信息接口，借用同区军械库的
     */
    function detectSite() {
        const host = location.hostname;
        const region = REGIONS.find(r => r.armory === host || r.logbook === host);
        if (!region) return null;
        const isLogbook = region.logbook === host;
        const match = location.pathname.match(LANG_RE);
        const lang = match ? match[1] : region.lang;
        return {
            region: region,
            isLogbook: isLogbook,
            name: region.name + ' · ' + (isLogbook ? '指挥官日志' : '军械库'),
            accountInfoUrl: 'https://' + region.armory + '/' + lang + '/api/account/info/',
            inventoryUrl: 'https://' + region.vortex + '/api/graphql/inventory/',
            // 日志站跨域到军械库会被 CORS 拦，直接走 GM 请求
            gmFirst: isLogbook
        };
    }

    // ---------- 本地缓存（按服务器分开存，切区不串数据） ----------
    const storage = {
        get(key, def) {
            try {
                if (typeof GM_getValue === 'function') {
                    const v = GM_getValue(key, null);
                    return v == null ? def : (typeof v === 'string' ? JSON.parse(v) : v);
                }
                const raw = localStorage.getItem(key);
                return raw ? JSON.parse(raw) : def;
            } catch (e) {
                return def;
            }
        },
        set(key, value) {
            try {
                const text = JSON.stringify(value);
                if (typeof GM_setValue === 'function') GM_setValue(key, text);
                else localStorage.setItem(key, text);
            } catch (e) {
                /* 忽略存储异常 */
            }
        }
    };

    // ---------- 界面状态（收起状态与图标位置，跨服务器共用一份） ----------
    const ui = (() => {
        const saved = storage.get(UI_KEY, null) || {};
        return {
            collapsed: saved.collapsed === true,
            // 默认让开官网顶栏，不然图标会压在导航上
            top: Number.isFinite(saved.top) ? saved.top : 96
        };
    })();

    function saveUi() {
        storage.set(UI_KEY, {collapsed: ui.collapsed, top: ui.top});
    }

    function loadCache() {
        const cache = storage.get(STORE_KEY, null);
        if (cache && Array.isArray(cache.vehicles)) {
            state.vehicles = cache.vehicles
                .map(v => Number(v))
                .filter(v => Number.isSafeInteger(v) && v > 0);
            state.capturedAt = cache.capturedAt || 0;
            state.accountId = cache.accountId || null;
            if (state.vehicles.length) {
                setMessage('本地缓存 ' + state.vehicles.length + ' 艘，可重新获取或直接提交', 'info');
            }
        }
    }

    function saveCache() {
        storage.set(STORE_KEY, {
            accountId: state.accountId,
            vehicles: state.vehicles,
            capturedAt: state.capturedAt
        });
    }

    // ---------- 请求工具 ----------
    function parseResponse(status, text) {
        let json = null;
        try {
            json = text ? JSON.parse(text) : null;
        } catch (e) {
            /* 非 JSON 响应（未登录时可能被重定向到首页 HTML） */
        }
        return {status: status, json: json};
    }

    function gmRequest(url, init) {
        return new Promise((resolve, reject) => {
            if (typeof GM_xmlhttpRequest !== 'function') {
                reject(new Error('GM_xmlhttpRequest 不可用'));
                return;
            }
            GM_xmlhttpRequest({
                method: init.method || 'GET',
                url: url,
                data: init.body,
                headers: init.headers || {},
                withCredentials: true,
                timeout: 20000,
                onload: r => resolve(parseResponse(r.status, r.responseText)),
                onerror: () => reject(new Error('网络请求失败')),
                ontimeout: () => reject(new Error('网络请求超时'))
            });
        });
    }

    async function pageRequest(url, init) {
        const response = await fetch(url, Object.assign({credentials: 'include'}, init));
        return parseResponse(response.status, await response.text());
    }

    /** gmFirst=true 先走 GM（跨域且页面侧被 CORS 拦的接口），否则先页面 fetch，失败再退回 GM */
    async function requestJson(url, init, gmFirst) {
        if (gmFirst && typeof GM_xmlhttpRequest === 'function') {
            try {
                return await gmRequest(url, init);
            } catch (e) {
                /* 退回页面请求 */
            }
        }
        try {
            return await pageRequest(url, init);
        } catch (e) {
            if (!gmFirst && typeof GM_xmlhttpRequest === 'function') {
                return gmRequest(url, init);
            }
            throw e;
        }
    }

    async function fetchAccountId() {
        if (!SITE) throw new Error('当前页面不是支持的军械库 / 指挥官日志站点');
        let lastError = null;
        try {
            const result = await requestJson(SITE.accountInfoUrl, {}, SITE.gmFirst);
            if (result.status >= 200 && result.status < 300 && result.json && result.json.id) {
                const id = Number(result.json.id);
                if (Number.isSafeInteger(id) && id > 0) return String(id);
            }
            lastError = new Error(result.json === null
                ? '接口返回空，可能未登录或登录已过期'
                : '账号信息接口返回异常（HTTP ' + result.status + '）');
        } catch (e) {
            lastError = e;
        }
        throw new Error('未获取到账号ID，请确认已在' + SITE.region.name + '官网登录（'
            + (lastError ? lastError.message : '未知错误') + '）');
    }

    function normalizeVehicles(vehicles) {
        const ids = [];
        const seen = new Set();
        for (const item of vehicles) {
            const text = String(item == null ? '' : item).trim();
            if (!SHIP_ID_RE.test(text)) continue;
            const id = Number(text);
            if (!Number.isSafeInteger(id) || seen.has(id)) continue;
            seen.add(id);
            ids.push(id);
        }
        return ids;
    }

    async function fetchVehicles() {
        let lastError = null;
        try {
            const result = await requestJson(SITE.inventoryUrl, {
                method: 'POST',
                headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
                body: INVENTORY_BODY
            }, SITE.gmFirst);
            const json = result.json;
            const vehicles = json && json.data && json.data.inventory && json.data.inventory.vehicles;
            if (Array.isArray(vehicles)) return normalizeVehicles(vehicles);
            if (json && json.data && json.data.inventory === null) {
                lastError = new Error('inventory 返回空数据，可能未登录或登录已过期');
            } else if (json && json.errors) {
                lastError = new Error('inventory 接口返回错误：' + JSON.stringify(json.errors).slice(0, 120));
            } else {
                lastError = new Error('inventory 接口响应异常（HTTP ' + result.status + '）');
            }
        } catch (e) {
            lastError = e;
        }
        throw new Error('获取港口数据失败：' + (lastError ? lastError.message : '未知错误'));
    }

    // ---------- 业务流程 ----------
    async function fetchData() {
        if (state.busy) return;
        state.busy = true;
        setMessage('正在获取账号信息…', 'info');
        render();
        try {
            const accountId = await fetchAccountId();
            state.accountId = accountId;
            saveCache();
            setMessage('正在获取港口战舰数据…', 'info');
            render();
            const vehicles = await fetchVehicles();
            if (vehicles.length === 0) {
                throw new Error('接口返回的战舰列表为空，请在官网确认账号状态');
            }
            state.vehicles = vehicles;
            state.capturedAt = Date.now();
            saveCache();
            setMessage('获取成功，共 ' + vehicles.length + ' 艘，点击「提交到网站」上传', 'ok');
        } catch (e) {
            setMessage(e.message || String(e), 'err');
        } finally {
            state.busy = false;
            render();
        }
    }

    async function submit() {
        if (state.busy) return;
        if (!state.accountId) {
            setMessage('请先点击「获取我的数据」', 'err');
            render();
            return;
        }
        if (state.vehicles.length === 0) {
            setMessage('还没有战舰数据，请先点击「获取我的数据」', 'err');
            render();
            return;
        }
        state.busy = true;
        setMessage('正在提交 ' + state.vehicles.length + ' 艘…', 'info');
        render();
        try {
            const json = await postJson(API_BASE + API_PATH, JSON.stringify({
                server: SITE.region.key,
                accountId: Number(state.accountId),
                vehicles: state.vehicles
            }));
            if (json && json.code === 200) {
                setMessage('提交成功，共 ' + json.data + ' 艘', 'ok');
            } else {
                setMessage('提交失败：' + ((json && json.message) || '未知错误'), 'err');
            }
        } catch (e) {
            setMessage(e.message || String(e), 'err');
        } finally {
            state.busy = false;
            render();
        }
    }

    function postJson(url, body) {
        return new Promise((resolve, reject) => {
            const onOk = text => {
                try {
                    resolve(JSON.parse(text));
                } catch (e) {
                    reject(new Error('提交接口返回解析失败'));
                }
            };
            if (typeof GM_xmlhttpRequest === 'function') {
                GM_xmlhttpRequest({
                    method: 'POST',
                    url: url,
                    data: body,
                    headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
                    timeout: 30000,
                    onload: r => onOk(r.responseText),
                    onerror: () => reject(new Error('提交接口请求失败')),
                    ontimeout: () => reject(new Error('提交接口请求超时'))
                });
            } else {
                fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: body})
                    .then(r => r.text())
                    .then(onOk)
                    .catch(() => reject(new Error('提交接口请求失败')));
            }
        });
    }

    function setMessage(message, type) {
        state.message = message;
        state.messageType = type;
    }

    // ---------- 面板 ----------
    function buildPanel() {
        const panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.style.cssText = [
            'position:fixed', 'left:16px', 'top:' + ui.top + 'px', 'z-index:2147483647',
            'width:300px', 'max-height:calc(100vh - 32px)', 'overflow:auto', 'padding:14px',
            'border-radius:12px', 'background:#1c2330', 'color:#e6edf3',
            'font:13px/1.6 "Microsoft YaHei",sans-serif',
            'box-shadow:0 8px 28px rgba(0,0,0,.5)', 'border:1px solid #2f3b4d', 'box-sizing:border-box'
        ].join(';');
        panel.innerHTML =
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">' +
            '  <span style="font-weight:600;font-size:14px">圣诞船池提交（' + SITE.region.name + '）</span>' +
            '  <span style="display:flex;align-items:center;gap:9px">' +
            '    <span data-role="collapse" title="收起为图标" style="cursor:pointer;color:#8b98ab;font-size:15px;line-height:1">&laquo;</span>' +
            '    <span data-role="close" title="关闭" style="cursor:pointer;color:#8b98ab;font-size:16px;line-height:1">&times;</span>' +
            '  </span>' +
            '</div>' +

            '<div style="background:#161b24;border:1px solid #2f3b4d;border-radius:8px;padding:9px 10px;margin-bottom:10px;color:#b6c2d2">' +
            '  点击「获取我的数据」后，脚本会向' + SITE.region.name + '官网接口查询你的账号ID与港口战舰，' +
            '  确认后由你点击「提交到网站」上传到 <span style="color:#e6edf3">wows.shinoaki.com</span>，用于统计圣诞船池。' +
            '</div>' +

            '<details style="margin-bottom:10px;color:#b6c2d2">' +
            '  <summary style="cursor:pointer;color:#58a6ff;outline:none">采集内容与用途说明</summary>' +
            '  <div style="margin-top:6px;display:grid;row-gap:4px">' +
            '    <div><span style="color:#8b98ab">采集内容：</span>账号ID、港口中拥有的战舰ID列表</div>' +
            '    <div><span style="color:#8b98ab">请求接口：</span>官网的账号信息接口与 vortex inventory 接口</div>' +
            '    <div><span style="color:#8b98ab">用途：</span>仅用于本站圣诞活动船池统计与掉落概率分析</div>' +
            '    <div><span style="color:#8b98ab">不会采集：</span>密码、令牌、战绩、聊天等任何其他信息</div>' +
            '    <div><span style="color:#8b98ab">保留方式：</span>数据保存在本地浏览器缓存，可随时关闭面板或清除</div>' +
            '  </div>' +
            '</details>' +

            '<div style="display:grid;row-gap:2px;margin-bottom:10px">' +
            '  <div><span style="color:#8b98ab">当前页面：</span><span data-role="site">-</span></div>' +
            '  <div><span style="color:#8b98ab">账号ID：</span><span data-role="account">未获取</span></div>' +
            '  <div><span style="color:#8b98ab">已获取：</span><span data-role="count">0 艘</span></div>' +
            '  <div><span style="color:#8b98ab">获取时间：</span><span data-role="time">-</span></div>' +
            '</div>' +

            '<div style="display:flex;gap:8px">' +
            '  <button data-role="fetch" style="flex:1;padding:8px 0;border:1px solid #2f81f7;border-radius:7px;background:transparent;color:#58a6ff;font-size:13px;font-weight:600;cursor:pointer">获取我的数据</button>' +
            '  <button data-role="submit" style="flex:1;padding:8px 0;border:0;border-radius:7px;background:#2f81f7;color:#fff;font-size:13px;font-weight:600;cursor:pointer">提交到网站</button>' +
            '</div>' +
            '<div data-role="message" style="margin-top:8px;word-break:break-all;min-height:20px"></div>';

        panel.querySelector('[data-role="close"]').addEventListener('click', () => panel.remove());
        panel.querySelector('[data-role="collapse"]').addEventListener('click', collapse);
        panel.querySelector('[data-role="fetch"]').addEventListener('click', fetchData);
        panel.querySelector('[data-role="submit"]').addEventListener('click', submit);
        return panel;
    }

    function render() {
        const panel = document.getElementById(PANEL_ID);
        if (!panel) return;
        panel.querySelector('[data-role="site"]').textContent = SITE.name;
        panel.querySelector('[data-role="account"]').textContent = state.accountId || '未获取';
        panel.querySelector('[data-role="count"]').textContent = state.vehicles.length + ' 艘';
        panel.querySelector('[data-role="time"]').textContent = state.capturedAt
            ? new Date(state.capturedAt).toLocaleString()
            : '-';

        const fetchButton = panel.querySelector('[data-role="fetch"]');
        fetchButton.disabled = state.busy;
        fetchButton.textContent = state.busy ? '请求中…' : '获取我的数据';
        fetchButton.style.opacity = fetchButton.disabled ? '0.55' : '1';
        fetchButton.style.cursor = fetchButton.disabled ? 'not-allowed' : 'pointer';

        const submitButton = panel.querySelector('[data-role="submit"]');
        submitButton.disabled = state.busy || state.vehicles.length === 0 || !state.accountId;
        submitButton.style.opacity = submitButton.disabled ? '0.55' : '1';
        submitButton.style.cursor = submitButton.disabled ? 'not-allowed' : 'pointer';

        const message = panel.querySelector('[data-role="message"]');
        message.textContent = state.message;
        message.style.color = state.messageType === 'ok' ? '#3fb950'
            : state.messageType === 'err' ? '#f85149' : '#8b98ab';
    }

    // ---------- 收起后的边缘图标 ----------
    function buildLauncher() {
        const el = document.createElement('div');
        el.id = LAUNCHER_ID;
        el.title = '圣诞船池提交（点击展开，可上下拖动）';
        el.style.cssText = [
            'position:fixed', 'left:0', 'top:' + ui.top + 'px', 'z-index:2147483647',
            'width:26px', 'height:52px', 'box-sizing:border-box', 'border-radius:0 9px 9px 0',
            'background:#2f81f7', 'color:#fff', 'cursor:pointer', 'user-select:none',
            'touch-action:none', 'display:flex', 'align-items:center', 'justify-content:center',
            'box-shadow:2px 0 12px rgba(47,129,247,.45)', 'transition:background .15s'
        ].join(';');
        const text = document.createElement('span');
        text.textContent = '船池';
        text.style.cssText = 'writing-mode:vertical-rl;letter-spacing:2px;font:600 13px/1 "Microsoft YaHei",sans-serif';
        el.appendChild(text);
        el.addEventListener('mouseenter', () => { el.style.background = '#4a95ff'; });
        el.addEventListener('mouseleave', () => { el.style.background = '#2f81f7'; });
        bindLauncherDrag(el);
        return el;
    }

    /** 图标只贴左边上下拖，松手存位置；没拖动就当成点击 → 展开面板 */
    function bindLauncherDrag(el) {
        let drag = null;
        el.addEventListener('pointerdown', e => {
            drag = {startY: e.clientY, startTop: ui.top, moved: false};
            el.setPointerCapture(e.pointerId);
        });
        el.addEventListener('pointermove', e => {
            if (!drag) return;
            const dy = e.clientY - drag.startY;
            if (Math.abs(dy) > 3) drag.moved = true;
            const maxTop = Math.max(0, window.innerHeight - el.offsetHeight);
            ui.top = Math.min(Math.max(0, drag.startTop + dy), maxTop);
            el.style.top = ui.top + 'px';
        });
        el.addEventListener('pointerup', e => {
            if (!drag) return;
            const moved = drag.moved;
            drag = null;
            el.releasePointerCapture(e.pointerId);
            if (moved) saveUi();
            else expand();
        });
        el.addEventListener('pointercancel', () => {
            if (!drag) return;
            drag = null;
            saveUi();
        });
    }

    function showPanel() {
        const launcher = document.getElementById(LAUNCHER_ID);
        if (launcher) launcher.remove();
        if (document.getElementById(PANEL_ID)) return;
        const panel = buildPanel();
        document.body.appendChild(panel);
        // 面板比视口高时把顶部夹回可见范围
        const maxTop = Math.max(0, window.innerHeight - panel.offsetHeight - 8);
        panel.style.top = Math.min(ui.top, maxTop) + 'px';
        render();
    }

    function showLauncher() {
        const panel = document.getElementById(PANEL_ID);
        if (panel) panel.remove();
        if (document.getElementById(LAUNCHER_ID)) return;
        const el = buildLauncher();
        // 换了小窗口后旧位置可能落到屏幕外，收一下
        const maxTop = Math.max(0, window.innerHeight - el.offsetHeight);
        if (ui.top > maxTop) {
            ui.top = maxTop;
            el.style.top = ui.top + 'px';
        }
        document.body.appendChild(el);
    }

    function collapse() {
        ui.collapsed = true;
        saveUi();
        showLauncher();
    }

    function expand() {
        ui.collapsed = false;
        saveUi();
        showPanel();
    }

    function mount() {
        if (!SITE || !document.body) return;
        if (ui.collapsed) showLauncher();
        else showPanel();
    }

    loadCache();
    let observed = false;
    function observe() {
        if (observed || !document.documentElement) return;
        observed = true;
        new MutationObserver(mount).observe(document.documentElement, {childList: true, subtree: true});
    }

    observe();
    if (document.body) mount();
    else document.addEventListener('DOMContentLoaded', mount);
})();
