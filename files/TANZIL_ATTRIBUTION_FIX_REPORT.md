# تقرير استكمال إشعار حقوق Tanzil — PR #1

> التاريخ: ٢٠٢٦-١٢-١٧
> الفرع: `fix/reproducible-build` (لم يُعدَّل `main`، ولم يُدمج PR)
> نطاق العمل: إشعار حقوق Tanzil فقط.

---

## 1. المشكلة التي عالجتها

المستودع كان يعرض إسنادًا مختصرًا فقط لمصدر النص القرآني (Tanzil):

- `src/domain/attribution.ts`: جملة عربية وإنجليزية قصيرة عن الإسناد والترخيص.
- `src/features/sources/SourcesPage.tsx`: نفس الجملة المختصرة مع روابط.
- `data/generated/quran-2.json` (نص الآيات) و`manifest.json` (بيانات المصدر والإصدار والبصمات والإحصائيات، ولا يحتوي نص الآيات): `licenseNote` مختصر.
- `files/DATA_SOURCES.md` §14.2: مقتطف من الترخيص مع علامة حذف «…».

لكن صفحة الترخيص الأصلية `https://tanzil.net/docs/text_license` تنص على أن **إشعار الحقوق الكامل** «shall be included in all verbatim copies of the text, and shall be reproduced appropriately in all files derived from or containing substantial portion of this text». الإشعار المختصر لا يستوفي هذا الشرط: كان ينقصه:

- سطر حقوق النشر: `Copyright (C) 2007-2021 Tanzil Project`.
- سطر الرخصة: `License: Creative Commons Attribution 3.0`.
- بند «This copyright notice shall be included… derived files».
- رابط التحديثات `http://tanzil.net/updates/`.
- نص الشروط كاملًا من غير اختصار.

**النتيجة:** أُضيف الإشعار الكامل حرفيًا في `NOTICE` و`src/domain/attribution.ts`، ويُعرض كاملًا في `/sources`، مع فحوص آلية تضمن بقاءه.

---

## 2. نص إشعار الحقوق المعتمد ومصدره

**المصدر المستخدم:** `https://tanzil.net/docs/text_license` (تم جلبه والتحقق منه في ٢٠٢٦-١٢-١٧).
**صفحة التنزيل:** `https://tanzil.net/download/` — تنص على أن «The latest release of the text (Version 1.1) is published in February 2021»، وهو نفس الإصدار المستخدم في المشروع: **Tanzil Uthmani 1.1 (February 2021)** مع `marks=true&rub=true`.

**الاختلاف بين المصدر والنص المنشور سابقًا:** لا يوجد اختلاف في الإصدار؛ الإصدار المستخدم هو 1.1 المنشور في فبراير 2021. الاختلاف الوحيد كان أن المشروع يعرض مقتطفًا مختصرًا بدل الإشعار الكامل، وقد صُحّح ذلك. تاريخ الحقوق في المصدر الرسمي هو `2007-2021`، والرخصة المعلنة `Creative Commons Attribution 3.0`.

**النص المعتمد (منسوخ حرفيًا من المصدر، بما في ذلك المسافات):**

```text
  Tanzil Quran Text 
  Copyright (C) 2007-2021 Tanzil Project
  License: Creative Commons Attribution 3.0 

  This copy of the Quran text is carefully produced, highly 
  verified and continuously monitored by a group of specialists 
  in Tanzil Project.

  TERMS OF USE:
 
  - Permission is granted to copy and distribute verbatim copies 
    of this text, but CHANGING IT IS NOT ALLOWED.

  - This Quran text can be used in any website or application, 
    provided that its source (Tanzil Project) is clearly indicated, 
    and a link is made to tanzil.net to enable users to keep
    track of changes.

  - This copyright notice shall be included in all verbatim copies 
    of the text, and shall be reproduced appropriately in all files 
    derived from or containing substantial portion of this text.

  Please check updates at: http://tanzil.net/updates/
```

**تحقق التطابق الحرفي مع المصدر:** قراءة صفحة الترخيص مباشرة واستخراج كتلة `<pre>` ومقارنتها بـ`NOTICE` وبثابت `TANZIL_COPYRIGHT_NOTICE` في `src/domain/attribution.ts` أعطت `true` في الحالتين (تطابق بايت ببايت).

**الروابط المضافة/المعروضة:**

- مشروع تنزيل: `https://tanzil.net/`
- نص الترخيص: `https://tanzil.net/docs/text_license`
- التحديثات: `http://tanzil.net/updates/` (ضمن نص الإشعار)

---

## 3. الملفات التي تغيرت وسبب كل تغيير

الـ commit: `307830248fe7f991187b667d752f27e56077c2cf` (7 ملفات، 196 إضافة، 4 حذف).

| الملف | الحالة | سبب التغيير |
|---|---|---|
| `NOTICE` | جديد | ملف مستقل في جذر المستودع يحتوي الإشعار الكامل حرفيًا، ويحدد أن نص الآيات في `data/generated/quran-2.json` وأن `data/generated/manifest.json` يحتوي بيانات المصدر والإصدار والبصمات والإحصائيات ولا يحتوي نص الآيات، مع روابط المصدر والترخيص وبصمات SHA-256 الثلاث (المصدر، المحتوى، الدروس). |
| `src/domain/attribution.ts` | معدّل | إضافة الثابت `TANZIL_COPYRIGHT_NOTICE` بالنص الحرفي الكامل، وإضافة عنوان عربي `tanzilNoticeTitleAr`. أُبقيت النصوص العربية والإنجليزية السابقة كما هي دون تعارض. |
| `src/features/sources/SourcesPage.tsx` | معدّل | عرض الإشعار الكامل في بطاقة «النص القرآني» داخل `<pre dir="ltr">` بخط أحادي وقراءة واضحة، مع سطر يربطه بملف `NOTICE` وبملفي `quran-2.json` (نص القرآن) و`manifest.json` (بيانات المصدر والإصدار والبصمات والإحصائيات، بلا نص آيات). وأُضيف الإشعار الكامل إلى نص زر «نسخ نص الإسناد». الروابط إلى Tanzil والترخيص موجودة. |
| `scripts/verify-content.ts` | معدّل | فحص جديد `Tanzil copyright notice (NOTICE)` يتحقق من وجود الإشعار الحرفي الكامل في `NOTICE`، وذكر ملفي البيانات، ورابطي المصدر والترخيص، وتطابق بصمة المصدر مع البيانات. |
| `tests/attribution.test.ts` | جديد | ٣ اختبارات Vitest: (١) النص الحرفي الكامل في الثابت وفي `NOTICE`، (٢) ربط `NOTICE` بملف نص الآيات `quran-2.json` وملف البيانات `manifest.json` (مع نص أنه لا يحتوي نص الآيات) والروابط، (٣) أن صفحة `/sources` تُرسم وفيها الإشعار الكامل والروابط والوصف المصحح. |
| `README.md` | معدّل | تحديث عدد فحوص `verify:content` من ٢٣ إلى ٢٤، والإشارة إلى `NOTICE` في قسم الإسناد. |
| `files/DATA_SOURCES.md` | معدّل | استبدال المقتطف المختصر في §14.2 بنص الإشعار الكامل حرفيًا، وتحديث فقرة الالتزامات المطبَّقة. |
| `files/TANZIL_ATTRIBUTION_FIX_REPORT.md` | جديد | هذا التقرير. |

**ملفات لم تُلمس:** `data/generated/quran-2.json`، `data/generated/manifest.json`، `data/lessons-baqarah.json`، `package.json`، `package-lock.json`، أي ملف في `src/` خارج الإسناد وصفحة المصادر، وأي إعداد مشروع. `files/.freebuff-project-files.json` تغيّر تلقائيًا من أداة إدارة المصادر ولم يُضمَّن في أي commit.

---

## 4. طريقة عرض الإشعار في صفحة المصادر

في `/sources`، بطاقة «النص القرآني» تعرض بالترتيب:

1. النص العربي الموجود سابقًا (الإسناد + ملخص الشروط + ترقيم الصفحات).
2. سطر روابط: «المصدر: مشروع تنزيل (Tanzil) — شروط استخدام النص» مع رابطين مباشرين خارجيين.
3. قسم جديد بعنوان «إشعار حقوق النص (Tanzil) — النص الأصلي كما ورد في صفحة الترخيص» يحتوي:
   - الإشعار الكامل حرفيًا داخل `<pre dir="ltr">` مع `whitespace-pre-wrap` وخط أحادي، ليظهر بالإنجليزية باتجاهه الصحيح كاملًا دون قص.
   - سطر توضيحي: أن الإشعار محفوظ أيضًا في `NOTICE`، ومرتبط بنص القرآن في `data/generated/quran-2.json`، وببيانات المصدر والإصدار والبصمات والإحصائيات في `data/generated/manifest.json` (الذي لا يحتوي نص الآيات).
4. بصمتا المصدر والبيانات (كما في السابق).
5. زر «نسخ نص الإسناد» ينسخ الآن الإشعار الكامل أيضًا.

**التحقق من الواجهة (متصفح حقيقي على نسخة الإنتاج):**

- فُتحت `https://…freebuff.site/sources` بعد `npm run build` و`vite preview`.
- `h1` = «عن المنصة والمصادر».
- `<pre>` نصه يطابق الإشعار الحرفي الكامل، و`dir="ltr"`.
- الروابط الظاهرة تشمل `https://tanzil.net/` و`https://tanzil.net/docs/text_license`.
- وجود `Copyright (C) 2007-2021 Tanzil Project` و`CHANGING IT IS NOT ALLOWED.` و`This copyright notice shall be included` واسمي ملفي البيانات في الصفحة = `true`.
- لا أخطاء في الـ console (`console: []`)، وكل الطلبات الشبكية للصفحة والأصول نجحت (200/304).

---

## 5. نتائج كل اختبار تم تشغيله بالفعل

| الأمر | النتيجة | التفصيل |
|---|---|---|
| `npm ci --no-audit --no-fund` | PASS (exit 0) | ثُبّتت 184 حزمة من `package-lock.json`. تنبيه غير معطّل عن esbuild postinstall. |
| `npm run verify:content` | PASS (exit 0) | **24/24** فحصًا، منها الفحص الجديد `Tanzil copyright notice (NOTICE)`. |
| `npm run typecheck` | PASS (exit 0) | `tsc --noEmit` بلا أخطاء. |
| `npm test` | PASS (exit 0) | **15 ملفًا، 129/129 اختبارًا**، منها 3 اختبارات في `tests/attribution.test.ts`. (سابقًا 14 ملفًا و126 اختبارًا). |
| `npm run build` | PASS (exit 0) | `prebuild` شغّل `verify:content` 24/24، ثم `tsc --noEmit`، ثم Vite: 139 وحدة، و`dist/assets/quran-2-Bmx631G4.js` = 470.03 kB بنفس بصمة البناء السابق. |
| `vite preview` + متصفح `/sources` | PASS | عرض الإشعار الكامل والروابط، بلا أخطاء console. |
| مقارنة النص مع صفحة الترخيص | PASS | الإشعار في `NOTICE` وفي الثابت = كتلة `<pre>` الأصلية حرفيًا. |
| `sha256sum` لملفات البيانات | PASS | مطابقة لبصمات ما قبل التعديل (انظر §7). |
| `npm run verify:tanzil` | لم يُشغَّل | يحتاج تنزيلًا شبكيًا مستقلًا من Tanzil؛ لم يتغير نص القرآن ولا مُولِّده، والبناء/الفحوص المحلية تكفي. (شُغِّل سابقًا في مهمة قابلية إعادة البناء ونجح 6/6.) |

---

## 6. سجلات الأوامر المهمة

```text
$ npm ci --no-audit --no-fund
added 184 packages in 7s
npm_ci_exit=0

$ npm run verify:content
PASS  edition metadata (Tanzil) — tanzil-uthmani-1.1 / source sha256 7f30c647331a…
PASS  Tanzil copyright notice (NOTICE) — verbatim notice + quran-2.json text / manifest.json metadata + source/license links + source sha256
PASS  surah boundaries — 2:1..2:286 on pages 2..49
PASS  verse count = 286 — 286 verses
PASS  verse sequence has no gap and no duplicate — 286/286 keys present exactly once
PASS  page coverage 2..49 — 48 pages, every verse on its documented page
PASS  text is non-empty and contains Arabic letters — 286/286 verses have text
PASS  text reconstructs from words (Tanzil) — 286/286 verses exact
PASS  word count = approved 6116 — 6116 words (approved count rule)
PASS  lesson count = 94 — 94 lessons
PASS  lesson coverage: no missing/duplicate verse — 286 verses covered exactly once, in order
PASS  no verse split between lessons — each verse in exactly one lesson
PASS  lesson ranges equal the frozen approved file — 94/94 identical to phase-0-approved
PASS  text checksum matches computed text — a8db3d2454a7b008bd37446eed602e4673e6d6f94bb695cf53e5138a746ee620
PASS  frozen lessons checksum matches — 3bcda49609602fc46466934c2df7a91d758083414d1c09a8ac78a4c9e0d058a3
PASS  stats match content — 48 pages / 286 verses / 6116 words / 94 lessons
...
All 24 content checks passed.
verify_exit=0

$ npm run typecheck
> quran-hifz@0.0.0 typecheck
> tsc --noEmit
typecheck_exit=0

$ npm test
 ✓ tests/attribution.test.ts (3 tests)
 ... (15 ملفًا)
 Test Files  15 passed (15)
      Tests  129 passed (129)
test_exit=0

$ npm run build
> quran-hifz@0.0.0 prebuild
> npm run verify:content
All 24 content checks passed.
> quran-hifz@0.0.0 build
> tsc --noEmit && vite build
✓ 139 modules transformed.
dist/assets/quran-2-Bmx631G4.js       470.03 kB │ gzip: 67.14 kB
✓ built in 1.11s
build_exit=0

$ sha256sum data/generated/quran-2.json data/generated/manifest.json data/lessons-baqarah.json NOTICE
2675d39aad97c109ba8f43a7c852a594b7401f730589ec7e8e614b544502bcc0  data/generated/quran-2.json
9b9291e84c2c4448b97741e9613ce748df34348bc4bbee436830691914c57a6a  data/generated/manifest.json
dc4280f9d302f8208dd372d3a3a4adf72c1ef9b6869ccf207fcaccf6c5db4d3e  data/lessons-baqarah.json
c6162fa5bf3f6e162c698b2413742fea34e5ba0406c00ff2de360b10d84e2a38  NOTICE
```

فحص المتصفح (تقييم DOM بعد تحميل `/sources`):

```json
{
  "url": "…/sources",
  "h1": "عن المنصة والمصادر",
  "preDir": "ltr",
  "links": ["https://tanzil.net/", "https://tanzil.net/docs/text_license", "https://tanzil.net/"],
  "hasCopyright": true,
  "hasVerbatimTerms": true,
  "hasDataFiles": true
}
```

`console: []` ولا طلبات فاشلة على الصفحة.

---

## 7. نتائج مقارنة بصمات البيانات قبل وبعد

| العنصر | قبل التعديل | بعد التعديل | النتيجة |
|---|---|---|---|
| SHA-256 لملف `data/generated/quran-2.json` | `2675d39aad97c109ba8f43a7c852a594b7401f730589ec7e8e614b544502bcc0` | نفسها | مطابقة |
| SHA-256 لملف `data/generated/manifest.json` | `9b9291e84c2c4448b97741e9613ce748df34348bc4bbee436830691914c57a6a` | نفسها | مطابقة |
| SHA-256 لملف `data/lessons-baqarah.json` | `dc4280f9d302f8208dd372d3a3a4adf72c1ef9b6869ccf207fcaccf6c5db4d3e` | نفسها | مطابقة |
| `sourceSha256` (ملف Tanzil المصدر) | `7f30c647331a61100ebf24a80507dc0fcdd9f2df97f1312b5b2dfcb982a7f326` | نفسها | مطابقة |
| بصمة محتوى السورة (نص + صفحات) | `a8db3d2454a7b008bd37446eed602e4673e6d6f94bb695cf53e5138a746ee620` | نفسها | مطابقة |
| بصمة الدروس | `3bcda49609602fc46466934c2df7a91d758083414d1c09a8ac78a4c9e0d058a3` | نفسها | مطابقة |
| عدد الصفحات | 48 | 48 | مطابق |
| عدد الآيات | 286 | 286 | مطابق |
| عدد الكلمات | 6116 | 6116 | مطابق |
| عدد الدروس | 94 | 94 | مطابق |

أُعيد حساب بصمة المحتوى وبصمة الدروس من ملف `quran-2.json` بعد التعديل، وطابقتا القيم المحفوظة في `manifest.json` والبيانات. كما أكّد `verify:content` أن 286/286 آية تعيد بناء نصها حرفيًا من كلماتها.

---

## 8. تأكيد عدم تعديل نص القرآن أو تقسيم الدروس

- لم تُفتح ملفات البيانات القرآنية للكتابة، ولم تُشغَّل `npm run import:quran`، ولم يُعَد توليد أي شيء.
- SHA-256 لكل من `quran-2.json` و`manifest.json` و`lessons-baqarah.json` مطابق تمامًا لما قبل المهمة (الجدول في §7).
- `verify:content` أثبت: 286 آية، 48 صفحة، 6116 كلمة، 94 درسًا، تطابق 94/94 درسًا مع الملف المجمَّد `data/lessons-baqarah.json`، وعدم انقسام أي آية بين درسين، وتطابق بصمتي المحتوى والدروس.
- `git diff` للـ commit لا يتضمن أي تغيير في `data/` أو `src/domain/quran/` أو `src/domain/lessons/` أو منطق التقدم/الحفظ.

---

## 9. الـ commits ورابط PR المحدث

- **commit الإشعار الكامل:** `307830248fe7f991187b667d752f27e56077c2cf` — «Complete Tanzil copyright notice in NOTICE, sources page and checks» (7 ملفات).
- **commit تصحيح وصف `manifest.json`:** `3a2fbeccd8b9fe6d8407d289236dd6b4821b435d` — «Correct manifest.json role in Tanzil attribution docs and tests».
- **commit التقرير السابق:** `db2361b` — «Add Tanzil attribution fix report».
- **الفرع:** `fix/reproducible-build`.
- **PR:** https://github.com/rad39an/quran-platform/pull/1 — ما زال **مفتوحًا** (state: open، merged: false)، و`main` لم يتغير.
- **رأس PR الحالي:** `3a2fbeccd8b9fe6d8407d289236dd6b4821b435d` (وليس `3078302` كما ورد سابقًا في هذا القسم). الـ PR يعرض الآن **18 ملفًا** إجماليًا (كان 17 ملفًا عند `3078302`) و6 commits قبل commit التوثيق الأخير.
- **ملاحظة أمان:** الدفع استُخدم فيه الرمز المؤقت السابق الخاص بهذا الفرع دون تخزينه؛ لم يُكتب في `.git/config` ولا في أي ملف (فحص البحث عن `github_pat` داخل المشروع = 0). يُنصح بحذف الرمز إن لم يكن قد حُذف.

---

## 10. أي نقطة لم تستطع التحقق منها

1. **`npm run verify:tanzil`** (مقارنة تنزيل شبكي مستقل من Tanzil): لم يُشغَّل في هذه المهمة لاكتفاء الفحوص المحلية وعدم تغيير نص القرآن؛ سبق تشغيله بنجاح في مهمة قابلية إعادة البناء.
2. **متصفحات أخرى:** فحص صفحة `/sources` جرى في متصفح Chromium واحد على نسخة الإنتاج فقط؛ لم يُفحص Safari/Firefox.
3. **نص الإشعار داخل `data/generated/quran-2.json`:** لم يُضَف حرفيًا إلى JSON تجنبًا لتغيير بصمة الملف؛ الإشعار مرتبط به عبر `NOTICE` وفحص `verify:content` ومحتوى صفحة `/sources`.
4. **اختبار «زر نسخ نص الإسناد»** لم يُنقر عليه فعليًا في المتصفح (الحافظة قد تتطلب أذونات)؛ وجود الإشعار داخل النص المنسوخ متحقق منه بالكود والاختبار.

**لم يُدمج PR ولم تبدأ أي مهمة أخرى. بانتظار المراجعة والموافقة.**

---

## 11. تحديث توثيقي — تصحيح وصف `manifest.json` (٢٠٢٦-١٢-١٧)

**المشكلة:** صياغة `NOTICE` الأولى قالت إن «ملفات القرآن محفوظة في `quran-2.json` و`manifest.json`»، وهذا غير دقيق: نص الآيات في `quran-2.json` فقط، أما `manifest.json` فيحتوي بيانات المصدر والإصدار والبصمات والإحصائيات وحدود الدروس، **ولا يحتوي نص الآيات**.

**الـ commit:** `3a2fbeccd8b9fe6d8407d289236dd6b4821b435d` — «Correct manifest.json role in Tanzil attribution docs and tests».

**الملفات المعدلة في commit التصحيح التوثيقي (7 ملفات، مرفوع على نفس الفرع بعد `db2361b`):**

| الملف | سبب التعديل |
|---|---|
| `NOTICE` | فصل «Quran verse text» عن «Source metadata and checksums (no verse text)»؛ الربط صار بنص الآيات في `quran-2.json` وحده، مع ذكر أن `manifest.json` لا يحتوي نص الآيات. |
| `src/features/sources/SourcesPage.tsx` | توضيح السطر المرتبط بملف `NOTICE` في صفحة `/sources`: نص القرآن في `quran-2.json`، وبيانات المصدر والبصمات في `manifest.json` (الذي لا يحتوي نص الآيات). |
| `scripts/verify-content.ts` | فحص `NOTICE` يتأكد الآن من التمييز بين ملفي النص والبيانات ومن عبارة أن `manifest.json` لا يحتوي نص الآيات. |
| `tests/attribution.test.ts` | تحديث اسم ومدخلات اختبار ربط `NOTICE` والتحقق من الوصف المصحح في صفحة `/sources`. |
| `README.md` | توضيح دور كل ملف من الملفين المرفوعين في Git. |
| `files/DATA_SOURCES.md` | توضيح الربط في §14.2. |
| `files/TANZIL_ATTRIBUTION_FIX_REPORT.md` | تحديث هذا التقرير بالوصف الصحيح وإضافة هذا القسم. |

**طبيعة التصحيح:** توثيقي واختباري فقط (نصوص توثيق، صياغة سطر في صفحة المصادر، فحص آلي واختبار)؛ لم يتغير منطق التطبيق، ولم تُلمس ملفات القرآن أو `manifest.json` أو الدروس.

**نتائج الاختبارات بعد التصحيح:** `npm run verify:content` PASS (24/24)، `npm test` PASS (15 ملفًا، 129/129)، `npm run build` PASS (139 وحدة، `quran-2-Bmx631G4.js` = 470.03 kB).

**البصمات بعد التصحيح:** دون تغيير — `quran-2.json` (`2675d39a…bcc0`)، `manifest.json` (`9b9291e8…7a6a`)، `lessons-baqarah.json` (`dc4280f9…4d3e`)، وبصمات المصدر/المحتوى/الدروس كما في §7. لم تُلمس ملفات القرآن أو الدروس أو `manifest.json`.

---

## 12. تحديث توثيقي — تصحيح بيانات §9 وتحديث وصف PR (٢٠٢٦-١٢-١٧)

**ما تغيّر:**
- تصحيح §9 في هذا التقرير: إزالة الإشارة القديمة إلى رأس PR `3078302` و17 ملفًا، وإضافة الـ hash الكامل للـ commit `3a2fbeccd8b9fe6d8407d289236dd6b4821b435d`، وتوضيح أن رأس PR الحالي هو هذا الـ commit وأن الـ PR يعرض 18 ملفًا.
- تحديث وصف PR #1 على GitHub: استبدال `23/23` بـ`24/24` واستبدال `126/126 (14 ملفًا)` بـ`129/129 (15 ملفًا)`، وإضافة ملخص قصير لتصحيح إسناد Tanzil في commit `3a2fbec`، مع إبقاء بقية الوصف.

**طبيعة هذا التحديث:** توثيقي فقط (هذا التقرير ووصف PR). لم يُعدَّل أي ملف مصدر أو بيانات، ولم يتغير منطق التطبيق.

**الـ commit:** commit توثيقي جديد على الفرع `fix/reproducible-build` بعد `3a2fbec`، يعدّل `files/TANZIL_ATTRIBUTION_FIX_REPORT.md` وحده.

**نتائج الاختبارات:** `npm run verify:content` PASS (24/24)، `npm test` PASS (15 ملفًا، 129/129)، `npm run build` PASS (139 وحدة، `quran-2-Bmx631G4.js` = 470.03 kB).

**البصمات:** دون تغيير — `quran-2.json` (`2675d39aad97c109ba8f43a7c852a594b7401f730589ec7e8e614b544502bcc0`)، `manifest.json` (`9b9291e84c2c4448b97741e9613ce748df34348bc4bbee436830691914c57a6a`)، `lessons-baqarah.json` (`dc4280f9d302f8208dd372d3a3a4adf72c1ef9b6869ccf207fcaccf6c5db4d3e`)، `NOTICE` (`3340f2a6f9a8c3de4ffb05658a9b0e820fac3b05d8329bd73b74ed91285f3756`).

**لم يُدمج PR ولم تبدأ أي مرحلة جديدة.**
