/**
 * Attribution strings required by the Quran content and audio licences.
 * Kept in one place so every surface uses the exact wording; see
 * DATA_SOURCES.md §12.2. Nothing here is Quranic text.
 */

export const QURAN_FOUNDATION_URL = 'https://quran.foundation/';
export const QURAN_COM_URL = 'https://quran.com/';
export const AL_QURAN_CLOUD_URL = 'https://alquran.cloud/';
export const TANZIL_URL = 'https://tanzil.net/';
export const TANZIL_LICENSE_URL = 'https://tanzil.net/docs/text_license';

/**
 * Full copyright notice from https://tanzil.net/docs/text_license, kept
 * verbatim (including spacing). Tanzil requires this notice in all copies of
 * the text and in derived files; see the repository NOTICE file.
 */
export const TANZIL_COPYRIGHT_NOTICE = `  Tanzil Quran Text 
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

  Please check updates at: http://tanzil.net/updates/`;

export const ATTRIBUTION = {
  /** Audio comes from the Quran.com CDN (Quran Foundation). */
  audioDataEn: 'Audio provided via Quran.com (Quran Foundation).',
  audioDataAr: 'بيانات الصوت مقدَّمة عبر Quran.com (مؤسسة القرآن).',
  /** Text: Tanzil Uthmani 1.1, used verbatim. */
  tanzilTextAr:
    'النص القرآني: النص العثماني ١٫١ من مشروع تنزيل (Tanzil) — يُستخدم حرفيًا دون أي تعديل.',
  tanzilLicenseAr:
    'وفق شروط مشروع تنزيل: النسخ الحرفي مسموح، وتغيير النص غير مسموح، مع الإسناد والرابط.',
  tanzilTextEn: 'Quran text: Tanzil Project (Uthmani 1.1), reproduced verbatim.',
  tanzilNoticeTitleAr: 'إشعار حقوق النص (Tanzil) — النص الأصلي كما ورد في صفحة الترخيص',
  mushafAr: 'ترقيم الصفحات: مصحف المدينة النبوية — رواية حفص عن عاصم، ٦٠٤ صفحات.',
  reciterNameAr: 'مشاري راشد العفاسي',
  recitationAr: 'التلاوة: مشاري راشد العفاسي — عبر Quran.com (Quran Foundation).',
  fallbackRecitationAr: 'التلاوة عبر Al Quran Cloud (Islamic Network) — القارئ: مشاري راشد العفاسي.',
  streamingNoteAr: 'يُبثّ الصوت من الشبكات المرخّصة عند الطلب، ولا يُعاد استضافته ولا يُخزَّن في التطبيق.',
  textNoteAr: 'يُعرض النص القرآني كما ورد من المصدر دون أي تعديل.',
} as const;
