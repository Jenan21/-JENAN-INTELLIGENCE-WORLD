# عالم الذكاء — ربط مهام المرشح الجيني بمركز المعلومات (فحص داخلي)

## نطاق هذه الدفعة

أضيفت خدمة **مهام تجريبية محدودة، يدوية فقط** بعد تأهيل المرشح الجيني، وليس محرك مهام ذكيًا إنتاجيًا:

- `src/orchestration/pilot-task-workflow.mjs`: قيد حالة المهمة في SQLite، منع التكرار، موافقة مراجع مستقل، تشغيل مهارة محلية حتمية، وتخزين بصمات الطلب والنتيجة والمصادر فقط.
- `src/knowledge/pilot-reader.mjs`: وصلة تتطلب مزود تحقق هوية روبوت مصدّق من خادم موثوق ودالة `retrieveCertifiedRobotKnowledge` الحالية من مركز المعلومات. **لا تُصدر هوية من محتوى الطلب**.
- `tests/pilot-task-workflow.test.mjs` و`tests/pilot-reader.test.mjs`: اختبارات SQLite فعلية، العزل، صلاحيات المراجعة، انتهاء شهادة الأكاديمية، إلغاء ربط الجين، الرفض الافتراضي دون قناة المعرفة، وغياب نص المعرفة من قاعدة المهمة.
- `src/factory/index.mjs`: تهيئة الجداول الجديدة ضمن التهيئة المقصودة فقط، دون تشغيل أو طلب خدمة خارجية.

## دورة المهمة

1. يطلب مالك موثّق `SUPER_ADMIN` إدراج مهمة لمرشح **مؤهّل ولكن غير مُفعّل**، مع `idempotencyKey` وهوية المهمة ونمط المدخلات، وتُحفظ البصمة فقط (لا تُحفظ بيانات العميل الخام).
2. مراجع مختلف من `KNOWLEDGE_REVIEWER` أو `ACADEMY_REVIEWER` يقبل/يرفض المهمة؛ الاعتماد لا ينفذها.
3. في إجراء منفصل، يطلب المالك تنفيذ الاختبار المحلي؛ ويُعاد فحص الشهادة السارية، وإصدار الجينات، والعالم والتخصص والمهمة، ومطابقة بصمة الحمولة.
4. في وضع `GRANTED_KNOWLEDGE` لا يُسمح بالعمل دون قارئ معرفة مخوّل عن طريق بوابة موثوقة. القارئ الرسمي يستدعي `retrieveCertifiedRobotKnowledge` المقيّدة بمنح المصدر والمهمة والشهادة والعالم والتخصص.
5. تنفَّذ إحدى القدرات المحلية المحددة (إحصاءات النص، مطابقة الكلمات، أو فحص حقول المصدر)، وتُحفظ البصمة وعدد المصادر والأسماء المرجعية فقط؛ لا يُحفظ النص المعرفي الخام. النتيجة `COMPLETED_SANDBOX_ONLY` لا تعني إنتاج روبوت.

## مثال التكامل الداخلي (ليس مسار HTTP)

```js
import {CATALOG} from './src/core.mjs';
import {createGeneticPilotFactory} from './src/factory/genetic-runtime.mjs';
import {createPilotTaskWorkflow} from './src/orchestration/pilot-task-workflow.mjs';
import {createVerifiedPilotKnowledgeReader} from './src/knowledge/pilot-reader.mjs';
import {retrieveCertifiedRobotKnowledge} from './src/knowledge/registry.mjs';

// يجب أن تنفذ verifyRobotPrincipal بوابة الخادم الموثوقة فقط، وأن تتحقق
// من اعتماد هوية الروبوت ومهمته. لا تُربط قيمة principal من JSON أو المتصفح.
const readAuthorizedKnowledge = createVerifiedPilotKnowledgeReader({
  resolveAuthenticatedRobot: verifyRobotPrincipal,
  retrieveCertifiedRobotKnowledge,
});
const workflow = createPilotTaskWorkflow(createGeneticPilotFactory(CATALOG), {
  readAuthorizedKnowledge,
});
// ثم يُنفذ workflow.queue، وبعده workflow.review، وبعده workflow.execute
// بأفعال مستقلة لهويات مُثبتة؛ دون أي جدولة أو عامل آلي.
```

`verifyRobotPrincipal` **غير منفذة هنا**؛ وظيفتها تتوقف على اكتمال الجسر الآمن والتحقق من رموز الهوية من جهة الخادم. لا يجوز وضع دالة تعيد هوية شكلية فقط في الإنتاج.

## حدود الأمان والإطلاق

- لا استدعاءات OpenAI أو مقدمي نماذج، ولا أدوات خارجية، ولا إنشاء روبوتات إنتاجية، ولا دفع أو تشغيل تلقائي.
- لا تفعيل عام، ولا رابط مباشر، ولا كود وصول من المتصفح أو `NEXT_PUBLIC_*`.
- دعم `GRANTED_KNOWLEDGE` هو **نقطة تكامل داخلية**؛ لم يُثبت اختبار طرف إلى طرف مع الجسر الحقيقي وقاعدة المعرفة الإنتاجية في هذه الدفعة.
- لا تُعد هذه النتائج فحصًا شاملًا لـ 682 جينًا و475 مخططًا، ولا شهادة أداء للروبوتات الذكية.
- تنفيذ اختبارات هذه الدفعة محليًا: `node --test tests/genetic-runtime.test.mjs tests/pilot-task-workflow.test.mjs tests/pilot-reader.test.mjs`.
- فحص جميع اختبارات المستودع من مجلد الجذر: `npm test` و `npm run verify:catalog` بعد وصول نسخة المستودع/إصلاح حدود GitHub Actions، ثم مراجعة أمان قبل الدمج.

**الحالة:** `MANUAL_DETERMINISTIC_PILOT_TASKS_TESTED_LOCAL`; `PRODUCTION_AI_ROBOTS=0`.
