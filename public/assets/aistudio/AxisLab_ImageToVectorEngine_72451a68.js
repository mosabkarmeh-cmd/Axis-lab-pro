/**
 * AXIS LAB PRO - Ultimate Image to Vector Engine (10,000x Edition)
 * محرك تحويل الصور إلى فيكتور (Image Tracing & Vectorization)
 * يجمع بين معالجة الصور المتقدمة (Jimp) وخوارزميات التتبع (Potrace & ImageTracer).
 */

const Jimp = require('jimp'); // لمكتبة معالجة الصور
const potrace = require('potrace'); // لتتبع المسارات الدقيقة بأسود وأبيض
const ImageTracer = require('imagetracerjs'); // للتتبع متعدد الطبقات
const fs = require('fs');

class VectorizeEngine {

    /**
     * 1. المعالجة المسبقة للصورة (Pre-processing)
     * تنظيف الصورة، رفع التباين، وتحويلها لأسود وأبيض نقي لتسهيل قراءتها ليزرياً
     */
    static async preprocessImage(inputPath, outputPath, contrast = 1, threshold = 128) {
        const image = await Jimp.read(inputPath);
        
        image.greyscale() // تحويل للرمادي
             .contrast(contrast) // رفع التباين لإبراز الحواف
             .threshold({ max: threshold }); // عزل الخلفية (Binarization)
        
        await image.writeAsync(outputPath);
        return outputPath;
    }

    /**
     * 2. التتبع الخطي الدقيق (High-Fidelity Black & White Tracing)
     * الأفضل لقص الشعارات، النصوص الممسوحة ضوئياً، والسلويت (Silhouette)
     */
    static traceBlackAndWhite(imagePath, options = {}) {
        return new Promise((resolve, reject) => {
            const defaultOptions = {
                turdSize: 2,         // تجاهل النقط الصغيرة (الغبار)
                alphaMax: 1,         // نعومة المنحنيات (Corner Threshold)
                optCurve: true,      // تحسين منحنيات بيزيه
                optTolerance: 0.2,   // نسبة الخطأ المسموحة في التحسين
                blackOnWhite: true,  // افتراض أن الخلفية بيضاء
                color: '#000000'     // لون مسار القص/النقش
            };
            
            const finalOptions = { ...defaultOptions, ...options };
            
            potrace.trace(imagePath, finalOptions, (err, svg) => {
                if (err) reject(err);
                else resolve(svg);
            });
        });
    }

    /**
     * 3. تتبع متعدد الطبقات (Multi-Layer Color Tracing)
     * يفصل الألوان إلى طبقات SVG مختلفة (ممتاز لصناعة لوحات الـ MDF الملونة المتراكبة 3D)
     */
    static traceMultiLayer(imagePath, colorCount = 4) {
        return new Promise((resolve, reject) => {
            try {
                // إعدادات ImageTracerJS للطبقات
                const options = {
                    numberofcolors: colorCount,
                    mincolorratio: 2,
                    colorquantcycles: 3,
                    layering: 1,
                    strokewidth: 0.1, // للقص بالليزر
                    linefilter: true,
                    scale: 1
                };
                
                ImageTracer.imageToSVG(imagePath, options, (svgString) => {
                    resolve(svgString);
                });
            } catch (error) {
                reject(error);
            }
        });
    }

    /**
     * 4. استخراج الحواف الخارجية فقط (Edge Detection & Outline)
     * ممتاز لقص الحدود الخارجية لصور مطبوعة (Print and Cut)
     */
    static async traceOutlineOnly(inputPath) {
        // باستخدام Potrace Posterize لتقليل التفاصيل لأقصى حد وأخذ المحيط
        return new Promise((resolve, reject) => {
            potrace.posterize(inputPath, { steps: 2, color: '#FF0000' }, (err, svg) => {
                if (err) reject(err);
                else resolve(svg);
            });
        });
    }
}

module.exports = { VectorizeEngine };