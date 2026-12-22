const https = require('https');
const fs = require('fs');
const path = require('path');

const fontsDir = path.join(__dirname, 'fonts');
if (!fs.existsSync(fontsDir)) {
    fs.mkdirSync(fontsDir);
    console.log('📂 تم إنشاء مجلد الخطوط (fonts)');
}

// روابط مباشرة لتحميل الخطوط العربية الأكثر استخداماً في القص
const fontsToDownload = {
    'Amiri-Regular.ttf': 'https://github.com/google/fonts/raw/main/ofl/amiri/Amiri-Regular.ttf',
    'Amiri-Bold.ttf': 'https://github.com/google/fonts/raw/main/ofl/amiri/Amiri-Bold.ttf',
    'Cairo-Regular.ttf': 'https://github.com/google/fonts/raw/main/ofl/cairo/Cairo-Regular.ttf',
    'Tajawal-Regular.ttf': 'https://github.com/google/fonts/raw/main/ofl/tajawal/Tajawal-Regular.ttf',
    'Changa-Regular.ttf': 'https://github.com/google/fonts/raw/main/ofl/changa/Changa-Regular.ttf',
    'ReemKufi.ttf': 'https://github.com/google/fonts/raw/main/ofl/reemkufi/ReemKufi-Regular.ttf',
    'ArefRuqaa-Regular.ttf': 'https://github.com/google/fonts/raw/main/ofl/arefruqaa/ArefRuqaa-Regular.ttf',
    'ElMessiri-Regular.ttf': 'https://github.com/google/fonts/raw/main/ofl/elmessiri/ElMessiri-Regular.ttf',
    'Lalezar-Regular.ttf': 'https://github.com/google/fonts/raw/main/ofl/lalezar/Lalezar-Regular.ttf'
};

console.log('⏳ جاري تحميل الخطوط العربية، يرجى الانتظار...');

let downloadedCount = 0;
const totalFonts = Object.keys(fontsToDownload).length;

Object.entries(fontsToDownload).forEach(([filename, url]) => {
    const dest = path.join(fontsDir, filename);
    
    // إذا كان الخط موجوداً مسبقاً، لا تقم بتحميله مجدداً
    if (fs.existsSync(dest)) {
        console.log(`✅ الخط موجود مسبقاً: ${filename}`);
        downloadedCount++;
        return;
    }

    https.get(url, (response) => {
        if (response.statusCode === 200 || response.statusCode === 302) {
            // التعامل مع إعادة التوجيه (Redirects) التي تحدث في GitHub
            const downloadUrl = response.statusCode === 302 ? response.headers.location : url;
            
            https.get(downloadUrl, (res) => {
                const file = fs.createWriteStream(dest);
                res.pipe(file);
                file.on('finish', () => {
                    file.close();
                    console.log(`✅ تم تحميل الخط: ${filename}`);
                    downloadedCount++;
                    if (downloadedCount === totalFonts) {
                        console.log('🎉 اكتمل تحميل جميع الخطوط بنجاح!');
                    }
                });
            }).on('error', (err) => {
                console.error(`❌ فشل تحميل: ${filename} -`, err.message);
            });
        }
    }).on('error', (err) => {
        console.error(`❌ حدث خطأ في الاتصال:`, err.message);
    });
});