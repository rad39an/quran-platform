# تقرير إصلاح قابلية إعادة البناء من GitHub

- التاريخ: 2026-12-17
- المستودع: https://github.com/rad39an/quran-platform
- الفرع: `fix/reproducible-build`
- Pull Request: https://github.com/rad39an/quran-platform/pull/__PR__

> النطاق: إصلاح إعادة بناء المشروع من استنساخ نظيف فقط. لم تُعدَّل بيانات القرآن، ولا التصميم، ولا الواجهة، ولم تُبدأ أي مرحلة جديدة.

## 1. المشكلة المكتشفة

- `src/features/mushaf/loadDataset.ts` يستورد `data/generated/quran-2.json`، وهذا المجلد مستبعد في `.gitignore`.
- الاستنساخ النظيف لا يحتوي `quran-2.json` ولا `manifest.json`، لذلك:
  - `npm run typecheck` و`npm run build` يفشلان (الملف المستورد غير موجود).
  - التطبيق لا يستطيع تحميل بيانات المصحف.
  - اختبارات البيانات في Vitest كانت تُتخطّى بصمت (`it.skipIf(!existsSync(datasetPath))` / `describe.skipIf(!datasetExists())`) بدل أن تفشل، فيبدو أن كل شيء ناجح رغم غياب البيانات.
- `npm run import:quran` يحتاج اتصال إنترنت بـ tanzil.net، والبناء (`npm run build`) لم يكن يشغّله ولم يكن يتحقق من وجود البيانات.
- `.gitignore` كان يحمل تعليقًا قديمًا من عهد Quran Foundation يقول «never committed (licence: no redistribution of raw data)»، مع أن القرار النافذ في `files/DATA_SOURCES.md` §14 اعتمد **Tanzil Uthmani 1.1** وصرّح صراحةً بالنسخ والتوزيع الحرفي مع الإسناد والرابط.
- لم يكن يوجد `README.md` يشرح التسلسل، ولا `engines` لـ Node في `package.json`، ولا `.nvmrc`.
- `.env.example` كان يذكر `SUPABASE_SERVICE_ROLE_KEY` وهو غير مقروء في أي ملف، ويصف `DATABASE_URL` بأنه لسكريبت الاستيراد مع أن الاستيراد لا يستخدم قاعدة البيانات.

## 2. السبب الحقيقي

ملف البيانات المعتمد كان يُعتبر «ناتج بناء» لا يُرفع، بينما الكود يستورده مباشرةً وقت البناء. لم تكن هناك خطوة بناء تشغّل الاستيراد، ولا نسخة موثوقة من البيانات داخل Git، فبقيت عملية البناء تعتمد على ملف محلي موجود مسبقًا على جهاز المطوّر.

## 3. الحل المختار ولماذا

تثبيت الملفين المعتمدين `data/generated/quran-2.json` و`data/generated/manifest.json` في Git:

- النص منقول حرفيًا من Tanzil Uthmani 1.1، والترخيص يسمح بالنسخ والتوزيع الحرفي مع الإسناد ورابط tanzil.net، والإسناد موجود في `manifest.json` وفي التطبيق (`SourcesPage`).
- لا تغيير في النص ولا في البصمات: الملفان مرفوعان كما هما حرفيًا.
- الاستنساخ النظيف والبناء و`npm run dev` تعمل بلا إنترنت، وبلا مفاتيح، وبلا تكلفة تشغيلية.
- ملفات التنزيل الخام (`raw/`)، والنسخ الاحتياطية، ونتائج الفحص، والمزامنة بقيت مستبعدة من Git.
- الاستيراد `npm run import:quran` بقي متاحًا لإعادة التوليد والتحقق من المصدر عند الحاجة.

## 4. الملفات المعدَّلة والمضافة

| الملف | التغيير |
|---|---|
| `data/generated/quran-2.json` | أُضيف إلى Git كما هو دون أي تعديل |
| `data/generated/manifest.json` | أُضيف إلى Git كما هو دون أي تعديل |
| `.gitignore` | استثناء `data/generated/*` مع إبقاء `quran-2.json` و`manifest.json` غير مستبعدين، وتصحيح التعليق القديم |
| `package.json` | إضافة `"engines": { "node": ">=22.12.0" }` وإضافة `prebuild` يشغّل `verify:content` قبل البناء |
| `package-lock.json` | تحديث جذر القفل ليتضمن `engines` (٣ أسطر) |
| `.nvmrc` | إضافة إصدار Node 24 |
| `README.md` | وثيقة جديدة: المتطلبات، خطوات الاستنساخ والتثبيت والتشغيل والبناء، مصدر البيانات والبصمات، المتغيرات الاختيارية |
| `.env.example` | توضيح أن كل المتغيرات اختيارية وأن التطبيق يعمل بلا `.env`، حذف `SUPABASE_SERVICE_ROLE_KEY` غير المستخدم، تصحيح وصف `DATABASE_URL` |
| `scripts/lib/dataset.ts` | تحديث رسالة الخطأ فقط عند غياب الملف |
| `src/features/mushaf/loadDataset.ts` | تحديث التعليق فقط (الملف مثبَّت في Git) بلا أي تغيير في السلوك |

لم تُعدَّل: `data/lessons-baqarah.json`، `src/data/**`، `src/domain/**`، `src/ui/**`، `src/app/**`، الاختبارات، الترحيلات، ولا أي نص قرآني.

## 5. ما تغيّر في طريقة البناء

- قبل: استنساخ ← `npm ci` ← يجب أن يكون الملف موجودًا محليًا أو تشغيل استيراد يحتاج إنترنت ← `npm run build`.
- بعد: استنساخ ← `npm ci` ← `npm run build` مباشرةً. البناء يشغّل تلقائيًا `npm run verify:content` (٢٣ فحصًا) ثم `tsc --noEmit` ثم `vite build`.
- `npm run import:quran` و`npm run verify:tanzil` أصبحا اختياريين لإعادة التوليد أو التحقق من المصدر (يحتاجان إنترنت فقط).
- التطبيق لا يحتاج Supabase ولا أي متغير بيئة في وضعه الحالي؛ تم التحقق من ذلك بتشغيل نسخة الإنتاج بلا `.env`.

## 6. أوامر الاختبارات التي شُغّلت فعليًا

كل الأوامر التالية نُفِّذت داخل استنساخ نظيف منفصل للفرع `fix/reproducible-build` (بدون أي ملفات محلية أو `.env`):

| # | الأمر | النتيجة |
|---|---|---|
| 1 | `npm ci --no-audit --no-fund` | PASS — 184 حزمة، رمز الخروج 0 |
| 2 | `npm run verify:content` | PASS — 23/23 فحصًا |
| 3 | `npm run typecheck` | PASS — رمز الخروج 0 |
| 4 | `npm test` | PASS — 14 ملف اختبار، 126/126 اختبارًا |
| 5 | `npm run build` | PASS — شغّل `verify:content` (23/23) ثم `tsc` ثم Vite، 139 وحدة، رمز الخروج 0 |
| 6 | `npm run preview` على المنفذ 3000 + فحص المتصفح | PASS — التطبيق فتح صفحة المصحف `/mushaf/3`، حُمّل المكوّن `quran-2-Bmx631G4.js` (470,034 بايت) وعُرض نص الآيات |
| 7 | `npm run import:quran` (داخل النسخة النظيفة، للتجربة فقط) | PASS — تنزيل Tanzil، 286/286 مطابقة نصًا وصفحة، 48 صفحة، 286 آية، 6116 كلمة، 94 درسًا |
| 8 | `npm run verify:tanzil` (داخل النسخة النظيفة) | PASS — 6/6 فحوص، بصمة المصدر والتطابق الكامل |

ملاحظات على الاختبار:

- لم تُشغَّل `db:test` لأنها تحتاج قاعدة PostgreSQL حقيقية و`DATABASE_URL`، وهي خارج نطاق هذه المهمة.
- لم يُشغَّل `qf:sync` لأنه يحتاج مفاتيح Quran Foundation، وهو غير مستخدم في التشغيل الحالي.
- بعد تجربة `import:quran` في النسخة النظيفة تتغيّر `importedAt` فقط، فيتغير هاش الملف الخام، لكن بصمتي المحتوى والدروس وبصمة المصدر بقيت مطابقة تمامًا. لم يُعدَّل بهذا ملف المستودع.

## 7. بصمات بيانات القرآن قبل التعديل وبعده

| العنصر | قبل | بعد |
|---|---|---|
| `data/generated/quran-2.json` (SHA-256 للملف) | `2675d39aad97c109ba8f43a7c852a594b7401f730589ec7e8e614b544502bcc0` | `2675d39aad97c109ba8f43a7c852a594b7401f730589ec7e8e614b544502bcc0` |
| `data/generated/manifest.json` (SHA-256 للملف) | `9b9291e84c2c4448b97741e9613ce748df34348bc4bbee436830691914c57a6a` | `9b9291e84c2c4448b97741e9613ce748df34348bc4bbee436830691914c57a6a` |
| `data/lessons-baqarah.json` | `dc4280f9d302f8208dd372d3a3a4adf72c1ef9b6869ccf207fcaccf6c5db4d3e` | `dc4280f9d302f8208dd372d3a3a4adf72c1ef9b6869ccf207fcaccf6c5db4d3e` |
| بصمة محتوى السورة (من `manifest.json`) | `a8db3d2454a7b008bd37446eed602e4673e6d6f94bb695cf53e5138a746ee620` | `a8db3d2454a7b008bd37446eed602e4673e6d6f94bb695cf53e5138a746ee620` |
| بصمة الدروس | `3bcda49609602fc46466934c2df7a91d758083414d1c09a8ac78a4c9e0d058a3` | `3bcda49609602fc46466934c2df7a91d758083414d1c09a8ac78a4c9e0d058a3` |
| بصمة ملف Tanzil المصدر | `7f30c647331a61100ebf24a80507dc0fcdd9f2df97f1312b5b2dfcb982a7f326` | `7f30c647331a61100ebf24a80507dc0fcdd9f2df97f1312b5b2dfcb982a7f326` |
| الإحصاءات | 48 صفحة / 286 آية / 6116 كلمة / 94 درسًا | 48 صفحة / 286 آية / 6116 كلمة / 94 درسًا |

## 8. روابط GitHub

- الفرع: https://github.com/rad39an/quran-platform/tree/fix/reproducible-build
- Pull Request: https://github.com/rad39an/quran-platform/pull/__PR__

## 9. مشكلات متبقية

- لا توجد مشكلات تمنع إعادة البناء.
- ملاحظة تشغيلية: إعادة تشغيل `npm run import:quran` تغيّر حقل `importedAt` في `quran-2.json` و`manifest.json`، لذلك يظهر الملفان معدَّلين في Git رغم ثبات بصمتي المحتوى والدروس. هذا سلوك مقصود لتوثيق وقت الاستيراد، ولم يُغيَّر.
- Pull Request لم يُدمج في `main`، بانتظار المراجعة والموافقة.
