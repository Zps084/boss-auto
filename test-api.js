// 测试API连接的脚本
const config = {
    apiKey: 'apikey文字',
    aiModel: 'qwen3.5-plus',
    customApiUrl: 'https://coding.dashscope.aliyuncs.com/v1'
};

async function testAPI() {
    console.log('开始测试API连接...');
    
    // 构建API URL
    let apiUrl = config.customApiUrl ? config.customApiUrl.trim() : '';
    if (!apiUrl.endsWith('/chat/completions')) {
        apiUrl = apiUrl.replace(/\/$/, '') + '/chat/completions';
    }
    console.log('API URL:', apiUrl);
    
    try {
        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${config.apiKey}`
            },
            body: JSON.stringify({
                model: config.aiModel,
                messages: [
                    { role: 'system', content: '你是一个测试助手' },
                    { role: 'user', content: '测试连接，请回复"测试成功"' }
                ],
                temperature: 0.1,
                max_tokens: 100
            })
        });
        
        console.log('响应状态:', response.status);
        
        try {
            const data = await response.json();
            console.log('响应数据:', JSON.stringify(data, null, 2));
            
            if (response.ok && data.choices && data.choices.length > 0) {
                console.log('✅ API测试成功！');
                console.log('模型响应:', data.choices[0].message.content);
            } else {
                console.log('❌ API测试失败:', data.error?.message || '未知错误');
            }
        } catch (err) {
            console.log('❌ 解析响应失败:', err.message);
            const text = await response.text();
            console.log('响应文本:', text);
        }
    } catch (err) {
        console.log('❌ 请求失败:', err.message);
    }
}

testAPI();