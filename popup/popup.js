document.addEventListener('DOMContentLoaded', () => {
    
    const targetJobInput = document.getElementById('target-job');
    const targetSalaryInput = document.getElementById('target-salary');
    const minAcceptSalaryInput = document.getElementById('min-accept-salary');
    const minScoreInput = document.getElementById('min-score');
    const intentText = document.getElementById('intent-text');
    const jobTypeBoxes = document.querySelectorAll('#job-type-boxes input[type="checkbox"]');
    
    // Switch nodes
    const autoApplySwitch = document.getElementById('auto-apply-switch');
    const autoReplySwitch = document.getElementById('auto-reply-switch');
  
    // Load config
    chrome.storage.local.get([
      'userIntent', 'targetJob', 
      'targetSalary', 'minScore', 'autoApply', 'autoReply',
      'jobTypes', 'minAcceptSalary'
    ], (result) => {
      if (result.userIntent) intentText.value = result.userIntent;
      if (result.targetJob) targetJobInput.value = result.targetJob;
      if (result.targetSalary) targetSalaryInput.value = result.targetSalary;
      if (result.minAcceptSalary) minAcceptSalaryInput.value = result.minAcceptSalary;
      if (result.minScore) minScoreInput.value = result.minScore;
      
      const savedJobTypes = result.jobTypes || [];
      jobTypeBoxes.forEach(box => {
          if (savedJobTypes.includes(box.value)) box.checked = true;
      });

      autoApplySwitch.checked = !!result.autoApply;
      autoReplySwitch.checked = !!result.autoReply;
    });
  
    document.getElementById('save-intent-btn').addEventListener('click', () => {
      const checkedTypes = Array.from(jobTypeBoxes).filter(b => b.checked).map(b => b.value);

      chrome.storage.local.set({ 
          userIntent: intentText.value.trim(), 
          targetJob: targetJobInput.value.trim(), 
          targetSalary: targetSalaryInput.value.trim(),
          minAcceptSalary: parseInt(minAcceptSalaryInput.value) || 0,
          jobTypes: checkedTypes
      }, () => alert('专属求职意向及规则已安全归档'));
    });

    minScoreInput.addEventListener('change', () => {
        chrome.storage.local.set({ minScore: parseInt(minScoreInput.value) || 70 });
    });
  
    autoApplySwitch.addEventListener('change', (e) => chrome.storage.local.set({ autoApply: e.target.checked }));
    autoReplySwitch.addEventListener('change', (e) => chrome.storage.local.set({ autoReply: e.target.checked }));
  
    // Parse Resume
    const resumeFileInput = document.getElementById('resume-file');
    const parseResumeBox = document.getElementById('parse-resume-box');
    const parseStatus = document.getElementById('parse-status');
  
    // 添加鼠标悬停和离开事件
    parseResumeBox.addEventListener('mouseover', () => {
        parseResumeBox.style.background = 'rgba(46, 204, 113, 0.2)';
    });
    
    parseResumeBox.addEventListener('mouseout', () => {
        parseResumeBox.style.background = 'rgba(46, 204, 113, 0.1)';
    });
    
    // 添加点击事件来触发文件选择
    parseResumeBox.addEventListener('click', () => resumeFileInput.click());

    resumeFileInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      parseStatus.textContent = '⏳ 读取 PDF 中...';
      try {
        const arrayBuffer = await file.arrayBuffer();
        pdfjsLib.GlobalWorkerOptions.workerSrc = '../lib/pdf.worker.min.js';
        const pdf = await pdfjsLib.getDocument(arrayBuffer).promise;
        let extractedText = '';
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            extractedText += textContent.items.map(item => item.str).join(' ') + '\n';
        }
        
        parseStatus.textContent = '✅ 读取成功，AI 分析提取特征中...';
        chrome.runtime.sendMessage(
          { action: 'analyze_resume', payload: { resumeText: extractedText } },
          (response) => {
            if (response && response.success) {
              parseStatus.textContent = '✅ 已萃取内容，正在填充表单。';
              targetJobInput.value = response.data.targetJob || '';
              targetSalaryInput.value = response.data.targetSalary || '';
              intentText.value = response.data.summary || ''; 
            } else {
                parseStatus.innerHTML = '<span style="color:red">提取出错:' + response?.error+'</span>';
            }
          }
        );
      } catch (err) {
        parseStatus.innerHTML = '<span style="color:red">文件转换崩溃:' + err.message+'</span>';
      }
    });
  });
