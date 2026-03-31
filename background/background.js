// background.js - 终极防御接线员 (纯 Promise 架构 + 强制 AbortController + Chrome 兼容回调代理)

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'analyze_resume') {
        handleAnalyzeResume(request.payload.resumeText).then(sendResponse);
        return true;
    } else if (request.action === 'score_job') {
        handleScoreJob(request.payload.jobData).then(sendResponse);
        return true;
    } else if (request.action === 'generate_greeting') {
        handleGenerateGreeting(request.payload.jobDetails).then(sendResponse);
        return true;
    } else if (request.action === 'suggest_reply') {
        handleSuggestReply(request.payload.chatHistory).then(sendResponse);
        return true;
    }
});

// ==========================================
// 商用版 - 内置核心 API 密钥配置 (不对外暴露)
// ==========================================
const API_CONFIG = {
    AI_MODEL: "qwen3.5-plus",
    API_KEY: "apikey文字",  //【需修改】将此处替换为实际使用的 API Key
    CUSTOM_URL: "https://coding.dashscope.aliyuncs.com/v1/chat/completions" // 专属网关 URL
};

/**
 * 【关键阻断补丁】使用显式 Promise 包装 chrome.storage.local.get，
 * 防止某些 Chrome 浏览器版本不兼容无 Callback 的 get 调用导致脚本内部死锁！
 */
function getStorageSafe(keys) {
    return new Promise(resolve => {
        chrome.storage.local.get(keys, resolve);
    });
}

/**
 * 大模型原生物理发包舱
 */
async function fetchLLM(systemPrompt, userPrompt) {
    try {
        const apiKey = API_CONFIG.API_KEY;
        const aiModel = API_CONFIG.AI_MODEL;
        let apiUrl = API_CONFIG.CUSTOM_URL;

        if (!apiKey || apiKey.includes('您的_API_KEY_填在这里')) {
            return { success: false, error: '商用版未在核心代码中正确配置 API_KEY，请检查 background.js 顶部常数！' };
        }

        if (!apiUrl) {
            if (aiModel.includes('qwen')) {
                apiUrl = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions';
            } else if (aiModel.includes('kimi') || aiModel.includes('moonshot')) {
                apiUrl = 'https://api.moonshot.cn/v1/chat/completions';
            } else {
                return { success: false, error: `不支持的官方默认端点: ${aiModel}` };
            }
        } else {
            if (!apiUrl.endsWith('/chat/completions')) {
                apiUrl = apiUrl.replace(/\/$/, '') + '/chat/completions';
            }
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 120000);

        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: aiModel,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt }
                ],
                temperature: 0.1,
                max_tokens: 300
            }),
            signal: controller.signal
        });

        clearTimeout(timeoutId);

        let data;
        try {
            data = await response.json();
        } catch (err) {
            return { success: false, error: `[HTTP ${response.status}] 远端未返回合法的 JSON 报文` };
        }

        if (!response.ok || data.error) {
            const errorMsg = data.error?.message || data.error?.code || JSON.stringify(data.error) || '未知接口异常';
            return { success: false, error: `[HTTP ${response.status}] ${errorMsg}` };
        } else if (data.choices && data.choices.length > 0) {
            return { success: true, data: data.choices[0].message.content };
        } else {
            return { success: false, error: `[HTTP ${response.status}] 返回数据结构中没有 content 内容！` };
        }
    } catch (e) {
        if (e.name === 'AbortError') {
            return { success: false, error: '服务器响应超时 (120s 强制切断网络连接, 判定为节点挂起)' };
        }
        return { success: false, error: `本地网络断电: ${e.toString()}` };
    }
}


// 具体能力实现
async function handleAnalyzeResume(text) {
    try {
        const sysPrompt = `你是一位资深的职业猎头专家。请分析以下简历文本，并总结出该候选人的核心亮点。
你需要严格以 JSON 格式输出，不要包含任何 json 中括号等外置转义符号（直接输出以 { 开启的内容），包含以下字段：
{
  "targetJob": "推荐的精准求职岗位名称(Title)",
  "targetSalary": "推荐的目标薪资范围(比如 15k-20k)",
  "summary": "不超过150字的亮点提炼总结"
}
`;
        const userPrompt = `简历内容如下:\n${text.substring(0, 4000)}`;
        const res = await fetchLLM(sysPrompt, userPrompt);
        if (res.success) {
            const match = res.data.match(/\{[\s\S]*\}/);
            if (!match) throw new Error("返回未包含 JSON数据");
            const result = JSON.parse(match[0]);
            return { success: true, data: result };
        }
        return res;
    } catch (e) {
        return { success: false, error: '格式解析内部宕机: ' + e.message };
    }
}

async function handleScoreJob(jobData) {
    try {
        const config = await getStorageSafe([
            'userIntent', 'targetJob', 'targetSalary',
            'jobTypes', 'minAcceptSalary'
        ]);

        const limitJobTypes = config.jobTypes && config.jobTypes.length > 0 ? config.jobTypes.join('或') : '任意';
        const limitMinSalary = parseInt(config.minAcceptSalary) || 0;

        const sysPrompt = `你是一款高度精密的自动化求职研判中枢。你需要从专业求职者的角度，深度对比'候选人意向/红线要求'与'公司下发的 JD 要求'！

🔴 【一票否决红线规则】—— 只要触犯任意一条，必须返回 0 分：
1. **工作类型排斥**：候选人严格只接受【 ${limitJobTypes} 】。如果有敏感字眼或类型不符，即刻返回 0 分！
2. **薪水下限不足**：候选人绝不考虑低于【 ${limitMinSalary > 0 ? limitMinSalary + 'k或' + limitMinSalary * 1000 + '元' : '无下限约束'} 】。要求下限短缺立刻返回 0 分！

🟢 【综合评分因素】（如果红线没触发，基于以下因素综合评分，满分100分）：
1. **岗位匹配度**（25分）：与目标岗位的相关性，职责描述的匹配程度
2. **技术栈匹配**（20分）：是否使用候选人熟悉的技术，技能要求的符合度
3. **薪资水平**（15分）：是否符合或超出期望薪资
4. **公司规模与发展**（10分）：公司实力、行业地位、发展前景
5. **工作内容**（10分）：工作内容的吸引力，是否符合职业规划
6. **工作地点**（5分）：是否方便通勤，地理位置的便利性
7. **福利待遇**（5分）：五险一金、年终奖、福利等
8. **晋升空间**（5分）：职业发展路径，晋升机会
9. **工作环境**（3分）：团队氛围、办公环境等
10. **培训机会**（2分）：学习和成长的机会

评分标准：
- 90-100分：非常匹配，各方面都符合或超出期望
- 80-89分：比较匹配，大部分因素符合期望
- 70-79分：基本匹配，核心因素符合期望
- 60-69分：部分匹配，有一定符合度但存在明显不足
- 0-59分：不匹配，核心因素不符合期望

务必仅用 JSON 格式输出结果：
{
  "score": (数字),
  "reason": "一句话理由，简要说明主要匹配点和不足之处"
}
`;
        const userPrompt = `【候选人底线画像】\n寻求目标: ${config.targetJob || '不限'} | 期望薪资: ${config.targetSalary || '面议'}\n核心优势墙: ${config.userIntent || '全能'}\n\n【所截获标的岗位——全息十维底卡信息库】\n🎯 基本工作:\n - 岗位职缺: ${jobData.title}\n - 标明薪水: ${jobData.salary}\n - 工作地标: ${jobData.location || '未明示'}\n\n🏢 对方资方底细:\n - 招聘企业: ${jobData.company}\n - 资本规模: ${jobData.companyTags || '未标注'}\n\n🕴️ HR 身份状态预警 (注: 若长期/几个月未活跃的僵尸岗直接扣大分):\n - 身份与级别: ${jobData.hrInfo || '未标注'}\n - 近期活跃力: ${jobData.hrActive || '未标注'}\n\n🎁 软硬福利池: ${jobData.welfare || '扣门未提供'}\n\n📝 HR 留下的完整原始考核工作纪要:\n${jobData.requirements}`;

        const res = await fetchLLM(sysPrompt, userPrompt);
        if (res.success) {
            const match = res.data.match(/\{[\s\S]*\}/);
            if (!match) throw new Error(`大模型输出异常: ${res.data}`);
            const result = JSON.parse(match[0]);
            return { success: true, data: result };
        } else {
            return res;
        }
    } catch (e) {
        return { success: false, error: '判决提取引发内部宕机: ' + e.message };
    }
}

async function handleGenerateGreeting(jobDetails) {
    try {
        const config = await getStorageSafe(['userIntent', 'targetJob', 'targetSalary']);
        const sysPrompt = `你是一位求职者，正在 Boss 直聘上向 HR 发送第一条打招呼消息。

你必须根据自己的【简历核心能力】对照【目标岗位JD】，写一段简短有力的自我推荐。

格式要求（严格遵守）：
- 第一句：说明自己的核心经验和做过的相关项目/工作
- 第二句：说明和该岗位的匹配点在哪里
- 第三句：表达沟通意愿
- 总计 60-120 个汉字，不要太长
- 语气专业自信、不卑不亢，不要说"您好"开头
- 直接输出打招呼内容文本，不要加引号、不要加任何标记`;

        const userPrompt = `【我的简历核心能力】
目标岗位方向: ${config.targetJob || '全栈开发'}
期望薪酬: ${config.targetSalary || '面议'}
核心技术与项目经验: ${config.userIntent || '具备丰富的开发经验'}

【当前目标岗位的完整JD】
${jobDetails}`;

        return await fetchLLM(sysPrompt, userPrompt);
    } catch (e) {
        return { success: false, error: '破冰语生成异常: ' + e.message };
    }
}

async function handleSuggestReply(chatHistory) {
    try {
        const config = await getStorageSafe(['userIntent']);
        const sysPrompt = "身为替身推断对方意图，作出冷峻专业的短句回应。";
        const userPrompt = `【我的能力骨干】\n${config.userIntent || ''}\n\n【通讯记录】\n${chatHistory}\n生成一击必杀回复：`;
        return await fetchLLM(sysPrompt, userPrompt);
    } catch (e) {
        return { success: false, error: '生成回话异常: ' + e.message };
    }
}
