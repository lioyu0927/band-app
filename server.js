const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

// 정적 파일 서빙 (HTML, CSS, JS)
app.use(express.static(__dirname));

// 모든 경로에서 index.html을 반환하도록 설정 (SPA 대응)
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`========================================`);
    console.log(`  합주실 대시보드 서버가 시작되었습니다!`);
    console.log(`  접속 주소: http://localhost:${PORT}`);
    console.log(`========================================`);
});
