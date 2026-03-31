// content.js - 商用版全链路 RPA 引擎 (v4 - CSP安全 + 极速优化 + 打招呼链路修复)

const sleep = ms => new Promise(res => setTimeout(res, ms));

// 安全点击：避免触发 Boss 页面 CSP 拦截 javascript: 协议
function safeClick(el) {
    if (!el) return;
    // 如果是 <a> 且 href 为 javascript:xxx，先移除以避免 CSP 报错
    if (el.tagName === 'A' && el.getAttribute('href')?.startsWith('javascript:')) {
        el.removeAttribute('href');
    }
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
}

async function sendAsyncMessage(action, payload, timeoutMs = 60000) {
    return new Promise(resolve => {
        let fired = false;
        const timer = setTimeout(() => {
            if (!fired) {
                fired = true;
                resolve({ success: false, error: `执行超过 ${timeoutMs/1000}s, 被强制熔断` });
            }
        }, timeoutMs);
        
        try {
            chrome.runtime.sendMessage({ action, payload }, (res) => {
                if (!fired) {
                    fired = true;
                    clearTimeout(timer);
                    if (chrome.runtime.lastError) {
                        resolve({ success: false, error: chrome.runtime.lastError.message });
                    } else {
                        resolve(res || { success: false, error: '后台 Worker 返回为空' });
                    }
                }
            });
        } catch (e) {
            if (!fired) {
                fired = true;
                clearTimeout(timer);
                resolve({ success: false, error: e.message });
            }
        }
    });
}

// ===================
// 日志与基础工具
// ===================
function getElementByXpath(path) {
    try {
        return document.evaluate(path, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
    } catch(e) {
        return null;
    }
}

function proLog(msg, color = '#475569') {
    console.log(`[🤖 RPA] ${msg}`);
    const logger = document.getElementById('boss-pro-logger');
    if (!logger) return;
    const item = document.createElement('div');
    item.className = 'log-item';
    item.style.color = color;
    item.innerHTML = `<span class="log-time">${new Date().toLocaleTimeString()}</span>${msg}`;
    logger.appendChild(item);
    requestAnimationFrame(() => {
        item.scrollIntoView({ behavior: "smooth", block: "end" });
    });
}

// ===================
// 萃取右侧详细面板 (商用级满血全维元数据解析)
// ===================
function extractRightPanelJobData() {
    const $ = selector => document.querySelector(selector) || { innerText: '' };
    const $$ = selector => Array.from(document.querySelectorAll(selector)).map(e => e.innerText).join(' | ');

    // 核心硬数据 (精准 XPath + CSS 容灾)
    const companyXpathNode = getElementByXpath('//*[@id="wrap"]/div[2]/div[3]/div/div/div[1]/ul/div[1]/div/li/div[2]/a/span');
    const salaryXpathNode  = getElementByXpath('//*[@id="wrap"]/div[2]/div[3]/div/div/div[1]/ul/div[1]/div/li/div[1]/div/span');
    const requirementsNode = getElementByXpath('//*[@id="wrap"]/div[2]/div[3]/div/div/div[1]/ul/div[2]/div/li/div[1]/ul');
    const jdXpathNode = getElementByXpath('//*[@id="wrap"]/div[2]/div[3]/div/div/div[2]/div[1]/div[2]/p');
    
    const companyName = companyXpathNode ? companyXpathNode.innerText : ($('.job-detail-company .name').innerText || '未知公司');
    const currSalary  = salaryXpathNode ? salaryXpathNode.innerText : ($('.job-detail-box .salary').innerText || '薪水未定');
    const tagsText    = requirementsNode ? requirementsNode.innerText : '';
    const jdNode = jdXpathNode || document.querySelector('.job-sec-text') || document.querySelector('.job-detail-section');
    const jdText = jdNode ? jdNode.innerText : '';

    // HR状态
    const hrName = $('.job-boss-info .name').innerText || $('.boss-info-box .name').innerText;
    const hrTitle = $('.job-boss-info .boss-title').innerText || $('.boss-info-box .boss-info-attr').innerText || $('.boss-info-attr').innerText;
    const hrActive = $('.boss-online-status').innerText || $('.boss-active-time').innerText;
    const hrInfo = `${hrName} (${hrTitle}) - 状态: ${hrActive}`;

    // 公司标签
    const companyTags = $$('.sider-company li');

    // 福利标签池
    let welfare = $$('.job-tags span');
    if (!welfare) welfare = $$('.tag-container div');

    // 地理位置
    const location = $('.location-address').innerText;

    const requirements = `【硬标签】${tagsText}\n【岗位详情】${jdText.replace(/\n\s*\n/g, '\n')}`.substring(0, 2500);

    return {
        company: companyName,
        salary: currSalary,
        hrInfo: hrInfo.trim(),
        hrActive: hrActive.trim(),
        companyTags: companyTags.trim(),
        welfare: welfare.trim(),
        location: location.trim(),
        requirements: requirements
    };
}

function getTalkButton() {
    // 方法1: 精确 XPath（用户原始提供）
    const btnXpath = getElementByXpath('//*[@id="wrap"]/div[2]/div[3]/div/div/div[2]/div[1]/div[1]/div[2]/a[2]');
    if (btnXpath && (btnXpath.innerText.includes('沟通') || btnXpath.innerText.includes('继续'))) return btnXpath;
    
    // 方法2: Boss 直聘常用 class 名精确匹配
    const cssBtn = document.querySelector('.op-btn-chat') || document.querySelector('a.op-btn.op-btn-chat') || document.querySelector('.btn-startchat');
    if (cssBtn) return cssBtn;

    // 方法3: 暴力文字搜索（终极兜底）
    const allBtns = document.querySelectorAll('a, button');
    for (const b of allBtns) {
        const txt = b.innerText.trim();
        if (txt === '立即沟通' || txt === '继续沟通') return b;
    }
    return null;
}

// ===================
// 界面注入
// ===================
function injectProfessionalPanel() {
    if (document.getElementById('boss-pro-panel')) return;
    const panelHTML = `
        <div id="boss-pro-panel">
            <div id="boss-pro-header">
                <div class="title">🚀 AI 全自动投递引擎</div>
                <div class="status-indicator" id="pro-status-badge">待命💤</div>
            </div>
            <div id="boss-pro-body">
                <div id="boss-pro-controls">
                    <button class="boss-pro-btn start" id="pro-btn-start">▶ [F8] 启动</button>
                    <button class="boss-pro-btn stop" id="pro-btn-stop" disabled>⏹ [F9] 停机</button>
                </div>
                <div style="font-size:12px;color:#64748b;display:flex;justify-content:space-between;padding:0 4px;">
                    <span>实时作战日志</span><span id="pro-running-stats">已投递: 0</span>
                </div>
                <div id="boss-pro-logger">
                    <div class="log-item"><span class="log-time">${new Date().toLocaleTimeString()}</span>控制台已就绪。请设定页面筛选条件后按 F8 启动。</div>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', panelHTML);

    const panel = document.getElementById('boss-pro-panel');
    document.getElementById('boss-pro-header').addEventListener('click', () => panel.classList.toggle('minimized'));
    document.getElementById('pro-btn-start').addEventListener('click', () => window.RPAEngine.start());
    document.getElementById('pro-btn-stop').addEventListener('click', () => window.RPAEngine.stop());
}


// ===================
// 全链路自动化引擎 (v3)
// ===================
class BossProfessionalBot {
    constructor() {
        this.isRunning = false;
        this.appliedCount = 0;
        this.minScore = 70; 
    }

    updateStatus(text, color, btnStart, btnStop, badgBg) {
        const badge = document.getElementById('pro-status-badge');
        if(badge) {
            badge.innerText = text;
            badge.style.background = badgBg || 'rgba(255,255,255,0.2)';
        }
        const bStart = document.getElementById('pro-btn-start');
        const bStop = document.getElementById('pro-btn-stop');
        if(bStart) bStart.disabled = !btnStart;
        if(bStop) bStop.disabled = !btnStop;
    }

    async start() {
        if (this.isRunning) return;
        
        // 商用版：API Key 已硬编码在 background.js，此处仅读取用户偏好
        let config = {};
        try {
            config = await new Promise((resolve, reject) => {
                chrome.storage.local.get(['minScore'], (res) => {
                    if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
                    else resolve(res || {});
                });
            });
        } catch (e) {
            alert('❌ 插件刚刚更新过代码！\n请先按 F5 刷新此网页，然后再按 F8 启动。\n\n(' + e.message + ')');
            return;
        }

        this.minScore = config.minScore || 70;
        this.isRunning = true;
        this.updateStatus(`作战中(>=${this.minScore})`, 'white', false, true, '#e74c3c');
        
        proLog('🔥 引擎点火！开始全自动扫描 + AI打分 + 精准投递...', '#00d2b1');
        
        while (this.isRunning) {
            try {
                await this.executeJobLoop();
                proLog('🔁 当前可见卡片已扫完，向下滚动加载新数据...', '#8e44ad');
                window.scrollBy(0, document.body.scrollHeight || window.innerHeight);
                await sleep(2000); 
            } catch (error) {
                proLog(`⚠️ 崩溃: ${error.message}，3秒后自动恢复...`, '#e67e22');
                await sleep(3000);
            }
        }
    }

    stop() {
        this.isRunning = false;
        this.updateStatus('已停机⏹', 'white', true, false);
        proLog('⏹ 引擎已安全停机。');
    }

    async executeJobLoop() {
        const cards = document.querySelectorAll('.job-card-wrapper:not(.pro-analyzed), .job-card-box:not(.pro-analyzed)');
        if (cards.length === 0) return;

        // T1 本地黑词快切
        const t1Blacklist = ['销售', '纯提成', '储备干部', '保险代理']; 

        for (let card of cards) {
            if (!this.isRunning) break;
            card.classList.add('pro-analyzed');
            
            const listTitle = (card.querySelector('.job-name') || card.querySelector('.job-title'))?.innerText || '职缺';
            
            // T1 毫秒级过滤
            if (t1Blacklist.some(word => listTitle.includes(word))) {
                proLog(`🗑️ [T1本地拦截] [${listTitle}] 命中黑名单，跳过`, '#7f8c8d');
                card.style.filter = 'grayscale(100%)';
                card.style.opacity = '0.15';
                continue; 
            }

            card.scrollIntoView({ behavior: 'smooth', block: 'center' }); 
            card.style.boxShadow = '0 0 10px #f1c40f'; 

            proLog(`🔎 展开 [${listTitle}]，抓取全维数据...`);
            safeClick(card);
            await sleep(1500 + Math.random() * 500); 

            const deepData = extractRightPanelJobData();
            
            if (!deepData.requirements || deepData.requirements.length < 5) {
                proLog(`⚠️ 数据为空（反爬或加载失败），跳过`, '#e67e22');
                card.style.boxShadow = 'none';
                continue;
            }

            proLog(`⚖ 公司:${deepData.company} | 薪:${deepData.salary} | HR:${deepData.hrActive || '?'} → AI打分中...`, '#95a5a6');
            const jobData = { title: listTitle, ...deepData };
            
            let scoreRes = null;
            for(let attempt = 1; attempt <= 2; attempt++) {
                scoreRes = await sendAsyncMessage('score_job', { jobData }, 60000);
                if (scoreRes && scoreRes.success) break;
                
                proLog(`⚠️ API受阻(第${attempt}次): [${scoreRes?.error || '未知'}]`, '#d35400');
                if (attempt < 2) {
                    proLog('🔄 2秒后重试...', '#7f8c8d');
                    await sleep(2000);
                }
            }

            if (scoreRes && scoreRes.success) {
                const score = parseInt(scoreRes.data.score);
                const colorCode = score >= this.minScore ? '#2ecc71' : '#7f8c8d';
                proLog(`📊 【${score}分】 ${scoreRes.data.reason}`, colorCode);
                
                const badge = document.createElement('div');
                badge.className = 'boss-ai-badge';
                badge.innerHTML = `AI ${score}分<span class="tooltip">${scoreRes.data.reason}</span>`;
                card.style.position = 'relative';
                card.appendChild(badge);

                if (score < this.minScore) {
                    proLog('❌ 未达标，淘汰。', '#7f8c8d');
                    card.style.filter = 'grayscale(100%)';
                    card.style.opacity = '0.35';
                    card.style.boxShadow = 'none';
                    badge.classList.add('boss-ai-low');
                } else {
                    proLog('✅ 达标！开始打招呼投递...', '#2ecc71');
                    badge.classList.add('boss-ai-high');
                    card.style.border = '2px solid #2ecc71';
                    
                    const success = await this.drillAndApply(deepData);
                    if (success) {
                        this.appliedCount++;
                        const statDom = document.getElementById('pro-running-stats');
                        if (statDom) statDom.innerText = `已投递: ${this.appliedCount}`;
                    }
                }
            } else {
                proLog('🚫 AI无响应，跳过此岗位', '#e74c3c');
                card.style.border = '1px solid #e74c3c';
            }

            // 防风控随机休息
            const restTime = 2000 + Math.random() * 2000;
            proLog(`---- 防风控休息 ${(restTime/1000).toFixed(1)}s ----`);
            await sleep(restTime); 
        }
    }

    async drillAndApply(deepData) {
        // 记住当前列表页 URL，以便发送后回退
        const listPageUrl = window.location.href;

        // ======== 第一步：找到"立即沟通"按钮并点击 ========
        const talkBtn = getTalkButton();
        if (!talkBtn) {
            proLog('⚠️ 未找到"立即沟通"按钮（已招满/已沟通/需登录）', '#e67e22');
            return false;
        }

        proLog('👆 点击"立即沟通"，等待弹窗...', '#3498db');
        safeClick(talkBtn);
        await sleep(2000); 

        // ======== 第二步：精确定位弹窗内的输入框 ========
        // 用户实测提供的精确 XPath:
        // 弹窗容器: /html/body/div[11]/div[2]
        // 输入框(p标签): /html/body/div[11]/div[2]/div[2]/p
        // 发送按钮: /html/body/div[11]/div[2]/div[3]/a[2]
        
        let inputArea = null;
        let sendBtn = null;

        // 尝试 XPath 精准（div[11] 的序号可能随页面不同变化，所以做多层兼容）
        for (let i = 8; i <= 20; i++) {
            inputArea = getElementByXpath(`/html/body/div[${i}]/div[2]/div[2]/p`);
            if (inputArea) {
                sendBtn = getElementByXpath(`/html/body/div[${i}]/div[2]/div[3]/a[2]`);
                proLog(`📝 命中弹窗输入框 (div[${i}])`, '#3498db');
                break;
            }
        }

        // CSS 兜底：如果 XPath 全都没命中，尝试通用选择器
        if (!inputArea) {
            // Boss 弹窗通常是 body 下最后几个 div 之一
            const allDialogs = document.querySelectorAll('body > div');
            for (const dialog of allDialogs) {
                const pInput = dialog.querySelector('div > div > p[contenteditable], div > p');
                if (pInput && pInput.isContentEditable) {
                    inputArea = pInput;
                    // 发送按钮通常在同级或父级的下一个兄弟节点里
                    const parentSection = pInput.closest('div').parentElement;
                    if (parentSection && parentSection.nextElementSibling) {
                        const links = parentSection.nextElementSibling.querySelectorAll('a');
                        sendBtn = links.length >= 2 ? links[1] : links[0]; // 第二个 a 通常是发送
                    }
                    break;
                }
            }
        }

        // 再兜底：contenteditable 通用搜索
        if (!inputArea) {
            inputArea = document.querySelector('[contenteditable="true"]') || document.querySelector('textarea');
        }

        if (!inputArea) {
            proLog('⚠️ 弹窗未弹出或输入框不可探测（可能触发了验证码）', '#e74c3c');
            return false;
        }

        // ======== 第三步：AI 生成基于简历的精准破冰语 ========
        proLog('🧠 AI 正在根据您的简历匹配 JD 生成定制破冰语...', '#3498db');
        
        let aiRes = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
            aiRes = await sendAsyncMessage('generate_greeting', { 
                jobDetails: deepData.requirements,
                jobTitle: deepData.company + ' - ' + (deepData.salary || ''),
                hrInfo: deepData.hrInfo || ''
            }, 45000);
            if (aiRes && aiRes.success) break;
            proLog(`⚠️ 语料生成受阻(${attempt}/2): ${aiRes?.error || ''}`, '#d35400');
            if (attempt < 2) await sleep(1500);
        }
        
        if (!aiRes || !aiRes.success) {
            proLog('❌ AI 无法生成破冰语，跳过此岗位', '#e74c3c');
            this.tryCloseDialog();
            return false;
        }

        // 清洗 AI 输出（去掉代码块标记、多余引号等）
        const greeting = aiRes.data
            .replace(/```[\s\S]*?```/g, '')
            .replace(/^["'`]|["'`]$/g, '')
            .replace(/^\n+|\n+$/g, '')
            .trim();

        proLog(`✍ 破冰语: "${greeting.substring(0, 60)}..."`, '#3498db');

        // ======== 第四步：填入文本 ========
        // Boss 直聘弹窗的输入框是 <p> 标签（contenteditable），不是 textarea
        if (inputArea.tagName === 'P' || inputArea.isContentEditable) {
            inputArea.textContent = greeting;
            // 触发 Boss 的内部事件监听
            inputArea.dispatchEvent(new Event('input', { bubbles: true }));
            inputArea.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
            inputArea.value = greeting;
            inputArea.dispatchEvent(new Event('input', { bubbles: true }));
        }
        
        await sleep(800);

        // ======== 第五步：点击发送 ========
        if (!sendBtn) {
            // 如果之前没找到，再尝试暴力搜索
            const allBtns = document.querySelectorAll('a, button');
            for (const b of allBtns) {
                if (b.innerText.trim() === '发送') { sendBtn = b; break; }
            }
        }

        if (sendBtn) {
            safeClick(sendBtn);
            proLog('📨 ✅ 破冰语已成功发送给 HR！', '#2ecc71');
        } else {
            proLog('📨 未找到发送按钮，尝试 Enter 键...', '#e67e22');
            inputArea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
            inputArea.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', keyCode: 13, bubbles: true }));
            inputArea.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, bubbles: true }));
        }

        await sleep(1500);

        // ======== 第六步：回退到列表页继续筛选 ========
        // 检查是否跳转到了聊天页
        if (window.location.href.includes('/chat/') || window.location.href !== listPageUrl) {
            proLog('🔙 检测到页面跳转至聊天页，正在自动回退到职位列表...', '#8e44ad');
            window.history.back();
            await sleep(2000);
            // 如果 history.back 没用（可能被 Boss 拦截），直接导航回去
            if (window.location.href.includes('/chat/')) {
                window.location.href = listPageUrl;
                await sleep(3000);
            }
        } else {
            // 没有跳转，说明是弹窗模式，尝试关闭弹窗
            this.tryCloseDialog();
        }

        return true;
    }

    // 尝试关闭各种可能的弹窗/对话框
    tryCloseDialog() {
        const closeSelectors = [
            '.dialog-close', '.icon-close', '.close-dialog',
            '.greet-boss-dialog .close', '.close-btn',
        ];
        for (const sel of closeSelectors) {
            const closeBtn = document.querySelector(sel);
            if (closeBtn) { closeBtn.click(); return; }
        }
        // 如果都没找到，尝试按 Escape 关闭
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    }
}

// 绑定快捷键
document.addEventListener('keydown', (e) => {
    if (e.key === 'F8' && window.RPAEngine) window.RPAEngine.start();
    if (e.key === 'F9' && window.RPAEngine) window.RPAEngine.stop();
});

setTimeout(() => {
    if (!location.href.includes('/chat/')) {
        injectProfessionalPanel();
        window.RPAEngine = new BossProfessionalBot();
    }
}, 1000);

